---
id: wire
type: contract
title: Interoperability
implementation:
  - protocol/v1
  - schemas/v1
  - packages/core/contracts.ts
  - conformance/v1
  - scripts/schemas.mjs
status: verified
---

## Requirements

### BR-data — Provide portable decisions

Each release must include machine-readable formats and deterministic examples. Each schema has a unique absolute identifier under the zaytra-labs/lightspec repository URL. Repository editor entry points resolve to the single frontmatter definition offline.

#### SC-v001 — Conformance vectors

A reader runs the published inputs and obtains the documented results and errors.

#### SC-v002 — JSON Schema

A consumer validates each example with an independent JSON Schema implementation. Unsupported versions are rejected. The operation manifest accepts an optional index of specification keys and paths. The project configuration accepts an optional English specification policy. Test observations can carry an ordered suite path to distinguish matching titles. Canonical prose supports local languages while keeping stable structural markers. The standard configuration excludes platform-specific threshold names. Documents share one set of project identifiers. Each include names a four-character document ID.

#### SC-v003 — Replay

A tool without a source scanner can replay the published catalog and observations to reproduce coverage decisions and status proposals. Status checks require fresh evidence for rule edits even when an aggregate coverage target is met.

#### SC-v004 — Portable project identity

Two implementations given the same input paths, canonical text and optional manifest must produce the published digests. A status-only edit preserves identity unless it retires the document. A proposal with a null destination removes an unsupported verification claim.

#### SC-v005 — Source-bound test catalogs

A catalog exchanged with a filesystem project must bind each declared test path to an exact source digest. Exporting and reading a catalog preserves the declarations and hashes.

#### SC-v006 — Merge provenance

A different revision may reuse results only for an unambiguous merge with the same Git tree, trusted workflow, matching pull request head and latest successful attempt completed before merge. A newer unusable run must prevent selection of any older run.
