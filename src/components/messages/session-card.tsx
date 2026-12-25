import { useEffect, useRef, useState } from "react";

import { ScheduleMarks } from "@/components/messages/book-session";
import { SessionPicker } from "@/components/messages/session-picker";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { authErrorMessage } from "@/lib/auth/errors";
import type { SessionCardDto, SessionLine } from "@/lib/messages/sessions";

const LINE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: "var(--icon-stroke)",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function Mark({ kind }: { kind: "yes" | "no" }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {kind === "yes" ? (
        <path d="M5 12l5 5L20 7" style={LINE} />
      ) : (
        <>
          <path d="M7 7l10 10" style={LINE} />
          <path d="M17 7L7 17" style={LINE} />
        </>
      )}
    </svg>
  );
}

const POPUP_CSS = `
.session-picker-dialog[data-state="open"] { background: #fff; opacity: 1; animation: none; }
.session-picker-dialog .session-picker__head { padding: 0 36px 0 0; text-align: left; }
.session-picker-dialog .session-picker__head h2 { text-align: left; }
.session-confirm { display: grid; gap: 12px; }
.session-confirm p { margin: 0; font-size: 14px; color: var(--muted); }
.session-confirm ul { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
.session-confirm li {
  display: block; margin: 0; padding: 2px 0 2px 8px; border-radius: 0;
  border-left: 2px solid rgba(var(--dark-rgb), 0.22);
  background: transparent; color: var(--muted); font-size: 14px; line-height: 1.35; text-align: left;
}
.session-confirm__actions { display: grid; gap: 8px; }
.session-confirm__actions.is-pair { grid-template-columns: 1fr 1fr; }
.session-confirm__back { min-height: 48px; border: 1px solid var(--line); border-radius: 999px; background: var(--white); color: var(--dark); font: inherit; font-size: 14px; cursor: pointer; }
.session-picker__send { width: 100%; min-height: 48px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: 14px; font-weight: var(--fw-title); cursor: pointer; }
.session-confirm__alt { min-height: 48px; border: 1px solid var(--primary); border-radius: 999px; background: var(--white); color: var(--primary-dark); font: inherit; font-size: 14px; cursor: pointer; }
.session-card__cancel { margin-top: 8px; min-height: 44px; padding: 0 14px; border: 1px solid var(--line); border-radius: 999px; background: #fff; color: var(--dark); font: inherit; font-size: 14px; cursor: pointer; }
.session-picker__send:disabled, .session-confirm__back:disabled, .session-confirm__alt:disabled { opacity: 0.5; cursor: default; }
.session-confirm .session-card__week { display: grid; gap: 8px; min-width: 0; }
.session-confirm textarea {
  width: 100%; min-height: 72px; max-height: 140px; resize: vertical; box-sizing: border-box;
  padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px;
  background: #fff; color: var(--dark); font: inherit; font-size: 15px; line-height: 1.4;
}
@media (max-width: 767px) {
  .session-confirm textarea { font-size: 16px; }
}
`;

export function SessionCard({
  session,
  onConfirm,
  onDecline,
  onCounter,
  onCancel,
}: {
  session: SessionCardDto;
  onConfirm?: (start: string, note?: string) => Promise<void>;
  onDecline?: (start: string, note?: string) => Promise<void>;
  onCounter?: (start: string, slots: string[]) => Promise<void>;
  onCancel?: (note?: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [confirmStart, setConfirmStart] = useState<string | null>(null);
  const [declineStart, setDeclineStart] = useState<string | null>(null);
  const [counterStart, setCounterStart] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [decisionNote, setDecisionNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!confirmStart) return;
    const frame = window.requestAnimationFrame(() => {
      const field = noteRef.current;
      if (!field) return;
      field.focus();
      const end = field.value.length;
      field.setSelectionRange(end, end);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [confirmStart]);
  const lines: SessionLine[] = session.lines?.length
    ? session.lines
    : session.slots.map((slot) => ({
      start: slot.start,
      label: slot.label,
      struck: session.status === "declined" || session.status === "cancelled",
      yours: session.yours,
      nest: false,
      past: false,
    }));
  const confirming = lines.find((line) => line.start === confirmStart && !line.struck) ?? null;
  const declining = lines.find((line) => line.start === declineStart && !line.struck) ?? null;
  const week = session.week;
  const weekStarts = week?.map((item) => item.time) ?? [];
  const closed = session.status === "confirmed" || session.status === "declined" || session.status === "cancelled";

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(authErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`session-card is-${session.status}${session.yours ? " is-yours" : ""}`}>
      {closed ? null : <p className="session-card__state">{session.headline || session.waitLabel}</p>}
      {session.note ? <p className="session-card__note">{session.note}</p> : null}
      {week ? (
        session.yours && onConfirm ? (
          <div className={`session-card__week-row has-marks${session.status === "declined" ? " is-struck" : ""}`}>
            <span className={`session-card__week${session.status === "declined" ? " is-struck" : ""}`}>
              <ScheduleMarks starts={weekStarts} />
            </span>
            <span className="session-card__marks">
              <button
                type="button"
                className="session-card__mark is-yes"
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setDecisionNote("Ваша запись принята!");
                  setConfirmStart("week");
                }}
              >
                <Mark kind="yes" />
                Принять
              </button>
              {onDecline ? (
                <button
                  type="button"
                  className="session-card__mark is-no"
                  disabled={busy}
                  onClick={() => {
                    setError(null);
                    setDecisionNote("");
                    setDeclineStart("week");
                  }}
                >
                  <Mark kind="no" />
                  Отклонить
                </button>
              ) : null}
            </span>
          </div>
        ) : (
          <div className={`session-card__week${session.status === "declined" ? " is-struck" : ""}`}>
            <ScheduleMarks starts={weekStarts} />
          </div>
        )
      ) : (
      <ul className="session-card__slots">
        {lines.map((line, index) => {
          const answerable = line.yours && !line.struck && Boolean(onConfirm || onDecline);
          const acceptable = answerable && !line.past && Boolean(onConfirm);
          return (
            <li key={`${index}-${line.start}`}>
              {answerable ? (
                <div className={`session-card__row has-marks${line.nest ? " is-nest" : ""}`}>
                  <span className="session-card__label">{line.label}</span>
                  <span className="session-card__marks">
                    {acceptable ? (
                    <button
                      type="button"
                      className="session-card__mark is-yes"
                      disabled={busy}
                      onClick={() => {
                        setError(null);
                        setDeclineStart(null);
                        setDecisionNote("Ваша запись принята!");
                        setConfirmStart(line.start);
                      }}
                    >
                      <Mark kind="yes" />
                      Принять
                    </button>
                    ) : null}
                    {onDecline ? (
                      <button
                        type="button"
                        className="session-card__mark is-no"
                        disabled={busy}
                        onClick={() => {
                          setError(null);
                          setConfirmStart(null);
                          setDecisionNote("");
                          setDeclineStart(line.start);
                        }}
                      >
                        <Mark kind="no" />
                        Отклонить
                      </button>
                    ) : null}
                  </span>
                </div>
              ) : (
                <div className={`session-card__row${line.struck ? " is-struck" : ""}${line.nest ? " is-nest" : ""}`}>
                  <span className="session-card__label">{line.label}</span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      )}
      {closed ? (
        <p className={`session-card__result${session.status === "confirmed" ? " is-yes" : " is-no"}`}>
          <Mark kind={session.status === "confirmed" ? "yes" : "no"} />
          {session.status === "confirmed" ? "Принято" : session.status === "cancelled" ? "Отменено" : "Отклонено"}
        </p>
      ) : null}
      {session.status === "confirmed" && onCancel ? (
        <button
          type="button"
          className="session-card__cancel"
          disabled={busy}
          onClick={() => {
            setError(null);
            setDecisionNote("");
            setCancelOpen(true);
          }}
        >
          Отменить запись
        </button>
      ) : null}
      {error && !confirming && !declining && confirmStart !== "week" ? <p className="session-card__error">{error}</p> : null}
      <Dialog open={confirming != null || confirmStart === "week"} onOpenChange={(open) => { if (!open && !busy) setConfirmStart(null); }}>
        <DialogContent className="session-picker-dialog" aria-describedby={undefined}>
          <style>{POPUP_CSS}</style>
          <DialogHeader className="session-picker__head">
            <DialogTitle>Принять запись?</DialogTitle>
          </DialogHeader>
          <div className="session-confirm">
            {confirmStart === "week" ? <ScheduleMarks starts={weekStarts} /> : confirming ? <ul><li>{confirming.label}</li></ul> : null}
            <textarea
              ref={noteRef}
              value={decisionNote}
              rows={3}
              placeholder="Текст к решению"
              onChange={(event) => setDecisionNote(event.target.value)}
            />
            {error ? <p className="session-card__error">{error}</p> : null}
            <div className="session-confirm__actions is-pair">
              <button
                type="button"
                className="session-picker__send"
                disabled={busy || (!confirming && confirmStart !== "week") || !onConfirm}
                onClick={() => {
                  if (!onConfirm) return;
                  const start = confirmStart === "week" ? "" : confirming?.start;
                  if (start == null) return;
                  void run(async () => {
                    await onConfirm(start, decisionNote);
                    setConfirmStart(null);
                    setDecisionNote("");
                  });
                }}
              >
                {busy ? "Отправка…" : "Принять"}
              </button>
              <button type="button" className="session-confirm__back" disabled={busy} onClick={() => setConfirmStart(null)}>
                Назад
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={declining != null || declineStart === "week"} onOpenChange={(open) => { if (!open && !busy) setDeclineStart(null); }}>
        <DialogContent className="session-picker-dialog" aria-describedby={undefined}>
          <style>{POPUP_CSS}</style>
          <DialogHeader className="session-picker__head">
            <DialogTitle>Отклонить запись?</DialogTitle>
          </DialogHeader>
          <div className="session-confirm">
            <p>{session.declineNote}</p>
            {declineStart === "week" ? <ScheduleMarks starts={weekStarts} /> : declining ? <ul><li>{declining.label}</li></ul> : null}
            <textarea
              value={decisionNote}
              rows={3}
              placeholder="Текст к решению"
              onChange={(event) => setDecisionNote(event.target.value)}
            />
            {error ? <p className="session-card__error">{error}</p> : null}
            <div className="session-confirm__actions is-pair">
              <button
                type="button"
                className="session-confirm__back"
                disabled={busy || (!declining && declineStart !== "week") || !onDecline}
                onClick={() => {
                  if (!onDecline) return;
                  const start = declineStart === "week" ? "" : declining?.start;
                  if (start == null) return;
                  void run(async () => {
                    await onDecline(start, decisionNote);
                    setDeclineStart(null);
                    setDecisionNote("");
                  });
                }}
              >
                {busy ? "Отправка…" : "Отклонить"}
              </button>
              {onCounter && (declining || declineStart === "week") ? (
                <button
                  type="button"
                  className="session-picker__send"
                  disabled={busy}
                  onClick={() => {
                    setCounterStart(declineStart === "week" ? "week" : declining?.start ?? null);
                    setDeclineStart(null);
                  }}
                >
                  Другое время
                </button>
              ) : null}
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={cancelOpen} onOpenChange={(open) => { if (!open && !busy) setCancelOpen(false); }}>
        <DialogContent className="session-picker-dialog" aria-describedby={undefined}>
          <style>{POPUP_CSS}</style>
          <DialogHeader className="session-picker__head">
            <DialogTitle>Отменить запись?</DialogTitle>
          </DialogHeader>
          <div className="session-confirm">
            <p>Вторая сторона увидит, что запись отменена.</p>
            <textarea
              value={decisionNote}
              rows={3}
              placeholder="Текст к решению"
              onChange={(event) => setDecisionNote(event.target.value)}
            />
            {error ? <p className="session-card__error">{error}</p> : null}
            <div className="session-confirm__actions is-pair">
              <button
                type="button"
                className="session-confirm__back"
                disabled={busy || !onCancel}
                onClick={() => {
                  if (!onCancel) return;
                  void run(async () => {
                    await onCancel(decisionNote);
                    setCancelOpen(false);
                    setDecisionNote("");
                  });
                }}
              >
                {busy ? "Отправка…" : "Отменить"}
              </button>
              <button type="button" className="session-picker__send" disabled={busy} onClick={() => setCancelOpen(false)}>
                Назад
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {onCounter && counterStart ? (
        <SessionPicker
          open
          onOpenChange={(open) => { if (!open) setCounterStart(null); }}
          title="Новое время"
          submitLabel="Предложить"
          onSubmit={async (slots) => {
            const start = counterStart;
            if (!start) return;
            await onCounter(start === "week" ? "" : start, slots);
            setCounterStart(null);
          }}
        />
      ) : null}
    </div>
  );
}
