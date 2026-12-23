import test from "node:test";
import assert from "node:assert/strict";
import {
  buildGraph,
  compose,
  parseSpec,
  withStatus,
  header,
  contracts,
} from "../dist/core/index.js";
import { zaytra } from "../dist/adapter-zaytra/index.js";
import { example } from "../dist/cli/init.js";
const path = "specs/canonical/shipping.md";
const library = (id, ...other) =>
  "---\nid: " +
  id +
  "\ntitle: " +
  id +
  "\ntype: library\nincludes:\n" +
  other.map(([key, file]) => "  - spec: " + key + '\n    ref: "[[' + file + ']]"').join("\n") +
  "\n---\n";
const raises = (code) => (error) => error.code === code;

test("SC-g001 parses YAML and keeps exact identities and source locations", () => {
  const doc = parseSpec(path, example.replace("id: demo", 'id: "0010"'));
  assert.equal(doc.key, "0010");
  assert.equal(doc.rules[0].id, "BR-ship");
  assert.equal(doc.rules[0].scenarios[0].id, "SC-free");
  assert.match(example.split("\n")[doc.rules[0].line - 1], /^### BR-ship/);
  assert.equal(contracts.document.parse(doc).rules.length, 1);
});
test("SC-g002 rejects invalid prose, unknown fields, bad IDs and requirements without scenarios", () => {
  for (const [text, code] of [
    [example.replace("id: demo", "id: bad"), "INVALID_DATA"],
    [example.replace("id: demo", "id: demo\nother: value"), "INVALID_DATA"],
    [example.replace("id: demo", "id: demo\nid: test"), "FRONTMATTER"],
    [example.replace("type: contract", "type: feature"), "INVALID_DATA"],
    [example.replace("must ship", "MUST ship"), "KEYWORD"],
    [example.replace("Orders of at least 50 units must ship free.", " "), "EMPTY_RULE"],
    [example.replace("When an order", "- GIVEN an order"), "GHERKIN"],
    [example.replace("## Requirements", "## Summary"), "SECTION"],
    [example.split("####")[0], "NO_SCENARIO"],
    [example.split("When an order")[0], "EMPTY_SCENARIO"],
    [example.replace("SC-free", "SC-broken"), "HEADING"],
    [example.replace("src/shipping.mjs", "../outside"), "INVALID_DATA"],
    [example.replace("src/shipping.mjs", "tests/../../outside"), "INVALID_DATA"],
    [example.replace("src/shipping.mjs", "tests/a\n  - tests/a"), "DUPLICATE_FIELD"],
  ])
    assert.throws(() => parseSpec(path, text), raises(code), text);
});
test("SC-g003 composes a shared project rule once and keeps its original ID", () => {
  const shared = ["demo", path];
  const graph = buildGraph({
    [path]: example,
    "specs/canonical/b.md": library("bbbb", shared),
    "specs/canonical/c.md": library("cccc", shared),
    "specs/canonical/a.md": library(
      "aaaa",
      ["bbbb", "specs/canonical/b"],
      ["cccc", "specs/canonical/c"],
    ),
  });
  const md = compose(graph, "aaaa");
  assert.equal(md.match(/### BR-ship/g)?.length, 1);
  assert.equal(md.match(/#### SC-free/g)?.length, 1);
  assert.equal(graph.documents.length, 4);
  assert.throws(() => buildGraph({ "specs/docs/shipping.md": example }), raises("INVALID_DATA"));
  assert.throws(
    () =>
      buildGraph({
        [path]: example,
        "specs/canonical/a.md": library("aaaa", ["other:demo", path]),
      }),
    raises("INVALID_DATA"),
  );
  assert.throws(() => compose(graph, "xxxx"), raises("UNKNOWN_SPEC"));
});
test("SC-g004 detects cycles, missing links, duplicate identifiers and incorrect include paths", () => {
  const other = "specs/canonical/other.md";
  assert.throws(() => buildGraph({ [path]: example, [other]: example }), raises("DUPLICATE_ID"));
  assert.throws(
    () => buildGraph({ [path]: example, [other]: example.replace("demo", "zzzz") }),
    raises("DUPLICATE_ID"),
  );
  assert.throws(
    () => buildGraph({ [path]: example, [other]: library("abcd", ["demo", other]) }),
    raises("INCLUDE_MISMATCH"),
  );
  assert.throws(
    () => buildGraph({ [path]: library("demo", ["miss", other]) }),
    raises("UNKNOWN_SPEC"),
  );
  assert.throws(
    () =>
      buildGraph({
        [path]: library("demo", ["next", other]),
        [other]: library("next", ["demo", path]),
      }),
    raises("CYCLE"),
  );
  assert.throws(
    () => buildGraph({ [path]: example }, { files: new Set() }),
    raises("MISSING_IMPLEMENTATION"),
  );
  assert.throws(
    () =>
      buildGraph(
        { [path]: example.replace("zero.", "[[specs/docs/missing]].") },
        { files: new Set(["src/shipping.mjs"]) },
      ),
    raises("BROKEN_LINK"),
  );
});
test("SC-g005 changes only YAML status and preserves CRLF and Markdown", () => {
  const original = example.replaceAll("\n", "\r\n");
  const edited = withStatus(original, "verified");
  assert.equal(edited.replace("status: verified\r\n", ""), original);
  assert.equal(withStatus(edited, "verified"), edited);
  assert.equal(header(withStatus(edited, "degraded"), path).value.status, "degraded");
  assert.equal(header(edited, path).body, header(original, path).body);
});
test("SC-g006 keeps legacy exceptions opt-in", () => {
  const legacy = example.replace("type: contract", "type: feature\nservice: orders");
  assert.throws(() => parseSpec(path, legacy));
  assert.equal(parseSpec(path, legacy, zaytra.graph).key, "demo");
});

test("SC-g007 the standard grammar accepts local rule and scenario text without English verbs", () => {
  const title = String.fromCodePoint(0x9001, 0x6599);
  const statement = String.fromCodePoint(0x9001, 0x6599, 0x306f, 0x7121, 0x6599, 0x3002);
  const local = example
    .replace("Shipping threshold", title)
    .replace("Free shipping", title)
    .replace("Exact threshold", title)
    .replace(/^Orders .+$/m, statement)
    .replace(/^When .+$/m, statement);
  const doc = parseSpec(path, local);
  assert.equal(doc.rules[0].title, title);
  assert.match(doc.rules[0].text, new RegExp(statement));
  assert.equal(doc.rules[0].scenarios[0].title, title);
});
