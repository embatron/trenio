import { randomUUID } from "node:crypto";

import { createServerFn } from "@tanstack/react-start";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";

import { consumeRateLimit, RATE_LIMITED_MESSAGE } from "@/auth/rate-limit";
import { normalizeEmail } from "@/auth/password";
import { optionalAuthMiddleware, requireAuthMiddleware } from "@/auth/middleware";
import { formatBelarusPhone, storedBelarusPhone } from "@/lib/auth/phone";
import { AuthError } from "@/lib/auth/errors";
import { isStaff } from "@/lib/auth/roles";
import { assertStaff } from "@/lib/admin/access";
import { getDb } from "@/db";
import {
  catalogProfiles,
  clubBranches,
  clubMemberships,
  contactPoints,
  userRoles,
  users,
} from "@/db/schema";
import type { CatalogProfileStatus } from "@/db/schema/catalog-profiles";
import { assertBelarusCity } from "@/lib/catalog/belarus-city.server";
import { cityCatalogByName } from "@/lib/catalog/city-pages";
import { trainerSportsFromSlugs } from "@/lib/catalog/sport-taxonomy";
import { logCaught, writeLog } from "@/lib/log/logger";
import {
  canOwnerPublishClub,
  clubRequiredIssues,
  clubSlug,
  normalizeClubPart,
  type ClubContact,
  type ClubRecord,
  type OwnClubRecord,
} from "./model";

const clubInputSchema = z.object({
  name: z.string().trim().min(2, "Укажите название клуба.").max(160),
  type: z.enum(["club", "studio", "section", "gym", "school", "pool", "shared_space"]),
  brandName: z.string().trim().max(160).default(""),
  about: z.string().trim().max(8000).default(""),
  city: z.string().trim().min(1, "Выберите город.").max(120),
  district: z.string().trim().max(120).default(""),
  address: z.string().trim().max(240).default(""),
  addressLat: z.number().min(-90).max(90).nullable().default(null),
  addressLng: z.number().min(-180).max(180).nullable().default(null),
  geocodeStatus: z.enum(["ok", "not_found", "pending"]).nullable().default(null),
  onlineOnly: z.boolean().default(false),
  sportSlugs: z
    .array(z.string().trim().min(1).max(40))
    .min(1, "Выберите хотя бы одно направление.")
    .max(5),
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
  contactKind: z.enum(["phone", "telegram", "instagram", "website", "email"]),
  contactValue: z.string().trim().min(3, "Добавьте публичный контакт.").max(320),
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
    status: row.status as CatalogProfileStatus,
    name: row.name,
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
    onlineOnly: row.onlineOnly,
    sports: row.sports ?? [],
    audiences: row.audiences ?? [],
    formats: row.formats ?? [],
    amenities: row.amenities ?? [],
    hours: row.hours,
    priceFrom: row.priceFrom,
    priceLabel: row.priceLabel,
    photos: row.photos ?? [],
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

async function clubRowBySlug(slug: string) {
  const [row] = await getDb()
    .select()
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(eq(catalogProfiles.slug, slug))
    .limit(1);
  return row ? flattenClubRow(row) : undefined;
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

function validatedContact(
  input: Pick<ClubInput, "contactKind" | "contactValue">,
  account: typeof users.$inferSelect,
) {
  const raw = input.contactValue.trim();
  if (input.contactKind === "phone") {
    const value = storedBelarusPhone(raw);
    if (!value) throw new AuthError("Укажите мобильный номер РБ: +375 25/29/33/44 …", "VALIDATION");
    const accountPhone = formatBelarusPhone(account.phone);
    const verified = account.phoneVerifiedAt != null && value === accountPhone;
    return { value, verifiedAt: verified ? new Date() : null };
  }
  if (input.contactKind === "email") {
    const value = normalizeEmail(raw);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
      throw new AuthError("Введите корректный e-mail.", "VALIDATION");
    const verified = account.emailVerifiedAt != null && value === normalizeEmail(account.email);
    return { value, verifiedAt: verified ? new Date() : null };
  }
  if (input.contactKind === "telegram") {
    const handle = raw.replace(/^@/, "");
    if (!/^(https:\/\/(t\.me|telegram\.me)\/)?[A-Za-z0-9_]{4,32}$/.test(handle)) {
      throw new AuthError("Укажите Telegram как @имя или ссылку t.me/…", "VALIDATION");
    }
    return {
      value: handle.startsWith("https://") ? handle : `https://t.me/${handle}`,
      verifiedAt: null,
    };
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AuthError("Добавьте полную ссылку, начинающуюся с https://", "VALIDATION");
  }
  if (url.protocol !== "https:")
    throw new AuthError("Ссылка должна начинаться с https://", "VALIDATION");
  if (input.contactKind === "instagram" && !/(^|\.)instagram\.com$/i.test(url.hostname)) {
    throw new AuthError("Добавьте ссылку на профиль Instagram.", "VALIDATION");
  }
  return { value: url.toString(), verifiedAt: null };
}

async function insertPublicContact(
  profileId: string,
  input: ClubInput,
  account: typeof users.$inferSelect,
  tx: unknown,
) {
  const contact = validatedContact(input, account);
  const database = tx as ReturnType<typeof getDb>;
  await database
    .update(contactPoints)
    .set({ visibility: "hidden", updatedAt: new Date() })
    .where(and(eq(contactPoints.profileId, profileId), eq(contactPoints.visibility, "public")));
  await database
    .insert(contactPoints)
    .values({
      profileId,
      kind: input.contactKind,
      value: contact.value,
      purpose: "public",
      visibility: "public",
      verifiedAt: contact.verifiedAt,
    })
    .onConflictDoUpdate({
      target: [contactPoints.profileId, contactPoints.kind, contactPoints.value],
      set: {
        purpose: "public",
        visibility: "public",
        verifiedAt: contact.verifiedAt,
        updatedAt: new Date(),
      },
    });
}

function valuesForClub(input: ClubInput) {
  const citySlug = cityCatalogByName(input.city)?.slug ?? "";
  return {
    name: input.name,
    type: input.type,
    brandName: input.brandName,
    about: input.about,
    district: input.district,
    address: input.address,
    addressLat: input.addressLat,
    addressLng: input.addressLng,
    geocodeStatus: input.geocodeStatus,
    onlineOnly: input.onlineOnly,
    sports: trainerSportsFromSlugs(input.sportSlugs).sports,
    audiences: input.audiences,
    formats: input.formats,
    amenities: input.amenities,
    hours: input.hours,
    priceFrom: input.priceFrom,
    priceLabel: input.priceLabel,
    updatedAt: new Date(),
    citySlug,
  };
}

async function findDuplicate(input: ClubInput) {
  const name = normalizeClubPart(input.name);
  const city = normalizeClubPart(input.city);
  const address = normalizeClubPart(input.address);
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
  if (input.contactKind === "phone") {
    const phone = storedBelarusPhone(input.contactValue);
    if (phone) {
      const [row] = await getDb()
        .select({ slug: catalogProfiles.slug })
        .from(contactPoints)
        .innerJoin(catalogProfiles, eq(catalogProfiles.id, contactPoints.profileId))
        .where(and(eq(contactPoints.kind, "phone"), eq(contactPoints.value, phone)))
        .limit(1);
      if (row) return row.slug;
    }
  }
  return null;
}

export const createClubDraftFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(clubInputSchema)
  .handler(async ({ data, context }) => {
    const limit = await consumeRateLimit(`club:create:${context.user.id}`, 60 * 60_000, 10);
    if (!limit.ok) throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    await assertBelarusCity(data.city);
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
    const slug = clubSlug(data.name, data.city, id);
    const values = valuesForClub(data);
    try {
      await getDb().transaction(async (tx) => {
        await tx.insert(catalogProfiles).values({
          id,
          kind: "club_branch",
          slug,
          status: "draft",
          city: data.city,
          citySlug: values.citySlug,
        });
        await tx.insert(clubBranches).values({
          profileId: id,
          ...values,
          createdSource: "self",
        });
        await tx.insert(clubMemberships).values({
          profileId: id,
          userId: context.user.id,
          role: "owner",
          status: "active",
        });
        await insertPublicContact(id, data, account, tx);
        await tx
          .insert(userRoles)
          .values({ userId: context.user.id, role: "club" })
          .onConflictDoNothing();
      });
      void writeLog({
        level: "info",
        domain: "form",
        action: "club.create",
        outcome: "success",
        message: "Черновик клуба создан.",
        actorUserId: context.user.id,
        target: slug,
        route: "/join/club",
      });
      return { ok: true as const, slug };
    } catch (error) {
      logCaught("form", "club.create", error, { actorUserId: context.user.id, target: slug });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось создать клуб. Попробуйте ещё раз.", "VALIDATION");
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
      const rows = await getDb()
        .select()
        .from(clubBranches)
        .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
        .where(eq(catalogProfiles.status, "published"))
        .orderBy(desc(catalogProfiles.createdAt));
      return rows.map((row) => clubFromRow(flattenClubRow(row)));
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
        .regex(/^[a-z0-9-]{1,80}$/),
    }),
  )
  .handler(async ({ data, context }): Promise<ClubRecord | null> => {
    const row = await clubRowBySlug(data.slug);
    if (!row) return null;
    if (row.status !== "published") await assertClubRead(row.profileId, context.user);
    const contacts = await publicContacts(row.profileId);
    return clubFromRow(
      row,
      contacts.map((contact) => ({
        kind: contact.kind,
        value: contact.value,
        verified: contact.verifiedAt != null,
      })),
    );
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
    return rows.map((row) => ({
      ...clubFromRow(flattenClubRow(row)),
      membershipRole: row.club_memberships.role,
    }));
  });

export const getOwnClubFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z
        .string()
        .trim()
        .regex(/^[a-z0-9-]{1,80}$/),
    }),
  )
  .handler(async ({ data, context }): Promise<OwnClubRecord | null> => {
    const row = await clubRowBySlug(data.slug);
    if (!row) return null;
    const access = await assertClubRead(row.profileId, context.user);
    const contacts = await publicContacts(row.profileId);
    return {
      ...clubFromRow(
        row,
        contacts.map((contact) => ({
          kind: contact.kind,
          value: contact.value,
          verified: contact.verifiedAt != null,
        })),
      ),
      membershipRole: access.role,
    };
  });

export const saveOwnClubFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    clubInputSchema.extend({
      slug: z
        .string()
        .trim()
        .regex(/^[a-z0-9-]{1,80}$/),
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
    const duplicate = await findDuplicate(data);
    if (duplicate && duplicate !== data.slug) {
      throw new AuthError(
        `Другой клуб уже использует эти данные: /clubs/${duplicate}`,
        "VALIDATION",
      );
    }
    const account = await getDb()
      .select()
      .from(users)
      .where(eq(users.id, context.user.id))
      .limit(1)
      .then((rows) => rows[0]);
    if (!account) throw new AuthError("Аккаунт не найден.", "VALIDATION");
    const values = valuesForClub(data);
    await getDb().transaction(async (tx) => {
      await tx.update(clubBranches).set(values).where(eq(clubBranches.profileId, row.profileId));
      await tx
        .update(catalogProfiles)
        .set({ city: data.city, citySlug: values.citySlug, updatedAt: new Date() })
        .where(eq(catalogProfiles.id, row.profileId));
      await insertPublicContact(row.profileId, data, account, tx);
    });
    void writeLog({
      level: "info",
      domain: "form",
      action: "club.save",
      outcome: "success",
      message: "Клуб сохранён.",
      actorUserId: context.user.id,
      target: data.slug,
      route: "/me/clubs",
    });
    return { ok: true as const, slug: data.slug };
  });

export const setOwnClubStatusFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z
        .string()
        .trim()
        .regex(/^[a-z0-9-]{1,80}$/),
      status: z.enum(["draft", "published", "hidden", "archived"]),
    }),
  )
  .handler(async ({ data, context }) => {
    const row = await clubRowBySlug(data.slug);
    if (!row) throw new AuthError("Клуб не найден.", "VALIDATION");
    const access = await membership(row.profileId, context.user.id);
    if (!access || access.role !== "owner")
      throw new AuthError("Только владелец клуба может менять публикацию.", "FORBIDDEN");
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
      .set({ status: data.status, updatedAt: new Date() })
      .where(eq(catalogProfiles.id, row.profileId));
    void writeLog({
      level: "info",
      domain: "form",
      action: `club.${data.status}`,
      outcome: "success",
      message: `Статус клуба: ${data.status}.`,
      actorUserId: context.user.id,
      target: data.slug,
      route: "/me/clubs",
    });
    return { ok: true as const, status: data.status };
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
        createdAt: catalogProfiles.createdAt,
        name: clubBranches.name,
        sports: clubBranches.sports,
        ownerEmail: users.email,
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
    return rows.map((row) => ({ ...row, status: row.status as CatalogProfileStatus }));
  });

export const setAdminClubStatusFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      slug: z
        .string()
        .trim()
        .regex(/^[a-z0-9-]{1,80}$/),
      status: z.enum(["draft", "published", "hidden", "archived", "declined"]),
    }),
  )
  .handler(async ({ data, context }) => {
    assertStaff(context.user.roles);
    const row = await clubRowBySlug(data.slug);
    if (!row) throw new AuthError("Клуб не найден.", "VALIDATION");
    if (data.status === "published") {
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
      .set({ status: data.status, updatedAt: new Date() })
      .where(eq(catalogProfiles.id, row.profileId));
    void writeLog({
      level: "info",
      domain: "admin",
      action: `admin.club_${data.status}`,
      outcome: "success",
      message: `Сотрудник изменил статус клуба: ${data.status}.`,
      actorUserId: context.user.id,
      target: data.slug,
      route: "/admin/clubs",
    });
    return { ok: true as const, status: data.status };
  });

export const listPublicClubsBySlugsFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      slugs: z
        .array(
          z
            .string()
            .trim()
            .regex(/^[a-z0-9-]{1,80}$/),
        )
        .max(200),
    }),
  )
  .handler(async ({ data }): Promise<ClubRecord[]> => {
    const slugs = [...new Set(data.slugs)];
    if (slugs.length === 0) return [];
    const rows = await getDb()
      .select()
      .from(clubBranches)
      .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
      .where(and(eq(catalogProfiles.status, "published"), inArray(catalogProfiles.slug, slugs)));
    return rows.map((row) => clubFromRow(flattenClubRow(row)));
  });
