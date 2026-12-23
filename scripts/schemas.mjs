import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { contracts } from "../dist/core/contracts.js";

for (const [name, type] of Object.entries(contracts)) {
  const schema = z.toJSONSchema(type, { target: "draft-2020-12", io: "input", reused: "ref" });
  const contents = JSON.stringify({ ...schema, title: "Light Spec v1 / " + name }, null, 2) + "\n";
  const targets = ["schemas/v1/" + name + ".schema.json"];
  if (name === "frontmatter")
    targets.push("specs/schema/spec.schema.json", "examples/node/specs/schema/spec.schema.json");
  for (const target of targets) {
    const file = new URL("../" + target, import.meta.url);
    if (process.argv.includes("--check")) {
      if (readFileSync(file, "utf8") !== contents)
        throw Error("Schema drift: " + target + ". Run npm run schemas");
    } else writeFileSync(file, contents);
  }
}
