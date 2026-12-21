import {
  recordClubCardImpressionsFn,
  recordClubContactClickFn,
  recordClubProfileViewFn,
  type ClubContactKind,
} from "@/lib/clubs/pulse";
import { CLUB_PATH_SLUG } from "@/lib/clubs/model";

const seen = new Set<string>();
const queue: string[] = [];
let timer = 0;

function flush() {
  timer = 0;
  const slugs = queue.splice(0, 40);
  if (queue.length > 0) timer = window.setTimeout(flush, 400);
  void recordClubCardImpressionsFn({ data: { slugs } }).catch(() => {});
}

/** Remember that this published club card was painted in the catalog. A favorites list does not call this. */
export function noteClubCardImpression(slug: string) {
  if (typeof window === "undefined") return;
  if (!CLUB_PATH_SLUG.test(slug)) return;
  if (seen.has(slug)) return;
  seen.add(slug);
  queue.push(slug);
  if (!timer) timer = window.setTimeout(flush, 400);
}

export function recordClubProfileView(slug: string) {
  const src = new URLSearchParams(window.location.search).get("src") ?? "";
  void recordClubProfileViewFn({
    data: { slug, referrer: document.referrer.slice(0, 500), src: src.slice(0, 16) },
  }).catch(() => {});
}

export function recordClubContactClick(slug: string, kind: ClubContactKind) {
  void recordClubContactClickFn({ data: { slug, kind } }).catch(() => {});
}
