import { header } from "./graph.js";
import type { Snapshot, ChangeSet, Violation, Proposal } from "./contracts.js";

/** Only Git's final trailer block is supplied by the adapter. */
export function reasons(lines: string) {
  const entries: Record<string, string> = {};
  for (const line of lines.split(/\r?\n/)) {
    const match = /^Spec-Unchanged:\s*([a-z0-9]{4})\s+-\s+([^\s<].*)$/i.exec(line);
    if (match) entries[match[1]!] = match[2]!.trim();
  }
  return entries;
}
function index(snapshot: Snapshot) {
  return new Map(
    Object.entries(snapshot.documents).map(([path, data]) => {
      const { value, body } = header(data, path);
      const { status, ...metadata } = value;
      return [
        String(value.id),
        {
          path,
          status: status as string | undefined,
          contract: JSON.stringify(metadata) + "\n" + body.replaceAll("\r\n", "\n"),
          implementation: (value.implementation ?? []) as string[],
        },
      ];
    }),
  );
}
export function checkChanges(
  before: Snapshot,
  after: Snapshot,
  diff: ChangeSet,
  options: {
    structureOnly?: boolean;
    proposal?: Proposal;
    confirmed?: ReadonlySet<string>;
    diagnostics?: Violation[];
  } = {},
) {
  const previous = index(before),
    current = index(after);
  const changed = new Set(diff.paths),
    violations: Violation[] = [...(options.diagnostics ?? [])];
  const recorded: { id: string; file: string; reason: string }[] = [];
  for (const [id, old] of previous) {
    if (current.has(id) || old.status === "retired") continue;
    const touched = diff.paths.find((file) =>
      old.implementation.some((p) => file === p || file.startsWith(p + "/")),
    );
    if (touched)
      violations.push({
        code: "DELETED_SPEC",
        message:
          old.path +
          " was removed while changing " +
          touched +
          ". Keep its ID or retire the document before removal.",
      });
  }
  for (const [id, spec] of current) {
    const old = previous.get(id);
    if (changed.has(spec.path)) {
      if (
        !options.structureOnly &&
        spec.status === "verified" &&
        old?.status === "verified" &&
        spec.contract !== old.contract &&
        !options.confirmed?.has(id)
      )
        violations.push({
          code: "STALE_VERIFICATION",
          message:
            spec.path + " changed. Remove status: verified or provide fresh complete results.",
        });
      if (
        !options.structureOnly &&
        spec.status &&
        spec.status !== "retired" &&
        spec.status !== previous.get(id)?.status
      ) {
        const result = options.proposal?.changes.find((e) => e.id === id && e.path === spec.path);
        if (
          !result ||
          (spec.status === "verified" && !options.proposal?.complete) ||
          result.to !== spec.status ||
          result.from !== (previous.get(id)?.status ?? null)
        ) {
          violations.push({
            code: "UNCONFIRMED_STATUS",
            message: spec.path + " needs matching test results for " + spec.status,
          });
        }
      }
      if (spec.contract !== old?.contract || spec.status === "retired") continue;
    }
    for (const file of diff.paths) {
      if (!spec.implementation.some((p) => file === p || file.startsWith(p + "/"))) continue;
      let reason: string | undefined;
      for (const commit of diff.commits) {
        if (Object.hasOwn(commit.reasons, id)) {
          reason = commit.reasons[id];
          break;
        }
        if (commit.paths.includes(file)) break;
      }
      if (reason) recorded.push({ id, file, reason });
      else
        violations.push({
          code: "UNCHANGED_SPEC",
          message: file + " requires " + spec.path + " or Spec-Unchanged: " + id + " - <reason>",
        });
    }
  }
  return { passed: !violations.length, changed: diff.paths, recorded, violations };
}
