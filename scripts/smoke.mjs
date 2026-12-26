import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, realpathSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strict as assert } from "node:assert";
import { checkReporters } from "./runner-smoke.mjs";

const project = realpathSync(mkdtempSync(join(tmpdir(), "lightspec-package-")));
const env = { ...process.env };
for (const key of [
  "GITHUB_ACTIONS",
  "GITHUB_RUN_ID",
  "GITHUB_RUN_ATTEMPT",
  "GITHUB_REPOSITORY",
  "LIGHT_SPEC_RUN_ID",
  "LIGHT_SPEC_SPOOL",
  "LIGHT_SPEC_RESULTS",
  "LIGHT_SPEC_MODE",
  "LIGHT_SPEC_ROOT",
])
  delete env[key];
const run = (bin, args, extra = {}) =>
  execFileSync(bin, args, {
    cwd: project,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...env, ...extra },
  });
const git = (...args) => run("git", args);
const cli = join(project, "node_modules/.bin/lightspec");
const spec = (...args) => run(cli, args);
const check = (...args) => JSON.parse(spec("--json", ...args));
const get = (file) => readFileSync(join(project, file), "utf8");
const put = (file, data) => writeFileSync(join(project, file), data);
try {
  const [pack] = JSON.parse(
    execFileSync("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", project], {
      encoding: "utf8",
    }),
  );
  assert.equal(pack.name, "@zaytra/lightspec");
  assert.equal(pack.filename, `zaytra-lightspec-${pack.version}.tgz`);
  const names = pack.files.map((f) => f.path);
  for (const name of [
    "dist/cli/main.js",
    "dist/core/index.d.ts",
    "adapters/python/light_spec_unittest.py",
    "schemas/v1/run.schema.json",
    "LIGHT_SPEC.md",
    "protocol/v1/README.md",
    "conformance/v1/vectors.json",
    "conformance/v1/coverage.json",
    "NOTICE",
    "LICENSE",
    "README.md",
  ])
    assert.ok(names.includes(name), name);
  for (const path of names) {
    assert.match(
      path,
      /^(?:dist\/|adapters\/python\/light_spec_unittest\.py$|schemas\/v1\/|protocol\/v1\/|conformance\/v1\/|package\.json$|(?:LICENSE|NOTICE|LIGHT_SPEC\.md|README\.md|CHANGELOG\.md|SECURITY\.md)$)/,
    );
    assert.doesNotMatch(path, /node_modules|\.env|\.log$|\.tgz$/);
  }
  assert.ok(pack.unpackedSize < 1024 * 1024, "Unexpected package growth");
  put(
    "package.json",
    JSON.stringify({ name: "lightspec-smoke", type: "module", private: true, version: "0.0.0" }),
  );
  git("init", "-b", "main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.invalid");
  git("config", "commit.gpgsign", "false");
  run("npm", [
    "install",
    "--prefer-offline",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    "./" + pack.filename,
  ]);
  assert.ok(statSync(cli).mode & 0o111);
  assert.equal(spec("--version").trim(), pack.version);
  run(process.execPath, [
    "--input-type=module",
    "-e",
    'import {contracts} from "@zaytra/lightspec"; import {scanTests} from "@zaytra/lightspec/typescript"; import {validate} from "@zaytra/lightspec/cli"; if(!contracts.run||!scanTests||!validate)throw Error("Missing exports")',
  ]);
  put(
    "check-types.mts",
    `import { buildGraph, type Config, type SpecGraph } from "@zaytra/lightspec";
import { validate } from "@zaytra/lightspec/cli";
import { scanTests } from "@zaytra/lightspec/typescript";
import { recordExecution } from "@zaytra/lightspec/reporters/playwright";
const config: Config = { protocol: 1, thresholds: {scenarios: 90} };
const graph: SpecGraph = buildGraph({});
const test = scanTests("", "tests/sample.mjs");
const count: number = validate({ root: "." }).scenarios;
recordExecution({annotations: []}, {operation: "Query.shipping",status: "ok"});
`,
  );
  run(process.execPath, [
    join(project, "node_modules/typescript/bin/tsc"),
    "--module",
    "nodenext",
    "--target",
    "es2023",
    "--strict",
    "--noEmit",
    "check-types.mts",
  ]);
  check("init", "--hooks");
  git("add", ".");
  git("commit", "-m", "Set up hooks before writing the first contract");
  const initArgs = ["init", "--example", "--hooks", "--ci"];
  const preview = check(...initArgs, "--dry-run");
  assert.deepEqual(check(...initArgs), preview);
  assert.deepEqual(check(...initArgs).changes, []);
  assert.equal(check("specs", "validate").scenarios, 1);
  assert.equal(check("test", "check", "--static").passed, true);
  git("add", ".");
  assert.doesNotMatch(git("ls-files"), /node_modules|\.tgz/);
  assert.equal(check("lint", "language").passed, true);
  git("commit", "-m", "Initialize");
  const initial = git("rev-parse", "HEAD").trim();
  const doc = "specs/canonical/shipping.md",
    test = "tests/shipping.test.mjs";
  const results = ".lightspec/results";
  spec("test", "run", "--", process.execPath, "--test", "tests/shipping.test.mjs");
  assert.equal(check("test", "check", "--require-complete").passed, true);
  const previewStatus = check("specs", "record-results", results, "--dry-run");
  assert.equal(previewStatus.changes[0].to, "verified");
  assert.doesNotMatch(get(doc), /status:/);
  assert.deepEqual(check("specs", "record-results", results), previewStatus);
  assert.equal(check("specs", "record-results", results).changes.length, 0);
  git("add", doc);
  run("git", ["commit", "-m", "Record passing result"], { LIGHT_SPEC_RESULTS: results });
  spec("test", "run", "--", process.execPath, "--test", "tests/shipping.test.mjs");
  assert.equal(
    check("specs", "check-changes", "--base", initial, "--results", results).passed,
    true,
  );
  const original = get(test);
  put(test, original.replace("shipping(50)", "shipping(49)"));
  const stale = spawnSync(cli, ["specs", "record-results", results], {
    cwd: project,
    env,
    encoding: "utf8",
  });
  assert.equal(stale.status, 2);
  assert.match(stale.stderr, /STALE_RESULTS/);
  const failing = spawnSync(cli, ["test", "run", "--", process.execPath, "--test", test], {
    cwd: project,
    env,
    encoding: "utf8",
  });
  assert.equal(failing.status, 1, failing.stderr);
  assert.equal(check("specs", "record-results", results).changes[0].to, "degraded");
  put(test, original);
  if (process.argv.includes("--runners")) checkReporters(project);
  console.log(
    "Packed " +
      pack.name +
      "@" +
      pack.version +
      " passed a clean consumer install, hooks, status and stale-result checks.",
  );
} finally {
  rmSync(project, { recursive: true, force: true });
}
