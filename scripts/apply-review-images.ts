import postgres from "postgres";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS review_images (
    id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    review_kind varchar(16) NOT NULL DEFAULT '',
    review_id uuid,
    ext varchar(8) NOT NULL,
    byte_size integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT review_images_size CHECK (byte_size BETWEEN 1 AND 2097152),
    CONSTRAINT review_images_ext CHECK (ext IN ('jpg', 'png', 'webp', 'gif')),
    CONSTRAINT review_images_kind CHECK (review_kind IN ('', 'club', 'trainer'))
  )`,
  "CREATE INDEX IF NOT EXISTS review_images_review_idx ON review_images (review_kind, review_id)",
  "CREATE INDEX IF NOT EXISTS review_images_user_idx ON review_images (user_id)",
  "ALTER TABLE review_images DROP CONSTRAINT IF EXISTS review_images_size",
  "ALTER TABLE review_images ADD CONSTRAINT review_images_size CHECK (byte_size BETWEEN 1 AND 2097152)",
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = postgres(url, { max: 1 });
  try {
    for (const statement of STATEMENTS) await sql.unsafe(statement);
    console.info("review images ready");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.stack || error.message : String(error);
  console.error(message);
  process.exit(1);
});
