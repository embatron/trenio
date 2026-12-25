import { randomUUID } from "node:crypto";

import { and, desc, eq, isNotNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { getDb } from "@/db";
import {
  catalogProfiles,
  clubBranches,
  clubMemberships,
  conversations,
  messages,
  sessionRequests,
  trainerProfiles,
  users,
} from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { plainToEditorHtml } from "@/lib/messages/breaks";
import { storedGivenName } from "@/lib/auth/login-name";
import { messageNoticePath } from "@/lib/notices/logic";
import {
  ensureConversation,
  requireConversation,
  sendMessage,
  type MessageActor,
} from "@/lib/messages/service";
import {
  nextDayNoticeDelayMs,
  normalizeSlots,
  normalizeWeekStarts,
  openSession,
  openWeekSession,
  readOfferLines,
  readWeekStarts,
  sessionCard,
  sessionCardExpired,
  sessionParagraph,
  sessionSide,
  sessionWeekParagraph,
  type SessionCardDto,
  type SessionParty,
  type SessionStatus,
} from "@/lib/messages/sessions";

const aboutTrainer = alias(trainerProfiles, "session_about_trainer");

function personName(firstName: string | null, lastName: string | null, email: string | null) {
  const given = storedGivenName(firstName, email);
  return [given, lastName].filter(Boolean).join(" ") || "Пользователь";
}

function trainingPlace(city: string, district: string, address: string | null) {
  const town = [city, district].map((part) => part.trim()).filter(Boolean).join(", ");
  const street = (address ?? "").trim();
  if (!street) return town;
  if (!town) return street;
  return street.toLowerCase().includes(town.toLowerCase()) ? street : `${town}, ${street}`;
}

function asStatus(value: string): SessionStatus {
  if (value === "confirmed" || value === "declined" || value === "cancelled") return value;
  return "open";
}

function asSlots(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

/** Opens the thread when needed and posts one offer. The other side answers. */
export async function proposeSession(
  actor: MessageActor,
  input: { conversationId?: string; trainerProfileSlug?: string; slots?: string[]; weekStarts?: (string | null)[]; note?: string; clientId: string; aboutTrainerSlug?: string },
) {
  const week = input.weekStarts ? normalizeWeekStarts(input.weekStarts) : null;
  if (week && !week.ok) throw new AuthError(week.message, "VALIDATION");
  const slots = week ? null : normalizeSlots(input.slots ?? []);
  if (slots && !slots.ok) throw new AuthError(slots.message, "VALIDATION");
  let conversationId = input.conversationId;
  if (!conversationId) {
    if (!input.trainerProfileSlug) throw new AuthError("Не указана переписка.", "VALIDATION");
    conversationId = (await ensureConversation(actor, input.trainerProfileSlug)).conversationId;
  }
  const loaded = await requireConversation(actor, conversationId, "write");
  const side = sessionSide(actor.id, loaded.conversation.userId, loaded.profile.ownerUserId);
  const cardId = loaded.conversation.trainerProfileId || loaded.conversation.clubProfileId;
  if (!side || !cardId || !loaded.profile.ownerUserId) {
    throw new AuthError("Запись доступна в диалоге с тренером или клубом.", "VALIDATION");
  }
  if (side === "client" && actor.roles.includes("club") && !actor.roles.includes("trainer")) {
    throw new AuthError("Клуб принимает записи и сам не записывается.", "VALIDATION");
  }
  const offer = week?.ok ? openWeekSession(side, week.value) : openSession(side, slots && slots.ok ? slots.value : []);
  if (!offer.awaiting) throw new AuthError("Не удалось отправить запрос.", "VALIDATION");
  const intro = side === "client" ? "Хочу записаться" : "Предлагаю время тренировки";
  const note = offer.weekStarts ? (input.note ?? "").trim() : "";
  if (offer.weekStarts && !note) throw new AuthError("Введите сообщение.", "VALIDATION");
  const sent = await sendMessage(actor, {
    conversationId,
    body: note
      ? plainToEditorHtml(note)
      : offer.weekStarts
        ? sessionWeekParagraph(intro, offer.weekStarts)
        : sessionParagraph(intro, offer.slots),
    clientId: input.clientId,
    attachSession: { awaiting: offer.awaiting, slots: offer.slots, weekStarts: offer.weekStarts },
    aboutTrainerSlug: input.aboutTrainerSlug,
    letterDelayMs: nextDayNoticeDelayMs(),
    noticeDetail: offer.weekStarts ? "Запись в группу" : "Запись на тренировку",
  });
  return { conversationId, message: sent.message };
}

/** Confirm one offered time, decline the offer, or replace it. The decision and its message commit together. */
export async function answerSessionRequest(
  actor: MessageActor,
  input: { requestId: string; action: "confirm" | "decline" | "counter" | "cancel"; slot?: string; slots?: string[]; note?: string },
) {
  const [row] = await getDb()
    .select({ conversationId: sessionRequests.conversationId })
    .from(sessionRequests)
    .where(eq(sessionRequests.id, input.requestId))
    .limit(1);
  if (!row) throw new AuthError("Запрос не найден.", "VALIDATION");
  const detail = input.action === "confirm"
    ? "Тренировка подтверждена"
    : input.action === "decline"
      ? "Время отклонено"
      : input.action === "cancel"
        ? "Запись отменили"
        : "Другое время тренировки";
  await sendMessage(actor, {
    conversationId: row.conversationId,
    body: "",
    clientId: randomUUID(),
    letterDelayMs: nextDayNoticeDelayMs(),
    noticeDetail: detail,
    sessionDecision: {
      requestId: input.requestId,
      action: input.action,
      slot: input.slot ?? null,
      slots: input.slots ?? null,
      note: input.note ?? null,
    },
  });
  return { conversationId: row.conversationId, session: null as SessionCardDto | null };
}

export type SessionListItem = {
  id: string;
  status: SessionStatus;
  waitLabel: string;
  yours: boolean;
  /** This account still has to answer, and the time has not passed. */
  waiting: boolean;
  slots: { start: string; label: string }[];
  chosenLabel: string | null;
  who: string;
  clientName: string;
  trainerName: string;
  trainerSlug: string;
  /** The public card this request belongs to. */
  cardKind: SessionParty;
  /** City, district, and street of the card. */
  place: string;
  /** `in` is a request to this account's card. `out` is a request this account sent. */
  direction: "in" | "out";
  /** Club trainer the booking names. Empty for an ordinary request. */
  aboutName: string;
  href: string;
  updatedAt: string;
};

/** Every offer this account sent or has to answer, newest first. */
export async function listMySessions(actor: MessageActor): Promise<SessionListItem[]> {
  const rows = await getDb()
    .select({
      id: sessionRequests.id,
      status: sessionRequests.status,
      awaiting: sessionRequests.awaiting,
      slots: sessionRequests.slots,
      weekStarts: sessionRequests.weekStarts,
      offerLines: sessionRequests.offerLines,
      chosenStart: sessionRequests.chosenStart,
      updatedAt: sessionRequests.updatedAt,
      conversationId: conversations.id,
      userId: conversations.userId,
      ownerId: trainerProfiles.ownerUserId,
      trainerFirst: trainerProfiles.firstName,
      trainerLast: trainerProfiles.lastName,
      trainerSlug: trainerProfiles.slug,
      trainerCity: trainerProfiles.city,
      trainerDistrict: trainerProfiles.district,
      trainerAddress: trainerProfiles.address,
      clubOwnerId: clubMemberships.userId,
      clubName: clubBranches.name,
      clubSlug: catalogProfiles.slug,
      clubCity: catalogProfiles.city,
      clubDistrict: clubBranches.district,
      clubAddress: clubBranches.address,
      clientFirst: users.firstName,
      clientLast: users.lastName,
      clientEmail: users.email,
      aboutFull: aboutTrainer.fullName,
      aboutFirst: aboutTrainer.firstName,
      aboutLast: aboutTrainer.lastName,
    })
    .from(sessionRequests)
    .innerJoin(conversations, eq(conversations.id, sessionRequests.conversationId))
    .leftJoin(messages, eq(messages.id, sessionRequests.messageId))
    .leftJoin(aboutTrainer, eq(aboutTrainer.id, messages.aboutTrainerId))
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, conversations.trainerProfileId))
    .leftJoin(catalogProfiles, eq(catalogProfiles.id, conversations.clubProfileId))
    .leftJoin(clubBranches, eq(clubBranches.profileId, conversations.clubProfileId))
    .leftJoin(clubMemberships, and(
      eq(clubMemberships.profileId, conversations.clubProfileId),
      eq(clubMemberships.role, "owner"),
      eq(clubMemberships.status, "active"),
    ))
    .innerJoin(users, eq(users.id, conversations.userId))
    .where(and(
      or(isNotNull(conversations.trainerProfileId), isNotNull(conversations.clubProfileId)),
      or(
        eq(conversations.userId, actor.id),
        eq(trainerProfiles.ownerUserId, actor.id),
        eq(clubMemberships.userId, actor.id),
      ),
    ))
    .orderBy(desc(sessionRequests.updatedAt));
  return rows.map((row) => {
    const club = Boolean(row.clubSlug);
    const ownerId = club ? row.clubOwnerId : row.ownerId;
    const party: SessionParty = club ? "club" : "trainer";
    const viewer = sessionSide(actor.id, row.userId, ownerId);
    const awaiting = row.awaiting === "client" || row.awaiting === "trainer" ? row.awaiting : null;
    const slots = asSlots(row.slots);
    const card = sessionCard({
      id: row.id,
      status: asStatus(row.status),
      awaiting,
      slots,
      chosen: row.chosenStart ? row.chosenStart.toISOString() : null,
      lines: readOfferLines(row.offerLines, slots, awaiting),
      weekStarts: readWeekStarts(row.weekStarts),
    }, viewer, party);
    const clientName = personName(row.clientFirst, row.clientLast, row.clientEmail);
    const trainerName = club ? (row.clubName || "Клуб") : personName(row.trainerFirst, row.trainerLast, null);
    const who = viewer === "trainer" ? clientName : trainerName;
    return {
      id: row.id,
      status: card.status,
      waitLabel: card.waitLabel,
      yours: card.yours,
      waiting: card.yours && card.status === "open" && !sessionCardExpired(card),
      slots: card.slots,
      chosenLabel: card.chosenLabel,
      who,
      clientName,
      trainerName,
      trainerSlug: club ? (row.clubSlug ?? "") : (row.trainerSlug ?? ""),
      cardKind: party,
      place: club
        ? trainingPlace(row.clubCity ?? "", row.clubDistrict ?? "", row.clubAddress)
        : trainingPlace(row.trainerCity ?? "", row.trainerDistrict ?? "", row.trainerAddress),
      direction: viewer === "trainer" ? "in" : "out",
      href: messageNoticePath(actor.roles, row.conversationId),
      updatedAt: row.updatedAt.toISOString(),
      aboutName: (row.aboutFull ?? "").trim() || [row.aboutFirst, row.aboutLast].filter(Boolean).join(" "),
    };
  });
}

/** How many requests still wait for this account, excluding a time that has already passed. */
export async function countWaitingSessions(actor: MessageActor): Promise<number> {
  const items = await listMySessions(actor);
  return items.filter((item) => item.waiting).length;
}
