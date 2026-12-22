import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";

import { TrainerName } from "@/components/trainer-name";
import { UserAvatar } from "@/components/user-avatar";
import type { ClubTrainerCard } from "@/lib/clubs/trainers";

const DRAG_PX = 8;

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function ClubTrainerCheck({ pending = false }: { pending?: boolean }) {
  return (
    <input
      className="club-trainer-cards__check"
      type="checkbox"
      checked={!pending}
      readOnly
      tabIndex={-1}
      aria-label={pending ? "Ждём ответа тренера" : "Привязан к клубу"}
    />
  );
}

export function ClubTrainerFace({
  trainer,
}: {
  trainer: Pick<ClubTrainerCard, "name" | "firstName" | "lastName" | "avatarPath" | "linkStatus">;
}) {
  return (
    <>
      <ClubTrainerCheck pending={trainer.linkStatus === "pending"} />
      <UserAvatar name={trainer.name} src={trainer.avatarPath} size={48} />
      <TrainerName firstName={trainer.firstName} lastName={trainer.lastName} empty={trainer.name} />
    </>
  );
}

export function ClubTrainerSortGrid({
  trainers,
  canDrag,
  onReorder,
  onDrop,
  renderCard,
  add,
}: {
  trainers: ClubTrainerCard[];
  canDrag: boolean;
  onReorder: (next: ClubTrainerCard[]) => void;
  onDrop?: (next: ClubTrainerCard[]) => void;
  renderCard: (trainer: ClubTrainerCard) => ReactNode;
  add?: ReactNode;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const drag = useRef<{
    slug: string;
    pointer: number;
    startX: number;
    startY: number;
    moved: boolean;
    order: ClubTrainerCard[];
  } | null>(null);
  const skipClick = useRef(false);
  const [dragging, setDragging] = useState("");

  function cardAt(x: number, y: number) {
    const node = document.elementFromPoint(x, y);
    const item = node instanceof Element ? node.closest("[data-trainer-slug]") : null;
    return item instanceof HTMLElement ? (item.dataset.trainerSlug ?? "") : "";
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
    const list = listRef.current;
    const before = new Map<string, DOMRect>();
    if (list && !prefersReducedMotion()) {
      for (const item of list.querySelectorAll<HTMLElement>("[data-trainer-slug]")) {
        before.set(item.dataset.trainerSlug ?? "", item.getBoundingClientRect());
      }
    }
    onReorder(next);
    if (!list || prefersReducedMotion()) return;
    requestAnimationFrame(() => {
      for (const item of list.querySelectorAll<HTMLElement>("[data-trainer-slug]")) {
        const slugKey = item.dataset.trainerSlug ?? "";
        const first = before.get(slugKey);
        if (!first) continue;
        const last = item.getBoundingClientRect();
        const dx = first.left - last.left;
        const dy = first.top - last.top;
        if (!dx && !dy) continue;
        item.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }],
          { duration: 220, easing: "ease" },
        );
      }
    });
  }

  function onPointerDown(event: PointerEvent<HTMLLIElement>, slug: string) {
    skipClick.current = false;
    if (!canDrag || event.button !== 0) return;
    drag.current = {
      slug,
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      order: trainers,
    };
  }

  useEffect(() => {
    function onPointerMove(event: globalThis.PointerEvent) {
      const state = drag.current;
      if (!state || state.pointer !== event.pointerId) return;
      const dx = event.clientX - state.startX;
      const dy = event.clientY - state.startY;
      if (!state.moved && Math.hypot(dx, dy) < DRAG_PX) return;
      state.moved = true;
      skipClick.current = true;
      setDragging(state.slug);
      moveTo(state.slug, cardAt(event.clientX, event.clientY));
    }

    function onPointerUp(event: globalThis.PointerEvent) {
      const state = drag.current;
      if (!state || state.pointer !== event.pointerId) return;
      const moved = state.moved;
      const next = state.order;
      drag.current = null;
      setDragging("");
      if (moved) {
        skipClick.current = true;
        onDrop?.(next);
      }
    }

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  });

  return (
    <ul className="club-trainer-cards" ref={listRef}>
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
          {renderCard(trainer)}
        </li>
      ))}
      {add}
    </ul>
  );
}
