import { useState, type MouseEvent } from "react";

import {
  A1Icon,
  CityPhoneIcon,
  InstagramIcon,
  LifeIcon,
  MtsIcon,
  TelegramIcon,
  WebLinkIcon,
} from "@/components/brand-icons";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { UnconfirmedContactDialog } from "@/components/messages/unconfirmed-contact-dialog";
import type { ClubContact } from "@/lib/clubs/model";
import { recordClubContactClick } from "@/lib/clubs/pulse-client";
import type { ClubContactKind } from "@/lib/clubs/pulse";
import {
  BELARUS_OPERATOR_LABEL,
  clubPhoneMark,
  storedClubPhone,
  type BelarusOperator,
} from "@/lib/clubs/rules";

const PHONE_PATH =
  "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-8-6A19.5 19.5 0 0 1 2.1 4.2 2.1 2.1 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.5 2.7.2.9-.2 1.7-.8 2.3L8 9.6a16 16 0 0 0 6 6l1.4-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.5 2.7.7a2 2 0 0 1 1.8 2.3z";

function operatorIcon(operator: BelarusOperator) {
  if (operator === "a1") return <A1Icon />;
  if (operator === "mts") return <MtsIcon />;
  return <LifeIcon />;
}

type PendingContact = { label: string; href: string; newTab: boolean; kind: ClubContactKind } | null;

export function ClubContactIcons({
  contacts,
  heading,
  slug,
  locked = false,
}: {
  contacts: ClubContact[];
  heading?: string;
  slug?: string;
  /** Gray site, mail, Instagram, and the other contacts. The click opens the unconfirmed note. */
  locked?: boolean;
}) {
  const [pending, setPending] = useState<PendingContact>(null);
  const [askOpen, setAskOpen] = useState(false);
  const ask = (event: MouseEvent<HTMLAnchorElement>, contact: NonNullable<PendingContact>) => {
    event.preventDefault();
    setPending(contact);
  };
  const items = contacts
    .map((contact) => {
      if (contact.kind === "phone") {
        const phone = storedClubPhone(contact.value);
        const mark = clubPhoneMark(contact.value);
        if (!phone || !mark) return null;
        const operator = mark === "city" || mark === "handset" ? null : mark;
        const kind: ClubContactKind = "phone";
        const operatorName = operator ? BELARUS_OPERATOR_LABEL[operator] : "";
        const tip = mark === "city" ? "Городской" : operatorName || "Телефон";
        return {
          key: contact.value,
          kind,
          tip,
          label:
            mark === "city"
              ? `Городской, ${phone}`
              : operatorName
                ? `Телефон ${operatorName}, ${phone}`
                : `Телефон, ${phone}`,
          href: `tel:+${phone.replace(/\D/g, "")}`,
          newTab: false,
          line: !operator,
          icon: operator ? (
            operatorIcon(operator)
          ) : mark === "city" ? (
            <CityPhoneIcon />
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={PHONE_PATH} />
            </svg>
          ),
        };
      }
      if (contact.kind === "telegram")
        return {
          key: contact.value,
          kind: "telegram" as const,
          tip: "Telegram",
          label: "Telegram",
          href: contact.value,
          newTab: true,
          line: false,
          icon: <TelegramIcon />,
        };
      if (contact.kind === "instagram")
        return {
          key: contact.value,
          kind: "instagram" as const,
          tip: "Instagram",
          label: "Instagram",
          href: contact.value,
          newTab: true,
          line: false,
          icon: <InstagramIcon />,
        };
      if (contact.kind === "website")
        return {
          key: contact.value,
          kind: "website" as const,
          tip: "Сайт",
          label: "Сайт",
          href: contact.value,
          newTab: true,
          line: false,
          icon: <WebLinkIcon />,
        };
      if (contact.kind === "email")
        return {
          key: contact.value,
          kind: "email" as const,
          tip: "Почта",
          label: "E-mail",
          href: `mailto:${contact.value}`,
          newTab: false,
          line: true,
          icon: (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="m4 7 8 6 8-6" />
            </svg>
          ),
        };
      return null;
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const icons =
    items.length > 0 ? (
      <div className="trainer-contacts">
        {items.map((item) =>
          locked ? (
            <button
              key={item.key}
              type="button"
              className={
                item.line
                  ? "trainer-contacts__link trainer-contacts__link--line is-quiet"
                  : "trainer-contacts__link is-quiet"
              }
              aria-label={`${item.label}. Аккаунт не подтверждён`}
              title="Аккаунт не подтверждён"
              onClick={() => setAskOpen(true)}
            >
              {item.icon}
              <span className="trainer-contacts__tip" aria-hidden="true">{item.tip}</span>
            </button>
          ) : (
            <a
              key={item.key}
              className={item.line ? "trainer-contacts__link trainer-contacts__link--line" : "trainer-contacts__link"}
              href={item.href}
              target={item.newTab ? "_blank" : undefined}
              rel={item.newTab ? "ugc noopener noreferrer" : undefined}
              aria-label={item.label}
              aria-haspopup="dialog"
              onClick={(event) => ask(event, item)}
            >
              {item.icon}
              <span className="trainer-contacts__tip" aria-hidden="true">{item.tip}</span>
            </a>
          ),
        )}
      </div>
    ) : (
      <p className="club-note">Контакт клуба пока не добавлен.</p>
    );

  return (
    <>
      {heading ? (
        <section className="profile-block profile-reach">
          <h2 className="profile-heading">{heading}</h2>
          {icons}
        </section>
      ) : (
        icons
      )}
      {locked && slug ? (
        <UnconfirmedContactDialog slug={slug} open={askOpen} onOpenChange={setAskOpen} club />
      ) : null}
      <AlertDialog
        open={Boolean(pending) && !locked}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
      >
        <AlertDialogContent className="w-[calc(100%-32px)] max-w-[440px] rounded-[var(--card-radius)] border-[var(--line)] bg-white p-5">
          <AlertDialogHeader className="space-y-3 text-left">
            <AlertDialogTitle className="text-[20px] font-[var(--fw-heading)] text-[var(--dark)]">
              Связаться с клубом
            </AlertDialogTitle>
            <AlertDialogDescription className="text-[15px] leading-[1.55] text-[var(--text)]">
              Сейчас откроется{" "}
              {pending?.kind === "phone"
                ? "приложение для звонка в клуб"
                : pending?.kind === "website"
                  ? "сайт клуба"
                  : pending?.kind === "email"
                    ? "почта клуба"
                    : `${pending?.label ?? "контакт"} клуба`}
              . Когда будете связываться, пожалуйста, скажите, что нашли клуб на Trenio.by. Для вас
              это всего пара слов, а нам это помогает делать сервис полезнее и знакомить вас с
              хорошими клубами.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:space-x-0">
            <AlertDialogCancel className="mt-0 min-h-11 rounded-full border-[var(--line)] bg-white px-4 text-[var(--dark)]">
              Остаться здесь
            </AlertDialogCancel>
            {pending ? (
              <AlertDialogAction asChild>
                <a
                  href={pending.href}
                  target={pending.newTab ? "_blank" : undefined}
                  rel={pending.newTab ? "ugc noopener noreferrer" : undefined}
                  className="min-h-11 rounded-full bg-[var(--primary)] px-5 text-white hover:bg-[var(--primary-dark)]"
                  onClick={() => {
                    if (slug) recordClubContactClick(slug, pending.kind);
                  }}
                >
                  {pending.kind === "phone" ? "Позвонить" : `Открыть ${pending.label}`}
                </a>
              </AlertDialogAction>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
