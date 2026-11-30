import assert from "node:assert/strict";
import test from "node:test";

import { publishedEditKeepsLive, readBlogSubmission } from "@/lib/blog/submission";

const POST = "11111111-1111-4111-8111-111111111111";

test("a published article keeps the live page for a save and a new submission", () => {
  assert.equal(publishedEditKeepsLive("published", "save"), true);
  assert.equal(publishedEditKeepsLive("published", "publish"), true);
  assert.equal(publishedEditKeepsLive("published", "unpublish"), false);
  assert.equal(publishedEditKeepsLive("draft", "publish"), false);
  assert.equal(publishedEditKeepsLive("pending", "save"), false);
});

test("a working copy keeps the next title and drops a broken payload", () => {
  assert.equal(readBlogSubmission(null), null);
  assert.equal(readBlogSubmission({ state: "later", body: { version: 1, blocks: [] } }), null);
  const copy = readBlogSubmission(
    {
      state: "pending",
      note: "  ",
      title: "Новый заголовок",
      dek: "Коротко",
      coverPath: "",
      coverFocus: "20 80",
      categorySlug: "boks",
      slug: "novyj-zagolovok",
      body: { version: 1, blocks: [{ type: "paragraph", spans: [{ text: "Текст" }] }] },
      tags: [
        { id: "1", slug: "boks", label: "Бокс", kind: "sport", parentSlug: "" },
        { id: "2", slug: "bad", label: "Нет", kind: "other", parentSlug: "" },
      ],
    },
    POST,
  );
  assert.ok(copy);
  assert.equal(copy?.state, "pending");
  assert.equal(copy?.title, "Новый заголовок");
  assert.equal(copy?.slug, "novyj-zagolovok");
  assert.equal(copy?.tags.length, 1);
  assert.equal(copy?.tags[0]?.label, "Бокс");
});
