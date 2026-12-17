import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

import { shrinkImage } from "@/lib/images/tinify";

const ROOT = path.join(process.cwd(), "data", "review-files");

function safeId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function reviewImagePath(id: string, ext: string) {
  if (!safeId(id) || !/^(jpg|png|webp|gif)$/.test(ext)) throw new Error("bad review image");
  const root = path.resolve(ROOT);
  const file = path.resolve(root, `${id}.${ext}`);
  if (!file.startsWith(root + path.sep)) throw new Error("bad review image");
  return file;
}

export function reviewImagePreviewPath(id: string) {
  if (!safeId(id)) throw new Error("bad review image");
  const root = path.resolve(ROOT);
  const file = path.resolve(root, `${id}.preview.jpg`);
  if (!file.startsWith(root + path.sep)) throw new Error("bad review image");
  return file;
}

export async function writeReviewImage(id: string, ext: string, bytes: Uint8Array) {
  const file = reviewImagePath(id, ext);
  await mkdir(path.dirname(file), { recursive: true });
  const payload = await shrinkImage(Buffer.from(bytes));
  await writeFile(file, payload);
  const prepared = await sharp(Buffer.from(bytes), { failOn: "none", animated: false })
    .rotate()
    .resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 76, mozjpeg: true })
    .toBuffer();
  const preview = await shrinkImage(prepared);
  await writeFile(reviewImagePreviewPath(id), preview);
  return payload.length;
}

export async function readReviewImage(id: string, ext: string) {
  return readFile(reviewImagePath(id, ext));
}

export async function readReviewImagePreview(id: string) {
  return readFile(reviewImagePreviewPath(id));
}

export async function removeReviewImage(id: string, ext: string) {
  if (!/^(jpg|png|webp|gif)$/.test(ext)) return;
  await unlink(reviewImagePath(id, ext)).catch(() => undefined);
  await unlink(reviewImagePreviewPath(id)).catch(() => undefined);
}
