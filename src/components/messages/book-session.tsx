import { useRouteContext } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";

import { CalendarMark, SessionPicker } from "@/components/messages/session-picker";
import { UnconfirmedContactDialog } from "@/components/messages/unconfirmed-contact-dialog";
import { directMessageHref } from "@/lib/auth/roles";
import { newMessageClientId } from "@/lib/messages/attachments";
import { proposeSessionFn } from "@/lib/messages/functions";

function bookKey(home: "trainer" | "club", slug: string) {
  return `trenio-book:${home}:${slug}`;
}

/** «Записаться» on a public trainer or club page. The same gate as «Написать». */
export function ProfileBookButton({
  slug,
  locked = false,
  compact = false,
  home = "trainer",
  label = "Записаться",
  variant,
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
}) {
  const { user, messaging } = useRouteContext({ from: "__root__" });
  const propose = useServerFn(proposeSessionFn);
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false);
  const [sentHref, setSentHref] = useState<string | null>(null);
  const owned = messaging.ownedSlugs.includes(slug);

  useEffect(() => {
    if (!user || locked || owned) return;
    if (sessionStorage.getItem(bookKey(home, slug)) !== "1") return;
    sessionStorage.removeItem(bookKey(home, slug));
    setOpen(true);
  }, [user, locked, owned, home, slug]);

  if (owned) return null;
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
        <UnconfirmedContactDialog slug={slug} open={ask} onOpenChange={setAsk} />
      </>
    );
  }

  function begin() {
    if (!user) {
      sessionStorage.setItem(bookKey(home, slug), "1");
      const back = home === "club"
        ? `/clubs/${encodeURIComponent(slug)}`
        : `/trainers/${encodeURIComponent(slug)}`;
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
        <span>{label}</span>
      </button>
      {open ? (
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
      ) : null}
      {sentHref && !compact && variant !== "group" ? (
        <p className="profile-book-note">
          Запрос отправлен в диалог. <a href={sentHref}>Открыть переписку</a>
        </p>
      ) : null}
    </>
  );
}
