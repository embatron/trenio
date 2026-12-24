import { useEffect, useState, type ReactNode } from "react";

import { CabinetModal } from "@/components/cabinet";
import { DialogCloseButton } from "@/components/dialog-close";
import { ClubAddPlus, ClubBlockSave, ClubEditorFold, holdFold } from "@/components/club-fold";
import { ClubTrainerCheck } from "@/components/club-trainer-sort";
import { UserAvatar } from "@/components/user-avatar";
import { CLUB_GROUP_LIMIT, clubGroupBlank, clubGroupIssue, newClubRowId, type ClubGroup } from "@/lib/clubs/rules";
import { SHORT_DAY, withCoaches, type ScheduleRow } from "@/lib/clubs/schedule";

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

export function ClubGroupEditor({
  id,
  title,
  children,
  groups,
  preview,
  trainers,
  onChange,
  onCommit,
  saving,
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
  onCommit: () => void;
  saving?: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [issue, setIssue] = useState("");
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
  }, [confirmRemove, groups, onChange, onCommit, open, openId, shown, stored]);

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
    onCommit();
  }

  function removeOpen() {
    if (!open) return;
    const base = stored ? groups : shown;
    onChange(base.filter((item) => item.id !== open.id));
    setConfirmRemove(false);
    setOpenId(null);
    onCommit();
  }

  function add() {
    if (baseRows().length >= CLUB_GROUP_LIMIT) return;
    const row = blankGroup();
    onChange([...baseRows(), row]);
    setIssue("");
    setOpenId(row.id);
  }

  function openRow(id: string) {
    if (!stored) onChange(shown);
    setIssue("");
    setOpenId(id);
  }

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
      <ul className="club-program">
        {shown.map((item, index) => {
            const face = faced[index];
            const selected = SHORT_DAY.flatMap((name, day) => {
              const start = item.starts[day];
              return start ? [`${name} ${start}`] : [];
            }).join(", ");
            return (
              <li key={item.id}>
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
              <span>Тренер (кто ведёт)</span>
              <button
                type="button"
                className={open.trainerSlug ? "club-group-editor__none" : "club-group-editor__none is-on"}
                onClick={() => {
                  patch(open.id, { trainerSlug: "" });
                }}
              >
                Не назначен
              </button>
              <ul className="club-trainer-cards club-trainer-cards--pick">
                {trainers.map((trainer) => {
                  const on = open.trainerSlug === trainer.slug;
                  return (
                    <li key={trainer.slug}>
                      <button
                        type="button"
                        className={on ? "is-on" : undefined}
                        aria-pressed={on}
                        onClick={() => {
                          patch(open.id, { trainerSlug: trainer.slug });
                        }}
                      >
                        <ClubTrainerCheck
                          checked={on}
                          label={on ? `${trainer.name}, ведёт группу` : `Назначить ${trainer.name}`}
                          onToggle={() => {
                            patch(open.id, { trainerSlug: on ? "" : trainer.slug });
                          }}
                        />
                        <UserAvatar name={trainer.name} src={trainer.photo} size={160} fit />
                        <span className="club-trainer-cards__name">{trainer.name}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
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
                disabled={saving}
                onClick={saveOpen}
              >
                {saving ? "Сохранение…" : "Сохранить"}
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
      <ClubBlockSave onSave={onCommit} pending={saving} />
    </ClubEditorFold>
  );
}
