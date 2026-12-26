import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

import { getDb } from "@/db";
import { trainerProfiles, userRoles } from "@/db/schema";
import type { UserRole } from "@/lib/auth/types";
import { logCaught, writeLog } from "@/lib/log/logger";
import { ensureConversation, sendMessage, type MessageActor } from "@/lib/messages/service";
import { accountBindActive } from "./account-bind.server";
import type { ClubGroup } from "./rules";
import { clubScheduleNoticeText, newlyAssignedClubGroups } from "./schedule-notice";

async function ownerActor(ownerUserId: string): Promise<MessageActor> {
  const rows = await getDb()
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.userId, ownerUserId));
  const roles = rows.map((row) => row.role as UserRole);
  return { id: ownerUserId, roles: roles.length > 0 ? roles : ["club"] };
}

/**
 * Tell an independent trainer, already bound to this club account, that the club
 * saved a schedule with them. The dialog gets an ordinary message, not a card.
 * A send failure stays in the journal and does not undo the club save.
 */
export async function noticeBoundTrainersOfSchedule(input: {
  ownerUserId: string | null | undefined;
  clubName: string;
  clubSlug: string;
  previous: readonly ClubGroup[];
  next: readonly ClubGroup[];
  actorUserId: string;
}) {
  const ownerUserId = input.ownerUserId?.trim() ?? "";
  if (!ownerUserId) return;
  const assigned = newlyAssignedClubGroups(input.previous, input.next);
  if (assigned.length === 0) return;
  let actor: MessageActor;
  try {
    actor = await ownerActor(ownerUserId);
  } catch (error) {
    logCaught("form", "club.trainer", error, {
      actorUserId: input.actorUserId,
      target: input.clubSlug,
    });
    return;
  }
  for (const group of assigned) {
    try {
      const [trainer] = await getDb()
        .select({
          id: trainerProfiles.id,
          slug: trainerProfiles.slug,
          createdSource: trainerProfiles.createdSource,
          ownerUserId: trainerProfiles.ownerUserId,
        })
        .from(trainerProfiles)
        .where(eq(trainerProfiles.slug, group.trainerSlug))
        .limit(1);
      if (!trainer || trainer.createdSource === "branch_created" || !trainer.ownerUserId) continue;
      if (trainer.ownerUserId === ownerUserId) continue;
      if (!(await accountBindActive(ownerUserId, trainer.id))) continue;
      const opened = await ensureConversation(actor, trainer.slug);
      await sendMessage(actor, {
        conversationId: opened.conversationId,
        body: clubScheduleNoticeText(input.clubName, group),
        clientId: randomUUID(),
        noticeDetail: "Расписание клуба",
      });
      await writeLog({
        level: "info",
        domain: "form",
        action: "club.trainer",
        outcome: "success",
        message: "Тренер получил уведомление о расписании клуба",
        actorUserId: input.actorUserId,
        target: `${input.clubSlug}/${trainer.slug}`,
        route: "/me/clubs",
      });
    } catch (error) {
      logCaught("form", "club.trainer", error, {
        actorUserId: input.actorUserId,
        target: `${input.clubSlug}/${group.trainerSlug}`,
      });
    }
  }
}
