import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

import { optionalAuthMiddleware } from "@/auth/middleware";
import { consumeRateLimit, RATE_LIMITED_MESSAGE } from "@/auth/rate-limit";
import { clientIpFromHeaders } from "@/auth/request-meta";
import { AuthError } from "@/lib/auth/errors";
import { reviewPlainText, reviewTextLength } from "@/lib/catalog/review-html";
import { logCaught, markLogged, writeLog } from "@/lib/log/logger";
import { renderLetter } from "@/lib/mail/letter";
import { sendMail } from "@/lib/mail/send.server";
import { SITE_EMAIL } from "@/lib/seo/site";

const MESSAGE_MAX = 2000;

/** A question from the about page. The letter goes to the public mailbox. */
export const sendAboutQuestionFn = createServerFn({ method: "POST" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      name: z.string().trim().min(1).max(80),
      email: z.string().trim().email().max(120),
      message: z.string().trim().min(1).max(4000),
      company: z.string().trim().max(120).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const user = context.user;
    const ip = clientIpFromHeaders(getRequest().headers.get("x-real-ip"));
    const email = data.email.trim();
    if (data.company) {
      void writeLog({
        level: "warn",
        domain: "form",
        action: "form.about",
        outcome: "denied",
        message: "Пустое поле формы было заполнено.",
        actorUserId: user?.id,
        subject: email,
        context: { reason: "honeypot" },
      });
      return { ok: true as const };
    }

    const name = data.name.replace(/[\r\n]+/g, " ").trim();
    const message = reviewPlainText(data.message).trim();
    const chars = reviewTextLength(message);
    if (!name) throw new AuthError("Напишите, как к вам обращаться.", "VALIDATION");
    if (chars < 5) throw new AuthError("Напишите вопрос хотя бы в несколько слов.", "VALIDATION");
    if (chars > MESSAGE_MAX) throw new AuthError("Вопрос не длиннее 2000 символов.", "VALIDATION");

    const byIp = await consumeRateLimit(`about-question:${ip}`, 60 * 60_000, 5);
    if (!byIp.ok) {
      void writeLog({
        level: "warn",
        domain: "form",
        action: "form.about",
        outcome: "denied",
        message: RATE_LIMITED_MESSAGE,
        actorUserId: user?.id,
        subject: email,
      });
      throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    }

    const letter = renderLetter({
      title: "Вопрос со страницы «О проекте»",
      lead: "Посетитель написал с trenio.by/about",
      service: true,
      lines: [`Имя: ${name}`, `Почта: ${email}`],
      quote: message,
    });
    try {
      const sent = await sendMail({
        to: [SITE_EMAIL],
        replyTo: email,
        subject: "Вопрос со страницы «О проекте»",
        text: letter.text,
        html: letter.html,
      });
      if (!sent) {
        void writeLog({
          level: "error",
          domain: "form",
          action: "form.about",
          outcome: "failure",
          message: "Вопрос со страницы «О проекте» не отправился.",
          actorUserId: user?.id,
          subject: email,
          context: { chars },
        });
        const failure = new AuthError("Не удалось отправить сообщение. Попробуйте ещё раз.", "VALIDATION");
        markLogged(failure);
        throw failure;
      }
    } catch (error) {
      if (error instanceof AuthError) throw error;
      logCaught("form", "form.about", error, {
        actorUserId: user?.id,
        subject: email,
      });
      const failure = new AuthError("Не удалось отправить сообщение. Попробуйте ещё раз.", "VALIDATION");
      markLogged(failure);
      throw failure;
    }
    void writeLog({
      level: "info",
      domain: "form",
      action: "form.about",
      outcome: "success",
      message: "Вопрос со страницы «О проекте» отправлен.",
      actorUserId: user?.id,
      subject: email,
      context: { chars },
    });
    return { ok: true as const };
  });
