import postgres from "postgres";

const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS catalog_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind varchar(24) NOT NULL,
    slug varchar(80) NOT NULL,
    status varchar(16) NOT NULL DEFAULT 'draft',
    city varchar(120) NOT NULL DEFAULT '',
    city_slug varchar(18) NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT catalog_profiles_kind_check CHECK (kind IN ('trainer', 'club_branch')),
    CONSTRAINT catalog_profiles_status_check CHECK (status IN ('draft', 'published', 'hidden', 'archived', 'declined'))
  )`,
  "CREATE UNIQUE INDEX IF NOT EXISTS catalog_profiles_slug_unique ON catalog_profiles (slug)",
  `CREATE TABLE IF NOT EXISTS club_slug_aliases (
    slug varchar(80) PRIMARY KEY,
    profile_id uuid NOT NULL REFERENCES catalog_profiles(id) ON DELETE CASCADE
  )`,
  "CREATE INDEX IF NOT EXISTS club_slug_aliases_profile_idx ON club_slug_aliases (profile_id)",
  "CREATE INDEX IF NOT EXISTS catalog_profiles_kind_status_idx ON catalog_profiles (kind, status)",
  "CREATE INDEX IF NOT EXISTS catalog_profiles_city_slug_idx ON catalog_profiles (city_slug)",
  "CREATE INDEX IF NOT EXISTS catalog_profiles_status_idx ON catalog_profiles (status)",
  "ALTER TABLE trainer_profiles ADD COLUMN IF NOT EXISTS catalog_profile_id uuid REFERENCES catalog_profiles(id) ON DELETE RESTRICT",
  `INSERT INTO catalog_profiles (id, kind, slug, status, city, city_slug, created_at, updated_at)
   SELECT id, 'trainer', slug, status, city, city_slug, created_at, updated_at FROM trainer_profiles
   ON CONFLICT (id) DO NOTHING`,
  "UPDATE trainer_profiles SET catalog_profile_id = id WHERE catalog_profile_id IS NULL",
  `UPDATE catalog_profiles AS root
   SET slug = card.slug, status = card.status, city = card.city, city_slug = card.city_slug, updated_at = card.updated_at
   FROM trainer_profiles AS card
   WHERE root.id = card.id AND root.kind = 'trainer'`,
  "CREATE UNIQUE INDEX IF NOT EXISTS trainer_profiles_catalog_profile_unique ON trainer_profiles (catalog_profile_id)",
  `DO $$
   BEGIN
     IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'club_membership_role') THEN
       CREATE TYPE club_membership_role AS ENUM ('owner', 'manager', 'editor');
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'club_membership_status') THEN
       CREATE TYPE club_membership_status AS ENUM ('active', 'invited', 'revoked');
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'contact_point_kind') THEN
       CREATE TYPE contact_point_kind AS ENUM ('phone', 'telegram', 'instagram', 'website', 'email');
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'contact_point_purpose') THEN
       CREATE TYPE contact_point_purpose AS ENUM ('public', 'representative', 'booking');
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'contact_point_visibility') THEN
       CREATE TYPE contact_point_visibility AS ENUM ('public', 'hidden');
     END IF;
   END $$`,
  `CREATE TABLE IF NOT EXISTS club_branches (
    profile_id uuid PRIMARY KEY REFERENCES catalog_profiles(id) ON DELETE CASCADE,
    name varchar(160) NOT NULL,
    type varchar(24) NOT NULL DEFAULT 'club',
    brand_name varchar(160) NOT NULL DEFAULT '',
    about text NOT NULL DEFAULT '',
    district varchar(120) NOT NULL DEFAULT '',
    address varchar(240) NOT NULL DEFAULT '',
    address_lat double precision,
    address_lng double precision,
    geocode_status text,
    online_only boolean NOT NULL DEFAULT false,
    sports jsonb NOT NULL DEFAULT '[]'::jsonb,
    audiences jsonb NOT NULL DEFAULT '[]'::jsonb,
    formats jsonb NOT NULL DEFAULT '[]'::jsonb,
    amenities jsonb NOT NULL DEFAULT '[]'::jsonb,
    hours text NOT NULL DEFAULT '',
    price_from integer,
    price_label varchar(160) NOT NULL DEFAULT 'разовое занятие',
    photos jsonb NOT NULL DEFAULT '[]'::jsonb,
    logo_path varchar(300) NOT NULL DEFAULT '',
    created_source varchar(16) NOT NULL DEFAULT 'self',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS club_memberships (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id uuid NOT NULL REFERENCES catalog_profiles(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role club_membership_role NOT NULL DEFAULT 'owner',
    status club_membership_status NOT NULL DEFAULT 'active',
    invited_by_id uuid REFERENCES users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  "CREATE UNIQUE INDEX IF NOT EXISTS club_memberships_profile_user_unique ON club_memberships (profile_id, user_id)",
  "CREATE INDEX IF NOT EXISTS club_memberships_user_status_idx ON club_memberships (user_id, status)",
  "CREATE INDEX IF NOT EXISTS club_memberships_profile_status_idx ON club_memberships (profile_id, status)",
  "ALTER TABLE club_memberships ADD COLUMN IF NOT EXISTS invite_token varchar(64)",
  "CREATE UNIQUE INDEX IF NOT EXISTS club_memberships_invite_token_unique ON club_memberships (invite_token)",
  `CREATE TABLE IF NOT EXISTS contact_points (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id uuid NOT NULL REFERENCES catalog_profiles(id) ON DELETE CASCADE,
    kind contact_point_kind NOT NULL,
    value varchar(320) NOT NULL,
    purpose contact_point_purpose NOT NULL DEFAULT 'public',
    visibility contact_point_visibility NOT NULL DEFAULT 'public',
    verified_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  "CREATE UNIQUE INDEX IF NOT EXISTS contact_points_profile_kind_value_unique ON contact_points (profile_id, kind, value)",
  "ALTER TABLE club_branches ADD COLUMN IF NOT EXISTS places jsonb NOT NULL DEFAULT '[]'::jsonb",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS club_promotion_until date",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS club_legal_form varchar(16) NOT NULL DEFAULT ''",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS club_legal_name varchar(240) NOT NULL DEFAULT ''",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS club_unp varchar(16) NOT NULL DEFAULT ''",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS club_legal_address varchar(240) NOT NULL DEFAULT ''",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS club_requisites text NOT NULL DEFAULT ''",
  "ALTER TABLE club_branches ADD COLUMN IF NOT EXISTS promotion_until date",
  `UPDATE users AS account
   SET club_promotion_until = src.max_until
   FROM (
     SELECT membership.user_id, MAX(branch.promotion_until) AS max_until
     FROM club_memberships AS membership
     INNER JOIN club_branches AS branch ON branch.profile_id = membership.profile_id
     WHERE membership.role = 'owner'
       AND membership.status = 'active'
       AND branch.promotion_until IS NOT NULL
     GROUP BY membership.user_id
   ) AS src
   WHERE account.id = src.user_id
     AND account.club_promotion_until IS NULL`,
  "ALTER TABLE club_branches DROP COLUMN IF EXISTS promotion_until",
  "ALTER TABLE club_branches ADD COLUMN IF NOT EXISTS questions jsonb NOT NULL DEFAULT '[]'::jsonb",
  "ALTER TABLE club_branches ADD COLUMN IF NOT EXISTS groups jsonb NOT NULL DEFAULT '[]'::jsonb",
  `CREATE TABLE IF NOT EXISTS trainer_branch_links (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     trainer_profile_id uuid NOT NULL REFERENCES trainer_profiles(id) ON DELETE CASCADE,
     club_branch_id uuid NOT NULL REFERENCES club_branches(profile_id) ON DELETE CASCADE,
     status varchar(16) NOT NULL DEFAULT 'active',
     source varchar(16) NOT NULL DEFAULT 'branch_added',
     is_primary boolean NOT NULL DEFAULT false,
     sort_order integer NOT NULL DEFAULT 0,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now(),
     CONSTRAINT trainer_branch_links_status_check CHECK (status IN ('pending', 'active', 'inactive', 'archived', 'rejected')),
     CONSTRAINT trainer_branch_links_source_check CHECK (source IN ('trainer_added', 'branch_added', 'admin_added'))
   )`,
  "CREATE UNIQUE INDEX IF NOT EXISTS trainer_branch_links_pair_unique ON trainer_branch_links (trainer_profile_id, club_branch_id)",
  "CREATE INDEX IF NOT EXISTS trainer_branch_links_club_status_idx ON trainer_branch_links (club_branch_id, status)",
  `UPDATE club_branches AS branch
   SET places = jsonb_build_array(jsonb_build_object(
     'city', profile.city,
     'district', branch.district,
     'address', branch.address,
     'lat', branch.address_lat,
     'lng', branch.address_lng,
     'geocodeStatus', branch.geocode_status
   ))
   FROM catalog_profiles AS profile
   WHERE profile.id = branch.profile_id
     AND branch.places = '[]'::jsonb
     AND btrim(branch.address) <> ''`,
  "UPDATE catalog_profiles SET status = 'draft', updated_at = now() WHERE kind = 'club_branch' AND status = 'archived'",
  "UPDATE trainer_profiles SET verified = true, updated_at = now() WHERE created_source = 'branch_created' AND verified = false",
  `CREATE TABLE IF NOT EXISTS club_link_requests (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
     message_id bigint NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
     club_branch_id uuid NOT NULL REFERENCES club_branches(profile_id) ON DELETE CASCADE,
     trainer_profile_id uuid NOT NULL REFERENCES trainer_profiles(id) ON DELETE CASCADE,
     proposer_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     status text NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now(),
     CONSTRAINT club_link_requests_status CHECK (status IN ('open', 'confirmed', 'declined'))
   )`,
  "CREATE UNIQUE INDEX IF NOT EXISTS club_link_requests_message_unique ON club_link_requests (message_id)",
  "CREATE UNIQUE INDEX IF NOT EXISTS club_link_requests_one_open ON club_link_requests (club_branch_id, trainer_profile_id) WHERE status = 'open'",
  "CREATE INDEX IF NOT EXISTS club_link_requests_conversation_idx ON club_link_requests (conversation_id, updated_at DESC)",
  "ALTER TABLE trainer_profiles ADD COLUMN IF NOT EXISTS deleted_at timestamptz",
  "CREATE INDEX IF NOT EXISTS trainer_profiles_deleted_at_idx ON trainer_profiles (deleted_at)",
  `CREATE TABLE IF NOT EXISTS club_account_trainers (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     owner_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     trainer_profile_id uuid NOT NULL REFERENCES trainer_profiles(id) ON DELETE CASCADE,
     status varchar(16) NOT NULL DEFAULT 'pending',
     source varchar(16) NOT NULL DEFAULT 'branch_added',
     created_at timestamptz NOT NULL DEFAULT now(),
     updated_at timestamptz NOT NULL DEFAULT now(),
     CONSTRAINT club_account_trainers_status_check CHECK (status IN ('pending', 'active', 'archived', 'rejected')),
     CONSTRAINT club_account_trainers_source_check CHECK (source IN ('trainer_added', 'branch_added', 'admin_added'))
   )`,
  "CREATE UNIQUE INDEX IF NOT EXISTS club_account_trainers_pair_unique ON club_account_trainers (owner_user_id, trainer_profile_id)",
  "CREATE INDEX IF NOT EXISTS club_account_trainers_owner_status_idx ON club_account_trainers (owner_user_id, status)",
  "CREATE INDEX IF NOT EXISTS club_account_trainers_trainer_status_idx ON club_account_trainers (trainer_profile_id, status)",
  `INSERT INTO club_account_trainers (owner_user_id, trainer_profile_id, status, source)
   SELECT owner.user_id, link.trainer_profile_id,
     CASE
       WHEN bool_or(link.status = 'active') THEN 'active'
       WHEN bool_or(link.status = 'pending') THEN 'pending'
       ELSE 'archived'
     END,
     MIN(link.source)
   FROM trainer_branch_links AS link
   INNER JOIN trainer_profiles AS trainer ON trainer.id = link.trainer_profile_id
   INNER JOIN club_memberships AS owner
     ON owner.profile_id = link.club_branch_id
    AND owner.role = 'owner'
    AND owner.status = 'active'
   WHERE trainer.created_source IS DISTINCT FROM 'branch_created'
   GROUP BY owner.user_id, link.trainer_profile_id
   ON CONFLICT (owner_user_id, trainer_profile_id) DO NOTHING`,
  `INSERT INTO club_account_trainers (owner_user_id, trainer_profile_id, status, source)
   SELECT trainer.owner_user_id, trainer.id, 'active', 'branch_added'
   FROM trainer_profiles AS trainer
   WHERE trainer.created_source = 'branch_created'
     AND trainer.owner_user_id IS NOT NULL
   ON CONFLICT (owner_user_id, trainer_profile_id) DO NOTHING`,
  `UPDATE trainer_branch_links AS link
   SET status = 'archived', updated_at = now()
   FROM trainer_profiles AS trainer
   WHERE trainer.id = link.trainer_profile_id
     AND trainer.created_source IS DISTINCT FROM 'branch_created'
     AND link.status = 'pending'`,
  "ALTER TABLE trainer_branch_links DROP CONSTRAINT IF EXISTS trainer_branch_links_status_check",
  "ALTER TABLE trainer_branch_links ADD CONSTRAINT trainer_branch_links_status_check CHECK (status IN ('pending', 'active', 'inactive', 'archived', 'rejected'))",
  "ALTER TABLE trainer_branch_links ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0",
  "CREATE INDEX IF NOT EXISTS trainer_branch_links_club_sort_idx ON trainer_branch_links (club_branch_id, sort_order)",
  `UPDATE trainer_branch_links AS link
   SET sort_order = ranked.n
   FROM (
     SELECT id, row_number() OVER (PARTITION BY club_branch_id ORDER BY created_at, id) AS n
     FROM trainer_branch_links
   ) AS ranked
   WHERE link.id = ranked.id AND link.sort_order = 0`,
];

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const sql = postgres(url, { max: 1 });
  try {
    await sql.begin(async (tx) => {
      for (const statement of STATEMENTS) await tx.unsafe(statement);
      const [check] = await tx<{ missing: number; roots: number; cards: number; clubs: number }[]>`
        SELECT
          (SELECT count(*)::int FROM trainer_profiles WHERE catalog_profile_id IS NULL) AS missing,
          (SELECT count(*)::int FROM catalog_profiles WHERE kind = 'trainer') AS roots,
          (SELECT count(*)::int FROM trainer_profiles) AS cards,
          (SELECT count(*)::int FROM club_branches) AS clubs
      `;
      if (!check || check.missing !== 0 || check.roots !== check.cards) {
        throw new Error(`Catalog backfill failed: ${JSON.stringify(check)}`);
      }
      console.info(`Club foundation is ready: ${check.roots} trainer roots, ${check.clubs} clubs.`);
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exit(1);
});
