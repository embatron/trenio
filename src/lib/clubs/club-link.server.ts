import { randomUUID } from "node:crypto";

import { and, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { getDb } from "@/db";
import {
  catalogProfiles,
  clubBranches,
  clubLinkRequests,
  clubMemberships,
  trainerBranchLinks,
  trainerProfiles,
  users,
} from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import { isStaff } from "@/lib/auth/roles";
import { listedTrainer } from "@/lib/catalog/unlisted-trainer";
import { canProposeClubLink, clubLinkYours, clubMayOfferLink, type ClubLinkCardDto, type ClubLinkStatus } from "@/lib/clubs/club-link";
import { rememberClubRevision } from "@/lib/clubs/revision";
import { logCaught, writeLog } from "@/lib/log/logger";
import { ensureConversation, requireConversation, sendMessage, type MessageActor } from "@/lib/messages/service";
function asStatus(value: string): ClubLinkStatus {
  if (value === "confirmed" || value === "declined") return value;
  return "open";
}

function personName(firstName: string, lastName: string, fullName: string) {
  return fullName.trim() || [firstName.trim(), lastName.trim()].filter(Boolean).join(" ") || "Тренер";
}

async function clubBySlug(slug: string) {
  const [row] = await getDb()
    .select({
      profileId: clubBranches.profileId,
      slug: catalogProfiles.slug,
      name: clubBranches.name,
    })
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(eq(catalogProfiles.slug, slug))
    .limit(1);
  return row;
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

async function hallsOfOwner(profileId: string) {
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
  if (!owner) return [profileId];
  const rows = await getDb()
    .select({ profileId: clubMemberships.profileId })
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.userId, owner.userId),
        eq(clubMemberships.role, "owner"),
        eq(clubMemberships.status, "active"),
      ),
    );
  return rows.map((row) => row.profileId);
}

export async function clubLinkCardsFor(
  ids: number[],
  viewerId: string,
): Promise<Map<number, ClubLinkCardDto>> {
  const map = new Map<number, ClubLinkCardDto>();
  if (ids.length === 0) return map;
  const rows = await getDb()
    .select({
      id: clubLinkRequests.id,
      messageId: clubLinkRequests.messageId,
      status: clubLinkRequests.status,
      clubName: clubBranches.name,
      firstName: trainerProfiles.firstName,
      lastName: trainerProfiles.lastName,
      fullName: trainerProfiles.fullName,
      ownerUserId: trainerProfiles.ownerUserId,
    })
    .from(clubLinkRequests)
    .innerJoin(clubBranches, eq(clubBranches.profileId, clubLinkRequests.clubBranchId))
    .innerJoin(trainerProfiles, eq(trainerProfiles.id, clubLinkRequests.trainerProfileId))
    .where(inArray(clubLinkRequests.messageId, ids));
  for (const row of rows) {
    const status = asStatus(row.status);
    map.set(row.messageId, {
      id: row.id,
      status,
      clubName: row.clubName,
      trainerName: personName(row.firstName, row.lastName, row.fullName),
      yours: clubLinkYours(status, viewerId, row.ownerUserId),
    });
  }
  return map;
}

async function managedClubs(userId: string) {
  return getDb()
    .select({
      profileId: clubMemberships.profileId,
      slug: catalogProfiles.slug,
    })
    .from(clubMemberships)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubMemberships.profileId))
    .where(
      and(
        eq(clubMemberships.userId, userId),
        eq(clubMemberships.status, "active"),
        inArray(clubMemberships.role, ["owner", "manager"]),
      ),
    );
}

async function trainerOwnedBy(userId: string) {
  const [row] = await getDb()
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      status: trainerProfiles.status,
      createdSource: trainerProfiles.createdSource,
      ownerUserId: trainerProfiles.ownerUserId,
    })
    .from(trainerProfiles)
    .where(and(eq(trainerProfiles.ownerUserId, userId), listedTrainer(trainerProfiles.slug)))
    .limit(1);
  return row ?? null;
}

async function trainerById(id: string) {
  const [row] = await getDb()
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      status: trainerProfiles.status,
      createdSource: trainerProfiles.createdSource,
      ownerUserId: trainerProfiles.ownerUserId,
    })
    .from(trainerProfiles)
    .where(and(eq(trainerProfiles.id, id), listedTrainer(trainerProfiles.slug)))
    .limit(1);
  return row ?? null;
}

async function linkBusy(trainerId: string, halls: string[]) {
  if (halls.length === 0) return false;
  const rows = await getDb()
    .select({ status: trainerBranchLinks.status })
    .from(trainerBranchLinks)
    .where(
      and(
        eq(trainerBranchLinks.trainerProfileId, trainerId),
        inArray(trainerBranchLinks.clubBranchId, halls),
      ),
    );
  return rows.some((row) => row.status === "active" || row.status === "pending");
}

type ClubLinkPair = {
  clubSlug: string;
  trainerSlug: string;
  trainerId: string;
  clubProfileId: string;
};

/** The club side of this trainer–club thread, or null when the pair cannot ask. */
async function clubLinkPair(
  actor: MessageActor,
  conversation: {
    userId: string;
    trainerProfileId: string | null;
    clubProfileId: string | null;
  },
): Promise<ClubLinkPair | null> {
  const clubs = await managedClubs(actor.id);
  if (clubs.length === 0) return null;
  if (conversation.trainerProfileId) {
    if (actor.id !== conversation.userId) return null;
    const trainer = await trainerById(conversation.trainerProfileId);
    const club = clubs[0];
    if (!trainer || !club) return null;
    if (!clubMayOfferLink({
      actorManagesClub: true,
      actorIsClubSide: true,
      createdSource: trainer.createdSource,
      status: trainer.status,
      ownerUserId: trainer.ownerUserId,
      actorId: actor.id,
    })) return null;
    return { clubSlug: club.slug, trainerSlug: trainer.slug, trainerId: trainer.id, clubProfileId: club.profileId };
  }
  if (!conversation.clubProfileId) return null;
  const club = clubs.find((row) => row.profileId === conversation.clubProfileId);
  if (!club || actor.id === conversation.userId) return null;
  const trainer = await trainerOwnedBy(conversation.userId);
  if (!trainer) return null;
  if (!clubMayOfferLink({
    actorManagesClub: true,
    actorIsClubSide: true,
    createdSource: trainer.createdSource,
    status: trainer.status,
    ownerUserId: trainer.ownerUserId,
    actorId: actor.id,
  })) return null;
  return { clubSlug: club.slug, trainerSlug: trainer.slug, trainerId: trainer.id, clubProfileId: club.profileId };
}

/** A club account, or a manager of that club, cannot dialog with its own club-created trainer. */
export async function clubOwnsCreatedTrainer(
  actorId: string,
  profile: { kind: string; createdSource: string; ownerUserId: string | null },
) {
  if (profile.kind !== "trainer" || profile.createdSource !== "branch_created" || !profile.ownerUserId) return false;
  if (profile.ownerUserId === actorId) return true;
  const ownerSeat = alias(clubMemberships, "club_owner_seat");
  const [row] = await getDb()
    .select({ profileId: clubMemberships.profileId })
    .from(clubMemberships)
    .innerJoin(
      ownerSeat,
      and(
        eq(ownerSeat.profileId, clubMemberships.profileId),
        eq(ownerSeat.role, "owner"),
        eq(ownerSeat.userId, profile.ownerUserId),
        eq(ownerSeat.status, "active"),
      ),
    )
    .where(and(eq(clubMemberships.userId, actorId), eq(clubMemberships.status, "active")))
    .limit(1);
  return Boolean(row);
}

/** True when this open thread is trainer–club and the club may still ask. */
export async function clubMayOfferLinkInThread(
  actor: MessageActor,
  conversation: {
    userId: string;
    trainerProfileId: string | null;
    clubProfileId: string | null;
  },
): Promise<boolean> {
  const pair = await clubLinkPair(actor, conversation);
  if (!pair) return false;
  const halls = await hallsOfOwner(pair.clubProfileId);
  return !(await linkBusy(pair.trainerId, halls));
}

async function activeIndependentLink(trainerId: string, halls: string[]) {
  if (halls.length === 0) return false;
  const rows = await getDb()
    .select({ status: trainerBranchLinks.status })
    .from(trainerBranchLinks)
    .where(
      and(
        eq(trainerBranchLinks.trainerProfileId, trainerId),
        inArray(trainerBranchLinks.clubBranchId, halls),
      ),
    );
  return rows.some((row) => row.status === "active");
}

/** The trainer–club pair of this thread, including an already linked independent trainer. */
async function clubTrainerPair(
  actor: MessageActor,
  conversation: {
    userId: string;
    trainerProfileId: string | null;
    clubProfileId: string | null;
  },
): Promise<(ClubLinkPair & { createdSource: string }) | null> {
  const clubs = await managedClubs(actor.id);
  if (conversation.trainerProfileId) {
    if (clubs.length === 0 || actor.id !== conversation.userId) return null;
    const trainer = await trainerById(conversation.trainerProfileId);
    const club = clubs[0];
    if (!trainer || !club || trainer.ownerUserId === actor.id) return null;
    return {
      clubSlug: club.slug,
      trainerSlug: trainer.slug,
      trainerId: trainer.id,
      clubProfileId: club.profileId,
      createdSource: trainer.createdSource,
    };
  }
  if (!conversation.clubProfileId) return null;
  if (actor.id === conversation.userId) {
    const trainer = await trainerOwnedBy(actor.id);
    if (!trainer) return null;
    return {
      clubSlug: "",
      trainerSlug: trainer.slug,
      trainerId: trainer.id,
      clubProfileId: conversation.clubProfileId,
      createdSource: trainer.createdSource,
    };
  }
  const club = clubs.find((row) => row.profileId === conversation.clubProfileId);
  if (!club) return null;
  const trainer = await trainerOwnedBy(conversation.userId);
  if (!trainer) return null;
  return {
    clubSlug: club.slug,
    trainerSlug: trainer.slug,
    trainerId: trainer.id,
    clubProfileId: club.profileId,
    createdSource: trainer.createdSource,
  };
}

async function createdTrainerForAccount(clubProfileId: string, userId: string) {
  const halls = await hallsOfOwner(clubProfileId);
  if (halls.length === 0) return null;
  const [account] = await getDb()
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const email = account?.email?.trim().toLowerCase() ?? "";
  const rows = await getDb()
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      ownerUserId: trainerProfiles.ownerUserId,
      email: trainerProfiles.email,
    })
    .from(trainerProfiles)
    .innerJoin(trainerBranchLinks, eq(trainerBranchLinks.trainerProfileId, trainerProfiles.id))
    .where(
      and(
        eq(trainerProfiles.createdSource, "branch_created"),
        inArray(trainerBranchLinks.clubBranchId, halls),
        listedTrainer(trainerProfiles.slug),
      ),
    );
  return rows.find((row) => row.ownerUserId === userId || (email && row.email.trim().toLowerCase() === email)) ?? null;
}

/** Club side of a dialog with a trainer. Blocked actions stay in the menu and explain themselves. */
export async function clubTrainerMenu(
  actor: MessageActor,
  conversation: {
    userId: string;
    trainerProfileId: string | null;
    clubProfileId: string | null;
  },
): Promise<{
  show: boolean;
  linkNote: string | null;
  unlinkNote: string | null;
  reportNote: string | null;
}> {
  const empty = { show: false, linkNote: null, unlinkNote: null, reportNote: null };
  const clubs = await managedClubs(actor.id);
  if (clubs.length === 0) return empty;
  let clubProfileId = "";
  let otherUserId = "";
  if (conversation.trainerProfileId && actor.id === conversation.userId) {
    clubProfileId = clubs[0]?.profileId ?? "";
    const trainer = await trainerById(conversation.trainerProfileId);
    otherUserId = trainer?.ownerUserId ?? "";
    if (trainer?.createdSource === "branch_created") {
      return {
        show: true,
        linkNote: "Клубного тренера привязать нельзя.",
        unlinkNote: "Клубного тренера отвязать нельзя.",
        reportNote: "На своего тренера пожаловаться нельзя.",
      };
    }
  } else if (conversation.clubProfileId && actor.id !== conversation.userId) {
    const club = clubs.find((row) => row.profileId === conversation.clubProfileId);
    if (!club) return empty;
    clubProfileId = club.profileId;
    otherUserId = conversation.userId;
  } else {
    return empty;
  }
  if (!clubProfileId || !otherUserId) return empty;
  const created = await createdTrainerForAccount(clubProfileId, otherUserId);
  if (created) {
    return {
      show: true,
      linkNote: "Клубного тренера привязать нельзя.",
      unlinkNote: "Клубного тренера отвязать нельзя.",
      reportNote: "На своего тренера пожаловаться нельзя.",
    };
  }
  const trainer = await trainerOwnedBy(otherUserId);
  if (!trainer || !canProposeClubLink(trainer.createdSource, trainer.status, trainer.ownerUserId)) return empty;
  const halls = await hallsOfOwner(clubProfileId);
  const linked = await activeIndependentLink(trainer.id, halls);
  const busy = await linkBusy(trainer.id, halls);
  return {
    show: true,
    linkNote: linked ? "Этот тренер уже в клубе." : busy ? "Запрос уже отправлен. Тренер ответит в сообщениях." : null,
    unlinkNote: linked ? null : "Этот тренер не привязан к клубу.",
    reportNote: null,
  };
}

/** Either side may drop an active independent link. A club-created trainer stays. */
export async function clubMayUnlinkInThread(
  actor: MessageActor,
  conversation: {
    userId: string;
    trainerProfileId: string | null;
    clubProfileId: string | null;
  },
): Promise<boolean> {
  const pair = await clubTrainerPair(actor, conversation);
  if (!pair || pair.createdSource === "branch_created") return false;
  const halls = await hallsOfOwner(pair.clubProfileId);
  return activeIndependentLink(pair.trainerId, halls);
}

/** Drop the active link and post the standard note in this dialog. */
export async function unlinkClubTrainerInConversation(actor: MessageActor, conversationId: string) {
  const loaded = await requireConversation(actor, conversationId, "write");
  const pair = await clubTrainerPair(actor, loaded.conversation);
  if (!pair || pair.createdSource === "branch_created") {
    throw new AuthError("Клубного тренера отвязать нельзя.", "FORBIDDEN");
  }
  const halls = await hallsOfOwner(pair.clubProfileId);
  if (!(await activeIndependentLink(pair.trainerId, halls))) {
    throw new AuthError("Этот тренер не привязан к клубу.", "VALIDATION");
  }
  const clubSide = (await managedClubs(actor.id)).some((row) => row.profileId === pair.clubProfileId);
  try {
    await getDb()
      .update(trainerBranchLinks)
      .set({ status: "archived", updatedAt: new Date() })
      .where(
        and(
          eq(trainerBranchLinks.trainerProfileId, pair.trainerId),
          inArray(trainerBranchLinks.clubBranchId, halls),
          eq(trainerBranchLinks.status, "active"),
        ),
      );
    await sendMessage(actor, {
      conversationId,
      body: clubSide
        ? "Клуб снял привязку. Карточка больше не стоит на странице клуба."
        : "Тренер снял привязку к клубу.",
      clientId: randomUUID(),
      noticeDetail: "Привязка к клубу снята",
    });
    for (const hallId of halls) {
      await rememberClubRevision(hallId, { actorUserId: actor.id, source: "cabinet" });
    }
    await writeLog({
      level: "info",
      domain: "form",
      action: "club.trainer",
      outcome: "success",
      message: "Привязка тренера к клубу снята",
      actorUserId: actor.id,
      target: pair.trainerSlug,
      route: "/me/messages",
    });
    return { ok: true as const, conversationId };
  } catch (error) {
    logCaught("form", "club.trainer", error, { actorUserId: actor.id, target: pair.trainerSlug });
    if (error instanceof AuthError) throw error;
    throw new AuthError("Не удалось снять привязку.", "VALIDATION");
  }
}

/** Club asks from an open trainer–club dialog. The card stays in that same thread. */
export async function proposeClubLinkInConversation(actor: MessageActor, conversationId: string) {
  const loaded = await requireConversation(actor, conversationId, "write");
  const pair = await clubLinkPair(actor, loaded.conversation);
  if (!pair) throw new AuthError("Запрос привязки можно отправить только в диалоге клуба с тренером.", "FORBIDDEN");
  return proposeClubLink(actor, { clubSlug: pair.clubSlug, trainerSlug: pair.trainerSlug, conversationId });
}

/** Club asks an independent trainer. The card waits in that trainer's dialog. */
export async function proposeClubLink(
  actor: MessageActor,
  input: { clubSlug: string; trainerSlug: string; conversationId?: string },
) {
  const club = await clubBySlug(input.clubSlug);
  if (!club) throw new AuthError("Клуб не найден.", "VALIDATION");
  await assertCanManage(club.profileId, actor);
  const [trainer] = await getDb()
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      status: trainerProfiles.status,
      createdSource: trainerProfiles.createdSource,
      ownerUserId: trainerProfiles.ownerUserId,
    })
    .from(trainerProfiles)
    .where(and(eq(trainerProfiles.slug, input.trainerSlug), listedTrainer(trainerProfiles.slug)))
    .limit(1);
  if (!trainer || !canProposeClubLink(trainer.createdSource, trainer.status, trainer.ownerUserId)) {
    throw new AuthError("Можно предложить привязку только самостоятельному опубликованному тренеру.", "VALIDATION");
  }
  if (trainer.ownerUserId === actor.id) {
    throw new AuthError("Свою карточку так не привязывают.", "VALIDATION");
  }
  const halls = await hallsOfOwner(club.profileId);
  const existing = await getDb()
    .select({
      id: trainerBranchLinks.id,
      status: trainerBranchLinks.status,
      clubBranchId: trainerBranchLinks.clubBranchId,
    })
    .from(trainerBranchLinks)
    .where(
      and(
        eq(trainerBranchLinks.trainerProfileId, trainer.id),
        inArray(trainerBranchLinks.clubBranchId, halls),
      ),
    );
  if (existing.some((row) => row.status === "active")) {
    throw new AuthError("Этот тренер уже в клубе.", "VALIDATION");
  }
  if (existing.some((row) => row.status === "pending")) {
    throw new AuthError("Запрос уже отправлен. Тренер ответит в сообщениях.", "VALIDATION");
  }
  try {
    for (const hallId of halls) {
      const row = existing.find((item) => item.clubBranchId === hallId);
      if (row) {
        await getDb()
          .update(trainerBranchLinks)
          .set({ status: "pending", source: "branch_added", updatedAt: new Date() })
          .where(eq(trainerBranchLinks.id, row.id));
      } else {
        await getDb().insert(trainerBranchLinks).values({
          trainerProfileId: trainer.id,
          clubBranchId: hallId,
          status: "pending",
          source: "branch_added",
        });
      }
    }
    const conversationId = input.conversationId
      ?? (await ensureConversation(actor, trainer.slug)).conversationId;
    const sent = await sendMessage(actor, {
      conversationId,
      body: `Клуб «${club.name}» просит указать вас как своего тренера. Карточка появится на странице клуба после вашего подтверждения.`,
      clientId: randomUUID(),
      noticeDetail: "Запрос привязки к клубу",
    });
    await getDb().insert(clubLinkRequests).values({
      conversationId,
      messageId: sent.message.id,
      clubBranchId: club.profileId,
      trainerProfileId: trainer.id,
      proposerId: actor.id,
      status: "open",
    });
    await writeLog({
      level: "info",
      domain: "form",
      action: "club.trainer",
      outcome: "success",
      message: "Клуб предложил привязку тренера",
      actorUserId: actor.id,
      target: `${club.slug}/${trainer.slug}`,
      route: "/me/trainers",
    });
    return { ok: true as const, conversationId, pending: true as const };
  } catch (error) {
    logCaught("form", "club.trainer", error, { actorUserId: actor.id, target: `${club.slug}/${input.trainerSlug}` });
    if (error instanceof AuthError) throw error;
    throw new AuthError("Не удалось отправить запрос.", "VALIDATION");
  }
}

/** The trainer confirms or declines. Confirm puts the card on every hall of that club account. */
export async function answerClubLink(
  actor: MessageActor,
  input: { requestId: string; action: "confirm" | "decline" },
) {
  const [row] = await getDb()
    .select()
    .from(clubLinkRequests)
    .where(eq(clubLinkRequests.id, input.requestId))
    .limit(1);
  if (!row || row.status !== "open") throw new AuthError("Запрос не найден.", "VALIDATION");
  const [trainer] = await getDb()
    .select({
      id: trainerProfiles.id,
      slug: trainerProfiles.slug,
      ownerUserId: trainerProfiles.ownerUserId,
    })
    .from(trainerProfiles)
    .where(eq(trainerProfiles.id, row.trainerProfileId))
    .limit(1);
  if (!trainer || trainer.ownerUserId !== actor.id) {
    throw new AuthError("Ответить может только этот тренер.", "FORBIDDEN");
  }
  const halls = await hallsOfOwner(row.clubBranchId);
  const nextLink = input.action === "confirm" ? "active" : "rejected";
  const nextStatus = input.action === "confirm" ? "confirmed" : "declined";
  try {
    await getDb()
      .update(clubLinkRequests)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(clubLinkRequests.id, row.id));
    await getDb()
      .update(trainerBranchLinks)
      .set({ status: nextLink, updatedAt: new Date() })
      .where(
        and(
          eq(trainerBranchLinks.trainerProfileId, trainer.id),
          inArray(trainerBranchLinks.clubBranchId, halls),
          eq(trainerBranchLinks.status, "pending"),
        ),
      );
    await sendMessage(actor, {
      conversationId: row.conversationId,
      body: input.action === "confirm"
        ? "Подтверждаю: меня можно указать на странице клуба."
        : "Не подтверждаю привязку к клубу.",
      clientId: randomUUID(),
      noticeDetail: input.action === "confirm" ? "Тренер подтвердил привязку" : "Тренер отклонил привязку",
    });
    for (const hallId of halls) {
      await rememberClubRevision(hallId, { actorUserId: actor.id, source: "cabinet" });
    }
    await writeLog({
      level: "info",
      domain: "form",
      action: "club.trainer",
      outcome: "success",
      message: input.action === "confirm" ? "Тренер подтвердил привязку к клубу" : "Тренер отклонил привязку к клубу",
      actorUserId: actor.id,
      target: trainer.slug,
      route: "/me/messages",
    });
    return { ok: true as const, conversationId: row.conversationId };
  } catch (error) {
    logCaught("form", "club.trainer", error, { actorUserId: actor.id, target: trainer.slug });
    if (error instanceof AuthError) throw error;
    throw new AuthError("Не удалось сохранить ответ.", "VALIDATION");
  }
}
