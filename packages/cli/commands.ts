import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { fail } from "../core/contracts.js";

export interface CommandOptions {
  runner?: string;
  testCommand?: string;
}

/** Carry argv as data through the workflow, environment and CLI. Never run a shell here. */
export function invocation(options: CommandOptions, positional: string[] = []) {
  const runner = options.runner ?? "node";
  if (!["node", "jest", "vitest", "playwright", "external"].includes(runner))
    fail("RUNNER", "Expected node, jest, vitest, playwright or external");
  let command = positional;
  if (options.testCommand !== undefined) {
    if (positional.length) fail("COMMAND", "Choose --test-command or arguments after --");
    let argv: unknown;
    try {
      argv = JSON.parse(options.testCommand);
    } catch {
      fail("COMMAND", "Expected a JSON array of command arguments");
    }
    if (
      !Array.isArray(argv) ||
      argv.some((s) => typeof s !== "string" || s.includes("\0")) ||
      (argv.length && !argv[0].trim())
    )
      fail("COMMAND", "Expected a JSON array of command arguments");
    command = argv;
  }
  if (runner === "external" && !command.length)
    fail("COMMAND", "An external producer needs a test command");
  return { runner, command };
}

export function runnerArgs(root: string, runner: string, command: string[]) {
  if (runner === "external") return command;
  const reporter = fileURLToPath(new URL("../reporters/" + runner + ".js", import.meta.url));
  if (runner === "node") {
    const args = command.length ? [...command] : [process.execPath, "--test"];
    if (!args.includes("--test")) fail("COMMAND", "The Node runner expects node --test [files]");
    args.splice(
      args.indexOf("--test") + 1,
      0,
      "--test-reporter=spec",
      "--test-reporter-destination=stdout",
      "--test-reporter=" + reporter,
      "--test-reporter-destination=stderr",
    );
    return args;
  }
  const defaults = runner === "jest" ? "--runInBand" : runner === "vitest" ? "run" : "test";
  const args = command.length ? [...command] : [join(root, "node_modules/.bin", runner), defaults];
  const flag = runner === "jest" ? "--reporters" : "--reporter";
  if (!args.some((arg) => arg === flag || arg.startsWith(flag + "=")))
    args.push(flag + "=" + reporter);
  return args;
}
