import { and, asc, eq, inArray } from "drizzle-orm";

import { getDb } from "@/db";
import {
  catalogProfiles,
  clubAccountTrainers,
  clubBranches,
  clubMemberships,
  trainerBranchLinks,
  trainerProfiles,
} from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { clubOwnerUserId } from "./account-plan.server";
import { writeClubTrainerPlaces } from "./trainer-places";
import { nextClubTrainerSort } from "./trainer-sort.server";

export type AccountBindStatus = "pending" | "active" | "archived" | "rejected";
export type AccountBindSource = "trainer_added" | "branch_added" | "admin_added";

export async function ownerIdOfHall(clubBranchId: string): Promise<string | null> {
  return clubOwnerUserId(clubBranchId);
}

export async function accountBindOf(ownerUserId: string, trainerId: string) {
  const [row] = await getDb()
    .select()
    .from(clubAccountTrainers)
    .where(
      and(
        eq(clubAccountTrainers.ownerUserId, ownerUserId),
        eq(clubAccountTrainers.trainerProfileId, trainerId),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function accountBindBusy(ownerUserId: string, trainerId: string) {
  const row = await accountBindOf(ownerUserId, trainerId);
  return row?.status === "pending" || row?.status === "active";
}

export async function accountBindActive(ownerUserId: string, trainerId: string) {
  const row = await accountBindOf(ownerUserId, trainerId);
  return row?.status === "active";
}

export async function writeAccountBind(input: {
  ownerUserId: string;
  trainerId: string;
  status: AccountBindStatus;
  source: AccountBindSource;
}) {
  const existing = await accountBindOf(input.ownerUserId, input.trainerId);
  if (existing) {
    await getDb()
      .update(clubAccountTrainers)
      .set({ status: input.status, source: input.source, updatedAt: new Date() })
      .where(eq(clubAccountTrainers.id, existing.id));
    return;
  }
  await getDb().insert(clubAccountTrainers).values({
    ownerUserId: input.ownerUserId,
    trainerProfileId: input.trainerId,
    status: input.status,
    source: input.source,
  });
}

export async function ownerHallIds(ownerUserId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ profileId: clubMemberships.profileId })
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.userId, ownerUserId),
        eq(clubMemberships.role, "owner"),
        eq(clubMemberships.status, "active"),
      ),
    );
  return rows.map((row) => row.profileId);
}

export async function firstOwnerHall(ownerUserId: string) {
  const [row] = await getDb()
    .select({
      profileId: clubBranches.profileId,
      slug: catalogProfiles.slug,
      name: clubBranches.name,
    })
    .from(clubMemberships)
    .innerJoin(clubBranches, eq(clubBranches.profileId, clubMemberships.profileId))
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(
      and(
        eq(clubMemberships.userId, ownerUserId),
        eq(clubMemberships.role, "owner"),
        eq(clubMemberships.status, "active"),
      ),
    )
    .orderBy(asc(clubBranches.createdAt), asc(catalogProfiles.slug))
    .limit(1);
  return row ?? null;
}

export async function pinTrainerToHall(input: {
  trainerId: string;
  clubBranchId: string;
  source: AccountBindSource;
}) {
  const [existing] = await getDb()
    .select({ id: trainerBranchLinks.id, status: trainerBranchLinks.status })
    .from(trainerBranchLinks)
    .where(
      and(
        eq(trainerBranchLinks.trainerProfileId, input.trainerId),
        eq(trainerBranchLinks.clubBranchId, input.clubBranchId),
      ),
    )
    .limit(1);
  if (existing?.status === "active") return;
  if (existing) {
    await getDb()
      .update(trainerBranchLinks)
      .set({
        status: "active",
        source: input.source,
        sortOrder: await nextClubTrainerSort(input.clubBranchId),
        updatedAt: new Date(),
      })
      .where(eq(trainerBranchLinks.id, existing.id));
  } else {
    await getDb().insert(trainerBranchLinks).values({
      trainerProfileId: input.trainerId,
      clubBranchId: input.clubBranchId,
      status: "active",
      source: input.source,
      sortOrder: await nextClubTrainerSort(input.clubBranchId),
    });
  }
  const [trainer] = await getDb()
    .select({ createdSource: trainerProfiles.createdSource })
    .from(trainerProfiles)
    .where(eq(trainerProfiles.id, input.trainerId))
    .limit(1);
  if (trainer?.createdSource === "branch_created") await writeClubTrainerPlaces(input.trainerId);
}

export async function unpinTrainerFromHall(trainerId: string, clubBranchId: string) {
  await getDb()
    .update(trainerBranchLinks)
    .set({ status: "archived", updatedAt: new Date() })
    .where(
      and(
        eq(trainerBranchLinks.trainerProfileId, trainerId),
        eq(trainerBranchLinks.clubBranchId, clubBranchId),
        inArray(trainerBranchLinks.status, ["active", "inactive"]),
      ),
    );
  const [trainer] = await getDb()
    .select({ createdSource: trainerProfiles.createdSource })
    .from(trainerProfiles)
    .where(eq(trainerProfiles.id, trainerId))
    .limit(1);
  if (trainer?.createdSource === "branch_created") await writeClubTrainerPlaces(trainerId);
}

/** SM hall activity. The trainer page status stays as the trainer set it. */
export async function setHallPinActivity(input: {
  trainerId: string;
  clubBranchId: string;
  active: boolean;
}) {
  const next = input.active ? "active" : "inactive";
  const updated = await getDb()
    .update(trainerBranchLinks)
    .set({ status: next, updatedAt: new Date() })
    .where(
      and(
        eq(trainerBranchLinks.trainerProfileId, input.trainerId),
        eq(trainerBranchLinks.clubBranchId, input.clubBranchId),
        inArray(trainerBranchLinks.status, ["active", "inactive"]),
      ),
    )
    .returning({ id: trainerBranchLinks.id });
  if (updated.length === 0) {
    throw new AuthError("Этот тренер не указан на странице клуба.", "VALIDATION");
  }
}

export async function archiveHallPins(trainerId: string, hallIds: string[]) {
  if (hallIds.length === 0) return;
  await getDb()
    .update(trainerBranchLinks)
    .set({ status: "archived", updatedAt: new Date() })
    .where(
      and(
        eq(trainerBranchLinks.trainerProfileId, trainerId),
        inArray(trainerBranchLinks.clubBranchId, hallIds),
        inArray(trainerBranchLinks.status, ["active", "inactive"]),
      ),
    );
}

export async function assertMayPin(input: {
  ownerUserId: string;
  trainer: { id: string; createdSource: string; ownerUserId: string | null };
}) {
  if (input.trainer.createdSource === "branch_created") {
    if (input.trainer.ownerUserId !== input.ownerUserId) {
      throw new AuthError("Этот тренер не относится к вашему клубу.", "VALIDATION");
    }
    return;
  }
  if (!(await accountBindActive(input.ownerUserId, input.trainer.id))) {
    throw new AuthError("Сначала привяжите тренера к аккаунту клуба.", "VALIDATION");
  }
}
