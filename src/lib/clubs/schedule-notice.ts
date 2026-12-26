import type { ClubGroup } from "@/lib/clubs/rules";
import { weekConfirmLines } from "@/lib/messages/sessions";

/** Groups whose trainer is newly named on this save. The same trainer on the same group stays quiet. */
export function newlyAssignedClubGroups(
  previous: readonly ClubGroup[],
  next: readonly ClubGroup[],
): ClubGroup[] {
  const before = new Map(previous.map((group) => [group.id, group.trainerSlug]));
  return next.filter((group) => group.trainerSlug && before.get(group.id) !== group.trainerSlug);
}

function plainName(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

/** Ordinary dialog text. The trainer is told, and is not asked to confirm. */
export function clubScheduleNoticeText(
  clubName: string,
  group: Pick<ClubGroup, "title" | "starts">,
) {
  const club = plainName(clubName) || "Клуб";
  const title = plainName(group.title) || "группу";
  const days = weekConfirmLines(group.starts).map((line) => `• ${line}`);
  const when = days.length ? `\n${days.join("\n")}` : "";
  return `Клуб «${club}» создал с вами расписание группы «${title}».${when}`;
}
