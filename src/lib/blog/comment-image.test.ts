import assert from "node:assert/strict";
import test from "node:test";

import { commentImageIssue, sniffCommentImage } from "@/lib/blog/comment-image";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);

test("a comment photo is one image, not a document", () => {
  assert.equal(commentImageIssue({ name: "note.pdf", type: "application/pdf", size: 120 }), "Можно прикрепить фото (JPG, PNG, WEBP, GIF).");
  assert.equal(commentImageIssue({ name: "shot.jpg", type: "image/jpeg", size: 120 }), null);
  assert.equal(sniffCommentImage(JPEG, "shot.jpg", "image/jpeg").ok, true);
  assert.equal(sniffCommentImage(new Uint8Array([0x25, 0x50, 0x44, 0x46]), "note.pdf", "application/pdf").ok, false);
});
