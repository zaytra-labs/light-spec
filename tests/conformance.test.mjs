import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import Ajv from "ajv/dist/2020.js";
import {
  contracts,
  parseSpec,
  combineRuns,
  nextStatus,
  buildGraph,
  analyze,
  proposeStatuses,
} from "../dist/core/index.js";
import { scanTests } from "../dist/adapter-typescript/index.js";
import { example, exampleTest } from "../dist/cli/init.js";

const vectors = JSON.parse(readFileSync("conformance/v1/vectors.json", "utf8"));
const path = "specs/canonical/shipping.md";
const identity = {
  revision: "example",
  topology: "local",
  fingerprint: "a".repeat(64),
  runId: "ci",
  attempt: 1,
};
const file = "tests/shipping.test.mjs";
const tests = scanTests(exampleTest, file);
const result = { file, title: tests[0].title, mode: "default", status: "passed", executions: [] };
const run = { version: 1, identity, runner: "node", part: "one", complete: true, tests: [result] };
test("SC-v001 executes published protocol vectors", () => {
  for (const item of vectors.documents) {
    const parse = () => parseSpec(path, item.source);
    if (item.error) assert.throws(parse, { code: item.error }, item.case);
    else {
      const doc = parse();
      assert.deepEqual(
        {
          id: doc.key,
          rules: doc.rules.map((r) => r.id),
          scenarios: doc.rules.flatMap((r) => r.scenarios.map((s) => s.id)),
        },
        item.expected,
      );
    }
  }
  for (const v of vectors.transitions)
    assert.equal(nextStatus(v.current ?? undefined, v.outcomes, v.complete) ?? null, v.next);
  for (const v of vectors.reports) {
    const read = () =>
      combineRuns(
        v.received.map((part) => ({ ...run, part })),
        v.parts,
      );
    if (v.error) assert.throws(read, { code: v.error });
    else assert.equal(read().complete, v.complete);
  }
});
test("SC-v003 publishes end-to-end decisions that can be replayed without a scanner", () => {
  const v = JSON.parse(readFileSync("conformance/v1/coverage.json", "utf8"));
  const graph = buildGraph({ [v.path]: v.source });
  const config = contracts.config.parse(v.config);
  const { tests } = contracts.catalog.parse(v.catalog);
  const { operations } = contracts.surfaces.parse(v.surfaces);
  for (const { name, override, expected } of v.cases) {
    const run = { ...v.run, tests: [{ ...v.run.tests[0], ...override }] };
    const evidence = combineRuns([run], config.requiredParts);
    const { report, outcomes } = analyze({ graph, config, tests, operations, ui: v.ui, evidence });
    const proposal = proposeStatuses(graph, { ...evidence, complete: report.complete }, outcomes);
    assert.deepEqual(
      {
        complete: report.complete,
        passed: report.passed,
        covered: ["scenarios", "operations", "ui"].map((key) => report.totals[key].covered),
        proposed: proposal.changes[0]?.to ?? null,
        codes: report.violations.map(({ code }) => code).sort(),
      },
      expected,
      name,
    );
  }
});
test("SC-v002 validates portable payloads against every published JSON Schema", () => {
  const graph = buildGraph({ [path]: example }),
    config = { protocol: 1, specLanguage: "en" },
    evidence = combineRuns([run]);
  const { report, outcomes } = analyze({ graph, config, tests, evidence });
  const data = {
    frontmatter: graph.documents[0].frontmatter,
    document: graph.documents[0],
    graph,
    surfaces: { version: 1, operations: [] },
    catalog: { version: 1, tests },
    result,
    run,
    proposal: proposeStatuses(graph, evidence, outcomes),
    report,
    snapshot: { version: 1, files: [path], documents: { [path]: example } },
    changes: { version: 1, paths: [path], commits: [] },
    config,
  };
  assert.deepEqual(Object.keys(graph).sort(), ["documents", "version"]);
  assert.deepEqual(Object.keys(graph.documents[0]).sort(), ["frontmatter", "key", "path", "rules"]);
  assert.equal(
    contracts.frontmatter.safeParse({
      ...data.frontmatter,
      includes: [{ spec: "other:demo", ref: "[[specs/canonical/shipping]]" }],
    }).success,
    false,
  );
  assert.equal(readdirSync("schemas/v1").length, Object.keys(contracts).length);
  const ajv = new Ajv({ strict: false, allErrors: true });
  const ids = new Set();
  for (const key of Object.keys(contracts)) {
    const schema = JSON.parse(readFileSync("schemas/v1/" + key + ".schema.json", "utf8"));
    assert.equal(
      new URL(schema.$id).pathname.endsWith("/schemas/v1/" + key + ".schema.json"),
      true,
    );
    assert.ok(!ids.has(schema.$id));
    ids.add(schema.$id);
    const validate = ajv.compile(schema);
    const payload = JSON.parse(JSON.stringify(data[key]));
    assert.equal(validate(payload), true, key + JSON.stringify(validate.errors));
    assert.equal(contracts[key].safeParse(payload).success, true, key);
    if ("version" in payload) assert.equal(validate({ ...payload, version: 10 }), false, key);
  }
  for (const file of [
    "specs/schema/spec.schema.json",
    "examples/node/specs/schema/spec.schema.json",
  ]) {
    const ref = JSON.parse(readFileSync(file, "utf8"));
    assert.ok(ids.has(new URL(ref.$ref, ref.$id).href));
    const validate = ajv.compile(ref);
    assert.equal(validate(data.frontmatter), true);
    assert.equal(validate({ ...data.frontmatter, id: "bad" }), false);
  }
});
