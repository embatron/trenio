import { PRESENCE_AWAY_MS, PRESENCE_ONLINE_MS, type PresenceDetail } from "@/lib/messages/presence";

export type TrainerSeen = {
  /** Green while a report is under a minute old. Yellow for the next ten minutes. Muted after that. */
  tone: "online" | "away" | "past";
  /** «онлайн», «отошёл», or «Был(а) в сети» plus the Minsk minute. */
  text: string;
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

/** Staff line for the trainer. A focused tab is not required. Nothing when there is no visit. */
export function trainerSeenMark(input: PresenceDetail, now = Date.now()): TrainerSeen | null {
  if (input.lastSeenAt == null) return null;
  const age = now - input.lastSeenAt;
  if (age <= PRESENCE_ONLINE_MS) return { tone: "online", text: "онлайн" };
  if (age <= PRESENCE_AWAY_MS) return { tone: "away", text: "отошёл" };
  const at = formatSeenAt(new Date(input.lastSeenAt));
  if (!at) return null;
  return { tone: "past", text: `Был(а) в сети ${at}` };
}
