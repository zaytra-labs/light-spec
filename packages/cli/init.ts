import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fail } from "../core/contracts.js";
import { local, read, write } from "./io.js";
import { git } from "./git.js";
import { invocation, type CommandOptions } from "./commands.js";
export const rules = `# Executable specifications

Read the effective contract with \`light-spec specs compose <id>\` before changing behavior.
Write requirements in \`specs/canonical/\` and keep design notes in \`specs/docs/\`.
Keep stable four-character IDs when moving files. Give each rule at least one scenario.
Reference scenarios in test names or literal metadata. Leave status unset until tests run.
Change the spec with its implementation. For a behavior-preserving refactor use a final
commit trailer such as \`Spec-Unchanged: demo - rename local variable\`.
Run \`light-spec specs validate\` and \`light-spec specs check-changes --staged\`.
Review the diff from \`light-spec specs record-results <directory> --dry-run\`.
`;
export const example = `---
id: demo
type: contract
title: Shipping threshold
implementation:
  - src/shipping.mjs
---

## Requirements

### BR-ship — Free shipping

Orders of at least 50 units must ship free.

#### SC-free — Exact threshold

When an order reaches 50 units, its shipping charge is zero.
`;
export const exampleImplementation = `export const shipping = (total) => (total >= 50 ? 0 : 5);
`;
export const exampleTest = `import test from "node:test";
import assert from "node:assert/strict";
import { shipping } from "../src/shipping.mjs";

test("SC-free shipping is free at the threshold", () => {
  assert.equal(shipping(50), 0);
});
`;
const hook = `#!/bin/sh
set -eu
bin="./node_modules/.bin/light-spec"
if [ ! -x "$bin" ]; then bin=light-spec; fi
`;
function template(options: CommandOptions) {
  const { runner, command } = invocation(options);
  const argv = JSON.stringify(command);
  if (argv.includes("${{"))
    fail("COMMAND", "GitHub expressions are not allowed in generated commands");
  return `name: Light Spec
run-name: >-
  \${{ github.event_name == 'pull_request' && format('PR #{0} @ {1}',
  github.event.pull_request.number, github.sha) || github.ref_name }}
on:
  pull_request:
  push:
    branches: [main]
permissions:
  contents: read
  actions: read
  pull-requests: read
jobs:
  contracts:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce
        with:
          node-version: 24
      - run: npm ci
      - run: ./node_modules/.bin/light-spec specs validate
      - name: Check the merged pull request results
        id: reuse
        if: github.event_name == 'push' && github.ref == 'refs/heads/main'
        env:
          GH_TOKEN: \${{ github.token }}
          BASE: \${{ github.event.before }}
        run: |
          args=()
          if [[ -n "$BASE" && ! "$BASE" =~ ^0+$ ]]; then args+=(--base "$BASE"); fi
          ./node_modules/.bin/light-spec test reuse "\${args[@]}"
      - name: Run tests
        if: steps.reuse.outputs.source == ''
        env:
          LIGHT_SPEC_RUNNER: ${JSON.stringify(runner)}
          LIGHT_SPEC_COMMAND: ${JSON.stringify(argv)}
        run: ./node_modules/.bin/light-spec test run --runner "$LIGHT_SPEC_RUNNER" --test-command "$LIGHT_SPEC_COMMAND"
      - if: "!cancelled() && steps.reuse.outputs.source == ''"
        env:
          BASE: \${{ github.event.pull_request.base.sha || github.event.before }}
        run: |
          set -euo pipefail
          cli=./node_modules/.bin/light-spec
          args=(--results .light-spec/results)
          if [[ -n "$BASE" && ! "$BASE" =~ ^0+$ ]]; then args+=(--base "$BASE"); fi
          "$cli" test check --require-complete "\${args[@]}"
          "$cli" specs check-changes "\${args[@]}"
      - if: github.event_name == 'pull_request'
        uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9
        with:
          name: light-spec-\${{ github.run_attempt }}
          path: .light-spec/results/
          include-hidden-files: true
          if-no-files-found: error
`;
}
export function init(
  root: string,
  options: CommandOptions & {
    hooks?: boolean;
    ci?: boolean;
    example?: boolean;
    dryRun?: boolean;
  } = {},
) {
  const planned = new Map<string, string>([
    ["light-spec.yml", "protocol: 1\nprofile: standard\nthresholds:\n  scenarios: 80\n"],
    ["specs/AGENTS.md", rules],
    ["specs/docs/index.md", "# Design notes\n"],
    [
      "specs/schema/spec.schema.json",
      readFileSync(new URL("../../schemas/v1/frontmatter.schema.json", import.meta.url), "utf8"),
    ],
    ["specs/canonical/.gitkeep", ""],
  ]);
  if (options.example) {
    planned.set("specs/canonical/shipping.md", example);
    planned.set("src/shipping.mjs", exampleImplementation);
    planned.set("tests/shipping.test.mjs", exampleTest);
  }
  if (!options.ci && (options.runner !== undefined || options.testCommand !== undefined))
    fail("FLAGS", "Use --ci to configure a test command");
  if (options.ci) planned.set(".github/workflows/light-spec.yml", template(options));
  const ignore = ["node_modules/", "*.tgz", ".light-spec/", "specs/system/"];
  const previous = existsSync(local(root, ".gitignore")) ? read(root, ".gitignore") : "";
  const extra = ignore.filter((line) => !previous.split(/\r?\n/).includes(line));
  if (extra.length)
    planned.set(
      ".gitignore",
      previous + (previous && !previous.endsWith("\n") ? "\n" : "") + extra.join("\n") + "\n",
    );
  if (options.hooks) {
    let gitRoot = "";
    try {
      gitRoot = git(root, ["rev-parse", "--show-toplevel"]).trim();
    } catch {
      fail("NO_GIT", "Initialize Git before using --hooks");
    }
    if (realpathSync(root) !== realpathSync(gitRoot))
      fail("NESTED_PROJECT", "Use the parent repository's hook manager");
    const path = git(root, [
      "config",
      "--get-regexp",
      "^core\\.hookspath$|^core\\.repositoryformatversion$",
    ]).match(/^core\.hookspath (.+)$/m)?.[1];
    if (path && path !== ".githooks") fail("HOOK_CONFLICT", path);
    const old = resolve(root, git(root, ["rev-parse", "--git-path", "hooks"]).trim());
    if (!path && existsSync(old) && readdirSync(old).some((f) => !f.endsWith(".sample")))
      fail("HOOK_CONFLICT", "Existing Git hooks. Integrate the checks manually.");
    planned.set(
      ".githooks/pre-commit",
      hook +
        `docs=$(git ls-files --cached --others --exclude-standard -- 'specs/canonical/*.md')
if [ -n "$docs" ]; then "$bin" specs validate; fi
`,
    );
    planned.set(
      ".githooks/commit-msg",
      hook +
        '"$bin" specs check-changes --staged --message "$1" ${LIGHT_SPEC_RESULTS:+--results "$LIGHT_SPEC_RESULTS"}\n',
    );
  }
  const changes: string[] = [],
    preserved: string[] = [];
  for (const [path, content] of planned) {
    if (existsSync(local(root, path))) {
      if (read(root, path) === content) continue;
      if (path.startsWith(".githooks/")) fail("HOOK_CONFLICT", path);
      if (path !== ".gitignore") {
        preserved.push(path);
        continue;
      }
    }
    changes.push(path);
  }
  if (!options.dryRun) {
    for (const path of changes)
      write(
        root,
        path,
        planned.get(path)!,
        path === ".gitignore",
        path.startsWith(".githooks/") ? 0o755 : 0o644,
      );
    if (options.hooks) git(root, ["config", "--local", "core.hooksPath", ".githooks"]);
  }
  return { changes, preserved };
}
