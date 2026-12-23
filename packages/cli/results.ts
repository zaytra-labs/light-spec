import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  lstatSync,
  realpathSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { invocation, runnerArgs, type CommandOptions } from "./commands.js";
import { z } from "zod";
import {
  contracts,
  fail,
  parseData,
  type Config,
  type Identity,
  type Proposal,
  type Run,
  type TestResult,
} from "../core/contracts.js";
import { combineRuns, commandReport, sameIdentity, type Evidence } from "../core/evidence.js";
import { header, withStatus } from "../core/graph.js";
import { gitIdentity } from "./git.js";
import { profileFor } from "./profiles.js";
import { files, json, local, posix, read, write, sourceFilter, providerInput } from "./io.js";

export function fingerprintFiles(root: string, config: Config) {
  const profileFile = profileFor(config.profile)?.file;
  const required = files(root, [
    "specs/{canonical,system}/**/*.md",
    "light-spec.yml",
    ...(profileFile ? [profileFile] : []),
    "package.json",
    "*lock*",
  ]);
  const visible = sourceFilter(root);
  const always = [
    ...(config.tests?.include ??
      (config.tests?.catalog ? [] : ["**/*.{spec,test}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"])),
    ...(config.tests?.e2e ?? []),
    ...(config.tests?.ui ?? []),
    ...(config.tests?.catalogSources ?? []),
  ];
  const patterns = [...always, ...(config.inputs ?? ["**/*"])];
  const inputs = files(root, patterns, [
    "**/{playwright-report,test-results}/**",
    "**/*.json.pending",
    ...(config.inputs ? [] : ["**/*.md"]),
    (config.results ?? ".light-spec/results") + "/**",
  ]).filter(visible);
  const explicit = [config.surfaces, config.tests?.catalog, config.system?.bundle].filter(
    (v): v is string => !!v,
  );
  return [...new Set([...inputs, ...required, ...explicit])].sort();
}
export function fingerprint(root: string, config: Config, surfaces?: string) {
  const hash = createHash("sha256");
  for (const path of fingerprintFiles(root, config)) {
    const data = readFileSync(
      path === config.system?.bundle ? providerInput(root, path) : local(root, path),
    );
    if (path.endsWith(".json") && data.includes('"fingerprint"') && data.includes('"identity"')) {
      // Custom report destinations can live under the default *.json input glob.
      try {
        if (contracts.run.safeParse(JSON.parse(data.toString())).success) continue;
      } catch {}
    }
    hash.update(path).update("\0");
    if (/^specs\/canonical\/.+\.md$/.test(path)) {
      const { value, body } = header(data.toString(), path);
      if (value.status !== "retired") delete value.status;
      hash.update(JSON.stringify(value)).update("\n").update(body);
    } else hash.update(data);
    hash.update("\0");
  }
  // Bind an ad-hoc manifest by content, even if it is outside the project or ignored.
  if (surfaces)
    hash
      .update("\0--surfaces\0")
      .update(readFileSync(resolve(surfaces)))
      .update("\0");
  return hash.digest("hex");
}
export function identify(
  root: string,
  config: Config,
  topology = "local",
  runId = process.env.LIGHT_SPEC_RUN_ID ?? process.env.GITHUB_RUN_ID ?? randomUUID(),
  surfaces?: string,
): Identity {
  return parseData(
    contracts.run.shape.identity,
    {
      ...gitIdentity(root),
      fingerprint: fingerprint(root, config, surfaces),
      topology,
      runId,
      attempt: Number(process.env.GITHUB_RUN_ATTEMPT ?? 1),
      repository: process.env.GITHUB_REPOSITORY,
    },
    "identity",
  );
}
export interface RunOptions extends CommandOptions {
  part?: string;
  topology?: string;
  mode?: string;
  runId?: string;
  results?: string;
  surfaces?: string;
}
export function runCommand(root: string, config: Config, options: RunOptions, command: string[]) {
  const { runner, command: argv } = invocation(options, command);
  const args = runnerArgs(root, runner, argv);
  const part =
    options.part ??
    (runner === "external" && config.requiredParts?.length === 1
      ? config.requiredParts[0]!
      : runner);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(part)) fail("PART", part);
  if (config.requiredParts && !config.requiredParts.includes(part)) fail("UNEXPECTED_PART", part);
  const target = options.results ?? config.results ?? ".light-spec/results";
  const file = posix(relative(root, resolve(root, target, part + ".json")));
  const dest = local(root, file);
  const marker = file + ".pending";
  if (existsSync(dest)) parseData(contracts.run, json(dest), dest);
  const identity = identify(root, config, options.topology, options.runId, options.surfaces);
  const spool = mkdtempSync(join(tmpdir(), "light-spec-"));
  try {
    write(root, marker, identity.runId + "\n", true);
    const child = spawnSync(args[0]!, args.slice(1), {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        LIGHT_SPEC_ROOT: realpathSync(root),
        LIGHT_SPEC_ANNOTATION_PREFIX: profileFor(config.profile)?.scanner.annotationPrefix ?? "",
        LIGHT_SPEC_MODE: options.mode ?? "default",
        LIGHT_SPEC_SPOOL: spool,
        ...(runner === "external" && {
          LIGHT_SPEC_RESULTS: spool,
          LIGHT_SPEC_IDENTITY: JSON.stringify(identity),
          LIGHT_SPEC_PART: part,
          LIGHT_SPEC_RUN_ID: identity.runId,
        }),
      },
    });
    if (child.error) throw child.error;
    const { tests, complete, producer } = collect(spool, runner, identity, part);
    if (!tests.length) fail("NO_RESULTS", "No tests reported. Check your reporter configuration.");
    if (
      !sameIdentity(
        identity,
        identify(root, config, identity.topology, identity.runId, options.surfaces),
      )
    )
      fail("CHANGED_INPUTS", "Project changed during the test run");
    const report = commandReport(identity, part, producer, tests, child.status === 0 && complete);
    write(root, file, JSON.stringify(report, null, 2) + "\n", true);
    rmSync(local(root, marker));
    console.log("Recorded " + tests.length + " tests in " + file);
    return child.status ?? 1;
  } finally {
    rmSync(spool, { recursive: true, force: true });
  }
}

function collect(spool: string, runner: string, identity: Identity, part: string) {
  if (runner === "external") {
    const runs = readRuns(spool);
    if (runs.length !== 1) fail("EXTERNAL_REPORT", "Expected one v1 report in LIGHT_SPEC_RESULTS");
    const run = runs[0]!;
    if (run.part !== part || !sameIdentity(identity, run.identity))
      fail(
        "EXTERNAL_REPORT",
        "The external report must match LIGHT_SPEC_IDENTITY and LIGHT_SPEC_PART",
      );
    return { tests: run.tests, complete: run.complete, producer: run.runner };
  }
  const fragment = z.strictObject({
    runner: z.literal(runner),
    complete: z.boolean(),
    tests: contracts.result.array(),
  });
  const fragments = readdirSync(spool)
    .sort()
    .map((f) => parseData(fragment, json(local(spool, f)), f));
  return {
    tests: fragments.flatMap((f) => f.tests),
    complete: fragments.every((f) => f.complete),
    producer: runner,
  };
}

function paths(directory: string) {
  const stat = lstatSync(directory, { throwIfNoEntry: false });
  if (!stat)
    fail(
      "NO_RESULTS",
      "No test results at " +
        directory +
        ". Run light-spec test run first or use test check --static to inspect links.",
    );
  if (stat.isSymbolicLink()) fail("SYMLINK", directory);
  if (stat.isFile()) {
    if (existsSync(directory + ".pending")) fail("PENDING", directory);
    return [directory];
  }
  if (files(directory, ["**/*.json.pending"]).length)
    fail("PENDING", "An unfinished run is present in " + directory);
  return files(directory, ["**/*.json"]).map((f) => local(directory, f));
}
export function readRuns(dir: string): Run[] {
  return paths(dir).map((p) => parseData(contracts.run, json(p), p));
}

/** Supplied in memory by the CI adapter, never read from an artifact or project config. */
export interface MergedResults {
  directory: string;
  target: string;
  source: Identity;
}

export function loadResults(
  root: string,
  config: Config,
  results: string | MergedResults,
  topology?: string,
  expectedParts?: string[],
  surfaces?: string,
): Evidence {
  const dir = typeof results === "string" ? results : results.directory;
  const evidence = combineRuns(readRuns(resolve(root, dir)), expectedParts ?? config.requiredParts);
  const actual = identify(
    root,
    config,
    topology ?? evidence.identity.topology,
    evidence.identity.runId,
    surfaces,
  );
  const id = evidence.identity;
  if (typeof results !== "string") {
    if (
      !actual.tree ||
      !actual.repository ||
      actual.revision !== results.target ||
      !sameIdentity(id, results.source) ||
      !sameIdentity(id, {
        ...actual,
        revision: results.source.revision,
        attempt: results.source.attempt,
      })
    )
      fail("STALE_RESULTS", "Report does not match the tested merge or current checkout");
    if (!evidence.complete || evidence.tests.some((t) => !["passed", "skipped"].includes(t.status)))
      fail("INCOMPLETE_RESULTS", "Only complete passing pull request results can be reused");
    return evidence;
  }
  if (
    process.env.GITHUB_ACTIONS === "true" &&
    process.env.GITHUB_RUN_ID &&
    (id.runId !== process.env.GITHUB_RUN_ID || id.attempt !== actual.attempt)
  )
    fail("STALE_ATTEMPT", "Reports must come from this workflow run and attempt");
  if (
    id.revision !== actual.revision ||
    id.tree !== actual.tree ||
    id.fingerprint !== actual.fingerprint ||
    id.topology !== actual.topology ||
    (actual.repository && id.repository !== actual.repository)
  )
    fail("STALE_RESULTS", "Report does not match this project revision, fingerprint or topology");
  return evidence;
}

/** Legacy inputs support analysis only. They cannot establish a trusted native run. */
export function legacyEvidence(
  root: string,
  config: Config,
  dir: string,
  topology = "local",
): Evidence {
  const identity = identify(root, config, topology, "legacy");
  const tests: TestResult[] = [];
  const reports = paths(resolve(root, dir));
  for (const file of reports) {
    const value = json(file) as Record<string, unknown>;
    if (value.revision && value.revision !== identity.revision) fail("STALE_RESULTS", file);
    if (value.incomplete === true) continue;
    if (value.version === 2) {
      if (value.topology !== topology) fail("MIXED_RUNS", file);
      const report = parseData(
        z.object({
          fingerprint: z.string(),
          tests: z.array(
            z.object({
              file: z.string(),
              title: z.string(),
              status: contracts.result.shape.status,
              mode: z.string().optional(),
              scenarios: contracts.result.shape.scenarios,
              ui: contracts.result.shape.ui,
              surfaces: contracts.result.shape.surfaces,
              executions: contracts.result.shape.executions.default([]),
            }),
          ),
        }),
        value,
        file,
      );
      for (const test of report.tests)
        tests.push(parseData(contracts.result, { ...test, mode: test.mode ?? "default" }, file));
    } else {
      const report = parseData(
        z.object({
          testResults: z.array(
            z.object({
              name: z.string(),
              status: z.string(),
              assertionResults: z.array(
                z.object({
                  fullName: z.string().optional(),
                  title: z.string().optional(),
                  status: z.string(),
                }),
              ),
            }),
          ),
        }),
        value,
        file,
      );
      for (const suite of report.testResults) {
        const path = posix(relative(root, resolve(root, suite.name)));
        for (const a of suite.assertionResults) {
          const status = ["pending", "disabled", "todo", "skipped"].includes(a.status)
            ? "skipped"
            : a.status;
          tests.push(
            parseData(
              contracts.result,
              { file: path, title: a.fullName ?? a.title, status, executions: [], mode: "default" },
              file,
            ),
          );
        }
        if (suite.status === "failed" && !suite.assertionResults.some((t) => t.status === "failed"))
          tests.push({
            file: path,
            title: "Suite error",
            status: "interrupted",
            mode: "default",
            executions: [],
          });
      }
    }
  }
  if (!tests.length) fail("NO_RESULTS", dir);
  return { identity, tests, missingParts: [], complete: false };
}

export function applyProposal(
  root: string,
  config: Config,
  proposal: Proposal,
  surfaces?: string,
  merged?: MergedResults,
) {
  const { identity } = proposal;
  const pending = proposal.changes.map((change) => {
    const before = read(root, change.path);
    const { value } = header(before, change.path);
    if (
      !/^specs\/canonical\/.+\.md$/.test(change.path) ||
      String(value.id) !== change.id ||
      (value.status ?? null) !== change.from ||
      value.status === "retired"
    )
      fail("STALE_PROPOSAL", change.path);
    return { file: change.path, before, after: withStatus(before, change.to) };
  });
  const current = identify(root, config, identity.topology, identity.runId, surfaces);
  if (
    current.fingerprint !== identity.fingerprint ||
    current.revision !== (merged?.target ?? identity.revision) ||
    (merged && !sameIdentity(merged.source, identity)) ||
    current.tree !== identity.tree
  )
    fail("STALE_PROPOSAL", "Recompute results");
  const written: typeof pending = [];
  try {
    for (const entry of pending) {
      if (read(root, entry.file) !== entry.before) fail("STALE_PROPOSAL", entry.file);
      write(root, entry.file, entry.after, true);
      written.push(entry);
    }
  } catch (error) {
    for (const entry of written.reverse())
      if (read(root, entry.file) === entry.after) write(root, entry.file, entry.before, true);
    throw error;
  }
}
