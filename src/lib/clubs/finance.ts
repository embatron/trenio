import { createServerFn } from "@tanstack/react-start";
import { and, eq } from "drizzle-orm";

import { requireAuthMiddleware } from "@/auth/middleware";
import { getDb } from "@/db";
import { clubMemberships } from "@/db/schema";
import { listClubFinanceAccounts } from "./finance.server";

/** Clubs this account belongs to, grouped by the owner who holds the tariff. */
export const getOwnFinanceFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    const rows = await getDb()
      .select({ profileId: clubMemberships.profileId })
      .from(clubMemberships)
      .where(and(eq(clubMemberships.userId, context.user.id), eq(clubMemberships.status, "active")));
    return { accounts: await listClubFinanceAccounts(rows.map((row) => row.profileId)) };
  });
