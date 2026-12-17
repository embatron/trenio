import { and, eq, inArray } from "drizzle-orm";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireAuthMiddleware } from "@/auth/middleware";
import { getDb } from "@/db";
import { catalogProfiles, clubBranches, trainerProfiles, userFavorites, users } from "@/db/schema";
import { withCurrentSportLabel } from "@/lib/catalog/sport-taxonomy";
import { trainerAccountReady } from "@/lib/catalog/trainer-verified";
import { isUnlistedTrainer, listedTrainer } from "@/lib/catalog/unlisted-trainer";
import { AuthError } from "@/lib/auth/errors";
import { getPublishedTrainer } from "@/lib/catalog/published-trainers";
import { favoriteKeysFor } from "@/lib/catalog/favorite-keys.server";
import { publishCabinet } from "@/lib/messages/live-hub";

const favoriteSchema = z.object({
  type: z.enum(["trainer", "club"]),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9._-]{1,80}$/),
});

export type FavoriteTarget = z.infer<typeof favoriteSchema>;

function favoriteKey(target: { type: string; slug: string }) {
  return `${target.type}:${target.slug}`;
}

export const listFavoritesFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    const keys = await favoriteKeysFor(context.user.id);
    return { keys, count: keys.length };
  });

export const toggleFavoriteFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(favoriteSchema)
  .handler(async ({ data, context }) => {
    const db = getDb();
    if (data.type === "trainer" && isUnlistedTrainer(data.slug)) {
      throw new AuthError("Тренер не найден.", "VALIDATION");
    }
    if (data.type === "trainer" && !getPublishedTrainer(data.slug)) {
      const [card] = await db
        .select({ status: trainerProfiles.status })
        .from(trainerProfiles)
        .where(eq(trainerProfiles.slug, data.slug))
        .limit(1);
      if (card?.status !== "published") throw new AuthError("Тренер не найден.", "VALIDATION");
    }
    if (data.type === "club") {
      const [card] = await db
        .select({ status: catalogProfiles.status })
        .from(clubBranches)
        .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
        .where(eq(catalogProfiles.slug, data.slug))
        .limit(1);
      if (card?.status !== "published") throw new AuthError("Клуб не найден.", "VALIDATION");
    }

    const where = and(
      eq(userFavorites.userId, context.user.id),
      eq(userFavorites.targetType, data.type),
      eq(userFavorites.targetSlug, data.slug),
    );
    const [existing] = await db
      .select({ id: userFavorites.id })
      .from(userFavorites)
      .where(where)
      .limit(1);

    if (existing) {
      await db.delete(userFavorites).where(eq(userFavorites.id, existing.id));
    } else {
      await db.insert(userFavorites).values({
        userId: context.user.id,
        targetType: data.type,
        targetSlug: data.slug,
      });
    }

    const keys = await favoriteKeysFor(context.user.id);
    let ownerId: string | null = null;
    if (data.type === "trainer") {
      const [card] = await db
        .select({ ownerUserId: trainerProfiles.ownerUserId })
        .from(trainerProfiles)
        .where(eq(trainerProfiles.slug, data.slug))
        .limit(1);
      ownerId = card?.ownerUserId ?? null;
    }
    publishCabinet([context.user.id, ownerId]);
    return { saved: !existing, keys, count: keys.length };
  });

export type FavoriteTrainerFace = {
  slug: string;
  name: string;
  firstName: string;
  lastName: string;
  photo: string;
  line: string;
  desc: string;
  city: string;
  district: string;
  tags: string[];
  sports: Array<{ slug: string; parentSlug: string; label: string }>;
  citySlug: string;
  experience: number;
  price: number | null;
  trusted: boolean;
};

/** Published cards other people can keep. The static seed list is empty, so the bookmark reads the database. */
export const favoriteTrainerFacesFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slugs: z
        .array(
          z
            .string()
            .trim()
            .regex(/^[a-z0-9._-]{1,80}$/),
        )
        .max(200),
    }),
  )
  .handler(async ({ data }): Promise<FavoriteTrainerFace[]> => {
    const slugs = [...new Set(data.slugs)];
    if (slugs.length === 0) return [];
    const rows = await getDb()
      .select({
        slug: trainerProfiles.slug,
        firstName: trainerProfiles.firstName,
        lastName: trainerProfiles.lastName,
        fullName: trainerProfiles.fullName,
        avatarPath: trainerProfiles.avatarPath,
        photos: trainerProfiles.photos,
        bio: trainerProfiles.bio,
        city: trainerProfiles.city,
        citySlug: trainerProfiles.citySlug,
        district: trainerProfiles.district,
        experienceYears: trainerProfiles.experienceYears,
        priceFrom: trainerProfiles.priceFrom,
        sports: trainerProfiles.sports,
        verified: trainerProfiles.verified,
        emailVerifiedAt: users.emailVerifiedAt,
        phoneVerifiedAt: users.phoneVerifiedAt,
      })
      .from(trainerProfiles)
      .leftJoin(users, eq(users.id, trainerProfiles.ownerUserId))
      .where(and(eq(trainerProfiles.status, "published"), listedTrainer(trainerProfiles.slug), inArray(trainerProfiles.slug, slugs)));
    return rows.map((row) => {
      const sports = (row.sports ?? []).flatMap((sport) => {
        const slug = sport.slug?.trim() ?? "";
        if (!slug) return [];
        return [withCurrentSportLabel({
          slug,
          parentSlug: sport.parentSlug?.trim() || slug,
          label: sport.label?.trim() || slug,
        })];
      });
      const tags = sports.map((sport) => sport.label).filter(Boolean);
      const name =
        [row.firstName, row.lastName].filter(Boolean).join(" ") || row.fullName || row.slug;
      return {
        slug: row.slug,
        name,
        firstName: row.firstName,
        lastName: row.lastName,
        photo: row.photos[0] || row.avatarPath,
        line: tags.join(", ") || "Тренер",
        desc: row.bio,
        city: row.city,
        citySlug: row.citySlug,
        district: row.district,
        tags,
        sports,
        experience: row.experienceYears,
        price: row.priceFrom,
        trusted: trainerAccountReady({
          verified: row.verified,
          emailVerifiedAt: row.emailVerifiedAt,
          phoneVerifiedAt: row.phoneVerifiedAt,
        }),
      };
    });
  });
