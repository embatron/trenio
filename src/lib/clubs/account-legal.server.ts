import { eq, sql } from "drizzle-orm";

import { getDb } from "@/db";
import { users } from "@/db/schema";
import { AuthError } from "@/lib/auth/errors";
import {
  emptyClubAccountLegal,
  isClubLegalForm,
  parseClubAccountLegal,
  type ClubAccountLegal,
} from "./account-legal";

let accountLegalReady = false;

/** Legal identity lives on the club owner account. One set covers every club of that account. */
export async function ensureClubAccountLegal() {
  const db = getDb();
  if (accountLegalReady) {
    await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS club_requisites text NOT NULL DEFAULT ''`);
    return;
  }
  await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS club_legal_form varchar(16) NOT NULL DEFAULT ''`);
  await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS club_legal_name varchar(240) NOT NULL DEFAULT ''`);
  await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS club_unp varchar(16) NOT NULL DEFAULT ''`);
  await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS club_legal_address varchar(240) NOT NULL DEFAULT ''`);
  await db.execute(sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS club_requisites text NOT NULL DEFAULT ''`);
  accountLegalReady = true;
}

export async function readClubAccountLegal(userId: string): Promise<ClubAccountLegal> {
  await ensureClubAccountLegal();
  const [row] = await getDb()
    .select({
      form: users.clubLegalForm,
      name: users.clubLegalName,
      unp: users.clubUnp,
      address: users.clubLegalAddress,
      requisites: users.clubRequisites,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!row) return emptyClubAccountLegal();
  return {
    form: isClubLegalForm(row.form) ? row.form : "",
    name: row.name,
    unp: row.unp,
    address: row.address,
    requisites: row.requisites,
  };
}

export async function writeClubAccountLegal(
  userId: string,
  input: {
    form?: string | null;
    name?: string | null;
    unp?: string | null;
    address?: string | null;
    requisites?: string | null;
  },
): Promise<ClubAccountLegal> {
  await ensureClubAccountLegal();
  let next: ClubAccountLegal;
  try {
    next = parseClubAccountLegal(input);
  } catch (error) {
    throw new AuthError(error instanceof Error ? error.message : "Проверьте юридические поля.", "VALIDATION");
  }
  await getDb()
    .update(users)
    .set({
      clubLegalForm: next.form,
      clubLegalName: next.name,
      clubUnp: next.unp,
      clubLegalAddress: next.address,
      clubRequisites: next.requisites,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
  return next;
}
