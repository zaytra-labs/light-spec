# Light Spec

Light Spec is a way to develop software from written requirements. Requirements live next to the code as short Markdown documents. Each requirement has examples called scenarios, each scenario points to tests, and a status says whether those tests have passed.

This is the main document of the method. It is complete on its own and works with any programming language, test framework, version control system and build tool. You need a text editor and the project's own tests. No package, script or service has to be installed.

**If you are an agent** asked to introduce Light Spec in a repository, read the whole document, then follow [Adopt Light Spec](#10-adopt-light-spec). If the repository already uses it, follow [Make a change](#6-make-a-change) for every task. Direct instructions from the project owner and the repository's existing rules take priority over this document. Report any conflict you find.

## 1. Principles

1. **The specification states intended behavior.** Code shows what the software does. The specification says what it has to do. When they disagree, one of them is wrong and a person decides which.
2. **Specifications change with the code.** A change in observable behavior updates the specification in the same change.
3. **Every rule has an example.** A rule without a scenario cannot be checked.
4. **Identifiers are permanent.** Titles, wording and file locations may change. An identifier always means the same thing.
5. **Status needs evidence.** A document is verified only after its scenarios have passed on the current requirements. Nobody marks it verified by reading the code.
6. **An absent status is honest.** It means there is no current evidence. It is the normal state of new and recently changed documents.
7. **Say things once.** Shared rules live in one document and other documents include it.
8. **Keep it small.** Specify behavior someone relies on. Leave internal details to the code.

## 2. Vocabulary

| Term           | Meaning                                                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------- |
| Project        | The folder that contains `specs/`. Usually the repository root. All paths are relative to it.        |
| Document       | One Markdown file under `specs/canonical/` covering one cohesive piece of behavior.                  |
| Rule           | A normative statement inside a document, identified as `BR-xxxx`.                                    |
| Scenario       | A concrete example of a rule, identified as `SC-xxxx`. Tests refer to scenarios.                     |
| Implementation | The files or folders that realize a document, listed in its header.                                  |
| Link           | A scenario identifier written in an active test that asserts the scenario's result.                  |
| Active test    | A test that runs and contains assertions. Skipped, disabled, pending and empty tests are not active. |
| Complete run   | A test run in which every active test of the project was executed and reported a result.             |

"Must" marks a requirement of this method. "Should" marks a strong recommendation.

## 3. Files

```text
specs/
  LIGHT_SPEC.md   a copy of this document
  AGENTS.md       short working instructions for agents and contributors
  canonical/      the requirements, one document per file
  docs/           rationale, design notes and decisions
  system/         read-only requirements delivered by a provider, if there is one
```

- Only files under `specs/canonical/` define requirements. Subfolders are free to use, for example one per component.
- Explanations, history, alternatives and plans go to `specs/docs/`.
- Name files after the behavior, such as `shipping-prices.md`. The identifier inside the file is what counts.
- One repository normally has one `specs/` folder. Independent products in one repository may each have their own.

## 4. Write a document

A document is a YAML header followed by one `## Requirements` section.

```markdown
---
id: "ship"
type: contract
title: Shipping prices
implementation:
  - src/shipping
---

## Requirements

### BR-free — Free shipping threshold

Orders of at least 50 units must ship free. Smaller orders must pay a flat charge of 5 units.

#### SC-f050 — Order at the threshold

A customer places an order of exactly 50 units. The shipping charge is zero.

#### SC-f049 — Order just below the threshold

A customer places an order of 49 units. The shipping charge is 5 units.
```

### Header

Use only these fields. Lists must not repeat a value.

| Field                                   | Required         | Meaning                                                                                          |
| --------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------ |
| `id`                                    | yes              | Permanent identifier of the document. Quote it so that values such as `5085` stay text.          |
| `type`                                  | yes              | One of the types below.                                                                          |
| `title`                                 | yes              | Human-readable name.                                                                             |
| `implementation`                        | when code exists | Files or folders that realize the document. Each path must exist. Use forward slashes.           |
| `status`                                | no               | Result of testing, see [Record a status](#7-record-a-status). Omit it on new documents.          |
| `includes`                              | no               | Other documents whose rules also apply, see [Reuse rules](#8-reuse-rules).                       |
| `api`                                   | no               | Public operations covered by the document, such as endpoint, command, event or query names.      |
| `service`                               | for `feature`    | Component that owns the document: lowercase letters, digits and hyphens, starting with a letter. |
| `parent`                                | for `feature`    | Link to the document this one belongs to, usually an `index` or `service`.                       |
| `related`, `depends_on`, `related_adrs` | no               | Lists of links for navigation. They add no requirements.                                         |
| `owners`, `tags`                        | no               | Lists of free-form labels.                                                                       |

A link to another document is a quoted path without the `.md` extension: `"[[specs/canonical/shipping-prices]]"`. The target must exist.

### Types

Choose the first type that fits. When in doubt use `contract`.

| Type       | Use it for                                                                                   |
| ---------- | -------------------------------------------------------------------------------------------- |
| `contract` | Behavior that callers or users rely on: an API, a file format, a screen, a process.          |
| `feature`  | One capability of a larger component. Needs `service` and `parent`.                          |
| `rule`     | A single business rule or policy that stands on its own.                                     |
| `shared`   | Rules written to be included by several documents, such as access control or error handling. |
| `library`  | A group of documents that are included together. May have no rules of its own.               |
| `service`  | The entry document of a component. May have no rules of its own.                             |
| `index`    | A navigation page. May have no rules of its own.                                             |

### Identifiers

- Every document, rule and scenario identifier has exactly four characters from `a-z` and `0-9`. Rules add the prefix `BR-` and scenarios add `SC-`.
- Identifiers of each kind must be unique in the whole project. Search `specs/` and the tests before choosing one.
- Use a short mnemonic or random characters. Do not encode an order, because rules move.
- Never change an identifier when you rename, reword or move something. Never reuse the identifier of something removed.
- If the meaning becomes a different requirement, create a new rule or scenario with a new identifier and remove the old one.

### Body

- The body has exactly one `## Requirements` heading, then rules, each followed by its scenarios. No other headings and no text outside a rule or scenario.
- A rule heading is `### BR-xxxx — Title`. A scenario heading is `#### SC-xxxx — Title`. A plain hyphen may replace the dash.
- A rule has a statement and at least one scenario. A scenario has a description.
- Write prose in the language the project uses for documentation. In English, state requirements with lowercase "must" and "must not". Do not use `MUST`, `SHALL`, `SHOULD` or `MAY` in capitals.
- Describe a scenario in sentences: the situation, the action and the observable result. Do not use `GIVEN`, `WHEN`, `THEN` step lists.
- Only documents of type `library`, `service` or `index`, documents with `includes`, and retired documents may omit the section entirely.

### Write good rules

- Describe what can be observed from outside: inputs, results, errors, permissions, limits, ordering, repeated requests, stored data.
- Give exact values and boundaries. Write one scenario on each side of a boundary, and at least one for each important failure.
- Keep one decision per rule. If a rule needs "and also", split it.
- Do not name classes, functions, tables or libraries unless callers depend on them.
- Do not write plans, tasks or change history. The document always describes the current requirement.
- Do not guess. If the intended behavior is unknown, ask or write the open question in `specs/docs/`.

| Weak                                    | Better                                                                                    |
| --------------------------------------- | ----------------------------------------------------------------------------------------- |
| Login must be secure.                   | After five failed attempts within ten minutes the account must reject logins for an hour. |
| `retryJob()` must use a loop.           | A failed delivery must be retried three times before it is reported as failed.            |
| The page must handle errors gracefully. | If the payment is declined, the page must keep the cart and show the reason.              |

Split a document when parts of it change for different reasons or belong to different components. Do not create a document for a formatting helper or another detail nobody relies on.

## 5. Link tests

A scenario is linked when an active test carries its identifier and asserts the described result.

- Put the identifier in the test name whenever the framework allows it, for example `SC-f050 ships free at the threshold`. Names appear in test reports, so results can be traced to scenarios.
- If the name cannot hold it, use the framework's tag or label. If there is none, use the test's description or a comment directly above the test. Tools usually read names and tags only, so treat a comment as a last resort.
- Any level of testing is suitable: unit, integration, end to end or a scripted check. Choose the cheapest one that really exercises the behavior.
- One test may cover several scenarios if it asserts each of them. One scenario may have several tests.
- Tests without an identifier are fine. Most projects have many.
- Every identifier in a test must exist in an active document. Remove or replace identifiers when their scenario goes away.
- A name alone proves nothing. The assertion must fail if the described behavior breaks.

A scenario with no automated test is unlinked. Leave it in the document, it is still a requirement. The document cannot be verified until the link exists.

A project may set a target, for example 80% of scenarios linked. Count linked scenarios divided by all scenarios of documents that are not retired. The target never replaces the rule that a verified document has all of its own scenarios linked and passing.

## 6. Make a change

Follow these steps for every task that touches code or requirements.

1. **Find the documents.** Search `specs/canonical/` for the files you will change (`implementation` may name a parent folder), for the public operation (`api`) and for the domain words of the task.
2. **Read them**, together with everything they include. Follow `related` and `depends_on` when they matter to the task.
3. **Decide what kind of change it is** with the table below.
4. **Edit the specification first.** Write or change rules and scenarios until they describe the wanted behavior. If the task leaves a decision open, ask before you invent a requirement.
5. **Remove an outdated status.** If you changed anything in a verified document except its status or its location, delete its `status` line now.
6. **Write or update the tests** and put the scenario identifiers in them. Check that a new test fails without the change when this is practical.
7. **Change the code** until the tests pass.
8. **Update `implementation`** if files were added, moved or removed.
9. **Run the tests** the project allows you to run, and [record the status](#7-record-a-status) only if the evidence supports it.
10. **Go through the [checklist](#11-review-checklist)** and report what changed, what was tested and what remains open.

| Change                                                    | What to do                                                                                                                             |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| New behavior                                              | Add a rule with scenarios to the fitting document, or create a document.                                                               |
| Changed behavior                                          | Edit the rule and its scenarios, then the tests.                                                                                       |
| Bug: the code breaks an existing rule                     | Keep the rule. Add the missing scenario and test, then fix the code.                                                                   |
| Bug: the requirement itself was wrong or missing          | Confirm the intended behavior, change the specification, then fix the code.                                                            |
| Refactoring, performance, dependencies, same behavior     | Leave the document as it is and record a reason, see below.                                                                            |
| Removed behavior                                          | Remove the rule, its scenarios and their tests. Retire the document if nothing is left, see [Retire](#9-move-and-retire).              |
| The code is not covered by any document                   | If the task changes behavior someone relies on, write a document for that behavior only. Otherwise mention the gap.                    |
| The code and the document disagree before you change them | Stop and report both versions. Do not rewrite the requirement to match the code, or the code to match an old text, without a decision. |

### Record unchanged behavior

When a file listed in `implementation` changes and the document stays the same, explain why. Write one line per document in the last paragraph of the commit message:

```text
Spec-Unchanged: ship - rename a private formatter
```

The line contains the document identifier, a hyphen and a specific reason. If the project does not use commit messages, put it in the description of the change. The reason covers the edits made so far, never a later one. Keep these lines when commits are combined. Editing only the `status` of a document does not count as updating the specification.

Read the document before you write the reason. A wrong reason hides a behavior change from the reviewer.

## 7. Record a status

The status describes the document's **own** scenarios. Included documents have their own status.

| Status       | Meaning                                                                                  |
| ------------ | ---------------------------------------------------------------------------------------- |
| _(no field)_ | There is no current evidence. Every new or changed document starts here.                 |
| `verified`   | Every own scenario passed in a complete run on the current requirements.                 |
| `failed`     | A scenario failed and the document was not verified before.                              |
| `degraded`   | A scenario failed after the document had been verified. Something that worked is broken. |
| `retired`    | The requirements no longer apply.                                                        |

After a test run, take the first row that applies.

| Result of the run                                                              | New status         |
| ------------------------------------------------------------------------------ | ------------------ |
| The document is retired or has no scenarios of its own                         | Leave it unchanged |
| A linked test failed or timed out, and the status was `verified` or `degraded` | `degraded`         |
| A linked test failed or timed out                                              | `failed`           |
| The run was complete, the status was `verified`, a scenario has no active test | Remove the status  |
| The run was complete and every scenario has passed                             | `verified`         |
| Anything else, such as a partial run without failures                          | Leave it unchanged |

A failure of one linked test outweighs passes of the others for the same scenario.

### Evidence for `verified`

Set `verified` only when all of these are true.

- The tests ran on exactly the code, tests and requirements you are about to submit. If any of them changed after the run, run again. Editing the `status` line itself does not invalidate the run.
- The run was complete: no active test was left out, interrupted or filtered away. A project may require several environments or browsers, and then each of them counts.
- Every own scenario has at least one linked test and all of its linked tests passed.
- You saw the actual result. A run someone expects to pass is not evidence.

Write the evidence in the description of the change: the command, the revision or build it ran on, and the number of passed, failed and skipped tests. A link to the automated build is best.

After a merge, you may reuse a complete passing run from the merged pull request even when the commit ID changes. Check that the tested Git tree is identical to the merged tree and that all other test inputs match. Confirm the repository, pull request, workflow and latest attempt from the CI service. The run must have finished before the merge. Keep the original run link and tested revision. If you cannot establish that match, run the tests on the merged code before claiming verification.

If you may not run the tests, or cannot, leave the status absent and say so. That is a correct result. Never edit test output, weaken an assertion or skip a test to obtain a status.

Without tooling the status relies on the honesty of its author and on review. Treat it as a claim whose evidence can be checked.

## 8. Reuse rules

When several documents need the same rules, put them in one `shared` document and include it.

```yaml
includes:
  - spec: "auth"
    ref: "[[specs/canonical/shared/access-control]]"
```

- `spec` is the identifier and `ref` is the location. Both must point to the same document.
- All rules of the included document apply, and those it includes in turn. A document must not include itself, directly or through others.
- Including only adds requirements. It cannot change or relax an included rule. State a stricter rule as a rule of your own.
- The effective requirements of a document are its own rules plus all included ones. Read them together before a change.
- Before you change a shared document, find every document that includes it. The change affects all of them.

### Requirements from a provider

A platform or library may deliver its own specifications to the projects built on it. They live in `specs/system/`, with documents under `specs/system/canonical/`. Never edit them. Refer to them with the provider's name before the identifier, such as `platform:auth`, and a link that starts with `specs/system/`. Provider documents never refer to project documents. Identifiers must be unique within each of the two layers.

## 9. Move and retire

- **Move or rename a document:** keep its identifier and status. Update the links and `ref` values that name the old path.
- **Remove some rules:** delete the rules, their scenarios and the identifiers in tests. Remove an outdated status.
- **Retire a document:** set `status: retired` when none of its requirements apply. You may keep the body for reference or leave only the header. Remove `implementation` paths that no longer exist, replace includes of the document, and remove its scenario identifiers from tests.
- **Delete a document:** only after it was retired in an earlier change. Deleting it together with its code hides the removal from the reviewer.

## 10. Adopt Light Spec

Introducing the method must not change how the software behaves.

### Look before writing

1. Read the repository's instructions for contributors and agents, its main documentation and its test setup.
2. Find out which components exist, how the tests are run, where test names appear, and how changes are reviewed.
3. Look for existing requirements: specifications, decision records, issue templates, acceptance tests. Do not create a second source of truth. Ask whether to move them, link to them or leave them alone.
4. Choose the first area. Prefer behavior that is important, changes often and already has tests. If the owner named an area, use it.

Ask the owner only about what you cannot find out: the first area if several fit equally, unclear intended behavior, and conflicts with existing rules.

### Set up the files

1. Create `specs/canonical/` and `specs/docs/`. Copy this document to `specs/LIGHT_SPEC.md`.
2. Create `specs/AGENTS.md` from the [text below](#instructions-for-agents).
3. Add one line to the instruction file that agents and contributors already read, such as `AGENTS.md`, `CLAUDE.md` or `CONTRIBUTING.md`: "Before changing behavior, follow `specs/AGENTS.md`." Create `AGENTS.md` if there is none. Keep the existing text.
4. If the project has a template for change descriptions, add the [review checklist](#11-review-checklist) to it, or a link.

Do not install packages, change the build or add automated checks unless the owner asks.

### Write the first documents

Start with one to three documents. A small accurate set is better than a complete doubtful one.

**In a new project**, write the first rules from the agreed requirements before the code. Then follow [Make a change](#6-make-a-change).

**In an existing project**, describe behavior that is intended today:

1. Read the code, tests, documentation and public interface of the chosen area.
2. Write the rules a user or caller relies on, with boundaries and failures. List the `implementation` paths.
3. If something looks like a bug, do not turn it into a requirement. Report it and leave it out until the owner decides.
4. Find existing tests that already assert a scenario and add its identifier to them. Change only the name, tag or comment.
5. Add tests for important scenarios that have none, if this is part of the task. Otherwise list them as unlinked.
6. Leave `status` absent. Record it after a complete run, as described above.

Do not try to describe the whole system at once. From now on, each change adds or corrects the documents it touches, and coverage grows where the work happens.

### Finish

Adoption is complete when all of these are true.

- The files above exist and the project's instructions point to them.
- At least one document describes real behavior, and its rules, links and paths pass the [checklist](#11-review-checklist).
- Scenarios that already had tests are linked. Others are reported as unlinked.
- No behavior changed and no status was set without evidence.
- The owner has a short report: what was specified, which scenarios are linked, suspected bugs, open questions and a suggested next area.

### Instructions for agents

Copy this text to `specs/AGENTS.md`.

```markdown
# Executable specifications

Requirements live in `specs/canonical/`. Rationale and notes live in `specs/docs/`.
The full rules are in `specs/LIGHT_SPEC.md`. Read them before your first change.

1. Before changing behavior, find and read the documents whose `implementation`, `api` or
   subject covers it, including the documents they include.
2. Change the specification in the same change as the behavior, and before the code.
   Give each rule at least one scenario.
3. Keep identifiers when renaming or moving. Never reuse one.
4. Put scenario identifiers such as `SC-f050` in the names of the tests that assert them.
5. If behavior stays the same but a listed implementation file changes, add a line such as
   `Spec-Unchanged: ship - rename a private formatter` to the end of the commit message.
6. Remove `status: verified` when you change a document. Set it again only after a complete
   test run in which every scenario of the document passed. Otherwise leave it absent.
7. If the code and a document disagree, or the intended behavior is unclear, ask.
8. Never edit `specs/system/`.
```

## 11. Review checklist

**Documents**

- [ ] The header has `id`, `type` and `title`, and only known fields.
- [ ] The body has one `## Requirements` section with rules and scenarios in the required form.
- [ ] Every rule has a scenario. Identifiers have the right form and are unique.
- [ ] Every path in `implementation` and every link leads to an existing file or folder.
- [ ] Rules describe observable behavior with exact values. Nothing was invented.

**Change**

- [ ] Every document whose implementation changed was updated or has a `Spec-Unchanged` line with a true, specific reason.
- [ ] No existing identifier was changed or reused. No document was deleted that was not already retired.
- [ ] New and changed scenarios have tests that would fail if the behavior broke, or are reported as unlinked.
- [ ] Every scenario identifier found in tests exists in an active document.

**Status**

- [ ] Documents with changed requirements have no old `verified`.
- [ ] Every new `verified` has evidence: a complete, passing run on the submitted content.
- [ ] Failures are recorded as `failed` or `degraded` and not hidden by skipping tests.

You can do most of these checks with a text search. Search for `SC-` in the tests and in `specs/canonical/` and compare the two lists. Search for `^id:`, `### BR-` and `#### SC-` to find duplicates.

## 12. Limits

- Links and statuses show that tests passed. They cannot show that an assertion is meaningful or that a requirement is right. Review covers that.
- A change outside the listed `implementation` paths can still affect behavior. Keep the lists accurate and use judgment.
- The method adds little if nobody maintains the requirements. Specify less and keep it true.

## 13. Optional automation

Everything above can be done by hand. When the project grows, a tool can check the structure, compare changes and compute statuses from test reports. It does not change the method, so documents written by hand stay valid.

The [Light Spec repository](https://github.com/zaytra-labs/light-spec) contains a command line tool, a [protocol](https://github.com/zaytra-labs/light-spec/blob/main/protocol/v1/README.md) with exact data formats and algorithms for building your own tool, and test data to check it. This document describes the method. The protocol defines how a tool represents and decides the same rules.
