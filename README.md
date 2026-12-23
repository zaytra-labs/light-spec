# Light Spec

**Executable Markdown contracts for Git projects.** Link requirements to ordinary tests, check which behavior changed in a pull request, and produce a reviewable status diff from test results.

Light Spec runs locally with Node.js 22.14 or newer. It has no hosted service, database or application framework requirement. The protocol is language independent. The reference CLI scans JavaScript and TypeScript and accepts JSON catalogs from other stacks.

## Try it in a new project

After installing `light-spec` as a development dependency, run the following in a project directory. For a local checkout, `npm ci && npm pack` builds an installable archive. Use `npm install --save-dev /path/to/light-spec-0.1.0.tgz` in your test project.

```sh
npx light-spec init --example
npx light-spec specs validate
npx light-spec test check --static
npx light-spec test run -- node --test tests/shipping.test.mjs
npx light-spec test check --require-complete
npx light-spec specs record-results .light-spec/results --dry-run
```

The example has one rule and one test. Expect `1/1` linked before the run, `1/1` covered after it and a proposed transition from no status to `verified`. Remove `--dry-run` to apply the result. Inspect the diff before committing it. Re-run tests when source files change.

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

A passing title alone cannot verify a document. Light Spec checks declarations, report identity, required modes and completeness. Reviewers still decide whether the assertions establish the requirement.

## Adopt incrementally

1. Run `light-spec init --dry-run`. The initializer writes guidance, a frontmatter schema, folders, ignore entries and a configuration with an 80% scenario threshold. Choose thresholds appropriate for your existing project. Use `--example` for a starter contract.
2. Run `light-spec specs compose demo` before changing behavior. Include shared contracts by stable ID and wiki path. A system bundle supplies a read-only provider layer.
3. Opt into `light-spec init --hooks` at your Git root. Existing hooks are protected. Validate manually with `specs validate` and `specs check-changes --staged`. When committing evidence-backed status changes with hooks, use `LIGHT_SPEC_RESULTS=.light-spec/results git commit`.
4. For pull requests, fetch history and run `light-spec specs check-changes --base origin/main` and `light-spec test check --static --base origin/main`. For a refactor, put a final trailer like `Spec-Unchanged: demo - rename local variable` in the commit message.
5. Collect reports with the test runner adapters. An API manifest adds checks for public operations. A browser catalog adds UI obligations. A complete run can propose a new status. A failed scenario in a previously verified document proposes `degraded`.

## Interfaces

| Command                                                | Output or effect                                      |
| ------------------------------------------------------ | ----------------------------------------------------- |
| `lint language` and `lint language --messages <range>` | Check tracked files or commit messages and PR text    |
| `specs graph` and `specs compose <id>`                 | Machine-readable graph and effective Markdown         |
| `specs bundle --namespace shop --output bundle.json`   | Provider bundle, including public documentation       |
| `specs sync [--system-only] [--dry-run]`               | Install or preview managed content                    |
| `test inventory` and `test catalog`                    | Operations and static test declarations               |
| `test scaffold <target> --dry-run`                     | Disabled Playwright skeleton, optional `--with-query` |
| `test coverage --static --markdown --uncovered`        | Coverage report with missing links                    |
| `test check --results .light-spec/results --json`      | Runtime decision with counts and violations           |
| `test identity --run-id integration`                   | Source identity for external producers                |
| `specs record-results <directory> --dry-run`           | Status proposals with IDs and run identity            |

Use `--root <path>` to target a project, `--json` for data, and `--help` on any command. The CLI returns 0 for successful commands, 1 for failed checks and 2 for invalid project inputs. A report-only command can return 0 with violations. Use `test check` to enforce gates.

The language check is optional for consumers. For English specification validation, set `specLanguage: en` in `light-spec.yml`. See the [language policy](protocol/v1/integrations.md#english-development-policy) for the scope of each check.

## Protocol and integrations

- [Protocol v1](protocol/v1/README.md) defines composition, Git snapshots, evidence, coverage and transitions.
- [CLI and runners](protocol/v1/integrations.md) covers Node, Jest, Vitest, Playwright, sharding, GitHub Actions and external producers.
- [Compatibility](protocol/v1/compatibility.md) explains the Zaytra profile and legacy input boundaries.
- [JSON Schemas](schemas/v1/) and [portable test vectors](conformance/v1/vectors.json) with [coverage examples](conformance/v1/coverage.json) travel with the npm package.

The default export path provides named pure APIs such as `buildGraph`, `compose`, `analyze`, `combineRuns` and `proposeStatuses`. Import `light-spec/cli` for project utilities, `light-spec/typescript` for the AST scanner and `light-spec/reporters/<runner>` for adapters. The package is ESM and ships TypeScript declarations.

## Develop

```sh
npm ci
npm run verify
npm run smoke
npm run smoke -- --runners
```

The Light Spec repository uses English for code, documentation, commits and pull requests. `npm run verify` includes `npm run lint:language`. A separate workflow rechecks the title, body and commit messages after pull request edits.

The final command installs all four runners in an isolated fixture. It does not need a browser binary. The repository includes runnable examples in `examples/README.md` for Node, Python unittest and specification bundles. The CLI checks its own contracts under `specs/canonical/`. See `CONTRIBUTING.md` for development and release instructions.

Licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) for attribution.
