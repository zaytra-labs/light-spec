import assert from "node:assert/strict";
import test from "node:test";
import { fingerprintFiles } from "../dist/cli/results.js";
import { createHash } from "node:crypto";
import { example } from "../dist/cli/init.js";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { init, identify, validate, coverage, scanProject } from "../dist/cli/index.js";
import { fixture } from "./fixture.mjs";

test("SC-x001 legacy settings cannot be silently replaced with defaults", (t) => {
  const { root, put } = fixture(t);
  put("light-spec.yml", "protocol: 1\nthresholds: {scenarios: 100}\n");
  assert.throws(() => init(root, { example: true }), /Migrate light-spec.yml/);
  assert.throws(() => validate({ root }), /Migrate light-spec.yml/);
});

test("SC-x008 fingerprints other stacks and ignores dependency trees with and without Git", (t) => {
  for (const useGit of [false, true]) {
    const { root, put, start, git } = fixture(t);
    if (useGit) start();
    init(root, { example: true });
    put(".gitignore", ".venv/\ncache/\n");
    put("src/.gitignore", "*.local\n");
    const id = () => identify(root, { protocol: 1 }).fingerprint;
    let before = id();
    put(".venv/lib/x.py", "generated");
    put("cache/fake.test.ts", 'test("SC-miss",run)');
    put("src/temp.local", "state");
    assert.equal(id(), before);
    assert.equal(scanProject(root, { protocol: 1 }).tests.length, 1);
    for (const file of [
      "requirements.txt",
      "pyproject.toml",
      "ui/App.vue",
      "lib/parser.c",
      "build/check.h",
      "go.mod",
      "Cargo.lock",
    ]) {
      put(file, "first");
      assert.notEqual(id(), before, file);
      before = id();
      put(file, "changed");
      assert.notEqual(id(), before, file);
      before = id();
    }
    if (useGit) {
      git("add", "-f", "cache/fake.test.ts");
      assert.notEqual(id(), before);
    }
  }
});
test("SC-x009 missing evidence has an actionable diagnostic and build is a valid source directory", (t) => {
  const { root, put, get } = fixture(t);
  init(root, { example: true });
  put("build/tool.c", "int main(void) {return 0;}");
  const path = "specs/canonical/shipping.md";
  put(path, get(path).replace(/^  - .+$/m, "  - build/tool.c"));
  assert.equal(validate({ root }).specs, 1);
  const check = spawnSync(
    process.execPath,
    ["dist/cli/main.js", "--root", root, "--json", "test", "check"],
    { encoding: "utf8" },
  );
  assert.equal(check.status, 2);
  assert.equal(JSON.parse(check.stderr).code, "NO_RESULTS");
  assert.match(check.stderr, /test run/);
  assert.doesNotMatch(check.stderr, /ENOENT/);
});
test("SC-t007 accepts a portable catalog and checks a new public operation relative to Git", (t) => {
  const { root, put, start, git } = fixture(t);
  start();
  put("lightspec.yml", "protocol: 1\nsurfaces: api.json\ntests:\n  catalog: catalog.json\n");
  put("specs/canonical/order.md", example.replace("src/shipping.mjs", "src/order.py"));
  put("src/order.py", "def order(): return 42\n");
  const source = "def test_threshold(): assert order() == 42\n";
  put("test.py", source);
  put(
    "catalog.json",
    JSON.stringify({
      version: 1,
      sources: { "test.py": createHash("sha256").update(source).digest("hex") },
      tests: [
        {
          file: "test.py",
          title: "threshold",
          scenarios: ["SC-free"],
          layer: "unit",
          surfaces: [],
          aspects: [],
          ui: [],
          browser: false,
          empty: false,
        },
      ],
    }),
  );
  put("api.json", JSON.stringify({ version: 1, operations: [] }));
  git("add", ".");
  git("commit", "-m", "Base");
  put(
    "api.json",
    JSON.stringify({
      version: 1,
      operations: [
        {
          id: "list",
          kind: "http",
          unitName: "order",
          unitKind: "module",
          sourceFile: "src/order.py",
        },
      ],
    }),
  );
  const { report } = coverage({ root, base: "HEAD", static: true });
  assert.equal(report.totals.linkedScenarios.covered, 1);
  assert.deepEqual(
    report.violations.map((v) => v.code),
    ["NEW_OPERATION_UNSPECIFIED", "NEW_OPERATION_UNTESTED"],
  );
});

test("SC-v004 the published fingerprint vector matches in Git and exported directories", (t) => {
  const v = JSON.parse(readFileSync("conformance/v1/fingerprint.json", "utf8"));
  for (const git of [false, true]) {
    const { root, put, start, file } = fixture(t);
    if (git) start();
    for (const [path, text] of Object.entries(v.files)) put(path, text);
    const config = { protocol: 1 };
    assert.deepEqual(fingerprintFiles(root, config), v.selected);
    assert.equal(identify(root, config).fingerprint, v.expected);
    put(".lightspec/external.json", v.external);
    assert.equal(
      identify(root, config, "local", "fixed", file(".lightspec/external.json")).fingerprint,
      v.withExternal,
    );
    const path = "specs/canonical/cost.md";
    put(path, v.files[path].replace("failed", "verified"));
    assert.equal(identify(root, config).fingerprint, v.expected);
    put(path, v.files[path].replace("failed", "retired"));
    assert.notEqual(identify(root, config).fingerprint, v.expected);
  }
});
