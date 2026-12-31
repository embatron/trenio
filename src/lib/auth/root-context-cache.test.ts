import assert from "node:assert/strict";
import test from "node:test";

import { BLOCK_STALE_MS } from "@/lib/block-cache";
import { EMPTY_MESSAGING } from "@/lib/messages/schemas";

import {
  clearRootContextCache,
  readRootContextCache,
  rootMatchesInvalid,
  writeRootContextCache,
} from "./root-context-cache";

const sample = {
  user: null,
  messaging: EMPTY_MESSAGING,
  likeCounts: {},
  favoriteKeys: null,
};

test("a fresh root context is reused until the block stale time", () => {
  const previous = globalThis.window;
  // The cache is a browser store. Node tests opt in with a window stub.
  (globalThis as { window?: unknown }).window = {};
  clearRootContextCache();
  writeRootContextCache(sample, 1_000);
  assert.equal(readRootContextCache(1_000), sample);
  assert.equal(readRootContextCache(1_000 + BLOCK_STALE_MS - 1), sample);
  assert.equal(readRootContextCache(1_000 + BLOCK_STALE_MS), null);
  clearRootContextCache();
  if (previous === undefined) delete (globalThis as { window?: unknown }).window;
  else (globalThis as { window?: unknown }).window = previous;
});

test("an invalidated match asks for a fresh root context", () => {
  assert.equal(rootMatchesInvalid([{ invalid: false }]), false);
  assert.equal(rootMatchesInvalid([{ invalid: true }]), true);
  assert.equal(rootMatchesInvalid(undefined), false);
});
