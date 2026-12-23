import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
export function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "light-spec-test-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = (p) => join(root, p);
  function put(p, content) {
    mkdirSync(dirname(file(p)), { recursive: true });
    writeFileSync(file(p), content);
  }
  const get = (p) => readFileSync(file(p), "utf8");
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  const start = () => {
    git("init", "-b", "main");
    git("config", "user.name", "Test");
    git("config", "user.email", "test@example.invalid");
    git("config", "commit.gpgsign", "false");
  };
  return { root, file, put, get, git, start };
}
