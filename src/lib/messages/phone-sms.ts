import { sql } from "drizzle-orm";

import { sendQuickSms } from "@/auth/sms";
import { normalizeBelarusMobile } from "@/lib/auth/phone";
import { getDb } from "@/db";
import { minskToday } from "@/lib/catalog/trainer-periods";
import { maskPhone, writeLog } from "@/lib/log/logger";
import { phoneNoticeInsteadOfMail } from "@/lib/mail/notice-rules";
import { isLocalOnlyTrainer } from "@/lib/sync/policy";

/** One Cyrillic segment. No message body and no link. */
export const PHONE_MESSAGE_SMS = "Trenio.by: вам написали. Откройте кабинет.";

const THREAD_URL = /^https:\/\/trenio\.by\/me\/messages\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function phoneMessageSmsDue(input: {
  phoneLogin: boolean;
  allowsMessages: boolean;
  otherSpokeLast: boolean;
  /** The last message is still above this person's read cursor. */
  unread: boolean;
  sentOn: string | null;
  today: string;
}): boolean {
  return input.phoneLogin
    && input.allowsMessages
    && input.otherSpokeLast
    && input.unread
    && input.sentOn !== input.today;
}

/** The one-off note that names the thread. The daily text stays link-free. */
export function phoneMessageLinkSms(url: string): string {
  if (!THREAD_URL.test(url)) throw new Error("Ссылка на диалог не подходит для SMS.");
  return `Trenio.by: вам написали. ${url}`;
}

export function phoneMessageThreadUrl(conversationId: string): string {
  return `https://trenio.by/me/messages/${conversationId}`;
}

type Candidate = {
  userId: string;
  phone: string | null;
  email: string;
  emailVerifiedAt: Date | null;
  phoneVerifiedAt: Date | null;
  allowsMessages: boolean;
  slug: string;
  side: "owner" | "client";
  conversationId: string;
  sentOn: string | null;
};

function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === "object" && "rows" in result && Array.isArray((result as { rows: unknown }).rows)) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

async function candidates(): Promise<Candidate[]> {
  const result = await getDb().execute(sql`
    WITH waiting AS (
      SELECT
        owner.id AS user_id,
        owner.phone,
        owner.email,
        owner.email_verified_at,
        owner.phone_verified_at,
        owner.mail_messages,
        profile.slug,
        'owner'::text AS side,
        conversation.id AS conversation_id,
        last_message.created_at
      FROM trainer_profiles AS profile
      JOIN users AS owner ON owner.id = profile.owner_user_id
      JOIN conversations AS conversation ON conversation.trainer_profile_id = profile.id
      JOIN LATERAL (
        SELECT id, sender_id, created_at
        FROM messages
        WHERE conversation_id = conversation.id AND deleted_at IS NULL
        ORDER BY id DESC
        LIMIT 1
      ) AS last_message ON true
      WHERE last_message.sender_id = conversation.user_id
        AND owner.id <> conversation.user_id
        AND (conversation.peer_deleted_at IS NULL OR last_message.created_at > conversation.peer_deleted_at)
        AND NOT EXISTS (
          SELECT 1 FROM conversation_reads AS seen
          WHERE seen.conversation_id = conversation.id
            AND seen.user_id = owner.id
            AND seen.last_read_message_id >= last_message.id
        )
        AND profile.slug <> 'test-trener'
        AND NOT EXISTS (
          SELECT 1 FROM user_roles AS sender_role
          WHERE sender_role.user_id = last_message.sender_id
            AND sender_role.role IN ('admin', 'superadmin')
        )
      UNION ALL
      SELECT
        client.id,
        client.phone,
        client.email,
        client.email_verified_at,
        client.phone_verified_at,
        client.mail_messages,
        profile.slug,
        'client'::text,
        conversation.id,
        last_message.created_at
      FROM conversations AS conversation
      JOIN users AS client ON client.id = conversation.user_id
      JOIN trainer_profiles AS profile ON profile.id = conversation.trainer_profile_id
      JOIN LATERAL (
        SELECT id, sender_id, created_at
        FROM messages
        WHERE conversation_id = conversation.id AND deleted_at IS NULL
        ORDER BY id DESC
        LIMIT 1
      ) AS last_message ON true
      WHERE last_message.sender_id <> conversation.user_id
        AND (conversation.user_deleted_at IS NULL OR last_message.created_at > conversation.user_deleted_at)
        AND NOT EXISTS (
          SELECT 1 FROM conversation_reads AS seen
          WHERE seen.conversation_id = conversation.id
            AND seen.user_id = client.id
            AND seen.last_read_message_id >= last_message.id
        )
        AND profile.slug <> 'test-trener'
        AND NOT EXISTS (
          SELECT 1 FROM user_roles AS sender_role
          WHERE sender_role.user_id = last_message.sender_id
            AND sender_role.role IN ('admin', 'superadmin')
        )
    )
    SELECT DISTINCT ON (waiting.user_id)
      waiting.user_id,
      waiting.phone,
      waiting.email,
      waiting.email_verified_at,
      waiting.phone_verified_at,
      waiting.mail_messages,
      waiting.slug,
      waiting.side,
      waiting.conversation_id,
      to_char(sms.sent_on, 'YYYY-MM-DD') AS sent_on
    FROM waiting
    LEFT JOIN message_phone_sms AS sms ON sms.user_id = waiting.user_id
    ORDER BY waiting.user_id, waiting.created_at DESC
  `);
  return rowsOf<{
    user_id: string;
    phone: string | null;
    email: string;
    email_verified_at: Date | null;
    phone_verified_at: Date | null;
    mail_messages: boolean;
    slug: string;
    side: "owner" | "client";
    conversation_id: string;
    sent_on: string | null;
  }>(result).map((row) => ({
    userId: row.user_id,
    phone: row.phone,
    email: row.email,
    emailVerifiedAt: row.email_verified_at,
    phoneVerifiedAt: row.phone_verified_at,
    allowsMessages: row.mail_messages,
    slug: row.slug,
    side: row.side,
    conversationId: row.conversation_id,
    sentOn: row.sent_on,
  }));
}

function due(row: Candidate, today: string): boolean {
  if (isLocalOnlyTrainer(row.slug)) return false;
  return phoneMessageSmsDue({
    phoneLogin: phoneNoticeInsteadOfMail({
      email: row.email,
      emailVerifiedAt: row.emailVerifiedAt,
      phone: row.phone,
      phoneVerifiedAt: row.phoneVerifiedAt,
    }),
    allowsMessages: row.allowsMessages,
    otherSpokeLast: true,
    unread: true,
    sentOn: row.sentOn,
    today,
  });
}

async function claim(row: Candidate, today: string): Promise<boolean> {
  const claimed = await getDb().execute(sql`
    INSERT INTO message_phone_sms (user_id, sent_on, conversation_id)
    VALUES (${row.userId}, ${today}::date, ${row.conversationId})
    ON CONFLICT (user_id) DO UPDATE
      SET sent_on = EXCLUDED.sent_on,
          conversation_id = EXCLUDED.conversation_id,
          sent_at = now()
      WHERE message_phone_sms.sent_on IS DISTINCT FROM EXCLUDED.sent_on
    RETURNING user_id
  `);
  return rowsOf(claimed).length > 0;
}

async function release(userId: string, today: string) {
  await getDb().execute(sql`
    DELETE FROM message_phone_sms
    WHERE user_id = ${userId} AND sent_on = ${today}::date
  `);
}

async function deliver(row: Candidate, today: string, text: string) {
  const phone = normalizeBelarusMobile(row.phone ?? "");
  if (!phone) return "skipped" as const;
  if (!(await claim(row, today))) return "held" as const;
  const sent = await sendQuickSms(phone, text);
  if (!sent) {
    await release(row.userId, today);
    await writeLog({
      level: "warn",
      domain: "sms",
      action: "sms.message",
      outcome: "skipped",
      message: "SMS о сообщении не отправлено.",
      subject: maskPhone(phone),
      target: row.conversationId,
    });
    return "skipped" as const;
  }
  await writeLog({
    level: "info",
    domain: "sms",
    action: "sms.message",
    outcome: "success",
    message: "SMS о сообщении отправлено.",
    subject: maskPhone(phone),
    target: row.conversationId,
  });
  return "sent" as const;
}

export async function runPhoneMessageSms(input: { dry?: boolean; linkSlug?: string } = {}) {
  const today = minskToday();
  const linkSlug = (input.linkSlug ?? "").trim().toLowerCase();
  const dueRows = (await candidates()).filter((row) => due(row, today));
  const chosen = linkSlug
    ? dueRows.filter((row) => row.side === "owner" && row.slug.toLowerCase() === linkSlug)
    : dueRows;
  if (input.dry) {
    return {
      today,
      people: chosen.map((row) => ({ side: row.side, slug: row.slug })),
      sent: 0,
      skipped: 0,
    };
  }
  let sent = 0;
  let skipped = 0;
  for (const row of chosen) {
    const text = linkSlug
      ? phoneMessageLinkSms(phoneMessageThreadUrl(row.conversationId))
      : PHONE_MESSAGE_SMS;
    const result = await deliver(row, today, text);
    if (result === "sent") sent += 1;
    else if (result === "skipped") skipped += 1;
  }
  return {
    today,
    people: chosen.map((row) => ({ side: row.side, slug: row.slug })),
    sent,
    skipped,
  };
}
