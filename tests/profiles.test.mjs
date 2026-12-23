import test from "node:test";
import assert from "node:assert/strict";
import { init, coverage, configuration, validate } from "../dist/cli/index.js";
import { contracts } from "../dist/core/index.js";
import { zaytra } from "../dist/adapter-zaytra/index.js";
import { fixture } from "./fixture.mjs";

test("SC-x012 platform conventions and metrics require an explicit registered profile", (t) => {
  const { root, put } = fixture(t);
  init(root, { example: true });
  put(
    "tests/shipping.test.mjs",
    `describeSurface({surface:"Query.price"},()=>{
  zaytraTest({sc:"SC-free", title:"threshold"}, run);
 });
 test("simple",{annotation:{type:"zaytra:sc",description:"SC-free"}},run);
 `,
  );
  put(
    "zaytra.testing.yml",
    "tests:\n  include: ['tests/**/*.mjs']\nthresholds:\n  graphqlOps: 80\n",
  );
  const normal = coverage({ root, static: true }).report;
  assert.equal(normal.totals.linkedScenarios.covered, 0);
  assert.equal(normal.totals.graphqlOps, undefined);
  assert.equal(
    contracts.config.safeParse({ protocol: 1, thresholds: { graphqlOps: 80 } }).success,
    false,
  );
  const options = { root, profile: zaytra.name };
  assert.equal(configuration(options).thresholds.graphqlOps, 80);
  const legacy = coverage({ ...options, static: true }).report;
  assert.equal(legacy.totals.linkedScenarios.covered, 1);
  assert.equal(legacy.totals.graphqlOps.total, 0);
  assert.equal(
    zaytra.coverage.operationReference({ kind: "graphql:ops", operation: "Query.price" }),
    "ops:Query.price",
  );
  put("apps/orders/app.manifest.ts", "export const app={};");
  assert.equal(validate({ root }).specs, 1);
  assert.throws(() => validate(options), { code: "MISSING_COMPOSITION" });
  assert.throws(() => configuration({ root, profile: "unknown" }), { code: "PROFILE" });
});
