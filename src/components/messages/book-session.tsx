import { useRouteContext } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";

import { CabinetNotice } from "@/components/cabinet";
import { CalendarMark, SessionPicker } from "@/components/messages/session-picker";
import { UnconfirmedContactDialog } from "@/components/messages/unconfirmed-contact-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { directMessageHref } from "@/lib/auth/roles";
import { authErrorMessage } from "@/lib/auth/errors";
import { reviewTextLength } from "@/lib/catalog/review-html";
import { newMessageClientId } from "@/lib/messages/attachments";
import { proposeSessionFn } from "@/lib/messages/functions";
import { FIRST_MESSAGE_MAX_LENGTH } from "@/lib/messages/schemas";
import { WEEK_SHORT } from "@/lib/messages/sessions";

function bookKey(home: "trainer" | "club", slug: string, group?: string) {
  return group ? `trenio-book:${home}:${slug}:${group}` : `trenio-book:${home}:${slug}`;
}

function weekOf(starts?: readonly (string | null | undefined)[]) {
  if (!starts || starts.length !== 7) return null;
  const week = starts.map((item) => {
    const time = item?.trim() ?? "";
    return time || null;
  });
  return week.some((item) => item) ? week : null;
}

function scheduleLine(starts: readonly (string | null | undefined)[]) {
  return WEEK_SHORT.flatMap((day, index) => {
    const time = starts[index]?.trim();
    return time ? [`${day} ${time}`] : [];
  }).join(", ");
}

function plainName(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

/** Default text of the group form. The recipient sees the group, the clocks, and the club. */
export function groupBookDraft(
  groupName: string,
  clubName: string,
  starts: readonly (string | null | undefined)[],
) {
  const group = plainName(groupName) || "группу";
  const club = plainName(clubName);
  const schedule = scheduleLine(starts);
  const where = club ? ` в клубе ${club}` : "";
  const when = schedule ? `: ${schedule}` : "";
  return `Здравствуйте,\nхочу записаться на группу «${group}» с таким расписанием${where}${when}.`;
}

export function ScheduleMarks({ starts }: { starts: readonly (string | null | undefined)[] }) {
  const label = scheduleLine(starts);
  return (
    <span className="club-group__days" aria-label={label}>
      {WEEK_SHORT.map((day, index) => {
        const time = starts[index]?.trim() || null;
        return (
          <span key={day} className={time ? "club-day is-on" : "club-day"} aria-hidden="true">
            <span>{day}</span>
            {time ? <span className="club-day__time">{time}</span> : null}
          </span>
        );
      })}
    </span>
  );
}

const SCHEDULE_CSS = `
.session-picker-dialog[data-state="open"] { background: #fff; opacity: 1; animation: none; }
.session-picker-dialog.schedule-book-dialog {
  display: flex; flex-direction: column; overflow: hidden; min-width: 0;
  width: min(440px, calc(100% - 2 * var(--layout-gutter))); max-width: 440px;
  max-height: min(92dvh, 920px); padding: 0; box-sizing: border-box;
}
.schedule-book-dialog .session-picker__head { padding: 16px 48px 0 16px; text-align: left; }
.schedule-book { display: grid; gap: 14px; padding: 16px; min-width: 0; }
.schedule-book .club-group__days,
.schedule-book .club-group:has(.club-group__coach) .club-group__days {
  grid-column: auto; grid-row: auto; justify-content: flex-start; justify-self: start; align-self: start;
}
.schedule-book__note { margin: 0; color: var(--text); font-size: 14px; line-height: 1.4; }
.schedule-book__field { display: grid; gap: 6px; min-width: 0; }
.schedule-book__field span { color: var(--muted); font-size: 13px; font-weight: var(--fw-title); }
.schedule-book__field textarea {
  width: 100%; min-height: 96px; max-height: 180px; resize: vertical; box-sizing: border-box;
  padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px;
  background: #fff; color: var(--dark); font: inherit; font-size: 15px; line-height: 1.4;
}
.schedule-book__field textarea:focus { outline: 2px solid var(--primary); outline-offset: 1px; }
.schedule-book__count { margin: 0; color: var(--muted); font-size: 12px; text-align: right; }
.schedule-book__actions { display: flex; align-items: stretch; justify-content: flex-end; gap: 8px; }
.schedule-book__cancel, .schedule-book__send {
  flex: 1 1 0; min-height: 44px; padding: 0 16px; border-radius: 999px;
  font: inherit; font-size: 14px; font-weight: var(--fw-title); line-height: 1; cursor: pointer;
}
.schedule-book__cancel { border: 1px solid var(--line); background: #fff; color: var(--dark); }
.schedule-book__send { border: 0; background: var(--primary); color: #fff; }
.schedule-book__send:disabled { opacity: 0.5; cursor: default; }
.schedule-book__error { margin: 0; color: var(--primary-dark); font-size: 14px; }
.schedule-book__done { margin: 0; color: var(--dark); font-size: 15px; line-height: 1.4; }
.schedule-book__done a { color: var(--primary-dark); }
@media (max-width: 767px) {
  .schedule-book__field textarea { font-size: 16px; }
}
`;

/** «Записаться» on a public trainer or club page. The same gate as «Написать». */
export function ProfileBookButton({
  slug,
  locked = false,
  compact = false,
  home = "trainer",
  label = "Записаться",
  variant,
  keepForOwner = false,
  about,
  note,
  returnTo,
  starts,
  groupId,
  groupName,
  clubName,
}: {
  slug: string;
  locked?: boolean;
  /** Smaller pill in the contact row. Same gate and the same gray when the account is unconfirmed. */
  compact?: boolean;
  /** Where the guest returns, and which public card the request belongs to. */
  home?: "trainer" | "club";
  /** Visible label. The plaque and a group row both say «Записаться». */
  label?: string;
  /** Group-row pill. It does not stretch to the plaque width. */
  variant?: "group";
  /** The club plaque stays visible to the owner. Booking their own club is still refused. */
  keepForOwner?: boolean;
  /** Club trainer this booking names. The dialog stays with the club. */
  about?: string;
  /** The card the visitor clicked: who, which sports, which city. */
  note?: { name: string; photo: string; detail: string } | null;
  /** Same-site path after login. A club booking from a trainer page returns there. */
  returnTo?: string;
  /** Monday-first clocks of the schedule row. The form shows those marks, not dated slots. */
  starts?: readonly (string | null | undefined)[];
  /** Distinguishes one schedule row from another after a guest logs in. */
  groupId?: string;
  /** Group title used in the default message. */
  groupName?: string;
  /** Club name used in the default message. */
  clubName?: string;
}) {
  const { user, messaging } = useRouteContext({ from: "__root__" });
  const propose = useServerFn(proposeSessionFn);
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false);
  const [own, setOwn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentHref, setSentHref] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const owned = messaging.ownedSlugs.includes(slug);
  const week = weekOf(starts);
  const hold = bookKey(home, slug, groupId);
  const draftText = week ? groupBookDraft(groupName ?? "", clubName ?? "", week) : "";

  useEffect(() => {
    if (!user || locked || owned) return;
    if (sessionStorage.getItem(hold) !== "1") return;
    sessionStorage.removeItem(hold);
    setDraft(draftText);
    setOpen(true);
  }, [user, locked, owned, hold, draftText]);

  if (owned && !keepForOwner) return null;
  const className = variant === "group"
    ? "club-group-book"
    : compact
      ? "contact-mini contact-mini--book"
      : home === "club"
        ? "club-book"
        : "profile-book-cta";
  if (locked) {
    return (
      <>
        <button
          type="button"
          className={`${className} is-quiet`}
          aria-label={`${label}. Аккаунт не подтверждён`}
          title="Аккаунт не подтверждён"
          onClick={() => setAsk(true)}
        >
          <CalendarMark />
          <span>{label}</span>
        </button>
        <UnconfirmedContactDialog slug={slug} open={ask} onOpenChange={setAsk} club={home === "club"} />
      </>
    );
  }

  function begin() {
    if (owned) {
      setOwn(true);
      return;
    }
    if (!user) {
      sessionStorage.setItem(hold, "1");
      const fallback = home === "club"
        ? `/clubs/${encodeURIComponent(slug)}`
        : `/trainers/${encodeURIComponent(slug)}`;
      const back = returnTo?.startsWith("/") && !returnTo.startsWith("//") ? returnTo : fallback;
      window.location.href = `/auth/login?redirect=${encodeURIComponent(back)}`;
      return;
    }
    setSentHref(null);
    setError(null);
    setDraft(draftText);
    setOpen(true);
  }

  const thread = user ? directMessageHref(user.roles, slug, about) : "";
  const draftLength = reviewTextLength(draft);

  async function sendGroup() {
    if (!week || busy) return;
    const text = draft.trim();
    if (!text) {
      setError("Введите сообщение.");
      return;
    }
    if (reviewTextLength(text) > FIRST_MESSAGE_MAX_LENGTH) {
      setError(`Сообщение не длиннее ${FIRST_MESSAGE_MAX_LENGTH} символов.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await propose({
        data: {
          trainerProfileSlug: slug,
          weekStarts: week,
          note: text,
          clientId: newMessageClientId(),
          aboutTrainerSlug: about,
        },
      });
      setSentHref(thread);
    } catch (caught) {
      setError(authErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={begin}>
        <CalendarMark />
        <span>{label}</span>
      </button>
      {open && week ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="session-picker-dialog schedule-book-dialog" aria-describedby={undefined}>
            <style>{SCHEDULE_CSS}</style>
            <DialogHeader className="session-picker__head">
              <DialogTitle>Записаться в группу</DialogTitle>
            </DialogHeader>
            <div className="schedule-book">
              {note ? <p className="schedule-book__note">{note.name}{note.detail ? ` · ${note.detail}` : ""}</p> : null}
              <ScheduleMarks starts={week} />
              {sentHref ? (
                <>
                  <p className="schedule-book__done">
                    Запрос отправлен. <a href={sentHref}>Открыть переписку</a>
                  </p>
                  <div className="schedule-book__actions">
                    <button type="button" className="schedule-book__send" onClick={() => setOpen(false)}>
                      Закрыть
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <label className="schedule-book__field">
                    <span>Сообщение</span>
                    <textarea
                      value={draft}
                      rows={4}
                      onChange={(event) => setDraft(event.target.value)}
                    />
                  </label>
                  <p className="schedule-book__count">{draftLength} / {FIRST_MESSAGE_MAX_LENGTH}</p>
                  {error ? <p className="schedule-book__error">{error}</p> : null}
                  <div className="schedule-book__actions">
                    <button type="button" className="schedule-book__cancel" onClick={() => setOpen(false)}>
                      Отмена
                    </button>
                    <button type="button" className="schedule-book__send" disabled={busy} onClick={() => void sendGroup()}>
                      {busy ? "Отправка…" : "Отправить"}
                    </button>
                  </div>
                </>
              )}
            </div>
          </DialogContent>
        </Dialog>
      ) : open ? (
        <SessionPicker
          open={open}
          onOpenChange={setOpen}
          title="Записаться"
          submitLabel="Отправить запрос"
          context={note}
          onSubmit={async (slots) => {
            await propose({ data: { trainerProfileSlug: slug, slots, clientId: newMessageClientId(), aboutTrainerSlug: about } });
            setSentHref(thread);
          }}
        />
      ) : null}
      {sentHref && !compact && variant !== "group" ? (
        <p className="profile-book-note">
          Запрос отправлен в диалог. <a href={sentHref}>Открыть переписку</a>
        </p>
      ) : null}
      {own ? (
        <CabinetNotice
          title="Это ваш клуб"
          message="В свой клуб записаться нельзя."
          onClose={() => setOwn(false)}
        />
      ) : null}
    </>
  );
}
