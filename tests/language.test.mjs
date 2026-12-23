import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { symlinkSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { checkLanguage, init, validate } from "../dist/cli/index.js";
import { fixture } from "./fixture.mjs";

const cyrillic = String.fromCodePoint(0x0416);
const greek = String.fromCodePoint(0x03a9);
const han = String.fromCodePoint(0x6f22);
const escape = (digits) => "\\u" + digits;
function script(root, args = [], env = {}) {
  return spawnSync(process.execPath, [resolve("scripts/check-language.mjs"), ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, PR_TITLE: "", PR_BODY: "", ...env },
  });
}

test("SC-l001 checks Git paths, symlink targets, UTF encodings and binary extensions", (t) => {
  const { root, put, file, git, start } = fixture(t);
  start();
  put("notes.md", "Good\n" + cyrillic + "\n");
  put(han + ".txt", "OK");
  symlinkSync("destination-" + greek, file("link"));
  put("raw.txt", Buffer.from([0xca, 0xe8, 0xe5, 0xe2]));
  put("binary.dat", Buffer.from([0x00, 0x01]));
  for (const ext of ["PNG", "avif", "MP4", "wasm", "webm"])
    put("asset." + ext, Buffer.from([0, 255]));
  const bom = Buffer.from([255, 254]);
  const utf16 = (text) => Buffer.concat([bom, Buffer.from(text, "utf16le")]);
  put("little.txt", utf16(greek));
  put("big.txt", utf16(han).swap16());
  put("allowed.txt", utf16("Résumé — 123"));
  git("add", ".");
  put("untracked.md", greek);
  const { passed, violations } = checkLanguage(root);
  assert.equal(passed, false);
  assert.equal(violations.length, 7, violations.join("\n"));
  for (const prefix of [
    "notes.md:2:",
    han + ".txt:",
    "link:",
    "little.txt:1:",
    "big.txt:1:",
    "raw.txt:",
    "binary.dat:",
  ])
    assert.ok(
      violations.some((v) => v.startsWith(prefix)),
      prefix,
    );
  assert.equal(script(root).status, 1);
});

test("SC-l002 detects escaped script letters and accepts punctuation and Latin data", (t) => {
  const { root, put, git, start } = fixture(t);
  start();
  put(
    "escaped.js",
    [
      escape("00e9"),
      escape("2014"),
      escape("0416"),
      escape("{6f22}"),
      escape("d801") + escape("dc00"),
      escape("{110000}"),
    ].join("\n"),
  );
  put(".yarn/releases/tool.cjs", escape("0416"));
  git("add", ".");
  const { violations } = checkLanguage(root);
  assert.deepEqual(
    violations.map((v) => v.split(":")[1]),
    ["3", "4", "5"],
  );
});

test("SC-l003 narrows exceptions to one tracked file and validates every allowlist entry", (t) => {
  const { root, put, git, start } = fixture(t);
  start();
  put("data.txt", "native=" + cyrillic);
  const allowed = "data.txt ^native=" + escape("0416") + "$";
  const list = ".language-allowlist";
  put(list, "# Native name\n" + allowed);
  git("add", ".");
  assert.equal(checkLanguage(root).passed, true);
  put("data.txt", "native=" + cyrillic + "\nrejected=" + cyrillic);
  assert.match(checkLanguage(root).violations[0], /^data.txt:2:/);
  put("data.txt", "native=" + cyrillic);
  for (const [source, reason] of [
    ["other.txt ^native=", /not a tracked file/],
    [allowed + "\n" + allowed, /listed twice/],
    ["data.txt [", /invalid pattern/],
    ["data.txt ^label=", /no matching line/],
    ["data.txt", /expected a file path/],
  ]) {
    put(list, source);
    assert.ok(
      checkLanguage(root).violations.some((v) => reason.test(v)),
      source,
    );
  }
});

test("SC-l004 limits message checks to the range and includes both pull request fields", (t) => {
  const { root, put, git, start } = fixture(t);
  start();
  put(".language-allowlist", "notes.md .+");
  put("notes.md", cyrillic);
  git("add", ".");
  git("commit", "-m", "Old " + greek);
  const base = git("rev-parse", "HEAD");
  git("commit", "--allow-empty", "-m", "Valid");
  const args = ["--messages", base + "..HEAD"];
  assert.equal(
    script(root, args, { PR_TITLE: "New pull request", PR_BODY: "A description." }).status,
    0,
  );
  git("commit", "--allow-empty", "-m", "Title", "-m", cyrillic);
  const invalid = git("rev-parse", "HEAD").slice(0, 12);
  git("commit", "--allow-empty", "-m", "Last");
  const result = script(root, args, { PR_TITLE: greek, PR_BODY: "First line\n" + han });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, new RegExp("commit " + invalid + ":3:"));
  assert.match(result.stderr, /PR_TITLE:1:/);
  assert.match(result.stderr, /PR_BODY:2:/);
  assert.doesNotMatch(result.stderr, new RegExp(base.slice(0, 12)));
  for (const flags of [["--messages"], ["--messages", "--all"], ["bogus"]])
    assert.equal(script(root, flags).status, 2);
});

test("SC-l005 validates local specification prose under the selected English policy", (t) => {
  const { root, put, get } = fixture(t);
  init(root, { example: true });
  put("specs/system/docs/foreign.md", han);
  put("specs/docs/context.md", "Heading\n" + greek);
  assert.equal(validate({ root }).specs, 1);
  put("light-spec.yml", "protocol: 1\nspecLanguage: en\n");
  for (const options of [{}, { profile: "zaytra-compat" }])
    assert.throws(
      () => validate({ root, structureOnly: true, ...options }),
      (e) => e.code === "SPEC_LANGUAGE" && e.message.includes("context.md:2:"),
    );
  put("specs/docs/context.md", "Heading");
  assert.equal(validate({ root }).specs, 1);
  const doc = "specs/canonical/shipping.md";
  put(doc, get(doc) + cyrillic);
  assert.throws(() => validate({ root }), { code: "SPEC_LANGUAGE" });
});

test("SC-x007 the published CLI and repository script check the same Git project", (t) => {
  const { root, put, git, start } = fixture(t);
  start();
  put("text.md", "Valid");
  git("add", ".");
  const cli = () =>
    spawnSync(
      process.execPath,
      ["dist/cli/main.js", "--root", root, "lint", "language", "--json"],
      { encoding: "utf8" },
    );
  assert.equal(cli().status, 0);
  assert.equal(script(root).status, 0);
  put("text.md", han);
  const result = cli();
  assert.equal(result.status, 1);
  assert.deepEqual(JSON.parse(result.stdout), checkLanguage(root));
  assert.equal(script(root).status, 1);
});
