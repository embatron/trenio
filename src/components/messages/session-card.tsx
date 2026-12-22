import { useState } from "react";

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
      <path d={kind === "yes" ? "M5 12l5 5L20 7" : "M6 6l12 12M18 6L6 18"} style={LINE} />
    </svg>
  );
}

/** A pointer that can hover, on a wide screen. A phone keeps the tap on the time. */
function desktopMarks() {
  return window.matchMedia("(hover: hover) and (min-width: 768px)").matches;
}

const POPUP_CSS = `
.session-picker-dialog[data-state="open"] { background: #fff; opacity: 1; animation: none; }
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
.session-picker__send:disabled, .session-confirm__back:disabled, .session-confirm__alt:disabled { opacity: 0.5; cursor: default; }
.session-card__week { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.session-card__note { margin: 0; white-space: pre-wrap; font-size: 14px; line-height: 1.4; color: var(--dark); }
.session-card__week-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
.session-card__week-open { display: flex; flex: 1 1 auto; min-width: 0; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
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
}: {
  session: SessionCardDto;
  onConfirm?: (start: string, note?: string) => Promise<void>;
  onDecline?: (start: string, note?: string) => Promise<void>;
  onCounter?: (start: string, slots: string[]) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [step, setStep] = useState<"choose" | "replace">("choose");
  const [confirmStart, setConfirmStart] = useState<string | null>(null);
  const [declineStart, setDeclineStart] = useState<string | null>(null);
  const [counterStart, setCounterStart] = useState<string | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [weekChoice, setWeekChoice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lines: SessionLine[] = session.lines?.length
    ? session.lines
    : session.slots.map((slot) => ({
      start: slot.start,
      label: slot.label,
      struck: session.status === "declined",
      yours: session.yours,
      nest: false,
    }));
  const chosen = lines.find((line) => line.start === picked && !line.struck) ?? null;
  const confirming = lines.find((line) => line.start === confirmStart && !line.struck) ?? null;
  const declining = lines.find((line) => line.start === declineStart && !line.struck) ?? null;
  const week = session.week;
  const weekStarts = week?.map((item) => item.time) ?? [];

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

  function closeChoice() {
    if (busy) return;
    setPicked(null);
    setStep("choose");
    setError(null);
  }

  return (
    <div className={`session-card is-${session.status}${session.yours ? " is-yours" : ""}`}>
      <p className="session-card__state">{session.headline || session.waitLabel}</p>
      {session.note ? <p className="session-card__note">{session.note}</p> : null}
      {week ? (
        session.yours && onConfirm ? (
          <div className={`session-card__week-row has-marks${session.status === "declined" ? " is-struck" : ""}`}>
            <button
              type="button"
              className="session-card__week-open"
              disabled={busy}
              onClick={() => {
                if (desktopMarks()) return;
                setError(null);
                setDecisionNote("");
                setWeekChoice(true);
              }}
            >
              <span className={`session-card__week${session.status === "declined" ? " is-struck" : ""}`}>
                <ScheduleMarks starts={weekStarts} />
              </span>
            </button>
            <span className="session-card__marks">
              <button
                type="button"
                className="session-card__mark is-yes"
                aria-label="Принять запись"
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setDecisionNote("");
                  setConfirmStart("week");
                }}
              >
                <Mark kind="yes" />
              </button>
              {onDecline ? (
                <button
                  type="button"
                  className="session-card__mark is-no"
                  aria-label="Отклонить запись"
                  disabled={busy}
                  onClick={() => {
                    setError(null);
                    setDecisionNote("");
                    setDeclineStart("week");
                  }}
                >
                  <Mark kind="no" />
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
          const actionable = line.yours && !line.struck && Boolean(onConfirm);
          return (
            <li key={`${index}-${line.start}`}>
              {actionable ? (
                <div className={`session-card__row has-marks${line.nest ? " is-nest" : ""}`}>
                  <button
                    type="button"
                    className="session-card__open"
                    disabled={busy}
                    onClick={() => {
                      if (desktopMarks()) return;
                      setError(null);
                      setConfirmStart(null);
                      setDeclineStart(null);
                      setStep("choose");
                      setPicked(line.start);
                    }}
                  >
                    <span className="session-card__label">{line.label}</span>
                  </button>
                  <span className="session-card__marks">
                    <button
                      type="button"
                      className="session-card__mark is-yes"
                      aria-label={`Подтвердить ${line.label}`}
                      disabled={busy}
                      onClick={() => {
                        setError(null);
                        setPicked(null);
                        setDeclineStart(null);
                        setConfirmStart(line.start);
                      }}
                    >
                      <Mark kind="yes" />
                    </button>
                    {onDecline ? (
                      <button
                        type="button"
                        className="session-card__mark is-no"
                        aria-label={`Отклонить ${line.label}`}
                        disabled={busy}
                        onClick={() => {
                          setError(null);
                          setPicked(null);
                          setConfirmStart(null);
                          setDeclineStart(line.start);
                        }}
                      >
                        <Mark kind="no" />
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
      {error && !chosen && !confirming && !declining && confirmStart !== "week" && !weekChoice ? <p className="session-card__error">{error}</p> : null}
      <Dialog open={weekChoice} onOpenChange={(open) => { if (!open && !busy) setWeekChoice(false); }}>
        <DialogContent className="session-picker-dialog" aria-describedby={undefined}>
          <style>{POPUP_CSS}</style>
          <DialogHeader className="session-picker__head">
            <DialogTitle>Запись в группу</DialogTitle>
          </DialogHeader>
          <div className="session-confirm">
            <ScheduleMarks starts={weekStarts} />
            {error ? <p className="session-card__error">{error}</p> : null}
            <div className="session-confirm__actions is-pair">
              <button
                type="button"
                className="session-confirm__back"
                disabled={busy || !onDecline}
                onClick={() => {
                  setWeekChoice(false);
                  setDecisionNote("");
                  setDeclineStart("week");
                }}
              >
                Отклонить
              </button>
              <button
                type="button"
                className="session-picker__send"
                disabled={busy || !onConfirm}
                onClick={() => {
                  setWeekChoice(false);
                  setDecisionNote("");
                  setConfirmStart("week");
                }}
              >
                Принять
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={confirming != null || confirmStart === "week"} onOpenChange={(open) => { if (!open && !busy) setConfirmStart(null); }}>
        <DialogContent className="session-picker-dialog" aria-describedby={undefined}>
          <style>{POPUP_CSS}</style>
          <DialogHeader className="session-picker__head">
            <DialogTitle>{confirmStart === "week" ? "Принять запись?" : "Подтвердить это время?"}</DialogTitle>
          </DialogHeader>
          <div className="session-confirm">
            {confirmStart === "week" ? <ScheduleMarks starts={weekStarts} /> : confirming ? <ul><li>{confirming.label}</li></ul> : null}
            {confirmStart === "week" ? (
              <textarea
                value={decisionNote}
                rows={3}
                placeholder="Текст к решению"
                onChange={(event) => setDecisionNote(event.target.value)}
              />
            ) : null}
            {error ? <p className="session-card__error">{error}</p> : null}
            <div className="session-confirm__actions is-pair">
              <button type="button" className="session-confirm__back" disabled={busy} onClick={() => setConfirmStart(null)}>
                Назад
              </button>
              <button
                type="button"
                className="session-picker__send"
                disabled={busy || (!confirming && confirmStart !== "week") || !onConfirm}
                onClick={() => {
                  if (!onConfirm) return;
                  const start = confirmStart === "week" ? "" : confirming?.start;
                  if (start == null) return;
                  void run(async () => {
                    await onConfirm(start, confirmStart === "week" ? decisionNote : undefined);
                    setConfirmStart(null);
                    setDecisionNote("");
                  });
                }}
              >
                {busy ? "Отправка…" : confirmStart === "week" ? "Принять" : "Подтвердить"}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={declining != null || declineStart === "week"} onOpenChange={(open) => { if (!open && !busy) setDeclineStart(null); }}>
        <DialogContent className="session-picker-dialog" aria-describedby={undefined}>
          <style>{POPUP_CSS}</style>
          <DialogHeader className="session-picker__head">
            <DialogTitle>{declineStart === "week" ? "Отклонить запись?" : "Отклонить это время?"}</DialogTitle>
          </DialogHeader>
          <div className="session-confirm">
            <p>{declineStart === "week" ? "Клиент увидит это расписание отклонённым." : "Клиент увидит это время зачёркнутым."}</p>
            {declineStart === "week" ? <ScheduleMarks starts={weekStarts} /> : declining ? <ul><li>{declining.label}</li></ul> : null}
            {declineStart === "week" ? (
              <textarea
                value={decisionNote}
                rows={3}
                placeholder="Текст к решению"
                onChange={(event) => setDecisionNote(event.target.value)}
              />
            ) : null}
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
                    await onDecline(start, declineStart === "week" ? decisionNote : undefined);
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
      <Dialog open={chosen != null} onOpenChange={(open) => { if (!open) closeChoice(); }}>
        <DialogContent className="session-picker-dialog" aria-describedby={undefined}>
          <style>{POPUP_CSS}</style>
          <DialogHeader className="session-picker__head">
            <DialogTitle>{step === "replace" ? "Предложить новое время?" : "Это время"}</DialogTitle>
          </DialogHeader>
          <div className="session-confirm">
            {step === "choose" ? null : <p>Нет оставит это время зачёркнутым.</p>}
            {chosen ? <ul><li>{chosen.label}</li></ul> : null}
            {error ? <p className="session-card__error">{error}</p> : null}
            {step === "choose" ? (
              <div className="session-confirm__actions">
                <button
                  type="button"
                  className="session-picker__send"
                  disabled={busy || !chosen || !onConfirm}
                  onClick={() => {
                    if (!chosen || !onConfirm) return;
                    void run(async () => {
                      await onConfirm(chosen.start);
                      setPicked(null);
                      setStep("choose");
                    });
                  }}
                >
                  {busy ? "Отправка…" : "Подтвердить время"}
                </button>
                {onDecline ? (
                  <button
                    type="button"
                    className="session-confirm__alt"
                    disabled={busy}
                    onClick={() => {
                      if (onCounter) {
                        setError(null);
                        setStep("replace");
                        return;
                      }
                      if (!chosen) return;
                      void run(async () => {
                        await onDecline(chosen.start);
                        setPicked(null);
                      });
                    }}
                  >
                    Отклонить время
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="session-confirm__actions is-pair">
                <button
                  type="button"
                  className="session-confirm__back"
                  disabled={busy || !chosen || !onDecline}
                  onClick={() => {
                    if (!chosen || !onDecline) return;
                    void run(async () => {
                      await onDecline(chosen.start);
                      setPicked(null);
                      setStep("choose");
                    });
                  }}
                >
                  {busy ? "Отправка…" : "Нет"}
                </button>
                <button
                  type="button"
                  className="session-picker__send"
                  disabled={busy || !chosen || !onCounter}
                  onClick={() => {
                    if (!chosen) return;
                    setCounterStart(chosen.start);
                    setPicked(null);
                    setStep("choose");
                  }}
                >
                  Да
                </button>
              </div>
            )}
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
