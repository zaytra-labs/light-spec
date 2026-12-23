import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";

const sorted = (values) => [...values].sort();

// Compare durable links. Paths to build machines, timing, ordering and diagnostic formatting may differ.
function index(report) {
  if (report.hasRuntimeReport !== false || report.manifest?.version !== 1)
    throw Error("Expected a static report with a v1 manifest");
  const values = new Map();
  function add(section, id, fields) {
    const key = section + " " + id;
    if (values.has(key)) throw Error("Duplicate comparison key " + key);
    values.set(key, fields);
  }
  for (const key of [
    "linkedScenarios",
    "scenariosUnit",
    "scenariosE2e",
    "linkedOperations",
    "specifiedOperations",
    "linkedUi",
  ]) {
    if (!report.totals[key]) throw Error("Missing static metric " + key);
    add("metric", key, report.totals[key]);
  }
  for (const spec of report.manifest.specs)
    add("spec", spec.id, [
      spec.path,
      spec.type,
      spec.status ?? null,
      spec.requirementCount,
      sorted(spec.api),
    ]);
  for (const { scenario, unitTests, e2eTests, ignoredReason } of report.scenarios)
    add("scenario", scenario.id, [
      scenario.specId,
      scenario.requirementId,
      sorted(unitTests),
      sorted(e2eTests),
      ignoredReason ?? null,
    ]);
  for (const {
    operation: o,
    specIds,
    testFiles,
    testCount,
    aspects,
    ignoredReason,
  } of report.operations)
    add("operation", JSON.stringify([o.unitKind, o.unitName, o.kind, o.id]), [
      o.sourceFile,
      o.canonicalTestFile,
      sorted(specIds),
      sorted(testFiles),
      testCount,
      sorted(aspects),
      ignoredReason ?? null,
    ]);
  for (const item of report.ui.items)
    add(
      "ui",
      JSON.stringify([item.file, item.line, item.id]),
      sorted(item.tests.map((t) => JSON.stringify([t.file, t.title]))),
    );
  return values;
}

export function differences(before, after) {
  const a = index(before),
    b = index(after);
  return sorted(new Set([...a.keys(), ...b.keys()])).filter(
    (k) => !isDeepStrictEqual(a.get(k), b.get(k)),
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 2)
      throw Error("Usage: node scripts/compare-static.mjs original.json candidate.json");
    const changes = differences(...args.map((file) => JSON.parse(readFileSync(file, "utf8"))));
    console.log("Static differences: " + changes.length);
    for (const key of changes.slice(0, 25)) console.log(key);
    if (changes.length) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
