---
id: clix
type: contract
title: CLI and examples
implementation:
  - packages/cli/index.ts
  - packages/cli/github.ts
  - packages/cli/commands.ts
  - packages/cli/project.ts
  - packages/cli/profiles.ts
  - packages/adapter-zaytra
  - packages/cli/main.ts
  - packages/cli/results.ts
  - packages/cli/scaffold.ts
  - scripts/compare-static.mjs
  - examples
status: verified
---

## Requirements

### BR-demo — Provide runnable examples

The project examples must demonstrate standalone usage and external test runners.

#### SC-x001 — Standalone and API

Both examples read requirements exclusively from `specs/canonical/` and pass their own static policy. The API example can generate a disabled Playwright test and consume a Python unittest report. The Node example imports the implementation named by the contract from a separate source file. The editor schema points to the shared definition. Initialized projects receive a standalone schema. The lightspec command reads lightspec.yml and writes reports to .lightspec/results by default. A legacy configuration requires explicit migration before initialization or standard validation.

#### SC-x005 — Manifest export

A project exports a manifest through the CLI and reads it back as input. Internal targets are absent unless explicitly requested.

#### SC-x006 — Static migration comparison

Two reports have identical totals but different tests for a scenario. The comparison must flag the changed scenario. It rejects runtime reports.

#### SC-x007 — Language command

A CLI user can check a selected Git project using the same optional language module as the standalone repository script and inspect the JSON decision.

#### SC-x012 — Profile isolation

Only an explicitly selected and registered adapter may enable platform-specific declarations, composition checks, configuration files and coverage metrics. An unknown profile fails without loading code from the project.

### BR-file — Associate observations with the tested input

A report must only promote a document when it covers the current project with complete results.

#### SC-x003 — Stale inputs

A different title cannot establish a pass. Changing a source file or the supplied operation manifest invalidates its report. A pending write blocks use of the previous artifact.

#### SC-x004 — Partial source

A matching observation in an incomplete run remains visible in coverage without promoting the document. A changed verified contract requires a fresh complete run to retain its status.

#### SC-x008 — Source selection

The fingerprint must bind files across languages and exclude ignored environments. A tracked file remains effective when its directory is added to an ignore file.

#### SC-x009 — Missing observations

An implementation under a directory named `build` is visible. A runtime check before the first run explains how to collect evidence or check links.

#### SC-x010 — External commands

An external test producer must supply exactly one native report matching the wrapper's input identity and part. A missing, extra or mismatched report cannot expose older successful results.

#### SC-x011 — Changed test sources

A file-based catalog must stop contributing to coverage if a bound source changes or goes missing. Optional source globs also catch added tests. Regenerating the catalog restores valid links.

#### SC-x013 — Merged evidence

The GitHub adapter may reuse a complete passing report from the latest successful attempt before merge for the same tree and project inputs. It must check coverage and changes on the target, preserve the original identity and reject partial, stale or mismatched evidence. Ordinary report readers remain bound to the exact revision.
