import { useState } from "react";

import { MediaViewer } from "@/components/media-viewer";
import type { TrainerDocument } from "@/lib/catalog/certificate-preview";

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

function DocumentFace({ item, broken, onError, large, eager }: {
  item: TrainerDocument;
  broken: boolean;
  onError: () => void;
  large?: boolean;
  eager?: boolean;
}) {
  const src = large ? item.view : item.thumb;
  if (!src || broken || (large && item.kind !== "image" && item.kind !== "pdf")) {
    return <FileMark ext={item.ext} />;
  }
  return (
    <img
      src={src}
      alt={large ? item.caption : ""}
      decoding="async"
      loading={eager ? "eager" : "lazy"}
      onError={onError}
    />
  );
}

export function TrainerDocuments({ items }: { items: TrainerDocument[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const [broken, setBroken] = useState<Record<string, boolean>>({});

  if (items.length === 0) return null;

  return (
    <div className="profile-copy">
      <h2 className="profile-heading">Сертификаты и дипломы</h2>
      <ul className="doc-rail">
        {items.map((item, index) => (
          <li key={item.path}>
            <button type="button" className="doc-card" aria-label={item.caption} onClick={() => setOpen(index)}>
              <span className="doc-card__frame">
                <DocumentFace
                  item={item}
                  broken={Boolean(broken[item.thumb])}
                  onError={() => setBroken((state) => ({ ...state, [item.thumb]: true }))}
                />
              </span>
              <span className="doc-card__caption">{item.caption}</span>
            </button>
          </li>
        ))}
      </ul>
      <MediaViewer
        slides={items.map((item) => ({
          key: item.path,
          src: item.kind === "image" || item.kind === "pdf" ? item.view : "",
          caption: item.caption,
          fileHref: item.kind === "image" ? undefined : item.path,
          ext: item.ext,
        }))}
        start={open}
        onClose={() => setOpen(null)}
        label="Документы"
        prevLabel="Предыдущий документ"
        nextLabel="Следующий документ"
      />
      <style>{DOC_CSS}</style>
    </div>
  );
}

const DOC_CSS = `
.doc-rail { display: flex; gap: 12px; margin: 0; padding: 0 0 4px; overflow-x: auto; list-style: none; scroll-snap-type: x proximity; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
.doc-rail::-webkit-scrollbar { display: none; }
.doc-rail li { flex: 0 0 auto; scroll-snap-align: start; }
.doc-card { display: grid; gap: 6px; width: 104px; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.doc-card__frame { display: grid; place-items: center; width: 104px; height: 132px; overflow: hidden; border: 1px solid var(--line); border-radius: 12px; background: var(--neutral-bg); }
.doc-card:hover .doc-card__frame, .doc-card:focus-visible .doc-card__frame { border-color: var(--primary); }
.doc-card__frame img { display: block; width: 100%; height: 100%; object-fit: contain; background: var(--white); }
.doc-card__caption { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 2.5em; color: var(--dark); font-size: 12px; font-weight: var(--fw-ui); line-height: 1.25; }
.doc-file { display: grid; justify-items: center; gap: 6px; color: var(--primary-dark); }
.doc-file svg { width: 28px; height: 28px; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.doc-file span { font-size: 12px; font-weight: var(--fw-title); letter-spacing: 0.04em; }
`;
