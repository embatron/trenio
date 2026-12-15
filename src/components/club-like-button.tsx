import { useNavigate, useRouteContext, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { canPlaceAccountLike } from "@/lib/catalog/account-like-rules";
import { listClubLikeMarksFn, toggleClubLikeFn } from "@/lib/clubs/pulse";

const THUMB_PATHS = [
  "M7 10v12",
  "M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z",
] as const;

let marksRequest: Promise<string[]> | null = null;

function clubLikeMarks() {
  if (!marksRequest) marksRequest = listClubLikeMarksFn().catch(() => []);
  return marksRequest;
}

export function ClubLikeButton({ slug, className }: { slug: string; className: string }) {
  const { user } = useRouteContext({ from: "__root__" });
  const navigate = useNavigate();
  const href = useRouterState({ select: (state) => state.location.href });
  const [liked, setLiked] = useState(false);
  const allowed = Boolean(user && canPlaceAccountLike(user.roles));

  useEffect(() => {
    if (!allowed) return;
    let live = true;
    void clubLikeMarks().then((slugs) => {
      if (live && slugs.includes(slug)) setLiked(true);
    });
    return () => {
      live = false;
    };
  }, [allowed, slug]);

  if (!allowed) {
    return (
      <button
        type="button"
        className={className}
        aria-label={user ? "Лайкос доступен пользователям и тренерам" : "Войдите, чтобы поставить лайкос"}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (user) return;
          const redirect = href.startsWith("/") ? href.split("#")[0].slice(0, 200) : "/";
          void navigate({ to: "/auth/login", search: { redirect } });
        }}
      >
        <Thumb />
      </button>
    );
  }

  return (
    <button
      type="button"
      className={`${className}${liked ? " is-liked" : ""}`}
      aria-pressed={liked}
      aria-label={liked ? "Убрать лайкос" : "Лайкос"}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        const next = !liked;
        setLiked(next);
        void toggleClubLikeFn({ data: { slug } })
          .then((result) => {
            setLiked(result.liked);
            marksRequest = clubLikeMarks().then((slugs) => {
              const next = new Set(slugs);
              if (result.liked) next.add(slug);
              else next.delete(slug);
              return [...next];
            });
          })
          .catch(() => setLiked(!next));
      }}
    >
      <Thumb />
    </button>
  );
}

function Thumb() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {THUMB_PATHS.map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}
