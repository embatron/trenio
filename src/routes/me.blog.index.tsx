import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";

import { CabinetModal } from "@/components/cabinet";
import { CabinetTip } from "@/components/cabinet-col-head";
import { BlogStatusMark } from "@/components/club-status-mark";
import { DialogCloseButton } from "@/components/dialog-close";
import { TablePager, useTablePage } from "@/components/table-pager";
import {
  createOwnBlogDraftFn,
  deleteOwnBlogDraftFn,
  listOwnBlogPostsFn,
} from "@/lib/blog/functions";
import { coverFocusPosition } from "@/lib/blog/document";
import { defaultBlogCover } from "@/lib/blog/featured";
import { formatBlogDate, formatBlogDay } from "@/lib/blog/format";
import type { BlogTile } from "@/lib/blog/service";
import { countRu } from "@/lib/ru-plural";
import { NOINDEX_FOLLOW } from "@/lib/seo/head";

const EYE = "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z";
const COMMENT = "M5 6h14v9H8l-3 3V6z";
const LIKE =
  "M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z";
const EDIT = "M12 20h8M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z";
const OPEN = [
  "M14 5h5v5",
  "M13 11l6-6",
  "M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5",
];
const TRASH = ["M4 7h16", "M9 7V5h6v2", "M6 7l1 13h10l1-13", "M10 11v6M14 11v6"];

type SortKey = "created" | "published" | "views" | "comments" | "likes";

function statValue(tile: BlogTile, key: SortKey) {
  if (key === "views") return tile.viewCount;
  if (key === "comments") return tile.commentCount;
  if (key === "likes") return tile.likeCount + tile.usefulCount;
  const iso = key === "created" ? tile.createdAt : tile.publishedAt;
  if (!iso) return null;
  const time = new Date(iso).getTime();
  return Number.isNaN(time) ? null : time;
}

function compareTiles(a: BlogTile, b: BlogTile, key: SortKey, dir: "asc" | "desc") {
  const left = statValue(a, key);
  const right = statValue(b, key);
  if (left == null && right == null) return 0;
  if (left == null) return 1;
  if (right == null) return -1;
  return (left - right) * (dir === "asc" ? 1 : -1);
}

function Line({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

export const Route = createFileRoute("/me/blog/")({
  loader: () => listOwnBlogPostsFn(),
  head: () => ({ meta: [{ title: "Мои статьи · Я ищу тренера на trenio.by" }, NOINDEX_FOLLOW] }),
  component: MyBlogPage,
});

function MyBlogPage() {
  const { tiles, authorNick } = Route.useLoaderData();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [dropId, setDropId] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const drop = tiles.find((tile) => tile.id === dropId) ?? null;
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" } | null>(null);
  const rows = useMemo(() => {
    if (!sort) return tiles;
    return [...tiles].sort((a, b) => compareTiles(a, b, sort.key, sort.dir));
  }, [tiles, sort]);
  const pager = useTablePage(rows, sort ? `${sort.key}:${sort.dir}` : "none", 20);

  useEffect(() => {
    if (!dropId || dropping) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDropId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dropId, dropping]);

  function toggleSort(key: SortKey) {
    setSort((current) =>
      current?.key === key
        ? { key, dir: current.dir === "desc" ? "asc" : "desc" }
        : { key, dir: "desc" },
    );
  }

  return (
    <section className="cabinet-card">
      <div className="cabinet-page-status">
        <h2>Мои статьи</h2>
        <button
          className="cabinet-form__submit"
          type="button"
          disabled={pending}
          onClick={() => {
            setPending(true);
            setError("");
            void createOwnBlogDraftFn()
              .then(({ id }) => router.navigate({ to: "/me/blog/$postId", params: { postId: id } }))
              .catch((cause: unknown) => {
                setError(cause instanceof Error ? cause.message : "Не удалось создать статью.");
                setPending(false);
              });
          }}
        >
          {pending ? "Создаём…" : "Создать статью"}
        </button>
      </div>
      {error ? <p className="blog-own-table__note">{error}</p> : null}
      {tiles.length === 0 ? (
        <p className="cabinet-empty">Пока нет статей.</p>
      ) : (
        <div className="cabinet-table-wrap">
          <table className="cabinet-table cabinet-table--club blog-own-table">
            <thead>
              <tr>
                <th>Статья</th>
                <th className="is-status">Статус</th>
                <DateHead
                  label="Создан"
                  on={sort?.key === "created" ? sort.dir : null}
                  onClick={() => toggleSort("created")}
                />
                <DateHead
                  label="Опубликован"
                  on={sort?.key === "published" ? sort.dir : null}
                  onClick={() => toggleSort("published")}
                />
                <SortHead
                  className="is-stat"
                  label="Просмотры"
                  path={EYE}
                  on={sort?.key === "views" ? sort.dir : null}
                  onClick={() => toggleSort("views")}
                />
                <SortHead
                  className="is-stat"
                  label="Комментарии"
                  path={COMMENT}
                  on={sort?.key === "comments" ? sort.dir : null}
                  onClick={() => toggleSort("comments")}
                />
                <SortHead
                  className="is-stat"
                  label="Лайки"
                  path={LIKE}
                  on={sort?.key === "likes" ? sort.dir : null}
                  onClick={() => toggleSort("likes")}
                />
                <th className="is-actions">
                  <span className="blog-own-table__sr">Действия</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pager.rows.map((tile) => {
                const likes = tile.likeCount + tile.usefulCount;
                const title = tile.title.trim() || "Без названия";
                const href = tile.path ?? `/me/blog/${tile.id}`;
                return (
                  <tr key={tile.id}>
                    <td data-label="Статья" className="is-person">
                      <div className="blog-own-table__post">
                        <a
                          className="blog-own-table__photo-link"
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Открыть: ${title}`}
                        >
                          <img
                            className="blog-own-table__photo"
                            src={tile.coverPath || defaultBlogCover(tile.id)}
                            alt=""
                            style={
                              tile.coverPath
                                ? { objectPosition: coverFocusPosition(tile.coverFocus) }
                                : undefined
                            }
                          />
                        </a>
                        <div className="blog-own-table__copy">
                          <a
                            className="blog-own-table__name"
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {title}
                          </a>
                          {tile.categoryLabel ? <span className="blog-own-table__meta">{tile.categoryLabel}</span> : null}
                          {tile.decisionNote ? <span className="blog-own-table__meta">{tile.decisionNote}</span> : null}
                          {tile.mailHere ? (
                            <span className="blog-own-table__meta">Письмо не отправляем. Решение в этой строке.</span>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td data-label="Статус" className="is-status">
                      <span className="blog-own-table__marks">
                        <BlogStatusMark status={tile.status} />
                        {tile.review === "pending" ? (
                          <BlogStatusMark status="pending" label="Изменения на модерации" />
                        ) : null}
                        {tile.review === "rejected" ? (
                          <BlogStatusMark status="rejected" label="Изменения не прошли" />
                        ) : null}
                        {tile.review === "editing" ? (
                          <BlogStatusMark status="draft" label="Правки не отправлены" />
                        ) : null}
                      </span>
                    </td>
                    <td data-label="Создан" className="is-date">
                      <span className="cabinet-tip" tabIndex={0} aria-label={formatBlogDate(tile.createdAt)}>
                        <time dateTime={tile.createdAt}>{formatBlogDay(tile.createdAt)}</time>
                        <CabinetTip label={formatBlogDate(tile.createdAt)} />
                      </span>
                    </td>
                    <td data-label="Опубликован" className="is-date">
                      {tile.publishedAt ? (
                        <span className="cabinet-tip" tabIndex={0} aria-label={formatBlogDate(tile.publishedAt)}>
                          <time dateTime={tile.publishedAt}>{formatBlogDay(tile.publishedAt)}</time>
                          <CabinetTip label={formatBlogDate(tile.publishedAt)} />
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td data-label="Просмотры" className="is-stat">
                      <Stat
                        label={countRu(tile.viewCount, "просмотр", "просмотра", "просмотров")}
                        path={EYE}
                        value={tile.viewCount}
                      />
                    </td>
                    <td data-label="Комментарии" className="is-stat">
                      <Stat
                        label={countRu(
                          tile.commentCount,
                          "комментарий",
                          "комментария",
                          "комментариев",
                        )}
                        path={COMMENT}
                        value={tile.commentCount}
                      />
                    </td>
                    <td data-label="Лайки" className="is-stat">
                      <Stat
                        label={countRu(likes, "лайк", "лайка", "лайков")}
                        path={LIKE}
                        value={likes}
                      />
                    </td>
                    <td data-label="Действия" className="is-actions">
                      <div className="blog-own-table__actions">
                        {tile.path ? (
                          <a
                            className="cabinet-icon-btn cabinet-tip"
                            href={tile.path}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Открыть статью"
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              {OPEN.map((path) => (
                                <path key={path} d={path} />
                              ))}
                            </svg>
                            <CabinetTip label="Открыть статью" />
                          </a>
                        ) : (
                          <span className="cabinet-icon-btn is-off" aria-hidden="true" />
                        )}
                        <Link
                          className="cabinet-icon-btn cabinet-tip"
                          to="/me/blog/$postId"
                          params={{ postId: tile.id }}
                          target="_blank"
                          aria-label="Редактировать"
                        >
                          <Line path={EDIT} />
                          <CabinetTip label="Редактировать" />
                        </Link>
                        {tile.status === "draft" ? (
                          <button
                            type="button"
                            className="cabinet-icon-btn cabinet-tip"
                            aria-label="Удалить черновик"
                            disabled={dropping}
                            onClick={() => setDropId(tile.id)}
                          >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              {TRASH.map((path) => (
                                <path key={path} d={path} />
                              ))}
                            </svg>
                            <CabinetTip label="Удалить черновик" />
                          </button>
                        ) : (
                          <span className="cabinet-icon-btn is-off" aria-hidden="true" />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <TablePager
        page={pager.page}
        pages={pager.pages}
        total={pager.total}
        from={pager.from}
        to={pager.to}
        onPage={pager.setPage}
      />
      <p className="blog-own-table__foot">
        <Link to="/blog">Открыть статьи на сайте</Link>
        {authorNick ? (
          <Link to="/blog/author/$nick" params={{ nick: authorNick }}>
            Открыть мою страницу со статьями
          </Link>
        ) : null}
      </p>
      {drop ? (
        <CabinetModal
          onClick={() => {
            if (!dropping) setDropId(null);
          }}
        >
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="blog-list-delete-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton disabled={dropping} onClick={() => setDropId(null)} />
            <h2 id="blog-list-delete-title">Удалить черновик?</h2>
            <p>{drop.title.trim() || "Без названия"}</p>
            <p>Статья и её фото будут удалены. Вернуть их нельзя.</p>
            <div className="cabinet-modal__actions">
              <button
                type="button"
                disabled={dropping}
                onClick={() => {
                  setDropping(true);
                  setError("");
                  void deleteOwnBlogDraftFn({ data: { id: drop.id } })
                    .then(() => router.invalidate())
                    .then(() => setDropId(null))
                    .catch((cause: unknown) => {
                      setError(
                        cause instanceof Error ? cause.message : "Не удалось удалить черновик.",
                      );
                      setDropId(null);
                    })
                    .finally(() => setDropping(false));
                }}
              >
                Удалить
              </button>
              <button
                type="button"
                className="cabinet-form__ghost"
                disabled={dropping}
                onClick={() => setDropId(null)}
              >
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
    </section>
  );
}

function DateHead({
  label,
  on,
  onClick,
}: {
  label: string;
  on: "asc" | "desc" | null;
  onClick: () => void;
}) {
  return (
    <th
      className="is-date"
      aria-sort={on === "asc" ? "ascending" : on === "desc" ? "descending" : "none"}
    >
      <button
        type="button"
        className={on ? "blog-own-table__sort is-text is-on" : "blog-own-table__sort is-text"}
        onClick={onClick}
      >
        {label}
        {on ? (
          <svg className="blog-own-table__dir" viewBox="0 0 24 24" aria-hidden="true">
            <path d={on === "asc" ? "M6 14l6-6 6 6" : "M6 10l6 6 6-6"} />
          </svg>
        ) : null}
      </button>
    </th>
  );
}

function SortHead({
  label,
  path,
  on,
  onClick,
  className = "is-num",
}: {
  label: string;
  path: string;
  on: "asc" | "desc" | null;
  onClick: () => void;
  className?: string;
}) {
  return (
    <th
      className={className}
      aria-sort={on === "asc" ? "ascending" : on === "desc" ? "descending" : "none"}
    >
      <button
        type="button"
        className={on ? "cabinet-col-head cabinet-col-head--sort cabinet-tip is-sorted" : "cabinet-col-head cabinet-col-head--sort cabinet-tip"}
        aria-label={label}
        onClick={onClick}
      >
        <Line path={path} />
        <CabinetTip label={label} />
      </button>
    </th>
  );
}

function Stat({ label, path, value }: { label: string; path: string; value: number }) {
  return (
    <span className="cabinet-stat-value blog-own-table__stat" aria-label={label}>
      <Line path={path} />
      <span>{value}</span>
    </span>
  );
}
