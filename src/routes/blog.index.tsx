import { createFileRoute, redirect } from "@tanstack/react-router";

import { BlogIndexCrumbs, BlogThemeRail } from "@/components/blog/blog-public";
import { BlogTileGrid } from "@/components/blog/blog-tiles";
import { listPublicBlogFn } from "@/lib/blog/functions";
import { blogIndexHead } from "@/lib/seo/pages";

const BLOG_TAG = /^[a-z0-9-]{1,60}$/;

export const Route = createFileRoute("/blog/")({
  validateSearch: (search: Record<string, unknown>) => {
    if (!Object.prototype.hasOwnProperty.call(search, "tag")) return {};
    const shown = typeof search.tag === "string" ? search.tag.trim().slice(0, 80) : "";
    const lower = shown.toLowerCase();
    if (BLOG_TAG.test(lower)) return { tag: lower };
    return { tag: shown };
  },
  beforeLoad: ({ search }) => {
    if (search.tag != null && !BLOG_TAG.test(search.tag)) throw redirect({ href: "/blog" });
  },
  loaderDeps: ({ search }) => ({ tag: search.tag ?? "" }),
  loader: async ({ deps }) => {
    const page = await listPublicBlogFn({ data: { tag: deps.tag } });
    return { ...page, tag: deps.tag };
  },
  head: ({ loaderData }) => blogIndexHead(loaderData?.tiles ?? [], Boolean(loaderData?.tag)),
  component: BlogIndexPage,
});

function BlogIndexPage() {
  const { tiles, themes, total } = Route.useLoaderData();
  const tag = Route.useSearch().tag ?? "";
  return (
    <div className="blog-wrap">
      <BlogIndexCrumbs />
      <h1>Блог тренеров</h1>
      <p className="blog-lead">
        Тренеры пишут сами: как поставить движение, с чего начать новичку и что оставить после
        чужого ролика.
      </p>
      <div className="layout-with-sidebar blog-with-themes">
        <BlogTileGrid tiles={tiles} />
        <BlogThemeRail themes={themes} active={tag} total={total} />
      </div>
    </div>
  );
}
