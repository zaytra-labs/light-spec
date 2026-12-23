# Zaytra compatibility

Light Spec provides an independent implementation and an explicit compatibility profile. Existing Zaytra commands remain in their own repository. No Zaytra source checkout, service container or build plugin is needed by a standard project.

## Compare a project

Run the following from the Zaytra checkout with a locally installed `light-spec` on PATH. The inventory includes internal targets so they can be resolved while remaining outside public counts.

```sh
yarn zaytra test inventory --include-internal --json > .zaytra/operations.json
light-spec --profile zaytra-compat specs validate
light-spec --profile zaytra-compat --surfaces .zaytra/operations.json test check --static --json
```

The CLI registers the built-in `light-spec/zaytra` adapter under `zaytra-compat`. The adapter contains the legacy document reader, composition checks, test globs, annotations, operation mapping and additional `graphqlAdmin`, `graphqlOps` and `appCapabilities` metrics. The standard configuration schema excludes those thresholds. Code using the core directly can pass `zaytra.graph` to `buildGraph` and `zaytra.coverage` as the `policy` argument of `analyze`. No profile loads a script from the project.

The profile reads `zaytra.testing.yml`, scans conventional project paths, uses `zaytra:` as the provider prefix, accepts legacy feature parent forms and supports `describeSurface`, `zaytraTest` and `zaytra:*` annotations. Standard documents use the stricter published grammar. Keep platform-specific extraction of application manifests, Nest declarations, DBOS workflows, OpenAPI and GraphQL in the owning project. Each produces operations for the shared manifest. Project code still controls the environment and test modes.

For change checks, provide the base and proposed inventories generated from their respective trusted sources. The protocol reads a supplied base manifest as data. It cannot infer an earlier API by scanning arbitrary framework code. Canonical project layout checks are a subset of the platform CLI's policies. The profile checks for non-Latin letters in project Markdown under `specs/`, excluding the managed system layer. Use `light-spec lint language` for the separate Git-wide check. Release metadata, service code generation and package upgrade steps remain with the project.

## Reproduce the static comparison

The source repository includes `scripts/compare-static.mjs`. Supply a Light Spec checkout with the CLI built and run the following in a Zaytra project. Use a clean project revision with no saved runtime reports.

```sh
LS_ROOT=/path/to/light-spec
mkdir -p .zaytra
yarn zaytra test coverage --json > .zaytra/reference.json
yarn zaytra test inventory --include-internal --json > .zaytra/operations.json
node "$LS_ROOT/dist/cli/main.js" --profile zaytra-compat --surfaces .zaytra/operations.json \
  test check --static --json > .zaytra/candidate.json
node "$LS_ROOT/scripts/compare-static.mjs" .zaytra/reference.json .zaytra/candidate.json
```

The comparison checks six aggregate metrics, specification ownership and status, scenario links by layer, operation links and aspects, UI tests and exclusions. It lists up to 25 changed keys. Exit codes are 0 for agreement, 1 for differences and 2 for invalid inputs. Keep project inventories and reports out of the protocol repository. A successful comparison covers static links only.

## Evidence boundary

Use `light-spec test coverage --legacy-report <directory> --topology monolith` to inspect Jest-shaped reports and Playwright v2 observations. The importer can compare reported revisions and topology but cannot establish full source provenance or completeness from those formats. The check and status writer require native v1 evidence. Use the native runner wrappers for decisions.

Like Zaytra, the [GitHub Actions integration](integrations.md#github-actions) can reuse the merged PR's results on main, including after a squash merge. It validates the tested tree and original attempt against GitHub and preserves the report identity. Light Spec requires complete passing native evidence for this shortcut. Otherwise the check runs fresh tests.

To migrate in stages, compare the two static reports on identical sources, replay runner results in a read-only job and review the proposed status diff. Enable only one status writer. Preserve the existing project's release and changeset policies.
