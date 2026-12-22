import { useRouteContext } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";

import { CabinetNotice } from "@/components/cabinet";
import { CalendarMark, SessionPicker } from "@/components/messages/session-picker";
import { UnconfirmedContactDialog } from "@/components/messages/unconfirmed-contact-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { directMessageHref } from "@/lib/auth/roles";
import { authErrorMessage } from "@/lib/auth/errors";
import { newMessageClientId } from "@/lib/messages/attachments";
import { proposeSessionFn } from "@/lib/messages/functions";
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

export function ScheduleMarks({ starts }: { starts: readonly (string | null | undefined)[] }) {
  const label = WEEK_SHORT.flatMap((day, index) => {
    const time = starts[index]?.trim();
    return time ? [`${day} ${time}`] : [];
  }).join(", ");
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
.session-picker-dialog {
  display: flex; flex-direction: column; overflow: hidden; min-width: 0;
  width: min(440px, calc(100% - 2 * var(--layout-gutter))); max-width: 440px;
  max-height: min(92dvh, 920px); padding: 0; box-sizing: border-box;
}
.session-picker-dialog .session-picker__head { padding: 16px 36px 0 16px; text-align: left; }
.schedule-book { display: grid; gap: 14px; padding: 16px; }
.schedule-book .club-group__days { justify-content: flex-start; }
.schedule-book__send { width: 100%; min-height: 48px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font: inherit; font-size: 14px; font-weight: var(--fw-title); cursor: pointer; }
.schedule-book__send:disabled { opacity: 0.5; cursor: default; }
.schedule-book__error { margin: 0; color: var(--primary-dark); font-size: 14px; }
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
}) {
  const { user, messaging } = useRouteContext({ from: "__root__" });
  const propose = useServerFn(proposeSessionFn);
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false);
  const [own, setOwn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentHref, setSentHref] = useState<string | null>(null);
  const owned = messaging.ownedSlugs.includes(slug);
  const week = weekOf(starts);
  const hold = bookKey(home, slug, groupId);

  useEffect(() => {
    if (!user || locked || owned) return;
    if (sessionStorage.getItem(hold) !== "1") return;
    sessionStorage.removeItem(hold);
    setOpen(true);
  }, [user, locked, owned, hold]);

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
    setOpen(true);
  }

  const thread = user ? directMessageHref(user.roles, slug, about) : "";

  async function sendWeek() {
    if (!week || busy) return;
    setBusy(true);
    setError(null);
    try {
      await propose({ data: { trainerProfileSlug: slug, weekStarts: week, clientId: newMessageClientId(), aboutTrainerSlug: about } });
      setOpen(false);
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
          <DialogContent className="session-picker-dialog" aria-describedby={undefined}>
            <style>{SCHEDULE_CSS}</style>
            <DialogHeader className="session-picker__head">
              <DialogTitle>Записаться</DialogTitle>
            </DialogHeader>
            <div className="schedule-book">
              {note ? <p>{note.name}{note.detail ? ` · ${note.detail}` : ""}</p> : null}
              <ScheduleMarks starts={week} />
              {error ? <p className="schedule-book__error">{error}</p> : null}
              <button type="button" className="schedule-book__send" disabled={busy} onClick={() => void sendWeek()}>
                {busy ? "Отправка…" : "Отправить запрос"}
              </button>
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
