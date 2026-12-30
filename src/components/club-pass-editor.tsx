import { useEffect, useState } from "react";

import { CabinetModal } from "@/components/cabinet";
import { DialogCloseButton } from "@/components/dialog-close";
import { ClubAddPlus, ClubEditorFold, holdFold } from "@/components/club-fold";
import { passPriceParts } from "@/lib/messages/pass-card";
import { CLUB_PASS_LIMIT, clubPassBlank, clubPassIssue, newClubRowId, type ClubPass } from "@/lib/clubs/rules";

function blankPass(): ClubPass {
  return { id: newClubRowId(), title: "", price: "", oldPrice: "", period: "", note: "", featured: false };
}

function PassFace({ item }: { item: ClubPass }) {
  const { text, previous } = passPriceParts(item);
  const empty = !item.price && !item.period && !text;
  return (
    <>
      {item.featured ? <span className="pass-feature__mark" aria-hidden="true" /> : null}
      {item.price ? (
        <p className="club-pass-price">
          <b>{item.price} BYN</b>
          {previous ? <s>{previous} BYN</s> : null}
        </p>
      ) : null}
      {item.period ? <strong>{item.period}</strong> : null}
      {text ? <small>{text}</small> : null}
      {empty ? <strong>Новый абонемент</strong> : null}
    </>
  );
}

export function ClubPassEditor({
  id,
  title,
  passes,
  onChange,
}: {
  id?: string;
  title: string;
  passes: ClubPass[];
  onChange: (next: ClubPass[]) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [fresh, setFresh] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [issue, setIssue] = useState("");
  const open = passes.find((item) => item.id === openId) ?? null;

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
  }, [confirmRemove, fresh, open]);

  function patch(id: string, next: Partial<ClubPass>) {
    onChange(
      passes.map((item) => {
        if (item.id !== id) return item;
        const row = { ...item, ...next };
        if (!row.title.trim() && row.period.trim()) row.title = row.period;
        return row;
      }),
    );
  }

  function close() {
    if (fresh && open) {
      onChange(passes.filter((item) => item.id !== open.id));
      setIssue("");
      setConfirmRemove(false);
      setFresh(false);
      setOpenId(null);
      return;
    }
    if (open && !clubPassBlank(open)) {
      const nextIssue = clubPassIssue(open);
      if (nextIssue) {
        setIssue(nextIssue);
        return;
      }
    }
    if (open && clubPassBlank(open)) onChange(passes.filter((item) => item.id !== open.id));
    setIssue("");
    setConfirmRemove(false);
    setFresh(false);
    setOpenId(null);
  }

  function saveOpen() {
    if (open && !clubPassBlank(open)) {
      const nextIssue = clubPassIssue(open);
      if (nextIssue) {
        setIssue(nextIssue);
        return;
      }
    }
    if (open && clubPassBlank(open)) onChange(passes.filter((item) => item.id !== open.id));
    setIssue("");
    setConfirmRemove(false);
    setFresh(false);
    setOpenId(null);
  }

  function removeOpen() {
    if (!open) return;
    onChange(passes.filter((item) => item.id !== open.id));
    setConfirmRemove(false);
    setOpenId(null);
  }

  function add() {
    if (passes.length >= CLUB_PASS_LIMIT) return;
    const row = blankPass();
    onChange([...passes, row]);
    setIssue("");
    setFresh(true);
    setOpenId(row.id);
  }

  return (
    <ClubEditorFold
      id={id}
      title={title}
      aside={
        passes.length < CLUB_PASS_LIMIT ? (
          <ClubAddPlus
            label="Добавить абонемент"
            onClick={(event) => {
              holdFold(event);
              add();
            }}
          />
        ) : null
      }
    >
      <ul className="club-passes">
        {passes.map((item) => {
          const label = [item.price ? `${item.price} BYN` : "", item.period].filter(Boolean).join(", ");
          return (
            <li key={item.id}>
              <button
                type="button"
                className={item.featured ? "club-pass pass-feature" : "club-pass"}
                aria-haspopup="dialog"
                aria-label={label || "Новый абонемент"}
                onClick={() => {
                  setIssue("");
                  setFresh(false);
                  setOpenId(item.id);
                }}
              >
                <PassFace item={item} />
                <span className="club-pass__edit" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="M12 20h8" />
                    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z" />
                  </svg>
                </span>
              </button>
            </li>
          );
        })}
        {passes.length < CLUB_PASS_LIMIT ? (
          <li>
            <button type="button" className="club-pass club-pass--add" aria-label="Добавить абонемент" onClick={add}>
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
          <div className="club-pass-editor" role="dialog" aria-modal="true" aria-label="Абонемент">
            <button type="button" className="club-pass-editor__close" aria-label="Закрыть" onClick={close}>
              ×
            </button>
            <label>
              <span>Цена, BYN *</span>
              <input
                value={open.price}
                maxLength={40}
                required
                autoFocus
                onChange={(event) => patch(open.id, { price: event.target.value })}
              />
            </label>
            <label>
              <span>Старая цена</span>
              <input
                value={open.oldPrice ?? ""}
                maxLength={40}
                onChange={(event) => patch(open.id, { oldPrice: event.target.value })}
              />
            </label>
            <label>
              <span>Длительность *</span>
              <input
                value={open.period}
                maxLength={40}
                required
                onChange={(event) => patch(open.id, { period: event.target.value })}
              />
            </label>
            <label>
              <span>Описание</span>
              <textarea
                rows={4}
                maxLength={240}
                value={open.note}
                placeholder="Что входит"
                onChange={(event) => patch(open.id, { note: event.target.value })}
              />
            </label>
            <label className="club-pass-editor__sale">
              <input
                type="checkbox"
                checked={open.featured}
                onChange={(event) => patch(open.id, { featured: event.target.checked })}
              />
              <span>Акция</span>
            </label>
            {issue ? (
              <p className="cabinet-form__error" role="alert">
                {issue}
              </p>
            ) : null}
            <div className="club-pass-editor__actions">
              <button
                type="button"
                className="cabinet-form__submit"
                onClick={saveOpen}
              >
                Сохранить
              </button>
              {fresh ? (
                <button type="button" className="cabinet-form__ghost" onClick={close}>
                  Отмена
                </button>
              ) : (
                <button
                  type="button"
                  className="cabinet-form__ghost club-pass-editor__remove"
                  onClick={() => setConfirmRemove(true)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 7h16" />
                    <path d="M10 7V5h4v2" />
                    <path d="M6 7l1 13h10l1-13" />
                    <path d="M10 11v6M14 11v6" />
                  </svg>
                  Удалить абонемент
                </button>
              )}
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
            aria-labelledby="club-pass-remove-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton onClick={() => setConfirmRemove(false)} />
            <h2 id="club-pass-remove-title">Убрать абонемент?</h2>
            <p>
              Абонемент «{open.period.trim() || open.price.trim() || "Новый абонемент"}» пропадёт из
              списка.
            </p>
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
