import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import { createServerFn } from "@tanstack/react-start";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";

import { consumeRateLimit, RATE_LIMITED_MESSAGE } from "@/auth/rate-limit";
import { normalizeEmail } from "@/auth/password";
import { optionalAuthMiddleware, requireAuthMiddleware } from "@/auth/middleware";
import { formatBelarusPhone } from "@/lib/auth/phone";
import { AuthError } from "@/lib/auth/errors";
import { isStaff } from "@/lib/auth/roles";
import { assertStaff } from "@/lib/admin/access";
import { getDb } from "@/db";
import {
  catalogProfiles,
  clubBranches,
  clubMemberships,
  clubReviews,
  clubSlugAliases,
  contactPoints,
  trainerBranchLinks,
  userFavorites,
  userRoles,
  users,
} from "@/db/schema";
import type { CatalogProfileStatus } from "@/db/schema/catalog-profiles";
import { assertBelarusCity } from "@/lib/catalog/belarus-city.server";
import { cityCatalogByName } from "@/lib/catalog/city-pages";
import { trainerSportsFromSlugs } from "@/lib/catalog/sport-taxonomy";
import { mirrorTrainingPlace, resolveTrainingPlaces } from "@/lib/geo/resolve";
import { clubAboutHtml, reviewPlainText, reviewTextLength } from "@/lib/catalog/review-html";
import { placesFromProfile, placesShape, type TrainerPlace } from "@/lib/geo/schemas";
import { readBlogImage } from "@/lib/blog/document";
import { imagePixelSize, writeImageSet } from "@/lib/images/store";
import { logCaught, writeLog } from "@/lib/log/logger";
import { accountIsClubAdminOnly, clubOwnerContacts } from "./access.server";
import { syncClubCreatedTrainersForHall } from "./trainer-places";
import { noticeBoundTrainersOfSchedule } from "./schedule-notice.server";
import {
  listClubActionViews,
  listClubRevisionViews,
  rememberClubRevision,
} from "./revision";
import { CLUB_REVISION_KEEP } from "./revision-view";
import {
  canOwnerPublishClub,
  ownerMayChangeClubStatus,
  clubRequiredIssues,
  clubNick,
  clubNickIssue,
  clubCabinetStatus,
  CLUB_PATH_SLUG,
  clubNickFromPlace,
  clubNickWithHash,
  CLUB_HEADLINE_MAX,
  CLUB_NAME_MAX,
  normalizeClubPart,
  type ClubContact,
  type ClubRecord,
  type OwnClubRecord,
} from "./model";
import { clubPlanLabel, clubPlanOf, clubPromotionActive } from "./plan";
import {
  ensureClubAccountPlan,
  ownedClubProfileIds,
  withAccountPlan,
} from "./account-plan.server";
import {
  CLUB_GALLERY_LIMIT,
  CLUB_PLACE_LIMIT,
  clubLogoFits,
  MAX_CLUB_SPORTS,
  CLUB_PASS_LIMIT,
  CLUB_PHOTO_CAPTION_MAX,
  CLUB_VIDEO_MAX,
  clubGalleryPhotos,
  clubGroupBlank,
  clubGroupIssue,
  clubGroups,
  clubPassBlank,
  clubPassIssue,
  clubPasses,
  clubPromotions,
  clubQuestionBlank,
  clubQuestionIssue,
  clubQuestions,
  CLUB_GROUP_LIMIT,
  publicClubContacts,
  type ClubPhoto,
  type PublicClubContact,
} from "./rules";

const clubInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Укажите название клуба.")
    .max(CLUB_NAME_MAX, "Название клуба — не длиннее 80 символов."),
  headline: z
    .string()
    .trim()
    .max(CLUB_HEADLINE_MAX, "Заголовок — не длиннее 120 символов.")
    .default(""),
  alias: z.string().trim().max(80).default(""),
  sheetLine: z.string().trim().max(240).default(""),
  type: z.enum(["club", "studio", "section", "gym", "school", "pool", "shared_space"]),
  brandName: z.string().trim().max(160).default(""),
  about: z
    .string()
    .max(24_000)
    .default("")
    .refine((value) => reviewTextLength(value) <= 4000, "Текст «О нас» — не длиннее 4000 символов."),
  city: z.string().trim().min(1, "Выберите город.").max(120),
  onlineOnly: z.boolean().default(false),
  places: placesShape.places.max(CLUB_PLACE_LIMIT, "У клуба один адрес.").default([]),
  sportSlugs: z
    .array(z.string().trim().min(1).max(40))
    .min(1, "Выберите хотя бы одно направление.")
    .max(MAX_CLUB_SPORTS, "Не больше 12 направлений."),
  audiences: z
    .array(z.enum(["adult", "teen", "kid"]))
    .max(3)
    .default([]),
  formats: z
    .array(z.enum(["individual", "group"]))
    .max(2)
    .default([]),
  amenities: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  hours: z.string().trim().max(500).default(""),
  priceFrom: z.number().int().min(1).max(1_000_000).nullable().default(null),
  priceLabel: z.string().trim().max(160).default("разовое занятие"),
  phones: z.array(z.string().trim().max(40)).max(3).default([]),
  website: z.string().trim().max(320).default(""),
  telegram: z.string().trim().max(320).default(""),
  instagram: z.string().trim().max(320).default(""),
  email: z.string().trim().max(320).default(""),
  nick: z.string().trim().max(80).default(""),
  promotions: z.array(z.unknown()).max(6).default([]),
  passes: z.array(z.unknown()).max(CLUB_PASS_LIMIT).default([]),
  groups: z.array(z.unknown()).max(CLUB_GROUP_LIMIT).default([]),
  questions: z.array(z.unknown()).max(8).default([]),
});

type ClubInput = z.infer<typeof clubInputSchema>;
type ClubRow = typeof clubBranches.$inferSelect & typeof catalogProfiles.$inferSelect;

function publicContacts(profileId: string) {
  return getDb()
    .select({
      kind: contactPoints.kind,
      value: contactPoints.value,
      verifiedAt: contactPoints.verifiedAt,
    })
    .from(contactPoints)
    .where(
      and(
        eq(contactPoints.profileId, profileId),
        eq(contactPoints.visibility, "public"),
        or(eq(contactPoints.purpose, "public"), eq(contactPoints.purpose, "booking")),
      ),
    );
}

function clubFromRow(row: ClubRow, contacts: ClubContact[] = []): ClubRecord {
  return {
    id: row.profileId,
    slug: row.slug,
    status: clubCabinetStatus(row.status as CatalogProfileStatus),
    name: row.name,
    headline: row.headline.trim(),
    alias: row.alias.trim(),
    sheetLine: row.sheetLine.trim(),
    type: row.type as ClubRecord["type"],
    brandName: row.brandName,
    about: row.about,
    city: row.city,
    citySlug: row.citySlug,
    district: row.district,
    address: row.address,
    addressLat: row.addressLat,
    addressLng: row.addressLng,
    geocodeStatus: row.geocodeStatus,
    places: clubPlaces(row),
    onlineOnly: row.onlineOnly,
    sports: row.sports ?? [],
    audiences: row.audiences ?? [],
    formats: row.formats ?? [],
    amenities: row.amenities ?? [],
    hours: row.hours,
    priceFrom: row.priceFrom,
    priceLabel: row.priceLabel,
    promotions: clubPromotions(row.promotions, row.slug),
    passes: clubPasses(row.passes),
    groups: clubGroups(row.groups),
    promotionUntil: null,
    plan: clubPlanOf(null),
    questions: clubQuestions(row.questions),
    photos: clubGalleryPhotos(row.photos),
    logoPath: row.logoPath,
    createdSource: row.createdSource,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    contacts,
  };
}

type JoinedClubRow = {
  club_branches: typeof clubBranches.$inferSelect;
  catalog_profiles: typeof catalogProfiles.$inferSelect;
};

function flattenClubRow(row: JoinedClubRow): ClubRow {
  return { ...row.club_branches, ...row.catalog_profiles };
}

let clubOffersReady = false;

async function ensureClubOffers() {
  if (clubOffersReady) return;
  const db = getDb();
  await db.execute(sql`ALTER TABLE club_branches ADD COLUMN IF NOT EXISTS promotions jsonb NOT NULL DEFAULT '[]'::jsonb`);
  await db.execute(sql`ALTER TABLE club_branches ADD COLUMN IF NOT EXISTS passes jsonb NOT NULL DEFAULT '[]'::jsonb`);
  await db.execute(sql`ALTER TABLE club_branches ADD COLUMN IF NOT EXISTS headline varchar(160) NOT NULL DEFAULT ''`);
  await db.execute(sql`ALTER TABLE club_branches ADD COLUMN IF NOT EXISTS sheet_line varchar(240) NOT NULL DEFAULT ''`);
  await db.execute(sql`ALTER TABLE club_branches ADD COLUMN IF NOT EXISTS alias varchar(80) NOT NULL DEFAULT ''`);
  await ensureClubAccountPlan();
  await db.execute(sql`ALTER TABLE club_branches ADD COLUMN IF NOT EXISTS questions jsonb NOT NULL DEFAULT '[]'::jsonb`);
  await db.execute(sql`ALTER TABLE club_branches ADD COLUMN IF NOT EXISTS groups jsonb NOT NULL DEFAULT '[]'::jsonb`);
  clubOffersReady = true;
}

/** Drop paid copy unless the inclusive Minsk day still covers today. The date itself stays off the public page. Promotions stay off the public page. */

function forPublic(club: ClubRecord): ClubRecord {
  if (clubPromotionActive(club.promotionUntil)) return { ...club, promotionUntil: null, promotions: [] };
  return { ...club, promotionUntil: null, promotions: [], questions: [] };
}

async function withPublicLikeCounts(clubs: ClubRecord[]): Promise<ClubRecord[]> {
  const { clubLikeCounts } = await import("./pulse.server");
  const counts = await clubLikeCounts(clubs.map((club) => club.id));
  return clubs.map((club) => ({ ...club, likeCount: counts.get(club.id) ?? 0 }));
}

async function clubRowBySlug(slug: string) {
  await ensureClubOffers();
  const [row] = await getDb()
    .select()
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(eq(catalogProfiles.slug, slug))
    .limit(1);
  if (row) return flattenClubRow(row);
  const [alias] = await getDb()
    .select({ profileId: clubSlugAliases.profileId })
    .from(clubSlugAliases)
    .where(eq(clubSlugAliases.slug, slug))
    .limit(1);
  if (!alias) return undefined;
  const [current] = await getDb()
    .select()
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(eq(catalogProfiles.id, alias.profileId))
    .limit(1);
  return current ? flattenClubRow(current) : undefined;
}

async function clubNickTaken(nick: string, profileId = "") {
  if (nick === "new") return true;
  const [profile] = await getDb()
    .select({ id: catalogProfiles.id })
    .from(catalogProfiles)
    .where(eq(catalogProfiles.slug, nick))
    .limit(1);
  if (profile && profile.id !== profileId) return true;
  const [alias] = await getDb()
    .select({ profileId: clubSlugAliases.profileId })
    .from(clubSlugAliases)
    .where(eq(clubSlugAliases.slug, nick))
    .limit(1);
  return Boolean(alias && alias.profileId !== profileId);
}

async function freeClubNick(name: string, city: string, address: string) {
  const base = clubNick(name);
  if (!(await clubNickTaken(base))) return base;
  const placed = clubNickFromPlace(name, city, address);
  if (placed !== base && !(await clubNickTaken(placed))) return placed;
  throw new AuthError("Этот ник уже занят.", "VALIDATION");
}

async function freeCopyNick(placed: string) {
  if (!(await clubNickTaken(placed))) return placed;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const next = clubNickWithHash(placed, randomBytes(3).toString("hex"));
    if (!(await clubNickTaken(next))) return next;
  }
  throw new AuthError("Не удалось скопировать клуб. Попробуйте ещё раз.", "VALIDATION");
}

async function chosenClubNick(name: string, city: string, address: string, typed: string) {
  const nick = typed.trim().toLowerCase();
  if (!nick) return freeClubNick(name, city, address);
  const issue = clubNickIssue(nick);
  if (issue) throw new AuthError(issue, "VALIDATION");
  if (await clubNickTaken(nick)) throw new AuthError("Этот ник уже занят.", "VALIDATION");
  return nick;
}

function clubAddressOf(input: { places: Array<{ address: string }> }) {
  return input.places.find((place) => place.address.trim())?.address ?? "";
}

function rewriteClubPath(value: string, from: string, to: string) {
  return value
    .split(`/images/clubs/${from}/`)
    .join(`/images/clubs/${to}/`)
    .split(`/videos/clubs/${from}/`)
    .join(`/videos/clubs/${to}/`);
}

async function moveClubFolder(kind: "images" | "videos", from: string, to: string) {
  const root = path.join(process.cwd(), "public", kind, "clubs");
  try {
    await rename(path.join(root, from), path.join(root, to));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

async function renameClubNick(row: ClubRow, next: string) {
  const issue = clubNickIssue(next);
  if (issue) throw new AuthError(issue, "VALIDATION");
  const nick = next.trim().toLowerCase();
  if (nick === row.slug) return nick;
  if (await clubNickTaken(nick, row.profileId)) throw new AuthError("Этот ник уже занят.", "VALIDATION");
  await moveClubFolder("images", row.slug, nick);
  try {
    await moveClubFolder("videos", row.slug, nick);
  } catch (error) {
    await moveClubFolder("images", nick, row.slug);
    throw error;
  }
  const photos = clubGalleryPhotos(row.photos).map((photo) => ({
    ...photo,
    path: rewriteClubPath(photo.path, row.slug, nick),
  }));
  const promotions = (row.promotions ?? []).map((item) => ({
    ...item,
    image: rewriteClubPath(item.image ?? "", row.slug, nick),
  }));
  try {
    await getDb().transaction(async (tx) => {
      await tx.update(catalogProfiles).set({ slug: nick, updatedAt: new Date() }).where(eq(catalogProfiles.id, row.profileId));
      await tx
        .update(clubBranches)
        .set({
          photos,
          promotions,
          logoPath: rewriteClubPath(row.logoPath, row.slug, nick),
          updatedAt: new Date(),
        })
        .where(eq(clubBranches.profileId, row.profileId));
      await tx.update(clubReviews).set({ clubSlug: nick }).where(eq(clubReviews.clubSlug, row.slug));
      await tx
        .update(userFavorites)
        .set({ targetSlug: nick })
        .where(and(eq(userFavorites.targetType, "club"), eq(userFavorites.targetSlug, row.slug)));
      await tx.delete(clubSlugAliases).where(and(eq(clubSlugAliases.profileId, row.profileId), eq(clubSlugAliases.slug, nick)));
      await tx.insert(clubSlugAliases).values({ slug: row.slug, profileId: row.profileId }).onConflictDoNothing();
    });
  } catch (error) {
    await moveClubFolder("images", nick, row.slug);
    await moveClubFolder("videos", nick, row.slug);
    throw error;
  }
  return nick;
}

async function clubAccountReady(profileId: string) {
  const ready = await clubReadyIds([profileId]);
  return ready.has(profileId);
}

/** Owner confirmed a mailbox or a Belarus mobile. Same either-or rule as a trainer. */
async function clubReadyIds(profileIds: string[]) {
  const ids = [...new Set(profileIds.filter(Boolean))];
  if (ids.length === 0) return new Set<string>();
  const rows = await getDb()
    .select({
      profileId: clubMemberships.profileId,
      emailVerifiedAt: users.emailVerifiedAt,
      phoneVerifiedAt: users.phoneVerifiedAt,
    })
    .from(clubMemberships)
    .innerJoin(users, eq(users.id, clubMemberships.userId))
    .where(
      and(
        inArray(clubMemberships.profileId, ids),
        eq(clubMemberships.role, "owner"),
        eq(clubMemberships.status, "active"),
      ),
    );
  return new Set(
    rows
      .filter((row) => row.emailVerifiedAt != null || row.phoneVerifiedAt != null)
      .map((row) => row.profileId),
  );
}

async function withClubTrust(clubs: ClubRecord[]): Promise<ClubRecord[]> {
  const ready = await clubReadyIds(clubs.map((club) => club.id));
  return clubs.map((club) => ({ ...club, trusted: ready.has(club.id) }));
}

async function membership(profileId: string, userId: string) {
  const [row] = await getDb()
    .select()
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.profileId, profileId),
        eq(clubMemberships.userId, userId),
        eq(clubMemberships.status, "active"),
      ),
    )
    .limit(1);
  return row;
}

async function assertClubRead(
  profileId: string,
  user: { id: string; roles: Parameters<typeof isStaff>[0] } | null,
) {
  if (user && isStaff(user.roles)) return { role: "owner" as const };
  if (!user) throw new AuthError("Клуб не найден.", "VALIDATION");
  const access = await membership(profileId, user.id);
  if (!access) throw new AuthError("Клуб не найден.", "VALIDATION");
  return { role: access.role };
}

/** Public page flags. A guest gets none of them. Staff edit on the admin path. */
async function clubPageViewer(
  profileId: string,
  user: { id: string; roles: Parameters<typeof isStaff>[0] } | null,
) {
  if (!user) return { viewerCanEdit: false, viewerStaff: false, viewerMember: false };
  const staff = isStaff(user.roles);
  const access = await membership(profileId, user.id);
  const member = Boolean(access);
  const canEdit =
    staff || access?.role === "owner" || access?.role === "manager" || access?.role === "editor";
  return { viewerCanEdit: canEdit, viewerStaff: staff, viewerMember: member };
}

function requirePublicContacts(input: ClubInput): PublicClubContact[] {
  const result = publicClubContacts(input);
  if (result.error) throw new AuthError(result.error, "VALIDATION");
  return result.contacts;
}

function verifiedAtFor(
  contact: PublicClubContact,
  account: typeof users.$inferSelect,
): Date | null {
  if (contact.kind === "phone") {
    const accountPhone = formatBelarusPhone(account.phone);
    return account.phoneVerifiedAt != null && contact.value === accountPhone ? new Date() : null;
  }
  if (contact.kind === "email") {
    return account.emailVerifiedAt != null && contact.value === normalizeEmail(account.email)
      ? new Date()
      : null;
  }
  return null;
}

async function insertPublicContacts(
  profileId: string,
  input: ClubInput,
  account: typeof users.$inferSelect,
  tx: unknown,
  verify = true,
) {
  const contacts = requirePublicContacts(input);
  const database = tx as ReturnType<typeof getDb>;
  await database
    .update(contactPoints)
    .set({ visibility: "hidden", updatedAt: new Date() })
    .where(and(eq(contactPoints.profileId, profileId), eq(contactPoints.visibility, "public")));
  for (const contact of contacts) {
    const verifiedAt = verify ? verifiedAtFor(contact, account) : null;
    await database
      .insert(contactPoints)
      .values({
        profileId,
        kind: contact.kind,
        value: contact.value,
        purpose: "public",
        visibility: "public",
        verifiedAt,
      })
      .onConflictDoUpdate({
        target: [contactPoints.profileId, contactPoints.kind, contactPoints.value],
        set: {
          purpose: "public",
          visibility: "public",
          verifiedAt,
          updatedAt: new Date(),
        },
      });
  }
}

function clubPlaces(row: {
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
    .map((place) => ({ ...place, city: place.city || row.city }))
    .slice(0, CLUB_PLACE_LIMIT);
}

function branchPlace(places: TrainerPlace[]) {
  const mirror = mirrorTrainingPlace(places);
  const first = places.find((place) => place.geocodeStatus === "ok" && place.lat != null) ?? places[0];
  return {
    places,
    district: first?.district ?? "",
    address: first?.address ?? "",
    addressLat: mirror.addressLat,
    addressLng: mirror.addressLng,
    geocodeStatus: mirror.geocodeStatus,
  };
}

async function resolvedClubPlaces(input: ClubInput, existing: TrainerPlace[]) {
  if (input.onlineOnly) return [];
  const places = await resolveTrainingPlaces(
    input.places.map((place) => ({ ...place, city: place.city || input.city })),
    existing,
  );
  return places.slice(0, CLUB_PLACE_LIMIT);
}

function requireClubDrafts(input: ClubInput) {
  for (const item of input.groups) {
    if (clubGroupBlank(item)) continue;
    const issue = clubGroupIssue(item);
    if (issue) throw new AuthError(issue, "VALIDATION");
  }
  for (const item of input.passes) {
    if (clubPassBlank(item)) continue;
    const issue = clubPassIssue(item);
    if (issue) throw new AuthError(issue, "VALIDATION");
  }
  for (const item of input.questions) {
    if (clubQuestionBlank(item)) continue;
    const issue = clubQuestionIssue(item);
    if (issue) throw new AuthError(issue, "VALIDATION");
  }
}

function valuesForClub(input: ClubInput & { slug?: string }, places: TrainerPlace[]) {
  return {
    name: input.name,
    headline: input.headline,
    alias: input.alias,
    sheetLine: input.sheetLine,
    type: input.type,
    brandName: input.brandName,
    about: reviewPlainText(input.about) ? clubAboutHtml(input.about) : "",
    ...branchPlace(places),
    onlineOnly: input.onlineOnly,
    sports: trainerSportsFromSlugs(input.sportSlugs).sports,
    audiences: input.audiences,
    formats: input.formats,
    amenities: input.amenities,
    hours: input.hours,
    priceFrom: input.priceFrom,
    priceLabel: input.priceLabel,
    promotions: clubPromotions(input.promotions, input.slug ?? ""),
    passes: clubPasses(input.passes),
    groups: clubGroups(input.groups),
    questions: clubQuestions(input.questions),
    updatedAt: new Date(),
  };
}

async function findDuplicate(input: ClubInput, ignorePhoneSlugs: string[] = []) {
  const name = normalizeClubPart(input.name);
  const city = normalizeClubPart(input.city);
  const address = normalizeClubPart(input.places.find((place) => place.address.trim())?.address ?? "");
  if (!input.onlineOnly && address) {
    const [row] = await getDb()
      .select({ slug: catalogProfiles.slug })
      .from(clubBranches)
      .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
      .where(
        sql`lower(btrim(${clubBranches.name})) = ${name}
        AND lower(btrim(${catalogProfiles.city})) = ${city}
        AND lower(btrim(${clubBranches.address})) = ${address}`,
      )
      .limit(1);
    if (row) return row.slug;
  }
  const phones = publicClubContacts(input).contacts.filter((contact) => contact.kind === "phone");
  for (const contact of phones) {
    const phone = contact.value;
    if (phone) {
      const [row] = await getDb()
        .select({ slug: catalogProfiles.slug })
        .from(contactPoints)
        .innerJoin(catalogProfiles, eq(catalogProfiles.id, contactPoints.profileId))
        .where(and(eq(contactPoints.kind, "phone"), eq(contactPoints.value, phone)))
        .limit(1);
      if (row && !ignorePhoneSlugs.includes(row.slug)) return row.slug;
    }
  }
  return null;
}

async function ownedClubSlugs(userId: string) {
  const rows = await getDb()
    .select({ slug: catalogProfiles.slug })
    .from(clubMemberships)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubMemberships.profileId))
    .where(and(eq(clubMemberships.userId, userId), eq(clubMemberships.status, "active")));
  return rows.map((row) => row.slug);
}

function clubCopyName(name: string) {
  const suffix = " — копия";
  const base = name.trim().slice(0, CLUB_NAME_MAX - suffix.length).trim() || "Клуб";
  return `${base}${suffix}`;
}

export const createClubDraftFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(clubInputSchema.extend({ cabinet: z.boolean().optional() }))
  .handler(async ({ data, context }) => {
    const limit = await consumeRateLimit(`club:create:${context.user.id}`, 60 * 60_000, 10);
    if (!limit.ok) throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    if (!isStaff(context.user.roles) && (await accountIsClubAdminOnly(context.user.id))) {
      throw new AuthError("Админ клуба не создаёт новый клуб.", "FORBIDDEN");
    }
    await ensureClubOffers();
    await assertBelarusCity(data.city);
    requirePublicContacts(data);
    requireClubDrafts(data);
    const duplicate = await findDuplicate(data);
    if (duplicate)
      throw new AuthError(
        `Похоже, этот клуб уже есть в каталоге: /clubs/${duplicate}`,
        "VALIDATION",
      );
    const account = await getDb()
      .select()
      .from(users)
      .where(eq(users.id, context.user.id))
      .limit(1)
      .then((rows) => rows[0]);
    if (!account) throw new AuthError("Аккаунт не найден.", "VALIDATION");
    const id = randomUUID();
    const slug = await chosenClubNick(data.name, data.city, clubAddressOf(data), data.nick);
    const places = await resolvedClubPlaces(data, []);
    const values = valuesForClub(data, places);
    const citySlug = cityCatalogByName(data.city)?.slug ?? "";
    const staff = isStaff(context.user.roles);
    try {
      await getDb().transaction(async (tx) => {
        await tx.insert(catalogProfiles).values({
          id,
          kind: "club_branch",
          slug,
          status: "draft",
          city: data.city,
          citySlug,
        });
        await tx.insert(clubBranches).values({
          profileId: id,
          ...values,
          createdSource: staff ? "admin" : "self",
        });
        if (!staff) {
          await tx.insert(clubMemberships).values({
            profileId: id,
            userId: context.user.id,
            role: "owner",
            status: "active",
          });
        }
        await insertPublicContacts(id, data, account, tx, !staff);
        if (!staff) {
          await tx
            .insert(userRoles)
            .values({ userId: context.user.id, role: "club" })
            .onConflictDoNothing();
        }
      });
      await noteClubCard(id, context.user, "create");
      if (!staff) {
        try {
          await noticeBoundTrainersOfSchedule({
            ownerUserId: context.user.id,
            clubName: data.name,
            clubSlug: slug,
            previous: [],
            next: values.groups,
            actorUserId: context.user.id,
          });
        } catch (error) {
          logCaught("form", "club.trainer", error, { actorUserId: context.user.id, target: slug });
        }
      }
      const created = await clubRowBySlug(slug);
      let status: CatalogProfileStatus = "draft";
      if (created) {
        const contacts = await publicContacts(created.profileId);
        const club = clubFromRow(
          created,
          contacts.map((contact) => ({
            kind: contact.kind,
            value: contact.value,
            verified: contact.verifiedAt != null,
          })),
        );
        const issues = clubRequiredIssues(club);
        if (issues.length === 0 && (staff || canOwnerPublishClub(club))) {
          await getDb()
            .update(catalogProfiles)
            .set({ status: "published", updatedAt: new Date() })
            .where(eq(catalogProfiles.id, created.profileId));
          await noteClubCard(created.profileId, context.user);
          status = "published";
          void writeLog({
            level: "info",
            domain: staff ? "admin" : "form",
            action: staff ? "admin.club_published" : "club.published",
            outcome: "success",
            message: "Клуб опубликован сразу после создания.",
            actorUserId: context.user.id,
            target: slug,
            route: staff ? "/admin/clubs/new" : data.cabinet ? "/me/clubs/new" : "/join/club",
          });
        }
      }
      void writeLog({
        level: "info",
        domain: staff ? "admin" : "form",
        action: "club.create",
        outcome: "success",
        message: status === "published" ? "Клуб создан и опубликован." : "Клуб создан.",
        actorUserId: context.user.id,
        target: slug,
        route: staff ? "/admin/clubs/new" : data.cabinet ? "/me/clubs/new" : "/join/club",
      });
      return { ok: true as const, slug, status };
    } catch (error) {
      logCaught("form", "club.create", error, { actorUserId: context.user.id, target: slug });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось создать клуб. Попробуйте ещё раз.", "VALIDATION");
    }
  });

/** A new draft with the same card, contacts, and trainer list. The paid date stays empty. */
export const duplicateOwnClubFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z
        .string()
        .trim()
        .regex(CLUB_PATH_SLUG),
    }),
  )
  .handler(async ({ data, context }) => {
    const limit = await consumeRateLimit(`club:copy:${context.user.id}`, 60 * 60_000, 10);
    if (!limit.ok) throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    const row = await clubRowBySlug(data.slug);
    if (!row) throw new AuthError("Клуб не найден.", "VALIDATION");
    const access = await assertClubRead(row.profileId, context.user);
    if (access.role !== "owner") {
      throw new AuthError("Копировать клуб может владелец.", "FORBIDDEN");
    }
    const id = randomUUID();
    const name = clubCopyName(row.name);
    const slug = await freeCopyNick(clubNickFromPlace(row.name, row.city, row.address));
    const contacts = await publicContacts(row.profileId);
    const links = await getDb()
      .select()
      .from(trainerBranchLinks)
      .where(and(eq(trainerBranchLinks.clubBranchId, row.profileId), eq(trainerBranchLinks.status, "active")))
      .orderBy(asc(trainerBranchLinks.sortOrder), asc(trainerBranchLinks.createdAt));
    try {
      await getDb().transaction(async (tx) => {
        await tx.insert(catalogProfiles).values({
          id,
          kind: "club_branch",
          slug,
          status: "draft",
          city: row.city,
          citySlug: row.citySlug,
        });
        await tx.insert(clubBranches).values({
          profileId: id,
          name,
          headline: row.headline,
          alias: row.alias,
          sheetLine: row.sheetLine,
          type: row.type,
          brandName: row.brandName,
          about: row.about,
          district: row.district,
          address: row.address,
          addressLat: row.addressLat,
          addressLng: row.addressLng,
          geocodeStatus: row.geocodeStatus,
          places: row.places ?? [],
          onlineOnly: row.onlineOnly,
          sports: row.sports ?? [],
          audiences: row.audiences ?? [],
          formats: row.formats ?? [],
          amenities: row.amenities ?? [],
          hours: row.hours,
          priceFrom: row.priceFrom,
          priceLabel: row.priceLabel,
          promotions: row.promotions ?? [],
          passes: row.passes ?? [],
          groups: row.groups ?? [],
          questions: row.questions ?? [],
          photos: row.photos ?? [],
          logoPath: row.logoPath,
          createdSource: "self",
        });
        await tx.insert(clubMemberships).values({
          profileId: id,
          userId: context.user.id,
          role: "owner",
          status: "active",
        });
        for (const contact of contacts) {
          await tx.insert(contactPoints).values({
            profileId: id,
            kind: contact.kind,
            value: contact.value,
            purpose: "public",
            visibility: "public",
            verifiedAt: contact.verifiedAt,
          });
        }
        if (links.length > 0) {
          await tx.insert(trainerBranchLinks).values(
            links.map((link, index) => ({
              trainerProfileId: link.trainerProfileId,
              clubBranchId: id,
              status: "active" as const,
              source: "branch_added" as const,
              isPrimary: link.isPrimary,
              sortOrder: link.sortOrder || index + 1,
            })),
          );
        }
      });
      await noteClubCard(id, context.user, "create");
      void writeLog({
        level: "info",
        domain: "form",
        action: "club.duplicate",
        outcome: "success",
        message: "Клуб скопирован.",
        actorUserId: context.user.id,
        target: slug,
        route: "/me/clubs",
      });
      return { ok: true as const, slug };
    } catch (error) {
      logCaught("form", "club.duplicate", error, { actorUserId: context.user.id, target: data.slug });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось скопировать клуб. Попробуйте ещё раз.", "VALIDATION");
    }
  });

/** The trainer catalog stays up when the club tables are not installed yet. */
export async function listCatalogClubs(): Promise<ClubRecord[]> {
  try {
    return await listPublicClubsFn();
  } catch {
    return [];
  }
}

export const listPublicClubsFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<ClubRecord[]> => {
    try {
      await ensureClubOffers();
      const rows = await getDb()
        .select()
        .from(clubBranches)
        .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
        .where(eq(catalogProfiles.status, "published"))
        .orderBy(desc(catalogProfiles.createdAt));
      const clubs = await withAccountPlan(rows.map((row) => clubFromRow(flattenClubRow(row))));
      return withClubTrust(await withPublicLikeCounts(clubs.map((club) => forPublic(club))));
    } catch (error) {
      logCaught("catalog", "club.list", error);
      throw error;
    }
  },
);

export const getClubPageFn = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      slug: z
        .string()
        .trim()
        .regex(CLUB_PATH_SLUG),
    }),
  )
  .handler(async ({ data, context }): Promise<ClubRecord | null> => {
    const row = await clubRowBySlug(data.slug);
    if (!row) return null;
    if (row.status !== "published") {
      try {
        await assertClubRead(row.profileId, context.user);
      } catch (error) {
        if (error instanceof AuthError) return null;
        throw error;
      }
    }
    const contacts = await publicContacts(row.profileId);
    const viewer = await clubPageViewer(row.profileId, context.user);
    const { clubLikeCount } = await import("./pulse.server");
    const [club] = await withAccountPlan([
      clubFromRow(
        row,
        contacts.map((contact) => ({
          kind: contact.kind,
          value: contact.value,
          verified: contact.verifiedAt != null,
        })),
      ),
    ]);
    return {
      ...forPublic(club!),
      trusted: await clubAccountReady(row.profileId),
      likeCount: await clubLikeCount(row.profileId),
      ...viewer,
    };
  });

export const listOwnClubsFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }): Promise<OwnClubRecord[]> => {
    const rows = await getDb()
      .select()
      .from(clubMemberships)
      .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubMemberships.profileId))
      .innerJoin(clubBranches, eq(clubBranches.profileId, clubMemberships.profileId))
      .where(and(eq(clubMemberships.userId, context.user.id), eq(clubMemberships.status, "active")))
      .orderBy(desc(clubMemberships.createdAt));
    const clubs = await withAccountPlan(
      rows.map((row) => ({
        ...clubFromRow(flattenClubRow(row)),
        membershipRole: row.club_memberships.role,
      })),
    );
    const ready = await clubReadyIds(clubs.map((club) => club.id));
    return clubs.map((club) => ({ ...club, trusted: ready.has(club.id) }));
  });

export const getOwnClubFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z
        .string()
        .trim()
        .regex(CLUB_PATH_SLUG),
    }),
  )
  .handler(async ({ data, context }): Promise<OwnClubRecord | null> => {
    const row = await clubRowBySlug(data.slug);
    if (!row) return null;
    let access: { role: "owner" | "manager" | "editor" };
    try {
      access = await assertClubRead(row.profileId, context.user);
    } catch (error) {
      if (error instanceof AuthError) return null;
      throw error;
    }
    const contacts = await publicContacts(row.profileId);
    const [club] = await withAccountPlan([
      clubFromRow(
        row,
        contacts.map((contact) => ({
          kind: contact.kind,
          value: contact.value,
          verified: contact.verifiedAt != null,
        })),
      ),
    ]);
    const owner = await clubOwnerContacts(row.profileId);
    return {
      ...club!,
      membershipRole: access.role,
      trusted: await clubAccountReady(row.profileId),
      accountEmail: owner.email,
      accountPhone: owner.phone,
    };
  });

export const listOwnClubHistoryFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z
        .string()
        .trim()
        .regex(CLUB_PATH_SLUG),
    }),
  )
  .handler(async ({ data, context }) => {
    const row = await clubRowBySlug(data.slug);
    if (!row) throw new AuthError("Клуб не найден.", "VALIDATION");
    assertStaff(context.user.roles);
    const [revisions, actions] = await Promise.all([
      listClubRevisionViews(row.profileId),
      listClubActionViews(row.slug, row.profileId),
    ]);
    return { revisions, actions, keep: CLUB_REVISION_KEEP };
  });

export const saveOwnClubFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    clubInputSchema.extend({
      slug: z
        .string()
        .trim()
        .regex(CLUB_PATH_SLUG),
      nick: z.string().trim().max(80).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const row = await clubRowBySlug(data.slug);
    if (!row) throw new AuthError("Клуб не найден.", "VALIDATION");
    const access = await assertClubRead(row.profileId, context.user);
    if (access.role !== "owner" && access.role !== "manager" && access.role !== "editor") {
      throw new AuthError("Недостаточно прав для редактирования клуба.", "FORBIDDEN");
    }
    await assertBelarusCity(data.city);
    requirePublicContacts(data);
    requireClubDrafts(data);
    const staff = isStaff(context.user.roles);
    const nextNick = data.nick !== undefined ? data.nick.trim().toLowerCase() : row.slug;
    if (data.nick !== undefined) {
      if (nextNick !== row.slug) {
        const issue = clubNickIssue(nextNick);
        if (issue) throw new AuthError(issue, "VALIDATION");
      }
      if (await clubNickTaken(nextNick, row.profileId)) {
        throw new AuthError("Этот ник уже занят.", "VALIDATION");
      }
    }
    const duplicate = await findDuplicate(data, await ownedClubSlugs(context.user.id));
    if (duplicate && duplicate !== row.slug && duplicate === nextNick) {
      throw new AuthError("Этот ник уже занят.", "VALIDATION");
    }
    if (duplicate && duplicate !== row.slug) {
      throw new AuthError(
        `Другой клуб уже использует эти данные: /clubs/${duplicate}`,
        "VALIDATION",
      );
    }
    const [owner] = await getDb()
      .select({ userId: clubMemberships.userId })
      .from(clubMemberships)
      .where(
        and(
          eq(clubMemberships.profileId, row.profileId),
          eq(clubMemberships.role, "owner"),
          eq(clubMemberships.status, "active"),
        ),
      )
      .limit(1);
    const account = await getDb()
      .select()
      .from(users)
      .where(eq(users.id, owner?.userId ?? context.user.id))
      .limit(1)
      .then((rows) => rows[0]);
    if (!account) throw new AuthError("Аккаунт не найден.", "VALIDATION");
    const places = await resolvedClubPlaces(data, clubPlaces(row));
    const values = valuesForClub({ ...data, slug: row.slug }, places);
    const citySlug = cityCatalogByName(data.city)?.slug ?? "";
    await getDb().transaction(async (tx) => {
      await tx.update(clubBranches).set(values).where(eq(clubBranches.profileId, row.profileId));
      await tx
        .update(catalogProfiles)
        .set({ city: data.city, citySlug, updatedAt: new Date() })
        .where(eq(catalogProfiles.id, row.profileId));
      await insertPublicContacts(row.profileId, data, account, tx);
    });
    try {
      await syncClubCreatedTrainersForHall(row.profileId);
    } catch (error) {
      logCaught("form", "club.trainer", error, { actorUserId: context.user.id, target: row.slug });
    }
    try {
      await noticeBoundTrainersOfSchedule({
        ownerUserId: owner?.userId,
        clubName: data.name,
        clubSlug: row.slug,
        previous: clubGroups(row.groups),
        next: values.groups,
        actorUserId: context.user.id,
      });
    } catch (error) {
      logCaught("form", "club.trainer", error, { actorUserId: context.user.id, target: row.slug });
    }
    let slug = row.slug;
    if (nextNick !== row.slug) {
      const fresh = await clubRowBySlug(row.slug);
      if (!fresh) throw new AuthError("Клуб не найден.", "VALIDATION");
      slug = await renameClubNick(fresh, nextNick);
    }
    const fields = await rememberClubRevision(row.profileId, {
      actorUserId: context.user.id,
      source: staff ? "admin" : "cabinet",
    });
    void writeLog({
      level: "info",
      domain: staff ? "admin" : "form",
      action: "club.save",
      outcome: "success",
      message: slug === row.slug ? "Клуб сохранён." : "Клуб сохранён, ник изменён.",
      actorUserId: context.user.id,
      target: slug,
      route: staff ? "/admin/clubs" : "/me/clubs",
      context: { fields },
    });
    return { ok: true as const, slug };
  });

export const checkClubNickFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      nick: z.string().trim().max(160),
      slug: z
        .string()
        .trim()
        .regex(CLUB_PATH_SLUG)
        .optional(),
      name: z.string().trim().max(CLUB_NAME_MAX).optional(),
      city: z.string().trim().max(120).optional(),
      address: z.string().trim().max(240).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const nick = data.nick.trim().toLowerCase();
    const row = data.slug ? await clubRowBySlug(data.slug) : undefined;
    if (row && nick === row.slug) return { nick, free: true, suggested: nick, message: "Ник свободен." };
    const issue = clubNickIssue(nick);
    if (issue) return { nick, free: false, suggested: nick, message: issue };
    if (data.slug && !row) throw new AuthError("Клуб не найден.", "VALIDATION");
    if (row) {
      const access = await assertClubRead(row.profileId, context.user);
      if (access.role !== "owner" && access.role !== "manager" && access.role !== "editor") {
        throw new AuthError("Недостаточно прав для редактирования клуба.", "FORBIDDEN");
      }
    }
    const taken = await clubNickTaken(nick, row?.profileId ?? "");
    const placed = data.name ? clubNickFromPlace(data.name, data.city ?? "", data.address ?? "") : nick;
    const suggested =
      taken && placed !== nick && !(await clubNickTaken(placed, row?.profileId ?? "")) ? placed : nick;
    return {
      nick,
      free: !taken,
      suggested,
      message: taken ? "Этот ник уже занят." : "Ник свободен.",
    };
  });

export const setOwnClubStatusFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z
        .string()
        .trim()
        .regex(CLUB_PATH_SLUG),
      status: z.enum(["draft", "published", "hidden", "archived"]),
    }),
  )
  .handler(async ({ data, context }) => {
    const row = await clubRowBySlug(data.slug);
    if (!row) throw new AuthError("Клуб не найден.", "VALIDATION");
    const access = await membership(row.profileId, context.user.id);
    if (!access || access.role !== "owner")
      throw new AuthError("Только владелец клуба может менять публикацию.", "FORBIDDEN");
    if (!ownerMayChangeClubStatus(row.status)) {
      throw new AuthError("Этот клуб отклонён. Статус меняет сотрудник.", "FORBIDDEN");
    }
    const status = clubCabinetStatus(data.status);
    const contacts = await publicContacts(row.profileId);
    const club = clubFromRow(
      row,
      contacts.map((contact) => ({
        kind: contact.kind,
        value: contact.value,
        verified: contact.verifiedAt != null,
      })),
    );
    const issues = clubRequiredIssues(club);
    if (data.status === "published" && issues.length > 0)
      throw new AuthError(issues[0] ?? "Заполните карточку клуба.", "VALIDATION");
    if (data.status === "published" && !canOwnerPublishClub(club)) {
      throw new AuthError(
        "Добавьте контакт, совпадающий с подтверждённым телефоном или почтой аккаунта. Иначе клуб опубликует сотрудник.",
        "VALIDATION",
      );
    }
    await getDb()
      .update(catalogProfiles)
      .set({ status, updatedAt: new Date() })
      .where(eq(catalogProfiles.id, row.profileId));
    await noteClubCard(row.profileId, context.user);
    void writeLog({
      level: "info",
      domain: "form",
      action: `club.${status}`,
      outcome: "success",
      message: `Статус клуба: ${status}.`,
      actorUserId: context.user.id,
      target: data.slug,
      route: "/me/clubs",
    });
    return { ok: true as const, status };
  });

export const listAdminClubsFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    assertStaff(context.user.roles);
    const rows = await getDb()
      .select({
        slug: catalogProfiles.slug,
        status: catalogProfiles.status,
        city: catalogProfiles.city,
        address: clubBranches.address,
        createdAt: catalogProfiles.createdAt,
        name: clubBranches.name,
        sports: clubBranches.sports,
        photos: clubBranches.photos,
        ownerEmail: users.email,
        emailVerifiedAt: users.emailVerifiedAt,
        phoneVerifiedAt: users.phoneVerifiedAt,
      })
      .from(clubBranches)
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
      .orderBy(desc(catalogProfiles.createdAt));
    return rows.map((row) => ({
      slug: row.slug,
      status: clubCabinetStatus(row.status as CatalogProfileStatus),
      city: row.city,
      address: row.address,
      createdAt: row.createdAt,
      name: row.name,
      sports: row.sports,
      photos: clubGalleryPhotos(row.photos),
      ownerEmail: row.ownerEmail,
      trusted: row.emailVerifiedAt != null || row.phoneVerifiedAt != null,
    }));
  });

export const storeClubPromotionImageFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z
        .string()
        .trim()
        .regex(CLUB_PATH_SLUG),
      image: z.string().trim().min(20).max(4_000_000),
    }),
  )
  .handler(async ({ data, context }) => {
    const row = await clubRowBySlug(data.slug);
    if (!row) throw new AuthError("Клуб не найден.", "VALIDATION");
    await assertClubRead(row.profileId, context.user);
    const parsed = readBlogImage(data.image);
    if (!parsed.ok) {
      throw new AuthError(
        parsed.reason === "size" ? "Фото больше 2 МБ." : "Нужен файл изображения.",
        "VALIDATION",
      );
    }
    const name = randomBytes(6).toString("hex");
    const stored = `/images/clubs/${row.slug}/promos/${name}.jpg`;
    try {
      await writeImageSet(
        Buffer.from(parsed.bytes),
        path.join(process.cwd(), "public", stored),
        "attention",
        "later",
      );
    } catch (error) {
      logCaught("form", "club.promotion", error, { actorUserId: context.user.id, target: data.slug });
      throw new AuthError("Этот файл не открывается как фото.", "VALIDATION");
    }
    return { path: stored };
  });

export const saveClubPhotoCaptionFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z
        .string()
        .trim()
        .regex(CLUB_PATH_SLUG),
      index: z.number().int().min(0).max(CLUB_GALLERY_LIMIT - 1),
      caption: z.string().trim().max(CLUB_PHOTO_CAPTION_MAX),
    }),
  )
  .handler(async ({ data, context }) => {
    const row = await clubRowBySlug(data.slug);
    if (!row) throw new AuthError("Клуб не найден.", "VALIDATION");
    const staff = isStaff(context.user.roles);
    if (!staff) {
      const access = await assertClubRead(row.profileId, context.user);
      if (access.role !== "owner" && access.role !== "manager" && access.role !== "editor") {
        throw new AuthError("Недостаточно прав для редактирования клуба.", "FORBIDDEN");
      }
    }
    const photos: ClubPhoto[] = clubGalleryPhotos(row.photos);
    if (!photos[data.index]) throw new AuthError("Фото не найдено.", "VALIDATION");
    const current = photos[data.index];
    photos[data.index] =
      current.kind === "video"
        ? { path: current.path, caption: data.caption, kind: "video" }
        : { path: current.path, caption: data.caption };
    await getDb()
      .update(clubBranches)
      .set({ photos, updatedAt: new Date() })
      .where(eq(clubBranches.profileId, row.profileId));
    await noteClubCard(row.profileId, context.user);
    void writeLog({
      level: "info",
      domain: staff ? "admin" : "form",
      action: "club.photo_caption",
      outcome: "success",
      message: "Подпись к фото клуба сохранена.",
      actorUserId: context.user.id,
      target: data.slug,
      route: staff ? "/admin/clubs" : "/me/clubs",
    });
    return { ok: true as const };
  });

async function assertClubEditor(
  profileId: string,
  user: { id: string; roles: Parameters<typeof isStaff>[0] },
) {
  if (isStaff(user.roles)) return true;
  const access = await assertClubRead(profileId, user);
  if (access.role !== "owner" && access.role !== "manager" && access.role !== "editor") {
    throw new AuthError("Недостаточно прав для редактирования клуба.", "FORBIDDEN");
  }
  return false;
}

async function clubEditorRow(slug: string, user: { id: string; roles: Parameters<typeof isStaff>[0] }) {
  const row = await clubRowBySlug(slug);
  if (!row) throw new AuthError("Клуб не найден.", "VALIDATION");
  const staff = await assertClubEditor(row.profileId, user);
  return { row, staff };
}

async function noteClubCard(
  profileId: string,
  user: { id: string; roles: Parameters<typeof isStaff>[0] },
  kind?: "create" | "update",
) {
  await rememberClubRevision(profileId, {
    actorUserId: user.id,
    source: isStaff(user.roles) ? "admin" : "cabinet",
    kind,
  });
}

function storedClubImage(slug: string, folder: string, bytes: Buffer) {
  const name = randomBytes(6).toString("hex");
  const stored = `/images/clubs/${slug}/${folder}/${name}.jpg`;
  return { stored, file: path.join(process.cwd(), "public", stored), bytes };
}

export const addClubPhotoFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z.string().trim().regex(CLUB_PATH_SLUG),
      image: z.string().trim().min(20).max(4_000_000),
    }),
  )
  .handler(async ({ data, context }) => {
    const { row, staff } = await clubEditorRow(data.slug, context.user);
    const photos = clubGalleryPhotos(row.photos);
    if (photos.length >= CLUB_GALLERY_LIMIT) {
      throw new AuthError("В галерее уже 30 фото.", "VALIDATION");
    }
    const parsed = readBlogImage(data.image);
    if (!parsed.ok) {
      throw new AuthError(parsed.reason === "size" ? "Фото больше 2 МБ." : "Нужен файл изображения.", "VALIDATION");
    }
    const image = storedClubImage(row.slug, "gallery", Buffer.from(parsed.bytes));
    try {
      await writeImageSet(image.bytes, image.file, "attention", "later");
    } catch (error) {
      logCaught("form", "club.photo", error, { actorUserId: context.user.id, target: data.slug });
      throw new AuthError("Этот файл не открывается как фото.", "VALIDATION");
    }
    photos.push({ path: image.stored, caption: "" });
    await getDb()
      .update(clubBranches)
      .set({ photos, updatedAt: new Date() })
      .where(eq(clubBranches.profileId, row.profileId));
    await noteClubCard(row.profileId, context.user);
    void writeLog({
      level: "info",
      domain: staff ? "admin" : "form",
      action: "club.photo_add",
      outcome: "success",
      message: "Фото клуба добавлено.",
      actorUserId: context.user.id,
      target: data.slug,
      route: staff ? "/admin/clubs" : "/me/clubs",
    });
    return { photos };
  });

function readClubVideo(value: string): { ok: true; bytes: Buffer; ext: "mp4" | "webm" } | { ok: false; reason: "size" | "type" } {
  const match = /^data:video\/(mp4|webm);base64,([a-z0-9+/=\s]+)$/i.exec(value.trim());
  if (!match) return { ok: false, reason: "type" };
  const bytes = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  if (bytes.length > CLUB_VIDEO_MAX) return { ok: false, reason: "size" };
  if (bytes.length < 16) return { ok: false, reason: "type" };
  const ext = match[1].toLowerCase() === "webm" ? "webm" : "mp4";
  if (ext === "webm") {
    if (bytes[0] !== 0x1a || bytes[1] !== 0x45 || bytes[2] !== 0xdf || bytes[3] !== 0xa3) {
      return { ok: false, reason: "type" };
    }
  } else if (bytes.toString("ascii", 4, 8) !== "ftyp") {
    return { ok: false, reason: "type" };
  }
  return { ok: true, bytes, ext };
}

export const addClubVideoFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z.string().trim().regex(CLUB_PATH_SLUG),
      video: z.string().trim().min(32).max(36_000_000),
    }),
  )
  .handler(async ({ data, context }) => {
    const { row, staff } = await clubEditorRow(data.slug, context.user);
    const photos = clubGalleryPhotos(row.photos);
    if (photos.length >= CLUB_GALLERY_LIMIT) {
      throw new AuthError("В галерее уже 30 файлов.", "VALIDATION");
    }
    const parsed = readClubVideo(data.video);
    if (!parsed.ok) {
      throw new AuthError(parsed.reason === "size" ? "Видео больше 25 МБ." : "Нужен файл MP4 или WEBM.", "VALIDATION");
    }
    const name = randomBytes(6).toString("hex");
    const stored = `/videos/clubs/${row.slug}/${name}.${parsed.ext}`;
    const file = path.join(process.cwd(), "public", stored);
    try {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, parsed.bytes);
    } catch (error) {
      logCaught("form", "club.video", error, { actorUserId: context.user.id, target: data.slug });
      throw new AuthError("Не удалось сохранить видео.", "VALIDATION");
    }
    photos.push({ path: stored, caption: "", kind: "video" });
    await getDb()
      .update(clubBranches)
      .set({ photos, updatedAt: new Date() })
      .where(eq(clubBranches.profileId, row.profileId));
    await noteClubCard(row.profileId, context.user);
    void writeLog({
      level: "info",
      domain: staff ? "admin" : "form",
      action: "club.video_add",
      outcome: "success",
      message: "Видео клуба добавлено.",
      actorUserId: context.user.id,
      target: data.slug,
      route: staff ? "/admin/clubs" : "/me/clubs",
    });
    return { photos };
  });

export const removeClubPhotoFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z.string().trim().regex(CLUB_PATH_SLUG),
      index: z.number().int().min(0).max(CLUB_GALLERY_LIMIT - 1),
    }),
  )
  .handler(async ({ data, context }) => {
    const { row, staff } = await clubEditorRow(data.slug, context.user);
    const photos = clubGalleryPhotos(row.photos);
    if (!photos[data.index]) throw new AuthError("Фото не найдено.", "VALIDATION");
    photos.splice(data.index, 1);
    await getDb()
      .update(clubBranches)
      .set({ photos, updatedAt: new Date() })
      .where(eq(clubBranches.profileId, row.profileId));
    await noteClubCard(row.profileId, context.user);
    void writeLog({
      level: "info",
      domain: staff ? "admin" : "form",
      action: "club.photo_remove",
      outcome: "success",
      message: "Фото клуба убрано.",
      actorUserId: context.user.id,
      target: data.slug,
      route: staff ? "/admin/clubs" : "/me/clubs",
    });
    return { photos };
  });

export const coverClubPhotoFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z.string().trim().regex(CLUB_PATH_SLUG),
      index: z.number().int().min(0).max(CLUB_GALLERY_LIMIT - 1),
    }),
  )
  .handler(async ({ data, context }) => {
    const { row, staff } = await clubEditorRow(data.slug, context.user);
    const photos = clubGalleryPhotos(row.photos);
    const chosen = photos[data.index];
    if (!chosen) throw new AuthError("Фото не найдено.", "VALIDATION");
    if (chosen.kind === "video") throw new AuthError("Видео не ставится шапкой.", "VALIDATION");
    photos.splice(data.index, 1);
    photos.unshift(chosen);
    await getDb()
      .update(clubBranches)
      .set({ photos, updatedAt: new Date() })
      .where(eq(clubBranches.profileId, row.profileId));
    await noteClubCard(row.profileId, context.user);
    void writeLog({
      level: "info",
      domain: staff ? "admin" : "form",
      action: "club.photo_cover",
      outcome: "success",
      message: "Шапка клуба сменена.",
      actorUserId: context.user.id,
      target: data.slug,
      route: staff ? "/admin/clubs" : "/me/clubs",
    });
    return { photos };
  });

export const reorderClubPhotosFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z.string().trim().regex(CLUB_PATH_SLUG),
      items: z
        .array(
          z.object({
            path: z.string().trim().min(1).max(240),
            caption: z.string().trim().max(CLUB_PHOTO_CAPTION_MAX),
          }),
        )
        .max(CLUB_GALLERY_LIMIT),
    }),
  )
  .handler(async ({ data, context }) => {
    const { row, staff } = await clubEditorRow(data.slug, context.user);
    const pool = clubGalleryPhotos(row.photos);
    if (data.items.length !== pool.length) throw new AuthError("Порядок фото не сходится.", "VALIDATION");
    const next: ClubPhoto[] = [];
    for (const item of data.items) {
      let index = pool.findIndex((photo) => photo.path === item.path && photo.caption === item.caption);
      if (index < 0) index = pool.findIndex((photo) => photo.path === item.path);
      if (index < 0) throw new AuthError("Порядок фото не сходится.", "VALIDATION");
      const [photo] = pool.splice(index, 1);
      next.push(photo);
    }
    await getDb()
      .update(clubBranches)
      .set({ photos: next, updatedAt: new Date() })
      .where(eq(clubBranches.profileId, row.profileId));
    await noteClubCard(row.profileId, context.user);
    void writeLog({
      level: "info",
      domain: staff ? "admin" : "form",
      action: "club.photo_order",
      outcome: "success",
      message: "Порядок фото клуба сохранён.",
      actorUserId: context.user.id,
      target: data.slug,
      route: staff ? "/admin/clubs" : "/me/clubs",
    });
    return { photos: next };
  });

export const storeClubLogoFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z.string().trim().regex(CLUB_PATH_SLUG),
      image: z.string().trim().min(20).max(4_000_000),
    }),
  )
  .handler(async ({ data, context }) => {
    const { row, staff } = await clubEditorRow(data.slug, context.user);
    const parsed = readBlogImage(data.image);
    if (!parsed.ok) {
      throw new AuthError(parsed.reason === "size" ? "Фото больше 2 МБ." : "Нужен файл изображения.", "VALIDATION");
    }
    const bytes = Buffer.from(parsed.bytes);
    let size: { width: number; height: number };
    try {
      size = await imagePixelSize(bytes);
    } catch (error) {
      logCaught("form", "club.logo", error, { actorUserId: context.user.id, target: data.slug });
      throw new AuthError("Этот файл не открывается как фото.", "VALIDATION");
    }
    if (!clubLogoFits(size.width, size.height)) {
      throw new AuthError("Логотип не меньше 480×480.", "VALIDATION");
    }
    const image = storedClubImage(row.slug, "logo", bytes);
    try {
      await writeImageSet(image.bytes, image.file, "attention", "later");
    } catch (error) {
      logCaught("form", "club.logo", error, { actorUserId: context.user.id, target: data.slug });
      throw new AuthError("Этот файл не открывается как фото.", "VALIDATION");
    }
    await getDb()
      .update(clubBranches)
      .set({ logoPath: image.stored, updatedAt: new Date() })
      .where(eq(clubBranches.profileId, row.profileId));
    await noteClubCard(row.profileId, context.user);
    void writeLog({
      level: "info",
      domain: staff ? "admin" : "form",
      action: "club.logo",
      outcome: "success",
      message: "Логотип клуба сохранён.",
      actorUserId: context.user.id,
      target: data.slug,
      route: staff ? "/admin/clubs" : "/me/clubs",
    });
    return { path: image.stored };
  });

export const clearClubLogoFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: z.string().trim().regex(CLUB_PATH_SLUG) }))
  .handler(async ({ data, context }) => {
    const { row, staff } = await clubEditorRow(data.slug, context.user);
    await getDb()
      .update(clubBranches)
      .set({ logoPath: "", updatedAt: new Date() })
      .where(eq(clubBranches.profileId, row.profileId));
    await noteClubCard(row.profileId, context.user);
    void writeLog({
      level: "info",
      domain: staff ? "admin" : "form",
      action: "club.logo_clear",
      outcome: "success",
      message: "Логотип клуба убран.",
      actorUserId: context.user.id,
      target: data.slug,
      route: staff ? "/admin/clubs" : "/me/clubs",
    });
    return { ok: true as const };
  });

export const setAdminClubStatusFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z
        .string()
        .trim()
        .regex(CLUB_PATH_SLUG),
      status: z.enum(["draft", "published", "hidden", "archived", "declined"]),
    }),
  )
  .handler(async ({ data, context }) => {
    assertStaff(context.user.roles);
    const row = await clubRowBySlug(data.slug);
    if (!row) throw new AuthError("Клуб не найден.", "VALIDATION");
    const status = clubCabinetStatus(data.status);
    if (status === "published") {
      const contacts = await publicContacts(row.profileId);
      const club = clubFromRow(
        row,
        contacts.map((contact) => ({
          kind: contact.kind,
          value: contact.value,
          verified: contact.verifiedAt != null,
        })),
      );
      const issues = clubRequiredIssues(club);
      if (issues.length > 0)
        throw new AuthError(issues[0] ?? "Заполните карточку клуба.", "VALIDATION");
    }
    await getDb()
      .update(catalogProfiles)
      .set({ status, updatedAt: new Date() })
      .where(eq(catalogProfiles.id, row.profileId));
    await noteClubCard(row.profileId, context.user);
    void writeLog({
      level: "info",
      domain: "admin",
      action: `admin.club_${status}`,
      outcome: "success",
      message: `Сотрудник изменил статус клуба: ${status}.`,
      actorUserId: context.user.id,
      target: data.slug,
      route: "/admin/clubs",
    });
    return { ok: true as const, status };
  });

export const listPublicClubsBySlugsFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      slugs: z
        .array(
          z
            .string()
            .trim()
            .regex(CLUB_PATH_SLUG),
        )
        .max(200),
    }),
  )
  .handler(async ({ data }): Promise<ClubRecord[]> => {
    const slugs = [...new Set(data.slugs)];
    if (slugs.length === 0) return [];
    await ensureClubOffers();
    const rows = await getDb()
      .select()
      .from(clubBranches)
      .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
      .where(and(eq(catalogProfiles.status, "published"), inArray(catalogProfiles.slug, slugs)));
    const clubs = await withAccountPlan(rows.map((row) => clubFromRow(flattenClubRow(row))));
    return withClubTrust(await withPublicLikeCounts(clubs.map((club) => forPublic(club))));
  });

/** Published clubs this account or this browser opened, newest first. */
export const listRecentViewedClubsFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<ClubRecord[]> => {
    try {
      const { listRecentClubProfileIds } = await import("./pulse.server");
      const ids = await listRecentClubProfileIds(12);
      if (ids.length === 0) return [];
      await ensureClubOffers();
      const rows = await getDb()
        .select()
        .from(clubBranches)
        .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
        .where(and(eq(catalogProfiles.status, "published"), inArray(catalogProfiles.id, ids)));
      const order = new Map(ids.map((id, index) => [id, index]));
      const clubs = await withAccountPlan(rows.map((row) => clubFromRow(flattenClubRow(row))));
      clubs.sort((left, right) => (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0));
      return withClubTrust(await withPublicLikeCounts(clubs.map((club) => forPublic(club))));
    } catch (error) {
      logCaught("catalog", "catalog.recent", error, { target: "clubs" });
      return [];
    }
  },
);

export const saveClubPlanFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      userId: z.string().uuid(),
      until: z
        .string()
        .trim()
        .regex(/^$|^\d{4}-\d{2}-\d{2}$/),
    }),
  )
  .handler(async ({ data, context }) => {
    assertStaff(context.user.roles);
    await ensureClubAccountPlan();
    const profileIds = await ownedClubProfileIds(data.userId);
    if (profileIds.length === 0) throw new AuthError("Клубный аккаунт не найден.", "VALIDATION");
    const until = data.until || null;
    const [account] = await getDb()
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, data.userId))
      .limit(1);
    if (!account) throw new AuthError("Клубный аккаунт не найден.", "VALIDATION");
    await getDb()
      .update(users)
      .set({ clubPromotionUntil: until, updatedAt: new Date() })
      .where(eq(users.id, data.userId));
    for (const profileId of profileIds) await noteClubCard(profileId, context.user);
    const plan = clubPlanOf(until);
    void writeLog({
      level: "info",
      domain: "admin",
      action: "club.plan",
      outcome: "success",
      message: until
        ? `Тариф «${clubPlanLabel(plan)}», оплачено до ${until}.`
        : "Тариф «Базовый».",
      actorUserId: context.user.id,
      subject: account.email,
      target: data.userId,
      route: "/admin/finance",
      context: { clubs: profileIds.length },
    });
    return { ok: true as const, plan, until };
  });
