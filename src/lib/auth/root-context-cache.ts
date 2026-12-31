import type { PublicUser } from "@/lib/auth/schemas";
import { BLOCK_STALE_MS } from "@/lib/block-cache";
import type { MessagingSummary } from "@/lib/messages/schemas";

export type RootRouteContext = {
  user: PublicUser | null;
  messaging: MessagingSummary;
  likeCounts: Record<string, number>;
  favoriteKeys: string[] | null;
};

type CacheEntry = {
  at: number;
  value: RootRouteContext;
};

let cached: CacheEntry | null = null;

/** Client navigations reuse the last root context so the cabinet shell does not wait on session again. */
export function readRootContextCache(now = Date.now()): RootRouteContext | null {
  if (typeof window === "undefined" || !cached) return null;
  if (now - cached.at >= BLOCK_STALE_MS) {
    cached = null;
    return null;
  }
  return cached.value;
}

export function writeRootContextCache(value: RootRouteContext, now = Date.now()) {
  if (typeof window === "undefined") return;
  cached = { at: now, value };
}

export function clearRootContextCache() {
  cached = null;
}

export function rootMatchesInvalid(matches: ReadonlyArray<{ invalid?: boolean }> | undefined) {
  return Boolean(matches?.some((match) => match.invalid));
}
