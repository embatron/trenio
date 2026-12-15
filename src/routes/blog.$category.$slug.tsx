import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { BlogBody, BlogViewPing } from "@/components/blog/blog-body";
import { ShimmerPhoto } from "@/components/shimmer-photo";
import { BlogArticleCrumbs, BlogArticleTags } from "@/components/blog/blog-public";
import { StoryRibbon } from "@/components/blog/story-ribbon";
import { BlogLive, BlogStats, BlogTalk } from "@/components/blog/blog-talk";
import { ProfileDirectButton } from "@/components/messages/card-direct-link";
import { UserAvatar } from "@/components/user-avatar";
import { defaultBlogCover } from "@/lib/blog/featured";
import { formatBlogDate } from "@/lib/blog/format";
import { getBlogArticleFn } from "@/lib/blog/functions";
import { listHomeBlogFn, type HomeBlogCard } from "@/lib/blog/home";
import {
  blogPlainText,
  clipBlogText,
  coverFocusPosition,
  publicBlogDocument,
} from "@/lib/blog/document";
import type { BlogArticle } from "@/lib/blog/service";
import { blogArticleHead } from "@/lib/seo/pages";

export const Route = createFileRoute("/blog/$category/$slug")({
  validateSearch: (search: Record<string, unknown>): { review?: true } => {
    if (search.review === "1" || search.review === 1) return { review: true };
    return {};
  },
  loaderDeps: ({ search }) => ({ review: search.review === true }),
  loader: async ({ params, deps }) => {
    if (!/^[a-z0-9-]{1,40}$/.test(params.category) || !/^[a-z0-9-]{1,60}$/.test(params.slug)) {
      throw notFound();
    }
    const article = await getBlogArticleFn({
      data: { category: params.category, slug: params.slug, review: deps.review },
    });
    if (!article) throw notFound();
    const posts = await listHomeBlogFn({ data: { exceptId: article.id } });
    return { article, review: deps.review === true, posts };
  },
  head: ({ loaderData }) => {
    const article = loaderData?.article;
    if (!article) return blogArticleHead(null);
    const description =
      article.dek.trim() || clipBlogText(blogPlainText(article.document).replace(/\s+/g, " "), 180);
    return blogArticleHead({
      title: article.title,
      description: description || article.title,
      path:
        article.path ||
        (article.categorySlug
          ? `/blog/${article.categorySlug}/${article.slug}`
          : `/blog/${article.slug}`),
      categorySlug: article.categorySlug,
      categoryLabel: article.categoryLabel,
      publishedAt: article.publishedAt,
      authorNick: article.authorNick,
      authorPath: article.authorPath,
      trainerSlug: article.trainerSlug,
      coverPath: article.coverPath || defaultBlogCover(article.id),
      index: article.status === "published" && !loaderData.review,
    });
  },
  component: BlogArticlePage,
});

function authorName(article: BlogArticle) {
  const person = [article.authorFace.firstName, article.authorFace.lastName]
    .filter(Boolean)
    .join(" ");
  return person || article.authorNick;
}

function AuthorLink({
  article,
  className,
  label,
  children,
}: {
  article: BlogArticle;
  className?: string;
  label?: string;
  children: ReactNode;
}) {
  if (article.clubSlug) {
    return (
      <Link
        className={className}
        to="/clubs/$slug"
        params={{ slug: article.clubSlug }}
        aria-label={label}
      >
        {children}
      </Link>
    );
  }
  if (article.trainerSlug) {
    return (
      <Link
        className={className}
        to="/trainers/$slug"
        params={{ slug: article.trainerSlug }}
        search={{ src: "blog" }}
        aria-label={label}
      >
        {children}
      </Link>
    );
  }
  if (article.authorKey) {
    return (
      <Link
        className={className}
        to="/blog/author/$nick"
        params={{ nick: article.authorKey }}
        aria-label={label}
      >
        {children}
      </Link>
    );
  }
  return <span className={className}>{children}</span>;
}

export function BlogArticleScreen({
  article,
  posts,
}: {
  article: BlogArticle;
  posts: HomeBlogCard[];
}) {
  const name = authorName(article);
  const nick = article.authorFace.nick;
  const showNick = Boolean(nick) && nick.toLowerCase() !== name.replace(/^@/, "").toLowerCase();
  return (
    <BlogLive article={article}>
      <article className="blog-prose">
        <BlogArticleCrumbs
          category={article.categorySlug}
          label={article.categoryLabel}
          title={article.title}
        />
        {article.status === "published" ? (
          <BlogViewPing id={article.id} skip={article.viewerOwner || article.viewerStaff} />
        ) : null}
        {article.status === "hidden" ? (
          <p className="blog-hidden">Статья скрыта и не видна посетителям.</p>
        ) : null}
        {article.status === "pending" ? (
          <p className="blog-hidden">Заявка на модерации. На сайте статьи ещё нет.</p>
        ) : null}
        {article.status === "rejected" ? (
          <p className="blog-hidden">Статья не прошла модерацию. На сайте её нет.</p>
        ) : null}
        {article.reviewing ? (
          <p className="blog-hidden">Это изменения. На сайте пока прежняя статья.</p>
        ) : null}
        <ShimmerPhoto
          className="blog-cover"
          src={article.coverPath || defaultBlogCover(article.id)}
          alt=""
          style={
            article.coverPath
              ? { objectPosition: coverFocusPosition(article.coverFocus) }
              : undefined
          }
        />
        <div className="blog-title">
          <h1>{article.title}</h1>
          {article.viewerOwner ? (
            <Link
              className="blog-edit"
              to="/me/blog/$postId"
              params={{ postId: article.id }}
              aria-label="Редактировать свою статью"
              title="Редактировать свою статью"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 20h8M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z" />
              </svg>
            </Link>
          ) : null}
        </div>
        <p className="blog-byline">
          <AuthorLink article={article} className="blog-byline__face" label={name}>
            <UserAvatar name={name} src={article.authorFace.avatarPath} size={28} />
          </AuthorLink>
          <AuthorLink article={article}>{name}</AuthorLink>
          <time dateTime={article.publishedAt ?? undefined}>
            {formatBlogDate(article.publishedAt)}
          </time>
          <BlogStats viewCount={article.viewCount} path={article.path} />
        </p>
        <BlogArticleTags tags={article.tags} />
        {article.dek ? <p className="blog-dek">{article.dek}</p> : null}
        <BlogBody
          document={publicBlogDocument(article.document, article.dek)}
          mentions={article.mentions}
        />
        <aside className="blog-author">
          <AuthorLink article={article} className="blog-author__face" label={name}>
            <UserAvatar name={name} src={article.authorFace.avatarPath} size={64} />
          </AuthorLink>
          <div className="blog-author__copy">
            <AuthorLink article={article} className="blog-author__name">
              {name}
            </AuthorLink>
            {showNick ? <p className="blog-author__nick">@{nick}</p> : null}
            {article.authorFace.about ? (
              <>
                <p className="blog-author__label">Обо мне</p>
                <p className="blog-author__about">{article.authorFace.about}</p>
              </>
            ) : null}
          </div>
        </aside>
        {article.clubSlug ? (
          <ProfileDirectButton slug={article.clubSlug} track="club" locked={!article.authorTrusted} />
        ) : article.trainerSlug ? (
          <ProfileDirectButton slug={article.trainerSlug} locked={!article.authorTrusted} />
        ) : null}
        <BlogTalk article={article} />
        <StoryRibbon posts={posts} exceptId={article.id} framed />
      </article>
    </BlogLive>
  );
}

function BlogArticlePage() {
  const { article, posts } = Route.useLoaderData();
  return <BlogArticleScreen article={article} posts={posts} />;
}
