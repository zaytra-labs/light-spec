#!/usr/bin/env node
import { Command } from "commander";
import { appendFileSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { compose, fail, SpecError } from "../core/index.js";
import { check, checkLanguage, coverage, validate, hasDefaultResults } from "./index.js";
import { configuration, exportCatalog, projectGraph, inventory, type Options } from "./project.js";
import { init } from "./init.js";
import { createBundle, sync } from "./bundle.js";
import { scaffold } from "./scaffold.js";
import { applyProposal, runCommand, identify } from "./results.js";
import { write } from "./io.js";
import { tryReuse } from "./github.js";

const { version } = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
);
const app = new Command("light-spec")
  .version(version)
  .description("Trace Markdown requirements to test results.")
  .option("--root <directory>", "Project directory", process.cwd())
  .option("--profile <name>", "standard or zaytra-compat")
  .option("--surfaces <file>", "Read an external operation manifest")
  .option("--json", "Emit machine-readable output");
function context(): Options {
  const { root, profile, surfaces } = app.opts();
  return { root: realpathSync(resolve(root)), profile, surfaces };
}
function output(value: unknown, summary?: string) {
  console.log(!app.opts().json && summary !== undefined ? summary : JSON.stringify(value, null, 2));
}
function show(data: unknown, path?: string) {
  if (path)
    write(
      context().root,
      path,
      typeof data === "string" ? data : JSON.stringify(data, null, 2) + "\n",
    );
  else if (typeof data === "string") process.stdout.write(data);
  else output(data);
}
app
  .command("init")
  .description("Set up a project without overwriting existing files")
  .option("--example", "Add an executable Node example")
  .option("--hooks", "Activate Git hooks")
  .option("--ci", "Install a pull request workflow for npm projects")
  .option("--runner <name>", "CI runner (node, jest, vitest, playwright or external)")
  .option("--test-command <json>", "CI test command as a JSON array")
  .option("--dry-run", "Preview filesystem changes")
  .action((opts) => output(init(context().root, opts)));

const lint = app.command("lint").description("Check repository conventions");
lint
  .command("language")
  .description("Check tracked files, or commit messages and PR_TITLE and PR_BODY")
  .option("--messages <range>", "Inspect a Git range and pull request text")
  .action((opts) => {
    const result = checkLanguage(context().root, opts.messages);
    output(result, result.message);
    if (!result.passed) process.exitCode = 1;
  });

const specs = app.command("specs").description("Validate, compose and distribute specifications");
specs
  .command("validate")
  .option("--structure-only", "Inspect structure without validating status claims")
  .option("--results <path>", "Prove changed status claims with fresh native reports")
  .action((o) => {
    const summary = validate({
      ...context(),
      results: o.results ?? process.env.LIGHT_SPEC_RESULTS,
      structureOnly: o.structureOnly,
    });
    output(
      summary,
      `Valid: ${summary.specs} specs, ${summary.requirements} rules, ${summary.scenarios} scenarios, ${summary.systemSpecs} system specs`,
    );
  });
specs
  .command("graph")
  .description("Export the parsed specification graph")
  .option("-o, --output <path>")
  .action((o) => show(projectGraph(context()), o.output));
specs
  .command("compose <id>")
  .description("Expand a specification and all included rules")
  .option("-o, --output <path>")
  .action((id, o) => {
    const ctx = context();
    validate(ctx);
    show(compose(projectGraph(ctx), id), o.output);
  });
specs
  .command("check-changes")
  .description("Check implementation changes and new status claims")
  .option("--base <ref>")
  .option("--staged")
  .option("--message <file>")
  .option("--results <path>")
  .option("--structure-only")
  .action((o) => {
    const result = check({ ...context(), ...o });
    output(
      result,
      result.passed
        ? "Consistent: " + result.changed.length + " changed files"
        : result.violations.map((i) => i.code + " " + i.message).join("\n"),
    );
    if (!result.passed) process.exitCode = 1;
  });
specs
  .command("record-results <directory>")
  .description("Propose or apply status updates from native reports")
  .option("--dry-run")
  .option("--topology <name>")
  .action((directory, o) => {
    const ctx = context();
    const { proposal, config } = coverage({ ...ctx, results: directory, topology: o.topology });
    if (!proposal) fail("NO_RESULTS", directory);
    if (!o.dryRun) applyProposal(ctx.root, config, proposal, ctx.surfaces);
    output(proposal);
  });
specs
  .command("bundle")
  .description("Package canonical specs and public documentation")
  .requiredOption("--namespace <name>")
  .option("-o, --output <file>")
  .action((o) => {
    validate(context());
    show(createBundle(context().root, o.namespace), o.output);
  });
specs
  .command("sync")
  .description("Synchronize the configured system bundle")
  .option("--system-only")
  .option("--dry-run")
  .action((o) => output(sync(context().root, configuration(context()), o)));

const test = app
  .command("test")
  .description("Discover tests, collect results and enforce coverage");
test
  .command("inventory")
  .description("List public operations and specification IDs")
  .option("--include-internal", "Also export internal operations")
  .option("-o, --output <file>")
  .action((o) => {
    const ctx = context(),
      config = configuration(ctx),
      graph = projectGraph(ctx, config);
    show(
      {
        version: 1,
        operations: (inventory(ctx, config) ?? []).filter(
          (op) => !op.internal || o.includeInternal || config.includeInternalWorkflows,
        ),
        specs: graph.documents.map((d) => ({ key: d.key, path: d.path })),
      },
      o.output,
    );
  });
test
  .command("catalog")
  .description("Export active declarations and empty test markers")
  .option("-o, --output <file>")
  .action((o) => {
    const ctx = context();
    show(exportCatalog(ctx.root, configuration(ctx)), o.output);
  });
test
  .command("scaffold <target>")
  .description("Generate a disabled Playwright test for an operation")
  .option("--dry-run")
  .option("--with-query")
  .action((target, o) => output(scaffold(context(), target, o)));
test
  .command("identity")
  .description("Print the current input identity for external runners")
  .option("--run-id <id>")
  .option("--topology <name>")
  .action((o) => {
    const ctx = context();
    output(identify(ctx.root, configuration(ctx), o.topology, o.runId, ctx.surfaces));
  });
test
  .command("reuse")
  .description("Check the merged pull request's results on a GitHub Actions push to main")
  .option("--base <ref>", "Check changes relative to the previous main commit")
  .option("--artifact <prefix>", "Artifact name before the attempt suffix", "light-spec")
  .option("--topology <name>", "Expected test topology", "local")
  .option("--record <run/attempt>", "Recheck the selected source and apply its status proposal")
  .action((o) => {
    if (o.record !== undefined && o.base) fail("FLAGS", "Use --base or --record separately");
    const result = tryReuse({ ...context(), ...o });
    if (process.env.GITHUB_OUTPUT)
      appendFileSync(process.env.GITHUB_OUTPUT, "source=" + result.source + "\n");
    output(
      result,
      "reason" in result
        ? "No reusable results (" + result.reason + "). Run fresh tests."
        : "Reused results from PR #" + result.pr + ", run " + result.source,
    );
  });
test
  .command("run [command...]")
  .description("Collect reports. Pass the test command after --")
  .option("--part <name>")
  .option("--runner <name>", "node, jest, vitest, playwright or external", "node")
  .option("--test-command <json>", "Command as JSON argv, instead of arguments after --")
  .option("--results <path>")
  .option("--mode <mode>")
  .option("--topology <name>")
  .option("--run-id <id>")
  .action((command, o) => {
    const ctx = context();
    process.exitCode = runCommand(
      ctx.root,
      configuration(ctx),
      { ...o, surfaces: ctx.surfaces },
      command,
    );
  });
for (const action of ["coverage", "check"]) {
  test
    .command(action)
    .description(
      action === "check"
        ? "Enforce the selected coverage gates"
        : "Print links or measured coverage",
    )
    .option("--static", "Ignore reports and count links only")
    .option("--base <ref>")
    .option("--base-surfaces <file>")
    .option("--results <path>", "Native report file or directory")
    .option("--legacy-report <path>", "Inspect legacy reports without updating statuses")
    .option("--topology <name>")
    .option("--require-complete")
    .option("--fail-on-dangling")
    .option("--strict-layout")
    .option("--strict-metadata")
    .option("--min-scenarios <n>")
    .option("--min-ui <n>")
    .option("--min-graphql <n>")
    .option("--min-workflows <n>")
    .option("--markdown")
    .option("--uncovered")
    .option("-o, --output <file>")
    .action((o) => {
      const ctx = context();
      if (
        action === "coverage" &&
        !o.results &&
        !o.legacyReport &&
        !o.topology &&
        !hasDefaultResults(ctx.root, configuration(ctx))
      )
        o.static = true;
      if (action === "check" && o.legacyReport)
        fail(
          "LEGACY_REPORT",
          "Inspect legacy reports with test coverage. Only native runs can satisfy checks.",
        );
      const { report } = coverage({ ...ctx, ...o });
      const metrics = report.hasRuntimeReport
        ? ["scenarios", "operations", "ui"]
        : ["linkedScenarios", "linkedOperations", "linkedUi"];
      const lines = metrics.map((key) => {
        const m = report.totals[key]!;
        return [
          key,
          m.covered + "/" + (m.total - m.ignored),
          m.percentage === null ? "n/a" : m.percentage + "%",
        ];
      });
      const title = report.hasRuntimeReport ? "Runtime coverage" : "Static links";
      const text = o.markdown
        ? [
            "# " + title,
            "",
            "| Metric | Count | Percentage |",
            "| --- | ---: | ---: |",
            ...lines.map((line) => "| " + line.join(" | ") + " |"),
          ]
        : [title, ...lines.map((row) => row.join("  "))];
      if (o.uncovered) {
        for (const s of report.scenarios)
          if (!s.ignoredReason && !(report.hasRuntimeReport ? s.covered : s.linked))
            text.push("- " + s.scenario.id + " " + s.scenario.specPath);
        for (const op of report.operations)
          if (!op.ignoredReason && !(report.hasRuntimeReport ? op.covered : op.linked))
            text.push("- " + op.operation.id);
        for (const item of report.ui.items)
          if (!(report.hasRuntimeReport ? item.covered : item.tests.length))
            text.push("- " + item.id + " " + item.file + ":" + item.line);
        for (const test of report.missingTests) text.push("- Missing execution " + test);
      }
      for (const problem of report.violations)
        text.push("- " + problem.code + " " + problem.message);
      show(app.opts().json ? report : text.join("\n") + "\n", o.output);
      if (action === "check" && !report.passed) process.exitCode = 1;
    });
}
try {
  app.parse(process.argv);
} catch (e) {
  const code = e instanceof SpecError ? e.code : "INPUT_ERROR";
  const message = e instanceof Error ? e.message : String(e);
  if (app.opts().json) console.error(JSON.stringify({ code, message }));
  else console.error(code + ": " + message);
  process.exitCode = 2;
}
