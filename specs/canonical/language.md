---
id: lang
type: contract
title: English development policy
implementation:
  - AGENTS.md
  - .language-allowlist
  - .github/workflows/ci.yml
  - .github/workflows/pr-language.yml
  - packages/language/index.js
  - scripts/check-language.mjs
status: verified
---

## Requirements

### BR-lint — Inspect tracked files

The repository language check must identify non-Latin letters in tracked paths, link targets and text files without executing source code.

#### SC-l001 — File types and encodings

A tracked file has a non-Latin name or content, a symbolic link has a non-Latin target, or a text file uses an unsupported encoding. The check reports each violation. Known binary assets including AVIF, MP4, WebM and WebAssembly and untracked files do not contribute. The optional module is also available on its own.

#### SC-l002 — Escaped letters

A line contains a Unicode escape spelling a non-Latin letter. The check identifies the line while accepting escaped punctuation and Latin letters.

#### SC-l003 — Narrow exceptions

An exception permits only matching lines in its named file. Missing files, duplicate entries, invalid expressions and unused patterns fail the check.

### BR-text — Review messages

A change must pass a separate language check for the pull request title, body and messages of all commits in its Git range.

#### SC-l004 — Pull request edits

CI checks the language of changes independently from the checks on test evidence. A change to the title, body or any commit in range triggers a failing check if it contains a non-Latin letter. Earlier commits and file exceptions do not affect that result. Reusing a test run on main does not skip the tracked file check.

### BR-docs — Check specification language

English specification validation must cover project Markdown including documentation while leaving the installed provider layer to its owner.

#### SC-l005 — Project language policy

A standard project selects English explicitly. A Zaytra project gets the same policy by default. Structure-only validation still checks the language of owned documents.
