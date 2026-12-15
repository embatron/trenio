import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";

import postgres from "postgres";

import { scriptEnv } from "../../../e2e/app-db";
import { AuthError } from "@/lib/auth/errors";
import { deliverMessageNotice } from "@/lib/messages/notify";
import { answerSessionRequest, proposeSession } from "@/lib/messages/session-service";
import { sendMessage, type MessageActor } from "@/lib/messages/service";

const databaseUrl = scriptEnv().DATABASE_URL;
if (databaseUrl) process.env.DATABASE_URL = databaseUrl;

const SLOT = "2026-12-20T15:00:00.000Z";
const OTHER = "2026-12-21T15:00:00.000Z";
const PAST = "2020-01-15T15:00:00.000Z";

async function letterRow(sql: postgres.Sql, conversationId: string) {
  const [row] = await sql<{ messageId: string; dueAt: Date }[]>`
    select message_id as "messageId", due_at as "dueAt"
    from message_notices
    where conversation_id = ${conversationId} and channel = 'letter'
  `;
  return row ?? null;
}

async function waitForLetter(sql: postgres.Sql, conversationId: string, differentFrom?: number) {
  const started = Date.now();
  while (Date.now() - started < 4_000) {
    const row = await letterRow(sql, conversationId);
    if (row && (differentFrom == null || Number(row.messageId) !== differentFrom)) return row;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  assert.fail("letter notice missing");
}

async function messageCount(sql: postgres.Sql, conversationId: string) {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count from messages where conversation_id = ${conversationId}
  `;
  return row?.count ?? 0;
}

test("one open request, a past confirm, and the morning letter stay consistent", async () => {
  assert.ok(databaseUrl, "the dev server database");
  const sql = postgres(databaseUrl!, { max: 1 });
  const tag = randomUUID().slice(0, 8);
  const trainerId = randomUUID();
  const clientId = randomUUID();
  const slug = `sf${tag}`;
  const claim = randomUUID().replace(/-/g, "");
  let profileId: string | null = null;
  const client: MessageActor = { id: clientId, roles: ["user"] };
  const trainer: MessageActor = { id: trainerId, roles: ["trainer"] };
  try {
    const [index] = await sql<{ name: string | null }[]>`
      select indexname as name from pg_indexes where indexname = 'session_requests_one_open'
    `;
    assert.ok(index?.name, "session_requests_one_open");

    await sql`
      insert into users (id, email, password_hash, password_set_at, first_name, last_name, status, mail_messages, push_messages, email_verified_at)
      values
        (${trainerId}, ${`slot.trainer.${tag}@example.com`}, 'x', now(), 'Ника', 'Слот', 'active', false, false, now()),
        (${clientId}, ${`slot.client.${tag}@example.com`}, 'x', now(), 'Гость', 'Слот', 'active', false, false, null)
    `;
    await sql`
      insert into user_roles (user_id, role) values
        (${trainerId}, 'trainer'),
        (${clientId}, 'user')
    `;
    const [profile] = await sql<{ id: string }[]>`
      insert into trainer_profiles (
        slug, instagram_handle, source_url, status, verified, owner_user_id,
        first_name, last_name, full_name, claim_token, claim_path, email_verified_at
      ) values (
        ${slug}, ${slug}, ${`https://instagram.com/${slug}`}, 'published', true, ${trainerId},
        'Ника', 'Слот', 'Ника Слот', ${claim}, ${`/hi/${claim}`}, now()
      )
      returning id
    `;
    profileId = profile.id;

    const opened = await proposeSession(client, {
      trainerProfileSlug: slug,
      slots: [SLOT, OTHER],
      clientId: randomUUID(),
    });
    const conversationId = opened.conversationId;
    await assert.rejects(
      () => proposeSession(client, { conversationId, slots: [OTHER], clientId: randomUUID() }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.match(error.message, /открытый запрос/);
        return true;
      },
    );
    assert.equal(await messageCount(sql, conversationId), 1);

    const morning = await waitForLetter(sql, conversationId);
    assert.ok(new Date(morning.dueAt).getTime() > Date.now() + 60 * 60 * 1000);
    await sendMessage(client, { conversationId, body: "Уточню время", clientId: randomUUID() });
    const moved = await waitForLetter(sql, conversationId, Number(morning.messageId));
    assert.ok(new Date(moved.dueAt).getTime() > Date.now() + 60 * 60 * 1000);
    await deliverMessageNotice({
      conversationId,
      messageId: Number(morning.messageId),
      recipientId: trainerId,
      channel: "letter",
    });
    const kept = await letterRow(sql, conversationId);
    assert.ok(kept);
    assert.equal(Number(kept.messageId), Number(moved.messageId));
    assert.ok(new Date(kept.dueAt).getTime() > Date.now() + 60 * 60 * 1000);

    const [request] = await sql<{ id: string }[]>`
      select id from session_requests where conversation_id = ${conversationId} and status = 'open'
    `;
    const before = await messageCount(sql, conversationId);
    const raced = await Promise.allSettled([
      answerSessionRequest(trainer, { requestId: request.id, action: "confirm", slot: SLOT }),
      answerSessionRequest(trainer, { requestId: request.id, action: "decline" }),
    ]);
    assert.equal(raced.filter((item) => item.status === "fulfilled").length, 1);
    assert.equal(raced.filter((item) => item.status === "rejected").length, 1);
    assert.equal(await messageCount(sql, conversationId), before + 1);
    const [closed] = await sql<{ status: string }[]>`
      select status from session_requests where id = ${request.id}
    `;
    assert.ok(closed.status === "confirmed" || closed.status === "declined");

    await proposeSession(client, { conversationId, slots: [SLOT], clientId: randomUUID() });
    const [again] = await sql<{ id: string }[]>`
      select id from session_requests where conversation_id = ${conversationId} and status = 'open'
    `;
    await sql`
      update session_requests
      set slots = ${sql.json([PAST])}
      where id = ${again.id}
    `;
    const held = await messageCount(sql, conversationId);
    await assert.rejects(
      () => answerSessionRequest(trainer, { requestId: again.id, action: "confirm", slot: PAST }),
      (error: unknown) => {
        assert.ok(error instanceof AuthError);
        assert.match(error.message, /уже прошло/);
        return true;
      },
    );
    assert.equal(await messageCount(sql, conversationId), held);
    const [still] = await sql<{ status: string }[]>`
      select status from session_requests where id = ${again.id}
    `;
    assert.equal(still.status, "open");
  } finally {
    if (profileId) {
      await sql`delete from trainer_revisions where profile_id = ${profileId}`;
      await sql`delete from conversations where trainer_profile_id = ${profileId}`;
      await sql`delete from trainer_profiles where id = ${profileId}`;
    }
    await sql`delete from users where id in (${trainerId}, ${clientId})`;
    await sql.end({ timeout: 5 });
  }
});
