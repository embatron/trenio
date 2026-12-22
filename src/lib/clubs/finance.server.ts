import { and, desc, eq, inArray } from "drizzle-orm";

import { getDb } from "@/db";
import { catalogProfiles, clubBranches, clubMemberships, users } from "@/db/schema";
import { displayAccountLogin } from "@/lib/auth/login-name";
import { clubAccountUntilByProfileIds, ensureClubAccountPlan } from "./account-plan.server";
import type { ClubFinanceAccount } from "./finance-view";

export type { ClubFinanceAccount, ClubFinanceClub } from "./finance-view";

function accountName(firstName: string, lastName: string | null) {
  return [firstName, lastName].map((part) => part?.trim()).filter(Boolean).join(" ") || "Аккаунт клуба";
}

/** One row per club owner. Clubs with no owner stay on the free plan and have no date to write. */
export async function listClubFinanceAccounts(profileIds?: string[]): Promise<ClubFinanceAccount[]> {
  await ensureClubAccountPlan();
  if (profileIds && profileIds.length === 0) return [];
  const clubRows = await getDb()
    .select({
      profileId: clubBranches.profileId,
      slug: catalogProfiles.slug,
      name: clubBranches.name,
      city: catalogProfiles.city,
      address: clubBranches.address,
    })
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(profileIds ? inArray(clubBranches.profileId, profileIds) : undefined)
    .orderBy(desc(catalogProfiles.createdAt));
  const ids = clubRows.map((row) => row.profileId);
  const owners = ids.length
    ? await getDb()
        .select({
          profileId: clubMemberships.profileId,
          userId: users.id,
          email: users.email,
          phone: users.phone,
          firstName: users.firstName,
          lastName: users.lastName,
        })
        .from(clubMemberships)
        .innerJoin(users, eq(users.id, clubMemberships.userId))
        .where(
          and(
            inArray(clubMemberships.profileId, ids),
            eq(clubMemberships.role, "owner"),
            eq(clubMemberships.status, "active"),
          ),
        )
    : [];
  const ownerByClub = new Map<string, (typeof owners)[number]>();
  for (const owner of owners) {
    if (!ownerByClub.has(owner.profileId)) ownerByClub.set(owner.profileId, owner);
  }
  const untilByClub = await clubAccountUntilByProfileIds(ids);
  const accounts = new Map<string, ClubFinanceAccount>();
  for (const club of clubRows) {
    const owner = ownerByClub.get(club.profileId);
    const key = owner?.userId ?? `unowned:${club.profileId}`;
    const current = accounts.get(key) ?? {
      userId: owner?.userId ?? null,
      login: owner ? displayAccountLogin(owner.email, owner.phone) : "Владелец не указан",
      name: owner ? accountName(owner.firstName, owner.lastName) : club.name,
      promotionUntil: owner ? (untilByClub.get(club.profileId) ?? null) : null,
      clubs: [],
    };
    current.clubs.push({
      slug: club.slug,
      name: club.name,
      city: club.city,
      address: club.address,
    });
    accounts.set(key, current);
  }
  return [...accounts.values()];
}
