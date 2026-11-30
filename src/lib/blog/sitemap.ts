import { defaultBlogCover } from "@/lib/blog/featured";
import { logCaught } from "@/lib/log/logger";
import { listBlogAuthorPaths, listBlogSitemapEntries } from "@/lib/blog/service";
import { publicAssetUrl, sitemapDay, type SitemapTrainer } from "@/lib/seo/sitemap";

/** Published articles, their rubrics, and `/blog`. An empty blog stays out. */
export async function blogSitemapEntries(): Promise<SitemapTrainer[]> {
  try {
    const rows = await listBlogSitemapEntries();
    if (rows.length === 0) return [];
    const categories = [...new Set(rows.map((row) => row.categoryPath))];
    const authors = await listBlogAuthorPaths();
    return [
      { path: "/blog" },
      ...categories.map((path) => ({ path })),
      ...authors.map((path) => ({ path })),
      ...rows.map((row) => ({
        path: row.path,
        lastmod: sitemapDay(row.updatedAt) ?? undefined,
        image: publicAssetUrl(row.coverPath || defaultBlogCover(row.path)) ?? undefined,
        imageTitle: row.title || undefined,
      })),
    ];
  } catch (error) {
    logCaught("catalog", "blog.sitemap", error);
    return [];
  }
}
