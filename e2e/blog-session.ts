import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { generateSecureToken, hashToken } from "@/auth/tokens";
import { getDb } from "@/db";
import { blogPosts } from "@/db/schema/blog";
import { sessions, users } from "@/db/schema/users";
import { trainerProfiles } from "@/db/schema/trainer-profiles";
import { EMPTY_BLOG_DOCUMENT } from "@/lib/blog/document";

const db = getDb();
const mode = process.argv[2];

if (mode === "close") {
  const postId = process.argv[3] ?? "";
  const sessionId = process.argv[4] ?? "";
  if (postId) await db.delete(blogPosts).where(eq(blogPosts.id, postId));
  if (sessionId) await db.delete(sessions).where(eq(sessions.id, sessionId));
  process.exit(0);
}

const [owner] = await db
  .select({ id: users.id, profileId: trainerProfiles.id })
  .from(users)
  .innerJoin(trainerProfiles, eq(trainerProfiles.ownerUserId, users.id))
  .where(eq(trainerProfiles.slug, "test-trener"))
  .limit(1);
if (!owner) throw new Error("missing test-trener");

await db
  .delete(blogPosts)
  .where(and(eq(blogPosts.authorUserId, owner.id), eq(blogPosts.title, "Проверка абсурда")));

const postId = randomUUID();
await db.insert(blogPosts).values({
  id: postId,
  trainerProfileId: owner.profileId,
  authorUserId: owner.id,
  title: "Проверка абсурда",
  body: EMPTY_BLOG_DOCUMENT,
});
const token = generateSecureToken();
const [session] = await db
  .insert(sessions)
  .values({
    userId: owner.id,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + 60 * 60_000),
  })
  .returning({ id: sessions.id });
if (!session) throw new Error("missing session");
console.log(JSON.stringify({ token, postId, sessionId: session.id }));
process.exit(0);
