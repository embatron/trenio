import { randomBytes } from "node:crypto";

import { createServerFn } from "@tanstack/react-start";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { requireAuthMiddleware } from "@/auth/middleware";
import { hashPassword, normalizeEmail, validatePasswordStrength } from "@/auth/password";
import { createSession } from "@/auth/service";
import { setSessionCookie } from "@/auth/session";
import { consumeRateLimit, RATE_LIMITED_MESSAGE } from "@/auth/rate-limit";
import { getDb } from "@/db";
import { catalogProfiles, clubBranches, clubMemberships, userRoles, users } from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { isReservedAccountEmail, isPendingSignupEmail } from "@/lib/auth/pending-email";
import { isStaff } from "@/lib/auth/roles";
import { appOrigin } from "@/lib/app-origin";
import { logCaught, writeLog } from "@/lib/log/logger";
import { CLUB_PATH_SLUG } from "./model";
import { accountIsClubAdminOnly, accountOwnsClub } from "./access.server";

const emailSchema = z.string().trim().email("Укажите почту вида name@example.com.").max(320);
const tokenSchema = z.string().trim().min(16).max(64);
const clubSlugSchema = z.string().trim().regex(CLUB_PATH_SLUG);

export type ClubAdminRow = {
  id: string;
  email: string;
  clubSlug: string;
  clubName: string;
  status: "invited" | "active";
  link: string;
};

function inviteLink(token: string) {
  return `${appOrigin()}/join/club-admin/${token}`;
}

function newInviteToken() {
  return randomBytes(32).toString("base64url");
}

async function ownerClub(userId: string, slug: string) {
  const [row] = await getDb()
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
  if (!row || row.role !== "owner") {
    throw new AuthError("Назначать админа может владелец этого клуба.", "FORBIDDEN");
  }
  return row;
}

async function rolesOf(userId: string) {
  const rows = await getDb()
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.userId, userId));
  return rows.map((row) => row.role);
}

/** Clubs this owner can assign, and the admins already invited or active. */
export const listClubAdminsFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    if (!(await accountOwnsClub(context.user.id))) {
      return { clubs: [] as Array<{ slug: string; name: string }>, admins: [] as ClubAdminRow[] };
    }
    const owned = await getDb()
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
          eq(clubMemberships.userId, context.user.id),
          eq(clubMemberships.role, "owner"),
          eq(clubMemberships.status, "active"),
        ),
      );
    if (owned.length === 0) return { clubs: [], admins: [] };
    const profileIds = owned.map((club) => club.profileId);
    const rows = await getDb()
      .select({
        id: clubMemberships.id,
        email: users.email,
        status: clubMemberships.status,
        token: clubMemberships.inviteToken,
        profileId: clubMemberships.profileId,
      })
      .from(clubMemberships)
      .innerJoin(users, eq(users.id, clubMemberships.userId))
      .where(and(eq(clubMemberships.role, "manager"), eq(clubMemberships.invitedById, context.user.id)));
    const byProfile = new Map(owned.map((club) => [club.profileId, club]));
    const admins = rows
      .filter(
        (row) =>
          profileIds.includes(row.profileId) && (row.status === "invited" || row.status === "active"),
      )
      .map((row) => {
        const club = byProfile.get(row.profileId);
        return {
          id: row.id,
          email: row.email,
          clubSlug: club?.slug ?? "",
          clubName: club?.name ?? "",
          status: row.status === "active" ? ("active" as const) : ("invited" as const),
          link: row.status === "invited" && row.token ? inviteLink(row.token) : "",
        };
      });
    return {
      clubs: owned.map((club) => ({ slug: club.slug, name: club.name })),
      admins,
    };
  });

export const inviteClubAdminFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ email: emailSchema, clubSlug: clubSlugSchema }))
  .handler(async ({ data, context }) => {
    const limit = await consumeRateLimit(`club:admin:${context.user.id}`, 60 * 60_000, 20);
    if (!limit.ok) throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    const email = normalizeEmail(data.email);
    if (!email || isReservedAccountEmail(email) || isPendingSignupEmail(email)) {
      throw new AuthError("Укажите почту вида name@example.com.", "VALIDATION");
    }
    if (email === normalizeEmail(context.user.email)) {
      throw new AuthError("Владелец уже ведёт этот клуб.", "VALIDATION");
    }
    try {
      const club = await ownerClub(context.user.id, data.clubSlug);
      const [existing] = await getDb().select().from(users).where(eq(users.email, email)).limit(1);
      let userId = existing?.id ?? "";
      if (existing) {
        const roles = await rolesOf(existing.id);
        if (isStaff(roles) || roles.includes("trainer")) {
          throw new AuthError("Эта почта уже занята другим аккаунтом.", "VALIDATION");
        }
        if (await accountOwnsClub(existing.id)) {
          throw new AuthError("Эта почта уже ведёт свой клуб.", "VALIDATION");
        }
      } else {
        const passwordHash = await hashPassword(randomBytes(32).toString("base64url"));
        const given = email.split("@")[0]?.slice(0, 100) || "Админ клуба";
        const [created] = await getDb()
          .insert(users)
          .values({
            email,
            passwordHash,
            firstName: given,
            lastName: "",
            status: "pending_verification",
            lastSignupIntent: "branch_create",
            needsPassword: true,
          })
          .returning({ id: users.id });
        if (!created) throw new AuthError("Не удалось создать аккаунт.", "VALIDATION");
        userId = created.id;
      }
      await getDb()
        .insert(userRoles)
        .values({ userId, role: "club" })
        .onConflictDoNothing();
      await getDb()
        .insert(userRoles)
        .values({ userId, role: "user" })
        .onConflictDoNothing();
      const token = newInviteToken();
      const [membership] = await getDb()
        .select()
        .from(clubMemberships)
        .where(and(eq(clubMemberships.profileId, club.profileId), eq(clubMemberships.userId, userId)))
        .limit(1);
      if (membership?.status === "active" && membership.role === "manager") {
        throw new AuthError("Этот админ уже назначен на клуб.", "VALIDATION");
      }
      if (membership?.role === "owner") {
        throw new AuthError("Владелец уже ведёт этот клуб.", "VALIDATION");
      }
      if (membership) {
        await getDb()
          .update(clubMemberships)
          .set({
            role: "manager",
            status: "invited",
            invitedById: context.user.id,
            inviteToken: token,
            updatedAt: new Date(),
          })
          .where(eq(clubMemberships.id, membership.id));
      } else {
        await getDb().insert(clubMemberships).values({
          profileId: club.profileId,
          userId,
          role: "manager",
          status: "invited",
          invitedById: context.user.id,
          inviteToken: token,
        });
      }
      void writeLog({
        level: "info",
        domain: "account",
        action: "club.admin.invite",
        outcome: "success",
        message: "Владелец назначил админа клуба.",
        subject: email,
        actorUserId: context.user.id,
        target: club.slug,
      });
      return { ok: true as const, link: inviteLink(token), email, clubSlug: club.slug };
    } catch (error) {
      logCaught("account", "club.admin.invite", error, {
        actorUserId: context.user.id,
        subject: email,
        target: data.clubSlug,
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось назначить админа.", "VALIDATION");
    }
  });

export const revokeClubAdminFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    try {
      const [row] = await getDb()
        .select({
          id: clubMemberships.id,
          profileId: clubMemberships.profileId,
          role: clubMemberships.role,
          invitedById: clubMemberships.invitedById,
          slug: catalogProfiles.slug,
        })
        .from(clubMemberships)
        .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubMemberships.profileId))
        .where(eq(clubMemberships.id, data.id))
        .limit(1);
      if (!row || row.role !== "manager" || row.invitedById !== context.user.id) {
        throw new AuthError("Снять админа может владелец этого клуба.", "FORBIDDEN");
      }
      await ownerClub(context.user.id, row.slug);
      await getDb()
        .update(clubMemberships)
        .set({ status: "revoked", inviteToken: null, updatedAt: new Date() })
        .where(eq(clubMemberships.id, row.id));
      void writeLog({
        level: "info",
        domain: "account",
        action: "club.admin.revoke",
        outcome: "success",
        message: "Владелец снял админа клуба.",
        actorUserId: context.user.id,
        target: row.slug,
      });
      return { ok: true as const };
    } catch (error) {
      logCaught("account", "club.admin.revoke", error, { actorUserId: context.user.id });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось снять админа.", "VALIDATION");
    }
  });

export const peekClubAdminInviteFn = createServerFn({ method: "GET" })
  .validator(z.object({ token: tokenSchema }))
  .handler(async ({ data }) => {
    const [row] = await getDb()
      .select({
        email: users.email,
        status: clubMemberships.status,
        clubName: clubBranches.name,
        clubSlug: catalogProfiles.slug,
      })
      .from(clubMemberships)
      .innerJoin(users, eq(users.id, clubMemberships.userId))
      .innerJoin(clubBranches, eq(clubBranches.profileId, clubMemberships.profileId))
      .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubMemberships.profileId))
      .where(eq(clubMemberships.inviteToken, data.token))
      .limit(1);
    if (!row || row.status !== "invited") {
      throw new AuthError("Ссылка больше не действует.", "VALIDATION");
    }
    return { email: row.email, clubName: row.clubName, clubSlug: row.clubSlug };
  });

export const acceptClubAdminInviteFn = createServerFn({ method: "POST" })
  .validator(z.object({ token: tokenSchema, password: z.string().min(1).max(128) }))
  .handler(async ({ data }) => {
    const passwordIssue = validatePasswordStrength(data.password);
    if (passwordIssue) throw new AuthError(passwordIssue, "VALIDATION");
    try {
      const [row] = await getDb()
        .select({
          membershipId: clubMemberships.id,
          userId: clubMemberships.userId,
          status: clubMemberships.status,
          email: users.email,
          slug: catalogProfiles.slug,
        })
        .from(clubMemberships)
        .innerJoin(users, eq(users.id, clubMemberships.userId))
        .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubMemberships.profileId))
        .where(eq(clubMemberships.inviteToken, data.token))
        .limit(1);
      if (!row || row.status !== "invited") {
        throw new AuthError("Ссылка больше не действует.", "VALIDATION");
      }
      const now = new Date();
      await getDb()
        .update(users)
        .set({
          passwordHash: await hashPassword(data.password),
          passwordSetAt: now,
          needsPassword: false,
          emailVerifiedAt: now,
          status: "active",
          updatedAt: now,
        })
        .where(eq(users.id, row.userId));
      await getDb()
        .update(clubMemberships)
        .set({ status: "active", inviteToken: null, updatedAt: now })
        .where(eq(clubMemberships.id, row.membershipId));
      const session = await createSession(row.userId);
      setSessionCookie(session.token, true);
      void writeLog({
        level: "info",
        domain: "account",
        action: "club.admin.accept",
        outcome: "success",
        message: "Админ клуба принял назначение.",
        subject: row.email,
        actorUserId: row.userId,
        target: row.slug,
      });
      return { ok: true as const, clubSlug: row.slug };
    } catch (error) {
      logCaught("account", "club.admin.accept", error, {});
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось открыть клуб.", "VALIDATION");
    }
  });

export const clubAccountScopeFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    const owner = await accountOwnsClub(context.user.id);
    const adminOnly = owner ? false : await accountIsClubAdminOnly(context.user.id);
    const [account] = await getDb()
      .select({ email: users.email, phone: users.phone })
      .from(users)
      .where(eq(users.id, context.user.id))
      .limit(1);
    return {
      owner,
      adminOnly,
      accountId: context.user.id,
      accountEmail: account?.email ?? "",
      accountPhone: account?.phone?.trim() ?? "",
    };
  });
