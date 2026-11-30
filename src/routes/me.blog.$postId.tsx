import { createFileRoute, Link, notFound } from "@tanstack/react-router";

import { BlogEditor } from "@/components/blog/blog-editor";
import { getOwnBlogPostFn, listBlogMentionNicksFn, listBlogTagCatalogFn } from "@/lib/blog/functions";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/me/blog/$postId")({
  staleTime: 0,
  loader: {
    staleReloadMode: "blocking",
    handler: async ({ params }) => {
      const [post, nicks, catalog] = await Promise.all([
        getOwnBlogPostFn({ data: { id: params.postId } }),
        listBlogMentionNicksFn(),
        listBlogTagCatalogFn(),
      ]);
      if (!post) throw notFound();
      return { post, nicks, catalog };
    },
  },
  head: () => ({ meta: [{ title: "Статья · Я ищу тренера на trenio.by" }, NOINDEX_FOLLOW] }),
  component: EditBlogPostPage,
});

function EditBlogPostPage() {
  const { post, nicks, catalog } = Route.useLoaderData();
  return (
    <section className="cabinet-card">
      <div className="cabinet-page-status">
        <h2>Статья</h2>
        <Link className="cabinet-form__ghost" to="/me/blog">
          К списку
        </Link>
      </div>
      <div className="blog-cabinet">
        <BlogEditor key={post.updatedAt} post={post} nicks={nicks} catalog={catalog} />
      </div>
    </section>
  );
}
