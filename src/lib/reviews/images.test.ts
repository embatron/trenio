import assert from "node:assert/strict";
import test from "node:test";

import { REVIEW_IMAGE_MAX_BYTES, REVIEW_IMAGE_TOO_BIG, REVIEW_IMAGE_TOO_MANY, REVIEW_IMAGE_TYPE, reviewImageIssue } from "@/lib/reviews/images";

test("a review photo is one of four images, and refuses a PDF", () => {
  assert.equal(reviewImageIssue({ name: "a.png", type: "image/png", size: 10 }, 0), null);
  assert.equal(reviewImageIssue({ name: "a.jpg", type: "image/jpeg", size: 10 }, 3), null);
  assert.equal(reviewImageIssue({ name: "a.webp", type: "image/webp", size: 10 }, 0), null);
  assert.equal(reviewImageIssue({ name: "a.gif", type: "image/gif", size: 10 }, 0), null);
  assert.equal(reviewImageIssue({ name: "a.png", type: "image/png", size: REVIEW_IMAGE_MAX_BYTES }, 3), null);
  assert.equal(
    reviewImageIssue({ name: "a.png", type: "image/png", size: REVIEW_IMAGE_MAX_BYTES + 1 }, 0),
    REVIEW_IMAGE_TOO_BIG,
  );
  assert.equal(reviewImageIssue({ name: "a.png", type: "image/png", size: 10 }, 4), REVIEW_IMAGE_TOO_MANY);
  assert.equal(reviewImageIssue({ name: "a.pdf", type: "application/pdf", size: 10 }, 0), REVIEW_IMAGE_TYPE);
  assert.equal(reviewImageIssue({ name: "a.svg", type: "image/svg+xml", size: 10 }, 0), REVIEW_IMAGE_TYPE);
  assert.equal(reviewImageIssue({ name: "a.heic", type: "image/heic", size: 10 }, 0), REVIEW_IMAGE_TYPE);
});
