# Executable specifications

Read the effective contract with `light-spec specs compose <id>` before changing behavior.
Write requirements in `specs/canonical/` and keep design notes in `specs/docs/`.
Keep stable four-character IDs when moving files. Give each rule at least one scenario.
Reference scenarios in test names or literal metadata. Leave status unset until tests run.
Change the spec with its implementation. For a behavior-preserving refactor use a final
commit trailer such as `Spec-Unchanged: demo - rename local variable`.
Run `light-spec specs validate` and `light-spec specs check-changes --staged`.
Review the diff from `light-spec specs record-results <directory> --dry-run`.
