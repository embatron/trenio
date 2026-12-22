export type ClubLinkStatus = "open" | "confirmed" | "declined";

export type ClubLinkCardDto = {
  id: string;
  status: ClubLinkStatus;
  clubName: string;
  trainerName: string;
  /** The trainer may confirm or decline while the request is open. */
  yours: boolean;
};

/** Only a published independent trainer can be asked. A club-created card is already the club's. */
export function canProposeClubLink(createdSource: string, status: string, ownerUserId: string | null): boolean {
  return createdSource !== "branch_created" && status === "published" && Boolean(ownerUserId);
}

/** Only the club side of a trainer–club dialog may send the request. The trainer does not. */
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

export function clubLinkHeadline(status: ClubLinkStatus, yours: boolean): string {
  if (status === "confirmed") return "Тренер указан на странице клуба";
  if (status === "declined") return "Привязка отклонена";
  return yours ? "Клуб просит указать вас как своего тренера" : "Ждём ответа тренера";
}

/** The trainer who owns the card answers. The club waits, including when the thread sits on the club card. */
export function clubLinkYours(status: ClubLinkStatus, viewerId: string, trainerOwnerId: string | null): boolean {
  return status === "open" && Boolean(trainerOwnerId) && viewerId === trainerOwnerId;
}
