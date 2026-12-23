import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { contracts } from "../dist/core/contracts.js";

const base = "https://raw.githubusercontent.com/zaytra-labs/light-spec/main/";
function emit(path, schema) {
  const file = new URL("../" + path, import.meta.url);
  const contents = JSON.stringify({ $id: base + path, ...schema }, null, 2) + "\n";
  if (process.argv.includes("--check")) {
    if (readFileSync(file, "utf8") !== contents)
      throw Error("Schema drift: " + path + ". Run npm run schemas");
  } else writeFileSync(file, contents);
}
for (const [name, type] of Object.entries(contracts)) {
  const schema = z.toJSONSchema(type, { target: "draft-2020-12", io: "input", reused: "ref" });
  emit("schemas/v1/" + name + ".schema.json", { ...schema, title: "Light Spec v1 / " + name });
}
// Repository editor entry points resolve to one definition. The initializer installs it inline.
for (const prefix of ["", "examples/node/"]) {
  const file = prefix + "specs/schema/spec.schema.json";
  emit(file, {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $ref: "../".repeat(file.split("/").length - 1) + "schemas/v1/frontmatter.schema.json",
  });
}
