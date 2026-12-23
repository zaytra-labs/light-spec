import {
  fail,
  unique,
  type SpecGraph,
  type Operation,
  type TestCase,
  type TestResult,
  type Config,
  type Violation,
} from "./contracts.js";
import type { Evidence, Outcome } from "./evidence.js";

export interface UiTag {
  file: string;
  line: number;
  id: string;
  title: string;
  scope?: string;
}
export interface CoveragePolicy {
  groups?: Record<string, string>;
  allowEmptyMetrics?: boolean;
  allowUnknownApi?: boolean;
  operationReference?: (event: TestResult["executions"][number]) => string;
}
export interface CoverageInput {
  policy?: CoveragePolicy;
  graph: SpecGraph;
  tests: TestCase[];
  config: Config;
  operations?: Operation[];
  ui?: UiTag[];
  evidence?: Evidence;
  newOperations?: Set<string>;
  diagnostics?: Violation[];
  requireComplete?: boolean;
}

export function operationKey(op: Operation) {
  return JSON.stringify([op.unitKind, op.unitName, op.kind, op.id]);
}
function lookup(operations: Operation[]) {
  const byName = new Map<string, Operation[]>(),
    keys = new Set<string>();
  for (const op of operations) {
    const key = operationKey(op);
    if (keys.has(key)) fail("DUPLICATE_OPERATION", key);
    keys.add(key);
    for (const name of unique([op.id, ...(op.aliases ?? [])])) {
      const entries = byName.get(name) ?? [];
      entries.push(op);
      byName.set(name, entries);
    }
  }
  return (name: string, unit?: string) => {
    const candidates = byName.get(name) ?? [];
    const exact = candidates.filter((o) => o.id === name);
    const items = exact.length ? exact : candidates;
    if (items.length <= 1) return items[0];
    const scoped = items.filter((o) => o.unitName === unit);
    if (scoped.length === 1) return scoped[0];
    fail("AMBIGUOUS_OPERATION", name);
  };
}

function ratio<T>(items: T[], matches: (item: T) => boolean, ignored?: (item: T) => boolean) {
  const active = ignored ? items.filter((i) => !ignored(i)) : items;
  const covered = active.filter(matches).length;
  return {
    covered,
    total: items.length,
    ignored: items.length - active.length,
    percentage: active.length ? Math.round((covered * 1000) / active.length) / 10 : null,
  };
}

function isFailure(test: TestResult) {
  return test.status === "failed" || test.status === "timedOut";
}
function matchesTitle(t: TestCase, r: TestResult) {
  if (
    r.suites &&
    (r.suites.length !== (t.suites?.length ?? 0) || r.suites.some((s, i) => s !== t.suites?.[i]))
  )
    return false;
  if (t.title === r.title || r.title.endsWith(" " + t.title)) return true;
  if (!t.parameterized || !t.scenarios.length) return false;
  // An expanded parameter may change a placeholder, never the surrounding literal title or ID.
  const pattern = t.title
    .split(/(%[sidjofp#]|\$[\w.]+|_)/g)
    .map((part, i) => (i % 2 ? ".+?" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
    .join("");
  return (
    new RegExp("(?:^| )" + pattern + "$").test(r.title) &&
    t.scenarios.every((id) => new RegExp("\\b" + id + "\\b").test(r.title))
  );
}
export function analyze(input: CoverageInput) {
  const { graph, config, evidence } = input;
  const violations = [...(input.diagnostics ?? [])];
  const issue = (code: string, message: string) => violations.push({ code, message });
  const ignored = (...keys: string[]) =>
    config.ignore?.find((i) =>
      keys.some(
        (key) =>
          key === i.target ||
          (i.target.includes("*") &&
            new RegExp(
              "^" +
                i.target
                  .split("*")
                  .map((piece) => piece.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
                  .join(".*") +
                "$",
            ).test(key)),
      ),
    )?.reason;
  const docs = graph.documents.filter((s) => s.layer === "project");
  const specs = docs.map((d) => ({
    ...d.frontmatter,
    path: d.path,
    api: d.frontmatter.api ?? [],
    requirementCount: d.rules.length,
    scenarioIds: d.rules.flatMap((r) => r.scenarios.map((s) => s.id)),
  }));
  const active = docs.filter((s) => s.frontmatter.status !== "retired");
  const allScenarios = active.flatMap((d) =>
    d.rules.flatMap((r) =>
      r.scenarios.map((s) => ({ ...s, requirementId: r.id, specId: d.key, specPath: d.path })),
    ),
  );
  const known = new Map(allScenarios.map((s) => [s.id, s]));
  const declaredUi = new Set<string>();
  for (const tag of input.ui ?? []) {
    if (tag.id.startsWith("SC-") && !known.has(tag.id))
      issue("UNKNOWN_UI_SCENARIO", tag.file + ": " + tag.id);
    if (tag.id.startsWith("UI-") && declaredUi.has(tag.id)) issue("DUPLICATE_UI", tag.id);
    declaredUi.add(tag.id);
  }
  const ops = (input.operations ?? []).filter(
    (op) => !op.internal || config.includeInternalWorkflows,
  );
  const resolve = lookup(ops);
  const registered = lookup(input.operations ?? []);
  const named = new Map<Operation, string[]>();
  for (const spec of active) {
    for (const id of spec.frontmatter.api ?? []) {
      const op = resolve(id, spec.frontmatter.service);
      if (op) named.set(op, [...(named.get(op) ?? []), spec.key]);
      else if (
        !input.policy?.allowUnknownApi &&
        input.operations &&
        !registered(id, spec.frontmatter.service)
      )
        issue("UNKNOWN_API", spec.path + ": " + id);
    }
  }
  const tests = input.tests.filter((t) => !ignored(t.file));
  const activeTests = tests.filter((t) => !t.empty);
  const targets = new Map<TestCase, Operation[]>();
  for (const t of tests) {
    for (const id of t.scenarios)
      if (!known.has(id) && config.failOnDanglingScenarios !== false)
        issue("DANGLING_SCENARIO", t.file + ": " + id);
    for (const id of t.ui)
      if (!t.browser || !declaredUi.has(id)) issue("UI_LINK", t.file + ": " + id);
    const implicit = ops.filter((op) => op.canonicalTestFile === t.file);
    const matched = new Set<Operation>();
    for (const ref of t.surfaces) {
      const op = resolve(ref, t.unit);
      if (op) matched.add(op);
      else if (input.operations && !registered(ref, t.unit))
        issue("UNKNOWN_OPERATION", t.file + ": " + ref);
    }
    if (!t.surfaces.length && implicit.length === 1 && !implicit[0]?.group)
      matched.add(implicit[0]!);
    if (config.strictMetadata && t.layer === "e2e") {
      if (t.empty || (!t.scenarios.length && !t.ui.length) || !t.aspects.length)
        issue("METADATA", t.file + ": " + t.title);
      if (implicit.length && !matched.size) issue("MISSING_TARGET", t.file + ": " + t.title);
    }
    targets.set(t, [...matched]);
  }
  const results = new Map<TestCase, TestResult[]>(),
    executed = new Set<Operation>();
  const missingTests: string[] = [];
  if (evidence) {
    for (const part of evidence.missingParts) issue("MISSING_PART", part);
    for (const result of evidence.tests) {
      if (ignored(result.file)) continue;
      if (isFailure(result) || result.status === "interrupted")
        issue("RUNTIME_FAILURE", result.file + ": " + result.title);
      const candidates = activeTests.filter(
        (t) => t.file === result.file && matchesTitle(t, result),
      );
      const exact = candidates.filter((t) =>
        [" ", " > "].some((sep) => [...(t.suites ?? []), t.title].join(sep) === result.title),
      );
      const matched = exact.length ? exact : candidates;
      if (!matched.length && result.status === "skipped") continue;
      if (matched.length !== 1) {
        if (matched.length > 1 || candidates.length > 1)
          issue("AMBIGUOUS_TEST", result.file + ": " + result.title);
        else if (
          result.scenarios?.length ||
          result.ui?.length ||
          (/\bSC-[a-z0-9]{4}\b/.test(result.title) && result.status === "passed")
        )
          issue("UNLINKED_RESULT", result.file + ": " + result.title);
        continue;
      }
      const test = matched[0]!;
      if (
        result.scenarios?.some((id) => !test.scenarios.includes(id)) ||
        result.ui?.some((id) => !test.ui.includes(id))
      ) {
        issue("RESULT_MISMATCH", result.file + ": " + result.title);
        continue;
      }
      const expected = targets.get(test)!;
      if (
        result.surfaces?.some(
          (ref) => !test.surfaces.includes(ref) && !expected.some((o) => o.id === ref),
        )
      ) {
        issue("RESULT_MISMATCH", result.file + ": target differs from declaration");
        continue;
      }
      const calls = new Set<Operation>();
      for (const event of result.executions) {
        const ref = input.policy?.operationReference?.(event) ?? event.operation;
        const op = resolve(ref, test.unit);
        if (op) {
          calls.add(op);
          executed.add(op);
        }
      }
      if (result.status === "passed" && expected.some((op) => !calls.has(op))) {
        issue(
          "RUNTIME_ALIGNMENT",
          result.file +
            ": " +
            result.title +
            " missed " +
            expected
              .filter((op) => !calls.has(op))
              .map((op) => op.id)
              .join(", "),
        );
        continue;
      }
      const rows = results.get(test) ?? [];
      rows.push(result);
      results.set(test, rows);
    }
  }
  function modes(t: TestCase) {
    return config.requiredModes?.[t.file] ?? ["default"];
  }
  const passed = new Set<TestCase>(),
    failed = new Set<TestCase>();
  for (const t of activeTests) {
    const rows = results.get(t) ?? [];
    if (rows.some(isFailure)) failed.add(t);
    if (!evidence) continue;
    const required = modes(t);
    for (const mode of required) {
      if (!rows.some((r) => r.mode === mode && !["skipped", "interrupted"].includes(r.status)))
        missingTests.push(t.file + " [" + mode + "] " + t.title);
    }
    if (
      !failed.has(t) &&
      required.every((mode) => rows.some((r) => r.mode === mode && r.status === "passed"))
    )
      passed.add(t);
  }
  const runtime = !!evidence;
  const complete =
    !!evidence?.complete &&
    !missingTests.length &&
    violations.every((i) => i.code === "RUNTIME_FAILURE");
  if (runtime && (input.requireComplete ?? config.requireComplete) && !complete)
    issue("INCOMPLETE_RUN", "Missing executions: " + missingTests.length);
  const verified = new Set(
    active.filter((d) => d.frontmatter.status === "verified").map((d) => d.key),
  );
  const outcomes = new Map<string, Outcome>();
  const scenarios = allScenarios.map((scenario) => {
    const linked = activeTests.filter((t) => t.scenarios.includes(scenario.id));
    const status: Outcome = linked.some((t) => failed.has(t))
      ? "failed"
      : linked.some((t) => passed.has(t))
        ? "passed"
        : linked.some((t) => results.get(t)?.some((r) => r.status === "skipped"))
          ? "skipped"
          : "unrun";
    outcomes.set(scenario.id, status);
    if (verified.has(scenario.specId)) {
      if (!linked.length) issue("UNLINKED_VERIFIED", scenario.specPath + ": " + scenario.id);
      else if (runtime && status !== "passed")
        issue("UNVERIFIED_SCENARIO", scenario.specPath + ": " + scenario.id + " is " + status);
    }
    return {
      scenario,
      unitTests: unique(linked.filter((t) => t.layer === "unit").map((t) => t.file)),
      e2eTests: unique(linked.filter((t) => t.layer === "e2e").map((t) => t.file)),
      linked: linked.length > 0,
      covered: status === "passed",
      runtimeStatus: status,
      ignoredReason: ignored(scenario.id, scenario.specId, scenario.specPath),
    };
  });
  const operations = ops.map((operation) => {
    const linked = activeTests.filter((t) => targets.get(t)?.includes(operation)),
      specIds = unique(named.get(operation) ?? []);
    const covered = linked.some((t) => passed.has(t)) && !linked.some((t) => failed.has(t));
    const ignoredReason = ignored(
      operation.id,
      operation.kind + ":" + operation.id,
      ...(operation.canonicalTestFile ? [operation.canonicalTestFile] : []),
    );
    if (
      !ignoredReason &&
      config.requireNewOperations !== false &&
      input.newOperations?.has(operationKey(operation))
    ) {
      if (!specIds.length) issue("NEW_OPERATION_UNSPECIFIED", operation.id);
      if (!linked.length || (runtime && !covered)) issue("NEW_OPERATION_UNTESTED", operation.id);
    }
    return {
      operation,
      specIds,
      linked: linked.length > 0,
      testCount: linked.length,
      testFiles: unique(linked.map((t) => t.file)),
      aspects: unique(linked.flatMap((t) => t.aspects)),
      specified: !!specIds.length,
      executed: executed.has(operation),
      passed: covered,
      covered,
      ignoredReason,
    };
  });
  const items = (input.ui ?? []).map((entry) => {
    const linked = activeTests.filter(
      (t) => t.browser && (t.ui.includes(entry.id) || t.scenarios.includes(entry.id)),
    );
    return {
      ...entry,
      tests: linked.map(({ file, title }) => ({ file, title })),
      covered: linked.some(
        (t) =>
          passed.has(t) &&
          modes(t).every((mode) =>
            results
              .get(t)
              ?.some(
                (r) =>
                  r.mode === mode &&
                  r.status === "passed" &&
                  (r.ui?.includes(entry.id) || r.scenarios?.includes(entry.id)),
              ),
          ),
      ),
    };
  });
  const exclude = (i: { ignoredReason?: string }) => !!i.ignoredReason;
  const totals: Record<string, ReturnType<typeof ratio>> = {
    linkedScenarios: ratio(scenarios, (i) => i.linked, exclude),
    scenarios: ratio(scenarios, (i) => i.covered, exclude),
    scenariosE2e: ratio(scenarios, (i) => !!i.e2eTests.length, exclude),
    scenariosUnit: ratio(scenarios, (i) => !!i.unitTests.length, exclude),
    linkedOperations: ratio(operations, (i) => i.linked, exclude),
    specifiedOperations: ratio(operations, (i) => i.specified, exclude),
    executedOperations: ratio(operations, (i) => i.executed, exclude),
    operations: ratio(operations, (i) => i.covered, exclude),
    linkedUi: ratio(items, (i) => !!i.tests.length),
    ui: ratio(items, (i) => i.covered),
  };
  const groups = {
    graphql: "graphql:",
    workflows: "workflow",
    schedules: "schedule",
    http: "http",
    ...input.policy?.groups,
  };
  for (const [key, kind] of Object.entries(groups)) {
    const group = operations.filter((i) =>
      kind.endsWith(":") ? i.operation.kind.startsWith(kind) : i.operation.kind === kind,
    );
    totals[key] = ratio(group, (i) => (runtime ? i.covered : i.linked), exclude);
  }
  const metrics: Record<string, string> = {
    specsForSurface: "specifiedOperations",
    ...(!runtime
      ? { scenarios: "linkedScenarios", ui: "linkedUi", operations: "linkedOperations" }
      : {}),
  };
  for (const [key, min] of Object.entries(config.thresholds ?? {})) {
    const m = totals[metrics[key] ?? key]!;
    if (min === undefined) continue;
    if (!m) fail("UNKNOWN_METRIC", key);
    const denominator = m.total - m.ignored;
    if (!denominator && !input.policy?.allowEmptyMetrics) issue("EMPTY_METRIC", key);
    else if (m.covered * 100 < min * denominator)
      issue("THRESHOLD", key + " " + m.covered + "/" + denominator + " below " + min + "%");
  }
  return {
    outcomes,
    report: {
      version: 1 as const,
      manifest: { version: 1 as const, specs, operations: ops, scenarios: allScenarios },
      hasRuntimeReport: runtime,
      complete,
      totals,
      operations,
      scenarios,
      ui: { items },
      missingTests,
      violations,
      passed: !violations.length,
    },
  };
}
