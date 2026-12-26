# Changelog

## 0.1.0 (unreleased)

Initial release candidate for the LightSpec v1 protocol.

### Migrating an earlier preview

Install the reviewed `@zaytra/lightspec` archive and update imports to that scope. The unscoped npm name belongs to a different project. Use the local `lightspec` executable. Rename `light-spec.yml` to `lightspec.yml`, review custom paths and ignore `.lightspec/`. Update existing hooks and workflows (including artifact prefixes) before collecting fresh results in `.lightspec/results`. Initialization preserves existing files. Update Playwright annotation prefixes to `lightspec:` when convenient. The previous prefix remains readable. Keep `LIGHT_SPEC.md` and `LIGHT_SPEC_*` environment variables unchanged.

### Changes

- Describe the whole method in `LIGHT_SPEC.md`, a self-contained document that people and agents can follow in any repository without installing anything.
- Compose Markdown specifications and validate implementation changes in Git.
- Link active test declarations to scenarios, public operations and browser requirements.
- Collect Node, Jest, Vitest, Playwright and Python unittest observations. Accept external reports and configurable CI commands.
- Require fresh evidence to claim verification after a requirement changes. Propose clearing unsupported verification after a complete run.
- Reuse complete pull request results on main when the tested tree and inputs match, including after a squash merge.
- Bind catalogs to test sources and honor Git ignore rules.
- Check tracked files, Git messages and pull request text for non-Latin letters. Optionally enforce an English specification policy.
- Publish schemas and conformance vectors for independent implementations.
