import { and, eq, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { trainerBranchLinks } from "@/db/schema";

export async function nextClubTrainerSort(clubBranchId: string): Promise<number> {
  const [row] = await getDb()
    .select({
      max: sql<number>`coalesce(max(${trainerBranchLinks.sortOrder}), 0)`,
    })
    .from(trainerBranchLinks)
    .where(eq(trainerBranchLinks.clubBranchId, clubBranchId));
  return Number(row?.max ?? 0) + 1;
}

export async function assignClubTrainerSort(clubBranchId: string, trainerProfileId: string) {
  const [row] = await getDb()
    .select({ id: trainerBranchLinks.id, sortOrder: trainerBranchLinks.sortOrder })
    .from(trainerBranchLinks)
    .where(
      and(
        eq(trainerBranchLinks.clubBranchId, clubBranchId),
        eq(trainerBranchLinks.trainerProfileId, trainerProfileId),
      ),
    )
    .limit(1);
  if (!row || row.sortOrder > 0) return;
  await getDb()
    .update(trainerBranchLinks)
    .set({ sortOrder: await nextClubTrainerSort(clubBranchId), updatedAt: new Date() })
    .where(eq(trainerBranchLinks.id, row.id));
}

export function sameTrainerSlugs(left: string[], right: string[]) {
  if (left.length !== right.length) return false;
  const seen = new Set(left);
  return right.every((slug) => seen.has(slug)) && seen.size === left.length;
}
