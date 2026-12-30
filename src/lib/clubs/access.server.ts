import { and, eq } from "drizzle-orm";

import { getDb } from "@/db";
import { clubMemberships, users } from "@/db/schema";
import { visibleAccountEmail } from "@/lib/auth/pending-email";

/** Owner mailbox and phone of one club. Empty when that club has no owner. */
export async function clubOwnerContacts(profileId: string) {
  const [row] = await getDb()
    .select({
      userId: clubMemberships.userId,
      email: users.email,
      phone: users.phone,
    })
    .from(clubMemberships)
    .innerJoin(users, eq(users.id, clubMemberships.userId))
    .where(
      and(
        eq(clubMemberships.profileId, profileId),
        eq(clubMemberships.role, "owner"),
        eq(clubMemberships.status, "active"),
      ),
    )
    .limit(1);
  return {
    userId: row?.userId ?? "",
    email: visibleAccountEmail(row?.email),
    phone: row?.phone?.trim() ?? "",
  };
}

/** True when this account owns at least one club. */
export async function accountOwnsClub(userId: string) {
  const [row] = await getDb()
    .select({ id: clubMemberships.id })
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.userId, userId),
        eq(clubMemberships.role, "owner"),
        eq(clubMemberships.status, "active"),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** True when this account only administers someone else's club. */
export async function accountIsClubAdminOnly(userId: string) {
  if (await accountOwnsClub(userId)) return false;
  const [row] = await getDb()
    .select({ id: clubMemberships.id })
    .from(clubMemberships)
    .where(and(eq(clubMemberships.userId, userId), eq(clubMemberships.status, "active")))
    .limit(1);
  return Boolean(row);
}
