import { createServerFn } from "@tanstack/react-start";
import { and, asc, eq, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";

import { optionalAuthMiddleware, requireAuthMiddleware } from "@/auth/middleware";
import { getDb } from "@/db";
import {
  catalogProfiles,
  clubBranches,
  clubAccountTrainers,
  clubMemberships,
  trainerBranchLinks,
  trainerProfiles,
  users,
} from "@/db/schema";
import {
  assertMayPin,
  ownerIdOfHall,
  pinTrainerToHall,
  setHallPinActivity,
  unpinTrainerFromHall,
} from "./account-bind.server";
import { AuthError } from "@/lib/auth/errors";
import { isStaff } from "@/lib/auth/roles";
import { trainerAccountReady } from "@/lib/catalog/trainer-verified";
import { listedTrainer } from "@/lib/catalog/unlisted-trainer";
import { canProposeClubLink, clubBindBlockReason } from "@/lib/clubs/club-link";
import { logCaught, writeLog } from "@/lib/log/logger";
import { CLUB_PATH_SLUG } from "./model";
import { rememberClubRevision } from "./revision";
import { clubGroups, type ClubGroup } from "./rules";

const slugSchema = z
  .string()
  .trim()
  .regex(CLUB_PATH_SLUG);

export type ClubTrainerCard = {
  id: string;
  slug: string;
  name: string;
  firstName: string;
  lastName: string;
  headline: string;
  city: string;
  avatarPath: string;
  sports: string;
  createdSource: string;
  linkStatus: "pending" | "active" | "inactive";
  status: string;
  canBind?: boolean;
  canMessage?: boolean;
  bindBlock?: string;
};

function trainerName(row: { fullName: string; firstName: string; lastName: string }): string {
  const full = row.fullName.trim();
  if (full) return full;
  const parts = [row.firstName.trim(), row.lastName.trim()].filter(Boolean);
  return parts.join(" ") || "Тренер";
}

function cardFrom(row: {
  id: string;
  slug: string;
  fullName: string;
  firstName: string;
  lastName: string;
  headline: string;
  city: string;
  avatarPath: string;
  sports?: Array<{ label: string }>;
  createdSource: string;
  linkStatus?: "pending" | "active" | "inactive";
  status?: string;
}): ClubTrainerCard {
  return {
    id: row.id,
    slug: row.slug,
    name: trainerName(row),
    firstName: row.firstName.trim(),
    lastName: row.lastName.trim(),
    headline: row.headline.trim(),
    city: row.city.trim(),
    avatarPath: row.avatarPath,
    createdSource: row.createdSource,
    linkStatus:
      row.linkStatus === "pending" ? "pending" : row.linkStatus === "inactive" ? "inactive" : "active",
    status: row.status ?? "published",
    sports: (row.sports ?? [])
      .map((sport) => sport.label.trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(", "),
  };
}

async function clubBySlug(slug: string) {
  const [row] = await getDb()
    .select({
      profileId: clubBranches.profileId,
      slug: catalogProfiles.slug,
      status: catalogProfiles.status,
    })
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(eq(catalogProfiles.slug, slug))
    .limit(1);
  return row;
}

async function canSeeClub(
  profileId: string,
  status: string,
  user: { id: string; roles: Parameters<typeof isStaff>[0] } | null,
) {
  if (status === "published") return true;
  if (!user) return false;
  if (isStaff(user.roles)) return true;
  const [access] = await getDb()
    .select({ id: clubMemberships.id })
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.profileId, profileId),
        eq(clubMemberships.userId, user.id),
        eq(clubMemberships.status, "active"),
      ),
    )
    .limit(1);
  return Boolean(access);
}

async function assertCanManage(
  profileId: string,
  user: { id: string; roles: Parameters<typeof isStaff>[0] },
) {
  if (isStaff(user.roles)) return;
  const [access] = await getDb()
    .select({ role: clubMemberships.role })
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.profileId, profileId),
        eq(clubMemberships.userId, user.id),
        eq(clubMemberships.status, "active"),
      ),
    )
    .limit(1);
  if (!access || access.role === "editor") {
    throw new AuthError("Добавлять тренеров может владелец клуба.", "FORBIDDEN");
  }
}

const trainerColumns = {
  id: trainerProfiles.id,
  slug: trainerProfiles.slug,
  fullName: trainerProfiles.fullName,
  firstName: trainerProfiles.firstName,
  lastName: trainerProfiles.lastName,
  headline: trainerProfiles.headline,
  city: trainerProfiles.city,
  avatarPath: trainerProfiles.avatarPath,
  sports: trainerProfiles.sports,
  createdSource: trainerProfiles.createdSource,
  status: trainerProfiles.status,
};

export type TrainerClubCard = {
  slug: string;
  name: string;
  city: string;
  district: string;
  address: string;
  addressLat: number | null;
  addressLng: number | null;
  onlineOnly: boolean;
  logoPath: string;
  trusted: boolean;
  groups: Array<Pick<ClubGroup, "id" | "title" | "starts">>;
};

export const listTrainerClubsFn = createServerFn({ method: "GET" })
  .validator(
    z.object({
      slug: z
        .string()
        .trim()
        .regex(/^[a-z0-9._-]{1,80}$/),
    }),
  )
  .handler(async ({ data }): Promise<TrainerClubCard[]> => {
    const rows = await getDb()
      .select({
        slug: catalogProfiles.slug,
        name: clubBranches.name,
        city: catalogProfiles.city,
        district: clubBranches.district,
        address: clubBranches.address,
        addressLat: clubBranches.addressLat,
        addressLng: clubBranches.addressLng,
        onlineOnly: clubBranches.onlineOnly,
        logoPath: clubBranches.logoPath,
        groups: clubBranches.groups,
        emailVerifiedAt: users.emailVerifiedAt,
        phoneVerifiedAt: users.phoneVerifiedAt,
      })
      .from(trainerBranchLinks)
      .innerJoin(trainerProfiles, eq(trainerProfiles.id, trainerBranchLinks.trainerProfileId))
      .innerJoin(clubBranches, eq(clubBranches.profileId, trainerBranchLinks.clubBranchId))
      .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
      .leftJoin(
        clubMemberships,
        and(
          eq(clubMemberships.profileId, clubBranches.profileId),
          eq(clubMemberships.role, "owner"),
          eq(clubMemberships.status, "active"),
        ),
      )
      .leftJoin(users, eq(users.id, clubMemberships.userId))
      .where(
        and(
          eq(trainerProfiles.slug, data.slug),
          eq(trainerProfiles.status, "published"),
          isNull(trainerProfiles.deletedAt),
          eq(trainerBranchLinks.status, "active"),
          eq(catalogProfiles.status, "published"),
        ),
      )
      .orderBy(asc(clubBranches.name));
    return rows.map((row) => ({
      slug: row.slug,
      name: row.name,
      city: row.city.trim(),
      district: row.district.trim(),
      address: row.address.trim(),
      addressLat: row.addressLat,
      addressLng: row.addressLng,
      onlineOnly: row.onlineOnly,
      logoPath: row.logoPath,
      trusted: row.emailVerifiedAt != null || row.phoneVerifiedAt != null,
      groups: clubGroups(row.groups)
        .filter((group) => group.trainerSlug === data.slug)
        .map((group) => ({ id: group.id, title: group.title, starts: group.starts })),
    }));
  });

export type OwnTrainingClub = {
  slug: string;
  name: string;
  city: string;
  district: string;
  address: string;
  logoPath: string;
  status: string;
  linkStatus: "pending" | "active";
};

/** Clubs where the signed-in trainer trains, including a request that still waits. */
export const listOwnTrainingClubsFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }): Promise<OwnTrainingClub[]> => {
    try {
      const rows = await getDb()
        .select({
          slug: catalogProfiles.slug,
          name: clubBranches.name,
          city: catalogProfiles.city,
          district: clubBranches.district,
          address: clubBranches.address,
          logoPath: clubBranches.logoPath,
          status: catalogProfiles.status,
          linkStatus: trainerBranchLinks.status,
        })
        .from(trainerProfiles)
        .innerJoin(trainerBranchLinks, eq(trainerBranchLinks.trainerProfileId, trainerProfiles.id))
        .innerJoin(clubBranches, eq(clubBranches.profileId, trainerBranchLinks.clubBranchId))
        .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
        .where(
          and(
            eq(trainerProfiles.ownerUserId, context.user.id),
            isNull(trainerProfiles.deletedAt),
            eq(trainerBranchLinks.status, "active"),
          ),
        )
        .orderBy(asc(clubBranches.name));
      const seen = new Set<string>();
      const clubs: OwnTrainingClub[] = [];
      for (const row of rows) {
        if (seen.has(row.slug)) continue;
        seen.add(row.slug);
        clubs.push({
          slug: row.slug,
          name: row.name,
          city: row.city.trim(),
          district: row.district.trim(),
          address: row.address.trim(),
          logoPath: row.logoPath,
          status: row.status,
          linkStatus: row.linkStatus === "pending" ? "pending" : "active",
        });
      }
      const binds = await getDb()
        .select({
          ownerUserId: clubAccountTrainers.ownerUserId,
          bindStatus: clubAccountTrainers.status,
        })
        .from(trainerProfiles)
        .innerJoin(clubAccountTrainers, eq(clubAccountTrainers.trainerProfileId, trainerProfiles.id))
        .where(
          and(
            eq(trainerProfiles.ownerUserId, context.user.id),
            isNull(trainerProfiles.deletedAt),
            or(eq(clubAccountTrainers.status, "active"), eq(clubAccountTrainers.status, "pending")),
          ),
        );
      for (const bind of binds) {
        const halls = await getDb()
          .select({
            slug: catalogProfiles.slug,
            name: clubBranches.name,
            city: catalogProfiles.city,
            district: clubBranches.district,
            address: clubBranches.address,
            logoPath: clubBranches.logoPath,
            status: catalogProfiles.status,
          })
          .from(clubMemberships)
          .innerJoin(clubBranches, eq(clubBranches.profileId, clubMemberships.profileId))
          .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
          .where(
            and(
              eq(clubMemberships.userId, bind.ownerUserId),
              eq(clubMemberships.role, "owner"),
              eq(clubMemberships.status, "active"),
            ),
          )
          .orderBy(asc(clubBranches.name));
        const hall = halls[0];
        if (!hall || seen.has(hall.slug)) continue;
        if (bind.bindStatus === "active" && halls.some((item) => seen.has(item.slug))) continue;
        seen.add(hall.slug);
        clubs.push({
          slug: hall.slug,
          name: hall.name,
          city: hall.city.trim(),
          district: hall.district.trim(),
          address: hall.address.trim(),
          logoPath: hall.logoPath,
          status: hall.status,
          linkStatus: bind.bindStatus === "pending" ? "pending" : "active",
        });
      }
      return clubs;
    } catch (error) {
      logCaught("form", "club.trainer", error, { actorUserId: context.user.id });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось открыть клубы.", "VALIDATION");
    }
  });

export const listClubTrainersFn = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ slug: slugSchema }))
  .handler(async ({ data, context }): Promise<ClubTrainerCard[]> => {
    const club = await clubBySlug(data.slug);
    if (!club) return [];
    if (!(await canSeeClub(club.profileId, club.status, context.user))) return [];
    const rows = await getDb()
      .select(trainerColumns)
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
    return rows.map((row) => cardFrom({ ...row, linkStatus: "active" }));
  });

export type ClubRosterTrainer = {
  slug: string;
  firstName: string;
  lastName: string;
  avatarPath: string;
  status: string;
  createdSource: string;
};

export type ClubRoster = {
  slug: string;
  trainers: ClubRosterTrainer[];
};

/** Hall pins of every club this account manages. Active and inactive both stay on the list. */
export const listOwnClubRostersFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }): Promise<ClubRoster[]> => {
    const halls = await getDb()
      .select({ id: catalogProfiles.id, slug: catalogProfiles.slug })
      .from(clubMemberships)
      .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubMemberships.profileId))
      .where(
        and(eq(clubMemberships.userId, context.user.id), eq(clubMemberships.status, "active")),
      );
    if (halls.length === 0) return [];
    const slugById = new Map(halls.map((hall) => [hall.id, hall.slug]));
    const rows = await getDb()
      .select({
        clubId: trainerBranchLinks.clubBranchId,
        slug: trainerProfiles.slug,
        firstName: trainerProfiles.firstName,
        lastName: trainerProfiles.lastName,
        avatarPath: trainerProfiles.avatarPath,
        status: trainerProfiles.status,
        createdSource: trainerProfiles.createdSource,
      })
      .from(trainerBranchLinks)
      .innerJoin(trainerProfiles, eq(trainerProfiles.id, trainerBranchLinks.trainerProfileId))
      .where(
        and(
          inArray(
            trainerBranchLinks.clubBranchId,
            halls.map((hall) => hall.id),
          ),
          inArray(trainerBranchLinks.status, ["active", "inactive"]),
          isNull(trainerProfiles.deletedAt),
          listedTrainer(trainerProfiles.slug),
        ),
      )
      .orderBy(asc(trainerBranchLinks.sortOrder), asc(trainerBranchLinks.createdAt));
    const grouped = new Map(halls.map((hall) => [hall.slug, [] as ClubRosterTrainer[]]));
    for (const row of rows) {
      const slug = slugById.get(row.clubId);
      if (!slug) continue;
      grouped.get(slug)?.push({
        slug: row.slug,
        firstName: row.firstName,
        lastName: row.lastName,
        avatarPath: row.avatarPath,
        status: row.status,
        createdSource: row.createdSource,
      });
    }
    return halls.map((hall) => ({ slug: hall.slug, trainers: grouped.get(hall.slug) ?? [] }));
  });

export const listClubEditorTrainersFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: slugSchema }))
  .handler(async ({ data, context }): Promise<ClubTrainerCard[]> => {
    const club = await clubBySlug(data.slug);
    if (!club) return [];
    if (!(await canSeeClub(club.profileId, club.status, context.user))) return [];
    const rows = await getDb()
      .select({ ...trainerColumns, linkStatus: trainerBranchLinks.status })
      .from(trainerBranchLinks)
      .innerJoin(trainerProfiles, eq(trainerProfiles.id, trainerBranchLinks.trainerProfileId))
      .where(
        and(
          eq(trainerBranchLinks.clubBranchId, club.profileId),
          inArray(trainerBranchLinks.status, ["active", "inactive"]),
          isNull(trainerProfiles.deletedAt),
          listedTrainer(trainerProfiles.slug),
        ),
      )
      .orderBy(asc(trainerBranchLinks.sortOrder), asc(trainerBranchLinks.createdAt));
    return rows.map((row) =>
      cardFrom({
        ...row,
        linkStatus: row.linkStatus === "inactive" ? "inactive" : "active",
      }),
    );
  });

export const reorderClubTrainersFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: slugSchema,
      slugs: z.array(z.string().trim().regex(/^[a-z0-9._-]{1,80}$/)).max(80),
    }),
  )
  .handler(async ({ data, context }) => {
    const club = await clubBySlug(data.slug);
    if (!club) throw new AuthError("Клуб не найден.", "VALIDATION");
    await assertCanManage(club.profileId, context.user);
    const { sameTrainerSlugs } = await import("./trainer-sort.server");
    try {
      const rows = await getDb()
        .select({
          id: trainerBranchLinks.id,
          slug: trainerProfiles.slug,
        })
        .from(trainerBranchLinks)
        .innerJoin(trainerProfiles, eq(trainerProfiles.id, trainerBranchLinks.trainerProfileId))
        .where(
          and(
            eq(trainerBranchLinks.clubBranchId, club.profileId),
            inArray(trainerBranchLinks.status, ["active", "inactive"]),
            isNull(trainerProfiles.deletedAt),
            listedTrainer(trainerProfiles.slug),
          ),
        );
      if (!sameTrainerSlugs(rows.map((row) => row.slug), data.slugs)) {
        throw new AuthError("Порядок тренеров не совпал со списком клуба.", "VALIDATION");
      }
      const bySlug = new Map(rows.map((row) => [row.slug, row.id]));
      await getDb().transaction(async (tx) => {
        for (const [index, slug] of data.slugs.entries()) {
          const id = bySlug.get(slug);
          if (!id) continue;
          await tx
            .update(trainerBranchLinks)
            .set({ sortOrder: index + 1, updatedAt: new Date() })
            .where(eq(trainerBranchLinks.id, id));
        }
      });
      await rememberClubRevision(club.profileId, {
        actorUserId: context.user.id,
        source: isStaff(context.user.roles) ? "admin" : "cabinet",
      });
      await writeLog({
        level: "info",
        domain: "form",
        action: "club.trainer",
        outcome: "success",
        message: "Порядок тренеров клуба сохранён",
        actorUserId: context.user.id,
        target: club.slug,
        route: "/me/clubs/$slug",
        context: { count: data.slugs.length },
      });
      return { ok: true as const };
    } catch (error) {
      logCaught("form", "club.trainer", error, {
        actorUserId: context.user.id,
        target: club.slug,
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось сохранить порядок тренеров.", "VALIDATION");
    }
  });

export const searchClubTrainersFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: slugSchema,
      query: z.string().trim().min(2, "Введите хотя бы 2 буквы.").max(80, "Слишком длинный запрос."),
    }),
  )
  .handler(async ({ data, context }): Promise<ClubTrainerCard[]> => {
    const club = await clubBySlug(data.slug);
    if (!club) throw new AuthError("Клуб не найден.", "VALIDATION");
    await assertCanManage(club.profileId, context.user);
    const needle = `%${data.query.replace(/[%_\\]/g, "")}%`;
    const rows = await getDb()
      .select({
        ...trainerColumns,
        ownerUserId: trainerProfiles.ownerUserId,
        verified: trainerProfiles.verified,
        emailVerifiedAt: users.emailVerifiedAt,
        phoneVerifiedAt: users.phoneVerifiedAt,
      })
      .from(trainerProfiles)
      .leftJoin(users, eq(users.id, trainerProfiles.ownerUserId))
      .where(
        and(
          eq(trainerProfiles.status, "published"),
          isNull(trainerProfiles.deletedAt),
          listedTrainer(trainerProfiles.slug),
          or(
            ilike(trainerProfiles.fullName, needle),
            ilike(trainerProfiles.firstName, needle),
            ilike(trainerProfiles.lastName, needle),
            ilike(trainerProfiles.slug, needle),
          ),
          ne(trainerProfiles.createdSource, "branch_created"),
          sql`not exists (
            select 1 from club_account_trainers bind
            inner join club_memberships owner
              on owner.user_id = bind.owner_user_id
             and owner.role = 'owner'
             and owner.status = 'active'
            where bind.trainer_profile_id = ${trainerProfiles.id}
              and owner.profile_id = ${club.profileId}
              and bind.status in ('active', 'pending')
          )`,
        ),
      )
      .orderBy(asc(trainerProfiles.fullName))
      .limit(8);
    return rows.map((row) => {
      const ready = trainerAccountReady(row);
      return {
        ...cardFrom(row),
        canBind: canProposeClubLink(row.createdSource, row.status, row.ownerUserId) && ready,
        canMessage: ready,
        bindBlock: clubBindBlockReason({
          createdSource: row.createdSource,
          status: row.status,
          ownerUserId: row.ownerUserId,
          accountReady: ready,
        }),
      };
    });
  });

export const addClubTrainerFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: slugSchema,
      trainerSlug: z
        .string()
        .trim()
        .regex(/^[a-z0-9._-]{1,80}$/),
    }),
  )
  .handler(async ({ data, context }) => {
    const club = await clubBySlug(data.slug);
    if (!club) throw new AuthError("Клуб не найден.", "VALIDATION");
    await assertCanManage(club.profileId, context.user);
    const { proposeClubLink } = await import("./club-link.server");
    return proposeClubLink(context.user, { clubSlug: data.slug, trainerSlug: data.trainerSlug });
  });

export const removeClubTrainerFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: slugSchema,
      trainerSlug: z
        .string()
        .trim()
        .regex(/^[a-z0-9._-]{1,80}$/),
    }),
  )
  .handler(async ({ data, context }) => {
    const club = await clubBySlug(data.slug);
    if (!club) throw new AuthError("Клуб не найден.", "VALIDATION");
    await assertCanManage(club.profileId, context.user);
    const [trainer] = await getDb()
      .select({ id: trainerProfiles.id, slug: trainerProfiles.slug, createdSource: trainerProfiles.createdSource })
      .from(trainerProfiles)
      .where(eq(trainerProfiles.slug, data.trainerSlug))
      .limit(1);
    if (!trainer) throw new AuthError("Тренер не найден.", "VALIDATION");
    try {
      await unpinTrainerFromHall(trainer.id, club.profileId);
      await rememberClubRevision(club.profileId, {
        actorUserId: context.user.id,
        source: isStaff(context.user.roles) ? "admin" : "cabinet",
      });
      await writeLog({
        level: "info",
        domain: "form",
        action: "club.trainer",
        outcome: "success",
        message: "Тренер убран из клуба",
        actorUserId: context.user.id,
        target: `${club.slug}/${trainer.slug}`,
        route: "/me/clubs/$slug",
      });
      return { ok: true as const };
    } catch (error) {
      logCaught("form", "club.trainer", error, {
        actorUserId: context.user.id,
        target: `${club.slug}/${data.trainerSlug}`,
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось убрать тренера.", "VALIDATION");
    }
  });

export const listPinnableClubTrainersFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: slugSchema }))
  .handler(async ({ data, context }): Promise<ClubTrainerCard[]> => {
    const club = await clubBySlug(data.slug);
    if (!club) throw new AuthError("Клуб не найден.", "VALIDATION");
    await assertCanManage(club.profileId, context.user);
    const ownerUserId = await ownerIdOfHall(club.profileId);
    if (!ownerUserId) return [];
    const owned = await getDb()
      .select(trainerColumns)
      .from(trainerProfiles)
      .where(
        and(
          eq(trainerProfiles.ownerUserId, ownerUserId),
          eq(trainerProfiles.createdSource, "branch_created"),
          isNull(trainerProfiles.deletedAt),
          listedTrainer(trainerProfiles.slug),
          sql`not exists (
            select 1 from trainer_branch_links link
            where link.trainer_profile_id = ${trainerProfiles.id}
              and link.club_branch_id = ${club.profileId}
              and link.status in ('active', 'inactive')
          )`,
        ),
      )
      .orderBy(asc(trainerProfiles.fullName));
    const linked = await getDb()
      .select(trainerColumns)
      .from(clubAccountTrainers)
      .innerJoin(trainerProfiles, eq(trainerProfiles.id, clubAccountTrainers.trainerProfileId))
      .where(
        and(
          eq(clubAccountTrainers.ownerUserId, ownerUserId),
          eq(clubAccountTrainers.status, "active"),
          ne(trainerProfiles.createdSource, "branch_created"),
          isNull(trainerProfiles.deletedAt),
          listedTrainer(trainerProfiles.slug),
          sql`not exists (
            select 1 from trainer_branch_links link
            where link.trainer_profile_id = ${trainerProfiles.id}
              and link.club_branch_id = ${club.profileId}
              and link.status in ('active', 'inactive')
          )`,
        ),
      )
      .orderBy(asc(trainerProfiles.fullName));
    return [...owned, ...linked].map((row) => cardFrom({ ...row, linkStatus: "active" }));
  });

export const pinClubTrainerFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: slugSchema,
      trainerSlug: z
        .string()
        .trim()
        .regex(/^[a-z0-9._-]{1,80}$/),
    }),
  )
  .handler(async ({ data, context }) => {
    const club = await clubBySlug(data.slug);
    if (!club) throw new AuthError("Клуб не найден.", "VALIDATION");
    await assertCanManage(club.profileId, context.user);
    const ownerUserId = await ownerIdOfHall(club.profileId);
    if (!ownerUserId) throw new AuthError("Клуб не найден.", "VALIDATION");
    const [trainer] = await getDb()
      .select({
        id: trainerProfiles.id,
        slug: trainerProfiles.slug,
        createdSource: trainerProfiles.createdSource,
        ownerUserId: trainerProfiles.ownerUserId,
      })
      .from(trainerProfiles)
      .where(eq(trainerProfiles.slug, data.trainerSlug))
      .limit(1);
    if (!trainer) throw new AuthError("Тренер не найден.", "VALIDATION");
    await assertMayPin({ ownerUserId, trainer });
    try {
      await pinTrainerToHall({
        trainerId: trainer.id,
        clubBranchId: club.profileId,
        source: "branch_added",
      });
      await rememberClubRevision(club.profileId, {
        actorUserId: context.user.id,
        source: isStaff(context.user.roles) ? "admin" : "cabinet",
      });
      await writeLog({
        level: "info",
        domain: "form",
        action: "club.trainer",
        outcome: "success",
        message: "Тренер указан на странице клуба",
        actorUserId: context.user.id,
        target: `${club.slug}/${trainer.slug}`,
        route: "/me/clubs/$slug",
      });
      return { ok: true as const };
    } catch (error) {
      logCaught("form", "club.trainer", error, {
        actorUserId: context.user.id,
        target: `${club.slug}/${data.trainerSlug}`,
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось указать тренера на странице клуба.", "VALIDATION");
    }
  });

export const setClubTrainerHallActivityFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: slugSchema,
      trainerSlug: z
        .string()
        .trim()
        .regex(/^[a-z0-9._-]{1,80}$/),
      active: z.boolean(),
    }),
  )
  .handler(async ({ data, context }) => {
    const club = await clubBySlug(data.slug);
    if (!club) throw new AuthError("Клуб не найден.", "VALIDATION");
    await assertCanManage(club.profileId, context.user);
    const [trainer] = await getDb()
      .select({
        id: trainerProfiles.id,
        slug: trainerProfiles.slug,
        createdSource: trainerProfiles.createdSource,
      })
      .from(trainerProfiles)
      .where(eq(trainerProfiles.slug, data.trainerSlug))
      .limit(1);
    if (!trainer) throw new AuthError("Тренер не найден.", "VALIDATION");
    if (trainer.createdSource === "branch_created") {
      throw new AuthError("Активность клубной карточки меняет публикация страницы.", "VALIDATION");
    }
    try {
      await setHallPinActivity({
        trainerId: trainer.id,
        clubBranchId: club.profileId,
        active: data.active,
      });
      await rememberClubRevision(club.profileId, {
        actorUserId: context.user.id,
        source: isStaff(context.user.roles) ? "admin" : "cabinet",
      });
      await writeLog({
        level: "info",
        domain: "form",
        action: "club.trainer",
        outcome: "success",
        message: data.active
          ? "Самостоятельный тренер снова активен на странице клуба"
          : "Самостоятельный тренер снят с активности на странице клуба",
        actorUserId: context.user.id,
        target: `${club.slug}/${trainer.slug}`,
        route: "/me/clubs/$slug",
      });
      return { ok: true as const, active: data.active };
    } catch (error) {
      logCaught("form", "club.trainer", error, {
        actorUserId: context.user.id,
        target: `${club.slug}/${data.trainerSlug}`,
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось сменить активность тренера.", "VALIDATION");
    }
  });
