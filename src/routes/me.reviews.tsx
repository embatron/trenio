import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { CabinetModal, CabinetOpenMark } from "@/components/cabinet";
import { DialogCloseButton } from "@/components/dialog-close";
import { useCabinetLive, useCabinetReload } from "@/components/cabinet-live";
import { ClubReviewsPanel } from "@/components/club-reviews-panel";
import { ReviewHtml } from "@/components/review-html";
import { ReviewStars } from "@/components/review-stars";
import { TrainerReviewsPanel } from "@/components/trainer-reviews-panel";
import type { UserCabinetReview } from "@/lib/cabinet";
import type { WrittenClubReview } from "@/lib/clubs/reviews";

const meRoute = getRouteApi("/me");

const when = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Minsk",
});

const STATUS_LABEL = {
  pending: "На модерации",
  published: "Опубликован",
  rejected: "Отклонён",
} as const;

export const Route = createFileRoute("/me/reviews")({
  head: () => ({
    meta: [
      { title: "Мои отзывы · Я ищу тренера на trenio.by" },
      { name: "description", content: "Отзывы на странице тренера и отзывы, которые он написал сам." },
      { name: "robots", content: "noindex,follow" },
    ],
  }),
  component: MeReviewsPage,
});

function MeReviewsPage() {
  const loaded = meRoute.useLoaderData();
  const trainer = loaded.trainer;
  const reviews = loaded.reviews;
  const clubReviews = loaded.clubReviews ?? [];
  const writtenClubReviews = loaded.writtenClubReviews ?? [];
  const cabinet = loaded.cabinet;
  const clubs = loaded.clubs ?? [];
  const live = useCabinetLive();
  const receivedCount = reviews.length + clubReviews.length;
  useCabinetReload(live?.pulse ? live.trainerReviews : null, receivedCount);
  const [tab, setTab] = useState<"received" | "given">("received");
  const [rejectNote, setRejectNote] = useState<string | null>(null);
  const given = [
    ...cabinet.reviews.map((review) => ({ kind: "trainer" as const, at: review.createdAt, review })),
    ...writtenClubReviews.map((review) => ({ kind: "club" as const, at: review.createdAt, review })),
  ].sort((left, right) => right.at.localeCompare(left.at));
  const hasPage = Boolean(trainer) || clubs.length > 0;

  return (
    <article className="cabinet-card">
      <h2>Мои отзывы</h2>
      <div className="cabinet-tabs" role="tablist" aria-label="Отзывы">
        <button type="button" role="tab" aria-selected={tab === "received"} onClick={() => setTab("received")}>
          Отзывы на моей странице
          <span className="cabinet-tab__count">{receivedCount}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === "given"} onClick={() => setTab("given")}>
          Мои отзывы
          <span className="cabinet-tab__count">{given.length}</span>
        </button>
      </div>
      {tab === "received" ? (
        !hasPage ? (
          <p className="cabinet-empty">Карточка ещё не привязана, поэтому отзывов нет.</p>
        ) : receivedCount === 0 ? (
          <p className="cabinet-empty">{clubs.length > 0 && !trainer ? "Отзывов о ваших клубах пока нет." : "Отзывов о вашем профиле пока нет."}</p>
        ) : (
          <>
            {trainer && reviews.length > 0 ? <TrainerReviewsPanel reviews={reviews} /> : null}
            {clubReviews.length > 0 ? <ClubReviewsPanel reviews={clubReviews} /> : null}
          </>
        )
      ) : given.length === 0 ? (
        <p className="cabinet-empty">Вы ещё никому не оставляли отзыв.</p>
      ) : (
        <div>
          {given.map((item) =>
            item.kind === "club" ? (
              <WrittenClubReviewRow key={`club-${item.review.id}`} review={item.review} onReject={setRejectNote} />
            ) : (
              <WrittenReview key={`trainer-${item.review.id}`} review={item.review} onReject={setRejectNote} />
            ),
          )}
        </div>
      )}
      {rejectNote !== null ? <RejectionDialog note={rejectNote} onClose={() => setRejectNote(null)} /> : null}
    </article>
  );
}

function WrittenReview({ review, onReject }: { review: UserCabinetReview; onReject: (note: string) => void }) {
  return (
    <div className="cabinet-row">
      <div>
        <span className="cabinet-review__pair">
          <Link className="cabinet-id__line" to="/trainers/$slug" params={{ slug: review.trainerSlug }} search={{ src: "catalog" }} target="_blank" rel="noreferrer" title="Открыть страницу">
            <strong>{review.trainerName}</strong>
            <CabinetOpenMark />
          </Link>
          <ReviewStars rating={review.rating} />
        </span>
        <span>{STATUS_LABEL[review.status]}</span>
        <ReviewHtml html={review.body} />
        {review.status === "rejected" ? (
          <button type="button" className="cabinet-name-link" onClick={() => onReject(review.moderationNote?.trim() || "Комментарий не указан.")}>
            Почему отклонён
          </button>
        ) : null}
      </div>
      <time dateTime={review.createdAt}>{when.format(new Date(review.createdAt))}</time>
    </div>
  );
}

function WrittenClubReviewRow({ review, onReject }: { review: WrittenClubReview; onReject: (note: string) => void }) {
  return (
    <div className="cabinet-row">
      <div>
        <span className="cabinet-review__pair">
          <Link className="cabinet-id__line" to="/clubs/$slug" params={{ slug: review.clubSlug }} target="_blank" rel="noreferrer" title="Открыть страницу">
            <strong>{review.clubName}</strong>
            <CabinetOpenMark />
          </Link>
          <ReviewStars rating={review.rating} />
        </span>
        <span>{STATUS_LABEL[review.status]}</span>
        <ReviewHtml html={review.body} />
        {review.status === "rejected" ? (
          <button type="button" className="cabinet-name-link" onClick={() => onReject(review.moderationNote?.trim() || "Комментарий не указан.")}>
            Почему отклонён
          </button>
        ) : null}
      </div>
      <time dateTime={review.createdAt}>{when.format(new Date(review.createdAt))}</time>
    </div>
  );
}

function RejectionDialog({ note, onClose }: { note: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <CabinetModal onClick={onClose}>
      <div className="cabinet-modal__card" role="dialog" aria-modal="true" aria-labelledby="reject-title" onClick={(event) => event.stopPropagation()}>
        <DialogCloseButton onClick={onClose} />
        <h2 id="reject-title">Почему отзыв отклонён</h2>
        <p>{note}</p>
        <button type="button" onClick={onClose}>Закрыть</button>
      </div>
    </CabinetModal>
  );
}
