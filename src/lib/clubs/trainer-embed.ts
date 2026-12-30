/** Same-origin message from a trainer embed to the club page that framed it. */
export const TRAINER_EMBED_MSG = "trenio-trainer-embed";

const TRAINER_SLUG = /^[a-z0-9._-]{1,30}$/;
const CLUB_SLUG = /^[a-z0-9._-]{1,40}$/;

export type TrainerEmbedTarget =
  | { kind: "stay" }
  | { kind: "hash" }
  | { kind: "external" }
  | { kind: "club"; slug: string; path: string }
  | { kind: "trainer"; slug: string; path: string }
  | { kind: "leave"; path: string };

export type TrainerEmbedMessage =
  | { source: typeof TRAINER_EMBED_MSG; action: "close" }
  | { source: typeof TRAINER_EMBED_MSG; action: "trainer"; slug: string };

/** Classify a link inside the trainer embed. */
export function trainerEmbedTarget(href: string, origin: string): TrainerEmbedTarget {
  const raw = href.trim();
  if (
    !raw ||
    raw.startsWith("javascript:") ||
    raw.startsWith("mailto:") ||
    raw.startsWith("tel:")
  ) {
    return { kind: "external" };
  }
  if (raw.startsWith("#")) return { kind: "hash" };

  let url: URL;
  try {
    url = new URL(raw, origin);
  } catch {
    return { kind: "external" };
  }
  if (url.origin !== origin) return { kind: "external" };

  const path = `${url.pathname}${url.search}${url.hash}`;
  const club = url.pathname.match(/^\/clubs\/([^/]+)\/?$/);
  if (club) {
    const slug = decodeURIComponent(club[1] ?? "");
    if (CLUB_SLUG.test(slug)) return { kind: "club", slug, path };
  }
  const trainer = url.pathname.match(/^\/trainers\/([^/]+)\/?$/);
  if (trainer) {
    const slug = decodeURIComponent(trainer[1] ?? "");
    if (TRAINER_SLUG.test(slug)) {
      return {
        kind: "trainer",
        slug,
        path: `/trainers/${encodeURIComponent(slug)}?embed=1&src=catalog`,
      };
    }
  }
  return { kind: "leave", path };
}

export function isTrainerEmbedMessage(value: unknown): value is TrainerEmbedMessage {
  if (!value || typeof value !== "object") return false;
  const row = value as { source?: unknown; action?: unknown; slug?: unknown };
  if (row.source !== TRAINER_EMBED_MSG) return false;
  if (row.action === "close") return true;
  return row.action === "trainer" && typeof row.slug === "string" && TRAINER_SLUG.test(row.slug);
}

function parentClubSlug(): string | null {
  try {
    const match = window.parent.location.pathname.match(/^\/clubs\/([^/]+)\/?$/);
    const slug = match ? decodeURIComponent(match[1] ?? "") : "";
    return CLUB_SLUG.test(slug) ? slug : null;
  } catch {
    return null;
  }
}

function postEmbed(message: TrainerEmbedMessage) {
  window.parent.postMessage(message, window.location.origin);
}

/** Keep embed navigation on the club page: close, swap trainer, or leave the frame. */
export function handleTrainerEmbedClick(event: MouseEvent) {
  if (typeof window === "undefined" || window.parent === window) return;
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const node = event.target;
  if (!(node instanceof Element)) return;
  const anchor = node.closest("a[href]");
  if (!(anchor instanceof HTMLAnchorElement)) return;
  const target = anchor.getAttribute("target");
  if (target && target !== "_self") return;

  const next = trainerEmbedTarget(anchor.getAttribute("href") ?? "", window.location.origin);
  if (next.kind === "stay" || next.kind === "hash" || next.kind === "external") return;

  event.preventDefault();
  event.stopPropagation();

  if (next.kind === "club") {
    if (parentClubSlug() === next.slug) {
      postEmbed({ source: TRAINER_EMBED_MSG, action: "close" });
      return;
    }
    window.top?.location.assign(next.path);
    return;
  }

  if (next.kind === "trainer") {
    postEmbed({ source: TRAINER_EMBED_MSG, action: "trainer", slug: next.slug });
    if (window.location.pathname !== `/trainers/${next.slug}`) window.location.assign(next.path);
    return;
  }

  window.top?.location.assign(next.path);
}
