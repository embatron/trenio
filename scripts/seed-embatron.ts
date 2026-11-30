/**
 * The project lead. One trainer account that stays out of every catalog
 * and staff list. Safe to run again: an existing login keeps its password.
 *
 *   npx tsx --env-file=.env scripts/seed-embatron.ts
 */
import { randomBytes } from "node:crypto";

import { and, eq, ne } from "drizzle-orm";

import { hashPassword, normalizeEmail } from "@/auth/password";
import { closeDb, getDb } from "@/db";
import { trainerProfiles, userRoles, users } from "@/db/schema";
import { claimPathFor } from "@/db/trainer-profiles";
import { stampTrainerRevision } from "@/lib/catalog/trainer-revision";
import { UNLISTED_TRAINER_EMAIL, UNLISTED_TRAINER_SLUG } from "@/lib/catalog/unlisted-trainer";
import { joinTrainerName } from "@/lib/catalog/trainer-name";
import { logTrainerPresence } from "@/lib/log/trainer-journal";

const SLUG = UNLISTED_TRAINER_SLUG;
const EMAIL = normalizeEmail(UNLISTED_TRAINER_EMAIL);
const FIRST_NAME = "embatron";
const HEADLINE = "Руководитель проекта, автор, спортсмен-любитель";
const PHOTO = "/brand/trenio-avatar-square.svg";

function password() {
  return randomBytes(18).toString("base64url");
}

async function ensureUser(): Promise<{ id: string; createdPassword: string | null }> {
  const db = getDb();
  const now = new Date();
  const [existing] = await db.select().from(users).where(eq(users.email, EMAIL)).limit(1);
  if (existing) {
    await db
      .update(users)
      .set({
        firstName: existing.firstName.trim() || FIRST_NAME,
        status: "active",
        emailVerifiedAt: existing.emailVerifiedAt ?? now,
        avatarPath: existing.avatarPath.trim() || PHOTO,
        lastSignupIntent: existing.lastSignupIntent ?? "trainer_create",
        updatedAt: now,
      })
      .where(eq(users.id, existing.id));
    return { id: existing.id, createdPassword: null };
  }
  const createdPassword = password();
  const [created] = await db
    .insert(users)
    .values({
      email: EMAIL,
      passwordHash: await hashPassword(createdPassword),
      passwordSetAt: now,
      needsPassword: false,
      firstName: FIRST_NAME,
      lastName: "",
      avatarPath: PHOTO,
      status: "active",
      emailVerifiedAt: now,
      lastSignupIntent: "trainer_create",
    })
    .returning({ id: users.id });
  return { id: created.id, createdPassword };
}

async function ensureCard(userId: string) {
  const db = getDb();
  const [bySlug] = await db.select().from(trainerProfiles).where(eq(trainerProfiles.slug, SLUG)).limit(1);
  const [owned] = await db
    .select({ id: trainerProfiles.id, slug: trainerProfiles.slug })
    .from(trainerProfiles)
    .where(eq(trainerProfiles.ownerUserId, userId))
    .limit(1);
  if (owned && owned.slug !== SLUG) {
    throw new Error(`This login already owns ${owned.slug}.`);
  }
  if (bySlug?.ownerUserId && bySlug.ownerUserId !== userId) {
    throw new Error("embatron already belongs to another account.");
  }
  const now = new Date();
  const values = {
    ownerUserId: userId,
    claimStatus: "claimed" as const,
    claimedAt: bySlug?.claimedAt ?? now,
    verified: true,
    email: EMAIL,
    emailVerifiedAt: bySlug?.emailVerifiedAt ?? now,
    status: "published" as const,
    sports: [],
    primarySport: null,
    priceFrom: null,
    formats: [],
    audiences: [],
    experienceYears: 0,
    about: [],
    createdSource: "admin_created" as const,
    firstName: FIRST_NAME,
    lastName: "",
    fullName: joinTrainerName(FIRST_NAME, ""),
    headline: bySlug?.headline.trim() || HEADLINE,
    bio: bySlug?.bio.trim() || bySlug?.headline.trim() || HEADLINE,
    avatarPath: bySlug?.avatarPath.trim() || PHOTO,
    photos: bySlug?.photos.some((item) => item.trim()) ? bySlug.photos : [PHOTO],
    hideInstagram: true,
    hideEmail: true,
    updatedAt: now,
  };
  if (bySlug) {
    await db.transaction(async (tx) => {
      await stampTrainerRevision(tx, "admin", userId);
      await tx.update(trainerProfiles).set(values).where(eq(trainerProfiles.id, bySlug.id));
    });
    if (bySlug.status !== "published") {
      logTrainerPresence({
        created: false,
        previous: bySlug.status,
        next: "published",
        slug: SLUG,
        actorUserId: userId,
        subject: EMAIL,
        source: "admin",
        mode: "save",
      });
    }
    return "updated";
  }
  const claimToken = randomBytes(32).toString("base64url");
  await db.transaction(async (tx) => {
    await stampTrainerRevision(tx, "admin", userId);
    await tx.insert(trainerProfiles).values({
      ...values,
      slug: SLUG,
      instagramHandle: SLUG,
      sourceUrl: "https://trenio.by",
      claimToken,
      claimPath: claimPathFor(claimToken),
    });
  });
  logTrainerPresence({
    created: true,
    previous: null,
    next: "published",
    slug: SLUG,
    actorUserId: userId,
    subject: EMAIL,
    source: "admin",
    mode: "save",
  });
  return "created";
}

async function main() {
  const { id, createdPassword } = await ensureUser();
  const db = getDb();
  await db.delete(userRoles).where(and(eq(userRoles.userId, id), ne(userRoles.role, "trainer")));
  await db.insert(userRoles).values({ userId: id, role: "trainer" }).onConflictDoNothing();
  const card = await ensureCard(id);
  console.info(`embatron card ${card}.`);
  if (createdPassword) console.info(`password ${createdPassword}`);
  else console.info("password unchanged");
}

main()
  .catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgres://…"));
    process.exitCode = 1;
  })
  .finally(closeDb);
