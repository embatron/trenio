import type { ClubRecord } from "@/lib/clubs/model";

/** A public schedule row. An empty start means that day is off. */
export type ScheduleRow = { title: string; starts: Array<string | null>; trainerSlug?: string };

export const SHORT_DAY = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"] as const;

const WEEK = [
  ["пн", "Понедельник"],
  ["вт", "Вторник"],
  ["ср", "Среда"],
  ["чт", "Четверг"],
  ["пт", "Пятница"],
  ["сб", "Суббота"],
  ["вс", "Воскресенье"],
] as const;

function dayIndex(token: string) {
  const key = token.trim().toLocaleLowerCase("ru").replace(/\./g, "");
  return WEEK.findIndex(([id]) => id === key);
}

function daysIn(part: string) {
  const text = part.trim().toLocaleLowerCase("ru");
  if (/ежедневно|каждый день/.test(text)) return WEEK.map((_, index) => index);
  const range = text.split(/[–—-]/).map((item) => item.trim()).filter(Boolean);
  if (range.length === 2) {
    const start = dayIndex(range[0]);
    const end = dayIndex(range[1]);
    if (start >= 0 && end >= 0) {
      const indexes: number[] = [];
      let cursor = start;
      while (indexes.length < 7) {
        indexes.push(cursor);
        if (cursor === end) break;
        cursor = (cursor + 1) % 7;
      }
      return indexes;
    }
  }
  return text
    .split(/[,/]/)
    .map((piece) => dayIndex(piece))
    .filter((index) => index >= 0);
}

function clockMinutes(clock: string) {
  const [hour, minute] = clock.split(":").map(Number);
  return hour * 60 + minute;
}

function openWindows(hours: string) {
  const byDay = new Map<number, { start: number; end: number }>();
  for (const line of hours.split(/\n+/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const timeMatch = trimmed.match(/(\d{1,2}:\d{2})\s*[–—-]\s*(\d{1,2}:\d{2})/);
    if (!timeMatch || timeMatch.index == null) continue;
    const start = clockMinutes(timeMatch[1]);
    const end = clockMinutes(timeMatch[2]);
    const days = daysIn(trimmed.slice(0, timeMatch.index).replace(/[,，]\s*$/, ""));
    for (const day of days) byDay.set(day, { start, end });
  }
  return byDay;
}

function placeSlot(
  windows: Map<number, { start: number; end: number }>,
  days: number[],
  start: string,
  end: string,
) {
  const from = clockMinutes(start);
  const to = clockMinutes(end);
  return days.filter((day) => {
    const window = windows.get(day);
    return window != null && window.start <= from && window.end >= to;
  });
}

function blankStarts(): Array<string | null> {
  return [null, null, null, null, null, null, null];
}

function uniformSlots(days: number[], time: string) {
  const [start, end] = time.split("–") as [string, string];
  return days.map((day) => ({ day, start, end }));
}

function clockLabel(minutes: number) {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${hour}:${minute.toString().padStart(2, "0")}`;
}

function openHallRows(hours: string): ScheduleRow[] {
  const windows = openWindows(hours);
  const grouped = new Map<string, number[]>();
  for (const [day, window] of windows) {
    const start = clockLabel(window.start);
    grouped.set(start, [...(grouped.get(start) ?? []), day]);
  }
  return [...grouped].map(([start, days]) => {
    const starts = blankStarts();
    for (const day of days) starts[day] = start;
    return { title: "Свободный зал", starts };
  });
}

/** The schedule the public page shows until the club stores its own groups. */
export function clubProgram(club: Pick<ClubRecord, "sports" | "audiences" | "hours" | "formats">): ScheduleRow[] {
  const windows = openWindows(club.hours);
  const label = (slug: string) => club.sports.find((sport) => sport.slug === slug)?.label;
  const ofp = label("ofp");
  const boxing = label("boks") ?? club.sports[0]?.label;
  const kick = label("kikboksing") ?? club.sports[1]?.label ?? boxing;
  const thai = label("tajskij-boks") ?? club.sports[2]?.label ?? kick;
  const rows: ScheduleRow[] = [];
  const add = (items: { title?: string; slots: Array<{ day: number; start: string; end: string }> }[]) => {
    for (const row of items) {
      if (!row.title) continue;
      const starts = blankStarts();
      for (const slot of row.slots) {
        if (placeSlot(windows, [slot.day], slot.start, slot.end).length === 1) starts[slot.day] = slot.start;
      }
      if (starts.some(Boolean)) rows.push({ title: row.title, starts });
    }
  };
  if (club.formats.includes("group") && boxing) {
    add([{ title: ofp ?? boxing, slots: uniformSlots([0, 1, 2, 3, 4], "8:00–9:00") }]);
    if (club.audiences.includes("kid")) {
      add([
        { title: boxing, slots: uniformSlots([0, 2, 4], "16:00–17:00") },
        { title: kick, slots: uniformSlots([1, 3], "16:00–17:00") },
      ]);
    }
    if (club.audiences.includes("teen")) {
      add([
        { title: thai, slots: uniformSlots([0, 2, 4], "17:15–18:30") },
        { title: boxing, slots: uniformSlots([1, 3], "17:15–18:30") },
      ]);
    }
    if (club.audiences.includes("adult") || club.audiences.length === 0) {
      add([
        { title: boxing, slots: uniformSlots([0, 2, 4], "19:00–20:30") },
        {
          title: kick,
          slots: [
            { day: 1, start: "19:00", end: "20:30" },
            { day: 3, start: "19:00", end: "20:30" },
            { day: 5, start: "18:00", end: "20:30" },
          ],
        },
        { title: thai, slots: uniformSlots([0, 2], "20:30–22:00") },
      ]);
    }
    add([
      { title: ofp ?? kick, slots: uniformSlots([5], "10:00–11:30") },
      { title: boxing, slots: uniformSlots([6], "11:00–12:30") },
    ]);
  }
  rows.push(...openHallRows(club.hours));
  return rows;
}

export type ScheduleCoach = { name: string; photo: string; slug: string };

function sameDirection(title: string, label: string) {
  return title.trim().toLocaleLowerCase("ru") === label.trim().toLocaleLowerCase("ru");
}

/** The trainer who leads this direction. Several matches take turns down the list. */
export function withCoaches<
  T extends { name: string; photo: string; slug?: string; sports?: Array<{ label: string }> },
>(rows: ScheduleRow[], trainers: T[]) {
  const turn = new Map<string, number>();
  return rows.map((row) => {
    const assigned = row.trainerSlug
      ? trainers.find((trainer) => trainer.slug === row.trainerSlug)
      : undefined;
    if (assigned) return { ...row, coach: { name: assigned.name, photo: assigned.photo, slug: assigned.slug ?? "" } };
    const matches = trainers.filter((trainer) =>
      (trainer.sports ?? []).some((sport) => sameDirection(row.title, sport.label)),
    );
    if (matches.length === 0) return { ...row, coach: null as ScheduleCoach | null };
    const index = turn.get(row.title) ?? 0;
    turn.set(row.title, index + 1);
    const trainer = matches[index % matches.length];
    return { ...row, coach: { name: trainer.name, photo: trainer.photo, slug: trainer.slug ?? "" } };
  });
}
