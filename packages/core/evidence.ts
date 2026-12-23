import {
  contracts,
  fail,
  parseData,
  unique,
  type Run,
  type Identity,
  type TestResult,
  type SpecGraph,
  type SpecStatus,
  type Proposal,
} from "./contracts.js";

export function sameIdentity(a: Identity, b: Identity): boolean {
  return (
    a.fingerprint === b.fingerprint &&
    a.revision === b.revision &&
    a.tree === b.tree &&
    a.topology === b.topology &&
    a.attempt === b.attempt &&
    a.runId === b.runId &&
    a.repository === b.repository
  );
}
export interface Evidence {
  identity: Identity;
  complete: boolean;
  tests: TestResult[];
  missingParts: string[];
}

/** One part per runner/shard. Repeated titles are observations, never a last-writer-wins map. */
export function combineRuns(input: unknown[], expectedParts: string[] = []): Evidence {
  if (!input.length) fail("NO_RESULTS", "No reports found");
  const runs = input
    .map((r) => parseData(contracts.run, r, "run"))
    .sort((a, b) => a.part.localeCompare(b.part));
  const { identity } = runs[0]!;
  const parts = new Set<string>();
  for (const run of runs) {
    if (!sameIdentity(run.identity, identity))
      fail("MIXED_RUNS", "Different identity for " + run.part);
    if (parts.has(run.part)) fail("DUPLICATE_PART", run.part);
    if (expectedParts.length && !expectedParts.includes(run.part))
      fail("UNEXPECTED_PART", run.part);
    parts.add(run.part);
  }
  const missingParts = unique(expectedParts.filter((p) => !parts.has(p)));
  const tests = runs.flatMap((r) => r.tests);
  if (!tests.length) fail("NO_RESULTS", "No test results in reports");
  return {
    identity,
    tests,
    missingParts,
    complete:
      !missingParts.length &&
      runs.every((r) => r.complete && r.tests.length > 0) &&
      tests.every((t) => t.status !== "interrupted"),
  };
}

export type Outcome = "unrun" | "passed" | "failed" | "skipped";
export function nextStatus(
  current: SpecStatus | undefined,
  outcomes: Outcome[],
  complete: boolean,
) {
  if (!outcomes.length || current === "retired") return current;
  if (outcomes.includes("failed"))
    return current === "verified" || current === "degraded" ? "degraded" : "failed";
  // A complete run accounts for every active declaration. An unrun scenario then has no link.
  if (current === "verified" && complete && outcomes.includes("unrun")) return undefined;
  if (complete && outcomes.every((v) => v === "passed")) return "verified";
  return current;
}
export function proposeStatuses(
  graph: SpecGraph,
  evidence: Evidence,
  results: ReadonlyMap<string, Outcome>,
): Proposal {
  const changes: Proposal["changes"] = [];
  for (const doc of graph.documents) {
    if (doc.layer !== "project") continue;
    const from = doc.frontmatter.status;
    const scenarios = doc.rules.flatMap((r) => r.scenarios.map((s) => s.id));
    const to = nextStatus(
      from,
      scenarios.map((id) => results.get(id) ?? "unrun"),
      evidence.complete,
    );
    if (to !== from)
      changes.push({ path: doc.path, id: doc.key, from: from ?? null, to: to ?? null, scenarios });
  }
  return { version: 1, identity: evidence.identity, complete: evidence.complete, changes };
}

/** Aggregate observations from a single command. The surrounding runner sets completeness. */
export function commandReport(
  identity: Identity,
  part: string,
  runner: string,
  tests: TestResult[],
  complete: boolean,
): Run {
  return parseData(
    contracts.run,
    { version: 1, identity, runner, part, tests, complete },
    "report",
  );
}
