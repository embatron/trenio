export type ClubLinkStatus = "open" | "confirmed" | "declined";

export type ClubLinkAsker = "club" | "trainer";

export type ClubLinkCardDto = {
  id: string;
  status: ClubLinkStatus;
  clubName: string;
  trainerName: string;
  /** Who sent the request. The other side answers. */
  askedBy: ClubLinkAsker;
  /** This viewer may confirm or decline while the request is open. */
  yours: boolean;
};

/** Only a published independent trainer can be asked, or ask. A club-created card is already the club's. */
export function canProposeClubLink(createdSource: string, status: string, ownerUserId: string | null): boolean {
  return createdSource !== "branch_created" && status === "published" && Boolean(ownerUserId);
}

/** Why the club cannot send a bind request. Empty when the trainer can be asked. */
export function clubBindBlockReason(input: {
  createdSource: string;
  status: string;
  ownerUserId: string | null;
  accountReady: boolean;
}): string {
  if (input.createdSource === "branch_created" || input.status !== "published") {
    return "Привязать можно самостоятельного опубликованного тренера.";
  }
  if (!input.ownerUserId) {
    return "У карточки нет владельца, и аккаунт не подтверждён: нет ни подтверждённой почты, ни телефона.";
  }
  if (!input.accountReady) {
    return "Аккаунт тренера не подтверждён: нет ни подтверждённой почты, ни телефона.";
  }
  return "";
}

/** Only the club side of a trainer–club dialog may send the club's request. */
export function clubMayOfferLink(input: {
  actorManagesClub: boolean;
  actorIsClubSide: boolean;
  createdSource: string;
  status: string;
  ownerUserId: string | null;
  actorId: string;
}): boolean {
  if (!input.actorManagesClub || !input.actorIsClubSide) return false;
  if (input.ownerUserId === input.actorId) return false;
  return canProposeClubLink(input.createdSource, input.status, input.ownerUserId);
}

/** Only the trainer who owns the card may ask the club, and only from their side of the dialog. */
export function trainerMayAskClub(input: {
  actorOwnsTrainer: boolean;
  actorIsTrainerSide: boolean;
  createdSource: string;
  status: string;
  ownerUserId: string | null;
  actorId: string;
}): boolean {
  if (!input.actorOwnsTrainer || !input.actorIsTrainerSide) return false;
  if (input.ownerUserId !== input.actorId) return false;
  return canProposeClubLink(input.createdSource, input.status, input.ownerUserId);
}

export function clubLinkAskedBy(proposerId: string, trainerOwnerId: string | null): ClubLinkAsker {
  return trainerOwnerId != null && proposerId === trainerOwnerId ? "trainer" : "club";
}

export function clubLinkHeadline(status: ClubLinkStatus, yours: boolean, askedBy: ClubLinkAsker = "club"): string {
  if (status === "confirmed") return "Принято";
  if (status === "declined") return "Отклонено";
  if (askedBy === "trainer") {
    return yours ? "Тренер предлагает привязку к клубу" : "Ждём ответа клуба";
  }
  return yours ? "Клуб предлагает привязку" : "Ждём ответа тренера";
}

/**
 * The side that did not ask answers an open request.
 * A club-initiated request waits for the trainer who owns the card.
 * A trainer-initiated request waits for someone who manages that club.
 */
export function clubLinkYours(
  status: ClubLinkStatus,
  viewerId: string,
  trainerOwnerId: string | null,
  askedBy: ClubLinkAsker = "club",
  viewerManagesClub = false,
): boolean {
  if (status !== "open") return false;
  if (askedBy === "trainer") return viewerManagesClub && viewerId !== trainerOwnerId;
  return Boolean(trainerOwnerId) && viewerId === trainerOwnerId;
}
