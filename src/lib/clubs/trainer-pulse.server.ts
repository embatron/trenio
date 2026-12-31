import { and, count, eq, gte, inArray } from "drizzle-orm";

import { getDb } from "@/db";
import {
  conversations,
  messages,
  sessionRequests,
  trainerCardImpressions,
  trainerContactClicks,
  trainerProfileViews,
} from "@/db/schema";
import { ensureTrainerContactClickTable } from "@/lib/catalog/trainer-contact-clicks";
import { ensureTrainerImpressionTable } from "@/lib/catalog/trainer-impression-store";
import {
  emptyViewStats,
  minskToday,
  periodSpans,
  statsFromDaily,
} from "@/lib/catalog/trainer-periods";
import { blankTrainerPulse, loadProfilePulse } from "@/lib/catalog/trainer-views.server";
import type { ClubCabinetPulse, ClubTableStats } from "@/lib/clubs/pulse";
import { logCaught } from "@/lib/log/logger";

type TrainerRef = { id: string; slug: string; ownerUserId: string | null };

function minskDayOf(value: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Minsk",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

function blankClubTrainerPulse(): ClubCabinetPulse {
  return { ...blankTrainerPulse(), bookings: emptyViewStats, clicks: emptyViewStats };
}

function addDay(rows: Array<{ day: string; total: number }> | undefined, day: string, total: number) {
  if (!rows) return;
  const current = rows.find((row) => row.day === day);
  if (current) current.total += total;
  else rows.push({ day, total });
}

async function trainerBookingDays(profileIds: string[], earliest: string) {
  if (profileIds.length === 0) return [] as Array<{ profileId: string; day: string; total: number }>;
  const from = new Date(`${earliest}T00:00:00+03:00`);
  const db = getDb();
  const [ownRows, aboutRows] = await Promise.all([
    db
      .select({
        profileId: conversations.trainerProfileId,
        createdAt: sessionRequests.createdAt,
      })
      .from(sessionRequests)
      .innerJoin(conversations, eq(conversations.id, sessionRequests.conversationId))
      .where(and(inArray(conversations.trainerProfileId, profileIds), gte(sessionRequests.createdAt, from))),
    db
      .select({
        profileId: messages.aboutTrainerId,
        createdAt: sessionRequests.createdAt,
      })
      .from(sessionRequests)
      .innerJoin(messages, eq(messages.id, sessionRequests.messageId))
      .where(and(inArray(messages.aboutTrainerId, profileIds), gte(sessionRequests.createdAt, from))),
  ]);
  const totals = new Map<string, number>();
  for (const row of [...ownRows, ...aboutRows]) {
    if (!row.profileId) continue;
    const key = `${row.profileId}:${minskDayOf(row.createdAt)}`;
    totals.set(key, (totals.get(key) ?? 0) + 1);
  }
  return [...totals.entries()].map(([key, total]) => {
    const split = key.lastIndexOf(":");
    return { profileId: key.slice(0, split), day: key.slice(split + 1), total };
  });
}

function weekOf(rows: Array<{ day: string; total: number }>, today: string) {
  return statsFromDaily(rows, today).week.current;
}

/** Visits, shows, contact clicks, and bookings for one trainer the club may read. */
export async function loadClubTrainerPulse(profile: TrainerRef, actorUserId: string): Promise<ClubCabinetPulse> {
  const today = minskToday();
  const earliest = periodSpans(today).month.previous.start;
  try {
    const [pulse, clickRows, bookingRows] = await Promise.all([
      loadProfilePulse(profile, actorUserId),
      ensureTrainerContactClickTable().then((ready) =>
        ready
          ? getDb()
              .select({ day: trainerContactClicks.day, total: count() })
              .from(trainerContactClicks)
              .where(and(eq(trainerContactClicks.profileId, profile.id), gte(trainerContactClicks.day, earliest)))
              .groupBy(trainerContactClicks.day)
          : [],
      ),
      trainerBookingDays([profile.id], earliest).catch((error) => {
        logCaught("catalog", "catalog.view", error, { actorUserId, target: profile.slug });
        return [];
      }),
    ]);
    return {
      ...pulse,
      clicks: statsFromDaily(clickRows.map((row) => ({ day: row.day, total: Number(row.total) })), today),
      bookings: statsFromDaily(bookingRows.map((row) => ({ day: row.day, total: row.total })), today),
    };
  } catch (error) {
    logCaught("catalog", "catalog.view", error, { actorUserId, target: profile.slug });
    return blankClubTrainerPulse();
  }
}

/** Week totals for the club trainer list: shows, visits, clicks, and bookings. */
export async function listClubTrainerTableStats(
  trainers: Array<{ id: string; slug: string }>,
  actorUserId: string,
): Promise<ClubTableStats[]> {
  if (trainers.length === 0) return [];
  const ids = trainers.map((trainer) => trainer.id);
  const today = minskToday();
  const weekStart = periodSpans(today).week.current.start;
  const empty = trainers.map((trainer) => ({ slug: trainer.slug, shows: 0, visits: 0, clicks: 0, bookings: 0 }));
  const impressionsReady = await ensureTrainerImpressionTable();
  const clicksReady = await ensureTrainerContactClickTable();
  try {
    const db = getDb();
    const [impressionRows, viewRows, clickRows, bookingRows] = await Promise.all([
      impressionsReady
        ? db
            .select({
              profileId: trainerCardImpressions.profileId,
              day: trainerCardImpressions.day,
              total: count(),
            })
            .from(trainerCardImpressions)
            .where(and(inArray(trainerCardImpressions.profileId, ids), gte(trainerCardImpressions.day, weekStart)))
            .groupBy(trainerCardImpressions.profileId, trainerCardImpressions.day)
        : Promise.resolve([]),
      db
        .select({
          profileId: trainerProfileViews.profileId,
          day: trainerProfileViews.day,
          total: count(),
        })
        .from(trainerProfileViews)
        .where(and(inArray(trainerProfileViews.profileId, ids), gte(trainerProfileViews.day, weekStart)))
        .groupBy(trainerProfileViews.profileId, trainerProfileViews.day),
      clicksReady
        ? db
            .select({
              profileId: trainerContactClicks.profileId,
              day: trainerContactClicks.day,
              total: count(),
            })
            .from(trainerContactClicks)
            .where(and(inArray(trainerContactClicks.profileId, ids), gte(trainerContactClicks.day, weekStart)))
            .groupBy(trainerContactClicks.profileId, trainerContactClicks.day)
        : Promise.resolve([]),
      trainerBookingDays(ids, weekStart).catch((error) => {
        logCaught("catalog", "catalog.view", error, { actorUserId });
        return [];
      }),
    ]);
    const byId = new Map(
      trainers.map((trainer) => [
        trainer.id,
        {
          shows: [] as Array<{ day: string; total: number }>,
          visits: [] as Array<{ day: string; total: number }>,
          clicks: [] as Array<{ day: string; total: number }>,
          bookings: [] as Array<{ day: string; total: number }>,
        },
      ]),
    );
    for (const row of impressionRows) addDay(byId.get(row.profileId)?.shows, row.day, Number(row.total));
    for (const row of viewRows) addDay(byId.get(row.profileId)?.visits, row.day, Number(row.total));
    for (const row of clickRows) addDay(byId.get(row.profileId)?.clicks, row.day, Number(row.total));
    for (const row of bookingRows) addDay(byId.get(row.profileId)?.bookings, row.day, row.total);
    return trainers.map((trainer) => {
      const rows = byId.get(trainer.id);
      return {
        slug: trainer.slug,
        shows: weekOf(rows?.shows ?? [], today),
        visits: weekOf(rows?.visits ?? [], today),
        clicks: weekOf(rows?.clicks ?? [], today),
        bookings: weekOf(rows?.bookings ?? [], today),
      };
    });
  } catch (error) {
    logCaught("catalog", "catalog.view", error, { actorUserId });
    return empty;
  }
}
