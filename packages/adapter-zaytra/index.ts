/** Optional translation of the platform's test conventions into portable inputs. */
import { z } from "zod";
import {
  contracts,
  parseData,
  type Frontmatter,
  type Operation,
  type Violation,
} from "../core/contracts.js";
import type { GraphOptions } from "../core/graph.js";
import type { CoveragePolicy } from "../core/coverage.js";

const name = "zaytra-compat";
const groups = {
  graphqlAdmin: "graphql:admin:",
  graphqlOps: "graphql:ops:",
  appCapabilities: "app:capability",
};
const thresholds = contracts.config.shape.thresholds
  .unwrap()
  .extend(
    Object.fromEntries(
      Object.keys(groups).map((key) => [key, z.number().min(0).max(100).optional()]),
    ),
  );
const schema = contracts.config.extend({
  profile: z.literal(name),
  thresholds: thresholds.optional(),
});

const graph: GraphOptions = {
  namespace: "zaytra",
  allowDuplicateFields: true,
  allowEmptyRule: true,
  allowEmptyContract: true,
  allowRetiredNotes: true,
  frontmatter(raw, path) {
    const value: Record<string, unknown> = { ...raw, id: String(raw.id) };
    if (value.parent && typeof value.parent === "object" && "ref" in value.parent)
      value.parent = value.parent.ref;
    // Keep an absent historical feature parent absent, without inventing a reference.
    if (value.type === "feature" && !value.parent) {
      const fields = parseData(
        contracts.frontmatter,
        { ...value, type: "contract", parent: undefined },
        path,
      );
      return { ...fields, type: "feature" } as Frontmatter;
    }
    return parseData(contracts.frontmatter, value, path);
  },
};
const coverage: CoveragePolicy = {
  allowUnknownApi: true,
  allowEmptyMetrics: true,
  groups,
  operationReference: ({ kind, operation }) =>
    kind === "graphql:ops" && !operation.startsWith("ops:") ? "ops:" + operation : operation,
};

function composition(files: string[], changed?: string[]): Violation[] {
  const paths = new Set(files);
  const scope = changed && new Set(changed.map((p) => p.split("/").slice(0, 2).join("/")));
  const missing = new Set<string>();
  for (const path of paths) {
    const match = /^(services\/[^/]+)\/src\/|^(apps\/[^/]+)\/app\.manifest\.ts$/.exec(path);
    const unit = match?.[1] ?? match?.[2];
    if (!unit || (scope && !scope.has(unit))) continue;
    const spec = "specs/canonical/" + unit + "/index.md";
    if (!paths.has(spec)) missing.add(spec);
  }
  return [...missing].map((message) => ({ code: "MISSING_COMPOSITION", message }));
}

export const zaytra = {
  name,
  schema,
  graph,
  coverage,
  composition,
  file: "zaytra.testing.yml",
  specLanguage: "en",
  scanner: {
    metadataTest: "zaytraTest",
    surfaceGroup: "describeSurface",
    annotationPrefix: "zaytra:",
  },
  include: [
    "{services,apps,packages,infra,admin}/**/*.{spec,test}.{ts,tsx}",
    "scripts/**/*.test.mjs",
  ],
  e2e: ["e2e/**/*.spec.ts"],
  ui: ["admin/src/**/*.{ts,tsx}", "{apps,packages}/*/src/**/*.{ts,tsx}"],
  unit: (path: string) => path.match(/^e2e\/tests\/(?:services|apps)\/([^/]+)\//)?.[1],
  layout: (path: string) =>
    /^e2e\/tests\/(?:platform|(?:services|apps)\/[a-z0-9-]+\/(?:graphql\/(?:queries|mutations|subscriptions)|ops\/(?:queries|mutations)|workflows|schedules|http|browser|capabilities))\/[a-z0-9-]+\.spec\.ts$|^e2e\/tests\/apps\/[a-z0-9-]+\/lifecycle\.spec\.ts$/.test(
      path,
    ),
  legacyPath: (path: string) => path.startsWith("e2e/tests/v.1/"),
  manifest(input: unknown) {
    const value = input as { version: number; operations: Operation[] };
    return value ? { version: value.version, operations: value.operations } : input;
  },
};
