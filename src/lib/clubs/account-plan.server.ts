import { and, eq, inArray, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { clubMemberships, users } from "@/db/schema";
import { clubPlanOf, type ClubPlan } from "./plan";

let accountPlanReady = false;

/** The paid date lives on the club owner account. One date covers every club of that account. */
export async function ensureClubAccountPlan() {
  if (accountPlanReady) return;
  const db = getDb();
  await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS club_promotion_until date`);
  await db.execute(sql`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'club_branches'
          AND column_name = 'promotion_until'
      ) THEN
        UPDATE users AS account
        SET club_promotion_until = src.max_until
        FROM (
          SELECT membership.user_id, MAX(branch.promotion_until) AS max_until
          FROM club_memberships AS membership
          INNER JOIN club_branches AS branch ON branch.profile_id = membership.profile_id
          WHERE membership.role = 'owner'
            AND membership.status = 'active'
            AND branch.promotion_until IS NOT NULL
          GROUP BY membership.user_id
        ) AS src
        WHERE account.id = src.user_id
          AND account.club_promotion_until IS NULL;
      END IF;
    END $$;
  `);
  accountPlanReady = true;
}

export async function clubAccountUntilByProfileIds(profileIds: string[]) {
  await ensureClubAccountPlan();
  const ids = [...new Set(profileIds.filter(Boolean))];
  const untilById = new Map<string, string | null>();
  if (ids.length === 0) return untilById;
  const rows = await getDb()
    .select({
      profileId: clubMemberships.profileId,
      until: users.clubPromotionUntil,
    })
    .from(clubMemberships)
    .innerJoin(users, eq(users.id, clubMemberships.userId))
    .where(
      and(
        inArray(clubMemberships.profileId, ids),
        eq(clubMemberships.role, "owner"),
        eq(clubMemberships.status, "active"),
      ),
    );
  for (const row of rows) untilById.set(row.profileId, row.until ?? null);
  return untilById;
}

export async function withAccountPlan<T extends { id: string; promotionUntil: string | null; plan: ClubPlan }>(
  clubs: T[],
): Promise<T[]> {
  const untilById = await clubAccountUntilByProfileIds(clubs.map((club) => club.id));
  return clubs.map((club) => {
    const until = untilById.get(club.id) ?? null;
    return { ...club, promotionUntil: until, plan: clubPlanOf(until) };
  });
}

export async function clubOwnerUserId(profileId: string): Promise<string | null> {
  const [row] = await getDb()
    .select({ userId: clubMemberships.userId })
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.profileId, profileId),
        eq(clubMemberships.role, "owner"),
        eq(clubMemberships.status, "active"),
      ),
    )
    .limit(1);
  return row?.userId ?? null;
}

export async function ownedClubProfileIds(userId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ profileId: clubMemberships.profileId })
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.userId, userId),
        eq(clubMemberships.role, "owner"),
        eq(clubMemberships.status, "active"),
      ),
    );
  return rows.map((row) => row.profileId);
}
