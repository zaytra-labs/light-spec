# Light Spec development

## Language

Write code, identifiers, comments, examples, documentation, tests, configuration, commit messages and pull requests in English.

Run `npm run lint:language` to check tracked paths, symbolic link targets and text files. Check pull request text and commit messages with `node scripts/check-language.mjs --messages origin/main..HEAD` and the `PR_TITLE` and `PR_BODY` environment variables. The check detects non-Latin letters. Review English prose manually as well.

Use `.language-allowlist` only for required data or tests of Unicode behavior. Each entry names one tracked file and a narrow regular expression for the allowed lines. Explain each exception in a preceding comment. No exceptions apply to paths, commit messages or pull request text.

## Specifications

Follow [the specification guide](specs/AGENTS.md). Run `npm run verify` and check staged changes with `node dist/cli/main.js specs check-changes --staged` before committing.
