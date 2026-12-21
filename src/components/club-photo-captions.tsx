import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { CabinetModal } from "@/components/cabinet";
import { DialogCloseButton } from "@/components/dialog-close";
import { ClubAddPlusMark, ClubEditorFold, showEditorFold } from "@/components/club-fold";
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
import { ClubSeal } from "@/components/club-seal";
import { clubLogoSrc } from "@/lib/clubs/cover";
import {
  CLUB_GALLERY_LIMIT,
  CLUB_PHOTO_CAPTION_MAX,
  CLUB_VIDEO_MAX,
  clubGalleryFileKind,
  type ClubPhoto,
} from "@/lib/clubs/rules";

const CLUB_PHOTO_MAX = 2_000_000;

function readDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("Файл не прочитан."));
    reader.readAsDataURL(file);
  });
}

function galleryUploadNote(flags: {
  oversizedImages: number;
  oversizedVideos: number;
  foreign: number;
  leftOut: number;
}) {
  const notes: string[] = [];
  if (flags.oversizedImages) notes.push("Фото больше 2 МБ не добавлены.");
  if (flags.oversizedVideos) notes.push("Видео больше 25 МБ не добавлены.");
  if (flags.foreign) notes.push("Нужен файл изображения, MP4 или WEBM.");
  if (flags.leftOut) notes.push("В галерее уже 30 файлов.");
  return notes.join(" ");
}

const CSS = `
.club-logo-field { display: grid; gap: 8px; min-width: 0; }
.club-logo-field span:not(.club-seal) { color: var(--muted); font-size: 13px; font-weight: var(--fw-title); }
.club-logo-field__row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.club-logo-field__face { position: relative; width: 68px; height: 68px; flex: 0 0 auto; }
.club-logo-field__row img { width: 68px; height: 68px; object-fit: cover; border-radius: var(--radius-tile); background: var(--line); }
.club-logo-field__face .club-seal { width: 22px; height: 22px; }
.club-logo-field__row .cabinet-form__ghost { height: 44px; min-height: 44px; }
.club-logo-field__remove { gap: 8px; }
.club-logo-field__remove svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); stroke-linecap: round; stroke-linejoin: round; }
.club-photo-title { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
.club-photo-count { color: var(--muted); font-size: 13px; font-weight: var(--fw-body); white-space: nowrap; }
.club-photo-captions__status { margin: 0; color: var(--primary-dark); font-size: 13px; }
.club-photo-captions__file { min-height: 44px; }
.club-photo-add { display: flex; flex-wrap: wrap; gap: 8px; }
.club-photo-add label { width: auto; }
.club-photos-block { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: 12px; row-gap: 12px; }
.club-photos-block > .club-block-head { grid-column: 1; grid-row: 1; }
.club-photos-block > .club-photo-add { grid-column: 2; grid-row: 1; margin: 0; }
.club-photos-block > .cabinet-photos,
.club-photos-block > .cabinet-note,
.club-photos-block > .club-photo-captions__status { grid-column: 1 / -1; }
.cabinet-photo__open { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; background: transparent; cursor: grab; }
.cabinet-photo > span { z-index: 2; pointer-events: none; }
.cabinet-photo__open img, .cabinet-photo__open video { width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
.cabinet-photo__play { position: absolute; left: 50%; top: 50%; z-index: 2; width: 40px; height: 40px; transform: translate(-50%, -50%); color: #fff; pointer-events: none; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.45)); }
.cabinet-photo.is-video { box-shadow: inset 0 0 0 2px var(--primary); }
.cabinet-photo__play path { fill: currentColor; stroke: none; }
.cabinet-photo__play circle { fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); }
`;

export function ClubPhotoCaptions({
  slug,
  photos,
  heading,
}: {
  slug: string;
  photos: ClubPhoto[];
  heading?: string;
}) {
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

  async function addPhotos(files: File[]) {
    const room = CLUB_GALLERY_LIMIT - photosRef.current.length;
    if (room <= 0) {
      setStatus("В галерее уже 30 файлов.");
      return;
    }
    const batch = files.slice(0, room);
    const leftOut = files.length - batch.length;
    const accepted: Array<{ file: File; kind: "image" | "video" }> = [];
    let oversizedImages = 0;
    let oversizedVideos = 0;
    let foreign = 0;
    for (const file of batch) {
      const kind = clubGalleryFileKind(file.name, file.type);
      if (kind === "image") {
        if (file.size > CLUB_PHOTO_MAX) oversizedImages += 1;
        else accepted.push({ file, kind });
      } else if (kind === "video") {
        if (file.size > CLUB_VIDEO_MAX) oversizedVideos += 1;
        else accepted.push({ file, kind });
      } else {
        foreign += 1;
      }
    }
    const note = galleryUploadNote({ oversizedImages, oversizedVideos, foreign, leftOut });
    if (accepted.length === 0) {
      setStatus(note || "Нужен файл изображения, MP4 или WEBM.");
      return;
    }
    setBusy(true);
    let failed = "";
    try {
      for (let index = 0; index < accepted.length; index += 1) {
        if (accepted.length > 1) setStatus(`Загрузка ${index + 1} из ${accepted.length}`);
        const item = accepted[index];
        const dataUrl = await readDataUrl(item.file);
        const result =
          item.kind === "video"
            ? await addVideo({ data: { slug, video: dataUrl } })
            : await add({ data: { slug, image: dataUrl } });
        photosRef.current = result.photos;
        setList(result.photos);
      }
    } catch (error: unknown) {
      failed = authErrorMessage(error);
    } finally {
      setBusy(false);
    }
    if (failed) {
      setStatus(failed);
      return;
    }
    setStatus(note);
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
      if (
        next.every(
          (item, itemIndex) =>
            item.path === origin[itemIndex]?.path && item.caption === origin[itemIndex]?.caption,
        )
      )
        return;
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
        remember(
          photosRef.current.map((photo, photoIndex) =>
            photoIndex === index ? { ...photo, caption } : photo,
          ),
        );
      })
      .catch((error: unknown) => setStatus(authErrorMessage(error)))
      .finally(() => setBusy(false));
  }

  const editing = open == null ? null : list[open];
  const coverIndex = list.findIndex((photo) => photo.kind !== "video");
  const count = (
    <span className="club-photo-count">
      {list.length} из {CLUB_GALLERY_LIMIT}
    </span>
  );

  const gallery = (
    <>
      {list.length > 0 || heading ? (
        <ul className="cabinet-photos" ref={listRef}>
          {list.map((photo, index) => (
            <li
              key={`${photo.path}-${index}`}
              className={photo.kind === "video" ? "cabinet-photo is-video" : "cabinet-photo"}
              data-index={index}
            >
              <button
                type="button"
                className="cabinet-photo__open"
                aria-label={
                  photo.kind === "video"
                    ? photo.caption
                      ? `Видео. Подпись: ${photo.caption}`
                      : "Видео"
                    : photo.caption
                      ? `Подпись: ${photo.caption}`
                      : "Подпись"
                }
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
              {photo.kind === "video" ? (
                <span>Видео</span>
              ) : index === coverIndex ? (
                <span>Главная</span>
              ) : null}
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
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </li>
          ))}
          {heading && list.length < CLUB_GALLERY_LIMIT ? (
            <li className="cabinet-photo cabinet-photo--add">
              <label className="club-list-add" aria-label="Добавить">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
                <input
                  className="club-photo-captions__file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                  multiple
                  disabled={busy}
                  onChange={(event) => {
                    const files = [...(event.target.files ?? [])];
                    event.target.value = "";
                    if (files.length === 0) return;
                    void addPhotos(files);
                  }}
                />
              </label>
            </li>
          ) : null}
        </ul>
      ) : (
        <p className="cabinet-note">В галерее пока ничего нет. Первое фото станет обложкой.</p>
      )}
      {!heading && list.length < CLUB_GALLERY_LIMIT ? (
        <div className="club-photo-add">
          <label className="cabinet-form__ghost">
            Загрузить
            <input
              className="club-photo-captions__file"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
              multiple
              disabled={busy}
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = "";
                if (files.length === 0) return;
                void addPhotos(files);
              }}
            />
          </label>
        </div>
      ) : null}
      {status ? (
        <p className="club-photo-captions__status" role="status">
          {status}
        </p>
      ) : null}
      {editing ? (
        <CabinetModal
          onClick={() => {
            if (!busy) setOpen(null);
          }}
        >
          <div
            className="cabinet-modal__card cabinet-modal__card--form"
            role="dialog"
            aria-modal="true"
            aria-labelledby="club-photo-caption"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton disabled={busy} onClick={() => setOpen(null)} />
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
              <button
                type="button"
                className="cabinet-form__submit"
                disabled={busy}
                onClick={saveCaption}
              >
                {busy ? "Сохранение…" : "Сохранить"}
              </button>
              <button
                type="button"
                className="cabinet-form__ghost"
                disabled={busy}
                onClick={() => setOpen(null)}
              >
                Закрыть
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
    </>
  );

  if (!heading) {
    return (
      <>
        <style>{CSS}</style>
        {count}
        {gallery}
      </>
    );
  }

  return (
    <>
      <style>{CSS}</style>
      <ClubEditorFold
        id="club-photos"
        title={heading}
        aside={
          <span className="club-fold__aside">
            {count}
            {list.length < CLUB_GALLERY_LIMIT ? (
              <label
                className="club-add-plus"
                aria-label="Добавить"
                onClick={(event) => {
                  showEditorFold(event.currentTarget);
                }}
              >
                <ClubAddPlusMark />
                <input
                  className="club-photo-captions__file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                  multiple
                  disabled={busy}
                  onChange={(event) => {
                    const files = [...(event.target.files ?? [])];
                    event.target.value = "";
                    if (files.length === 0) return;
                    void addPhotos(files);
                  }}
                />
              </label>
            ) : null}
          </span>
        }
      >
        {gallery}
      </ClubEditorFold>
    </>
  );
}

export function ClubLogoField({ slug, logoPath, trusted }: { slug: string; logoPath: string; trusted: boolean }) {
  const store = useAuthServerFn(storeClubLogoFn);
  const clear = useAuthServerFn(clearClubLogoFn);
  const [path, setPath] = useState(logoPath);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!confirm) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) setConfirm(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, confirm]);

  return (
    <div className="club-logo-field">
      <style>{CSS}</style>
      <span>Логотип</span>
      <div className="club-logo-field__row">
        <span className="club-logo-field__face">
          <img src={clubLogoSrc(path)} alt="" />
          <ClubSeal trusted={trusted} />
        </span>
        <label className="cabinet-form__ghost">
          {busy ? "Загрузка…" : path ? "Заменить" : "Загрузить"}
          <input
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
              const preview = URL.createObjectURL(file);
              const picture = new Image();
              picture.onload = () => {
                URL.revokeObjectURL(preview);
                if (picture.naturalWidth < 480 || picture.naturalHeight < 480) {
                  setStatus("Логотип не меньше 480×480.");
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
              };
              picture.onerror = () => {
                URL.revokeObjectURL(preview);
                setStatus("Нужен файл изображения.");
              };
              picture.src = preview;
            }}
          />
        </label>
        {path ? (
          <button
            type="button"
            className="cabinet-form__ghost club-logo-field__remove"
            disabled={busy}
            aria-haspopup="dialog"
            onClick={() => setConfirm(true)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 7h16" />
              <path d="M10 7V5h4v2" />
              <path d="M6 7l1 13h10l1-13" />
              <path d="M10 11v6M14 11v6" />
            </svg>
            Убрать
          </button>
        ) : null}
      </div>
      <p className="cabinet-note">Одно изображение до 2 МБ, не меньше 480×480.</p>
      {path ? null : <p className="cabinet-note">Пока логотипа нет: на странице иконка trenio.</p>}
      {status ? <p className="club-photo-captions__status">{status}</p> : null}
      {confirm && path ? (
        <CabinetModal
          onClick={() => {
            if (!busy) setConfirm(false);
          }}
        >
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="club-logo-remove-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton disabled={busy} onClick={() => setConfirm(false)} />
            <h2 id="club-logo-remove-title">Убрать логотип?</h2>
            <p>На странице клуба будет иконка trenio.</p>
            {status ? <p className="club-photo-captions__status">{status}</p> : null}
            <div className="cabinet-modal__actions">
              <button
                type="button"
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
                {busy ? "Убираем…" : "Убрать"}
              </button>
              <button
                type="button"
                className="cabinet-form__ghost"
                disabled={busy}
                onClick={() => setConfirm(false)}
              >
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
    </div>
  );
}
