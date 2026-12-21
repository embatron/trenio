import { createFileRoute } from "@tanstack/react-router";

import { ClubAccountTrainerCreatePage } from "@/components/club-trainer-pages";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/me/trainers/new")({
  head: () => ({ meta: [{ title: "Новый тренер · личный кабинет · trenio.by" }, NOINDEX_FOLLOW] }),
  component: ClubAccountTrainerCreatePage,
});
