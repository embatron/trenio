import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireAuthMiddleware } from "@/auth/middleware";
import type { TrainerCabinetPulse } from "@/lib/catalog/trainer-views";
import { CLUB_PATH_SLUG } from "./model";

const clubSlugSchema = z.string().trim().regex(CLUB_PATH_SLUG);

export const CLUB_CONTACT_KINDS = ["phone", "instagram", "telegram", "website", "email", "message"] as const;
export type ClubContactKind = (typeof CLUB_CONTACT_KINDS)[number];

export const recordClubProfileViewFn = createServerFn({ method: "POST" })
  .validator(z.object({
    slug: clubSlugSchema,
    referrer: z.string().max(500).optional(),
    src: z.string().max(16).optional(),
  }))
  .handler(async ({ data }) => {
    const { recordClubProfileView } = await import("./pulse.server");
    return recordClubProfileView(data);
  });

export const recordClubCardImpressionsFn = createServerFn({ method: "POST" })
  .validator(z.object({ slugs: z.array(clubSlugSchema).max(40) }))
  .handler(async ({ data }) => {
    const { recordClubCardImpressions } = await import("./pulse.server");
    return recordClubCardImpressions(data.slugs);
  });

export const recordClubContactClickFn = createServerFn({ method: "POST" })
  .validator(z.object({ slug: clubSlugSchema, kind: z.enum(CLUB_CONTACT_KINDS) }))
  .handler(async ({ data }) => {
    const { recordClubContactClick } = await import("./pulse.server");
    return recordClubContactClick(data);
  });

export const listClubLikeMarksFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    const { listClubLikeSlugs } = await import("./pulse.server");
    return listClubLikeSlugs(context.user);
  });

export const toggleClubLikeFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: clubSlugSchema }))
  .handler(async ({ data, context }) => {
    const { toggleClubLike } = await import("./pulse.server");
    return toggleClubLike(context.user, data.slug);
  });

export const listOwnClubMenuCountsFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    const { loadClubMenuCounts } = await import("./pulse.server");
    return loadClubMenuCounts(context.user.id);
  });

export const getClubPulseFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ slug: clubSlugSchema }))
  .handler(async ({ data, context }): Promise<TrainerCabinetPulse> => {
    const { readClubPulse } = await import("./pulse.server");
    return readClubPulse(context.user, data.slug);
  });
