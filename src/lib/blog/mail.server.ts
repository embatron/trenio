import { and, eq, inArray } from "drizzle-orm";

import { getDb } from "@/db";
import { userRoles, users } from "@/db/schema";
import { writeLog } from "@/lib/log/logger";
import { renderLetter } from "@/lib/mail/letter";
import { canReceiveMailbox } from "@/lib/mail/notice-rules";
import { mailAppUrl, sendMail } from "@/lib/mail/send.server";

async function staffEmails() {
  const rows = await getDb()
    .select({ email: users.email })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .where(and(inArray(userRoles.role, ["admin", "superadmin"]), eq(users.status, "active")));
  return [...new Set(rows.map((row) => row.email))];
}

export async function notifyStaffAboutBlogPost(input: {
  title: string;
  authorName: string;
  update?: boolean;
}) {
  const letter = renderLetter({
    service: true,
    title: input.update ? "Изменения ждут модерации" : "Статья ждёт модерации",
    lead: input.update
      ? `Изменения в «${input.title}» отправлены на модерацию. На сайте остаётся прежняя статья.`
      : `«${input.title}» отправлена на модерацию.`,
    lines: [`Автор: ${input.authorName}`],
    action: { href: `${mailAppUrl()}/admin/blog`, label: "Разобрать" },
  });
  await sendMail({
    to: await staffEmails(),
    subject: input.update
      ? `Изменения на модерации: ${input.title}`
      : `Статья на модерации: ${input.title}`,
    text: letter.text,
    html: letter.html,
  });
}

export async function notifyAuthorAboutBlogPost(input: {
  email: string;
  emailVerifiedAt: Date | null;
  title: string;
  status: "published" | "rejected";
  note: string;
  path: string | null;
  update?: boolean;
}) {
  if (!canReceiveMailbox(input.email, input.emailVerifiedAt)) {
    void writeLog({
      level: "info",
      domain: "email",
      action: "email.notice",
      outcome: "skipped",
      message: "Письмо о статье не отправлено: почта не подтверждена.",
      subject: input.email,
    });
    return;
  }
  const published = input.status === "published";
  const lead = input.update
    ? published
      ? `Изменения в статье «${input.title}» опубликованы.`
      : `Изменения в статье «${input.title}» не прошли модерацию. На сайте остаётся прежняя статья.`
    : published
      ? `Ваша статья «${input.title}» была успешно опубликована.`
      : `Ваша статья «${input.title}» не прошла модерацию.`;
  const letter = renderLetter({
    title: input.update
      ? published
        ? "Изменения опубликованы"
        : "Изменения не прошли модерацию"
      : published
        ? "Статья опубликована"
        : "Статья не прошла модерацию",
    lead,
    lines: !published && input.note ? [input.note] : undefined,
    action:
      published && input.path
        ? { href: `${mailAppUrl()}${input.path}`, label: "Открыть статью" }
        : { href: `${mailAppUrl()}/me/blog`, label: "Мои статьи" },
  });
  await sendMail({
    to: [input.email],
    subject: input.update
      ? published
        ? `Изменения опубликованы: ${input.title}`
        : `Изменения не прошли модерацию: ${input.title}`
      : published
        ? `Статья опубликована: ${input.title}`
        : `Статья не прошла модерацию: ${input.title}`,
    text: letter.text,
    html: letter.html,
  });
}
