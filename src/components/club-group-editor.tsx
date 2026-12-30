import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";

import { CabinetModal } from "@/components/cabinet";
import { DialogCloseButton } from "@/components/dialog-close";
import { ClubAddPlus, ClubEditorFold, holdFold } from "@/components/club-fold";
import { ClubTrainerGrip } from "@/components/club-trainer-sort";
import { UserAvatar } from "@/components/user-avatar";
import { CLUB_GROUP_LIMIT, clubGroupBlank, clubGroupIssue, newClubRowId, type ClubGroup } from "@/lib/clubs/rules";
import { SHORT_DAY, withCoaches, type ScheduleRow } from "@/lib/clubs/schedule";

const DRAG_PX = 8;

function blankGroup(): ClubGroup {
  return {
    id: newClubRowId(),
    title: "",
    starts: ["", "", "", "", "", "", ""],
    trainerSlug: "",
  };
}

function toRow(item: ClubGroup): ScheduleRow {
  return {
    title: item.title || "Новая группа",
    starts: item.starts.map((start) => start || null),
    trainerSlug: item.trainerSlug,
  };
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function ClubGroupEditor({
  id,
  title,
  children,
  groups,
  preview,
  trainers,
  onChange,
}: {
  id?: string;
  title: string;
  children?: ReactNode;
  groups: ClubGroup[];
  preview: ScheduleRow[];
  trainers: Array<{
    slug: string;
    name: string;
    firstName?: string;
    lastName?: string;
    photo: string;
    sports?: Array<{ label: string }>;
  }>;
  onChange: (next: ClubGroup[]) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [issue, setIssue] = useState("");
  const [dragging, setDragging] = useState("");
  const listRef = useRef<HTMLUListElement>(null);
  const drag = useRef<{ id: string; pointer: number; y: number; moved: boolean } | null>(null);
  const skipOpen = useRef(false);
  const rowsRef = useRef<ClubGroup[]>([]);
  const onChangeRef = useRef(onChange);
  const stored = groups.length > 0;
  const shown = stored
    ? groups
    : preview.map((row, index) => ({
        id: `preview-${index}`,
        title: row.title,
        starts: row.starts.map((start) => start ?? "") as ClubGroup["starts"],
        trainerSlug: row.trainerSlug ?? "",
      }));
  const open = shown.find((item) => item.id === openId) ?? null;
  const faced = withCoaches(shown.map(toRow), trainers);
  const timeMissing = Boolean(open && !clubGroupBlank(open) && open.starts.every((start) => !start.trim()));
  const canDrag = shown.length > 1;
  rowsRef.current = stored ? groups : shown;
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (confirmRemove) {
        setConfirmRemove(false);
        return;
      }
      close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmRemove, groups, onChange, open, openId, shown, stored]);

  useEffect(() => {
    function rowAt(y: number, current: string) {
      const list = listRef.current;
      if (!list) return "";
      for (const item of list.querySelectorAll<HTMLElement>("[data-group-id]")) {
        const key = item.dataset.groupId ?? "";
        if (!key || key === current) continue;
        const box = item.getBoundingClientRect();
        if (y >= box.top && y <= box.bottom) return key;
      }
      return "";
    }

    function moveGroup(fromId: string, toId: string) {
      const rows = rowsRef.current;
      const from = rows.findIndex((row) => row.id === fromId);
      const to = rows.findIndex((row) => row.id === toId);
      if (from < 0 || to < 0 || from === to) return;
      const next = [...rows];
      const [row] = next.splice(from, 1);
      if (!row) return;
      next.splice(to, 0, row);
      rowsRef.current = next;
      const before = new Map<string, DOMRect>();
      const list = listRef.current;
      if (list) {
        for (const item of list.querySelectorAll<HTMLElement>("[data-group-id]")) {
          before.set(item.dataset.groupId ?? "", item.getBoundingClientRect());
        }
      }
      flushSync(() => onChangeRef.current(next));
      if (prefersReducedMotion() || !list) return;
      requestAnimationFrame(() => {
        for (const item of list.querySelectorAll<HTMLElement>("[data-group-id]")) {
          const key = item.dataset.groupId ?? "";
          if (key === fromId) continue;
          const first = before.get(key);
          if (!first) continue;
          const last = item.getBoundingClientRect();
          const dy = first.top - last.top;
          if (!dy) continue;
          item.animate(
            [{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }],
            { duration: 220, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
          );
        }
      });
    }

    function onPointerMove(event: PointerEvent) {
      const state = drag.current;
      if (!state || state.pointer !== event.pointerId) return;
      if (!state.moved && Math.abs(event.clientY - state.y) < DRAG_PX) return;
      if (!state.moved) {
        state.moved = true;
        skipOpen.current = true;
        setDragging(state.id);
        document.documentElement.classList.add("is-group-drag");
      }
      const over = rowAt(event.clientY, state.id);
      if (over) moveGroup(state.id, over);
    }

    function onPointerUp(event: PointerEvent) {
      const state = drag.current;
      if (!state || state.pointer !== event.pointerId) return;
      drag.current = null;
      document.documentElement.classList.remove("is-group-drag");
      setDragging("");
      if (state.moved) skipOpen.current = true;
    }

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      document.documentElement.classList.remove("is-group-drag");
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, []);

  function baseRows() {
    return stored ? groups : shown;
  }

  function patch(id: string, next: Partial<ClubGroup>) {
    onChange(
      baseRows().map((item) => {
        if (item.id !== id) return item;
        return { ...item, ...next, starts: next.starts ?? item.starts };
      }),
    );
  }

  function close() {
    const base = baseRows();
    const current = base.find((item) => item.id === openId);
    if (current && !clubGroupBlank(current)) {
      const nextIssue = clubGroupIssue(current);
      if (nextIssue) {
        setIssue(nextIssue);
        return;
      }
    }
    if (current && clubGroupBlank(current)) onChange(base.filter((item) => item.id !== current.id));
    else if (!stored) onChange(base);
    setIssue("");
    setConfirmRemove(false);
    setOpenId(null);
  }

  function saveOpen() {
    const current = baseRows().find((item) => item.id === openId);
    if (current && !clubGroupBlank(current)) {
      const nextIssue = clubGroupIssue(current);
      if (nextIssue) {
        setIssue(nextIssue);
        return;
      }
    }
    if (current && clubGroupBlank(current)) onChange(baseRows().filter((item) => item.id !== current.id));
    else if (!stored) onChange(baseRows());
    setIssue("");
    setConfirmRemove(false);
    setOpenId(null);
  }

  function removeOpen() {
    if (!open) return;
    const base = stored ? groups : shown;
    onChange(base.filter((item) => item.id !== open.id));
    setConfirmRemove(false);
    setOpenId(null);
  }

  function add() {
    if (baseRows().length >= CLUB_GROUP_LIMIT) return;
    const row = blankGroup();
    onChange([...baseRows(), row]);
    setIssue("");
    setOpenId(row.id);
  }

  function openRow(id: string) {
    if (skipOpen.current) {
      skipOpen.current = false;
      return;
    }
    if (!stored) onChange(shown);
    setIssue("");
    setOpenId(id);
  }

  function beginDrag(event: ReactPointerEvent<HTMLButtonElement>, groupId: string) {
    if (!canDrag || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: groupId, pointer: event.pointerId, y: event.clientY, moved: false };
  }

  const assignedMissing = Boolean(open?.trainerSlug && !trainers.some((trainer) => trainer.slug === open.trainerSlug));

  return (
    <ClubEditorFold
      id={id}
      title={title}
      aside={
        baseRows().length < CLUB_GROUP_LIMIT ? (
          <ClubAddPlus
            label="Добавить группу"
            onClick={(event) => {
              holdFold(event);
              add();
            }}
          />
        ) : null
      }
    >
      {children}
      <ul className="club-program" ref={listRef}>
        {shown.map((item, index) => {
            const face = faced[index];
            const selected = SHORT_DAY.flatMap((name, day) => {
              const start = item.starts[day];
              return start ? [`${name} ${start}`] : [];
            }).join(", ");
            return (
              <li
                key={item.id}
                data-group-id={item.id}
                className={dragging === item.id ? "is-dragging" : undefined}
              >
                {canDrag ? (
                  <button
                    type="button"
                    className="club-program__grip"
                    aria-label={`Перетащить ${item.title || "группу"}`}
                    onPointerDown={(event) => beginDrag(event, item.id)}
                    onClick={(event) => event.preventDefault()}
                  >
                    <ClubTrainerGrip />
                  </button>
                ) : null}
                <button
                  type="button"
                  className="club-group"
                  aria-haspopup="dialog"
                  aria-label={
                    selected
                      ? `${face?.title ?? item.title}, ${selected}`
                      : face?.title || "Новая группа"
                  }
                  onClick={() => openRow(item.id)}
                >
                  <span className="club-group__lead">
                    <span className="club-group__name">{item.title || "Новая группа"}</span>
                    {face?.coach ? (
                      <span className="club-group__coach">
                        <UserAvatar name={face.coach.name} src={face.coach.photo} size={32} />
                        <span>{face.coach.name}</span>
                      </span>
                    ) : null}
                  </span>
                  <span className="club-group__days" aria-hidden="true">
                    {SHORT_DAY.map((name, day) => {
                      const start = item.starts[day];
                      return (
                        <span key={name} className={start ? "club-day is-on" : "club-day"}>
                          <span>{name}</span>
                          {start ? <span className="club-day__time">{start}</span> : null}
                        </span>
                      );
                    })}
                  </span>
                </button>
              </li>
            );
          })}
        {baseRows().length < CLUB_GROUP_LIMIT ? (
          <li>
            <button type="button" className="club-program__add" aria-label="Добавить группу" onClick={add}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
          </li>
        ) : null}
      </ul>
      {open ? (
        <CabinetModal
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <div className="club-group-editor" role="dialog" aria-modal="true" aria-label="Группа">
            <button
              type="button"
              className="club-group-editor__close"
              aria-label="Закрыть"
              onClick={close}
            >
              ×
            </button>
            <label>
              <span>Название группы *</span>
              <input
                value={open.title}
                maxLength={80}
                required
                autoFocus
                onChange={(event) => patch(open.id, { title: event.target.value })}
              />
            </label>
            <div className="club-group-editor__coach">
              <span>Тренер (кто ведёт) *</span>
              {trainers.length === 0 ? (
                <p className="cabinet-note">Сначала поставьте активного тренера на эту страницу клуба.</p>
              ) : (
                <ul className="club-group-editor__trainers" role="listbox" aria-label="Тренер группы" aria-required="true">
                  {trainers.map((trainer) => {
                    const on = open.trainerSlug === trainer.slug;
                    return (
                      <li key={trainer.slug}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={on}
                          className={on ? "club-group-editor__trainer is-on" : "club-group-editor__trainer"}
                          onClick={() => patch(open.id, { trainerSlug: trainer.slug })}
                        >
                          <UserAvatar name={trainer.name} src={trainer.photo} size={36} />
                          <span>{trainer.name}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              {assignedMissing ? (
                <p className="cabinet-form__error" role="alert">
                  Этот тренер больше не стоит на странице клуба. Выберите другого.
                </p>
              ) : null}
            </div>
            <div className="club-group-editor__days">
              {SHORT_DAY.map((name, day) => (
                <label key={name}>
                  <span>{name}</span>
                  <input
                    value={open.starts[day]}
                    maxLength={5}
                    inputMode="numeric"
                    placeholder="19:00"
                    aria-label={`${name}, время начала`}
                    onChange={(event) => {
                      const starts = [...open.starts] as ClubGroup["starts"];
                      starts[day] = event.target.value;
                      patch(open.id, { starts });
                    }}
                  />
                </label>
              ))}
            </div>
            {timeMissing ? (
              <p className="cabinet-form__error" role="alert">
                Время нужно хотя бы в один день.
              </p>
            ) : null}
            {issue && issue !== "Укажите время хотя бы в один день." ? (
              <p className="cabinet-form__error" role="alert">
                {issue}
              </p>
            ) : null}
            <div className="club-group-editor__actions">
              <button
                type="button"
                className="cabinet-form__submit"
                onClick={saveOpen}
              >
                Сохранить
              </button>
              <button
                type="button"
                className="cabinet-form__ghost club-group-editor__remove"
                onClick={() => setConfirmRemove(true)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 7h16" />
                  <path d="M10 7V5h4v2" />
                  <path d="M6 7l1 13h10l1-13" />
                  <path d="M10 11v6M14 11v6" />
                </svg>
                Удалить из расписания
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
      {open && confirmRemove ? (
        <CabinetModal onClick={() => setConfirmRemove(false)}>
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="club-group-remove-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton onClick={() => setConfirmRemove(false)} />
            <h2 id="club-group-remove-title">Убрать группу?</h2>
            <p>Группа «{open.title.trim() || "Новая группа"}» пропадёт из расписания.</p>
            <div className="cabinet-modal__actions">
              <button type="button" className="cabinet-form__submit" onClick={removeOpen}>
                Убрать
              </button>
              <button
                type="button"
                className="cabinet-form__ghost"
                onClick={() => setConfirmRemove(false)}
              >
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
    </ClubEditorFold>
  );
}
