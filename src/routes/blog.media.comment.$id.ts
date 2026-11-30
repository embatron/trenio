import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/blog/media/comment/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const preview = new URL(request.url).searchParams.get("preview") === "1";
        const { sendCommentImage } = await import("@/lib/blog/comment-file");
        return sendCommentImage(params.id, preview);
      },
    },
  },
});
