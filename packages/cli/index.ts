import { existsSync } from "node:fs";
import { profileFor } from "./profiles.js";
import { resolve } from "node:path";
import { analyze, operationKey } from "../core/coverage.js";
import { checkChanges } from "../core/changes.js";
import { fail, type SpecGraph, type Config, type Proposal } from "../core/contracts.js";
import { proposeStatuses } from "../core/evidence.js";
import { header } from "../core/graph.js";
import { changes, gitRead, git, gitIdentity, type Selection } from "./git.js";
import {
  configuration,
  scanProject,
  projectGraph,
  inventory,
  validateLinks,
  surfaceData,
  type Options,
} from "./project.js";
import { fingerprintFiles, loadResults, legacyEvidence, type MergedResults } from "./results.js";
import { validateManaged } from "./bundle.js";
import { files, json, read } from "./io.js";
import { documentLanguageIssue } from "../language/index.js";
export { checkLanguage } from "../language/index.js";

export { configuration, inventory, projectGraph, scanProject, validateLinks } from "./project.js";
export { createBundle, planSync, sync, validateManaged } from "./bundle.js";
export { init } from "./init.js";
export { identify, loadResults, runCommand, readRuns } from "./results.js";
export { changes } from "./git.js";

export function validate(options: Options & { results?: string | MergedResults }) {
  const config = configuration(options);
  validateManaged(options.root, config);
  if (config.specLanguage === "en" || profileFor(config.profile)?.specLanguage === "en") {
    for (const file of files(options.root, ["specs/**/*.md"], ["specs/system/**"])) {
      const issue = documentLanguageIssue(read(options.root, file));
      if (issue)
        fail(
          "SPEC_LANGUAGE",
          file +
            ":" +
            issue.line +
            ": non-Latin letter '" +
            issue.letter +
            "' in an English specification",
        );
    }
  }
  const graph = projectGraph(options, config);
  const own = graph.documents.filter((s) => s.layer === "project");
  if (!options.structureOnly && own.some((s) => s.frontmatter.status === "verified")) {
    validateLinks(graph, scanProject(options.root, config).tests);
    if (
      gitIdentity(options.root).revision !== "unversioned" &&
      git(options.root, [
        "status",
        "--porcelain",
        "--untracked-files=all",
        "--",
        "specs/canonical",
      ]).trim()
    ) {
      const problem = check(options).violations.find((v) =>
        ["STALE_VERIFICATION", "UNCONFIRMED_STATUS"].includes(v.code),
      );
      if (problem) fail(problem.code, problem.message);
    }
  }
  const rules = own.flatMap((s) => s.rules);
  return {
    specs: own.length,
    systemSpecs: graph.documents.length - own.length,
    requirements: rules.length,
    scenarios: rules.flatMap((r) => r.scenarios).length,
  };
}
export interface AnalyzeOptions extends Options {
  base?: string;
  results?: string | MergedResults;
  legacyReport?: string;
  topology?: string;
  requireComplete?: boolean;
  static?: boolean;
  baseSurfaces?: string;
  failOnDangling?: boolean;
  strictMetadata?: boolean;
  strictLayout?: boolean;
  minScenarios?: string;
  minUi?: string;
  minGraphql?: string;
  minWorkflows?: string;
}
function overrides(config: Config, options: AnalyzeOptions) {
  if (options.failOnDangling) config.failOnDanglingScenarios = true;
  if (options.strictMetadata) config.strictMetadata = true;
  if (options.strictLayout) config.strictLayout = true;
  for (const [key, min] of Object.entries({
    scenarios: options.minScenarios,
    ui: options.minUi,
    graphql: options.minGraphql,
    workflows: options.minWorkflows,
  })) {
    if (min === undefined) continue;
    if (!min.trim() || !Number.isFinite(Number(min)) || Number(min) < 0 || Number(min) > 100)
      fail("THRESHOLD", min);
    config.thresholds = { ...config.thresholds, [key]: Number(min) };
  }
}
export function coverage(options: AnalyzeOptions, graphOverride?: SpecGraph) {
  const { root } = options;
  const config = configuration(options);
  overrides(config, options);
  validateManaged(root, config);
  const graph = graphOverride ?? projectGraph(options, config);
  const scan = scanProject(root, config);
  const operations = inventory(options, config);
  const newOperations = new Set<string>();
  if (options.base) {
    const { before, base, diff } = changes(root, { base: options.base });
    const previous = new Set(before.files);
    if (config.requireNewUiPages)
      for (const file of scan.undeclaredPages) {
        if (!previous.has(file))
          scan.diagnostics.push({
            code: "NEW_UI_PAGE",
            message: file + " needs @e2e or @e2eIgnore",
          });
      }
    if (operations) {
      const old = options.baseSurfaces
        ? surfaceData(json(resolve(options.baseSurfaces)), config.profile)
        : config.surfaces && previous.has(config.surfaces)
          ? surfaceData(JSON.parse(gitRead(root, base, config.surfaces)), config.profile)
          : undefined;
      if (options.surfaces && !old && config.requireNewOperations !== false)
        fail(
          "BASE_SURFACES",
          "Provide --base-surfaces when using an external manifest with --base",
        );
      const keys = new Set(old?.map(operationKey));
      for (const op of operations)
        if (!keys.has(operationKey(op))) newOperations.add(operationKey(op));
    }
    const adapter = profileFor(config.profile);
    if (adapter)
      for (const path of diff.paths) {
        if (adapter.legacyPath(path) && !previous.has(path))
          scan.diagnostics.push({ code: "NEW_LEGACY_FILE", message: path });
      }
  }
  if (
    options.static &&
    (options.results || options.legacyReport || options.topology || options.requireComplete)
  )
    fail("FLAGS", "A static check cannot use runtime options");
  if (options.results && options.legacyReport)
    fail("FLAGS", "Select native results or a legacy report");
  const evidence = options.static
    ? undefined
    : options.legacyReport
      ? legacyEvidence(root, config, options.legacyReport, options.topology)
      : loadResults(
          root,
          config,
          options.results ?? config.results ?? ".light-spec/results",
          options.topology,
          config.requiredParts,
          options.surfaces,
        );
  const { report, outcomes } = analyze({
    ...scan,
    policy: profileFor(config.profile)?.coverage,
    config,
    graph,
    evidence,
    operations,
    newOperations,
    requireComplete: options.requireComplete,
  });
  const proposal =
    evidence && !options.legacyReport
      ? proposeStatuses(graph, { ...evidence, complete: report.complete }, outcomes)
      : undefined;
  const confirmed = new Set<string>();
  if (report.complete && !options.legacyReport) {
    for (const doc of graph.documents) {
      const owned = doc.rules.flatMap((r) => r.scenarios);
      if (
        doc.layer === "project" &&
        owned.length &&
        owned.every((sc) => outcomes.get(sc.id) === "passed")
      )
        confirmed.add(doc.key);
    }
  }
  return { report, proposal, config, graph, confirmed };
}
export function check(options: Options & Selection & { results?: string | MergedResults }) {
  const { before, after, diff } = changes(options.root, options);
  const config = configuration(options);
  if ((options.staged || options.base) && Object.keys(after.documents).length)
    projectGraph(options, config, after);
  let proposal: Proposal | undefined;
  let confirmed: ReadonlySet<string> | undefined;
  if (options.results && !options.structureOnly) {
    if (options.staged || options.base) {
      const untracked = new Set(
        git(options.root, ["ls-files", "--others", "--exclude-standard", "-z", "--", "."])
          .split("\0")
          .filter(Boolean),
      );
      if (
        git(options.root, [
          "diff",
          "--name-only",
          ...(options.base ? ["HEAD"] : []),
          "--",
          ".",
        ]).trim() ||
        (untracked.size &&
          fingerprintFiles(options.root, config).some((file) => untracked.has(file)))
      )
        fail(
          options.base ? "DIRTY_HEAD" : "DIRTY_INDEX",
          options.base
            ? "Results must describe a clean HEAD"
            : "Stage all tested edits before confirming statuses",
        );
    }
    const graph = projectGraph(options, config);
    const old = new Map(
      Object.entries(before.documents).map(([file, text]) => {
        const { value } = header(text, file);
        return [String(value.id), value.status] as const;
      }),
    );
    for (const doc of graph.documents)
      if (doc.layer === "project" && doc.frontmatter.status !== "retired")
        doc.frontmatter.status = old.get(doc.key);
    ({ proposal, confirmed } = coverage(
      { ...options, base: undefined, results: options.results },
      graph,
    ));
  }
  return checkChanges(before, after, diff, {
    proposal,
    confirmed,
    structureOnly: options.structureOnly,
    diagnostics: profileFor(config.profile)?.composition(after.files, diff.paths),
  });
}
export function hasDefaultResults(root: string, config: Config) {
  return existsSync(resolve(root, config.results ?? ".light-spec/results"));
}
