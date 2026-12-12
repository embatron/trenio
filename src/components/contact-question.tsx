import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";

import { sendAboutQuestionFn } from "@/lib/about/question.functions";

export function ContactQuestion({ page }: { page: "about" | "contacts" }) {
  const send = useServerFn(sendAboutQuestionFn);
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [company, setCompany] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const nextName = name.trim();
    const nextEmail = email.trim();
    const nextMessage = message.trim();
    if (!nextName) {
      setError("Напишите, как к вам обращаться.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      setError("Укажите email, чтобы мы могли ответить.");
      return;
    }
    if ([...nextMessage].length < 5) {
      setError("Напишите вопрос хотя бы в несколько слов.");
      return;
    }
    setPending(true);
    setError("");
    try {
      await send({
        data: { name: nextName, email: nextEmail, message: nextMessage, company, page },
      });
      await navigate({ to: "/about/thanks" });
    } catch (caught) {
      const text = caught instanceof Error ? caught.message.trim() : "";
      setError(text && !text.startsWith("[") && !text.startsWith("{") ? text : "Не удалось отправить сообщение. Попробуйте ещё раз.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="about-ask" aria-labelledby="contact-question-title">
      <style>{CSS}</style>
      <div className="layout-container about-ask__grid">
        <div className="about-ask__copy">
          <h2 id="contact-question-title">Если остались вопросы</h2>
          <p>Напишите нам, если хотите узнать о Trenio больше. Ответим на указанную почту.</p>
        </div>
        <form className="about-ask__form" onSubmit={(event) => void submit(event)} noValidate>
          <label className="about-ask__trap">
            Компания
            <input tabIndex={-1} autoComplete="off" value={company} onChange={(event) => setCompany(event.target.value)} />
          </label>
          <div className="about-ask__row">
            <label className="about-ask__field">
              <span className="about-ask__label">Ваше имя</span>
              <input
                className="about-ask__control"
                name="name"
                autoComplete="name"
                placeholder="Как к вам обращаться?"
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="about-ask__field">
              <span className="about-ask__label">Ваш email</span>
              <input
                className="about-ask__control"
                type="email"
                name="email"
                autoComplete="email"
                inputMode="email"
                placeholder="name@example.com"
                maxLength={120}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>
          </div>
          <label className="about-ask__field">
            <span className="about-ask__label">Ваш вопрос</span>
            <textarea
              className="about-ask__control"
              name="message"
              rows={6}
              placeholder="Напишите ваш вопрос..."
              maxLength={2000}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              required
            />
          </label>
          {error ? (
            <p className="about-ask__error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="about-ask__actions">
            <button type="submit" className="about-ask__submit" disabled={pending}>
              {pending ? "Отправка…" : "Отправить вопрос"}
              {pending ? null : (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M10 6l6 6-6 6" />
                </svg>
              )}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}

const CSS = `
.about-ask {
  box-sizing: border-box;
  padding-block: clamp(48px, 7vw, 88px);
  scroll-margin-top: var(--header-h, 96px);
  background: var(--dark);
  color: #fff;
}
.about-ask__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: clamp(28px, 4vw, 48px);
  align-items: center;
}
.about-ask__copy h2 {
  margin: 0 0 16px;
  max-width: 8em;
  font-size: clamp(32px, 4.6vw, 52px);
  font-weight: var(--fw-heading);
  letter-spacing: -0.04em;
  line-height: 1.05;
  color: #fff;
}
.about-ask__copy p {
  margin: 0;
  max-width: 28em;
  font-size: 16px;
  line-height: 1.55;
  font-weight: var(--fw-body);
  color: rgba(255, 255, 255, 0.82);
}
.about-ask__form {
  position: relative;
  display: grid;
  gap: 16px;
  margin: 0;
  padding: clamp(22px, 3vw, 32px);
  border: 0;
  border-radius: var(--card-radius);
  background: #fff;
  color: var(--dark);
}
.about-ask__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}
.about-ask__field { display: grid; gap: 8px; min-width: 0; }
.about-ask__label {
  font-size: 14px;
  font-weight: var(--fw-ui);
  color: var(--dark);
}
.about-ask__control {
  width: 100%;
  min-height: 48px;
  padding: 12px 14px;
  border: 0;
  border-radius: var(--radius-control);
  background: var(--light-bg);
  color: var(--dark);
  font: inherit;
  font-size: 16px;
  line-height: 1.4;
}
.about-ask__control::placeholder { color: #c4a8a8; }
textarea.about-ask__control { min-height: 148px; resize: vertical; }
.about-ask__control:focus-visible {
  outline: 3px solid rgba(var(--primary-rgb), 0.45);
  outline-offset: 2px;
}
.about-ask__error { margin: 0; color: var(--primary-dark); font-size: 14px; line-height: 1.4; }
.about-ask__actions { display: flex; justify-content: flex-end; }
.about-ask__submit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 48px;
  padding: 10px 22px;
  border: 0;
  border-radius: 999px;
  background: var(--primary);
  color: #fff;
  box-shadow: 0 12px 26px rgba(var(--primary-rgb), 0.28);
  cursor: pointer;
  font: inherit;
  font-size: 16px;
  font-weight: var(--fw-title);
  transition: background-color 0.35s ease, transform 0.35s ease;
}
.about-ask__submit svg {
  width: 18px;
  height: 18px;
  flex: none;
  fill: none;
  stroke: currentColor;
  stroke-width: var(--icon-stroke);
  stroke-linecap: round;
  stroke-linejoin: round;
}
.about-ask__submit:hover { background: var(--primary-dark); transform: translateY(-2px); }
.about-ask__submit:focus-visible { outline: 3px solid rgba(var(--primary-rgb), 0.45); outline-offset: 3px; }
.about-ask__submit:disabled { opacity: 0.72; cursor: default; transform: none; }
.about-ask__trap {
  position: absolute;
  left: -9999px;
  width: 1px;
  height: 1px;
  overflow: hidden;
}
.about-ask__trap input { width: 1px; height: 1px; border: 0; padding: 0; }
@media (min-width: 560px) {
  .about-ask__row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (min-width: 900px) {
  .about-ask__grid { grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr); }
}
@media (prefers-reduced-motion: reduce) {
  .about-ask__submit:hover { transform: none; }
}
`;
