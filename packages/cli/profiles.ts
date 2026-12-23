import { fail } from "../core/contracts.js";
import { zaytra } from "../adapter-zaytra/index.js";

/** Only built-in adapters are selectable. Configuration never imports project code. */
export function profileFor(name?: string) {
  if (name === undefined || name === "standard") return undefined;
  if (name === zaytra.name) return zaytra;
  fail("PROFILE", "Unknown profile: " + name);
}
