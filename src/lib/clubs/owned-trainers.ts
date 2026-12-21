import { randomBytes } from "node:crypto";

import { createServerFn } from "@tanstack/react-start";
import { and, asc, eq, ne } from "drizzle-orm";
import { z } from "zod";

import { requireAuthMiddleware } from "@/auth/middleware";
import { getDb } from "@/db";
import {
  catalogProfiles,
  clubBranches,
  clubMemberships,
  trainerBranchLinks,
  trainerProfiles,
  users,
} from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { isStaff } from "@/lib/auth/roles";
import { assertBelarusCity } from "@/lib/catalog/belarus-city.server";
import { reviewPlainText, sanitizeReviewHtml } from "@/lib/catalog/review-html";
import { trainerSportsFromSlugs } from "@/lib/catalog/sport-taxonomy";
import { mirrorTrainingPlace, resolveTrainingPlaces } from "@/lib/geo/resolve";
import { placesFromProfile, placesShape, type TrainerPlace } from "@/lib/geo/schemas";
import { logCaught, writeLog } from "@/lib/log/logger";
import { blankTrainerPulse, loadProfilePulse } from "@/lib/catalog/trainer-views.server";
import { clubSlugBase, CLUB_PATH_SLUG } from "./model";
import type { ClubOwnedTrainer } from "./owned-trainer-rows";
import { rememberClubRevision } from "./revision";

export type { ClubOwnedTrainer };

const clubSlugSchema = z
  .string()
  .trim()
  .regex(CLUB_PATH_SLUG);
const trainerSlugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{1,30}$/);

export const clubTrainerCardSchema = z.object({
  firstName: z.string().trim().min(1, "Укажите имя.").max(100, "Имя не длиннее 100 символов."),
  lastName: z.string().trim().max(100, "Фамилия не длиннее 100 символов.").default(""),
  headline: z.string().trim().min(1, "Укажите заголовок.").max(200, "Заголовок не длиннее 200 символов."),
  bio: z.string().trim().max(8000),
  sportSlugs: z.array(z.string().trim().min(1).max(40)).min(1, "Выберите вид спорта.").max(5),
  city: z.string().trim().min(1, "Выберите город.").max(120),
  places: placesShape.places.default([]),
  instagram: z.string().trim().max(300).default(""),
  telegram: z.string().trim().max(300).default(""),
  priceFrom: z.number().int().min(1).max(1_000_000).nullable().default(null),
  experienceYears: z.number().int().min(0).max(80).default(0),
  formats: z.array(z.enum(["individual", "group"])).max(2).default([]),
  audiences: z.array(z.enum(["adult", "teen", "kid"])).max(3).default([]),
});

export type ClubTrainerDraft = z.infer<typeof clubTrainerCardSchema> & {
  slug: string;
  status: "draft" | "published" | "hidden" | "archived";
  photos: string[];
  clubSlug: string;
  clubName: string;
  canPublish: boolean;
};

function fullName(firstName: string, lastName: string) {
  return [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
}

function citySlug(city: string) {
  return clubSlugBase(city, "gorod").replace(/-gorod$/, "") || "minsk";
}

async function manageableClub(userId: string, roles: Parameters<typeof isStaff>[0], slug: string) {
  const [club] = await getDb()
    .select({
      profileId: clubBranches.profileId,
      slug: catalogProfiles.slug,
      name: clubBranches.name,
      role: clubMemberships.role,
    })
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .innerJoin(clubMemberships, eq(clubMemberships.profileId, clubBranches.profileId))
    .where(
      and(
        eq(catalogProfiles.slug, slug),
        eq(clubMemberships.userId, userId),
        eq(clubMemberships.status, "active"),
      ),
    )
    .limit(1);
  if (!club || (!isStaff(roles) && club.role === "editor")) {
    throw new AuthError("Добавлять тренеров может владелец клуба.", "FORBIDDEN");
  }
  return club;
}

type ClubHall = { profileId: string; slug: string; name: string };

async function ownerHalls(profileId: string): Promise<ClubHall[]> {
  const [owner] = await getDb()
    .select({ userId: clubMemberships.userId })
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.profileId, profileId),
        eq(clubMemberships.role, "owner"),
        eq(clubMemberships.status, "active"),
      ),
    )
    .limit(1);
  if (!owner) return [];
  return getDb()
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
        eq(clubMemberships.userId, owner.userId),
        eq(clubMemberships.role, "owner"),
        eq(clubMemberships.status, "active"),
      ),
    )
    .orderBy(asc(clubBranches.name));
}

async function writerHalls(userId: string, roles: Parameters<typeof isStaff>[0]): Promise<ClubHall[]> {
  const rows = await getDb()
    .select({
      profileId: clubBranches.profileId,
      slug: catalogProfiles.slug,
      name: clubBranches.name,
      role: clubMemberships.role,
    })
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .innerJoin(clubMemberships, eq(clubMemberships.profileId, clubBranches.profileId))
    .where(and(eq(clubMemberships.userId, userId), eq(clubMemberships.status, "active")))
    .orderBy(asc(clubBranches.name));
  return rows
    .filter((row) => isStaff(roles) || row.role !== "editor")
    .map((row) => ({ profileId: row.profileId, slug: row.slug, name: row.name }));
}

async function hallsForNewCard(
  userId: string,
  roles: Parameters<typeof isStaff>[0],
  clubSlug?: string,
): Promise<ClubHall[]> {
  if (clubSlug) {
    const club = await manageableClub(userId, roles, clubSlug);
    const halls = await ownerHalls(club.profileId);
    return halls.length > 0 ? halls : [{ profileId: club.profileId, slug: club.slug, name: club.name }];
  }
  const halls = await writerHalls(userId, roles);
  if (halls.length === 0) throw new AuthError("Добавлять тренеров может владелец клуба.", "FORBIDDEN");
  return halls;
}

async function ownedTrainer(userId: string, slug: string) {
  const [row] = await getDb()
    .select()
    .from(trainerProfiles)
    .where(
      and(
        eq(trainerProfiles.slug, slug),
        eq(trainerProfiles.ownerUserId, userId),
        eq(trainerProfiles.createdSource, "branch_created"),
      ),
    )
    .limit(1);
  if (!row) throw new AuthError("Этот тренер не относится к вашему клубу.", "VALIDATION");
  return row;
}

async function accountCanPublish(userId: string) {
  const [account] = await getDb()
    .select({ emailVerifiedAt: users.emailVerifiedAt, phoneVerifiedAt: users.phoneVerifiedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return account?.emailVerifiedAt != null || account?.phoneVerifiedAt != null;
}

function cleanCard(input: z.infer<typeof clubTrainerCardSchema>) {
  const bio = sanitizeReviewHtml(input.bio);
  if (reviewPlainText(bio).length < 10) {
    throw new AuthError("Напишите, как представить тренера, хотя бы 10 символов.", "VALIDATION");
  }
  const sports = trainerSportsFromSlugs(input.sportSlugs).sports;
  if (sports.length < 1) throw new AuthError("Выберите вид спорта.", "VALIDATION");
  return { bio, sports };
}

export const listClubOwnedTrainersFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }): Promise<ClubOwnedTrainer[]> => {
    const rows = await getDb()
      .select({
        slug: trainerProfiles.slug,
        firstName: trainerProfiles.firstName,
        lastName: trainerProfiles.lastName,
        fullName: trainerProfiles.fullName,
        headline: trainerProfiles.headline,
        city: trainerProfiles.city,
        status: trainerProfiles.status,
        clubName: clubBranches.name,
        clubSlug: catalogProfiles.slug,
      })
      .from(trainerProfiles)
      .innerJoin(
        trainerBranchLinks,
        and(
          eq(trainerBranchLinks.trainerProfileId, trainerProfiles.id),
          eq(trainerBranchLinks.status, "active"),
        ),
      )
      .innerJoin(clubBranches, eq(clubBranches.profileId, trainerBranchLinks.clubBranchId))
      .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
      .where(
        and(
          eq(trainerProfiles.ownerUserId, context.user.id),
          eq(trainerProfiles.createdSource, "branch_created"),
        ),
      )
      .orderBy(asc(trainerProfiles.fullName));
    return rows.map((row) => ({
      slug: row.slug,
      name: row.fullName.trim() || fullName(row.firstName, row.lastName),
      headline: row.headline,
      city: row.city,
      status: row.status,
      clubName: row.clubName,
      clubSlug: row.clubSlug,
    }));
  });

export const createClubTrainerFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(clubTrainerCardSchema.extend({ clubSlug: clubSlugSchema.optional() }))
  .handler(async ({ data, context }) => {
    const halls = await hallsForNewCard(context.user.id, context.user.roles, data.clubSlug);
    const club = halls.find((hall) => hall.slug === data.clubSlug) ?? halls[0];
    if (!club) throw new AuthError("Добавлять тренеров может владелец клуба.", "FORBIDDEN");
    const { bio, sports } = cleanCard(data);
    const city = await assertBelarusCity(data.city);
    if (!city) throw new AuthError("Выберите город.", "VALIDATION");
    const places = await resolveTrainingPlaces(data.places, []);
    const mirror = mirrorTrainingPlace(places);
    const firstName = data.firstName.trim();
    const lastName = data.lastName.trim();
    const name = fullName(firstName, lastName);
    let slug = clubSlugBase(name, city).slice(0, 22).replace(/-+$/g, "") || "trainer";
    const [clash] = await getDb()
      .select({ id: trainerProfiles.id })
      .from(trainerProfiles)
      .where(eq(trainerProfiles.slug, slug))
      .limit(1);
    if (clash) slug = `${slug.slice(0, 21)}-${randomBytes(2).toString("hex")}`.slice(0, 30);
    const claimToken = randomBytes(32).toString("base64url");
    const ready = await accountCanPublish(context.user.id);
    try {
      await getDb().transaction(async (tx) => {
        const [created] = await tx
          .insert(trainerProfiles)
          .values({
            slug,
            instagramHandle: slug,
            sourceUrl: `https://trenio.by/trainers/${slug}`,
            status: "draft",
            verified: ready,
            claimStatus: "claimed",
            createdSource: "branch_created",
            ownerUserId: context.user.id,
            firstName,
            lastName,
            fullName: name,
            headline: data.headline.trim(),
            bio,
            sports,
            primarySport: sports[0] ?? null,
            audiences: data.audiences,
            formats: data.formats,
            city,
            citySlug: citySlug(city),
            trainingPlaces: places,
            address: mirror.address,
            addressLat: mirror.addressLat,
            addressLng: mirror.addressLng,
            geocodeStatus: mirror.geocodeStatus,
            priceFrom: data.priceFrom,
            experienceYears: data.experienceYears,
            instagramUrl: data.instagram,
            telegram: data.telegram,
            claimToken,
            claimPath: `/trainers/claim/${claimToken}`,
            claimedAt: new Date(),
          })
          .returning({ id: trainerProfiles.id });
        await tx.insert(trainerBranchLinks).values(
          halls.map((hall, index) => ({
            trainerProfileId: created.id,
            clubBranchId: hall.profileId,
            status: "active" as const,
            source: "branch_added" as const,
            isPrimary: index === 0,
          })),
        );
      });
      const { grantPlainUserLike } = await import("@/lib/catalog/plain-user-like.server");
      const [created] = await getDb()
        .select({ id: trainerProfiles.id })
        .from(trainerProfiles)
        .where(eq(trainerProfiles.slug, slug))
        .limit(1);
      if (created) await grantPlainUserLike(created.id);
      for (const hall of halls) {
        await rememberClubRevision(hall.profileId, {
          actorUserId: context.user.id,
          source: isStaff(context.user.roles) ? "admin" : "cabinet",
        });
      }
      await writeLog({
        level: "info",
        domain: "form",
        action: "club.trainer",
        outcome: "success",
        message: "Клуб создал карточку тренера",
        actorUserId: context.user.id,
        target: `${club.slug}/${slug}`,
        route: data.clubSlug ? "/me/clubs/$slug/trainers/new" : "/me/trainers/new",
      });
      return { ok: true as const, slug, clubSlug: club.slug };
    } catch (error) {
      logCaught("form", "club.trainer", error, { actorUserId: context.user.id, target: club.slug });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось создать тренера.", "VALIDATION");
    }
  });

export const getClubTrainerFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: trainerSlugSchema, clubSlug: clubSlugSchema.optional() }))
  .handler(async ({ data, context }): Promise<ClubTrainerDraft> => {
    const row = await ownedTrainer(context.user.id, data.slug);
    const links = await getDb()
      .select({ name: clubBranches.name, slug: catalogProfiles.slug })
      .from(trainerBranchLinks)
      .innerJoin(clubBranches, eq(clubBranches.profileId, trainerBranchLinks.clubBranchId))
      .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
      .where(
        and(eq(trainerBranchLinks.trainerProfileId, row.id), eq(trainerBranchLinks.status, "active")),
      );
    const link = data.clubSlug ? links.find((item) => item.slug === data.clubSlug) : links[0];
    if (data.clubSlug && !link) throw new AuthError("Этот тренер не относится к вашему клубу.", "VALIDATION");
    const status = row.status === "published" || row.status === "hidden" || row.status === "archived"
      ? row.status
      : "draft";
    return {
      slug: row.slug,
      firstName: row.firstName,
      lastName: row.lastName,
      headline: row.headline,
      bio: row.bio,
      sportSlugs: row.sports.map((sport) => sport.slug),
      city: row.city,
      places: placesFromProfile(row),
      instagram: row.instagramUrl,
      telegram: row.telegram,
      priceFrom: row.priceFrom,
      experienceYears: row.experienceYears,
      formats: row.formats,
      audiences: row.audiences,
      status,
      photos: row.photos,
      clubSlug: link?.slug ?? "",
      clubName: link?.name ?? "",
      canPublish: await accountCanPublish(context.user.id),
    };
  });

export const saveClubTrainerFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(clubTrainerCardSchema.extend({ slug: trainerSlugSchema }))
  .handler(async ({ data, context }) => {
    const row = await ownedTrainer(context.user.id, data.slug);
    const { bio, sports } = cleanCard(data);
    const city = await assertBelarusCity(data.city);
    if (!city) throw new AuthError("Выберите город.", "VALIDATION");
    const places = await resolveTrainingPlaces(data.places, placesFromProfile(row));
    const mirror = mirrorTrainingPlace(places);
    const firstName = data.firstName.trim();
    const lastName = data.lastName.trim();
    try {
      await getDb()
        .update(trainerProfiles)
        .set({
          firstName,
          lastName,
          fullName: fullName(firstName, lastName),
          headline: data.headline.trim(),
          bio,
          sports,
          primarySport: sports[0] ?? null,
          audiences: data.audiences,
          formats: data.formats,
          city,
          citySlug: citySlug(city),
          trainingPlaces: places,
          address: mirror.address,
          addressLat: mirror.addressLat,
          addressLng: mirror.addressLng,
          geocodeStatus: mirror.geocodeStatus,
          priceFrom: data.priceFrom,
          experienceYears: data.experienceYears,
          instagramUrl: data.instagram,
          telegram: data.telegram,
          updatedAt: new Date(),
        })
        .where(and(eq(trainerProfiles.id, row.id), ne(trainerProfiles.createdSource, "self")));
      const [link] = await getDb()
        .select({ clubBranchId: trainerBranchLinks.clubBranchId })
        .from(trainerBranchLinks)
        .where(and(eq(trainerBranchLinks.trainerProfileId, row.id), eq(trainerBranchLinks.status, "active")))
        .limit(1);
      if (link) {
        await rememberClubRevision(link.clubBranchId, {
          actorUserId: context.user.id,
          source: isStaff(context.user.roles) ? "admin" : "cabinet",
        });
      }
      await writeLog({
        level: "info",
        domain: "form",
        action: "club.trainer",
        outcome: "success",
        message: "Клуб сохранил карточку тренера",
        actorUserId: context.user.id,
        target: row.slug,
        route: "/me/clubs/$slug/trainers/$trainerSlug",
      });
      return { ok: true as const };
    } catch (error) {
      logCaught("form", "club.trainer", error, { actorUserId: context.user.id, target: row.slug });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось сохранить карточку.", "VALIDATION");
    }
  });

export const setClubTrainerStatusFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: trainerSlugSchema,
      status: z.enum(["published", "hidden", "archived", "draft"]),
    }),
  )
  .handler(async ({ data, context }) => {
    const row = await ownedTrainer(context.user.id, data.slug);
    if (data.status === "published" && !(await accountCanPublish(context.user.id))) {
      throw new AuthError("Сначала подтвердите почту или телефон клуба.", "VALIDATION");
    }
    await getDb()
      .update(trainerProfiles)
      .set({
        status: data.status,
        verified: data.status === "published" ? true : row.verified,
        updatedAt: new Date(),
      })
      .where(eq(trainerProfiles.id, row.id));
    await writeLog({
      level: "info",
      domain: "form",
      action: "club.trainer",
      outcome: "success",
      message:
        data.status === "published"
          ? "Клуб опубликовал карточку тренера"
          : "Клуб сменил статус карточки тренера",
      actorUserId: context.user.id,
      target: row.slug,
      route: "/me/clubs/$slug/trainers/$trainerSlug",
    });
    return { ok: true as const, status: data.status };
  });

/** The same pulse a trainer sees on /me, for a card this club created. */
export const getClubTrainerPulseFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: trainerSlugSchema }))
  .handler(async ({ data, context }) => {
    const row = await ownedTrainer(context.user.id, data.slug);
    try {
      return await loadProfilePulse(
        { id: row.id, slug: row.slug, ownerUserId: row.ownerUserId },
        context.user.id,
      );
    } catch (error) {
      logCaught("catalog", "catalog.view", error, { actorUserId: context.user.id, target: row.slug });
      return blankTrainerPulse();
    }
  });

export type { TrainerPlace };
