import { createFileRoute, notFound } from "@tanstack/react-router";

import { BlogCategoryCrumbs, BlogThemeRail } from "@/components/blog/blog-public";
import { BlogTileGrid } from "@/components/blog/blog-tiles";
import { defaultBlogCover } from "@/lib/blog/featured";
import { getBlogArticleFn, listBlogThemesFn, listCategoryBlogFn } from "@/lib/blog/functions";
import { listHomeBlogFn } from "@/lib/blog/home";
import { blogPlainText, blogSportLabel, clipBlogText } from "@/lib/blog/document";
import { blogArticleHead, blogCategoryHead } from "@/lib/seo/pages";
import { BlogArticleScreen } from "@/routes/blog.$category.$slug";

export const Route = createFileRoute("/blog/$category/")({
  validateSearch: (search: Record<string, unknown>): { review?: true } => {
    if (search.review === "1" || search.review === 1) return { review: true };
    return {};
  },
  loaderDeps: ({ search }) => ({ review: search.review === true }),
  loader: async ({ params, deps }) => {
    if (!/^[a-z0-9-]{1,60}$/.test(params.category)) throw notFound();
    const label = blogSportLabel(params.category);
    if (label) {
      const [tiles, themes] = await Promise.all([
        listCategoryBlogFn({ data: { category: params.category } }),
        listBlogThemesFn(),
      ]);
      if (!tiles) throw notFound();
      return { kind: "section" as const, label, tiles, themes };
    }
    const article = await getBlogArticleFn({
      data: { category: "", slug: params.category, review: deps.review },
    });
    if (!article) throw notFound();
    const posts = await listHomeBlogFn({ data: { exceptId: article.id } });
    return { kind: "article" as const, article, review: deps.review === true, posts };
  },
  head: ({ params, loaderData }) => {
    if (loaderData?.kind === "article") {
      const article = loaderData.article;
      const description =
        article.dek.trim() || clipBlogText(blogPlainText(article.document).replace(/\s+/g, " "), 180);
      return blogArticleHead({
        title: article.title,
        description: description || article.title,
        path:
          article.path ||
          (article.categorySlug ? `/blog/${article.categorySlug}/${article.slug}` : `/blog/${article.slug}`),
        categorySlug: article.categorySlug,
        categoryLabel: article.categoryLabel,
        publishedAt: article.publishedAt,
        authorNick: article.authorNick,
        authorPath: article.authorPath,
        trainerSlug: article.trainerSlug,
        coverPath: article.coverPath || defaultBlogCover(article.id),
        index: article.status === "published" && !loaderData.review,
      });
    }
    return blogCategoryHead({
      slug: params.category,
      label: loaderData?.kind === "section" ? loaderData.label : params.category,
      posts: (loaderData?.kind === "section" ? loaderData.tiles : []).map((tile) => ({
        title: tile.title,
        path: tile.path,
      })),
    });
  },
  component: BlogCategoryPage,
});

function BlogCategoryPage() {
  const data = Route.useLoaderData();
  if (data.kind === "article") return <BlogArticleScreen article={data.article} posts={data.posts} />;
  return (
    <div className="blog-wrap">
      <BlogCategoryCrumbs label={data.label} />
      <h1>Блог: {data.label}</h1>
      <p className="blog-lead">Статьи тренеров по направлению «{data.label}».</p>
      <div className="layout-with-sidebar blog-with-themes">
        <BlogTileGrid tiles={data.tiles} />
        <BlogThemeRail themes={data.themes.themes} active="" total={data.themes.total} />
      </div>
    </div>
  );
}
