import { createFileRoute, Link } from "@tanstack/react-router";

import { ProfileDirectButton } from "@/components/messages/card-direct-link";
import { UserAvatar } from "@/components/user-avatar";
import { listBlogAuthorsFn } from "@/lib/blog/functions";
import { countRu } from "@/lib/ru-plural";
import { blogAuthorsHead } from "@/lib/seo/pages";

export const Route = createFileRoute("/blog/author/")({
  loader: () => listBlogAuthorsFn(),
  head: ({ loaderData }) => blogAuthorsHead(loaderData ?? []),
  component: BlogAuthorsPage,
});

function BlogAuthorsPage() {
  const authors = Route.useLoaderData();
  return (
    <main className="blog-wrap">
      <h1>Авторы блога</h1>
      <p className="blog-lead">
        Кто ведёт этот блог: их зал, их город и статьи, которые они уже выложили.
      </p>
      {authors.length === 0 ? (
        <p className="blog-empty">Пока никто не опубликовал статью.</p>
      ) : (
        <ul className="blog-author-list">
          {authors.map((author) => {
            const practice = author.practice === "Тренер" ? "" : author.practice;
            const nick =
              author.mentionNick &&
              author.mentionNick.replace(/^@/, "").toLowerCase() !== author.label.toLowerCase()
                ? `@${author.mentionNick.replace(/^@/, "")}`
                : "";
            const trainer = author.clubSlug
              ? ({
                  to: "/clubs/$slug" as const,
                  params: { slug: author.clubSlug },
                })
              : author.trainerSlug
                ? ({
                    to: "/trainers/$slug" as const,
                    params: { slug: author.trainerSlug },
                    search: { src: "blog" as const },
                  })
                : null;
            return (
              <li key={author.nick} className="blog-author-card">
                <Link
                  className="blog-author-card__go"
                  to="/blog/author/$nick"
                  params={{ nick: author.nick }}
                  aria-label={`Статьи: ${author.label}`}
                />
                {trainer ? (
                  <Link className="blog-author-card__face" aria-label={author.label} {...trainer}>
                    <UserAvatar name={author.label} src={author.photo} size={88} />
                  </Link>
                ) : (
                  <Link
                    className="blog-author-card__face"
                    to="/blog/author/$nick"
                    params={{ nick: author.nick }}
                    aria-label={author.label}
                  >
                    <UserAvatar name={author.label} src={author.photo} size={88} />
                  </Link>
                )}
                <div className="blog-author-card__copy">
                  <div className="blog-author-card__id">
                    {practice ? <p className="blog-intro__practice">{practice}</p> : null}
                    <h2>
                      {trainer ? (
                        <Link {...trainer}>{author.label}</Link>
                      ) : (
                        <Link to="/blog/author/$nick" params={{ nick: author.nick }}>
                          {author.label}
                        </Link>
                      )}
                    </h2>
                    {nick ? <p className="blog-author__nick">{nick}</p> : null}
                    {author.city ? <p className="blog-intro__city">{author.city}</p> : null}
                  </div>
                  {author.about ? (
                    <div className="blog-author-card__bio">
                      <p className="blog-author__label">Обо мне</p>
                      <p className="blog-author__about">{author.about}</p>
                    </div>
                  ) : null}
                </div>
                <div className="blog-author-card__actions">
                  <p className="blog-author-card__posts">{countRu(author.postCount, "статья", "статьи", "статей")}</p>
                  {author.clubSlug ? (
                    <ProfileDirectButton slug={author.clubSlug} track="club" locked={!author.trusted} />
                  ) : author.trainerSlug ? (
                    <ProfileDirectButton slug={author.trainerSlug} locked={!author.trusted} />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
