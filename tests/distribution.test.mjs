import test from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { symlinkSync, existsSync } from "node:fs";
import {
  init,
  createBundle,
  sync,
  validateManaged,
  projectGraph,
  validate,
  coverage,
} from "../dist/cli/index.js";
import { example } from "../dist/cli/init.js";
import { compose } from "../dist/core/index.js";
import { fixture } from "./fixture.mjs";

function setup(t) {
  const source = fixture(t),
    client = fixture(t);
  init(source.root, { example: true });
  source.put(
    "specs/docs/public.md",
    "---\ndistribution: public\n---\n\nSee [[specs/canonical/shipping]].\n",
  );
  source.put("specs/docs/private.md", "# Private notes\n");
  const bundle = createBundle(source.root, "store");
  const config = { protocol: 1, system: { namespace: "store", bundle: "bundle.json" } };
  client.put("light-spec.yml", JSON.stringify(config));
  client.put("bundle.json", JSON.stringify(bundle));
  client.put(
    "specs/canonical/checkout.md",
    "---\nid: demo\ntitle: Checkout\ntype: library\nincludes:\n  - spec: store:demo\n    ref: '[[specs/system/canonical/shipping]]'\n---\n",
  );
  return { source, client, config, bundle };
}
test("SC-b001 distributes only canonical files, managed rules and public docs, then composes in a client", (t) => {
  const { source, client, config, bundle } = setup(t);
  assert.ok(bundle.files.every((f) => !f.path.includes("private")));
  assert.ok(sync(client.root, config, { dryRun: true }).changes.length > 0);
  assert.equal(existsSync(client.file("specs/system")), false);
  sync(client.root, config);
  assert.deepEqual(sync(client.root, config), { changes: [], remove: [] });
  assert.match(client.get("specs/system/docs/public.md"), /specs\/system\/canonical/);
  assert.equal(validate({ root: client.root }).systemSpecs, 1);
  assert.match(compose(projectGraph({ root: client.root }), "demo"), /store:SC-free/);
  client.put("specs/AGENTS.md", "local");
  sync(client.root, config, { systemOnly: true });
  assert.equal(client.get("specs/AGENTS.md"), "local");
  assert.throws(() => validateManaged(client.root, config), { code: "BUNDLE_DRIFT" });
  assert.throws(() => sync(client.root, config), { code: "SYNC_CONFLICT" });
  source.put("specs/docs/public.md", "---\ndistribution: public\n---\n[[specs/docs/private]]\n");
  assert.throws(() => createBundle(source.root, "store"), { code: "UNPUBLISHED_LINK" });
});
test("SC-b002 rejects modified bundles and out-of-scope paths before writing", (t) => {
  const { client, config, bundle } = setup(t);
  const f = bundle.files[0];
  f.content += "changed";
  client.put("bundle.json", JSON.stringify(bundle));
  assert.throws(() => sync(client.root, config), { code: "INVALID_BUNDLE" });
  f.path = "../unrelated";
  client.put("bundle.json", JSON.stringify(bundle));
  assert.throws(() => sync(client.root, config), { code: "INVALID_DATA" });
  assert.equal(existsSync(client.file("specs/system")), false);
});
test("SC-b003 leaves extra files alone and removes only owned obsolete data", (t) => {
  const { client, config, bundle } = setup(t);
  sync(client.root, config);
  client.put("specs/system/notes.md", "custom");
  bundle.files = bundle.files.filter((f) => f.path !== "specs/docs/public.md");
  client.put("bundle.json", JSON.stringify(bundle));
  assert.throws(() => sync(client.root, config), { code: "SYNC_CONFLICT" });
  assert.equal(client.get("specs/system/notes.md"), "custom");
  const other = setup(t);
  sync(other.client.root, other.config);
  other.client.put("bundle.json", JSON.stringify(bundle));
  assert.deepEqual(sync(other.client.root, other.config).remove, ["specs/system/docs/public.md"]);
});
test("SC-b004 refuses a managed output behind a symlink", (t) => {
  const { client, config, source } = setup(t);
  symlinkSync(source.root, client.file("specs/system"), "dir");
  assert.throws(() => sync(client.root, config), { code: "SYMLINK" });
});
test("SC-t007 accepts a portable catalog and checks a new public operation relative to Git", (t) => {
  const { root, put, start, git } = fixture(t);
  start();
  put("light-spec.yml", "protocol: 1\nsurfaces: api.json\ntests:\n  catalog: catalog.json\n");
  put("specs/canonical/order.md", example.replace("src/shipping.mjs", "src/order.py"));
  put("src/order.py", "def order(): return 42\n");
  const source = "def test_threshold(): assert order() == 42\n";
  put("test.py", source);
  put(
    "catalog.json",
    JSON.stringify({
      version: 1,
      sources: { "test.py": createHash("sha256").update(source).digest("hex") },
      tests: [
        {
          file: "test.py",
          title: "threshold",
          scenarios: ["SC-free"],
          layer: "unit",
          surfaces: [],
          aspects: [],
          ui: [],
          browser: false,
          empty: false,
        },
      ],
    }),
  );
  put("api.json", JSON.stringify({ version: 1, operations: [] }));
  git("add", ".");
  git("commit", "-m", "Base");
  put(
    "api.json",
    JSON.stringify({
      version: 1,
      operations: [
        {
          id: "list",
          kind: "http",
          unitName: "order",
          unitKind: "module",
          sourceFile: "src/order.py",
        },
      ],
    }),
  );
  const { report } = coverage({ root, base: "HEAD", static: true });
  assert.equal(report.totals.linkedScenarios.covered, 1);
  assert.deepEqual(
    report.violations.map((v) => v.code),
    ["NEW_OPERATION_UNSPECIFIED", "NEW_OPERATION_UNTESTED"],
  );
});
