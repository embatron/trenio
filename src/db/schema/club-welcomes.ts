import { pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

/** One row per `/join/club` submission. Staff read it from the site mailbox. */
export const clubWelcomes = pgTable("club_welcomes", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 120 }).notNull(),
  instagram: varchar("instagram", { length: 30 }),
  telegram: varchar("telegram", { length: 32 }),
  phone: varchar("phone", { length: 20 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  staffStatus: varchar("staff_status", { length: 16 }).notNull().default("new"),
});
