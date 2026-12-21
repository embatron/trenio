import { pgTable, uuid, varchar } from "drizzle-orm/pg-core";

import { catalogProfiles } from "./catalog-profiles";

/** An old club nick. The public path redirects to the current catalog slug. */
export const clubSlugAliases = pgTable("club_slug_aliases", {
  slug: varchar("slug", { length: 80 }).primaryKey(),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => catalogProfiles.id, { onDelete: "cascade" }),
});
