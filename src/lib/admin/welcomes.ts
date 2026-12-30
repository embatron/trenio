import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireAuthMiddleware } from "@/auth/middleware";
import { assertStaff } from "@/lib/admin/access";
import { decideAdminWelcome, listAdminWelcomes } from "@/lib/admin/welcomes.server";
import type { WelcomeStaffStatus, WelcomeTrainerStatus } from "@/lib/admin/welcome-open";

export type { WelcomeStaffStatus, WelcomeTrainerStatus };
export { welcomeIsOpen } from "@/lib/admin/welcome-open";

export type AdminWelcome = {
  id: string;
  channel: "instagram" | "other";
  instagram: string;
  telegram: string;
  phone: string;
  createdAt: string;
  linkOpen: boolean;
  staffStatus: WelcomeStaffStatus;
  trainer: {
    slug: string;
    name: string;
    status: WelcomeTrainerStatus;
  } | null;
};

export const getAdminWelcomesFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }): Promise<AdminWelcome[]> => {
    assertStaff(context.user.roles);
    return listAdminWelcomes();
  });

const decisionSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["done", "rejected"]),
});

export const setAdminWelcomeStatusFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(decisionSchema)
  .handler(async ({ data, context }) => {
    assertStaff(context.user.roles);
    return decideAdminWelcome({
      id: data.id,
      status: data.status,
      actorUserId: context.user.id,
    });
  });
