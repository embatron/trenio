import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { UserAvatar } from "@/components/user-avatar";
import { formatBlogDate } from "@/lib/blog/format";
import { listHomeBlogFn, type HomeBlogCard } from "@/lib/blog/home";

const REVIEW_LOOP = ["before", "real", "after"] as const;

function reviewLoopMetrics(el: HTMLElement) {
  const real = el.querySelector<HTMLElement>('[data-review-copy="real"]');
  const after = el.querySelector<HTMLElement>('[data-review-copy="after"]');
  const track = el.querySelector<HTMLElement>(".reviews-track");
  if (!real || !after || !track) return null;
  const inset = Number.parseFloat(getComputedStyle(track).paddingLeft) || 0;
  const leftOf = (slide: HTMLElement) =>
    slide.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft;
  const origin = leftOf(real) - inset;
  const width = leftOf(after) - leftOf(real);
  if (width < 8) return null;
  return { origin, width };
}

/** Keep the visible cards on the middle copy. The jump is the same picture. */
function wrapReviewLoop(el: HTMLElement) {
  const loop = reviewLoopMetrics(el);
  if (!loop) return null;
  let guard = 0;
  while (el.scrollLeft < loop.origin - 0.5 && guard < 6) {
    el.scrollLeft += loop.width;
    guard += 1;
  }
  while (el.scrollLeft >= loop.origin + loop.width - 0.5 && guard < 12) {
    el.scrollLeft -= loop.width;
    guard += 1;
  }
  return loop;
}

export function HomeRibbon({
  label,
  count,
  className = "",
  resetKey = "",
  children,
}: {
  label: string;
  count: number;
  className?: string;
  resetKey?: string;
  children: (copy: (typeof REVIEW_LOOP)[number]) => ReactNode;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const animatingRef = useRef(false);
  const frameRef = useRef<number | null>(null);
  const shownKey = useRef(resetKey);

  const placeBleed = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const bleed = el.closest<HTMLElement>(".reviews-bleed");
    const section = bleed?.parentElement;
    if (!bleed || !section) return;
    const headingLeft = section.querySelector("h2")?.getBoundingClientRect().left ?? 0;
    bleed.style.width = `${document.documentElement.clientWidth}px`;
    bleed.style.marginLeft = `${-section.getBoundingClientRect().left}px`;
    bleed.style.setProperty("--reviews-inset", `${Math.max(0, Math.round(headingLeft))}px`);
  }, []);

  useLayoutEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    let wrapping = false;

    const onScroll = () => {
      if (animatingRef.current || wrapping) return;
      wrapping = true;
      const snap = el.style.scrollSnapType;
      el.style.scrollSnapType = "none";
      wrapReviewLoop(el);
      el.style.scrollSnapType = snap;
      wrapping = false;
    };

    placeBleed();
    const loop = wrapReviewLoop(el);
    if (shownKey.current !== resetKey && loop) {
      el.scrollLeft = loop.origin;
      shownKey.current = resetKey;
    }
    el.addEventListener("scroll", onScroll, { passive: true });
    const onResize = () => {
      placeBleed();
      wrapReviewLoop(el);
    };
    window.addEventListener("resize", onResize);
    const observer = new ResizeObserver(onResize);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      observer.disconnect();
      if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
    };
  }, [placeBleed, count, resetKey]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    let pointerId = -1;
    let startX = 0;
    let startScroll = 0;
    let dragged = false;

    const onDown = (event: PointerEvent) => {
      if (event.pointerType === "touch" || event.button !== 0) return;
      if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      animatingRef.current = false;
      pointerId = event.pointerId;
      startX = event.clientX;
      startScroll = el.scrollLeft;
      dragged = false;
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      const distance = event.clientX - startX;
      if (!dragged && Math.abs(distance) < 6) return;
      if (!dragged) {
        dragged = true;
        el.style.scrollSnapType = "none";
        el.setPointerCapture(event.pointerId);
      }
      el.scrollLeft = startScroll - distance;
    };
    const finish = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      pointerId = -1;
      if (!dragged) {
        el.style.scrollSnapType = "";
        return;
      }
      const blockClick = (click: Event) => {
        click.preventDefault();
        click.stopPropagation();
        el.removeEventListener("click", blockClick, true);
      };
      el.addEventListener("click", blockClick, true);
      const track = el.querySelector<HTMLElement>(".reviews-track");
      const inset = track ? Number.parseFloat(getComputedStyle(track).paddingLeft) || 0 : 0;
      let target = el.scrollLeft;
      let best = Infinity;
      for (const card of el.querySelectorAll<HTMLElement>('.review-slide[data-review-copy="real"]')) {
        const left = card.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft - inset;
        const distance = Math.abs(left - el.scrollLeft);
        if (distance < best) {
          best = distance;
          target = left;
        }
      }
      el.scrollLeft = target;
      wrapReviewLoop(el);
      el.style.scrollSnapType = "";
    };

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", finish);
    el.addEventListener("pointercancel", finish);
    const onTouch = () => {
      if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      animatingRef.current = false;
    };
    el.addEventListener("touchstart", onTouch, { passive: true });
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", finish);
      el.removeEventListener("pointercancel", finish);
      el.removeEventListener("touchstart", onTouch);
    };
  }, [count]);

  const step = (direction: number) => {
    const el = trackRef.current;
    const card = el?.querySelector<HTMLElement>(".review-slide");
    if (!el || !card) return;
    if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
    const track = card.parentElement;
    const gap = track ? Number.parseFloat(getComputedStyle(track).columnGap) || 22 : 22;
    const distance = direction * (card.offsetWidth + gap);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      el.scrollLeft += distance;
      wrapReviewLoop(el);
      return;
    }
    const from = el.scrollLeft;
    const to = from + distance;
    const start = performance.now();
    animatingRef.current = true;
    el.style.scrollSnapType = "none";
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / 480);
      const eased = progress < 0.5 ? 4 * progress * progress * progress : 1 - ((-2 * progress + 2) ** 3) / 2;
      el.scrollLeft = from + (to - from) * eased;
      if (progress < 1) {
        frameRef.current = requestAnimationFrame(tick);
        return;
      }
      wrapReviewLoop(el);
      el.style.scrollSnapType = "";
      animatingRef.current = false;
      frameRef.current = null;
    };
    frameRef.current = requestAnimationFrame(tick);
  };

  return (
    <div className="reviews-bleed">
      <div className={`reviews-rail${className ? ` ${className}` : ""}`} role="region" aria-roledescription="карусель" aria-label={label}>
        <button
          type="button"
          className="reviews-rail__edge reviews-rail__edge--prev is-visible"
          aria-label="Назад"
          onClick={() => step(-1)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M14 6l-6 6 6 6" />
          </svg>
        </button>
        <div className="reviews-rail__viewport" ref={trackRef}>
          <ul className="reviews-track">
            {REVIEW_LOOP.map((copy) => children(copy))}
          </ul>
        </div>
        <button
          type="button"
          className="reviews-rail__edge reviews-rail__edge--next is-visible"
          aria-label="Вперёд"
          onClick={() => step(1)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M10 6l6 6-6 6" />
          </svg>
        </button>
      </div>
    </div>
  );
}

function sameHomePosts(left: HomeBlogCard[], right: HomeBlogCard[]) {
  return (
    left.length === right.length &&
    left.every((post, index) => {
      const other = right[index];
      return (
        other?.id === post.id &&
        other.title === post.title &&
        other.lead === post.lead &&
        other.photo === post.photo &&
        other.publishedAt === post.publishedAt
      );
    })
  );
}

export function StoryRibbon({
  posts,
  exceptId = "",
  framed = false,
}: {
  posts: HomeBlogCard[];
  exceptId?: string;
  framed?: boolean;
}) {
  const [cards, setCards] = useState(posts);
  const load = useServerFn(listHomeBlogFn);
  useEffect(() => {
    setCards((current) => (sameHomePosts(current, posts) ? current : posts));
  }, [posts]);
  useEffect(() => {
    let stop = false;
    const pull = () => {
      if (document.hidden) return;
      void load({ data: { exceptId } })
        .then((next) => {
          if (stop) return;
          setCards((current) => (sameHomePosts(current, next) ? current : next));
        })
        .catch(() => {});
    };
    const timer = window.setInterval(pull, 60_000);
    document.addEventListener("visibilitychange", pull);
    return () => {
      stop = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", pull);
    };
  }, [exceptId, load]);
  if (cards.length === 0) return null;
  const rail = (
    <HomeRibbon
      label="Статьи блога"
      count={cards.length}
      className="reviews-rail--story"
      resetKey={cards[0]?.id ?? ""}
    >
      {(copy) =>
        cards.map((post) => {
          const lead = post.lead.trim();
          const showLead = lead.length > 0 && lead !== post.title.trim();
          const date = formatBlogDate(post.publishedAt);
          const body = (
            <>
              <p className="review-card__text">{post.title}</p>
              {showLead ? <p className="story-card__lead">{lead}</p> : null}
              <span className="review-card__foot">
                <span className="review-card__author">
                  <UserAvatar name={post.author} src={post.photo} size={72} />
                  <span className="review-card__meta">
                    <span className="review-card__name">{post.author}</span>
                    {date ? <span className="review-card__role">{date}</span> : null}
                  </span>
                </span>
                <span className="review-card__more">
                  Читать статью
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                </span>
              </span>
            </>
          );
          return (
            <li
              key={`${copy}-${post.id}`}
              className="review-slide"
              data-review-copy={copy}
              aria-hidden={copy === "real" ? undefined : true}
            >
              {post.categorySlug ? (
                <Link
                  className="review-card story-card"
                  to="/blog/$category/$slug"
                  params={{ category: post.categorySlug, slug: post.slug }}
                  tabIndex={copy === "real" ? 0 : -1}
                >
                  {body}
                </Link>
              ) : (
                <Link
                  className="review-card story-card"
                  to="/blog/$category"
                  params={{ category: post.slug }}
                  tabIndex={copy === "real" ? 0 : -1}
                >
                  {body}
                </Link>
              )}
            </li>
          );
        })
      }
    </HomeRibbon>
  );
  if (!framed) return rail;
  return (
    <section className="blog-more" aria-labelledby="blog-more-heading">
      <div className="section-head section-head--stacked">
        <h2 className="section-title" id="blog-more-heading">
          Ещё статьи{" "}
          <span className="section-title__brand">
            на
            <img
              className="section-title__logo"
              src="/brand/trenio-by-light.svg"
              width={594}
              height={139}
              alt="trenio.by"
            />
          </span>
        </h2>
      </div>
      {rail}
    </section>
  );
}
