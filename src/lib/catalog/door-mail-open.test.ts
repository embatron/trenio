import assert from "node:assert/strict";
import test from "node:test";

import { doorMailOpenKind } from "./trainer-magic";

test("a crawler open does not confirm, and a marked letter keeps the next open", () => {
  assert.equal(doorMailOpenKind({ preview: true, holdFirst: true }), "preview");
  assert.equal(doorMailOpenKind({ preview: true, holdFirst: false }), "preview");
  assert.equal(doorMailOpenKind({ preview: false, holdFirst: true }), "spare");
  assert.equal(doorMailOpenKind({ preview: false, holdFirst: false }), "confirm");
});
