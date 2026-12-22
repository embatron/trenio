export const CLUB_TRAINER_HOLD_MONTHS = 6;

export function clubTrainerHoldUntil(from: Date): Date {
  const until = new Date(from.getTime());
  const day = until.getUTCDate();
  until.setUTCDate(1);
  until.setUTCMonth(until.getUTCMonth() + CLUB_TRAINER_HOLD_MONTHS);
  const last = new Date(Date.UTC(until.getUTCFullYear(), until.getUTCMonth() + 1, 0)).getUTCDate();
  until.setUTCDate(Math.min(day, last));
  return until;
}

export function clubTrainerHoldOpen(deletedAt: Date | string | null | undefined, now = new Date()): boolean {
  if (!deletedAt) return false;
  const start = deletedAt instanceof Date ? deletedAt : new Date(deletedAt);
  if (Number.isNaN(start.getTime())) return false;
  return clubTrainerHoldUntil(start).getTime() > now.getTime();
}

export function clubTrainerHoldExpired(deletedAt: Date | string | null | undefined, now = new Date()): boolean {
  if (!deletedAt) return false;
  return !clubTrainerHoldOpen(deletedAt, now);
}
