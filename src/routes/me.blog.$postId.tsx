import { createFileRoute, Link, notFound } from "@tanstack/react-router";

import { BlogEditor } from "@/components/blog/blog-editor";
import { getOwnBlogPostFn, listBlogMentionsFn, listBlogTagCatalogFn } from "@/lib/blog/functions";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/me/blog/$postId")({
  staleTime: 0,
  loader: {
    staleReloadMode: "blocking",
    handler: async ({ params }) => {
      const [post, people, catalog] = await Promise.all([
        getOwnBlogPostFn({ data: { id: params.postId } }),
        listBlogMentionsFn(),
        listBlogTagCatalogFn(),
      ]);
      if (!post) throw notFound();
      return { post, people, catalog };
    },
  },
  head: () => ({ meta: [{ title: "Статья · Я ищу тренера на trenio.by" }, NOINDEX_FOLLOW] }),
  component: EditBlogPostPage,
});

function EditBlogPostPage() {
  const { post, people, catalog } = Route.useLoaderData();
  return (
    <section className="cabinet-card">
      <div className="cabinet-page-status">
        <h2>Статья</h2>
        <Link className="cabinet-form__ghost" to="/me/blog">
          К списку
        </Link>
      </div>
      <div className="blog-cabinet">
        <BlogEditor key={post.updatedAt} post={post} people={people} catalog={catalog} />
      </div>
    </section>
  );
}
