import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { init, runCommand, loadResults } from "../dist/cli/index.js";
import { invocation, runnerArgs } from "../dist/cli/commands.js";
import { fixture } from "./fixture.mjs";

test("SC-c011 CI commands remain data across YAML, expressions and shell arguments", (t) => {
  const { root, get } = fixture(t);
  const argv = [
    "./node_modules/.bin/vitest",
    "run",
    "tests/some file",
    "$HOME",
    "$(echo hello)",
    "'quoted'",
  ];
  init(root, { ci: true, runner: "vitest", testCommand: JSON.stringify(argv) });
  const generated = parse(get(".github/workflows/lightspec.yml"));
  const step = generated.jobs.contracts.steps.find((s) => s.env?.LIGHT_SPEC_COMMAND);
  assert.deepEqual(JSON.parse(step.env.LIGHT_SPEC_COMMAND), argv);
  assert.equal(step.env.LIGHT_SPEC_RUNNER, "vitest");
  const reusable = parse(readFileSync(".github/workflows/check.yml", "utf8"));
  assert.equal(reusable.on.workflow_call.inputs.runner.default, "node");
  assert.equal(reusable.on.workflow_call.inputs["test-command"].default, "[]");
  const other = reusable.jobs.check.steps.find((s) => s.env?.LIGHT_SPEC_COMMAND);
  assert.equal(step.run, other.run);
  assert.match(step.run, /--runner "\$LIGHT_SPEC_RUNNER" --test-command "\$LIGHT_SPEC_COMMAND"/);
  for (const testCommand of [
    "not JSON",
    "{}",
    '[""]',
    "[42]",
    JSON.stringify(["${{ github.token }}"]),
  ]) {
    assert.throws(() => init(root, { ci: true, runner: "external", testCommand }), {
      code: "COMMAND",
    });
  }
  assert.throws(() => invocation({ runner: "invalid" }), { code: "RUNNER" });
  assert.throws(() => invocation({ runner: "external" }), { code: "COMMAND" });
  assert.throws(() => invocation({ testCommand: "[]" }, ["other"]), { code: "COMMAND" });
  for (const name of ["node", "vitest", "jest", "playwright"]) {
    const flags = runnerArgs(root, name, []);
    assert.ok(flags.some((s) => s.endsWith("/reporters/" + name + ".js")));
  }
  const manual = ["npx", "jest", "--reporters=@zaytra/lightspec/reporters/jest"];
  assert.deepEqual(runnerArgs(root, "jest", manual), manual);
});

test("SC-x010 external producers return exactly one fresh report for the requested part", (t) => {
  const { root, put } = fixture(t);
  const config = { protocol: 1, requiredParts: ["api"] };
  const options = { runner: "external", topology: "standard" };
  put(
    "produce.mjs",
    `import {writeFileSync} from "node:fs";
 import {join} from "node:path";
 const {LIGHT_SPEC_RESULTS, LIGHT_SPEC_PART, LIGHT_SPEC_IDENTITY, LIGHT_SPEC_MODE}=process.env;
 const report={version:1,identity:JSON.parse(LIGHT_SPEC_IDENTITY),runner:"sample",part:LIGHT_SPEC_PART,complete:true,
 tests:[{file:"example.test",mode:LIGHT_SPEC_MODE,title:"SC-free",status:"passed",executions:[]}]};
 if(process.argv[2]==="stale")report.identity.runId="stale";
 if(process.argv[2]==="other")report.part="unknown";
 if(process.argv[2]==="extra")writeFileSync(join(LIGHT_SPEC_RESULTS,"extra.json"),JSON.stringify(report));
 writeFileSync(join(LIGHT_SPEC_RESULTS,"sample.json"),JSON.stringify(report));
 `,
  );
  const invoke = (arg) => runCommand(root, config, options, [process.execPath, "produce.mjs", arg]);
  assert.equal(invoke("normal"), 0);
  const check = () => loadResults(root, config, ".lightspec/results", "standard");
  assert.equal(check().complete, true);
  for (const arg of ["stale", "extra", "other"]) {
    assert.throws(() => invoke(arg), { code: "EXTERNAL_REPORT" });
    assert.throws(check, { code: "PENDING" });
  }
  assert.equal(invoke("normal"), 0);
  assert.equal(check().tests[0].title, "SC-free");
});
