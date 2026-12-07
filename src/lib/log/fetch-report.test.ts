import assert from "node:assert/strict";
import test from "node:test";

import { reportableFetchFailure } from "@/lib/log/fetch-report";

test("a fetch that threw while the page stayed open is a journal row", () => {
  assert.equal(reportableFetchFailure(new TypeError("Failed to fetch"), false), true);
});

test("an aborted request and a page that is leaving are not rows", () => {
  const aborted = new Error("The operation was aborted");
  aborted.name = "AbortError";
  assert.equal(reportableFetchFailure(aborted, false), false);
  assert.equal(reportableFetchFailure(new TypeError("Failed to fetch"), true), false);
});
