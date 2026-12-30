import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireAuthMiddleware } from "@/auth/middleware";
import { AuthError } from "@/lib/auth/errors";
import { hasAnyRole } from "@/lib/auth/roles";
import { logCaught, writeLog } from "@/lib/log/logger";
import { clubAccountLegalKeys } from "./account-legal";
import { readClubAccountLegal, writeClubAccountLegal } from "./account-legal.server";
import { accountIsClubAdminOnly } from "./access.server";

const legalSchema = z.object({
  form: z.string().max(16).optional(),
  name: z.string().max(240).optional(),
  unp: z.string().max(32).optional(),
  address: z.string().max(240).optional(),
  requisites: z.string().max(1000).optional(),
});

function assertClubAccount(roles: Parameters<typeof hasAnyRole>[0]) {
  if (!hasAnyRole(roles, ["club"])) {
    throw new AuthError("Юридические поля есть у аккаунта клуба.", "FORBIDDEN");
  }
}

/** Club settings load the legal fields of this account. Other roles get none. */
export const getOwnClubLegalFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    if (!hasAnyRole(context.user.roles, ["club"])) return null;
    if (await accountIsClubAdminOnly(context.user.id)) return null;
    try {
      return await readClubAccountLegal(context.user.id);
    } catch (error) {
      logCaught("account", "account.club_legal", error, {
        subject: context.user.email,
        actorUserId: context.user.id,
      });
      throw error;
    }
  });

export const saveOwnClubLegalFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(legalSchema)
  .handler(async ({ data, context }) => {
    try {
      assertClubAccount(context.user.roles);
      if (await accountIsClubAdminOnly(context.user.id)) {
        throw new AuthError("Юридические поля правит владелец аккаунта.", "FORBIDDEN");
      }
      const saved = await writeClubAccountLegal(context.user.id, data);
      void writeLog({
        level: "info",
        domain: "account",
        action: "account.club_legal",
        outcome: "success",
        message: "Юридические поля аккаунта клуба сохранены.",
        subject: context.user.email,
        actorUserId: context.user.id,
        context: { fields: clubAccountLegalKeys(saved) },
      });
      return saved;
    } catch (error) {
      logCaught("account", "account.club_legal", error, {
        subject: context.user.email,
        actorUserId: context.user.id,
      });
      throw error;
    }
  });
