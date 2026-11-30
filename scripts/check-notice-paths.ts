/**
 * Local check for notice paths that remove a row.
 * Hides and restores the sample comment, then publishes and rejects a
 * throwaway review. Refuses any database that is not loopback.
 *
 *   npm run notices:check
 */
import { and, eq, like } from "drizzle-orm";

import { closeDb, getDb } from "@/db";
import { blogComments } from "@/db/schema/blog";
import { accountNotices } from "@/db/schema/notices";
import { trainerProfiles } from "@/db/schema/trainer-profiles";
import { users } from "@/db/schema/users";
import { noticeDedupe } from "@/lib/notices/logic";
import { listNotices, recordReviewNotices, syncCommentNotice } from "@/lib/notices/service";

const OWN_COMMENT_ID = "11111111-1111-4111-8111-111111111104";
const THROWAWAY = "22222222-2222-4222-8222-222222222222";

function assertLocal() {
  if ((process.env.APP_URL ?? "").replace(/\/$/, "") !== "http://trenio.local") {
    throw new Error("This check stays on trenio.local.");
  }
  const host = new URL(process.env.DATABASE_URL ?? "").hostname;
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
    throw new Error("This check stays on a loopback database.");
  }
}

async function details(userId: string) {
  const seen = new Set<string>();
  let cursor: { at: string; id: string } | null = null;
  for (let page = 0; page < 6; page += 1) {
    const list = await listNotices(userId, cursor);
    for (const item of list.items) seen.add(item.detail);
    if (!list.next) break;
    cursor = list.next;
  }
  return seen;
}

async function main() {
  assertLocal();
  const db = getDb();
  const [trainer] = await db
    .select({ userId: users.id })
    .from(trainerProfiles)
    .innerJoin(users, eq(users.id, trainerProfiles.ownerUserId))
    .where(eq(trainerProfiles.slug, "test-trener"))
    .limit(1);
  const [reader] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, "notice-reader@trenio.local"))
    .limit(1);
  if (!trainer || !reader) throw new Error("The local fixture is missing.");

  await db.update(blogComments).set({ status: "hidden" }).where(eq(blogComments.id, OWN_COMMENT_ID));
  await syncCommentNotice(OWN_COMMENT_ID);
  if ((await details(trainer.userId)).has("Новый комментарий к статье")) {
    throw new Error("A hidden comment still has a notice.");
  }

  await db.update(blogComments).set({ status: "published" }).where(eq(blogComments.id, OWN_COMMENT_ID));
  await syncCommentNotice(OWN_COMMENT_ID);
  if (!(await details(trainer.userId)).has("Новый комментарий к статье")) {
    throw new Error("Restoring the comment did not restore the notice.");
  }

  await recordReviewNotices({
    reviewId: THROWAWAY,
    status: "published",
    authorUserId: reader.id,
    authorName: "Анна Читатель",
    trainerName: "test-trener",
    trainerSlug: "test-trener",
    ownerUserId: trainer.userId,
  });
  const trainerKey = noticeDedupe("review", THROWAWAY, "trainer");
  const [kept] = await db
    .select({ id: accountNotices.id })
    .from(accountNotices)
    .where(and(eq(accountNotices.userId, trainer.userId), eq(accountNotices.dedupeKey, trainerKey)))
    .limit(1);
  if (!kept) throw new Error("Publishing a review did not tell the trainer.");

  await recordReviewNotices({
    reviewId: THROWAWAY,
    status: "rejected",
    authorUserId: reader.id,
    authorName: "Анна Читатель",
    trainerName: "test-trener",
    trainerSlug: "test-trener",
    ownerUserId: trainer.userId,
  });
  const [gone] = await db
    .select({ id: accountNotices.id })
    .from(accountNotices)
    .where(eq(accountNotices.dedupeKey, trainerKey))
    .limit(1);
  if (gone) throw new Error("Rejecting a review left the trainer row.");

  await db.delete(accountNotices).where(like(accountNotices.dedupeKey, `review:${THROWAWAY}%`));
  console.info("Hidden comment, restored comment, and a rejected review all matched.");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDb);
