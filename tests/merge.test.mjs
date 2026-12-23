import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "yaml";
import { fixture } from "./fixture.mjs";
import { identify, init, loadResults } from "../dist/cli/index.js";
import { mergedRun, reuseMerged, tryReuse } from "../dist/cli/github.js";

const repository = "sample/shop";
const workflow = ".github/workflows/light-spec.yml";
const repo = { full_name: repository };
const target = "a".repeat(40);
const tree = "b".repeat(40);
const revision = "c".repeat(40);
const head = "d".repeat(40);
const before = "2026-03-05T07:00:00Z";
const after = "2026-03-05T09:00:00Z";
const pull = {
  number: 42,
  merge_commit_sha: target,
  merged_at: "2026-03-05T08:00:00Z",
  base: { ref: "main", repo },
  head: { sha: head },
};
const run = {
  id: 700,
  run_attempt: 2,
  run_number: 20,
  event: "pull_request",
  head_sha: head,
  status: "completed",
  conclusion: "success",
  created_at: before,
  updated_at: before,
  repository: repo,
  path: workflow,
  display_title: "PR #42 @ " + revision,
};
const commit = { sha: revision, parents: [{ sha: target }, { sha: head }], tree: { sha: tree } };

function lookup({ pulls = [pull], runs = [run], tested = commit } = {}) {
  const pages = {
    ["commits/" + pulls[0]?.merge_commit_sha + "/pulls?per_page=100"]: [[], pulls],
    ["actions/runs?event=pull_request&head_sha=" + pulls[0]?.head.sha + "&per_page=100"]: [
      { workflow_runs: runs.slice(0, 1) },
      { workflow_runs: runs.slice(1) },
    ],
    ["git/commits/" + tested.sha]: [tested],
  };
  return (path) => {
    assert.ok(path.startsWith("repos/" + repository + "/"));
    if (path.includes("/pulls?")) return [[], pulls];
    return pages[path.slice(("repos/" + repository + "/").length)];
  };
}

test("SC-v006 only the latest attempt of the matching PR workflow can authorize reuse", () => {
  const select = (options) => mergedRun(repository, workflow, target, tree, lookup(options));
  const older = { ...run, id: 699, run_number: 19 };
  const newer = (fields) => ({ ...run, id: 701, run_number: 21, ...fields });
  assert.deepEqual(
    select({
      runs: [
        older,
        run,
        newer({ path: ".github/workflows/other.yml" }),
        newer({ event: "push" }),
        newer({ repository: { full_name: "other/shop" } }),
        newer({ head_sha: target }),
        newer({ display_title: "PR #43 @ " + revision }),
      ],
    }),
    { pr: 42, revision, runId: "700", attempt: 2 },
  );
  for (const pulls of [
    [],
    [pull, pull],
    [{ ...pull, merged_at: null }],
    [{ ...pull, merge_commit_sha: head }],
    [{ ...pull, base: { ref: "branch", repo } }],
    [{ ...pull, base: { ref: "main", repo: { full_name: "other/shop" } } }],
  ]) {
    assert.throws(() => select({ pulls }), { code: "NO_MERGED_PR" });
  }
  for (const fields of [
    { status: "in_progress" },
    { conclusion: "failure" },
    { conclusion: "cancelled" },
    { updated_at: after },
    { created_at: after, updated_at: after },
    { display_title: "PR #42 @ invalid" },
  ]) {
    assert.throws(() => select({ runs: [run, newer(fields)] }));
  }
  assert.throws(() => select({ runs: [run, { ...run, run_attempt: 3, conclusion: "failure" }] }), {
    code: "NO_MERGED_RUN",
  });
  for (const tested of [
    { ...commit, tree: { sha: head } },
    { ...commit, parents: [{ sha: target }] },
    { ...commit, parents: [{ sha: head }, { sha: target }] },
  ]) {
    assert.throws(() => select({ tested }), { code: "MERGE_MISMATCH" });
  }
});

function squash(t) {
  const project = fixture(t);
  const { root, git, start } = project;
  start();
  git("commit", "--allow-empty", "-m", "Base");
  const base = git("rev-parse", "HEAD");
  init(root, { example: true });
  git("add", ".");
  const tree = git("write-tree");
  const head = git("commit-tree", tree, "-p", base, "-m", "Change");
  const revision = git("commit-tree", tree, "-p", base, "-p", head, "-m", "Tested merge");
  git("commit", "-m", "Squash");
  const target = git("rev-parse", "HEAD");
  assert.notEqual(revision, target);
  assert.equal(git("rev-parse", revision + "^{tree}"), git("rev-parse", "HEAD^{tree}"));
  const env = {
    GITHUB_ACTIONS: "true",
    GITHUB_EVENT_NAME: "push",
    GITHUB_REF: "refs/heads/main",
    GITHUB_SHA: target,
    GITHUB_WORKFLOW_REF: repository + "/" + workflow + "@refs/heads/main",
    GITHUB_REPOSITORY: repository,
    GITHUB_RUN_ID: "801",
    GITHUB_RUN_ATTEMPT: "1",
  };
  for (const [key, value] of Object.entries(env)) {
    const old = process.env[key];
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
    process.env[key] = value;
  }
  const pages = lookup({
    pulls: [{ ...pull, merge_commit_sha: target, head: { sha: head } }],
    runs: [{ ...run, head_sha: head, display_title: "PR #42 @ " + revision }],
    tested: { sha: revision, parents: [{ sha: base }, { sha: head }], tree: { sha: tree } },
  });
  const report = {
    version: 1,
    runner: "node",
    part: "node",
    complete: true,
    identity: { ...identify(root, { protocol: 1 }, "local", "700"), revision, attempt: 2 },
    tests: [
      {
        file: "tests/shipping.test.mjs",
        title: "SC-free shipping is free at the threshold",
        mode: "default",
        status: "passed",
        executions: [],
      },
    ],
  };
  function reuse(options = {}, data = report) {
    return reuseMerged(
      { root, ...options },
      {
        pages,
        download: (name, id, artifact, dir) => {
          assert.deepEqual([name, id, artifact], [repository, "700", "light-spec-2"]);
          writeFileSync(dir + "/node.json", JSON.stringify(data));
        },
      },
    );
  }
  return { ...project, base, target, report, reuse };
}

test("SC-x013 a squash can reuse original reports without weakening ordinary checks", (t) => {
  const { root, base, target, report, reuse, get, put } = squash(t);
  const spec = "specs/canonical/shipping.md";
  const result = reuse({ base });
  assert.equal(result.source, "700/2");
  assert.equal(result.target, target);
  assert.deepEqual(result.proposal.identity, report.identity);
  assert.equal(result.proposal.changes[0].to, "verified");
  assert.doesNotMatch(get(spec), /status:/);
  put(".light-spec/results/node.json", JSON.stringify(report));
  assert.throws(() => loadResults(root, { protocol: 1 }, ".light-spec/results"), {
    code: "STALE_ATTEMPT",
  });
  const sameRun = { ...report, identity: { ...report.identity, runId: "801", attempt: 1 } };
  put(".light-spec/results/node.json", JSON.stringify(sameRun));
  assert.throws(() => loadResults(root, { protocol: 1 }, ".light-spec/results"), {
    code: "STALE_RESULTS",
  });
  assert.throws(() => reuse({ record: "700/1" }), { code: "STALE_ATTEMPT" });
  assert.doesNotMatch(get(spec), /status:/);
  assert.deepEqual(reuse({ record: "700/2" }).proposal, result.proposal);
  assert.match(get(spec), /status: verified/);
});

test("SC-x013 reject foreign artifacts, partial results, changed inputs and dirty checkouts", (t) => {
  const { root, base, report, reuse, put, get } = squash(t);
  for (const fields of [
    { revision: target },
    { tree: target },
    { tree: undefined },
    { fingerprint: target + "e".repeat(24) },
    { runId: "801" },
    { attempt: 1 },
    { repository: "other/shop" },
    { topology: "different" },
  ]) {
    assert.throws(
      () => reuse({ base }, { ...report, identity: { ...report.identity, ...fields } }),
      { code: "STALE_RESULTS" },
    );
  }
  assert.throws(() => reuse({ base }, { ...report, complete: false }), {
    code: "INCOMPLETE_RESULTS",
  });
  for (const status of ["failed", "interrupted", "skipped"]) {
    assert.throws(() => reuse({ base }, { ...report, tests: [{ ...report.tests[0], status }] }));
  }
  assert.throws(
    () => reuse({ base }, { ...report, tests: [{ ...report.tests[0], title: "unknown" }] }),
    { code: "MERGE_COVERAGE" },
  );
  put("src/shipping.mjs", get("src/shipping.mjs").replace("50", "500"));
  assert.deepEqual(tryReuse({ root }), { source: "", reason: "DIRTY_HEAD" });
  assert.throws(() => tryReuse({ root, record: "700/2" }), { code: "DIRTY_HEAD" });
  process.env.GITHUB_EVENT_NAME = "pull_request";
  assert.deepEqual(tryReuse({ root }), { source: "", reason: "MERGE_CONTEXT" });
});

test("SC-c013 only a verified source skips the test step and the writer rechecks it", (t) => {
  const { root, get } = fixture(t);
  init(root, { ci: true });
  const read = (name) => parse(readFileSync(".github/workflows/" + name + ".yml", "utf8"));
  const generated = parse(get(workflow));
  const ci = read("ci"),
    reusable = read("check"),
    writer = read("statuses");
  for (const pipeline of [generated, ci]) {
    assert.match(
      pipeline["run-name"],
      /format\('PR #\{0\} @ \{1\}', github.event.pull_request.number, github.sha\)/,
    );
    assert.deepEqual(pipeline.on.push.branches, ["main"]);
    assert.ok(Object.hasOwn(pipeline.on, "pull_request"));
  }
  for (const job of [generated.jobs.contracts, ci.jobs.verify, reusable.jobs.check]) {
    const reuse = job.steps.find((s) => s.id === "reuse");
    assert.match(reuse.if, /github.event_name == 'push'/);
    assert.match(reuse.run, /test reuse/);
    const tests = job.steps.filter(
      (s) => s.run?.includes("test run") || s.run?.includes("npm run smoke"),
    );
    assert.ok(tests.length);
    for (const step of tests) assert.match(step.if, /steps.reuse.outputs.source == ''/);
    assert.ok(
      job.steps.some(
        (s) =>
          s.uses?.startsWith("actions/upload-artifact@") &&
          s.with.name.includes("github.run_attempt"),
      ),
    );
  }
  assert.match(reusable.on.workflow_call.outputs.source.value, /jobs.check.outputs.source/);
  const writerSteps = writer.jobs.statuses.steps;
  assert.ok(
    writerSteps.some(
      (s) => s.if === "inputs.source != ''" && s.run.includes('test reuse --record "$SOURCE"'),
    ),
  );
  assert.ok(
    writerSteps.some(
      (s) => s.if === "inputs.source == ''" && s.uses?.startsWith("actions/download-artifact@"),
    ),
  );
  assert.match(writerSteps.at(-1).run, /Spec-Results: \$source/);
});
