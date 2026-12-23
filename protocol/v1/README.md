# Light Spec protocol v1

A Light Spec project joins a graph of requirements, a catalog of declarations and a set of test observations. Each has a separate source of truth. This document defines the interchange and decisions for the standard profile. It is written for authors of tools. [LIGHT_SPEC.md](../../LIGHT_SPEC.md) is the main document and explains the method to people and agents who write specifications. The package version advances independently.

Implementations can operate on JSON without loading application code. The published package includes `schemas/v1/*.schema.json` (JSON Schema 2020-12) and `conformance/v1/vectors.json`. Schema validation checks shape. The semantic checks below are also required. A reader must reject unsupported major versions before writing. Implementations should preserve ID order in source, sort source paths by Unicode code unit and never rely on directory enumeration order.

Each schema has a unique absolute `$id`. Register the bundled schemas with the validator by ID to work offline. The repository's editor entry points reference `schemas/v1/frontmatter.schema.json`. The initializer installs the entire definition in downstream projects.

## 1. Documents

An author edits UTF-8 Markdown under `specs/canonical/`. A provider layer, if present, lives under `specs/system/canonical/`. A canonical file begins with a YAML mapping between two standalone `---` delimiters. Use string identifiers, including quotes around numeric IDs. Duplicate YAML keys and alias expansion are invalid. The mapping follows `frontmatter.schema.json`. The project owns the content. The system layer is read-only.

```markdown
---
id: ship
type: contract
title: Shipping prices
api: [Query.shipping]
implementation: [src/shipping.ts]
---

## Requirements

### BR-ship — Free shipping

Orders of at least 50 units must ship free.

#### SC-free — Exact threshold

When an order reaches 50 units, its shipping charge is zero.
```

IDs are stable across renames. A short ID has exactly four characters from `[a-z0-9]`. Rule and scenario IDs have the prefixes `BR-` and `SC-`. Each namespace has independent unique document, rule and scenario IDs. Invalid or duplicate IDs stop graph construction. A feature requires a service and parent. Implementations must reject repeated values within a frontmatter list, including repeated included IDs. Implementations must check the existence of project implementation paths, which can refer to files or directories.

After frontmatter a document with requirements has exactly one `## Requirements` section. Its only headings are `### BR-xxxx — Title` and `#### SC-xxxx — Title`. An ASCII hyphen separator is also valid. A rule has a nonempty normative statement followed by at least one scenario. The heading markers and identifiers are fixed. Titles and prose can use any language. The parser does not require an English verb. A scenario has a nonempty prose description. Machine steps such as `- GIVEN` and uppercase normative keywords in prose are invalid. The rejected keywords are `MUST`, `SHALL`, `SHOULD` and `MAY` as whole words outside inline code. The rejected steps are lines in a scenario that start with `GIVEN`, `WHEN`, `THEN`, `AND` or `BUT`, optionally after a list marker or in bold. A document can be frontmatter-only when composing includes, grouping as a service, library or index, or retiring a contract. Keep rationale in `specs/docs/`.

`document` and `graph` carry parsed data. Line numbers start at 1. The source path is project-relative with forward slashes. Reject empty, absolute, traversal and backslash paths. IDs in owned text are unqualified. A graph node key in the system layer is `namespace:id`. The namespace must be a lowercase slug starting with a letter. A project may use the same short ID as its provider.

### Types

The type tells a reader what the document is for. It affects validation in two ways only. A `feature` needs `service` and `parent`. The types `library`, `service` and `index` may have neither requirements nor includes.

| Type       | Purpose                                           |
| ---------- | ------------------------------------------------- |
| `contract` | Behavior that callers or users rely on            |
| `feature`  | One capability of a larger component              |
| `rule`     | A single business rule or policy                  |
| `shared`   | Rules written to be included by several documents |
| `library`  | A group of documents that are included together   |
| `service`  | The entry document of a component                 |
| `index`    | A navigation page                                 |

### Composition

```yaml
includes:
  - spec: shop:ship
    ref: "[[specs/system/canonical/shipping]]"
```

Resolve an unqualified ID within the owner's layer. A qualified reference addresses the configured provider only. Check both ID and link against the target. Project links may point into the system layer. Provider links cannot point back. Ignore a wiki label and fragment for file lookup. Add `.md` when the target omits its extension. Validate links inside project documents and delivered canonical text, except inline and fenced code. Parent, related documents, dependencies and architecture references are navigation edges.

Walk includes depth-first in declaration order. Reject a repeated key on the active path. Emit the source list on first visit, emit rules after children, once per qualified rule. There is no override. Carry the original owner. Qualify imported rule and scenario headings in the effective Markdown. Included scenarios do not become local status obligations.

## 2. Source changes

`snapshot` carries project-relative file names and a map of canonical source texts. `changes` carries changed paths and commits in newest-first topological order, with paths and parsed reasons. The CLI uses working files including untracked files by default, the index with `--staged`, or the Git merge base and HEAD with `--base`. It treats renames as removal plus addition. It does not execute historical code.

For each unchanged project document whose `implementation` contains a changed path or its ancestor directory, find the most recent commit touching the path. A final message trailer on that commit or a newer commit may justify no behavior change.

```text
Spec-Unchanged: ship - rename a private formatter
```

Reject missing reasons, blank reasons and template placeholders. Earlier reasons cannot cover a later edit. For staged changes the pending message is the only commit. For staged or history checks validate the canonical documents and their implementation paths from the selected snapshot. Restore any provider layer before the check. When using staged results, stage the tested changes, including any new files used in the fingerprint. Look up previous statuses by ID. A new result status must match an evidence-based proposal unless the caller explicitly requests structure-only validation. A retained `verified` after a change to the Markdown body or parsed metadata other than the status also requires a fresh complete run passing all owned scenarios. A move alone preserves the claim. A status-only edit cannot justify an implementation change. Removing a status or choosing `retired` is an author decision. Deleting a document in the same change as its implementation is invalid unless the document was already retired in the base snapshot. The check cannot judge the correctness of a justification or detect all omissions from implementation lists.

## 3. Static model

The default profile is `standard`. A profile name identifies a registered adapter. Reject unknown names. Profile-specific configuration, source layout and operation groups are extensions and require a matching adapter. The standard protocol never imports a module from the configured project.

The optional `surfaces` manifest v1 supplies operations without depending on a particular application stack. Its optional `specs` index contains document keys and paths for navigation. Only canonical documents establish links to operations. Operation identity is the tuple of unit kind, unit name, kind and ID. Duplicate tuples fail. Resolve an operation by ID or alias. Prefer exact IDs and then an unambiguous owner match. Ambiguity is an error. An active project document names operations in `api`. Exclude internal operations unless enabled. A target may be inferred from a single matching canonical test path only for an ungrouped operation.

A `catalog` v1 records project-relative file, title, optional suite path, layer, scenarios, local UI IDs, operation targets, aspects, browser flag and empty-body flag. The producer excludes skipped, pending and disabled declarations. An empty body gives no coverage. A declaration references exact unqualified SC IDs. A UI ID is local to the project and has the form `UI-xxxx`. The reference scanner uses the TypeScript AST and evaluates only a restricted set of literal expressions. A foreign test framework can supply its own catalog.

An in-memory catalog can be replayed independently of the filesystem. For a project configured with `tests.catalog`, supply a `sources` object mapping each test source path to its SHA-256 digest (lowercase hexadecimal over the original file bytes). Include files with zero active tests too. Every test file must have a digest. A missing, changed or unbound file makes the catalog stale before any static or runtime coverage calculation. To detect newly added files, set `tests.catalogSources` to the producer's discovery globs. Their Git-visible matches must equal the bound paths. The catalog producer is responsible for faithful extraction. Compare its regenerated output in CI to catch manually changed entries.

Attached JSDoc `@e2e SC-xxxx` and `@e2e UI-xxxx — Title` establish UI obligations. `@e2eScope Name` supplies context, and a file-level `@e2eIgnore reason` is exclusive with declarations. A browser link requires an active nonempty browser test in the configured paths. Unrecognized or retired IDs and duplicate local UI IDs are invalid. UI declarations and canonical scenarios have independent denominators.

## 4. Runs

A native `run` v1 contains identity, part, runner, complete and a list of `result` observations. A producer chooses the identity before execution and checks the same inputs afterwards. The CLI supplies the reference identity through `light-spec test identity --run-id <id>`. Use an explicit shared run ID for a local multi-part run. GitHub run ID, attempt and repository are supplied from the environment in Actions. The Git revision is `unversioned` when no commit exists.

[Project fingerprint v1](fingerprint.md) defines file selection, Git ignore rules, normalization, byte framing and the portable test vector. A status-only edit other than retirement preserves the fingerprint in the same revision. A producer can also use the CLI identity command.

Group by repository, revision, Git tree when available, fingerprint, topology, run ID and attempt. Reject discrepancies, empty reports, repeated parts and unexpected parts. A missing required part prevents completion. Order parts by name and retain observations. Never overwrite failures while aggregating. A runner can resolve its own retry sequence before emission. The Playwright reporter emits the last outcome per Playwright test ID. A missing runner, interrupted run, pending output or invalid JSON cannot establish a full passing run.

Match each result to a nonempty declaration in the same file by title, allowing a suite prefix. When a result supplies `suites`, the ordered outer-to-inner path must equal the declaration's path (absent means empty on the declaration). Playwright records only named describe groups, excluding the file, project and root. Fall back to a qualified title for older producers. Parameterized unit titles may expand placeholders while keeping literal scenario IDs. Reject ambiguous matches and mismatched claims. An observed operation call has a target ID and outcome `ok` or `error` with optional transport status and error codes. A passing test that misses a declared target fails alignment. Expected errors can be successful tests. An incidental observation is insufficient to pass the operation.

## 5. Decisions

For each declaration, require a pass in every configured mode, or in `default` if none are configured. A failure or timeout dominates any pass for that declaration. For each active project scenario a linked failure dominates all passes. At least one eligible passing declaration establishes coverage. Missing, skipped and interrupted observations do not establish success. Ignore skipped observations without an active declaration. A skip for an active declaration cannot replace an execution. Mark incomplete runs independently of the numeric decision. A complete run also requires an executed result for every active nonempty declaration in every required mode.

- `specified` means an active contract references an operation.
- `linked` means an active nonempty test targets it.
- `executed` means a call was observed in a matched test.
- `covered` for an operation requires a linked passing test observing that target without a conflicting linked failure.
- UI coverage requires a linked browser test passing and reporting the declaration ID in every required mode, via `ui` for `UI-xxxx` or `scenarios` for `SC-xxxx`.

For every configured threshold, compare `covered * 100 >= minimum * (total - ignored)` before rounding. Display percentages to one decimal place. Report an empty denominator as null and fail a configured empty metric in the standard profile. Thresholds on static checks use links. Runtime checks use confirmed outcomes. New public operations normally require both a link and a specification. Thresholds alone cannot change a document's status. A verified document with a missing link fails the static check regardless of the aggregate percentage. A runtime check also requires each of its scenarios to pass.

A `proposal` changes only project documents. Evaluate each document's own scenarios in this order.

| Condition                                                  | Next value    |
| ---------------------------------------------------------- | ------------- |
| Retired or no owned scenarios                              | Unchanged     |
| Any failure and current value verified or degraded         | degraded      |
| Any other failure                                          | failed        |
| Complete, previously verified and any owned scenario unrun | Remove status |
| Complete and every owned scenario passes                   | verified      |
| Otherwise                                                  | Unchanged     |

Status absence is represented by null in a proposal. A change with `to: null` removes just the status line. In a complete run every active declaration has observations for the required modes. A remaining unrun scenario therefore has no active link. Only differences appear in the change list. Recheck the input snapshot and previous status before applying a proposal. Preserve the Markdown body. A second application of the same observations to the updated document must yield an empty proposal. An incomplete run alone cannot clear an existing status. Authors should remove stale results after changing requirements.

## 6. Distribution and trust

A `bundle` v1 includes a namespace and relative paths with UTF-8 text and lowercase hexadecimal SHA-256 digests. Include all provider canonical files, managed rules and schemas, plus documents explicitly marked `distribution: public`. Reject references to unpublished files. Rewrite provider wiki paths into `specs/system/` during synchronization. Only a full synchronization installs project-level managed rules and schema. A system-only sync leaves them untouched for drift detection.

Treat external assets as data. Never load a provider module or execute an artifact to validate it. Digests detect corruption and do not authenticate a publisher. Pin the origin and version externally. Limit write access to reviewed sources and a dedicated status branch. Untrusted PR jobs should have read-only permissions.

### Reusing evidence after a merge

Ordinary readers require the original revision. A CI integration may accept a different target commit only after establishing all of the following independently of the reports.

1. The target is the merge result of exactly one pull request into the expected repository and branch.
2. The latest run of the trusted pull request workflow for that head and pull request succeeded before the merge. Select its final attempt and artifact. Never search backwards for a passing run.
3. The tested merge commit includes that pull request head as its second parent. Its complete Git tree equals the target tree. The target checkout is clean.
4. All original parts match the tested revision, tree, repository, run ID and attempt. The target fingerprint and expected topology match. The complete observations still pass the target's coverage and change checks.

Keep the original report identity and record the target separately. An unavailable or invalid match requires fresh evidence before verification. A matching fingerprint alone cannot authorize reuse. See the [GitHub Actions integration](integrations.md#github-actions).

## 7. Conformance

A conforming reader must validate the JSON envelope, enforce the semantic checks applicable to the selected capabilities, and pass the published vectors. Use `documents` to verify parsing and stable error codes, `transitions` to verify lifecycle decisions and `reports` to verify grouping. For end-to-end examples see `conformance/v1/coverage.json`. Parse `source` at `path` and use the provided `config`, `catalog`, `surfaces` and `ui`. For each case independently, replace only the fields listed in `override` on the first observation of `run.tests`. Compare the completeness and gate decision, counts covered in the order scenarios, operations, UI, the proposed status or null, and sorted violation codes with duplicates. These fixtures use a synthetic identity to test decisions without a Git checkout. An independent UI gate can fail while all owned canonical scenarios pass. The reference test suite includes Git, adapters, packaging and end-to-end checks beyond the portable vectors. The optional Zaytra compatibility profile is documented in `compatibility.md`.

## 8. Diagnostics

Conformance vectors refer to problems by these codes. A conforming reader reports the same code for the same problem. The message is free text.

| Code                     | Problem                                                                             |
| ------------------------ | ----------------------------------------------------------------------------------- |
| `FRONTMATTER`            | The YAML header is missing, malformed, has duplicate keys or is not a mapping       |
| `INVALID_DATA`           | A value or field does not match its schema                                          |
| `INVALID_PATH`           | A path is absolute, leaves the project or contains a backslash                      |
| `DUPLICATE_FIELD`        | A header list repeats a value                                                       |
| `SECTION`                | Text appears before `## Requirements`                                               |
| `RULE_HEADING`           | The requirements section does not start with a valid rule heading                   |
| `HEADING`                | Another heading appears inside a rule or scenario                                   |
| `NO_RULE`                | A document that needs requirements or includes has neither, or the section is empty |
| `EMPTY_RULE`             | A rule has no statement                                                             |
| `NO_SCENARIO`            | A rule has no scenario                                                              |
| `EMPTY_SCENARIO`         | A scenario has no description                                                       |
| `GHERKIN`                | A scenario uses machine steps                                                       |
| `KEYWORD`                | Prose uses an uppercase normative keyword                                           |
| `DUPLICATE_ID`           | Two documents, rules or scenarios of a layer share an ID                            |
| `UNKNOWN_SPEC`           | A referenced document ID does not exist                                             |
| `INCLUDE_MISMATCH`       | The ID and the link of an include name different documents                          |
| `CYCLE`                  | A document includes itself, directly or through others                              |
| `NAMESPACE`              | The provider namespace is not a valid slug or differs from the configured one       |
| `LAYER`                  | A provider document links to the project                                            |
| `BROKEN_LINK`            | A wiki link has no target file                                                      |
| `MISSING_IMPLEMENTATION` | An implementation path does not exist                                               |
| `UNCHANGED_SPEC`         | An implementation changed without a specification edit or a valid reason            |
| `DELETED_SPEC`           | An active document was deleted together with its implementation                     |
| `STALE_VERIFICATION`     | A verified document changed without fresh complete results                          |
| `UNCONFIRMED_STATUS`     | A new status has no matching evidence                                               |
| `UNLINKED_VERIFIED`      | A verified document has a scenario without an active test                           |
| `UNVERIFIED_SCENARIO`    | A scenario of a verified document did not pass in the supplied run                  |
| `DANGLING_SCENARIO`      | A test names a scenario that is unknown or belongs to a retired document            |
| `AMBIGUOUS_TEST`         | A result matches several declarations                                               |
| `UNLINKED_RESULT`        | A result claims a scenario or UI ID and matches no active declaration               |
| `RESULT_MISMATCH`        | A result claims targets that its declaration does not name                          |
| `RUNTIME_FAILURE`        | A test failed, timed out or was interrupted                                         |
| `INCOMPLETE_RUN`         | A complete run was required and an execution is missing                             |
| `THRESHOLD`              | A metric is below its configured minimum                                            |
| `EMPTY_METRIC`           | A configured metric has nothing to measure                                          |
| `DUPLICATE_PART`         | A run contains the same part twice                                                  |
| `UNEXPECTED_PART`        | A run contains a part that is not required                                          |
| `MISSING_PART`           | A required part is absent                                                           |
| `MIXED_RUNS`             | Parts have different identities                                                     |

The reference CLI has further codes for its own configuration, files, bundles and commands. They are not part of the protocol.
