import { createServerFn } from "@tanstack/react-start";

import { requireAuthMiddleware } from "@/auth/middleware";
import { assertStaff } from "@/lib/admin/access";
import { listClubFinanceAccounts } from "@/lib/clubs/finance.server";

/** Every club account's paid date. The books page is the account, not one club. */
export const getAdminFinanceFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    assertStaff(context.user.roles);
    return { accounts: await listClubFinanceAccounts() };
  });
