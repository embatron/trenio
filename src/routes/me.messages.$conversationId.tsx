import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/me/messages/$conversationId")({
  validateSearch: (search: Record<string, unknown>) => {
    const about = typeof search.about === "string" ? search.about.trim().slice(0, 30) : "";
    return about ? { about } : {};
  },
  head: () => ({
    meta: [
      { title: "Переписка · Я ищу тренера на trenio.by" },
      { name: "robots", content: "noindex,follow" },
    ],
  }),
  component: () => null,
});
