import { pathToFileURL } from "node:url";

import postgres from "postgres";

const STATEMENTS = [
  `DO $$ BEGIN
     CREATE TYPE account_notice_kind AS ENUM ('message', 'blog_mention', 'comment_mention');
   EXCEPTION WHEN duplicate_object THEN NULL;
   END $$`,
  `ALTER TYPE account_notice_kind ADD VALUE IF NOT EXISTS 'blog_comment'`,
  `ALTER TYPE account_notice_kind ADD VALUE IF NOT EXISTS 'blog_decision'`,
  `ALTER TYPE account_notice_kind ADD VALUE IF NOT EXISTS 'review'`,
  `ALTER TYPE account_notice_kind ADD VALUE IF NOT EXISTS 'card'`,
  `ALTER TYPE account_notice_kind ADD VALUE IF NOT EXISTS 'like'`,
  `CREATE TABLE IF NOT EXISTS account_notices (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     kind account_notice_kind NOT NULL,
     dedupe_key varchar(180) NOT NULL,
     title varchar(180) NOT NULL,
     detail varchar(240) NOT NULL DEFAULT '',
     href varchar(300) NOT NULL,
     read_at timestamptz,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS account_notices_dedupe_idx ON account_notices (user_id, dedupe_key)`,
  `CREATE INDEX IF NOT EXISTS account_notices_user_idx ON account_notices (user_id, updated_at DESC)`,
];

export async function installNoticeTables() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = postgres(url, { max: 1 });
  try {
    for (const statement of STATEMENTS) await sql.unsafe(statement);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  installNoticeTables()
    .then(() => {
      console.info("notice table is ready.");
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.stack || error.message : String(error);
      console.error(message);
      process.exit(1);
    });
}
