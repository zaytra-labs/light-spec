---
id: proj
type: contract
title: Project integration
implementation:
  - packages/cli/git.ts
  - packages/cli/init.ts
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

A service introduced under the compatibility profile requires its composition file in the same snapshot.

#### SC-c006 — Snapshot validation

A broken scenario committed to the index remains invalid when it is fixed only in the working directory. An untracked file cannot supply a missing staged implementation.

#### SC-c005 — Nested project

A project inside a repository checks its paths relative to its own root and leaves parent hooks untouched.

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
