import { randomBytes } from "node:crypto";
import path from "node:path";

import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";

import { requireAuthMiddleware } from "@/auth/middleware";
import { clientIpFromHeaders } from "@/auth/request-meta";
import { consumeRateLimit, RATE_LIMITED_MESSAGE } from "@/auth/rate-limit";
import { getDb } from "@/db";
import { trainerProfiles, users } from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { copyCardFaceToAccount } from "@/lib/catalog/account-face";
import { markLogged, writeLog } from "@/lib/log/logger";
import { logTrainerPresence } from "@/lib/log/trainer-journal";
import { stampTrainerPublished } from "@/lib/catalog/trainer-published";
import { stampTrainerRevision } from "@/lib/catalog/trainer-revision";
import { publishMessage } from "@/lib/catalog/trainer-verify-log";
import { renderLetter } from "@/lib/mail/letter";
import { sendMail } from "@/lib/mail/send.server";
import { SITE_EMAIL } from "@/lib/seo/site";
import { formatBelarusPhone } from "@/lib/auth/phone";
import { cabinetInstagram } from "@/lib/catalog/trainer-contact-cross";
import { ensureTrainerDoorSchema } from "@/lib/catalog/trainer-door-schema";
import { canonicalThreadsUrl } from "@/lib/catalog/threads-url";
import { canonicalInstagramUrl, canonicalTelegramUrl, parseTelegramHandle } from "@/lib/catalog/trainer-welcome";
import { normalizeEmail } from "@/auth/password";
import { isPendingSignupEmail, visibleAccountEmail } from "@/lib/auth/pending-email";
import { hasAnyRole } from "@/lib/auth/roles";
import type { UserRole } from "@/lib/auth/types";
import { assertBelarusCity } from "@/lib/catalog/belarus-city.server";
import { readCertificates, type TrainerCertificate } from "@/lib/catalog/certificate-file";
import { effectiveAudiences, type TrainerAudience, type TrainerFormat } from "@/lib/catalog/published-trainers";
import { joinTrainerName, trainerNameParts } from "@/lib/catalog/trainer-name";
import { trainerAccountReady } from "@/lib/catalog/trainer-verified";
import { isUnlistedTrainer, unlistedPageStatus } from "@/lib/catalog/unlisted-trainer";
import { editorHtml, reviewPlainText, reviewTextLength, sanitizeReviewHtml } from "@/lib/catalog/review-html";
import { writeImageSet } from "@/lib/images/store";
import { MAX_TRAINER_SPORTS, trainerSportSlugs, trainerSportsFromSlugs } from "@/lib/catalog/sport-taxonomy";
import { mirrorTrainingPlace, resolveTrainingPlaces } from "@/lib/geo/resolve";
import { placesFromProfile, placesShape, savedWithMapNotice, type TrainerPlace } from "@/lib/geo/schemas";

const CYR: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "j",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

function slugify(value: string, max = 18) {
  const latin = value.toLowerCase().split("").map((char) => CYR[char] ?? char).join("");
  return latin.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max).replace(/-+$/g, "") || "trainer";
}

/** The person's own card. A club-made trainer shares the account and stays out of this lookup. */
function personalTrainer(userId: string) {
  return and(eq(trainerProfiles.ownerUserId, userId), ne(trainerProfiles.createdSource, "branch_created"));
}

export type OwnTrainerProfile = {
  firstName: string;
  lastName: string;
  headline: string;
  bio: string;
  about: string;
  sportSlugs: string[];
  city: string;
  district: string;
  places: TrainerPlace[];
  priceFrom: number | null;
  phone: string;
  instagram: string;
  telegram: string;
  threads: string;
  email: string;
  experienceYears: number;
  formats: TrainerFormat[];
  audiences: TrainerAudience[];
  avatarPath: string;
  slug: string;
  photos: string[];
  certificates: TrainerCertificate[];
  phoneVerified: boolean;
  emailVerified: boolean;
  /** Staff or confirmation flag. The green seal also needs a confirmed mailbox or mobile. */
  verified: boolean;
  telegramVerified: boolean;
  createdSource: string;
  /** «Не показывать на странице» is on. The contact stays in the cabinet. */
  hidePhone: boolean;
  hideInstagram: boolean;
  hideTelegram: boolean;
  hideThreads: boolean;
  hideEmail: boolean;
  offerAccepted: boolean;
  privacyAccepted: boolean;
  status: OwnProfileStatus;
  /** Stored page status, including a draft that is not in the catalog yet. */
  pageStatus: PageStatus;
  /** The owner agreed to publish while the account was still unconfirmed. */
  publishAsked: boolean;
};

export const OWN_PROFILE_STATUSES = ["published", "hidden", "archived"] as const;
export type OwnProfileStatus = (typeof OWN_PROFILE_STATUSES)[number];
export const PAGE_STATUSES = ["draft", "published", "hidden", "archived"] as const;
export type PageStatus = (typeof PAGE_STATUSES)[number] | "declined";

/** The status stored on the card. A refusal stays a refusal. Anything else outside the four values reads as unpublished. */
/** An unconfirmed account does not enter the catalog from the cabinet. The yes is a request for staff. */
export function holdsUnverifiedPublish(next: OwnProfileStatus, ready: boolean) {
  return next === "published" && !ready;
}

export function pageStatusOf(status: string | null | undefined): PageStatus {
  if (status === "declined") return "declined";
  if (status === "published" || status === "hidden" || status === "archived" || status === "draft") return status;
  return "draft";
}
export const NICK_SUPPORT_MAX = 1000;

export const setOwnTrainerPageStatusFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ status: z.enum(OWN_PROFILE_STATUSES) }))
  .handler(async ({ data, context }) => {
    assertTrainer(context.user.roles);
    const [row] = await getDb()
      .select({
        id: trainerProfiles.id,
        slug: trainerProfiles.slug,
        status: trainerProfiles.status,
        firstName: trainerProfiles.firstName,
        verified: trainerProfiles.verified,
        publishRequestedAt: trainerProfiles.publishRequestedAt,
        emailVerifiedAt: users.emailVerifiedAt,
        phoneVerifiedAt: users.phoneVerifiedAt,
      })
      .from(trainerProfiles)
      .leftJoin(users, eq(users.id, trainerProfiles.ownerUserId))
      .where(personalTrainer(context.user.id))
      .limit(1);
    if (!row) throw new AuthError("Карточка ещё не создана.", "VALIDATION");
    if (row.status === "declined") {
      throw new AuthError("Сейчас страницу нельзя вернуть в каталог.", "FORBIDDEN");
    }
    const ready = trainerAccountReady({
      verified: row.verified,
      emailVerifiedAt: row.emailVerifiedAt,
      phoneVerifiedAt: row.phoneVerifiedAt,
    });
    if (holdsUnverifiedPublish(data.status, ready)) {
      if (!row.publishRequestedAt) {
        await getDb().transaction(async (tx) => {
          await stampTrainerRevision(tx, "cabinet", context.user.id);
          await tx.update(trainerProfiles).set({
            publishRequestedAt: new Date(),
            updatedAt: new Date(),
          }).where(eq(trainerProfiles.id, row.id));
        });
        void writeLog({
          level: "info",
          domain: "form",
          action: "form.trainer_profile",
          outcome: "success",
          message: "Тренер попросил опубликовать карточку. Публикации не было. Не сотрудник.",
          actorUserId: context.user.id,
          subject: context.user.email,
          target: row.slug,
          context: { via: "cabinet", staff: false, published: false },
        });
      }
      return { ok: true as const, status: pageStatusOf(row.status), requested: true as const };
    }
    if (row.status !== data.status) {
      await getDb().transaction(async (tx) => {
        await stampTrainerRevision(tx, "cabinet", context.user.id);
        await tx.update(trainerProfiles).set({
          status: data.status,
          publishRequestedAt: null,
          updatedAt: new Date(),
        }).where(eq(trainerProfiles.id, row.id));
      });
      await stampTrainerPublished(row.slug);
    }
    logTrainerPresence({
      created: false,
      previous: row.status,
      next: data.status,
      slug: row.slug,
      actorUserId: context.user.id,
      subject: context.user.email,
      mode: "save",
    });
    const { sendWelcomeOnPublish } = await import("@/lib/messages/welcome");
    await sendWelcomeOnPublish({
      previous: row.status,
      next: data.status,
      ownerUserId: context.user.id,
      firstName: row.firstName,
      confirmed: ready,
    });
    void writeLog({
      level: "info",
      domain: "form",
      action: "form.trainer_profile",
      outcome: "success",
      message: data.status === "published" ? publishMessage("cabinet", true, true) : ownStatusMessage(data.status),
      actorUserId: context.user.id,
      subject: context.user.email,
      target: row.slug,
      context: data.status === "published" ? { via: "cabinet", staff: false } : undefined,
    });
    return { ok: true as const, status: data.status, requested: false as const };
  });

export const saveOwnTrainerHeadlineFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ headline: z.string().trim().max(200) }))
  .handler(async ({ data, context }) => {
    assertTrainer(context.user.roles);
    const headline = data.headline.trim();
    const [row] = await getDb()
      .select({ id: trainerProfiles.id, slug: trainerProfiles.slug })
      .from(trainerProfiles)
      .where(personalTrainer(context.user.id))
      .limit(1);
    if (!row) throw new AuthError("Карточка ещё не создана.", "VALIDATION");
    if (!headline) {
      const error = new AuthError("Укажите заголовок.", "VALIDATION");
      void writeLog({
        level: "warn",
        domain: "form",
        action: "form.trainer_headline",
        outcome: "denied",
        message: error.message,
        actorUserId: context.user.id,
        subject: context.user.email,
        target: row.slug,
        error,
      });
      throw error;
    }
    try {
      await getDb().transaction(async (tx) => {
        await stampTrainerRevision(tx, "cabinet", context.user.id);
        await tx.update(trainerProfiles).set({
          headline,
          updatedAt: new Date(),
        }).where(eq(trainerProfiles.id, row.id));
      });
      void writeLog({
        level: "info",
        domain: "form",
        action: "form.trainer_headline",
        outcome: "success",
        message: "Заголовок карточки сохранён.",
        actorUserId: context.user.id,
        subject: context.user.email,
        target: row.slug,
      });
      return { ok: true as const };
    } catch (error) {
      void writeLog({
        level: "error",
        domain: "form",
        action: "form.trainer_headline",
        outcome: "failure",
        message: "Заголовок карточки не сохранился.",
        actorUserId: context.user.id,
        subject: context.user.email,
        target: row.slug,
        error,
      });
      const failure = new AuthError("Не удалось сохранить заголовок.", "VALIDATION");
      markLogged(failure);
      throw failure;
    }
  });

/** A profile save keeps a draft and a refusal. Only the page control moves those. */
export function keptPageStatus(current: string | null | undefined, next: OwnProfileStatus): OwnProfileStatus | "draft" | "declined" {
  if (current === "declined" || current === "draft") return current;
  return next;
}

/** A draft has no selected page mode. The facing value is published, and only the page control stores it. */
export function ownFacingStatus(status: string | null | undefined): OwnProfileStatus {
  if (status === "declined") return "archived";
  if (status === "hidden" || status === "archived" || status === "published") return status;
  return "published";
}

function ownStatusMessage(status: OwnProfileStatus) {
  if (status === "published") return "Профиль опубликован.";
  if (status === "hidden") return "Профиль скрыт. В каталоге его нет.";
  return "Профиль снят с публикации.";
}

const emptyProfile: OwnTrainerProfile = {
  firstName: "",
  lastName: "",
  headline: "",
  bio: "",
  about: "",
  sportSlugs: [],
  city: "",
  district: "",
  places: [],
  priceFrom: null,
  phone: "",
  instagram: "",
  telegram: "",
  threads: "",
  email: "",
  experienceYears: 0,
  formats: [],
  audiences: ["adult"],
  avatarPath: "",
  slug: "",
  photos: [],
  certificates: [],
  phoneVerified: false,
  emailVerified: false,
  verified: false,
  telegramVerified: false,
  createdSource: "",
  hidePhone: false,
  hideInstagram: false,
  hideTelegram: false,
  hideThreads: false,
  hideEmail: false,
  offerAccepted: false,
  privacyAccepted: false,
  status: "published",
  pageStatus: "draft",
  publishAsked: false,
};

const saveSchema = z.object({
  headline: z.string().trim().max(200),
  bio: z.string().trim().max(4000),
  about: z.string().trim().max(8000),
  sportSlugs: z.array(z.string().trim().min(1).max(40)).max(MAX_TRAINER_SPORTS),
  city: z.string().trim().max(120),
  district: z.string().trim().max(120),
  ...placesShape,
  priceFrom: z.number().int().min(1).max(1_000_000).nullable(),
  instagram: z.string().trim().max(300),
  telegram: z.string().trim().max(300),
  email: z.string().trim().max(320),
  experienceYears: z.number().int().min(0).max(80),
  status: z.enum(OWN_PROFILE_STATUSES),
  formats: z.array(z.enum(["individual", "group", "online", "offline"])).max(4),
  audiences: z.array(z.enum(["adult", "teen", "kid"])).max(3),
  image: z.string().max(2_200_000).optional(),
});

function assertTrainer(roles: UserRole[]) {
  if (!hasAnyRole(roles, ["trainer", "club"])) {
    throw new AuthError("Профиль тренера доступен роли тренера.", "FORBIDDEN");
  }
}

function instagramHandle(raw: string, userId: string) {
  const fromUrl = raw.match(/instagram\.com\/([A-Za-z0-9._]+)/i)?.[1];
  const handle = (fromUrl || raw.replace(/^@/, "")).replace(/[^A-Za-z0-9._]/g, "").slice(0, 30);
  return handle || `self${userId.replace(/-/g, "").slice(0, 12)}`;
}

export const getOwnTrainerProfileFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    assertTrainer(context.user.roles);
    await ensureTrainerDoorSchema();
    const db = getDb();
    const [account] = await db
      .select({
        phone: users.phone,
        phoneVerifiedAt: users.phoneVerifiedAt,
        email: users.email,
        emailVerifiedAt: users.emailVerifiedAt,
      })
      .from(users)
      .where(eq(users.id, context.user.id))
      .limit(1);
    const [row] = await db
      .select()
      .from(trainerProfiles)
      .where(personalTrainer(context.user.id))
      .limit(1);
    const phone = formatBelarusPhone(account?.phone || row?.phone || "");
    const phoneVerified = account?.phoneVerifiedAt != null;
    const email = visibleAccountEmail(normalizeEmail(account?.email ?? ""));
    const emailVerified = account?.emailVerifiedAt != null && email !== "";
    if (!row) return { ...emptyProfile, phone, phoneVerified, email, emailVerified };
    const version = row.updatedAt.getTime();
    const name = trainerNameParts(row.firstName, row.lastName, row.fullName);
    return {
      firstName: name.firstName,
      lastName: name.lastName,
      headline: row.headline,
      bio: row.bio,
      about: editorHtml(row.about),
      sportSlugs: trainerSportSlugs(row.sports.map((sport) => sport.slug)),
      city: row.city,
      district: row.district,
      places: placesFromProfile(row),
      priceFrom: row.priceFrom != null && row.priceFrom >= 1 ? row.priceFrom : null,
      phone,
      instagram: cabinetInstagram({
        instagramUrl: row.instagramUrl,
        instagramHandle: row.instagramHandle,
        createdSource: row.createdSource,
      }),
      telegram: row.telegram,
      threads: row.threads,
      email,
      experienceYears: row.experienceYears >= 1 ? row.experienceYears : 0,
      formats: row.formats,
      audiences: effectiveAudiences(row.audiences),
      avatarPath: row.avatarPath,
      slug: row.slug,
      photos: (row.photos.length > 0 ? row.photos : row.avatarPath ? [row.avatarPath] : []).map((item) => `${item}?v=${version}`),
      certificates: readCertificates(row.certificates).map((item) => ({ ...item, path: `${item.path}?v=${version}` })),
      phoneVerified,
      emailVerified,
      verified: row.verified,
      telegramVerified: row.telegramVerifiedAt != null,
      createdSource: row.createdSource,
      hidePhone: row.hidePhone,
      hideInstagram: row.hideInstagram,
      hideTelegram: row.hideTelegram,
      hideThreads: row.hideThreads,
      hideEmail: row.hideEmail,
      offerAccepted: row.offerAcceptedAt != null,
      privacyAccepted: row.privacyAcceptedAt != null,
      status: ownFacingStatus(row.status),
      pageStatus: pageStatusOf(row.status),
      publishAsked: row.publishRequestedAt != null && row.status !== "published" && row.status !== "declined",
    };
  });

const CONTACT_CHANNELS = ["phone", "instagram", "telegram", "threads", "email"] as const;

export const setOwnContactHiddenFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({
    channel: z.enum(CONTACT_CHANNELS),
    hidden: z.boolean(),
  }))
  .handler(async ({ data, context }) => {
    assertTrainer(context.user.roles);
    await ensureTrainerDoorSchema();
    const [row] = await getDb()
      .select({ id: trainerProfiles.id, slug: trainerProfiles.slug })
      .from(trainerProfiles)
      .where(personalTrainer(context.user.id))
      .limit(1);
    if (!row) throw new AuthError("Карточка ещё не создана.", "VALIDATION");
    const hidden = {
      phone: { hidePhone: data.hidden },
      instagram: { hideInstagram: data.hidden },
      telegram: { hideTelegram: data.hidden },
      threads: { hideThreads: data.hidden },
      email: { hideEmail: data.hidden },
    }[data.channel];
    await getDb().transaction(async (tx) => {
      await stampTrainerRevision(tx, "cabinet", context.user.id);
      await tx.update(trainerProfiles).set({ ...hidden, updatedAt: new Date() }).where(eq(trainerProfiles.id, row.id));
    });
    void writeLog({
      level: "info",
      domain: "form",
      action: "form.trainer_contact",
      outcome: "success",
      message: data.hidden ? "hidden" : "shown",
      actorUserId: context.user.id,
      subject: context.user.email,
      target: `${row.slug}:${data.channel}`,
    });
    return { ok: true as const };
  });

export const saveOwnTrainerProfileFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(saveSchema)
  .handler(async ({ data, context }) => {
    assertTrainer(context.user.roles);
    const db = getDb();
    const [existing] = await db
      .select()
      .from(trainerProfiles)
      .where(personalTrainer(context.user.id))
      .limit(1);

    const [account] = await db
      .select({
        phone: users.phone,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        emailVerifiedAt: users.emailVerifiedAt,
        phoneVerifiedAt: users.phoneVerifiedAt,
      })
      .from(users)
      .where(eq(users.id, context.user.id))
      .limit(1);
    const firstName = (account?.firstName ?? "").trim().slice(0, 100);
    const lastName = (account?.lastName ?? "").trim().slice(0, 100);
    if (!firstName) {
      throw new AuthError("Укажите имя в настройках.", "VALIDATION");
    }
    const bio = sanitizeReviewHtml(data.bio);
    if (!reviewPlainText(bio)) {
      throw new AuthError("Напишите, как вас представить.", "VALIDATION");
    }
    if (!data.headline.trim()) {
      throw new AuthError("Укажите заголовок.", "VALIDATION");
    }
    const lead = isUnlistedTrainer(existing?.slug);
    const sports = lead ? [] : trainerSportsFromSlugs(data.sportSlugs).sports;
    if (!lead && sports.length < 1) {
      throw new AuthError("Выберите хотя бы один вид спорта.", "VALIDATION");
    }
    if (sports.length > MAX_TRAINER_SPORTS) {
      throw new AuthError("Можно выбрать не больше пяти видов спорта.", "VALIDATION");
    }
    if (!lead && !data.city.trim()) {
      throw new AuthError("Выберите город.", "VALIDATION");
    }
    const city = data.city.trim() ? await assertBelarusCity(data.city) : "";
    const phone = formatBelarusPhone(account?.phone || existing?.phone || "");
    let avatarPath = existing?.avatarPath ?? "";

    if (data.image) {
      const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=\s]+)$/.exec(data.image);
      if (!match) throw new AuthError("Фото карточки должно быть изображением.", "VALIDATION");
      const buffer = Buffer.from(match[1].replace(/\s/g, ""), "base64");
      if (buffer.length > 1_500_000) throw new AuthError("Фото больше 1,5 МБ.", "VALIDATION");
      const relative = `/trainers/self/${context.user.id}.jpg`;
      await writeImageSet(buffer, path.join(process.cwd(), "public", relative));
      avatarPath = `${relative}?v=${Date.now()}`;
    }

    const places = await resolveTrainingPlaces(data.places, existing ? placesFromProfile(existing) : []);
    const mirror = mirrorTrainingPlace(places);
    const storedAvatar = avatarPath.split("?")[0];
    const photos = data.image
      ? [storedAvatar, ...(existing?.photos ?? []).filter((item) => item !== storedAvatar)].slice(0, 9)
      : undefined;
    const values = {
      firstName,
      lastName,
      fullName: joinTrainerName(firstName, lastName),
      headline: data.headline,
      bio,
      about: lead
        ? []
        : (() => {
            const html = sanitizeReviewHtml(data.about);
            return reviewPlainText(html) ? [html] : [];
          })(),
      sports,
      primarySport: sports[0] ?? null,
      city,
      citySlug: city ? slugify(city) : "",
      district: data.district,
      trainingPlaces: places,
      address: mirror.address,
      addressLat: mirror.addressLat,
      addressLng: mirror.addressLng,
      geocodeStatus: mirror.geocodeStatus,
      priceFrom: lead ? null : data.priceFrom,
      phone,
      instagramUrl: data.instagram,
      telegram: data.telegram,
      email: visibleAccountEmail(normalizeEmail(account?.email ?? "")),
      emailVerifiedAt: visibleAccountEmail(account?.email) ? account?.emailVerifiedAt ?? null : null,
      instagramHandle: instagramHandle(data.instagram, context.user.id),
      experienceYears: lead ? 0 : data.experienceYears,
      formats: lead ? [] : [...new Set(data.formats)],
      audiences: lead ? [] : effectiveAudiences(data.audiences),
      status: unlistedPageStatus(existing?.slug, keptPageStatus(existing?.status, data.status)),
      avatarPath: storedAvatar,
      ...(photos ? { photos } : {}),
      updatedAt: new Date(),
    };

    let profileSlug = existing?.slug ?? values.instagramHandle;
    try {
    if (existing) {
      if (existing.instagramHandle) {
        values.instagramHandle = existing.instagramHandle;
        values.instagramUrl = existing.instagramUrl;
      }
      await db.transaction(async (tx) => {
        await stampTrainerRevision(tx, "cabinet", context.user.id);
        await tx.update(trainerProfiles).set(values).where(eq(trainerProfiles.id, existing.id));
      });
    } else {
      const slugBase = slugify(joinTrainerName(firstName, lastName) || context.user.firstName);
      let slug = slugBase;
      const [clash] = await db.select({ id: trainerProfiles.id }).from(trainerProfiles).where(eq(trainerProfiles.slug, slug)).limit(1);
      if (clash) slug = `${slugBase.slice(0, 14)}-${context.user.id.slice(0, 3)}`.slice(0, 18);
      profileSlug = slug;
      const claimToken = randomBytes(32).toString("base64url");
      const [created] = await db.transaction(async (tx) => {
        await stampTrainerRevision(tx, "cabinet", context.user.id);
        return tx.insert(trainerProfiles).values({
          ...values,
          slug,
          sourceUrl: data.instagram || `https://trenio.by/trainers/${slug}`,
          claimStatus: "claimed",
          createdSource: "self",
          ownerUserId: context.user.id,
          claimToken,
          claimPath: `/trainers/claim/${claimToken}`,
          claimedAt: new Date(),
        }).returning({ id: trainerProfiles.id });
      });
      const { grantPlainUserLike } = await import("@/lib/catalog/plain-user-like.server");
      await grantPlainUserLike(created.id);
    }

    await stampTrainerPublished(profileSlug);
    await copyCardFaceToAccount(context.user.id, storedAvatar, photos ?? existing?.photos);
    const savedStatus = unlistedPageStatus(existing?.slug, keptPageStatus(existing?.status, data.status));
    const publishedNow = existing?.status !== "published" && savedStatus === "published";
    const withdrawnNow = existing?.status === "published" && savedStatus !== "published";
    const savedNotice = savedStatus === "draft" || savedStatus === "declined"
      ? "Профиль сохранён."
      : ownStatusMessage(savedStatus);
    logTrainerPresence({
      created: !existing,
      previous: existing?.status ?? null,
      next: savedStatus,
      slug: profileSlug,
      actorUserId: context.user.id,
      subject: context.user.email,
      source: "self",
      mode: "save",
    });
    const { sendWelcomeOnPublish } = await import("@/lib/messages/welcome");
    await sendWelcomeOnPublish({
      previous: existing?.status ?? null,
      next: savedStatus,
      ownerUserId: context.user.id,
      firstName,
      confirmed: trainerAccountReady({
        verified: existing?.verified === true,
        emailVerifiedAt: account?.emailVerifiedAt ?? null,
        phoneVerifiedAt: account?.phoneVerifiedAt ?? null,
      }),
    });
    void writeLog({
      level: "info",
      domain: "form",
      action: "form.trainer_profile",
      outcome: "success",
      message: publishedNow
        ? publishMessage("cabinet", true, true)
        : withdrawnNow
          ? publishMessage("cabinet", false, true)
          : savedNotice,
      actorUserId: context.user.id,
      subject: isPendingSignupEmail(context.user.email) ? null : context.user.email,
      target: profileSlug,
      context: publishedNow || withdrawnNow ? { via: "cabinet", staff: false } : undefined,
    });
    return {
      ok: true as const,
      message: savedWithMapNotice(savedNotice, places),
      avatarPath,
    };
    } catch (error) {
      if (error instanceof AuthError) {
        void writeLog({
          level: "warn",
          domain: "form",
          action: "form.trainer_profile",
          outcome: "denied",
          message: error.message,
          actorUserId: context.user.id,
          subject: context.user.email,
          target: profileSlug,
          error,
        });
        throw error;
      }
      const code = (error as { code?: string; cause?: { code?: string } }).code
        ?? (error as { cause?: { code?: string } }).cause?.code;
      if (code === "23505") {
        const taken = new AuthError("Такой адрес Instagram или адрес карточки уже занят.", "VALIDATION");
        void writeLog({
          level: "warn",
          domain: "form",
          action: "form.trainer_profile",
          outcome: "denied",
          message: taken.message,
          actorUserId: context.user.id,
          subject: context.user.email,
          target: profileSlug,
          error: taken,
        });
        throw taken;
      }
      void writeLog({
        level: "error",
        domain: "form",
        action: "form.trainer_profile",
        outcome: "failure",
        message: "Карточка тренера не сохранилась.",
        actorUserId: context.user.id,
        subject: context.user.email,
        error,
      });
      const failure = new AuthError("Не удалось сохранить профиль.", "VALIDATION");
      markLogged(failure);
      throw failure;
    }
  });

export const requestNickSupportFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({
    request: z.string().trim().min(1).max(4000),
  }))
  .handler(async ({ data, context }) => {
    assertTrainer(context.user.roles);
    const request = data.request.trim();
    const chars = reviewTextLength(request);
    if (!reviewPlainText(request) || chars < 1) {
      throw new AuthError("Напишите, какой ник нужен.", "VALIDATION");
    }
    if (chars > NICK_SUPPORT_MAX) {
      throw new AuthError("Запрос не длиннее 1000 символов.", "VALIDATION");
    }
    const ip = clientIpFromHeaders(getRequest().headers.get("x-real-ip"));
    const byUser = await consumeRateLimit(`support:nick:${context.user.id}`, 60 * 60_000, 5);
    const byIp = byUser.ok ? await consumeRateLimit(`support:nick:ip:${ip}`, 60 * 60_000, 8) : byUser;
    if (!byUser.ok || !byIp.ok) {
      void writeLog({
        level: "warn",
        domain: "form",
        action: "form.nick_support",
        outcome: "denied",
        message: RATE_LIMITED_MESSAGE,
        actorUserId: context.user.id,
        subject: context.user.email,
      });
      throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    }
    const [profile] = await getDb()
      .select({
        slug: trainerProfiles.slug,
        firstName: trainerProfiles.firstName,
        lastName: trainerProfiles.lastName,
        fullName: trainerProfiles.fullName,
      })
      .from(trainerProfiles)
      .where(personalTrainer(context.user.id))
      .limit(1);
    if (!profile?.slug) {
      void writeLog({
        level: "warn",
        domain: "form",
        action: "form.nick_support",
        outcome: "denied",
        message: "Карточка тренера не привязана.",
        actorUserId: context.user.id,
        subject: context.user.email,
      });
      throw new AuthError("Карточка в каталоге к этому аккаунту пока не привязана.", "VALIDATION");
    }
    const name = joinTrainerName(profile.firstName || context.user.firstName, profile.lastName || context.user.lastName)
      || profile.fullName
      || context.user.email;
    const letter = renderLetter({
      title: "Запрос в поддержку",
      lead: "Смена ника",
      service: true,
      lines: [
        `Кто: ${name}`,
        `Почта: ${context.user.email}`,
        `Сейчас: /trainers/${profile.slug}`,
      ],
      quote: request,
    });
    const sent = await sendMail({
      to: [SITE_EMAIL],
      subject: "[SUPPORT REQUEST]",
      text: letter.text,
      html: letter.html,
    });
    if (!sent) {
      void writeLog({
        level: "error",
        domain: "form",
        action: "form.nick_support",
        outcome: "failure",
        message: "Запрос на смену ника не отправился.",
        actorUserId: context.user.id,
        subject: context.user.email,
        target: profile.slug,
      });
      const failure = new AuthError("Не удалось отправить запрос. Попробуйте ещё раз.", "VALIDATION");
      markLogged(failure);
      throw failure;
    }
    void writeLog({
      level: "info",
      domain: "form",
      action: "form.nick_support",
      outcome: "success",
      message: "Запрос на смену ника отправлен.",
      actorUserId: context.user.id,
      subject: context.user.email,
      target: profile.slug,
      context: { chars },
    });
    return { ok: true as const, message: "Запрос отправлен. Мы ответим на почту." };
  });

async function ownTrainerCard(userId: string) {
  const [existing] = await getDb()
    .select({ id: trainerProfiles.id, slug: trainerProfiles.slug })
    .from(trainerProfiles)
    .where(personalTrainer(userId))
    .limit(1);
  return existing ?? null;
}

function missingTrainerCard(userId: string, email: string): never {
  void writeLog({
    level: "warn",
    domain: "form",
    action: "form.trainer_contacts",
    outcome: "denied",
    message: "Карточка тренера не привязана.",
    actorUserId: userId,
    subject: email,
  });
  throw new AuthError("Карточка в каталоге к этому аккаунту пока не привязана.", "VALIDATION");
}

export const saveOwnTrainerInstagramFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({
    instagram: z.string().trim().max(300),
  }))
  .handler(async ({ data, context }) => {
    assertTrainer(context.user.roles);
    const existing = await ownTrainerCard(context.user.id);
    if (!existing) missingTrainerCard(context.user.id, context.user.email);
    const stored = canonicalInstagramUrl(data.instagram);
    if (stored == null) {
      void writeLog({
        level: "warn",
        domain: "form",
        action: "form.trainer_contacts",
        outcome: "denied",
        message: "Instagram не сохранился: нужна ссылка на профиль или имя аккаунта.",
        actorUserId: context.user.id,
        subject: context.user.email,
        target: existing.slug,
      });
      throw new AuthError("Укажите ссылку на профиль Instagram или имя аккаунта.", "VALIDATION");
    }
    await getDb().transaction(async (tx) => {
      await stampTrainerRevision(tx, "cabinet", context.user.id);
      await tx.update(trainerProfiles).set({
        instagramUrl: stored,
        updatedAt: new Date(),
      }).where(eq(trainerProfiles.id, existing.id));
    });
    void writeLog({
      level: "info",
      domain: "form",
      action: "form.trainer_contacts",
      outcome: "success",
      message: stored ? "Instagram профиля сохранён." : "Instagram профиля убран.",
      actorUserId: context.user.id,
      subject: context.user.email,
      target: existing.slug,
    });
    return { ok: true as const, message: stored ? "Instagram сохранён." : "Instagram убран со страницы." };
  });

export const saveOwnTrainerTelegramFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({
    telegram: z.string().trim().max(300),
  }))
  .handler(async ({ data, context }) => {
    assertTrainer(context.user.roles);
    const [existing] = await getDb()
      .select({
        id: trainerProfiles.id,
        slug: trainerProfiles.slug,
        telegram: trainerProfiles.telegram,
        telegramVerifiedAt: trainerProfiles.telegramVerifiedAt,
      })
      .from(trainerProfiles)
      .where(personalTrainer(context.user.id))
      .limit(1);
    if (!existing) missingTrainerCard(context.user.id, context.user.email);
    const stored = canonicalTelegramUrl(data.telegram);
    if (stored == null) {
      void writeLog({
        level: "warn",
        domain: "form",
        action: "form.trainer_contacts",
        outcome: "denied",
        message: "Telegram не сохранился: нужна ссылка на профиль или имя аккаунта.",
        actorUserId: context.user.id,
        subject: context.user.email,
        target: existing.slug,
      });
      throw new AuthError("Укажите ссылку на профиль Telegram или имя аккаунта.", "VALIDATION");
    }
    const previous = parseTelegramHandle(existing.telegram);
    const next = parseTelegramHandle(stored);
    const sameTelegram = Boolean(previous && next && previous.toLowerCase() === next.toLowerCase());
    await getDb().transaction(async (tx) => {
      await stampTrainerRevision(tx, "cabinet", context.user.id);
      await tx.update(trainerProfiles).set({
        telegram: stored,
        telegramVerifiedAt: sameTelegram ? existing.telegramVerifiedAt : null,
        updatedAt: new Date(),
      }).where(eq(trainerProfiles.id, existing.id));
    });
    void writeLog({
      level: "info",
      domain: "form",
      action: "form.trainer_contacts",
      outcome: "success",
      message: stored ? "Telegram профиля сохранён." : "Telegram профиля убран.",
      actorUserId: context.user.id,
      subject: context.user.email,
      target: existing.slug,
    });
    return {
      ok: true as const,
      message: stored
        ? sameTelegram
          ? "Telegram сохранён."
          : "Telegram сохранён. На странице он появится после подтверждения ботом."
        : "Telegram убран со страницы.",
    };
  });

export const saveOwnTrainerThreadsFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({
    threads: z.string().trim().max(300),
  }))
  .handler(async ({ data, context }) => {
    assertTrainer(context.user.roles);
    await ensureTrainerDoorSchema();
    const stored = canonicalThreadsUrl(data.threads);
    const [existing] = await getDb()
      .select({ id: trainerProfiles.id, slug: trainerProfiles.slug })
      .from(trainerProfiles)
      .where(personalTrainer(context.user.id))
      .limit(1);
    if (!existing) {
      void writeLog({
        level: "warn",
        domain: "form",
        action: "form.trainer_contacts",
        outcome: "denied",
        message: "Карточка тренера не привязана.",
        actorUserId: context.user.id,
        subject: context.user.email,
      });
      throw new AuthError("Карточка в каталоге к этому аккаунту пока не привязана.", "VALIDATION");
    }
    if (stored == null) {
      void writeLog({
        level: "warn",
        domain: "form",
        action: "form.trainer_contacts",
        outcome: "denied",
        message: "Threads не сохранился: нужна ссылка на профиль или имя аккаунта.",
        actorUserId: context.user.id,
        subject: context.user.email,
        target: existing.slug,
      });
      throw new AuthError("Укажите ссылку на профиль Threads или имя аккаунта.", "VALIDATION");
    }
    await getDb().transaction(async (tx) => {
      await stampTrainerRevision(tx, "cabinet", context.user.id);
      await tx.update(trainerProfiles).set({
        threads: stored,
        updatedAt: new Date(),
      }).where(eq(trainerProfiles.id, existing.id));
    });
    void writeLog({
      level: "info",
      domain: "form",
      action: "form.trainer_contacts",
      outcome: "success",
      message: stored ? "Threads профиля сохранён." : "Threads профиля убран.",
      actorUserId: context.user.id,
      subject: context.user.email,
      target: existing.slug,
    });
    return { ok: true as const, message: stored ? "Threads сохранён." : "Threads убран со страницы." };
  });
