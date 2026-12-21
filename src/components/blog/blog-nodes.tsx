import { Extension, Node, mergeAttributes, type Editor } from "@tiptap/core";
import type { ResolvedPos } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";

declare module "@tiptap/core" {
  interface Storage {
    blogEditorContext: { postId: string };
  }
}
import { Image } from "@tiptap/extension-image";
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { BlogEmbed } from "@/components/blog/blog-embed";
import { BlogFigures } from "@/components/blog/blog-figures";
import { CabinetModal } from "@/components/cabinet";
import { DialogCloseButton } from "@/components/dialog-close";
import { BLOG_IMAGE_BYTES, readBlogEmbed, type BlogImage } from "@/lib/blog/document";
import { uploadBlogImageFn } from "@/lib/blog/functions";

const IMAGE_NAME = /\.(jpe?g|png|webp|gif|avif|bmp|tiff?|heic|heif|jfif|apng)$/i;

export const blogEditorContext = Extension.create({
  name: "blogEditorContext",
  addStorage() {
    return { postId: "" };
  },
});

function cutBefore($pos: ResolvedPos) {
  if ($pos.parent.type.spec.isolating) return null;
  for (let depth = $pos.depth - 1; depth >= 0; depth -= 1) {
    if ($pos.index(depth) > 0) return $pos.doc.resolve($pos.before(depth + 1));
    if ($pos.node(depth).type.spec.isolating) break;
  }
  return null;
}

function cutAfter($pos: ResolvedPos) {
  if ($pos.parent.type.spec.isolating) return null;
  for (let depth = $pos.depth - 1; depth >= 0; depth -= 1) {
    const parent = $pos.node(depth);
    if ($pos.index(depth) + 1 < parent.childCount) return $pos.doc.resolve($pos.after(depth + 1));
    if (parent.type.spec.isolating) break;
  }
  return null;
}

function armAdjacentBlock(editor: Editor, direction: "backward" | "forward") {
  const { state, view } = editor;
  if (!state.selection.empty || state.selection instanceof NodeSelection) return false;
  const $head = state.selection.$head;
  if (!$head.parent.isTextblock || !view.endOfTextblock(direction, state)) return false;
  const backward = direction === "backward";
  const $cut = backward ? cutBefore($head) : cutAfter($head);
  if (!$cut) return false;
  const node = backward ? $cut.nodeBefore : $cut.nodeAfter;
  if (!node?.isAtom || !NodeSelection.isSelectable(node) || $cut.depth !== $head.depth - 1)
    return false;
  const pos = backward ? $cut.pos - node.nodeSize : $cut.pos;
  view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, pos)).scrollIntoView());
  return true;
}

export const blogBlockGuard = Extension.create({
  name: "blogBlockGuard",
  priority: 10,
  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => armAdjacentBlock(editor, "backward"),
      "Mod-Backspace": ({ editor }) => armAdjacentBlock(editor, "backward"),
      Delete: ({ editor }) => armAdjacentBlock(editor, "forward"),
      "Mod-Delete": ({ editor }) => armAdjacentBlock(editor, "forward"),
    };
  },
});

async function imageDataUrl(file: File) {
  if (file.size > BLOG_IMAGE_BYTES) throw new Error("Фото больше 2 МБ.");
  const typed = file.type.toLowerCase();
  if (typed.includes("svg") || typed.includes("xml")) throw new Error("Нужен файл изображения.");
  let subtype = "";
  if (typed.startsWith("image/")) subtype = typed.slice("image/".length);
  else {
    const ext = file.name.toLowerCase().match(IMAGE_NAME)?.[1] ?? "";
    subtype = ext === "jpg" || ext === "jfif" ? "jpeg" : ext === "tif" ? "tiff" : ext;
  }
  if (!subtype) throw new Error("Нужен файл изображения.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const step = 0x8000;
  for (let index = 0; index < bytes.length; index += step) {
    binary += String.fromCharCode(...bytes.subarray(index, index + step));
  }
  return `data:image/${subtype};base64,${btoa(binary)}`;
}

function postIdOf(editor: ReactNodeViewProps["editor"]) {
  const storage = editor.storage as { blogEditorContext?: { postId?: string } };
  return storage.blogEditorContext?.postId ?? "";
}

function RemoveIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16" />
      <path d="M9 7V5h6v2" />
      <path d="M6 7l1 13h10l1-13" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

function BlockFrame({
  hold,
  selected,
  onDelete,
  onEdit,
  children,
}: {
  hold?: boolean;
  selected?: boolean;
  onDelete: () => void;
  onEdit: () => void;
  children: ReactNode;
}) {
  const [confirm, setConfirm] = useState(false);
  const [armed, setArmed] = useState(false);
  const hot = hold || confirm || armed || selected;
  useEffect(() => {
    if (!confirm) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setConfirm(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirm]);
  return (
    <NodeViewWrapper
      className={hot ? "blog-editor__figures is-armed" : "blog-editor__figures"}
      contentEditable={false}
      data-drag-handle
      tabIndex={0}
      onClick={(event) => {
        const target = event.target as HTMLElement;
        if (target.closest(".blog-block-tools, .blog-block-edit, button, a, input, textarea"))
          return;
        setArmed((value) => !value);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        setConfirm(false);
        setArmed(false);
      }}
    >
      {children}
      <div className="blog-block-tools" contentEditable={false}>
        <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={onEdit}>
          Редактировать
        </button>
        <button
          type="button"
          className="is-icon"
          aria-label="Удалить блок"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setConfirm(true)}
        >
          <RemoveIcon />
        </button>
      </div>
      {confirm ? (
        <CabinetModal onClick={() => setConfirm(false)}>
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="blog-block-delete-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton onClick={() => setConfirm(false)} />
            <h2 id="blog-block-delete-title">Удалить блок?</h2>
            <p>Этот блок пропадёт из текста статьи.</p>
            <div className="cabinet-modal__actions">
              <button type="button" onClick={onDelete}>
                Удалить
              </button>
              <button
                type="button"
                className="cabinet-form__ghost"
                onClick={() => setConfirm(false)}
              >
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
    </NodeViewWrapper>
  );
}

function readImages(value: unknown): BlogImage[] {
  const source = typeof value === "string" ? safeParse(value) : value;
  if (!Array.isArray(source)) return [];
  return source.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as { src?: unknown; alt?: unknown };
    if (typeof row.src !== "string" || !row.src.startsWith("/media/blog/")) return [];
    return [{ src: row.src, alt: typeof row.alt === "string" ? row.alt : "" }];
  });
}

function safeParse(value: string) {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return [];
  }
}

function ImageView({ node, editor, selected, deleteNode, updateAttributes }: ReactNodeViewProps) {
  const src = typeof node.attrs.src === "string" ? node.attrs.src : "";
  const alt = typeof node.attrs.alt === "string" ? node.attrs.alt : "";
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState("");
  return (
    <BlockFrame
      hold={note.length > 0}
      selected={selected}
      onDelete={deleteNode}
      onEdit={() => input.current?.click()}
    >
      <figure className="blog-figure">
        <img src={src} alt={alt} />
      </figure>
      <input
        ref={input}
        hidden
        type="file"
        accept="image/*"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          void replaceImages(postIdOf(editor), [file])
            .then((images) => {
              const next = images[0];
              if (!next) return;
              updateAttributes({ src: next.src, alt });
              setNote("");
            })
            .catch((cause: unknown) =>
              setNote(cause instanceof Error ? cause.message : "Не удалось заменить фото."),
            );
        }}
      />
      {note ? <p className="blog-block-edit__note">{note}</p> : null}
    </BlockFrame>
  );
}

function CellIcon({ kind }: { kind: "edit" | "trash" }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {kind === "edit" ? (
        <path d="M12 20h8M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4 11.5-11.5z" />
      ) : (
        <>
          <path d="M4 7h16" />
          <path d="M9 7V5h6v2" />
          <path d="M6 7l1 13h10l1-13" />
          <path d="M10 11v6M14 11v6" />
        </>
      )}
    </svg>
  );
}

function GalleryView({
  node,
  editor,
  selected,
  deleteNode,
  updateAttributes,
  getPos,
}: ReactNodeViewProps) {
  const images = readImages(node.attrs.images);
  const layout = node.attrs.layout === "slider" ? "slider" : "tile";
  const allInput = useRef<HTMLInputElement>(null);
  const cellInput = useRef<HTMLInputElement>(null);
  const cellIndex = useRef(0);
  const [note, setNote] = useState("");
  const [drop, setDrop] = useState<number | null>(null);
  useEffect(() => {
    if (drop == null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setDrop(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drop]);

  function writeImages(next: BlogImage[]) {
    if (next.length >= 2) {
      updateAttributes({ images: next });
      return;
    }
    const pos = getPos();
    if (typeof pos !== "number") {
      if (next.length === 1) updateAttributes({ images: next });
      else deleteNode();
      return;
    }
    if (next.length === 1) {
      editor
        .chain()
        .insertContentAt(
          { from: pos, to: pos + node.nodeSize },
          { type: "image", attrs: { src: next[0].src, alt: next[0].alt } },
        )
        .run();
      return;
    }
    deleteNode();
  }

  const dropping = drop != null ? images[drop] : null;
  return (
    <BlockFrame
      hold={note.length > 0 || drop != null}
      selected={selected}
      onDelete={deleteNode}
      onEdit={() => allInput.current?.click()}
    >
      {layout === "tile" ? (
        <div className="blog-gallery" data-count={String(images.length)} contentEditable={false}>
          {images.map((image, index) => (
            <figure key={`${image.src}-${index}`} className="blog-gallery__cell">
              <img src={image.src} alt={image.alt} />
              <div className="blog-gallery__tools">
                <button
                  type="button"
                  aria-label="Заменить фото"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    cellIndex.current = index;
                    cellInput.current?.click();
                  }}
                >
                  <CellIcon kind="edit" />
                </button>
                <button
                  type="button"
                  aria-label="Удалить фото"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setDrop(index)}
                >
                  <CellIcon kind="trash" />
                </button>
              </div>
            </figure>
          ))}
        </div>
      ) : (
        <BlogFigures layout={layout} images={images} />
      )}
      <input
        ref={allInput}
        hidden
        type="file"
        accept="image/*"
        multiple
        onChange={(event) => {
          const files = [...(event.target.files ?? [])].slice(0, 9);
          event.target.value = "";
          if (files.length === 0) return;
          void replaceImages(postIdOf(editor), files)
            .then((next) => {
              if (next.length === 0) return;
              writeImages(next);
              setNote("");
            })
            .catch((cause: unknown) =>
              setNote(cause instanceof Error ? cause.message : "Не удалось заменить фото."),
            );
        }}
      />
      <input
        ref={cellInput}
        hidden
        type="file"
        accept="image/*"
        onChange={(event) => {
          const file = event.target.files?.[0];
          const index = cellIndex.current;
          event.target.value = "";
          if (!file) return;
          void replaceImages(postIdOf(editor), [file])
            .then((next) => {
              const stored = next[0];
              const current = images[index];
              if (!stored || !current) return;
              const copy = images.slice();
              copy[index] = { src: stored.src, alt: current.alt };
              updateAttributes({ images: copy });
              setNote("");
            })
            .catch((cause: unknown) =>
              setNote(cause instanceof Error ? cause.message : "Не удалось заменить фото."),
            );
        }}
      />
      {note ? <p className="blog-block-edit__note">{note}</p> : null}
      {dropping ? (
        <CabinetModal onClick={() => setDrop(null)}>
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="blog-cell-delete-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton onClick={() => setDrop(null)} />
            <h2 id="blog-cell-delete-title">Удалить фото?</h2>
            <p>
              {images.length > 2
                ? "Кадр пропадёт из плитки."
                : images.length === 2
                  ? "Кадр пропадёт из плитки. Оставшееся фото станет обычной картинкой."
                  : "Это фото пропадёт из текста."}
            </p>
            <div className="cabinet-modal__actions">
              <button
                type="button"
                onClick={() => {
                  writeImages(images.filter((_, index) => index !== drop));
                  setDrop(null);
                }}
              >
                Удалить
              </button>
              <button type="button" className="cabinet-form__ghost" onClick={() => setDrop(null)}>
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
    </BlockFrame>
  );
}

function EmbedView({ node, selected, deleteNode, updateAttributes }: ReactNodeViewProps) {
  const url = typeof node.attrs.url === "string" ? node.attrs.url : "";
  const type =
    node.type.name === "threads" ||
    node.type.name === "youtube" ||
    node.type.name === "tiktok" ||
    node.type.name === "instagram"
      ? node.type.name
      : "instagram";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(url);
  const [note, setNote] = useState("");
  return (
    <BlockFrame
      hold={editing}
      selected={selected}
      onDelete={deleteNode}
      onEdit={() => {
        setDraft(url);
        setNote("");
        setEditing(true);
      }}
    >
      <BlogEmbed type={type} url={url} />
      {editing ? (
        <form
          className="blog-block-edit"
          contentEditable={false}
          onSubmit={(event) => {
            event.preventDefault();
            const embed = readBlogEmbed(draft);
            if (!embed.ok || embed.type !== type) {
              setNote(embed.ok ? "Это адрес другой площадки." : embed.message);
              return;
            }
            updateAttributes({ url: embed.url });
            setEditing(false);
            setNote("");
          }}
        >
          <textarea
            value={draft}
            aria-label="Адрес публикации"
            onChange={(event) => {
              setDraft(event.target.value);
              setNote("");
            }}
          />
          {note ? <p>{note}</p> : null}
          <div>
            <button type="submit">Сохранить</button>
            <button type="button" onClick={() => setEditing(false)}>
              Отмена
            </button>
          </div>
        </form>
      ) : null}
    </BlockFrame>
  );
}

async function replaceImages(postId: string, files: File[]) {
  if (!postId) throw new Error("Не удалось заменить фото.");
  const images: BlogImage[] = [];
  for (const file of files) {
    const image = await imageDataUrl(file);
    const stored = await uploadBlogImageFn({ data: { id: postId, image } });
    images.push({ src: stored.path, alt: "" });
  }
  return images;
}

export const BlogEditorImage = Image.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
});

export const Gallery = Node.create({
  name: "gallery",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      images: {
        default: [],
        renderHTML: (attributes) => ({ "data-images": JSON.stringify(attributes.images ?? []) }),
        parseHTML: (element) => readImages(element.getAttribute("data-images")),
      },
      layout: {
        default: "tile",
        renderHTML: (attributes) => ({
          "data-layout": attributes.layout === "slider" ? "slider" : "tile",
        }),
        parseHTML: (element) =>
          element.getAttribute("data-layout") === "slider" ? "slider" : "tile",
      },
    };
  },
  parseHTML() {
    return [{ tag: "figure[data-gallery]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["figure", mergeAttributes(HTMLAttributes, { "data-gallery": "true" })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(GalleryView);
  },
});

function embedNode(name: "instagram" | "threads" | "youtube" | "tiktok") {
  return Node.create({
    name,
    group: "block",
    atom: true,
    draggable: true,
    addAttributes() {
      return { url: { default: "" } };
    },
    parseHTML() {
      return [{ tag: `figure[data-${name}]` }];
    },
    renderHTML({ HTMLAttributes }) {
      return [
        "figure",
        mergeAttributes(HTMLAttributes, { [`data-${name}`]: HTMLAttributes.url || "" }),
      ];
    },
    addNodeView() {
      return ReactNodeViewRenderer(EmbedView);
    },
  });
}

export const InstagramEmbed = embedNode("instagram");
export const ThreadsEmbed = embedNode("threads");
export const YoutubeEmbed = embedNode("youtube");
export const TiktokEmbed = embedNode("tiktok");
