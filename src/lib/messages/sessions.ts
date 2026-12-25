/** Training-slot offers inside a direct thread. Pure rules, no database. */

/** One dated request carries one time. */
export const SESSION_MAX_SLOTS = 1;
export const SESSION_STEP_MIN = 15;
/** 07:00 Europe/Minsk. */
export const SESSION_DAY_START_MIN = 7 * 60;
/** 21:30 Europe/Minsk. */
export const SESSION_DAY_END_MIN = 21 * 60 + 30;

const MINSK = "Europe/Minsk";
const WEEKDAYS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const MONTHS = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];
const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const MONTHS_NAME = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
];

export function sessionMonth(month: number): { short: string; name: string } {
  return { short: MONTHS_SHORT[month - 1] ?? "", name: MONTHS_NAME[month - 1] ?? "" };
}

/** Last bookable Minsk day: the final day of the month after today's. */
export function sessionWindowEnd(now = Date.now()): MinskParts | null {
  const today = minskParts(new Date(now));
  if (!today) return null;
  return minskParts(new Date(Date.UTC(today.year, today.month + 1, 0, 12, 0, 0)));
}

export type SessionSide = "client" | "trainer";
/** The card that owns the trainer side of a request. A club owner is still `trainer` in `awaiting`. */
export type SessionParty = "trainer" | "club";
export type SessionStatus = "open" | "confirmed" | "declined" | "cancelled";

/** One time on the card. A struck line can keep the replacement nested under it. */
export type OfferLine = {
  start: string;
  struck: boolean;
  /** The side that may confirm or decline this live time. */
  for: SessionSide | null;
  nest: boolean;
};

export type SessionState = {
  status: SessionStatus;
  awaiting: SessionSide | null;
  slots: string[];
  chosen: string | null;
  lines: OfferLine[];
  /** Monday-first clocks of a schedule booking. Empty for a dated offer. */
  weekStarts: (string | null)[] | null;
};

export const WEEK_SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"] as const;

export type SessionLine = {
  start: string;
  label: string;
  struck: boolean;
  yours: boolean;
  nest: boolean;
  /** This live time is more than 60 seconds in the past. */
  past: boolean;
};

export type SessionCardDto = {
  id: string;
  status: SessionStatus;
  awaiting: SessionSide | null;
  slots: { start: string; label: string }[];
  chosen: string | null;
  chosenLabel: string | null;
  /** This viewer still has a time to answer. */
  yours: boolean;
  waitLabel: string;
  /** The sentence above the times in the dialog. */
  headline: string;
  lines: SessionLine[];
  /** Schedule marks, Monday first. Empty for a dated offer. */
  week: { day: string; time: string | null }[] | null;
  /** The client's group message. Empty for a dated offer. */
  note: string;
  /** Decline window: who will see the struck time or the declined schedule. */
  declineNote: string;
};

type Ok<T> = { ok: true; value: T };
type Fail = { ok: false; message: string };

export type MinskParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

export function minskParts(value: Date): MinskParts | null {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: MINSK,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  const year = Number(pick("year"));
  const month = Number(pick("month"));
  const day = Number(pick("day"));
  const hour = Number(pick("hour"));
  const minute = Number(pick("minute"));
  if (!year || !month || !day || Number.isNaN(hour) || Number.isNaN(minute)) return null;
  return { year, month, day, hour, minute };
}

/** A Minsk wall-clock time as UTC. Belarus stays at UTC+3. */
export function minskInstant(year: number, month: number, day: number, hour: number, minute: number): Date {
  return new Date(Date.UTC(year, month - 1, day, hour - 3, minute, 0, 0));
}

function dayKey(parts: MinskParts) {
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

export function formatSlotLabel(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const parts = minskParts(at);
  if (!parts) return "";
  const month = MONTHS[parts.month - 1] ?? "";
  const weekday = WEEKDAYS[minskInstant(parts.year, parts.month, parts.day, 12, 0).getUTCDay()] ?? "";
  const hour = String(parts.hour).padStart(2, "0");
  const minute = String(parts.minute).padStart(2, "0");
  return `${parts.day} ${month}, ${weekday}, ${hour}:${minute}`;
}

export function sessionParagraph(intro: string, slots: readonly string[]): string {
  const text = `${intro}: ${slots.map((slot) => formatSlotLabel(slot)).filter(Boolean).join("; ")}`;
  const safe = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<p>${safe}</p>`;
}

export function weekConfirmLines(starts: readonly (string | null | undefined)[]): string[] {
  return WEEK_SHORT.flatMap((day, index) => {
    const time = starts[index]?.trim();
    return time ? [`${day} ${time}`] : [];
  });
}

export function formatWeekLabel(starts: readonly (string | null | undefined)[]): string {
  return weekConfirmLines(starts).join(", ");
}

function plainBookName(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

/** Default text of the group form. The club follows the group, then each day is a bullet. */
export function groupBookDraft(
  groupName: string,
  clubName: string,
  starts: readonly (string | null | undefined)[],
) {
  const group = plainBookName(groupName) || "группу";
  const club = plainBookName(clubName);
  const days = weekConfirmLines(starts).map((line) => `• ${line}`);
  const where = club ? ` в клубе ${club}` : "";
  const when = days.length ? ` с таким расписанием:\n${days.join("\n")}` : "";
  return `Здравствуйте,\nхочу записаться на группу «${group}»${where}${when}`;
}

export const SESSION_CONFIRM_GROUP = "Подтверждаем запись на групповую тренировку";
export const SESSION_CONFIRM_PERSONAL = "Подтверждаем запись на персональную тренировку";

function escapeSessionText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Confirmation message: the kind of training, then each day and time as a list item. */
export function sessionConfirmHtml(kind: "group" | "personal", lines: readonly string[]): string {
  const intro = kind === "group" ? SESSION_CONFIRM_GROUP : SESSION_CONFIRM_PERSONAL;
  const items = lines.map((line) => line.trim()).filter(Boolean);
  const list = items.length
    ? `<ul>${items.map((line) => `<li>${escapeSessionText(line)}</li>`).join("")}</ul>`
    : "";
  return `<p>${escapeSessionText(intro)}</p>${list}`;
}

export function sessionWeekParagraph(intro: string, starts: readonly (string | null | undefined)[]): string {
  const text = `${intro}: ${formatWeekLabel(starts)}`;
  const safe = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<p>${safe}</p>`;
}

/** Seven Monday-first clocks. An empty day stays empty. At least one day must be on. */
export function normalizeWeekStarts(raw: readonly (string | null | undefined)[]): Ok<(string | null)[]> | Fail {
  if (raw.length !== 7) return { ok: false, message: "В расписании должно быть семь дней." };
  const starts = raw.map((item) => {
    const clock = weeklyClock(item);
    if (!item || !String(item).trim()) return null;
    if (!clock) return "";
    return `${clock.hour}:${String(clock.minute).padStart(2, "0")}`;
  });
  if (starts.some((item) => item === "")) return { ok: false, message: "Некорректное время в расписании." };
  if (!starts.some((item) => item)) return { ok: false, message: "В расписании нет времени." };
  return { ok: true, value: starts };
}

export function readWeekStarts(value: unknown): (string | null)[] | null {
  if (!Array.isArray(value) || value.length !== 7) return null;
  const parsed = normalizeWeekStarts(value.map((item) => (typeof item === "string" ? item : null)));
  return parsed.ok ? parsed.value : null;
}

/** Milliseconds until 09:00 Europe/Minsk on the next calendar day. */
export function nextDayNoticeDelayMs(now = Date.now()): number {
  const parts = minskParts(new Date(now));
  if (!parts) return 24 * 60 * 60_000;
  const target = Date.UTC(parts.year, parts.month - 1, parts.day + 1, 6, 0, 0, 0);
  return Math.max(60_000, target - now);
}

export function normalizeSlots(raw: readonly string[], now = Date.now()): Ok<string[]> | Fail {
  if (raw.length < 1) return { ok: false, message: "Выберите хотя бы одно время." };
  if (raw.length > SESSION_MAX_SLOTS) return { ok: false, message: "Можно выбрать только одно время." };
  const today = minskParts(new Date(now));
  const end = sessionWindowEnd(now);
  if (!today || !end) return { ok: false, message: "Не удалось прочитать дату." };
  const todayKey = dayKey(today);
  const lastKey = dayKey(end);
  const seen = new Set<string>();
  const slots: string[] = [];
  for (const item of raw) {
    const at = new Date(item);
    if (Number.isNaN(at.getTime())) return { ok: false, message: "Некорректное время." };
    const parts = minskParts(at);
    if (!parts) return { ok: false, message: "Некорректное время." };
    const rebuilt = minskInstant(parts.year, parts.month, parts.day, parts.hour, parts.minute);
    if (rebuilt.getTime() !== at.getTime()) return { ok: false, message: `Выберите время с шагом ${SESSION_STEP_MIN} минут.` };
    if (parts.minute % SESSION_STEP_MIN !== 0) return { ok: false, message: `Выберите время с шагом ${SESSION_STEP_MIN} минут.` };
    const minuteOfDay = parts.hour * 60 + parts.minute;
    if (minuteOfDay < SESSION_DAY_START_MIN || minuteOfDay > SESSION_DAY_END_MIN) {
      return { ok: false, message: "Время тренировки — с 07:00 до 21:30." };
    }
    const key = dayKey(parts);
    if (key < todayKey || key > lastKey) return { ok: false, message: "Можно выбрать день только в этом или следующем месяце." };
    if (at.getTime() < now - 60_000) return { ok: false, message: "Это время уже прошло." };
    const iso = at.toISOString();
    if (seen.has(iso)) continue;
    seen.add(iso);
    slots.push(iso);
  }
  if (slots.length === 0) return { ok: false, message: "Выберите хотя бы одно время." };
  slots.sort();
  return { ok: true, value: slots };
}

function liveStarts(lines: readonly OfferLine[]): string[] {
  return lines.filter((line) => !line.struck).map((line) => line.start);
}

function awaitingOf(lines: readonly OfferLine[]): SessionSide | null {
  const sides = new Set(lines.filter((line) => !line.struck && line.for).map((line) => line.for));
  if (sides.size !== 1) return null;
  return [...sides][0] ?? null;
}

function pack(lines: OfferLine[], status: SessionStatus, chosen: string | null, fallback: string[]): SessionState {
  const live = liveStarts(lines);
  return {
    status,
    awaiting: status === "open" ? awaitingOf(lines) : null,
    slots: live.length > 0 ? live : fallback,
    chosen,
    lines,
    weekStarts: null,
  };
}

export function linesFromSlots(slots: readonly string[], awaiting: SessionSide | null): OfferLine[] {
  return slots.map((start) => ({ start, struck: false, for: awaiting, nest: false }));
}

/** Stored lines win when their live times are still the slot list. A direct slot edit rebuilds them. */
export function readOfferLines(value: unknown, slots: readonly string[], awaiting: SessionSide | null): OfferLine[] {
  if (!Array.isArray(value) || value.length === 0) return linesFromSlots(slots, awaiting);
  const lines: OfferLine[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const start = "start" in item && typeof item.start === "string" ? item.start : "";
    if (!start) continue;
    const side = "for" in item && (item.for === "client" || item.for === "trainer") ? item.for : null;
    lines.push({
      start,
      struck: "struck" in item && item.struck === true,
      for: side,
      nest: "nest" in item && item.nest === true,
    });
  }
  if (lines.length === 0) return linesFromSlots(slots, awaiting);
  const live = liveStarts(lines);
  const aligned = live.length === slots.length && live.every((start, index) => start === slots[index]);
  return aligned ? lines : linesFromSlots(slots, awaiting);
}

export function openSession(by: SessionSide, slots: readonly string[]): SessionState {
  const awaiting = by === "client" ? "trainer" : "client";
  return {
    status: "open",
    awaiting,
    slots: [...slots],
    chosen: null,
    lines: linesFromSlots(slots, awaiting),
    weekStarts: null,
  };
}

export function openWeekSession(by: SessionSide, weekStarts: readonly (string | null)[]): SessionState {
  const awaiting = by === "client" ? "trainer" : "client";
  return {
    status: "open",
    awaiting,
    slots: [],
    chosen: null,
    lines: [],
    weekStarts: [...weekStarts],
  };
}

export function answerSession(
  state: SessionState,
  actor: SessionSide,
  action: "confirm" | "decline" | "counter" | "cancel",
  slot: string | null,
  nextSlots: readonly string[] | null,
  now = Date.now(),
): Ok<{ state: SessionState; changed: boolean }> | Fail {
  if (action === "confirm" && state.status === "confirmed" && (state.chosen === slot || (!slot && Boolean(state.weekStarts)))) {
    return { ok: true, value: { state, changed: false } };
  }
  if (action === "decline" && state.status === "declined") {
    return { ok: true, value: { state, changed: false } };
  }
  if (action === "cancel") {
    if (state.status === "cancelled") return { ok: true, value: { state, changed: false } };
    if (state.status !== "confirmed") return { ok: false, message: "Отменить можно только подтверждённую запись." };
    return {
      ok: true,
      value: { state: { ...state, status: "cancelled", awaiting: null }, changed: true },
    };
  }
  if (state.status === "cancelled") return { ok: false, message: "Этот запрос уже закрыт." };
  if (state.weekStarts && state.slots.length === 0) {
    if (state.status !== "open") return { ok: false, message: "Этот запрос уже закрыт." };
    if (state.awaiting !== actor) return { ok: false, message: "Сейчас отвечает другая сторона." };
    if (action === "confirm") {
      return {
        ok: true,
        value: { state: { ...state, status: "confirmed", awaiting: null }, changed: true },
      };
    }
    if (action === "decline") {
      return {
        ok: true,
        value: { state: { ...state, status: "declined", awaiting: null }, changed: true },
      };
    }
    if (!nextSlots || nextSlots.length === 0) return { ok: false, message: "Выберите хотя бы одно время." };
    if (nextSlots.length > SESSION_MAX_SLOTS) return { ok: false, message: "Можно выбрать только одно время." };
    const other: SessionSide = actor === "client" ? "trainer" : "client";
    return {
      ok: true,
      value: {
        state: {
          status: "open",
          awaiting: other,
          slots: [...nextSlots],
          chosen: null,
          lines: linesFromSlots(nextSlots, other),
          weekStarts: null,
        },
        changed: true,
      },
    };
  }
  const lines = state.lines.length > 0 ? state.lines : linesFromSlots(state.slots, state.awaiting);
  const live = liveStarts(lines);
  if (state.status !== "open" || live.length === 0) {
    return { ok: false, message: "Этот запрос уже закрыт." };
  }
  const owns = (start: string) => lines.some((line) => !line.struck && line.start === start && line.for === actor);
  const other: SessionSide = actor === "client" ? "trainer" : "client";
  if (action === "decline" && !slot) {
    if (state.awaiting !== actor) return { ok: false, message: "Сейчас отвечает другая сторона." };
    return {
      ok: true,
      value: { state: { ...state, lines, status: "declined", awaiting: null }, changed: true },
    };
  }
  if ((action === "confirm" || action === "decline" || action === "counter") && slot && !owns(slot)) {
    return {
      ok: false,
      message: state.awaiting != null && state.awaiting !== actor
        ? "Сейчас отвечает другая сторона."
        : action === "confirm"
          ? "Подтвердите одно из предложенных времён."
          : "Это время уже закрыто.",
    };
  }
  if (action === "counter" && !slot && state.awaiting !== actor) {
    return { ok: false, message: "Сейчас отвечает другая сторона." };
  }
  if (action === "decline" && slot) {
    const next = lines.map((line) => (
      !line.struck && line.start === slot && line.for === actor ? { ...line, struck: true, for: null } : line
    ));
    if (liveStarts(next).length === 0) {
      return {
        ok: true,
        value: { state: { ...state, lines: next, status: "declined", awaiting: null }, changed: true },
      };
    }
    return { ok: true, value: { state: pack(next, "open", null, state.slots), changed: true } };
  }
  if (action === "confirm") {
    if (!slot || !state.slots.includes(slot)) return { ok: false, message: "Подтвердите одно из предложенных времён." };
    if (new Date(slot).getTime() < now - 60_000) return { ok: false, message: "Это время уже прошло." };
    return {
      ok: true,
      value: { state: { ...state, lines, status: "confirmed", awaiting: null, chosen: slot }, changed: true },
    };
  }
  if (!nextSlots || nextSlots.length === 0) return { ok: false, message: "Выберите хотя бы одно время." };
  if (nextSlots.length > SESSION_MAX_SLOTS) return { ok: false, message: "Можно выбрать только одно время." };
  const next = slot
    ? nestReplacement(lines, slot, actor, other, nextSlots)
    : [
      ...lines.map((line) => (line.struck ? line : { ...line, struck: true, for: null })),
      ...nextSlots.map((start) => ({ start, struck: false, for: other, nest: true })),
    ];
  return { ok: true, value: { state: pack(next, "open", null, state.slots), changed: true } };
}

function nestReplacement(
  lines: readonly OfferLine[],
  slot: string,
  actor: SessionSide,
  other: SessionSide,
  nextSlots: readonly string[],
): OfferLine[] {
  const index = lines.findIndex((line) => !line.struck && line.start === slot && line.for === actor);
  const kept = lines.map((line, lineIndex) => (
    lineIndex === index ? { ...line, struck: true, for: null } : line
  ));
  const taken = new Set(kept.filter((line) => !line.struck).map((line) => line.start));
  const added = nextSlots
    .filter((start) => !taken.has(start))
    .map((start) => ({ start, struck: false, for: other, nest: true }));
  return [...kept.slice(0, index + 1), ...added, ...kept.slice(index + 1)];
}

export function sessionWaitLabel(
  status: SessionStatus,
  awaiting: SessionSide | null,
  yours: boolean,
  party: SessionParty = "trainer",
): string {
  if (status === "confirmed") return "Подтверждено";
  if (status === "declined") return "Отклонено";
  if (status === "cancelled") return "Отменено";
  if (yours) return "Ваш ответ";
  if (awaiting === "trainer") return party === "club" ? "Ожидает ответа клуба" : "Ожидает ответа тренера";
  if (awaiting === "client") return "Ожидает ответа клиента";
  return "Ожидает ответа";
}

function cardOwnerWord(party: SessionParty): string {
  return party === "club" ? "Клуб" : "Тренер";
}

function proposedBy(answerSide: SessionSide | null | undefined): SessionSide | null {
  if (answerSide === "client") return "trainer";
  if (answerSide === "trainer") return "client";
  return null;
}

function declineNote(viewer: SessionSide | null, party: SessionParty, week: boolean): string {
  const peer = viewer === "client" ? cardOwnerWord(party) : "Клиент";
  return week
    ? `${peer} увидит это расписание отклонённым.`
    : `${peer} увидит это время зачёркнутым.`;
}

function weekHeadline(
  awaiting: SessionSide | null,
  viewer: SessionSide | null,
  party: SessionParty,
): string {
  const owner = cardOwnerWord(party);
  if (awaiting === "trainer") {
    return viewer === "client" ? "Вы запросили запись в группу:" : "Клиент запросил запись в группу:";
  }
  return viewer === "trainer" ? "Вы предложили запись в группу:" : `${owner} предложил запись в группу:`;
}

/** The line above the times in the dialog. The bookings list keeps `waitLabel`. */
export function sessionHeadline(
  status: SessionStatus,
  lines: readonly OfferLine[],
  party: SessionParty = "trainer",
  viewer: SessionSide | null = null,
): string {
  if (status === "confirmed") return "Подтверждено";
  if (status === "declined") return "Отклонено";
  if (status === "cancelled") return "Отменено";
  const owner = cardOwnerWord(party);
  const live = lines.filter((line) => !line.struck);
  const originals = live.filter((line) => !line.nest);
  const proposer = proposedBy((originals[0] ?? live[0])?.for);
  const mine = viewer != null && proposer != null && viewer === proposer;
  if (originals.length > 0) {
    if (proposer === "trainer") return mine ? "Вы предложили тренировку:" : `${owner} предложил тренировку:`;
    return mine ? "Вы запросили тренировку:" : "Клиент запросил тренировку:";
  }
  if (proposer === "trainer") return mine ? "Вы предложили другое время:" : `${owner} предложил другое время:`;
  return mine ? "Вы предложили другое время:" : "Клиент предложил другое время:";
}

export function sessionCard(
  row: {
    id: string;
    status: SessionStatus;
    awaiting: SessionSide | null;
    slots: readonly string[];
    chosen: string | null;
    lines?: readonly OfferLine[];
    weekStarts?: readonly (string | null)[] | null;
    note?: string | null;
  },
  viewer: SessionSide | null,
  party: SessionParty = "trainer",
  now = Date.now(),
): SessionCardDto {
  const weekStarts = row.weekStarts && row.slots.length === 0 ? readWeekStarts(row.weekStarts) : null;
  const week = weekStarts
    ? WEEK_SHORT.map((day, index) => ({ day, time: weekStarts[index] }))
    : null;
  const lines = row.lines && row.lines.length > 0 ? row.lines : linesFromSlots(row.slots, row.awaiting);
  const closed = row.status === "declined" || row.status === "cancelled";
  const view: SessionLine[] = (row.status === "confirmed" || row.status === "cancelled") && row.chosen
    ? [{ start: row.chosen, label: formatSlotLabel(row.chosen), struck: row.status === "cancelled", yours: false, nest: false, past: slotIsPast(row.chosen, now) }]
    : lines.map((line) => ({
      start: line.start,
      label: formatSlotLabel(line.start),
      struck: closed || line.struck,
      yours: row.status === "open" && !line.struck && viewer != null && line.for === viewer,
      nest: line.nest,
      past: slotIsPast(line.start, now),
    }));
  const liveOpen = view.filter((line) => !line.struck);
  const expired = !week && row.status === "open" && liveOpen.length > 0 && liveOpen.every((line) => line.past);
  const yours = week
    ? row.status === "open" && viewer != null && row.awaiting === viewer
    : view.some((line) => line.yours);
  const weekLabel = weekStarts ? formatWeekLabel(weekStarts) : null;
  return {
    id: row.id,
    status: row.status,
    awaiting: row.awaiting,
    slots: row.slots.map((start) => ({ start, label: formatSlotLabel(start) })),
    chosen: row.chosen,
    chosenLabel: row.chosen ? formatSlotLabel(row.chosen) : weekLabel,
    yours,
    waitLabel: expired ? "Время прошло" : sessionWaitLabel(row.status, row.awaiting, yours, party),
    headline: expired
      ? "Время прошло"
      : week && row.status === "confirmed"
        ? "Подтверждено"
        : week && row.status === "cancelled"
          ? "Отменено"
          : week && row.status === "open"
            ? weekHeadline(row.awaiting, viewer, party)
            : sessionHeadline(row.status, lines, party, viewer),
    lines: view,
    week,
    note: week ? (row.note ?? "").trim() : "",
    declineNote: declineNote(viewer, party, Boolean(week)),
  };
}

export function slotIsPast(start: string, now = Date.now()): boolean {
  const at = new Date(start).getTime();
  return Number.isFinite(at) && at < now - 60_000;
}

/** A dated open card whose every live time is already past. */
export function sessionCardExpired(card: Pick<SessionCardDto, "status" | "week" | "lines">): boolean {
  if (card.status !== "open" || card.week) return false;
  const live = card.lines.filter((line) => !line.struck);
  return live.length > 0 && live.every((line) => line.past);
}

export type SessionDay = {
  key: string;
  label: string;
  weekday: string;
  /** Short month, «дек». */
  month: string;
};

export type SessionTime = {
  start: string;
  label: string;
  past: boolean;
};

export function upcomingDays(now = Date.now()): SessionDay[] {
  const parts = minskParts(new Date(now));
  const end = sessionWindowEnd(now);
  if (!parts || !end) return [];
  const endKey = dayKey(end);
  const days: SessionDay[] = [];
  for (let offset = 0; offset < 63; offset += 1) {
    const at = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + offset, 9, 0, 0));
    const day = minskParts(at);
    if (!day || dayKey(day) > endKey) break;
    const noon = minskInstant(day.year, day.month, day.day, 12, 0);
    const weekday = WEEKDAYS[noon.getUTCDay()] ?? "";
    const label = offset === 0 ? "Сегодня" : offset === 1 ? "Завтра" : String(day.day);
    days.push({
      key: `${day.year}-${String(day.month).padStart(2, "0")}-${String(day.day).padStart(2, "0")}`,
      label,
      weekday,
      month: sessionMonth(day.month).short,
    });
  }
  return days;
}

function weeklyClock(value: string | null | undefined) {
  if (!value) return null;
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

export function timesForDay(dayKeyValue: string, now = Date.now()): SessionTime[] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKeyValue);
  if (!match) return [];
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const times: SessionTime[] = [];
  for (let minute = SESSION_DAY_START_MIN; minute <= SESSION_DAY_END_MIN; minute += SESSION_STEP_MIN) {
    const hour = Math.floor(minute / 60);
    const min = minute % 60;
    const at = minskInstant(year, month, day, hour, min);
    times.push({
      start: at.toISOString(),
      label: `${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")}`,
      past: at.getTime() < now - 60_000,
    });
  }
  return times;
}

export function sessionSide(actorId: string, conversationUserId: string, ownerUserId: string | null): SessionSide | null {
  if (actorId === conversationUserId) return "client";
  if (ownerUserId && actorId === ownerUserId) return "trainer";
  return null;
}
