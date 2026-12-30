import { randomBytes, randomUUID } from "node:crypto";

import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequest, setCookie } from "@tanstack/react-start/server";
import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";

import { optionalAuthMiddleware, requireAuthMiddleware, requireSessionMiddleware } from "@/auth/middleware";
import { clientIpFromHeaders } from "@/auth/request-meta";
import { GENERIC_OTP_ERROR, issueOtp, verifyOtp } from "@/auth/otp";
import { consumeRateLimit, RATE_LIMITED_MESSAGE, RATE_LIMITS } from "@/auth/rate-limit";
import { isSmsByEnabled } from "@/auth/sms";
import { hashPassword, normalizeEmail, validatePasswordStrength } from "@/auth/password";
import { findUserByEmail, revokeAllUserSessions } from "@/auth/service";
import { generateSecureToken, hashToken } from "@/auth/tokens";
import { getDb } from "@/db";
import { stampTrainerRevision } from "@/lib/catalog/trainer-revision";
import { authDoorClaims, trainerProfiles, userRoles, users, type TrainerProfile } from "@/db/schema";
import { renderLetter } from "@/lib/mail/letter";
import { mailTransportReady, sendMail } from "@/lib/mail/send.server";
import { assertStaff } from "@/lib/admin/access";
import { copyCardFaceToAccount } from "@/lib/catalog/account-face";
import { attachDoorProfile } from "@/lib/catalog/door-attach";
import { AuthError } from "@/lib/auth/errors";
import { formatBelarusPhone, normalizeBelarusMobile, storedBelarusPhone, validateBelarusMobile } from "@/lib/auth/phone";
import { belarusPhoneEquals } from "@/lib/auth/phone-match";
import { isPendingSignupEmail, pendingSignupEmail } from "@/lib/auth/pending-email";
import { isStaff } from "@/lib/auth/roles";
import { assertBelarusCity } from "@/lib/catalog/belarus-city.server";
import { cityCatalogSlug } from "@/lib/catalog/city-pages";
import { readCertificates } from "@/lib/catalog/certificate-file";
import { sanitizeReviewHtml, reviewPlainText } from "@/lib/catalog/review-html";
import { publicTrainerCityLabel } from "@/lib/catalog/trainer-city";
import { trainerAccountReady } from "@/lib/catalog/trainer-verified";
import { openDoorCookie, sealDoorCookie } from "@/lib/catalog/door-cookie";
import { trainerDoorClaimable, trainerMagicDoorOpen } from "@/lib/catalog/trainer-door-policy";
import { isLinkPreviewVisit } from "@/lib/catalog/door-visit";
import { ensureTrainerDoorSchema } from "@/lib/catalog/trainer-door-schema";
import { relayDoorMark } from "@/lib/sync/relay";
import { ensurePublicDoorLink } from "@/lib/catalog/trainer-outreach";
import { publishConfirmedDraft } from "@/lib/catalog/trainer-door-claim";
import { joinTrainerName } from "@/lib/catalog/trainer-name";
import {
  effectiveAudiences,
  type PublishedTrainer,
  type TrainerAudience,
  type TrainerFormat,
} from "@/lib/catalog/published-trainers";
import { MAX_TRAINER_SPORTS, trainerSportSlugs, trainerSportsFromSlugs, withCurrentSportLabel } from "@/lib/catalog/sport-taxonomy";
import { mirrorTrainingPlace, resolveTrainingPlaces } from "@/lib/geo/resolve";
import { appOrigin } from "@/lib/app-origin";
import { placesFromProfile, placesShape, savedWithMapNotice } from "@/lib/geo/schemas";
import { logCaught, maskPhone, writeLog } from "@/lib/log/logger";

const PREVIEW_COOKIE = "trenio_trainer_preview";
const EDIT_COOKIE = "trenio_trainer_edit";
/** Preview and edit cookies on the short link. Not the letter button. */
const LINK_MAX_AGE = 60 * 30;
/** `auth_door_claims.expires_at` is required. This letter does not expire; opening ignores the timestamp. */
const DOOR_MAIL_KEPT = new Date("9999-12-31T00:00:00.000Z");

/** The letter opens while the card has no owner and this mailbox is still the latest one. No clock. */
export function doorMailStillOpens(input: {
  ownerUserId: string | null;
  claimEmail: string;
  latestEmail: string;
}): boolean {
  if (input.ownerUserId) return false;
  const claim = input.claimEmail.trim().toLowerCase();
  const latest = input.latestEmail.trim().toLowerCase();
  return claim.length > 0 && claim === latest;
}

export function doorMailLifetimeLine() {
  return "Ссылка сразу открывает вашу страницу.";
}

/** A preview robot never confirms. A marked letter also keeps its first real open for the next visit. */
export function doorMailOpenKind(input: { preview: boolean; holdFirst: boolean }): "preview" | "spare" | "confirm" {
  if (input.preview) return "preview";
  if (input.holdFirst) return "spare";
  return "confirm";
}

function doorMailOrigin() {
  return appOrigin();
}

const doorCodeSchema = z.string().trim().toLowerCase().regex(/^[23456789abcdefghijkmnpqrstuvwxyz]{8}$/);

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: LINK_MAX_AGE,
  };
}

function profileToPublished(
  row: TrainerProfile,
  account: { emailVerifiedAt: Date | null; phoneVerifiedAt: Date | null } | null,
): PublishedTrainer {
  const sports = (row.sports ?? []).flatMap((sport) => {
    const slug = sport?.slug?.trim() ?? "";
    if (!slug) return [];
    return [withCurrentSportLabel({
      slug,
      parentSlug: sport.parentSlug?.trim() || slug,
      label: sport.label?.trim() || slug,
    })];
  }).slice(0, MAX_TRAINER_SPORTS);
  const primary = row.primarySport?.slug
    ? withCurrentSportLabel({
        slug: row.primarySport.slug,
        parentSlug: row.primarySport.parentSlug || row.primarySport.slug,
        label: row.primarySport.label || row.primarySport.slug,
      })
    : sports[0] ?? { slug: "", parentSlug: "", label: "" };
  const cityLabel = publicTrainerCityLabel(row);
  return {
    slug: row.slug,
    name: joinTrainerName(row.firstName, row.lastName) || row.fullName || row.slug,
    firstName: row.firstName,
    lastName: row.lastName,
    photo: row.avatarPath,
    city: { slug: cityLabel ? cityCatalogSlug(cityLabel) ?? "" : "", label: cityLabel },
    sports: sports.length ? sports : primary.slug ? [primary] : [],
    primarySport: primary,
    bio: row.bio,
    headline: row.headline,
    audiences: effectiveAudiences(row.audiences),
    formats: row.formats,
    phone: row.phone,
    instagram: row.instagramUrl,
    telegram: row.telegram,
    email: row.email,
    experience: row.experienceYears,
    priceFrom: row.priceFrom ?? 0,
    district: row.district,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    trusted: trainerAccountReady({
      verified: row.verified,
      emailVerifiedAt: account?.emailVerifiedAt,
      phoneVerifiedAt: account?.phoneVerifiedAt,
    }),
    createdSource: row.createdSource,
  };
}

export const loadVisibleTrainerFn = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ slug: z.string().trim().min(1).max(40) }))
  .handler(async ({ data, context }) => {
    const db = getDb();
    const [row] = await db.select().from(trainerProfiles).where(eq(trainerProfiles.slug, data.slug)).limit(1);
    if (!row || row.deletedAt) return null;
    const [account] = row.ownerUserId
      ? await db
        .select({ emailVerifiedAt: users.emailVerifiedAt, phoneVerifiedAt: users.phoneVerifiedAt })
        .from(users)
        .where(eq(users.id, row.ownerUserId))
        .limit(1)
      : [];
    const staff = isStaff(context.user?.roles ?? []);
    const preview = openDoorCookie(getCookie(PREVIEW_COOKIE)) === data.slug;
    const owner = Boolean(context.user && row.ownerUserId === context.user.id);
    const trainer = profileToPublished(row, account ?? null);
    if (row.status === "published") return { trainer, access: "public" as const };
    if (owner) return { trainer, access: "owner" as const };
    if (preview) return { trainer, access: "preview" as const };
    if (staff) return { trainer, access: "staff" as const };
    return null;
  });

export const issueTrainerInviteFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: z.string().trim().min(1).max(40) }))
  .handler(async ({ data, context }) => {
    assertStaff(context.user.roles);
    const db = getDb();
    const [row] = await db.select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      status: trainerProfiles.status,
      ownerUserId: trainerProfiles.ownerUserId,
    }).from(trainerProfiles).where(eq(trainerProfiles.slug, data.slug)).limit(1);
    if (!row) {
      void writeLog({
        level: "warn",
        domain: "admin",
        action: "admin.trainer_invite",
        outcome: "denied",
        message: "Профиль тренера не найден.",
        actorUserId: context.user.id,
        target: data.slug,
      });
      throw new AuthError("Профиль тренера не найден.", "VALIDATION");
    }
    if (!trainerDoorClaimable(row)) {
      const message = row.ownerUserId
        ? "Профиль уже привязан. Ссылка не копируется."
        : "Страница недоступна для подтверждения. Ссылка не копируется.";
      void writeLog({
        level: "warn",
        domain: "admin",
        action: "admin.trainer_invite",
        outcome: "denied",
        message,
        actorUserId: context.user.id,
        target: data.slug,
      });
      throw new AuthError(message, "VALIDATION");
    }
    let url = "";
    try {
      url = await ensurePublicDoorLink(row.slug);
    } catch (error) {
      logCaught("admin", "admin.trainer_invite", error, { actorUserId: context.user.id, target: row.slug });
      throw new AuthError("Короткая ссылка не записалась на сервер. Повторите.", "VALIDATION");
    }
    void writeLog({
      level: "info",
      domain: "admin",
      action: "admin.trainer_invite",
      outcome: "success",
      message: "Скопирована короткая ссылка на профиль.",
      actorUserId: context.user.id,
      target: row.slug,
    });
    return { url };
  });

export const markTrainerInviteSentFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: z.string().trim().min(1).max(40) }))
  .handler(async ({ data, context }) => {
    assertStaff(context.user.roles);
    const db = getDb();
    const [row] = await db
      .select({
        id: trainerProfiles.id,
        status: trainerProfiles.status,
        ownerUserId: trainerProfiles.ownerUserId,
        handle: trainerProfiles.instagramHandle,
        previewToken: trainerProfiles.previewToken,
      })
      .from(trainerProfiles)
      .where(eq(trainerProfiles.slug, data.slug))
      .limit(1);
    if (!row) throw new AuthError("Профиль тренера не найден.", "VALIDATION");
    if (!trainerDoorClaimable(row)) {
      const message = row.ownerUserId
        ? "Профиль уже привязан. Ссылка не отмечается отправленной."
        : "Страница недоступна для подтверждения. Ссылка не отмечается отправленной.";
      void writeLog({
        level: "warn",
        domain: "admin",
        action: "admin.trainer_invite_sent",
        outcome: "denied",
        message,
        actorUserId: context.user.id,
        target: data.slug,
      });
      throw new AuthError(message, "VALIDATION");
    }
    const sentAt = new Date();
    await db.update(trainerProfiles).set({ inviteSentAt: sentAt }).where(eq(trainerProfiles.id, row.id));
    await relayDoorMark({
      handle: row.handle || data.slug,
      token: row.previewToken ?? "",
      linkAt: sentAt.toISOString(),
    });
    void writeLog({
      level: "info",
      domain: "admin",
      action: "admin.trainer_invite_sent",
      outcome: "success",
      message: "Короткая ссылка отмечена отправленной.",
      actorUserId: context.user.id,
      target: data.slug,
    });
    return { inviteSentAt: sentAt.toISOString() };
  });

export const openTrainerPreviewFn = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string().trim().min(20).max(80) }))
  .handler(async ({ data }) => {
    const [row] = await getDb().select({
      slug: trainerProfiles.slug,
      status: trainerProfiles.status,
    }).from(trainerProfiles).where(eq(trainerProfiles.previewToken, data.token)).limit(1);
    if (!row) {
      void writeLog({
        level: "warn",
        domain: "catalog",
        action: "catalog.trainer_preview",
        outcome: "denied",
        message: "Ссылка на профиль не найдена.",
      });
      return null;
    }
    const published = row.status === "published";
    if (!published) setCookie(PREVIEW_COOKIE, sealDoorCookie(row.slug), cookieOptions());
    void writeLog({
      level: "info",
      domain: "catalog",
      action: "catalog.trainer_preview",
      outcome: "success",
      message: published ? "Ссылка на профиль ведёт в каталог." : "Ссылка на профиль открыта.",
      target: row.slug,
    });
    return { slug: row.slug, published };
  });

export const openTrainerEditFn = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string().trim().min(20).max(80) }))
  .handler(async ({ data }) => {
    const [row] = await getDb().select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      status: trainerProfiles.status,
    }).from(trainerProfiles).where(eq(trainerProfiles.editToken, data.token)).limit(1);
    if (!row) {
      void writeLog({
        level: "warn",
        domain: "catalog",
        action: "catalog.trainer_edit",
        outcome: "denied",
        message: "Ссылка на редактирование не найдена.",
      });
      return null;
    }
    const published = row.status === "published";
    if (!published) setCookie(EDIT_COOKIE, sealDoorCookie(row.id), cookieOptions());
    void writeLog({
      level: "info",
      domain: "catalog",
      action: "catalog.trainer_edit",
      outcome: "success",
      message: published ? "Ссылка на редактирование ведёт в каталог." : "Ссылка на редактирование открыта.",
      target: row.slug,
    });
    return { slug: row.slug, published };
  });

async function noteMissingDoor() {
  try {
    const ip = clientIpFromHeaders(getRequest().headers.get("x-real-ip"));
    const limit = await consumeRateLimit(`invite-miss:${ip}`, 15 * 60_000, 20);
    if (!limit.ok) throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
  } catch (error) {
    if (error instanceof AuthError) throw error;
  }
}

async function doorByCode(code: string) {
  const [row] = await getDb().select({
    id: trainerProfiles.id,
    slug: trainerProfiles.slug,
    status: trainerProfiles.status,
    firstName: trainerProfiles.firstName,
    lastName: trainerProfiles.lastName,
    fullName: trainerProfiles.fullName,
    avatarPath: trainerProfiles.avatarPath,
    city: trainerProfiles.city,
    headline: trainerProfiles.headline,
    ownerUserId: trainerProfiles.ownerUserId,
    doorEnteredAt: trainerProfiles.doorEnteredAt,
  }).from(trainerProfiles).where(eq(trainerProfiles.previewToken, code)).limit(1);
  if (!row) {
    await noteMissingDoor();
    void writeLog({
      level: "warn",
      domain: "catalog",
      action: "catalog.trainer_preview",
      outcome: "denied",
      message: "Короткая ссылка не найдена.",
    });
    return null;
  }
  return row;
}

export const getTrainerDoorFn = createServerFn({ method: "GET" })
  .validator(z.object({ code: doorCodeSchema }))
  .handler(async ({ data }) => {
    const row = await doorByCode(data.code);
    if (!row) return null;
    const name = row.firstName.trim() || row.fullName.trim() || row.slug;
    return {
      name,
      slug: row.slug,
      photo: row.avatarPath,
      line: [row.headline.trim(), row.city.trim()].filter(Boolean).join(" · "),
      published: row.status === "published",
    };
  });

export const openTrainerDoorFn = createServerFn({ method: "POST" })
  .validator(z.object({ code: doorCodeSchema, kind: z.enum(["view", "edit"]) }))
  .handler(async ({ data }) => {
    const row = await doorByCode(data.code);
    if (!row) return null;
    await markDoorEntered(row);
    const published = row.status === "published";
    const claimable = trainerDoorClaimable(row);
    if (claimable && data.kind === "view") setCookie(PREVIEW_COOKIE, sealDoorCookie(row.slug), cookieOptions());
    if (claimable && data.kind === "edit") setCookie(EDIT_COOKIE, sealDoorCookie(row.id), cookieOptions());
    void writeLog({
      level: "info",
      domain: "catalog",
      action: data.kind === "edit" ? "catalog.trainer_edit" : "catalog.trainer_preview",
      outcome: "success",
      message: published && claimable
        ? "Короткая ссылка открыла подтверждение опубликованного профиля."
        : published
          ? "Короткая ссылка ведёт в каталог."
          : data.kind === "edit"
            ? "Короткая ссылка открыла правку."
            : "Короткая ссылка открыла профиль.",
      target: row.slug,
    });
    return { slug: row.slug, published, claimable };
  });

async function profileFromEditCookie() {
  const id = openDoorCookie(getCookie(EDIT_COOKIE)) ?? "";
  if (!id) return null;
  const [row] = await getDb().select().from(trainerProfiles).where(eq(trainerProfiles.id, id)).limit(1);
  return row ?? null;
}

async function openDoorProfile() {
  const row = await profileFromEditCookie();
  if (!row || !trainerDoorClaimable(row)) {
    throw new AuthError("Ссылка на подтверждение уже не действует.", "VALIDATION");
  }
  if (!row.previewToken || openDoorCookie(getCookie(PREVIEW_COOKIE)) !== row.slug) {
    throw new AuthError("Ссылка на подтверждение уже не действует.", "VALIDATION");
  }
  return row;
}

const cardSchema = z.object({
  firstName: z.string().trim().min(1, "Укажите имя.").max(100),
  lastName: z.string().trim().max(100),
  headline: z.string().trim().max(200),
  bio: z.string().max(8000),
  about: z.string().max(8000),
  sportSlugs: z.array(z.string().trim().min(1).max(40)).max(MAX_TRAINER_SPORTS),
  city: z.string().trim().max(120),
  district: z.string().trim().max(120),
  ...placesShape,
  phone: z.string().trim().max(32),
  priceFrom: z.number().int().min(1).max(1_000_000).nullable(),
  experienceYears: z.number().int().min(0).max(80),
  instagram: z.string().trim().max(300),
  telegram: z.string().trim().max(300),
  email: z.string().trim().max(320),
  formats: z.array(z.enum(["individual", "group", "online", "offline"])).max(4),
  audiences: z.array(z.enum(["adult", "kid", "teen"])).max(3),
  status: z.enum(["published", "hidden"]).default("published"),
});

function phoneOrEmpty(raw: string) {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const formatted = formatBelarusPhone(trimmed);
  if (!formatted) throw new AuthError(validateBelarusMobile(trimmed) || "Укажите мобильный номер РБ: +375 25/29/33/44 …", "VALIDATION");
  return formatted;
}

export type MagicTrainerDraft = {
  slug: string;
  status: TrainerProfile["status"];
  canPublish: boolean;
  firstName: string;
  lastName: string;
  headline: string;
  bio: string;
  about: string;
  sportSlugs: string[];
  city: string;
  district: string;
  places: ReturnType<typeof placesFromProfile>;
  priceFrom: number | null;
  experienceYears: number;
  instagram: string;
  telegram: string;
  email: string;
  formats: TrainerFormat[];
  audiences: TrainerAudience[];
  phone: string;
  phoneLocked: boolean;
  /** Short Instagram link is open and the profile is still unclaimed. */
  magicDoor: boolean;
  /** Latest profile-letter mailbox. Empty once the card has an owner. The letter has no clock. */
  mailSentTo: string | null;
  /** Empty. A profile letter no longer expires, so the dialog does not ask for a fresh one on time. */
  renewMail: string | null;
  photos: string[];
  certificates: ReturnType<typeof readCertificates>;
};

export const getMagicTrainerFn = createServerFn({ method: "GET" })
  .validator(z.object({ door: z.string().trim().max(16).optional() }))
  .handler(async ({ data }): Promise<MagicTrainerDraft | null> => {
    const row = await profileFromEditCookie();
    if (!row) return null;
    const magicDoor = trainerMagicDoorOpen({
      previewCookie: openDoorCookie(getCookie(PREVIEW_COOKIE)),
      slug: row.slug,
      previewToken: row.previewToken,
      claimable: trainerDoorClaimable(row),
      doorCode: data.door,
    });
    // A catalog address passes the mark. Without this card's code it stays a public page.
    if (data.door !== undefined && !magicDoor) return null;
    const sports = trainerSportSlugs((row.sports ?? []).map((sport) => sport.slug));
    const latestMail = row.ownerUserId ? null : await latestDoorMailbox(row.id);
    return {
      slug: row.slug,
      status: row.status,
      canPublish: row.status === "draft",
      firstName: row.firstName,
      lastName: row.lastName,
      headline: row.headline,
      bio: row.bio,
      about: (row.about ?? []).join("\n\n"),
      sportSlugs: sports,
      city: row.city,
      district: row.district,
      places: placesFromProfile(row),
      priceFrom: row.priceFrom != null && row.priceFrom >= 1 ? row.priceFrom : null,
      experienceYears: row.experienceYears,
      instagram: row.instagramUrl,
      telegram: row.telegram,
      email: row.email,
      formats: row.formats,
      audiences: row.audiences,
      phone: row.phone,
      phoneLocked: Boolean(row.ownerUserId),
      magicDoor,
      mailSentTo: latestMail,
      renewMail: null,
      photos: (row.photos?.length ? row.photos : row.avatarPath ? [row.avatarPath] : []).slice(0, 9),
      certificates: readCertificates(row.certificates),
    };
  });

async function saveFromCookie(data: z.infer<typeof cardSchema>, publish: boolean) {
  let row: TrainerProfile | null = null;
  try {
    row = await openDoorProfile();
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
  }
  if (!row) {
    void writeLog({
      level: "warn",
      domain: "catalog",
      action: publish ? "catalog.trainer_publish" : "catalog.trainer_save",
      outcome: "denied",
      message: "Ссылка на редактирование уже не действует.",
    });
    throw new AuthError("Ссылка на редактирование уже не действует.", "VALIDATION");
  }
  const picked = trainerSportsFromSlugs(data.sportSlugs);
  if (picked.sports.length < 1) {
    throw new AuthError("Выберите хотя бы один вид спорта.", "VALIDATION");
  }
  if (picked.sports.length > MAX_TRAINER_SPORTS) {
    throw new AuthError("Можно выбрать не больше пяти видов спорта.", "VALIDATION");
  }
  const city = await assertBelarusCity(data.city);
  const places = await resolveTrainingPlaces(data.places, placesFromProfile(row));
  const mirror = mirrorTrainingPlace(places);
  const aboutHtml = sanitizeReviewHtml(data.about);
  const values = {
    firstName: data.firstName,
    lastName: data.lastName,
    fullName: joinTrainerName(data.firstName, data.lastName),
    headline: data.headline,
    bio: sanitizeReviewHtml(data.bio),
    about: reviewPlainText(aboutHtml) ? [aboutHtml] : [],
    sports: picked.sports,
    primarySport: picked.sports[0] ?? null,
    city,
    citySlug: city ? cityCatalogSlug(city) ?? "" : "",
    district: data.district,
    trainingPlaces: places,
    address: mirror.address,
    addressLat: mirror.addressLat,
    addressLng: mirror.addressLng,
    geocodeStatus: mirror.geocodeStatus,
    priceFrom: data.priceFrom,
    phone: row.ownerUserId ? row.phone : phoneOrEmpty(data.phone),
    instagramUrl: data.instagram,
    telegram: data.telegram,
    email: row.ownerUserId ? row.email : data.email,
    experienceYears: data.experienceYears,
    formats: [...new Set(data.formats)],
    audiences: effectiveAudiences(data.audiences),
    status: publish ? "published" as const : row.status,
    updatedAt: new Date(),
  };
  const written = await getDb().transaction(async (tx) => {
    await stampTrainerRevision(tx, "door", row.ownerUserId);
    return tx
      .update(trainerProfiles)
      .set(values)
      .where(and(eq(trainerProfiles.id, row.id), isNull(trainerProfiles.ownerUserId)))
      .returning({ id: trainerProfiles.id });
  });
  if (written.length === 0) {
    throw new AuthError("Ссылка на редактирование уже не действует.", "VALIDATION");
  }
  const { sendWelcomeOnPublish } = await import("@/lib/messages/welcome");
  await sendWelcomeOnPublish({
    previous: row.status,
    next: publish ? "published" : data.status,
    ownerUserId: row.ownerUserId,
    firstName: data.firstName,
    confirmed: false,
  });
  void writeLog({
    level: "info",
    domain: "catalog",
    action: publish ? "catalog.trainer_publish" : "catalog.trainer_save",
    outcome: "success",
    message: publish ? "Тренер опубликовал профиль по ссылке." : "Профиль сохранён по ссылке.",
    target: row.slug,
  });
  return {
    ok: true as const,
    published: publish,
    message: savedWithMapNotice(
      publish ? "Профиль опубликован." : "Профиль скрыт. В каталоге его нет.",
      places,
    ),
  };
}

export const saveMagicTrainerFn = createServerFn({ method: "POST" })
  .validator(cardSchema)
  .handler(async ({ data }) => saveFromCookie(data, false));

export const publishMagicTrainerFn = createServerFn({ method: "POST" })
  .validator(cardSchema)
  .handler(async ({ data }) => saveFromCookie(data, true));

async function markDoorEntered(row: { id: string; slug: string; doorEnteredAt: Date | null }) {
  try {
    const request = getRequest();
    const userAgent = request.headers.get("user-agent") ?? "";
    const ip = clientIpFromHeaders(request.headers.get("x-real-ip"));
    if (isLinkPreviewVisit(userAgent, ip)) return;
    await ensureTrainerDoorSchema();
    const now = new Date();
    const db = getDb();
    await db
      .update(trainerProfiles)
      .set({ doorSeenAt: now })
      .where(eq(trainerProfiles.id, row.id));
    if (row.doorEnteredAt) return;
    await db
      .update(trainerProfiles)
      .set({ doorEnteredAt: now })
      .where(and(eq(trainerProfiles.id, row.id), isNull(trainerProfiles.doorEnteredAt)));
  } catch (error) {
    logCaught("catalog", "catalog.trainer_preview", error, { target: row.slug });
  }
}

/** Short Instagram link: open the profile and keep the editor cookie. */
/** Short Instagram link: open the profile and keep the editor cookie. The visit does not publish the card. */
export const enterTrainerDoorFn = createServerFn({ method: "GET" })
  .validator(z.object({ code: doorCodeSchema }))
  .handler(async ({ data }) => {
    const row = await doorByCode(data.code);
    if (!row) return null;
    await markDoorEntered(row);
    const published = row.status === "published";
    const claimable = trainerDoorClaimable(row);
    if (claimable) {
      setCookie(PREVIEW_COOKIE, sealDoorCookie(row.slug), cookieOptions());
      setCookie(EDIT_COOKIE, sealDoorCookie(row.id), cookieOptions());
    }
    void writeLog({
      level: "info",
      domain: "catalog",
      action: "catalog.trainer_preview",
      outcome: "success",
      message: published && claimable
        ? "Короткая ссылка открыла подтверждение опубликованного профиля."
        : published
          ? "Короткая ссылка ведёт в каталог."
          : "Короткая ссылка открыла профиль.",
      target: row.slug,
    });
    return { slug: row.slug, published, claimable };
  });

const doorEmailSchema = z.object({
  email: z.string().trim().email("Введите корректный e-mail").max(320),
});

export const requestDoorEmailFn = createServerFn({ method: "POST" })
  .validator(doorEmailSchema)
  .handler(async ({ data }) => {
    const row = await openDoorProfile();
    const email = normalizeEmail(data.email);
    const ip = clientIpFromHeaders(getRequest().headers.get("x-real-ip"));
    const limit = await consumeRateLimit(`door-email:${row.id}:${ip}`, 60_000, 1);
    if (!limit.ok) throw new AuthError(`Код можно отправить снова через ${limit.retryAfterSec} с.`, "RATE_LIMITED");

    const db = getDb();
    const now = new Date();
    const linkToken = generateSecureToken();
    const retired = await db
      .update(authDoorClaims)
      .set({ usedAt: now })
      .where(and(
        eq(authDoorClaims.profileId, row.id),
        isNull(authDoorClaims.usedAt),
        sql`lower(${authDoorClaims.email}) <> ${email}`,
      ))
      .returning({ id: authDoorClaims.id });
    const retiredIds = retired.map((item) => item.id);
    const [created] = await db.insert(authDoorClaims).values({
      profileId: row.id,
      email,
      tokenHash: hashToken(`${row.id}:${linkToken}`),
      expiresAt: DOOR_MAIL_KEPT,
    }).returning({ id: authDoorClaims.id });
    if (!created) {
      if (retiredIds.length > 0) {
        await db.update(authDoorClaims).set({ usedAt: null }).where(inArray(authDoorClaims.id, retiredIds));
      }
      throw new AuthError("Письмо не отправилось. Попробуйте ещё раз.", "VALIDATION");
    }
    const origin = doorMailOrigin();
    const link = `${origin}/hi/${row.previewToken}?mail=${encodeURIComponent(linkToken)}`;
    try {
      const letter = renderLetter({
        service: true,
        title: "Ваш профиль",
        person: {
          name: [row.firstName, row.lastName].filter(Boolean).join(" ") || "Тренер",
          avatarUrl: row.avatarPath,
          caption: "Ваш профиль",
        },
        lines: [doorMailLifetimeLine()],
        action: { href: link, label: "Открыть профиль" },
        note: "Если вы не запрашивали это письмо, просто удалите его.",
      });
      await sendMail({
        to: [email],
        subject: "Ваш профиль на trenio.by",
        text: letter.text,
        html: letter.html,
      });
    } catch (error) {
      await db.delete(authDoorClaims).where(eq(authDoorClaims.id, created.id));
      if (retiredIds.length > 0) {
        await db.update(authDoorClaims).set({ usedAt: null }).where(inArray(authDoorClaims.id, retiredIds));
      }
      logCaught("email", "email.send", error, { subject: email, target: row.slug });
      throw new AuthError("Письмо не отправилось. Попробуйте ещё раз.", "VALIDATION");
    }
    if (retiredIds.length > 0) {
      void writeLog({
        level: "info",
        domain: "email",
        action: "email.send",
        outcome: "success",
        message: "Новое письмо погасило предыдущую ссылку на профиль.",
        subject: email,
        target: row.slug,
        context: { retired: retiredIds.length },
      });
    }
    void writeLog({
      level: "info",
      domain: "email",
      action: "email.send",
      outcome: "success",
      message: "Ссылка на профиль отправлена на почту.",
      subject: email,
      target: row.slug,
    });
    return { ok: true as const, message: "Ссылка уже отправлена.", email };
  });

const doorPhoneSchema = z.object({
  phone: z.string().trim().min(4).max(32),
});

export const requestDoorPhoneFn = createServerFn({ method: "POST" })
  .validator(doorPhoneSchema)
  .handler(async ({ data }) => {
    const row = await openDoorProfile();
    const phoneError = validateBelarusMobile(data.phone);
    const phone = normalizeBelarusMobile(data.phone);
    if (phoneError || !phone) {
      throw new AuthError(phoneError ?? "Укажите мобильный номер РБ: +375 25, 29, 33 или 44.", "VALIDATION");
    }
    if (process.env.NODE_ENV === "production" && !isSmsByEnabled()) {
      throw new AuthError("СМС сейчас недоступны. Подтвердите почту.", "VALIDATION");
    }
    const ip = clientIpFromHeaders(getRequest().headers.get("x-real-ip"));
    const ipLimit = await consumeRateLimit(`door-phone:ip:${ip}`, RATE_LIMITS.otpIp.windowMs, RATE_LIMITS.otpIp.max);
    const phoneLimit = await consumeRateLimit(`door-phone:${phone}`, RATE_LIMITS.otpPhone.windowMs, RATE_LIMITS.otpPhone.max);
    const blocked = !phoneLimit.ok ? phoneLimit : !ipLimit.ok ? ipLimit : null;
    if (blocked) {
      throw new AuthError(`Код можно отправить снова через ${blocked.retryAfterSec} с.`, "RATE_LIMITED");
    }
    const [owner] = await getDb()
      .select({ id: users.id, status: users.status })
      .from(users)
      .where(belarusPhoneEquals(users.phone, phone))
      .limit(1);
    if (owner && (owner.status === "deleted" || owner.status === "suspended")) {
      throw new AuthError("Этот номер нельзя использовать.", "VALIDATION");
    }
    const issued = await issueOtp({
      phone,
      purpose: "register",
      userId: owner?.id ?? null,
      send: true,
    });
    if (!issued.ok) {
      throw new AuthError(
        issued.code === "rate_limited" ? issued.error : "Не удалось отправить SMS. Попробуйте позже.",
        issued.code === "rate_limited" ? "RATE_LIMITED" : "VALIDATION",
      );
    }
    void writeLog({
      level: "info",
      domain: "sms",
      action: "sms.send",
      outcome: "success",
      message: "Код на короткую ссылку отправлен.",
      subject: maskPhone(phone),
      target: row.slug,
    });
    return { ok: true as const, retryAfterSec: issued.retryAfterSec, devCode: issued.devCode };
  });

async function ensureDoorPhoneClaims() {
  await getDb().execute(sql`
    CREATE TABLE IF NOT EXISTS auth_door_phone_claims (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      profile_id uuid NOT NULL REFERENCES trainer_profiles(id) ON DELETE CASCADE,
      phone varchar(16) NOT NULL,
      token_hash varchar(64) NOT NULL UNIQUE,
      created_at timestamptz NOT NULL DEFAULT now()
    )
  `);
}

type DoorPhoneFault = "missing" | "owned" | "taken" | "closed";

function noteDoorPhoneFault(reason: DoorPhoneFault, slug: string | null, phoneDigits: string | null) {
  const message = {
    missing: "Ссылка на телефон не найдена.",
    owned: "Ссылка на телефон не открыла профиль: карточка уже привязана.",
    taken: "Ссылка на телефон не открыла профиль: номер уже привязан.",
    closed: "Ссылка на телефон не открыла профиль: аккаунт закрыт.",
  }[reason];
  void writeLog({
    level: "warn",
    domain: "account",
    action: "account.claim",
    outcome: "denied",
    message,
    subject: phoneDigits ? maskPhone(phoneDigits) : null,
    target: slug,
    context: { reason },
  });
}

async function liveDoorPhone(code: string, token: string) {
  await ensureDoorPhoneClaims();
  const parsed = doorCodeSchema.safeParse(code);
  if (!parsed.success) {
    noteDoorPhoneFault("missing", null, null);
    return null;
  }
  const row = await doorByCode(parsed.data);
  if (!row) {
    noteDoorPhoneFault("missing", null, null);
    return null;
  }
  const found = await getDb().execute(sql`
    SELECT phone
    FROM auth_door_phone_claims
    WHERE profile_id = ${row.id}
      AND token_hash = ${hashToken(`${row.id}:${token}`)}
    LIMIT 1
  `);
  const claim = found[0];
  const phone = typeof claim?.phone === "string" ? claim.phone : "";
  if (!phone) {
    noteDoorPhoneFault("missing", row.slug, null);
    return null;
  }
  if (row.ownerUserId) {
    noteDoorPhoneFault("owned", row.slug, phone);
    return null;
  }
  return { row, phone };
}

/** The link proves the mobile stored with the token. The number is not in the URL. */
async function claimDoorWithPhone(row: {
  id: string;
  slug: string;
  status: string;
  firstName: string;
  lastName: string;
  avatarPath: string;
}, phoneDigits: string) {
  const phone = normalizeBelarusMobile(phoneDigits);
  const stored = phone ? storedBelarusPhone(phone) : null;
  if (!phone || !stored) throw new AuthError("Ссылка уже не действует.", "VALIDATION");
  const db = getDb();
  const [owner] = await db.select().from(users).where(belarusPhoneEquals(users.phone, phone)).limit(1);
  if (owner && (owner.status === "deleted" || owner.status === "suspended")) {
    noteDoorPhoneFault("closed", row.slug, phone);
    throw new AuthError("Ссылка уже не действует.", "VALIDATION");
  }
  if (owner) {
    noteDoorPhoneFault("taken", row.slug, phone);
    throw new AuthError("Ссылка уже не действует.", "VALIDATION");
  }
  const now = new Date();
  const id = randomUUID();
  const passwordHash = await hashPassword(randomBytes(32).toString("base64url"));
  const [created] = await db.insert(users).values({
    id,
    email: pendingSignupEmail(id),
    phone: stored,
    phoneVerifiedAt: now,
    passwordHash,
    firstName: row.firstName || "Тренер",
    lastName: row.lastName || null,
    status: "active",
    lastSignupIntent: "trainer_claim",
    needsPassword: true,
  }).returning();
  if (!created) throw new AuthError("Не удалось открыть кабинет. Попробуйте ещё раз.", "VALIDATION");
  await db.insert(userRoles).values({ userId: created.id, role: "user" });
  const [face] = await db.select({
    avatarPath: trainerProfiles.avatarPath,
    photos: trainerProfiles.photos,
  }).from(trainerProfiles).where(eq(trainerProfiles.id, row.id)).limit(1);
  const updated = await db.transaction(async (tx) => {
    await stampTrainerRevision(tx, "door", created.id);
    return tx.update(trainerProfiles)
      .set({
        ownerUserId: created.id,
        claimStatus: "claimed",
        claimedAt: now,
        phone: stored,
        updatedAt: now,
      })
      .where(and(eq(trainerProfiles.id, row.id), isNull(trainerProfiles.ownerUserId)))
      .returning({ id: trainerProfiles.id });
  });
  if (updated.length === 0) {
    await db.delete(users).where(eq(users.id, created.id));
    noteDoorPhoneFault("owned", row.slug, phone);
    throw new AuthError("Ссылка уже не действует.", "VALIDATION");
  }
  await db.insert(userRoles).values({ userId: created.id, role: "trainer" }).onConflictDoNothing();
  await copyCardFaceToAccount(created.id, face?.avatarPath ?? row.avatarPath, face?.photos ?? []);
  await publishConfirmedDraft(row, { via: "door-sms", actorUserId: created.id });
  return created;
}

const doorTokenSchema = z.object({
  code: z.string().trim().min(1).max(80),
  token: z.string().trim().min(1).max(500),
});

export const peekTrainerPhoneFn = createServerFn({ method: "GET" })
  .validator(doorTokenSchema)
  .handler(async ({ data }) => {
    const found = await liveDoorPhone(data.code, data.token);
    if (!found) return null;
    void writeLog({
      level: "info",
      domain: "account",
      action: "account.claim",
      outcome: "success",
      message: "Ссылка на телефон ещё действует.",
      subject: maskPhone(found.phone),
      target: found.row.slug,
    });
    return { ok: true as const };
  });

export const openTrainerPhoneFn = createServerFn({ method: "POST" })
  .validator(doorTokenSchema)
  .handler(async ({ data }) => {
    const found = await liveDoorPhone(data.code, data.token);
    if (!found) throw new AuthError("Ссылка уже не действует.", "INVALID_TOKEN");
    const user = await claimDoorWithPhone(found.row, found.phone);
    const { openDoorSession } = await import("@/lib/catalog/trainer-door-session");
    await openDoorSession(user.id);
    void writeLog({
      level: "info",
      domain: "account",
      action: "account.claim",
      outcome: "success",
      message: "Ссылка открыла профиль. Телефон подтверждён.",
      subject: maskPhone(found.phone),
      actorUserId: user.id,
      target: found.row.slug,
    });
    const { sendWelcomeOnPublish } = await import("@/lib/messages/welcome");
    await sendWelcomeOnPublish({
      previous: found.row.status,
      next: found.row.status === "draft" ? "published" : found.row.status,
      ownerUserId: user.id,
      firstName: found.row.firstName,
      confirmed: true,
      ownerAttached: true,
    });
    return { ok: true as const, slug: found.row.slug, needsPassword: user.needsPassword };
  });

export const confirmDoorPhoneFn = createServerFn({ method: "POST" })
  .validator(doorPhoneSchema.extend({ code: z.string().trim().min(4).max(12) }))
  .handler(async ({ data }) => {
    const row = await openDoorProfile();
    const phone = normalizeBelarusMobile(data.phone);
    const stored = phone ? storedBelarusPhone(phone) : null;
    if (!phone || !stored) throw new AuthError(GENERIC_OTP_ERROR, "INVALID_CREDENTIALS");
    const verified = await verifyOtp({ phone, purpose: "register", code: data.code });
    if (!verified.ok) throw new AuthError(GENERIC_OTP_ERROR, "INVALID_CREDENTIALS");

    const db = getDb();
    const [owner] = await db.select().from(users).where(belarusPhoneEquals(users.phone, phone)).limit(1);
    if (verified.userId) {
      if (!owner || owner.id !== verified.userId || owner.status === "deleted" || owner.status === "suspended") {
        throw new AuthError(GENERIC_OTP_ERROR, "INVALID_CREDENTIALS");
      }
    } else if (owner) {
      throw new AuthError(GENERIC_OTP_ERROR, "INVALID_CREDENTIALS");
    }

    let user = owner ?? null;
    const now = new Date();
    if (!user) {
      const id = randomUUID();
      const passwordHash = await hashPassword(randomBytes(32).toString("base64url"));
      const [created] = await db.insert(users).values({
        id,
        email: pendingSignupEmail(id),
        phone: stored,
        phoneVerifiedAt: now,
        passwordHash,
        firstName: row.firstName || "Тренер",
        lastName: row.lastName || null,
        status: "active",
        lastSignupIntent: "trainer_claim",
        needsPassword: true,
      }).returning();
      if (!created) throw new AuthError("Не удалось открыть кабинет. Попробуйте ещё раз.", "VALIDATION");
      user = created;
      await db.insert(userRoles).values({ userId: user.id, role: "user" });
    } else {
      const roles = await db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, user.id));
      if (isStaff(roles.map((item) => item.role))) {
        throw new AuthError("Этот номер нельзя использовать.", "VALIDATION");
      }
      const [other] = await db
        .select({ id: trainerProfiles.id })
        .from(trainerProfiles)
        .where(and(eq(trainerProfiles.ownerUserId, user.id), ne(trainerProfiles.id, row.id)))
        .limit(1);
      if (other) throw new AuthError("У этого аккаунта уже есть другая карточка.", "VALIDATION");
      const needsPassword = !user.passwordSetAt && !user.googleSub && !user.yandexSub;
      await db.update(users).set({
        phone: stored,
        phoneVerifiedAt: user.phoneVerifiedAt ?? now,
        status: user.status === "pending_verification" ? "active" : user.status,
        ...(needsPassword ? { needsPassword: true, lastSignupIntent: "trainer_claim" as const } : {}),
        updatedAt: now,
      }).where(eq(users.id, user.id));
      user = { ...user, needsPassword, phoneVerifiedAt: user.phoneVerifiedAt ?? now };
    }

    const updated = await db.transaction(async (tx) => {
      await stampTrainerRevision(tx, "door", user.id);
      return tx.update(trainerProfiles)
      .set({
        ownerUserId: user.id,
        claimStatus: "claimed",
        claimedAt: now,
        phone: stored,
        updatedAt: now,
      })
      .where(and(eq(trainerProfiles.id, row.id), isNull(trainerProfiles.ownerUserId)))
      .returning({
        id: trainerProfiles.id,
        avatarPath: trainerProfiles.avatarPath,
        photos: trainerProfiles.photos,
      });
    });
    if (updated.length === 0) throw new AuthError("Ссылка уже не действует.", "VALIDATION");
    await db.insert(userRoles).values({ userId: user.id, role: "trainer" }).onConflictDoNothing();
    await copyCardFaceToAccount(user.id, updated[0].avatarPath, updated[0].photos);
    await publishConfirmedDraft(row, { via: "door-sms", actorUserId: user.id });
    const { openDoorSession } = await import("@/lib/catalog/trainer-door-session");
    const next = await openDoorSession(user.id);
    void writeLog({
      level: "info",
      domain: "account",
      action: "account.claim",
      outcome: "success",
      message: "Телефон открыл профиль. Номер подтверждён.",
      subject: maskPhone(phone),
      actorUserId: user.id,
      target: row.slug,
    });
    const { sendWelcomeOnPublish } = await import("@/lib/messages/welcome");
    await sendWelcomeOnPublish({
      previous: row.status,
      next: row.status === "draft" ? "published" : row.status,
      ownerUserId: user.id,
      firstName: row.firstName,
      confirmed: true,
      ownerAttached: true,
    });
    if (next === "/auth/totp") return { ok: true as const, slug: row.slug, needsPassword: false, redirectTo: next };
    return { ok: true as const, slug: row.slug, needsPassword: user.needsPassword, redirectTo: "/me" };
  });

export const confirmDoorEmailFn = createServerFn({ method: "POST" })
  .validator(doorEmailSchema.extend({ code: z.string().trim().min(4).max(12) }))
  .handler(async () => {
    throw new AuthError("Ссылка недействительна или устарела.", "INVALID_TOKEN");
  });

type DoorMailFault = "missing" | "used" | "owned" | "closed";

function noteDoorMailFault(reason: DoorMailFault, slug: string | null, subject: string | null) {
  const message = {
    missing: "Ссылка из письма не найдена.",
    used: "Ссылка из письма не открыла профиль: на карточку указана другая почта.",
    owned: "Ссылка из письма не открыла профиль: карточка уже привязана.",
    closed: "Ссылка из письма не открыла профиль: аккаунт закрыт.",
  }[reason];
  void writeLog({
    level: "warn",
    domain: "account",
    action: "account.claim",
    outcome: "denied",
    message,
    subject,
    target: slug,
    context: { reason },
  });
}

const doorMailSchema = z.object({
  code: z.string().trim().min(1).max(80),
  token: z.string().trim().min(1).max(500),
});

async function freshDoorClaim(code: string, token: string) {
  const look = await lookDoorMail(code, token);
  if (look.kind !== "live") return null;
  return { row: look.row, claim: look.claim };
}

function doorMailCanRenew(row: { ownerUserId: string | null; status: string }) {
  return trainerDoorClaimable(row);
}

async function latestDoorMailbox(profileId: string): Promise<string | null> {
  const [latest] = await getDb()
    .select({ email: authDoorClaims.email })
    .from(authDoorClaims)
    .where(eq(authDoorClaims.profileId, profileId))
    .orderBy(desc(authDoorClaims.createdAt))
    .limit(1);
  return latest?.email ?? null;
}

async function lookDoorMail(code: string, token: string) {
  const parsed = doorCodeSchema.safeParse(code);
  if (!parsed.success) {
    noteDoorMailFault("missing", null, null);
    return { kind: "dead" as const };
  }
  const row = await doorByCode(parsed.data);
  if (!row) {
    noteDoorMailFault("missing", null, null);
    return { kind: "dead" as const };
  }
  const [claim] = await getDb()
    .select()
    .from(authDoorClaims)
    .where(
      and(
        eq(authDoorClaims.profileId, row.id),
        eq(authDoorClaims.tokenHash, hashToken(`${row.id}:${token}`)),
      ),
    )
    .limit(1);
  if (!claim) {
    noteDoorMailFault("missing", row.slug, null);
    return { kind: "dead" as const };
  }
  if (row.ownerUserId) {
    noteDoorMailFault("owned", row.slug, claim.email);
    return { kind: "dead" as const };
  }
  const latest = await latestDoorMailbox(row.id);
  if (!doorMailStillOpens({ ownerUserId: null, claimEmail: claim.email, latestEmail: latest ?? "" })) {
    noteDoorMailFault("used", row.slug, claim.email);
    return doorMailCanRenew(row) ? { kind: "renew" as const, row, claim } : { kind: "dead" as const };
  }
  return { kind: "live" as const, row, claim };
}

export const peekTrainerMailFn = createServerFn({ method: "GET" })
  .validator(doorMailSchema)
  .handler(async ({ data }) => {
    const look = await lookDoorMail(data.code, data.token);
    if (look.kind === "renew") return { ok: false as const, renew: true as const };
    if (look.kind !== "live") return null;
    void writeLog({
      level: "info",
      domain: "account",
      action: "account.claim",
      outcome: "success",
      message: "Ссылка из письма ещё действует.",
      subject: look.claim.email,
      target: look.row.slug,
    });
    return { ok: true as const, renew: false as const };
  });

export const openTrainerMailFn = createServerFn({ method: "POST" })
  .validator(doorMailSchema)
  .handler(async ({ data }) => {
    const found = await freshDoorClaim(data.code, data.token);
    if (!found) throw new AuthError("Ссылка уже не действует.", "INVALID_TOKEN");
    const { row, claim } = found;
    if (row.ownerUserId) {
      noteDoorMailFault("owned", row.slug, claim.email);
      throw new AuthError("Ссылка уже не действует.", "VALIDATION");
    }
    const request = getRequest();
    const openKind = doorMailOpenKind({
      preview: isLinkPreviewVisit(
        request.headers.get("user-agent") ?? "",
        clientIpFromHeaders(request.headers.get("x-real-ip")),
      ),
      holdFirst: claim.holdFirst,
    });
    if (openKind === "preview") {
      void writeLog({
        level: "info",
        domain: "account",
        action: "account.claim",
        outcome: "success",
        message: "Краулер открыл ссылку. Профиль не подтверждён.",
        subject: claim.email,
        target: row.slug,
      });
      return { ok: true as const, slug: row.slug, needsPassword: false, held: true as const };
    }
    if (openKind === "spare") {
      const [spent] = await getDb()
        .update(authDoorClaims)
        .set({ holdFirst: false })
        .where(and(eq(authDoorClaims.id, claim.id), eq(authDoorClaims.holdFirst, true)))
        .returning({ id: authDoorClaims.id });
      if (spent) {
        void writeLog({
          level: "info",
          domain: "account",
          action: "account.claim",
          outcome: "success",
          message: "Первое открытие ссылки не подтвердило профиль.",
          subject: claim.email,
          target: row.slug,
        });
        return { ok: true as const, slug: row.slug, needsPassword: false, held: true as const };
      }
    }
    const now = new Date();
    const email = claim.email;
    let user = await findUserByEmail(email);
    if (user && (user.status === "deleted" || user.status === "suspended")) {
      noteDoorMailFault("closed", row.slug, email);
      throw new AuthError("Ссылка уже не действует.", "VALIDATION");
    }
    if (user) {
      const roles = await getDb()
        .select({ role: userRoles.role })
        .from(userRoles)
        .where(eq(userRoles.userId, user.id));
      if (isStaff(roles.map((item) => item.role))) {
        noteDoorMailFault("closed", row.slug, email);
        throw new AuthError("Ссылка уже не действует.", "VALIDATION");
      }
      const [other] = await getDb()
        .select({ id: trainerProfiles.id })
        .from(trainerProfiles)
        .where(and(eq(trainerProfiles.ownerUserId, user.id), ne(trainerProfiles.id, row.id)))
        .limit(1);
      if (other) {
        noteDoorMailFault("owned", row.slug, email);
        throw new AuthError("Ссылка уже не действует.", "VALIDATION");
      }
      if (user.status === "pending_verification") {
        await getDb().update(users).set({
          passwordHash: await hashPassword(randomBytes(32).toString("base64url")),
          passwordSetAt: null,
          emailVerifiedAt: now,
          status: "active",
          needsPassword: true,
          lastSignupIntent: "trainer_claim",
          updatedAt: now,
        }).where(eq(users.id, user.id));
        await revokeAllUserSessions(user.id);
        user = { ...user, status: "active", needsPassword: true, emailVerifiedAt: now };
      }
    }
    if (!user) {
      const passwordHash = await hashPassword(randomBytes(32).toString("base64url"));
      try {
        const [created] = await getDb()
          .insert(users)
          .values({
            email,
            passwordHash,
            emailVerifiedAt: now,
            firstName: row.firstName || "Тренер",
            lastName: row.lastName || null,
            status: "active",
            lastSignupIntent: "trainer_claim",
            needsPassword: true,
          })
          .returning();
        user = created;
      } catch (error) {
        user = await findUserByEmail(email);
        if (!user) throw error;
        if (user.status === "deleted" || user.status === "suspended") {
          throw new AuthError("Ссылка уже не действует.", "VALIDATION");
        }
        const roles = await getDb()
          .select({ role: userRoles.role })
          .from(userRoles)
          .where(eq(userRoles.userId, user.id));
        if (isStaff(roles.map((item) => item.role))) {
          throw new AuthError("Ссылка уже не действует.", "VALIDATION");
        }
        const [other] = await getDb()
          .select({ id: trainerProfiles.id })
          .from(trainerProfiles)
          .where(and(eq(trainerProfiles.ownerUserId, user.id), ne(trainerProfiles.id, row.id)))
          .limit(1);
        if (other) throw new AuthError("Ссылка уже не действует.", "VALIDATION");
      }
      if (!user) throw new AuthError("Ссылка уже не действует.", "VALIDATION");
      await getDb().insert(userRoles).values({ userId: user.id, role: "trainer" }).onConflictDoNothing();
    }
    try {
      await attachDoorProfile(row.id, user.id, email);
    } catch (error) {
      if (!(error instanceof AuthError)) throw error;
      const [again] = await getDb()
        .select({ ownerUserId: trainerProfiles.ownerUserId })
        .from(trainerProfiles)
        .where(eq(trainerProfiles.id, row.id))
        .limit(1);
      if (again?.ownerUserId !== user.id) throw error;
    }
    await publishConfirmedDraft(row, { via: "door-letter", actorUserId: user.id, subject: email });
    const { openDoorSession } = await import("@/lib/catalog/trainer-door-session");
    await openDoorSession(user.id);
    void writeLog({
      level: "info",
      domain: "account",
      action: "account.claim",
      outcome: "success",
      message: "Письмо открыло профиль. Почта подтверждена.",
      subject: email,
      actorUserId: user.id,
      target: row.slug,
    });
    const { sendWelcomeOnPublish } = await import("@/lib/messages/welcome");
    await sendWelcomeOnPublish({
      previous: row.status,
      next: row.status === "draft" ? "published" : row.status,
      ownerUserId: user.id,
      firstName: row.firstName,
      confirmed: true,
      ownerAttached: true,
      confirmedAccount: row.status === "published",
    });
    return { ok: true as const, slug: row.slug, needsPassword: user.needsPassword };
  });
/** Password chosen after the confirmation letter. The letter already published the card. */
export const setDoorPasswordFn = createServerFn({ method: "POST" })
  .middleware([requireSessionMiddleware])
  .validator(z.object({
    password: z.string().min(1).max(128),
    passwordConfirm: z.string().min(1).max(128),
  }))
  .handler(async ({ data, context }) => {
    if (data.password !== data.passwordConfirm) throw new AuthError("Пароли не совпадают.", "VALIDATION");
    const policyError = validatePasswordStrength(data.password);
    if (policyError) throw new AuthError(policyError, "WEAK_PASSWORD");
    if (context.user.lastSignupIntent !== "trainer_claim" || !context.user.needsPassword) {
      throw new AuthError("Пароль уже задан.", "VALIDATION");
    }
    const [owned] = await getDb().select({
      slug: trainerProfiles.slug,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      avatarPath: trainerProfiles.avatarPath,
    }).from(trainerProfiles).where(eq(trainerProfiles.ownerUserId, context.user.id)).limit(1);
    if (!owned) throw new AuthError("Пароль уже задан.", "VALIDATION");

    const now = new Date();
    await getDb().update(users).set({
      passwordHash: await hashPassword(data.password),
      passwordSetAt: now,
      needsPassword: false,
      updatedAt: now,
    }).where(eq(users.id, context.user.id));
    void writeLog({
      level: "info",
      domain: "account",
      action: "account.password",
      outcome: "success",
      message: "Тренер задал пароль по короткой ссылке.",
      subject: isPendingSignupEmail(context.user.email) ? null : context.user.email,
      actorUserId: context.user.id,
      target: owned.slug,
    });

    let mailed = false;
    if (isPendingSignupEmail(context.user.email)) {
      return { ok: true as const, mailed, slug: owned.slug, message: "Дальше можно работать со своим аккаунтом." };
    }
    try {
      const letter = renderLetter({
        service: true,
        title: "Поздравляем!",
        lead: "Мы создали ваш аккаунт. Рады, что вы теперь с нами.",
        person: {
          name: [owned.firstName, owned.lastName].filter(Boolean).join(" ") || "Тренер",
          avatarUrl: owned.avatarPath,
          caption: "Ваш профиль",
        },
        lines: [
          "Пароль сохранён, кабинет тренера открыт.",
          "Дальше работаем вместе: профиль, люди, которые вас ищут, и всё, что захочется поправить. Если появится вопрос, просто напишите нам.",
          "Спасибо!",
        ],
        action: { href: `${doorMailOrigin()}/trainers/${owned.slug}`, label: "Открыть профиль" },
      });
      await sendMail({
        to: [context.user.email],
        subject: "Поздравляем, аккаунт создан · trenio.by",
        text: letter.text,
        html: letter.html,
      });
      mailed = true;
      void writeLog({
        level: "info",
        domain: "email",
        action: "email.send",
        outcome: "success",
        message: "Письмо о создании аккаунта отправлено.",
        subject: context.user.email,
        actorUserId: context.user.id,
        target: owned.slug,
      });
    } catch (error) {
      logCaught("email", "email.send", error, { subject: context.user.email, target: owned.slug });
    }
    return {
      ok: true as const,
      mailed,
      slug: owned.slug,
      message: "Дальше можно работать со своим аккаунтом.",
    };
  });
