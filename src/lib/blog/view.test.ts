import assert from "node:assert/strict";
import test from "node:test";

import { blogViewSkipped } from "./service";

const author = "author-id";
const owner = "owner-id";

test("a guest view of an article is stored", () => {
  assert.equal(blogViewSkipped(null, author, owner), false);
});

test("the author and the profile owner do not count", () => {
  assert.equal(blogViewSkipped({ id: author, roles: ["trainer"] }, author, owner), true);
  assert.equal(blogViewSkipped({ id: owner, roles: ["trainer"] }, author, owner), true);
});

test("staff do not count on any article", () => {
  assert.equal(blogViewSkipped({ id: "admin", roles: ["admin"] }, author, owner), true);
  assert.equal(blogViewSkipped({ id: "root", roles: ["superadmin"] }, author, owner), true);
  assert.equal(blogViewSkipped({ id: author, roles: ["admin", "trainer"] }, author, owner), true);
});

test("another signed-in reader still counts", () => {
  assert.equal(blogViewSkipped({ id: "reader", roles: ["user"] }, author, owner), false);
});
