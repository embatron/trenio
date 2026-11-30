import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import sharp from "sharp";

import { shrinkImage } from "@/lib/images/tinify";

const ROOT = path.join(process.cwd(), "data", "blog-comment-files");

function safeId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function commentImagePath(id: string, ext: string) {
  if (!safeId(id) || !/^(jpg|png|webp|gif)$/.test(ext)) throw new Error("bad comment image");
  const root = path.resolve(ROOT);
  const file = path.resolve(root, `${id}.${ext}`);
  if (!file.startsWith(root + path.sep)) throw new Error("bad comment image");
  return file;
}

export function commentImagePreviewPath(id: string) {
  if (!safeId(id)) throw new Error("bad comment image");
  const root = path.resolve(ROOT);
  const file = path.resolve(root, `${id}.preview.jpg`);
  if (!file.startsWith(root + path.sep)) throw new Error("bad comment image");
  return file;
}

export async function writeCommentImage(id: string, ext: string, bytes: Uint8Array) {
  const file = commentImagePath(id, ext);
  await mkdir(path.dirname(file), { recursive: true });
  const payload = await shrinkImage(Buffer.from(bytes));
  await writeFile(file, payload);
  const prepared = await sharp(Buffer.from(bytes), { failOn: "none", animated: false })
    .rotate()
    .resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 76, mozjpeg: true })
    .toBuffer();
  const preview = await shrinkImage(prepared);
  await writeFile(commentImagePreviewPath(id), preview);
}

export async function readCommentImage(id: string, ext: string) {
  return readFile(commentImagePath(id, ext));
}

export async function readCommentImagePreview(id: string) {
  return readFile(commentImagePreviewPath(id));
}

export async function removeCommentImage(id: string, ext: string) {
  if (!/^(jpg|png|webp|gif)$/.test(ext)) return;
  await unlink(commentImagePath(id, ext)).catch(() => undefined);
  await unlink(commentImagePreviewPath(id)).catch(() => undefined);
}
