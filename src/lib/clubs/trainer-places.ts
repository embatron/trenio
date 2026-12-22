import { and, asc, eq, inArray } from "drizzle-orm";

import { getDb } from "@/db";
import { catalogProfiles, clubBranches, trainerBranchLinks, trainerProfiles } from "@/db/schema";
import { mirrorTrainingPlace } from "@/lib/geo/resolve";
import { MAX_TRAINING_PLACES, placesFromProfile, type TrainerPlace } from "@/lib/geo/schemas";
import { clubSlugBase } from "./model";

function citySlug(city: string) {
  return clubSlugBase(city, "gorod").replace(/-gorod$/, "") || "minsk";
}

export type ClubTrainerPlaceSet = {
  city: string;
  district: string;
  places: TrainerPlace[];
};

function hallPlaces(row: {
  places?: unknown;
  city: string;
  district: string;
  address: string;
  addressLat: number | null;
  addressLng: number | null;
  geocodeStatus: string | null;
}): TrainerPlace[] {
  return placesFromProfile({
    trainingPlaces: row.places,
    address: row.address,
    addressLat: row.addressLat,
    addressLng: row.addressLng,
    geocodeStatus: row.geocodeStatus,
  })
    .map((place) => ({
      ...place,
      city: place.city || row.city,
      district: place.district || row.district,
    }))
    .slice(0, 1);
}

/** Addresses of the halls this club-created trainer already stands on. At most three. */
export async function placesFromHallIds(hallIds: string[]): Promise<ClubTrainerPlaceSet> {
  if (hallIds.length === 0) return { city: "", district: "", places: [] };
  const rows = await getDb()
    .select({
      profileId: clubBranches.profileId,
      city: catalogProfiles.city,
      district: clubBranches.district,
      address: clubBranches.address,
      addressLat: clubBranches.addressLat,
      addressLng: clubBranches.addressLng,
      geocodeStatus: clubBranches.geocodeStatus,
      places: clubBranches.places,
    })
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(inArray(clubBranches.profileId, hallIds))
    .orderBy(asc(clubBranches.name));
  const byId = new Map(rows.map((row) => [row.profileId, row]));
  const ordered = hallIds.flatMap((id) => {
    const row = byId.get(id);
    return row ? [row] : [];
  });
  const places: TrainerPlace[] = [];
  for (const row of ordered) {
    for (const place of hallPlaces(row)) {
      if (places.length >= MAX_TRAINING_PLACES) break;
      places.push(place);
    }
    if (places.length >= MAX_TRAINING_PLACES) break;
  }
  const first = places[0];
  const city = (first?.city || ordered[0]?.city || "").trim();
  const district = (first?.district || ordered[0]?.district || "").trim();
  return { city, district, places };
}

export async function hallIdsForTrainer(trainerId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ clubBranchId: trainerBranchLinks.clubBranchId })
    .from(trainerBranchLinks)
    .where(and(eq(trainerBranchLinks.trainerProfileId, trainerId), eq(trainerBranchLinks.status, "active")));
  return rows.map((row) => row.clubBranchId);
}

export async function clubTrainerPlaces(trainerId: string): Promise<ClubTrainerPlaceSet> {
  return placesFromHallIds(await hallIdsForTrainer(trainerId));
}

export async function clubTrainerPlacesForSlug(slug: string): Promise<ClubTrainerPlaceSet | null> {
  const [row] = await getDb()
    .select({ id: trainerProfiles.id, createdSource: trainerProfiles.createdSource })
    .from(trainerProfiles)
    .where(eq(trainerProfiles.slug, slug))
    .limit(1);
  if (!row || row.createdSource !== "branch_created") return null;
  return clubTrainerPlaces(row.id);
}

export async function writeClubTrainerPlaces(trainerId: string) {
  const next = await clubTrainerPlaces(trainerId);
  const mirror = mirrorTrainingPlace(next.places);
  const city = next.city;
  await getDb()
    .update(trainerProfiles)
    .set({
      city,
      citySlug: city ? citySlug(city) : "",
      district: next.district,
      trainingPlaces: next.places,
      address: mirror.address,
      addressLat: mirror.addressLat,
      addressLng: mirror.addressLng,
      geocodeStatus: mirror.geocodeStatus,
      updatedAt: new Date(),
    })
    .where(and(eq(trainerProfiles.id, trainerId), eq(trainerProfiles.createdSource, "branch_created")));
}

/** After a hall address changes, refresh every club-created trainer who stands there. */
export async function syncClubCreatedTrainersForHall(clubBranchId: string) {
  const rows = await getDb()
    .select({ id: trainerProfiles.id })
    .from(trainerBranchLinks)
    .innerJoin(trainerProfiles, eq(trainerProfiles.id, trainerBranchLinks.trainerProfileId))
    .where(
      and(
        eq(trainerBranchLinks.clubBranchId, clubBranchId),
        eq(trainerBranchLinks.status, "active"),
        eq(trainerProfiles.createdSource, "branch_created"),
      ),
    );
  for (const row of rows) await writeClubTrainerPlaces(row.id);
}
