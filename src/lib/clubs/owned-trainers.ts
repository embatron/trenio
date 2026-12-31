import { randomBytes } from "node:crypto";
import { access, copyFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";

import { createServerFn } from "@tanstack/react-start";
import { and, asc, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import { z } from "zod";

import { requireAuthMiddleware } from "@/auth/middleware";
import { consumeRateLimit, RATE_LIMITED_MESSAGE } from "@/auth/rate-limit";
import { normalizeEmail } from "@/auth/password";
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
  firstOwnerHall,
  pinTrainerToHall,
  writeAccountBind,
} from "./account-bind.server";
import { AuthError } from "@/lib/auth/errors";
import { isReservedAccountEmail, visibleAccountEmail } from "@/lib/auth/pending-email";
import { storedBelarusPhone } from "@/lib/auth/phone";
import { isStaff } from "@/lib/auth/roles";
import { readCertificates, type TrainerCertificate } from "@/lib/catalog/certificate-file";
import { editorHtml, reviewPlainText, sanitizeReviewHtml } from "@/lib/catalog/review-html";
import { trainerSportsFromSlugs } from "@/lib/catalog/sport-taxonomy";
import { trainerAccountReady } from "@/lib/catalog/trainer-verified";
import { canonicalThreadsUrl } from "@/lib/catalog/threads-url";
import { mirrorTrainingPlace } from "@/lib/geo/resolve";
import { placesFromProfile, type TrainerPlace } from "@/lib/geo/schemas";
import { logCaught, writeLog } from "@/lib/log/logger";
import type { ClubCabinetPulse, ClubTableStats } from "@/lib/clubs/pulse";
import { clubSlugBase, CLUB_PATH_SLUG } from "./model";
import type { ClubOwnedTrainer } from "./owned-trainer-rows";
import { rememberClubRevision } from "./revision";
import { clubTrainerHoldOpen } from "./trainer-hold";
import { clubTrainerPlaces, placesFromHallIds } from "./trainer-places";

export type { ClubOwnedTrainer };

const clubSlugSchema = z
  .string()
  .trim()
  .regex(CLUB_PATH_SLUG);
const trainerSlugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9._-]{1,80}$/);

export const clubTrainerCardSchema = z.object({
  firstName: z.string().trim().min(1, "Укажите имя.").max(100, "Имя не длиннее 100 символов."),
  lastName: z.string().trim().max(100, "Фамилия не длиннее 100 символов.").default(""),
  headline: z.string().trim().min(1, "Укажите заголовок.").max(200, "Заголовок не длиннее 200 символов."),
  bio: z.string().trim().max(8000),
  about: z.string().trim().max(8000).default(""),
  sportSlugs: z.array(z.string().trim().min(1).max(40)).min(1, "Выберите хотя бы один вид спорта.").max(5),
  instagram: z.string().trim().max(300).default(""),
  telegram: z.string().trim().max(300).default(""),
  threads: z.string().trim().max(300).default(""),
  email: z.string().trim().max(320).default(""),
  phone: z.string().trim().max(32).default(""),
  hidePhone: z.boolean().default(false),
  hideInstagram: z.boolean().default(false),
  hideTelegram: z.boolean().default(false),
  hideThreads: z.boolean().default(false),
  priceFrom: z.number().int().min(1).max(1_000_000).nullable().default(null),
  experienceYears: z.number().int().min(0).max(80).default(0),
  formats: z.array(z.enum(["individual", "group", "online", "offline"])).max(4).default([]),
  audiences: z.array(z.enum(["adult", "teen", "kid"])).max(3).default([]),
});

export type ClubTrainerDraft = z.infer<typeof clubTrainerCardSchema> & {
  slug: string;
  status: "draft" | "published" | "hidden" | "archived";
  photos: string[];
  certificates: TrainerCertificate[];
  clubSlug: string;
  clubName: string;
  canPublish: boolean;
  city: string;
  district: string;
  places: TrainerPlace[];
};

function fullName(firstName: string, lastName: string) {
  return [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
}

function rosterIdentity(row: {
  firstName: string;
  lastName: string;
  fullName: string;
  verified: boolean;
  emailVerifiedAt: Date | null;
  phoneVerifiedAt: Date | null;
}) {
  return {
    firstName: row.firstName,
    lastName: row.lastName,
    name: row.fullName.trim() || fullName(row.firstName, row.lastName),
    trusted: trainerAccountReady(row),
  };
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

async function managerMayEditTrainer(userId: string, trainerId: string) {
  const halls = await getDb()
    .select({ profileId: trainerBranchLinks.clubBranchId })
    .from(trainerBranchLinks)
    .where(and(eq(trainerBranchLinks.trainerProfileId, trainerId), eq(trainerBranchLinks.status, "active")));
  if (halls.length === 0) return false;
  const [access] = await getDb()
    .select({ id: clubMemberships.id })
    .from(clubMemberships)
    .where(
      and(
        inArray(
          clubMemberships.profileId,
          halls.map((hall) => hall.profileId),
        ),
        eq(clubMemberships.userId, userId),
        eq(clubMemberships.status, "active"),
        eq(clubMemberships.role, "manager"),
      ),
    )
    .limit(1);
  return Boolean(access);
}

async function clubAccountOwnerId(profileId: string, fallback: string) {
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
  return owner?.userId ?? fallback;
}

async function hallsForNewCard(
  userId: string,
  roles: Parameters<typeof isStaff>[0],
  clubSlug?: string,
): Promise<ClubHall[]> {
  if (clubSlug) {
    const club = await manageableClub(userId, roles, clubSlug);
    if (!isStaff(roles) && club.role === "manager") {
      return [{ profileId: club.profileId, slug: club.slug, name: club.name }];
    }
    const halls = await ownerHalls(club.profileId);
    return halls.length > 0 ? halls : [{ profileId: club.profileId, slug: club.slug, name: club.name }];
  }
  const halls = await writerHalls(userId, roles);
  if (halls.length === 0) throw new AuthError("Добавлять тренеров может владелец клуба.", "FORBIDDEN");
  return halls;
}

function trainerCopyName(firstName: string, lastName: string) {
  const suffix = " — копия";
  if (lastName.trim()) {
    return {
      firstName: firstName.trim(),
      lastName: `${lastName.trim().slice(0, 100 - suffix.length).trim()}${suffix}`,
    };
  }
  const base = firstName.trim().slice(0, 100 - suffix.length).trim() || "Тренер";
  return { firstName: `${base}${suffix}`, lastName: "" };
}

async function freeTrainerCopySlug(name: string, city: string) {
  let slug = clubSlugBase(name, city).slice(0, 22).replace(/-+$/g, "") || "trainer";
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const [clash] = await getDb()
      .select({ id: trainerProfiles.id })
      .from(trainerProfiles)
      .where(or(eq(trainerProfiles.slug, slug), eq(trainerProfiles.instagramHandle, slug)))
      .limit(1);
    if (!clash) return slug;
    slug = `${clubSlugBase(name, city).slice(0, 21).replace(/-+$/g, "") || "trainer"}-${randomBytes(2).toString("hex")}`.slice(0, 30);
  }
  throw new AuthError("Не удалось скопировать тренера. Попробуйте ещё раз.", "VALIDATION");
}

async function copyTrainerMedia(toSlug: string, stored: string) {
  const clean = stored.split("?")[0];
  if (!clean.startsWith("/trainers/") || clean.includes("..")) return null;
  const certificate = clean.includes("/certificates/") || clean.includes("/docs/");
  const folder = certificate ? "certificates" : "photos";
  const rawName = path.basename(clean);
  const fileName = certificate ? rawName : `${rawName.replace(/\.[a-z0-9]+$/i, "") || "photo"}.jpg`;
  let next = `/trainers/admin/${toSlug}/${folder}/${fileName}`;
  const fromAbs = path.join(process.cwd(), "public", clean);
  let toAbs = path.join(process.cwd(), "public", next);
  await mkdir(path.dirname(toAbs), { recursive: true });
  try {
    try {
      await access(toAbs);
      const stem = fileName.replace(/\.[a-z0-9]+$/i, "");
      const ext = certificate ? path.extname(fileName) : ".jpg";
      next = `/trainers/admin/${toSlug}/${folder}/${stem}-${randomBytes(2).toString("hex")}${ext}`;
      toAbs = path.join(process.cwd(), "public", next);
    } catch {
      // The destination name is free.
    }
    if (!certificate) {
      const { writeImageSet } = await import("@/lib/images/store");
      await writeImageSet(await readFile(fromAbs), toAbs);
    } else {
      await copyFile(fromAbs, toAbs);
      const { storeCertificatePreviews } = await import("@/lib/catalog/certificate-preview.server");
      await storeCertificatePreviews(next);
    }
    return next;
  } catch {
    return null;
  }
}

async function copyableTrainer(
  user: { id: string; roles: Parameters<typeof isStaff>[0] },
  slug: string,
) {
  const [row] = await getDb()
    .select()
    .from(trainerProfiles)
    .where(
      and(
        eq(trainerProfiles.slug, slug),
        eq(trainerProfiles.createdSource, "branch_created"),
        isNull(trainerProfiles.deletedAt),
      ),
    )
    .limit(1);
  if (!row) throw new AuthError("Этот тренер не относится к вашему клубу.", "VALIDATION");
  if (isStaff(user.roles) || row.ownerUserId === user.id) return row;
  const halls = await getDb()
    .select({ profileId: trainerBranchLinks.clubBranchId })
    .from(trainerBranchLinks)
    .where(and(eq(trainerBranchLinks.trainerProfileId, row.id), eq(trainerBranchLinks.status, "active")));
  if (halls.length === 0) throw new AuthError("Копировать тренера может владелец или менеджер.", "FORBIDDEN");
  const [access] = await getDb()
    .select({ id: clubMemberships.id })
    .from(clubMemberships)
    .where(
      and(
        inArray(
          clubMemberships.profileId,
          halls.map((hall) => hall.profileId),
        ),
        eq(clubMemberships.userId, user.id),
        eq(clubMemberships.status, "active"),
        or(eq(clubMemberships.role, "owner"), eq(clubMemberships.role, "manager")),
      ),
    )
    .limit(1);
  if (!access) throw new AuthError("Копировать тренера может владелец или менеджер.", "FORBIDDEN");
  return row;
}

async function manageableClubTrainer(
  user: { id: string; roles: Parameters<typeof isStaff>[0] },
  slug: string,
) {
  const [row] = await getDb()
    .select()
    .from(trainerProfiles)
    .where(
      and(
        eq(trainerProfiles.slug, slug),
        eq(trainerProfiles.createdSource, "branch_created"),
        isNull(trainerProfiles.deletedAt),
      ),
    )
    .limit(1);
  if (!row) throw new AuthError("Этот тренер не относится к вашему клубу.", "VALIDATION");
  if (isStaff(user.roles) || row.ownerUserId === user.id) return row;
  if (await managerMayEditTrainer(user.id, row.id)) return row;
  throw new AuthError("Менять статус может клуб или сотрудник.", "FORBIDDEN");
}

async function memberHallIds(userId: string) {
  const rows = await getDb()
    .select({ profileId: clubMemberships.profileId })
    .from(clubMemberships)
    .where(and(eq(clubMemberships.userId, userId), eq(clubMemberships.status, "active")));
  return rows.map((row) => row.profileId);
}

async function linkedTrainerReadable(
  user: { id: string; roles: Parameters<typeof isStaff>[0] },
  trainerId: string,
) {
  if (isStaff(user.roles)) return true;
  const halls = await memberHallIds(user.id);
  if (halls.length === 0) return false;
  const owners = await getDb()
    .select({ userId: clubMemberships.userId })
    .from(clubMemberships)
    .where(
      and(
        inArray(clubMemberships.profileId, halls),
        eq(clubMemberships.role, "owner"),
        eq(clubMemberships.status, "active"),
      ),
    );
  const ownerIds = [...new Set(owners.map((row) => row.userId))];
  if (ownerIds.length === 0) return false;
  const [bind] = await getDb()
    .select({ id: clubAccountTrainers.id })
    .from(clubAccountTrainers)
    .where(
      and(
        eq(clubAccountTrainers.trainerProfileId, trainerId),
        inArray(clubAccountTrainers.ownerUserId, ownerIds),
        eq(clubAccountTrainers.status, "active"),
      ),
    )
    .limit(1);
  if (bind) return true;
  const [pin] = await getDb()
    .select({ id: trainerBranchLinks.id })
    .from(trainerBranchLinks)
    .where(
      and(
        eq(trainerBranchLinks.trainerProfileId, trainerId),
        inArray(trainerBranchLinks.clubBranchId, halls),
        inArray(trainerBranchLinks.status, ["active", "inactive"]),
      ),
    )
    .limit(1);
  return Boolean(pin);
}

/** A club-created card this account keeps, or an independent trainer bound or pinned to the club. */
async function readableClubTrainer(
  user: { id: string; roles: Parameters<typeof isStaff>[0] },
  slug: string,
) {
  const [row] = await getDb()
    .select()
    .from(trainerProfiles)
    .where(and(eq(trainerProfiles.slug, slug), isNull(trainerProfiles.deletedAt)))
    .limit(1);
  if (!row) throw new AuthError("Этот тренер не относится к вашему клубу.", "VALIDATION");
  if (row.createdSource === "branch_created") {
    if (isStaff(user.roles) || row.ownerUserId === user.id) return row;
    if (await managerMayEditTrainer(user.id, row.id)) return row;
    throw new AuthError("Этот тренер не относится к вашему клубу.", "VALIDATION");
  }
  if (await linkedTrainerReadable(user, row.id)) return row;
  throw new AuthError("Этот тренер не относится к вашему клубу.", "VALIDATION");
}

async function clubReadableTrainerRows(user: { id: string; roles: Parameters<typeof isStaff>[0] }) {
  const db = getDb();
  const owned = await db
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      fullName: trainerProfiles.fullName,
    })
    .from(trainerProfiles)
    .where(
      and(
        eq(trainerProfiles.createdSource, "branch_created"),
        isNull(trainerProfiles.deletedAt),
        eq(trainerProfiles.ownerUserId, user.id),
      ),
    );
  const managerHalls = await db
    .select({ profileId: clubMemberships.profileId })
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.userId, user.id),
        eq(clubMemberships.role, "manager"),
        eq(clubMemberships.status, "active"),
      ),
    );
  const managed = managerHalls.length
    ? await db
        .select({
          id: trainerProfiles.id,
          slug: trainerProfiles.slug,
          firstName: trainerProfiles.firstName,
          lastName: trainerProfiles.lastName,
          fullName: trainerProfiles.fullName,
        })
        .from(trainerProfiles)
        .innerJoin(
          trainerBranchLinks,
          and(
            eq(trainerBranchLinks.trainerProfileId, trainerProfiles.id),
            eq(trainerBranchLinks.status, "active"),
            inArray(
              trainerBranchLinks.clubBranchId,
              managerHalls.map((hall) => hall.profileId),
            ),
          ),
        )
        .where(and(eq(trainerProfiles.createdSource, "branch_created"), isNull(trainerProfiles.deletedAt)))
    : [];
  const halls = isStaff(user.roles)
    ? (await db.select({ profileId: clubBranches.profileId }).from(clubBranches)).map((row) => row.profileId)
    : await memberHallIds(user.id);
  const owners = halls.length
    ? await db
        .select({ userId: clubMemberships.userId })
        .from(clubMemberships)
        .where(
          and(
            inArray(clubMemberships.profileId, halls),
            eq(clubMemberships.role, "owner"),
            eq(clubMemberships.status, "active"),
          ),
        )
    : [];
  const ownerIds = [...new Set(owners.map((row) => row.userId))];
  const linked = ownerIds.length
    ? await db
        .select({
          id: trainerProfiles.id,
          slug: trainerProfiles.slug,
          firstName: trainerProfiles.firstName,
          lastName: trainerProfiles.lastName,
          fullName: trainerProfiles.fullName,
        })
        .from(clubAccountTrainers)
        .innerJoin(trainerProfiles, eq(trainerProfiles.id, clubAccountTrainers.trainerProfileId))
        .where(
          and(
            inArray(clubAccountTrainers.ownerUserId, ownerIds),
            eq(clubAccountTrainers.status, "active"),
            ne(trainerProfiles.createdSource, "branch_created"),
            isNull(trainerProfiles.deletedAt),
          ),
        )
    : [];
  const pinned = halls.length
    ? await db
        .select({
          id: trainerProfiles.id,
          slug: trainerProfiles.slug,
          firstName: trainerProfiles.firstName,
          lastName: trainerProfiles.lastName,
          fullName: trainerProfiles.fullName,
        })
        .from(trainerBranchLinks)
        .innerJoin(trainerProfiles, eq(trainerProfiles.id, trainerBranchLinks.trainerProfileId))
        .where(
          and(
            inArray(trainerBranchLinks.clubBranchId, halls),
            inArray(trainerBranchLinks.status, ["active", "inactive"]),
            ne(trainerProfiles.createdSource, "branch_created"),
            isNull(trainerProfiles.deletedAt),
          ),
        )
    : [];
  const seen = new Set<string>();
  const rows: Array<{ id: string; slug: string; name: string }> = [];
  for (const row of [...owned, ...managed, ...linked, ...pinned]) {
    if (seen.has(row.slug)) continue;
    seen.add(row.slug);
    rows.push({
      id: row.id,
      slug: row.slug,
      name: row.fullName.trim() || fullName(row.firstName, row.lastName),
    });
  }
  return rows;
}

async function ownedTrainer(
  user: { id: string; roles: Parameters<typeof isStaff>[0] },
  slug: string,
  held = false,
) {
  const [row] = await getDb()
    .select()
    .from(trainerProfiles)
    .where(
      and(
        eq(trainerProfiles.slug, slug),
        eq(trainerProfiles.createdSource, "branch_created"),
        held ? isNotNull(trainerProfiles.deletedAt) : isNull(trainerProfiles.deletedAt),
      ),
    )
    .limit(1);
  if (!row) throw new AuthError("Этот тренер не относится к вашему клубу.", "VALIDATION");
  if (isStaff(user.roles) || row.ownerUserId === user.id) return row;
  if (await managerMayEditTrainer(user.id, row.id)) return row;
  throw new AuthError("Этот тренер не относится к вашему клубу.", "VALIDATION");
}

async function accountCanPublish(userId: string) {
  const [account] = await getDb()
    .select({ emailVerifiedAt: users.emailVerifiedAt, phoneVerifiedAt: users.phoneVerifiedAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return account?.emailVerifiedAt != null || account?.phoneVerifiedAt != null;
}

function storedAbout(value: string) {
  const html = sanitizeReviewHtml(value);
  return reviewPlainText(html) ? [html] : [];
}

function storedEmail(value: string) {
  const email = normalizeEmail(value);
  if (!email) return "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AuthError("Укажите почту вида name@example.com.", "VALIDATION");
  }
  return email;
}

function hideFlags(
  input: z.infer<typeof clubTrainerCardSchema>,
  phone: string,
  threads: string,
) {
  return {
    hidePhone: Boolean(phone) && input.hidePhone,
    hideInstagram: Boolean(input.instagram.trim()) && input.hideInstagram,
    hideTelegram: Boolean(input.telegram.trim()) && input.hideTelegram,
    hideThreads: Boolean(threads) && input.hideThreads,
  };
}

function cleanCard(input: z.infer<typeof clubTrainerCardSchema>) {
  const bio = sanitizeReviewHtml(input.bio);
  if (reviewPlainText(bio).length < 10) {
    throw new AuthError("Напишите, как представить тренера, хотя бы 10 символов.", "VALIDATION");
  }
  const sports = trainerSportsFromSlugs(input.sportSlugs).sports;
  if (sports.length < 1) {
    throw new AuthError("Выберите хотя бы один вид спорта.", "VALIDATION");
  }
  const phone = input.phone.trim() ? storedBelarusPhone(input.phone) : "";
  if (input.phone.trim() && !phone) {
    throw new AuthError("Укажите мобильный номер Беларуси.", "VALIDATION");
  }
  const threads = canonicalThreadsUrl(input.threads);
  if (threads == null) {
    throw new AuthError("Укажите профиль Threads: https://www.threads.com/@имя", "VALIDATION");
  }
  return {
    bio,
    about: storedAbout(input.about),
    sports,
    phone: phone ?? "",
    threads,
    email: storedEmail(visibleAccountEmail(input.email)),
  };
}

async function managerOwnedTrainerRows(userId: string) {
  const halls = await getDb()
    .select({ profileId: clubMemberships.profileId })
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.userId, userId),
        eq(clubMemberships.role, "manager"),
        eq(clubMemberships.status, "active"),
      ),
    );
  if (halls.length === 0) return [];
  return getDb()
    .select({
      slug: trainerProfiles.slug,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      fullName: trainerProfiles.fullName,
      headline: trainerProfiles.headline,
      city: trainerProfiles.city,
      status: trainerProfiles.status,
      verified: trainerProfiles.verified,
      emailVerifiedAt: users.emailVerifiedAt,
      phoneVerifiedAt: users.phoneVerifiedAt,
      avatarPath: trainerProfiles.avatarPath,
      photos: trainerProfiles.photos,
      clubName: clubBranches.name,
      clubSlug: catalogProfiles.slug,
    })
    .from(trainerProfiles)
    .innerJoin(
      trainerBranchLinks,
      and(
        eq(trainerBranchLinks.trainerProfileId, trainerProfiles.id),
        eq(trainerBranchLinks.status, "active"),
        inArray(
          trainerBranchLinks.clubBranchId,
          halls.map((hall) => hall.profileId),
        ),
      ),
    )
    .innerJoin(clubBranches, eq(clubBranches.profileId, trainerBranchLinks.clubBranchId))
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .leftJoin(users, eq(users.id, trainerProfiles.ownerUserId))
    .where(and(eq(trainerProfiles.createdSource, "branch_created"), isNull(trainerProfiles.deletedAt)))
    .orderBy(asc(trainerProfiles.fullName));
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
        verified: trainerProfiles.verified,
        emailVerifiedAt: users.emailVerifiedAt,
        phoneVerifiedAt: users.phoneVerifiedAt,
        avatarPath: trainerProfiles.avatarPath,
        photos: trainerProfiles.photos,
        clubName: clubBranches.name,
        clubSlug: catalogProfiles.slug,
      })
      .from(trainerProfiles)
      .leftJoin(
        trainerBranchLinks,
        and(
          eq(trainerBranchLinks.trainerProfileId, trainerProfiles.id),
          eq(trainerBranchLinks.status, "active"),
        ),
      )
      .leftJoin(clubBranches, eq(clubBranches.profileId, trainerBranchLinks.clubBranchId))
      .leftJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
      .leftJoin(users, eq(users.id, trainerProfiles.ownerUserId))
      .where(
        and(
          eq(trainerProfiles.createdSource, "branch_created"),
          isNull(trainerProfiles.deletedAt),
          eq(trainerProfiles.ownerUserId, context.user.id),
        ),
      )
      .orderBy(asc(trainerProfiles.fullName));
    const managed = rows.length
      ? rows
      : await managerOwnedTrainerRows(context.user.id);
    const fallback = await firstOwnerHall(context.user.id);
    return managed
      .map((row) => ({
        slug: row.slug,
        ...rosterIdentity({
          ...row,
          verified: row.verified ?? false,
          emailVerifiedAt: row.emailVerifiedAt ?? null,
          phoneVerifiedAt: row.phoneVerifiedAt ?? null,
        }),
        photo: (row.photos[0] || row.avatarPath || "").split("?")[0],
        headline: row.headline,
        city: row.city,
        status: row.status,
        clubName: row.clubName ?? "",
        clubSlug: row.clubSlug || fallback?.slug || "",
        kind: "club" as const,
        linkStatus: "active" as const,
      }));
  });

async function deskHall(
  userId: string,
  roles: Parameters<typeof isStaff>[0],
  slug: string,
): Promise<ClubHall> {
  const [hall] = await getDb()
    .select({
      profileId: clubBranches.profileId,
      slug: catalogProfiles.slug,
      name: clubBranches.name,
    })
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(eq(catalogProfiles.slug, slug))
    .limit(1);
  if (!hall) throw new AuthError("Клуб не найден.", "VALIDATION");
  if (isStaff(roles)) return hall;
  const [access] = await getDb()
    .select({ id: clubMemberships.id })
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.profileId, hall.profileId),
        eq(clubMemberships.userId, userId),
        eq(clubMemberships.status, "active"),
      ),
    )
    .limit(1);
  if (!access) throw new AuthError("Клуб не найден.", "FORBIDDEN");
  return hall;
}

function ownedTrainerRow(row: {
  slug: string;
  firstName: string;
  lastName: string;
  fullName: string;
  headline: string;
  city: string;
  status: string;
  verified: boolean;
  emailVerifiedAt: Date | null;
  phoneVerifiedAt: Date | null;
  avatarPath: string;
  photos: string[];
  clubName: string;
  clubSlug: string;
  deletedAt: Date | null;
}): ClubOwnedTrainer {
  return {
    slug: row.slug,
    ...rosterIdentity(row),
    photo: (row.photos[0] || row.avatarPath || "").split("?")[0],
    headline: row.headline,
    city: row.city,
    status: row.deletedAt ? "deleted" : row.status,
    clubName: row.clubName,
    clubSlug: row.clubSlug,
    kind: "club",
    linkStatus: "active",
  };
}

/** Club-created cards and independent trainers of one hall, for the desk table. */
export const listClubDeskTrainersFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: clubSlugSchema }))
  .handler(async ({ data, context }): Promise<ClubOwnedTrainer[]> => {
    try {
      const hall = await deskHall(context.user.id, context.user.roles, data.slug);
      const staff = isStaff(context.user.roles);
      const owned = await getDb()
        .select({
          slug: trainerProfiles.slug,
          firstName: trainerProfiles.firstName,
          lastName: trainerProfiles.lastName,
          fullName: trainerProfiles.fullName,
          headline: trainerProfiles.headline,
          city: trainerProfiles.city,
          status: trainerProfiles.status,
          verified: trainerProfiles.verified,
          emailVerifiedAt: users.emailVerifiedAt,
          phoneVerifiedAt: users.phoneVerifiedAt,
          avatarPath: trainerProfiles.avatarPath,
          photos: trainerProfiles.photos,
          clubName: clubBranches.name,
          clubSlug: catalogProfiles.slug,
          deletedAt: trainerProfiles.deletedAt,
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
        .leftJoin(users, eq(users.id, trainerProfiles.ownerUserId))
        .where(
          staff
            ? and(
                eq(trainerBranchLinks.clubBranchId, hall.profileId),
                eq(trainerProfiles.createdSource, "branch_created"),
              )
            : and(
                eq(trainerBranchLinks.clubBranchId, hall.profileId),
                eq(trainerProfiles.createdSource, "branch_created"),
                isNull(trainerProfiles.deletedAt),
              ),
        )
        .orderBy(asc(trainerProfiles.fullName));
      const linked = await getDb()
        .select({
          slug: trainerProfiles.slug,
          firstName: trainerProfiles.firstName,
          lastName: trainerProfiles.lastName,
          fullName: trainerProfiles.fullName,
          headline: trainerProfiles.headline,
          city: trainerProfiles.city,
          status: trainerProfiles.status,
          verified: trainerProfiles.verified,
          emailVerifiedAt: users.emailVerifiedAt,
          phoneVerifiedAt: users.phoneVerifiedAt,
          avatarPath: trainerProfiles.avatarPath,
          photos: trainerProfiles.photos,
          clubName: clubBranches.name,
          clubSlug: catalogProfiles.slug,
        })
        .from(trainerBranchLinks)
        .innerJoin(trainerProfiles, eq(trainerProfiles.id, trainerBranchLinks.trainerProfileId))
        .innerJoin(clubBranches, eq(clubBranches.profileId, trainerBranchLinks.clubBranchId))
        .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
        .leftJoin(users, eq(users.id, trainerProfiles.ownerUserId))
        .where(
          and(
            eq(trainerBranchLinks.clubBranchId, hall.profileId),
            ne(trainerProfiles.createdSource, "branch_created"),
            isNull(trainerProfiles.deletedAt),
            inArray(trainerBranchLinks.status, ["active", "inactive"]),
          ),
        )
        .orderBy(asc(trainerProfiles.fullName));
      return [
        ...owned
          .filter((row) => !row.deletedAt || (staff && clubTrainerHoldOpen(row.deletedAt)))
          .map((row) =>
            ownedTrainerRow({
              ...row,
              verified: row.verified ?? false,
              emailVerifiedAt: row.emailVerifiedAt ?? null,
              phoneVerifiedAt: row.phoneVerifiedAt ?? null,
            }),
          ),
        ...linked.map((row) => ({
          slug: row.slug,
          ...rosterIdentity({
            ...row,
            verified: row.verified ?? false,
            emailVerifiedAt: row.emailVerifiedAt ?? null,
            phoneVerifiedAt: row.phoneVerifiedAt ?? null,
          }),
          photo: (row.photos[0] || row.avatarPath || "").split("?")[0],
          headline: row.headline,
          city: row.city,
          status: row.status,
          clubName: row.clubName,
          clubSlug: row.clubSlug,
          kind: "independent" as const,
          linkStatus: "active" as const,
        })),
      ];
    } catch (error) {
      logCaught("form", "club.trainer", error, { actorUserId: context.user.id, target: data.slug });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось открыть тренеров клуба.", "VALIDATION");
    }
  });

export const listClubLinkedTrainersFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }): Promise<ClubOwnedTrainer[]> => {
    const halls = await writerHalls(context.user.id, context.user.roles);
    if (halls.length === 0) return [];
    const ownerIds = [...new Set(
      (
        await getDb()
          .select({ userId: clubMemberships.userId })
          .from(clubMemberships)
          .where(
            and(
              inArray(
                clubMemberships.profileId,
                halls.map((hall) => hall.profileId),
              ),
              eq(clubMemberships.role, "owner"),
              eq(clubMemberships.status, "active"),
            ),
          )
      ).map((row) => row.userId),
    )];
    if (ownerIds.length === 0) return [];
    const rows = await getDb()
      .select({
        slug: trainerProfiles.slug,
        firstName: trainerProfiles.firstName,
        lastName: trainerProfiles.lastName,
        fullName: trainerProfiles.fullName,
        headline: trainerProfiles.headline,
        city: trainerProfiles.city,
        status: trainerProfiles.status,
        verified: trainerProfiles.verified,
        emailVerifiedAt: users.emailVerifiedAt,
        phoneVerifiedAt: users.phoneVerifiedAt,
        avatarPath: trainerProfiles.avatarPath,
        photos: trainerProfiles.photos,
        bindStatus: clubAccountTrainers.status,
        clubName: clubBranches.name,
        clubSlug: catalogProfiles.slug,
      })
      .from(clubAccountTrainers)
      .innerJoin(trainerProfiles, eq(trainerProfiles.id, clubAccountTrainers.trainerProfileId))
      .leftJoin(users, eq(users.id, trainerProfiles.ownerUserId))
      .leftJoin(
        trainerBranchLinks,
        and(
          eq(trainerBranchLinks.trainerProfileId, trainerProfiles.id),
          eq(trainerBranchLinks.status, "active"),
          inArray(
            trainerBranchLinks.clubBranchId,
            halls.map((hall) => hall.profileId),
          ),
        ),
      )
      .leftJoin(clubBranches, eq(clubBranches.profileId, trainerBranchLinks.clubBranchId))
      .leftJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
      .where(
        and(
          inArray(clubAccountTrainers.ownerUserId, ownerIds),
          ne(trainerProfiles.createdSource, "branch_created"),
          or(eq(clubAccountTrainers.status, "active"), eq(clubAccountTrainers.status, "pending")),
        ),
      )
      .orderBy(asc(trainerProfiles.fullName));
    const fallback = halls[0];
    return rows.map((row) => ({
      slug: row.slug,
      ...rosterIdentity({
        ...row,
        verified: row.verified ?? false,
        emailVerifiedAt: row.emailVerifiedAt ?? null,
        phoneVerifiedAt: row.phoneVerifiedAt ?? null,
      }),
      photo: (row.photos[0] || row.avatarPath || "").split("?")[0],
      headline: row.headline,
      city: row.city,
      status: row.bindStatus === "pending" ? "pending" : row.status,
      clubName: row.clubName ?? "",
      clubSlug: row.clubSlug || fallback?.slug || "",
      kind: "independent" as const,
      linkStatus: row.bindStatus === "pending" ? "pending" as const : "active" as const,
    }));
  });

export const createClubTrainerFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(clubTrainerCardSchema.extend({ clubSlug: clubSlugSchema.optional() }))
  .handler(async ({ data, context }) => {
    const halls = await hallsForNewCard(context.user.id, context.user.roles, data.clubSlug);
    const club = halls.find((hall) => hall.slug === data.clubSlug) ?? halls[0];
    if (!club) throw new AuthError("Добавлять тренеров может владелец клуба.", "FORBIDDEN");
    const ownerUserId = await clubAccountOwnerId(club.profileId, context.user.id);
    const { bio, about, sports, phone, threads, email } = cleanCard(data);
    const hidden = hideFlags(data, phone, threads);
    const pinHalls = data.clubSlug
      ? halls.filter((hall) => hall.slug === data.clubSlug)
      : ownerUserId !== context.user.id
        ? [club]
        : [];
    const hallPlace = await placesFromHallIds(pinHalls.map((hall) => hall.profileId));
    const city = hallPlace.city;
    const places = hallPlace.places;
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
    const ready = await accountCanPublish(ownerUserId);
    try {
      await getDb().transaction(async (tx) => {
        const [created] = await tx
          .insert(trainerProfiles)
          .values({
            slug,
            instagramHandle: slug,
            sourceUrl: `https://trenio.by/trainers/${slug}`,
            status: ready ? "published" : "draft",
            verified: true,
            claimStatus: "claimed",
            createdSource: "branch_created",
            ownerUserId,
            firstName,
            lastName,
            fullName: name,
            headline: data.headline.trim(),
            bio,
            about,
            sports,
            primarySport: sports[0] ?? null,
            audiences: data.audiences,
            formats: data.formats,
            city,
            citySlug: city ? citySlug(city) : "",
            district: hallPlace.district,
            trainingPlaces: places,
            address: mirror.address,
            addressLat: mirror.addressLat,
            addressLng: mirror.addressLng,
            geocodeStatus: mirror.geocodeStatus,
            priceFrom: data.priceFrom,
            experienceYears: data.experienceYears,
            instagramUrl: data.instagram,
            telegram: data.telegram,
            threads,
            email,
            phone,
            ...hidden,
            claimToken,
            claimPath: `/trainers/claim/${claimToken}`,
            claimedAt: new Date(),
          })
          .returning({ id: trainerProfiles.id });
        await tx.insert(clubAccountTrainers).values({
          ownerUserId,
          trainerProfileId: created.id,
          status: "active",
          source: "branch_added",
        });
      });
      const { grantPlainUserLike } = await import("@/lib/catalog/plain-user-like.server");
      const [created] = await getDb()
        .select({ id: trainerProfiles.id })
        .from(trainerProfiles)
        .where(eq(trainerProfiles.slug, slug))
        .limit(1);
      if (created) await grantPlainUserLike(created.id);
      if (created && pinHalls[0]) {
        await pinTrainerToHall({
          trainerId: created.id,
          clubBranchId: pinHalls[0].profileId,
          source: "branch_added",
        });
        await rememberClubRevision(pinHalls[0].profileId, {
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
    const row = await ownedTrainer(context.user, data.slug);
    const links = await getDb()
      .select({ name: clubBranches.name, slug: catalogProfiles.slug })
      .from(trainerBranchLinks)
      .innerJoin(clubBranches, eq(clubBranches.profileId, trainerBranchLinks.clubBranchId))
      .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
      .where(
        and(eq(trainerBranchLinks.trainerProfileId, row.id), eq(trainerBranchLinks.status, "active")),
      );
    const ownerHall = row.ownerUserId ? await firstOwnerHall(row.ownerUserId) : null;
    const halls = ownerHall ? await ownerHalls(ownerHall.profileId) : [];
    if (data.clubSlug && !halls.some((hall) => hall.slug === data.clubSlug) && !isStaff(context.user.roles)) {
      throw new AuthError("Этот тренер не относится к вашему клубу.", "VALIDATION");
    }
    const requestedHall = data.clubSlug ? halls.find((hall) => hall.slug === data.clubSlug) : null;
    const link = requestedHall
      ? { slug: requestedHall.slug, name: requestedHall.name }
      : links[0] ?? ownerHall;
    const status = row.status === "published" || row.status === "hidden" || row.status === "archived"
      ? row.status
      : "draft";
    return {
      slug: row.slug,
      firstName: row.firstName,
      lastName: row.lastName,
      headline: row.headline,
      bio: row.bio,
      about: editorHtml(row.about),
      sportSlugs: row.sports.map((sport) => sport.slug),
      city: row.city,
      district: row.district,
      places: placesFromProfile(row),
      instagram: row.instagramUrl,
      telegram: row.telegram,
      threads: row.threads,
      email: visibleAccountEmail(row.email),
      phone: row.phone,
      hidePhone: row.hidePhone,
      hideInstagram: row.hideInstagram,
      hideTelegram: row.hideTelegram,
      hideThreads: row.hideThreads,
      priceFrom: row.priceFrom,
      experienceYears: row.experienceYears,
      formats: row.formats,
      audiences: row.audiences,
      status,
      photos: row.photos,
      certificates: readCertificates(row.certificates),
      clubSlug: link?.slug ?? "",
      clubName: link?.name ?? "",
      canPublish: await accountCanPublish(row.ownerUserId ?? context.user.id),
    };
  });

export const saveClubTrainerFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(clubTrainerCardSchema.extend({ slug: trainerSlugSchema }))
  .handler(async ({ data, context }) => {
    const row = await ownedTrainer(context.user, data.slug);
    const { bio, about, sports, phone, threads, email: typedEmail } = cleanCard(data);
    const nextStatus = row.status;
    const email = typedEmail || (isReservedAccountEmail(row.email) ? row.email : "");
    const hidden = hideFlags(data, phone, threads);
    const hallPlace = await clubTrainerPlaces(row.id);
    const city = hallPlace.city;
    const places = hallPlace.places;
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
          about,
          sports,
          primarySport: sports[0] ?? null,
          audiences: data.audiences,
          formats: data.formats,
          city,
          citySlug: city ? citySlug(city) : "",
          district: hallPlace.district,
          trainingPlaces: places,
          address: mirror.address,
          addressLat: mirror.addressLat,
          addressLng: mirror.addressLng,
          geocodeStatus: mirror.geocodeStatus,
          priceFrom: data.priceFrom,
          experienceYears: data.experienceYears,
          status: nextStatus,
          instagramUrl: data.instagram,
          telegram: data.telegram,
          threads,
          email,
          phone,
          ...hidden,
          verified: true,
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
        route: "/me/trainers/$slug",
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
      status: z.enum(["published", "hidden", "archived"]),
    }),
  )
  .handler(async ({ data, context }) => {
    const row = await manageableClubTrainer(context.user, data.slug);
    if (data.status === "published" && !(await accountCanPublish(row.ownerUserId ?? context.user.id))) {
      throw new AuthError("Сначала подтвердите почту или телефон клуба.", "VALIDATION");
    }
    if (data.status === "published" && row.sports.length < 1) {
      throw new AuthError("Выберите вид спорта.", "VALIDATION");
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
      route: "/me/trainers/$slug",
    });
    return { ok: true as const, status: data.status };
  });

/** A new draft with the same card, photos, documents, and halls. */
export const duplicateClubTrainerFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: trainerSlugSchema }))
  .handler(async ({ data, context }) => {
    const limit = await consumeRateLimit(`club-trainer:copy:${context.user.id}`, 60 * 60_000, 10);
    if (!limit.ok) throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    const row = await copyableTrainer(context.user, data.slug);
    const names = trainerCopyName(row.firstName, row.lastName);
    const name = fullName(names.firstName, names.lastName);
    const slug = await freeTrainerCopySlug(name, row.city);
    const photos: string[] = [];
    for (const photo of row.photos) {
      const copied = await copyTrainerMedia(slug, photo);
      if (copied) photos.push(copied);
    }
    const certificates: TrainerCertificate[] = [];
    for (const item of readCertificates(row.certificates)) {
      const copied = await copyTrainerMedia(slug, item.path);
      if (copied) certificates.push({ path: copied, caption: item.caption });
    }
    const links = await getDb()
      .select()
      .from(trainerBranchLinks)
      .where(and(eq(trainerBranchLinks.trainerProfileId, row.id), eq(trainerBranchLinks.status, "active")))
      .orderBy(asc(trainerBranchLinks.sortOrder), asc(trainerBranchLinks.createdAt));
    const claimToken = randomBytes(32).toString("base64url");
    try {
      await getDb().transaction(async (tx) => {
        const { stampTrainerRevision } = await import("@/lib/catalog/trainer-revision");
        await stampTrainerRevision(tx, isStaff(context.user.roles) ? "admin" : "cabinet", context.user.id);
        const [created] = await tx
          .insert(trainerProfiles)
          .values({
            slug,
            instagramHandle: slug,
            sourceUrl: `https://trenio.by/trainers/${slug}`,
            status: "draft",
            verified: true,
            claimStatus: "claimed",
            createdSource: "branch_created",
            ownerUserId: row.ownerUserId,
            firstName: names.firstName,
            lastName: names.lastName,
            fullName: name,
            headline: row.headline,
            bio: row.bio,
            about: row.about,
            sports: row.sports,
            primarySport: row.primarySport,
            audiences: row.audiences,
            formats: row.formats,
            city: row.city,
            citySlug: row.citySlug,
            district: row.district,
            trainingPlaces: row.trainingPlaces,
            address: row.address,
            addressLat: row.addressLat,
            addressLng: row.addressLng,
            geocodeStatus: row.geocodeStatus,
            priceFrom: row.priceFrom,
            experienceYears: row.experienceYears,
            instagramUrl: row.instagramUrl,
            telegram: row.telegram,
            threads: row.threads,
            email: row.email,
            phone: row.phone,
            hidePhone: row.hidePhone,
            hideInstagram: row.hideInstagram,
            hideTelegram: row.hideTelegram,
            hideThreads: row.hideThreads,
            photos,
            avatarPath: photos[0] ?? "",
            certificates,
            claimToken,
            claimPath: `/trainers/claim/${claimToken}`,
            claimedAt: new Date(),
          })
          .returning({ id: trainerProfiles.id });
        if (links.length > 0) {
          const { nextClubTrainerSort } = await import("./trainer-sort.server");
          const hallLinks = [];
          for (const link of links) {
            hallLinks.push({
              trainerProfileId: created.id,
              clubBranchId: link.clubBranchId,
              status: "active" as const,
              source: "branch_added" as const,
              isPrimary: link.isPrimary,
              sortOrder: await nextClubTrainerSort(link.clubBranchId),
            });
          }
          await tx.insert(trainerBranchLinks).values(hallLinks);
        }
      });
      const { grantPlainUserLike } = await import("@/lib/catalog/plain-user-like.server");
      const [created] = await getDb()
        .select({ id: trainerProfiles.id })
        .from(trainerProfiles)
        .where(eq(trainerProfiles.slug, slug))
        .limit(1);
      if (created) await grantPlainUserLike(created.id);
      if (created && row.ownerUserId) {
        await writeAccountBind({
          ownerUserId: row.ownerUserId,
          trainerId: created.id,
          status: "active",
          source: "branch_added",
        });
      }
      for (const link of links) {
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
        message: "Клуб скопировал карточку тренера",
        actorUserId: context.user.id,
        target: slug,
        route: "/me/trainers",
      });
      return { ok: true as const, slug };
    } catch (error) {
      logCaught("form", "club.trainer", error, { actorUserId: context.user.id, target: data.slug });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось скопировать тренера. Попробуйте ещё раз.", "VALIDATION");
    }
  });

export const deleteClubTrainerFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: trainerSlugSchema }))
  .handler(async ({ data, context }) => {
    try {
      const row = await ownedTrainer(context.user, data.slug);
      const now = new Date();
      await getDb()
        .update(trainerProfiles)
        .set({
          heldStatus: row.status,
          status: "hidden",
          deletedAt: now,
          updatedAt: now,
        })
        .where(eq(trainerProfiles.id, row.id));
      await writeLog({
        level: "info",
        domain: "form",
        action: "club.trainer",
        outcome: "success",
        message: "Клуб удалил карточку тренера",
        actorUserId: context.user.id,
        target: row.slug,
        route: "/me/trainers/$slug",
        context: { holdMonths: 6 },
      });
      return { ok: true as const };
    } catch (error) {
      logCaught("form", "club.trainer", error, { actorUserId: context.user.id, target: data.slug });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось удалить карточку.", "VALIDATION");
    }
  });

export const restoreClubTrainerFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: trainerSlugSchema }))
  .handler(async ({ data, context }) => {
    try {
      if (!isStaff(context.user.roles)) {
        throw new AuthError("Вернуть карточку может сотрудник.", "FORBIDDEN");
      }
      const row = await ownedTrainer(context.user, data.slug, true);
      if (!clubTrainerHoldOpen(row.deletedAt)) {
        throw new AuthError("Срок хранения этой карточки уже истёк.", "VALIDATION");
      }
      const next =
        row.heldStatus === "published" ||
        row.heldStatus === "hidden" ||
        row.heldStatus === "archived" ||
        row.heldStatus === "draft"
          ? row.heldStatus
          : "hidden";
      await getDb()
        .update(trainerProfiles)
        .set({
          status: next,
          heldStatus: null,
          deletedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(trainerProfiles.id, row.id));
      await writeLog({
        level: "info",
        domain: "form",
        action: "club.trainer",
        outcome: "success",
        message: "Сотрудник вернул карточку тренера",
        actorUserId: context.user.id,
        target: row.slug,
        route: "/admin/clubs/$slug/trainers",
      });
      return { ok: true as const };
    } catch (error) {
      logCaught("form", "club.trainer", error, { actorUserId: context.user.id, target: data.slug });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось вернуть карточку.", "VALIDATION");
    }
  });

/** Pulse, clicks, and bookings for a club-created card or an actively linked trainer. */
export const getClubTrainerPulseFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: trainerSlugSchema }))
  .handler(async ({ data, context }): Promise<ClubCabinetPulse> => {
    const row = await readableClubTrainer(context.user, data.slug);
    const { loadClubTrainerPulse } = await import("./trainer-pulse.server");
    return loadClubTrainerPulse(
      { id: row.id, slug: row.slug, ownerUserId: row.ownerUserId },
      context.user.id,
    );
  });

export const getClubTrainerStatsFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: trainerSlugSchema }))
  .handler(async ({ data, context }) => {
    const row = await readableClubTrainer(context.user, data.slug);
    const { loadClubTrainerPulse } = await import("./trainer-pulse.server");
    const pulse = await loadClubTrainerPulse(
      { id: row.id, slug: row.slug, ownerUserId: row.ownerUserId },
      context.user.id,
    );
    return {
      trainer: {
        slug: row.slug,
        name: row.fullName.trim() || fullName(row.firstName, row.lastName),
      },
      pulse,
    };
  });

export const listClubTrainerTableStatsFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }): Promise<ClubTableStats[]> => {
    const rows = await clubReadableTrainerRows(context.user);
    const { listClubTrainerTableStats } = await import("./trainer-pulse.server");
    return listClubTrainerTableStats(rows, context.user.id);
  });

export const listClubTrainerStatsPeersFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    const rows = await clubReadableTrainerRows(context.user);
    return rows
      .map((row) => ({ slug: row.slug, name: row.name }))
      .sort((left, right) => left.name.localeCompare(right.name, "ru"));
  });

export type { TrainerPlace };
