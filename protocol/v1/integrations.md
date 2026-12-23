# CLI and integration guide

## Project configuration

`light-spec.yml` is optional. Omit integrations that are not in use. The following example illustrates a project with an operation manifest and two test jobs.

```yaml
protocol: 1
profile: standard
tests:
  scanner: typescript
  include: ["src/**/*.test.ts"]
  e2e: ["e2e/**/*.spec.ts"]
  browser: ["e2e/browser/**/*.spec.ts"]
  ui: ["src/pages/**/*.tsx"]
surfaces: api.json
results: .light-spec/results
requiredParts: [unit, browser]
requiredModes:
  e2e/browser/cart.spec.ts: [default]
requireComplete: true
requireNewOperations: true
requireNewUiPages: true
failOnDanglingScenarios: true
thresholds:
  scenarios: 80
  graphql: 80
  ui: 90
```

The default unit globs match `*.test.*` and `*.spec.*` JavaScript and TypeScript variants. E2E paths live under `e2e/`. Match `tests.browser` only against files selected as E2E. UI source scanning is opt-in. `tests.catalog` selects a JSON test catalog with source digests instead of automatic discovery, unless explicit globs add declarations. Set `tests.catalogSources` to the same globs as the generator to detect new test files. By default [the fingerprint](fingerprint.md) covers Git-visible files across source languages, including C, Vue, TOML and Python dependency manifests. Put transient caches and virtual environments in `.gitignore`. Use `inputs` to narrow the selection while retaining the required inputs.

`ignore` takes a list of `{target, reason}` entries. A target can match a scenario, owning spec ID, path or operation. An asterisk matches any sequence. Exclusions require a nonempty reason. A fully excluded metric is undefined and cannot pass a configured threshold. The schema also defines separate HTTP, schedules, workflow and operation-to-spec thresholds. Additional metrics are specific to their adapters. Set `strictMetadata` to require a scenario or browser UI target and an aspect on each E2E declaration. Set `strictLayout` for the E2E path convention.

## English development policy

The CLI provides two optional checks for Git projects. Run them from the project root.

```sh
npx light-spec lint language
PR_TITLE="Improve shipping" PR_BODY="Cover the threshold case." \
  npx light-spec lint language --messages origin/main..HEAD
```

The first command reads tracked paths and current file contents. Stage new files before running it. It checks symbolic link targets without reading the linked files, skips recognized binary assets, and requires UTF-8 or UTF-16 with a byte order mark for text. It also checks Unicode escapes in text, apart from vendored Yarn releases and exception patterns. The second command checks the Git range and reads the title and body from the environment. Pass the exact base and head commit IDs in CI and fetch their history. Use `--json` for a machine-readable decision.

Each check detects letters outside the Latin script. It accepts accents and punctuation. It cannot distinguish English from other languages written in Latin script.

If required product data must contain such letters, add a tracked `.language-allowlist` file. Give each exception a comment, a repository-relative path, whitespace and a narrow Unicode regular expression matching the original lines. Spell non-Latin letters in the expression with Unicode escapes. One entry per file is allowed. Duplicate or malformed entries, missing paths and unused patterns fail the check. Exceptions apply to file contents only.

For a separate check on specifications, set `specLanguage: en` in `light-spec.yml`. This option is enabled in the Light Spec repository and implicit in `zaytra-compat`. It is off by default in other projects. The `specs validate` command checks all project Markdown under `specs/`, including untracked documentation, and excludes `specs/system/`. This check also runs with `--structure-only`. Repository file exceptions do not affect it.

## Collect reports

Use the runner installed in your project. The wrapper computes the input identity before starting the process and again before committing its data. It does not evaluate a shell command string. Set the project root explicitly when invoking from a different directory. Each reporter writes temporary observations that the CLI validates and assembles into one part. Use a fresh results directory per run. A pending marker records a process that stopped before writing a usable result. Re-run that part to replace it.

```sh
# Node
npx light-spec test run -- node --test tests/shipping.test.mjs

# Jest
npx light-spec test run --runner jest -- npx jest --runInBand \
  --reporters=default --reporters=light-spec/reporters/jest

# Vitest
npx light-spec test run --runner vitest -- npx vitest run \
  --reporter=default --reporter=light-spec/reporters/vitest

# Playwright
npx light-spec test run --runner playwright -- npx playwright test \
  --reporter=list,light-spec/reporters/playwright
```

For a single runner you can also use `test run --runner jest`, `--runner vitest` or `--runner playwright` alone. The defaults run the local executable with `--runInBand`, `run` or `test` respectively. Supply a custom argv after `--` or as `--test-command '["./node_modules/.bin/vitest","run","tests/pricing"]'`. A configured reporter flag must include the Light Spec reporter. In its absence the wrapper adds one automatically. The Node runner expects a direct `node --test` invocation. If a runner only accepts a path, use `node -p "require.resolve('light-spec/reporters/jest')"` with the appropriate adapter name and pass the resolved file instead. For multiple local jobs choose a shared `--run-id` and a distinct `--part` per invocation. Use the same `--topology` for all parts. In GitHub Actions let the wrapper use the run ID and attempt. A later intentional retry should run all parts again.

```sh
npx light-spec test run --part unit --run-id trial-1 -- node --test tests/unit.test.mjs
npx light-spec test run --part browser --run-id trial-1 --runner playwright -- \
  npx playwright test --reporter=light-spec/reporters/playwright
npx light-spec test check --results .light-spec/results --require-complete
npx light-spec specs record-results .light-spec/results --dry-run
```

For sharding, use a unique part per shard and mode, configure `requiredParts`, upload each directory as data and gather the resulting JSON files in one directory. The reader merges them at check time. If a browser must run with a cache enabled, declare the additional required mode and run the matching invocation with `--mode cache`. Your command is responsible for enabling the actual application behavior.

## Operations and UI

An operation producer writes a `surfaces` v1 manifest. The CLI can emit that format with `test inventory --output operations.json`. The export excludes internal targets unless `--include-internal` or `includeInternalWorkflows` is set. Use `test catalog --output tests.json` to export test declarations. Source paths and optional canonical test paths are project-relative. Keep IDs stable across source moves. Supply `--base-surfaces <path>` alongside an external `--surfaces <path>` for diff checks. Use the same `--surfaces` option and manifest content for identity, execution, runtime checks and status updates. When `surfaces` is a tracked configuration path, the CLI reads the earlier JSON directly from Git.

```json
{
  "version": 1,
  "operations": [
    {
      "id": "Query.shipping",
      "kind": "graphql:admin:query",
      "unitKind": "service",
      "unitName": "orders",
      "sourceFile": "src/orders.graphql",
      "canonicalTestFile": "e2e/browser/shipping.spec.ts"
    }
  ]
}
```

Reference `Query.shipping` in the specification's `api` array. Mark browser obligations with JSDoc on a declaration, for example `/** @e2e UI-free — Free shipping boundary */`. Link them in test metadata. Record what the client observed after making the request. The Playwright reporter accepts standard annotations.

```ts
import { test, expect } from "@playwright/test";
import { recordExecution } from "light-spec/reporters/playwright";

test(
  "SC-free quote",
  {
    annotation: [
      { type: "light-spec:surface", description: "Query.shipping" },
      { type: "light-spec:aspect", description: "happy-path" },
      { type: "light-spec:ui", description: "UI-free" },
    ],
  },
  async ({ request }, info) => {
    const response = await request.post("/graphql", {
      data: { query: "{ shipping(total: 50) }" },
    });
    const body = await response.json();
    recordExecution(info, {
      operation: "Query.shipping",
      status: response.ok() && !body.errors ? "ok" : "error",
      httpStatus: response.status(),
    });
    expect(body.data.shipping).toBe(0);
  },
);
```

The project decides which tests count as browser flows. A path or annotation cannot prove that a page was visited. Review the interaction and assertions. Unit runner adapters supply scenario evidence only. A passing test that targets an operation without recording a call cannot satisfy runtime alignment.

## Other languages

Generate a catalog matching `schemas/v1/catalog.schema.json`. Give each test an unambiguous file, suite path and title. Emit a native JSON envelope per part matching `run.schema.json`. Obtain the identity with `light-spec test identity --run-id ci-15` immediately before running the tests. Repeat the command with the same run ID afterwards and reject any difference. Collect the result file outside the source set. Run `test check --results <directory>` as for the bundled runners.

Alternatively use `light-spec test run --runner external --part python -- python3 -I -B node_modules/light-spec/adapters/python/light_spec_unittest.py run test_price.py`. The wrapper exports `LIGHT_SPEC_ROOT`, `LIGHT_SPEC_IDENTITY` (JSON), `LIGHT_SPEC_RUN_ID`, `LIGHT_SPEC_PART`, `LIGHT_SPEC_MODE` and a fresh `LIGHT_SPEC_RESULTS` directory. Write exactly one v1 report there with the supplied identity and part. If the project lists one required part, it is the default for this runner. The wrapper validates that identity, checks the inputs again and transfers the observations to the normal results directory. A nonzero process exit prevents a complete run.

### Python unittest

The included adapter uses Python 3.9+ and the standard library. Run from the Python project root. Point `adapter` at the same file in a source checkout if the CLI is installed elsewhere.

```sh
adapter=node_modules/light-spec/adapters/python/light_spec_unittest.py
python3 -I -B "$adapter" catalog test_*.py > catalog.json
python3 -I -B "$adapter" catalog test_*.py --check catalog.json
npx light-spec test check --static
npx light-spec test run --runner external --part python -- python3 -I -B "$adapter" run test_*.py
npx light-spec test check --require-complete
```

```yaml
protocol: 1
tests:
  catalog: catalog.json
  catalogSources: ["test_*.py"]
requiredParts: [python]
```

Use top-level `unittest.TestCase` classes, ordinary `test_*` methods and a method docstring such as `"""SC-pair surface:Query.price aspect:happy-path"""`. Omit the optional surface and aspect for a simple unit test. The catalog command parses Python source with `ast`. It leaves out unconditional skips, marks empty bodies and rejects unsupported decorators. The run command imports the selected modules, uses the unittest loader and emits the observed method, class, outcome and any `self.executions`. The adapter targets direct synchronous test cases in standalone files. Use a project-specific producer for dynamically generated tests, inheritance hierarchies, pytest fixtures or custom loaders. Review the regenerated catalog whenever a test changes.

## Provider and consumer

In the provider project run `light-spec specs bundle --namespace shop --output shop.json`. Distribute this file with a versioned package. The command refuses to overwrite an existing output. In the consumer, configure the installed path.

```yaml
protocol: 1
system:
  namespace: shop
  bundle: node_modules/my-provider/shop.json
```

The bundle path may refer to a package installed through a pnpm package link in the project's or workspace's virtual store. The link can only resolve to that package in `node_modules/.pnpm`. Nested links and redirected output paths remain invalid.

Run `light-spec specs sync --dry-run` and inspect the plan. Run a full `specs sync` to install the bundle. Commit the managed rules and schema, ignore `specs/system/` and restore it during CI with `specs sync --system-only` before validation. Only replace files you own. A local conflict requires explicit reconciliation.

## GitHub Actions

`init --ci` generates an npm workflow with read-only repository permissions. For example, `light-spec init --ci --runner vitest --test-command '["./node_modules/.bin/vitest","run","tests/pricing"]'` selects Vitest and a specific directory. Choose `node` (default), `jest`, `vitest`, `playwright` or `external`. Set up any additional language runtimes, browsers and services in your job. Only run commands from trusted workflow configuration. It assumes a committed lockfile and local CLI dependency. Add a system-only sync before validation in a provider-based project. The repository also offers a composite `actions/check` for an already installed project and two reusable workflows. Replace `COMMIT_SHA` with a reviewed commit from the Light Spec repository before use.

```yaml
name: Contracts
run-name: >-
  ${{ github.event_name == 'pull_request' && format('PR #{0} @ {1}',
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
  verify:
    uses: zaytra-labs/light-spec/.github/workflows/check.yml@COMMIT_SHA
    with:
      runner: vitest
      test-command: '["./node_modules/.bin/vitest","run"]'
  statuses:
    if: github.event_name == 'push' && github.ref == 'refs/heads/main' && !cancelled()
    needs: verify
    permissions:
      contents: write
      pull-requests: write
      actions: read
    uses: zaytra-labs/light-spec/.github/workflows/statuses.yml@COMMIT_SHA
    with:
      source: ${{ needs.verify.outputs.source }}
```

PR jobs validate links, then run `specs check-changes --base <base> --results <directory>` against the tested checkout. The checkout must match HEAD. Static-only jobs reject new or edited verification claims without evidence. The diagnostic `--structure-only` flag is unsuitable for a merge check.

On a push to main, `light-spec test reuse --base <previous-main>` checks the [merge evidence](README.md#reusing-evidence-after-a-merge) using the GitHub CLI and a read token. Keep the caller's `run-name` expression. It records the tested merge SHA even after GitHub removes the PR ref. The command looks up the merged PR, selects the latest attempt of the same workflow and downloads `light-spec-<attempt>` into an isolated directory. It checks the original observations against the merged checkout. Use `--artifact <prefix>` and `--topology <name>` to distinguish matrix jobs. The default topology is `local`.

A match sets the step output `source` to the original `run-id/attempt`. A miss, including an unavailable API, expired artifact, failed run, direct push or changed tree, leaves it empty. Both are successful lookups. Always run the regular tests when the output is empty. The generated workflow and reusable check implement this fallback. Use the same test configuration for both events. For projects that need a separate environment on main, omit the run name and run fresh tests.

Pass `source` to the optional status job. For reused results it independently rechecks the selected PR attempt with `test reuse --record <run-id/attempt>` and stops if the evidence changed. Otherwise it reads the fresh artifact from the current main run. The writer uses a clean checkout with installation scripts disabled and never executes downloaded artifacts. It limits the staged diff to status lines and maintains one PR from `automation/light-spec-statuses` linking the actual test run. Reserve this branch for automation and grant the writer permission to create pull requests.
