# Project fingerprint v1

The fingerprint binds a run to the inputs in the checkout. The run identity also includes the revision, Git tree when available, topology, run ID and attempt. A fingerprint establishes equality of selected inputs. It cannot authenticate the producer.

## Select paths

Start at the configured project root. Use forward slashes and relative paths. Do not follow symlinks for discovery. Do not descend into directories named `.git`, `node_modules`, `dist`, `coverage`, `.next`, `.cache`, `.light-spec`, `.venv` or `__pycache__`. Use these steps in order.

1. In Git, consider existing regular files returned by `git ls-files --cached --others --exclude-standard -z -- .` in the project root. This includes tracked files even if newly ignored. Without a checkout, consider regular files allowed by the root and nested `.gitignore` files. Use Git ignore patterns relative to the containing directory, including directory exclusions. The standalone reader does not load a user's global ignore file outside Git.
2. With no `inputs` setting, select all such files except Markdown paths ending in `.md`. There is no source extension list. With `inputs`, select the union of the specified positive glob patterns instead. Add matches for `tests.include`, `tests.e2e`, `tests.ui` and `tests.catalogSources`. If neither a catalog nor an include list is configured, add `**/*.{spec,test}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}`. Match paths from the root, case sensitively, including dot files. An asterisk matches within a segment, two asterisks as a segment match zero or more directories and braces denote alternatives.
3. Exclude directories named `playwright-report` and `test-results`, the configured results directory (default `.light-spec/results`) and names ending in `.json.pending`. Without `inputs`, the Markdown exclusion applies to test globs too.
4. Always add regular files matching `specs/{canonical,system}/**/*.md`, `light-spec.yml`, `package.json` and `*lock*` (the last three apply at the root). An explicitly selected adapter also includes its configuration file at the root. These are required even if Git ignores them. Also add the exact configured `surfaces`, `tests.catalog` and `system.bundle` paths. For a provider installed by pnpm, use the logical path in the config and the installed file's contents. A missing required configured input is an error.
5. Omit a file ending in `.json` if its bytes contain the literal JSON keys `"fingerprint"` and `"identity"` and its entire parsed value validates against `run.schema.json`. This prevents a custom report path from becoming its own input. Remove duplicate paths, then sort by ascending UTF-16 code units without locale or case folding.

## Encode and digest

Use SHA-256. For each selected path append UTF-8 bytes of the path, one zero byte, the file bytes and one zero byte. Paths have no leading `./`. Preserve line endings, whitespace and encoding of file content except for project canonical Markdown.

For `specs/canonical/**/*.md`, parse the YAML mapping under the document grammar. Omit the top-level `status` key unless its value is `retired`. Preserve mapping insertion order, including nested objects. Serialize as compact JSON with ECMAScript `JSON.stringify` string escaping, booleans and numbers. Append a single LF and then the original Markdown body, starting immediately after the closing delimiter and its line ending. Encode this whole string as UTF-8. System Markdown uses the original bytes.

When `--surfaces` is supplied separately, append one more zero byte, UTF-8 `--surfaces`, a zero byte, the exact external manifest bytes and a final zero byte after all selected paths. Use this extra record even if a manifest at that path was also included by discovery. Encode the final digest as 64 lowercase hexadecimal digits.

[Portable test input](../../conformance/v1/fingerprint.json) gives a file map, selected paths in order, replacement canonical content, and digests with and without an external manifest. The CLI's `test identity` command produces the same digest for other adapters. A change to ambient services or a toolchain outside the selected inputs requires separate controls in the consumer's test environment.
