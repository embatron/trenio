import { useState, type MouseEvent } from "react";

import { InstagramIcon, TelegramIcon } from "@/components/brand-icons";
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
import { formatBelarusPhone } from "@/lib/auth/phone";
import type { ClubContact } from "@/lib/clubs/model";

const PHONE_PATH =
  "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-8-6A19.5 19.5 0 0 1 2.1 4.2 2.1 2.1 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.5 2.7.2.9-.2 1.7-.8 2.3L8 9.6a16 16 0 0 0 6 6l1.4-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.5 2.7.7a2 2 0 0 1 1.8 2.3z";

type PendingContact = { label: string; href: string; newTab: boolean } | null;

export function ClubContactIcons({
  contacts,
  clubName,
  heading,
}: {
  contacts: ClubContact[];
  clubName: string;
  heading?: string;
}) {
  const [pending, setPending] = useState<PendingContact>(null);
  const ask = (event: MouseEvent<HTMLAnchorElement>, contact: NonNullable<PendingContact>) => {
    event.preventDefault();
    setPending(contact);
  };
  const items = contacts
    .map((contact) => {
      if (contact.kind === "phone") {
        const phone = formatBelarusPhone(contact.value);
        return phone
          ? {
              key: contact.value,
              label: "Телефон",
              href: `tel:+${phone.replace(/\D/g, "")}`,
              newTab: false,
              icon: (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={PHONE_PATH} />
                </svg>
              ),
            }
          : null;
      }
      if (contact.kind === "telegram")
        return {
          key: contact.value,
          label: "Telegram",
          href: contact.value,
          newTab: true,
          icon: <TelegramIcon />,
        };
      if (contact.kind === "instagram")
        return {
          key: contact.value,
          label: "Instagram",
          href: contact.value,
          newTab: true,
          icon: <InstagramIcon />,
        };
      if (contact.kind === "website")
        return {
          key: contact.value,
          label: "Сайт клуба",
          href: contact.value,
          newTab: true,
          icon: (
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
            </svg>
          ),
        };
      if (contact.kind === "email")
        return {
          key: contact.value,
          label: "E-mail",
          href: `mailto:${contact.value}`,
          newTab: false,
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
        {items.map((item) => (
          <a
            key={item.key}
            className="trainer-contacts__link"
            href={item.href}
            target={item.newTab ? "_blank" : undefined}
            rel={item.newTab ? "ugc noopener noreferrer" : undefined}
            aria-label={item.label}
            title={item.label}
            onClick={(event) => ask(event, item)}
          >
            {item.icon}
          </a>
        ))}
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
      <AlertDialog
        open={Boolean(pending)}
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
              Сейчас откроется {pending?.label.toLocaleLowerCase("ru") ?? "контакт"} клуба «
              {clubName}». Пожалуйста, скажите, что нашли клуб на Trenio.by.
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
                >
                  Открыть {pending.label}
                </a>
              </AlertDialogAction>
            ) : null}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
