import { useState } from "react";

import { authErrorMessage } from "@/lib/auth/errors";
import { clubLinkHeadline, type ClubLinkCardDto } from "@/lib/clubs/club-link";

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
  const canAnswer = link.status === "open" && link.yours && onConfirm && onDecline;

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
    <div className="direct-session">
      <p className="direct-session__head">{clubLinkHeadline(link.status, link.yours, link.askedBy)}</p>
      <p className="direct-session__wait">
        {link.clubName} · {link.trainerName}
      </p>
      {canAnswer ? (
        <div className="session-confirm__actions is-pair">
          <button
            type="button"
            className="session-picker__send"
            disabled={busy}
            onClick={() => void run(onConfirm)}
          >
            Подтвердить
          </button>
          <button
            type="button"
            className="session-confirm__back"
            disabled={busy}
            onClick={() => void run(onDecline)}
          >
            Отклонить
          </button>
        </div>
      ) : null}
      {error ? <p className="cabinet-note">{error}</p> : null}
    </div>
  );
}
