import { randomUUID } from "node:crypto";

import { and, asc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { getDb } from "@/db";
import {
  catalogProfiles,
  clubBranches,
  clubLinkRequests,
  clubMemberships,
  trainerProfiles,
  users,
} from "@/db/schema";
import {
  accountBindActive,
  accountBindBusy,
  accountBindOf,
  archiveHallPins,
  ownerIdOfHall,
  pinTrainerToHall,
  writeAccountBind,
} from "@/lib/clubs/account-bind.server";
import { AuthError } from "@/lib/auth/errors";
import { isStaff } from "@/lib/auth/roles";
import { trainerAccountReady } from "@/lib/catalog/trainer-verified";
import { listedTrainer } from "@/lib/catalog/unlisted-trainer";
import {
  canProposeClubLink,
  clubBindBlockReason,
  clubLinkAskedBy,
  clubLinkYours,
  clubMayOfferLink,
  trainerMayAskClub,
  type ClubLinkCardDto,
  type ClubLinkStatus,
} from "@/lib/clubs/club-link";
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

async function clubByProfileId(profileId: string) {
  const [row] = await getDb()
    .select({
      profileId: clubBranches.profileId,
      slug: catalogProfiles.slug,
      name: clubBranches.name,
    })
    .from(clubBranches)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubBranches.profileId))
    .where(eq(clubBranches.profileId, profileId))
    .limit(1);
  return row ?? null;
}

async function viewerManagesClub(viewerId: string, clubBranchId: string) {
  const halls = await hallsOfOwner(clubBranchId);
  if (halls.length === 0) return false;
  const clubs = await managedClubs(viewerId);
  return clubs.some((row) => halls.includes(row.profileId));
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
      proposerId: clubLinkRequests.proposerId,
      clubBranchId: clubLinkRequests.clubBranchId,
    })
    .from(clubLinkRequests)
    .innerJoin(clubBranches, eq(clubBranches.profileId, clubLinkRequests.clubBranchId))
    .innerJoin(trainerProfiles, eq(trainerProfiles.id, clubLinkRequests.trainerProfileId))
    .where(inArray(clubLinkRequests.messageId, ids));
  const managed = new Set<string>();
  for (const row of rows) {
    if (await viewerManagesClub(viewerId, row.clubBranchId)) managed.add(row.clubBranchId);
  }
  for (const row of rows) {
    const status = asStatus(row.status);
    const askedBy = clubLinkAskedBy(row.proposerId, row.ownerUserId);
    map.set(row.messageId, {
      id: row.id,
      status,
      clubName: row.clubName,
      trainerName: personName(row.firstName, row.lastName, row.fullName),
      askedBy,
      yours: clubLinkYours(status, viewerId, row.ownerUserId, askedBy, managed.has(row.clubBranchId)),
    });
  }
  return map;
}

async function managedClubs(userId: string) {
  return getDb()
    .select({
      profileId: clubMemberships.profileId,
      slug: catalogProfiles.slug,
      status: catalogProfiles.status,
      name: clubBranches.name,
      createdAt: clubBranches.createdAt,
    })
    .from(clubMemberships)
    .innerJoin(catalogProfiles, eq(catalogProfiles.id, clubMemberships.profileId))
    .innerJoin(clubBranches, eq(clubBranches.profileId, clubMemberships.profileId))
    .where(
      and(
        eq(clubMemberships.userId, userId),
        eq(clubMemberships.status, "active"),
        inArray(clubMemberships.role, ["owner", "manager"]),
      ),
    )
    .orderBy(asc(clubBranches.createdAt), asc(catalogProfiles.slug));
}

/** A trainer-card dialog has no club id. The first created club of that account is the default. */
function preferredClub<T extends { status: string }>(clubs: T[]): T | undefined {
  return clubs.find((row) => row.status === "published") ?? clubs[0];
}

function clubByChoice<T extends { slug: string; profileId: string }>(
  clubs: T[],
  clubSlug: string | undefined,
  conversationClubId: string | null,
): T | undefined {
  if (conversationClubId) return clubs.find((row) => row.profileId === conversationClubId);
  if (clubSlug) return clubs.find((row) => row.slug === clubSlug);
  if (clubs.length === 1) return clubs[0];
  return undefined;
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

async function ownerOfHalls(halls: string[]) {
  if (halls.length === 0) return null;
  return ownerIdOfHall(halls[0]!);
}

async function linkBusy(trainerId: string, halls: string[]) {
  const ownerUserId = await ownerOfHalls(halls);
  if (!ownerUserId) return false;
  return accountBindBusy(ownerUserId, trainerId);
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
    const club = preferredClub(clubs);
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

/** True when this open thread is trainer–club and the trainer may still ask the club. */
export async function trainerMayAskClubInThread(
  actor: MessageActor,
  conversation: {
    userId: string;
    trainerProfileId: string | null;
    clubProfileId: string | null;
  },
): Promise<boolean> {
  const pair = await clubTrainerPair(actor, conversation);
  if (!pair?.trainerSide) return false;
  const trainer = await trainerById(pair.trainerId);
  if (
    !trainer
    || !trainerMayAskClub({
      actorOwnsTrainer: trainer.ownerUserId === actor.id,
      actorIsTrainerSide: true,
      createdSource: trainer.createdSource,
      status: trainer.status,
      ownerUserId: trainer.ownerUserId,
      actorId: actor.id,
    })
  ) {
    return false;
  }
  if (await viewerManagesClub(actor.id, pair.clubProfileId)) return false;
  const halls = await hallsOfOwner(pair.clubProfileId);
  return !(await linkBusy(pair.trainerId, halls));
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
  const ownerUserId = await ownerOfHalls(halls);
  if (!ownerUserId) return false;
  return accountBindActive(ownerUserId, trainerId);
}

/** The trainer–club pair of this thread, including an already linked independent trainer. */
async function clubTrainerPair(
  actor: MessageActor,
  conversation: {
    userId: string;
    trainerProfileId: string | null;
    clubProfileId: string | null;
  },
): Promise<(ClubLinkPair & { createdSource: string; trainerSide: boolean }) | null> {
  if (conversation.trainerProfileId) {
    const trainer = await trainerById(conversation.trainerProfileId);
    if (!trainer) return null;
    const actorClubs = await managedClubs(actor.id);
    const actorClub = preferredClub(actorClubs);
    if (actor.id === conversation.userId && actorClub && (trainer.ownerUserId !== actor.id || trainer.createdSource === "branch_created")) {
      return {
        clubSlug: actorClub.slug,
        trainerSlug: trainer.slug,
        trainerId: trainer.id,
        clubProfileId: actorClub.profileId,
        createdSource: trainer.createdSource,
        trainerSide: false,
      };
    }
    if (trainer.ownerUserId === actor.id && actor.id !== conversation.userId) {
      const openerClubs = await managedClubs(conversation.userId);
      const club = preferredClub(openerClubs);
      if (!club) return null;
      return {
        clubSlug: club.slug,
        trainerSlug: trainer.slug,
        trainerId: trainer.id,
        clubProfileId: club.profileId,
        createdSource: trainer.createdSource,
        trainerSide: true,
      };
    }
    if (!actorClub || actor.id !== conversation.userId) return null;
    const club = actorClub;
    return {
      clubSlug: club.slug,
      trainerSlug: trainer.slug,
      trainerId: trainer.id,
      clubProfileId: club.profileId,
      createdSource: trainer.createdSource,
      trainerSide: false,
    };
  }
  if (!conversation.clubProfileId) return null;
  const club = await clubByProfileId(conversation.clubProfileId);
  if (!club) return null;
  if (actor.id === conversation.userId) {
    const trainer = await trainerOwnedBy(actor.id);
    if (!trainer) return null;
    return {
      clubSlug: club.slug,
      trainerSlug: trainer.slug,
      trainerId: trainer.id,
      clubProfileId: club.profileId,
      createdSource: trainer.createdSource,
      trainerSide: true,
    };
  }
  const clubs = await managedClubs(actor.id);
  if (!clubs.some((row) => row.profileId === club.profileId)) return null;
  const trainer = await trainerOwnedBy(conversation.userId);
  if (!trainer) return null;
  return {
    clubSlug: club.slug,
    trainerSlug: trainer.slug,
    trainerId: trainer.id,
    clubProfileId: club.profileId,
    createdSource: trainer.createdSource,
    trainerSide: false,
  };
}

async function openLinkAsker(trainerId: string, halls: string[]) {
  if (halls.length === 0) return null;
  const [row] = await getDb()
    .select({
      proposerId: clubLinkRequests.proposerId,
      ownerUserId: trainerProfiles.ownerUserId,
    })
    .from(clubLinkRequests)
    .innerJoin(trainerProfiles, eq(trainerProfiles.id, clubLinkRequests.trainerProfileId))
    .where(
      and(
        eq(clubLinkRequests.trainerProfileId, trainerId),
        inArray(clubLinkRequests.clubBranchId, halls),
        eq(clubLinkRequests.status, "open"),
      ),
    )
    .limit(1);
  if (!row) return null;
  return clubLinkAskedBy(row.proposerId, row.ownerUserId);
}

async function createdTrainerForAccount(clubProfileId: string, userId: string) {
  const ownerUserId = await ownerIdOfHall(clubProfileId);
  if (!ownerUserId) return null;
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
    .where(
      and(
        eq(trainerProfiles.createdSource, "branch_created"),
        eq(trainerProfiles.ownerUserId, ownerUserId),
        listedTrainer(trainerProfiles.slug),
      ),
    );
  return rows.find((row) => row.ownerUserId === userId || (email && row.email.trim().toLowerCase() === email)) ?? null;
}

function pendingLinkNote(asker: "club" | "trainer" | null, trainerSide: boolean) {
  if (asker === "trainer") {
    return trainerSide
      ? "Запрос уже отправлен. Клуб ответит в сообщениях."
      : "Тренер уже отправил запрос. Ответьте в этом диалоге.";
  }
  return trainerSide
    ? "Клуб уже отправил запрос. Ответьте в этом диалоге."
    : "Запрос уже отправлен. Тренер ответит в сообщениях.";
}

/** Trainer–club dialog menu. Blocked actions stay visible and explain themselves. */
export async function clubTrainerMenu(
  actor: MessageActor,
  conversation: {
    userId: string;
    trainerProfileId: string | null;
    clubProfileId: string | null;
  },
): Promise<{
  show: boolean;
  showLink: boolean;
  showUnlink: boolean;
  linkLabel: string;
  linkNote: string | null;
  unlinkNote: string | null;
  reportNote: string | null;
  linkClubs: { slug: string; name: string }[];
}> {
  const empty = {
    show: false,
    showLink: false,
    showUnlink: false,
    linkLabel: "Привязать тренера",
    linkNote: null,
    unlinkNote: null,
    reportNote: null,
    linkClubs: [],
  };
  const pair = await clubTrainerPair(actor, conversation);
  if (!pair) return empty;
  const linkClubs = await clubsForLinkChoice(actor, conversation, pair.trainerSide);
  const linkLabel = pair.trainerSide ? "Привязать к клубу" : "Привязать тренера";
  if (pair.createdSource === "branch_created") {
    return {
      show: true,
      showLink: false,
      showUnlink: true,
      linkLabel,
      linkNote: null,
      unlinkNote: "Клубного тренера отвязать нельзя.",
      reportNote: pair.trainerSide ? null : "На своего тренера пожаловаться нельзя.",
      linkClubs,
    };
  }
  if (!pair.trainerSide) {
    const otherUserId = conversation.trainerProfileId
      ? (await trainerById(conversation.trainerProfileId))?.ownerUserId ?? ""
      : conversation.userId;
    const created = otherUserId ? await createdTrainerForAccount(pair.clubProfileId, otherUserId) : null;
    if (created) {
      return {
        show: true,
        showLink: false,
        showUnlink: true,
        linkLabel,
        linkNote: null,
        unlinkNote: "Клубного тренера отвязать нельзя.",
        reportNote: "На своего тренера пожаловаться нельзя.",
        linkClubs,
      };
    }
  }
  const trainer = await trainerById(pair.trainerId);
  if (!trainer || !canProposeClubLink(trainer.createdSource, trainer.status, trainer.ownerUserId)) {
    if (!pair.trainerSide) return empty;
    return {
      show: true,
      showLink: true,
      showUnlink: false,
      linkLabel,
      linkNote: "Привязаться может только опубликованный самостоятельный тренер.",
      unlinkNote: null,
      reportNote: null,
      linkClubs,
    };
  }
  const halls = await hallsOfOwner(pair.clubProfileId);
  const linked = await activeIndependentLink(trainer.id, halls);
  const busy = await linkBusy(trainer.id, halls);
  const asker = busy && !linked ? await openLinkAsker(trainer.id, halls) : null;
  const ownClub = pair.trainerSide && (await viewerManagesClub(actor.id, pair.clubProfileId));
  return {
    show: true,
    showLink: !linked,
    showUnlink: linked,
    linkLabel,
    linkNote: ownClub
      ? "Свою карточку так не привязывают."
      : linked
      ? null
      : busy
        ? pendingLinkNote(asker, pair.trainerSide)
        : null,
    unlinkNote: null,
    reportNote: null,
    linkClubs,
  };
}

async function clubsForLinkChoice(
  actor: MessageActor,
  conversation: {
    userId: string;
    trainerProfileId: string | null;
    clubProfileId: string | null;
  },
  trainerSide: boolean,
) {
  if (conversation.clubProfileId) {
    const club = await clubByProfileId(conversation.clubProfileId);
    return club ? [{ slug: club.slug, name: club.name }] : [];
  }
  const ownerId = trainerSide ? conversation.userId : actor.id;
  const clubs = await managedClubs(ownerId);
  return clubs.map((row) => ({ slug: row.slug, name: row.name }));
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
  const ownerUserId = await ownerOfHalls(halls);
  if (!ownerUserId) throw new AuthError("Клуб не найден.", "VALIDATION");
  const clubSide = (await managedClubs(actor.id)).some((row) => row.profileId === pair.clubProfileId);
  try {
    await writeAccountBind({
      ownerUserId,
      trainerId: pair.trainerId,
      status: "archived",
      source: "branch_added",
    });
    await archiveHallPins(pair.trainerId, halls);
    await sendMessage(actor, {
      conversationId,
      body: clubSide
        ? "Клуб снял привязку. Теперь этот тренер не связан с клубом."
        : "Тренер снял привязку. Теперь он не связан с этим клубом.",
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

/** Ask from an open trainer–club dialog. The club and the trainer each send only from that thread. */
export async function proposeClubLinkInConversation(actor: MessageActor, conversationId: string, clubSlug?: string) {
  const loaded = await requireConversation(actor, conversationId, "write");
  const clubPair = await clubLinkPair(actor, loaded.conversation);
  if (clubPair) {
    const clubs = await managedClubs(actor.id);
    const chosen = clubByChoice(clubs, clubSlug, loaded.conversation.clubProfileId);
    if (!chosen) {
      throw new AuthError(clubs.length > 1 ? "Выберите клуб, к которому привязать тренера." : "Клуб не найден.", "VALIDATION");
    }
    return proposeClubLink(actor, { clubSlug: chosen.slug, trainerSlug: clubPair.trainerSlug, conversationId });
  }
  return proposeTrainerClubLink(actor, conversationId, clubSlug);
}

/** Trainer asks the club from an existing dialog. This does not open a new conversation. */
async function proposeTrainerClubLink(actor: MessageActor, conversationId: string, clubSlug?: string) {
  const loaded = await requireConversation(actor, conversationId, "write");
  const pair = await clubTrainerPair(actor, loaded.conversation);
  if (!pair || !pair.trainerSide) {
    throw new AuthError("Запрос привязки можно отправить только в диалоге клуба с тренером.", "FORBIDDEN");
  }
  const trainer = await trainerById(pair.trainerId);
  if (
    !trainer
    || !trainerMayAskClub({
      actorOwnsTrainer: trainer.ownerUserId === actor.id,
      actorIsTrainerSide: true,
      createdSource: trainer.createdSource,
      status: trainer.status,
      ownerUserId: trainer.ownerUserId,
      actorId: actor.id,
    })
  ) {
    throw new AuthError("Привязаться может только опубликованный самостоятельный тренер.", "VALIDATION");
  }
  if (await viewerManagesClub(actor.id, pair.clubProfileId)) {
    throw new AuthError("Свою карточку так не привязывают.", "VALIDATION");
  }
  let club = loaded.conversation.clubProfileId
    ? await clubByProfileId(loaded.conversation.clubProfileId)
    : null;
  if (!club) {
    const openerClubs = await managedClubs(loaded.conversation.userId);
    const chosen = clubByChoice(openerClubs, clubSlug, null);
    if (!chosen) {
      throw new AuthError(openerClubs.length > 1 ? "Выберите клуб, к которому хотите привязаться." : "Клуб не найден.", "VALIDATION");
    }
    club = await clubBySlug(chosen.slug);
  }
  if (!club) throw new AuthError("Клуб не найден.", "VALIDATION");
  const halls = await hallsOfOwner(club.profileId);
  const ownerUserId = await ownerOfHalls(halls);
  if (!ownerUserId) throw new AuthError("Клуб не найден.", "VALIDATION");
  const existing = await accountBindOf(ownerUserId, trainer.id);
  if (existing?.status === "active") {
    throw new AuthError("Вы уже привязаны к этому клубу.", "VALIDATION");
  }
  if (existing?.status === "pending") {
    throw new AuthError("Запрос уже отправлен.", "VALIDATION");
  }
  try {
    await writeAccountBind({
      ownerUserId,
      trainerId: trainer.id,
      status: "pending",
      source: "trainer_added",
    });
    const sent = await sendMessage(actor, {
      conversationId,
      body: `Предлагаю привязку к клубу «${club.name}». Если клуб согласится, меня можно будет показать на его странице.`,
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
      message: "Тренер предложил привязку к клубу",
      actorUserId: actor.id,
      target: `${club.slug}/${trainer.slug}`,
      route: "/me/messages",
    });
    return { ok: true as const, conversationId, pending: true as const };
  } catch (error) {
    logCaught("form", "club.trainer", error, { actorUserId: actor.id, target: `${club.slug}/${trainer.slug}` });
    if (error instanceof AuthError) throw error;
    throw new AuthError("Не удалось отправить запрос.", "VALIDATION");
  }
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
      verified: trainerProfiles.verified,
      emailVerifiedAt: users.emailVerifiedAt,
      phoneVerifiedAt: users.phoneVerifiedAt,
    })
    .from(trainerProfiles)
    .leftJoin(users, eq(users.id, trainerProfiles.ownerUserId))
    .where(and(eq(trainerProfiles.slug, input.trainerSlug), listedTrainer(trainerProfiles.slug)))
    .limit(1);
  if (!trainer) {
    throw new AuthError("Привязать можно самостоятельного опубликованного тренера.", "VALIDATION");
  }
  const bindBlock = clubBindBlockReason({
    createdSource: trainer.createdSource,
    status: trainer.status,
    ownerUserId: trainer.ownerUserId,
    accountReady: trainerAccountReady(trainer),
  });
  if (bindBlock) throw new AuthError(bindBlock, "VALIDATION");
  if (trainer.ownerUserId === actor.id) {
    throw new AuthError("Свою карточку так не привязывают.", "VALIDATION");
  }
  const halls = await hallsOfOwner(club.profileId);
  const ownerUserId = await ownerOfHalls(halls);
  if (!ownerUserId) throw new AuthError("Клуб не найден.", "VALIDATION");
  const existing = await accountBindOf(ownerUserId, trainer.id);
  if (existing?.status === "active") {
    throw new AuthError("Этот тренер уже в клубе.", "VALIDATION");
  }
  if (existing?.status === "pending") {
    throw new AuthError("Запрос уже отправлен. Тренер ответит в сообщениях.", "VALIDATION");
  }
  try {
    await writeAccountBind({
      ownerUserId,
      trainerId: trainer.id,
      status: "pending",
      source: "branch_added",
    });
    const conversationId = input.conversationId
      ?? (await ensureConversation(actor, trainer.slug)).conversationId;
    const sent = await sendMessage(actor, {
      conversationId,
      body: `Клуб «${club.name}» предлагает привязку. Если вам удобно, клуб сможет показать вас на своей странице.`,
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

/** The side that did not ask confirms or declines. Confirm binds the trainer to the club account and pins the chosen hall. */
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
  if (!trainer) throw new AuthError("Запрос не найден.", "VALIDATION");
  const askedBy = clubLinkAskedBy(row.proposerId, trainer.ownerUserId);
  if (askedBy === "club") {
    if (trainer.ownerUserId !== actor.id) {
      throw new AuthError("Ответить может только этот тренер.", "FORBIDDEN");
    }
  } else if (!(await viewerManagesClub(actor.id, row.clubBranchId)) || actor.id === trainer.ownerUserId) {
    throw new AuthError("Ответить может только этот клуб.", "FORBIDDEN");
  }
  await requireConversation(actor, row.conversationId, "write");
  const halls = await hallsOfOwner(row.clubBranchId);
  const ownerUserId = await ownerOfHalls(halls);
  if (!ownerUserId) throw new AuthError("Клуб не найден.", "VALIDATION");
  const nextLink = input.action === "confirm" ? "active" : "rejected";
  const nextStatus = input.action === "confirm" ? "confirmed" : "declined";
  const confirmBody = askedBy === "trainer"
    ? "Хорошо, привязку приняли. Тренера можно показать на странице клуба."
    : "Хорошо, привязку приняли. Клуб может показать меня на своей странице.";
  const declineBody = askedBy === "trainer"
    ? "Пока клуб не готов подтвердить привязку."
    : "Пока не получится подтвердить привязку к клубу.";
  try {
    await getDb()
      .update(clubLinkRequests)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(clubLinkRequests.id, row.id));
    await writeAccountBind({
      ownerUserId,
      trainerId: trainer.id,
      status: nextLink,
      source: askedBy === "trainer" ? "trainer_added" : "branch_added",
    });
    if (input.action === "confirm") {
      await pinTrainerToHall({
        trainerId: trainer.id,
        clubBranchId: row.clubBranchId,
        source: askedBy === "trainer" ? "trainer_added" : "branch_added",
      });
    }
    await sendMessage(actor, {
      conversationId: row.conversationId,
      body: input.action === "confirm" ? confirmBody : declineBody,
      clientId: randomUUID(),
      noticeDetail: input.action === "confirm"
        ? askedBy === "trainer" ? "Клуб подтвердил привязку" : "Тренер подтвердил привязку"
        : askedBy === "trainer" ? "Клуб отклонил привязку" : "Тренер отклонил привязку",
    });
    for (const hallId of halls) {
      await rememberClubRevision(hallId, { actorUserId: actor.id, source: "cabinet" });
    }
    await writeLog({
      level: "info",
      domain: "form",
      action: "club.trainer",
      outcome: "success",
      message: input.action === "confirm"
        ? askedBy === "trainer" ? "Клуб подтвердил привязку тренера" : "Тренер подтвердил привязку к клубу"
        : askedBy === "trainer" ? "Клуб отклонил привязку тренера" : "Тренер отклонил привязку к клубу",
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
