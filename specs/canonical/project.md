---
id: proj
type: contract
title: Project integration
implementation:
  - packages/cli/git.ts
  - packages/cli/init.ts
  - scripts/smoke.mjs
  - .github/workflows/check.yml
  - .github/workflows/ci.yml
  - .github/workflows/statuses.yml
  - packages/core/changes.ts
  - packages/cli/bundle.ts
  - packages/cli/io.ts
status: verified
---

## Requirements

### BR-diff — Check changes against their own snapshot

Project checks must respect Git boundaries and require a specification edit or a reason for tracked implementation changes.

#### SC-c001 — Project setup

Repeated initialization keeps previous entries and refuses to replace an existing hook.

#### SC-c002 — Staging and history

An unstaged specification cannot justify staged code. A recorded reason does not cover later edits.

#### SC-c003 — Claims and moves

A new status needs results. Moving a document without changing its ID preserves its previous status.

#### SC-c004 — Composition roots

A service introduced under the compatibility profile requires its composition file in the same snapshot. The adapter supplies the layout diagnostics independently of the standard Git checks.

#### SC-c006 — Snapshot validation

A broken scenario committed to the index remains invalid when it is fixed only in the working directory. An untracked file cannot supply a missing staged implementation.

#### SC-c005 — Nested project

A project inside a repository checks its paths relative to its own root and leaves parent hooks untouched.

#### SC-c007 — Changed requirements

A verified document changes its rules. The author removes the status or supplies a fresh, complete run that passes every owned scenario. A move without a change to the contract keeps the status.

#### SC-c008 — Pull request claims

A pull request that adds a verified status must present complete results for the checked out revision. Uncommitted edits cannot prove a claim at HEAD.

#### SC-c009 — Removed requirements

Deleting an active document in the same change as its implementation fails the check. A previously retired document may be removed.

#### SC-c010 — Mandatory checks

The generated and supplied CI workflows must check claims with current test evidence. A diagnostic structure-only check cannot serve as a merge gate. Recording fresh results can repair an unsupported claim before the status writer validates the resulting diff.

#### SC-c011 — Test commands in CI

Both CI templates must select an installed runner and pass literal command arguments without interpolating user-controlled text as shell commands or workflow expressions. Invalid arguments fail before any files are written.

#### SC-c012 — First commit

With hooks enabled an empty project must allow its initial commit. The first contract activates validation. Its starter example references a real implementation that the test imports. The package smoke test also confirms the standalone Python adapter is present.

#### SC-c013 — Reuse on main

The generated workflow, reusable workflow and repository CI must run tests on pull requests and reuse eligible results on main. A missing or unsuitable artifact triggers fresh tests. The status writer must verify the selected source again and retain its original run link.

### BR-sync — Deliver public contracts

A project must synchronize only managed files from the configured provider and preserve its own content.

#### SC-b001 — Provider and consumer

A synchronized consumer sees the public document and qualified rules. A local change to managed guidance is detected.

#### SC-b002 — Invalid bundle

A modified digest or invalid output path stops synchronization before writing.

#### SC-b003 — Managed file removal

A later bundle may remove an obsolete managed file. An unrelated local file blocks cleanup.

#### SC-b004 — Redirected output

A symbolic link in the destination stops synchronization.

#### SC-b005 — Installed providers

A package manager links a scoped package to its pnpm store. The CLI reads and hashes the expected bundle. An unrelated directory or link inside that package is rejected.
