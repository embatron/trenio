import { pathToFileURL } from "node:url";

import postgres from "postgres";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS club_welcomes (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     name varchar(120) NOT NULL,
     instagram varchar(30),
     telegram varchar(32),
     phone varchar(20),
     created_at timestamptz NOT NULL DEFAULT now(),
     staff_status varchar(16) NOT NULL DEFAULT 'new'
   )`,
];

export async function installClubWelcomes() {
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
  installClubWelcomes()
    .then(() => {
      console.info("club welcome table is ready.");
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.stack || error.message : String(error);
      console.error(message);
      process.exit(1);
    });
}
