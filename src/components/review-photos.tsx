import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { authErrorMessage } from "@/lib/auth/errors";
import { newMessageClientId } from "@/lib/messages/attachments";
import { preparePastedFile } from "@/lib/messages/clipboard-images";
import { reviewImageIssue, reviewImageSrc } from "@/lib/reviews/images";
import { uploadReviewImageFn } from "@/lib/reviews/functions";

export type ReviewDraftImage = {
  id: string;
  file: File;
  name: string;
  url: string;
};

function readDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("Файл не прочитан."));
    reader.readAsDataURL(file);
  });
}

export async function appendReviewImages(list: File[], current: ReviewDraftImage[]) {
  const next = [...current];
  let message: string | null = null;
  for (const raw of list) {
    const file = await preparePastedFile(raw);
    const issue = reviewImageIssue(file, next.length);
    if (issue) {
      message = issue;
      if (issue.startsWith("Можно прикрепить не больше")) break;
      continue;
    }
    next.push({
      id: newMessageClientId(),
      file,
      name: file.name || "photo.jpg",
      url: URL.createObjectURL(file),
    });
  }
  return { files: next, error: message };
}

export async function uploadReviewImages(files: ReviewDraftImage[]) {
  const ids: string[] = [];
  for (const item of files) {
    const dataUrl = await readDataUrl(item.file);
    const saved = await uploadReviewImageFn({ data: { id: item.id, fileName: item.name, dataUrl } });
    ids.push(saved.id);
  }
  return ids;
}

export function ReviewImageClip({
  disabled,
  onFiles,
}: {
  disabled: boolean;
  onFiles: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className="review-image-clip"
        aria-label="Прикрепить фото"
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M15.5 7.2v8.1a3.5 3.5 0 0 1-7 0V6.4a2.3 2.3 0 0 1 4.6 0v8.2a1.1 1.1 0 0 1-2.2 0V7.4" />
        </svg>
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept="image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif"
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
    </>
  );
}

export function ReviewImageDraft({
  files,
  onChange,
  onError,
}: {
  files: ReviewDraftImage[];
  onChange: (files: ReviewDraftImage[]) => void;
  onError: (message: string | null) => void;
}) {
  const filesRef = useRef(files);
  filesRef.current = files;
  useEffect(() => () => {
    for (const item of filesRef.current) URL.revokeObjectURL(item.url);
  }, []);

  function remove(id: string) {
    const item = files.find((file) => file.id === id);
    if (item) URL.revokeObjectURL(item.url);
    onChange(files.filter((file) => file.id !== id));
    onError(null);
  }

  return (
    <ul className="review-image-draft">
      {files.map((file) => (
        <li key={file.id}>
          <img src={file.url} alt="" />
          <button type="button" aria-label={`Убрать ${file.name}`} onClick={() => remove(file.id)}>
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}

function cyclePhoto(index: number, delta: number, length: number) {
  if (length < 2) return index;
  return (index + delta + length) % length;
}

function ReviewLightbox({
  images,
  index,
  onIndex,
  onClose,
}: {
  images: { id: string }[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const [turn, setTurn] = useState(0);
  const drag = useRef(0);
  const image = images[index];
  const sideways = turn % 180 !== 0;
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") onIndex(cyclePhoto(index, 1, images.length));
      if (event.key === "ArrowLeft") onIndex(cyclePhoto(index, -1, images.length));
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [images.length, index, onClose, onIndex]);
  useEffect(() => setTurn(0), [index]);
  if (!image) return null;
  return createPortal(
    <div
      className="review-image-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label="Изображение"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="review-image-lightbox__bar" onClick={(event) => event.stopPropagation()}>
        <button type="button" aria-label="Повернуть влево" onClick={() => setTurn((value) => (value + 270) % 360)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
          </svg>
        </button>
        <button type="button" aria-label="Повернуть вправо" onClick={() => setTurn((value) => (value + 90) % 360)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M21 12a9 9 0 1 1-9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
            <path d="M21 3v5h-5" />
          </svg>
        </button>
        <button type="button" className="review-image-lightbox__close" aria-label="Закрыть" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12" />
            <path d="M18 6 6 18" />
          </svg>
        </button>
      </div>
      {images.length > 1 ? (
        <button type="button" className="review-image-lightbox__nav review-image-lightbox__nav--prev" aria-label="Предыдущее фото" onClick={(event) => { event.stopPropagation(); onIndex(cyclePhoto(index, -1, images.length)); }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 6l-6 6 6 6" /></svg>
        </button>
      ) : null}
      <img
        src={reviewImageSrc(image.id)}
        alt=""
        className={sideways ? "is-sideways" : undefined}
        style={{ transform: `rotate(${turn}deg)` }}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => { drag.current = event.clientX; }}
        onPointerUp={(event) => {
          const delta = event.clientX - drag.current;
          if (delta > 48) onIndex(cyclePhoto(index, -1, images.length));
          if (delta < -48) onIndex(cyclePhoto(index, 1, images.length));
        }}
      />
      {images.length > 1 ? (
        <button type="button" className="review-image-lightbox__nav review-image-lightbox__nav--next" aria-label="Следующее фото" onClick={(event) => { event.stopPropagation(); onIndex(cyclePhoto(index, 1, images.length)); }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6l6 6-6 6" /></svg>
        </button>
      ) : null}
    </div>,
    document.body,
  );
}

export function ReviewImageStrip({ images }: { images: { id: string }[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (images.length === 0) return null;
  return (
    <>
      <ul className="review-image-strip">
        {images.map((image, index) => (
          <li key={image.id}>
            <button type="button" aria-label="Открыть изображение" onClick={() => setOpen(index)}>
              <img src={reviewImageSrc(image.id, true)} alt="" />
            </button>
          </li>
        ))}
      </ul>
      {open != null ? (
        <ReviewLightbox images={images} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
      ) : null}
    </>
  );
}

export function reviewImageError(error: unknown) {
  return authErrorMessage(error);
}
