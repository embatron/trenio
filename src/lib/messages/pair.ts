import { rankTargets } from "@/lib/catalog/query-flex";

/** Own message stays editable for this long after it is stored. */
export const MESSAGE_EDIT_MS = 15 * 60 * 1000;

export type PairCandidate = {
  id: string;
  trainerProfileId: string | null;
  messages: number;
  activityAt: number;
  status?: "open" | "closed";
};

/**
 * One pair of accounts keeps a single thread.
 * An open thread wins over a closed one. Then the thread with more messages wins.
 * An empty duplicate is dropped. A thread that already has messages stays.
 */
export function pickPairThread(
  rows: PairCandidate[],
  profileId: string,
): { keepId: string; dropIds: string[] } | null {
  if (rows.length === 0) return null;
  const ranked = [...rows].sort((left, right) => {
    const leftOpen = left.status === "closed" ? 0 : 1;
    const rightOpen = right.status === "closed" ? 0 : 1;
    if (leftOpen !== rightOpen) return rightOpen - leftOpen;
    if (left.messages !== right.messages) return right.messages - left.messages;
    const leftCard = left.trainerProfileId === profileId ? 1 : 0;
    const rightCard = right.trainerProfileId === profileId ? 1 : 0;
    if (leftCard !== rightCard) return rightCard - leftCard;
    return right.activityAt - left.activityAt;
  });
  const keep = ranked[0];
  return {
    keepId: keep.id,
    dropIds: rows.filter((row) => row.id !== keep.id && row.messages === 0).map((row) => row.id),
  };
}

export function messageEditable(createdAt: string, mine: boolean, deleted: boolean, now = Date.now()) {
  if (!mine || deleted) return false;
  const at = new Date(createdAt).getTime();
  if (!Number.isFinite(at) || at > now) return false;
  return now - at <= MESSAGE_EDIT_MS;
}

/** Bound pattern for ILIKE. Null until two characters are typed. */
export function messageSearchPattern(raw: string | undefined) {
  const cleaned = raw?.trim().slice(0, 80) ?? "";
  if (cleaned.length < 2) return null;
  return `%${cleaned.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

/**
 * A typed given name or surname still matches when the person swapped the
 * keyboard layout, mixed Latin and Cyrillic lookalikes, skipped a space,
 * or mistyped one letter.
 */
export function messagePersonMatches(query: string, parts: Array<string | null | undefined>): boolean {
  const cleaned = query.trim();
  if (cleaned.length < 2) return false;
  const label = parts
    .map((part) => part?.replace(/\s+/g, " ").trim() ?? "")
    .filter((part) => part.length > 0)
    .join(" ");
  if (label.length < 2) return false;
  return rankTargets(cleaned, [label], (item) => ({ label: item })).length > 0;
}
