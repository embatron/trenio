import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { flushSync } from "react-dom";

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
const DRAG_PX = 8;
const FOLLOW = 0.16;
const GLIDE_MS = 560;
const SETTLE_MS = 520;
const GLIDE = "cubic-bezier(0.16, 1, 0.3, 1)";

type GalleryItem = ClubPhoto & { key: string };

type PhotoDrag = {
  key: string;
  pointer: number;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  moved: boolean;
  order: GalleryItem[];
  origin: GalleryItem[];
  face: HTMLElement | null;
  item: HTMLElement | null;
};

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function stampPhotos(photos: ClubPhoto[], previous: GalleryItem[] = []): GalleryItem[] {
  const unused = previous.slice();
  return photos.map((photo, index) => {
    let found = unused.findIndex((item) => item.path === photo.path && item.caption === photo.caption);
    if (found < 0) found = unused.findIndex((item) => item.path === photo.path);
    const match = found >= 0 ? unused.splice(found, 1)[0] : null;
    return { ...photo, key: match?.key ?? `p${index}:${photo.path}` };
  });
}

function sameGallery(left: GalleryItem[], right: GalleryItem[]) {
  return (
    left.length === right.length &&
    left.every(
      (item, index) => item.path === right[index]?.path && item.caption === right[index]?.caption,
    )
  );
}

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

const STYLE = `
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
.club-photos-block > .club-gallery-tiles,
.club-photos-block > .cabinet-note,
.club-photos-block > .club-photo-captions__status { grid-column: 1 / -1; }
.club-gallery-tiles { position: relative; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px; width: 100%; max-width: 100%; margin: 0; padding: 0; list-style: none; overflow: visible; }
.club-gallery-tiles .cabinet-photo { width: 100%; height: auto; aspect-ratio: 1; flex: none; touch-action: none; overflow: hidden; }
.club-gallery-tiles .cabinet-photo--add { overflow: visible; touch-action: auto; }
.club-gallery-tiles .cabinet-photo--add .club-list-add { width: 100%; height: 100%; min-height: 100%; }
.club-gallery-tiles .cabinet-photo__ghost { display: none; }
.club-gallery-tiles .cabinet-photo.is-dragging { z-index: 4; overflow: visible; }
.club-gallery-tiles .cabinet-photo.is-dragging .cabinet-photo__ghost { display: block; position: absolute; inset: 0; border: 2px dashed rgba(var(--primary-rgb), 0.55); border-radius: var(--radius-control); background: rgba(var(--primary-rgb), 0.08); }
.club-gallery-tiles .cabinet-photo__face { position: relative; display: block; width: 100%; height: 100%; overflow: hidden; border-radius: inherit; }
.club-gallery-tiles .cabinet-photo__face > span:not(.photo-frame) { position: absolute; left: 6px; bottom: 6px; z-index: 2; padding: 2px 8px; border-radius: 999px; background: var(--white); color: var(--dark); font-size: 11px; font-weight: var(--fw-title); pointer-events: none; }
.cabinet-photo__open { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; background: transparent; cursor: grab; }
.cabinet-photo > span { z-index: 2; pointer-events: none; }
.cabinet-photo__open img, .cabinet-photo__open video { width: 100%; height: 100%; object-fit: cover; pointer-events: none; }
.cabinet-photo__play { position: absolute; left: 50%; top: 50%; z-index: 2; width: 40px; height: 40px; transform: translate(-50%, -50%); color: #fff; pointer-events: none; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.45)); }
.cabinet-photo.is-video { box-shadow: inset 0 0 0 2px var(--primary); }
.cabinet-photo__play path { fill: currentColor; stroke: none; }
.cabinet-photo__play circle { fill: none; stroke: currentColor; stroke-width: var(--icon-stroke); }
html.is-photo-drag, html.is-photo-drag * { cursor: grabbing !important; }
@media (max-width: 960px) { .club-gallery-tiles { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
@media (max-width: 640px) { .club-gallery-tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 400px) { .club-gallery-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (prefers-reduced-motion: reduce) {
  .club-gallery-tiles .cabinet-photo.is-dragging .cabinet-photo__ghost { border-style: solid; }
}
`;

export type ClubPendingMedia = {
  path: string;
  kind: "image" | "video";
  caption: string;
  dataUrl: string;
};

export function ClubPhotoCaptions({
  slug,
  photos,
  heading,
  onPending,
  onEdit,
  onCount,
}: {
  slug: string;
  photos: ClubPhoto[];
  heading?: string;
  onPending?: (items: ClubPendingMedia[]) => void;
  onEdit?: () => void;
  onCount?: (count: number) => void;
}) {
  const save = useAuthServerFn(saveClubPhotoCaptionFn);
  const add = useAuthServerFn(addClubPhotoFn);
  const addVideo = useAuthServerFn(addClubVideoFn);
  const remove = useAuthServerFn(removeClubPhotoFn);
  const reorder = useAuthServerFn(reorderClubPhotosFn);
  const [list, setList] = useState(() => stampPhotos(photos));
  const [open, setOpen] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [dragging, setDragging] = useState("");
  const listRef = useRef<HTMLUListElement>(null);
  const photosRef = useRef(list);
  const drag = useRef<PhotoDrag | null>(null);
  const skipClick = useRef(false);
  const reorderRef = useRef<(next: GalleryItem[]) => void>(() => undefined);
  const dropRef = useRef<(next: GalleryItem[], previous: GalleryItem[]) => void>(() => undefined);
  const pendingFiles = useRef(new Map<string, { dataUrl: string; kind: "image" | "video" }>());
  const pendingMode = !slug;
  const galleryReady = useRef(false);
  const onEditRef = useRef(onEdit);
  onEditRef.current = onEdit;
  const onCountRef = useRef(onCount);
  onCountRef.current = onCount;
  photosRef.current = list;

  function emitPending(next: GalleryItem[] = photosRef.current) {
    if (!pendingMode || !onPending) return;
    onPending(
      next.flatMap((photo) => {
        const stored = pendingFiles.current.get(photo.path);
        if (!stored) return [];
        return [{ path: photo.path, kind: stored.kind, caption: photo.caption, dataUrl: stored.dataUrl }];
      }),
    );
  }

  useEffect(() => {
    if (open == null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) setOpen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, open]);

  useEffect(() => {
    return () => {
      for (const path of pendingFiles.current.keys()) {
        if (path.startsWith("blob:")) URL.revokeObjectURL(path);
      }
    };
  }, []);

  useEffect(() => {
    onCountRef.current?.(list.length);
    if (!galleryReady.current) {
      galleryReady.current = true;
      return;
    }
    onEditRef.current?.();
  }, [list]);

  function remember(next: ClubPhoto[]) {
    const stamped = stampPhotos(next, photosRef.current);
    photosRef.current = stamped;
    setList(stamped);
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
        if (pendingMode) {
          const path = URL.createObjectURL(item.file);
          pendingFiles.current.set(path, { dataUrl, kind: item.kind });
          const next = stampPhotos(
            [
              ...photosRef.current.map(({ path: photoPath, caption, kind }) => ({
                path: photoPath,
                caption,
                kind,
              })),
              { path, caption: "", ...(item.kind === "video" ? { kind: "video" as const } : {}) },
            ],
            photosRef.current,
          );
          photosRef.current = next;
          setList(next);
          emitPending(next);
          continue;
        }
        const result =
          item.kind === "video"
            ? await addVideo({ data: { slug, video: dataUrl } })
            : await add({ data: { slug, image: dataUrl } });
        const stamped = stampPhotos(result.photos, photosRef.current);
        photosRef.current = stamped;
        setList(stamped);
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

  function persistOrder(next: GalleryItem[], previous: GalleryItem[]) {
    if (pendingMode) {
      photosRef.current = next;
      setList(next);
      emitPending(next);
      return;
    }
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

  reorderRef.current = (next) => {
    photosRef.current = next;
    setList(next);
  };
  dropRef.current = (next, previous) => {
    if (sameGallery(next, previous)) return;
    persistOrder(next, previous);
  };

  function startDrag(event: ReactPointerEvent<HTMLLIElement>, key: string) {
    skipClick.current = false;
    if (busy || event.button !== 0) return;
    if ((event.target as HTMLElement).closest(".cabinet-photo__remove")) return;
    const item = event.currentTarget;
    const rect = item.getBoundingClientRect();
    drag.current = {
      key,
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      moved: false,
      order: photosRef.current,
      origin: photosRef.current.slice(),
      face: null,
      item: null,
    };
  }

  useEffect(() => {
    let frame = 0;
    const shown = { x: 0, y: 0, tilt: 0 };
    const target = { x: 0, y: 0 };
    const point = { x: 0, y: 0 };

    function parts(key: string) {
      const item = listRef.current?.querySelector<HTMLElement>(`[data-photo-key="${CSS.escape(key)}"]`);
      const face = item?.querySelector<HTMLElement>(":scope > .cabinet-photo__face");
      return { item: item ?? null, face: face ?? null };
    }

    function clearFace(face: HTMLElement | null) {
      if (!face) return;
      face.style.position = "";
      face.style.left = "";
      face.style.top = "";
      face.style.width = "";
      face.style.height = "";
      face.style.zIndex = "";
      face.style.pointerEvents = "";
      face.style.transform = "";
      face.style.boxShadow = "";
    }

    function holdFace(state: PhotoDrag) {
      const { item, face } = parts(state.key);
      if (!item || !face) return;
      if (state.item && state.item !== item) state.item.style.minHeight = "";
      if (state.face && state.face !== face) clearFace(state.face);
      state.item = item;
      state.face = face;
      const box = item.getBoundingClientRect();
      const height = state.item.style.minHeight || `${box.height}px`;
      item.style.minHeight = height;
      face.style.position = "fixed";
      face.style.left = "0";
      face.style.top = "0";
      face.style.width = `${box.width}px`;
      face.style.height = `${box.height}px`;
      face.style.zIndex = "40";
      face.style.pointerEvents = "none";
      face.style.boxShadow = "0 22px 48px rgba(20, 16, 16, 0.22)";
    }

    function paint() {
      const state = drag.current;
      if (!state?.moved) return;
      holdFace(state);
      const calm = prefersReducedMotion();
      const mix = calm ? 1 : FOLLOW;
      shown.x += (target.x - shown.x) * mix;
      shown.y += (target.y - shown.y) * mix;
      const aim = calm ? 0 : Math.max(-7, Math.min(7, (target.x - shown.x) * 0.045));
      shown.tilt += (aim - shown.tilt) * (calm ? 1 : 0.18);
      if (state.face) {
        state.face.style.transform = `translate3d(${shown.x}px, ${shown.y}px, 0) scale(${calm ? 1 : 1.06}) rotate(${shown.tilt}deg)`;
      }
      frame = requestAnimationFrame(paint);
    }

    function glide(before: Map<string, DOMRect>, key: string) {
      const list = listRef.current;
      if (!list || prefersReducedMotion()) return;
      for (const item of list.querySelectorAll<HTMLElement>("[data-photo-key]")) {
        const id = item.dataset.photoKey ?? "";
        const first = before.get(id);
        if (!first) continue;
        const last = item.getBoundingClientRect();
        const dx = first.left - last.left;
        const dy = first.top - last.top;
        if (!dx && !dy) continue;
        const node = id === key ? item.querySelector<HTMLElement>(".cabinet-photo__ghost") : item;
        node?.animate(
          [{ transform: `translate3d(${dx}px, ${dy}px, 0)` }, { transform: "translate3d(0, 0, 0)" }],
          { duration: GLIDE_MS, easing: GLIDE },
        );
      }
    }

    function photoAt(x: number, y: number, key: string) {
      const list = listRef.current;
      if (!list) return "";
      const listBox = list.getBoundingClientRect();
      for (const item of list.querySelectorAll<HTMLElement>("[data-photo-key]")) {
        const id = item.dataset.photoKey ?? "";
        if (!id || id === key) continue;
        const left = listBox.left + item.offsetLeft;
        const top = listBox.top + item.offsetTop;
        if (x >= left && x <= left + item.offsetWidth && y >= top && y <= top + item.offsetHeight) return id;
      }
      const add = list.querySelector<HTMLElement>(".cabinet-photo--add");
      if (add) {
        const left = listBox.left + add.offsetLeft;
        const top = listBox.top + add.offsetTop;
        if (x >= left && x <= left + add.offsetWidth && y >= top && y <= top + add.offsetHeight) return "__end__";
      }
      return "";
    }

    function moveTo(key: string, over: string) {
      const state = drag.current;
      if (!state || !over || over === key) return;
      const from = state.order.findIndex((row) => row.key === key);
      const to = over === "__end__" ? state.order.length - 1 : state.order.findIndex((row) => row.key === over);
      if (from < 0 || to < 0 || from === to) return;
      const next = [...state.order];
      const [row] = next.splice(from, 1);
      if (!row) return;
      next.splice(to, 0, row);
      state.order = next;
      const before = new Map<string, DOMRect>();
      const list = listRef.current;
      if (list) {
        for (const item of list.querySelectorAll<HTMLElement>("[data-photo-key]")) {
          before.set(item.dataset.photoKey ?? "", item.getBoundingClientRect());
        }
      }
      flushSync(() => reorderRef.current(next));
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          glide(before, key);
          const live = drag.current;
          if (!live || live.key !== key) return;
          moveTo(key, photoAt(point.x, point.y, key));
        }),
      );
    }

    function settle(state: PhotoDrag) {
      const { item, face } = parts(state.key);
      if (!item || !face || prefersReducedMotion()) {
        clearFace(state.face);
        if (state.item) state.item.style.minHeight = "";
        document.documentElement.classList.remove("is-photo-drag");
        setDragging("");
        return;
      }
      const slot = item.getBoundingClientRect();
      const animation = face.animate(
        [
          { transform: face.style.transform || `translate3d(${shown.x}px, ${shown.y}px, 0) scale(1.06)` },
          { transform: `translate3d(${slot.left}px, ${slot.top}px, 0) scale(1) rotate(0deg)` },
        ],
        { duration: SETTLE_MS, easing: GLIDE, fill: "forwards" },
      );
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearFace(face);
        item.style.minHeight = "";
        animation.cancel();
        document.documentElement.classList.remove("is-photo-drag");
        setDragging("");
      };
      animation.onfinish = finish;
      animation.oncancel = finish;
    }

    function onPointerMove(event: PointerEvent) {
      const state = drag.current;
      if (!state || state.pointer !== event.pointerId) return;
      const dx = event.clientX - state.startX;
      const dy = event.clientY - state.startY;
      if (!state.moved) {
        if (Math.hypot(dx, dy) < DRAG_PX) return;
        state.moved = true;
        skipClick.current = true;
        const rect = parts(state.key).item?.getBoundingClientRect();
        shown.x = rect?.left ?? event.clientX - state.offsetX;
        shown.y = rect?.top ?? event.clientY - state.offsetY;
        shown.tilt = 0;
        target.x = shown.x;
        target.y = shown.y;
        document.documentElement.classList.add("is-photo-drag");
        setDragging(state.key);
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(paint);
      }
      point.x = event.clientX;
      point.y = event.clientY;
      target.x = event.clientX - state.offsetX;
      target.y = event.clientY - state.offsetY;
      moveTo(state.key, photoAt(event.clientX, event.clientY, state.key));
    }

    function onPointerUp(event: PointerEvent) {
      const state = drag.current;
      if (!state || state.pointer !== event.pointerId) return;
      const moved = state.moved;
      const next = state.order;
      const previous = state.origin;
      cancelAnimationFrame(frame);
      drag.current = null;
      if (!moved) return;
      skipClick.current = true;
      settle(state);
      dropRef.current(next, previous);
    }

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      cancelAnimationFrame(frame);
      document.documentElement.classList.remove("is-photo-drag");
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, []);

  function openCaption(index: number) {
    if (skipClick.current) {
      skipClick.current = false;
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
    if (pendingMode) {
      const next = photosRef.current.map((photo, photoIndex) =>
        photoIndex === index ? { ...photo, caption } : photo,
      );
      remember(next);
      emitPending(photosRef.current);
      return;
    }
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
        <ul className="club-gallery-tiles" ref={listRef}>
          {list.map((photo, index) => (
            <li
              key={photo.key}
              className={[
                "cabinet-photo",
                photo.kind === "video" ? "is-video" : "",
                dragging === photo.key ? "is-dragging" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              data-photo-key={photo.key}
              data-index={index}
              onPointerDown={(event) => startDrag(event, photo.key)}
              onDragStart={(event) => event.preventDefault()}
              onClickCapture={(event) => {
                if (!skipClick.current) return;
                event.preventDefault();
                event.stopPropagation();
                skipClick.current = false;
              }}
            >
              <span className="cabinet-photo__ghost" aria-hidden="true" />
              <div className="cabinet-photo__face">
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
                  onClick={() => openCaption(index)}
                >
                  {photo.kind === "video" ? (
                    <video src={`${photo.path}#t=0.1`} muted playsInline preload="metadata" draggable={false} />
                  ) : (
                    <img src={photo.path} alt={photo.caption} draggable={false} />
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
                    if (pendingMode) {
                      pendingFiles.current.delete(photo.path);
                      if (photo.path.startsWith("blob:")) URL.revokeObjectURL(photo.path);
                      const next = photosRef.current.filter((_, photoIndex) => photoIndex !== index);
                      remember(next);
                      emitPending(photosRef.current);
                      return;
                    }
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
              </div>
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
        <style>{STYLE}</style>
        {count}
        {gallery}
      </>
    );
  }

  return (
    <>
      <style>{STYLE}</style>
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

export function ClubLogoField({
  slug,
  logoPath,
  trusted,
  onPending,
  onEdit,
  onFilled,
}: {
  slug: string;
  logoPath: string;
  trusted: boolean;
  onPending?: (image: string | null) => void;
  onEdit?: () => void;
  onFilled?: (filled: boolean) => void;
}) {
  const store = useAuthServerFn(storeClubLogoFn);
  const clear = useAuthServerFn(clearClubLogoFn);
  const [path, setPath] = useState(logoPath);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [status, setStatus] = useState("");
  const onFilledRef = useRef(onFilled);
  onFilledRef.current = onFilled;

  useEffect(() => {
    onFilledRef.current?.(Boolean(path));
  }, [path]);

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
      <style>{STYLE}</style>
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
                  if (!slug) {
                    setPath(image);
                    setStatus("");
                    setConfirm(false);
                    onPending?.(image || null);
                    onEdit?.();
                    return;
                  }
                  setBusy(true);
                  void store({ data: { slug, image } })
                    .then((stored) => {
                      setPath(stored.path);
                      setStatus("");
                      setConfirm(false);
                      onEdit?.();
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
                className="cabinet-form__submit"
                disabled={busy}
                onClick={() => {
                  if (!slug) {
                    setPath("");
                    setConfirm(false);
                    setStatus("");
                    onPending?.(null);
                    onEdit?.();
                    return;
                  }
                  setBusy(true);
                  void clear({ data: { slug } })
                    .then(() => {
                      setPath("");
                      setConfirm(false);
                      setStatus("");
                      onEdit?.();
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
