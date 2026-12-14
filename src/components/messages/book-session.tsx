import { useRouteContext } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";

import { CalendarMark, SessionPicker } from "@/components/messages/session-picker";
import { UnconfirmedContactDialog } from "@/components/messages/unconfirmed-contact-dialog";
import { directMessageHref } from "@/lib/auth/roles";
import { newMessageClientId } from "@/lib/messages/attachments";
import { proposeSessionFn } from "@/lib/messages/functions";

function bookKey(slug: string) {
  return `trenio-book:${slug}`;
}

/** «Записаться» on a public trainer page. The same gate as «Написать». */
export function ProfileBookButton({
  slug,
  locked = false,
  compact = false,
}: {
  slug: string;
  locked?: boolean;
  /** Smaller pill in the contact row. Same gate and the same gray when the account is unconfirmed. */
  compact?: boolean;
}) {
  const { user, messaging } = useRouteContext({ from: "__root__" });
  const propose = useServerFn(proposeSessionFn);
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false);
  const [sentHref, setSentHref] = useState<string | null>(null);
  const owned = messaging.ownedSlugs.includes(slug);

  useEffect(() => {
    if (!user || locked || owned) return;
    if (sessionStorage.getItem(bookKey(slug)) !== "1") return;
    sessionStorage.removeItem(bookKey(slug));
    setOpen(true);
  }, [user, locked, owned, slug]);

  if (owned) return null;
  const className = compact ? "contact-mini contact-mini--book" : "profile-book-cta";
  if (locked) {
    return (
      <>
        <button
          type="button"
          className={`${className} is-quiet`}
          aria-label="Записаться. Аккаунт не подтверждён"
          title="Аккаунт не подтверждён"
          onClick={() => setAsk(true)}
        >
          <CalendarMark />
          <span>Записаться</span>
        </button>
        <UnconfirmedContactDialog slug={slug} open={ask} onOpenChange={setAsk} />
      </>
    );
  }

  function begin() {
    if (!user) {
      sessionStorage.setItem(bookKey(slug), "1");
      const back = `/trainers/${encodeURIComponent(slug)}`;
      window.location.href = `/auth/login?redirect=${encodeURIComponent(back)}`;
      return;
    }
    setSentHref(null);
    setOpen(true);
  }

  const thread = user ? directMessageHref(user.roles, slug) : "";

  return (
    <>
      <button type="button" className={className} onClick={begin}>
        <CalendarMark />
        <span>Записаться</span>
      </button>
      <SessionPicker
        open={open}
        onOpenChange={setOpen}
        title="Записаться"
        submitLabel="Отправить запрос"
        onSubmit={async (slots) => {
          await propose({ data: { trainerProfileSlug: slug, slots, clientId: newMessageClientId() } });
          setSentHref(thread);
        }}
      />
      {sentHref && !compact ? (
        <p className="profile-book-note">
          Запрос отправлен в диалог. <a href={sentHref}>Открыть переписку</a>
        </p>
      ) : null}
    </>
  );
}
