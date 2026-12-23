# Contributing to Light Spec

Use Node 22.14+ and npm. Run `npm ci`. Keep the public protocol, export types, schemas, tests and CLI examples consistent. Add scenarios under `specs/canonical/` with their IDs in real tests. For new input types include both accepted and rejected examples.

The package is a single npm artifact with independent source modules. `packages/core` operates on data, `packages/adapter-typescript` reads declarations, `packages/reporters` records runner observations, and `packages/cli` handles files, Git and process execution. Do not import a consumer framework into these modules.

Run `npm run schemas` after changing data contracts. Generated JSON is reviewed alongside the protocol. Run `npm run format`, `npm run verify` and `npm run smoke -- --runners`. The smoke test creates a temporary consumer, installs the archive, enables hooks there and exercises real test runners. A Git commit in a temporary test fixture is local only.

## Release checklist

1. Review the intended repository owner, package name, version and license. Add exact repository, homepage and issue tracker URLs to `package.json` once the remote exists. Confirm registry ownership and name availability.
2. Update the changelog and lockfile. Breaking changes to the protocol require a new protocol version or explicit profile. Keep the npm version independent.
3. Run `npm ci`, `npm run verify`, `npm run smoke -- --runners` and `npm audit --omit=dev` in a clean checkout. Confirm the full matrix in Actions.
4. Run `npm pack --dry-run` and inspect the allowlist. Run `npm pack`, inspect the archive and record its digest. Confirm the release commit and clean Git state. Keep generated packages and local result files out of Git.
5. A maintainer can publish the reviewed tarball and tag the release after approval. CI only builds and tests artifacts. It never publishes or requests registry credentials.

The reusable status workflow requires separate write permission and an explicit caller. Correct the source and recompute reports if proposals look wrong. Never edit evidence to make a check pass.
