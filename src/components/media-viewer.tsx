import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { ClubVideo } from "@/components/club-video";

export type MediaSlide = {
  key: string;
  src: string;
  caption: string;
  fileHref?: string;
  ext?: string;
  kind?: "photo" | "video";
};

function FileMark({ ext }: { ext: string }) {
  return (
    <span className="doc-file">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" />
        <path d="M14 3v5h5" />
      </svg>
      <span>{ext}</span>
    </span>
  );
}

/** The same full-screen viewer trainers use for diplomas and documents. */
export function MediaViewer({
  slides,
  start,
  onClose,
  label,
  prevLabel,
  nextLabel,
}: {
  slides: MediaSlide[];
  start: number | null;
  onClose: () => void;
  label: string;
  prevLabel: string;
  nextLabel: string;
}) {
  const [page, setPage] = useState(0);
  const [broken, setBroken] = useState<Record<string, boolean>>({});
  const trackRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const gesture = useRef({ left: 0, moved: false });
  onCloseRef.current = onClose;

  useEffect(() => {
    if (start == null) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
      if (event.key === "ArrowRight") step(1);
      if (event.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [start, slides.length]);

  useLayoutEffect(() => {
    if (start == null) return;
    const track = trackRef.current;
    if (!track) return;
    setPage(start);
    track.scrollTo({ left: start * track.clientWidth, behavior: "auto" });
  }, [start]);

  useEffect(() => {
    if (start == null) return;
    for (const index of [page - 1, page, page + 1]) {
      const slide = slides[index];
      if (!slide?.src || slide.kind === "video") continue;
      const image = new Image();
      image.src = slide.src;
    }
  }, [start, page, slides]);

  if (start == null || slides.length === 0) return null;

  function step(delta: number) {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    const currentIndex = Math.round(track.scrollLeft / track.clientWidth);
    const next = Math.max(0, Math.min(slides.length - 1, currentIndex + delta));
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({ left: next * track.clientWidth, behavior: smooth ? "smooth" : "auto" });
  }

  function onTrackScroll() {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    if (Math.abs(track.scrollLeft - gesture.current.left) > 6) gesture.current.moved = true;
    const index = Math.round(track.scrollLeft / track.clientWidth);
    setPage((value) => (value === index ? value : index));
  }

  function onSlideClick(event: React.MouseEvent<HTMLElement>) {
    if (gesture.current.moved) {
      gesture.current.moved = false;
      return;
    }
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest("img, video, a, button, .club-video, .doc-view__frame, figcaption")) return;
    onClose();
  }

  return (
    <div className="doc-view" role="dialog" aria-modal="true" aria-label={label}>
      <button ref={closeRef} type="button" className="doc-view__close" aria-label="Закрыть" onClick={onClose}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
      {slides.length > 1 ? (
        <button type="button" className="doc-view__nav doc-view__nav--prev" aria-label={prevLabel} disabled={page === 0} onClick={() => step(-1)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 6l-6 6 6 6" /></svg>
        </button>
      ) : null}
      <div
        ref={trackRef}
        className="doc-view__track"
        onScroll={onTrackScroll}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          gesture.current = { left: trackRef.current?.scrollLeft ?? 0, moved: false };
        }}
      >
        {slides.map((slide, index) => (
          <div key={slide.key} className="doc-view__slide" onClick={onSlideClick}>
            <div className="doc-view__frame">
              {!slide.src || broken[slide.src] ? (
                <FileMark ext={slide.ext || "файл"} />
              ) : slide.kind === "video" ? (
                index === page ? (
                  <ClubVideo src={slide.src} title={slide.caption || "Видео"} active />
                ) : (
                  <video src={`${slide.src}#t=0.1`} muted playsInline preload="metadata" aria-label={slide.caption || "Видео"} />
                )
              ) : (
                <img
                  src={slide.src}
                  alt={slide.caption}
                  decoding="async"
                  loading={Math.abs(index - page) <= 1 ? "eager" : "lazy"}
                  onError={() => setBroken((state) => ({ ...state, [slide.src]: true }))}
                />
              )}
            </div>
            <figcaption>
              {slide.caption ? <span>{slide.caption}</span> : null}
              {slides.length > 1 ? <small>{index + 1} из {slides.length}</small> : null}
              {slide.fileHref ? (
                <a href={slide.fileHref} target="_blank" rel="noopener noreferrer">Открыть файл</a>
              ) : null}
            </figcaption>
          </div>
        ))}
      </div>
      {slides.length > 1 ? (
        <button type="button" className="doc-view__nav doc-view__nav--next" aria-label={nextLabel} disabled={page === slides.length - 1} onClick={() => step(1)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6l6 6-6 6" /></svg>
        </button>
      ) : null}
      <style>{VIEW_CSS}</style>
    </div>
  );
}

const VIEW_CSS = `
.doc-file { display: grid; justify-items: center; gap: 6px; color: var(--primary-dark); }
.doc-file svg { width: 28px; height: 28px; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.doc-file span { font-size: 12px; font-weight: var(--fw-title); letter-spacing: 0.04em; }
.doc-view { position: fixed; inset: 0; z-index: 420; background: rgba(20, 16, 16, 0.88); }
.doc-view__close, .doc-view__nav { position: absolute; z-index: 2; width: 44px; height: 44px; min-width: 44px; padding: 0; border: 0; border-radius: 999px; background: var(--white); color: var(--dark); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: transform 0.18s ease, box-shadow 0.18s ease; }
.doc-view__close { top: max(12px, env(safe-area-inset-top)); right: max(12px, env(safe-area-inset-right)); }
.doc-view__close:hover { transform: scale(1.06); box-shadow: 0 8px 18px rgba(0, 0, 0, 0.18); }
.doc-view__close:active { transform: scale(0.96); }
.doc-view__nav { top: 50%; transform: translateY(-50%); }
.doc-view__nav:hover { transform: translateY(-50%) scale(1.06); box-shadow: 0 8px 18px rgba(0, 0, 0, 0.18); }
.doc-view__nav:active { transform: translateY(-50%) scale(0.96); }
.doc-view__nav--prev { left: max(8px, env(safe-area-inset-left)); }
.doc-view__nav--next { right: max(8px, env(safe-area-inset-right)); }
.doc-view__nav:disabled, .doc-view__nav:disabled:hover, .doc-view__nav:disabled:active { opacity: 0.35; cursor: default; transform: translateY(-50%); box-shadow: none; }
.doc-view__close svg, .doc-view__nav svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.doc-view__track { position: absolute; inset: 0; display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
.doc-view__track::-webkit-scrollbar { display: none; }
.doc-view__slide { flex: 0 0 100%; width: 100%; height: 100%; box-sizing: border-box; scroll-snap-align: start; scroll-snap-stop: always; display: grid; align-content: center; justify-items: center; gap: 12px; padding: max(68px, calc(env(safe-area-inset-top) + 56px)) max(64px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(64px, env(safe-area-inset-left)); }
.doc-view__frame { display: grid; place-items: center; min-width: 0; }
.doc-view__frame img, .doc-view__frame .doc-file { display: block; max-width: min(92vw, 960px); max-height: calc(100dvh - 180px); object-fit: contain; background: var(--white); border-radius: 8px; }
.doc-view__frame .club-video, .doc-view__frame video { display: block; width: min(92vw, 960px); max-height: calc(100dvh - 180px); background: #111; border-radius: 8px; }
.doc-view { --media-accent-color: var(--primary); --media-accent-text-color: #fff; }
.doc-view .media-button { min-width: 44px; min-height: 44px; }
.doc-view__frame .doc-file { width: min(92vw, 280px); min-height: 220px; align-content: center; }
.doc-view__frame .doc-file svg { width: 42px; height: 42px; }
.doc-view figcaption { display: grid; justify-items: center; gap: 4px; max-width: min(92vw, 640px); color: #fff; font-size: 15px; font-weight: var(--fw-ui); line-height: 1.4; text-align: center; }
.doc-view figcaption small { color: rgba(255,255,255,0.72); font-size: 13px; }
.doc-view figcaption a { color: #fff; font-size: 14px; font-weight: var(--fw-title); }
@media (prefers-reduced-motion: reduce) {
  .doc-view__track { scroll-behavior: auto; }
  .doc-view__close, .doc-view__nav { transition: none; }
  .doc-view__close:hover, .doc-view__close:active { transform: none; }
  .doc-view__nav:hover, .doc-view__nav:active, .doc-view__nav:disabled { transform: translateY(-50%); }
}
`;
