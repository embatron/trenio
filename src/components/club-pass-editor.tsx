import { useEffect, useState } from "react";

import { CabinetModal } from "@/components/cabinet";
import { passNoteParts } from "@/lib/messages/pass-card";
import { CLUB_PASS_LIMIT, type ClubPass } from "@/lib/clubs/rules";

function blankPass(): ClubPass {
  return { id: crypto.randomUUID(), title: "", price: "", period: "", note: "", featured: false };
}

function PassFace({ item }: { item: ClubPass }) {
  const { text, previous } = passNoteParts(item.note);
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
  passes,
  onChange,
  onCommit,
}: {
  passes: ClubPass[];
  onChange: (next: ClubPass[]) => void;
  onCommit: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = passes.find((item) => item.id === openId) ?? null;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function patch(id: string, next: Partial<ClubPass>, commit = false) {
    onChange(
      passes.map((item) => {
        if (item.id !== id) return item;
        const row = { ...item, ...next };
        if (!row.title.trim() && row.period.trim()) row.title = row.period;
        return row;
      }),
    );
    if (commit) onCommit();
  }

  function close() {
    if (open && !open.price.trim() && !open.period.trim() && !open.note.trim()) {
      onChange(passes.filter((item) => item.id !== open.id));
    }
    setOpenId(null);
    onCommit();
  }

  function add() {
    if (passes.length >= CLUB_PASS_LIMIT) return;
    const row = blankPass();
    onChange([...passes, row]);
    setOpenId(row.id);
  }

  return (
    <>
      {passes.length > 0 ? (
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
                  onClick={() => setOpenId(item.id)}
                >
                  <PassFace item={item} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {passes.length < CLUB_PASS_LIMIT ? (
        <button type="button" className="cabinet-form__ghost" onClick={add}>
          Добавить абонемент
        </button>
      ) : null}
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
              <span>Цена, BYN</span>
              <input
                value={open.price}
                maxLength={40}
                autoFocus
                onChange={(event) => patch(open.id, { price: event.target.value })}
                onBlur={() => onCommit()}
              />
            </label>
            <label>
              <span>Длительность</span>
              <input
                value={open.period}
                maxLength={40}
                onChange={(event) => patch(open.id, { period: event.target.value })}
                onBlur={() => onCommit()}
              />
            </label>
            <label>
              <span>Описание</span>
              <textarea
                rows={4}
                maxLength={240}
                value={open.note}
                placeholder="Что входит. Старая цена: Было 240 BYN"
                onChange={(event) => patch(open.id, { note: event.target.value })}
                onBlur={() => onCommit()}
              />
            </label>
            <div className="club-pass-editor__actions">
              <button
                type="button"
                className={open.featured ? "club-pass-flag is-on" : "club-pass-flag"}
                aria-pressed={open.featured}
                onClick={() => patch(open.id, { featured: !open.featured }, true)}
              >
                Рекомендуем
              </button>
              <button
                type="button"
                className="cabinet-form__ghost"
                onClick={() => {
                  onChange(passes.filter((item) => item.id !== open.id));
                  setOpenId(null);
                  onCommit();
                }}
              >
                Убрать
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
    </>
  );
}
