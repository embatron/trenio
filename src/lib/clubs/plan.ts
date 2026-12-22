/** Inclusive last paid day, `YYYY-MM-DD`, or empty when the club account is on the free plan. */
export type ClubPlan = "base" | "promotion";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Calendar day in Europe/Minsk, `YYYY-MM-DD`. */
export function minskDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Minsk",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** «Продвижение» covers today through `until`. An empty or past day is «Базовый». */
export function clubPromotionActive(until: string | null | undefined, today = minskDate()): boolean {
  return typeof until === "string" && DAY.test(until) && until >= today;
}

export function clubPlanOf(until: string | null | undefined, today = minskDate()): ClubPlan {
  return clubPromotionActive(until, today) ? "promotion" : "base";
}

export function clubPlanLabel(plan: ClubPlan): "Базовый" | "Продвижение" {
  return plan === "promotion" ? "Продвижение" : "Базовый";
}

/** A stored day, written for the cabinet. The clock stays out so the date does not shift. */
export function formatClubPlanDate(iso: string): string {
  if (!DAY.test(iso)) return "";
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}
