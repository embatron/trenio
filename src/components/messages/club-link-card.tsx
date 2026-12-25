import { useState } from "react";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { authErrorMessage } from "@/lib/auth/errors";
import { clubLinkHeadline, type ClubLinkCardDto } from "@/lib/clubs/club-link";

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
.session-confirm__actions { display: grid; gap: 8px; }
.session-confirm__actions.is-pair { grid-template-columns: 1fr 1fr; }
.session-confirm__back { min-height: 48px; border: 1px solid var(--line); border-radius: 999px; background: var(--white); color: var(--dark); font: inherit; font-size: 14px; cursor: pointer; }
.session-picker__send { width: 100%; min-height: 48px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: 14px; font-weight: var(--fw-title); cursor: pointer; }
.session-picker__send:disabled, .session-confirm__back:disabled { opacity: 0.5; cursor: default; }
`;

export function ClubLinkCard({
  link,
  onConfirm,
  onDecline,
}: {
  link: ClubLinkCardDto;
  onConfirm?: () => Promise<void>;
  onDecline?: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ask, setAsk] = useState<"confirm" | "decline" | null>(null);
  const canAnswer = link.status === "open" && link.yours && onConfirm && onDecline;
  const closed = link.status === "confirmed" || link.status === "declined";

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      setAsk(null);
    } catch (caught) {
      setError(authErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`session-card is-${link.status}${link.yours ? " is-yours" : ""}`}>
      {closed ? null : <p className="session-card__state">{clubLinkHeadline(link.status, link.yours, link.askedBy)}</p>}
      <p className="session-card__note">
        {link.clubName} · {link.trainerName}
      </p>
      {canAnswer ? (
        <span className="session-card__marks">
          <button
            type="button"
            className="session-card__mark is-yes"
            disabled={busy}
            onClick={() => {
              setError(null);
              setAsk("confirm");
            }}
          >
            <Mark kind="yes" />
            Принять
          </button>
          <button
            type="button"
            className="session-card__mark is-no"
            disabled={busy}
            onClick={() => {
              setError(null);
              setAsk("decline");
            }}
          >
            <Mark kind="no" />
            Отклонить
          </button>
        </span>
      ) : null}
      {link.status === "confirmed" ? (
        <p className="session-card__result is-yes">
          <Mark kind="yes" />
          Принято
        </p>
      ) : null}
      {link.status === "declined" ? (
        <p className="session-card__result is-no">
          <Mark kind="no" />
          Отклонено
        </p>
      ) : null}
      {error && !ask ? <p className="session-card__error">{error}</p> : null}
      <Dialog open={ask != null} onOpenChange={(open) => { if (!open && !busy) setAsk(null); }}>
        <DialogContent className="session-picker-dialog" aria-describedby={undefined}>
          <style>{POPUP_CSS}</style>
          <DialogHeader className="session-picker__head">
            <DialogTitle>{ask === "decline" ? "Отклонить привязку?" : "Принять привязку?"}</DialogTitle>
          </DialogHeader>
          <div className="session-confirm">
            <p>
              {ask === "decline"
                ? "В диалоге будет видно, что привязку пока не приняли."
                : "Тренер будет привязан к выбранному клубу."}
            </p>
            {error ? <p className="session-card__error">{error}</p> : null}
            <div className="session-confirm__actions is-pair">
              {ask === "decline" ? (
                <button
                  type="button"
                  className="session-confirm__back"
                  disabled={busy || !onDecline}
                  onClick={() => {
                    if (!onDecline) return;
                    void run(onDecline);
                  }}
                >
                  {busy ? "Отправка…" : "Отклонить"}
                </button>
              ) : (
                <button
                  type="button"
                  className="session-picker__send"
                  disabled={busy || !onConfirm}
                  onClick={() => {
                    if (!onConfirm) return;
                    void run(onConfirm);
                  }}
                >
                  {busy ? "Отправка…" : "Принять"}
                </button>
              )}
              <button type="button" className="session-confirm__back" disabled={busy} onClick={() => setAsk(null)}>
                Назад
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
