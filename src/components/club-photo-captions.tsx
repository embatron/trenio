import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { CabinetModal } from "@/components/cabinet";
import { authErrorMessage } from "@/lib/auth/errors";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import {
  addClubPhotoFn,
  addClubVideoFn,
  clearClubLogoFn,
  removeClubPhotoFn,
  reorderClubPhotosFn,
  saveClubPhotoCaptionFn,
  storeClubLogoFn,
} from "@/lib/clubs/functions";
import { CLUB_GALLERY_LIMIT, CLUB_PHOTO_CAPTION_MAX, CLUB_VIDEO_MAX, type ClubPhoto } from "@/lib/clubs/rules";

const CSS = `
.club-logo-field img { width: 68px; height: 68px; object-fit: cover; border-radius: var(--radius-tile); background: var(--line); }
.club-logo-field { display: grid; gap: 4px; min-width: 0; }
.club-logo-field span { color: var(--muted); font-size: 13px; font-weight: var(--fw-title); }
.club-logo-field__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.club-photo-captions__status { margin: 0; color: var(--primary-dark); font-size: 13px; }
.club-photo-captions__file { min-height: 44px; }
.club-photo-add { display: flex; flex-wrap: wrap; gap: 8px; }
.club-photo-add label { width: auto; }
.cabinet-photo__open { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; background: transparent; cursor: grab; }
.cabinet-photo__open img, .cabinet-photo__open video { width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
.cabinet-photo__play { position: absolute; left: 50%; top: 50%; width: 28px; height: 28px; transform: translate(-50%, -50%); color: #fff; pointer-events: none; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.45)); }
.cabinet-photo__play path, .cabinet-photo__play circle { fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
`;

export function ClubPhotoCaptions({ slug, photos }: { slug: string; photos: ClubPhoto[] }) {
  const save = useAuthServerFn(saveClubPhotoCaptionFn);
  const add = useAuthServerFn(addClubPhotoFn);
  const addVideo = useAuthServerFn(addClubVideoFn);
  const remove = useAuthServerFn(removeClubPhotoFn);
  const reorder = useAuthServerFn(reorderClubPhotosFn);
  const [list, setList] = useState(photos);
  const [open, setOpen] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const listRef = useRef<HTMLUListElement>(null);
  const photosRef = useRef(list);
  const dragged = useRef(false);
  photosRef.current = list;

  useEffect(() => {
    if (open == null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, open]);

  function remember(next: ClubPhoto[]) {
    photosRef.current = next;
    setList(next);
    setOpen(null);
    setStatus("");
  }

  function persistOrder(next: ClubPhoto[], previous: ClubPhoto[]) {
    setBusy(true);
    void reorder({
      data: { slug, items: next.map((photo) => ({ path: photo.path, caption: photo.caption })) },
    })
      .then((result) => remember(result.photos))
      .catch((error: unknown) => {
        photosRef.current = previous;
        setList(previous);
        setStatus(authErrorMessage(error));
      })
      .finally(() => setBusy(false));
  }

  function startDrag(event: ReactPointerEvent<HTMLButtonElement>, index: number) {
    if (busy || event.button !== 0) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const origin = photosRef.current.slice();
    let from = index;
    let moved = false;
    const track = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && dx * dx + dy * dy < 36) return;
      moved = true;
      dragged.current = true;
      const node = listRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const target = Math.max(
        0,
        Math.min(origin.length - 1, Math.floor((ev.clientX - rect.left + node.scrollLeft) / 138)),
      );
      if (target === from) return;
      const next = photosRef.current.slice();
      const [item] = next.splice(from, 1);
      if (!item) return;
      next.splice(target, 0, item);
      photosRef.current = next;
      setList(next);
      from = target;
    };
    const finish = () => {
      window.removeEventListener("pointermove", track);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      if (!moved) return;
      const next = photosRef.current;
      if (next.every((item, itemIndex) => item.path === origin[itemIndex]?.path && item.caption === origin[itemIndex]?.caption)) return;
      persistOrder(next, origin);
    };
    window.addEventListener("pointermove", track);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  }

  function openCaption(index: number) {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    setDraft(photosRef.current[index]?.caption ?? "");
    setOpen(index);
  }

  function saveCaption() {
    if (open == null || busy) return;
    const caption = draft.trim().slice(0, CLUB_PHOTO_CAPTION_MAX);
    const current = photosRef.current[open];
    if (!current || caption === current.caption) {
      setOpen(null);
      return;
    }
    const index = open;
    setBusy(true);
    void save({ data: { slug, index, caption } })
      .then(() => {
        remember(photosRef.current.map((photo, photoIndex) => (photoIndex === index ? { ...photo, caption } : photo)));
      })
      .catch((error: unknown) => setStatus(authErrorMessage(error)))
      .finally(() => setBusy(false));
  }

  const editing = open == null ? null : list[open];

  return (
    <>
      <style>{CSS}</style>
      {list.length > 0 ? (
        <ul className="cabinet-photos" ref={listRef}>
          {list.map((photo, index) => (
            <li key={`${photo.path}-${index}`} className="cabinet-photo" data-index={index}>
              <button
                type="button"
                className="cabinet-photo__open"
                aria-label={photo.caption ? `Подпись: ${photo.caption}` : "Подпись"}
                disabled={busy}
                onPointerDown={(event) => startDrag(event, index)}
                onClick={() => openCaption(index)}
              >
                {photo.kind === "video" ? (
                  <video src={`${photo.path}#t=0.1`} muted playsInline preload="metadata" />
                ) : (
                  <img src={photo.path} alt={photo.caption} />
                )}
              </button>
              {photo.kind === "video" ? (
                <svg className="cabinet-photo__play" viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="12" cy="12" r="8" />
                  <path d="M10.5 9.2v5.6L16 12z" />
                </svg>
              ) : null}
              {index === 0 ? <span>Главное</span> : null}
              <button
                type="button"
                className="cabinet-icon-btn cabinet-photo__remove"
                aria-label={photo.kind === "video" ? "Удалить видео" : "Удалить"}
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void remove({ data: { slug, index } })
                    .then((result) => remember(result.photos))
                    .catch((error: unknown) => setStatus(authErrorMessage(error)))
                    .finally(() => setBusy(false));
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cabinet-note">Фотографий пока нет. Первая станет главной.</p>
      )}
      {list.length < CLUB_GALLERY_LIMIT ? (
        <div className="club-photo-add">
          <label className="cabinet-form__ghost">
            Загрузить фото
            <input
              className="club-photo-captions__file"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                if (file.size > 2_000_000) {
                  setStatus("Фото больше 2 МБ.");
                  return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                  const image = typeof reader.result === "string" ? reader.result : "";
                  setBusy(true);
                  void add({ data: { slug, image } })
                    .then((result) => remember(result.photos))
                    .catch((error: unknown) => setStatus(authErrorMessage(error)))
                    .finally(() => setBusy(false));
                };
                reader.readAsDataURL(file);
              }}
            />
          </label>
          <label className="cabinet-form__ghost">
            Добавить видео
            <input
              className="club-photo-captions__file"
              type="file"
              accept="video/mp4,video/webm"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                if (file.size > CLUB_VIDEO_MAX) {
                  setStatus("Видео больше 12 МБ.");
                  return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                  const video = typeof reader.result === "string" ? reader.result : "";
                  setBusy(true);
                  void addVideo({ data: { slug, video } })
                    .then((result) => remember(result.photos))
                    .catch((error: unknown) => setStatus(authErrorMessage(error)))
                    .finally(() => setBusy(false));
                };
                reader.readAsDataURL(file);
              }}
            />
          </label>
        </div>
      ) : (
        <p className="cabinet-note">В галерее уже 30 файлов.</p>
      )}
      {status ? <p className="club-photo-captions__status" role="status">{status}</p> : null}
      {editing ? (
        <CabinetModal onClick={() => { if (!busy) setOpen(null); }}>
          <div
            className="cabinet-modal__card cabinet-modal__card--form"
            role="dialog"
            aria-modal="true"
            aria-labelledby="club-photo-caption"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="club-photo-caption">Подпись</h2>
            <label>
              <span>Подпись</span>
              <input
                value={draft}
                maxLength={CLUB_PHOTO_CAPTION_MAX}
                disabled={busy}
                onChange={(event) => setDraft(event.target.value)}
              />
            </label>
            <div className="cabinet-modal__actions">
              <button type="button" className="cabinet-form__submit" disabled={busy} onClick={saveCaption}>
                {busy ? "Сохранение…" : "Сохранить"}
              </button>
              <button type="button" className="cabinet-form__ghost" disabled={busy} onClick={() => setOpen(null)}>
                Закрыть
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
    </>
  );
}

export function ClubLogoField({ slug, logoPath }: { slug: string; logoPath: string }) {
  const store = useAuthServerFn(storeClubLogoFn);
  const clear = useAuthServerFn(clearClubLogoFn);
  const [path, setPath] = useState(logoPath);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [status, setStatus] = useState("");

  return (
    <div className="club-logo-field">
      <style>{CSS}</style>
      <span>Логотип</span>
      {path ? <img src={path} alt="" /> : <p className="cabinet-note">Пока логотипа нет: на странице первая буква названия.</p>}
      <div className="club-logo-field__actions">
        <label>
          <span>Файл</span>
          <input
            className="club-photo-captions__file"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              if (file.size > 2_000_000) {
                setStatus("Фото больше 2 МБ.");
                return;
              }
              const reader = new FileReader();
              reader.onload = () => {
                const image = typeof reader.result === "string" ? reader.result : "";
                setBusy(true);
                void store({ data: { slug, image } })
                  .then((stored) => {
                    setPath(stored.path);
                    setStatus("");
                    setConfirm(false);
                  })
                  .catch((error: unknown) => setStatus(authErrorMessage(error)))
                  .finally(() => setBusy(false));
              };
              reader.readAsDataURL(file);
            }}
          />
        </label>
        {path && confirm ? (
          <button
            type="button"
            className="cabinet-form__ghost"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void clear({ data: { slug } })
                .then(() => {
                  setPath("");
                  setConfirm(false);
                  setStatus("");
                })
                .catch((error: unknown) => setStatus(authErrorMessage(error)))
                .finally(() => setBusy(false));
            }}
          >
            Убрать логотип
          </button>
        ) : null}
        {path && !confirm ? (
          <button type="button" className="cabinet-form__ghost" disabled={busy} onClick={() => setConfirm(true)}>
            Убрать
          </button>
        ) : null}
      </div>
      {status ? <p className="club-photo-captions__status">{status}</p> : null}
    </div>
  );
}
