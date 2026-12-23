import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { reasons } from "../core/changes.js";
import { fail, unique, type ChangeSet, type Snapshot } from "../core/contracts.js";
import { canonical } from "./project.js";

export function git(root: string, args: string[], input?: string): string {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
    input,
    maxBuffer: 64 * 1024 * 1024,
  });
}
export function revision(root: string, ref: string) {
  return git(root, ["rev-parse", "--verify", "--end-of-options", ref + "^{commit}"]).trim();
}
export function gitIdentity(root: string) {
  try {
    return {
      revision: revision(root, "HEAD"),
      tree: git(root, ["rev-parse", "HEAD^{tree}"]).trim(),
    };
  } catch {
    return { revision: "unversioned" };
  }
}
export function gitRead(root: string, ref: string, file: string) {
  const prefix = git(root, ["rev-parse", "--show-prefix"]).trimEnd();
  return git(root, ["show", ref + ":" + prefix + file]);
}
function paths(root: string, args: string[]) {
  return git(root, [...args, "-z", "--", "."])
    .split("\0")
    .filter(Boolean);
}
export function snapshot(root: string, ref: string): Snapshot {
  const list = ref
    ? paths(root, ["ls-tree", "-r", "--name-only", ref])
    : paths(root, ["ls-files", "--cached"]);
  const docs = list.filter((file) => /^specs\/canonical\/.+\.md$/.test(file));
  const prefix = git(root, ["rev-parse", "--show-prefix"]).trimEnd();
  // Batch reads keep large projects fast. Git reports the byte size of each blob.
  const documents: Record<string, string> = {};
  if (docs.length) {
    if (docs.some((d) => d.includes("\n"))) fail("INVALID_PATH", "Newline in a spec path");
    const blobs = execFileSync("git", ["cat-file", "--batch"], {
      cwd: root,
      input: docs.map((d) => ref + ":" + prefix + d + "\n").join(""),
      maxBuffer: 128 * 1024 * 1024,
    });
    let offset = 0;
    for (const file of docs) {
      const end = blobs.indexOf(10, offset);
      const meta = blobs
        .subarray(offset, end)
        .toString()
        .match(/^[0-9a-f]+ blob (\d+)$/);
      if (!meta) fail("INVALID_BLOB", file);
      const length = Number(meta[1]);
      documents[file] = blobs.subarray(end + 1, end + 1 + length).toString();
      offset = end + 2 + length;
    }
  }
  return { version: 1, files: list, documents };
}

export interface Selection {
  staged?: boolean;
  base?: string;
  message?: string;
}
export function changes(root: string, selection: Selection) {
  if (selection.base && selection.staged) fail("FLAGS", "Select --staged or --base");
  if (selection.message && !selection.staged) fail("FLAGS", "--message needs --staged");
  git(root, ["rev-parse", "--show-toplevel"]);
  const head = gitIdentity(root).revision;
  const unborn = head === "unversioned";
  const commits: ChangeSet["commits"] = [];
  let base = unborn ? "" : head,
    files: string[];
  const common = ["diff", "--name-only", "--no-renames", "--relative"];
  if (selection.base) {
    const ref = revision(root, selection.base);
    base = git(root, ["merge-base", ref, "HEAD"]).trim();
    files = paths(root, [...common, base, "HEAD"]);
    for (const commit of git(root, ["rev-list", "--topo-order", ref + "..HEAD"])
      .trim()
      .split("\n")
      .filter(Boolean)) {
      const trailers = git(root, [
        "show",
        "-s",
        "--format=%(trailers:key=Spec-Unchanged,unfold)",
        commit,
      ]);
      commits.push({
        paths: paths(root, [
          "diff-tree",
          "--root",
          "--no-commit-id",
          "-r",
          "--no-renames",
          "--name-only",
          "--relative",
          commit,
        ]),
        reasons: reasons(trailers),
      });
    }
  } else if (selection.staged) {
    files = paths(root, [...common, "--cached"]);
    if (selection.message) {
      const msg = readFileSync(selection.message, "utf8");
      commits.push({
        paths: files,
        reasons: reasons(git(root, ["interpret-trailers", "--parse"], msg)),
      });
    }
  } else {
    files = unique([
      ...paths(root, [...common, ...(unborn ? ["--cached"] : ["HEAD"])]),
      ...paths(root, ["ls-files", "--others", "--exclude-standard"]),
    ]);
  }
  const before: Snapshot = base ? snapshot(root, base) : { version: 1, files: [], documents: {} };
  const after: Snapshot = selection.base
    ? snapshot(root, "HEAD")
    : selection.staged
      ? snapshot(root, "")
      : {
          version: 1,
          files: paths(root, ["ls-files", "--cached", "--others", "--exclude-standard"]),
          documents: canonical(root),
        };
  const diff: ChangeSet = { version: 1, paths: unique(files), commits };
  return { before, after, diff, base };
}
