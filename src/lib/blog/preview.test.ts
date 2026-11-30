import assert from "node:assert/strict";
import test from "node:test";

import { defaultBlogCover } from "@/lib/blog/featured";
import { blogArticlePath, blogOpensForStaff, blogPreviewNote } from "@/lib/blog/preview";

test("a missing cover is always the same symbol frame", () => {
  assert.equal(
    defaultBlogCover("cf7e5801-9dc3-46ac-b301-59cf44c009e5"),
    "/brand/featured/symbol.svg",
  );
  assert.equal(
    defaultBlogCover("another-post"),
    defaultBlogCover("cf7e5801-9dc3-46ac-b301-59cf44c009e5"),
  );
});

test("a pending article has an address only staff may open", () => {
  assert.equal(blogArticlePath("boks", "dzheb"), "/blog/boks/dzheb");
  assert.equal(blogArticlePath("", "bez-razdela"), "/blog/bez-razdela");
  assert.equal(blogArticlePath("boks", ""), null);
  assert.equal(blogOpensForStaff("pending"), true);
  assert.equal(blogOpensForStaff("rejected"), true);
  assert.equal(blogOpensForStaff("draft"), false);
});

test("a preview says whether the site still shows the previous article", () => {
  assert.match(blogPreviewNote("draft", ""), /только вы/);
  assert.match(blogPreviewNote("published", ""), /на сайте/i);
  assert.match(blogPreviewNote("published", "pending"), /прежняя статья/);
  assert.match(blogPreviewNote("published", "editing"), /прежняя статья/);
  assert.match(blogPreviewNote("pending", ""), /модерации/);
});
