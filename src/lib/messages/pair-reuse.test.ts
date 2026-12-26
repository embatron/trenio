import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";

import postgres from "postgres";

import { scriptEnv } from "../../../e2e/app-db";
import { proposeSession } from "@/lib/messages/session-service";
import { ensureConversation, sendMessage, type MessageActor } from "@/lib/messages/service";

const databaseUrl = scriptEnv().DATABASE_URL;
if (databaseUrl) process.env.DATABASE_URL = databaseUrl;

type Sql = ReturnType<typeof postgres>;

function soonSlot(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  date.setUTCHours(15, 0, 0, 0);
  return date.toISOString();
}

async function fixture(sql: Sql) {
  const tag = randomUUID().slice(0, 8);
  const clientId = randomUUID();
  const ownerId = randomUUID();
  const clubId = randomUUID();
  await sql`
    insert into users (id, email, password_hash, password_set_at, email_verified_at, first_name, last_name, status, mail_messages)
    values
      (${clientId}, ${`pair.client.${tag}@example.com`}, 'x', now(), now(), 'Иван', ${`Zz${tag}`}, 'active', false),
      (${ownerId}, ${`pair.owner.${tag}@example.com`}, 'x', now(), now(), 'Мария', 'Соколова', 'active', false)
  `;
  await sql`
    insert into user_roles (user_id, role) values
      (${clientId}, 'user'),
      (${ownerId}, 'trainer'),
      (${ownerId}, 'club')
  `;
  const [profile] = await sql<{ id: string }[]>`
    insert into trainer_profiles (
      slug, instagram_handle, source_url, status, verified, owner_user_id, first_name, last_name, full_name, claim_token, claim_path
    ) values (
      ${`p${tag}`}, ${`p${tag}`}, ${`https://instagram.com/p${tag}`}, 'published', true, ${ownerId},
      'Мария', 'Соколова', 'Мария Соколова', ${`p${tag}`}, ${`/hi/p${tag}`}
    ) returning id
  `;
  await sql`
    insert into catalog_profiles (id, kind, slug, status, city, city_slug)
    values (${clubId}, 'club_branch', ${`k${tag}`}, 'published', 'Минск', 'minsk')
  `;
  await sql`
    insert into club_branches (profile_id, name)
    values (${clubId}, ${`Клуб ${tag}`})
  `;
  await sql`
    insert into club_memberships (profile_id, user_id, role, status)
    values (${clubId}, ${ownerId}, 'owner', 'active')
  `;
  const client: MessageActor = { id: clientId, roles: ["user"] };
  return {
    tag,
    clientId,
    ownerId,
    profileId: profile.id,
    clubId,
    trainerSlug: `p${tag}`,
    clubSlug: `k${tag}`,
    client,
  };
}

async function cleanup(sql: Sql, ids: { clientId: string; ownerId: string; profileId: string; clubId: string }) {
  const people = [ids.clientId, ids.ownerId];
  await sql`delete from session_requests where conversation_id in (select id from conversations where user_id in ${sql(people)})`;
  await sql`delete from messages where sender_id in ${sql(people)} or conversation_id in (select id from conversations where user_id in ${sql(people)})`;
  await sql`delete from conversations where user_id in ${sql(people)} or host_user_id in ${sql(people)}`;
  await sql`delete from club_memberships where profile_id = ${ids.clubId}`;
  await sql`delete from club_branches where profile_id = ${ids.clubId}`;
  await sql`delete from catalog_profiles where id = ${ids.clubId}`;
  await sql`delete from trainer_profiles where id = ${ids.profileId}`;
  await sql`delete from user_roles where user_id in ${sql(people)}`;
  await sql`delete from users where id in ${sql(people)}`;
}

async function pairCount(sql: Sql, clientId: string, ownerId: string) {
  const [row] = await sql<{ count: number }[]>`
    select count(*)::int as count
    from conversations c
    left join trainer_profiles p on p.id = c.trainer_profile_id
    left join club_memberships m
      on m.profile_id = c.club_profile_id
      and m.role = 'owner'
      and m.status = 'active'
    where (c.user_id = ${clientId} and (p.owner_user_id = ${ownerId} or m.user_id = ${ownerId}))
       or (c.user_id = ${ownerId} and (p.owner_user_id = ${clientId} or m.user_id = ${clientId}))
  `;
  return row?.count ?? 0;
}

test("a club card reuses the trainer thread of the same owner", async () => {
  assert.ok(databaseUrl, "the dev server database");
  const sql = postgres(databaseUrl!, { max: 1 });
  const box = await fixture(sql);
  try {
    const trainerThread = await ensureConversation(box.client, box.trainerSlug);
    await sendMessage(box.client, {
      conversationId: trainerThread.conversationId,
      body: "Здравствуйте",
      clientId: randomUUID(),
    });
    const clubThread = await ensureConversation(box.client, box.clubSlug);
    assert.equal(clubThread.conversationId, trainerThread.conversationId);
    const clientId = randomUUID();
    await sendMessage(box.client, {
      trainerProfileSlug: box.clubSlug,
      body: "Пишу в тот же диалог",
      clientId,
    });
    const [stored] = await sql<{ conversationId: string }[]>`
      select conversation_id as "conversationId" from messages where client_id = ${clientId}
    `;
    assert.equal(stored?.conversationId, trainerThread.conversationId);
    const booked = await proposeSession(box.client, {
      trainerProfileSlug: box.clubSlug,
      slots: [soonSlot(2)],
      clientId: randomUUID(),
    });
    assert.equal(booked.conversationId, trainerThread.conversationId);
    assert.equal(await pairCount(sql, box.clientId, box.ownerId), 1);
  } finally {
    await cleanup(sql, box);
    await sql.end({ timeout: 5 });
  }
});

test("a trainer card reuses the club thread of the same owner", async () => {
  assert.ok(databaseUrl, "the dev server database");
  const sql = postgres(databaseUrl!, { max: 1 });
  const box = await fixture(sql);
  try {
    const clubThread = await ensureConversation(box.client, box.clubSlug);
    await sendMessage(box.client, {
      conversationId: clubThread.conversationId,
      body: "Здравствуйте",
      clientId: randomUUID(),
    });
    const trainerThread = await ensureConversation(box.client, box.trainerSlug);
    assert.equal(trainerThread.conversationId, clubThread.conversationId);
    assert.equal(await pairCount(sql, box.clientId, box.ownerId), 1);
  } finally {
    await cleanup(sql, box);
    await sql.end({ timeout: 5 });
  }
});
