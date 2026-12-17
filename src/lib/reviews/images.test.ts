import assert from "node:assert/strict";
import test from "node:test";

import { ATTACHMENT_TOO_BIG, ATTACHMENT_TOO_MANY, MESSAGE_ATTACHMENT_MAX_BYTES } from "@/lib/messages/attachments";
import { REVIEW_IMAGE_TYPE, reviewImageIssue } from "@/lib/reviews/images";

test("a review photo uses the dialog size and count, and refuses a PDF", () => {
  assert.equal(reviewImageIssue({ name: "a.png", type: "image/png", size: 10 }, 0), null);
  assert.equal(reviewImageIssue({ name: "a.png", type: "image/png", size: MESSAGE_ATTACHMENT_MAX_BYTES }, 8), null);
  assert.equal(
    reviewImageIssue({ name: "a.png", type: "image/png", size: MESSAGE_ATTACHMENT_MAX_BYTES + 1 }, 0),
    ATTACHMENT_TOO_BIG,
  );
  assert.equal(reviewImageIssue({ name: "a.png", type: "image/png", size: 10 }, 9), ATTACHMENT_TOO_MANY);
  assert.equal(reviewImageIssue({ name: "a.pdf", type: "application/pdf", size: 10 }, 0), REVIEW_IMAGE_TYPE);
  assert.equal(reviewImageIssue({ name: "a.svg", type: "image/svg+xml", size: 10 }, 0), REVIEW_IMAGE_TYPE);
});
