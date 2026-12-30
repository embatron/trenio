import { useRouteContext, useRouterState } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";

import { DirectMark } from "@/components/messages/direct-mark";
import { UnconfirmedContactDialog } from "@/components/messages/unconfirmed-contact-dialog";
import { leaveForLogin } from "@/lib/auth/return-path";
import { directMessageHref } from "@/lib/auth/roles";
import { profileDirectLabel } from "@/lib/catalog/unlisted-trainer";
import { recordTrainerContactClick } from "@/lib/catalog/trainer-contact-client";
import { recordClubContactClick } from "@/lib/clubs/pulse-client";

function DirectMessageLink({
  slug,
  className,
  children,
  label,
  locked = false,
  ask = false,
  track = "trainer",
  keepForOwner = false,
  about,
}: {
  slug: string;
  className: string;
  children: ReactNode;
  label: string;
  locked?: boolean;
  /** On a profile, the gray control opens the note. A catalog card stays inert. */
  ask?: boolean;
  track?: "trainer" | "club";
  /** The club booking block stays visible to the owner. A self-thread is still refused. */
  keepForOwner?: boolean;
  /** Club trainer this message is about. The thread is still the club. */
  about?: string;
}) {
  const { user, messaging } = useRouteContext({ from: "__root__" });
  const embed = useRouterState({
    select: (state) => {
      const value = (state.location.search as { embed?: unknown }).embed;
      return value === 1 || value === "1";
    },
  });
  const [open, setOpen] = useState(false);
  if (locked && ask) {
    return (
      <>
        <button
          type="button"
          className={`${className} is-quiet`}
          aria-label={`${label}. Аккаунт не подтверждён`}
          title="Аккаунт не подтверждён"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setOpen(true);
          }}
        >
          {children}
        </button>
        <UnconfirmedContactDialog slug={slug} open={open} onOpenChange={setOpen} club={track === "club"} />
      </>
    );
  }
  if (locked) {
    return (
      <span
        className={`${className} is-quiet`}
        aria-disabled="true"
        aria-label={`${label}. Аккаунт не подтверждён`}
        title="Аккаунт не подтверждён"
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </span>
    );
  }
  if (!keepForOwner && messaging.ownedSlugs.includes(slug)) return null;
  const query = about ? `&about=${encodeURIComponent(about)}` : "";
  const thread = `/account/messages?trainer=${encodeURIComponent(slug)}${query}`;
  const href = user
    ? directMessageHref(user.roles, slug, about)
    : `/auth/login?redirect=${encodeURIComponent(thread)}`;
  const framed = embed || (typeof window !== "undefined" && window.parent !== window);
  return (
    <a
      className={className}
      href={href}
      target={user || !framed ? "_blank" : "_top"}
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation();
        if (!user && framed) {
          event.preventDefault();
          leaveForLogin(thread);
        }
        if (track === "club") recordClubContactClick(slug, "message");
        else recordTrainerContactClick(slug, "message");
      }}
    >
      {children}
    </a>
  );
}

/** Outline plane on a trainer card. Same thread as «Написать» on the profile. */
export function CardDirectLink({
  slug,
  className,
  locked = false,
  ask = false,
}: {
  slug: string;
  className: string;
  locked?: boolean;
  ask?: boolean;
}) {
  return (
    <DirectMessageLink slug={slug} className={className} label="Написать" locked={locked} ask={ask}>
      <DirectMark />
    </DirectMessageLink>
  );
}

/** Primary profile CTA directly below the trainer photos. `compact` is the same control in the contact row. */
export function ProfileDirectButton({
  slug,
  locked = false,
  compact = false,
  label = profileDirectLabel(slug),
  track = "trainer",
  keepForOwner = false,
  about,
}: {
  slug: string;
  locked?: boolean;
  compact?: boolean;
  label?: string;
  track?: "trainer" | "club";
  keepForOwner?: boolean;
  about?: string;
}) {
  return (
    <DirectMessageLink
      slug={slug}
      className={compact ? "contact-mini contact-mini--write" : "profile-message-cta"}
      label={label}
      locked={locked}
      ask
      track={track}
      keepForOwner={keepForOwner}
      about={about}
    >
      <DirectMark />
      <span>{label}</span>
    </DirectMessageLink>
  );
}
