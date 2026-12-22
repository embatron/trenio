import { eq } from "drizzle-orm";

import { sendQuickSms } from "@/auth/sms";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { normalizeBelarusMobile } from "@/lib/auth/phone";
import { logCaught, writeLog } from "@/lib/log/logger";
import { canReceiveMailbox } from "@/lib/mail/notice-rules";

export type CabinetChannel = "email" | "phone";

/** The channel that confirmed the cabinet first. A later second channel does not replace it. */
export function cabinetChannel(input: {
  email: string;
  emailVerifiedAt: Date | null;
  phone: string | null;
  phoneVerifiedAt: Date | null;
}): CabinetChannel | null {
  const emailReady = canReceiveMailbox(input.email, input.emailVerifiedAt);
  const phoneReady = input.phoneVerifiedAt != null && Boolean(normalizeBelarusMobile(input.phone ?? ""));
  if (emailReady && phoneReady && input.emailVerifiedAt && input.phoneVerifiedAt) {
    return input.emailVerifiedAt.getTime() <= input.phoneVerifiedAt.getTime() ? "email" : "phone";
  }
  if (emailReady) return "email";
  if (phoneReady) return "phone";
  return null;
}

/** The sentence the client receives when the card confirms and the client has a phone. */
export function clientTrainingConfirmedSms(label: string, party: "trainer" | "club" = "trainer"): string {
  return `Отлично! Ваша тренировка на ${label} подтверждена ${party === "club" ? "клубом" : "тренером"}!`;
}

/** A confirmation quote, including messages stored before the list wording. */
export function isSessionConfirmQuote(quote: string): boolean {
  return quote.startsWith("Подтверждаем запись на групповую тренировку")
    || quote.startsWith("Подтверждаем запись на персональную тренировку")
    || quote.startsWith("Подтверждаю тренировку");
}

/** A short SMS for a trainer whose cabinet was confirmed by phone. Null for an ordinary chat line. */
export function trainerSessionSms(quote: string): string | null {
  if (isSessionConfirmQuote(quote)) return "Trenio.by: клиент подтвердил тренировку.";
  if (quote.startsWith("Хочу записаться")) return "Trenio.by: клиент просит тренировку.";
  if (quote.startsWith("Предлагаю время") || quote.startsWith("Предлагаю другое время")) {
    return "Trenio.by: предложили другое время.";
  }
  if (quote.startsWith("Не получится")) return "Trenio.by: время тренировки не подошло.";
  return null;
}

/** Letter title for a training message. Null keeps the ordinary «написал вам». */
export function sessionLetterCopy(quote: string): { title: string; subject: string } | null {
  const title = isSessionConfirmQuote(quote)
    ? "Тренировка подтверждена"
    : quote.startsWith("Хочу записаться")
      ? "Запрос на тренировку"
      : quote.startsWith("Предлагаю время") || quote.startsWith("Предлагаю другое время")
        ? "Предложение времени тренировки"
        : quote.startsWith("Не получится")
          ? "Время тренировки не подошло"
          : null;
  if (!title) return null;
  return { title, subject: `${title} на Trenio` };
}

/** Immediate confirmation SMS. A missing phone, an unconfirmed phone, or a switched-off «Сообщения» stays quiet. */
export async function sendClientTrainingSms(
  userId: string,
  label: string,
  party: "trainer" | "club" = "trainer",
): Promise<void> {
  try {
    const [row] = await getDb()
      .select({
        phone: users.phone,
        phoneVerifiedAt: users.phoneVerifiedAt,
        mailMessages: users.mailMessages,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const mobile = row?.phoneVerifiedAt ? normalizeBelarusMobile(row.phone ?? "") : null;
    if (!row || !mobile) return;
    if (!row.mailMessages) {
      void writeLog({
        level: "info",
        domain: "sms",
        action: "sms.send",
        outcome: "skipped",
        message: "SMS о тренировке не отправлено: уведомления о сообщениях выключены.",
      });
      return;
    }
    await sendQuickSms(mobile, clientTrainingConfirmedSms(label, party));
  } catch (error) {
    logCaught("sms", "sms.send", error);
  }
}
