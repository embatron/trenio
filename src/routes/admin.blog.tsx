import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";

import { CabinetFilterBar, CabinetModal } from "@/components/cabinet";
import { CabinetIconBtn, CabinetTip } from "@/components/cabinet-col-head";
import { BlogStatusMark } from "@/components/club-status-mark";
import { DialogCloseButton } from "@/components/dialog-close";
import { TablePager, useTablePage } from "@/components/table-pager";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import { coverFocusPosition } from "@/lib/blog/document";
import { defaultBlogCover } from "@/lib/blog/featured";
import { formatBlogDate, formatBlogDay } from "@/lib/blog/format";
import {
  listBlogSubmissionsFn,
  moderateBlogPostFn,
  setBlogHiddenFn,
  type BlogSubmission,
} from "@/lib/blog/functions";
import { countRu } from "@/lib/ru-plural";

const CHECK = "M5 12l5 5L20 7";
const CROSS = "M6 6l12 12M18 6L6 18";
const EYE = "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z";
const EYE_OFF =
  "M3 3l18 18M10.6 10.6a3 3 0 0 0 4.2 4.2M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-2.2 3.2M6.1 6.1C3.5 8 2 12 2 12a18.4 18.4 0 0 0 6.2 6.2";
const COMMENT = "M5 6h14v9H8l-3 3V6z";
const LIKE =
  "M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z";
const OPEN = [
  "M14 5h5v5",
  "M13 11l6-6",
  "M19 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5",
];

const TABS: Array<{ id: "" | BlogSubmission["status"]; label: string }> = [
  { id: "", label: "Все" },
  { id: "pending", label: "На модерации" },
  { id: "published", label: "Опубликовано" },
  { id: "draft", label: "Черновики" },
  { id: "rejected", label: "Не прошли" },
  { id: "hidden", label: "Скрытые" },
];

const STATUS_LABEL: Record<BlogSubmission["status"], string> = {
  draft: "Черновик",
  pending: "На модерации",
  published: "Опубликовано",
  rejected: "Не прошла",
  hidden: "Скрыта",
};

type SortKey = "created" | "published" | "views" | "comments" | "likes";

function statValue(post: BlogSubmission, key: SortKey) {
  if (key === "views") return post.viewCount;
  if (key === "comments") return post.commentCount;
  if (key === "likes") return post.likeCount + post.usefulCount;
  const iso = key === "created" ? post.createdAt : post.publishedAt;
  if (!iso) return null;
  const time = new Date(iso).getTime();
  return Number.isNaN(time) ? null : time;
}

export const Route = createFileRoute("/admin/blog")({
  loader: () => listBlogSubmissionsFn(),
  head: () => ({
    meta: [
      { title: "Статьи · кабинет администратора · Я ищу тренера на trenio.by" },
      { name: "description", content: "Модерация статей тренеров." },
      { name: "robots", content: "noindex,follow" },
    ],
  }),
  component: AdminBlogPage,
});

function Line({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

function AdminBlogPage() {
  const posts = Route.useLoaderData();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"" | BlogSubmission["status"]>("");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [rejectError, setRejectError] = useState("");
  const moderate = useAuthServerFn(moderateBlogPostFn);
  const hide = useAuthServerFn(setBlogHiddenFn);
  const rejecting = posts.find((post) => post.id === rejectingId) ?? null;
  const counts = useMemo(() => {
    const tally = { "": posts.length, draft: 0, pending: 0, published: 0, rejected: 0, hidden: 0 };
    for (const post of posts) {
      tally[post.status] += 1;
      if (post.review === "pending" && post.status !== "pending") tally.pending += 1;
    }
    return tally;
  }, [posts]);
  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("ru").replaceAll("ё", "е");
    const rows = posts.filter((post) => {
      if (status === "pending") {
        if (post.status !== "pending" && post.review !== "pending") return false;
      } else if (status && post.status !== status) return false;
      if (!needle) return true;
      const haystack = [
        post.title,
        post.authorNick,
        post.authorLogin,
        post.trainerName,
        post.pageSlug,
        post.lead,
        post.categoryLabel,
      ]
        .join(" ")
        .toLocaleLowerCase("ru")
        .replaceAll("ё", "е");
      return haystack.includes(needle);
    });
    if (sort) {
      rows.sort((a, b) => {
        const left = statValue(a, sort.key);
        const right = statValue(b, sort.key);
        if (left == null && right == null) return 0;
        if (left == null) return 1;
        if (right == null) return -1;
        return (left - right) * (sort.dir === "asc" ? 1 : -1);
      });
    } else {
      const rank: Record<BlogSubmission["status"], number> = {
        pending: 0,
        rejected: 1,
        published: 2,
        hidden: 3,
        draft: 4,
      };
      rows.sort(
        (a, b) => rank[a.status] - rank[b.status] || b.updatedAt.localeCompare(a.updatedAt),
      );
    }
    return rows;
  }, [posts, query, status, sort]);
  const pager = useTablePage(visible, `${query}|${status}|${sort?.key ?? ""}:${sort?.dir ?? ""}`);

  useEffect(() => {
    if (!rejecting) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setRejectingId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rejecting]);

  function toggleSort(key: SortKey) {
    setSort((current) =>
      current?.key === key
        ? { key, dir: current.dir === "desc" ? "asc" : "desc" }
        : { key, dir: "desc" },
    );
  }

  function fail(cause: unknown, rejected: boolean) {
    const message = cause instanceof Error ? cause.message : "";
    const text =
      message && !message.startsWith("Failed") ? message : "Не удалось сохранить решение.";
    if (rejected) setRejectError(text);
    else setError(text);
  }

  function decide(id: string, next: "published" | "rejected", note?: string) {
    setBusyId(id);
    setError("");
    setRejectError("");
    void moderate({ data: { id, status: next, note } })
      .then(() => {
        setRejectingId(null);
        setRejectNote("");
        return router.invalidate();
      })
      .catch((cause: unknown) => fail(cause, next === "rejected"))
      .finally(() => setBusyId(null));
  }

  function setHidden(id: string, hidden: boolean) {
    setBusyId(id);
    setError("");
    void hide({ data: { id, hidden } })
      .then(() => router.invalidate())
      .catch((cause: unknown) => fail(cause, false))
      .finally(() => setBusyId(null));
  }

  return (
    <article className="cabinet-card">
      <h2>Статьи</h2>
      <div className="cabinet-tabs" role="tablist" aria-label="Списки статей">
        {TABS.map((tab) => (
          <button
            key={tab.id || "all"}
            type="button"
            role="tab"
            aria-selected={status === tab.id}
            onClick={() => setStatus(tab.id)}
          >
            {`${tab.label} (${counts[tab.id]})`}
          </button>
        ))}
      </div>
      {posts.length === 0 ? (
        <p className="cabinet-empty">Статей пока нет.</p>
      ) : (
        <>
          <CabinetFilterBar
            active={status ? 1 : 0}
            search={
              <label className="cabinet-filters__search">
                <input
                  type="search"
                  value={query}
                  placeholder="Название, тренер, почта"
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
            }
          />
          {error ? <p className="blog-own-table__note">{error}</p> : null}
          {visible.length === 0 ? (
            <p className="cabinet-empty">Нет статей с таким фильтром.</p>
          ) : (
            <>
              <div className="cabinet-table-wrap">
                <table className="cabinet-table cabinet-table--club blog-own-table">
                  <thead>
                    <tr>
                      <th>Статья</th>
                      <th>Тренер</th>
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
                        <span className="blog-own-table__sr">Решение</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pager.rows.map((post) => {
                      const likes = post.likeCount + post.usefulCount;
                      const href = post.path;
                      const preview =
                        post.review === "pending" && href ? `${href}?review=1` : href;
                      return (
                        <tr key={post.id}>
                          <td data-label="Статья" className="is-person">
                            <div className="blog-own-table__post">
                              {preview ? (
                                <a
                                  className="blog-own-table__photo-link"
                                  href={preview}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={
                                    post.review === "pending"
                                      ? `Изменения: ${post.title}`
                                      : `Открыть: ${post.title}`
                                  }
                                >
                                  <Cover
                                    path={post.coverPath}
                                    focus={post.coverFocus}
                                    id={post.id}
                                  />
                                </a>
                              ) : (
                                <Cover path={post.coverPath} focus={post.coverFocus} id={post.id} />
                              )}
                              <div className="blog-own-table__copy">
                                {preview ? (
                                  <a
                                    className="blog-own-table__name"
                                    href={preview}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    {post.title}
                                  </a>
                                ) : (
                                  <strong className="blog-own-table__name">{post.title}</strong>
                                )}
                                {post.categoryLabel ? <span className="blog-own-table__meta">{post.categoryLabel}</span> : null}
                                {post.status === "rejected" && post.moderationNote ? (
                                  <span className="blog-own-table__meta">{post.moderationNote}</span>
                                ) : null}
                              </div>
                            </div>
                          </td>
                          <td data-label="Тренер">
                            <div className="blog-own-table__copy">
                              {post.clubSlug ? (
                                <Link
                                  className="blog-own-table__name"
                                  to="/clubs/$slug"
                                  params={{ slug: post.clubSlug }}
                                >
                                  {post.trainerName}
                                </Link>
                              ) : (
                                <Link
                                  className="blog-own-table__name"
                                  to="/admin/trainers/$slug"
                                  params={{ slug: post.pageSlug }}
                                >
                                  {post.trainerName}
                                </Link>
                              )}
                              <span className="blog-own-table__login cabinet-tip" tabIndex={0} aria-label={post.authorLogin}>
                                {post.authorLogin}
                                <CabinetTip label={post.authorLogin} />
                              </span>
                            </div>
                          </td>
                          <td data-label="Статус" className="is-status">
                            <span className="blog-own-table__marks">
                              <BlogStatusMark status={post.status} label={STATUS_LABEL[post.status]} />
                              {post.review === "pending" ? (
                                <BlogStatusMark status="pending" label="Изменения" />
                              ) : null}
                            </span>
                          </td>
                          <td data-label="Создан" className="is-date">
                            <span className="cabinet-tip" tabIndex={0} aria-label={formatBlogDate(post.createdAt)}>
                              <time dateTime={post.createdAt}>{formatBlogDay(post.createdAt)}</time>
                              <CabinetTip label={formatBlogDate(post.createdAt)} />
                            </span>
                          </td>
                          <td data-label="Опубликован" className="is-date">
                            {post.publishedAt ? (
                              <span className="cabinet-tip" tabIndex={0} aria-label={formatBlogDate(post.publishedAt)}>
                                <time dateTime={post.publishedAt}>{formatBlogDay(post.publishedAt)}</time>
                                <CabinetTip label={formatBlogDate(post.publishedAt)} />
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td data-label="Просмотры" className="is-stat">
                            <Stat
                              label={countRu(post.viewCount, "просмотр", "просмотра", "просмотров")}
                              path={EYE}
                              value={post.viewCount}
                            />
                          </td>
                          <td data-label="Комментарии" className="is-stat">
                            <Stat
                              label={countRu(
                                post.commentCount,
                                "комментарий",
                                "комментария",
                                "комментариев",
                              )}
                              path={COMMENT}
                              value={post.commentCount}
                            />
                          </td>
                          <td data-label="Лайки" className="is-stat">
                            <Stat
                              label={countRu(likes, "лайк", "лайка", "лайков")}
                              path={LIKE}
                              value={likes}
                            />
                          </td>
                          <td data-label="Решение" className="is-actions">
                            {post.status !== "draft" &&
                            (post.status !== "published" || post.review === "pending") ? (
                              <Action
                                label={
                                  post.review === "pending" ? "Опубликовать изменения" : "Опубликовать"
                                }
                                path={CHECK}
                                tone="approve"
                                disabled={busyId === post.id}
                                onClick={() => decide(post.id, "published")}
                              />
                            ) : null}
                            {post.status === "published" ? (
                              <Action
                                label="Скрыть"
                                path={EYE_OFF}
                                disabled={busyId === post.id}
                                onClick={() => setHidden(post.id, true)}
                              />
                            ) : null}
                            {post.status === "hidden" ? (
                              <Action
                                label="Вернуть на сайт"
                                path={EYE}
                                tone="approve"
                                disabled={busyId === post.id}
                                onClick={() => setHidden(post.id, false)}
                              />
                            ) : null}
                            {post.status !== "draft" && post.status !== "rejected" ? (
                              <Action
                                label="Отклонить"
                                path={CROSS}
                                tone="reject"
                                disabled={busyId === post.id}
                                onClick={() => {
                                  setRejectingId(post.id);
                                  setRejectNote("");
                                  setRejectError("");
                                }}
                              />
                            ) : null}
                            {href ? (
                              <a
                                className="cabinet-icon-btn cabinet-tip"
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={
                                  post.review === "pending"
                                    ? "Открыть статью на сайте"
                                    : "Открыть статью"
                                }
                              >
                                <svg viewBox="0 0 24 24" aria-hidden="true">
                                  {OPEN.map((path) => (
                                    <path key={path} d={path} />
                                  ))}
                                </svg>
                                <CabinetTip
                                  label={
                                    post.review === "pending"
                                      ? "Открыть статью на сайте"
                                      : "Открыть статью"
                                  }
                                />
                              </a>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <TablePager
                page={pager.page}
                pages={pager.pages}
                total={pager.total}
                from={pager.from}
                to={pager.to}
                onPage={pager.setPage}
              />
            </>
          )}
        </>
      )}
      {rejecting ? (
        <CabinetModal onClick={() => setRejectingId(null)}>
          <form
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-post-title"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault();
              const note = rejectNote.trim();
              if (note.length < 5) {
                setRejectError("Напишите комментарий автору, хотя бы 5 символов.");
                return;
              }
              decide(rejecting.id, "rejected", note);
            }}
          >
            <DialogCloseButton onClick={() => setRejectingId(null)} />
            <h2 id="reject-post-title">
              {rejecting.review === "pending" ? "Отклонить изменения" : "Отклонить статью"}
            </h2>
            <p>{rejecting.title}</p>
            {rejecting.review === "pending" ? (
              <p>На сайте останется текущая статья. Автору вернётся комментарий.</p>
            ) : null}
            <label>
              <span>Комментарий автору</span>
              <textarea
                required
                value={rejectNote}
                maxLength={500}
                autoFocus
                onChange={(event) => setRejectNote(event.target.value)}
              />
            </label>
            {rejectError ? <p className="cabinet-form__error">{rejectError}</p> : null}
            <div className="cabinet-actions">
              <CabinetIconBtn label="Отклонить" tone="reject" type="submit" disabled={busyId === rejecting.id}>
                <Line path={CROSS} />
              </CabinetIconBtn>
              <CabinetIconBtn label="Закрыть" onClick={() => setRejectingId(null)}>
                <Line path={CROSS} />
              </CabinetIconBtn>
            </div>
          </form>
        </CabinetModal>
      ) : null}
    </article>
  );
}

function Cover({ path, focus, id }: { path: string; focus: string; id: string }) {
  return (
    <img
      className="blog-own-table__photo"
      src={path || defaultBlogCover(id)}
      alt=""
      style={path ? { objectPosition: coverFocusPosition(focus) } : undefined}
    />
  );
}

function Action({
  label,
  path,
  tone,
  disabled,
  onClick,
}: {
  label: string;
  path: string;
  tone?: "approve" | "reject";
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <CabinetIconBtn label={label} tone={tone} disabled={disabled} onClick={onClick}>
      <Line path={path} />
    </CabinetIconBtn>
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
