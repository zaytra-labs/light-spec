import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";

export function checkReporters(root, install = true) {
  const cli = join(root, "node_modules/@zaytra/lightspec/dist/cli/main.js");
  const run = (...args) =>
    execFileSync(process.execPath, [cli, ...args], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    });
  const put = (name, data) => writeFileSync(join(root, name), data);
  if (install)
    execFileSync(
      "npm",
      [
        "install",
        "--legacy-peer-deps",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        "jest@30.5.2",
        "vitest@4.1.12",
        "@playwright/test@1.66.1",
      ],
      { cwd: root, stdio: "inherit" },
    );
  mkdirSync(join(root, "e2e/browser"), { recursive: true });
  mkdirSync(join(root, "tests"), { recursive: true });
  put(
    "tests/jest.test.cjs",
    'describe("pricing",()=>{it("SC-free Jest",()=>expect(50).toBe(50))});\n',
  );
  put(
    "tests/vitest.test.mjs",
    'import {test,expect} from "vitest"; test("SC-free Vitest",()=>expect(50).toBe(50));\n',
  );
  put(
    "e2e/browser/threshold.spec.mjs",
    `import {test,expect} from "@playwright/test";
 import {recordExecution} from "@zaytra/lightspec/reporters/playwright";
 const quote=async ({},info)=>{
   const price=()=>50;
   const total=price();
   recordExecution(info,{operation:"Query.price",status:"ok"});
   expect(total).toBe(50);
 };
 test.describe("Prices",()=>{
   test.describe("Retail",()=>{
     test("SC-free Playwright", {annotation:[{type:"lightspec:surface",description:"Query.price"},{type:"lightspec:ui",description:"UI-free"}]},quote);
   });
   test.describe("Wholesale",()=>{
     test("SC-free Playwright", {annotation:[{type:"lightspec:surface",description:"Query.price"},{type:"lightspec:ui",description:"UI-free"}]},quote);
   });
 });
 `,
  );
  put("price.ts", "/** @e2e UI-free — Free shipping boundary */\nexport const price=50;\n");
  put(
    "operations.json",
    JSON.stringify({
      version: 1,
      operations: [
        {
          id: "Query.price",
          unitKind: "service",
          unitName: "orders",
          kind: "graphql:admin:query",
          sourceFile: "price.ts",
          canonicalTestFile: "e2e/browser/threshold.spec.mjs",
        },
      ],
    }),
  );
  put(
    "lightspec.yml",
    `protocol: 1
tests:
  ui: [price.ts]
surfaces: operations.json
requiredParts: [node, jest, vitest, playwright]
requireComplete: true
thresholds:
  scenarios: 100
  graphql: 100
  ui: 100
`,
  );
  const bin = (name) => join(root, "node_modules/.bin", name);
  const collect = (name, ...args) =>
    run(
      "test",
      "run",
      "--runner",
      name,
      "--run-id",
      process.env.GITHUB_RUN_ID ?? "runner-smoke",
      "--test-command",
      JSON.stringify(args),
    );
  collect("node", process.execPath, "--test", "tests/shipping.test.mjs");
  collect("jest", bin("jest"), "--runInBand", "--runTestsByPath", "tests/jest.test.cjs");
  collect("vitest", bin("vitest"), "run", "tests/vitest.test.mjs");
  collect("playwright", bin("playwright"), "test", "e2e/browser/threshold.spec.mjs");
  const data = JSON.parse(run("test", "check", "--json"));
  assert.equal(data.passed, true, JSON.stringify(data.violations));
  assert.equal(data.complete, true);
  for (const key of ["scenarios", "operations", "ui"])
    assert.equal(data.totals[key].percentage, 100, key);
  for (const runner of ["node", "jest", "vitest", "playwright"]) {
    const report = JSON.parse(readFileSync(join(root, ".lightspec/results/" + runner + ".json")));
    assert.equal(report.runner, runner);
    assert.equal(report.tests.length, runner === "playwright" ? 2 : 1);
    for (const result of report.tests) assert.equal(result.status, "passed");
    if (runner === "playwright")
      assert.deepEqual(report.tests.map((t) => t.suites.join("/")).sort(), [
        "Prices/Retail",
        "Prices/Wholesale",
      ]);
  }
  console.log("Node, Jest, Vitest and Playwright contributed to one complete run.");
}
