import { parseDocument } from "yaml";
import {
  contracts,
  fail,
  parseData,
  safePath,
  type SpecDocument,
  type SpecGraph,
  type SpecStatus,
  type Frontmatter,
  type Rule,
} from "./contracts.js";

export interface GraphOptions {
  namespace?: string;
  compatibility?: boolean;
  structureOnly?: boolean;
  files?: ReadonlySet<string>;
}

export function header(content: string, path: string) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(content);
  if (!match) fail("FRONTMATTER", path + ": expected YAML between --- lines");
  const doc = parseDocument(match[1]!, { uniqueKeys: true, schema: "core" });
  if (doc.errors.length || doc.warnings.length)
    fail("FRONTMATTER", path + ": " + (doc.errors[0] ?? doc.warnings[0])?.message);
  const value = doc.toJS({ maxAliasCount: 0 });
  if (!value || typeof value !== "object" || Array.isArray(value))
    fail("FRONTMATTER", path + ": expected a mapping");
  return { value, raw: match[0], body: content.slice(match[0].length), doc };
}

export function parseSpec(path: string, content: string, options: GraphOptions = {}): SpecDocument {
  safePath(path);
  const { value, raw, body } = header(content, path);
  const system = path.startsWith("specs/system/canonical/");
  const prefix = system ? (options.namespace ?? "system") + ":" : "";
  if (options.compatibility) {
    value.id = String(value.id);
    if (value.type === "feature" && !value.parent) value.parent = undefined;
    if (value.parent?.ref) value.parent = value.parent.ref;
  }
  if (options.structureOnly && value.status !== "retired") delete value.status;
  // A historical Zaytra feature has no parent. Preserve the missing value without synthesizing a link.
  const legacy = options.compatibility && value.type === "feature" && !value.parent;
  const fields = parseData(
    contracts.frontmatter,
    legacy ? { ...value, type: "contract" } : value,
    path,
  );
  const frontmatter: Frontmatter = legacy ? value : fields;
  if (!options.compatibility) {
    for (const [field, items] of Object.entries(frontmatter)) {
      if (
        Array.isArray(items) &&
        new Set(items.map((x) => (typeof x === "string" ? x : x.spec))).size !== items.length
      )
        fail("DUPLICATE_FIELD", path + ": duplicate " + field);
    }
  }
  const rules: Rule[] = [];
  const lines =
    options.compatibility && value.status === "retired" && !body.includes("## Requirements")
      ? []
      : body.split(/\r?\n/);
  const offset = raw.split("\n").length;
  let started = false;
  let block: string[] = [];
  let desc: string[] = [];
  let current: Rule | undefined;
  function finishScenario() {
    const scenario = current?.scenarios.at(-1);
    if (scenario && !desc.join("\n").trim())
      fail(
        "EMPTY_SCENARIO",
        path + ":" + scenario.line + " " + scenario.id + " needs a description",
      );
    desc = [];
  }
  function finishRule() {
    if (!current) return;
    finishScenario();
    if (!current.scenarios.length)
      fail("NO_SCENARIO", path + ":" + current.line + " " + current.id + " needs a scenario");
    current.text = block.join("\n").trimEnd();
  }
  for (const [index, line] of lines.entries()) {
    const number = index + offset;
    const location = path + ":" + number + " ";
    if (!line.trim() && !current) continue;
    if (!started && line.trimEnd() === "## Requirements") {
      started = true;
      continue;
    }
    if (!started) fail("SECTION", location + "expected ## Requirements");
    const br = /^### (BR-[a-z0-9]{4})\s+[—-]\s+(\S.*)$/.exec(line);
    if (br) {
      finishRule();
      current = { id: br[1]!, line: number, title: br[2]!.trim(), text: "", scenarios: [] };
      rules.push(current);
      block = [line];
      continue;
    }
    if (!current) fail("RULE_HEADING", location + "expected ### BR-xxxx — Title");
    const sc = /^#### (SC-[a-z0-9]{4})\s+[—-]\s+(\S.*)$/.exec(line);
    if (sc) {
      if (
        !current.scenarios.length &&
        !options.compatibility &&
        !/\bmust\b/.test(block.slice(1).join("\n"))
      )
        fail("EMPTY_RULE", location + current.id + " needs a normative statement");
      finishScenario();
      current.scenarios.push({ id: sc[1]!, title: sc[2]!.trim(), line: number });
    } else {
      if (/^\s*#/.test(line)) fail("HEADING", location + "unexpected heading");
      if (current.scenarios.length) {
        if (/^\s*(?:[-*]\s+)?(?:\*\*)?(?:GIVEN|WHEN|THEN|AND|BUT)(?:\*\*)?(?:\s|$)/.test(line))
          fail("GHERKIN", location + "use prose");
        desc.push(line);
      }
      const prose = line.replace(/`[^`]*`/g, "");
      if (/\b(?:MUST|SHALL|SHOULD|MAY)\b/.test(prose))
        fail("KEYWORD", location + "use lowercase normative keywords");
    }
    block.push(line);
  }
  finishRule();
  if (started && !rules.length) fail("NO_RULE", path + ": empty Requirements section");
  if (
    !rules.length &&
    !frontmatter.includes?.length &&
    frontmatter.status !== "retired" &&
    !["library", "index", "service"].includes(frontmatter.type) &&
    !options.compatibility
  )
    fail("NO_RULE", path + ": supply requirements or includes");
  return {
    path,
    key: prefix + frontmatter.id,
    layer: system ? "system" : "project",
    frontmatter,
    rules,
  };
}

export function wikiPath(ref: string): string {
  const target = ref.slice(2, -2).split(/[|#]/, 1)[0]!;
  return safePath(/\.(md|json)$/.test(target) ? target : target + ".md");
}
const prefixOf = (spec: SpecDocument) => spec.key.slice(0, -4);
function included(owner: SpecDocument, id: string) {
  return id.includes(":") ? id : prefixOf(owner) + id;
}
function walk(root: string, byKey: Map<string, SpecDocument>) {
  const active = new Set<string>(),
    sources = new Map<string, SpecDocument>(),
    ordered: SpecDocument[] = [];
  function visit(key: string) {
    if (active.has(key)) fail("CYCLE", [...active, key].join(" -> "));
    if (sources.has(key)) return;
    const spec = byKey.get(key);
    if (!spec) fail("UNKNOWN_SPEC", key);
    sources.set(key, spec);
    active.add(key);
    for (const entry of spec.frontmatter.includes ?? []) visit(included(spec, entry.spec));
    active.delete(key);
    ordered.push(spec);
  }
  visit(root);
  return { sources: [...sources.values()], ordered };
}

export function buildGraph(inputs: Record<string, string>, options: GraphOptions = {}): SpecGraph {
  const namespace = options.namespace ?? "system";
  if (!/^[a-z][a-z0-9-]*$/.test(namespace)) fail("NAMESPACE", namespace);
  const documents = Object.keys(inputs)
    .sort()
    .map((path) => parseSpec(path, inputs[path]!, options));
  const byKey = new Map<string, SpecDocument>(),
    seen = new Map<string, string>();
  for (const spec of documents) {
    byKey.set(spec.key, spec);
    const own = [
      spec.key,
      ...spec.rules.flatMap((r) =>
        [r.id, ...r.scenarios.map((s) => s.id)].map((id) => prefixOf(spec) + id),
      ),
    ];
    for (const key of own) {
      if (seen.has(key)) fail("DUPLICATE_ID", key + " in " + seen.get(key) + " and " + spec.path);
      seen.set(key, spec.path);
    }
  }
  for (const spec of documents) {
    for (const { spec: id, ref } of spec.frontmatter.includes ?? []) {
      const key = included(spec, id),
        target = byKey.get(key);
      if (!target) fail("UNKNOWN_SPEC", spec.path + ": " + key);
      if (target.path !== wikiPath(ref))
        fail("INCLUDE_MISMATCH", spec.path + ": " + id + " differs from " + ref);
    }
    if (options.files) {
      for (const link of inputs[spec.path]!.replace(/```[\s\S]*?```|`[^`\n]*`/g, "").matchAll(
        /\[\[[^\]\n]+\]\]/g,
      )) {
        if (link[0].startsWith("[[#")) continue;
        const target = wikiPath(link[0]);
        if (spec.layer === "system" && !target.startsWith("specs/system/"))
          fail("LAYER", spec.path + ": " + target);
        if (!options.files.has(target)) fail("BROKEN_LINK", spec.path + ": " + target);
      }
      if (spec.layer === "project")
        for (const item of spec.frontmatter.implementation ?? []) {
          if (!options.files.has(item)) fail("MISSING_IMPLEMENTATION", spec.path + ": " + item);
        }
    }
    walk(spec.key, byKey);
  }
  return { version: 1, namespace, documents };
}

export function compose(graph: SpecGraph, key: string): string {
  const { sources, ordered } = walk(key, new Map(graph.documents.map((s) => [s.key, s])));
  const label = (s: SpecDocument) => s.key + (s.layer === "system" ? " (read-only)" : "");
  const refs = sources
    .map((s) => "- " + label(s) + ": [[" + s.path.slice(0, -3) + "|" + s.frontmatter.title + "]]")
    .join("\n");
  const text = ordered
    .flatMap((s) =>
      s.rules.map(
        (r) =>
          "<!-- source: " +
          label(s) +
          " -->\n\n" +
          r.text.replace(/^(#{3,4} )((?:BR|SC)-)/gm, "$1" + prefixOf(s) + "$2"),
      ),
    )
    .join("\n\n");
  return (
    "# Effective specification: " +
    sources[0]!.frontmatter.title +
    "\n\nRoot specification: " +
    key +
    "\n\n## Sources\n\n" +
    refs +
    "\n\n## Requirements\n\n" +
    (text || "_No effective requirements._") +
    "\n"
  );
}

export function withStatus(content: string, status: SpecStatus) {
  const { raw, body, value } = header(content, "spec");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const line = "status: " + status;
  let next: string;
  if (Object.hasOwn(value, "status")) {
    next = raw.replace(/^status:[ \t]*[^\r\n]*/m, line);
  } else {
    next = raw.replace(/(\r?\n---[ \t]*(?:\r?\n|$))$/, eol + line + "$1");
  }
  const changed = next + body;
  const after = header(changed, "spec");
  if (
    after.value.status !== status ||
    JSON.stringify({ ...value, status }) !== JSON.stringify(after.value)
  )
    fail("STATUS_EDIT", "Cannot safely update this frontmatter");
  return changed;
}
