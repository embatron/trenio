import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent, type ReactNode } from "react";

import { HoneypotField, honeypotFromForm } from "@/components/auth/honeypot-field";
import { BelarusPhoneInput } from "@/components/belarus-phone-input";
import { InstagramIcon, TelegramIcon } from "@/components/brand-icons";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { authErrorMessage } from "@/lib/auth/errors";
import { BY_PHONE_COUNTRY_PREFIX } from "@/lib/auth/phone";
import { submitClubWelcomeFn } from "@/lib/catalog/club-welcome.functions";
import { infoPageCopy, infoPageHead } from "@/lib/seo/pages";

const page = infoPageCopy("joinClub");

export const Route = createFileRoute("/join/club")({
  head: () => infoPageHead("joinClub"),
  component: ClubWelcomePage,
});

const CSS = `
.welcome-page { min-height: 100vh; display: flex; flex-direction: column; background: var(--light-bg); color: var(--text); }
.welcome-main { flex: 1; }
.welcome-hero { padding-block: clamp(28px, 5vw, 64px) clamp(48px, 7vw, 88px); background: linear-gradient(180deg, #fff 0%, var(--light-bg) 72%); }
.welcome-crumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 28px; color: var(--muted); font-size: 14px; }
.welcome-crumbs a { color: var(--muted); text-decoration: none; }
.welcome-crumbs a:hover { color: var(--primary); }
.welcome-grid { display: grid; grid-template-columns: minmax(0, 0.92fr) minmax(320px, 1.08fr); gap: clamp(24px, 4vw, 48px); align-items: start; }
.welcome-copy h1 { margin: 0 0 16px; font-size: var(--fs-display); letter-spacing: -0.04em; color: var(--dark); }
.welcome-copy p { margin: 0 0 14px; max-width: 40rem; font-size: 16px; line-height: 1.55; color: var(--text); }
.welcome-copy a { color: var(--primary); font-weight: var(--fw-title); text-decoration: underline; text-underline-offset: 3px; }
.welcome-card {
  position: relative; padding: clamp(20px, 3vw, 28px);
  border: 1px solid rgba(var(--primary-rgb), 0.28); border-radius: calc(var(--card-radius) + 4px);
  background: linear-gradient(180deg, #fff 0%, #fff6f5 100%);
  box-shadow: 0 28px 64px rgba(var(--primary-rgb), 0.22);
}
.welcome-card h2 { margin: 0 0 6px; font-size: 26px; letter-spacing: -0.03em; color: var(--dark); }
.welcome-lead { margin: 0 0 18px; color: var(--text); font-size: 15px; line-height: 1.45; }
.welcome-field { display: grid; gap: 8px; margin: 0 0 12px; }
.welcome-label { display: flex; align-items: baseline; gap: 8px; font-size: 14px; font-weight: var(--fw-ui); color: var(--dark); }
.welcome-field small { color: var(--primary-dark); font-size: 12px; font-weight: var(--fw-title); }
.welcome-field.is-main .welcome-label { font-size: 18px; }
.welcome-input {
  display: flex; align-items: center; gap: 12px; min-height: 52px;
  padding: 0 14px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--white);
}
.welcome-field.is-main .welcome-input { min-height: 64px; border-color: rgba(var(--primary-rgb), 0.45); }
.welcome-input:focus-within { border-color: var(--primary); box-shadow: 0 0 0 4px rgba(var(--primary-rgb), 0.16); }
.welcome-input svg { width: 22px; height: 22px; flex: 0 0 auto; display: block; }
.welcome-line { width: 22px; height: 22px; flex: 0 0 auto; stroke: currentColor; fill: none; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; color: var(--muted); }
.welcome-input input {
  flex: 1 1 auto; width: 100%; min-width: 0; height: 24px; margin: 0; padding: 0;
  border: 0; outline: 0; background: transparent; color: var(--text); font: inherit; font-size: 16px; line-height: 24px;
}
.welcome-field.is-main .welcome-input input { font-size: 18px; }
.welcome-input input::placeholder { color: var(--muted); opacity: 1; }
.welcome-error { margin: 0 0 12px; color: var(--primary-dark); font-size: 14px; }
.welcome-submit {
  width: 100%; min-height: 56px; margin-top: 4px; border: 0; border-radius: 999px; cursor: pointer;
  background: var(--primary); color: #fff; font: inherit; font-size: 18px; font-weight: var(--fw-title);
}
.welcome-submit:hover:not(:disabled) { background: var(--primary-dark); }
.welcome-submit:disabled { opacity: 0.7; cursor: default; }
.welcome-done { display: grid; gap: 8px; padding-block: 12px 4px; }
.welcome-done h2, .welcome-done p { margin: 0; }
.welcome-done p { font-size: 16px; line-height: 1.5; }
.welcome-page .auth-hp { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
@media (max-width: 960px) {
  .welcome-grid { grid-template-columns: 1fr; }
}
`;

function PhoneIcon() {
  return (
    <svg className="welcome-line" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.5 2.7a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.4-1.4a2 2 0 0 1 2.1-.5c.9.2 1.8.4 2.7.5A2 2 0 0 1 22 16.9z" />
    </svg>
  );
}

function ClubWelcomePage() {
  const submit = useServerFn(submitClubWelcomeFn);
  const [name, setName] = useState("");
  const [instagram, setInstagram] = useState("");
  const [telegram, setTelegram] = useState("");
  const [phone, setPhone] = useState(BY_PHONE_COUNTRY_PREFIX);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const honeypot = honeypotFromForm(event.currentTarget);
    if (name.trim().length < 2) {
      setError("Укажи название клуба.");
      return;
    }
    setError(null);
    setPending(true);
    void submit({ data: { name, instagram, telegram, phone, honeypot } })
      .then((result) => {
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setDone(true);
      })
      .catch((err: unknown) => setError(authErrorMessage(err)))
      .finally(() => setPending(false));
  };

  return (
    <div className="welcome-page">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <SiteHeader />
      <main className="welcome-main">
        <section className="welcome-hero" aria-labelledby="club-welcome-title">
          <div className="layout-container">
            <nav className="welcome-crumbs" aria-label="Хлебные крошки">
              <Link to="/">Главная</Link>
              <span aria-hidden="true">/</span>
              <span className="is-current" aria-current="page">
                {page.crumb}
              </span>
            </nav>
            <div className="welcome-grid">
              <div className="welcome-copy">
                <h1 id="club-welcome-title">Добавить клуб</h1>
                <p>
                  Клуб показывает место и команду. Профиль тренера при этом остаётся о человеке: его
                  опыт, подход и условия занятий не растворяются в списке услуг.
                </p>
                <p>
                  Оставь название и хотя бы один контакт. Заявку посмотрим и напишем. Размещение
                  бесплатное. Тренер может{" "}
                  <Link to="/join/trainer">подать заявку отдельно</Link>.
                </p>
              </div>
              <form className="welcome-card" onSubmit={onSubmit}>
                <HoneypotField />
                {done ? (
                  <div className="welcome-done">
                    <h2>Спасибо</h2>
                    <p>Заявку клуба приняли. Скоро посмотрим её и напишем.</p>
                  </div>
                ) : (
                  <>
                    <h2>Заявка клуба</h2>
                    <p className="welcome-lead">Название обязательно. Instagram, Telegram и телефон — как удобно связаться.</p>
                    <Field label="Название" hint="самое важное" main>
                      <input
                        type="text"
                        name="name"
                        autoComplete="organization"
                        placeholder="Название клуба"
                        aria-invalid={error ? true : undefined}
                        value={name}
                        onChange={(event) => {
                          setName(event.target.value);
                          setError(null);
                        }}
                      />
                    </Field>
                    <Field label="Instagram">
                      <InstagramIcon />
                      <input
                        type="text"
                        name="instagram"
                        autoComplete="off"
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder="@имя или ссылка"
                        value={instagram}
                        onChange={(event) => {
                          setInstagram(event.target.value);
                          setError(null);
                        }}
                      />
                    </Field>
                    <Field label="Telegram">
                      <TelegramIcon />
                      <input
                        type="text"
                        name="telegram"
                        autoComplete="off"
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder="@имя или t.me/…"
                        value={telegram}
                        onChange={(event) => {
                          setTelegram(event.target.value);
                          setError(null);
                        }}
                      />
                    </Field>
                    <Field label="Телефон">
                      <PhoneIcon />
                      <BelarusPhoneInput
                        name="phone"
                        value={phone}
                        onValue={(next) => {
                          setPhone(next);
                          setError(null);
                        }}
                      />
                    </Field>
                    {error ? <p className="welcome-error">{error}</p> : null}
                    <button className="welcome-submit" type="submit" disabled={pending}>
                      {pending ? "Отправляем…" : "Подать заявку"}
                    </button>
                  </>
                )}
              </form>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

function Field({
  label,
  hint,
  main = false,
  children,
}: {
  label: string;
  hint?: string;
  main?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={`welcome-field${main ? " is-main" : ""}`}>
      <span className="welcome-label">
        {label}
        {hint ? <small>{hint}</small> : null}
      </span>
      <span className="welcome-input">{children}</span>
    </label>
  );
}
