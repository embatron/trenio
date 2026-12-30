import { Link, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { CabinetModal, CabinetNotice } from "@/components/cabinet";
import { ClubFold } from "@/components/club-fold";
import { ClubPageMore } from "@/components/club-page-more";
import { ReviewEditor } from "@/components/review-editor";
import { ReviewHtml } from "@/components/review-html";
import { ReviewImageStrip, uploadReviewImages, type ReviewDraftImage } from "@/components/review-photos";
import { ReviewStars, STAR_PATH } from "@/components/review-stars";
import { UserAvatar } from "@/components/user-avatar";
import { clubLogoSrc } from "@/lib/clubs/cover";
import { authErrorMessage } from "@/lib/auth/errors";
import {
  createClubReviewFn,
  replyToClubReviewFn,
  type ClubReviewState,
  type ClubReviewSummary,
  type PublicClubReview,
} from "@/lib/clubs/reviews";
import {
  REVIEW_PREVIEW_CHARS,
  compactReviewHtml,
  reviewExcerpt,
  reviewPlainText,
  reviewTextLength,
  reviewVisibleText,
} from "@/lib/catalog/review-html";
import { pluralRu } from "@/lib/ru-plural";

const SNIPPETS = [
  "Зал чистый и просторный.",
  "Тренеры на месте и помогают.",
  "Удобное расписание.",
  "Приду ещё.",
  "Рекомендую.",
];

export const CLUB_REVIEW_CSS = `
.club-rating { display: inline-flex; align-items: center; gap: 6px; margin: 8px 0 0; color: var(--dark); font-size: 14px; font-weight: var(--fw-title); }
.club-rating__score { display: inline-flex; align-items: center; gap: 6px; }
.club-rating__stars { position: relative; display: inline-flex; line-height: 0; }
.club-rating__empty, .club-rating__fill { display: inline-flex; gap: 2px; }
.club-rating__empty svg, .club-rating__fill svg { width: 14px; height: 14px; display: block; }
.club-rating__empty svg { fill: var(--line); }
.club-rating__meter { position: absolute; inset: 0 auto 0 0; overflow: hidden; display: flex; }
.club-rating__fill svg { fill: #ffb400; }
a.club-rating { color: inherit; text-decoration: none; }
.club-rating__count { color: var(--primary-dark); font-weight: var(--fw-ui); }
a.club-rating:hover .club-rating__count { text-decoration: underline; }
.club-rating.is-empty { color: var(--muted); font-weight: var(--fw-body); }
.club-rating.is-empty .club-rating__empty svg { fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); }
.club-rating.is-empty .club-rating__count { color: var(--muted); font-weight: var(--fw-body); }
.club-reviews { display: grid; gap: var(--layout-gap); min-width: 0; scroll-margin-top: calc(var(--header-h, var(--header-clearance)) + 16px); }
.club-reviews h2 { margin: 0; color: var(--dark); font-size: 18px; }
.club-reviews__head, .club-reviews > .club-fold__head--split { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.club-reviews .club-fold__inner { display: grid; gap: var(--layout-gap); align-content: start; }
.club-reviews__meta { margin: 0; color: var(--muted); font-size: 13px; font-weight: var(--fw-title); }
.club-review-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--layout-gap); margin: 0; padding: 0; list-style: none; }
.club-review-list > .review-item { width: auto; min-width: 0; margin: 0; transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease; }
.club-review-list > .review-item:hover { transform: translateY(-2px); border-color: rgba(var(--primary-rgb), 0.28); box-shadow: 0 16px 36px rgba(var(--primary-rgb), 0.12); }
@media (max-width: 420px) { .club-review-list { grid-template-columns: 1fr; } }
.cabinet-modal { position: fixed; inset: 0; z-index: 420; display: grid; place-items: center; overflow: auto; padding: max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom)); background: rgba(var(--dark-rgb), 0.45); }
.club-review-score { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 0; }
.club-reviews > .club-review-list, .club-reviews > .club-page-more { margin-top: 0; }
.club-review-score .club-rating__empty, .club-review-score .club-rating__fill { gap: 4px; }
.club-review-score .club-rating__empty svg, .club-review-score .club-rating__fill svg { width: 32px; height: 32px; }
.club-review-score strong { color: var(--dark); font-size: 40px; font-weight: var(--fw-title); line-height: 1; }
.club-review-score__count { color: var(--muted); font-size: 15px; }
.review-item { position: relative; display: grid; align-content: start; gap: 14px; min-height: 168px; padding: 18px 20px; border-radius: var(--card-radius); background: var(--white); border: 1px solid rgba(var(--dark-rgb), 0.06); box-shadow: 0 10px 32px rgba(var(--dark-rgb), 0.05); cursor: pointer; }
.review-item.is-answered .review-item__who { padding-right: 48px; }
.review-item__answered { position: absolute; top: 14px; right: 14px; width: 40px; height: 40px; }
.review-item__answered-logo { display: grid; place-items: center; width: 30px; height: 30px; overflow: hidden; border-radius: var(--radius-tile); background: var(--dark); color: var(--white); font-size: 13px; font-weight: var(--fw-heading); line-height: 1; }
.review-item__answered-logo img { width: 100%; height: 100%; object-fit: cover; }
.review-item__answered-msg { position: absolute; right: -4px; bottom: -4px; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 999px; background: var(--white); color: var(--primary); box-shadow: 0 0 0 2px var(--white); }
.review-item__answered-msg svg { width: 18px; height: 18px; display: block; }
.review-item__head { display: block; }
.review-item__who { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: 4px 12px; width: 100%; }
.review-item__pair { display: grid; justify-items: start; gap: 4px; min-width: 0; }
.review-item__author { display: block; width: 100%; font-size: 16px; font-weight: var(--fw-title); color: var(--dark); line-height: 1.3; }
a.review-item__author { color: inherit; text-decoration: none; }
a.review-item__author:hover { color: var(--primary); }
.review-item__date { color: var(--muted); font-size: 12px; }
.review-item__stars { display: inline-flex; align-items: center; gap: 2px; }
.review-item__stars svg { width: 18px; height: 18px; display: block; fill: #ffb400; }
.review-item__stars svg.is-empty { fill: var(--line); }
.review-item__text { position: relative; margin: 0; padding: 2px 0 0 24px; font-size: 14px; line-height: 1.6; }
.review-item__text::before { content: "«"; position: absolute; left: 0; top: -6px; color: var(--primary); font-size: 28px; line-height: 1; }
.review-excerpt__more { min-height: 44px; margin-left: 24px; padding: 0; border: 0; background: transparent; color: var(--primary-dark); font: inherit; font-size: 13px; font-weight: var(--fw-title); cursor: pointer; }
.club-review-reader { width: min(720px, 100%); display: grid; grid-template-columns: 44px minmax(0, 1fr) 44px; gap: 12px; align-items: center; }
.club-review-reader__card { position: relative; max-height: min(720px, calc(100vh - 32px)); overflow: auto; display: grid; gap: 14px; align-content: start; padding: 20px 20px 16px; border-radius: var(--card-radius); background: var(--white); }
.club-review-reader__card h2 { margin: 0; color: var(--dark); font-size: 18px; }
.club-review-reader__who { display: flex; align-items: center; gap: 12px; min-width: 0; padding-right: 44px; }
.club-review-reader__who strong { display: block; color: var(--dark); font-size: 16px; }
.club-review-reader__who span { color: var(--muted); font-size: 13px; }
.club-review-reader__close, .club-review-reader__nav { width: 44px; height: 44px; padding: 0; border: 0; border-radius: 50%; background: var(--white); color: var(--dark); display: grid; place-items: center; cursor: pointer; }
.club-review-reader__close { position: absolute; top: 12px; right: 12px; }
.club-review-reader__nav { box-shadow: 0 4px 14px rgba(var(--dark-rgb), 0.08); }
.club-review-reader__nav:disabled { visibility: hidden; }
.club-review-reader__nav svg, .club-review-reader__close svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.club-review-reader__count { margin: 0; color: var(--muted); font-size: 13px; text-align: center; }
.club-review-reader .review-item__text { padding-left: 24px; }
.review-reply { display: grid; gap: 4px; padding: 12px; border-radius: var(--radius-control); background: var(--neutral-bg); }
.review-reply__who { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 12px; font-weight: var(--fw-title); }
.review-reply p { margin: 0; font-size: 13px; line-height: 1.55; }
.review-add, .reviews-more, .review-form__submit, .review-form__cancel, .review-snippet, .review-reply__open { min-height: 44px; transition: transform 0.18s ease, background 0.18s ease, border-color 0.18s ease, color 0.18s ease, box-shadow 0.18s ease; }
.review-add:hover, .reviews-more:hover, .review-form__submit:hover, .review-form__cancel:hover, .review-snippet:hover, .review-reply__open:hover { transform: translateY(-1px); }
.review-add:active, .reviews-more:active, .review-form__submit:active, .review-form__cancel:active, .review-snippet:active, .review-reply__open:active { transform: translateY(0) scale(0.98); }
.review-excerpt__more { transition: color 0.16s ease; }
.review-excerpt__more:hover, .review-excerpt__more:focus-visible { color: var(--primary); }
.review-reply__open { justify-self: start; align-self: start; min-height: 44px; padding: 0 16px; border: 0; border-radius: 999px; background: transparent; color: var(--primary-dark); font: inherit; font-size: 14px; font-weight: var(--fw-title); text-align: left; cursor: pointer; }
.review-reply__open:hover { background: rgba(var(--primary-rgb), 0.08); }
.review-add { display: inline-flex; align-items: center; padding: 0 16px; border-radius: 999px; border: 1px solid rgba(var(--primary-rgb), 0.35); background: var(--white); color: var(--primary-dark); font-size: 14px; font-weight: var(--fw-title); cursor: pointer; text-decoration: none; }
.review-note, .review-form__hint, .review-form__error { margin: 0; font-size: 13px; line-height: 1.45; }
.review-note, .review-form__hint { color: var(--muted); }
.review-form__error { color: var(--primary-dark); }
.review-form { display: grid; gap: 12px; width: 100%; padding: 16px; border-radius: var(--card-radius); background: var(--white); border: 1px solid rgba(var(--dark-rgb), 0.06); box-shadow: 0 10px 32px rgba(var(--dark-rgb), 0.05); animation: club-rise 280ms cubic-bezier(0.16, 1, 0.3, 1); }
@keyframes club-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.review-form__label { margin: 0; font-size: 14px; font-weight: var(--fw-title); color: var(--muted); }
.review-form__field { display: grid; gap: 6px; }
.review-form textarea { width: 100%; min-height: 120px; padding: 12px 14px; border-radius: var(--radius-control); border: 1px solid var(--line); background: var(--white); color: var(--text); font: inherit; font-size: 15px; resize: vertical; }
.review-form__req { color: var(--primary); }
.review-stars { display: flex; gap: 2px; }
.review-stars button { width: 44px; height: 44px; border: 0; border-radius: 12px; background: transparent; color: var(--line); cursor: pointer; display: grid; place-items: center; transition: transform 0.16s ease, color 0.16s ease, background 0.16s ease; }
.review-stars button:hover { background: rgba(255, 216, 0, 0.14); }
.review-stars button:active { transform: scale(0.94); }
.review-stars button.is-on { color: #ffd800; }
.review-stars button.is-hot { transform: scale(1.12); }
.review-stars svg { width: 22px; height: 22px; fill: currentColor; }
.review-snippet:hover { border-color: rgba(var(--primary-rgb), 0.35); color: var(--primary-dark); background: var(--light-bg); }
.review-stars.is-invalid { outline: 1px solid var(--primary); outline-offset: 2px; border-radius: 12px; }
.review-snippets { display: flex; flex-wrap: wrap; gap: 8px; }
.review-snippet { padding: 0 14px; border-radius: 999px; border: 1px solid var(--line); background: var(--white); color: var(--dark); font: inherit; font-size: 14px; cursor: pointer; }
.review-form__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.review-form__submit { padding: 0 18px; border: 0; border-radius: 999px; background: var(--primary); color: #fff; font-size: 14px; font-weight: var(--fw-title); cursor: pointer; }
.review-form__submit:hover { background: var(--primary-dark); box-shadow: 0 10px 22px rgba(var(--primary-rgb), 0.28); }
.review-form__submit:disabled, .review-form__submit:disabled:hover, .review-form__submit:disabled:active { opacity: 0.6; cursor: default; transform: none; box-shadow: none; }
.review-editor .rsw-btn { transition: transform 0.16s ease, background 0.16s ease; }
.review-editor .rsw-btn:hover { background: rgba(var(--dark-rgb), 0.06); }
.review-editor .rsw-btn:active { transform: scale(0.96); }
.review-form__cancel, .reviews-more { padding: 0 16px; border-radius: 999px; border: 1px solid var(--line); background: var(--white); color: var(--dark); font-size: 14px; cursor: pointer; }
.reviews-more { margin-top: 4px; }
@media (prefers-reduced-motion: reduce) {
  .review-add, .reviews-more, .review-form__submit, .review-form__cancel, .review-snippet, .review-reply__open, .review-excerpt__more, .review-stars button, .review-editor .rsw-btn, .review-form, .club-review-list > .review-item { transition: none; animation: none; }
  .review-add:hover, .reviews-more:hover, .review-form__submit:hover, .review-form__cancel:hover, .review-snippet:hover, .review-reply__open:hover, .review-stars button:active, .review-editor .rsw-btn:active, .club-review-list > .review-item:hover { transform: none; }
}
`;

function insertSnippet(html: string, snippet: string) {
  const safe = snippet.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  if (!reviewPlainText(html)) return `<p>${safe}</p>`;
  if (/<\/p>\s*$/i.test(html)) return html.replace(/<\/p>\s*$/i, ` ${safe}</p>`);
  return `${html} ${safe}`;
}

export function ClubRating({ summary }: { summary: ClubReviewSummary }) {
  const empty = summary.reviewCount === 0;
  const pct = empty ? 0 : (Number(summary.value) / 5) * 100;
  const countLabel = `${summary.reviewCount} ${pluralRu(summary.reviewCount, "отзыв", "отзыва", "отзывов")}`;
  return (
    <a
      className={empty ? "club-rating is-empty" : "club-rating"}
      href="#reviews"
      aria-label={empty ? "Пока нет отзывов" : `Рейтинг ${summary.value} из 5, ${countLabel}`}
      onClick={(event) => {
        const node = document.getElementById("reviews");
        if (!node) return;
        event.preventDefault();
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const header = document.querySelector("header");
        const offset = (header?.getBoundingClientRect().height ?? 0) + 16;
        const top = node.getBoundingClientRect().top + window.scrollY - offset;
        window.scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
        if (window.location.hash !== "#reviews") history.pushState(null, "", "#reviews");
      }}
    >
      <span className="club-rating__score">
        <span className="club-rating__stars" aria-hidden="true">
          <span className="club-rating__empty">
            {Array.from({ length: 5 }).map((_, index) => (
              <svg key={index} viewBox="0 0 24 24">
                <path d={STAR_PATH} />
              </svg>
            ))}
          </span>
          <span className="club-rating__meter" style={{ width: `${pct}%` }}>
            <span className="club-rating__fill">
              {Array.from({ length: 5 }).map((_, index) => (
                <svg key={index} viewBox="0 0 24 24">
                  <path d={STAR_PATH} />
                </svg>
              ))}
            </span>
          </span>
        </span>
        {empty ? null : <span>{summary.value}</span>}
      </span>
      <span className="club-rating__count">{countLabel}</span>
    </a>
  );
}

function ReviewForm({
  slug,
  onClose,
  onSent,
}: {
  slug: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const router = useRouter();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState("");
  const [images, setImages] = useState<ReviewDraftImage[]>([]);
  const [imageError, setImageError] = useState<string | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [textError, setTextError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="review-form"
      onSubmit={(event) => {
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        if (submitter?.classList.contains("rsw-btn")) {
          event.preventDefault();
          return;
        }
        event.preventDefault();
        const plain = reviewPlainText(text);
        const nextRatingError = rating < 1 ? "Поставьте оценку от 1 до 5." : null;
        const nextTextError =
          plain.length < 10
            ? "Напишите хотя бы 10 символов."
            : plain.length > 1000
              ? "Не длиннее 1000 символов."
              : null;
        setRatingError(nextRatingError);
        setTextError(nextTextError);
        if (nextRatingError || nextTextError) return;
        setPending(true);
        setError(null);
        void uploadReviewImages(images)
          .then((imageIds) => createClubReviewFn({ data: { slug, rating, text, images: imageIds } }))
          .then(async () => {
            onSent();
            onClose();
            await router.invalidate();
          })
          .catch((err: unknown) => setError(authErrorMessage(err)))
          .finally(() => setPending(false));
      }}
    >
      <p className="review-form__label" id={`${slug}-rating`}>
        Оценка <span className="review-form__req">*</span>
      </p>
      <div
        className={ratingError ? "review-stars is-invalid" : "review-stars"}
        role="radiogroup"
        aria-labelledby={`${slug}-rating`}
      >
        {Array.from({ length: 5 }).map((_, index) => {
          const value = index + 1;
          const shown = hover || rating;
          return (
            <button
              key={value}
              type="button"
              className={value <= shown ? "is-on" : undefined}
              role="radio"
              aria-checked={rating === value}
              aria-label={`${value} из 5`}
              onMouseEnter={() => setHover(value)}
              onMouseLeave={() => setHover(0)}
              onClick={() => {
                setRating(value);
                setRatingError(null);
              }}
            >
              <svg viewBox="0 0 24 24">
                <path d={STAR_PATH} />
              </svg>
            </button>
          );
        })}
      </div>
      {ratingError ? <p className="review-form__error">{ratingError}</p> : null}
      <div className="review-form__field">
        <span className="review-form__label">
          Отзыв <span className="review-form__req">*</span>
        </span>
      <div className="review-snippets" role="group" aria-label="Быстрые ответы">
        {SNIPPETS.map((snippet) => (
          <button
            key={snippet}
            type="button"
            className="review-snippet"
            onClick={() => {
              setText((current) => insertSnippet(current, snippet));
              if (textError) setTextError(null);
            }}
          >
            {snippet}
          </button>
        ))}
      </div>
      <ReviewEditor
        value={text}
        invalid={Boolean(textError)}
        placeholder="Как прошла тренировка"
        attachment={{
          files: images,
          disabled: pending,
          error: imageError,
          onChange: setImages,
          onError: setImageError,
        }}
        onChange={(value) => {
          setText(value);
          if (textError) setTextError(null);
        }}
      />
      </div>
      {textError ? <p className="review-form__error">{textError}</p> : null}
      {error ? <p className="review-form__error">{error}</p> : null}
      <p className="review-form__hint">Отзыв появится на странице после проверки.</p>
      <div className="review-form__actions">
        <button className="review-form__submit" type="submit" disabled={pending}>
          {pending ? "Отправка…" : "Отправить"}
        </button>
        <button className="review-form__cancel" type="button" onClick={onClose}>
          Отмена
        </button>
      </div>
    </form>
  );
}

function ReviewReply({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  if (!open) {
    return (
      <button type="button" className="review-reply__open" onClick={() => setOpen(true)}>
        Ответить
      </button>
    );
  }
  return (
    <form
      className="review-form"
      onSubmit={(event) => {
        event.preventDefault();
        const reply = text.trim();
        if (reply.length < 10) {
          setError("Напишите хотя бы 10 символов.");
          return;
        }
        setPending(true);
        setError(null);
        void replyToClubReviewFn({ data: { id, reply } })
          .then(async () => {
            setOpen(false);
            setText("");
            await router.invalidate();
          })
          .catch((err: unknown) => setError(authErrorMessage(err)))
          .finally(() => setPending(false));
      }}
    >
      <label className="review-form__field">
        <span className="review-form__label">Ответ</span>
        <textarea
          required
          maxLength={1000}
          value={text}
          placeholder="Один ответ на этот отзыв"
          onChange={(event) => {
            setText(event.target.value);
            if (error) setError(null);
          }}
        />
      </label>
      {error ? <p className="review-form__error">{error}</p> : null}
      <div className="review-form__actions">
        <button className="review-form__submit" type="submit" disabled={pending}>
          {pending ? "Публикация…" : "Ответить"}
        </button>
        <button className="review-form__cancel" type="button" onClick={() => setOpen(false)}>
          Отмена
        </button>
      </div>
    </form>
  );
}

function ReviewPreview({ html, onOpen }: { html: string; onOpen: () => void }) {
  const compact = compactReviewHtml(html);
  const long = reviewTextLength(reviewVisibleText(compact)) > REVIEW_PREVIEW_CHARS;
  return (
    <div className="review-excerpt">
      {long ? (
        <p className="review-item__text">{reviewExcerpt(compact)}</p>
      ) : (
        <ReviewHtml className="review-item__text" html={compact} />
      )}
      <button type="button" className="review-excerpt__more" onClick={onOpen}>
        Читать полностью
      </button>
    </div>
  );
}

function ClubReplyMark({ logo }: { name: string; logo: string }) {
  const [failed, setFailed] = useState(false);
  const src = failed ? clubLogoSrc("") : clubLogoSrc(logo);
  return (
    <span className="review-item__answered" title="Клуб ответил" aria-label="Клуб ответил">
      <span className="review-item__answered-logo">
        <img src={src} alt="" onError={() => setFailed(true)} />
      </span>
      <span className="review-item__answered-msg">
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="var(--icon-stroke)" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 6h14v9H8l-3 3V6z" />
        </svg>
      </span>
    </span>
  );
}

function ReviewReader({
  reviews,
  index,
  isOwner,
  onIndex,
  onClose,
}: {
  reviews: PublicClubReview[];
  index: number;
  isOwner: boolean;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const review = reviews[index];
  const titleId = `club-review-${review?.id ?? "empty"}`;
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) return;
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight" && index < reviews.length - 1) onIndex(index + 1);
      if (event.key === "ArrowLeft" && index > 0) onIndex(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, onClose, onIndex, reviews.length]);

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [index]);

  if (!review) return null;
  const last = review.messages.at(-1)?.role;
  const clubHasReplied = review.messages.some((message) => message.role === "club");
  const clubTurn = isOwner && last !== "club";
  const authorTurn = review.isMine && !isOwner && clubHasReplied && last === "club";

  return (
    <CabinetModal onClick={onClose}>
      <div className="club-review-reader" onClick={(event) => event.stopPropagation()}>
        <button
          type="button"
          className="club-review-reader__nav"
          aria-label="Предыдущий отзыв"
          disabled={index === 0}
          onClick={() => onIndex(index - 1)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14 6l-6 6 6 6" />
          </svg>
        </button>
        <div
          ref={bodyRef}
          className="club-review-reader__card"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          <button type="button" className="club-review-reader__close" aria-label="Закрыть" onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
          <div className="club-review-reader__who">
            <UserAvatar name={review.author} src={review.avatarPath} />
            <div>
              <strong id={titleId}>{review.author}</strong>
              <span>{review.date}</span>
            </div>
            <ReviewStars rating={review.rating} />
          </div>
          <ReviewImageStrip images={review.images} />
          <ReviewHtml className="review-item__text" html={compactReviewHtml(review.text)} />
          {review.messages.map((message, messageIndex) => (
            <div key={`${review.id}-${messageIndex}`} className="review-reply">
              <span className="review-reply__who">
                <UserAvatar name={message.author} src={message.avatarPath} size={message.role === "club" ? 24 : 28} />
                <span>{message.role === "club" ? "Ответ клуба" : message.author}</span>
              </span>
              <p>{message.body}</p>
            </div>
          ))}
          {clubTurn || authorTurn ? <ReviewReply id={review.id} /> : null}
          <p className="club-review-reader__count">
            {index + 1} из {reviews.length}
          </p>
        </div>
        <button
          type="button"
          className="club-review-reader__nav"
          aria-label="Следующий отзыв"
          disabled={index === reviews.length - 1}
          onClick={() => onIndex(index + 1)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10 6l6 6-6 6" />
          </svg>
        </button>
      </div>
    </CabinetModal>
  );
}

export function ClubReviewSection({
  slug,
  state,
  signedIn,
}: {
  slug: string;
  state: ClubReviewState;
  signedIn: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [notice, setNotice] = useState(false);
  const [reader, setReader] = useState<number | null>(null);
  useEffect(() => {
    if (!signedIn || state.isOwner) return;
    if (window.location.hash !== "#reviews") return;
    setOpen(true);
  }, [signedIn, state.isOwner]);
  const count = state.summary.reviewCount;
  const ownNote =
    state.ownStatus === "rejected"
      ? "Отзыв отклонён"
      : state.ownStatus === "published"
        ? "Вы уже оставили отзыв"
        : sent
          ? "Отзыв отправлен на проверку"
          : null;
  const label = count === 0 ? "Сделать первый отзыв" : "Добавить отзыв";

  const head =
    state.ownStatus === "pending" || sent ? (
      <p className="review-note">
        Ваш <Link to="/account/reviews">отзыв</Link> на модерации
        {state.ownComment ? `. ${state.ownComment}` : ""}
      </p>
    ) : ownNote ? (
      <p className="review-note">
        {ownNote}
        {state.ownComment ? `. ${state.ownComment}` : ""}
      </p>
    ) : state.isOwner ? null : signedIn ? (
      open ? null : (
        <button type="button" className="review-add" onClick={() => setOpen(true)}>
          {label}
        </button>
      )
    ) : (
      <Link className="review-add" to="/auth/login" search={{ redirect: `/clubs/${slug}#reviews` }}>
        {label}
      </Link>
    );

  return (
    <ClubFold
      id="reviews"
      titleId="reviews-title"
      title="Отзывы"
      className="club-reviews"
      head={head}
      lead={
        open && signedIn && !state.isOwner ? (
          <ReviewForm
            slug={slug}
            onClose={() => setOpen(false)}
            onSent={() => {
              setSent(true);
              setNotice(true);
            }}
          />
        ) : null
      }
      after={
        <>
          {reader != null ? (
            <ReviewReader
              reviews={state.reviews}
              index={reader}
              isOwner={state.isOwner}
              onIndex={setReader}
              onClose={() => setReader(null)}
            />
          ) : null}
          {notice ? (
            <CabinetNotice
              title="Ваш отзыв на модерации"
              message="Мы сначала проверим ваш отзыв, а потом опубликуем его."
              onClose={() => setNotice(false)}
            />
          ) : null}
        </>
      }
    >
      {count > 0 ? (
        <div className="club-review-score">
          <strong>{state.summary.value}</strong>
          <span className="club-rating__stars" aria-label={`Оценка ${state.summary.value} из 5`}>
            <span className="club-rating__empty">
              {Array.from({ length: 5 }).map((_, index) => (
                <svg key={index} viewBox="0 0 24 24">
                  <path d={STAR_PATH} />
                </svg>
              ))}
            </span>
            <span className="club-rating__meter" style={{ width: `${(Number(state.summary.value) / 5) * 100}%` }}>
              <span className="club-rating__fill">
                {Array.from({ length: 5 }).map((_, index) => (
                  <svg key={index} viewBox="0 0 24 24">
                    <path d={STAR_PATH} />
                  </svg>
                ))}
              </span>
            </span>
          </span>
          <span className="club-review-score__count">
            {count} {pluralRu(count, "отзыв", "отзыва", "отзывов")}
          </span>
        </div>
      ) : null}
      {state.reviews.length === 0 ? (
        <p>Уточняйте у клуба</p>
      ) : (
        <ClubPageMore
          items={state.reviews}
          as="ul"
          className="club-review-list"
          render={(review, index, delay) => {
            const clubReply = review.messages.find((message) => message.role === "club");
            return (
            <li
              key={review.id}
              className={clubReply ? "review-item club-page-in is-answered" : "review-item club-page-in"}
              style={delay ? { animationDelay: delay } : undefined}
              onClick={(event) => {
                const target = event.target;
                if (!(target instanceof Element)) return;
                if (target.closest("a, .review-image-strip button")) return;
                setReader(index);
              }}
            >
              {clubReply ? <ClubReplyMark name={clubReply.author} logo={clubReply.avatarPath} /> : null}
              <div className="review-item__head">
                <span className="review-item__who">
                  <UserAvatar name={review.author} src={review.avatarPath} />
                  <span className="review-item__pair">
                    {review.authorSlug ? (
                      <Link
                        className="review-item__author"
                        to="/trainers/$slug"
                        params={{ slug: review.authorSlug }}
                        search={{ src: "catalog" }}
                      >
                        {review.author}
                      </Link>
                    ) : (
                      <span className="review-item__author">{review.author}</span>
                    )}
                    <ReviewStars rating={review.rating} />
                    <span className="review-item__date">{review.date}</span>
                  </span>
                </span>
              </div>
              <ReviewImageStrip images={review.images} />
              <ReviewPreview html={review.text} onOpen={() => setReader(index)} />
            </li>
            );
          }}
        />
      )}
    </ClubFold>
  );
}
