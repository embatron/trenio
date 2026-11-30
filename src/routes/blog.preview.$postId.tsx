import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { BlogBody } from "@/components/blog/blog-body";
import { BlogPreviewCrumbs } from "@/components/blog/blog-public";
import { UserAvatar } from "@/components/user-avatar";
import { loginReturn } from "@/lib/auth/return-path";
import { coverFocusPosition, publicBlogDocument } from "@/lib/blog/document";
import { defaultBlogCover } from "@/lib/blog/featured";
import { formatBlogDate } from "@/lib/blog/format";
import { getOwnBlogPreviewFn } from "@/lib/blog/functions";
import type { BlogPreview } from "@/lib/blog/service";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

export const Route = createFileRoute("/blog/preview/$postId")({
  staleTime: 0,
  loader: {
    staleReloadMode: "blocking",
    handler: async ({ params }) => {
      const article = await getOwnBlogPreviewFn({ data: { id: params.postId } });
      if (!article) throw notFound();
      return { article };
    },
  },
  beforeLoad: ({ context, location, params }) => {
    if (!/^[0-9a-f-]{36}$/i.test(params.postId)) throw notFound();
    if (!context.user) {
      const next = loginReturn(location.pathname, location.searchStr, "/me/blog");
      throw redirect({ to: "/auth/login", search: { redirect: next } });
    }
  },
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData?.article
          ? `${loaderData.article.title} · предпросмотр · Я ищу тренера на trenio.by`
          : "Предпросмотр · Я ищу тренера на trenio.by",
      },
      NOINDEX_FOLLOW,
    ],
  }),
  component: BlogPreviewPage,
});

function authorName(article: BlogPreview) {
  const person = [article.authorFace.firstName, article.authorFace.lastName]
    .filter(Boolean)
    .join(" ");
  return person || article.authorFace.nick;
}

function AuthorLink({
  article,
  className,
  label,
  children,
}: {
  article: BlogPreview;
  className?: string;
  label?: string;
  children: ReactNode;
}) {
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
  if (article.authorFace.nick) {
    return (
      <Link
        className={className}
        to="/blog/author/$nick"
        params={{ nick: article.authorFace.nick }}
        aria-label={label}
      >
        {children}
      </Link>
    );
  }
  return <span className={className}>{children}</span>;
}

function BlogPreviewPage() {
  const { article } = Route.useLoaderData();
  const name = authorName(article);
  const nick = article.authorFace.nick;
  const showNick = Boolean(nick) && nick.toLowerCase() !== name.replace(/^@/, "").toLowerCase();
  const date = formatBlogDate(article.publishedAt);
  return (
    <article className="blog-prose">
      <BlogPreviewCrumbs
        category={article.categorySlug}
        label={article.categoryLabel}
        title={article.title}
      />
      <p className="blog-hidden">{article.note}</p>
      <img
        className="blog-cover"
        src={article.coverPath || defaultBlogCover(article.id)}
        alt=""
        style={
          article.coverPath ? { objectPosition: coverFocusPosition(article.coverFocus) } : undefined
        }
      />
      <div className="blog-title">
        <h1>{article.title}</h1>
        <Link
          className="blog-edit"
          to="/me/blog/$postId"
          params={{ postId: article.id }}
          aria-label="Вернуться к редактированию"
          title="Вернуться к редактированию"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 20h8M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z" />
          </svg>
        </Link>
      </div>
      <p className="blog-byline">
        <AuthorLink article={article} className="blog-byline__face" label={name}>
          <UserAvatar name={name} src={article.authorFace.avatarPath} size={28} />
        </AuthorLink>
        {date ? <time dateTime={article.publishedAt ?? undefined}>{date}</time> : null}
        <AuthorLink article={article}>{name}</AuthorLink>
      </p>
      {article.tags.length > 0 ? (
        <ul className="blog-tag-list">
          {article.tags.map((tag) => (
            <li key={tag.id}>
              {tag.kind === "category" || tag.kind === "sport" ? (
                <Link to="/blog/$category" params={{ category: tag.slug }}>
                  {tag.label}
                </Link>
              ) : (
                <Link
                  to="/blog"
                  search={/^[a-z0-9-]{1,60}$/.test(tag.slug) ? { tag: tag.slug } : {}}
                >
                  {tag.label}
                </Link>
              )}
            </li>
          ))}
        </ul>
      ) : null}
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
      <div className="blog-preview-back">
        <Link to="/me/blog/$postId" params={{ postId: article.id }}>
          Вернуться к редактированию
        </Link>
      </div>
    </article>
  );
}
