import assert from "node:assert/strict";
import test from "node:test";

import type { SessionUser } from "@/auth/service";
import { destinationAfterAuth } from "@/lib/auth/return-path";
import type { UserRole } from "@/lib/auth/types";
import { BLOG_COMMENT_INPUT_CAP, BLOG_COMMENT_MAX, blogTextLength, sanitizeBlogComment } from "@/lib/blog/document";
import { reportBlogComment } from "@/lib/blog/service";
import { REPORT_COMMENT_MAX_LENGTH } from "@/lib/messages/schemas";

const user: UserRole[] = ["user"];
const trainer: UserRole[] = ["trainer"];

test("a comment of 2000 graphemes stays and the next grapheme is refused", () => {
  const ok = "я".repeat(BLOG_COMMENT_MAX);
  assert.equal(sanitizeBlogComment(ok), ok);
  assert.equal(sanitizeBlogComment(`${ok}я`), "");
});

test("thirty billion characters are refused before the text is read", () => {
  assert.ok(BLOG_COMMENT_INPUT_CAP < 30_000_000_000);
  assert.equal(sanitizeBlogComment("я".repeat(BLOG_COMMENT_INPUT_CAP + 1)), "");
  assert.equal(sanitizeBlogComment("я".repeat(100_000)), "");
});

test("php and javascript stay plain text", () => {
  const php = "<?php echo shell_exec('id'); ?> смотри";
  const js = "<script>alert(document.cookie)</script>";
  const handler = "<img src=x onerror=alert(1)>";
  assert.equal(sanitizeBlogComment(php), php);
  assert.equal(sanitizeBlogComment(js), js);
  assert.equal(sanitizeBlogComment(handler), handler);
  assert.equal(sanitizeBlogComment("javascript:alert(1)"), "javascript:alert(1)");
  assert.equal(sanitizeBlogComment("<?php").startsWith("<?php"), true);
});

test("a blank comment and format characters are empty", () => {
  assert.equal(sanitizeBlogComment(""), "");
  assert.equal(sanitizeBlogComment("   \n\n  "), "");
  assert.equal(sanitizeBlogComment(" \u200b\u200b "), "");
});

test("login returns a client and a trainer to the comment form and the review form", () => {
  const article = "/blog/boks/dzheb-kotoryj-ne-lomaet-kist#blog-comments";
  const review = "/trainers/ar.boxing.by#reviews";
  assert.equal(destinationAfterAuth(user, article), article);
  assert.equal(destinationAfterAuth(trainer, article), article);
  assert.equal(destinationAfterAuth(user, review), review);
  assert.equal(destinationAfterAuth(trainer, review), review);
});

test("a comment report stops before a database write when the note is empty, too long, or has no reason", async () => {
  assert.equal(blogTextLength("я".repeat(BLOG_COMMENT_MAX)), BLOG_COMMENT_MAX);
  const actor = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "reader@example.com",
    firstName: "Анна",
    lastName: "",
    avatarPath: "",
    roles: user,
  } as SessionUser;
  const commentId = "22222222-2222-4222-8222-222222222222";
  await assert.rejects(
    () => reportBlogComment(actor, commentId, "spam", "   "),
    /Напишите комментарий/,
  );
  await assert.rejects(
    () => reportBlogComment(actor, commentId, "spam", "я".repeat(REPORT_COMMENT_MAX_LENGTH + 1)),
    /1000/,
  );
  await assert.rejects(
    () => reportBlogComment(actor, commentId, "nope", "Это не комментарий к статье."),
    /причину/,
  );
});
