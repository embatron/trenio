import assert from "node:assert/strict";
import test from "node:test";

import { generalCatalogIncludes } from "./club-trainer-listing";

test("an independent trainer stays on the general catalog either way", () => {
  assert.equal(generalCatalogIncludes("self", false), true);
  assert.equal(generalCatalogIncludes("admin_created", false), true);
  assert.equal(generalCatalogIncludes("import", true), true);
});

test("a club-created trainer enters the general catalog only while the account is paid", () => {
  assert.equal(generalCatalogIncludes("branch_created", false), false);
  assert.equal(generalCatalogIncludes("branch_created", true), true);
});
