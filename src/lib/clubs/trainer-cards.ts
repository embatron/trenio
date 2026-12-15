import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { optionalAuthMiddleware } from "@/auth/middleware";
import type { CatalogTrainerCardData } from "@/components/catalog-trainer-card";

const slugSchema = z
  .string()
  .trim()
  .regex(/^[a-z0-9-]{1,80}$/);

/** The club's published trainers as the same cards the catalog uses. */
export const listClubCatalogTrainersFn = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(z.object({ slug: slugSchema }))
  .handler(async ({ data, context }): Promise<CatalogTrainerCardData[]> => {
    const { listClubCatalogTrainers } = await import("./trainer-cards.server");
    return listClubCatalogTrainers(data.slug, context.user);
  });
