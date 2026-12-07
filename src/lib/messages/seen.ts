import type { PresenceDetail } from "@/lib/messages/presence";

export type TrainerSeen = {
  /** Green while a tab is on screen. Yellow while the trainer has stepped away. */
  state: "онлайн" | "отошёл" | null;
  /** Europe/Minsk, `ДД.ММ.ГГ ЧЧ:ММ`. Empty when the trainer has never been seen. */
  at: string;
};

/** `07.12.26 18:32` in Europe/Minsk. */
export function formatSeenAt(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Minsk",
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  const day = pick("day");
  const month = pick("month");
  const year = pick("year");
  const hour = pick("hour");
  const minute = pick("minute");
  if (!day || !month || !year || hour === "" || !minute) return "";
  return `${day}.${month}.${year} ${hour}:${minute}`;
}

/** Staff line for the trainer. Nothing when there is no visit and the trainer is offline. */
export function trainerSeenMark(input: PresenceDetail): TrainerSeen | null {
  const at = input.lastSeenAt == null ? "" : formatSeenAt(new Date(input.lastSeenAt));
  if (input.presence === "online") return { state: "онлайн", at };
  if (input.presence === "away") return { state: "отошёл", at };
  if (!at) return null;
  return { state: null, at };
}
