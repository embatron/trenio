import { BLOG_IMAGE_BYTES } from "@/lib/blog/document";
import { clipboardFiles, filesFromHtmlImages } from "@/lib/messages/clipboard-images";

type PasteItem = {
  kind: string;
  type: string;
  getAsFile: () => File | null;
};

type PasteData = {
  files?: ArrayLike<File>;
  items?: ArrayLike<PasteItem>;
  getData?: (type: string) => string;
};

const PASTE_LIMIT = 9;

function isBlogPasteImage(file: File) {
  const typed = file.type.toLowerCase();
  if (typed.includes("svg") || typed.includes("xml")) return false;
  if (typed.startsWith("image/")) return true;
  return typed === "" && file.size > 0;
}

/** Pictures from a paste. A screenshot often sits in `items` while `files` is empty. */
export function blogPasteImages(data: PasteData | null): File[] {
  const files = clipboardFiles(data).filter(isBlogPasteImage);
  if (files.length > 0) return files.slice(0, PASTE_LIMIT);
  return filesFromHtmlImages(data?.getData?.("text/html") ?? "").slice(0, PASTE_LIMIT);
}

function blobFromCanvas(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality));
}

/** Some browsers announce an image and leave the paste event empty. The gesture can still read it. */
export async function readClipboardImages(): Promise<File[]> {
  if (typeof navigator === "undefined" || !window.isSecureContext || !navigator.clipboard?.read) return [];
  try {
    const items = await navigator.clipboard.read();
    const images: File[] = [];
    for (const item of items) {
      const type = item.types.find((entry) => entry.startsWith("image/") && !entry.includes("svg"));
      if (!type) continue;
      const blob = await item.getType(type);
      if (blob.size <= 0) continue;
      images.push(new File([blob], "screenshot.png", { type: blob.type || type }));
      if (images.length >= PASTE_LIMIT) break;
    }
    return images;
  } catch {
    return [];
  }
}

/** A clipboard picture larger than 2 MB becomes a JPEG that fits the article upload. */
export async function fitBlogImage(file: File): Promise<File> {
  const typed = file.type.toLowerCase();
  if (typed.includes("svg") || typed.includes("xml")) throw new Error("Нужен файл изображения.");
  if (typed.startsWith("image/") && file.size > 0 && file.size <= BLOG_IMAGE_BYTES) return file;
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") {
    throw new Error(file.size > BLOG_IMAGE_BYTES ? "Фото больше 2 МБ." : "Нужен файл изображения.");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(file.size > BLOG_IMAGE_BYTES ? "Фото больше 2 МБ." : "Нужен файл изображения.");
  }
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("Нужен файл изображения.");
  }
  let width = bitmap.width;
  let height = bitmap.height;
  const edge = Math.max(width, height);
  if (edge > 2560) {
    const scale = 2560 / edge;
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }
  let quality = 0.86;
  let blob: Blob | null = null;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    canvas.width = width;
    canvas.height = height;
    context.drawImage(bitmap, 0, 0, width, height);
    blob = await blobFromCanvas(canvas, quality);
    if (blob && blob.size > 0 && blob.size <= BLOG_IMAGE_BYTES) break;
    quality = Math.max(0.4, quality - 0.12);
    width = Math.max(1, Math.round(width * 0.8));
    height = Math.max(1, Math.round(height * 0.8));
  }
  bitmap.close();
  if (!blob || blob.size <= 0 || blob.size > BLOG_IMAGE_BYTES) throw new Error("Фото больше 2 МБ.");
  return new File([blob], "photo.jpg", { type: "image/jpeg" });
}
