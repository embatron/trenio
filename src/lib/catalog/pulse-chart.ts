import { addDays } from "@/lib/catalog/trainer-periods";

/** Two weeks, ending on the newest day, including that day. */
const CHART_DAYS = 14;

export type PulseChartPoint = {
  day: string;
  shows: number;
  opens: number;
  contacts: number;
  messages: number;
};

export type PulseChartSort = "day" | "shows" | "opens" | "contacts" | "messages";

/** The last two weeks. Missing or broken points stay off the chart. */
export function pulseChartSpan(points: PulseChartPoint[] | null | undefined): PulseChartPoint[] {
  if (!points?.length) return [];
  const today = points.at(-1)?.day;
  if (!today || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return [];
  const start = addDays(today, -(CHART_DAYS - 1));
  return points.filter((point) => point.day >= start && point.day <= today);
}

/** Date stays chronological. A count puts the larger day first. */
export function sortPulseChart(points: PulseChartPoint[], sort: PulseChartSort) {
  const rows = [...points];
  if (sort === "day") return rows.sort((a, b) => a.day.localeCompare(b.day));
  return rows.sort((a, b) => b[sort] - a[sort] || a.day.localeCompare(b.day));
}

export function pulseChartDayLabel(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1)));
}
