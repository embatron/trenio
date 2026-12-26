import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { consumeRateLimit } from "@/auth/rate-limit";
import { getDb } from "@/db";
import {
  blogCommentReports,
  blogComments,
  blogPosts,
  blockedPairs,
  catalogProfiles,
  clubBranches,
  clubMemberships,
  conversationReads,
  conversations,
  messageAttachments,
  messageReactions,
  messageReports,
  messages,
  sessionRequests,
  trainerBranchLinks,
  trainerProfiles,
  users,
  type Conversation,
} from "@/db/schema";
import { AuthError, isAuthError } from "@/lib/auth/errors";
import { storedGivenName } from "@/lib/auth/login-name";
import { reviewPlainText, reviewTextLength, sanitizeReviewHtml } from "@/lib/catalog/review-html";
import type { TrainerSnippetDto } from "@/lib/messages/schemas";
import { trainerAccountReady } from "@/lib/catalog/trainer-verified";
import { instagramAccountNeedle } from "@/lib/instagram/account-query";
import { collapseMessageHtml, plainToEditorHtml } from "@/lib/messages/breaks";
import { isGodUser } from "@/lib/auth/god";
import { isStaff } from "@/lib/auth/roles";
import type { UserRole } from "@/lib/auth/types";
import {
  ATTACHMENT_BAD_TYPE,
  ATTACHMENT_TOO_MANY,
  ATTACHMENT_UNREADABLE,
  MESSAGE_ATTACHMENT_MAX_COUNT,
  decodeAttachmentDataUrl,
  sniffAttachment,
} from "@/lib/messages/attachments";
import { imageDecodes, removeMessageFile, writeMessageFile, writeMessagePreview } from "@/lib/messages/attachment-store";
import { logCaught, writeLog } from "@/lib/log/logger";
import { readMessageNotice, recordMessageNotice } from "@/lib/notices/service";
import { notifyStaffAboutReport, scheduleMessageNotification } from "@/lib/messages/notify";
import { publishReaction, publishThread } from "@/lib/messages/live-hub";
import { presenceDetailFor, presenceFor } from "@/lib/messages/presence";
import { trainerSeenMark } from "@/lib/messages/seen";
import { messageReceipt } from "@/lib/messages/receipts";
import type { Presence } from "@/lib/messages/schemas";
import { messageEditable, messagePersonMatches, messageSearchPattern, pickPairThread } from "@/lib/messages/pair";
import { sendClientTrainingSms } from "@/lib/messages/session-notice";
import {
  answerSession,
  formatSlotLabel,
  normalizeSlots,
  normalizeWeekStarts,
  readOfferLines,
  readWeekStarts,
  sessionCard,
  sessionConfirmHtml,
  sessionParagraph,
  sessionSide,
  weekConfirmLines,
  type SessionCardDto,
  type SessionSide,
  type SessionState,
} from "@/lib/messages/sessions";

const hostUsers = alias(users, "conversation_hosts");
import {
  CONVERSATION_PAGE_SIZE,
  DAILY_TRAINER_LIMIT_MESSAGE,
  DAILY_TRAINER_MESSAGE_LIMIT,
  FIRST_MESSAGE_MAX_LENGTH,
  MESSAGE_HTML_MAX_LENGTH,
  MESSAGE_MAX_LENGTH,
  MESSAGE_PAGE_SIZE,
  REPORT_COMMENT_MAX_LENGTH,
  REPORT_REASONS,
  type ConversationCursor,
  type ConversationListResult,
  type CounterpartDto,
  type MessageAttachmentDto,
  type MessageCursor,
  type MessageDto,
  type MessageQuoteDto,
  type MessagingSummary,
  type ReportRow,
  type ThreadResult,
  messageListPreview,
  messagePreview,
} from "@/lib/messages/schemas";

export type MessageActor = {
  id: string;
  roles: UserRole[];
};

export type ConversationAccess = {
  userId: string;
  ownerUserId: string | null;
  status: "open" | "closed";
  blocked: boolean;
  published: boolean;
  /** Set only for a staff or god read when this conversation has a complaint. */
  reported?: boolean;
};

type AccessMode = "read" | "write" | "close" | "reopen" | "block";

export function assertConversationAccess(actor: MessageActor, row: ConversationAccess, mode: AccessMode): void {
  const staff = isStaff(actor.roles);
  const participant = actor.id === row.userId || (row.ownerUserId != null && actor.id === row.ownerUserId);
  if (isGodUser(actor.id) && mode !== "read") return;
  if (mode === "read") {
    if (participant || (row.reported && (staff || isGodUser(actor.id)))) return;
    throw new AuthError("Нет доступа к этой переписке.", "FORBIDDEN");
  }
  if (mode === "write") {
    if (!participant) throw new AuthError("Нет доступа к этой переписке.", "FORBIDDEN");
    if (row.status !== "open") throw new AuthError("Переписка закрыта.", "VALIDATION");
    if (row.blocked) throw new AuthError("Переписка с этим профилем недоступна.", "FORBIDDEN");
    if (!row.published) throw new AuthError("Этот профиль пока не принимает сообщения.", "VALIDATION");
    return;
  }
  if (mode === "close") {
    const owner = row.ownerUserId != null && actor.id === row.ownerUserId;
    if (owner || staff) return;
    throw new AuthError("Закрыть переписку может тренер или администратор.", "FORBIDDEN");
  }
  if (mode === "reopen") {
    if (!staff) throw new AuthError("Открыть переписку может только администратор.", "FORBIDDEN");
    return;
  }
  if (mode === "block") {
    if (participant || staff) return;
    throw new AuthError("Заблокировать переписку может только её участник.", "FORBIDDEN");
  }
  if (!staff) throw new AuthError("Недостаточно прав.", "FORBIDDEN");
}

export function canMessage(input: {
  actorId: string;
  ownerUserId: string | null;
  published: boolean;
  blocked: boolean;
  accountReady?: boolean;
  readyMessage?: string;
}): { ok: true } | { ok: false; message: string } {
  if (isGodUser(input.actorId)) return { ok: true };
  if (input.ownerUserId && input.actorId === input.ownerUserId) {
    return { ok: false, message: "Нельзя написать своему профилю." };
  }
  if (!input.published) return { ok: false, message: "Этот профиль пока не принимает сообщения." };
  if (input.accountReady === false) {
    return {
      ok: false,
      message: input.readyMessage ?? "Написать можно, когда аккаунт тренера подтверждён.",
    };
  }
  if (input.blocked) return { ok: false, message: "Переписка с этим профилем недоступна." };
  return { ok: true };
}

export function cardPortrait(avatarPath: string, photos: readonly string[] | null | undefined) {
  const raw = photos?.find((item) => item.trim()) || avatarPath || "";
  return raw.split("?")[0].trim();
}

export function publicCardHref(slug: string, status: string, kind: "trainer" | "club" = "trainer") {
  if (status !== "published" || !slug) return null;
  return `/${kind === "club" ? "clubs" : "trainers"}/${slug}?src=chat`;
}

export function publicTrainerHref(slug: string, status: string) {
  return publicCardHref(slug, status, "trainer");
}

export function portraitPath(cardPath: string, accountPath: string) {
  return cardPath.trim() || accountPath.trim();
}

export function getCounterparty(input: {
  viewerId: string;
  conversationUserId: string;
  userName: string;
  userFirstName: string;
  userLastName: string;
  userAvatarPath: string;
  userHref: string | null;
  trainerName: string;
  trainerFirstName: string;
  trainerLastName: string;
  trainerAvatarPath: string;
  trainerSlug: string;
  trainerHref: string | null;
  presence?: Presence;
}): CounterpartDto {
  if (input.viewerId === input.conversationUserId) {
    return {
      name: input.trainerName,
      firstName: input.trainerFirstName,
      lastName: input.trainerLastName,
      avatarPath: input.trainerAvatarPath,
      slug: input.trainerSlug || null,
      href: input.trainerHref,
      kind: "trainer",
      presence: input.presence ?? "offline",
    };
  }
  return {
    name: input.userName,
    firstName: input.userFirstName,
    lastName: input.userLastName,
    avatarPath: input.userAvatarPath,
    slug: null,
    href: input.userHref,
    kind: "user",
    presence: input.presence ?? "offline",
  };
}

function counterpartUserId(viewerId: string, row: { userId: string; ownerUserId: string | null; hostUserId: string | null }) {
  if (viewerId === row.userId) return row.ownerUserId ?? row.hostUserId ?? "";
  return row.userId;
}

type OwnedFace = { avatarPath: string; href: string | null };

async function facesByOwner(userIds: string[]) {
  const ids = [...new Set(userIds.filter(Boolean))];
  const faces = new Map<string, OwnedFace>();
  if (ids.length === 0) return faces;
  const rows = await getDb()
    .select({
      ownerUserId: trainerProfiles.ownerUserId,
      slug: trainerProfiles.slug,
      status: trainerProfiles.status,
      avatarPath: trainerProfiles.avatarPath,
      photos: trainerProfiles.photos,
      updatedAt: trainerProfiles.updatedAt,
    })
    .from(trainerProfiles)
    .where(and(
      inArray(trainerProfiles.ownerUserId, ids),
      ne(trainerProfiles.createdSource, "branch_created"),
    ));
  const best = new Map<string, (typeof rows)[number]>();
  const rank = (status: string) => (status === "published" ? 2 : status === "archived" ? -1 : 1);
  for (const row of rows) {
    if (!row.ownerUserId || rank(row.status) < 0) continue;
    const current = best.get(row.ownerUserId);
    if (
      !current
      || rank(row.status) > rank(current.status)
      || (rank(row.status) === rank(current.status) && row.updatedAt > current.updatedAt)
    ) {
      best.set(row.ownerUserId, row);
    }
  }
  const clubs = await getDb()
    .select({
      ownerUserId: clubMemberships.userId,
      slug: catalogProfiles.slug,
      status: catalogProfiles.status,
      logoPath: clubBranches.logoPath,
      createdAt: clubBranches.createdAt,
    })
    .from(clubMemberships)
    .innerJoin(clubBranches, eq(clubBranches.profileId, clubMemberships.profileId))
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(and(
      inArray(clubMemberships.userId, ids),
      eq(clubMemberships.role, "owner"),
      eq(clubMemberships.status, "active"),
    ))
    .orderBy(asc(clubBranches.createdAt), asc(catalogProfiles.slug));
  const firstClub = new Map<string, (typeof clubs)[number]>();
  for (const row of clubs) {
    if (!firstClub.has(row.ownerUserId)) firstClub.set(row.ownerUserId, row);
  }
  for (const [id, row] of best) {
    faces.set(id, {
      avatarPath: cardPortrait(row.avatarPath, row.photos),
      href: publicTrainerHref(row.slug, row.status),
    });
  }
  for (const [id, row] of firstClub) {
    if (faces.has(id)) continue;
    faces.set(id, {
      avatarPath: row.logoPath.trim(),
      href: publicCardHref(row.slug, row.status, "club"),
    });
  }
  return faces;
}

function allows(actor: MessageActor, row: ConversationAccess, mode: AccessMode) {
  try {
    assertConversationAccess(actor, row, mode);
    return true;
  } catch {
    return false;
  }
}

function isParticipant(actorId: string, row: ConversationAccess) {
  return actorId === row.userId || (row.ownerUserId != null && actorId === row.ownerUserId);
}

/** The welcome thread is with the portal admin. It has no trainer card. */
function isPortalAdminThread(conversation: { hostUserId: string | null }) {
  return conversation.hostUserId != null;
}

type ClearStamps = { userId: string; userDeletedAt: Date | null; peerDeletedAt: Date | null };

function viewerDeletedAt(actorId: string, row: ClearStamps, ownerUserId: string | null) {
  if (actorId === row.userId) return row.userDeletedAt;
  if (ownerUserId != null && actorId === ownerUserId && actorId !== row.userId) return row.peerDeletedAt;
  return null;
}

function counterpartDeletedAt(actorId: string, row: ClearStamps, ownerUserId: string | null) {
  if (actorId === row.userId) return row.peerDeletedAt;
  if (ownerUserId != null && actorId === ownerUserId && actorId !== row.userId) return row.userDeletedAt;
  return null;
}

/** The active owner of the club card on this conversation. */
function clubOwnedBy(actorId: string) {
  return sql`EXISTS (
    SELECT 1 FROM club_memberships cm
    WHERE cm.profile_id = ${conversations.clubProfileId}
      AND cm.role = 'owner'
      AND cm.status = 'active'
      AND cm.user_id = ${actorId}::uuid
  )`;
}

/** Same check for raw SQL that already aliases the conversation as `c`. */
function clubOwnerOnAlias(actorId: string) {
  return sql`EXISTS (
    SELECT 1 FROM club_memberships cm
    WHERE cm.profile_id = c.club_profile_id
      AND cm.role = 'owner'
      AND cm.status = 'active'
      AND cm.user_id = ${actorId}::uuid
  )`;
}

/** A message stays visible when this account has not cleared the thread, or it arrived after that clear. */
function messageAfterClear(actorId: string) {
  return sql`m.created_at > COALESCE(
    CASE
      WHEN c.user_id = ${actorId}::uuid THEN c.user_deleted_at
      WHEN c.user_id <> ${actorId}::uuid
        AND (p.owner_user_id = ${actorId}::uuid OR c.host_user_id = ${actorId}::uuid OR ${clubOwnerOnAlias(actorId)})
      THEN c.peer_deleted_at
      ELSE NULL
    END,
    '-infinity'::timestamptz
  )`;
}

/** A stored message this account can still see. */
function keptAfterClear(actorId: string) {
  return sql`EXISTS (
    SELECT 1 FROM messages AS kept
    WHERE kept.conversation_id = ${conversations.id}
      AND kept.deleted_at IS NULL
      AND kept.created_at > CASE
        WHEN ${conversations.userId} = ${actorId}::uuid THEN COALESCE(${conversations.userDeletedAt}, '-infinity'::timestamptz)
        ELSE COALESCE(${conversations.peerDeletedAt}, '-infinity'::timestamptz)
      END
  )`;
}

/**
 * Hide a cleared thread that has nothing newer, unless this account opened it again.
 * The other account does not see a thread that never received a message.
 */
function stillListedFor(actorId: string) {
  const clearedAndQuiet = sql`(
    (
      ${conversations.userId} = ${actorId}::uuid
      AND ${conversations.userDeletedAt} IS NOT NULL
      AND (${conversations.userRevivedAt} IS NULL OR ${conversations.userRevivedAt} <= ${conversations.userDeletedAt})
    )
    OR (
      ${conversations.userId} <> ${actorId}::uuid
      AND (${trainerProfiles.ownerUserId} = ${actorId}::uuid OR ${conversations.hostUserId} = ${actorId}::uuid OR ${clubOwnedBy(actorId)})
      AND ${conversations.peerDeletedAt} IS NOT NULL
      AND (${conversations.peerRevivedAt} IS NULL OR ${conversations.peerRevivedAt} <= ${conversations.peerDeletedAt})
    )
  ) AND NOT ${keptAfterClear(actorId)}`;
  const neverArrived = sql`(
    ${conversations.userId} <> ${actorId}::uuid
    AND (${trainerProfiles.ownerUserId} = ${actorId}::uuid OR ${conversations.hostUserId} = ${actorId}::uuid OR ${clubOwnedBy(actorId)})
    AND NOT ${keptAfterClear(actorId)}
    AND NOT (
      ${conversations.peerRevivedAt} IS NOT NULL
      AND (${conversations.peerDeletedAt} IS NULL OR ${conversations.peerRevivedAt} > ${conversations.peerDeletedAt})
    )
  )`;
  return sql`NOT (${clearedAndQuiet}) AND NOT (${neverArrived})`;
}

function personName(firstName: string | null | undefined, lastName: string | null | undefined, email?: string | null) {
  const given = storedGivenName(firstName, email);
  return [given, lastName].filter(Boolean).join(" ") || "Пользователь";
}

function trainerLabel(fullName: string, firstName: string, lastName: string) {
  return fullName.trim() || personName(firstName, lastName) || "Тренер";
}

function snippetDetail(sports: Array<{ label?: string }> | null | undefined, city: string | null | undefined) {
  const names = (sports ?? []).map((sport) => sport.label?.trim() ?? "").filter(Boolean).slice(0, 2);
  const place = city?.trim() ?? "";
  return [...names, place].filter(Boolean).join(" · ");
}

/** The club card, or any club of the same owner when the shared thread is not the club card. */
export async function aboutTrainerOnThread(
  clubProfileId: string | null,
  ownerUserId: string | null,
  trainerSlug: string,
) {
  if (clubProfileId) return clubTrainerNote(clubProfileId, trainerSlug);
  if (!ownerUserId) return null;
  const clubs = await getDb()
    .select({ profileId: clubMemberships.profileId })
    .from(clubMemberships)
    .where(and(
      eq(clubMemberships.userId, ownerUserId),
      eq(clubMemberships.role, "owner"),
      eq(clubMemberships.status, "active"),
    ));
  for (const club of clubs) {
    const note = await clubTrainerNote(club.profileId, trainerSlug);
    if (note) return note;
  }
  return null;
}

/** A published trainer linked to this club. */
export async function clubTrainerNote(clubProfileId: string, trainerSlug: string): Promise<(TrainerSnippetDto & { id: string }) | null> {
  const slug = trainerSlug.trim();
  if (!slug) return null;
  const [row] = await getDb()
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      fullName: trainerProfiles.fullName,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      avatarPath: trainerProfiles.avatarPath,
      photos: trainerProfiles.photos,
      sports: trainerProfiles.sports,
      city: trainerProfiles.city,
    })
    .from(trainerProfiles)
    .innerJoin(trainerBranchLinks, and(
      eq(trainerBranchLinks.trainerProfileId, trainerProfiles.id),
      eq(trainerBranchLinks.clubBranchId, clubProfileId),
      eq(trainerBranchLinks.status, "active"),
    ))
    .where(and(
      eq(trainerProfiles.slug, slug),
      eq(trainerProfiles.status, "published"),
    ))
    .limit(1);
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    name: trainerLabel(row.fullName, row.firstName, row.lastName),
    photo: cardPortrait(row.avatarPath, row.photos),
    detail: snippetDetail(row.sports, row.city),
  };
}

async function snippetsByTrainerId(ids: string[]): Promise<Map<string, TrainerSnippetDto>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const map = new Map<string, TrainerSnippetDto>();
  if (unique.length === 0) return map;
  const rows = await getDb()
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      fullName: trainerProfiles.fullName,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      avatarPath: trainerProfiles.avatarPath,
      photos: trainerProfiles.photos,
      sports: trainerProfiles.sports,
      city: trainerProfiles.city,
    })
    .from(trainerProfiles)
    .where(inArray(trainerProfiles.id, unique));
  for (const row of rows) {
    map.set(row.id, {
      slug: row.slug,
      name: trainerLabel(row.fullName, row.firstName, row.lastName),
      photo: cardPortrait(row.avatarPath, row.photos),
      detail: snippetDetail(row.sports, row.city),
    });
  }
  return map;
}

function listedTrainer(row: {
  trainerFullName: string | null;
  trainerFirstName: string | null;
  trainerLastName: string | null;
  trainerAvatar: string | null;
  trainerSlug: string | null;
  hostUserId: string | null;
  hostAvatar: string | null;
  clubName?: string | null;
  clubSlug?: string | null;
  clubLogo?: string | null;
}) {
  if (row.clubSlug) {
    const name = row.clubName?.trim() || "Клуб";
    return {
      name,
      firstName: name,
      lastName: "",
      avatarPath: row.clubLogo ?? "",
      slug: row.clubSlug,
      kind: "club" as const,
    };
  }
  if (!row.trainerSlug && row.hostUserId) {
    return {
      name: "Trenioby",
      firstName: "Trenioby",
      lastName: "",
      avatarPath: row.hostAvatar ?? "",
      slug: "",
      kind: "trainer" as const,
    };
  }
  return {
    name: trainerLabel(row.trainerFullName ?? "", row.trainerFirstName ?? "", row.trainerLastName ?? ""),
    firstName: row.trainerFirstName ?? "",
    lastName: row.trainerLastName ?? "",
    avatarPath: row.trainerAvatar ?? "",
    slug: row.trainerSlug ?? "",
    kind: "trainer" as const,
  };
}

function asNumber(value: number | string | bigint) {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : 0;
}

function iso(value: Date | string | null) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function isUniqueViolation(error: unknown) {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if ((current as { code?: string }).code === "23505") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

async function assertSendRate(userId: string) {
  if (isGodUser(userId)) return;
  const minute = await consumeRateLimit(`msg:min:${userId}`, 60_000, 10);
  if (!minute.ok) {
    throw new AuthError(`Слишком много сообщений. Подождите ${minute.retryAfterSec} с.`, "RATE_LIMITED");
  }
  const day = await consumeRateLimit(`msg:day:${userId}`, 24 * 60 * 60_000, 300);
  if (!day.ok) throw new AuthError("Достигнут дневной лимит сообщений. Попробуйте завтра.", "RATE_LIMITED");
}

/** Messages this user already sent today, as the client of the thread. Replies from a profile owner are not counted. */
async function assertDailyTrainerOutreach(userId: string, trainerProfileId: string) {
  if (isGodUser(userId)) return;
  const [row] = await getDb()
    .select({
      trainers: sql<number>`count(distinct coalesce(${conversations.trainerProfileId}, ${conversations.clubProfileId}))::int`,
      includes: sql<boolean | string>`coalesce(bool_or(${conversations.trainerProfileId} = ${trainerProfileId} OR ${conversations.clubProfileId} = ${trainerProfileId}), false)`,
    })
    .from(messages)
    .innerJoin(conversations, eq(messages.conversationId, conversations.id))
    .where(
      and(
        eq(messages.senderId, userId),
        eq(conversations.userId, userId),
        sql`(${messages.createdAt} at time zone 'Europe/Minsk')::date = (now() at time zone 'Europe/Minsk')::date`,
      ),
    );
  const trainers = Number(row?.trainers ?? 0);
  const includes = row?.includes === true || row?.includes === "t" || row?.includes === "true";
  if (!includes && trainers >= DAILY_TRAINER_MESSAGE_LIMIT) {
    throw new AuthError(DAILY_TRAINER_LIMIT_MESSAGE, "RATE_LIMITED");
  }
}

type ProfileKind = "trainer" | "club";

type ProfileRow = {
  id: string;
  slug: string;
  status: string;
  ownerUserId: string | null;
  fullName: string;
  firstName: string;
  lastName: string;
  avatarPath: string;
  kind: ProfileKind;
  createdSource: string;
};

function clubProfile(row: {
  id: string;
  slug: string;
  status: string;
  ownerUserId: string | null;
  name: string;
  logoPath: string;
}): ProfileRow {
  return {
    id: row.id,
    slug: row.slug,
    status: row.status,
    ownerUserId: row.ownerUserId,
    fullName: row.name,
    firstName: row.name,
    lastName: "",
    avatarPath: row.logoPath,
    kind: "club",
    createdSource: "",
  };
}

const clubOwnerJoin = and(
  eq(clubMemberships.profileId, catalogProfiles.id),
  eq(clubMemberships.role, "owner"),
  eq(clubMemberships.status, "active"),
);

async function profileBySlug(slug: string): Promise<ProfileRow | null> {
  const [row] = await getDb()
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      status: trainerProfiles.status,
      ownerUserId: trainerProfiles.ownerUserId,
      fullName: trainerProfiles.fullName,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      avatarPath: trainerProfiles.avatarPath,
      createdSource: trainerProfiles.createdSource,
    })
    .from(trainerProfiles)
    .where(eq(trainerProfiles.slug, slug))
    .limit(1);
  if (row) return { ...row, kind: "trainer" };
  return clubByWhere(eq(catalogProfiles.slug, slug));
}

async function clubByWhere(where: ReturnType<typeof eq>): Promise<ProfileRow | null> {
  const [row] = await getDb()
    .select({
      id: catalogProfiles.id,
      slug: catalogProfiles.slug,
      status: catalogProfiles.status,
      ownerUserId: clubMemberships.userId,
      name: clubBranches.name,
      logoPath: clubBranches.logoPath,
    })
    .from(catalogProfiles)
    .innerJoin(clubBranches, eq(clubBranches.profileId, catalogProfiles.id))
    .leftJoin(clubMemberships, clubOwnerJoin)
    .where(and(where, eq(catalogProfiles.kind, "club_branch")))
    .limit(1);
  return row ? clubProfile(row) : null;
}

async function isBlocked(userId: string, trainerProfileId: string) {
  const [row] = await getDb()
    .select({ userId: blockedPairs.userId })
    .from(blockedPairs)
    .where(and(eq(blockedPairs.userId, userId), eq(blockedPairs.trainerProfileId, trainerProfileId)))
    .limit(1);
  return Boolean(row);
}

function accessFrom(conversation: Conversation, profile: ProfileRow, blocked: boolean): ConversationAccess {
  return {
    userId: conversation.userId,
    ownerUserId: profile.ownerUserId,
    status: conversation.status,
    blocked,
    published: profile.status === "published",
  };
}

async function profileById(id: string): Promise<ProfileRow | null> {
  const [row] = await getDb()
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      status: trainerProfiles.status,
      ownerUserId: trainerProfiles.ownerUserId,
      fullName: trainerProfiles.fullName,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      avatarPath: trainerProfiles.avatarPath,
      createdSource: trainerProfiles.createdSource,
    })
    .from(trainerProfiles)
    .where(eq(trainerProfiles.id, id))
    .limit(1);
  return row ? { ...row, kind: "trainer" } : null;
}

/** The welcome thread has no trainer card. The other party is the admin account, shown as Trenioby. */
async function portalProfile(hostUserId: string | null): Promise<ProfileRow | null> {
  if (!hostUserId) return null;
  const [user] = await getDb()
    .select({ avatarPath: users.avatarPath })
    .from(users)
    .where(eq(users.id, hostUserId))
    .limit(1);
  if (!user) return null;
  return {
    id: hostUserId,
    slug: "",
    status: "published",
    ownerUserId: hostUserId,
    fullName: "Trenioby",
    firstName: "Trenioby",
    lastName: "",
    avatarPath: user.avatarPath,
    kind: "trainer",
    createdSource: "",
  };
}

async function loadConversation(conversationId: string) {
  const [conversation] = await getDb().select().from(conversations).where(eq(conversations.id, conversationId)).limit(1);
  if (!conversation) return null;
  const profile = conversation.trainerProfileId
    ? await profileById(conversation.trainerProfileId)
    : conversation.clubProfileId
      ? await clubByWhere(eq(catalogProfiles.id, conversation.clubProfileId))
      : await portalProfile(conversation.hostUserId);
  if (!profile) return null;
  const blocked = conversation.trainerProfileId
    ? await isBlocked(conversation.userId, conversation.trainerProfileId)
    : false;
  return { conversation, profile, access: accessFrom(conversation, profile, blocked) };
}

function partyIds(loaded: { conversation: { userId: string }; profile: { ownerUserId: string | null } }) {
  const ids = [loaded.conversation.userId];
  if (loaded.profile.ownerUserId) ids.push(loaded.profile.ownerUserId);
  return ids;
}

function notifyThread(loaded: { conversation: { id: string; userId: string }; profile: { ownerUserId: string | null } }) {
  try {
    publishThread(loaded.conversation.id, partyIds(loaded));
  } catch (error) {
    logCaught("message", "message.live", error, { target: loaded.conversation.id });
  }
}

function notifyReaction(
  loaded: { conversation: { id: string; userId: string }; profile: { ownerUserId: string | null } },
  messageId: number,
  actorId: string,
  on: boolean,
) {
  try {
    publishReaction(loaded.conversation.id, partyIds(loaded), messageId, actorId, on);
  } catch (error) {
    logCaught("message", "message.live", error, { target: loaded.conversation.id });
  }
}

/** Participant ids when this account is one of the two people. Staff who only read get nothing. */
export async function liveParticipants(conversationId: string, actorId: string) {
  const loaded = await loadConversation(conversationId);
  if (!loaded) return null;
  const ids = partyIds(loaded);
  if (!ids.includes(actorId)) return null;
  return ids;
}

async function conversationHasReport(conversationId: string) {
  const [row] = await getDb()
    .select({ id: messageReports.id })
    .from(messageReports)
    .where(eq(messageReports.conversationId, conversationId))
    .limit(1);
  return Boolean(row);
}

export async function requireConversation(actor: MessageActor, conversationId: string, mode: AccessMode) {
  const loaded = await loadConversation(conversationId);
  if (!loaded) {
    throw new AuthError(isStaff(actor.roles) ? "Переписка не найдена." : "Нет доступа к этой переписке.", "FORBIDDEN");
  }
  if (
    mode === "read"
    && !isParticipant(actor.id, loaded.access)
    && (isStaff(actor.roles) || isGodUser(actor.id))
  ) {
    loaded.access.reported = await conversationHasReport(loaded.conversation.id);
  }
  assertConversationAccess(actor, loaded.access, mode);
  if (mode === "write") {
    const { clubOwnsCreatedTrainer } = await import("@/lib/clubs/club-link.server");
    if (await clubOwnsCreatedTrainer(actor.id, loaded.profile)) {
      throw new AuthError("С клубным тренером своего клуба диалог не ведётся.", "FORBIDDEN");
    }
  }
  return loaded;
}

async function findOpen(userId: string, profile: ProfileRow, db: MessageDb = getDb()) {
  const card = profile.kind === "club" ? conversations.clubProfileId : conversations.trainerProfileId;
  const [row] = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.userId, userId), eq(card, profile.id), eq(conversations.status, "open")))
    .limit(1);
  return row ?? null;
}

async function profileAccountReady(profile: ProfileRow) {
  if (profile.kind === "club") {
    if (!profile.ownerUserId) return false;
    const [owner] = await getDb()
      .select({ emailVerifiedAt: users.emailVerifiedAt, phoneVerifiedAt: users.phoneVerifiedAt })
      .from(users)
      .where(eq(users.id, profile.ownerUserId))
      .limit(1);
    return Boolean(owner?.emailVerifiedAt || owner?.phoneVerifiedAt);
  }
  const [row] = await getDb()
    .select({
      verified: trainerProfiles.verified,
      emailVerifiedAt: users.emailVerifiedAt,
      phoneVerifiedAt: users.phoneVerifiedAt,
    })
    .from(trainerProfiles)
    .leftJoin(users, eq(users.id, trainerProfiles.ownerUserId))
    .where(eq(trainerProfiles.id, profile.id))
    .limit(1);
  if (!row) return false;
  return trainerAccountReady(row);
}

type MessageDb = ReturnType<typeof getDb>;

async function withAccountPairLock<T>(actorId: string, ownerId: string | null, run: (db: MessageDb) => Promise<T>): Promise<T> {
  if (!ownerId || ownerId === actorId) return run(getDb());
  const [left, right] = actorId < ownerId ? [actorId, ownerId] : [ownerId, actorId];
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${left}), hashtext(${right}))`);
    return run(tx as unknown as MessageDb);
  });
}

async function openOrCreate(actorId: string, profile: ProfileRow, db: MessageDb = getDb()) {
  const blocked = await isBlocked(actorId, profile.id);
  const gate = canMessage({
    actorId,
    ownerUserId: profile.ownerUserId,
    published: profile.status === "published",
    blocked,
    accountReady: await profileAccountReady(profile),
    readyMessage: profile.kind === "club" ? "Написать можно, когда аккаунт клуба подтверждён." : undefined,
  });
  if (!gate.ok) throw new AuthError(gate.message, "FORBIDDEN");
  const { clubOwnsCreatedTrainer } = await import("@/lib/clubs/club-link.server");
  if (await clubOwnsCreatedTrainer(actorId, profile)) {
    throw new AuthError("С клубным тренером своего клуба диалог не ведётся.", "FORBIDDEN");
  }

  const paired = await openExistingPair(actorId, profile, db);
  if (paired) {
    const [row] = await db.select().from(conversations).where(eq(conversations.id, paired.id)).limit(1);
    if (row) return row;
  }

  const existing = await findOpen(actorId, profile, db);
  if (existing) {
    if (existing.userHiddenAt) {
      await db.update(conversations).set({ userHiddenAt: null }).where(eq(conversations.id, existing.id));
    }
    return existing;
  }

  await assertDailyTrainerOutreach(actorId, profile.id);
  try {
    const [created] = await db
      .insert(conversations)
      .values({
        userId: actorId,
        trainerProfileId: profile.kind === "trainer" ? profile.id : null,
        clubProfileId: profile.kind === "club" ? profile.id : null,
        status: "open",
      })
      .returning();
    if (!created) throw new AuthError("Не удалось открыть переписку.", "VALIDATION");
    return created;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const pairedAgain = await openExistingPair(actorId, profile, db);
    if (pairedAgain) {
      const [row] = await db.select().from(conversations).where(eq(conversations.id, pairedAgain.id)).limit(1);
      if (row) return row;
    }
    const again = await findOpen(actorId, profile, db);
    if (!again) throw error;
    return again;
  }
}

async function messageCounts(ids: string[], db: MessageDb = getDb()) {
  const counts = new Map<string, number>();
  if (ids.length === 0) return counts;
  const rows = await db
    .select({
      conversationId: messages.conversationId,
      count: sql<number>`count(*)::int`,
    })
    .from(messages)
    .where(inArray(messages.conversationId, ids))
    .groupBy(messages.conversationId);
  for (const row of rows) counts.set(row.conversationId, Number(row.count));
  return counts;
}

/** Any thread these two accounts already share, including a closed one and the portal welcome. */
async function openExistingPair(actorId: string, profile: ProfileRow, db: MessageDb = getDb()) {
  const ownerId = profile.ownerUserId;
  if (!ownerId || ownerId === actorId) return null;
  const rows = await db
    .select({
      id: conversations.id,
      trainerProfileId: conversations.trainerProfileId,
      clubProfileId: conversations.clubProfileId,
      status: conversations.status,
      lastMessageAt: conversations.lastMessageAt,
      createdAt: conversations.createdAt,
      userHiddenAt: conversations.userHiddenAt,
    })
    .from(conversations)
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, conversations.trainerProfileId))
    .where(or(
      and(
        eq(conversations.userId, actorId),
        or(eq(conversations.hostUserId, ownerId), eq(trainerProfiles.ownerUserId, ownerId), clubOwnedBy(ownerId)),
      ),
      and(
        eq(conversations.userId, ownerId),
        or(eq(conversations.hostUserId, actorId), eq(trainerProfiles.ownerUserId, actorId), clubOwnedBy(actorId)),
      ),
    ));
  if (rows.length === 0) return null;
  const counts = await messageCounts(rows.map((row) => row.id), db);
  const candidates = rows.map((row) => ({
    id: row.id,
    trainerProfileId: row.clubProfileId ?? row.trainerProfileId,
    messages: counts.get(row.id) ?? 0,
    activityAt: (row.lastMessageAt ?? row.createdAt).getTime(),
    status: row.status,
  }));
  const picked = pickPairThread(candidates, profile.id);
  if (!picked) return null;
  if (picked.dropIds.length > 0) {
    const [files, reports] = await Promise.all([
      db.select({ conversationId: messageAttachments.conversationId }).from(messageAttachments).where(inArray(messageAttachments.conversationId, picked.dropIds)),
      db.select({ conversationId: messageReports.conversationId }).from(messageReports).where(inArray(messageReports.conversationId, picked.dropIds)),
    ]);
    const busy = new Set([...files, ...reports].map((row) => row.conversationId));
    const safe = picked.dropIds.filter((id) => !busy.has(id));
    if (safe.length > 0) {
      await db.delete(conversations).where(inArray(conversations.id, safe)).catch((error) => {
        logCaught("message", "message.ensure", error, { target: picked.keepId });
      });
    }
  }
  const kept = rows.find((row) => row.id === picked.keepId);
  if (kept?.userHiddenAt) {
    await db.update(conversations).set({ userHiddenAt: null }).where(eq(conversations.id, kept.id));
  }
  return { id: picked.keepId, dropped: picked.dropIds.length };
}

/** This account and this card, open first, otherwise the latest closed session. */
async function findExactThread(actorId: string, profile: ProfileRow, db: MessageDb = getDb()) {
  const card = profile.kind === "club" ? conversations.clubProfileId : conversations.trainerProfileId;
  const rows = await db
    .select()
    .from(conversations)
    .where(and(eq(conversations.userId, actorId), eq(card, profile.id)))
    .orderBy(desc(sql`COALESCE(${conversations.lastMessageAt}, ${conversations.createdAt})`));
  return rows.find((row) => row.status === "open") ?? rows[0] ?? null;
}

/** Opening the same person again shows the draft. Messages from before the clear stay hidden. */
async function reviveViewer(actorId: string, conversationId: string) {
  const loaded = await loadConversation(conversationId);
  if (!loaded || !isParticipant(actorId, loaded.access)) return;
  const mine = actorId === loaded.conversation.userId;
  await getDb()
    .update(conversations)
    .set(mine ? { userRevivedAt: new Date() } : { peerRevivedAt: new Date() })
    .where(eq(conversations.id, conversationId));
}

export async function ensureConversation(actor: MessageActor, trainerProfileSlug: string) {
  const profile = await profileBySlug(trainerProfileSlug);
  if (!profile) throw new AuthError("Профиль не найден.", "VALIDATION");
  return withAccountPairLock(actor.id, profile.ownerUserId, async (db) => {
    const paired = await openExistingPair(actor.id, profile, db);
    if (paired) {
      await reviveViewer(actor.id, paired.id);
      return { conversationId: paired.id, dropped: paired.dropped };
    }
    const exact = await findExactThread(actor.id, profile, db);
    if (exact) {
      if (exact.userHiddenAt) {
        await db.update(conversations).set({ userHiddenAt: null }).where(eq(conversations.id, exact.id));
      }
      await reviveViewer(actor.id, exact.id);
      return { conversationId: exact.id, dropped: 0 };
    }
    const conversation = await openOrCreate(actor.id, profile, db);
    return { conversationId: conversation.id, dropped: 0 };
  });
}

async function attachmentDtos(messageIds: number[]) {
  const grouped = new Map<number, MessageAttachmentDto[]>();
  if (messageIds.length === 0) return grouped;
  const rows = await getDb()
    .select({
      id: messageAttachments.id,
      messageId: messageAttachments.messageId,
      name: messageAttachments.originalName,
      mime: messageAttachments.mime,
      byteSize: messageAttachments.byteSize,
    })
    .from(messageAttachments)
    .where(inArray(messageAttachments.messageId, messageIds));
  for (const row of rows) {
    if (row.messageId == null) continue;
    const list = grouped.get(row.messageId) ?? [];
    list.push({
      id: row.id,
      name: row.name,
      mime: row.mime,
      byteSize: row.byteSize,
      kind: row.mime.startsWith("image/") ? "image" : "file",
    });
    grouped.set(row.messageId, list);
  }
  return grouped;
}

function quotePreview(body: string, deleted: boolean) {
  if (deleted) return "Сообщение удалено";
  return messagePreview(body) || "Вложение";
}

async function quotesById(ids: number[], conversationId: string) {
  const unique = [...new Set(ids)];
  const map = new Map<number, { id: number; body: string; deletedAt: Date | null }>();
  if (unique.length === 0) return map;
  const rows = await getDb()
    .select({ id: messages.id, body: messages.body, deletedAt: messages.deletedAt })
    .from(messages)
    .where(and(inArray(messages.id, unique), eq(messages.conversationId, conversationId)));
  for (const row of rows) map.set(asNumber(row.id), { id: asNumber(row.id), body: row.body, deletedAt: row.deletedAt });
  return map;
}

function slotList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

async function sessionCardsFor(ids: number[], viewer: SessionSide | null, party: "trainer" | "club" = "trainer") {
  const map = new Map<number, SessionCardDto>();
  if (ids.length === 0) return map;
  const rows = await getDb().select().from(sessionRequests).where(inArray(sessionRequests.messageId, ids));
  const bodies = rows.length === 0
    ? []
    : await getDb()
      .select({ id: messages.id, body: messages.body })
      .from(messages)
      .where(inArray(messages.id, rows.map((row) => row.messageId)));
  const noteByMessage = new Map(bodies.map((row) => [asNumber(row.id), reviewPlainText(row.body)]));
  for (const row of rows) {
    const status = asSessionStatus(row.status);
    const awaiting = row.awaiting === "client" || row.awaiting === "trainer" ? row.awaiting : null;
    const slots = slotList(row.slots);
    map.set(asNumber(row.messageId), sessionCard({
      id: row.id,
      status,
      awaiting,
      slots,
      chosen: row.chosenStart ? iso(row.chosenStart) : null,
      lines: readOfferLines(row.offerLines, slots, awaiting),
      weekStarts: readWeekStarts(row.weekStarts),
      note: noteByMessage.get(asNumber(row.messageId)) ?? "",
    }, viewer, party));
  }
  return map;
}

async function toMessageDto(row: {
  id: number | string;
  conversationId: string;
  senderId: string;
  body: string;
  clientId: string;
  createdAt: Date | string;
  editedAt?: Date | string | null;
  deletedAt: Date | string | null;
  replyToId?: number | string | null;
}, actor: MessageActor, conversationUserId: string, staffSeesBody: boolean, readUpTo: number | null, deliveredUpTo: number | null, files: MessageAttachmentDto[] = [], quote?: MessageQuoteDto | null, liked = false, peerLiked = false, session: SessionCardDto | null = null, about: TrainerSnippetDto | null = null, clubLink: import("@/lib/clubs/club-link").ClubLinkCardDto | null = null): Promise<MessageDto> {
  const deleted = row.deletedAt != null;
  const id = asNumber(row.id);
  const mine = row.senderId === actor.id;
  const createdAt = iso(row.createdAt) ?? new Date(0).toISOString();
  const card = deleted && !staffSeesBody ? null : session;
  return {
    id,
    conversationId: row.conversationId,
    senderId: row.senderId,
    body: deleted && !staffSeesBody ? "" : sanitizeReviewHtml(row.body),
    clientId: row.clientId,
    createdAt,
    editedAt: iso(row.editedAt ?? null),
    canEdit: messageEditable(createdAt, mine, deleted) && !card && !clubLink,
    replyTo: deleted && !staffSeesBody ? null : quote ?? null,
    deleted,
    mine,
    side: row.senderId === conversationUserId ? "user" : "trainer",
    receipt: !mine || deleted ? null : messageReceipt(id, readUpTo, deliveredUpTo),
    liked: deleted ? false : liked,
    peerLiked: deleted ? false : peerLiked,
    attachments: deleted && !staffSeesBody ? [] : files,
    session: card,
    about: deleted && !staffSeesBody ? null : about,
    clubLink: deleted && !staffSeesBody ? null : clubLink,
  };
}

async function reactionMarks(ids: number[], actorId: string) {
  const marks = new Set<number>();
  if (ids.length === 0) return marks;
  const rows = await getDb()
    .select({ messageId: messageReactions.messageId })
    .from(messageReactions)
    .where(and(inArray(messageReactions.messageId, ids), eq(messageReactions.userId, actorId)));
  for (const row of rows) marks.add(asNumber(row.messageId));
  return marks;
}

async function peerReactionMarks(ids: number[], actorId: string) {
  const marks = new Set<number>();
  if (ids.length === 0) return marks;
  const rows = await getDb()
    .select({ messageId: messageReactions.messageId })
    .from(messageReactions)
    .where(and(inArray(messageReactions.messageId, ids), ne(messageReactions.userId, actorId)));
  for (const row of rows) marks.add(asNumber(row.messageId));
  return marks;
}

async function viewerReadUpTo(actorId: string, conversationId: string) {
  const [read] = await getDb()
    .select({ id: conversationReads.lastReadMessageId })
    .from(conversationReads)
    .where(and(eq(conversationReads.conversationId, conversationId), eq(conversationReads.userId, actorId)))
    .limit(1);
  return read?.id == null ? null : asNumber(read.id);
}

async function counterpartCursors(actor: MessageActor, conversation: Conversation, ownerUserId: string | null) {
  const otherId = actor.id === conversation.userId
    ? ownerUserId
    : ownerUserId != null && actor.id === ownerUserId
      ? conversation.userId
      : null;
  if (!otherId) return { read: null, delivered: null };
  const [read] = await getDb()
    .select({
      id: conversationReads.lastReadMessageId,
      delivered: conversationReads.lastDeliveredMessageId,
    })
    .from(conversationReads)
    .where(and(eq(conversationReads.conversationId, conversation.id), eq(conversationReads.userId, otherId)))
    .limit(1);
  return {
    read: read?.id == null ? null : asNumber(read.id),
    delivered: read?.delivered == null ? null : asNumber(read.delivered),
  };
}

/** The client fetched this message. A read already covers it. Returns whether the cursor moved. */
async function advanceDeliveredCursor(userId: string, conversationId: string, messageId: number) {
  if (messageId <= 0) return false;
  const rows = await getDb().execute<{ id: number | string }>(sql`
    INSERT INTO conversation_reads (conversation_id, user_id, last_read_message_id, last_read_at, last_delivered_message_id)
    VALUES (${conversationId}::uuid, ${userId}::uuid, 0, now(), ${messageId})
    ON CONFLICT (conversation_id, user_id) DO UPDATE
    SET last_delivered_message_id = GREATEST(COALESCE(conversation_reads.last_delivered_message_id, 0), EXCLUDED.last_delivered_message_id)
    WHERE conversation_reads.last_delivered_message_id IS NULL
       OR conversation_reads.last_delivered_message_id < EXCLUDED.last_delivered_message_id
    RETURNING last_delivered_message_id AS id
  `);
  return rows.length > 0;
}

async function readyAttachments(actorId: string, conversationId: string, clientId: string, attachmentIds: string[]) {
  if (attachmentIds.length > MESSAGE_ATTACHMENT_MAX_COUNT) throw new AuthError(ATTACHMENT_TOO_MANY, "VALIDATION");
  if (attachmentIds.length === 0) return [];
  const rows = await getDb()
    .select()
    .from(messageAttachments)
    .where(inArray(messageAttachments.id, attachmentIds));
  if (rows.length !== attachmentIds.length) throw new AuthError("Файл не найден. Прикрепите его ещё раз.", "VALIDATION");
  for (const row of rows) {
    if (row.uploaderId !== actorId || row.conversationId !== conversationId || row.clientId !== clientId) {
      throw new AuthError("Файл не найден. Прикрепите его ещё раз.", "VALIDATION");
    }
  }
  return rows;
}

const MESSAGE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertMessageUuid(value: string | undefined, message: string) {
  if (!value || !MESSAGE_UUID.test(value)) throw new AuthError(message, "VALIDATION");
}

export async function uploadMessageFile(
  actor: MessageActor,
  input: { id: string; conversationId: string; clientId: string; fileName: string; dataUrl: string },
) {
  assertMessageUuid(input.id, "Файл не найден. Прикрепите его ещё раз.");
  assertMessageUuid(input.conversationId, "Нет доступа к этой переписке.");
  assertMessageUuid(input.clientId, "Некорректный идентификатор сообщения.");
  await requireConversation(actor, input.conversationId, "write");
  const [existing] = await getDb()
    .select({
      id: messageAttachments.id,
      uploaderId: messageAttachments.uploaderId,
      clientId: messageAttachments.clientId,
      messageId: messageAttachments.messageId,
    })
    .from(messageAttachments)
    .where(eq(messageAttachments.id, input.id))
    .limit(1);
  if (existing) {
    if (existing.uploaderId !== actor.id || existing.messageId != null) {
      throw new AuthError(existing.messageId != null ? "Файл уже отправлен." : "Файл не найден. Прикрепите его ещё раз.", "VALIDATION");
    }
    if (existing.clientId !== input.clientId) {
      await getDb()
        .update(messageAttachments)
        .set({ clientId: input.clientId })
        .where(eq(messageAttachments.id, existing.id));
    }
    return { id: existing.id };
  }
  const decoded = decodeAttachmentDataUrl(input.dataUrl);
  if (!decoded) throw new AuthError(ATTACHMENT_UNREADABLE, "VALIDATION");
  const sniffed = sniffAttachment(decoded.bytes, input.fileName, decoded.mime);
  if (!sniffed.ok) throw new AuthError(sniffed.message, "VALIDATION");
  const [countRow] = await getDb()
    .select({ count: sql<number>`count(*)::int` })
    .from(messageAttachments)
    .where(and(eq(messageAttachments.conversationId, input.conversationId), eq(messageAttachments.clientId, input.clientId)));
  if (Number(countRow?.count ?? 0) >= MESSAGE_ATTACHMENT_MAX_COUNT) throw new AuthError(ATTACHMENT_TOO_MANY, "VALIDATION");
  if (sniffed.file.kind === "image" && !(await imageDecodes(decoded.bytes))) {
    throw new AuthError(ATTACHMENT_BAD_TYPE, "VALIDATION");
  }
  const minute = await consumeRateLimit(`msg:file:${actor.id}`, 60_000, 30);
  if (!minute.ok) throw new AuthError(`Слишком много файлов. Подождите ${minute.retryAfterSec} с.`, "RATE_LIMITED");
  let byteSize = 0;
  try {
    byteSize = await writeMessageFile(input.conversationId, input.id, sniffed.file.ext, decoded.bytes);
    if (sniffed.file.kind === "image") await writeMessagePreview(input.conversationId, input.id, decoded.bytes);
  } catch (error) {
    await removeMessageFile(input.conversationId, input.id, sniffed.file.ext);
    if (isAuthError(error)) throw error;
    logCaught("message", "message.file", error, { target: input.conversationId });
    throw new AuthError(ATTACHMENT_BAD_TYPE, "VALIDATION");
  }
  try {
    await getDb().insert(messageAttachments).values({
      id: input.id,
      conversationId: input.conversationId,
      uploaderId: actor.id,
      clientId: input.clientId,
      originalName: sniffed.file.name,
      mime: sniffed.file.mime,
      byteSize,
      ext: sniffed.file.ext,
    });
  } catch (error) {
    await removeMessageFile(input.conversationId, input.id, sniffed.file.ext);
    if (isUniqueViolation(error)) return { id: input.id };
    throw error;
  }
  return { id: input.id, bytes: byteSize, ext: sniffed.file.ext };
}

const OPEN_SESSION_MESSAGE =
  "Отправка невозможна: это время уже запрошено, ответа ещё нет.";
const CONFIRMED_SESSION_MESSAGE =
  "Отправка невозможна: это время уже подтверждено.";
const OPEN_GROUP_MESSAGE =
  "Отправка невозможна: эта группа уже запрошена, ответа ещё нет.";
const CONFIRMED_GROUP_MESSAGE =
  "Отправка невозможна: эта группа уже подтверждена.";
const BUSY_SESSION_MESSAGE =
  "Отправка невозможна: это время уже занято.";

function sameWeekStarts(left: (string | null)[] | null, right: (string | null)[] | null) {
  if (!left || !right || left.length !== 7 || right.length !== 7) return false;
  return left.every((value, index) => (value || null) === (right[index] || null));
}

function liveSessionStarts(row: {
  slots: unknown;
  offerLines: unknown;
  awaiting: string | null;
}) {
  const slots = slotList(row.slots);
  const awaiting = row.awaiting === "client" || row.awaiting === "trainer" ? row.awaiting : null;
  return readOfferLines(row.offerLines, slots, awaiting)
    .filter((line) => !line.struck)
    .map((line) => line.start);
}

function sameSessionOffer(
  row: {
    slots: unknown;
    weekStarts: unknown;
    offerLines: unknown;
    awaiting: string | null;
    aboutTrainerId: string | null;
  },
  offer: { slots: string[]; weekStarts: (string | null)[] | null },
  aboutTrainerId: string | null,
) {
  if ((row.aboutTrainerId || null) !== (aboutTrainerId || null)) return false;
  const week = readWeekStarts(row.weekStarts);
  if (offer.weekStarts || week) return sameWeekStarts(week, offer.weekStarts);
  const live = new Set(liveSessionStarts(row));
  return offer.slots.some((slot) => live.has(slot));
}

function slotTaken(start: string, now = Date.now()) {
  const at = new Date(start).getTime();
  return Number.isFinite(at) && at >= now - 60_000;
}

function asSessionStatus(value: string): "open" | "confirmed" | "declined" | "cancelled" {
  if (value === "confirmed" || value === "declined" || value === "cancelled") return value;
  return "open";
}

async function profileSessionRows(
  tx: { select: ReturnType<typeof getDb>["select"] },
  conversation: { id: string; trainerProfileId: string | null; clubProfileId: string | null },
) {
  const profileFilter = conversation.trainerProfileId
    ? eq(conversations.trainerProfileId, conversation.trainerProfileId)
    : conversation.clubProfileId
      ? eq(conversations.clubProfileId, conversation.clubProfileId)
      : eq(conversations.id, conversation.id);
  return tx
    .select({
      id: sessionRequests.id,
      conversationId: sessionRequests.conversationId,
      userId: conversations.userId,
      status: sessionRequests.status,
      slots: sessionRequests.slots,
      weekStarts: sessionRequests.weekStarts,
      offerLines: sessionRequests.offerLines,
      awaiting: sessionRequests.awaiting,
      chosenStart: sessionRequests.chosenStart,
    })
    .from(sessionRequests)
    .innerJoin(conversations, eq(conversations.id, sessionRequests.conversationId))
    .where(and(
      profileFilter,
      or(eq(sessionRequests.status, "open"), eq(sessionRequests.status, "confirmed")),
    ))
    .for("update");
}

function rowHoldsSlot(
  row: {
    status: string;
    slots: unknown;
    weekStarts: unknown;
    offerLines: unknown;
    awaiting: string | null;
    chosenStart: Date | null;
  },
  slot: string,
) {
  if (readWeekStarts(row.weekStarts) && slotList(row.slots).length === 0) return false;
  if (row.status === "confirmed") {
    return Boolean(row.chosenStart && row.chosenStart.toISOString() === slot);
  }
  return liveSessionStarts(row).includes(slot) && slotTaken(slot);
}

type SessionDecision = {
  requestId: string;
  action: "confirm" | "decline" | "counter" | "cancel";
  slot?: string | null;
  slots?: string[] | null;
  note?: string | null;
};

function sessionRowState(row: {
  status: string;
  awaiting: string | null;
  slots: unknown;
  weekStarts?: unknown;
  offerLines?: unknown;
  chosenStart: Date | null;
}): SessionState {
  const slots = Array.isArray(row.slots) ? row.slots.filter((item): item is string => typeof item === "string") : [];
  const awaiting = row.awaiting === "client" || row.awaiting === "trainer" ? row.awaiting : null;
  return {
    status: asSessionStatus(row.status),
    awaiting,
    slots,
    chosen: row.chosenStart ? row.chosenStart.toISOString() : null,
    lines: readOfferLines(row.offerLines, slots, awaiting),
    weekStarts: readWeekStarts(row.weekStarts),
  };
}

/** Lock the offer, apply the answer, and return the announcement. An unchanged answer sends nothing. */
async function applyLockedDecision(
  tx: {
    select: ReturnType<typeof getDb>["select"];
    update: ReturnType<typeof getDb>["update"];
    insert: ReturnType<typeof getDb>["insert"];
  },
  actorId: string,
  conversationUserId: string,
  ownerUserId: string | null,
  conversationId: string,
  decision: SessionDecision,
  profile: { trainerProfileId: string | null; clubProfileId: string | null },
): Promise<
  | { unchanged: true; messageId: number }
  | { unchanged: false; body: string; released: { conversationId: string; userId: string; messageId: number }[] }
> {
  const [row] = await tx.select().from(sessionRequests).where(eq(sessionRequests.id, decision.requestId)).for("update").limit(1);
  if (!row || row.conversationId !== conversationId) throw new AuthError("Запрос не найден.", "VALIDATION");
  const side = sessionSide(actorId, conversationUserId, ownerUserId);
  if (!side) throw new AuthError("Запись доступна участникам диалога.", "FORBIDDEN");
  let nextSlots: string[] | null = null;
  if (decision.action === "counter") {
    const normalized = normalizeSlots(decision.slots ?? []);
    if (!normalized.ok) throw new AuthError(normalized.message, "VALIDATION");
    nextSlots = normalized.value;
  }
  const result = answerSession(sessionRowState(row), side, decision.action, decision.slot ?? null, nextSlots);
  if (!result.ok) throw new AuthError(result.message, "VALIDATION");
  if (!result.value.changed) return { unchanged: true, messageId: asNumber(row.messageId) };
  const next = result.value.state;
  const released: { conversationId: string; userId: string; messageId: number }[] = [];
  const holdSlot = decision.action === "confirm"
    ? (next.chosen ?? decision.slot ?? null)
    : decision.action === "counter"
      ? (nextSlots?.[0] ?? null)
      : null;
  if (holdSlot && !next.weekStarts) {
    const others = await profileSessionRows(tx, { id: conversationId, ...profile });
    const taken = others.find((item) => (
      item.id !== row.id
      && rowHoldsSlot(item, holdSlot)
      && (decision.action !== "confirm" || item.status === "confirmed")
    ));
    if (taken) throw new AuthError(taken.status === "confirmed" ? CONFIRMED_SESSION_MESSAGE : BUSY_SESSION_MESSAGE, "VALIDATION");
  }
  await tx
    .update(sessionRequests)
    .set({
      status: next.status,
      awaiting: next.awaiting,
      slots: next.slots,
      weekStarts: next.weekStarts,
      offerLines: next.lines,
      chosenStart: next.chosen ? new Date(next.chosen) : null,
      updatedAt: new Date(),
    })
    .where(eq(sessionRequests.id, row.id));
  if (decision.action === "confirm" && next.chosen) {
    const others = await profileSessionRows(tx, { id: conversationId, ...profile });
    for (const item of others) {
      if (item.id === row.id || item.status !== "open" || !rowHoldsSlot(item, next.chosen)) continue;
      await tx
        .update(sessionRequests)
        .set({ status: "declined", awaiting: null, updatedAt: new Date() })
        .where(eq(sessionRequests.id, item.id));
      const [posted] = await tx.insert(messages).values({
        conversationId: item.conversationId,
        senderId: actorId,
        body: "<p>Это время уже занято, поэтому запрос закрыт.</p>",
        clientId: crypto.randomUUID(),
      }).returning({ id: messages.id });
      await tx
        .update(conversations)
        .set({ lastMessageAt: new Date() })
        .where(eq(conversations.id, item.conversationId));
      if (posted) {
        released.push({
          conversationId: item.conversationId,
          userId: item.userId,
          messageId: asNumber(posted.id),
        });
      }
    }
  }
  if (decision.action === "cancel") {
    return { unchanged: false, body: withDecisionNote("<p>Запись отменили.</p>", decision.note), released };
  }
  if (decision.action === "decline" && next.status === "declined") {
    return { unchanged: false, body: withDecisionNote("<p>Не получится в это время.</p>", decision.note), released };
  }
  if (decision.action === "decline" && decision.slot) {
    return { unchanged: false, body: withDecisionNote(sessionParagraph("Не получится", [decision.slot]), decision.note), released };
  }
  if (decision.action === "confirm" && next.weekStarts && !next.chosen) {
    return { unchanged: false, body: withDecisionNote(sessionConfirmHtml("group", weekConfirmLines(next.weekStarts)), decision.note), released };
  }
  if (decision.action === "confirm") {
    const shown = next.chosen ? [next.chosen] : (decision.slots ?? next.slots);
    const lines = shown.map((slot) => formatSlotLabel(slot)).filter(Boolean);
    return { unchanged: false, body: withDecisionNote(sessionConfirmHtml("personal", lines), decision.note), released };
  }
  return { unchanged: false, body: withDecisionNote(sessionParagraph("Предлагаю другое время", decision.slots ?? next.slots), decision.note), released };
}

function withDecisionNote(body: string, note?: string | null) {
  const text = (note ?? "").trim();
  if (!text) return body;
  return `${body}${plainToEditorHtml(text)}`;
}

export async function sendMessage(
  actor: MessageActor,
  input: {
    conversationId?: string;
    trainerProfileSlug?: string;
    body: string;
    clientId: string;
    attachmentIds?: string[];
    replyToId?: number;
    /** Club trainer the message or booking is about. Only a club dialog accepts it. */
    aboutTrainerSlug?: string;
    /** Training offer stored on this message before anyone is told. */
    attachSession?: { awaiting: SessionSide; slots: string[]; weekStarts?: (string | null)[] | null };
    /** Confirm, decline, or replace an offer in the same transaction as this message. */
    sessionDecision?: SessionDecision;
    /** Letter and Telegram wait this long. A training offer uses the next morning. */
    letterDelayMs?: number;
    /** Bell line. An ordinary message stays «Новое сообщение». */
    noticeDetail?: string;
  },
) {
  assertMessageUuid(input.clientId, "Некорректный идентификатор сообщения.");
  if (input.conversationId) assertMessageUuid(input.conversationId, "Не указана переписка.");
  if (input.sessionDecision) assertMessageUuid(input.sessionDecision.requestId, "Запрос не найден.");
  if (input.sessionDecision && input.attachSession) {
    throw new AuthError("Не удалось отправить сообщение.", "VALIDATION");
  }
  let conversationId = input.conversationId;
  if (!conversationId) {
    if (!input.trainerProfileSlug) throw new AuthError("Не указана переписка.", "VALIDATION");
    conversationId = (await ensureConversation(actor, input.trainerProfileSlug)).conversationId;
  }
  const loaded = await requireConversation(actor, conversationId, "write");
  let sessionOffer: { awaiting: SessionSide; slots: string[]; weekStarts: (string | null)[] | null } | null = null;
  if (input.attachSession) {
    const cardId = loaded.conversation.trainerProfileId || loaded.conversation.clubProfileId;
    if (!cardId || !loaded.profile.ownerUserId) {
      throw new AuthError("Запись доступна в диалоге с тренером или клубом.", "VALIDATION");
    }
    const side = sessionSide(actor.id, loaded.conversation.userId, loaded.profile.ownerUserId);
    if (!side) throw new AuthError("Запись доступна участникам диалога.", "FORBIDDEN");
    const expected = side === "client" ? "trainer" : "client";
    if (input.attachSession.awaiting !== expected) {
      throw new AuthError("Сейчас отвечает другая сторона.", "VALIDATION");
    }
    const week = input.attachSession.weekStarts ? normalizeWeekStarts(input.attachSession.weekStarts) : null;
    if (week && !week.ok) throw new AuthError(week.message, "VALIDATION");
    if (week?.ok) {
      sessionOffer = { awaiting: expected, slots: [], weekStarts: week.value };
    } else {
      const slots = normalizeSlots(input.attachSession.slots);
      if (!slots.ok) throw new AuthError(slots.message, "VALIDATION");
      sessionOffer = { awaiting: expected, slots: slots.value, weekStarts: null };
    }
  }
  const attachmentIds = input.attachmentIds ?? [];
  const deciding = input.sessionDecision != null;
  const html = collapseMessageHtml(input.body);
  const plain = reviewPlainText(html);
  const stored = plain ? html : "";
  if (!deciding && !plain && attachmentIds.length === 0) throw new AuthError("Введите сообщение.", "VALIDATION");
  if (html.length > MESSAGE_HTML_MAX_LENGTH) throw new AuthError("Сообщение слишком длинное.", "VALIDATION");
  await readyAttachments(actor.id, conversationId, input.clientId, attachmentIds);
  let limit = MESSAGE_MAX_LENGTH;
  if (actor.id === loaded.conversation.userId) {
    const [prior] = await getDb()
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, conversationId),
          eq(messages.senderId, actor.id),
          isNull(messages.deletedAt),
        ),
      )
      .limit(1);
    if (!prior) limit = FIRST_MESSAGE_MAX_LENGTH;
  }
  if (!deciding && plain && reviewTextLength(html) > limit) {
    throw new AuthError(
      limit === FIRST_MESSAGE_MAX_LENGTH
        ? `Первое сообщение ${loaded.profile.kind === "club" ? "клубу" : "тренеру"} — не длиннее ${FIRST_MESSAGE_MAX_LENGTH} символов.`
        : `Сообщение не длиннее ${MESSAGE_MAX_LENGTH} символов.`,
      "VALIDATION",
    );
  }

  if (actor.id === loaded.conversation.userId) {
    const [duplicate] = await getDb()
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), eq(messages.clientId, input.clientId)))
      .limit(1);
    if (!duplicate && loaded.conversation.trainerProfileId) {
      await assertDailyTrainerOutreach(actor.id, loaded.conversation.trainerProfileId);
    }
  }
  let aboutTrainerId: string | null = null;
  if (input.aboutTrainerSlug) {
    const note = await aboutTrainerOnThread(
      loaded.conversation.clubProfileId,
      loaded.profile.ownerUserId,
      input.aboutTrainerSlug,
    );
    if (!note) throw new AuthError("Этот тренер не относится к клубу.", "VALIDATION");
    aboutTrainerId = note.id;
  }
  let replyToId: number | null = null;
  if (input.replyToId) {
    const [target] = await getDb()
      .select({ id: messages.id, conversationId: messages.conversationId, deletedAt: messages.deletedAt })
      .from(messages)
      .where(eq(messages.id, input.replyToId))
      .limit(1);
    if (!target || target.conversationId !== conversationId || target.deletedAt) {
      throw new AuthError("Нельзя ответить на это сообщение.", "VALIDATION");
    }
    replyToId = asNumber(target.id);
  }
  await assertSendRate(actor.id);
  let outgoing = stored;
  let released: { conversationId: string; userId: string; messageId: number }[] = [];
  const saved = await getDb().transaction(async (tx) => {
    if (input.sessionDecision) {
      const decided = await applyLockedDecision(
        tx,
        actor.id,
        loaded.conversation.userId,
        loaded.profile.ownerUserId,
        conversationId,
        input.sessionDecision,
        {
          trainerProfileId: loaded.conversation.trainerProfileId,
          clubProfileId: loaded.conversation.clubProfileId,
        },
      );
      if (decided.unchanged) {
        const [existing] = await tx.select().from(messages).where(eq(messages.id, decided.messageId)).limit(1);
        if (!existing) throw new AuthError("Не удалось отправить сообщение.", "VALIDATION");
        return { row: existing, duplicate: true };
      }
      released = decided.released;
      outgoing = collapseMessageHtml(decided.body);
      if (reviewTextLength(outgoing) < 1) throw new AuthError("Введите сообщение.", "VALIDATION");
    }
    if (sessionOffer) {
      const open = await tx
        .select({
          id: sessionRequests.id,
          messageId: sessionRequests.messageId,
          status: sessionRequests.status,
          slots: sessionRequests.slots,
          weekStarts: sessionRequests.weekStarts,
          offerLines: sessionRequests.offerLines,
          awaiting: sessionRequests.awaiting,
          aboutTrainerId: messages.aboutTrainerId,
        })
        .from(sessionRequests)
        .innerJoin(messages, eq(messages.id, sessionRequests.messageId))
        .where(
          and(
            eq(sessionRequests.conversationId, conversationId),
            or(eq(sessionRequests.status, "open"), eq(sessionRequests.status, "confirmed")),
          ),
        )
        .for("update");
      const blocked = open.find((row) => sameSessionOffer(row, sessionOffer, aboutTrainerId));
      const group = Boolean(sessionOffer.weekStarts);
      if (blocked?.status === "confirmed") {
        throw new AuthError(group ? CONFIRMED_GROUP_MESSAGE : CONFIRMED_SESSION_MESSAGE, "VALIDATION");
      }
      if (blocked) throw new AuthError(group ? OPEN_GROUP_MESSAGE : OPEN_SESSION_MESSAGE, "VALIDATION");
      if (!group) {
        const others = await profileSessionRows(tx, {
          id: conversationId,
          trainerProfileId: loaded.conversation.trainerProfileId,
          clubProfileId: loaded.conversation.clubProfileId,
        });
        for (const slot of sessionOffer.slots) {
          const confirmed = others.find((row) => row.conversationId !== conversationId && row.status === "confirmed" && rowHoldsSlot(row, slot));
          if (confirmed) throw new AuthError(CONFIRMED_SESSION_MESSAGE, "VALIDATION");
          const waiting = others.find((row) => row.conversationId !== conversationId && row.status === "open" && rowHoldsSlot(row, slot));
          if (waiting) throw new AuthError(BUSY_SESSION_MESSAGE, "VALIDATION");
        }
      }
    }
    const inserted = await tx
      .insert(messages)
      .values({
        conversationId,
        senderId: actor.id,
        body: outgoing,
        clientId: input.clientId,
        replyToId,
        aboutTrainerId,
      })
      .onConflictDoNothing({ target: [messages.conversationId, messages.clientId] })
      .returning();
    const created = inserted[0];
    if (!created) {
      if (input.sessionDecision) throw new AuthError("Не удалось отправить сообщение.", "VALIDATION");
      const [existing] = await tx
        .select()
        .from(messages)
        .where(and(eq(messages.conversationId, conversationId), eq(messages.clientId, input.clientId)))
        .limit(1);
      if (!existing) throw new AuthError("Не удалось отправить сообщение.", "VALIDATION");
      return { row: existing, duplicate: true };
    }
    await tx
      .update(conversations)
      .set({ lastMessageAt: created.createdAt, userHiddenAt: null })
      .where(eq(conversations.id, conversationId));
    if (attachmentIds.length > 0) {
      const ready = await tx
        .select({ id: messageAttachments.id, messageId: messageAttachments.messageId })
        .from(messageAttachments)
        .where(inArray(messageAttachments.id, attachmentIds));
      if (ready.length !== attachmentIds.length) throw new AuthError("Файл не найден. Прикрепите его ещё раз.", "VALIDATION");
      const messageId = asNumber(created.id);
      if (ready.some((row) => row.messageId != null && row.messageId !== messageId)) {
        throw new AuthError("Файл уже отправлен.", "VALIDATION");
      }
      await tx
        .update(messageAttachments)
        .set({ messageId })
        .where(and(
          inArray(messageAttachments.id, attachmentIds),
          eq(messageAttachments.uploaderId, actor.id),
          eq(messageAttachments.conversationId, conversationId),
          eq(messageAttachments.clientId, input.clientId),
        ));
    }
    if (sessionOffer) {
      try {
        await tx.insert(sessionRequests).values({
          conversationId,
          messageId: asNumber(created.id),
          proposerId: actor.id,
          awaiting: sessionOffer.awaiting,
          status: "open",
          slots: sessionOffer.slots,
          weekStarts: sessionOffer.weekStarts,
        });
      } catch (error) {
        if (isUniqueViolation(error)) throw new AuthError("Не удалось отправить запрос.", "VALIDATION");
        throw error;
      }
    }
    return { row: created, duplicate: false };
  });

  await advanceReadCursor(actor.id, conversationId, asNumber(saved.row.id));

  if (!saved.duplicate) {
    const recipientId = actor.id === loaded.conversation.userId ? loaded.profile.ownerUserId : loaded.conversation.userId;
    if (recipientId && recipientId !== actor.id) {
      scheduleMessageNotification({
        conversationId,
        messageId: asNumber(saved.row.id),
        recipientId,
        letterDelayMs: input.letterDelayMs,
      });
      const confirmedForClient = input.sessionDecision?.action === "confirm" && recipientId === loaded.conversation.userId;
      const detail = input.sessionDecision?.action === "confirm"
        ? (confirmedForClient ? "Ваша тренировка подтверждена" : "Клиент подтвердил тренировку")
        : (input.noticeDetail ?? "Новое сообщение");
      await recordMessageNotice(conversationId, actor.id, recipientId, true, detail);
      if (confirmedForClient && input.sessionDecision?.slot) {
        await sendClientTrainingSms(
          recipientId,
          formatSlotLabel(input.sessionDecision.slot),
          loaded.profile.kind === "club" ? "club" : "trainer",
        );
      }
    }
    notifyThread(loaded);
    for (const item of released) {
      if (item.userId === actor.id) continue;
      scheduleMessageNotification({
        conversationId: item.conversationId,
        messageId: item.messageId,
        recipientId: item.userId,
      });
      await recordMessageNotice(item.conversationId, actor.id, item.userId, true, "Это время уже занято");
      try {
        publishThread(item.conversationId, [item.userId, actor.id]);
      } catch (error) {
        logCaught("message", "message.live", error, { target: item.conversationId });
      }
    }
  }

  const files = await attachmentDtos([asNumber(saved.row.id)]);
  const quoteId = saved.row.replyToId == null ? null : asNumber(saved.row.replyToId);
  const quotes = await quotesById(quoteId == null ? [] : [quoteId], conversationId);
  const quoted = quoteId == null ? null : quotes.get(quoteId);
  return {
    message: await toMessageDto(
      saved.row,
      actor,
      loaded.conversation.userId,
      false,
      null,
      null,
      files.get(asNumber(saved.row.id)) ?? [],
      quoted ? { id: quoted.id, preview: quotePreview(quoted.body, quoted.deletedAt != null) } : null,
      false,
      false,
      (await sessionCardsFor(
        [asNumber(saved.row.id)],
        sessionSide(actor.id, loaded.conversation.userId, loaded.profile.ownerUserId),
        loaded.profile.kind === "club" ? "club" : "trainer",
      )).get(asNumber(saved.row.id)) ?? null,
      saved.row.aboutTrainerId
        ? (await snippetsByTrainerId([saved.row.aboutTrainerId])).get(saved.row.aboutTrainerId) ?? null
        : null,
      (await (await import("@/lib/clubs/club-link.server")).clubLinkCardsFor(
        [asNumber(saved.row.id)],
        actor.id,
      )).get(asNumber(saved.row.id)) ?? null,
    ),
    duplicate: saved.duplicate,
  };
}

export async function editMessage(actor: MessageActor, input: { messageId: number; body: string }) {
  const [row] = await getDb().select().from(messages).where(eq(messages.id, input.messageId)).limit(1);
  if (!row || row.deletedAt) throw new AuthError("Сообщение не найдено.", "VALIDATION");
  if (row.senderId !== actor.id) throw new AuthError("Можно изменить только своё сообщение.", "FORBIDDEN");
  const [offer] = await getDb()
    .select({ id: sessionRequests.id })
    .from(sessionRequests)
    .where(eq(sessionRequests.messageId, asNumber(row.id)))
    .limit(1);
  if (offer) throw new AuthError("Время тренировки меняется кнопками в карточке.", "VALIDATION");
  const createdAt = iso(row.createdAt) ?? "";
  if (!messageEditable(createdAt, true, false)) {
    throw new AuthError("Сообщение можно изменить в течение 15 минут.", "VALIDATION");
  }
  const loaded = await requireConversation(actor, row.conversationId, "write");
  const html = collapseMessageHtml(input.body);
  const plain = reviewPlainText(html);
  if (!plain) throw new AuthError("Введите сообщение.", "VALIDATION");
  if (html.length > MESSAGE_HTML_MAX_LENGTH) throw new AuthError("Сообщение слишком длинное.", "VALIDATION");
  let limit = MESSAGE_MAX_LENGTH;
  if (actor.id === loaded.conversation.userId) {
    const [prior] = await getDb()
      .select({ id: messages.id })
      .from(messages)
      .where(and(
        eq(messages.conversationId, row.conversationId),
        eq(messages.senderId, actor.id),
        isNull(messages.deletedAt),
        sql`${messages.id} < ${asNumber(row.id)}`,
      ))
      .limit(1);
    if (!prior) limit = FIRST_MESSAGE_MAX_LENGTH;
  }
  if (reviewTextLength(html) > limit) {
    throw new AuthError(
      limit === FIRST_MESSAGE_MAX_LENGTH
        ? `Первое сообщение ${loaded.profile.kind === "club" ? "клубу" : "тренеру"} — не длиннее ${FIRST_MESSAGE_MAX_LENGTH} символов.`
        : `Сообщение не длиннее ${MESSAGE_MAX_LENGTH} символов.`,
      "VALIDATION",
    );
  }
  const [saved] = await getDb()
    .update(messages)
    .set({ body: html, editedAt: new Date() })
    .where(eq(messages.id, asNumber(row.id)))
    .returning();
  if (!saved) throw new AuthError("Не удалось изменить сообщение.", "VALIDATION");
  notifyThread(loaded);
  const files = await attachmentDtos([asNumber(saved.id)]);
  const quoteId = saved.replyToId == null ? null : asNumber(saved.replyToId);
  const quotes = await quotesById(quoteId == null ? [] : [quoteId], row.conversationId);
  const quoted = quoteId == null ? null : quotes.get(quoteId);
  const cursors = await counterpartCursors(actor, loaded.conversation, loaded.profile.ownerUserId);
  return {
    message: await toMessageDto(
      saved,
      actor,
      loaded.conversation.userId,
      false,
      cursors.read,
      cursors.delivered,
      files.get(asNumber(saved.id)) ?? [],
      quoted ? { id: quoted.id, preview: quotePreview(quoted.body, quoted.deletedAt != null) } : null,
      false,
      false,
      null,
      saved.aboutTrainerId
        ? (await snippetsByTrainerId([saved.aboutTrainerId])).get(saved.aboutTrainerId) ?? null
        : null,
      null,
    ),
  };
}

/** Thumb from the other participant. A second call removes it. */
export async function toggleMessageLike(actor: MessageActor, messageId: number) {
  const minute = await consumeRateLimit(`msg:like:${actor.id}`, 60_000, 60);
  if (!minute.ok) throw new AuthError(`Слишком много отметок. Подождите ${minute.retryAfterSec} с.`, "RATE_LIMITED");
  const [row] = await getDb().select().from(messages).where(eq(messages.id, messageId)).limit(1);
  if (!row || row.deletedAt) throw new AuthError("Сообщение не найдено.", "VALIDATION");
  if (row.senderId === actor.id) throw new AuthError("Своё сообщение отметить нельзя.", "VALIDATION");
  const loaded = await requireConversation(actor, row.conversationId, "read");
  if (!isParticipant(actor.id, loaded.access)) throw new AuthError("Нет доступа к этой переписке.", "FORBIDDEN");
  const [existing] = await getDb()
    .select({ messageId: messageReactions.messageId })
    .from(messageReactions)
    .where(and(eq(messageReactions.messageId, messageId), eq(messageReactions.userId, actor.id)))
    .limit(1);
  if (existing) {
    await getDb()
      .delete(messageReactions)
      .where(and(eq(messageReactions.messageId, messageId), eq(messageReactions.userId, actor.id)));
  } else {
    await getDb().insert(messageReactions).values({ messageId, userId: actor.id }).onConflictDoNothing();
  }
  notifyReaction(loaded, messageId, actor.id, !existing);
  return { conversationId: row.conversationId, liked: !existing };
}

function lastMessageReceipt(
  last: { id: number; senderId: string } | undefined,
  conversation: { id: string; userId: string; ownerUserId: string | null; hostUserId: string | null },
  readCursor: Map<string, number>,
  deliveredCursor: Map<string, number>,
  actorId: string,
): "sent" | "delivered" | "read" | null {
  if (!last) return null;
  const addresseeId = last.senderId === conversation.userId
    ? conversation.ownerUserId ?? conversation.hostUserId
    : conversation.userId;
  if (!addresseeId) return "sent";
  const key = `${conversation.id}:${addresseeId}`;
  const read = readCursor.get(key) ?? null;
  const fetched = deliveredCursor.get(key) ?? null;
  const delivered = addresseeId === actorId ? Math.max(fetched ?? 0, last.id) : fetched;
  return messageReceipt(last.id, read, delivered);
}

const activityAt = sql<Date>`COALESCE(${conversations.lastMessageAt}, ${conversations.createdAt})`;

function conversationViewFilter(actor: MessageActor, view: "own" | "inbox" | "staff") {
  if (view === "own") {
    return or(
      eq(conversations.userId, actor.id),
      eq(trainerProfiles.ownerUserId, actor.id),
      clubOwnedBy(actor.id),
    );
  }
  return or(
    eq(conversations.userId, actor.id),
    eq(trainerProfiles.ownerUserId, actor.id),
    eq(conversations.hostUserId, actor.id),
    clubOwnedBy(actor.id),
  );
}

/** Conversations whose given name or surname survives a human typing error. */
async function conversationIdsByPerson(
  actor: MessageActor,
  view: "own" | "inbox" | "staff",
  query: string,
) {
  const viewFilter = conversationViewFilter(actor, view);
  const rows = await getDb()
    .select({
      id: conversations.id,
      userFirstName: users.firstName,
      userLastName: users.lastName,
      trainerFullName: trainerProfiles.fullName,
      trainerFirstName: trainerProfiles.firstName,
      trainerLastName: trainerProfiles.lastName,
      clubName: clubBranches.name,
      hostFirstName: hostUsers.firstName,
      hostLastName: hostUsers.lastName,
    })
    .from(conversations)
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, conversations.trainerProfileId))
    .leftJoin(clubBranches, eq(clubBranches.profileId, conversations.clubProfileId))
    .leftJoin(hostUsers, eq(hostUsers.id, conversations.hostUserId))
    .innerJoin(users, eq(users.id, conversations.userId))
    .where(viewFilter);
  return rows.filter((row) => {
    const trainerName = row.trainerFullName?.trim()
      || [row.trainerFirstName, row.trainerLastName].filter(Boolean).join(" ");
    return messagePersonMatches(query, [row.userFirstName, row.userLastName])
      || messagePersonMatches(query, [trainerName])
      || messagePersonMatches(query, [row.clubName])
      || messagePersonMatches(query, [row.hostFirstName, row.hostLastName]);
  }).map((row) => row.id);
}

const STAFF_AUDIT = Symbol.for("trenio.message.staffAudit");
const STAFF_AUDIT_GAP_MS = 30 * 60_000;

function noteStaffAudit(
  actor: MessageActor,
  action: "message.staff.list" | "message.staff.read",
  target: string | null,
  message: string,
  context?: Record<string, unknown>,
) {
  if (!isStaff(actor.roles)) return;
  const host = globalThis as typeof globalThis & { [STAFF_AUDIT]?: Map<string, number> };
  if (!host[STAFF_AUDIT]) host[STAFF_AUDIT] = new Map();
  const key = `${action}:${actor.id}:${target ?? ""}`;
  const now = Date.now();
  if (now - (host[STAFF_AUDIT].get(key) ?? 0) < STAFF_AUDIT_GAP_MS) return;
  host[STAFF_AUDIT].set(key, now);
  void writeLog({
    level: "info",
    domain: "message",
    action,
    outcome: "success",
    message,
    target,
    actorUserId: actor.id,
    context,
  });
}

export async function listConversations(
  actor: MessageActor,
  input: { view: "own" | "inbox" | "staff"; cursor?: ConversationCursor; query?: string },
): Promise<ConversationListResult> {
  if (input.view === "staff" && !isStaff(actor.roles)) {
    throw new AuthError("Недостаточно прав.", "FORBIDDEN");
  }
  if (input.view === "inbox" && !actor.roles.some((role) => role === "trainer" || role === "club" || role === "admin" || role === "superadmin")) {
    throw new AuthError("Нет доступа к перепискам профиля.", "FORBIDDEN");
  }
  const filters = [];
  const viewFilter = conversationViewFilter(actor, input.view);
  if (viewFilter) filters.push(viewFilter);
  filters.push(stillListedFor(actor.id));
  if (input.cursor) {
    const at = new Date(input.cursor.at);
    if (Number.isNaN(at.getTime())) throw new AuthError("Некорректная страница.", "VALIDATION");
    filters.push(sql`(${activityAt}, ${conversations.id}) < (${at.toISOString()}::timestamptz, ${input.cursor.id}::uuid)`);
  }
  const pattern = messageSearchPattern(input.query);
  const instagramPattern = input.view === "staff"
    ? messageSearchPattern(instagramAccountNeedle(input.query ?? "") ?? input.query)
    : null;
  if (pattern) {
    const nameIds = await conversationIdsByPerson(actor, input.view, input.query ?? "");
    const byName = nameIds.length > 0
      ? sql`${conversations.id} IN (${sql.join(nameIds.map((id) => sql`${id}::uuid`), sql`, `)})`
      : sql`false`;
    filters.push(sql`(
      ${byName}
      OR ${users.firstName} ILIKE ${pattern} ESCAPE '\\'
      OR coalesce(${users.lastName}, '') ILIKE ${pattern} ESCAPE '\\'
      OR (${users.firstName} || ' ' || coalesce(${users.lastName}, '')) ILIKE ${pattern} ESCAPE '\\'
      OR coalesce(${trainerProfiles.fullName}, '') ILIKE ${pattern} ESCAPE '\\'
      OR coalesce(${trainerProfiles.firstName}, '') ILIKE ${pattern} ESCAPE '\\'
      OR coalesce(${trainerProfiles.lastName}, '') ILIKE ${pattern} ESCAPE '\\'
      OR coalesce(${clubBranches.name}, '') ILIKE ${pattern} ESCAPE '\\'
      OR coalesce(${hostUsers.firstName}, '') ILIKE ${pattern} ESCAPE '\\'
      OR (${hostUsers.firstName} || ' ' || coalesce(${hostUsers.lastName}, '')) ILIKE ${pattern} ESCAPE '\\'
      OR ${instagramPattern
        ? sql`coalesce(${trainerProfiles.instagramHandle}, '') ILIKE ${instagramPattern} ESCAPE '\\'
          OR coalesce(${trainerProfiles.slug}, '') ILIKE ${instagramPattern} ESCAPE '\\'
          OR coalesce(${trainerProfiles.instagramUrl}, '') ILIKE ${pattern} ESCAPE '\\'`
        : sql`false`}
      OR EXISTS (
        SELECT 1 FROM messages AS found
        WHERE found.conversation_id = ${conversations.id}
          AND found.deleted_at IS NULL
          AND found.body ILIKE ${pattern} ESCAPE '\\'
          AND (
            found.created_at > COALESCE(
              CASE
                WHEN ${conversations.userId} = ${actor.id}::uuid THEN ${conversations.userDeletedAt}
                WHEN ${conversations.userId} <> ${actor.id}::uuid
                  AND (${trainerProfiles.ownerUserId} = ${actor.id}::uuid OR ${conversations.hostUserId} = ${actor.id}::uuid OR ${clubOwnedBy(actor.id)})
                THEN ${conversations.peerDeletedAt}
                ELSE NULL
              END,
              '-infinity'::timestamptz
            )
          )
      )
    )`);
  }
  const rows = await getDb()
    .select({
      id: conversations.id,
      status: conversations.status,
      userId: conversations.userId,
      activityAt,
      trainerSlug: trainerProfiles.slug,
      trainerFullName: trainerProfiles.fullName,
      trainerFirstName: trainerProfiles.firstName,
      trainerLastName: trainerProfiles.lastName,
      trainerAvatar: trainerProfiles.avatarPath,
      trainerStatus: trainerProfiles.status,
      clubName: clubBranches.name,
      clubSlug: catalogProfiles.slug,
      clubLogo: clubBranches.logoPath,
      clubStatus: catalogProfiles.status,
      ownerUserId: sql<string | null>`coalesce(${trainerProfiles.ownerUserId}, (
        SELECT cm.user_id FROM club_memberships cm
        WHERE cm.profile_id = ${conversations.clubProfileId}
          AND cm.role = 'owner' AND cm.status = 'active'
        LIMIT 1
      ))`,
      hostUserId: conversations.hostUserId,
      hostAvatar: hostUsers.avatarPath,
      userFirstName: users.firstName,
      userLastName: users.lastName,
      userEmail: users.email,
      userAvatar: users.avatarPath,
    })
    .from(conversations)
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, conversations.trainerProfileId))
    .leftJoin(catalogProfiles, eq(catalogProfiles.id, conversations.clubProfileId))
    .leftJoin(clubBranches, eq(clubBranches.profileId, conversations.clubProfileId))
    .leftJoin(hostUsers, eq(hostUsers.id, conversations.hostUserId))
    .innerJoin(users, eq(users.id, conversations.userId))
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(desc(activityAt), desc(conversations.id))
    .limit(CONVERSATION_PAGE_SIZE + 1);

  const hasMore = rows.length > CONVERSATION_PAGE_SIZE;
  const page = hasMore ? rows.slice(0, CONVERSATION_PAGE_SIZE) : rows;
  const ids = page.map((row) => row.id);
  const previews = new Map<string, string>();
  const lastMessages = new Map<string, { id: number; senderId: string }>();
  const readCursor = new Map<string, number>();
  const deliveredCursor = new Map<string, number>();
  const unread = new Map<string, number>();
  if (ids.length > 0) {
    const previewRows = await getDb().execute<{ conversationId: string; messageId: number | string; senderId: string; body: string; files: number }>(sql`
      SELECT DISTINCT ON (m.conversation_id)
        m.conversation_id AS "conversationId",
        m.id AS "messageId",
        m.sender_id AS "senderId",
        m.body,
        (SELECT count(*)::int FROM message_attachments a WHERE a.message_id = m.id) AS files
      FROM messages m
      INNER JOIN conversations c ON c.id = m.conversation_id
      LEFT JOIN trainer_profiles p ON p.id = c.trainer_profile_id
      WHERE m.conversation_id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
        AND m.deleted_at IS NULL
        AND ${messageAfterClear(actor.id)}
      ORDER BY m.conversation_id, m.created_at DESC, m.id DESC
    `);
    for (const row of previewRows) {
      previews.set(row.conversationId, messageListPreview(row.body, asNumber(row.files)));
      lastMessages.set(row.conversationId, { id: asNumber(row.messageId), senderId: row.senderId });
    }

    const readRows = await getDb().execute<{
      conversationId: string;
      userId: string;
      messageId: number | string;
      deliveredId: number | string | null;
    }>(sql`
      SELECT
        conversation_id AS "conversationId",
        user_id AS "userId",
        last_read_message_id AS "messageId",
        last_delivered_message_id AS "deliveredId"
      FROM conversation_reads
      WHERE conversation_id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
    `);
    for (const row of readRows) {
      readCursor.set(`${row.conversationId}:${row.userId}`, asNumber(row.messageId));
      if (row.deliveredId != null) deliveredCursor.set(`${row.conversationId}:${row.userId}`, asNumber(row.deliveredId));
    }

    const unreadRows = await getDb().execute<{ conversationId: string; count: number }>(sql`
      SELECT m.conversation_id AS "conversationId", count(*)::int AS count
      FROM messages m
      INNER JOIN conversations c ON c.id = m.conversation_id
      LEFT JOIN trainer_profiles p ON p.id = c.trainer_profile_id
      LEFT JOIN conversation_reads r
        ON r.conversation_id = m.conversation_id AND r.user_id = ${actor.id}::uuid
      WHERE m.conversation_id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
        AND m.deleted_at IS NULL
        AND m.sender_id <> ${actor.id}::uuid
        AND (r.last_read_message_id IS NULL OR m.id > r.last_read_message_id)
        AND ${messageAfterClear(actor.id)}
      GROUP BY m.conversation_id
    `);
    for (const row of unreadRows) unread.set(row.conversationId, asNumber(row.count));
  }

  const states = await presenceFor(page.map((row) => counterpartUserId(actor.id, row)));

  let total: number | undefined;
  if (input.view === "staff") {
    const [counted] = await getDb()
      .select({ n: sql<number>`count(*)::int` })
      .from(conversations)
      .leftJoin(trainerProfiles, eq(trainerProfiles.id, conversations.trainerProfileId))
      .where(and(conversationViewFilter(actor, "staff"), stillListedFor(actor.id)));
    total = Number(counted?.n ?? 0);
  }

  const faces = await facesByOwner(page.map((row) => row.userId));
  const items = page.map((row) => {
    const activity = iso(row.activityAt) ?? new Date(0).toISOString();
    const clientName = personName(row.userFirstName, row.userLastName, row.userEmail);
    const trainer = listedTrainer(row);
    const face = faces.get(row.userId);
    const trainerHref = publicCardHref(
      trainer.slug,
      trainer.kind === "club" ? (row.clubStatus ?? "") : (row.trainerStatus ?? ""),
      trainer.kind,
    );
    const counterpart = getCounterparty({
      viewerId: actor.id,
      conversationUserId: row.userId,
      userName: clientName,
      userFirstName: row.userFirstName,
      userLastName: row.userLastName ?? "",
      userAvatarPath: portraitPath(face?.avatarPath ?? "", row.userAvatar),
      userHref: face?.href ?? null,
      trainerName: trainer.name,
      trainerFirstName: trainer.firstName,
      trainerLastName: trainer.lastName,
      trainerAvatarPath: trainer.avatarPath,
      trainerSlug: trainer.slug,
      trainerHref,
      presence: states.get(counterpartUserId(actor.id, row)) ?? "offline",
    });
    const involved = row.userId === actor.id || row.ownerUserId === actor.id || row.hostUserId === actor.id;
    return {
      id: row.id,
      status: row.status,
      activityAt: activity,
      preview: previews.get(row.id) ?? "",
      unread: input.view === "staff" && !involved ? 0 : unread.get(row.id) ?? 0,
      receipt: lastMessageReceipt(lastMessages.get(row.id), row, readCursor, deliveredCursor, actor.id),
      trainerSlug: trainer.slug,
      counterpart,
      aside: input.view === "staff" ? (counterpart.kind === "user" ? trainer.name : clientName) : undefined,
    };
  });
  const deliveries = page.flatMap((row) => {
    const involved = row.userId === actor.id || row.ownerUserId === actor.id || row.hostUserId === actor.id;
    const last = lastMessages.get(row.id);
    if (!involved || !last) return [];
    const parties = [row.userId, row.ownerUserId ?? row.hostUserId].filter((id): id is string => Boolean(id));
    return [{ conversationId: row.id, messageId: last.id, parties }];
  });
  await Promise.all(deliveries.map(async (item) => {
    try {
      const moved = await advanceDeliveredCursor(actor.id, item.conversationId, item.messageId);
      if (moved) publishThread(item.conversationId, item.parties);
    } catch (error) {
      logCaught("message", "message.deliver", error, { target: item.conversationId });
    }
  }));
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: hasMore && last ? { at: last.activityAt, id: last.id } : null,
    total,
  };
}

/** The sentence is only for a side that still has a message from before the other person cleared the thread. */
async function counterpartClearStamp(actorId: string, row: ClearStamps & { id: string }, ownerUserId: string | null) {
  const theirs = counterpartDeletedAt(actorId, row, ownerUserId);
  if (!theirs) return null;
  const mine = viewerDeletedAt(actorId, row, ownerUserId);
  const [hit] = await getDb().execute<{ ok: boolean | string }>(sql`
    SELECT EXISTS (
      SELECT 1 FROM messages AS kept
      WHERE kept.conversation_id = ${row.id}::uuid
        AND kept.deleted_at IS NULL
        AND kept.created_at <= ${theirs.toISOString()}::timestamptz
        AND kept.created_at > ${mine ? sql`${mine.toISOString()}::timestamptz` : sql`'-infinity'::timestamptz`}
    ) AS ok
  `);
  const ok = hit?.ok;
  return ok === true || ok === "t" || ok === "true" ? theirs : null;
}

async function conversationListedFor(actorId: string, conversationId: string) {
  const [hit] = await getDb()
    .select({ id: conversations.id })
    .from(conversations)
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, conversations.trainerProfileId))
    .where(and(eq(conversations.id, conversationId), stillListedFor(actorId)))
    .limit(1);
  return Boolean(hit);
}

export async function listMessages(
  actor: MessageActor,
  input: { conversationId: string; cursor?: MessageCursor },
): Promise<ThreadResult> {
  const loaded = await requireConversation(actor, input.conversationId, "read");
  if (!isParticipant(actor.id, loaded.access)) {
    noteStaffAudit(actor, "message.staff.read", input.conversationId, "Сотрудник открыл чужую переписку.");
  }
  const filters = [eq(messages.conversationId, input.conversationId)];
  const clearedAt = viewerDeletedAt(actor.id, loaded.conversation, loaded.profile.ownerUserId);
  if (clearedAt) filters.push(sql`${messages.createdAt} > ${clearedAt.toISOString()}::timestamptz`);
  if (input.cursor) {
    const at = new Date(input.cursor.createdAt);
    if (Number.isNaN(at.getTime())) throw new AuthError("Некорректная страница.", "VALIDATION");
    filters.push(sql`(${messages.createdAt}, ${messages.id}) < (${at.toISOString()}::timestamptz, ${input.cursor.id})`);
  }
  const rows = await getDb()
    .select()
    .from(messages)
    .where(and(...filters))
    .orderBy(desc(messages.createdAt), desc(messages.id))
    .limit(MESSAGE_PAGE_SIZE + 1);
  const hasMore = rows.length > MESSAGE_PAGE_SIZE;
  const page = hasMore ? rows.slice(0, MESSAGE_PAGE_SIZE) : rows;
  const staff = isStaff(actor.roles);
  const ownClubTrainer = await import("@/lib/clubs/club-link.server").then((mod) =>
    mod.clubOwnsCreatedTrainer(actor.id, loaded.profile),
  );
  const canWrite = allows(actor, loaded.access, "write") && !ownClubTrainer;
  let composeLimit = canWrite ? 4000 : 0;
  if (canWrite && actor.id === loaded.conversation.userId) {
    const [prior] = await getDb()
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, input.conversationId),
          eq(messages.senderId, actor.id),
          isNull(messages.deletedAt),
        ),
      )
      .limit(1);
    if (!prior) composeLimit = FIRST_MESSAGE_MAX_LENGTH;
  }
  const [user] = await getDb()
    .select({ firstName: users.firstName, lastName: users.lastName, email: users.email, avatarPath: users.avatarPath })
    .from(users)
    .where(eq(users.id, loaded.conversation.userId))
    .limit(1);
  const face = (await facesByOwner([loaded.conversation.userId])).get(loaded.conversation.userId);
  const trainerHref = publicCardHref(loaded.profile.slug, loaded.profile.status, loaded.profile.kind);
  const oldest = page[page.length - 1];
  const messageIds = page.map((row) => asNumber(row.id));
  const replyIds = page.flatMap((row) => row.replyToId == null ? [] : [asNumber(row.replyToId)]);
  const otherId = actor.id === loaded.conversation.userId
    ? loaded.profile.ownerUserId ?? loaded.conversation.hostUserId
    : loaded.conversation.userId;
  const seenIds = otherId ? [otherId] : [];
  const viewerSide = sessionSide(actor.id, loaded.conversation.userId, loaded.profile.ownerUserId);
  if (isParticipant(actor.id, loaded.access) && !input.cursor && page[0]) {
    try {
      const moved = await advanceDeliveredCursor(actor.id, loaded.conversation.id, asNumber(page[0].id));
      if (moved) notifyThread(loaded);
    } catch (error) {
      logCaught("message", "message.deliver", error, { target: loaded.conversation.id });
    }
  }
  const [cursors, viewerReadMessageId, files, quotes, states, likedIds, peerLikedIds, sessions, notes, clubLinks] = await Promise.all([
    counterpartCursors(actor, loaded.conversation, loaded.profile.ownerUserId),
    viewerReadUpTo(actor.id, loaded.conversation.id),
    attachmentDtos(messageIds),
    quotesById(replyIds, loaded.conversation.id),
    presenceDetailFor(seenIds),
    reactionMarks(messageIds, actor.id),
    peerReactionMarks(messageIds, actor.id),
    sessionCardsFor(messageIds, viewerSide, loaded.profile.kind === "club" ? "club" : "trainer"),
    snippetsByTrainerId(page.flatMap((row) => row.aboutTrainerId ? [row.aboutTrainerId] : [])),
    import("@/lib/clubs/club-link.server").then((mod) =>
      mod.clubLinkCardsFor(messageIds, actor.id),
    ),
  ]);
  return {
    conversationId: loaded.conversation.id,
    status: loaded.conversation.status,
    trainerName: trainerLabel(loaded.profile.fullName, loaded.profile.firstName, loaded.profile.lastName),
    trainerFirstName: loaded.profile.firstName,
    trainerLastName: loaded.profile.lastName,
    trainerSlug: loaded.profile.slug,
    trainerHref,
    counterpart: getCounterparty({
      viewerId: actor.id,
      conversationUserId: loaded.conversation.userId,
      userName: personName(user?.firstName ?? "", user?.lastName, user?.email),
      userFirstName: user?.firstName ?? "",
      userLastName: user?.lastName ?? "",
      userAvatarPath: portraitPath(face?.avatarPath ?? "", user?.avatarPath ?? ""),
      userHref: face?.href ?? null,
      trainerName: trainerLabel(loaded.profile.fullName, loaded.profile.firstName, loaded.profile.lastName),
      trainerFirstName: loaded.profile.firstName,
      trainerLastName: loaded.profile.lastName,
      trainerAvatarPath: loaded.profile.avatarPath,
      trainerSlug: loaded.profile.slug,
      trainerHref,
      presence: otherId ? states.get(otherId)?.presence ?? "offline" : "offline",
    }),
    trainerSeen: staff && otherId
      ? trainerSeenMark(states.get(otherId) ?? { presence: "offline", lastSeenAt: null })
      : null,
    canBook: canWrite
      && Boolean(loaded.conversation.trainerProfileId || loaded.conversation.clubProfileId)
      && Boolean(loaded.profile.ownerUserId)
      && viewerSide != null
      && !(viewerSide === "client" && actor.roles.includes("club") && !actor.roles.includes("trainer")),
    canLinkTrainer: canWrite
      ? await import("@/lib/clubs/club-link.server").then(async (mod) =>
        (await mod.clubMayOfferLinkInThread(actor, loaded.conversation))
        || (await mod.trainerMayAskClubInThread(actor, loaded.conversation)),
      )
      : false,
    canUnlinkTrainer: canWrite
      ? await import("@/lib/clubs/club-link.server").then((mod) =>
        mod.clubMayUnlinkInThread(actor, loaded.conversation),
      )
      : false,
    ...(await import("@/lib/clubs/club-link.server").then(async (mod) => {
      const menu = await mod.clubTrainerMenu(actor, loaded.conversation);
      return {
        clubTrainerMenu: menu.show,
        showLinkTrainer: menu.showLink,
        showUnlinkTrainer: menu.showUnlink,
        linkMenuLabel: menu.linkLabel,
        linkTrainerNote: menu.linkNote,
        unlinkTrainerNote: menu.unlinkNote,
        reportNote: menu.reportNote,
        linkClubs: menu.linkClubs,
      };
    })),
    canWrite,
    blocked: loaded.access.blocked,
    canClose: allows(actor, loaded.access, "close"),
    canReopen: allows(actor, loaded.access, "reopen"),
    canBlock: Boolean(loaded.conversation.trainerProfileId) && allows(actor, loaded.access, "block"),
    canHide: false,
    canReport: isParticipant(actor.id, loaded.access) && !isPortalAdminThread(loaded.conversation),
    canMarkRead: isParticipant(actor.id, loaded.access),
    canDelete: isParticipant(actor.id, loaded.access) && !isPortalAdminThread(loaded.conversation),
    ...await counterpartClearStamp(actor.id, loaded.conversation, loaded.profile.ownerUserId).then((clearedAt) => ({
      deletedByCounterpart: clearedAt != null,
      counterpartDeletedAt: clearedAt ? clearedAt.toISOString() : null,
    })),
    listed: await conversationListedFor(actor.id, loaded.conversation.id),
    composeLimit,
    viewerReadMessageId,
    messages: await Promise.all(page.map((row) => {
      const quoted = row.replyToId == null ? null : quotes.get(asNumber(row.replyToId));
      return toMessageDto(
        row,
        actor,
        loaded.conversation.userId,
        staff,
        cursors.read,
        cursors.delivered,
        files.get(asNumber(row.id)) ?? [],
        quoted ? { id: quoted.id, preview: quotePreview(quoted.body, quoted.deletedAt != null) } : null,
        likedIds.has(asNumber(row.id)),
        peerLikedIds.has(asNumber(row.id)),
        sessions.get(asNumber(row.id)) ?? null,
        row.aboutTrainerId ? notes.get(row.aboutTrainerId) ?? null : null,
        clubLinks.get(asNumber(row.id)) ?? null,
      );
    })),
    nextCursor: hasMore && oldest
      ? { createdAt: iso(oldest.createdAt) ?? new Date(0).toISOString(), id: asNumber(oldest.id) }
      : null,
  };
}

/** A reply covers every earlier message. The cursor never moves backward. */
async function advanceReadCursor(userId: string, conversationId: string, messageId: number) {
  await getDb()
    .insert(conversationReads)
    .values({
      conversationId,
      userId,
      lastReadMessageId: messageId,
      lastReadAt: new Date(),
      lastDeliveredMessageId: messageId,
    })
    .onConflictDoUpdate({
      target: [conversationReads.conversationId, conversationReads.userId],
      set: {
        lastReadMessageId: sql`GREATEST(${conversationReads.lastReadMessageId}, ${messageId})`,
        lastReadAt: new Date(),
        lastDeliveredMessageId: sql`GREATEST(COALESCE(${conversationReads.lastDeliveredMessageId}, 0), ${messageId})`,
      },
    });
}

export async function markConversationRead(actor: MessageActor, input: { conversationId: string; lastMessageId: number }) {
  const loaded = await loadConversation(input.conversationId);
  if (!loaded || !isParticipant(actor.id, loaded.access)) {
    throw new AuthError("Нет доступа к этой переписке.", "FORBIDDEN");
  }
  const [message] = await getDb()
    .select({ id: messages.id })
    .from(messages)
    .where(and(eq(messages.id, input.lastMessageId), eq(messages.conversationId, input.conversationId)))
    .limit(1);
  if (!message) throw new AuthError("Сообщение не найдено.", "VALIDATION");
  await advanceReadCursor(actor.id, input.conversationId, input.lastMessageId);
  await readMessageNotice(actor.id, input.conversationId);
  if (actor.id === loaded.conversation.userId && loaded.conversation.userHiddenAt) {
    await getDb().update(conversations).set({ userHiddenAt: null }).where(eq(conversations.id, input.conversationId));
  }
  notifyThread(loaded);
  return { ok: true as const };
}

export async function closeConversation(actor: MessageActor, conversationId: string) {
  const loaded = await requireConversation(actor, conversationId, "close");
  await getDb().update(conversations).set({ status: "closed" }).where(eq(conversations.id, loaded.conversation.id));
  await reviewOpenReports(loaded.conversation.id);
  notifyThread(loaded);
  return { ok: true as const };
}

export async function reopenConversation(actor: MessageActor, conversationId: string) {
  const loaded = await requireConversation(actor, conversationId, "reopen");
  try {
    await getDb().update(conversations).set({ status: "open" }).where(eq(conversations.id, loaded.conversation.id));
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AuthError("Уже есть открытая переписка с этим профилем.", "VALIDATION");
    }
    throw error;
  }
  notifyThread(loaded);
  return { ok: true as const };
}

export async function hideConversation(_actor: MessageActor, _conversationId: string) {
  throw new AuthError("Переписку нельзя скрыть.", "VALIDATION");
}

/** Clear the thread for this account only. The other participant keeps every message. */
export async function deleteConversationForViewer(actor: MessageActor, conversationId: string) {
  const loaded = await requireConversation(actor, conversationId, "read");
  if (isPortalAdminThread(loaded.conversation)) {
    throw new AuthError("Переписку с администратором нельзя удалить.", "FORBIDDEN");
  }
  if (!isParticipant(actor.id, loaded.access)) {
    throw new AuthError("Удалить диалог может только участник.", "FORBIDDEN");
  }
  const mine = actor.id === loaded.conversation.userId;
  await getDb()
    .update(conversations)
    .set(mine
      ? { userDeletedAt: new Date(), userRevivedAt: null }
      : { peerDeletedAt: new Date(), peerRevivedAt: null })
    .where(eq(conversations.id, loaded.conversation.id));
  notifyThread(loaded);
  return { ok: true as const };
}

export async function reportMessage(actor: MessageActor, input: { conversationId: string; reason: string; comment: string }) {
  const loaded = await requireConversation(actor, input.conversationId, "read");
  if (isPortalAdminThread(loaded.conversation)) {
    throw new AuthError("На переписку с администратором нельзя пожаловаться.", "FORBIDDEN");
  }
  if (!isParticipant(actor.id, loaded.access)) {
    throw new AuthError("Пожаловаться может только участник переписки.", "FORBIDDEN");
  }
  const reportNote = await import("@/lib/clubs/club-link.server").then((mod) =>
    mod.clubTrainerMenu(actor, loaded.conversation),
  );
  if (reportNote.reportNote) throw new AuthError(reportNote.reportNote, "FORBIDDEN");
  const reason = REPORT_REASONS.find((item) => item.id === input.reason);
  if (!reason) throw new AuthError("Укажите причину.", "VALIDATION");
  const comment = reviewPlainText(input.comment);
  if (!comment) throw new AuthError("Напишите комментарий.", "VALIDATION");
  if (reviewTextLength(comment) > REPORT_COMMENT_MAX_LENGTH) {
    throw new AuthError("Комментарий — не длиннее 1000 символов.", "VALIDATION");
  }
  const reporterSide = actor.id === loaded.conversation.userId ? "client" : "trainer";
  try {
    await getDb().insert(messageReports).values({
      conversationId: loaded.conversation.id,
      reporterId: actor.id,
      reason: reason.label,
      comment,
      reporterSide,
      status: "new",
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    return { ok: true as const, duplicate: true };
  }
  const [reporter] = await getDb()
    .select({ firstName: users.firstName, lastName: users.lastName, email: users.email, avatarPath: users.avatarPath })
    .from(users)
    .where(eq(users.id, actor.id))
    .limit(1);
  try {
    await notifyStaffAboutReport({
      conversationId: loaded.conversation.id,
      reporterName: personName(reporter?.firstName, reporter?.lastName, reporter?.email),
      reporterAvatar: reporter?.avatarPath ?? "",
      reporterSide,
      trainerName: trainerLabel(loaded.profile.fullName, loaded.profile.firstName, loaded.profile.lastName),
      reason: reason.label,
      comment,
    });
  } catch (error) {
    logCaught("message", "message.report.notify", error, { target: loaded.conversation.id, actorUserId: actor.id });
  }
  return { ok: true as const, duplicate: false };
}

async function listCommentReports(): Promise<ReportRow[]> {
  const rows = await getDb()
    .select({
      id: blogCommentReports.id,
      status: blogCommentReports.status,
      reason: blogCommentReports.reason,
      comment: blogCommentReports.comment,
      createdAt: blogCommentReports.createdAt,
      body: blogComments.body,
      commentStatus: blogComments.status,
      reporterId: blogCommentReports.reporterId,
      reporterFirstName: users.firstName,
      reporterLastName: users.lastName,
      reporterEmail: users.email,
      trainerFullName: trainerProfiles.fullName,
      trainerFirstName: trainerProfiles.firstName,
      trainerLastName: trainerProfiles.lastName,
      trainerSlug: trainerProfiles.slug,
      categorySlug: blogPosts.categorySlug,
      slug: blogPosts.slug,
    })
    .from(blogCommentReports)
    .innerJoin(blogComments, eq(blogComments.id, blogCommentReports.commentId))
    .innerJoin(blogPosts, eq(blogPosts.id, blogComments.postId))
    .innerJoin(trainerProfiles, eq(trainerProfiles.id, blogPosts.trainerProfileId))
    .innerJoin(users, eq(users.id, blogCommentReports.reporterId))
    .orderBy(desc(blogCommentReports.createdAt));
  return rows.map((row) => ({
    id: row.id,
    kind: "comment" as const,
    status: row.status,
    reason: row.reason,
    comment: row.comment,
    reporterSide: "client" as const,
    createdAt: iso(row.createdAt) ?? new Date(0).toISOString(),
    messageId: null,
    preview: messagePreview(row.body) || "Комментарий",
    targetText: row.body,
    conversationId: "",
    conversationStatus: "open" as const,
    articleCategory: row.categorySlug,
    articleSlug: row.slug,
    commentHidden: row.commentStatus === "hidden",
    reporterId: row.reporterId,
    reporterName: personName(row.reporterFirstName, row.reporterLastName, row.reporterEmail),
    trainerName: trainerLabel(
      row.trainerFullName,
      row.trainerFirstName,
      row.trainerLastName ?? "",
    ),
    trainerSlug: row.trainerSlug,
  }));
}

export async function listReports(actor: MessageActor): Promise<ReportRow[]> {
  if (!isStaff(actor.roles)) throw new AuthError("Недостаточно прав.", "FORBIDDEN");
  const rows = await getDb()
    .select({
      id: messageReports.id,
      status: messageReports.status,
      reason: messageReports.reason,
      comment: messageReports.comment,
      reporterSide: messageReports.reporterSide,
      createdAt: messageReports.createdAt,
      messageId: messageReports.messageId,
      body: messages.body,
      conversationId: messageReports.conversationId,
      conversationStatus: conversations.status,
      reporterId: messageReports.reporterId,
      reporterFirstName: users.firstName,
      reporterLastName: users.lastName,
      reporterEmail: users.email,
      trainerFullName: trainerProfiles.fullName,
      trainerFirstName: trainerProfiles.firstName,
      trainerLastName: trainerProfiles.lastName,
      trainerSlug: trainerProfiles.slug,
      trainerAvatar: trainerProfiles.avatarPath,
      hostUserId: conversations.hostUserId,
      hostAvatar: hostUsers.avatarPath,
    })
    .from(messageReports)
    .leftJoin(messages, eq(messages.id, messageReports.messageId))
    .innerJoin(conversations, eq(conversations.id, messageReports.conversationId))
    .leftJoin(trainerProfiles, eq(trainerProfiles.id, conversations.trainerProfileId))
    .leftJoin(hostUsers, eq(hostUsers.id, conversations.hostUserId))
    .innerJoin(users, eq(users.id, messageReports.reporterId))
    .orderBy(desc(messageReports.createdAt));
  const threads = rows.map((row) => ({
    id: row.id,
    kind: "thread" as const,
    status: row.status,
    reason: row.reason,
    comment: row.comment,
    reporterSide: row.reporterSide === "trainer" ? ("trainer" as const) : ("client" as const),
    createdAt: iso(row.createdAt) ?? new Date(0).toISOString(),
    messageId: row.messageId == null ? null : asNumber(row.messageId),
    preview: row.body ? messagePreview(row.body) : "Вся переписка",
    targetText: "",
    conversationId: row.conversationId,
    conversationStatus: row.conversationStatus,
    articleCategory: "",
    articleSlug: "",
    commentHidden: false,
    reporterId: row.reporterId,
    reporterName: personName(row.reporterFirstName, row.reporterLastName, row.reporterEmail),
    trainerName: listedTrainer(row).name,
    trainerSlug: listedTrainer(row).slug,
  }));
  const comments = await listCommentReports();
  return [...threads, ...comments].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export async function dismissReport(actor: MessageActor, reportId: string) {
  if (!isStaff(actor.roles)) throw new AuthError("Недостаточно прав.", "FORBIDDEN");
  const db = getDb();
  const [row] = await db
    .update(messageReports)
    .set({ status: "dismissed" })
    .where(eq(messageReports.id, reportId))
    .returning({ id: messageReports.id });
  if (row) return { ok: true as const };
  const [comment] = await db
    .update(blogCommentReports)
    .set({ status: "dismissed" })
    .where(eq(blogCommentReports.id, reportId))
    .returning({ id: blogCommentReports.id });
  if (!comment) throw new AuthError("Жалоба не найдена.", "VALIDATION");
  return { ok: true as const };
}

async function reviewOpenReports(conversationId: string) {
  await getDb()
    .update(messageReports)
    .set({ status: "reviewed" })
    .where(and(eq(messageReports.status, "new"), eq(messageReports.conversationId, conversationId)));
}

export async function blockPair(actor: MessageActor, conversationId: string) {
  const loaded = await requireConversation(actor, conversationId, "block");
  if (isPortalAdminThread(loaded.conversation) || !loaded.conversation.trainerProfileId) {
    throw new AuthError(
      isPortalAdminThread(loaded.conversation)
        ? "Переписку с администратором нельзя заблокировать."
        : "Этот диалог нельзя заблокировать.",
      "VALIDATION",
    );
  }
  await getDb()
    .insert(blockedPairs)
    .values({ userId: loaded.conversation.userId, trainerProfileId: loaded.conversation.trainerProfileId })
    .onConflictDoNothing();
  await getDb().update(conversations).set({ status: "closed" }).where(eq(conversations.id, conversationId));
  await reviewOpenReports(conversationId);
  notifyThread(loaded);
  return { ok: true as const };
}

export async function unblockPair(actor: MessageActor, conversationId: string) {
  const loaded = await requireConversation(actor, conversationId, "block");
  if (!loaded.conversation.trainerProfileId) {
    throw new AuthError("Этот диалог нельзя разблокировать.", "VALIDATION");
  }
  await getDb()
    .delete(blockedPairs)
    .where(and(
      eq(blockedPairs.userId, loaded.conversation.userId),
      eq(blockedPairs.trainerProfileId, loaded.conversation.trainerProfileId),
    ));
  await getDb().update(conversations).set({ status: "open" }).where(eq(conversations.id, conversationId));
  notifyThread(loaded);
  return { ok: true as const };
}

export async function unreadSummary(userId: string): Promise<MessagingSummary> {
  const [row] = await getDb().execute<{ own: number; inbox: number; owned: string[] | null }>(sql`
    SELECT
      (
        SELECT count(*)::int
        FROM messages m
        INNER JOIN conversations c ON c.id = m.conversation_id
        LEFT JOIN conversation_reads r ON r.conversation_id = c.id AND r.user_id = ${userId}::uuid
        WHERE c.user_id = ${userId}::uuid
          AND m.deleted_at IS NULL
          AND m.sender_id <> ${userId}::uuid
          AND m.created_at > COALESCE(c.user_deleted_at, '-infinity'::timestamptz)
          AND (r.last_read_message_id IS NULL OR m.id > r.last_read_message_id)
      ) AS own,
      (
        SELECT count(*)::int
        FROM messages m
        INNER JOIN conversations c ON c.id = m.conversation_id
        LEFT JOIN trainer_profiles p ON p.id = c.trainer_profile_id
        LEFT JOIN conversation_reads r ON r.conversation_id = c.id AND r.user_id = ${userId}::uuid
        WHERE (p.owner_user_id = ${userId}::uuid OR c.host_user_id = ${userId}::uuid OR ${clubOwnerOnAlias(userId)})
          AND c.user_id <> ${userId}::uuid
          AND m.deleted_at IS NULL
          AND m.sender_id <> ${userId}::uuid
          AND m.created_at > COALESCE(c.peer_deleted_at, '-infinity'::timestamptz)
          AND (r.last_read_message_id IS NULL OR m.id > r.last_read_message_id)
      ) AS inbox,
      COALESCE((
        SELECT array_agg(slug) FROM (
          SELECT slug FROM trainer_profiles WHERE owner_user_id = ${userId}::uuid
          UNION
          SELECT cp.slug
          FROM club_memberships m
          INNER JOIN catalog_profiles cp ON cp.id = m.profile_id
          WHERE m.user_id = ${userId}::uuid AND m.role = 'owner' AND m.status = 'active'
        ) owned_cards
      ), ARRAY[]::varchar[]) AS owned
  `);
  const own = asNumber(row?.own ?? 0);
  const inbox = asNumber(row?.inbox ?? 0);
  const owned = Array.isArray(row?.owned) ? row.owned.filter((slug) => typeof slug === "string") : [];
  const [fresh] = await getDb().execute<{
    message_id: number | string;
    conversation_id: string;
    sender_name: string | null;
  }>(sql`
    SELECT
      m.id AS message_id,
      m.conversation_id,
      CASE
        WHEN c.host_user_id IS NOT NULL AND m.sender_id = c.host_user_id THEN 'Trenioby'
        WHEN EXISTS (
          SELECT 1 FROM club_memberships cm
          WHERE cm.profile_id = c.club_profile_id
            AND cm.role = 'owner'
            AND cm.status = 'active'
            AND cm.user_id = m.sender_id
        ) THEN COALESCE((
          SELECT NULLIF(btrim(cb.name), '') FROM club_branches cb WHERE cb.profile_id = c.club_profile_id
        ), 'Клуб')
        WHEN p.owner_user_id IS NOT NULL AND m.sender_id = p.owner_user_id THEN
          COALESCE(
            NULLIF(btrim(p.full_name), ''),
            NULLIF(btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
            'Тренер'
          )
        ELSE COALESCE(NULLIF(btrim(concat_ws(' ',
          CASE
            WHEN btrim(coalesce(su.first_name, '')) IN ('', 'Пользователь')
              AND su.email !~ '^pending\\.[0-9a-f-]{36}@users\\.trenio\\.invalid$'
              AND su.email !~ '^deleted\\.[0-9a-f-]{36}@users\\.trenio\\.invalid$'
              AND strpos(su.email, '@') > 1
            THEN split_part(su.email, '@', 1)
            ELSE su.first_name
          END,
          su.last_name
        )), ''), 'Пользователь')
      END AS sender_name
    FROM messages m
    INNER JOIN conversations c ON c.id = m.conversation_id
    LEFT JOIN trainer_profiles p ON p.id = c.trainer_profile_id
    LEFT JOIN users su ON su.id = m.sender_id
    LEFT JOIN conversation_reads r ON r.conversation_id = c.id AND r.user_id = ${userId}::uuid
    WHERE m.deleted_at IS NULL
      AND m.sender_id <> ${userId}::uuid
      AND m.created_at > COALESCE(
        CASE
          WHEN c.user_id = ${userId}::uuid THEN c.user_deleted_at
          ELSE c.peer_deleted_at
        END,
        '-infinity'::timestamptz
      )
      AND (r.last_read_message_id IS NULL OR m.id > r.last_read_message_id)
      AND (
        c.user_id = ${userId}::uuid
        OR (
          (p.owner_user_id = ${userId}::uuid OR c.host_user_id = ${userId}::uuid OR ${clubOwnerOnAlias(userId)})
          AND c.user_id <> ${userId}::uuid
        )
      )
    ORDER BY m.id DESC
    LIMIT 1
  `);
  const notice = fresh?.conversation_id
    ? {
        conversationId: fresh.conversation_id,
        messageId: asNumber(fresh.message_id),
        name: (fresh.sender_name ?? "").trim() || "Пользователь",
      }
    : null;
  return { own, inbox, total: own + inbox, ownedSlugs: owned, notice };
}
