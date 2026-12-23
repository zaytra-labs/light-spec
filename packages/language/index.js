// @ts-check
// Adapted from Zaytra 815044c (Apache-2.0). See NOTICE.
// Keep this module dependency-free so CI can check a checkout before installing packages.
import { execFileSync } from "node:child_process";
import { readFileSync, readlinkSync, lstatSync } from "node:fs";
import { extname, join } from "node:path";

const nonLatin = /[^\P{L}\p{Script=Latin}]/u;
const scriptLetter = /[^\P{L}\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u;
const unicodeEscape =
  /\\u\{([a-f\d]{1,6})\}|\\u([dD][89aAbB][a-f\d]{2})\\u([dD][c-fC-F][a-f\d]{2})|\\u([a-f\d]{4})/gi;
const binaryExtensions = new Set([
  ".avif",
  ".eot",
  ".gif",
  ".ico",
  ".jpeg",
  ".jpg",
  ".mp4",
  ".otf",
  ".pdf",
  ".png",
  ".ttf",
  ".wasm",
  ".webm",
  ".webp",
  ".woff",
  ".woff2",
  ".zip",
  ".gz",
  ".tgz",
]);
const exceptions = ".language-allowlist";

/** @param {string} text */
function escapedLetter(text) {
  for (const match of text.matchAll(unicodeEscape)) {
    const code =
      match[2] && match[3]
        ? 0x10000 + (parseInt(match[2], 16) - 0xd800) * 0x400 + parseInt(match[3], 16) - 0xdc00
        : parseInt(match[1] ?? match[4] ?? "", 16);
    if (code <= 0x10ffff && scriptLetter.test(String.fromCodePoint(code))) return match[0];
  }
}

/** @param {string} root @param {string[]} args */
function git(root, args) {
  const bytes = execFileSync("git", args, {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/** @param {Buffer} bytes */
function decode(bytes) {
  const bom = bytes.length >= 2 ? bytes.readUInt16BE() : 0;
  if (bom === 0xfffe) return new TextDecoder("utf-16le", { fatal: true }).decode(bytes);
  if (bom === 0xfeff) return new TextDecoder("utf-16be", { fatal: true }).decode(bytes);
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/** @param {string} content @param {string[]} errors */
function readExceptions(content, errors) {
  /** @type {Map<string,{pattern: RegExp, line: number, used:boolean}>} */
  const entries = new Map();
  for (const [i, raw] of content.split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const at = exceptions + ":" + (i + 1);
    const parsed = /^(\S+)\s+(.+)$/.exec(line);
    if (!parsed?.[1] || !parsed[2]) {
      errors.push(at + ": expected a file path and a line pattern");
      continue;
    }
    const file = parsed[1];
    if (entries.has(file)) {
      errors.push(at + ": " + file + " is listed twice");
      continue;
    }
    try {
      entries.set(file, { pattern: new RegExp(parsed[2], "u"), line: i + 1, used: false });
    } catch {
      errors.push(at + ": invalid pattern");
    }
  }
  return entries;
}

/** @param {string} root @param {string[]} errors */
function checkFiles(root, errors) {
  const files = new Set(git(root, ["ls-files", "-z", "--", "."]).split("\0").filter(Boolean));
  const allowFile = join(root, exceptions);
  let allowText = "";
  if (files.has(exceptions)) {
    if (!lstatSync(allowFile, { throwIfNoEntry: false })?.isFile())
      errors.push(exceptions + ": expected a regular file");
    else allowText = decode(readFileSync(allowFile));
  }
  const allowed = readExceptions(allowText, errors);
  for (const name of files) {
    if (nonLatin.test(name)) errors.push(name + ": non-Latin letter in file path");
    const file = join(root, name);
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (stat?.isSymbolicLink()) {
      if (nonLatin.test(readlinkSync(file)))
        errors.push(name + ": non-Latin letter in symlink target");
      continue;
    }
    if (!stat?.isFile() || binaryExtensions.has(extname(name).toLowerCase())) continue;
    let text;
    try {
      text = decode(readFileSync(file));
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      errors.push(name + ": expected valid UTF-8 or UTF-16 with a byte order mark");
      continue;
    }
    if (text.includes("\0")) {
      errors.push(name + ": unexpected binary content");
      continue;
    }
    const entry = allowed.get(name);
    const escapes = name !== exceptions && !name.startsWith(".yarn/releases/");
    for (const [i, line] of text.split(/\r?\n/).entries()) {
      const match = nonLatin.exec(line)?.[0] ?? (escapes ? escapedLetter(line) : undefined);
      if (!match) continue;
      if (entry?.pattern.test(line)) entry.used = true;
      else errors.push(name + ":" + (i + 1) + ": non-Latin letter '" + match + "'");
    }
  }
  for (const [name, entry] of allowed) {
    const at = exceptions + ":" + entry.line + ": " + name;
    if (!files.has(name)) errors.push(at + " is not a tracked file");
    else if (!entry.used) errors.push(at + " has no matching line with non-Latin letters");
  }
  return files.size;
}

/** @param {string} root @param {string} range @param {string[]} errors */
function checkMessages(root, range, errors) {
  if (!range.trim() || range.startsWith("-") || /\s/.test(range))
    throw Error("Expected a Git range such as origin/main..HEAD");
  const parts = git(root, ["log", "--format=%H%x00%B%x00", "--end-of-options", range, "--"]).split(
    "\0",
  );
  /** @param {string} label @param {string} text */
  const inspect = (label, text) => {
    for (const [i, line] of text.split(/\r?\n/).entries()) {
      const match = nonLatin.exec(line);
      if (match) errors.push(label + ":" + (i + 1) + ": non-Latin letter '" + match[0] + "'");
    }
  };
  let count = 0;
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const sha = parts[i]?.trim();
    if (!sha) continue;
    inspect("commit " + sha.slice(0, 12), parts[i + 1] ?? "");
    count++;
  }
  for (const key of ["PR_TITLE", "PR_BODY"]) inspect(key, process.env[key] ?? "");
  return count;
}

/** @param {string} root @param {string} [range] */
export function checkLanguage(root, range) {
  /** @type {string[]} */
  const violations = [];
  const files = range === undefined;
  const count = files ? checkFiles(root, violations) : checkMessages(root, range, violations);
  const scope = files
    ? count + (count === 1 ? " tracked file" : " tracked files")
    : count + (count === 1 ? " commit" : " commits") + ", PR title and body";
  const passed = violations.length === 0;
  const message = passed
    ? "Language check passed (" + scope + ")."
    : "English only. Language check failed (" + scope + ").\n" + violations.join("\n");
  return { passed, count, violations, message };
}

/** @param {string} text */
export function documentLanguageIssue(text) {
  const match = nonLatin.exec(text);
  if (match) return { line: text.slice(0, match.index).split("\n").length, letter: match[0] };
}
