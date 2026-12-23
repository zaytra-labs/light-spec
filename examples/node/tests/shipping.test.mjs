import test from "node:test";
import assert from "node:assert/strict";

const shipping = (total) => (total >= 50 ? 0 : 5);

test("SC-free shipping is free at the threshold", () => {
  assert.equal(shipping(50), 0);
});
