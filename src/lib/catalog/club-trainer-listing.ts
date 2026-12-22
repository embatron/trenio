import { sql } from "drizzle-orm";

import { trainerProfiles } from "@/db/schema";

/**
 * General catalog cards, search lists, recent views, and the sitemap.
 * An independent trainer stays. A club-created trainer stays only while the
 * club owner account is paid through today in Europe/Minsk.
 */
export function listedInGeneralCatalog() {
  return sql`(
    ${trainerProfiles.createdSource} IS DISTINCT FROM 'branch_created'
    OR EXISTS (
      SELECT 1
      FROM trainer_branch_links link
      INNER JOIN club_memberships owner
        ON owner.profile_id = link.club_branch_id
       AND owner.role = 'owner'
       AND owner.status = 'active'
      INNER JOIN users owner_account ON owner_account.id = owner.user_id
      WHERE link.trainer_profile_id = ${trainerProfiles.id}
        AND link.status = 'active'
        AND owner_account.club_promotion_until >= (timezone('Europe/Minsk', now()))::date
    )
  )`;
}

/** Same rule without SQL, for tests and UI that already know the plan. */
export function generalCatalogIncludes(createdSource: string, clubAccountPaid: boolean): boolean {
  if (createdSource !== "branch_created") return true;
  return clubAccountPaid;
}
