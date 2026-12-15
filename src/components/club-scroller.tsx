import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const CSS = `
.club-scroller { position: relative; min-width: 0; }
.club-scroller__track { width: 100%; min-width: 0; touch-action: pan-x pan-y; -webkit-overflow-scrolling: touch; }
.club-scroller__nav { position: absolute; top: 50%; z-index: 2; width: 44px; height: 44px; margin-top: -22px; padding: 0; border: 0; border-radius: 50%; background: var(--white); color: var(--text); cursor: pointer; display: grid; place-items: center; box-shadow: 0 4px 14px rgba(var(--dark-rgb), 0.08); }
.club-scroller__nav[hidden] { display: none; }
.club-scroller__nav--prev { left: 0; }
.club-scroller__nav--next { right: 0; }
.club-scroller__nav:hover { box-shadow: 0 8px 20px rgba(var(--dark-rgb), 0.1); }
.club-scroller__nav:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.club-scroller__nav svg { width: 18px; height: 18px; stroke: currentColor; stroke-width: var(--icon-stroke); fill: none; stroke-linecap: round; stroke-linejoin: round; }
`;

function Chevron({ direction }: { direction: -1 | 1 }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={direction < 0 ? "M14 6l-6 6 6 6" : "M10 6l6 6-6 6"} />
    </svg>
  );
}

/** A horizontal rail with the site's round arrows. The track itself swipes. */
export function ClubScroller({
  label,
  className,
  children,
  as: Tag = "div",
}: {
  label: string;
  className?: string;
  children: ReactNode;
  as?: "div" | "ul";
}) {
  const trackRef = useRef<HTMLElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const read = () => {
      setEnds({
        start: track.scrollLeft <= 2,
        end: track.scrollLeft + track.clientWidth >= track.scrollWidth - 2,
      });
    };
    read();
    track.addEventListener("scroll", read, { passive: true });
    const observer = new ResizeObserver(read);
    observer.observe(track);
    return () => {
      track.removeEventListener("scroll", read);
      observer.disconnect();
    };
  }, [children]);

  function scroll(direction: -1 | 1) {
    const track = trackRef.current;
    if (!track) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    track.scrollBy({ left: direction * Math.max(220, track.clientWidth * 0.8), behavior: motion });
  }

  return (
    <div className="club-scroller">
      <style>{CSS}</style>
      <button
        type="button"
        className="club-scroller__nav club-scroller__nav--prev"
        aria-label="Назад"
        hidden={ends.start}
        onClick={() => scroll(-1)}
      >
        <Chevron direction={-1} />
      </button>
      <Tag
        ref={trackRef as never}
        className={`layout-rail__track club-scroller__track${className ? ` ${className}` : ""}`}
        aria-label={label}
      >
        {children}
      </Tag>
      <button
        type="button"
        className="club-scroller__nav club-scroller__nav--next"
        aria-label="Вперёд"
        hidden={ends.end}
        onClick={() => scroll(1)}
      >
        <Chevron direction={1} />
      </button>
    </div>
  );
}
