import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";

import { BlogAuthorCrumbs, BlogThemeRail } from "@/components/blog/blog-public";
import { BlogTileGrid } from "@/components/blog/blog-tiles";
import { UserAvatar } from "@/components/user-avatar";
import { getBlogAuthorFn } from "@/lib/blog/functions";
import { blogAuthorHead } from "@/lib/seo/pages";

const AUTHOR_TAG = /^[a-z0-9-]{1,60}$/;

export const Route = createFileRoute("/blog/author/$nick")({
  validateSearch: (search: Record<string, unknown>) => {
    if (!Object.prototype.hasOwnProperty.call(search, "tag")) return {};
    const shown = typeof search.tag === "string" ? search.tag.trim().slice(0, 80) : "";
    const lower = shown.toLowerCase();
    if (AUTHOR_TAG.test(lower)) return { tag: lower };
    return { tag: shown };
  },
  beforeLoad: ({ search, params }) => {
    if (search.tag != null && !AUTHOR_TAG.test(search.tag)) {
      throw redirect({ href: `/blog/author/${params.nick}` });
    }
  },
  loaderDeps: ({ search }) => ({ tag: search.tag ?? "" }),
  loader: async ({ params, deps }) => {
    if (!/^[a-z0-9][a-z0-9._-]{0,59}$/.test(params.nick)) throw notFound();
    const author = await getBlogAuthorFn({ data: { nick: params.nick, tag: deps.tag } });
    if (!author) throw notFound();
    if (author.nick !== params.nick) {
      throw redirect({
        to: "/blog/author/$nick",
        params: { nick: author.nick },
        search: deps.tag ? { tag: deps.tag } : {},
      });
    }
    return { author, tag: deps.tag };
  },
  head: ({ loaderData }) => blogAuthorHead(loaderData?.author ?? null, Boolean(loaderData?.tag)),
  component: BlogAuthorPage,
});

function BlogAuthorPage() {
  const { author, tag } = Route.useLoaderData();
  const profile = author.profile;
  const trainer = author.clubSlug
    ? {
        to: "/clubs/$slug" as const,
        params: { slug: author.clubSlug },
      }
    : author.trainerSlug
      ? {
          to: "/trainers/$slug" as const,
          params: { slug: author.trainerSlug },
          search: { src: "blog" as const },
        }
      : null;
  const showNick =
    Boolean(profile.nick) &&
    profile.nick.toLowerCase() !== profile.name.replace(/^@/, "").toLowerCase();
  return (
    <div className="blog-wrap">
      <BlogAuthorCrumbs label={profile.name} />
      <section className="blog-intro" aria-label="О тренере">
        {trainer ? (
          <Link className="blog-intro__face" aria-label={profile.name} {...trainer}>
            <UserAvatar name={profile.name} src={profile.photo} size={88} />
          </Link>
        ) : (
          <UserAvatar name={profile.name} src={profile.photo} size={88} />
        )}
        <div className="blog-intro__copy">
          {profile.practice && profile.practice !== "Тренер" ? (
            <p className="blog-intro__practice">{profile.practice}</p>
          ) : null}
          <h1>{trainer ? <Link {...trainer}>{profile.name}</Link> : profile.name}</h1>
          {showNick ? (
            trainer ? (
              <Link className="blog-author__nick" {...trainer}>
                @{profile.nick}
              </Link>
            ) : (
              <p className="blog-author__nick">@{profile.nick}</p>
            )
          ) : null}
          {profile.city ? <p className="blog-intro__city">{profile.city}</p> : null}
          {profile.about ? (
            <>
              <p className="blog-author__label">Обо мне</p>
              <p className="blog-author__about">{profile.about}</p>
            </>
          ) : null}
        </div>
      </section>
      <div className="layout-with-sidebar blog-with-themes">
        {tag && author.tiles.length === 0 ? (
          <p className="blog-empty">В этой теме пока нет статей.</p>
        ) : (
          <BlogTileGrid tiles={author.tiles} showAuthor={false} />
        )}
        <BlogThemeRail
          themes={author.themes}
          active={tag}
          total={author.total}
          authorNick={author.nick}
        />
      </div>
    </div>
  );
}
