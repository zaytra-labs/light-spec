import { z } from "zod";

/** Data shared across the CLI, adapters and independent implementations. */
const text = z.string().regex(/\S/);
const path = text.regex(
  /^(?!.*(?:^|\/)\.[gG][iI][tT](?:\/|$))(?!\/|[a-zA-Z]:)(?!.*(?:^|\/)\.{1,2}(?:\/|$))(?!.*\/\/)(?!.*\/$)[^\\\x00-\x1f]+$/,
);
const id = z.string().regex(/^[a-z0-9]{4}$/);
const sc = z.string().regex(/^SC-[a-z0-9]{4}$/);
const ui = z.string().regex(/^UI-[a-z0-9]{4}$/);
const namespace = z.string().regex(/^[a-z][a-z0-9-]*$/);
const wiki = z.string().regex(/^\[\[[^\]\n]+\]\]$/);
const status = z.enum(["verified", "failed", "degraded", "retired"]);
const ids = z.array(text);
const include = z.strictObject({
  spec: z.string().regex(/^(?:[a-z][a-z0-9-]*:)?[a-z0-9]{4}$/),
  ref: wiki,
});
const fields = {
  id,
  title: text,
  status: status.optional(),
  service: namespace.optional(),
  owners: ids.optional(),
  tags: ids.optional(),
  parent: wiki.optional(),
  related: z.array(wiki).optional(),
  related_adrs: z.array(wiki).optional(),
  depends_on: z.array(wiki).optional(),
  includes: z.array(include).optional(),
  api: ids.optional(),
  implementation: z.array(path).optional(),
};
const frontmatter = z.discriminatedUnion("type", [
  z.strictObject({ ...fields, type: z.literal("feature"), service: namespace, parent: wiki }),
  z.strictObject({
    ...fields,
    type: z.enum(["index", "service", "rule", "contract", "shared", "library"]),
  }),
]);
const scenario = z.strictObject({ id: sc, title: text, line: z.int().positive() });
const rule = z.strictObject({
  id: z.string().regex(/^BR-[a-z0-9]{4}$/),
  title: text,
  line: z.int().positive(),
  text,
  scenarios: z.array(scenario).min(1),
});
const document = z.strictObject({
  path,
  key: text,
  layer: z.enum(["project", "system"]),
  frontmatter,
  rules: z.array(rule),
});
const graph = z.strictObject({ version: z.literal(1), namespace, documents: z.array(document) });
const operation = z.strictObject({
  id: text,
  kind: text,
  unitName: text,
  unitKind: text,
  name: text.optional(),
  aliases: ids.optional(),
  sourceFile: path,
  canonicalTestFile: path.optional(),
  group: text.optional(),
  internal: z.boolean().optional(),
  metadata: z.record(text, z.unknown()).optional(),
});
const surfaces = z.strictObject({
  version: z.literal(1),
  operations: z.array(operation),
  specs: z.array(z.strictObject({ key: text, path })).optional(),
});
const test = z.strictObject({
  file: path,
  title: text,
  suites: ids.optional(),
  layer: z.enum(["unit", "e2e"]),
  scenarios: z.array(sc),
  ui: z.array(ui),
  surfaces: ids,
  aspects: ids,
  browser: z.boolean(),
  empty: z.boolean(),
  parameterized: z.boolean().optional(),
  unit: text.optional(),
});
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const catalog = z.strictObject({
  version: z.literal(1),
  sources: z.record(path, digest).optional(),
  tests: z.array(test),
});
const execution = z.strictObject({
  operation: text,
  status: z.enum(["ok", "error"]),
  kind: text.optional(),
  httpStatus: z.int().optional(),
  errorCodes: ids.optional(),
  userErrorCodes: ids.optional(),
});
const result = z.strictObject({
  file: path,
  suites: ids.optional(),
  title: text,
  status: z.enum(["passed", "failed", "skipped", "timedOut", "interrupted"]),
  mode: text,
  executions: z.array(execution),
  scenarios: z.array(sc).optional(),
  ui: z.array(ui).optional(),
  surfaces: ids.optional(),
});
const identity = z.strictObject({
  revision: text,
  tree: text.optional(),
  fingerprint: digest,
  topology: text,
  runId: text,
  attempt: z.int().positive(),
  repository: text.optional(),
});
const run = z.strictObject({
  version: z.literal(1),
  identity,
  runner: text,
  part: text,
  complete: z.boolean(),
  tests: z.array(result),
});
const change = z.strictObject({
  path,
  id,
  from: status.nullable(),
  to: status,
  scenarios: z.array(sc),
});
const proposal = z.strictObject({
  version: z.literal(1),
  identity,
  complete: z.boolean(),
  changes: z.array(change),
});
const ratio = z.strictObject({
  covered: z.int().nonnegative(),
  total: z.int().nonnegative(),
  ignored: z.int().nonnegative(),
  percentage: z.number().min(0).max(100).nullable(),
});
const violation = z.strictObject({ code: text, message: text });
const report = z.object({
  version: z.literal(1),
  hasRuntimeReport: z.boolean(),
  complete: z.boolean(),
  passed: z.boolean(),
  violations: z.array(violation),
  totals: z.record(text, ratio),
  scenarios: z.array(
    z.object({
      scenario: z.object({ id: sc, specId: id, requirementId: text }),
      unitTests: z.array(path),
      e2eTests: z.array(path),
      linked: z.boolean(),
      covered: z.boolean(),
      runtimeStatus: z.enum(["unrun", "passed", "failed", "skipped"]),
    }),
  ),
  operations: z.array(
    z.object({
      operation,
      specIds: z.array(id),
      testFiles: z.array(path),
      linked: z.boolean(),
      specified: z.boolean(),
      executed: z.boolean(),
      covered: z.boolean(),
    }),
  ),
  ui: z.object({
    items: z.array(
      z.object({
        file: path,
        id: z.union([ui, sc]),
        line: z.int().positive(),
        tests: z.array(z.object({ file: path, title: text })),
        covered: z.boolean(),
      }),
    ),
  }),
});
const snapshot = z.strictObject({
  version: z.literal(1),
  files: z.array(path),
  documents: z.record(path, z.string()),
});
const changes = z.strictObject({
  version: z.literal(1),
  paths: z.array(path),
  commits: z.array(z.strictObject({ paths: z.array(path), reasons: z.record(id, text) })),
});
const bundle = z.strictObject({
  version: z.literal(1),
  namespace,
  files: z.array(z.strictObject({ path, content: z.string(), sha256: digest })),
});
const thresholds = z.strictObject(
  Object.fromEntries(
    [
      "scenarios",
      "operations",
      "ui",
      "specsForSurface",
      "graphql",
      "graphqlAdmin",
      "graphqlOps",
      "workflows",
      "schedules",
      "http",
      "appCapabilities",
    ].map((k) => [k, z.number().min(0).max(100).optional()]),
  ),
);
const config = z.strictObject({
  protocol: z.literal(1),
  profile: z.enum(["standard", "zaytra-compat"]).optional(),
  specLanguage: z.literal("en").optional(),
  tests: z
    .strictObject({
      scanner: z.literal("typescript").optional(),
      include: ids.min(1).optional(),
      e2e: ids.optional(),
      browser: ids.optional(),
      ui: ids.optional(),
      catalog: path.optional(),
      catalogSources: ids.min(1).optional(),
    })
    .optional(),
  surfaces: path.optional(),
  system: z.strictObject({ namespace, bundle: path }).optional(),
  results: path.optional(),
  inputs: ids.min(1).optional(),
  thresholds: thresholds.optional(),
  ignore: z.array(z.strictObject({ target: text, reason: text })).optional(),
  requiredModes: z.record(path, ids.min(1)).optional(),
  requiredParts: ids.min(1).optional(),
  strictLayout: z.boolean().optional(),
  strictMetadata: z.boolean().optional(),
  requireComplete: z.boolean().optional(),
  failOnDanglingScenarios: z.boolean().optional(),
  requireNewOperations: z.boolean().optional(),
  requireNewUiPages: z.boolean().optional(),
  includeInternalWorkflows: z.boolean().optional(),
});

export const contracts = {
  frontmatter,
  document,
  graph,
  surfaces,
  catalog,
  result,
  run,
  proposal,
  report,
  snapshot,
  changes,
  bundle,
  config,
};
export type Frontmatter = z.infer<typeof frontmatter>;
export type SpecStatus = z.infer<typeof status>;
export type Rule = z.infer<typeof rule>;
export type SpecDocument = z.infer<typeof document>;
export type SpecGraph = z.infer<typeof graph>;
export type Operation = z.infer<typeof operation>;
export type TestCase = z.infer<typeof test>;
export type TestResult = z.infer<typeof result>;
export type Run = z.infer<typeof run>;
export type Identity = z.infer<typeof identity>;
export type Proposal = z.infer<typeof proposal>;
export type Config = z.infer<typeof config>;
export type Snapshot = z.infer<typeof snapshot>;
export type ChangeSet = z.infer<typeof changes>;
export type Violation = z.infer<typeof violation>;
export type Bundle = z.infer<typeof bundle>;
export const safePath = (value: string) => path.parse(value);
export const unique = (items: Iterable<string>) => [...new Set(items)].sort();
export class SpecError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "SpecError";
  }
}
export function fail(code: string, message: string): never {
  throw new SpecError(code, message);
}
export function parseData<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const result = schema.safeParse(value);
  if (!result.success)
    fail(
      "INVALID_DATA",
      label + ": " + result.error.issues.map((i) => i.path.join(".") + " " + i.message).join(", "),
    );
  return result.data;
}
