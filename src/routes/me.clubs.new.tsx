import { createFileRoute, redirect } from "@tanstack/react-router";

import { hasAnyRole } from "@/lib/auth/roles";
import { clubAccountScopeFn } from "@/lib/clubs/admins";
import { emptyClubDraft } from "@/lib/clubs/model";
import { ClubEditor } from "@/routes/me.clubs.$slug";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/me/clubs/new")({
  beforeLoad: ({ context }) => {
    if (!context.user || !hasAnyRole(context.user.roles, ["club"])) {
      throw redirect({ to: "/me/clubs" });
    }
  },
  loader: async () => {
    const scope = await clubAccountScopeFn();
    if (scope.adminOnly) throw redirect({ to: "/me/clubs" });
    return scope;
  },
  head: () => ({
    meta: [{ title: "Новый клуб · личный кабинет · trenio.by" }, NOINDEX_FOLLOW],
  }),
  component: NewOwnClubPage,
});

function NewOwnClubPage() {
  const scope = Route.useLoaderData();
  return (
    <ClubEditor
      club={{
        ...emptyClubDraft(),
        accountEmail: scope.accountEmail,
        accountPhone: scope.accountPhone,
      }}
      trainers={[]}
    />
  );
}
