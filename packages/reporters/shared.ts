import { writeFileSync, realpathSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { safePath, contracts, parseData, type TestResult } from "../core/contracts.js";

export function row(file: string, title: string, status: string): TestResult {
  const root = process.env.LIGHT_SPEC_ROOT ?? process.cwd();
  const path = relative(realpathSync(root), resolve(file)).replaceAll("\\", "/");
  const normalized: TestResult["status"] =
    (
      {
        pass: "passed",
        passed: "passed",
        failed: "failed",
        fail: "failed",
        timedOut: "timedOut",
        interrupted: "interrupted",
        pending: "skipped",
        todo: "skipped",
        disabled: "skipped",
        skip: "skipped",
        skipped: "skipped",
      } as Record<string, TestResult["status"]>
    )[status] ?? "interrupted";
  return {
    file: safePath(path),
    title,
    status: normalized,
    mode: process.env.LIGHT_SPEC_MODE ?? "default",
    executions: [],
  };
}

/** The CLI binds fragments to the input snapshot. Reporters never guess the revision after a run. */
export function save(runner: string, tests: TestResult[], complete: boolean) {
  const spool = process.env.LIGHT_SPEC_SPOOL;
  if (!spool) return;
  const fragment = { runner, complete, tests: parseData(contracts.result.array(), tests, runner) };
  writeFileSync(join(spool, randomUUID() + ".json"), JSON.stringify(fragment), {
    flag: "wx",
    mode: 0o600,
  });
}
