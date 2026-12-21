import { desc, eq } from "drizzle-orm";
import { createServerFn } from "@tanstack/react-start";

import { requireAuthMiddleware } from "@/auth/middleware";
import { getDb } from "@/db";
import { catalogProfiles, clubBranches } from "@/db/schema";
import { assertStaff } from "@/lib/admin/access";

/** Every club's paid date. The books page is the account, not one club. */
export const getAdminFinanceFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    assertStaff(context.user.roles);
    const clubs = await getDb()
      .select({
        slug: catalogProfiles.slug,
        name: clubBranches.name,
        city: catalogProfiles.city,
        address: clubBranches.address,
        promotionUntil: clubBranches.promotionUntil,
      })
      .from(clubBranches)
      .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
      .orderBy(desc(catalogProfiles.createdAt));
    return { clubs };
  });
