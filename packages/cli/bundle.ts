import { existsSync, unlinkSync } from "node:fs";
import { contracts, parseData, fail, type Bundle, type Config } from "../core/contracts.js";
import { header, buildGraph, wikiPath } from "../core/graph.js";
import { files, hash, read, local, providerInput, json, write } from "./io.js";

const managed = "specs/system/.light-spec.json";
const allowed = /^specs\/(?:(?:canonical|docs)\/.+\.md|AGENTS\.md|schema\/.+\.json)$/;
const rules = (path: string) =>
  ["specs/AGENTS.md", "specs/docs/AGENTS.md"].includes(path) || path.startsWith("specs/schema/");
function mapLinks(content: string, callback: (link: string) => string) {
  return content
    .split(/(```[\s\S]*?```|`[^`\n]*`)/g)
    .map((part, i) => (i % 2 ? part : part.replace(/\[\[[^\]\n]+\]\]/g, callback)))
    .join("");
}
function check(bundle: Bundle) {
  const paths = new Set<string>(),
    portableNames = new Set<string>(),
    docs: Record<string, string> = {};
  for (const f of bundle.files) {
    const portable = f.path.normalize("NFC").toLowerCase();
    if (!allowed.test(f.path) || portableNames.has(portable) || hash(f.content) !== f.sha256)
      fail("INVALID_BUNDLE", f.path);
    paths.add(f.path);
    portableNames.add(portable);
    if (f.path.startsWith("specs/canonical/")) docs[f.path] = f.content;
    if (
      f.path.startsWith("specs/docs/") &&
      !rules(f.path) &&
      header(f.content, f.path).value.distribution !== "public"
    )
      fail("PRIVATE_DOC", f.path);
  }
  if (!Object.keys(docs).length) fail("EMPTY_BUNDLE", "No canonical documents");
  buildGraph(docs);
  for (const f of bundle.files) {
    if (rules(f.path)) continue;
    mapLinks(f.content, (link) => {
      if (!link.startsWith("[[#") && !paths.has(wikiPath(link)))
        fail("UNPUBLISHED_LINK", f.path + ": " + link);
      return link;
    });
  }
  return bundle;
}
export function createBundle(root: string, namespace: string) {
  const inputs = files(root, [
    "specs/canonical/**/*.md",
    "specs/docs/**/*.md",
    "specs/AGENTS.md",
    "specs/schema/**/*.json",
  ]);
  const entries = inputs.flatMap((path) => {
    const content = read(root, path);
    if (
      path.startsWith("specs/docs/") &&
      !rules(path) &&
      (!content.startsWith("---") || header(content, path).value.distribution !== "public")
    )
      return [];
    return [{ path, content, sha256: hash(content) }];
  });
  return check(parseData(contracts.bundle, { version: 1, namespace, files: entries }, "bundle"));
}
function target(path: string) {
  return rules(path) ? path : path.replace(/^specs\//, "specs/system/");
}
export function planSync(root: string, config: Config, systemOnly = false) {
  if (!config.system) fail("NO_BUNDLE", "Configure system.namespace and system.bundle");
  const data = check(
    parseData(contracts.bundle, json(providerInput(root, config.system.bundle)), "bundle"),
  );
  if (config.system.namespace !== data.namespace) fail("NAMESPACE", data.namespace);
  const desired = new Map<string, string>();
  for (const { path, content } of data.files) {
    if (systemOnly && rules(path)) continue;
    desired.set(
      target(path),
      rules(path)
        ? content
        : mapLinks(content, (link) =>
            link.replace(
              /^\[\[specs\/(canonical|docs)\/(?!AGENTS(?:\.md)?[\]|#])/,
              "[[specs/system/$1/",
            ),
          ),
    );
  }
  const previous: Record<string, string> = existsSync(local(root, managed))
    ? JSON.parse(read(root, managed))
    : {};
  const next: Record<string, string> = {};
  const changes: string[] = [],
    remove: string[] = [],
    conflicts: string[] = [];
  for (const [path, content] of desired) {
    const before = existsSync(local(root, path)) ? read(root, path) : undefined;
    next[path] = hash(content);
    if (before === content) continue;
    if (
      before !== undefined &&
      hash(before) !== previous[path] &&
      (!path.startsWith("specs/system/") || !Object.hasOwn(previous, path))
    )
      conflicts.push(path);
    else changes.push(path);
  }
  for (const [path, digest] of Object.entries(previous)) {
    if (!path.startsWith("specs/system/") && !rules(path)) fail("INVALID_OWNERSHIP", path);
    if (systemOnly && rules(path)) {
      next[path] = digest;
      continue;
    }
    if (!desired.has(path) && existsSync(local(root, path))) {
      if (hash(read(root, path)) === digest) remove.push(path);
      else conflicts.push(path);
    }
  }
  for (const path of files(root, ["specs/system/**/*"])) {
    if (path !== managed && !desired.has(path) && !remove.includes(path)) conflicts.push(path);
  }
  const marker =
    JSON.stringify(
      Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b))),
      null,
      2,
    ) + "\n";
  if (!existsSync(local(root, managed)) || read(root, managed) !== marker) changes.push(managed);
  desired.set(managed, marker);
  return { changes, remove, conflicts, desired };
}
export function sync(
  root: string,
  config: Config,
  options: { systemOnly?: boolean; dryRun?: boolean } = {},
) {
  const { changes, remove, conflicts, desired } = planSync(root, config, options.systemOnly);
  if (conflicts.length) fail("SYNC_CONFLICT", conflicts.join(", "));
  if (!options.dryRun) {
    for (const path of changes) if (path !== managed) write(root, path, desired.get(path)!, true);
    for (const path of remove) unlinkSync(local(root, path));
    if (changes.includes(managed)) write(root, managed, desired.get(managed)!, true);
  }
  return { changes, remove };
}
export function validateManaged(root: string, config: Config) {
  if (!config.system) return;
  const { changes, remove, conflicts } = planSync(root, config);
  // The marker is generated on install. Its metadata for the tracked rules can differ after --system-only.
  const drift = [...changes.filter((f) => f !== managed), ...remove, ...conflicts];
  if (drift.length)
    fail("BUNDLE_DRIFT", "Run light-spec specs sync. Differences: " + drift.join(", "));
}
