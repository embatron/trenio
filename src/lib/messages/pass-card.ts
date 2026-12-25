import { sanitizeReviewHtml } from "@/lib/catalog/review-html";

/** A club pass carried into a dialog so both people see what is being discussed. */
export type PassCard = {
  price: string;
  /** Previous price. The plaque strikes this value through. */
  oldPrice?: string;
  period: string;
  note: string;
  /** The plaque was marked «Рекомендуем». */
  featured?: boolean;
};

const MARK = "trenio-pass";
const FEATURED_MARK = "trenio-pass featured";

function escapeLine(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function unescapeLine(value: string) {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

/** The description, with a trailing «Было N BYN» lifted out as the old price. */
export function passNoteParts(note: string) {
  const previous = note.match(/Было (\d+) BYN/)?.[1] ?? "";
  const text = note.replace(/\s*Было \d+ BYN\.?/, "").trim();
  return { text, previous };
}

/** The struck price is the stored old price, or the legacy note encoding. */
export function passPriceParts(card: { note: string; oldPrice?: string }) {
  const parsed = passNoteParts(card.note);
  return {
    text: parsed.text,
    previous: (card.oldPrice ?? "").trim() || parsed.previous,
  };
}

function passCardNote(card: PassCard) {
  const { text, previous } = passPriceParts(card);
  if (!previous) return text || card.note;
  return [text, `Было ${previous} BYN`].filter(Boolean).join(" ");
}

export function passCardHtml(card: PassCard) {
  const body = [card.featured ? FEATURED_MARK : MARK, card.price, card.period, passCardNote(card)]
    .map(escapeLine)
    .join("\n");
  return sanitizeReviewHtml(`<pre>${body}</pre>`);
}

export function readPassCard(html: string): PassCard | null {
  const match = /<pre>([\s\S]*?)<\/pre>/i.exec(html);
  if (!match) return null;
  const lines = unescapeLine(match[1]).replace(/\r\n/g, "\n").split("\n");
  const head = lines[0]?.trim() ?? "";
  const featured = head === FEATURED_MARK;
  if (head !== MARK && !featured) return null;
  return {
    price: (lines[1] ?? "").trim().slice(0, 40),
    period: (lines[2] ?? "").trim().slice(0, 40),
    note: lines.slice(3).join("\n").trim().slice(0, 240),
    featured,
  };
}

/** One line for the dialog list and the letter. The marker stays out. */
export function passCardPreview(card: PassCard) {
  const parts = ["Абонемент"];
  if (card.price) parts.push(`${card.price} BYN`);
  if (card.period) parts.push(card.period);
  return parts.join(", ");
}

/** Session key for a pass the client chose and has not sent yet. */
export function passDiscussKey(slug: string) {
  return `trenio-pass:${slug}`;
}

export function readPassDraft(slug: string): PassCard | null {
  if (!slug || typeof sessionStorage === "undefined") return null;
  const raw = sessionStorage.getItem(passDiscussKey(slug));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PassCard>;
    if (!parsed || typeof parsed.note !== "string") return null;
    return {
      price: typeof parsed.price === "string" ? parsed.price : "",
      oldPrice: typeof parsed.oldPrice === "string" ? parsed.oldPrice : "",
      period: typeof parsed.period === "string" ? parsed.period : "",
      note: parsed.note,
      featured: parsed.featured === true,
    };
  } catch {
    return null;
  }
}

export function writePassDraft(slug: string, card: PassCard) {
  if (!slug || typeof sessionStorage === "undefined") return;
  sessionStorage.setItem(passDiscussKey(slug), JSON.stringify(card));
}

export function clearPassDraft(slug: string) {
  if (!slug || typeof sessionStorage === "undefined") return;
  sessionStorage.removeItem(passDiscussKey(slug));
}

/** Put the pass in front of the typed text. A retry that already carries the card stays as it is. */
export function withPassBody(body: string, card: PassCard | null) {
  if (!card || readPassCard(body)) return body;
  return `${passCardHtml(card)}${body}`;
}

/** A group from the schedule, carried into the same dialog. */
export type GroupCard = {
  title: string;
  days: string;
  time: string;
};

const GROUP = "trenio-group";

export function groupCardHtml(card: GroupCard) {
  const body = [GROUP, card.title, card.days, card.time].map(escapeLine).join("\n");
  return sanitizeReviewHtml(`<pre>${body}</pre>`);
}

export function readGroupCard(html: string): GroupCard | null {
  const match = /<pre>([\s\S]*?)<\/pre>/i.exec(html);
  if (!match) return null;
  const lines = unescapeLine(match[1]).replace(/\r\n/g, "\n").split("\n");
  if (lines[0]?.trim() !== GROUP) return null;
  return {
    title: (lines[1] ?? "").trim().slice(0, 80),
    days: (lines[2] ?? "").trim().slice(0, 120),
    time: (lines[3] ?? "").trim().slice(0, 40),
  };
}

export function groupCardPreview(card: GroupCard) {
  const parts = ["Группа"];
  if (card.title) parts.push(card.title);
  if (card.time) parts.push(card.time);
  return parts.join(", ");
}
