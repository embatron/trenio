import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { consumeRateLimit, RATE_LIMITED_MESSAGE } from "@/auth/rate-limit";
import { clientIpFromHeaders } from "@/auth/request-meta";
import { optionalAuthMiddleware } from "@/auth/middleware";
import { getDb } from "@/db";
import { catalogProfiles, clubBranches, clubMemberships, users } from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { reviewPlainText, reviewTextLength } from "@/lib/catalog/review-html";
import { CLUB_PATH_SLUG } from "@/lib/clubs/model";
import { storedClubPhone } from "@/lib/clubs/rules";
import { logCaught, markLogged, writeLog } from "@/lib/log/logger";
import { maskPhone } from "@/lib/log/redact";
import { renderLetter } from "@/lib/mail/letter";
import { mailAppUrl, sendMail } from "@/lib/mail/send.server";
import { SITE_EMAIL } from "@/lib/seo/site";

const MESSAGE_MAX = 1000;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function journalSubject(email: string, phone: string): string | undefined {
  if (email) return email;
  return maskPhone(phone) ?? undefined;
}

async function clubClaimTarget(slug: string) {
  const [row] = await getDb()
    .select({
      profileId: catalogProfiles.id,
      slug: catalogProfiles.slug,
      name: clubBranches.name,
      status: catalogProfiles.status,
      emailVerifiedAt: users.emailVerifiedAt,
      phoneVerifiedAt: users.phoneVerifiedAt,
    })
    .from(catalogProfiles)
    .innerJoin(clubBranches, eq(clubBranches.profileId, catalogProfiles.id))
    .leftJoin(
      clubMemberships,
      and(
        eq(clubMemberships.profileId, catalogProfiles.id),
        eq(clubMemberships.role, "owner"),
        eq(clubMemberships.status, "active"),
      ),
    )
    .leftJoin(users, eq(users.id, clubMemberships.userId))
    .where(and(eq(catalogProfiles.slug, slug), eq(catalogProfiles.kind, "club_branch")))
    .limit(1);
  return row ?? null;
}

/** An owner asks to confirm an unconfirmed club. The letter goes to the public mailbox. */
export const sendClubClaimFn = createServerFn({ method: "POST" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      slug: z.string().trim().regex(CLUB_PATH_SLUG),
      message: z.string().trim().min(1).max(4000),
      phone: z.string().trim().max(40).optional(),
      email: z.string().trim().max(120).optional(),
      company: z.string().trim().max(120).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const user = context.user;
    const ip = clientIpFromHeaders(getRequest().headers.get("x-real-ip"));
    if (data.company) {
      void writeLog({
        level: "warn",
        domain: "form",
        action: "form.club_claim",
        outcome: "denied",
        message: "Пустое поле формы было заполнено.",
        actorUserId: user?.id,
        target: data.slug,
        context: { reason: "honeypot" },
      });
      return { ok: true as const };
    }

    const message = reviewPlainText(data.message).trim();
    const chars = reviewTextLength(message);
    if (!message || chars < 5) {
      throw new AuthError("Напишите сообщение хотя бы в несколько слов.", "VALIDATION");
    }
    if (chars > MESSAGE_MAX) {
      throw new AuthError("Сообщение не длиннее 1000 символов.", "VALIDATION");
    }

    const email = (data.email ?? "").trim().toLowerCase();
    const phoneRaw = (data.phone ?? "").trim();
    const phone = phoneRaw ? storedClubPhone(phoneRaw) : null;
    if (email && !EMAIL.test(email)) {
      throw new AuthError("Напишите почту.", "VALIDATION");
    }
    if (phoneRaw && !phone) {
      throw new AuthError("Напишите телефон Беларуси.", "VALIDATION");
    }
    if (!email && !phone) {
      throw new AuthError("Напишите телефон или почту.", "VALIDATION");
    }

    const club = await clubClaimTarget(data.slug);
    if (!club || club.status !== "published") {
      throw new AuthError("Клуб не найден.", "VALIDATION");
    }
    if (club.emailVerifiedAt || club.phoneVerifiedAt) {
      throw new AuthError("Этот клуб уже подтверждён.", "VALIDATION");
    }

    const byIp = await consumeRateLimit(`club-claim:${ip}`, 60 * 60_000, 5);
    if (!byIp.ok) {
      void writeLog({
        level: "warn",
        domain: "form",
        action: "form.club_claim",
        outcome: "denied",
        message: RATE_LIMITED_MESSAGE,
        actorUserId: user?.id,
        subject: journalSubject(email, phone ?? ""),
        target: club.slug,
      });
      throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    }

    const letter = renderLetter({
      title: "Заявка владельца клуба",
      lead: "Человек просит подтвердить, что клуб его",
      service: true,
      lines: [
        `Клуб: ${club.name || club.slug}`,
        `Страница: ${mailAppUrl()}/clubs/${club.slug}`,
        email ? `Почта: ${email}` : "",
        phone ? `Телефон: ${phone}` : "",
      ].filter(Boolean),
      quote: message,
    });
    try {
      const sent = await sendMail({
        to: [SITE_EMAIL],
        replyTo: email || undefined,
        subject: `Владелец клуба: ${club.slug}`,
        text: letter.text,
        html: letter.html,
      });
      if (!sent) {
        void writeLog({
          level: "error",
          domain: "form",
          action: "form.club_claim",
          outcome: "failure",
          message: "Заявка владельца клуба не отправилась.",
          actorUserId: user?.id,
          subject: journalSubject(email, phone ?? ""),
          target: club.slug,
          context: { chars },
        });
        const failure = new AuthError("Не удалось отправить сообщение. Попробуйте ещё раз.", "VALIDATION");
        markLogged(failure);
        throw failure;
      }
    } catch (error) {
      if (error instanceof AuthError) throw error;
      logCaught("form", "form.club_claim", error, {
        actorUserId: user?.id,
        subject: journalSubject(email, phone ?? ""),
        target: club.slug,
      });
      const failure = new AuthError("Не удалось отправить сообщение. Попробуйте ещё раз.", "VALIDATION");
      markLogged(failure);
      throw failure;
    }
    void writeLog({
      level: "info",
      domain: "form",
      action: "form.club_claim",
      outcome: "success",
      message: "Заявка владельца клуба отправлена.",
      actorUserId: user?.id,
      subject: journalSubject(email, phone ?? ""),
      target: club.slug,
      context: { chars },
    });
    return { ok: true as const };
  });
