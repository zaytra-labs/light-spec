import test from "node:test";
import assert from "node:assert/strict";
import {
  buildGraph,
  analyze,
  combineRuns,
  contracts,
  nextStatus,
  operationKey,
  proposeStatuses,
} from "../dist/core/index.js";
import { zaytra } from "../dist/adapter-zaytra/index.js";
import { scanTests, readTags } from "../dist/adapter-typescript/index.js";
import { example, exampleTest } from "../dist/cli/init.js";

const file = "tests/shipping.test.mjs",
  title = "SC-free shipping is free at the threshold";
const doc = "specs/canonical/shipping.md";
const graph = buildGraph({
  [doc]: example.replace("type: contract", "type: contract\napi: [Query.shipping]"),
});
const tests = scanTests(exampleTest, file);
const sample = { file, title, mode: "default", status: "passed", executions: [] };
const identity = {
  revision: "abc",
  topology: "local",
  fingerprint: "a".repeat(64),
  runId: "ci",
  attempt: 1,
};
const run = { identity, version: 1, runner: "node", part: "one", complete: true, tests: [sample] };
const evidence = combineRuns([run]);
const op = {
  id: "Query.shipping",
  sourceFile: "src/api.graphql",
  kind: "graphql:admin:query",
  unitName: "orders",
  unitKind: "service",
  aliases: ["shipping"],
};
const check = (data = {}) => analyze({ graph, tests, config: { protocol: 1 }, ...data });
const codes = (r) => r.violations.map((v) => v.code);
const make = (...rows) => combineRuns([{ ...run, tests: rows }]);

test("SC-t001 parses active literal metadata, wrappers, context and skipped scopes without executing code", () => {
  const code = `
  // test("SC-fake", run)
  test.skip("SC-skip", run);
  it.todo("SC-todo");
  describe("ignored",()=>{test("SC-omit", run);test.fixme(true)});
  test("SC-void empty",()=>{});
  test("SC-wrap", withDatabase(async()=>{ await check() }), 12000);
  test("context",async t=>{await t.test("SC-nest",run)});
  describeSurface({surface:"Query.orders"},()=>{zaytraTest({sc:"SC-abcd",title:"loads",aspect:"happy-path"},run)});
  for(const name of ["SC-tabl","SC-loop"])test(name,run);
  test("SC-good", {annotation:{type:"light-spec:sc",description:"SC-link"}},run);
  test("base:SC-only",run);
  throw new Error("never execute")
 `;
  assert.ok(!scanTests(code, file).some((t) => t.scenarios.includes("SC-abcd")));
  const rows = scanTests(code, file, "unit", false, undefined, zaytra.scanner);
  assert.deepEqual(rows.flatMap((r) => r.scenarios).sort(), [
    "SC-abcd",
    "SC-good",
    "SC-link",
    "SC-loop",
    "SC-nest",
    "SC-tabl",
    "SC-void",
    "SC-wrap",
  ]);
  assert.equal(rows.find((t) => t.title === "SC-void empty").empty, true);
  assert.equal(rows.find((t) => t.title === "SC-wrap").empty, false);
  assert.deepEqual(rows.find((t) => t.title === "SC-abcd loads").surfaces, ["Query.orders"]);
});
test("SC-t002 empty declarations and unknown IDs cannot satisfy gates", () => {
  const { report } = check({
    tests: scanTests('test("SC-free",()=>{});test("SC-miss",run)', file),
    config: { protocol: 1, thresholds: { scenarios: 80 } },
  });
  assert.equal(report.totals.linkedScenarios.covered, 0);
  assert.deepEqual(codes(report), ["DANGLING_SCENARIO", "THRESHOLD"]);
});
test("SC-t003 checks the actual file and title and refuses stale or empty declarations", () => {
  for (const [entries, result] of [
    [tests, { ...sample, file: "different.test.ts" }],
    [tests, { ...sample, title: "SC-free another case" }],
    [[{ ...tests[0], empty: true }], sample],
    [tests, { ...sample, scenarios: ["SC-else"] }],
  ]) {
    const { report, outcomes } = check({ tests: entries, evidence: make(result) });
    assert.equal(report.complete, false);
    assert.equal(outcomes.get("SC-free"), "unrun");
    assert.equal(report.totals.scenarios.covered, 0);
  }
  const { report } = check({ evidence: make({ ...sample, title: "pricing > " + title }) });
  assert.equal(report.totals.scenarios.covered, 1);
  assert.equal(report.complete, true);
});
test("SC-t004 does not confuse incidental calls, failed alignment or expected errors", () => {
  const call = { operation: "Query.shipping", status: "error", httpStatus: 403 };
  const options = { operations: [op], tests: [{ ...tests[0], surfaces: ["shipping"] }] };
  const missing = check({ ...options, evidence }).report;
  assert.ok(codes(missing).includes("RUNTIME_ALIGNMENT"));
  assert.equal(missing.totals.scenarios.covered, 0);
  const observed = make({ ...sample, executions: [call] });
  const passed = check({ ...options, evidence: observed }).report;
  assert.equal(passed.operations[0].covered, true);
  assert.equal(passed.operations[0].specified, true);
  const incidental = check({ operations: [op], evidence: observed }).report;
  assert.equal(incidental.operations[0].executed, true);
  assert.equal(incidental.operations[0].covered, false);
});
test("SC-t005 requires all browser modes and uses only attached JSDoc", () => {
  const issues = [];
  const ui = readTags(
    "page.tsx",
    '/** @e2e UI-free — Payment */\nexport const fake="/** @e2e UI-fake — Fake */"',
    issues,
  ).declarations;
  assert.equal(ui.length, 1);
  assert.deepEqual(issues, []);
  const options = {
    ui,
    tests: [{ ...tests[0], layer: "e2e", browser: true, ui: ["UI-free"] }],
    config: {
      protocol: 1,
      requiredModes: { [file]: ["default", "cache"] },
      thresholds: { ui: 100 },
    },
  };
  const partial = check({ ...options, evidence }).report;
  assert.equal(partial.totals.ui.covered, 0);
  assert.equal(partial.complete, false);
  const identified = { ...sample, ui: ["UI-free"] };
  const cached = { ...identified, mode: "cache" };
  assert.equal(check({ ...options, evidence: make(sample, cached) }).report.totals.ui.covered, 0);
  assert.equal(
    check({ ...options, evidence: make(identified, cached) }).report.totals.ui.covered,
    1,
  );
});
test("SC-t006 evaluates raw thresholds, explicit exclusions and new operations", () => {
  const ops = Array.from({ length: 5 }, (_, i) => ({ ...op, id: "op" + i, aliases: [] }));
  const options = {
    graph: buildGraph({ [doc]: example }),
    operations: ops,
    tests: [{ ...tests[0], surfaces: ["op0", "op1", "op2", "op3"] }],
  };
  assert.equal(
    check({ ...options, config: { protocol: 1, thresholds: { graphql: 80 } } }).report.passed,
    true,
  );
  assert.deepEqual(
    codes(check({ ...options, config: { protocol: 1, thresholds: { graphql: 80.01 } } }).report),
    ["THRESHOLD"],
  );
  assert.deepEqual(
    codes(check({ ...options, newOperations: new Set([operationKey(ops[4])]) }).report),
    ["NEW_OPERATION_UNSPECIFIED", "NEW_OPERATION_UNTESTED"],
  );
  const allIgnored = check({
    ...options,
    config: {
      protocol: 1,
      thresholds: { graphql: 80 },
      ignore: [{ target: "op*", reason: "fixture" }],
    },
  }).report;
  assert.equal(allIgnored.totals.graphql.percentage, null);
  assert.deepEqual(codes(allIgnored), ["EMPTY_METRIC"]);
});
test("SC-t008 statically disabled tests do not invalidate otherwise complete runs", () => {
  const disabled = {
    ...sample,
    status: "skipped",
    title: "SC-skip disabled",
    scenarios: ["SC-skip"],
    ui: ["UI-skip"],
  };
  const { report, outcomes } = check({ evidence: make(sample, disabled), requireComplete: true });
  assert.equal(report.complete, true);
  assert.equal(report.passed, true);
  assert.equal(outcomes.has("SC-skip"), false);
  assert.equal(check({ evidence: make(disabled) }).report.complete, false);
});
test("SC-r001 merges parts deterministically and rejects conflicting attempts, identities and duplicates", () => {
  const other = { ...run, part: "two", tests: [{ ...sample, status: "failed" }] };
  for (const value of [
    { attempt: 2 },
    { fingerprint: "f".repeat(64) },
    { topology: "distributed" },
    { runId: "other" },
    { revision: "def" },
    { tree: "new" },
  ])
    assert.throws(() => combineRuns([run, { ...other, identity: { ...identity, ...value } }]), {
      code: "MIXED_RUNS",
    });
  assert.throws(() => combineRuns([run, run]), { code: "DUPLICATE_PART" });
  assert.throws(() => combineRuns([]), { code: "NO_RESULTS" });
  assert.throws(() => combineRuns([{ ...run, version: 2 }]), { code: "INVALID_DATA" });
  assert.equal(combineRuns([run], ["one", "two"]).complete, false);
  const merged = combineRuns([run, other]);
  assert.deepEqual(merged, combineRuns([other, run]));
  assert.equal(check({ evidence: merged }).outcomes.get("SC-free"), "failed");
});
test("SC-r002 applies status transitions only to owned scenarios with sufficient evidence", () => {
  for (const current of [undefined, "verified", "failed", "degraded", "retired"]) {
    for (const list of [[], ["skipped"], ["unrun"], ["passed", "unrun"]])
      assert.equal(
        nextStatus(current, list, true),
        current === "verified" && list.includes("unrun") ? undefined : current,
      );
    assert.equal(nextStatus(current, ["passed"], false), current);
    assert.equal(
      nextStatus(current, ["passed"], true),
      current === "retired" ? "retired" : "verified",
    );
    assert.equal(
      nextStatus(current, ["failed", "passed"], false),
      current === "retired"
        ? "retired"
        : current === "degraded" || current === "verified"
          ? "degraded"
          : "failed",
    );
  }
  const { outcomes, report } = check({ evidence });
  assert.equal(contracts.report.parse(report).passed, true);
  const shared = buildGraph({
    [doc]: example,
    "specs/canonical/cart.md":
      "---\nid: cart\ntype: library\ntitle: Cart\nincludes:\n  - spec: demo\n    ref: '[[specs/canonical/shipping]]'\n---\n",
  });
  const result = check({ graph: shared, evidence });
  assert.equal(result.report.totals.scenarios.total, 1);
  assert.deepEqual(
    proposeStatuses(shared, evidence, result.outcomes).changes.map((c) => c.id),
    ["demo"],
  );
  const proposal = proposeStatuses(graph, evidence, outcomes);
  assert.equal(contracts.proposal.parse(proposal).changes[0].to, "verified");
  assert.equal(
    proposeStatuses(graph, { ...evidence, complete: false }, outcomes).changes.length,
    0,
  );
});
test("SC-r003 skips and interruptions block completeness and timeouts count as failures", () => {
  const result = (status) =>
    check({ evidence: make({ ...sample, status }), requireComplete: true });
  assert.equal(result("skipped").report.complete, false);
  assert.equal(result("interrupted").outcomes.get("SC-free"), "unrun");
  assert.ok(codes(result("interrupted").report).includes("INCOMPLETE_RUN"));
  assert.equal(result("timedOut").outcomes.get("SC-free"), "failed");
});

test("SC-t009 Playwright suite paths disambiguate equal titles and reject the wrong group", () => {
  const paths = [
    ["Prices", "Retail"],
    ["Prices", "Wholesale"],
  ];
  const declarations = paths.map((suites) => ({ ...tests[0], suites }));
  const rows = paths.map((suites) => ({ ...sample, suites }));
  const analyzeRows = (...results) =>
    check({ tests: declarations, evidence: make(...results), requireComplete: true });
  assert.equal(analyzeRows(...rows).report.complete, true);
  assert.ok(codes(analyzeRows(sample).report).includes("AMBIGUOUS_TEST"));
  const wrong = analyzeRows(rows[0], { ...sample, suites: ["Wholesale"] }).report;
  assert.equal(wrong.complete, false);
  assert.ok(codes(wrong).includes("UNLINKED_RESULT"));
});
