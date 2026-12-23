import { existsSync } from "node:fs";
import { z } from "zod";
import { fail, parseData, type Operation } from "../core/contracts.js";
import { configuration, projectGraph, inventory, type Options } from "./project.js";
import { write, local } from "./io.js";

const name = z.string().regex(/^[_A-Za-z][_0-9A-Za-z]*$/);
function query(op: Operation) {
  const metadata = parseData(
    z.object({
      rootType: z.enum(["Mutation", "Query", "Subscription"]),
      args: z
        .array(
          z.object({
            name,
            type: z
              .string()
              .regex(/^[A-Za-z_][A-Za-z_0-9]*!?$|^\[+[A-Za-z_][A-Za-z_0-9]*!?(?:\]!?)+$/),
          }),
        )
        .default([]),
      leaf: z.boolean().default(false),
    }),
    op.metadata,
    op.id,
  );
  const field = name.parse(op.name);
  const title = field[0]!.toUpperCase() + field.slice(1);
  const wrap = (s: string[]) => (s.length ? "(" + s.join(", ") + ")" : "");
  const variables = wrap(metadata.args.map((arg) => "$" + arg.name + ": " + arg.type));
  const bindings = wrap(metadata.args.map((arg) => arg.name + ": $" + arg.name));
  return {
    path: "e2e/queries/" + op.unitName + "/" + title + ".gql",
    content:
      metadata.rootType.toLowerCase() +
      " " +
      title +
      variables +
      " {\n  " +
      field +
      bindings +
      (metadata.leaf ? "" : " { __typename }") +
      "\n}\n",
  };
}
export function scaffold(
  ctx: Options,
  target: string,
  options: { withQuery?: boolean; dryRun?: boolean },
) {
  const config = configuration(ctx);
  const graph = projectGraph(ctx, config),
    ops = inventory(ctx, config) ?? [];
  const docs = graph.documents.filter(
    (s) => s.layer === "project" && s.frontmatter.status !== "retired",
  );
  const matching = (op: Operation, ref: string) => op.id === ref || op.aliases?.includes(ref);
  const spec = docs.find((d) => d.key === target);
  const candidates = ops.filter(
    (op) => matching(op, target) || spec?.frontmatter.api?.some((ref) => matching(op, ref)),
  );
  if (candidates.length !== 1) fail("SCAFFOLD_TARGET", "Select a single operation for " + target);
  const op = candidates[0]!;
  if (!op.canonicalTestFile || !/^e2e\/.+\.spec\.[cm]?[jt]sx?$/.test(op.canonicalTestFile))
    fail("SCAFFOLD_PATH", "Provide canonicalTestFile under e2e/");
  const linked = docs.filter((d) => d.frontmatter.api?.some((ref) => matching(op, ref)));
  const titles = linked.flatMap((d) =>
    d.rules.flatMap((r) => r.scenarios.map((s) => s.id + " " + s.title)),
  );
  const content = [
    'import {test} from "@playwright/test";',
    "",
    ...(titles.length ? titles : [op.id]).map(
      (title) =>
        "test.fixme(" +
        JSON.stringify(title) +
        ", {annotation: " +
        JSON.stringify([
          { type: "light-spec:surface", description: op.id },
          { type: "light-spec:aspect", description: "happy-path" },
        ]) +
        "}, async () => {\n  // Exercise the operation, record it, and assert the observable result.\n});\n",
    ),
  ].join("\n");
  const files = [{ path: op.canonicalTestFile, content }];
  if (options.withQuery) files.push(query(op));
  for (const f of files)
    if (existsSync(local(ctx.root, f.path)) && !options.dryRun) fail("EXISTS", f.path);
  if (!options.dryRun) for (const f of files) write(ctx.root, f.path, f.content);
  return { files, operation: op.id };
}
