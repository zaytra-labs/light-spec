// Adapted from Zaytra 815044c (Apache-2.0). Light Spec supplies its own catalog,
// path policy, annotation namespace and input handling. See NOTICE.
import ts from "typescript";
export interface UiTag {
  file: string;
  line: number;
  scope?: string;
  id: string;
  title: string;
}
// Only inspect documentation attached to source declarations or at the file boundary.
// TypeScript locates the comments so strings, JSX text and examples in tests cannot add requirements.
export function readTags(file: string, text: string, issues: string[]) {
  const declarations: UiTag[] = [];
  let reason: string | undefined;
  if (!text.includes("@e2e")) {
    return { declarations, reason };
  }
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  function visit(node: ts.Node) {
    const header =
      node === source.statements[0] ||
      (!source.statements.length && node === source.endOfFileToken);
    if (
      header ||
      ts.isFunctionDeclaration(node) ||
      ts.isVariableStatement(node) ||
      ts.isClassDeclaration(node) ||
      ts.isMethodDeclaration(node)
    ) {
      for (const range of ts.getLeadingCommentRanges(text, node.pos) ?? []) {
        if (!text.startsWith("/**", range.pos)) {
          continue;
        }
        const lines = text.slice(range.pos + 3, range.end - 2).split(/\r?\n/);
        const first = source.getLineAndCharacterOfPosition(range.pos).line + 1;
        let scope: string | undefined;
        if (!header && ts.isVariableStatement(node)) {
          scope = node.declarationList.declarations[0]?.name.getText(source);
        } else if (
          !header &&
          (ts.isClassDeclaration(node) ||
            ts.isMethodDeclaration(node) ||
            ts.isFunctionDeclaration(node))
        ) {
          scope = node.name?.getText(source);
        }
        for (const [index, raw] of lines.entries()) {
          const tag = raw.replace(/^\s*\*?\s*/, "").trimEnd();
          if (!tag.startsWith("@e2e")) {
            continue;
          }
          const line = first + index;
          const location = file + ":" + line;
          const group = tag.match(/^@e2eScope\s+(.+)$/);
          if (group) {
            scope = group[1];
            continue;
          }
          const ignore = tag.match(/^@e2eIgnore\s+(.+)$/);
          if (ignore && header) {
            reason = ignore[1];
            continue;
          }
          const match = tag.match(/^@e2e\s+(?:(SC-[a-z0-9]{4})|(UI-[a-z0-9]{4})\s+[—-]\s+(.+))$/);
          if (!match) {
            issues.push(location + ": invalid UI tag " + tag);
            continue;
          }
          declarations.push({
            file,
            line,
            scope,
            id: match[1] ?? match[2]!,
            title: match[3] ?? "",
          });
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  ts.forEachChild(source, visit);
  if (reason && declarations.length) {
    issues.push(file + ": @e2eIgnore conflicts with @e2e");
  }
  return { declarations, reason };
}
