# Contributing to Light Spec

Use Node 22.14+, npm, Git and Python 3.9+ for the full suite. Run `npm ci`. `LIGHT_SPEC.md` is the main document. A change to the rules starts there, followed by the protocol and the code. Keep the public protocol, export types, schemas, tests and CLI examples consistent. Add scenarios under `specs/canonical/` with their IDs in real tests. For new input types include both accepted and rejected examples.

The package is a single npm artifact with independent source modules. `packages/core` operates on data, `packages/adapter-typescript` reads declarations, `packages/reporters` records runner observations, and `packages/cli` handles files, Git and process execution. The source folders under `packages/` are modules of that single artifact. The optional `packages/adapter-zaytra` and `packages/language` modules isolate repository conventions. The standalone `adapters/python/light_spec_unittest.py` uses the Python standard library. Keep consumer frameworks out of the core.

Run `npm run schemas` after changing data contracts. Generated JSON is reviewed alongside the protocol. Run `npm run format`, `npm run verify` and `npm run smoke -- --runners`. The smoke test creates a temporary consumer, installs the archive, enables hooks there and exercises real test runners. A Git commit in a temporary test fixture is local only.

## Language

Write code, documentation, commit messages and pull requests in English. Stage new files before running `npm run lint:language`. Use `PR_TITLE` and `PR_BODY` with `npm run lint:language -- --messages origin/main..HEAD` to check a proposed pull request locally. Fetch the base branch first.

The CI job **English only** scans the checkout. The **PR language** workflow checks the title, body and commit messages on open, edit, push and reopen. Both checks run with read-only permissions. See [the language guide](protocol/v1/integrations.md#english-development-policy) for the exact detection rules and exception format.

## Release checklist

1. Review the repository links, package name, version and license in `package.json`. Confirm registry ownership and name availability.
2. Update the changelog and lockfile. Breaking changes to the protocol require a new protocol version or explicit profile. Keep the npm version independent.
3. Run `npm ci`, `npm run verify`, `npm run smoke -- --runners` and `npm audit --omit=dev` in a clean checkout. Confirm the full matrix in Actions.
4. Run `npm pack --dry-run` and inspect the allowlist. Run `npm pack`, inspect the archive and record its digest. Confirm the release commit and clean Git state. Keep generated packages and local result files out of Git.
5. A maintainer can publish the reviewed tarball and tag the release after approval. CI only builds and tests artifacts. It never publishes or requests registry credentials.

The reusable status workflow requires separate write permission and an explicit caller. Correct the source and recompute reports if proposals look wrong. Never edit evidence to make a check pass.
