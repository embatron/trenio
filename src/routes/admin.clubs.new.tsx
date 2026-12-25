import { createFileRoute } from "@tanstack/react-router";

import { emptyClubDraft } from "@/lib/clubs/model";
import { ClubEditor } from "@/routes/me.clubs.$slug";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/admin/clubs/new")({
  head: () => ({
    meta: [{ title: "Новый клуб · кабинет администратора · trenio.by" }, NOINDEX_FOLLOW],
  }),
  component: NewAdminClubPage,
});

function NewAdminClubPage() {
  return <ClubEditor club={emptyClubDraft()} trainers={[]} />;
}
