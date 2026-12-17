import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { authErrorMessage } from "@/lib/auth/errors";
import { SESSION_MAX_SLOTS, formatSlotLabel, sessionMonth, timesForDay, upcomingDays } from "@/lib/messages/sessions";

export function CalendarMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />
    </svg>
  );
}

const WHEEL_ITEM = 36;
const WHEEL_PAD = WHEEL_ITEM * 2;
const WHEEL_VIEW = WHEEL_ITEM * 5;
const HOURS = Array.from({ length: 15 }, (_, index) => index + 7);
const MINUTES = [0, 15, 30, 45];

const PICKER_CSS = `
.session-picker-dialog[data-state="open"] { background: #fff; opacity: 1; animation: none; }
.session-picker-dialog {
  display: flex; flex-direction: column; overflow: hidden; min-width: 0;
  width: min(440px, calc(100% - 2 * var(--layout-gutter))); max-width: 440px;
  max-height: min(92dvh, 920px); padding: 0; box-sizing: border-box;
}
.session-picker-dialog.is-pinned { translate: -50% 0; animation: none; transition: none; }
.session-picker-dialog > button { z-index: 5; }
.session-picker__scroll {
  flex: 1 1 auto; min-height: 0; overflow-x: hidden; overflow-y: auto;
  overscroll-behavior: contain; -webkit-overflow-scrolling: touch;
  display: flex; flex-direction: column; gap: 12px; padding: 16px;
}
.session-picker-dialog .session-picker__head { padding: 0 36px 0 0; text-align: left; }
.session-picker { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.session-picker__lead { min-width: 0; }
.session-picker__cal {
  position: static; width: 100%; max-width: 100%; margin: 0; box-sizing: border-box;
  padding: 8px 8px 10px; border-radius: 16px;
  background: var(--dark); color: #f2f2f2; box-shadow: none;
}
.session-picker__cal-head {
  display: grid; grid-template-columns: 36px 1fr 36px; align-items: center;
  width: 100%; min-height: 36px; margin: 0 0 2px;
}
.session-picker__cal-head span { text-align: center; font-size: 14px; font-weight: var(--fw-title); color: #fff; }
.session-picker__cal-nav {
  width: 36px; height: 36px; padding: 0; border: 0; border-radius: 999px;
  display: grid; place-items: center; background: transparent; color: rgba(255,255,255,0.86); cursor: pointer;
}
.session-picker__cal-nav:disabled { opacity: 0.28; cursor: default; }
.session-picker__cal-nav svg {
  width: 16px; height: 16px; display: block; fill: none; stroke: currentColor;
  stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round;
}
.session-picker__cal-week, .session-picker__cal-grid {
  display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; width: 100%; margin: 0;
}
.session-picker__cal-week { margin: 0 0 2px; color: rgba(255,255,255,0.58); font-size: 12px; line-height: 1.2; text-align: center; }
.session-picker__cal-week span { padding: 0; }
.session-picker__cal-grid { animation: session-cal-in 180ms ease; }
.session-picker__cal-day {
  width: 100%; height: 34px; min-height: 0; min-width: 0; padding: 0; border: 0; border-radius: 999px;
  background: transparent; color: #f2f2f2; font: inherit; font-size: 14px; cursor: pointer;
}
.session-picker__cal-day.is-on { background: var(--primary); color: #fff; }
.session-picker__cal-day:disabled { opacity: 0.28; cursor: default; }
.session-picker__cal-day.is-empty { visibility: hidden; }
.session-picker__cal .session-picker__cal-day:hover:not(:disabled):not(.is-on),
.session-picker__cal .session-picker__cal-nav:hover:not(:disabled) {
  background-color: rgba(255,255,255,0.08); background-image: none; border-color: transparent; color: #fff;
}
.session-picker__cal .session-picker__cal-day.is-on:hover {
  background-color: var(--primary); background-image: none; border-color: transparent; color: #fff;
}
.session-wheels { display: flex; flex-direction: column; gap: 8px; width: 100%; min-width: 0; }
.session-wheels__labels {
  display: grid; grid-template-columns: 1fr 1fr; width: 100%; margin: 0;
}
.session-wheels__labels span {
  text-align: center; font-size: 13px; line-height: 1.2; color: var(--muted);
}
.session-wheels__frame {
  position: relative; display: grid; grid-template-columns: 1fr 1fr; width: 100%; height: ${WHEEL_VIEW}px;
}
.session-wheels__lens {
  position: absolute; left: 0; right: 0; top: ${WHEEL_PAD}px; height: ${WHEEL_ITEM}px; z-index: 0;
  border-radius: 999px; background: #fff1ee; pointer-events: none;
  transition: background-color 160ms ease;
}
.session-wheels__lens::after {
  content: ":"; position: absolute; left: 50%; top: 50%; transform: translate(-50%, -54%);
  color: var(--dark); font-size: 18px; font-weight: var(--fw-title); line-height: 1;
}
.session-wheels__frame.is-chosen .session-wheels__lens { background: var(--primary); }
.session-wheels__frame.is-chosen .session-wheels__lens::after { color: #fff; }
.session-wheels__frame.is-past .session-wheels__lens { background: var(--light-bg); }
.session-wheels__frame.is-past .session-wheels__lens::after { color: var(--muted); }
.session-wheel {
  position: relative; z-index: 1; height: ${WHEEL_VIEW}px; overflow: hidden; touch-action: none;
  user-select: none; cursor: grab;
  mask-image: linear-gradient(180deg, transparent 0, #000 22%, #000 78%, transparent 100%);
}
.session-wheel.is-dragging, .session-wheel.is-dragging .session-wheel__item { cursor: grabbing; }
.session-wheel__track, .session-wheel__item { touch-action: none; }
.session-wheel__track { will-change: transform; }
.session-wheel__pad { height: ${WHEEL_PAD}px; }
.session-wheel__item {
  box-sizing: border-box; display: grid; place-items: center; width: 100%; height: ${WHEEL_ITEM}px; margin: 0; padding: 0;
  border: 0; border-radius: 999px; background: transparent; color: var(--dark);
  font: inherit; font-size: 18px; font-weight: var(--fw-title); line-height: 1; cursor: inherit;
  transition: color 160ms ease;
}
.session-wheel__item.is-past { color: var(--muted); }
.session-wheels__frame.is-chosen .session-wheel__item.is-on:not(.is-past) { color: #fff; }
.session-picker .session-wheel__item:hover {
  background-color: transparent; background-image: none; border-color: transparent; color: var(--dark);
}
.session-picker .session-wheel__item.is-past:hover { color: var(--muted); }
.session-picker .session-wheels__frame.is-chosen .session-wheel__item.is-on:not(.is-past):hover {
  background-color: transparent; background-image: none; border-color: transparent; color: #fff;
}
.session-wheels__take {
  width: 100%; min-height: 48px; border: 1px solid var(--line); border-radius: 999px;
  background: var(--white); color: var(--dark); font: inherit; font-size: 15px; font-weight: var(--fw-title); cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease;
}
.session-wheels__take.is-on { background: var(--primary); border-color: var(--primary); color: #fff; }
.session-wheels__take:disabled { opacity: 0.45; cursor: default; }
.session-picker .session-wheels__take.is-on:hover:not(:disabled) {
  background-color: var(--primary); background-image: none; border-color: var(--primary); color: #fff;
}
.session-chips { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 0; padding: 0; list-style: none; min-width: 0; }
.session-chip { animation: session-chip-in 160ms ease; }
.session-chip { display: flex; align-items: center; gap: 2px; min-width: 0; max-width: none; padding: 0 0 0 10px; border-radius: 999px; background: #fff1ee; color: var(--primary-dark); }
.session-chip span { min-width: 0; font-size: 13px; line-height: 1.2; }
.session-chip button {
  flex: 0 0 36px; width: 36px; min-width: 36px; min-height: 36px; padding: 0; border: 0;
  background: transparent; color: inherit; font: inherit; font-size: 18px; cursor: pointer;
}
.session-picker__send {
  box-sizing: border-box; width: 100%; min-height: 48px; border: 0; border-radius: 999px;
  background: var(--primary); color: #fff; font: inherit; font-size: 14px; font-weight: var(--fw-title); cursor: pointer;
}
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
@keyframes session-cal-in { from { opacity: 0.55; } to { opacity: 1; } }
@keyframes session-chip-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .session-picker__cal-grid, .session-chip { animation: none; }
  .session-wheels__lens, .session-wheel__item, .session-wheels__take, .session-wheel__track { transition: none; }
}
`;

const CAL_WEEK = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"];

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function clockLabel(hour: number, minute: number) {
  return `${pad2(hour)}:${pad2(minute)}`;
}

function firstClock(): { hour: number; minute: number } {
  const first = upcomingDays()[0];
  const next = first ? timesForDay(first.key).find((item) => !item.past) : undefined;
  if (!next) return { hour: 7, minute: 0 };
  const [hour, minute] = next.label.split(":");
  return { hour: Number(hour), minute: Number(minute) };
}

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

function wheelMotion() {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const WHEEL_OVERSCROLL = 48;

function TimeWheel({
  label,
  values,
  value,
  onChange,
  past,
}: {
  label: string;
  values: number[];
  value: number;
  onChange: (next: number) => void;
  past: (item: number) => boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const offsetRef = useRef(0);
  const targetRef = useRef(0);
  const valueRef = useRef(value);
  const valuesRef = useRef(values);
  const onChangeRef = useRef(onChange);
  const dragRef = useRef<{ y: number; origin: number; pointer: number; samples: Array<{ y: number; t: number }> } | null>(null);
  const movedRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const readyRef = useRef(false);
  const echoRef = useRef<number | null>(null);
  const modeRef = useRef<"idle" | "drag" | "chase">("idle");
  const settledRef = useRef(false);
  const rafRef = useRef(0);
  const idleRef = useRef(0);
  const tickRef = useRef<() => void>(() => {});
  valueRef.current = value;
  valuesRef.current = values;
  onChangeRef.current = onChange;

  function maxOffset() {
    return (valuesRef.current.length - 1) * WHEEL_ITEM;
  }

  function indexAt(offset: number) {
    const list = valuesRef.current;
    return Math.min(list.length - 1, Math.max(0, Math.round(offset / WHEEL_ITEM)));
  }

  function shown(offset: number) {
    const max = maxOffset();
    const damp = (distance: number) => Math.max(-52, Math.min(52, distance)) * 0.38;
    if (offset < 0) return damp(offset);
    if (offset > max) return max + damp(offset - max);
    return offset;
  }

  function paint(offset: number) {
    offsetRef.current = offset;
    const node = trackRef.current;
    if (!node) return;
    node.style.transform = `translate3d(0, ${WHEEL_PAD - shown(offset)}px, 0)`;
    const item = valuesRef.current[indexAt(Math.min(maxOffset(), Math.max(0, offset)))];
    if (item === undefined || item === valueRef.current) return;
    echoRef.current = item;
    onChangeRef.current(item);
  }

  function stop() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
  }

  function ensure() {
    if (rafRef.current) return;
    const step = () => {
      rafRef.current = 0;
      tickRef.current();
    };
    rafRef.current = requestAnimationFrame(step);
  }

  tickRef.current = () => {
    if (modeRef.current !== "chase") return;
    const target = targetRef.current;
    const distance = target - offsetRef.current;
    const ease = !wheelMotion() ? 1 : Math.abs(distance) < 22 ? 0.58 : 0.32;
    let next = offsetRef.current + distance * ease;
    if (Math.abs(target - next) < 0.4) next = target;
    paint(next);
    if (next !== target) {
      ensure();
      return;
    }
    if (!settledRef.current) return;
    const snapped = indexAt(Math.min(maxOffset(), Math.max(0, next))) * WHEEL_ITEM;
    if (Math.abs(snapped - next) > 0.4) {
      targetRef.current = snapped;
      ensure();
      return;
    }
    modeRef.current = "idle";
  };

  function aim(next: number, settle: boolean) {
    const max = maxOffset();
    targetRef.current = Math.min(max + WHEEL_OVERSCROLL, Math.max(-WHEEL_OVERSCROLL, next));
    settledRef.current = settle;
    modeRef.current = "chase";
    ensure();
  }

  function park() {
    if (modeRef.current === "drag") return;
    const max = maxOffset();
    const clamped = Math.min(max, Math.max(0, targetRef.current));
    aim(indexAt(clamped) * WHEEL_ITEM, true);
  }

  useLayoutEffect(() => {
    const index = values.indexOf(value);
    if (index < 0) return;
    if (echoRef.current === value) {
      echoRef.current = null;
      return;
    }
    const target = index * WHEEL_ITEM;
    if (!readyRef.current) {
      readyRef.current = true;
      targetRef.current = target;
      modeRef.current = "idle";
      paint(target);
      return;
    }
    if (modeRef.current === "drag") return;
    if (Math.abs(offsetRef.current - target) <= 0.5 && Math.abs(targetRef.current - target) <= 0.5) return;
    aim(target, true);
  }, [value, values]);

  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || modeRef.current === "drag") return;
      event.preventDefault();
      let delta = event.deltaY;
      const notch = event.deltaMode !== 0 || (Math.abs(delta % 1) < 0.01 && Math.abs(delta) >= 40);
      if (notch) {
        const steps = Math.max(1, Math.min(3, Math.round(Math.abs(event.deltaMode === 0 ? delta / 100 : delta))));
        delta = Math.sign(event.deltaY || 1) * steps * WHEEL_ITEM;
      }
      const base = modeRef.current === "chase" ? targetRef.current : offsetRef.current;
      window.clearTimeout(idleRef.current);
      idleRef.current = window.setTimeout(park, 120);
      aim(base + delta, false);
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.clearTimeout(idleRef.current);
      node.removeEventListener("wheel", onWheel);
      stop();
    };
  }, []);

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    movedRef.current = false;
    modeRef.current = "drag";
    window.clearTimeout(idleRef.current);
    stop();
    dragRef.current = {
      y: event.clientY,
      origin: offsetRef.current,
      pointer: event.pointerId,
      samples: [{ y: event.clientY, t: performance.now() }],
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    const delta = event.clientY - drag.y;
    if (Math.abs(delta) > 2) movedRef.current = true;
    drag.samples.push({ y: event.clientY, t: performance.now() });
    const fresh = drag.samples[drag.samples.length - 1];
    while (drag.samples.length > 2 && fresh.t - drag.samples[0].t > 90) drag.samples.shift();
    paint(drag.origin - delta);
  }

  function finishDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    dragRef.current = null;
    window.clearTimeout(idleRef.current);
    setDragging(false);
    if (!movedRef.current && event.target instanceof Element) {
      const picked = Number(event.target.closest("[data-value]")?.getAttribute("data-value"));
      const pickedIndex = valuesRef.current.indexOf(picked);
      if (pickedIndex >= 0) {
        if (picked === valueRef.current) aim(pickedIndex * WHEEL_ITEM, true);
        else {
          modeRef.current = "idle";
          onChangeRef.current(picked);
        }
        return;
      }
    }
    const now = performance.now();
    const recent = drag.samples.filter((sample) => now - sample.t < 90);
    const list = recent.length >= 2 ? recent : drag.samples.slice(-2);
    let velocity = 0;
    if (list.length >= 2) {
      const first = list[0];
      const last = list[list.length - 1];
      const dt = Math.max(16, last.t - first.t);
      velocity = Math.max(-16, Math.min(16, (-(last.y - first.y) / dt) * 16.7));
    }
    const glide = wheelMotion() ? Math.max(-WHEEL_ITEM * 3, Math.min(WHEEL_ITEM * 3, velocity * 5.5)) : 0;
    const max = maxOffset();
    const dest = Math.min(max, Math.max(0, offsetRef.current + glide));
    aim(indexAt(dest) * WHEEL_ITEM, true);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const index = values.indexOf(valueRef.current);
    const next = values[index + (event.key === "ArrowDown" ? 1 : -1)];
    if (next === undefined) return;
    onChange(next);
  }

  return (
    <div
      ref={rootRef}
      className={dragging ? "session-wheel is-dragging" : "session-wheel"}
      role="listbox"
      aria-label={label}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
    >
      <div ref={trackRef} className="session-wheel__track">
        <div className="session-wheel__pad" />
        {values.map((item) => {
          const quiet = past(item);
          return (
            <button
              key={item}
              type="button"
              role="option"
              aria-selected={item === value}
              data-value={item}
              className={`session-wheel__item${item === value ? " is-on" : ""}${quiet ? " is-past" : ""}`}
            >
              {pad2(item)}
            </button>
          );
        })}
        <div className="session-wheel__pad" />
      </div>
    </div>
  );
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
  const [calIndex, setCalIndex] = useState(0);
  const [hour, setHour] = useState(() => firstClock().hour);
  const [minute, setMinute] = useState(() => firstClock().minute);
  const clockRef = useRef({ hour, minute });
  clockRef.current = { hour, minute };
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
  const clock = clockLabel(hour, minute);
  const slot = times.find((item) => item.label === clock);
  const chosen = slot ? picked.includes(slot.start) : false;
  const atLimit = !chosen && picked.length >= SESSION_MAX_SLOTS;

  useLayoutEffect(() => {
    if (!open) return;
    let node: HTMLElement | null = null;
    let frame = 0;
    const pin = () => {
      const found = document.querySelector(".session-picker-dialog");
      if (!(found instanceof HTMLElement) || found.getBoundingClientRect().height < 1) return false;
      node = found;
      const top = Math.max(12, Math.round(found.getBoundingClientRect().top));
      found.style.top = `${top}px`;
      found.classList.add("is-pinned");
      return true;
    };
    if (!pin()) frame = requestAnimationFrame(() => pin());
    return () => {
      cancelAnimationFrame(frame);
      if (!node) return;
      node.style.top = "";
      node.classList.remove("is-pinned");
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const first = upcomingDays()[0];
    const next = first ? timesForDay(first.key).find((item) => !item.past) : undefined;
    setDay(first?.key ?? "");
    setCalIndex(0);
    if (next) {
      const [nextHour, nextMinute] = next.label.split(":");
      setHour(Number(nextHour));
      setMinute(Number(nextMinute));
    }
    setPicked([]);
    setError(null);
    setBusy(false);
    setConfirmOpen(false);
  }, [open]);

  useEffect(() => {
    if (!open || !active) return;
    const list = timesForDay(active);
    const current = list.find((item) => item.label === clockLabel(clockRef.current.hour, clockRef.current.minute));
    if (current && !current.past) return;
    const next = list.find((item) => !item.past);
    if (!next) return;
    const [nextHour, nextMinute] = next.label.split(":");
    setHour(Number(nextHour));
    setMinute(Number(nextMinute));
  }, [open, active]);

  function hourQuiet(item: number) {
    return times.filter((time) => time.label.startsWith(`${pad2(item)}:`)).every((time) => time.past);
  }

  function minuteQuiet(item: number) {
    const time = times.find((entry) => entry.label === clockLabel(hour, item));
    return !time || time.past;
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

  const takeLabel = !slot ? "Это время недоступно" : slot.past ? "Это время уже прошло" : atLimit ? `Уже ${SESSION_MAX_SLOTS} вариантов` : `Добавить ${clock}`;

  return (
    <Dialog open={open} onOpenChange={requestClose}>
      <DialogContent className="session-picker-dialog" aria-describedby={undefined}>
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
              Выбирайте до {SESSION_MAX_SLOTS} вариантов дат и времени.
            </p>
          </div>
          {shownMonth ? (
            <div className="session-picker__cal" role="group" aria-label="Календарь">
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
              <div key={`${shownMonth.year}-${shownMonth.month}`} className="session-picker__cal-grid">
                {monthCells(shownMonth.year, shownMonth.month).map((cell, index) =>
                  cell ? (
                    <button
                      key={cell.key}
                      type="button"
                      className={`session-picker__cal-day${cell.key === active ? " is-on" : ""}`}
                      disabled={!bookable.has(cell.key)}
                      aria-pressed={cell.key === active}
                      onClick={() => setDay(cell.key)}
                    >
                      {cell.day}
                    </button>
                  ) : (
                    <span key={`empty-${shownMonth.year}-${shownMonth.month}-${index}`} className="session-picker__cal-day is-empty" />
                  ),
                )}
              </div>
            </div>
          ) : null}
          <div className="session-wheels">
            <div className="session-wheels__labels">
              <span>Часы</span>
              <span>Минуты</span>
            </div>
            <div className={`session-wheels__frame${chosen ? " is-chosen" : ""}${!slot || slot.past ? " is-past" : ""}`}>
              <div className="session-wheels__lens" aria-hidden="true" />
              <TimeWheel label="Часы" values={HOURS} value={hour} onChange={setHour} past={hourQuiet} />
              <TimeWheel label="Минуты" values={MINUTES} value={minute} onChange={setMinute} past={minuteQuiet} />
            </div>
            <button
              type="button"
              className="session-wheels__take"
              disabled={chosen || !slot || slot.past || atLimit}
              onClick={() => slot && !chosen && toggle(slot.start)}
            >
              {takeLabel}
            </button>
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
