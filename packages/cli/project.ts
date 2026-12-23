import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { parse } from "yaml";
import {
  contracts,
  parseData,
  fail,
  type Config,
  type Snapshot,
  type TestCase,
  type Operation,
  type Violation,
} from "../core/contracts.js";
import { buildGraph } from "../core/graph.js";
import { scanTests, readTags, type UiTag } from "../adapter-typescript/index.js";
import { files, read, local, json, sourceFilter, hash } from "./io.js";

export interface Options {
  root: string;
  profile?: string;
  surfaces?: string;
  structureOnly?: boolean;
}
export function configuration({ root, profile }: Options): Config {
  const name = profile === "zaytra-compat" ? "zaytra.testing.yml" : "light-spec.yml";
  const source = existsSync(local(root, name)) ? parse(read(root, name), { maxAliasCount: 0 }) : {};
  if (!source || typeof source !== "object" || Array.isArray(source))
    fail("CONFIG", name + " must contain a mapping");
  const config = parseData(
    contracts.config,
    {
      ...(!existsSync(local(root, name)) || profile === "zaytra-compat" ? { protocol: 1 } : {}),
      ...source,
      ...(profile ? { profile } : {}),
    },
    name,
  );
  if (config.requiredParts && new Set(config.requiredParts).size !== config.requiredParts.length)
    fail("CONFIG", "Duplicate required part");
  if (config.tests?.catalogSources && !config.tests.catalog)
    fail("CONFIG", "tests.catalogSources requires tests.catalog");
  return config;
}
export function canonical(root: string) {
  return Object.fromEntries(
    files(root, ["specs/{canonical,system/canonical}/**/*.md"]).map((f) => [f, read(root, f)]),
  );
}
export function projectGraph(
  options: Options,
  config = configuration(options),
  snapshot?: Snapshot,
) {
  const { root } = options;
  // The provider is restored outside Git. Project files come from the selected snapshot.
  const source = snapshot
    ? [...snapshot.files, ...files(root, ["specs/system/**/*"])]
    : files(root, ["**/*"]);
  const docs = snapshot
    ? {
        ...snapshot.documents,
        ...Object.fromEntries(
          source
            .filter((f) => /^specs\/system\/canonical\/.+\.md$/.test(f))
            .map((f) => [f, read(root, f)]),
        ),
      }
    : canonical(root);
  const compat = config.profile === "zaytra-compat";
  const namespace = config.system?.namespace ?? (compat ? "zaytra" : "system");
  if (!Object.keys(docs).some((p) => p.startsWith("specs/canonical/")))
    fail("EMPTY_PROJECT", "Add a contract in specs/canonical/ or run light-spec init --example.");
  const paths = new Set<string>();
  for (const file of source) {
    paths.add(file);
    for (let p = dirname(file); p !== "." && !paths.has(p); p = dirname(p)) paths.add(p);
  }
  if (compat) {
    for (const f of paths) {
      const match = /^(services\/[^/]+)\/src$|^(apps\/[^/]+)\/app.manifest.ts$/.exec(f);
      if (match && !docs["specs/canonical/" + (match[1] ?? match[2]) + "/index.md"])
        fail("MISSING_COMPOSITION", f);
    }
  }
  return buildGraph(docs, {
    files: paths,
    namespace,
    compatibility: compat,
    structureOnly: options.structureOnly && compat,
  });
}

export function surfaceData(input: unknown, compatibility = false) {
  const value = input as { version: number; operations: Operation[] };
  return parseData(
    contracts.surfaces,
    compatibility && value ? { version: value.version, operations: value.operations } : value,
    "surface manifest",
  ).operations;
}
export function inventory(options: Options, config: Config) {
  const file = options.surfaces
    ? resolve(options.surfaces)
    : config.surfaces
      ? local(options.root, config.surfaces)
      : undefined;
  return file ? surfaceData(json(file), config.profile === "zaytra-compat") : undefined;
}
const compatInclude = [
  "{services,apps,packages,infra,admin}/**/*.{spec,test}.{ts,tsx}",
  "scripts/**/*.test.mjs",
];
const commonInclude = ["**/*.{spec,test}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"];
const exclude = ["**/e2e/archive/**", "**/{__generated__,generated}/**"];
function sourceHashes(root: string, paths: string[]) {
  return Object.fromEntries(
    [...new Set(paths)].sort().map((path) => {
      const file = local(root, path);
      if (!statSync(file, { throwIfNoEntry: false })?.isFile())
        fail("STALE_CATALOG", path + " is missing. Regenerate the test catalog.");
      return [path, hash(readFileSync(file))];
    }),
  );
}

export function exportCatalog(root: string, config: Config) {
  const { tests, catalogFiles } = scanProject(root, config);
  return {
    version: 1,
    sources: sourceHashes(root, [...catalogFiles, ...tests.map((t) => t.file)]),
    tests,
  };
}

export function scanProject(root: string, config: Config) {
  const compat = config.profile === "zaytra-compat";
  const visible = sourceFilter(root);
  const sources = (root: string, patterns: string[], exclude: string[]) =>
    files(root, patterns, exclude).filter(visible);
  const diagnostics: Violation[] = [];
  const tests: TestCase[] = [];
  const catalogFiles: string[] = [];
  if (config.tests?.catalog) {
    const catalog = parseData(
      contracts.catalog,
      json(local(root, config.tests.catalog)),
      "test catalog",
    );
    const bound = catalog.sources;
    if (!bound)
      fail("STALE_CATALOG", "Include SHA-256 sources when generating a file-based test catalog.");
    catalogFiles.push(...Object.keys(bound));
    const selected = config.tests.catalogSources
      ? sources(root, config.tests.catalogSources, [])
      : catalogFiles;
    const expected = sourceHashes(root, [...selected, ...catalog.tests.map((t) => t.file)]);
    for (const path of new Set([...Object.keys(expected), ...catalogFiles])) {
      if (
        !Object.hasOwn(expected, path) ||
        !Object.hasOwn(bound, path) ||
        expected[path] !== bound[path]
      )
        fail("STALE_CATALOG", path + " changed. Regenerate the test catalog.");
    }
    tests.push(...catalog.tests);
  }
  const unit = sources(
    root,
    config.tests?.include ?? (config.tests?.catalog ? [] : compat ? compatInclude : commonInclude),
    exclude,
  );
  const e2e = sources(
    root,
    config.tests?.e2e ??
      (config.tests?.catalog
        ? []
        : compat
          ? ["e2e/**/*.spec.ts"]
          : ["e2e/**/*.{spec,test}.{ts,js,mjs,tsx}"]),
    exclude,
  );
  const browser = new Set(
    sources(root, config.tests?.browser ?? ["e2e/**/browser/**/*.{ts,js,mjs,tsx}"], exclude),
  );
  const e2eSet = new Set(e2e);
  for (const path of [...new Set([...unit, ...e2e])].sort()) {
    const isEnd = e2eSet.has(path);
    const scope = path.match(/^e2e\/tests\/(services|apps)\/([^/]+)\//);
    if (config.strictLayout && isEnd) {
      const valid = compat
        ? /^e2e\/tests\/(?:platform|(?:services|apps)\/[a-z0-9-]+\/(?:graphql\/(?:queries|mutations|subscriptions)|ops\/(?:queries|mutations)|workflows|schedules|http|browser|capabilities))\/[a-z0-9-]+\.spec\.ts$|^e2e\/tests\/apps\/[a-z0-9-]+\/lifecycle\.spec\.ts$/.test(
            path,
          )
        : path.startsWith("e2e/");
      if (!valid) diagnostics.push({ code: "LAYOUT", message: path });
    }
    tests.push(
      ...scanTests(read(root, path), path, isEnd ? "e2e" : "unit", browser.has(path), scope?.[2]),
    );
  }
  for (const path of Object.keys(config.requiredModes ?? {})) {
    if (!tests.some((t) => t.file === path && !t.empty))
      diagnostics.push({ code: "UNKNOWN_MODE_TARGET", message: path });
  }
  const ui: UiTag[] = [];
  const undeclaredPages: string[] = [];
  for (const file of sources(
    root,
    config.tests?.ui ??
      (compat ? ["admin/src/**/*.{ts,tsx}", "{apps,packages}/*/src/**/*.{ts,tsx}"] : []),
    [...exclude, "**/__tests__/**", "**/*.{spec,test,d,generated}.{ts,tsx}"],
  )) {
    const problems: string[] = [];
    const { reason, declarations } = readTags(file, read(root, file), problems);
    if (!reason && !declarations.length && /(^|\/)page\.tsx$/.test(file))
      undeclaredPages.push(file);
    ui.push(...declarations);
    diagnostics.push(...problems.map((message) => ({ code: "UI", message })));
  }
  return { tests, catalogFiles, ui, diagnostics, undeclaredPages };
}

export function validateLinks(graph: ReturnType<typeof projectGraph>, tests: TestCase[]) {
  const linked = new Set(tests.filter((t) => !t.empty).flatMap((t) => t.scenarios));
  for (const doc of graph.documents) {
    if (doc.layer === "system" || doc.frontmatter.status !== "verified") continue;
    for (const rule of doc.rules)
      for (const sc of rule.scenarios)
        if (!linked.has(sc.id)) fail("UNLINKED_VERIFIED", doc.path + ": " + sc.id);
  }
}
