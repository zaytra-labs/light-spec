import test from "node:test";
import assert from "node:assert/strict";
import { symlinkSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { check, init } from "../dist/cli/index.js";
import { zaytra } from "../dist/adapter-zaytra/index.js";
import { checkChanges, reasons } from "../dist/core/index.js";
import { fixture } from "./fixture.mjs";
const path = "src/shipping.mjs";
const spec = "specs/canonical/shipping.md";

test("SC-c001 init is repeatable and preserves existing hooks and ignore entries", (t) => {
  const { root, put, get, git, start } = fixture(t);
  start();
  put(".gitignore", "user-entry");
  const opts = { example: true, hooks: true, ci: true };
  const planned = init(root, { ...opts, dryRun: true });
  assert.ok(planned.changes.includes("lightspec.yml"));
  assert.equal(get(".gitignore"), "user-entry");
  assert.deepEqual(planned, init(root, opts));
  assert.deepEqual(init(root, opts).changes, []);
  assert.match(
    get(".github/workflows/lightspec.yml"),
    /node_modules\/\.bin\/lightspec specs validate/,
  );
  assert.match(get(".githooks/commit-msg"), /node_modules\/\.bin\/lightspec/);
  assert.equal(git("config", "core.hooksPath"), ".githooks");
  assert.equal(get(".gitignore"), "user-entry\nnode_modules/\n*.tgz\n.lightspec/\n");
  assert.deepEqual(
    planned.changes.filter((file) => file.startsWith("specs/")),
    [
      "specs/AGENTS.md",
      "specs/docs/index.md",
      "specs/schema/spec.schema.json",
      "specs/canonical/.gitkeep",
      "specs/canonical/shipping.md",
    ],
  );
  put(".githooks/commit-msg", "custom");
  assert.throws(() => init(root, opts), { code: "HOOK_CONFLICT" });
  assert.equal(get(".githooks/commit-msg"), "custom");
});
test("SC-c002 checks working tree, index, history and trailer ordering independently", (t) => {
  const { root, put, get, git, start, file } = fixture(t);
  start();
  init(root, { example: true });
  git("add", ".");
  assert.equal(check({ root, staged: true }).passed, true);
  git("commit", "-m", "Initial");
  const base = git("rev-parse", "HEAD");
  put(path, get(path) + "\n");
  git("add", path);
  put(spec, get(spec).replace("Shipping threshold", "Shipping limit"));
  assert.equal(check({ root }).passed, true);
  assert.equal(check({ root, staged: true }).passed, false);
  put("msg", "Refactor\n\nSpec-Unchanged: demo - formatting\n");
  assert.equal(check({ root, staged: true, message: file("msg") }).passed, true);
  git("commit", "-F", "msg");
  assert.equal(check({ root, base }).passed, true);
  put(path, get(path) + "\n");
  git("add", path);
  git("commit", "-m", "More whitespace");
  assert.equal(check({ root, base }).passed, false);
  git("commit", "--allow-empty", "-m", "Explain", "-m", "Spec-Unchanged: demo - same behavior");
  assert.equal(check({ root, base }).passed, true);
  assert.equal(check({ root, base }).recorded[0].reason, "same behavior");
  assert.deepEqual(reasons("Spec-Unchanged: demo - <reason>"), {});
});
test("SC-c003 enforces staged status claims and follows moved spec IDs", (t) => {
  const { root, put, get, git, start } = fixture(t);
  start();
  init(root, { example: true });
  put(spec, get(spec).replace("type: contract", "type: contract\nstatus: verified"));
  git("add", ".");
  assert.equal(check({ root, staged: true }).violations[0].code, "UNCONFIRMED_STATUS");
  assert.equal(check({ root, staged: true, structureOnly: true }).passed, true);
  git("commit", "-m", "Initial import");
  git("mv", spec, "specs/canonical/moved.md");
  assert.equal(check({ root, staged: true }).passed, true);
});
test("SC-c004 requires the new service composition in the same snapshot", () => {
  const before = { version: 1, files: [], documents: {} },
    after = { ...before, files: ["services/pay/src/api.ts"] };
  const data = { version: 1, paths: after.files, commits: [] };
  assert.equal(
    checkChanges(before, after, data, { diagnostics: zaytra.composition(after.files, data.paths) })
      .violations[0].code,
    "MISSING_COMPOSITION",
  );
  assert.equal(checkChanges(before, after, data).passed, true);
});
test("SC-c006 validates the indexed Markdown and implementation paths before a commit", (t) => {
  const { root, put, get, git, start } = fixture(t);
  start();
  init(root, { example: true });
  const valid = get(spec);
  put(spec, valid.replace("#### SC-free", "#### invalid"));
  git("add", ".");
  put(spec, valid);
  assert.throws(() => check({ root, staged: true }), { code: "HEADING" });
  put(spec, valid.replace(path, "src/quote.js"));
  git("add", spec);
  put("src/quote.js", "export const value = 123;");
  assert.throws(() => check({ root, staged: true }), { code: "MISSING_IMPLEMENTATION" });
  git("add", "src/quote.js");
  assert.equal(check({ root, staged: true }).passed, true);
  put("notes.md", "Draft");
  assert.throws(() => check({ root, staged: true, results: ".lightspec/results" }), {
    code: "NO_RESULTS",
  });
  put("untracked.test.mjs", "export const test = true;");
  assert.throws(() => check({ root, staged: true, results: ".lightspec/results" }), {
    code: "DIRTY_INDEX",
  });
});
test("SC-c005 projects nested inside Git use relative paths and never activate parent hooks", (t) => {
  const { root, file, put, git, start } = fixture(t);
  start();
  put("sub/.gitignore", "");
  assert.throws(() => init(file("sub"), { hooks: true }), { code: "NESTED_PROJECT" });
  init(file("sub"), { example: true });
  git("add", ".");
  git("commit", "-m", "Base");
  put("sub/" + path, "export const changed=true;");
  git("add", "sub/" + path);
  assert.deepEqual(check({ root: file("sub"), staged: true }).changed, [path]);
  assert.equal(check({ root: file("sub"), staged: true }).passed, false);
  assert.equal(check({ root }).passed, true);
});

test("SC-c012 generated hooks allow setup and reject invalid contracts from the first edit", (t) => {
  const { root, put, get, git, file, start } = fixture(t);
  start();
  init(root, { hooks: true });
  put("node_modules/.bin/placeholder", "");
  symlinkSync(resolve("dist/cli/main.js"), file("node_modules/.bin/lightspec"));
  const env = { ...process.env };
  delete env.LIGHT_SPEC_RESULTS;
  const commit = () =>
    execFileSync("git", ["commit", "-m", "Setup"], { cwd: root, env, stdio: "pipe" });
  git("add", ".");
  commit();
  init(root, { example: true });
  assert.match(get(spec), /  - src\/shipping\.mjs/);
  assert.match(get("tests/shipping.test.mjs"), /from "\.\.\/src\/shipping\.mjs"/);
  assert.match(get(path), /export const shipping/);
  put(spec, get(spec).replace("#### SC-free", "#### invalid"));
  git("add", ".");
  assert.throws(commit, (error) => error.stderr.toString().includes("HEADING"));
});
