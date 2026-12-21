import { and, count, desc, eq, gte, inArray, notInArray, sql } from "drizzle-orm";

import { getSessionUserFromToken } from "@/auth/service";
import { readSessionToken } from "@/auth/session";
import { getDb } from "@/db";
import {
  catalogProfiles,
  clubAccountLikes,
  clubCardImpressions,
  clubContactClicks,
  clubMemberships,
  clubProfileViews,
  userFavorites,
} from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { canPlaceAccountLike } from "@/lib/catalog/account-like-rules";
import type { ClubContactKind } from "@/lib/clubs/pulse";
import { contactClickIsRepeat } from "@/lib/catalog/trainer-contact-clicks";
import {
  addDays,
  favoriteStats,
  minskToday,
  periodSpans,
  statsFromDaily,
} from "@/lib/catalog/trainer-periods";
import { visitorId } from "@/lib/catalog/trainer-visitor";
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
      throw new AuthError("Лайкос доступен зарегистрированным пользователям и тренерам.", "FORBIDDEN");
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

/** Visits, shows, saves, likes, and contact clicks for one club. Members and staff are already left out of the rows. */
export async function loadClubPulse(profileId: string, slug: string, actorUserId: string): Promise<TrainerCabinetPulse> {
  if (!(await ensureClubPulseTables())) return blankTrainerPulse();
  const members = await memberIds(profileId);
  const today = minskToday();
  const earliest = periodSpans(today).month.previous.start;
  const db = getDb();
  const memberView = members.length > 0 ? [notInArray(userFavorites.userId, members)] : [];
  const memberLike = members.length > 0 ? [notInArray(clubAccountLikes.actorUserId, members)] : [];
  try {
    const [viewRows, sourceRows, saveRows, impressionRows, contactRows, likeRows] = await Promise.all([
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
    return {
      visits: statsFromDaily(views, today),
      visitSources: sourcesFor(sourceRows.map((row) => ({ day: row.day, source: row.source, total: Number(row.total) })), today),
      favorites: favoriteStats(saveRows.map((row) => row.createdAt.getTime()), today),
      impressions: statsFromDaily(shows, today),
      contacts: stats,
      likes: favoriteStats(likeRows.map((row) => row.createdAt.getTime()), today),
      series: chartSeries(earliest, today, views, shows, contacts),
    };
  } catch (error) {
    logCaught("catalog", "catalog.view", error, { actorUserId, target: slug });
    return blankTrainerPulse();
  }
}

export async function readClubPulse(
  user: { id: string; roles: readonly UserRole[] },
  slug: string,
): Promise<TrainerCabinetPulse> {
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
