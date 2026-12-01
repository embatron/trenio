import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";

import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { coverFocusPosition } from "@/lib/blog/document";
import { defaultBlogCover } from "@/lib/blog/featured";
import { formatBlogDate } from "@/lib/blog/format";
import type { BlogThemeCount, TrainerPublicBlog } from "@/lib/blog/service";

export function BlogChrome({ children }: { children: ReactNode }) {
  return (
    <div className="blog-root">
      <SiteHeader />
      {children}
      <SiteFooter />
    </div>
  );
}

function CrumbSep() {
  return <span aria-hidden="true"> / </span>;
}

export function BlogIndexCrumbs() {
  return (
    <nav className="blog-crumbs" aria-label="Хлебные крошки">
      <Link to="/">Главная</Link>
      <CrumbSep />
      <span className="is-current" aria-current="page">
        Блог
      </span>
    </nav>
  );
}

export function BlogCategoryCrumbs({ label }: { label: string }) {
  return (
    <nav className="blog-crumbs" aria-label="Хлебные крошки">
      <Link to="/">Главная</Link>
      <CrumbSep />
      <Link to="/blog">Блог</Link>
      <CrumbSep />
      <span className="is-current" aria-current="page">
        {label}
      </span>
    </nav>
  );
}

const ARTICLE_TAG = /^[a-z0-9-]{1,60}$/;

/** Every tag on an article opens the articles that carry it. */
export function BlogArticleTags({
  tags,
}: {
  tags: Array<{ id: string; slug: string; label: string }>;
}) {
  if (tags.length === 0) return null;
  return (
    <ul className="blog-tag-list">
      {tags.map((tag) => (
        <li key={tag.id}>
          <Link to="/blog" search={ARTICLE_TAG.test(tag.slug) ? { tag: tag.slug } : {}}>
            {tag.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function BlogArticleCrumbs({
  category,
  label,
  title,
}: {
  category: string;
  label: string;
  title: string;
}) {
  return (
    <nav className="blog-crumbs" aria-label="Хлебные крошки">
      <Link to="/">Главная</Link>
      <CrumbSep />
      <Link to="/blog">Блог</Link>
      {category && label ? (
        <>
          <CrumbSep />
          <Link to="/blog/$category" params={{ category }}>
            {label}
          </Link>
        </>
      ) : null}
      <CrumbSep />
      <span className="is-current" aria-current="page">
        {title}
      </span>
    </nav>
  );
}

export function BlogPreviewCrumbs({
  category,
  label,
  title,
}: {
  category: string;
  label: string;
  title: string;
}) {
  return (
    <nav className="blog-crumbs" aria-label="Хлебные крошки">
      <Link to="/">Главная</Link>
      <CrumbSep />
      <Link to="/blog">Блог</Link>
      {category && label ? (
        <>
          <CrumbSep />
          <Link to="/blog/$category" params={{ category }}>
            {label}
          </Link>
        </>
      ) : null}
      <CrumbSep />
      <span className="is-current" aria-current="page">
        {title}
      </span>
    </nav>
  );
}

export function BlogAuthorsCrumbs() {
  return (
    <nav className="blog-crumbs" aria-label="Хлебные крошки">
      <Link to="/">Главная</Link>
      <CrumbSep />
      <Link to="/blog">Блог</Link>
      <CrumbSep />
      <span className="is-current" aria-current="page">
        Авторы
      </span>
    </nav>
  );
}

export function BlogThemeRail({
  themes,
  active,
  total,
  authorNick = "",
}: {
  themes: BlogThemeCount[];
  active: string;
  total: number;
  /** When set, the rail stays on this author and counts only that author's posts. */
  authorNick?: string;
}) {
  return (
    <aside className="blog-themes" aria-label="Темы">
      <h2>Темы</h2>
      <ul>
        <li>
          {authorNick ? (
            <Link
              to="/blog/author/$nick"
              params={{ nick: authorNick }}
              search={{}}
              className={active ? "blog-tag" : "blog-tag is-on"}
            >
              Все
              <span className="blog-themes__count">{total}</span>
            </Link>
          ) : (
            <Link to="/blog" search={{}} className={active ? "blog-tag" : "blog-tag is-on"}>
              Все
              <span className="blog-themes__count">{total}</span>
            </Link>
          )}
        </li>
        {themes.map((theme) =>
          /^[a-z0-9-]{1,60}$/.test(theme.slug) ? (
            <li key={theme.slug}>
              {authorNick ? (
                <Link
                  to="/blog/author/$nick"
                  params={{ nick: authorNick }}
                  search={{ tag: theme.slug }}
                  className={active === theme.slug ? "blog-tag is-on" : "blog-tag"}
                  aria-current={active === theme.slug ? "page" : undefined}
                >
                  {theme.label}
                  <span className="blog-themes__count">{theme.count}</span>
                </Link>
              ) : (
                <Link
                  to="/blog"
                  search={{ tag: theme.slug }}
                  className={active === theme.slug ? "blog-tag is-on" : "blog-tag"}
                  aria-current={active === theme.slug ? "page" : undefined}
                >
                  {theme.label}
                  <span className="blog-themes__count">{theme.count}</span>
                </Link>
              )}
            </li>
          ) : null,
        )}
      </ul>
    </aside>
  );
}

const EYE = "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z";
const COMMENT = "M5 6h14v9H8l-3 3V6z";
const LIKE =
  "M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z";

function BlogCount({
  label,
  path,
  box,
  value,
}: {
  label: string;
  path: string;
  box: string;
  value: number;
}) {
  return (
    <span className="blog-meta__item" aria-label={label}>
      <svg viewBox={box} aria-hidden="true">
        <path d={path} />
      </svg>
      <span>{value}</span>
    </span>
  );
}

function ProfileCover({
  post,
  cover,
}: {
  post: TrainerPublicBlog["posts"][number];
  cover: string;
}) {
  return (
    <img
      className="profile-blog__cover"
      src={cover}
      alt=""
      style={post.coverPath ? { objectPosition: coverFocusPosition(post.coverFocus) } : undefined}
    />
  );
}

export function TrainerBlogTile({ nick, posts }: { nick: string; posts: TrainerPublicBlog["posts"] }) {
  const [shown, setShown] = useState(5);
  if (!/^[a-z0-9][a-z0-9._-]{0,59}$/.test(nick) || posts.length === 0) return null;
  const visible = posts.slice(0, shown);
  const rest = posts.length - visible.length;
  return (
    <section className="profile-block profile-blog" aria-label="Мой блог">
      <h2 className="profile-heading">
        Мой блог{" "}
        (<Link className="profile-blog__all" to="/blog/author/$nick" params={{ nick }}>
          Перейти в блог автора
        </Link>)
      </h2>
      <div className="profile-blog__posts">
        {visible.map((post) => {
          const cover = post.coverPath || defaultBlogCover(post.id);
          const date = formatBlogDate(post.publishedAt);
          const title = post.slug ? (
            post.categorySlug ? (
              <Link
                className="profile-blog__title"
                to="/blog/$category/$slug"
                params={{ category: post.categorySlug, slug: post.slug }}
              >
                {post.title}
              </Link>
            ) : (
              <Link className="profile-blog__title" to="/blog/$category" params={{ category: post.slug }}>
                {post.title}
              </Link>
            )
          ) : (
            <span className="profile-blog__title">{post.title}</span>
          );
          return (
            <article key={post.id} className="profile-blog__row">
              {post.slug && post.categorySlug ? (
                <Link className="profile-blog__cover-link" to="/blog/$category/$slug" params={{ category: post.categorySlug, slug: post.slug }} aria-label={post.title}>
                  <ProfileCover post={post} cover={cover} />
                </Link>
              ) : post.slug ? (
                <Link className="profile-blog__cover-link" to="/blog/$category" params={{ category: post.slug }} aria-label={post.title}>
                  <ProfileCover post={post} cover={cover} />
                </Link>
              ) : (
                <ProfileCover post={post} cover={cover} />
              )}
              <div className="profile-blog__copy">
                {title}
                {date ? <time dateTime={post.publishedAt ?? undefined}>{date}</time> : null}
                <p className="blog-meta">
                  <BlogCount label={`Просмотры: ${post.viewCount}`} path={EYE} box="0 4 24 16" value={post.viewCount} />
                  <BlogCount
                    label={`Комментарии: ${post.commentCount}`}
                    path={COMMENT}
                    box="4 5 16 14"
                    value={post.commentCount}
                  />
                  <BlogCount label={`Лайки: ${post.likeCount}`} path={LIKE} box="1 1 22 22" value={post.likeCount} />
                </p>
              </div>
            </article>
          );
        })}
      </div>
      {rest > 0 ? (
        <button
          type="button"
          className="profile-blog__more"
          onClick={() => setShown((count) => Math.min(count + 5, posts.length))}
        >
          Показать ещё {Math.min(5, rest)} из {rest}
        </button>
      ) : null}
    </section>
  );
}

export function BlogAuthorCrumbs({ label }: { label: string }) {
  return (
    <nav className="blog-crumbs" aria-label="Хлебные крошки">
      <Link to="/">Главная</Link>
      <CrumbSep />
      <Link to="/blog">Блог</Link>
      <CrumbSep />
      <Link to="/blog/author">Авторы</Link>
      <CrumbSep />
      <span className="is-current" aria-current="page">
        {label}
      </span>
    </nav>
  );
}
