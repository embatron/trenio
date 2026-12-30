import { eq } from "drizzle-orm";

import { hashPassword } from "@/auth/password";
import { closeDb, getDb } from "@/db";
import { userRoles, users } from "@/db/schema";

const EMAIL = "club.preview@trenio.local";
const PASSWORD = "ClubPreview!2026";

async function main() {
  if (process.env.NODE_ENV === "production")
    throw new Error("The preview account must stay local.");
  const db = getDb();
  const [existing] = await db.select().from(users).where(eq(users.email, EMAIL)).limit(1);
  if (existing) {
    await db
      .update(users)
      .set({
        passwordHash: await hashPassword(PASSWORD),
        passwordSetAt: existing.passwordSetAt ?? new Date(),
        status: "active",
        emailVerifiedAt: existing.emailVerifiedAt ?? new Date(),
        firstName: "Проверка Клуба",
        lastName: "",
        updatedAt: new Date(),
      })
      .where(eq(users.id, existing.id));
  } else {
    const [created] = await db
      .insert(users)
      .values({
        email: EMAIL,
        passwordHash: await hashPassword(PASSWORD),
        passwordSetAt: new Date(),
        emailVerifiedAt: new Date(),
        firstName: "Проверка Клуба",
        lastName: "",
        status: "active",
        lastSignupIntent: "client_signup",
      })
      .returning({ id: users.id });
    await db.insert(userRoles).values({ userId: created.id, role: "user" }).onConflictDoNothing();
  }
  console.info(`Local club preview account: ${EMAIL} / ${PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closeDb);
