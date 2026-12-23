import test from "node:test";
import assert from "node:assert/strict";

import { shipping } from "../src/shipping.mjs";

test("SC-free shipping is free at the threshold", () => {
  assert.equal(shipping(50), 0);
});
