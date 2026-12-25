import { sql } from "drizzle-orm";

import { sendQuickSms } from "@/auth/sms";
import { getDb } from "@/db";
import { normalizeBelarusMobile } from "@/lib/auth/phone";
import type { UserRole } from "@/lib/auth/types";
import { minskToday } from "@/lib/catalog/trainer-periods";
import { logCaught, maskPhone, writeLog } from "@/lib/log/logger";
import { canReceiveMailbox, phoneNoticeInsteadOfMail } from "@/lib/mail/notice-rules";
import { sendVerifiedServiceMail } from "@/lib/mail/account-notices";
import { mailAppUrl } from "@/lib/mail/send.server";
import { messageNoticePath } from "@/lib/notices/logic";
import { isLocalOnlyTrainer } from "@/lib/sync/policy";
import { formatSlotLabel, minskInstant, minskParts, readWeekStarts } from "@/lib/messages/sessions";

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

export type ReminderChannel = "email" | "sms";

export type Tomorrow = {
  on: string;
  mondayIndex: number;
};

/** The Europe/Minsk day after today, and that day's Monday-first index. */
export function minskTomorrow(now = new Date()): Tomorrow | null {
  const parts = minskParts(now);
  if (!parts) return null;
  const next = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + 1));
  const year = next.getUTCFullYear();
  const month = next.getUTCMonth() + 1;
  const day = next.getUTCDate();
  const utcDay = minskInstant(year, month, day, 12, 0).getUTCDay();
  return {
    on: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    mondayIndex: utcDay === 0 ? 6 : utcDay - 1,
  };
}

function clockOf(iso: string): string | null {
  const parts = minskParts(new Date(iso));
  if (!parts) return null;
  return `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
}

/** The clock to remind, or null when this confirmed row is not tomorrow. */
export function sessionReminderClock(input: {
  status: string;
  chosenStart: string | null;
  weekStarts: unknown;
  tomorrow: Tomorrow;
}): string | null {
  if (input.status !== "confirmed") return null;
  if (input.chosenStart) {
    if (minskToday(new Date(input.chosenStart)) !== input.tomorrow.on) return null;
    return clockOf(input.chosenStart);
  }
  const week = readWeekStarts(input.weekStarts);
  const clock = week?.[input.tomorrow.mondayIndex] ?? null;
  return clock && CLOCK.test(clock) ? clock : null;
}

export function sessionReminderSms(clock: string): string {
  return `Trenio.by: завтра тренировка в ${clock}.`;
}

export function sessionReminderLabel(input: {
  chosenStart: string | null;
  clock: string;
  tomorrow: Tomorrow;
}): string {
  if (input.chosenStart) return formatSlotLabel(input.chosenStart);
  const [year, month, day] = input.tomorrow.on.split("-").map(Number);
  const [hour, minute] = input.clock.split(":").map(Number);
  if (!year || !month || !day || hour == null || minute == null) return input.clock;
  return formatSlotLabel(minskInstant(year, month, day, hour, minute).toISOString());
}

/** A confirmed mailbox gets the letter. A phone login with no mailbox gets the SMS. */
export function sessionReminderChannel(input: {
  email: string;
  emailVerifiedAt: Date | null;
  phone: string | null;
  phoneVerifiedAt: Date | null;
  allowsMessages: boolean;
}): ReminderChannel | null {
  if (!input.allowsMessages) return null;
  if (canReceiveMailbox(input.email, input.emailVerifiedAt)) return "email";
  if (phoneNoticeInsteadOfMail(input)) return "sms";
  return null;
}

type Person = {
  userId: string;
  email: string;
  emailVerifiedAt: Date | null;
  phone: string | null;
  phoneVerifiedAt: Date | null;
  allowsMessages: boolean;
  roles: UserRole[];
};

type Due = {
  requestId: string;
  conversationId: string;
  slug: string;
  clock: string;
  label: string;
  person: Person;
  channel: ReminderChannel;
};

function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  if (result && typeof result === "object" && "rows" in result && Array.isArray((result as { rows: unknown }).rows)) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

function asRoles(value: unknown): UserRole[] {
  const list = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.replace(/^{|}$/g, "").split(",").filter(Boolean)
      : [];
  return list.filter((role): role is UserRole =>
    role === "user" || role === "trainer" || role === "club" || role === "admin" || role === "superadmin",
  );
}

async function dueRows(tomorrow: Tomorrow): Promise<Due[]> {
  const result = await getDb().execute(sql`
    SELECT
      request.id AS request_id,
      request.status,
      request.chosen_start,
      request.week_starts,
      conversation.id AS conversation_id,
      coalesce(profile.slug, club.slug, '') AS slug,
      client.id AS client_id,
      client.email AS client_email,
      client.email_verified_at AS client_email_verified_at,
      client.phone AS client_phone,
      client.phone_verified_at AS client_phone_verified_at,
      client.mail_messages AS client_mail_messages,
      owner.id AS owner_id,
      owner.email AS owner_email,
      owner.email_verified_at AS owner_email_verified_at,
      owner.phone AS owner_phone,
      owner.phone_verified_at AS owner_phone_verified_at,
      owner.mail_messages AS owner_mail_messages,
      coalesce((
        SELECT array_agg(role.role)
        FROM user_roles AS role
        WHERE role.user_id = client.id
      ), '{}') AS client_roles,
      coalesce((
        SELECT array_agg(role.role)
        FROM user_roles AS role
        WHERE role.user_id = owner.id
      ), '{}') AS owner_roles
    FROM session_requests AS request
    JOIN conversations AS conversation ON conversation.id = request.conversation_id
    JOIN users AS client ON client.id = conversation.user_id
    LEFT JOIN trainer_profiles AS profile ON profile.id = conversation.trainer_profile_id
    LEFT JOIN catalog_profiles AS club ON club.id = conversation.club_profile_id
    LEFT JOIN club_memberships AS membership
      ON membership.profile_id = conversation.club_profile_id
      AND membership.role = 'owner'
      AND membership.status = 'active'
    LEFT JOIN users AS owner ON owner.id = coalesce(profile.owner_user_id, membership.user_id)
    WHERE request.status = 'confirmed'
  `);
  const due: Due[] = [];
  for (const row of rowsOf<{
    request_id: string;
    status: string;
    chosen_start: Date | string | null;
    week_starts: unknown;
    conversation_id: string;
    slug: string;
    client_id: string;
    client_email: string;
    client_email_verified_at: Date | null;
    client_phone: string | null;
    client_phone_verified_at: Date | null;
    client_mail_messages: boolean;
    owner_id: string | null;
    owner_email: string | null;
    owner_email_verified_at: Date | null;
    owner_phone: string | null;
    owner_phone_verified_at: Date | null;
    owner_mail_messages: boolean | null;
    client_roles: unknown;
    owner_roles: unknown;
  }>(result)) {
    if (isLocalOnlyTrainer(row.slug)) continue;
    const chosenStart = row.chosen_start ? new Date(row.chosen_start).toISOString() : null;
    const clock = sessionReminderClock({
      status: row.status,
      chosenStart,
      weekStarts: row.week_starts,
      tomorrow,
    });
    if (!clock) continue;
    const label = sessionReminderLabel({ chosenStart, clock, tomorrow });
    const people: Person[] = [{
      userId: row.client_id,
      email: row.client_email,
      emailVerifiedAt: row.client_email_verified_at,
      phone: row.client_phone,
      phoneVerifiedAt: row.client_phone_verified_at,
      allowsMessages: row.client_mail_messages,
      roles: asRoles(row.client_roles),
    }];
    if (row.owner_id && row.owner_id !== row.client_id && row.owner_email) {
      people.push({
        userId: row.owner_id,
        email: row.owner_email,
        emailVerifiedAt: row.owner_email_verified_at,
        phone: row.owner_phone,
        phoneVerifiedAt: row.owner_phone_verified_at,
        allowsMessages: Boolean(row.owner_mail_messages),
        roles: asRoles(row.owner_roles),
      });
    }
    for (const person of people) {
      const channel = sessionReminderChannel(person);
      if (!channel) continue;
      due.push({
        requestId: row.request_id,
        conversationId: row.conversation_id,
        slug: row.slug,
        clock,
        label,
        person,
        channel,
      });
    }
  }
  return due;
}

async function claim(row: Due, sessionOn: string): Promise<boolean> {
  const claimed = await getDb().execute(sql`
    INSERT INTO session_reminders (request_id, user_id, session_on, channel)
    VALUES (${row.requestId}, ${row.person.userId}, ${sessionOn}::date, ${row.channel})
    ON CONFLICT (request_id, user_id, session_on) DO NOTHING
    RETURNING request_id
  `);
  return rowsOf(claimed).length > 0;
}

async function release(row: Due, sessionOn: string) {
  await getDb().execute(sql`
    DELETE FROM session_reminders
    WHERE request_id = ${row.requestId}
      AND user_id = ${row.person.userId}
      AND session_on = ${sessionOn}::date
  `);
}

async function deliver(row: Due, sessionOn: string): Promise<"sent" | "skipped" | "held"> {
  if (!(await claim(row, sessionOn))) return "held";
  try {
    if (row.channel === "sms") {
      const phone = normalizeBelarusMobile(row.person.phone ?? "");
      if (!phone || !(await sendQuickSms(phone, sessionReminderSms(row.clock)))) {
        await release(row, sessionOn);
        await writeLog({
          level: "warn",
          domain: "sms",
          action: "sms.session",
          outcome: "skipped",
          message: "SMS о завтрашней тренировке не отправлено.",
          subject: phone ? maskPhone(phone) : undefined,
          target: row.conversationId,
        });
        return "skipped";
      }
      await writeLog({
        level: "info",
        domain: "sms",
        action: "sms.session",
        outcome: "success",
        message: "SMS о завтрашней тренировке отправлено.",
        subject: maskPhone(phone),
        target: row.conversationId,
      });
      return "sent";
    }
    const href = `${mailAppUrl()}${messageNoticePath(row.person.roles, row.conversationId)}`;
    const sent = await sendVerifiedServiceMail({
      email: row.person.email,
      emailVerifiedAt: row.person.emailVerifiedAt,
      subject: "Напоминание о тренировке на Trenio",
      title: "Напоминание о тренировке",
      lead: "Завтра у вас тренировка.",
      lines: [row.label],
      action: { href, label: "Открыть диалог" },
    });
    if (!sent) {
      await release(row, sessionOn);
      return "skipped";
    }
    await writeLog({
      level: "info",
      domain: "email",
      action: "email.notice",
      outcome: "success",
      message: "Письмо о завтрашней тренировке отправлено.",
      subject: row.person.email,
      target: row.conversationId,
    });
    return "sent";
  } catch (error) {
    await release(row, sessionOn);
    logCaught(row.channel === "sms" ? "sms" : "email", row.channel === "sms" ? "sms.session" : "email.notice", error, {
      target: row.conversationId,
    });
    return "skipped";
  }
}

export async function runSessionReminders(input: { dry?: boolean; now?: Date } = {}) {
  const tomorrow = minskTomorrow(input.now ?? new Date());
  if (!tomorrow) throw new Error("Не удалось прочитать завтрашний день.");
  const due = await dueRows(tomorrow);
  if (input.dry) {
    return {
      tomorrow: tomorrow.on,
      people: due.map((row) => ({ slug: row.slug, channel: row.channel, clock: row.clock })),
      sent: 0,
      skipped: 0,
    };
  }
  let sent = 0;
  let skipped = 0;
  for (const row of due) {
    const result = await deliver(row, tomorrow.on);
    if (result === "sent") sent += 1;
    else if (result === "skipped") skipped += 1;
  }
  return {
    tomorrow: tomorrow.on,
    people: due.map((row) => ({ slug: row.slug, channel: row.channel, clock: row.clock })),
    sent,
    skipped,
  };
}
