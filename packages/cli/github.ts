import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { fail, SpecError } from "../core/contracts.js";
import { git, gitIdentity } from "./git.js";
import { check, coverage, validate } from "./index.js";
import { configuration, type Options } from "./project.js";
import { applyProposal, identify, type MergedResults } from "./results.js";

const sha = z.string().regex(/^[0-9a-f]{40}$/);
const positive = z.int().positive();
const repo = z.object({ full_name: z.string() });
const pull = z.object({
  number: positive,
  merged_at: z.iso.datetime().nullable(),
  merge_commit_sha: sha.nullable(),
  head: z.object({ sha }),
  base: z.object({ ref: z.string(), repo }),
});
const run = z.object({
  id: positive,
  run_number: positive,
  run_attempt: positive,
  event: z.string(),
  repository: repo,
  head_sha: sha,
  path: z.string(),
  display_title: z.string(),
  status: z.string(),
  conclusion: z.string().nullable(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
});
const commit = z.object({ sha, tree: z.object({ sha }), parents: z.array(z.object({ sha })) });

function pages(path: string): unknown {
  return JSON.parse(
    execFileSync("gh", ["api", "--paginate", "--slurp", path], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );
}

function download(repository: string, id: string, name: string, directory: string) {
  execFileSync(
    "gh",
    ["run", "download", id, "--repo", repository, "--name", name, "--dir", directory],
    { stdio: "pipe" },
  );
}

// GitHub indexes Actions runs by PR head. run-name preserves the temporary merge SHA.
export function mergedRun(
  repository: string,
  workflow: string,
  target: string,
  tree: string,
  read = pages,
) {
  const api = "repos/" + repository;
  const pulls = pull
    .array()
    .array()
    .parse(read(api + "/commits/" + target + "/pulls?per_page=100"))
    .flat()
    .filter(
      (p) =>
        p.merged_at &&
        p.merge_commit_sha === target &&
        p.base.ref === "main" &&
        p.base.repo.full_name === repository,
    );
  const pr = pulls[0];
  if (pulls.length !== 1 || !pr?.merged_at)
    fail("NO_MERGED_PR", "Expected one merged pull request on main");
  const prefix = "PR #" + pr.number + " @ ";
  const candidates = z
    .object({ workflow_runs: run.array() })
    .array()
    .parse(read(api + "/actions/runs?event=pull_request&head_sha=" + pr.head.sha + "&per_page=100"))
    .flatMap((page) => page.workflow_runs)
    .filter(
      (r) =>
        r.event === "pull_request" &&
        r.repository.full_name === repository &&
        r.path === workflow &&
        r.head_sha === pr.head.sha &&
        r.display_title.startsWith(prefix),
    );
  // Select before checking the conclusion. Never substitute an older passing run.
  const latest = candidates.sort(
    (a, b) => b.run_number - a.run_number || b.run_attempt - a.run_attempt,
  )[0];
  if (
    !latest ||
    latest.status !== "completed" ||
    latest.conclusion !== "success" ||
    Date.parse(latest.created_at) > Date.parse(latest.updated_at) ||
    Date.parse(latest.updated_at) > Date.parse(pr.merged_at)
  )
    fail("NO_MERGED_RUN", "The latest PR run did not succeed before the merge");
  const revision = sha.parse(latest.display_title.slice(prefix.length));
  const [tested] = commit
    .array()
    .length(1)
    .parse(read(api + "/git/commits/" + revision));
  if (
    tested?.sha !== revision ||
    tested.parents.length !== 2 ||
    tested.parents[1]?.sha !== pr.head.sha ||
    tested.tree.sha !== tree
  )
    fail("MERGE_MISMATCH", "The tested PR head or Git tree differs");
  return { pr: pr.number, revision, runId: String(latest.id), attempt: latest.run_attempt };
}

interface ReuseOptions extends Options {
  base?: string;
  artifact?: string;
  topology?: string;
  record?: string;
}

/** Only a trusted main job resolves provenance. The download supplies observations only. */
export function reuseMerged(options: ReuseOptions, github = { pages, download }) {
  const { root, artifact = "light-spec", record } = options;
  const { GITHUB_REPOSITORY: repository, GITHUB_WORKFLOW_REF: ref } = process.env;
  const { revision: target, tree } = gitIdentity(root);
  if (
    !repository ||
    !/^[\w.-]+\/[\w.-]+$/.test(repository) ||
    process.env.GITHUB_ACTIONS !== "true" ||
    process.env.GITHUB_EVENT_NAME !== "push" ||
    process.env.GITHUB_REF !== "refs/heads/main" ||
    process.env.GITHUB_SHA !== target ||
    !tree ||
    !ref?.startsWith(repository + "/") ||
    !ref.endsWith("@refs/heads/main")
  )
    fail("MERGE_CONTEXT", "Expected the checked out main push in GitHub Actions");
  const workflow = ref.slice(repository.length + 1, -"@refs/heads/main".length);
  if (!/^\.github\/workflows\/[^/]+\.ya?ml$/.test(workflow) || !/^[\w][\w.-]*$/.test(artifact))
    fail("MERGE_CONTEXT", "Invalid workflow or artifact name");
  if (git(root, ["status", "--porcelain", "--untracked-files=all"]).trim())
    fail("DIRTY_HEAD", "Merge reuse requires a clean checkout");
  const { pr, ...origin } = mergedRun(repository, workflow, target, tree, github.pages);
  const source = origin.runId + "/" + origin.attempt;
  if (record !== undefined && record !== source)
    fail("STALE_ATTEMPT", "The checked pull request attempt is no longer current");
  const directory = mkdtempSync(join(tmpdir(), "light-spec-pr-"));
  try {
    const current = identify(
      root,
      configuration(options),
      options.topology,
      origin.runId,
      options.surfaces,
    );
    const results: MergedResults = { directory, target, source: { ...current, ...origin } };
    github.download(repository, origin.runId, artifact + "-" + origin.attempt, directory);
    const context = { ...options, results };
    validate(context);
    const { report, proposal, config } = coverage({ ...context, requireComplete: true });
    if (!report.complete || !report.passed || !proposal)
      fail("MERGE_COVERAGE", "Pull request results do not satisfy current coverage");
    if (record !== undefined) {
      applyProposal(root, config, proposal, options.surfaces, results);
      validate(context);
    }
    const changes = check(context);
    if (!changes.passed) fail("MERGE_CHANGES", "Pull request results do not confirm the changes");
    return { source, pr, target, proposal };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

// A cache miss requires running the normal test step. A writer must never silently switch sources.
export function tryReuse(options: ReuseOptions) {
  try {
    return reuseMerged(options);
  } catch (error) {
    if (options.record !== undefined) throw error;
    const reason = error instanceof SpecError ? error.code : "UNAVAILABLE";
    return { source: "", reason };
  }
}
