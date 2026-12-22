import { and, eq, isNotNull } from "drizzle-orm";

import { getDb } from "@/db";
import {
  catalogProfiles,
  trainerBranchLinks,
  trainerProfiles,
  trainerReviews,
  trainerRevisions,
} from "@/db/schema";
import { logCaught, writeLog } from "@/lib/log/logger";
import { clubTrainerHoldExpired } from "./trainer-hold";

export async function purgeExpiredClubTrainers(now = new Date()): Promise<number> {
  const rows = await getDb()
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      catalogProfileId: trainerProfiles.catalogProfileId,
      deletedAt: trainerProfiles.deletedAt,
    })
    .from(trainerProfiles)
    .where(and(eq(trainerProfiles.createdSource, "branch_created"), isNotNull(trainerProfiles.deletedAt)));
  let purged = 0;
  for (const row of rows) {
    if (!clubTrainerHoldExpired(row.deletedAt, now)) continue;
    try {
      await getDb().transaction(async (tx) => {
        await tx.delete(trainerReviews).where(eq(trainerReviews.trainerSlug, row.slug));
        await tx.delete(trainerRevisions).where(eq(trainerRevisions.profileId, row.id));
        await tx.delete(trainerBranchLinks).where(eq(trainerBranchLinks.trainerProfileId, row.id));
        await tx.delete(trainerProfiles).where(eq(trainerProfiles.id, row.id));
        if (row.catalogProfileId) {
          await tx.delete(catalogProfiles).where(eq(catalogProfiles.id, row.catalogProfileId));
        }
      });
      await writeLog({
        level: "info",
        domain: "form",
        action: "club.trainer",
        outcome: "success",
        message: "Срок хранения удалённой карточки тренера истёк",
        target: row.slug,
      });
      purged += 1;
    } catch (error) {
      logCaught("form", "club.trainer", error, { target: row.slug });
    }
  }
  return purged;
}
