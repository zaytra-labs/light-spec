---
id: link
type: contract
title: Traceability and evidence
implementation:
  - packages/core/coverage.ts
  - packages/core/evidence.ts
  - packages/adapter-typescript
  - adapters/python
  - packages/reporters
  - scripts/runner-smoke.mjs
status: verified
---

## Requirements

### BR-stat — Discover links

The scanner must read source as data and count only active, nonempty tests.

#### SC-t001 — Metadata and nesting

A test suite contains tables, nested tests, disabled blocks, helper callbacks and comments. Only literal active declarations become eligible links. Standard Playwright annotations accept the lightspec: prefix and its earlier hyphenated spelling. Custom wrapper names and annotation prefixes require an explicit scanner configuration.

#### SC-t002 — Empty and unknown declarations

An empty test receives no credit and an unknown scenario produces a diagnostic.

#### SC-t007 — External API manifest

A project supplies a portable test catalog. New operations added since the base require a specification and test.

#### SC-t010 — Python unittest adapter

Catalog generation must inspect literal test cases without importing modules. A disabled method earns no credit, a failing assertion proposes failure and only an observed success can propose verification.

### BR-gate — Evaluate observed behavior

The check must distinguish planned coverage from observed results and compare thresholds using the original counts.

#### SC-t003 — Result identity

A report has the right scenario and a different file or title. It cannot verify the scenario.

#### SC-t004 — Incidental traffic

A passing negative test calls its target and can earn credit. A setup call alone cannot.

#### SC-t005 — Required UI modes

A browser test runs in one of two required modes, or only reports its UI ID in one mode. The UI declaration remains uncovered.

#### SC-t006 — Raw counts

Four out of five meets eighty percent. A stricter threshold fails even when display rounding hides the difference.

#### SC-t008 — Disabled declarations

A runner emits a skipped observation for a disabled case alongside an active test. Only the active test contributes to completeness.

#### SC-t009 — Nested test titles

Playwright must preserve the ordered describe path for identical test titles. A result in a different group cannot count for a declaration.

### BR-runs — Combine evidence

A run must group compatible parts, preserve failures and evaluate each document in the project using its own scenarios.

#### SC-r001 — Attempts and shards

Parts from a different attempt, revision or topology cannot be mixed. A missing part prevents promotion.

#### SC-r002 — Lifecycle

A passing run can verify an active document. A later failure degrades it. A retired document retains its status. An included rule counts only for the document that owns it.

#### SC-r003 — Non-passing observations

An interruption or skip prevents complete coverage. A timeout counts as a failure.

#### SC-r004 — Uncovered verified requirements

A verified document has one unlinked scenario. Meeting the aggregate coverage threshold cannot make that claim valid.

#### SC-r005 — Lost verification

A complete run accounts for every active test but leaves an owned scenario unrun. The proposal must remove the verified status unless a failure already requires degradation. Partial results alone preserve the previous status.
