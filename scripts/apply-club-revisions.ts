import postgres from "postgres";

import { CLUB_REVISION_KEEP } from "../src/lib/clubs/revision-view";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS club_revisions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    profile_id uuid NOT NULL,
    slug varchar(80) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    actor_user_id uuid,
    source varchar(16) NOT NULL,
    kind varchar(8) NOT NULL,
    snapshot jsonb NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS club_revisions_profile_idx ON club_revisions (profile_id, id DESC)`,
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = postgres(url, { max: 1 });
  try {
    for (const statement of STATEMENTS) {
      await sql.unsafe(statement);
    }
    const clubs = await sql<{ profile_id: string }[]>`
      SELECT profile_id FROM club_branches
    `;
    const { rememberClubRevision } = await import("../src/lib/clubs/revision");
    let baselines = 0;
    for (const club of clubs) {
      const existing = await sql<{ id: number }[]>`
        SELECT id FROM club_revisions WHERE profile_id = ${club.profile_id} LIMIT 1
      `;
      if (existing.length > 0) continue;
      await rememberClubRevision(club.profile_id, { source: "write", kind: "baseline" });
      baselines += 1;
    }
    console.info(`club revisions keep ${CLUB_REVISION_KEEP} snapshots per card. baselines ${baselines}.`);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.stack || error.message : String(error);
  console.error(message);
  process.exit(1);
});
