import { useRef, useState } from "react";

import { authErrorMessage } from "@/lib/auth/errors";
import { useAuthServerFn } from "@/lib/auth/use-auth-form";
import {
  addClubPhotoFn,
  addClubVideoFn,
  clearClubLogoFn,
  coverClubPhotoFn,
  removeClubPhotoFn,
  saveClubPhotoCaptionFn,
  storeClubLogoFn,
} from "@/lib/clubs/functions";
import { CLUB_GALLERY_LIMIT, CLUB_PHOTO_CAPTION_MAX, CLUB_VIDEO_MAX, type ClubPhoto } from "@/lib/clubs/rules";

const CSS = `
.club-photo-captions { display: grid; gap: 10px; margin: 0; padding: 8px 0; list-style: none; }
.club-photo-caption { display: grid; grid-template-columns: 68px minmax(0, 1fr); gap: 10px; align-items: start; }
.club-photo-caption img, .club-photo-caption video, .club-logo-field img { width: 68px; height: 68px; object-fit: cover; border-radius: var(--radius-tile); background: var(--line); }
.club-photo-caption label, .club-logo-field { display: grid; gap: 4px; min-width: 0; }
.club-photo-caption span, .club-logo-field span { color: var(--muted); font-size: 13px; font-weight: var(--fw-title); }
.club-photo-caption input[type="text"], .club-photo-caption input:not([type]) { width: 100%; min-height: 44px; padding: 0 12px; border: 1px solid var(--line); border-radius: var(--radius-control); background: var(--white); color: var(--dark); font: inherit; font-size: 15px; }
.club-photo-caption.is-saved input { border-color: #157a3a; box-shadow: inset 0 0 0 1px #157a3a; }
.club-photo-caption__actions, .club-logo-field__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.club-photo-captions__status { margin: 0; color: var(--primary-dark); font-size: 13px; }
.club-photo-captions__file { min-height: 44px; }
.club-photo-add { display: grid; gap: 10px; }
.club-photo-add label { display: grid; gap: 4px; }
`;

function applyPhotos(
  photos: ClubPhoto[],
  setList: (photos: ClubPhoto[]) => void,
  setCaptions: (captions: string[]) => void,
  setStored: (captions: string[]) => void,
  setSaved: (flags: boolean[]) => void,
) {
  setList(photos);
  setCaptions(photos.map((photo) => photo.caption));
  setStored(photos.map((photo) => photo.caption));
  setSaved(photos.map(() => false));
}

export function ClubPhotoCaptions({ slug, photos }: { slug: string; photos: ClubPhoto[] }) {
  const save = useAuthServerFn(saveClubPhotoCaptionFn);
  const add = useAuthServerFn(addClubPhotoFn);
  const addVideo = useAuthServerFn(addClubVideoFn);
  const remove = useAuthServerFn(removeClubPhotoFn);
  const cover = useAuthServerFn(coverClubPhotoFn);
  const [list, setList] = useState(photos);
  const [captions, setCaptions] = useState(() => photos.map((photo) => photo.caption));
  const [stored, setStored] = useState(() => photos.map((photo) => photo.caption));
  const [saved, setSaved] = useState(() => photos.map(() => false));
  const [confirm, setConfirm] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const captionsRef = useRef(captions);
  captionsRef.current = captions;

  function remember(next: ClubPhoto[]) {
    applyPhotos(next, setList, setCaptions, setStored, setSaved);
    setConfirm(null);
    setStatus("");
  }

  return (
    <>
      <style>{CSS}</style>
      {list.length === 0 ? <p className="cabinet-note">Фотографий пока нет. Первая станет шапкой страницы.</p> : null}
      <ul className="club-photo-captions">
        {list.map((photo, index) => (
          <li key={`${photo.path}-${index}`} className={saved[index] ? "club-photo-caption is-saved" : "club-photo-caption"}>
            {photo.kind === "video" ? (
              <video src={`${photo.path}#t=0.1`} muted playsInline preload="metadata" aria-label={photo.caption || "Видео"} />
            ) : (
              <img src={photo.path} alt="" />
            )}
            <div>
              <label>
                <span>{index === 0 ? "Подпись · шапка" : "Подпись"}</span>
                <input
                  value={captions[index] ?? ""}
                  maxLength={CLUB_PHOTO_CAPTION_MAX}
                  disabled={busy}
                  onChange={(event) => {
                    const value = event.target.value;
                    setCaptions((current) => current.map((item, itemIndex) => (itemIndex === index ? value : item)));
                    setSaved((current) => current.map((item, itemIndex) => (itemIndex === index ? false : item)));
                  }}
                  onBlur={() => {
                    const caption = (captionsRef.current[index] ?? "").trim();
                    if (caption === stored[index]) return;
                    setBusy(true);
                    void save({ data: { slug, index, caption } })
                      .then(() => {
                        setCaptions((current) => current.map((item, itemIndex) => (itemIndex === index ? caption : item)));
                        setStored((current) => current.map((item, itemIndex) => (itemIndex === index ? caption : item)));
                        setSaved((current) => current.map((item, itemIndex) => (itemIndex === index ? true : item)));
                        setStatus("");
                      })
                      .catch((error: unknown) => setStatus(authErrorMessage(error)))
                      .finally(() => setBusy(false));
                  }}
                />
              </label>
              <div className="club-photo-caption__actions">
                {index > 0 && photo.kind !== "video" ? (
                  <button
                    type="button"
                    className="cabinet-form__ghost"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      void cover({ data: { slug, index } })
                        .then((result) => remember(result.photos))
                        .catch((error: unknown) => setStatus(authErrorMessage(error)))
                        .finally(() => setBusy(false));
                    }}
                  >
                    Сделать шапкой
                  </button>
                ) : null}
                {confirm === index ? (
                  <button
                    type="button"
                    className="cabinet-form__ghost"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      void remove({ data: { slug, index } })
                        .then((result) => remember(result.photos))
                        .catch((error: unknown) => setStatus(authErrorMessage(error)))
                        .finally(() => setBusy(false));
                    }}
                  >
                    {photo.kind === "video" ? "Убрать видео" : "Убрать фото"}
                  </button>
                ) : (
                  <button type="button" className="cabinet-form__ghost" disabled={busy} onClick={() => setConfirm(index)}>
                    Убрать
                  </button>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {list.length < CLUB_GALLERY_LIMIT ? (
        <div className="club-photo-add">
        <label>
          <span>Добавить фото</span>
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
        <label>
          <span>Добавить видео</span>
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
      {status ? <p className="club-photo-captions__status">{status}</p> : null}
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
