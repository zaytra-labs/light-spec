import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  coverage,
  createBundle,
  validate,
  sync,
  projectGraph,
  init,
  identify,
  loadResults,
} from "../dist/cli/index.js";
import { compose, contracts } from "../dist/core/index.js";
import { scaffold } from "../dist/cli/scaffold.js";
import { differences } from "../scripts/compare-static.mjs";
import { fixture } from "./fixture.mjs";
const read = (path) => readFileSync("examples/" + path, "utf8");

test("SC-x001 the example project and portable catalog have executable links", () => {
  assert.equal(validate({ root: resolve("examples/node") }).scenarios, 1);
  for (const name of ["node", "api"]) {
    const { report } = coverage({ root: resolve("examples", name), static: true });
    assert.equal(report.passed, true);
    assert.equal(report.totals.linkedScenarios.percentage, 100);
  }
  const result = scaffold({ root: resolve("examples/api") }, "Query.price", {
    withQuery: true,
    dryRun: true,
  });
  assert.match(result.files[0].content, /test.fixme/);
  assert.match(result.files[1].content, /price\(quantity: \$quantity\)/);
});
test("SC-x002 the example client consumes the exact published provider bundle", (t) => {
  const { root, put } = fixture(t);
  const bundle = createBundle(resolve("examples/provider"), "shop");
  assert.deepEqual(bundle, JSON.parse(read("consumer/vendor/shop.json")));
  for (const item of ["light-spec.yml", "vendor/shop.json", "specs/canonical/cart.md"])
    put(item, read("consumer/" + item));
  sync(root, { protocol: 1, system: { namespace: "shop", bundle: "vendor/shop.json" } });
  assert.match(compose(projectGraph({ root }), "cart"), /shop:SC-free/);
  assert.equal(bundle.files.length, 2);
});
test("SC-x005 the CLI exports reusable manifests without leaking internal targets", (t) => {
  const { root, put, file } = fixture(t);
  init(root, { example: true });
  const op = {
    id: "quote",
    unitName: "shop",
    unitKind: "service",
    kind: "http",
    sourceFile: "api.json",
  };
  put(
    "api.json",
    JSON.stringify({ version: 1, operations: [op, { ...op, id: "draft", internal: true }] }),
  );
  const invoke = (...flags) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [
          "dist/cli/main.js",
          "--root",
          root,
          "--surfaces",
          file("api.json"),
          "test",
          "inventory",
          ...flags,
        ],
        { encoding: "utf8" },
      ),
    );
  const limited = contracts.surfaces.parse(invoke());
  assert.deepEqual(limited.operations, [op]);
  assert.equal(limited.specs[0].key, "demo");
  const all = contracts.surfaces.parse(invoke("--include-internal"));
  assert.equal(all.operations.length, 2);
  put("export.json", JSON.stringify(limited));
  assert.equal(
    coverage({ root, static: true, surfaces: file("export.json") }).report.operations.length,
    1,
  );
});
test("SC-x006 compares static links even when totals stay unchanged", () => {
  const { report } = coverage({ root: resolve("examples/api"), static: true });
  const other = structuredClone(report);
  assert.deepEqual(differences(report, other), []);
  other.scenarios[0].unitTests = ["another.py"];
  assert.deepEqual(differences(report, other), ["scenario SC-pair"]);
  other.hasRuntimeReport = true;
  assert.throws(() => differences(report, other), /static report/);
});
test("SC-x003 native reports cannot survive changed inputs, foreign titles or interrupted writes", (t) => {
  const { root, put, get, file } = fixture(t);
  init(root, { example: true });
  const config = { protocol: 1 };
  const identity = identify(root, config);
  const result = {
    version: 1,
    identity,
    runner: "node",
    part: "one",
    complete: true,
    tests: [
      {
        file: "tests/shipping.test.mjs",
        title: "SC-free wrong",
        status: "passed",
        mode: "default",
        executions: [],
      },
    ],
  };
  const report = ".light-spec/results/one.json";
  put(report, JSON.stringify(result));
  assert.deepEqual(coverage({ root, results: report }).proposal.changes, []);
  const manifest = ".light-spec/extern.json";
  put(manifest, JSON.stringify({ version: 1, operations: [] }));
  result.identity = identify(root, config, "local", identity.runId, file(manifest));
  put(report, JSON.stringify(result));
  const options = { root, results: report, surfaces: file(manifest) };
  assert.deepEqual(coverage(options).proposal.changes, []);
  assert.throws(() => loadResults(root, config, report), { code: "STALE_RESULTS" });
  put(manifest, get(manifest) + "\n");
  assert.throws(() => coverage(options), { code: "STALE_RESULTS" });
  put(report, JSON.stringify({ ...result, identity }));
  put("tests/shipping.test.mjs", get("tests/shipping.test.mjs") + "\n");
  assert.throws(() => loadResults(root, config, report), { code: "STALE_RESULTS" });
  put(report + ".pending", "partial");
  assert.throws(() => loadResults(root, config, report), { code: "PENDING" });
});
test("SC-x004 a partial report cannot promote a document with a matching title", (t) => {
  const { root, put } = fixture(t);
  init(root, { example: true });
  const identity = identify(root, { protocol: 1 });
  const report = {
    version: 1,
    identity,
    runner: "node",
    part: "node",
    complete: false,
    tests: [
      {
        file: "tests/shipping.test.mjs",
        title: "SC-free shipping is free at the threshold",
        status: "passed",
        mode: "default",
        executions: [],
      },
    ],
  };
  put(".light-spec/results/node.json", JSON.stringify(report));
  const result = coverage({ root, results: ".light-spec/results" });
  assert.equal(result.report.complete, false);
  assert.equal(result.report.totals.scenarios.covered, 1);
  assert.deepEqual(result.proposal.changes, []);
});
