import { createServerFn } from "@tanstack/react-start";
import { and, eq } from "drizzle-orm";

import { getDb } from "@/db";
import { trainerProfiles } from "@/db/schema";
import { listedInGeneralCatalog } from "@/lib/catalog/club-trainer-listing";
import { listedTrainer } from "@/lib/catalog/unlisted-trainer";

export type HomeStats = {
  trainers: number;
  sports: number;
  cities: number;
  /** Mean years of experience. Empty profiles (0) are not in the average. */
  experience: number | null;
};

export const getHomeStatsFn = createServerFn({ method: "GET" }).handler(async (): Promise<HomeStats> => {
  const db = getDb();
  const profiles = await db
    .select({
      city: trainerProfiles.city,
      sports: trainerProfiles.sports,
      experienceYears: trainerProfiles.experienceYears,
    })
    .from(trainerProfiles)
    .where(and(eq(trainerProfiles.status, "published"), listedTrainer(trainerProfiles.slug), listedInGeneralCatalog()));

  const sports = new Set<string>();
  const cities = new Set<string>();
  const years: number[] = [];
  for (const profile of profiles) {
    const city = profile.city.trim().toLowerCase();
    if (city) cities.add(city);
    for (const sport of profile.sports) {
      const key = (sport.slug || sport.label).trim().toLowerCase();
      if (key) sports.add(key);
    }
    if (profile.experienceYears >= 1) years.push(profile.experienceYears);
  }

  const experience = years.length
    ? Math.round(years.reduce((sum, year) => sum + year, 0) / years.length)
    : null;

  return {
    trainers: profiles.length,
    sports: sports.size,
    cities: cities.size,
    experience,
  };
});
