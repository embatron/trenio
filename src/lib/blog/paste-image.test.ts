import assert from "node:assert/strict";
import test from "node:test";

import { blogPasteImages, fitBlogImage } from "@/lib/blog/paste-image";

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

test("a screenshot is taken from clipboard items when the file list is empty", () => {
  const file = new File([Uint8Array.from([1, 2, 3, 4])], "", { type: "image/png" });
  const found = blogPasteImages({
    files: [],
    items: [{ kind: "file", type: "image/png", getAsFile: () => file }],
  });
  assert.equal(found.length, 1);
  assert.equal(found[0]?.type, "image/png");
});

test("an svg file is not a blog picture", () => {
  const file = new File([Uint8Array.from([1])], "mark.svg", { type: "image/svg+xml" });
  const found = blogPasteImages({
    files: [file],
    items: [{ kind: "file", type: "image/svg+xml", getAsFile: () => file }],
  });
  assert.equal(found.length, 0);
});

test("plain text is not treated as a picture", () => {
  const found = blogPasteImages({
    files: [],
    items: [{ kind: "string", type: "text/plain", getAsFile: () => null }],
    getData: () => "абзац",
  });
  assert.equal(found.length, 0);
});

test("a data-url image in HTML is used when the file list is empty", () => {
  const found = blogPasteImages({
    files: [],
    items: [],
    getData: (type) => (type === "text/html" ? `<img src="${PNG}">` : ""),
  });
  assert.equal(found.length, 1);
  assert.equal(found[0]?.type, "image/png");
});

test("nine pictures is the most one paste inserts", () => {
  const files = Array.from({ length: 12 }, (_, index) => new File([Uint8Array.from([index + 1])], `${index}.png`, { type: "image/png" }));
  const found = blogPasteImages({ files, items: [] });
  assert.equal(found.length, 9);
});

test("a picture that already fits is left as it is", async () => {
  const file = new File([Uint8Array.from([1, 2, 3, 4])], "shot.png", { type: "image/png" });
  assert.equal(await fitBlogImage(file), file);
});

test("svg is refused before it is shrunk", async () => {
  const file = new File([Uint8Array.from([1])], "mark.svg", { type: "image/svg+xml" });
  await assert.rejects(fitBlogImage(file), /изображения/);
});
