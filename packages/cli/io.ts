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
    ignore: ["**/{.git,node_modules,dist,coverage,build,.next,.cache,.light-spec}/**", ...ignore],
  })
    .map((p) => safePath(posix(relative(root, resolve(root, p)))))
    .sort();
}
export function json(path: string): unknown {
  const data = readFileSync(path, "utf8");
  try {
    return JSON.parse(data);
  } catch {
    fail("INVALID_JSON", path);
  }
}
