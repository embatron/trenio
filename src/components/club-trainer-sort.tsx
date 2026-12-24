import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";

import { TrainerName } from "@/components/trainer-name";
import { UserAvatar } from "@/components/user-avatar";
import type { ClubTrainerCard } from "@/lib/clubs/trainers";

const DRAG_PX = 8;
const FOLLOW = 0.16;
const GLIDE_MS = 560;
const SETTLE_MS = 520;
const GLIDE = "cubic-bezier(0.16, 1, 0.3, 1)";

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type DragState = {
  slug: string;
  pointer: number;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  moved: boolean;
  order: ClubTrainerCard[];
  face: HTMLElement | null;
  item: HTMLElement | null;
};

export function ClubTrainerCheck({
  pending = false,
  checked,
  label,
  onToggle,
}: {
  pending?: boolean;
  checked?: boolean;
  label?: string;
  onToggle?: () => void;
}) {
  const on = checked ?? !pending;
  return (
    <input
      className="club-trainer-cards__check"
      type="checkbox"
      checked={on}
      readOnly={!onToggle}
      disabled={pending}
      tabIndex={onToggle ? 0 : -1}
      aria-label={label ?? (pending ? "Ждём ответа тренера" : on ? "Тренер активен" : "Тренер неактивен")}
      onPointerDown={(event) => {
        if (!onToggle) return;
        event.stopPropagation();
      }}
      onClick={(event) => {
        if (!onToggle) return;
        event.stopPropagation();
      }}
      onChange={() => {
        onToggle?.();
      }}
    />
  );
}

export function ClubTrainerLayout({
  layout,
  onChange,
}: {
  layout: "tiles" | "rows";
  onChange: (layout: "tiles" | "rows") => void;
}) {
  return (
    <div className="club-trainer-view" role="group" aria-label="Как показать тренеров">
      <button
        type="button"
        className={layout === "tiles" ? "is-on" : undefined}
        aria-pressed={layout === "tiles"}
        aria-label="Плиткой"
        onClick={() => onChange("tiles")}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
        </svg>
      </button>
      <button
        type="button"
        className={layout === "rows" ? "is-on" : undefined}
        aria-pressed={layout === "rows"}
        aria-label="Списком"
        onClick={() => onChange("rows")}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="5" cy="7" r="1.15" />
          <path d="M9 7h11" />
          <circle cx="5" cy="12" r="1.15" />
          <path d="M9 12h11" />
          <circle cx="5" cy="18" r="1.15" />
          <path d="M9 18h11" />
        </svg>
      </button>
    </div>
  );
}

export function ClubTrainerGrip() {
  return (
    <span className="club-trainer-cards__grip" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <circle cx="9" cy="7" r="1.15" />
        <circle cx="15" cy="7" r="1.15" />
        <circle cx="9" cy="12" r="1.15" />
        <circle cx="15" cy="12" r="1.15" />
        <circle cx="9" cy="17" r="1.15" />
        <circle cx="15" cy="17" r="1.15" />
      </svg>
    </span>
  );
}

export function ClubTrainerFace({
  trainer,
  drag = false,
  compact = false,
  onToggle,
}: {
  trainer: Pick<
    ClubTrainerCard,
    "name" | "firstName" | "lastName" | "avatarPath" | "linkStatus" | "status" | "createdSource"
  >;
  drag?: boolean;
  compact?: boolean;
  onToggle?: () => void;
}) {
  const pending = trainer.linkStatus === "pending";
  const clubCreated = trainer.createdSource === "branch_created";
  const checked = pending
    ? false
    : clubCreated
      ? trainer.status === "published"
      : trainer.linkStatus === "active";
  return (
    <>
      {drag ? <ClubTrainerGrip /> : null}
      <ClubTrainerCheck pending={pending} checked={checked} onToggle={onToggle} />
      <UserAvatar name={trainer.name} src={trainer.avatarPath} size={compact ? 44 : 160} fit={!compact} />
      <TrainerName firstName={trainer.firstName} lastName={trainer.lastName} empty={trainer.name} />
    </>
  );
}

export function ClubTrainerSortGrid({
  trainers,
  canDrag,
  layout = "tiles",
  onReorder,
  onDrop,
  renderCard,
  add,
}: {
  trainers: ClubTrainerCard[];
  canDrag: boolean;
  layout?: "tiles" | "rows";
  onReorder: (next: ClubTrainerCard[]) => void;
  onDrop?: (next: ClubTrainerCard[]) => void;
  renderCard: (trainer: ClubTrainerCard) => ReactNode;
  add?: ReactNode;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const drag = useRef<DragState | null>(null);
  const skipClick = useRef(false);
  const trainersRef = useRef(trainers);
  const reorderRef = useRef(onReorder);
  const dropRef = useRef(onDrop);
  const [dragging, setDragging] = useState("");
  trainersRef.current = trainers;
  reorderRef.current = onReorder;
  dropRef.current = onDrop;

  function onPointerDown(event: ReactPointerEvent<HTMLLIElement>, slug: string) {
    skipClick.current = false;
    if (!canDrag || event.button !== 0) return;
    const item = event.currentTarget;
    const rect = item.getBoundingClientRect();
    drag.current = {
      slug,
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      moved: false,
      order: trainersRef.current,
      face: null,
      item: null,
    };
  }

  useEffect(() => {
    let frame = 0;
    const shown = { x: 0, y: 0, tilt: 0 };
    const target = { x: 0, y: 0 };

    function parts(slug: string) {
      const item = listRef.current?.querySelector<HTMLElement>(`[data-trainer-slug="${CSS.escape(slug)}"]`);
      const face = item?.querySelector<HTMLElement>(":scope > a, :scope > span:not(.club-trainer-cards__ghost), :scope > button");
      return { item: item ?? null, face: face ?? null };
    }

    function clearFace(face: HTMLElement | null) {
      if (!face) return;
      face.style.position = "";
      face.style.left = "";
      face.style.top = "";
      face.style.width = "";
      face.style.zIndex = "";
      face.style.pointerEvents = "";
      face.style.transform = "";
      face.style.boxShadow = "";
    }

    function holdFace(state: DragState) {
      const { item, face } = parts(state.slug);
      if (!item || !face) return;
      if (state.item && state.item !== item) state.item.style.minHeight = "";
      if (state.face && state.face !== face) clearFace(state.face);
      state.item = item;
      state.face = face;
      const height = state.item.style.minHeight || `${item.getBoundingClientRect().height}px`;
      item.style.minHeight = height;
      face.style.position = "fixed";
      face.style.left = "0";
      face.style.top = "0";
      face.style.width = `${item.getBoundingClientRect().width}px`;
      face.style.zIndex = "40";
      face.style.pointerEvents = "none";
      face.style.boxShadow = "0 22px 48px rgba(20, 16, 16, 0.22)";
    }

    function paint() {
      const state = drag.current;
      if (!state?.moved) return;
      holdFace(state);
      const calm = prefersReducedMotion();
      const mix = calm ? 1 : FOLLOW;
      shown.x += (target.x - shown.x) * mix;
      shown.y += (target.y - shown.y) * mix;
      const aim = calm ? 0 : Math.max(-7, Math.min(7, (target.x - shown.x) * 0.045));
      shown.tilt += (aim - shown.tilt) * (calm ? 1 : 0.18);
      if (state.face) {
        state.face.style.transform = `translate3d(${shown.x}px, ${shown.y}px, 0) scale(${calm ? 1 : 1.06}) rotate(${shown.tilt}deg)`;
      }
      frame = requestAnimationFrame(paint);
    }

    function glide(before: Map<string, DOMRect>, slug: string) {
      const list = listRef.current;
      if (!list || prefersReducedMotion()) return;
      for (const item of list.querySelectorAll<HTMLElement>("[data-trainer-slug]")) {
        const key = item.dataset.trainerSlug ?? "";
        const first = before.get(key);
        if (!first) continue;
        const last = item.getBoundingClientRect();
        const dx = first.left - last.left;
        const dy = first.top - last.top;
        if (!dx && !dy) continue;
        const node = key === slug ? item.querySelector<HTMLElement>(".club-trainer-cards__ghost") : item;
        node?.animate(
          [{ transform: `translate3d(${dx}px, ${dy}px, 0)` }, { transform: "translate3d(0, 0, 0)" }],
          { duration: GLIDE_MS, easing: GLIDE },
        );
      }
    }

    function cardAt(x: number, y: number, slug: string) {
      const list = listRef.current;
      if (!list) return "";
      const listBox = list.getBoundingClientRect();
      for (const item of list.querySelectorAll<HTMLElement>("[data-trainer-slug]")) {
        const key = item.dataset.trainerSlug ?? "";
        if (!key || key === slug) continue;
        const left = listBox.left + item.offsetLeft;
        const top = listBox.top + item.offsetTop;
        if (x >= left && x <= left + item.offsetWidth && y >= top && y <= top + item.offsetHeight) return key;
      }
      return "";
    }

    function moveTo(slug: string, over: string) {
      const state = drag.current;
      if (!state || !over || over === slug) return;
      const from = state.order.findIndex((row) => row.slug === slug);
      const to = state.order.findIndex((row) => row.slug === over);
      if (from < 0 || to < 0 || from === to) return;
      const next = [...state.order];
      const [row] = next.splice(from, 1);
      if (!row) return;
      next.splice(to, 0, row);
      state.order = next;
      const before = new Map<string, DOMRect>();
      const list = listRef.current;
      if (list) {
        for (const item of list.querySelectorAll<HTMLElement>("[data-trainer-slug]")) {
          before.set(item.dataset.trainerSlug ?? "", item.getBoundingClientRect());
        }
      }
      flushSync(() => reorderRef.current(next));
      requestAnimationFrame(() => requestAnimationFrame(() => glide(before, slug)));
    }

    function settle(state: DragState) {
      const { item, face } = parts(state.slug);
      if (!item || !face || prefersReducedMotion()) {
        clearFace(state.face);
        if (state.item) state.item.style.minHeight = "";
        document.documentElement.classList.remove("is-trainer-drag");
        setDragging("");
        return;
      }
      const slot = item.getBoundingClientRect();
      const animation = face.animate(
        [
          { transform: face.style.transform || `translate3d(${shown.x}px, ${shown.y}px, 0) scale(1.06)` },
          { transform: `translate3d(${slot.left}px, ${slot.top}px, 0) scale(1) rotate(0deg)` },
        ],
        { duration: SETTLE_MS, easing: GLIDE, fill: "forwards" },
      );
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearFace(face);
        item.style.minHeight = "";
        animation.cancel();
        document.documentElement.classList.remove("is-trainer-drag");
        setDragging("");
      };
      animation.onfinish = finish;
      animation.oncancel = finish;
    }

    function onPointerMove(event: PointerEvent) {
      const state = drag.current;
      if (!state || state.pointer !== event.pointerId) return;
      const dx = event.clientX - state.startX;
      const dy = event.clientY - state.startY;
      if (!state.moved) {
        if (Math.hypot(dx, dy) < DRAG_PX) return;
        state.moved = true;
        skipClick.current = true;
        const rect = parts(state.slug).item?.getBoundingClientRect();
        shown.x = rect?.left ?? event.clientX - state.offsetX;
        shown.y = rect?.top ?? event.clientY - state.offsetY;
        shown.tilt = 0;
        target.x = shown.x;
        target.y = shown.y;
        document.documentElement.classList.add("is-trainer-drag");
        setDragging(state.slug);
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(paint);
      }
      target.x = event.clientX - state.offsetX;
      target.y = event.clientY - state.offsetY;
      moveTo(state.slug, cardAt(event.clientX, event.clientY, state.slug));
    }

    function onPointerUp(event: PointerEvent) {
      const state = drag.current;
      if (!state || state.pointer !== event.pointerId) return;
      const moved = state.moved;
      const next = state.order;
      cancelAnimationFrame(frame);
      drag.current = null;
      if (!moved) return;
      skipClick.current = true;
      settle(state);
      dropRef.current?.(next);
    }

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      cancelAnimationFrame(frame);
      document.documentElement.classList.remove("is-trainer-drag");
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, []);

  return (
    <ul className={layout === "rows" ? "club-trainer-cards is-rows" : "club-trainer-cards"} ref={listRef}>
      {trainers.map((trainer) => (
        <li
          key={trainer.id}
          data-trainer-slug={trainer.slug}
          className={dragging === trainer.slug ? "is-dragging" : undefined}
          onPointerDown={(event) => onPointerDown(event, trainer.slug)}
          onDragStart={(event) => event.preventDefault()}
          onClickCapture={(event) => {
            if (!skipClick.current) return;
            event.preventDefault();
            event.stopPropagation();
            skipClick.current = false;
          }}
        >
          <span className="club-trainer-cards__ghost" aria-hidden="true" />
          {renderCard(trainer)}
        </li>
      ))}
      {add}
    </ul>
  );
}
