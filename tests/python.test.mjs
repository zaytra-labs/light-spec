import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import { coverage, runCommand, init } from "../dist/cli/index.js";
import { exportCatalog } from "../dist/cli/project.js";
import { fixture } from "./fixture.mjs";

const producer = resolve("adapters/python/light_spec_unittest.py");
const input = "test_price.py";
const source = readFileSync("examples/api/" + input, "utf8");
const command = ["python3", "-I", "-B", producer];
function catalog(root) {
  return JSON.parse(
    execFileSync(command[0], [...command.slice(1), "catalog", input], {
      cwd: root,
      encoding: "utf8",
    }),
  );
}
function setup(t) {
  const box = fixture(t);
  for (const file of [
    "light-spec.yml",
    "api.json",
    "catalog.json",
    "pricing.py",
    "schema.graphql",
    input,
    "specs/canonical/price.md",
  ])
    box.put(file, readFileSync("examples/api/" + file));
  return box;
}

test("SC-x011 renamed or missing Python tests invalidate catalog links before execution", (t) => {
  const { root, put, file } = setup(t);
  const check = () => coverage({ root, static: true }).report;
  assert.equal(check().totals.linkedScenarios.percentage, 100);
  assert.deepEqual(catalog(root), JSON.parse(readFileSync(file("catalog.json"))));
  put(input, source.replace("test_two_units", "test_two_items"));
  assert.throws(check, { code: "STALE_CATALOG" });
  const current = catalog(root);
  assert.equal(current.tests[0].title, "test_two_items");
  put("catalog.json", JSON.stringify(current));
  assert.equal(check().passed, true);
  put("test_new.py", "raise Exception('never execute a static input')");
  assert.throws(check, { code: "STALE_CATALOG" });
  renameSync(file("test_new.py"), file("other.py"));
  renameSync(file(input), file("old.py"));
  assert.throws(check, { code: "STALE_CATALOG" });
});

test("SC-t010 Python discovery is static and actual observations alone can verify a contract", (t) => {
  const { root, put } = setup(t);
  put(input, "raise Exception('must not execute')\n" + source);
  assert.equal(catalog(root).tests[0].title, "test_two_units");
  const run = () =>
    runCommand(root, { protocol: 1, requiredParts: ["python"] }, { runner: "external" }, [
      ...command,
      "run",
      input,
    ]);
  const check = () => coverage({ root, requireComplete: true });
  put(input, source);
  assert.equal(run(), 0);
  assert.equal(check().proposal.changes[0].to, "verified");
  put(input, source.replace("    def test_", '    @unittest.skip("pending")\n    def test_'));
  const disabled = catalog(root);
  assert.equal(disabled.tests.length, 0);
  put("catalog.json", JSON.stringify(disabled));
  assert.equal(coverage({ root, static: true }).report.totals.linkedScenarios.covered, 0);
  assert.equal(run(), 0);
  assert.equal(check().proposal.changes.length, 0);
  put(input, source.replace("total, 10", "total, 11"));
  put("catalog.json", JSON.stringify(catalog(root)));
  assert.equal(run(), 1);
  assert.equal(check().proposal.changes[0].to, "failed");
});

test("SC-v005 portable file catalogs require source digests and can be re-exported", (t) => {
  const { root, put } = fixture(t);
  init(root, { example: true });
  const plain = { protocol: 1 };
  const config = { ...plain, tests: { catalog: "tests.json" } };
  const data = exportCatalog(root, plain);
  assert.deepEqual(Object.keys(data.sources), ["tests/shipping.test.mjs"]);
  put("tests.json", JSON.stringify(data));
  assert.deepEqual(exportCatalog(root, config), JSON.parse(JSON.stringify(data)));
  for (const sources of [undefined, {}, { "tests/shipping.test.mjs": "0".repeat(64) }]) {
    put("tests.json", JSON.stringify({ ...data, sources }));
    assert.throws(() => exportCatalog(root, config), { code: "STALE_CATALOG" });
  }
});
