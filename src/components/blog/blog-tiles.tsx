import { Link } from "@tanstack/react-router";

import { ShimmerPhoto } from "@/components/shimmer-photo";
import { UserAvatar } from "@/components/user-avatar";
import { coverFocusPosition } from "@/lib/blog/document";
import { defaultBlogCover } from "@/lib/blog/featured";
import { formatBlogDate } from "@/lib/blog/format";
import type { BlogTile } from "@/lib/blog/service";
import { countRu } from "@/lib/ru-plural";

const COMMENT_ICON = "M5 6h14v9H8l-3 3V6z";

function coverOf(tile: BlogTile) {
  return tile.coverPath || defaultBlogCover(tile.id);
}

function Mark({
  label,
  path,
  value,
  box,
}: {
  label: string;
  path: string;
  value: number;
  box: string;
}) {
  return (
    <span className="blog-counts__item" aria-label={label}>
      <svg viewBox={box} aria-hidden="true">
        <path d={path} />
      </svg>
      <span>{value}</span>
    </span>
  );
}

function AuthorLink({ tile }: { tile: BlogTile }) {
  const face = <UserAvatar name={tile.authorNick} src={tile.trainerPhoto || tile.authorAvatar} size={28} />;
  if (!tile.authorKey) {
    return (
      <span className="blog-tile__author">
        {face}
        <span>{tile.authorNick}</span>
      </span>
    );
  }
  return (
    <Link
      className="blog-tile__author"
      to="/blog/author/$nick"
      params={{ nick: tile.authorKey }}
      onClick={(event) => event.stopPropagation()}
    >
      {face}
      <span>{tile.authorNick}</span>
    </Link>
  );
}

export function BlogTileGrid({
  tiles,
  showAuthor = true,
}: {
  tiles: BlogTile[];
  showAuthor?: boolean;
}) {
  if (tiles.length === 0) {
    return <p className="blog-empty">Пока нет опубликованных статей.</p>;
  }
  return (
    <div className="blog-grid-frame">
      <div className="blog-grid">
        {tiles.map((tile) => {
          const article =
            tile.path && tile.categorySlug && tile.slug
              ? {
                  to: "/blog/$category/$slug" as const,
                  params: { category: tile.categorySlug, slug: tile.slug },
                }
              : tile.path && tile.slug
                ? {
                    to: "/blog/$category" as const,
                    params: { category: tile.slug },
                  }
                : null;
          const cover = coverOf(tile);
          return (
            <article key={tile.id} className="blog-tile">
              {cover ? (
                <ShimmerPhoto
                  className="blog-tile__cover"
                  src={cover}
                  alt=""
                  style={
                    tile.coverPath
                      ? { objectPosition: coverFocusPosition(tile.coverFocus) }
                      : undefined
                  }
                />
              ) : (
                <span className="blog-tile__cover blog-tile__cover--empty" />
              )}
              <div className="blog-tile__body">
                {article ? (
                  <Link className="blog-tile__title" to={article.to} params={article.params}>
                    {tile.title}
                  </Link>
                ) : (
                  <span className="blog-tile__title">{tile.title}</span>
                )}
                {tile.lead ? <p className="blog-tile__lead">{tile.lead}</p> : null}
                <p className="blog-tile__meta">
                  {showAuthor ? <AuthorLink tile={tile} /> : null}
                  {showAuthor ? (
                    <span className="blog-tile__dot" aria-hidden="true">
                      ·
                    </span>
                  ) : null}
                  <time dateTime={tile.publishedAt ?? undefined}>
                    {formatBlogDate(tile.publishedAt ?? null) || "Без даты"}
                  </time>
                  <Mark
                    label={countRu(tile.commentCount, "комментарий", "комментария", "комментариев")}
                    path={COMMENT_ICON}
                    box="4 5 16 14"
                    value={tile.commentCount}
                  />
                </p>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
