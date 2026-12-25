import { createFileRoute, redirect } from "@tanstack/react-router";

import { hasAnyRole } from "@/lib/auth/roles";
import { emptyClubDraft } from "@/lib/clubs/model";
import { ClubEditor } from "@/routes/me.clubs.$slug";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/me/clubs/new")({
  beforeLoad: ({ context }) => {
    if (!context.user || !hasAnyRole(context.user.roles, ["club"])) {
      throw redirect({ to: "/me/clubs" });
    }
  },
  head: () => ({
    meta: [{ title: "Новый клуб · личный кабинет · trenio.by" }, NOINDEX_FOLLOW],
  }),
  component: NewOwnClubPage,
});

function NewOwnClubPage() {
  return <ClubEditor club={emptyClubDraft()} trainers={[]} />;
}
