import postgres from "postgres";

const STATEMENTS = [
  `DO $$ BEGIN
     CREATE TYPE blog_post_status AS ENUM ('draft', 'pending', 'published', 'rejected', 'hidden');
   EXCEPTION WHEN duplicate_object THEN NULL;
   END $$`,
  `ALTER TYPE blog_post_status ADD VALUE IF NOT EXISTS 'pending'`,
  `ALTER TYPE blog_post_status ADD VALUE IF NOT EXISTS 'rejected'`,
  `DO $$ BEGIN
     CREATE TYPE blog_vote_kind AS ENUM ('useful', 'like');
   EXCEPTION WHEN duplicate_object THEN NULL;
   END $$`,
  `DO $$ BEGIN
     CREATE TYPE blog_comment_status AS ENUM ('published', 'hidden', 'removed');
   EXCEPTION WHEN duplicate_object THEN NULL;
   END $$`,
  `ALTER TYPE blog_comment_status ADD VALUE IF NOT EXISTS 'removed'`,
  `CREATE TABLE IF NOT EXISTS blog_posts (
     id uuid PRIMARY KEY,
     trainer_profile_id uuid NOT NULL REFERENCES trainer_profiles(id) ON DELETE CASCADE,
     author_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     category_slug varchar(40) NOT NULL DEFAULT '',
     slug varchar(60) NOT NULL DEFAULT '',
     title varchar(180) NOT NULL DEFAULT '',
     dek text NOT NULL DEFAULT '',
     cover_path varchar(300) NOT NULL DEFAULT '',
     body jsonb NOT NULL DEFAULT '{"version":1,"blocks":[]}'::jsonb,
     status blog_post_status NOT NULL DEFAULT 'draft',
     moderation_note text NOT NULL DEFAULT '',
     published_at timestamptz,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS moderation_note text NOT NULL DEFAULT ''`,
  `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now()`,
  `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS published_at timestamptz`,
  `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS cover_focus varchar(7) NOT NULL DEFAULT '50 50'`,
  `ALTER TABLE blog_posts ADD COLUMN IF NOT EXISTS submission jsonb`,
  `DROP INDEX IF EXISTS blog_posts_category_slug_live`,
  `CREATE UNIQUE INDEX blog_posts_category_slug_live
     ON blog_posts (category_slug, slug)
     WHERE slug <> '' AND status IN ('published', 'hidden')`,
  `CREATE INDEX IF NOT EXISTS blog_posts_author_idx ON blog_posts (author_user_id, updated_at DESC)`,
  `CREATE INDEX IF NOT EXISTS blog_posts_public_idx ON blog_posts (category_slug, published_at DESC)`,
  `CREATE TABLE IF NOT EXISTS blog_votes (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     post_id uuid NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
     user_id uuid REFERENCES users(id) ON DELETE CASCADE,
     visitor_id varchar(36),
     kind blog_vote_kind NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `ALTER TABLE blog_votes ADD COLUMN IF NOT EXISTS id uuid`,
  `UPDATE blog_votes SET id = gen_random_uuid() WHERE id IS NULL`,
  `ALTER TABLE blog_votes ALTER COLUMN id SET DEFAULT gen_random_uuid()`,
  `ALTER TABLE blog_votes ALTER COLUMN id SET NOT NULL`,
  `ALTER TABLE blog_votes ADD COLUMN IF NOT EXISTS visitor_id varchar(36)`,
  `DO $$
   DECLARE pk text;
   BEGIN
     SELECT pg_get_constraintdef(oid) INTO pk
     FROM pg_constraint
     WHERE conrelid = 'blog_votes'::regclass AND contype = 'p';
     IF pk IS NULL THEN
       ALTER TABLE blog_votes ADD PRIMARY KEY (id);
     ELSIF pk NOT LIKE '%(id)%' THEN
       ALTER TABLE blog_votes DROP CONSTRAINT blog_votes_pkey;
       ALTER TABLE blog_votes ADD PRIMARY KEY (id);
     END IF;
   END $$`,
  `ALTER TABLE blog_votes ALTER COLUMN user_id DROP NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS blog_votes_user_idx ON blog_votes (post_id, user_id) WHERE user_id IS NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS blog_votes_visitor_idx ON blog_votes (post_id, visitor_id) WHERE user_id IS NULL AND visitor_id IS NOT NULL`,
  `DELETE FROM blog_votes WHERE user_id IS NULL`,
  `CREATE TABLE IF NOT EXISTS blog_comments (
     id uuid PRIMARY KEY,
     post_id uuid NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
     user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     author_name varchar(120) NOT NULL,
     body text NOT NULL,
     status blog_comment_status NOT NULL DEFAULT 'published',
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `ALTER TABLE blog_comments ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES blog_comments(id) ON DELETE CASCADE`,
  `ALTER TABLE blog_comments ADD COLUMN IF NOT EXISTS image_ext varchar(8)`,
  `CREATE INDEX IF NOT EXISTS blog_comments_post_idx ON blog_comments (post_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS blog_comments_parent_idx ON blog_comments (parent_id)`,
  `DO $$ BEGIN
     CREATE TYPE blog_comment_vote AS ENUM ('up', 'down');
   EXCEPTION WHEN duplicate_object THEN NULL;
   END $$`,
  `CREATE TABLE IF NOT EXISTS blog_comment_votes (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     comment_id uuid NOT NULL REFERENCES blog_comments(id) ON DELETE CASCADE,
     user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     direction blog_comment_vote NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS blog_comment_votes_user_idx ON blog_comment_votes (comment_id, user_id)`,
  `DO $$ BEGIN
     CREATE TYPE message_report_status AS ENUM ('new', 'reviewed', 'dismissed');
   EXCEPTION WHEN duplicate_object THEN NULL;
   END $$`,
  `CREATE TABLE IF NOT EXISTS blog_comment_reports (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     comment_id uuid NOT NULL REFERENCES blog_comments(id) ON DELETE CASCADE,
     reporter_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     reason text NOT NULL,
     comment text NOT NULL,
     status message_report_status NOT NULL DEFAULT 'new',
     created_at timestamptz NOT NULL DEFAULT now(),
     CONSTRAINT blog_comment_reports_comment_len CHECK (char_length(btrim(comment)) BETWEEN 1 AND 2000)
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS blog_comment_reports_reporter_idx ON blog_comment_reports (comment_id, reporter_id)`,
  `CREATE INDEX IF NOT EXISTS blog_comment_reports_status_idx ON blog_comment_reports (status, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS blog_post_views (
     id uuid PRIMARY KEY,
     post_id uuid NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
     visitor_id varchar(36) NOT NULL,
     day date NOT NULL DEFAULT (now() AT TIME ZONE 'Europe/Minsk')::date,
     seen_at timestamptz NOT NULL DEFAULT now(),
     source varchar(16)
   )`,
  `ALTER TABLE blog_post_views ADD COLUMN IF NOT EXISTS day date`,
  `ALTER TABLE blog_post_views ADD COLUMN IF NOT EXISTS source varchar(16)`,
  `UPDATE blog_post_views SET day = (seen_at AT TIME ZONE 'Europe/Minsk')::date WHERE day IS NULL`,
  `ALTER TABLE blog_post_views ALTER COLUMN day SET NOT NULL`,
  `CREATE INDEX IF NOT EXISTS blog_post_views_post_seen_idx ON blog_post_views (post_id, seen_at DESC)`,
  `CREATE INDEX IF NOT EXISTS blog_post_views_post_day_idx ON blog_post_views (post_id, day)`,
  `CREATE INDEX IF NOT EXISTS blog_post_views_visitor_idx ON blog_post_views (post_id, visitor_id, seen_at DESC)`,
  `CREATE TABLE IF NOT EXISTS blog_post_revisions (
     id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
     post_id uuid NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
     created_at timestamptz NOT NULL DEFAULT now(),
     actor_user_id uuid,
     source varchar(16) NOT NULL,
     kind varchar(8) NOT NULL,
     snapshot jsonb NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS blog_post_revisions_post_idx ON blog_post_revisions (post_id, id DESC)`,
  `CREATE TABLE IF NOT EXISTS blog_tags (
     id uuid PRIMARY KEY,
     slug varchar(60) NOT NULL,
     label varchar(80) NOT NULL,
     kind varchar(16) NOT NULL,
     parent_slug varchar(40) NOT NULL DEFAULT '',
     sort integer NOT NULL DEFAULT 0,
     created_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS blog_tags_slug_idx ON blog_tags (slug)`,
  `CREATE TABLE IF NOT EXISTS blog_post_tags (
     post_id uuid NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE,
     tag_id uuid NOT NULL REFERENCES blog_tags(id) ON DELETE CASCADE,
     position integer NOT NULL DEFAULT 0,
     PRIMARY KEY (post_id, tag_id)
   )`,
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = postgres(url, { max: 1 });
  try {
    for (const statement of STATEMENTS) await sql.unsafe(statement);
    console.info("blog tables are ready.");
  } finally {
    await sql.end({ timeout: 5 });
  }
  const { installBlogTags } = await import("../src/lib/blog/tag-catalog.ts");
  const report = await installBlogTags();
  console.info(
    `blog tags: ${report.taxonomy} from the catalog, ${report.topics} from trainer descriptions.`,
  );
}

main().catch((error) => {
  const message = error instanceof Error ? error.stack || error.message : String(error);
  console.error(message);
  process.exit(1);
});
