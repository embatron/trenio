import { and, count, desc, eq, gte, inArray, notInArray, sql } from "drizzle-orm";

import { getSessionUserFromToken } from "@/auth/service";
import { readSessionToken } from "@/auth/session";
import { getDb } from "@/db";
import {
  catalogProfiles,
  clubAccountLikes,
  clubBranches,
  clubCardImpressions,
  clubContactClicks,
  clubMemberships,
  clubProfileViews,
  clubReviews,
  conversations,
  sessionRequests,
  viewerClubOpens,
  trainerProfiles,
  userFavorites,
  users,
} from "@/db/schema";
import { accountLikePersonName } from "@/lib/catalog/account-like-rules";
import { isUnlistedTrainer } from "@/lib/catalog/unlisted-trainer";
import type { AccountLikeHistoryItem } from "@/lib/catalog/account-like-load.server";
import { clubLogoSrc } from "@/lib/clubs/cover";
import { AuthError } from "@/lib/auth/errors";
import { canPlaceAccountLike } from "@/lib/catalog/account-like-rules";
import type { ClubCabinetPulse, ClubContactKind, ClubTableStats } from "@/lib/clubs/pulse";
import { contactClickIsRepeat } from "@/lib/catalog/trainer-contact-clicks";
import {
  addDays,
  emptyViewStats,
  favoriteStats,
  minskToday,
  periodSpans,
  statsFromDaily,
} from "@/lib/catalog/trainer-periods";
import { readVisitorId, visitorId } from "@/lib/catalog/trainer-visitor";
import { blankTrainerPulse } from "@/lib/catalog/trainer-views.server";
import type { PulseChartPoint } from "@/lib/catalog/pulse-chart";
import type { TrainerCabinetPulse, TrainerContactStats, VisitSourceCount } from "@/lib/catalog/trainer-views";
import { visitCountsAsNew } from "@/lib/catalog/visit-repeat";
import { knownVisitSource, visitSource, type VisitSource } from "@/lib/catalog/visit-source";
import { isStaff } from "@/lib/auth/roles";
import type { UserRole } from "@/lib/auth/types";
import { publishCabinet } from "@/lib/messages/live-hub";
import { logCaught, writeLog } from "@/lib/log/logger";

let tablesReady = false;
let tablesFailedAt = 0;

/** The trainer stat tables point at trainer cards. A club keeps its own rows on the club profile. */
export async function ensureClubPulseTables() {
  if (tablesReady) return true;
  if (tablesFailedAt && Date.now() - tablesFailedAt < 60_000) return false;
  try {
    const db = getDb();
    await db.execute(sql`CREATE TABLE IF NOT EXISTS club_profile_views (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      profile_id uuid NOT NULL REFERENCES catalog_profiles(id) ON DELETE CASCADE,
      visitor_id varchar(36) NOT NULL,
      day date NOT NULL,
      seen_at timestamptz NOT NULL DEFAULT now(),
      source varchar(16)
    )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS club_profile_views_profile_day_idx ON club_profile_views (profile_id, day)`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS club_profile_views_visitor_seen_idx ON club_profile_views (profile_id, visitor_id, seen_at)`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS club_card_impressions (
      profile_id uuid NOT NULL REFERENCES catalog_profiles(id) ON DELETE CASCADE,
      visitor_id varchar(36) NOT NULL,
      day date NOT NULL,
      PRIMARY KEY (profile_id, visitor_id, day)
    )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS club_card_impressions_profile_day_idx ON club_card_impressions (profile_id, day)`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS club_contact_clicks (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      profile_id uuid NOT NULL REFERENCES catalog_profiles(id) ON DELETE CASCADE,
      kind varchar(16) NOT NULL,
      visitor_id varchar(36) NOT NULL,
      day date NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS club_contact_clicks_profile_kind_day_idx ON club_contact_clicks (profile_id, kind, day)`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS club_contact_clicks_lookup_idx ON club_contact_clicks (profile_id, visitor_id, kind, created_at)`);
    await db.execute(sql`CREATE TABLE IF NOT EXISTS club_account_likes (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      actor_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      profile_id uuid NOT NULL REFERENCES catalog_profiles(id) ON DELETE CASCADE,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (actor_user_id, profile_id)
    )`);
    await db.execute(sql`CREATE INDEX IF NOT EXISTS club_account_likes_profile_idx ON club_account_likes (profile_id)`);
    tablesReady = true;
    return true;
  } catch (error) {
    tablesFailedAt = Date.now();
    logCaught("catalog", "catalog.view", error, { target: "club_pulse" });
    return false;
  }
}

async function publishedClub(slug: string) {
  const [club] = await getDb()
    .select({ id: catalogProfiles.id, status: catalogProfiles.status })
    .from(catalogProfiles)
    .where(and(eq(catalogProfiles.slug, slug), eq(catalogProfiles.kind, "club_branch")))
    .limit(1);
  if (!club || club.status !== "published") return null;
  return club;
}

async function memberIds(profileId: string) {
  const rows = await getDb()
    .select({ userId: clubMemberships.userId })
    .from(clubMemberships)
    .where(and(eq(clubMemberships.profileId, profileId), eq(clubMemberships.status, "active")));
  return rows.map((row) => row.userId);
}

function skipped(
  actor: { id: string; roles: readonly UserRole[] } | null,
  members: readonly string[],
) {
  if (!actor) return false;
  if (isStaff(actor.roles)) return true;
  return members.includes(actor.id);
}

export async function recordClubProfileView(data: {
  slug: string;
  referrer?: string;
  src?: string;
}) {
    if (!(await ensureClubPulseTables())) return { ok: true as const };
    try {
      const club = await publishedClub(data.slug);
      if (!club) return { ok: true as const };
      const members = await memberIds(club.id);
      const session = await getSessionUserFromToken(readSessionToken());
      if (session && !members.includes(session.id)) {
        try {
          await rememberViewerClub(club.id, session.id);
        } catch (error) {
          logCaught("catalog", "catalog.view", error, { target: data.slug, actorUserId: session.id });
        }
      }
      if (skipped(session, members)) return { ok: true as const };
      const visitor = visitorId();
      let stored = false;
      await getDb().transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${club.id}), hashtext(${visitor}))`);
        const [last] = await tx
          .select({ seenAt: clubProfileViews.seenAt })
          .from(clubProfileViews)
          .where(and(eq(clubProfileViews.profileId, club.id), eq(clubProfileViews.visitorId, visitor)))
          .orderBy(desc(clubProfileViews.seenAt))
          .limit(1);
        if (!visitCountsAsNew(last?.seenAt?.getTime() ?? null, Date.now())) return;
        await tx.insert(clubProfileViews).values({
          profileId: club.id,
          visitorId: visitor,
          day: minskToday(),
          seenAt: new Date(),
          source: visitSource({ referrer: data.referrer, src: data.src }),
        });
        stored = true;
      });
      if (stored) publishCabinet(members);
    } catch (error) {
      logCaught("catalog", "catalog.view", error, { target: data.slug });
    }
    return { ok: true as const };
}

let viewerClubOpensReady = false;

/** One row per signed-in user and club. A later open moves the time. Visit totals do not read this table. */
async function ensureViewerClubOpens() {
  if (viewerClubOpensReady) return;
  const db = getDb();
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS viewer_club_opens (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      profile_id uuid NOT NULL REFERENCES catalog_profiles(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      seen_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS viewer_club_opens_user_profile_idx
    ON viewer_club_opens (user_id, profile_id)
  `);
  await db.execute(sql`
    CREATE INDEX IF NOT EXISTS viewer_club_opens_user_seen_idx
    ON viewer_club_opens (user_id, seen_at DESC)
  `);
  viewerClubOpensReady = true;
}

async function rememberViewerClub(profileId: string, userId: string) {
  await ensureViewerClubOpens();
  const seenAt = new Date();
  await getDb()
    .insert(viewerClubOpens)
    .values({ profileId, userId, seenAt })
    .onConflictDoUpdate({
      target: [viewerClubOpens.userId, viewerClubOpens.profileId],
      set: { seenAt },
    });
}

/** Clubs this account or this browser opened, newest first. */
export async function listRecentClubProfileIds(limit: number) {
  await ensureViewerClubOpens();
  const seen = new Map<string, number>();
  const session = await getSessionUserFromToken(readSessionToken());
  if (session) {
    const rows = await getDb()
      .select({ id: viewerClubOpens.profileId, seenAt: viewerClubOpens.seenAt })
      .from(viewerClubOpens)
      .where(eq(viewerClubOpens.userId, session.id))
      .orderBy(desc(viewerClubOpens.seenAt))
      .limit(limit);
    for (const row of rows) seen.set(row.id, row.seenAt.getTime());
  }
  const visitor = readVisitorId();
  if (visitor) {
    const rows = await getDb()
      .select({
        id: clubProfileViews.profileId,
        seenAt: sql<Date>`max(${clubProfileViews.seenAt})`,
      })
      .from(clubProfileViews)
      .where(eq(clubProfileViews.visitorId, visitor))
      .groupBy(clubProfileViews.profileId)
      .orderBy(desc(sql`max(${clubProfileViews.seenAt})`))
      .limit(limit);
    for (const row of rows) {
      const at = new Date(row.seenAt).getTime();
      if (at > (seen.get(row.id) ?? 0)) seen.set(row.id, at);
    }
  }
  return [...seen.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, limit)
    .map(([id]) => id);
}

export async function recordClubCardImpressions(slugs: string[]) {
    const unique = [...new Set(slugs)];
    if (unique.length === 0 || !(await ensureClubPulseTables())) return { ok: true as const };
    try {
      const clubs = await getDb()
        .select({ id: catalogProfiles.id, status: catalogProfiles.status })
        .from(catalogProfiles)
        .where(and(inArray(catalogProfiles.slug, unique), eq(catalogProfiles.kind, "club_branch")));
      const session = await getSessionUserFromToken(readSessionToken());
      const visible = [];
      for (const club of clubs) {
        if (club.status !== "published") continue;
        const members = await memberIds(club.id);
        if (skipped(session, members)) continue;
        visible.push({ id: club.id, members });
      }
      if (visible.length === 0) return { ok: true as const };
      const visitor = visitorId();
      const day = minskToday();
      await getDb()
        .insert(clubCardImpressions)
        .values(visible.map((club) => ({ profileId: club.id, visitorId: visitor, day })))
        .onConflictDoNothing();
      publishCabinet(visible.flatMap((club) => club.members));
    } catch (error) {
      logCaught("catalog", "catalog.impression", error);
    }
    return { ok: true as const };
}

export async function recordClubContactClick(data: { slug: string; kind: ClubContactKind }) {
    if (!(await ensureClubPulseTables())) return { ok: true as const };
    try {
      const club = await publishedClub(data.slug);
      if (!club) return { ok: true as const };
      const members = await memberIds(club.id);
      const session = await getSessionUserFromToken(readSessionToken());
      if (skipped(session, members)) return { ok: true as const };
      const visitor = visitorId();
      const [last] = await getDb()
        .select({ createdAt: clubContactClicks.createdAt })
        .from(clubContactClicks)
        .where(and(
          eq(clubContactClicks.profileId, club.id),
          eq(clubContactClicks.visitorId, visitor),
          eq(clubContactClicks.kind, data.kind),
        ))
        .orderBy(desc(clubContactClicks.createdAt))
        .limit(1);
      if (contactClickIsRepeat(last?.createdAt.getTime() ?? null, Date.now())) return { ok: true as const };
      await getDb().insert(clubContactClicks).values({
        profileId: club.id,
        visitorId: visitor,
        kind: data.kind,
        day: minskToday(),
      });
      publishCabinet(members);
    } catch (error) {
      logCaught("catalog", "catalog.contact", error, { target: data.slug });
    }
    return { ok: true as const };
}

/** Public like total. Members of the club are left out, the same as the toggle. */
export async function clubLikeCount(profileId: string): Promise<number> {
    const counts = await clubLikeCounts([profileId]);
    return counts.get(profileId) ?? 0;
}

/** Public like totals for catalog cards. Members of each club are left out. */
export async function clubLikeCounts(profileIds: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (profileIds.length === 0 || !(await ensureClubPulseTables())) return counts;
    try {
      const rows = await getDb()
        .select({
          profileId: clubAccountLikes.profileId,
          total: count(),
        })
        .from(clubAccountLikes)
        .where(and(
          inArray(clubAccountLikes.profileId, profileIds),
          sql`not exists (
            select 1 from club_memberships
            where club_memberships.profile_id = ${clubAccountLikes.profileId}
              and club_memberships.user_id = ${clubAccountLikes.actorUserId}
              and club_memberships.status = 'active'
          )`,
        ))
        .groupBy(clubAccountLikes.profileId);
      for (const row of rows) counts.set(row.profileId, Number(row.total ?? 0));
      return counts;
    } catch (error) {
      logCaught("catalog", "catalog.like", error);
      return counts;
    }
}

const CLUB_LIKE_HISTORY_LIMIT = 100;

async function memberClubIds(userId: string) {
  const rows = await getDb()
    .select({ profileId: clubMemberships.profileId })
    .from(clubMemberships)
    .where(and(eq(clubMemberships.userId, userId), eq(clubMemberships.status, "active")));
  return rows.map((row) => row.profileId);
}

/** Likes and reviews on every club of this account, for the cabinet badges. */
export async function loadClubMenuCounts(userId: string): Promise<{ reviews: number; likes: number }> {
  const ids = await memberClubIds(userId);
  if (ids.length === 0) return { reviews: 0, likes: 0 };
  const db = getDb();
  const slugs = await db
    .select({ slug: catalogProfiles.slug })
    .from(catalogProfiles)
    .where(inArray(catalogProfiles.id, ids));
  let likes = 0;
  try {
    if (await ensureClubPulseTables()) {
      const [likeRow] = await db
        .select({ total: count() })
        .from(clubAccountLikes)
        .where(and(
          inArray(clubAccountLikes.profileId, ids),
          sql`not exists (
            select 1 from club_memberships
            where club_memberships.profile_id = ${clubAccountLikes.profileId}
              and club_memberships.user_id = ${clubAccountLikes.actorUserId}
              and club_memberships.status = 'active'
          )`,
        ));
      likes = Number(likeRow?.total ?? 0);
    }
  } catch (error) {
    logCaught("catalog", "catalog.like", error, { actorUserId: userId });
  }
  let reviews = 0;
  try {
    if (slugs.length > 0) {
      const [reviewRow] = await db
        .select({ total: count() })
        .from(clubReviews)
        .where(inArray(clubReviews.clubSlug, slugs.map((row) => row.slug)));
      reviews = Number(reviewRow?.total ?? 0);
    }
  } catch (error) {
    logCaught("form", "form.review", error, { actorUserId: userId });
  }
  return { reviews, likes };
}

/** Who liked any club of this account, and which clubs this account liked. */
export async function loadClubLikeHistory(
  userId: string,
): Promise<{ received: AccountLikeHistoryItem[]; given: AccountLikeHistoryItem[] }> {
  try {
    return await readClubLikeHistory(userId);
  } catch (error) {
    logCaught("catalog", "catalog.like", error, { actorUserId: userId });
    return { received: [], given: [] };
  }
}

async function readClubLikeHistory(
  userId: string,
): Promise<{ received: AccountLikeHistoryItem[]; given: AccountLikeHistoryItem[] }> {
  const ids = await memberClubIds(userId);
  if (!(await ensureClubPulseTables())) return { received: [], given: [] };
  const db = getDb();
  const receivedRows = ids.length === 0
    ? []
    : await db
        .select({
          id: clubAccountLikes.id,
          at: clubAccountLikes.createdAt,
          actorId: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          email: users.email,
          status: users.status,
          avatar: users.avatarPath,
          clubName: clubBranches.name,
          clubSlug: catalogProfiles.slug,
        })
        .from(clubAccountLikes)
        .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubAccountLikes.profileId))
        .innerJoin(clubBranches, eq(clubBranches.profileId, clubAccountLikes.profileId))
        .innerJoin(users, eq(users.id, clubAccountLikes.actorUserId))
        .where(and(
          inArray(clubAccountLikes.profileId, ids),
          sql`not exists (
            select 1 from club_memberships
            where club_memberships.profile_id = ${clubAccountLikes.profileId}
              and club_memberships.user_id = ${clubAccountLikes.actorUserId}
              and club_memberships.status = 'active'
          )`,
        ))
        .orderBy(desc(clubAccountLikes.createdAt))
        .limit(CLUB_LIKE_HISTORY_LIMIT);
  const actorIds = [...new Set(receivedRows.map((row) => row.actorId))];
  const cards = actorIds.length
    ? await db
        .select({ ownerUserId: trainerProfiles.ownerUserId, slug: trainerProfiles.slug })
        .from(trainerProfiles)
        .where(and(inArray(trainerProfiles.ownerUserId, actorIds), eq(trainerProfiles.status, "published")))
        .orderBy(trainerProfiles.slug)
    : [];
  const slugByOwner = new Map<string, string>();
  for (const card of cards) {
    if (card.ownerUserId && !isUnlistedTrainer(card.slug) && !slugByOwner.has(card.ownerUserId)) {
      slugByOwner.set(card.ownerUserId, card.slug);
    }
  }
  const received = receivedRows.map((row) => ({
    id: row.id,
    name: accountLikePersonName(row.firstName, row.lastName, row.email, row.status),
    avatar: row.status === "deleted" ? "" : row.avatar,
    at: row.at.toISOString(),
    slug: row.status === "deleted" ? null : (slugByOwner.get(row.actorId) ?? null),
    place: row.clubName,
    placeSlug: row.clubSlug,
    kind: "club" as const,
  }));

  const givenRows = await db
    .select({
      id: clubAccountLikes.id,
      at: clubAccountLikes.createdAt,
      slug: catalogProfiles.slug,
      name: clubBranches.name,
      logoPath: clubBranches.logoPath,
    })
    .from(clubAccountLikes)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubAccountLikes.profileId))
    .innerJoin(clubBranches, eq(clubBranches.profileId, clubAccountLikes.profileId))
    .where(and(
      eq(clubAccountLikes.actorUserId, userId),
      eq(catalogProfiles.status, "published"),
    ))
    .orderBy(desc(clubAccountLikes.createdAt))
    .limit(CLUB_LIKE_HISTORY_LIMIT);
  const given = givenRows.map((row) => ({
    id: row.id,
    name: row.name,
    avatar: clubLogoSrc(row.logoPath),
    at: row.at.toISOString(),
    slug: row.slug,
    kind: "club" as const,
  }));
  return { received, given };
}

export async function listClubLikeSlugs(user: { id: string; roles: readonly UserRole[] }): Promise<string[]> {
    if (!canPlaceAccountLike(user.roles) || !(await ensureClubPulseTables())) return [];
    try {
      const rows = await getDb()
        .select({ slug: catalogProfiles.slug })
        .from(clubAccountLikes)
        .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubAccountLikes.profileId))
        .where(eq(clubAccountLikes.actorUserId, user.id));
      return rows.map((row) => row.slug);
    } catch (error) {
      logCaught("catalog", "catalog.like", error, { actorUserId: user.id });
      return [];
    }
}

export async function toggleClubLike(
  user: { id: string; roles: readonly UserRole[] },
  slug: string,
): Promise<{ liked: boolean; count: number }> {
    if (!canPlaceAccountLike(user.roles)) {
      throw new AuthError("Лайкос доступен зарегистрированным пользователям, тренерам и клубам.", "FORBIDDEN");
    }
    if (!(await ensureClubPulseTables())) throw new AuthError("Не удалось сохранить лайкос.", "VALIDATION");
    const club = await publishedClub(slug);
    if (!club) throw new AuthError("Клуб не найден.", "VALIDATION");
    const members = await memberIds(club.id);
    if (members.includes(user.id)) {
      throw new AuthError("Нельзя поставить лайкос своему клубу.", "FORBIDDEN");
    }
    const where = and(eq(clubAccountLikes.actorUserId, user.id), eq(clubAccountLikes.profileId, club.id));
    const [existing] = await getDb().select({ id: clubAccountLikes.id }).from(clubAccountLikes).where(where).limit(1);
    if (existing) await getDb().delete(clubAccountLikes).where(eq(clubAccountLikes.id, existing.id));
    else await getDb().insert(clubAccountLikes).values({ actorUserId: user.id, profileId: club.id }).onConflictDoNothing();
    const liked = !existing;
    const [total] = await getDb()
      .select({ total: count() })
      .from(clubAccountLikes)
      .where(and(
        eq(clubAccountLikes.profileId, club.id),
        ...(members.length > 0 ? [notInArray(clubAccountLikes.actorUserId, members)] : []),
      ));
    void writeLog({
      level: "info",
      domain: "catalog",
      action: "catalog.like",
      outcome: "success",
      message: liked ? "Лайкос клуба поставлен." : "Лайкос клуба снят.",
      actorUserId: user.id,
      target: slug,
    });
    publishCabinet(members);
    return { liked, count: Number(total?.total ?? 0) };
}

function addCount(map: Map<string, number>, day: string, total: number) {
  map.set(day, (map.get(day) ?? 0) + total);
}

function chartSeries(
  start: string,
  today: string,
  views: Array<{ day: string; total: number }>,
  impressions: Array<{ day: string; total: number }>,
  contacts: Array<{ day: string; kind: string; total: number }>,
): PulseChartPoint[] {
  const opens = new Map<string, number>();
  const shows = new Map<string, number>();
  const contact = new Map<string, number>();
  const messages = new Map<string, number>();
  for (const row of views) addCount(opens, row.day, row.total);
  for (const row of impressions) addCount(shows, row.day, row.total);
  for (const row of contacts) addCount(row.kind === "message" ? messages : contact, row.day, row.total);
  const points: PulseChartPoint[] = [];
  for (let day = start; day <= today; day = addDays(day, 1)) {
    points.push({
      day,
      shows: shows.get(day) ?? 0,
      opens: opens.get(day) ?? 0,
      contacts: contact.get(day) ?? 0,
      messages: messages.get(day) ?? 0,
    });
  }
  return points;
}

function sourcesFor(
  rows: Array<{ day: string; source: string | null; total: number }>,
  today: string,
): TrainerCabinetPulse["visitSources"] {
  const spans = periodSpans(today);
  const result: TrainerCabinetPulse["visitSources"] = { day: [], week: [], month: [] };
  for (const mode of ["day", "week", "month"] as const) {
    const span = spans[mode].current;
    const totals = new Map<VisitSource, number>();
    for (const row of rows) {
      if (row.day < span.start || row.day > span.end) continue;
      const source = knownVisitSource(row.source);
      if (!source) continue;
      totals.set(source, (totals.get(source) ?? 0) + row.total);
    }
    result[mode] = [...totals.entries()]
      .map(([source, total]): VisitSourceCount => ({ source, count: total }))
      .filter((row) => row.count > 0)
      .sort((a, b) => b.count - a.count);
  }
  return result;
}

function minskDayOf(value: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Minsk",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

function blankClubPulse(): ClubCabinetPulse {
  return { ...blankTrainerPulse(), bookings: emptyViewStats, clicks: emptyViewStats };
}

function clickDays(contacts: Array<{ day: string; total: number }>) {
  const days = new Map<string, number>();
  for (const row of contacts) addCount(days, row.day, row.total);
  return [...days.entries()].map(([day, total]) => ({ day, total }));
}

async function bookingDays(profileIds: string[], earliest: string) {
  if (profileIds.length === 0) return [] as Array<{ profileId: string; day: string; total: number }>;
  const from = new Date(`${earliest}T00:00:00+03:00`);
  const rows = await getDb()
    .select({
      profileId: conversations.clubProfileId,
      createdAt: sessionRequests.createdAt,
    })
    .from(sessionRequests)
    .innerJoin(conversations, eq(conversations.id, sessionRequests.conversationId))
    .where(and(inArray(conversations.clubProfileId, profileIds), gte(sessionRequests.createdAt, from)));
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (!row.profileId) continue;
    const day = minskDayOf(row.createdAt);
    const key = `${row.profileId}:${day}`;
    totals.set(key, (totals.get(key) ?? 0) + 1);
  }
  return [...totals.entries()].map(([key, total]) => {
    const split = key.lastIndexOf(":");
    return { profileId: key.slice(0, split), day: key.slice(split + 1), total };
  });
}

/** Visits, shows, saves, likes, contact clicks, and bookings for one club. Members and staff are already left out of the rows. */
export async function loadClubPulse(profileId: string, slug: string, actorUserId: string): Promise<ClubCabinetPulse> {
  if (!(await ensureClubPulseTables())) return blankClubPulse();
  const members = await memberIds(profileId);
  const today = minskToday();
  const earliest = periodSpans(today).month.previous.start;
  const db = getDb();
  const memberView = members.length > 0 ? [notInArray(userFavorites.userId, members)] : [];
  const memberLike = members.length > 0 ? [notInArray(clubAccountLikes.actorUserId, members)] : [];
  try {
    const [viewRows, sourceRows, saveRows, impressionRows, contactRows, likeRows, bookingRows] = await Promise.all([
      db.select({ day: clubProfileViews.day, total: count() }).from(clubProfileViews)
        .where(and(eq(clubProfileViews.profileId, profileId), gte(clubProfileViews.day, earliest)))
        .groupBy(clubProfileViews.day),
      db.select({ day: clubProfileViews.day, source: clubProfileViews.source, total: count() }).from(clubProfileViews)
        .where(and(eq(clubProfileViews.profileId, profileId), gte(clubProfileViews.day, earliest)))
        .groupBy(clubProfileViews.day, clubProfileViews.source),
      db.select({ createdAt: userFavorites.createdAt }).from(userFavorites)
        .where(and(eq(userFavorites.targetType, "club"), eq(userFavorites.targetSlug, slug), ...memberView)),
      db.select({ day: clubCardImpressions.day, total: count() }).from(clubCardImpressions)
        .where(and(eq(clubCardImpressions.profileId, profileId), gte(clubCardImpressions.day, earliest)))
        .groupBy(clubCardImpressions.day),
      db.select({ day: clubContactClicks.day, kind: clubContactClicks.kind, total: count() }).from(clubContactClicks)
        .where(and(eq(clubContactClicks.profileId, profileId), gte(clubContactClicks.day, earliest)))
        .groupBy(clubContactClicks.day, clubContactClicks.kind),
      db.select({ createdAt: clubAccountLikes.createdAt }).from(clubAccountLikes)
        .where(and(eq(clubAccountLikes.profileId, profileId), ...memberLike)),
      bookingDays([profileId], earliest).catch((error) => {
        logCaught("catalog", "catalog.view", error, { actorUserId, target: slug });
        return [];
      }),
    ]);
    const contacts = contactRows.map((row) => ({ day: row.day, kind: row.kind, total: Number(row.total) }));
    const pick = (kinds: ClubContactKind[]) =>
      statsFromDaily(
        contacts.filter((row) => kinds.includes(row.kind as ClubContactKind)).map(({ day, total }) => ({ day, total })),
        today,
      );
    const reach = pick(["website", "email"]);
    const stats: TrainerContactStats = {
      phone: pick(["phone"]),
      instagram: pick(["instagram"]),
      telegram: pick(["telegram"]),
      threads: reach,
      message: pick(["message"]),
    };
    const views = viewRows.map((row) => ({ day: row.day, total: Number(row.total) }));
    const shows = impressionRows.map((row) => ({ day: row.day, total: Number(row.total) }));
    const clicks = clickDays(contacts);
    const bookings = bookingRows.map((row) => ({ day: row.day, total: row.total }));
    return {
      visits: statsFromDaily(views, today),
      visitSources: sourcesFor(sourceRows.map((row) => ({ day: row.day, source: row.source, total: Number(row.total) })), today),
      favorites: favoriteStats(saveRows.map((row) => row.createdAt.getTime()), today),
      impressions: statsFromDaily(shows, today),
      contacts: stats,
      likes: favoriteStats(likeRows.map((row) => row.createdAt.getTime()), today),
      series: chartSeries(earliest, today, views, shows, contacts),
      clicks: statsFromDaily(clicks, today),
      bookings: statsFromDaily(bookings, today),
    };
  } catch (error) {
    logCaught("catalog", "catalog.view", error, { actorUserId, target: slug });
    return blankClubPulse();
  }
}

export async function readClubPulse(
  user: { id: string; roles: readonly UserRole[] },
  slug: string,
): Promise<ClubCabinetPulse> {
    const [club] = await getDb()
      .select({
        id: catalogProfiles.id,
        slug: catalogProfiles.slug,
        role: clubMemberships.role,
      })
      .from(catalogProfiles)
      .leftJoin(
        clubMemberships,
        and(
          eq(clubMemberships.profileId, catalogProfiles.id),
          eq(clubMemberships.userId, user.id),
          eq(clubMemberships.status, "active"),
        ),
      )
      .where(and(eq(catalogProfiles.slug, slug), eq(catalogProfiles.kind, "club_branch")))
      .limit(1);
    if (!club) throw new AuthError("Клуб не найден.", "VALIDATION");
    if (!club.role && !isStaff(user.roles)) {
      throw new AuthError("Статистику клуба видит его команда.", "FORBIDDEN");
    }
    return loadClubPulse(club.id, club.slug, user.id);
}

function weekOf(rows: Array<{ day: string; total: number }>, today: string) {
  return statsFromDaily(rows, today).week.current;
}

/** Week totals for the club list: shows, visits, clicks, and bookings. */
export async function listOwnClubTableStats(userId: string): Promise<ClubTableStats[]> {
  const db = getDb();
  const clubs = await db
    .select({ id: catalogProfiles.id, slug: catalogProfiles.slug })
    .from(clubMemberships)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubMemberships.profileId))
    .where(and(eq(clubMemberships.userId, userId), eq(clubMemberships.status, "active")));
  if (clubs.length === 0) return [];
  const ids = clubs.map((club) => club.id);
  const today = minskToday();
  const weekStart = periodSpans(today).week.current.start;
  const empty = clubs.map((club) => ({ slug: club.slug, shows: 0, visits: 0, clicks: 0, bookings: 0 }));
  if (!(await ensureClubPulseTables())) return empty;
  try {
    const [impressionRows, viewRows, clickRows, bookingRows] = await Promise.all([
      db.select({ profileId: clubCardImpressions.profileId, day: clubCardImpressions.day, total: count() })
        .from(clubCardImpressions)
        .where(and(inArray(clubCardImpressions.profileId, ids), gte(clubCardImpressions.day, weekStart)))
        .groupBy(clubCardImpressions.profileId, clubCardImpressions.day),
      db.select({ profileId: clubProfileViews.profileId, day: clubProfileViews.day, total: count() })
        .from(clubProfileViews)
        .where(and(inArray(clubProfileViews.profileId, ids), gte(clubProfileViews.day, weekStart)))
        .groupBy(clubProfileViews.profileId, clubProfileViews.day),
      db.select({ profileId: clubContactClicks.profileId, day: clubContactClicks.day, total: count() })
        .from(clubContactClicks)
        .where(and(inArray(clubContactClicks.profileId, ids), gte(clubContactClicks.day, weekStart)))
        .groupBy(clubContactClicks.profileId, clubContactClicks.day),
      bookingDays(ids, weekStart).catch((error) => {
        logCaught("catalog", "catalog.view", error, { actorUserId: userId });
        return [];
      }),
    ]);
    const byId = new Map(clubs.map((club) => [club.id, { shows: [] as Array<{ day: string; total: number }>, visits: [] as Array<{ day: string; total: number }>, clicks: [] as Array<{ day: string; total: number }>, bookings: [] as Array<{ day: string; total: number }> }]));
    for (const row of impressionRows) byId.get(row.profileId)?.shows.push({ day: row.day, total: Number(row.total) });
    for (const row of viewRows) byId.get(row.profileId)?.visits.push({ day: row.day, total: Number(row.total) });
    for (const row of clickRows) byId.get(row.profileId)?.clicks.push({ day: row.day, total: Number(row.total) });
    for (const row of bookingRows) byId.get(row.profileId)?.bookings.push({ day: row.day, total: row.total });
    return clubs.map((club) => {
      const rows = byId.get(club.id);
      return {
        slug: club.slug,
        shows: weekOf(rows?.shows ?? [], today),
        visits: weekOf(rows?.visits ?? [], today),
        clicks: weekOf(rows?.clicks ?? [], today),
        bookings: weekOf(rows?.bookings ?? [], today),
      };
    });
  } catch (error) {
    logCaught("catalog", "catalog.view", error, { actorUserId: userId });
    return empty;
  }
}
