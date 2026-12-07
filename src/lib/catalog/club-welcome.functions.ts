import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

import { clientIpFromHeaders } from "@/auth/request-meta";
import { consumeRateLimit, RATE_LIMITED_MESSAGE } from "@/auth/rate-limit";
import { getDb } from "@/db";
import { clubWelcomes } from "@/db/schema";
import { optionalBelarusPhone, parseInstagramHandle, parseTelegramHandle } from "@/lib/catalog/trainer-welcome";
import { maskPhone, writeLog } from "@/lib/log/logger";
import { renderLetter } from "@/lib/mail/letter";
import { sendMail } from "@/lib/mail/send.server";
import { SITE_EMAIL } from "@/lib/seo/site";

const clubWelcomeSchema = z.object({
  name: z.string().max(120),
  instagram: z.string().max(300).optional().default(""),
  telegram: z.string().max(300).optional().default(""),
  phone: z.string().max(40).optional().default(""),
  honeypot: z.string().max(200).optional().default(""),
});

export type ClubWelcomeResult = { ok: true } | { ok: false; message: string };

const CLUB_MAIL_FAILED = "Не получилось отправить. Попробуйте ещё раз.";

function clubName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 120) return null;
  return name;
}

async function mailClubWelcome(input: {
  name: string;
  instagram: string | null;
  telegram: string | null;
  phone: string | null;
}) {
  const lines = [
    `Клуб: ${input.name}`,
    input.instagram ? `Instagram: ${input.instagram}` : "",
    input.telegram ? `Telegram: @${input.telegram}` : "",
    input.phone ? `Телефон: ${input.phone}` : "",
  ].filter(Boolean);
  const letter = renderLetter({
    title: "Заявка клуба",
    lead: "Добавить клуб",
    service: true,
    lines,
  });
  return sendMail({
    to: [SITE_EMAIL],
    subject: "Заявка со страницы «Добавить клуб»",
    text: letter.text,
    html: letter.html,
  });
}

export const submitClubWelcomeFn = createServerFn({ method: "POST" })
  .validator(clubWelcomeSchema)
  .handler(async ({ data }): Promise<ClubWelcomeResult> => {
    if (data.honeypot.trim()) {
      await writeLog({
        level: "warn",
        domain: "form",
        action: "form.club",
        outcome: "denied",
        message: "Заявка клуба отклонена.",
        route: "/join/club",
        context: { reason: "honeypot" },
      });
      return { ok: true };
    }

    const request = getRequest();
    const ip = clientIpFromHeaders(request.headers.get("x-real-ip"));
    const limit = await consumeRateLimit(`club-welcome:${ip}`, 15 * 60_000, 8);
    if (!limit.ok) return { ok: false, message: RATE_LIMITED_MESSAGE };

    const name = clubName(data.name);
    if (!name) return { ok: false, message: "Укажи название клуба." };

    const instagramRaw = data.instagram.trim();
    const instagram = instagramRaw ? parseInstagramHandle(instagramRaw) : null;
    if (instagramRaw && !instagram) {
      return { ok: false, message: "Укажи имя в Instagram или ссылку на профиль." };
    }

    const telegramRaw = data.telegram.trim();
    const telegram = telegramRaw ? parseTelegramHandle(telegramRaw) : null;
    if (telegramRaw && !telegram) {
      return { ok: false, message: "Укажи имя в Telegram или ссылку t.me/…" };
    }

    const phone = optionalBelarusPhone(data.phone);
    if (phone.error) return { ok: false, message: "Укажи мобильный номер РБ: +375 25/29/33/44 …" };
    if (!instagram && !telegram && !phone.phone) {
      return { ok: false, message: "Оставь Instagram, Telegram или номер телефона." };
    }

    try {
      const mailed = await mailClubWelcome({ name, instagram, telegram, phone: phone.phone });
      if (!mailed) {
        await writeLog({
          level: "error",
          domain: "form",
          action: "form.club",
          outcome: "failure",
          message: "Письмо заявки клуба не ушло.",
          subject: maskPhone(phone.phone),
          target: name,
          route: "/join/club",
        });
        return { ok: false, message: CLUB_MAIL_FAILED };
      }
      await getDb().insert(clubWelcomes).values({
        name,
        instagram,
        telegram,
        phone: phone.phone,
      });
      await writeLog({
        level: "info",
        domain: "form",
        action: "form.club",
        outcome: "success",
        message: "Заявка клуба принята.",
        subject: maskPhone(phone.phone),
        target: name,
        route: "/join/club",
      });
      return { ok: true };
    } catch (error) {
      await writeLog({
        level: "error",
        domain: "form",
        action: "form.club",
        outcome: "failure",
        message: "Заявка клуба не сохранилась.",
        route: "/join/club",
        error,
      });
      return { ok: false, message: "Не получилось отправить. Попробуйте ещё раз." };
    }
  });
