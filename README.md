# LightSpec

**Track a requirement from a Markdown file to the tests that passed on a specific Git revision.** LightSpec checks whether an implementation change has a corresponding specification change, finds scenarios with no tests and proposes status edits for review.

Suppose free shipping starts at 50 units. A pull request raises the threshold to 500. Even with an 80% project coverage target, the shipping contract can keep `verified` only after a fresh, complete run passes all of its own scenarios. The reviewer still needs to check that the tests assert the new boundary.

## Start here

**[LIGHT_SPEC.md](LIGHT_SPEC.md) is the main document.** It explains the whole method: principles, file layout, document format, links to tests, statuses, daily workflow, adoption and review. It does not depend on a language, framework or tool, and following it requires no installation.

To introduce LightSpec in any repository, copy that file to `specs/LIGHT_SPEC.md` and give your coding agent this task:

```text
Read specs/LIGHT_SPEC.md and introduce LightSpec in this repository by following
"Adopt LightSpec". Do not change behavior. Start with <area> and report open questions.
```

The rest of this page describes the optional command line tool, which automates the checks.

## When to use it

- Use ordinary test tags when you only need to select a subset of tests.
- Consider Cucumber when you want executable Given/When/Then steps and step definitions. LightSpec keeps scenario descriptions in prose and matches IDs to your existing tests.
- Use LightSpec when reviewers need to see which rules changed, which tests exercise them and whether a recorded status is supported. It adds little value if the team does not maintain requirements and test links together.

## Choose an integration

You can follow the [method](LIGHT_SPEC.md) by hand. To automate it, use the reference CLI or your own tool. A tool written in any language can implement the [protocol](protocol/v1/README.md) with its [JSON formats](schemas/v1/) and replay the [conformance vectors](conformance/v1/). The reference CLI requires Node.js 22.14 or newer. You can run it only in CI and keep it out of the application.

| Project                    | Discover declarations                                                                    | Collect results                                     |
| -------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Any project, no tooling    | Search for scenario IDs in the tests                                                     | Read the test output and record evidence for review |
| JavaScript or TypeScript   | Built-in source scanner                                                                  | Node, Jest, Vitest or Playwright reporter           |
| Python unittest            | [Standard library adapter](adapters/python/light_spec_unittest.py) for direct test cases | The same adapter with `test run --runner external`  |
| Other languages or runners | Generate a catalog with source digests                                                   | Produce a v1 run report from the actual test runner |

See [runner setup](protocol/v1/integrations.md#collect-reports) and the [Python example](examples/README.md#api-manifest). For tests generated at runtime, supply a producer that understands your runner. Static scanning cannot infer arbitrary dynamic test names. Requirement prose may use any language. Structural headings and identifiers follow the protocol.

## Try it in a new project

**Pre-release.** The `@zaytra/lightspec` npm package has not been published. Build the archive in this repository or download the npm tarball artifact from a successful CI run for a reviewed commit.

```sh
npm ci --ignore-scripts
npm pack
```

The unscoped npm package `lightspec` belongs to another project. See the [migration notes](CHANGELOG.md#migrating-an-earlier-preview) for existing setups. In a separate project with a `package.json`, install that archive as a development dependency. Replace the path with the location of your archive.

```sh
npm install --save-dev /path/to/zaytra-lightspec-0.1.0.tgz
./node_modules/.bin/lightspec init --example
./node_modules/.bin/lightspec specs validate
./node_modules/.bin/lightspec test check --static
./node_modules/.bin/lightspec test run -- node --test tests/shipping.test.mjs
./node_modules/.bin/lightspec test check --require-complete
./node_modules/.bin/lightspec specs record-results .lightspec/results --dry-run
```

The first check counts links. The second uses observed results. The example prints these lines across the two checks.

```text
Static links
linkedScenarios  1/1  100%

Runtime coverage
scenarios  1/1  100%
```

The dry run proposes `verified` for document `demo` and lists `SC-free`. Remove `--dry-run` to apply the proposal. Review the diff before committing it.

### Write a contract

Save a file such as `specs/canonical/shipping.md`.

```markdown
---
id: demo
type: contract
title: Shipping threshold
implementation: [src/shipping.mjs]
---

## Requirements

### BR-ship — Free shipping

Orders of at least 50 units must ship free.

#### SC-free — Exact threshold

When an order reaches 50 units, its shipping charge is zero.
```

The starter places the implementation in `src/shipping.mjs`.

```js
export const shipping = (total) => (total >= 50 ? 0 : 5);
```

Reference the scenario ID in `tests/shipping.test.mjs`.

```js
import test from "node:test";
import assert from "node:assert/strict";
import { shipping } from "../src/shipping.mjs";

test("SC-free shipping is free at the threshold", () => {
  assert.equal(shipping(50), 0);
});
```

## What the status tells you

A scenario ID connects the rule to a test declaration. The report must match the test file, title, supplied suite path and required modes. A matching run identity ties the observations to the revision, project inputs and run attempt.

| Observation                                                    | Proposed status         |
| -------------------------------------------------------------- | ----------------------- |
| Every owned scenario passes in a complete run                  | `verified`              |
| An owned scenario fails before verification                    | `failed`                |
| An owned scenario fails after verification                     | `degraded`              |
| A complete run finds a verified scenario with no active test   | Remove the status       |
| Only partial evidence is available and no failure was observed | Keep the previous value |

A retired document stays `retired`. A missing link blocks a verified claim even when the project meets its threshold. An incomplete run cannot promote a document. The protocol [defines the full decision order](protocol/v1/README.md#5-decisions). A passing result cannot establish that the assertions are meaningful or that a report came from a trusted source.

## Add checks to a project

1. Preview `lightspec init --dry-run`. The starter sets an 80% project scenario threshold. Choose one appropriate to your project.
2. Read the effective requirements with `lightspec specs compose demo`. When you change the requirements, remove any stale `verified` value or collect fresh results. For an implementation-only refactor, explain it in a commit trailer such as `Spec-Unchanged: demo - rename local variable`.
3. At the Git root, `lightspec init --hooks` enables optional local checks. The first commit can precede the first contract. Stage all tested edits before committing an evidence-backed change with `LIGHT_SPEC_RESULTS=.lightspec/results git commit`.
4. Use `lightspec init --ci --runner vitest` for a starter npm workflow or adapt the commands below to your CI provider. Choose a [runner and argument array](protocol/v1/integrations.md#github-actions) appropriate to the project. Fetch base history first.

```sh
./node_modules/.bin/lightspec specs validate
./node_modules/.bin/lightspec test check --static --base origin/main
./node_modules/.bin/lightspec test run --runner vitest
./node_modules/.bin/lightspec test check --require-complete --base origin/main
./node_modules/.bin/lightspec specs check-changes --base origin/main --results .lightspec/results
```

The final command checks the committed change against the tested checkout. Static checks alone cannot approve a new or edited verification claim. The diagnostic `--structure-only` flag skips that protection.

After a merge, [GitHub Actions](protocol/v1/integrations.md#github-actions) can reuse the pull request's passing tests when the Git tree and project inputs match. A squash merge can change the commit ID without changing those files. If the check cannot confirm the exact source run, it runs the tests again.

## Interfaces

| Command                                                | Output or effect                                      |
| ------------------------------------------------------ | ----------------------------------------------------- |
| `lint language` and `lint language --messages <range>` | Check tracked files or commit messages and PR text    |
| `specs graph` and `specs compose <id>`                 | Machine-readable graph and effective Markdown         |
| `test inventory` and `test catalog`                    | Operations and static test declarations               |
| `test scaffold <target> --dry-run`                     | Disabled Playwright skeleton, optional `--with-query` |
| `test coverage --static --markdown --uncovered`        | Coverage report with missing links                    |
| `test check --results .lightspec/results --json`       | Runtime decision with counts and violations           |
| `test identity --run-id integration`                   | Source identity for external producers                |
| `test reuse --base <previous-main>`                    | Verify merged PR results in GitHub Actions            |
| `specs record-results <directory> --dry-run`           | Status proposals with IDs and run identity            |

Use `--root <path>` to target a project, `--json` for data, and `--help` on any command. The CLI returns 0 for successful commands, 1 for failed checks and 2 for invalid project inputs. A report-only command can return 0 with violations. Use `test check` to enforce gates.

The language check is optional for consumers. For English specification validation, set `specLanguage: en` in `lightspec.yml`. See the [language policy](protocol/v1/integrations.md#english-development-policy) for the scope of each check.

## Protocol and integrations

- [LightSpec](LIGHT_SPEC.md) is the method for people and agents.
- [Protocol v1](protocol/v1/README.md) defines composition, Git snapshots, evidence, coverage and transitions.
- [CLI and runners](protocol/v1/integrations.md) covers Node, Jest, Vitest, Playwright, sharding, GitHub Actions and external producers.
- [Compatibility](protocol/v1/compatibility.md) explains the Zaytra profile and legacy input boundaries.
- [JSON Schemas](schemas/v1/) and [portable test vectors](conformance/v1/vectors.json) with [coverage examples](conformance/v1/coverage.json) travel with the npm package.

The default export path provides named pure APIs such as `buildGraph`, `compose`, `analyze`, `combineRuns` and `proposeStatuses`. Import `@zaytra/lightspec/cli` for project utilities, `@zaytra/lightspec/typescript` for the AST scanner, `@zaytra/lightspec/reporters/<runner>` for reporters, `@zaytra/lightspec/zaytra` for the compatibility adapter and `@zaytra/lightspec/language` for the optional language check. The package is ESM and ships TypeScript declarations.

## Develop

Use Node.js 22.14+, npm, Git and Python 3.9+ to run the full contributor suite. Python is only needed by the unittest integration.

```sh
npm ci
npm run verify
npm run smoke
npm run smoke -- --runners
```

The LightSpec repository uses English for code, documentation, commits and pull requests. `npm run verify` includes `npm run lint:language`. A separate workflow rechecks the title, body and commit messages after pull request edits.

The final command installs all four runners in an isolated fixture. It does not need a browser binary. The repository includes runnable examples in `examples/README.md` for Node and Python unittest. The CLI checks its own contracts under `specs/canonical/`. See `CONTRIBUTING.md` for development and release instructions.

Licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) for attribution.
