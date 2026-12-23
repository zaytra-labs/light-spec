import {
  existsSync,
  readFileSync,
  writeFileSync,
  lstatSync,
  mkdirSync,
  renameSync,
  unlinkSync,
} from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import ignore from "ignore";
import { join, dirname, relative, resolve } from "node:path";
import { globSync } from "tinyglobby";
import { fail, safePath } from "../core/contracts.js";

export const hash = (content: string | Buffer) =>
  createHash("sha256").update(content).digest("hex");
export const posix = (file: string) => file.replaceAll("\\", "/");
export function local(root: string, file: string) {
  const name = safePath(file);
  let current = root;
  for (const part of name.split("/")) {
    current = join(current, part);
    if (lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink()) fail("SYMLINK", file);
  }
  return current;
}
/** Only the installed package directory may be a link. Never use this for writes. */
export function providerInput(root: string, file: string) {
  const parts = /^node_modules\/((?:@[^/]+\/)?[^/]+)\/(.+)$/.exec(safePath(file));
  if (!parts) return local(root, file);
  const pkg = parts[1]!,
    rest = parts[2]!;
  const parent = local(root, dirname("node_modules/" + pkg));
  const folder = join(parent, pkg.split("/").at(-1)!);
  if (!lstatSync(folder, { throwIfNoEntry: false })?.isSymbolicLink()) return local(root, file);
  const target = realpathSync(folder);
  for (let base = realpathSync(root); ; base = dirname(base)) {
    const rel = posix(relative(join(base, "node_modules"), target));
    if (/^\.pnpm\/[^/]+\/node_modules\//.test(rel) && rel.split("/").slice(3).join("/") === pkg)
      return local(target, rest);
    if (dirname(base) === base) break;
  }
  fail("SYMLINK", file + " must resolve to its package in a pnpm virtual store");
}

export function read(root: string, file: string) {
  return readFileSync(local(root, file), "utf8");
}
export function write(root: string, file: string, content: string, replace = false, mode = 0o644) {
  const path = local(root, file);
  mkdirSync(dirname(path), { recursive: true });
  if (!replace) {
    writeFileSync(path, content, { flag: "wx", mode });
    return;
  }
  const temp = path + "." + randomUUID() + ".tmp";
  writeFileSync(temp, content, { flag: "wx", mode });
  try {
    renameSync(temp, path);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}
export function files(root: string, patterns: string[], ignore: string[] = []) {
  for (const pattern of patterns) {
    if (
      !pattern ||
      pattern.startsWith("!") ||
      pattern.includes("\\") ||
      pattern.startsWith("/") ||
      pattern.split("/").includes("..")
    )
      fail("INVALID_GLOB", pattern);
  }
  return globSync(patterns, {
    cwd: root,
    onlyFiles: true,
    dot: true,
    followSymbolicLinks: false,
    ignore: [
      "**/{.git,node_modules,dist,coverage,.next,.cache,.light-spec,.venv,__pycache__}/**",
      ...ignore,
    ],
  })
    .map((p) => safePath(posix(relative(root, resolve(root, p)))))
    .sort();
}
/** Select Git-visible source files. Exported source archives use nested .gitignore rules. */
export function sourceFilter(root: string) {
  const result = spawnSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", "."],
    {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 128 * 1024 * 1024,
      env: { ...process.env, LC_ALL: "C" },
    },
  );
  if (result.status === 0) {
    const names = new Set(result.stdout.split("\0"));
    return (file: string) => names.has(file);
  }
  if (result.error && (result.error as NodeJS.ErrnoException).code !== "ENOENT") throw result.error;
  if (!result.error && !result.stderr.includes("not a git repository"))
    fail("GIT_INPUTS", "Cannot enumerate project inputs: " + result.stderr.trim());
  const rules = new Map<string, ReturnType<typeof ignore>>();
  return (file: string) => {
    const parts = file.split("/");
    for (let i = 0; i < parts.length; i++) {
      const folder = parts.slice(0, i).join("/");
      let matcher = rules.get(folder);
      if (!matcher) {
        const path = local(root, folder ? folder + "/.gitignore" : ".gitignore");
        matcher = ignore({ ignorecase: false });
        if (existsSync(path)) matcher.add(readFileSync(path, "utf8"));
        rules.set(folder, matcher);
      }
      const path = parts.slice(i).join("/");
      const match = matcher.test(path);
      if (match.ignored) return false;
    }
    return true;
  };
}

export function json(path: string): unknown {
  const data = readFileSync(path, "utf8");
  try {
    return JSON.parse(data);
  } catch {
    fail("INVALID_JSON", path);
  }
}
