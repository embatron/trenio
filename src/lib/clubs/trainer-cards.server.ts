import { and, asc, avg, count, eq, inArray, isNull } from "drizzle-orm";

import { getDb } from "@/db";
import {
  catalogProfiles,
  clubBranches,
  clubMemberships,
  trainerBranchLinks,
  trainerProfiles,
  trainerReviews,
  users,
} from "@/db/schema";
import type { CatalogTrainerCardData } from "@/components/catalog-trainer-card";
import { catalogTrainerFromSources, type CatalogTrainerAccount } from "@/lib/catalog/catalog-trainers";
import { statedTrainerPrice } from "@/lib/catalog/trainer-price";
import { isStaff } from "@/lib/auth/roles";
import { listedTrainer } from "@/lib/catalog/unlisted-trainer";

export async function listClubCatalogTrainers(
  slug: string,
  user: { id: string; roles: Parameters<typeof isStaff>[0] } | null,
): Promise<CatalogTrainerCardData[]> {
  const db = getDb();
  const [club] = await db
    .select({
      profileId: clubBranches.profileId,
      status: catalogProfiles.status,
    })
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(eq(catalogProfiles.slug, slug))
    .limit(1);
  if (!club) return [];
  if (club.status !== "published") {
    if (!user) return [];
    if (!isStaff(user.roles)) {
      const [access] = await db
        .select({ id: clubMemberships.id })
        .from(clubMemberships)
        .where(
          and(
            eq(clubMemberships.profileId, club.profileId),
            eq(clubMemberships.userId, user.id),
            eq(clubMemberships.status, "active"),
          ),
        )
        .limit(1);
      if (!access) return [];
    }
  }
  const links = await db
    .select({ id: trainerProfiles.id })
    .from(trainerBranchLinks)
    .innerJoin(trainerProfiles, eq(trainerProfiles.id, trainerBranchLinks.trainerProfileId))
    .where(
      and(
        eq(trainerBranchLinks.clubBranchId, club.profileId),
        eq(trainerBranchLinks.status, "active"),
        eq(trainerProfiles.status, "published"),
        isNull(trainerProfiles.deletedAt),
        listedTrainer(trainerProfiles.slug),
      ),
    )
    .orderBy(asc(trainerBranchLinks.sortOrder), asc(trainerBranchLinks.createdAt));
  const ids = links.map((row) => row.id);
  const loaded = ids.length
    ? await db
        .select({
          id: trainerProfiles.id,
          slug: trainerProfiles.slug,
          firstName: trainerProfiles.firstName,
          lastName: trainerProfiles.lastName,
          fullName: trainerProfiles.fullName,
          avatarPath: trainerProfiles.avatarPath,
          photos: trainerProfiles.photos,
          bio: trainerProfiles.bio,
          about: trainerProfiles.about,
          sports: trainerProfiles.sports,
          primarySport: trainerProfiles.primarySport,
          audiences: trainerProfiles.audiences,
          formats: trainerProfiles.formats,
          city: trainerProfiles.city,
          citySlug: trainerProfiles.citySlug,
          district: trainerProfiles.district,
          address: trainerProfiles.address,
          trainingPlaces: trainerProfiles.trainingPlaces,
          certificates: trainerProfiles.certificates,
          priceFrom: trainerProfiles.priceFrom,
          experienceYears: trainerProfiles.experienceYears,
          phone: trainerProfiles.phone,
          email: trainerProfiles.email,
          emailVerifiedAt: trainerProfiles.emailVerifiedAt,
          instagramUrl: trainerProfiles.instagramUrl,
          instagramHandle: trainerProfiles.instagramHandle,
          telegram: trainerProfiles.telegram,
          telegramVerifiedAt: trainerProfiles.telegramVerifiedAt,
          ownerUserId: trainerProfiles.ownerUserId,
          verified: trainerProfiles.verified,
          createdSource: trainerProfiles.createdSource,
          accountEmail: users.email,
          accountEmailVerifiedAt: users.emailVerifiedAt,
          accountPhone: users.phone,
          phoneVerifiedAt: users.phoneVerifiedAt,
        })
        .from(trainerProfiles)
        .leftJoin(users, eq(users.id, trainerProfiles.ownerUserId))
        .where(
          and(
            eq(trainerProfiles.status, "published"),
            isNull(trainerProfiles.deletedAt),
            listedTrainer(trainerProfiles.slug),
            inArray(trainerProfiles.id, ids),
          ),
        )
    : [];
  const order = new Map(ids.map((id, index) => [id, index]));
  const trainers = loaded
    .sort((left, right) => (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0))
    .map((row) =>
      catalogTrainerFromSources(row, {
        email: row.accountEmail,
        emailVerifiedAt: row.accountEmailVerifiedAt,
        phone: row.accountPhone,
        phoneVerifiedAt: row.phoneVerifiedAt,
      } satisfies CatalogTrainerAccount),
    );
  if (trainers.length === 0) return [];
  const slugs = trainers.map((trainer) => trainer.slug);
  const reviews = await db
    .select({
      slug: trainerReviews.trainerSlug,
      reviews: count(),
      average: avg(trainerReviews.rating),
    })
    .from(trainerReviews)
    .where(and(eq(trainerReviews.status, "published"), inArray(trainerReviews.trainerSlug, slugs)))
    .groupBy(trainerReviews.trainerSlug);
  const summary = new Map(
    reviews.map((row) => {
      const total = Number(row.reviews);
      const average = Number(row.average);
      return [
        row.slug,
        Number.isFinite(total) && total > 0 && Number.isFinite(average)
          ? { rating: average.toFixed(1), reviews: total }
          : { rating: "0", reviews: 0 },
      ] as const;
    }),
  );
  return trainers.map((trainer) => {
    const rating = summary.get(trainer.slug) ?? { rating: "0", reviews: 0 };
    return {
      slug: trainer.slug,
      name: trainer.name,
      firstName: trainer.firstName,
      lastName: trainer.lastName,
      trusted: trainer.trusted === true,
      photo: trainer.photo,
      tags: trainer.sports.map((sport) => sport.label),
      sports: trainer.sports,
      desc: trainer.bio,
      rating: rating.rating,
      reviews: rating.reviews,
      city: trainer.city.label,
      citySlug: trainer.city.slug,
      district: trainer.district,
      experience: trainer.experience,
      price: statedTrainerPrice(trainer.priceFrom),
      createdSource: loaded.find((row) => row.slug === trainer.slug)?.createdSource,
    };
  });
}
