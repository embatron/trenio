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
      <span className="about-ask__logo" aria-hidden="true" />
      <span className="about-ask__spot about-ask__spot--sun" aria-hidden="true" />
      <span className="about-ask__spot about-ask__spot--dots" aria-hidden="true" />
      <span className="about-ask__spot about-ask__spot--wash" aria-hidden="true" />
      <span className="about-ask__spot about-ask__spot--coin" aria-hidden="true" />
      <span className="about-ask__spot about-ask__spot--spark" aria-hidden="true" />
      <div className="layout-container about-ask__grid">
        <div className="about-ask__copy">
          <h2 id="contact-question-title">Если остались вопросы</h2>
          <p>Напишите, если после рассказа что-то осталось неясным. Ответим на почту, которую укажете.</p>
          <p>Занятие, расписание и оплату по-прежнему обсуждают напрямую с тренером или клубом.</p>
        </div>
        <form className="about-ask__form" onSubmit={(event) => void submit(event)} noValidate>
          <label className="about-ask__trap">
            Компания
            <input tabIndex={-1} autoComplete="off" value={company} onChange={(event) => setCompany(event.target.value)} />
          </label>
          <label className="about-ask__field">
            <span className="about-ask__label">Ваше имя</span>
            <input
              className="about-ask__control"
              name="name"
              autoComplete="name"
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </label>
          <label className="about-ask__field is-major">
            <span className="about-ask__label">
              Ваш email
              <abbr className="about-ask__required" title="обязательное поле">*</abbr>
            </span>
            <input
              className="about-ask__control"
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              maxLength={120}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label className="about-ask__field">
            <span className="about-ask__label">Ваш вопрос</span>
            <textarea
              className="about-ask__control"
              name="message"
              rows={5}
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
          <button type="submit" className="about-ask__submit" disabled={pending}>
            {pending ? "Отправка…" : "Отправить"}
          </button>
        </form>
      </div>
    </section>
  );
}

const CSS = `
.about-ask {
  position: relative;
  overflow: hidden;
  padding-top: clamp(96px, 14vw, 176px);
  padding-bottom: clamp(96px, 12vw, 148px);
  scroll-margin-top: var(--header-h, 96px);
  background: linear-gradient(145deg, #ff6a4a 0%, #f04b50 46%, #9b1d3a 100%);
  color: #fff;
}
.about-ask__logo {
  position: absolute;
  z-index: 0;
  right: -8%;
  bottom: -34%;
  width: min(52vw, 560px);
  aspect-ratio: 1;
  background: url("/brand/trenio-symbol-white.svg") center / contain no-repeat;
  opacity: 0.18;
  transform: rotate(-12deg);
  pointer-events: none;
}
.about-ask__spot {
  position: absolute;
  z-index: 0;
  border-radius: 50%;
  pointer-events: none;
}
.about-ask__spot--sun {
  width: 72px;
  height: 72px;
  top: 18px;
  right: 14%;
  background: #ffd166;
}
.about-ask__spot--dots {
  width: 16px;
  height: 16px;
  top: 28px;
  left: 38%;
  background: #ffd166;
  box-shadow:
    12px 34px 0 8px rgba(255, 209, 102, 0.95),
    -4px 76px 0 2px rgba(255, 255, 255, 0.55);
}
.about-ask__spot--wash {
  width: min(46vw, 440px);
  height: min(46vw, 440px);
  left: -10%;
  bottom: -46%;
  background: rgba(255, 255, 255, 0.14);
}
.about-ask__spot--coin {
  width: 44px;
  height: 44px;
  top: 22px;
  left: 8%;
  background: #ffd166;
}
.about-ask__spot--spark {
  width: 14px;
  height: 14px;
  right: 6%;
  bottom: 36px;
  background: #ffd166;
  box-shadow:
    -28px 6px 0 3px rgba(255, 255, 255, 0.5),
    -6px 36px 0 7px #ffe08a,
    -42px 38px 0 -1px rgba(255, 255, 255, 0.38),
    10px 30px 0 -2px rgba(255, 209, 102, 0.85);
}
.about-ask__grid {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--layout-gap);
  align-items: start;
}
.about-ask__copy h2 {
  margin: 0 0 14px;
  font-size: var(--fs-section);
  letter-spacing: var(--tracking-heading);
  font-weight: var(--fw-heading);
  color: #fff;
}
.about-ask__copy p {
  margin: 0 0 14px;
  font-size: 17px;
  line-height: 1.6;
  font-weight: var(--fw-body);
  color: rgba(255, 255, 255, 0.9);
}
.about-ask__copy p:last-child { margin-bottom: 0; }
.about-ask__form {
  display: grid;
  gap: 14px;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
}
.about-ask__field { display: grid; gap: 6px; }
.about-ask__label {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 14px;
  font-weight: var(--fw-title);
  color: #fff;
}
.about-ask__field.is-major .about-ask__label { font-size: 18px; }
.about-ask__required {
  color: #ffe08a;
  font-size: 18px;
  font-weight: var(--fw-title);
  text-decoration: none;
}
.about-ask__control {
  width: 100%;
  min-height: 48px;
  padding: 12px 14px;
  border: 0;
  border-radius: 14px;
  background: #fff;
  color: var(--dark);
  font: inherit;
  font-size: 16px;
  line-height: 1.4;
}
.about-ask__field.is-major .about-ask__control { min-height: 64px; font-size: 18px; }
textarea.about-ask__control { min-height: 140px; resize: vertical; }
.about-ask__control:focus-visible {
  outline: 3px solid #fff;
  outline-offset: 2px;
}
.about-ask__error { margin: 0; color: #ffe08a; font-size: 14px; line-height: 1.4; }
.about-ask__submit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 48px;
  padding: 10px 22px;
  border: 0;
  border-radius: 999px;
  background: #fff;
  color: var(--dark);
  cursor: pointer;
  font: inherit;
  font-size: 16px;
  font-weight: var(--fw-title);
}
.about-ask__submit:hover { color: var(--primary-dark); }
.about-ask__submit:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
.about-ask__submit:disabled { opacity: 0.72; cursor: default; }
.about-ask__trap {
  position: absolute;
  left: -9999px;
  width: 1px;
  height: 1px;
  overflow: hidden;
}
.about-ask__trap input { width: 1px; height: 1px; border: 0; padding: 0; }
@media (min-width: 640px) {
  .about-ask__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (min-width: 1024px) {
  .about-ask__grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .about-ask__form { grid-column: 2 / -1; }
}
`;
