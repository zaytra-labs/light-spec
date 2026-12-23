import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { check, coverage, identify, init, validate } from "../dist/cli/index.js";
import { checkChanges, withStatus } from "../dist/core/index.js";
import { example } from "../dist/cli/init.js";
import { applyProposal } from "../dist/cli/results.js";
import { contracts } from "../dist/core/index.js";
import { fixture } from "./fixture.mjs";

const doc = "specs/canonical/shipping.md";
const suite = "tests/shipping.test.mjs";
const results = ".light-spec/results";
function setup(t, verified = false) {
  const box = fixture(t);
  const { root, put, get, git, start } = box;
  start();
  init(root, { example: true });
  if (verified) put(doc, withStatus(get(doc), "verified"));
  git("add", ".");
  git("commit", "-m", "Initial");
  return { ...box, base: git("rev-parse", "HEAD") };
}
function observe({ root, put }, complete = true, status = "passed") {
  put(
    results + "/node.json",
    JSON.stringify({
      version: 1,
      runner: "node",
      part: "node",
      complete,
      identity: identify(root, { protocol: 1 }),
      tests: [
        {
          file: suite,
          title: "SC-free shipping is free at the threshold",
          mode: "default",
          status,
          executions: [],
        },
      ],
    }),
  );
}
test("SC-c007 changed verified rules require a fresh complete execution or an explicit reset", (t) => {
  const box = setup(t, true);
  const { root, get, put, git } = box;
  observe(box);
  put(doc, get(doc).replaceAll("50", "500"));
  assert.equal(check({ root }).violations[0]?.code, "STALE_VERIFICATION");
  assert.throws(
    () => validate({ root }),
    /STALE_VERIFICATION|STALE_RESULTS|[Rr]eport does not match|verified/,
  );
  git("add", doc);
  assert.throws(() => check({ root, staged: true, results }), { code: "STALE_RESULTS" });
  for (const [complete, status] of [
    [false, "passed"],
    [true, "failed"],
    [true, "skipped"],
  ]) {
    observe(box, complete, status);
    assert.equal(check({ root, staged: true, results }).passed, false);
  }
  observe(box);
  assert.equal(check({ root, staged: true, results }).passed, true);
  assert.equal(validate({ root, results }).specs, 1);
  put(doc, get(doc).replace("status: verified\n", ""));
  assert.equal(check({ root }).passed, true);
});
test("SC-c008 a PR status claim needs observations of the exact checked out commit", (t) => {
  const box = setup(t);
  const { root, get, put, git, base } = box;
  put(doc, withStatus(get(doc), "verified"));
  git("add", doc);
  git("commit", "-m", "Claim");
  assert.equal(check({ root, base }).violations[0]?.code, "UNCONFIRMED_STATUS");
  observe(box, false);
  assert.equal(check({ root, base, results }).passed, false);
  observe(box);
  assert.equal(check({ root, base, results }).passed, true);
  put(suite, get(suite) + "\n");
  observe(box);
  assert.throws(() => check({ root, base, results }), { code: "DIRTY_HEAD" });
  git("add", suite);
  assert.throws(() => check({ root, base, results }), { code: "DIRTY_HEAD" });
});
test("SC-c009 removing a document cannot hide a change to its implementation", () => {
  const path = "src/shipping.mjs";
  const before = {
    version: 1,
    files: [doc, path],
    documents: { [doc]: example.replace(/^  - .+$/m, "  - " + path) },
  };
  const after = { version: 1, files: [path], documents: {} };
  const diff = { version: 1, paths: [doc, path], commits: [] };
  const result = checkChanges(before, after, diff);
  assert.equal(result.violations[0]?.code, "DELETED_SPEC");
  const retired = { ...before, documents: { [doc]: withStatus(before.documents[doc], "retired") } };
  assert.equal(checkChanges(retired, after, diff).passed, true);
});
test("SC-r004 a numeric threshold cannot substitute for a verified document's missing scenario", (t) => {
  const { root, get, put } = setup(t, true);
  const extra = ["more", "test", "case", "none"];
  put(
    doc,
    get(doc) +
      extra
        .map(
          (id) => "\n#### SC-" + id + " — Additional case\n\nThe result matches the requirement.\n",
        )
        .join(""),
  );
  put(
    suite,
    get(suite) +
      extra
        .slice(0, 3)
        .map((id) => 'test("SC-' + id + '",()=>assert.ok(true));')
        .join("\n"),
  );
  const { report } = coverage({ root, static: true });
  assert.equal(report.totals.linkedScenarios.percentage, 80);
  assert.equal(report.passed, false);
  assert.ok(report.violations.some((i) => i.code === "UNLINKED_VERIFIED"));
  assert.throws(() => validate({ root }), { code: "UNLINKED_VERIFIED" });
});

test("SC-c010 published CI entry points never skip status verification", (t) => {
  const { root, get } = fixture(t);
  init(root, { ci: true });
  for (const workflow of [
    get(".github/workflows/light-spec.yml"),
    ...[
      ".github/workflows/ci.yml",
      ".github/workflows/check.yml",
      ".github/workflows/statuses.yml",
      "actions/check/action.yml",
    ].map((file) => readFileSync(file, "utf8")),
  ]) {
    assert.doesNotMatch(workflow, /--structure-only/);
    assert.match(workflow, /specs check-changes/);
    assert.match(workflow, /--results/);
  }
});

test("SC-r005 only a full run can clear a verified claim after its last link disappears", (t) => {
  const box = setup(t, true);
  const { root, get, put, git } = box;
  const original = get(doc).replaceAll("\n", "\r\n");
  const edited =
    original + "\r\n#### SC-left — Lost link\r\n\r\nA second case needs an observation.\r\n";
  put(doc, edited);
  observe(box, false);
  assert.deepEqual(coverage({ root }).proposal.changes, []);
  observe(box);
  const { report, proposal, config } = coverage({ root });
  assert.equal(report.passed, false);
  assert.equal(report.complete, true);
  assert.equal(proposal.changes.length, 1);
  const [change] = contracts.proposal.parse(proposal).changes;
  assert.equal(change.from, "verified");
  assert.equal(change.to, null);
  applyProposal(root, config, proposal);
  assert.equal(get(doc), edited.replace("status: verified\r\n", ""));
  assert.deepEqual(coverage({ root }).proposal.changes, []);
  assert.equal(validate({ root }).scenarios, 2);
  git("add", doc);
  assert.equal(check({ root, staged: true, results }).passed, true);
});
