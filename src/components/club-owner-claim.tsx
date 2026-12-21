import { useServerFn } from "@tanstack/react-start";
import { useRef, useState, type FormEvent } from "react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { sendClubClaimFn } from "@/lib/clubs/claim-contact";

const CSS = `
.club-claim-dialog textarea, .club-claim-dialog input, .club-claim-dialog button { min-height: 44px; }
.club-claim-dialog textarea, .club-claim-dialog input { font-size: 16px; }
.club-claim-dialog .dialog-close { width: 44px; padding: 0; }
`;

export function ClubOwnerClaim({ slug }: { slug: string }) {
  const send = useServerFn(sendClubClaimFn);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const thanksRef = useRef<HTMLButtonElement>(null);

  function close(next: boolean) {
    if (!next) {
      setError("");
      setPending(false);
      setSent(false);
      setMessage("");
      setPhone("");
      setEmail("");
      setCompany("");
    }
    setOpen(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await send({ data: { slug, message, phone, email, company } });
      setSent(true);
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : "Не удалось отправить сообщение. Попробуйте ещё раз.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <style>{CSS}</style>
      <p className="club-owner-claim">
        <span>Вы владелец?</span>
        <span>
          <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
            Свяжитесь с нами
          </button>{" "}
          и подтвердите аккаунт.
        </span>
      </p>
      <AlertDialog open={open} onOpenChange={close}>
        <AlertDialogContent
          className="club-claim-dialog w-[calc(100%-32px)] max-w-[440px] rounded-[var(--card-radius)] border-[var(--line)] bg-white p-5"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            if (sent) thanksRef.current?.focus();
            else messageRef.current?.focus();
          }}
        >
          <AlertDialogHeader className="space-y-3 text-left">
            <AlertDialogTitle className="text-[20px] font-[var(--fw-heading)] text-[var(--dark)]">
              {sent ? "Спасибо, сообщение у нас" : "Подтвердить клуб"}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-[15px] leading-[1.55] text-[var(--text)]">
              {sent
                ? "Пожалуйста, подождите немного. Мы свяжемся с вами и поможем подтвердить клуб."
                : "Если подтвердите, что этот клуб ваш, вы сможете редактировать этот аккаунт и стать его владельцем."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {sent ? (
            <AlertDialogFooter className="gap-2 sm:space-x-0">
              <AlertDialogCancel
                ref={thanksRef}
                type="button"
                className="mt-0 min-h-11 rounded-full bg-[var(--primary)] px-5 text-white hover:bg-[var(--primary-dark)]"
              >
                Хорошо
              </AlertDialogCancel>
            </AlertDialogFooter>
          ) : (
            <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
              <label className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
                Компания
                <input tabIndex={-1} autoComplete="off" value={company} onChange={(event) => setCompany(event.target.value)} />
              </label>
              <label className="grid gap-1.5 text-[13px] text-[var(--muted)]">
                Сообщение
                <textarea
                  ref={messageRef}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  required
                  rows={4}
                  maxLength={4000}
                  placeholder="Напишите, что этот клуб ваш"
                  className="min-h-28 w-full resize-y rounded-2xl border border-[var(--line)] bg-white px-3 py-3 text-[var(--text)] outline-none focus-visible:border-[var(--primary)]"
                />
              </label>
              <label className="grid gap-1.5 text-[13px] text-[var(--muted)]">
                Телефон
                <input
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  maxLength={40}
                  autoComplete="tel"
                  inputMode="tel"
                  placeholder="+375 29 123-45-67"
                  className="h-11 w-full rounded-full border border-[var(--line)] bg-white px-4 text-[var(--text)] outline-none focus-visible:border-[var(--primary)]"
                />
              </label>
              <label className="grid gap-1.5 text-[13px] text-[var(--muted)]">
                E-mail
                <input
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  maxLength={120}
                  autoComplete="email"
                  inputMode="email"
                  placeholder="Почта"
                  className="h-11 w-full rounded-full border border-[var(--line)] bg-white px-4 text-[var(--text)] outline-none focus-visible:border-[var(--primary)]"
                />
              </label>
              {error ? <p className="m-0 text-[13px] text-[var(--primary-dark)]">{error}</p> : null}
              <AlertDialogFooter className="gap-2 sm:space-x-0">
                <AlertDialogCancel type="button" className="mt-0 min-h-11 rounded-full border-[var(--line)] bg-white px-4 text-[var(--dark)]" disabled={pending}>
                  Закрыть
                </AlertDialogCancel>
                <button
                  type="submit"
                  disabled={pending}
                  className="inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--primary)] px-5 text-[14px] font-[var(--fw-title)] text-white hover:bg-[var(--primary-dark)] disabled:opacity-60"
                >
                  {pending ? "Отправка…" : "Отправить"}
                </button>
              </AlertDialogFooter>
            </form>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
