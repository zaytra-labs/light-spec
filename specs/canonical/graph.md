---
id: grph
type: contract
title: Canonical documents and composition
implementation:
  - packages/core/graph.ts
status: verified
---

## Requirements

### BR-gram — Parse canonical requirements

Each project document must bind a stable identifier to its own requirements and scenarios.

#### SC-g001 — Stable identifiers

An editor moves a document. The ID and owner of each rule remain the same and source locations refer to the current text.

#### SC-g002 — Invalid input

A malformed header, missing requirement, missing scenario or step list produces a diagnostic before any status edit.

#### SC-g006 — Profile selection

A legacy feature without a parent is accepted only through the compatibility adapter's document reader.

#### SC-g007 — Language-neutral prose

A contract using the standard identifiers and headings must accept non-English titles, rules and descriptions with no English modal verb. An empty rule remains invalid.

### BR-incl — Compose project requirements

Composition must preserve the identity of each requirement and its source.

#### SC-g003 — Shared rules

Two libraries include the same rule. It appears once in the composed document with the original identifier. Includes resolve only to another document in the project by its four-character ID and matching path.

#### SC-g004 — Broken graph

A cycle, duplicate ID or unresolved path stops validation and identifies the broken reference.

### BR-edit — Preserve author text

The status writer must preserve the Markdown body and original line endings.

#### SC-g005 — Repeat an edit

Writing the same result twice to a CRLF document leaves the second diff empty. Removing a status line preserves every other byte.
