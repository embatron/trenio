import { useCallback, useEffect, useRef, useState } from "react";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { authErrorMessage } from "@/lib/auth/errors";
import { SESSION_HORIZON_DAYS, SESSION_MAX_SLOTS, formatSlotLabel, sessionMonth, timesForDay, upcomingDays } from "@/lib/messages/sessions";

export function CalendarMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />
    </svg>
  );
}

const PICKER_CSS = `
.session-picker-dialog[data-state="open"] { background: #fff; opacity: 1; animation: none; }
.session-picker-dialog {
  display: flex; flex-direction: column; overflow: hidden; min-width: 0;
  width: calc(100vw - 2 * var(--layout-gutter)); max-width: 440px;
  max-height: min(92dvh, 920px); padding: 0; box-sizing: border-box;
}
.session-picker-dialog > button { z-index: 5; }
.session-picker__scroll {
  flex: 1 1 auto; min-height: 0; overflow-x: hidden; overflow-y: auto;
  overscroll-behavior: contain; -webkit-overflow-scrolling: touch;
  display: flex; flex-direction: column; gap: 12px; padding: 16px;
}
.session-picker-dialog .session-picker__head { padding: 0 36px 0 0; text-align: left; }
.session-picker { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.session-picker__lead { min-width: 0; }
.session-picker__rail {
  --day-gutter: 24px;
  --day-slot: 64px;
  position: relative; z-index: 2; min-width: 0;
  display: grid; grid-template-columns: var(--day-slot) minmax(0, 1fr); align-items: center; column-gap: 4px;
  padding: 8px 0; border-radius: 20px;
  background: var(--dark); color: #f2f2f2;
}
.session-picker__cal-btn {
  width: 48px; height: 48px; margin: 0 auto; padding: 0; border: 0; border-radius: 16px;
  display: grid; place-items: center;
  background: transparent; color: rgba(255,255,255,0.86); cursor: pointer;
}
.session-picker__cal-btn svg {
  width: 18px; height: 18px; display: block; fill: none; stroke: currentColor;
  stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round;
}
.session-picker__body { position: relative; min-width: 0; }
.session-picker__cal {
  position: absolute; top: calc(100% + 8px); left: 0; z-index: 3;
  width: min(292px, calc(100% - 16px)); padding: 10px 8px 8px; border-radius: 16px;
  background: #fff; color: var(--dark); box-shadow: 0 8px 28px rgba(17, 24, 39, 0.28);
}
.session-picker__cal-head {
  display: grid; grid-template-columns: 32px 1fr 32px; align-items: center; min-height: 32px; margin-bottom: 4px;
}
.session-picker__cal-head span { text-align: center; font-size: 14px; font-weight: var(--fw-title); }
.session-picker__cal-nav {
  width: 32px; height: 32px; padding: 0; border: 0; border-radius: 8px;
  display: grid; place-items: center; background: transparent; color: var(--dark); cursor: pointer;
}
.session-picker__cal-nav:disabled { opacity: 0.28; cursor: default; }
.session-picker__cal-nav svg {
  width: 16px; height: 16px; display: block; fill: none; stroke: currentColor;
  stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round;
}
.session-picker__cal-week, .session-picker__cal-grid {
  display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px;
}
.session-picker__cal-week { margin: 0 0 4px; color: var(--muted); font-size: 12px; line-height: 1.2; text-align: center; }
.session-picker__cal-week span { padding: 2px 0; }
.session-picker__cal-day {
  min-height: 36px; padding: 0; border: 0; border-radius: 10px;
  background: transparent; color: var(--dark); font: inherit; font-size: 14px; cursor: pointer;
}
.session-picker__cal-day.is-on { background: var(--primary); color: #fff; }
.session-picker__cal-day:disabled { opacity: 0.28; cursor: default; }
.session-picker__cal-day.is-empty { visibility: hidden; }
.session-picker__days {
  --day-from: var(--day-gutter);
  --day-to: calc(100% - var(--day-gutter));
  min-width: 0; max-width: 100%; overflow-x: auto; overflow-y: hidden;
  overscroll-behavior-x: contain; -webkit-overflow-scrolling: touch; touch-action: pan-x;
  scrollbar-width: none;
  -webkit-mask-image: linear-gradient(90deg, transparent 0, transparent var(--day-from), #000 var(--day-from), #000 var(--day-to), transparent var(--day-to), transparent);
  mask-image: linear-gradient(90deg, transparent 0, transparent var(--day-from), #000 var(--day-from), #000 var(--day-to), transparent var(--day-to), transparent);
}
.session-picker__days::-webkit-scrollbar { display: none; }
.session-picker__track {
  display: flex; gap: 4px; width: max-content; padding: 0 var(--day-gutter);
}
.session-picker__day, .session-picker__time, .session-picker__send, .session-chip button {
  box-sizing: border-box; min-height: 48px; font: inherit; font-size: 14px; cursor: pointer;
}
.session-picker__day {
  flex: 0 0 var(--day-slot); width: var(--day-slot); height: 48px; padding: 0 2px; border: 0; border-radius: 16px;
  display: grid; grid-template-rows: 16px 13px; align-content: center; justify-items: center; align-items: center;
  gap: 1px; line-height: 1; text-align: center;
  background: transparent; color: #f2f2f2;
}
.session-picker__day span, .session-picker__day small {
  display: block; width: 100%; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center;
}
.session-picker__day small { color: rgba(255,255,255,0.58); font-size: 11px; line-height: 13px; }
.session-picker__day span {
  display: flex; align-items: flex-start; justify-content: center; overflow: visible;
  font-size: 14px; line-height: 16px;
}
.session-picker__day sup {
  margin-left: 1px; font-size: 8px; line-height: 8px; font-weight: inherit; letter-spacing: 0;
}
.session-picker__day.is-on { background: var(--primary); color: #fff; }
.session-picker__day.is-on small { color: #fff; }
.session-picker__rail .session-picker__day:hover:not(.is-on),
.session-picker__rail .session-picker__arrow:hover:not(:disabled) {
  background-color: rgba(255,255,255,0.08); background-image: none; border-color: transparent;
}
.session-picker__rail .session-picker__cal-btn:hover,
.session-picker__rail .session-picker__cal-btn[aria-expanded="true"] {
  background-color: rgba(255,255,255,0.08); background-image: none; border-color: transparent;
}
.session-picker__cal .session-picker__cal-day:hover:not(:disabled):not(.is-on),
.session-picker__cal .session-picker__cal-nav:hover:not(:disabled) {
  background-color: #fff1ee; background-image: none; border-color: transparent;
}
.session-picker__cal .session-picker__cal-day.is-on:hover {
  background-color: var(--primary); background-image: none; border-color: transparent;
}
.session-picker__rail .session-picker__day.is-on:hover {
  background-color: var(--primary); background-image: none; border-color: transparent;
}
.session-picker__body .session-picker__arrow {
  position: absolute; top: 0; z-index: 1; width: var(--day-gutter); height: 48px; padding: 0;
  border: 0; border-radius: 12px; display: grid; place-items: center;
  background: var(--dark); color: rgba(255,255,255,0.86); cursor: pointer;
}
.session-picker__arrow--prev { left: 0; }
.session-picker__arrow--next { right: 0; }
.session-picker__arrow:disabled { opacity: 0.28; cursor: default; }
.session-picker__arrow svg {
  width: 16px; height: 16px; display: block; fill: none; stroke: currentColor;
  stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round;
}
.session-picker__times {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px;
}
.session-picker__time { border: 1px solid var(--line); border-radius: 12px; padding: 8px 4px; background: var(--white); color: var(--dark); }
.session-picker__time.is-on { background: var(--primary); border-color: var(--primary); color: #fff; }
.session-picker__time:disabled { opacity: 0.35; cursor: default; }
.session-chips { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 0; padding: 0; list-style: none; min-width: 0; }
.session-chip { display: flex; align-items: center; gap: 2px; min-width: 0; max-width: none; padding: 0 0 0 10px; border-radius: 999px; background: #fff1ee; color: var(--primary-dark); }
.session-chip span { min-width: 0; font-size: 13px; line-height: 1.2; }
.session-chip button { flex: 0 0 36px; width: 36px; min-width: 36px; min-height: 36px; padding: 0; border: 0; background: transparent; color: inherit; font-size: 18px; }
.session-picker__send { width: 100%; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font-weight: var(--fw-title); }
.session-picker__send:disabled { opacity: 0.5; cursor: default; }
.session-picker__note, .session-picker__error { margin: 0; font-size: 14px; }
.session-picker__note { color: var(--muted); }
.session-picker__error { color: var(--primary-dark); }
.session-confirm { display: grid; gap: 12px; }
.session-confirm p { margin: 0; font-size: 14px; color: var(--muted); }
.session-confirm ul { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
.session-confirm li {
  display: block; margin: 0; padding: 2px 0 2px 8px; border-radius: 0;
  border-left: 2px solid rgba(var(--dark-rgb), 0.22);
  background: transparent; color: var(--muted); font-size: 14px; line-height: 1.35; text-align: left;
}
.session-confirm__actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.session-confirm__back { min-height: 48px; border: 1px solid var(--line); border-radius: 999px; background: var(--white); color: var(--dark); font: inherit; font-size: 14px; cursor: pointer; }
@media (max-width: 400px) {
  .session-picker__times { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
`;

type Strip = HTMLDivElement & { releaseStrip?: () => void };

const CAL_WEEK = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"];

function keyParts(key: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

function monthCells(year: number, month: number): Array<{ key: string; day: number } | null> {
  const lead = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: Array<{ key: string; day: number } | null> = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= count; day += 1) {
    cells.push({
      day,
      key: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    });
  }
  return cells;
}

export function SessionPicker({
  open,
  onOpenChange,
  title,
  submitLabel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  submitLabel: string;
  onSubmit: (slots: string[]) => Promise<void>;
}) {
  const [day, setDay] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [canBack, setCanBack] = useState(false);
  const [canForward, setCanForward] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const [calIndex, setCalIndex] = useState(0);
  const stripRef = useRef<Strip | null>(null);
  const calRef = useRef<HTMLDivElement>(null);
  const calBtnRef = useRef<HTMLButtonElement>(null);
  const calOpenRef = useRef(false);
  calOpenRef.current = calOpen;
  const days = upcomingDays();
  const active = day || days[0]?.key || "";
  const times = active ? timesForDay(active) : [];
  const bookable = new Set(days.map((item) => item.key));
  const calMonths: { year: number; month: number; title: string }[] = [];
  for (const item of days) {
    const parts = keyParts(item.key);
    if (!parts) continue;
    const last = calMonths[calMonths.length - 1];
    if (last && last.year === parts.year && last.month === parts.month) continue;
    calMonths.push({ year: parts.year, month: parts.month, title: `${sessionMonth(parts.month).name} ${parts.year}` });
  }
  const shownMonth = calMonths[Math.min(calIndex, Math.max(calMonths.length - 1, 0))];

  useEffect(() => {
    if (!open) return;
    setDay(upcomingDays()[0]?.key ?? "");
    setPicked([]);
    setError(null);
    setBusy(false);
    setConfirmOpen(false);
    setCalOpen(false);
  }, [open]);

  useEffect(() => {
    if (!calOpen) return;
    function onPointer(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (calRef.current?.contains(target) || calBtnRef.current?.contains(target)) return;
      setCalOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [calOpen]);

  const bindStrip = useCallback((node: HTMLDivElement | null) => {
    const strip = node as Strip | null;
    const previous = stripRef.current;
    if (previous && previous !== strip) previous.releaseStrip?.();
    stripRef.current = strip;
    if (!strip) return;
    const update = () => {
      const back = strip.scrollLeft > 4;
      const forward = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 4;
      const gutter = Number.parseFloat(getComputedStyle(strip).getPropertyValue("--day-gutter")) || 24;
      const origin = strip.offsetLeft;
      let from = strip.clientWidth;
      let to = 0;
      for (const day of strip.querySelectorAll<HTMLElement>(".session-picker__day")) {
        const left = day.offsetLeft - origin - strip.scrollLeft;
        const right = left + day.offsetWidth;
        if (left >= gutter - 1 && right <= strip.clientWidth - gutter + 1) {
          from = Math.min(from, left);
          to = Math.max(to, right);
        }
      }
      if (to <= from) {
        from = gutter;
        to = Math.max(gutter, strip.clientWidth - gutter);
      }
      strip.style.setProperty("--day-from", `${Math.max(0, from)}px`);
      strip.style.setProperty("--day-to", `${Math.min(strip.clientWidth, to)}px`);
      setCanBack((value) => (value === back ? value : back));
      setCanForward((value) => (value === forward ? value : forward));
    };
    update();
    strip.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(strip);
    if (strip.firstElementChild) observer.observe(strip.firstElementChild);
    strip.releaseStrip = () => {
      strip.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);

  function dayGutter(strip: HTMLDivElement) {
    const value = Number.parseFloat(getComputedStyle(strip).getPropertyValue("--day-gutter"));
    return Number.isFinite(value) ? value : 24;
  }

  function dayScrollLeft(strip: HTMLDivElement, day: HTMLElement) {
    const left = day.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft;
    return Math.max(0, left - dayGutter(strip));
  }

  function scrollStrip(direction: -1 | 1) {
    const strip = stripRef.current;
    if (!strip) return;
    const days = [...strip.querySelectorAll<HTMLElement>(".session-picker__day")];
    if (days.length === 0) return;
    const view = strip.scrollLeft;
    const positions = days.map((day) => dayScrollLeft(strip, day));
    let index = 0;
    if (direction > 0) {
      const found = positions.findIndex((left) => left > view + 4);
      index = found < 0 ? days.length - 1 : found;
    } else {
      for (let i = positions.length - 1; i >= 0; i -= 1) {
        if (positions[i] < view - 4) {
          index = i;
          break;
        }
      }
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    strip.scrollTo({ left: positions[index], behavior: reduce ? "auto" : "smooth" });
  }

  function jumpTo(key: string) {
    setDay(key);
    setCalOpen(false);
    const strip = stripRef.current;
    const target = strip?.querySelector<HTMLElement>(`[data-day="${key}"]`);
    if (!strip || !target) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    strip.scrollTo({ left: dayScrollLeft(strip, target), behavior: reduce ? "auto" : "smooth" });
  }

  function toggleCal() {
    if (calOpen) {
      setCalOpen(false);
      return;
    }
    const parts = keyParts(active);
    const index = calMonths.findIndex((item) => item.year === parts?.year && item.month === parts?.month);
    setCalIndex(index < 0 ? 0 : index);
    setCalOpen(true);
  }

  function toggle(start: string) {
    setPicked((current) => {
      if (current.includes(start)) return current.filter((item) => item !== start);
      if (current.length >= SESSION_MAX_SLOTS) return current;
      return [...current, start].sort();
    });
    setError(null);
  }

  function askConfirm() {
    if (picked.length === 0 || busy) return;
    setError(null);
    setCalOpen(false);
    setConfirmOpen(true);
  }

  async function submit() {
    if (picked.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(picked);
      setConfirmOpen(false);
      onOpenChange(false);
    } catch (caught) {
      setConfirmOpen(false);
      setError(authErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function requestClose(next: boolean) {
    if (!next && confirmOpen) {
      setConfirmOpen(false);
      return;
    }
    onOpenChange(next);
  }

  return (
    <Dialog open={open} onOpenChange={requestClose}>
      <DialogContent
        className="session-picker-dialog"
        aria-describedby={undefined}
        onEscapeKeyDown={(event) => {
          if (!calOpenRef.current) return;
          event.preventDefault();
          setCalOpen(false);
        }}
      >
        <style>{PICKER_CSS}</style>
        <div className="session-picker__scroll">
        {confirmOpen ? (
          <>
            <DialogHeader className="session-picker__head">
              <DialogTitle>{submitLabel === "Предложить" ? "Предложить это время?" : "Отправить запрос?"}</DialogTitle>
            </DialogHeader>
            <div className="session-confirm">
              <ul>
                {picked.map((start) => (
                  <li key={start}>{formatSlotLabel(start)}</li>
                ))}
              </ul>
              <div className="session-confirm__actions">
                <button type="button" className="session-confirm__back" disabled={busy} onClick={() => setConfirmOpen(false)}>
                  Назад
                </button>
                <button type="button" className="session-picker__send" disabled={busy} onClick={() => void submit()}>
                  {busy ? "Отправка…" : "Отправить"}
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
        <DialogHeader className="session-picker__head">
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="session-picker">
          <div className="session-picker__lead">
            <p className="session-picker__note">
              Календарь на {SESSION_HORIZON_DAYS} дней, выбирайте до {SESSION_MAX_SLOTS} вариантов времени.
            </p>
          </div>
          <div className="session-picker__rail">
            <button
              ref={calBtnRef}
              type="button"
              className="session-picker__cal-btn"
              aria-label="Календарь"
              aria-expanded={calOpen}
              onClick={toggleCal}
            >
              <CalendarMark />
            </button>
            {calOpen && shownMonth ? (
              <div ref={calRef} className="session-picker__cal" role="group" aria-label="Выбор даты">
                <div className="session-picker__cal-head">
                  <button
                    type="button"
                    className="session-picker__cal-nav"
                    aria-label="Предыдущий месяц"
                    disabled={calIndex <= 0}
                    onClick={() => setCalIndex((value) => Math.max(0, value - 1))}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6.5 9 12l5.5 5.5" /></svg>
                  </button>
                  <span>{shownMonth.title}</span>
                  <button
                    type="button"
                    className="session-picker__cal-nav"
                    aria-label="Следующий месяц"
                    disabled={calIndex >= calMonths.length - 1}
                    onClick={() => setCalIndex((value) => Math.min(calMonths.length - 1, value + 1))}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 6.5 15 12l-5.5 5.5" /></svg>
                  </button>
                </div>
                <div className="session-picker__cal-week">
                  {CAL_WEEK.map((name) => (
                    <span key={name}>{name}</span>
                  ))}
                </div>
                <div className="session-picker__cal-grid">
                  {monthCells(shownMonth.year, shownMonth.month).map((cell, index) =>
                    cell ? (
                      <button
                        key={cell.key}
                        type="button"
                        className={`session-picker__cal-day${cell.key === active ? " is-on" : ""}`}
                        disabled={!bookable.has(cell.key)}
                        onClick={() => jumpTo(cell.key)}
                      >
                        {cell.day}
                      </button>
                    ) : (
                      <span key={`empty-${index}`} className="session-picker__cal-day is-empty" />
                    ),
                  )}
                </div>
              </div>
            ) : null}
            <div className="session-picker__body">
            <button
              type="button"
              className="session-picker__arrow session-picker__arrow--prev"
              aria-label="Предыдущие дни"
              disabled={!canBack}
              onClick={() => scrollStrip(-1)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 6.5 9 12l5.5 5.5" /></svg>
            </button>
            <div ref={bindStrip} className="session-picker__days">
              <div className="session-picker__track" role="tablist" aria-label="День">
                {days.map((item) => {
                  const named = item.label === "Сегодня" || item.label === "Завтра";
                  return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    data-day={item.key}
                    data-month={item.month}
                    aria-selected={item.key === active}
                    aria-label={named ? `${item.label}, ${item.weekday}` : `${item.label} ${item.month}, ${item.weekday}`}
                    className={`session-picker__day${item.key === active ? " is-on" : ""}`}
                    onClick={() => setDay(item.key)}
                  >
                    <span>
                      {item.label}
                      {named ? null : <sup>{item.month}</sup>}
                    </span>
                    <small>{item.weekday}</small>
                  </button>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              className="session-picker__arrow session-picker__arrow--next"
              aria-label="Следующие дни"
              disabled={!canForward}
              onClick={() => scrollStrip(1)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 6.5 15 12l-5.5 5.5" /></svg>
            </button>
            </div>
          </div>
          <div className="session-picker__times" role="group" aria-label="Время">
            {times.map((item) => {
              const on = picked.includes(item.start);
              return (
                <button
                  key={item.start}
                  type="button"
                  className={`session-picker__time${on ? " is-on" : ""}`}
                  aria-pressed={on}
                  disabled={item.past || (!on && picked.length >= SESSION_MAX_SLOTS)}
                  onClick={() => toggle(item.start)}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          {picked.length > 0 ? (
            <ul className="session-chips">
              {picked.map((start) => (
                <li key={start} className="session-chip">
                  <span>{formatSlotLabel(start)}</span>
                  <button type="button" aria-label="Убрать время" onClick={() => toggle(start)}>×</button>
                </li>
              ))}
            </ul>
          ) : null}
          {error ? <p className="session-picker__error">{error}</p> : null}
          <button type="button" className="session-picker__send" disabled={busy || picked.length === 0} onClick={askConfirm}>
            {submitLabel}
          </button>
        </div>
          </>
        )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
