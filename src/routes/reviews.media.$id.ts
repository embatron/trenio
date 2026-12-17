import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/reviews/media/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const preview = new URL(request.url).searchParams.get("preview") === "1";
        const { sendReviewImage } = await import("@/lib/reviews/file");
        return sendReviewImage(params.id, preview);
      },
    },
  },
});
