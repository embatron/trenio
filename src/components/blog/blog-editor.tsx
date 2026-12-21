import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extension-placeholder";
import { StarterKit } from "@tiptap/starter-kit";
import type { JSONContent } from "@tiptap/core";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { InstagramIcon, ThreadsIcon, TiktokIcon, YoutubeIcon } from "@/components/brand-icons";
import { CabinetModal } from "@/components/cabinet";
import { DialogCloseButton } from "@/components/dialog-close";
import { BlogTagField } from "@/components/blog/blog-tag-field";
import { blogMentionExtension, mentionQuery } from "@/components/blog/blog-mentions";
import { BlogMentionList, TrainerMention } from "@/components/blog/blog-mention-ui";
import { suggestBlogMentions, type BlogMention } from "@/lib/blog/mention-suggest";
import {
  BlogEditorImage,
  Gallery,
  InstagramEmbed,
  ThreadsEmbed,
  TiktokEmbed,
  YoutubeEmbed,
  blogBlockGuard,
  blogEditorContext,
} from "@/components/blog/blog-nodes";
import { deleteOwnBlogDraftFn, saveOwnBlogPostFn, uploadBlogImageFn } from "@/lib/blog/functions";
import type { BlogTagChoice } from "@/lib/blog/tags";
import { blogPasteImages, fitBlogImage, readClipboardImages } from "@/lib/blog/paste-image";
import { clipboardSuggestsImage } from "@/lib/messages/clipboard-images";
import {
  BLOG_IMAGE_BYTES,
  blogDekFromDocument,
  blogSectionChoices,
  blogSectionSlug,
  blogDocumentToTiptap,
  coverFocusValue,
  readBlogEmbed,
  readCoverFocus,
  publishBlockReason,
  tiptapToBlogDocument,
  type BlogDocument,
} from "@/lib/blog/document";
import type { OwnBlogPost } from "@/lib/blog/service";

function readError(error: unknown) {
  return error instanceof Error && error.message ? error.message : "Не удалось сохранить статью.";
}

function SectionChevron() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function SectionField({
  section,
  locked,
  onChange,
}: {
  section: string;
  locked: boolean;
  onChange: (section: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [general, setGeneral] = useState<"empty" | "other">("empty");
  const sports = blogSectionChoices();
  const current = section
    ? (sports.find((item) => item.slug === section)?.label ?? "Не указано")
    : general === "other"
      ? "Другое"
      : "Не указано";
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const choose = (next: string, kind: "empty" | "other" | "section") => {
    setGeneral(kind === "other" ? "other" : "empty");
    onChange(kind === "section" ? next : "");
    setOpen(false);
  };
  return (
    <div className="blog-editor__field blog-editor__section" ref={root}>
      <span id="blog-section-label">В каком разделе опубликовать</span>
      <p className="blog-editor__hint" id="blog-section-hint">Раздел — для публикации.</p>
      <button
        type="button"
        className={open ? "blog-editor__category is-open" : "blog-editor__category"}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby="blog-section-label"
        aria-describedby="blog-section-hint"
        disabled={locked}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{current}</span>
        <SectionChevron />
      </button>
      {open ? (
        <div
          className="blog-editor__section-menu"
          role="listbox"
          aria-labelledby="blog-section-label"
        >
          <ul>
            <li>
              <button
                type="button"
                role="option"
                aria-selected={!section && general === "empty"}
                className={!section && general === "empty" ? "is-on" : undefined}
                onClick={() => choose("", "empty")}
              >
                Не указано
              </button>
            </li>
            {sports.map((item) => (
              <li key={item.slug}>
                <button
                  type="button"
                  role="option"
                  aria-selected={section === item.slug}
                  className={section === item.slug ? "is-on" : undefined}
                  onClick={() => choose(item.slug, "section")}
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            role="option"
            aria-selected={!section && general === "other"}
            className={!section && general === "other" ? "is-tail is-on" : "is-tail"}
            onClick={() => choose("", "other")}
          >
            Другое
          </button>
        </div>
      ) : null}
    </div>
  );
}

const IMAGE_NAME = /\.(jpe?g|png|webp|gif|avif|bmp|tiff?|heic|heif|jfif|apng)$/i;
const TABLE_RULE = /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/;

function markdownTableCells(line: string) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

/** A GitHub pipe table becomes an HTML table the editor can store. */
function markdownTableHtml(plain: string) {
  const lines = plain
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2 || !lines.every((line) => line.includes("|")) || !TABLE_RULE.test(lines[1]))
    return "";
  const escape = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const row = (cells: string[], tag: "th" | "td") =>
    `<tr>${cells.map((cell) => `<${tag}>${escape(cell)}</${tag}>`).join("")}</tr>`;
  const head = markdownTableCells(lines[0]);
  const body = lines.slice(2).map(markdownTableCells);
  return `<table><thead>${row(head, "th")}</thead><tbody>${body.map((cells) => row(cells, "td")).join("")}</tbody></table>`;
}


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

function Stroke({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

function EditorTool({
  label,
  on,
  onClick,
  children,
}: {
  label: string;
  on?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={on ? "is-on" : undefined}
      aria-label={label}
      title={label}
      aria-pressed={on || undefined}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function currentDocument(editor: Editor | null, postId: string, fallback: BlogDocument) {
  if (!editor) return fallback;
  return tiptapToBlogDocument(editor.getJSON(), postId);
}

export function BlogEditor({
  post,
  people = [],
  catalog = [],
}: {
  post: OwnBlogPost;
  people?: BlogMention[];
  catalog?: BlogTagChoice[];
}) {
  const changePending = post.submission === "pending";
  const changeRejected = post.submission === "rejected";
  const locked = post.status === "pending" || changePending;
  const router = useRouter();
  const editorRef = useRef<Editor | null>(null);
  const openingDek = blogDekFromDocument(post.document);
  const dekFollows = useRef(post.dek.trim() === "" || post.dek.trim() === openingDek);
  const [title, setTitle] = useState(post.title);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const dekRef = useRef<HTMLTextAreaElement>(null);
  const [dek, setDek] = useState(dekFollows.current ? openingDek : post.dek);
  const [wide, setWide] = useState(false);
  const [coverAsk, setCoverAsk] = useState(false);
  const [draftAsk, setDraftAsk] = useState(false);
  const [ask, setAsk] = useState<null | "save" | "publish" | "unpublish">(null);
  const [block, setBlock] = useState("");
  const [cover, setCover] = useState(post.coverPath);
  const [focus, setFocus] = useState(() => readCoverFocus(post.coverFocus));
  const [dragFocus, setDragFocus] = useState<{ x: number; y: number } | null>(null);
  const [moving, setMoving] = useState(false);
  const [tags, setTags] = useState(post.tags);
  const [section, setSection] = useState(() => blogSectionSlug(post.categorySlug));
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkHref, setLinkHref] = useState("https://");
  const [linkError, setLinkError] = useState("");
  const [embedOpen, setEmbedOpen] = useState<"instagram" | "threads" | "youtube" | "tiktok" | null>(
    null,
  );
  const [embedNote, setEmbedNote] = useState("");
  const [embedText, setEmbedText] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [tick, setTick] = useState(0);
  const saved = useRef("");
  const saveSerial = useRef(0);
  const persistRef = useRef<
    (
      intent: "save" | "publish" | "unpublish",
      quiet?: boolean,
      patch?: { cover?: string; focus?: string },
    ) => void
  >(() => undefined);
  const coverInput = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    for (const node of [titleRef.current, dekRef.current]) {
      if (!node) continue;
      node.style.height = "auto";
      node.style.height = `${node.scrollHeight}px`;
    }
  }, [title, dek]);
  const imageInput = useRef<HTMLInputElement>(null);
  const pasteRef = useRef<(files: File[]) => void>(() => undefined);

  const editor = useEditor(
    {
      immediatelyRender: false,
      extensions: [
        StarterKit.configure({
          heading: { levels: [2, 3] },
          code: false,
          codeBlock: false,
          horizontalRule: false,
          strike: false,
          underline: false,
          link: { openOnClick: false, autolink: true },
        }),
        blogEditorContext,
        blogBlockGuard,
        TableKit.configure({
          table: { resizable: false, renderWrapper: true },
        }),
        BlogEditorImage.configure({ inline: false, allowBase64: false }),
        Placeholder.configure({ placeholder: "Текст статьи" }),
        Gallery,
        InstagramEmbed,
        ThreadsEmbed,
        YoutubeEmbed,
        TiktokEmbed,
        TrainerMention.configure({ people }),
        blogMentionExtension(people.map((person) => person.nick)),
      ],
      content: blogDocumentToTiptap(post.document) as JSONContent,
      editorProps: {
        handlePaste(_view, event) {
          if (!editorRef.current?.isEditable) return false;
          const data = event.clipboardData;
          const images = blogPasteImages(data);
          if (images.length > 0) {
            pasteRef.current(images);
            return true;
          }
          const plain = data?.getData("text/plain") ?? "";
          const types = [...(data?.types ?? [])];
          if (clipboardSuggestsImage(types) && plain.trim() === "") {
            void readClipboardImages().then((files) => {
              if (files.length > 0) pasteRef.current(files);
              else setError("Не получилось прочитать картинку из буфера.");
            });
            return true;
          }
          const table = markdownTableHtml(plain);
          const html = data?.getData("text/html") ?? "";
          if (table && !/<table[\s>]/i.test(html) && editorRef.current) {
            editorRef.current.chain().focus().insertContent(table).run();
            return true;
          }
          const embed = readBlogEmbed(plain);
          const current = editorRef.current;
          if (!embed.ok || !current) return false;
          current
            .chain()
            .focus()
            .insertContent({ type: embed.type, attrs: { url: embed.url } })
            .run();
          setEmbedNote(embed.note);
          return true;
        },
      },
      onCreate: ({ editor: created }) => {
        created.storage.blogEditorContext.postId = post.id;
      },
      onUpdate: () => setTick((value) => value + 1),
    },
    [post.id, people.map((person) => person.nick).join(",")],
  );
  editorRef.current = editor;
  const autoDek = blogDekFromDocument(
    editor ? tiptapToBlogDocument(editor.getJSON(), post.id) : post.document,
  );
  useEffect(() => {
    if (dekFollows.current) setDek(autoDek);
  }, [autoDek]);
  useEffect(() => {
    if (!linkOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLinkOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [linkOpen]);
  useEffect(() => {
    if (!embedOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setEmbedOpen(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [embedOpen]);
  useEffect(() => {
    if (!coverAsk && !draftAsk && !ask) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || pending) return;
      setCoverAsk(false);
      setDraftAsk(false);
      setAsk(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [coverAsk, draftAsk, ask, pending]);
  useEffect(() => {
    if (!wide) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("[role='dialog']")) return;
      setWide(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [wide]);

  async function upload(file: File) {
    const image = await imageDataUrl(file);
    const stored = await uploadBlogImageFn({ data: { id: post.id, image } });
    return stored.path;
  }

  pasteRef.current = (files) => {
    const current = editorRef.current;
    if (!current?.isEditable) return;
    const at = current.state.selection.from;
    setError("");
    void (async () => {
      const images: { src: string; alt: string }[] = [];
      for (const file of files) images.push({ src: await upload(await fitBlogImage(file)), alt: "" });
      const live = editorRef.current;
      if (!live?.isEditable || images.length === 0) return;
      const pos = Math.min(at, live.state.doc.content.size);
      const placed = live
        .chain()
        .focus()
        .insertContentAt(
          pos,
          images.map((attrs) => ({ type: "image", attrs })),
        )
        .run();
      if (placed) persistRef.current("save", true);
    })().catch((cause) => setError(readError(cause)));
  };

  function pickImages(scheme: "image" | "tile") {
    const input = imageInput.current;
    if (!input) return;
    input.multiple = scheme !== "image";
    input.dataset.scheme = scheme;
    input.click();
  }

  function clearCover() {
    setCover("");
    setFocus({ x: 50, y: 50 });
    setDragFocus(null);
    persistRef.current("save", true, { cover: "", focus: "50 50" });
  }

  function beginCoverMove(event: React.PointerEvent<HTMLDivElement>) {
    if (locked || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button")) return;
    event.preventDefault();
    const frame = event.currentTarget.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const origin = focus;
    const point = (clientX: number, clientY: number) =>
      readCoverFocus(
        `${origin.x - ((clientX - startX) / Math.max(frame.width, 1)) * 100} ${origin.y - ((clientY - startY) / Math.max(frame.height, 1)) * 100}`,
      );
    setMoving(true);
    setDragFocus(origin);
    const node = event.currentTarget;
    node.setPointerCapture(event.pointerId);
    const move = (ev: PointerEvent) => setDragFocus(point(ev.clientX, ev.clientY));
    const up = (ev: PointerEvent) => {
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerup", up);
      const next = point(ev.clientX, ev.clientY);
      setDragFocus(null);
      setMoving(false);
      setFocus((current) =>
        current.x === Math.round(next.x) && current.y === Math.round(next.y)
          ? current
          : { x: Math.round(next.x), y: Math.round(next.y) },
      );
    };
    node.addEventListener("pointermove", move);
    node.addEventListener("pointerup", up);
  }

  async function persist(
    intent: "save" | "publish" | "unpublish",
    quiet = false,
    patch?: { cover?: string; focus?: string },
  ) {
    if (!editor || locked) return;
    const serial = ++saveSerial.current;
    const coverPath = patch?.cover ?? cover;
    const coverFocus = patch?.focus ?? coverFocusValue(focus.x, focus.y);
    const doc = editor.getJSON();
    const tagLabels = tags.map((tag) => tag.label);
    setPending(true);
    if (!quiet) setError("");
    try {
      const savedPost = await saveOwnBlogPostFn({
        data: {
          id: post.id,
          title,
          dek,
          coverPath,
          coverFocus: coverPath ? coverFocus : "50 50",
          tags: tagLabels,
          section,
          editor: doc,
          intent,
        },
      });
      if (serial !== saveSerial.current) return null;
      const labels = (savedPost.tags ?? tags).map((tag) => tag.label);
      if (savedPost.tags) setTags(savedPost.tags);
      saved.current = JSON.stringify({
        title,
        dek,
        cover: coverPath,
        focus: coverPath ? coverFocus : "50 50",
        tags: labels,
        section,
        doc,
      });
      setNote(
        intent === "publish"
          ? savedPost.held
            ? "Изменения отправлены на модерацию. На сайте остаётся прежняя статья."
            : "Заявка отправлена на модерацию."
          : intent === "unpublish"
            ? "Статья возвращена в черновик."
            : post.status === "published"
              ? "Правки сохранены. На сайте прежняя статья."
              : "Сохранено.",
      );
      if (intent !== "save") await router.invalidate();
      return savedPost;
    } catch (cause) {
      if (serial !== saveSerial.current) return null;
      setError(readError(cause));
      return null;
    } finally {
      if (serial === saveSerial.current) setPending(false);
    }
  }
  persistRef.current = persist;

  useEffect(() => {
    editor?.setEditable(!locked);
  }, [editor, locked]);
  useEffect(() => {
    if (!editor || locked) return;
    const snapshot = JSON.stringify({
      title,
      dek,
      cover,
      focus: cover ? coverFocusValue(focus.x, focus.y) : "50 50",
      tags: tags.map((tag) => tag.label),
      section,
      doc: editor.getJSON(),
    });
    if (!saved.current) {
      saved.current = snapshot;
      return;
    }
    if (snapshot === saved.current) return;
    const timer = window.setTimeout(() => {
      persistRef.current("save", true);
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [title, dek, cover, focus, tags, section, tick, editor, locked]);

  const reason = publishBlockReason({
    isTrainer: true,
    confirmed: post.confirmed,
    pagePublished: post.pagePublished,
    title,
    document: currentDocument(editor, post.id, post.document),
  });
  const beforeCaret = editor
    ? editor.state.doc.textBetween(
        Math.max(0, editor.state.selection.from - 80),
        editor.state.selection.from,
        "\n",
        "\n",
      )
    : "";
  const query = locked ? null : mentionQuery(beforeCaret);
  const suggestions = query == null ? [] : suggestBlogMentions(query, people);
  function draftSnapshot() {
    if (!editor) return "";
    return JSON.stringify({
      title,
      dek,
      cover,
      focus: cover ? coverFocusValue(focus.x, focus.y) : "50 50",
      tags: tags.map((tag) => tag.label),
      section,
      doc: editor.getJSON(),
    });
  }

  async function openPreview() {
    if (!locked && draftSnapshot() !== saved.current) {
      const savedPost = await persist("save", true);
      if (!savedPost) return;
    }
    await router.navigate({ to: "/blog/preview/$postId", params: { postId: post.id } });
  }

  const statusLabel =
    post.status === "published"
      ? "Опубликовано"
      : post.status === "pending"
        ? "На модерации"
        : post.status === "rejected"
          ? "Не прошла модерацию"
          : post.status === "hidden"
            ? "Скрыта сотрудником"
            : "Черновик";

  const statusTone =
    post.status === "published" ||
    post.status === "pending" ||
    post.status === "rejected" ||
    post.status === "hidden"
      ? post.status
      : "draft";

  const page = (
    <div className={`blog-editor${wide ? " is-page" : ""}${locked ? " is-locked" : ""}`}>
      <div className="blog-editor__status">
        <span className={`cabinet-status cabinet-status--${statusTone}`}>{statusLabel}</span>
        {changePending ? (
          <span className="cabinet-status cabinet-status--pending">Изменения на модерации</span>
        ) : null}
        {changeRejected ? (
          <span className="cabinet-status cabinet-status--rejected">Изменения не прошли</span>
        ) : null}
        {pending || note ? <span>{pending ? "Сохранение…" : note}</span> : null}
      </div>
      <div className="blog-editor__cover-wrap">
        <p className="cabinet-note">Обложка 16:10, лучше 1600×1000. На статье края обрезаются.</p>
        {cover ? (
          <div
            className={`blog-editor__cover has-photo${moving ? " is-moving" : ""}`}
            onPointerDown={beginCoverMove}
          >
            <img
              src={cover}
              alt=""
              draggable={false}
              style={{
                objectPosition: `${(dragFocus ?? focus).x}% ${(dragFocus ?? focus).y}%`,
              }}
            />
            {locked ? null : (
              <>
                <span className="blog-editor__cover-move" aria-hidden="true">
                  <Stroke>
                    <path d="M12 2v20M2 12h20" />
                    <path d="m12 2 3 3M12 2l-3 3M12 22l3-3M12 22l-3-3" />
                    <path d="m2 12 3-3M2 12l3 3M22 12l-3-3M22 12l-3 3" />
                  </Stroke>
                </span>
                <div className="blog-editor__cover-actions">
                  <button type="button" onClick={() => coverInput.current?.click()}>
                    Заменить изображение
                  </button>
                  <button
                    type="button"
                    className="is-icon"
                    aria-label="Удалить обложку"
                    onClick={() => setCoverAsk(true)}
                  >
                    <Stroke>
                      <path d="M4 7h16" />
                      <path d="M9 7V5h6v2" />
                      <path d="M6 7l1 13h10l1-13" />
                      <path d="M10 11v6M14 11v6" />
                    </Stroke>
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <label className="blog-editor__cover" htmlFor={locked ? undefined : `blog-cover-${post.id}`}>
            <span className="blog-editor__cover-copy">
              <Stroke>
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="m3 15 5-4 4 3 3-2 6 5" />
                <circle cx="8.5" cy="9" r="1" />
              </Stroke>
              <strong>{locked ? "Обложка не выбрана" : "Загрузить обложку"}</strong>
            </span>
          </label>
        )}
        <input
          id={`blog-cover-${post.id}`}
          className="blog-editor__cover-file"
          ref={coverInput}
          type="file"
          accept="image/*"
          disabled={locked}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            void upload(file)
              .then((path) => {
                setCover(path);
                setFocus({ x: 50, y: 50 });
                setDragFocus(null);
                persistRef.current("save", true, { cover: path, focus: "50 50" });
              })
              .catch((cause) => setError(readError(cause)));
          }}
        />
      </div>
      <label className="blog-editor__field">
        <span className="blog-editor__label">Заголовок</span>
        <textarea
          ref={titleRef}
          className="blog-editor__title"
          value={title}
          placeholder="О чём статья"
          maxLength={180}
          rows={1}
          readOnly={locked}
          onChange={(event) => setTitle(event.target.value.replace(/[\r\n]+/g, " "))}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}
        />
      </label>
      <SectionField
        section={section}
        locked={locked}
        onChange={(next) => setSection(blogSectionSlug(next))}
      />
      <BlogTagField catalog={catalog} selected={tags} onChange={setTags} locked={locked} />
      <div className="blog-editor__sheet">
        <div className="blog-editor__bar" role="toolbar" aria-label="Оформление">
          <EditorTool
            label="Жирный"
            on={editor?.isActive("bold")}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <Stroke>
              <path d="M7 5h6a3.5 3.5 0 0 1 0 7H7z" />
              <path d="M7 12h7a3.5 3.5 0 0 1 0 7H7z" />
            </Stroke>
          </EditorTool>
          <EditorTool
            label="Курсив"
            on={editor?.isActive("italic")}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            <Stroke>
              <path d="M19 4h-9M14 20H5M15 4 9 20" />
            </Stroke>
          </EditorTool>
          <EditorTool
            label="Ссылка"
            on={linkOpen || editor?.isActive("link")}
            onClick={() => {
              const current = editor?.getAttributes("link").href;
              setLinkHref(typeof current === "string" && current ? current : "https://");
              setLinkError("");
              setLinkOpen(true);
            }}
          >
            <Stroke>
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </Stroke>
          </EditorTool>
          <EditorTool
            label="Подзаголовок"
            on={editor?.isActive("heading", { level: 2 })}
            onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
          >
            <Stroke>
              <path d="M5 4v16M19 4v16M5 12h14" />
            </Stroke>
          </EditorTool>
          <EditorTool
            label="Цитата"
            on={editor?.isActive("blockquote")}
            onClick={() => editor?.chain().focus().toggleBlockquote().run()}
          >
            <Stroke>
              <path d="M10 8H6v4a4 4 0 0 0 4 4M18 8h-4v4a4 4 0 0 0 4 4" />
            </Stroke>
          </EditorTool>
          <EditorTool
            label="Таблица"
            on={editor?.isActive("table")}
            onClick={() =>
              editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
            }
          >
            <Stroke>
              <rect x="3" y="4" width="18" height="16" rx="1.5" />
              <path d="M3 9h18M3 14h18M9 4v16M15 4v16" />
            </Stroke>
          </EditorTool>
          <EditorTool
            label="Список"
            on={editor?.isActive("bulletList")}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
          >
            <Stroke>
              <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
            </Stroke>
          </EditorTool>
          <span className="blog-editor__bar-gap" />
          <EditorTool label="Изображение" onClick={() => pickImages("image")}>
            <Stroke>
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <circle cx="8.5" cy="9" r="1.5" />
              <path d="m3 16 5-4 3.5 3.5L15.5 11 21 16" />
            </Stroke>
          </EditorTool>
          <EditorTool label="Плитка" onClick={() => pickImages("tile")}>
            <Stroke>
              <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
              <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
              <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
              <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
            </Stroke>
          </EditorTool>
          <EditorTool
            label="Instagram"
            on={embedOpen === "instagram"}
            onClick={() => {
              setEmbedOpen("instagram");
              setEmbedText("");
              setEmbedNote("");
            }}
          >
            <InstagramIcon />
          </EditorTool>
          <EditorTool
            label="Threads"
            on={embedOpen === "threads"}
            onClick={() => {
              setEmbedOpen("threads");
              setEmbedText("");
              setEmbedNote("");
            }}
          >
            <ThreadsIcon />
          </EditorTool>
          <EditorTool
            label="YouTube"
            on={embedOpen === "youtube"}
            onClick={() => {
              setEmbedOpen("youtube");
              setEmbedText("");
              setEmbedNote("");
            }}
          >
            <YoutubeIcon />
          </EditorTool>
          <EditorTool
            label="TikTok"
            on={embedOpen === "tiktok"}
            onClick={() => {
              setEmbedOpen("tiktok");
              setEmbedText("");
              setEmbedNote("");
            }}
          >
            <TiktokIcon />
          </EditorTool>
          <span className="blog-editor__wide">
            <EditorTool
              label={wide ? "Обычный вид" : "На всю страницу"}
              on={wide}
              onClick={() => setWide((value) => !value)}
            >
              {wide ? (
                <Stroke>
                  <path d="M10 4H4v6M4 4l7 7M14 4h6v6M20 4l-7 7M14 20h6v-6M20 20l-7-7M10 20H4v-6M4 20l7-7" />
                </Stroke>
              ) : (
                <Stroke>
                  <path d="M9 4H4v5M4 4l6 6M15 4h5v5M20 4l-6 6M15 20h5v-5M20 20l-6-6M9 20H4v-5M4 20l6-6" />
                </Stroke>
              )}
            </EditorTool>
          </span>
        </div>
        {linkOpen ? (
          <CabinetModal onClick={() => setLinkOpen(false)}>
            <form
              className="cabinet-modal__card blog-link-dialog"
              role="dialog"
              aria-modal="true"
              aria-label="Ссылка"
              onClick={(event) => event.stopPropagation()}
              onSubmit={(event) => {
                event.preventDefault();
                const href = linkHref.trim();
                if (!/^https:\/\//i.test(href)) {
                  setLinkError("Ссылка должна начинаться с https://");
                  return;
                }
                editor?.chain().focus().extendMarkRange("link").setLink({ href }).run();
                setLinkOpen(false);
              }}
            >
              <DialogCloseButton onClick={() => setLinkOpen(false)} />
              <input
                autoFocus
                value={linkHref}
                inputMode="url"
                aria-label="Адрес ссылки"
                onChange={(event) => {
                  setLinkHref(event.target.value);
                  setLinkError("");
                }}
              />
              {linkError ? <p className="blog-link-dialog__error">{linkError}</p> : null}
              <div className="blog-link-dialog__actions">
                <button type="button" onClick={() => setLinkOpen(false)}>
                  Отмена
                </button>
                <button type="submit" className="is-primary">
                  Вставить
                </button>
              </div>
            </form>
          </CabinetModal>
        ) : null}
        {embedOpen ? (
          <CabinetModal onClick={() => setEmbedOpen(null)}>
            <form
              className="cabinet-modal__card blog-link-dialog"
              role="dialog"
              aria-modal="true"
              aria-label={
                embedOpen === "instagram"
                  ? "Instagram"
                  : embedOpen === "threads"
                    ? "Threads"
                    : embedOpen === "tiktok"
                      ? "TikTok"
                      : "YouTube"
              }
              onClick={(event) => event.stopPropagation()}
              onSubmit={(event) => {
                event.preventDefault();
                const embed = readBlogEmbed(embedText);
                if (!embed.ok || embed.type !== embedOpen) {
                  setEmbedNote(embed.ok ? "Это адрес другой площадки." : embed.message);
                  return;
                }
                editor
                  ?.chain()
                  .focus()
                  .insertContent({ type: embed.type, attrs: { url: embed.url } })
                  .run();
                setEmbedOpen(null);
                setEmbedText("");
                setEmbedNote(embed.note);
              }}
            >
              <DialogCloseButton onClick={() => setEmbedOpen(null)} />
              <textarea
                autoFocus
                value={embedText}
                placeholder="https://"
                aria-label="Адрес публикации"
                onChange={(event) => {
                  setEmbedText(event.target.value);
                  setEmbedNote("");
                }}
              />
              {embedNote ? <p className="blog-link-dialog__error">{embedNote}</p> : null}
              <div className="blog-link-dialog__actions">
                <button type="button" onClick={() => setEmbedOpen(null)}>
                  Отмена
                </button>
                <button type="submit" className="is-primary">
                  Вставить
                </button>
              </div>
            </form>
          </CabinetModal>
        ) : null}
        {embedNote && !embedOpen ? <p className="blog-editor__embed-note">{embedNote}</p> : null}
        <input
          ref={imageInput}
          hidden
          type="file"
          accept="image/*"
          disabled={locked}
          onChange={(event) => {
            const scheme = event.target.dataset.scheme === "tile" ? "tile" : "image";
            const files = [...(event.target.files ?? [])].slice(0, scheme === "image" ? 1 : 9);
            event.target.value = "";
            if (files.length === 0 || !editor) return;
            void (async () => {
              const images = [];
              for (const file of files) images.push({ src: await upload(file), alt: "" });
              const first = images[0];
              if (!first) return;
              const placed =
                images.length < 2
                  ? editor.chain().focus().setImage({ src: first.src, alt: "" }).run()
                  : editor
                      .chain()
                      .focus()
                      .insertContent({ type: "gallery", attrs: { images, layout: "tile" } })
                      .run();
              if (placed) persistRef.current("save", true);
            })().catch((cause) => setError(readError(cause)));
          }}
        />
        <div className="blog-editor__surface">
          <BlogMentionList
            people={suggestions}
            style={
              editor && suggestions.length > 0
                ? (() => {
                    const caret = editor.view.coordsAtPos(editor.state.selection.from);
                    return {
                      position: "fixed",
                      top: caret.bottom + 4,
                      left: Math.max(8, Math.min(caret.left, window.innerWidth - 372)),
                      zIndex: 40,
                    };
                  })()
                : undefined
            }
            onPick={(person) => {
              if (!editor) return;
              const from = editor.state.selection.from;
              const start = from - (query ?? "").length - 1;
              if (start < 0) return;
              editor
                .chain()
                .focus()
                .insertContentAt({ from: start, to: from }, [
                  { type: "trainerMention", attrs: { nick: person.nick } },
                  { type: "text", text: " " },
                ])
                .run();
            }}
          />
          <EditorContent editor={editor} />
        </div>
      </div>
      <label className="blog-editor__field">
        <span>
          <span className="blog-editor__dek-name">Коротко</span>
          {locked || dekFollows.current ? null : (
            <button
              type="button"
              className="blog-editor__dek-reset"
              onClick={() => {
                dekFollows.current = true;
                setDek(autoDek);
              }}
            >
              Собрать из текста
            </button>
          )}
        </span>
        <textarea
          ref={dekRef}
          className="blog-editor__dek"
          rows={1}
          value={dek}
          maxLength={400}
          aria-label="Коротко"
          readOnly={locked}
          onChange={(event) => {
            const next = event.target.value;
            dekFollows.current = next.trim() !== "" && next.trim() === autoDek.trim();
            setDek(next);
          }}
        />
      </label>
      {error ? (
        <p className="blog-editor__error" role="alert">
          {error}
        </p>
      ) : null}
      {post.status === "hidden" ? (
        <p className="blog-editor__error">
          Статью скрыл сотрудник. Публикация откроется, когда он вернёт её.
        </p>
      ) : null}
      {post.status === "rejected" && post.moderationNote ? (
        <p className="blog-editor__error">{post.moderationNote}</p>
      ) : null}
      {changePending ? (
        <p className="blog-editor__error">
          На сайте остаётся прежняя статья. Изменения у сотрудника, править их нельзя.
        </p>
      ) : null}
      {changeRejected && post.moderationNote ? (
        <p className="blog-editor__error">
          На сайте прежняя статья. Эти изменения не прошли модерацию: {post.moderationNote}
        </p>
      ) : null}
      <div className="blog-editor__actions">
        {locked ? null : (
          <>
            <button type="button" disabled={pending} onClick={() => setAsk("save")}>
              {post.status === "published" ? "Сохранить" : "Сохранить черновик"}
            </button>
            <button
              type="button"
              className="is-primary"
              disabled={pending || post.status === "hidden"}
              onClick={() => {
                if (reason) {
                  setBlock(reason);
                  return;
                }
                setAsk("publish");
              }}
            >
              Опубликовать
            </button>
            {post.status === "published" ? (
              <button type="button" disabled={pending} onClick={() => setAsk("unpublish")}>
                Снять с публикации
              </button>
            ) : null}
            {post.status === "draft" ? (
              <button
                type="button"
                className="is-icon"
                aria-label="Удалить черновик"
                disabled={pending}
                onClick={() => setDraftAsk(true)}
              >
                <Stroke>
                  <path d="M4 7h16" />
                  <path d="M9 7V5h6v2" />
                  <path d="M6 7l1 13h10l1-13" />
                  <path d="M10 11v6M14 11v6" />
                </Stroke>
              </button>
            ) : null}
          </>
        )}
        <button type="button" disabled={pending} onClick={() => void openPreview()}>
          Посмотреть как получилось
        </button>
      </div>
      {block ? (
        <CabinetModal onClick={() => setBlock("")}>
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="blog-block-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton onClick={() => setBlock("")} />
            <h2 id="blog-block-title">Нельзя опубликовать</h2>
            <p>{block}</p>
            <div className="cabinet-modal__actions">
              <button type="button" onClick={() => setBlock("")}>
                Понятно
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
      {ask ? (
        <CabinetModal
          onClick={() => {
            if (!pending) setAsk(null);
          }}
        >
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="blog-ask-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton disabled={pending} onClick={() => setAsk(null)} />
            <h2 id="blog-ask-title">
              {ask === "save"
                ? post.status === "published"
                  ? "Сохранить правки?"
                  : "Сохранить черновик?"
                : ask === "publish"
                  ? "Опубликовать?"
                  : "Снять с публикации?"}
            </h2>
            <p>
              {ask === "save"
                ? post.status === "published"
                  ? "На сайте останется текущая статья. Эти правки сохранятся у вас и попадут к сотруднику только после «Опубликовать»."
                  : "Изменения сохранятся в черновике. На сайте статьи не будет."
                : ask === "publish"
                  ? post.status === "published"
                    ? "На сайте останется текущая статья. Сотруднику уйдут изменения. Пока он не решит, править их нельзя."
                    : "На сайте статья появится только после решения сотрудника. Сейчас она уйдёт на модерацию, и пока он не решит, править её нельзя."
                  : "Статья исчезнет с сайта и снова станет черновиком."}
            </p>
            <div className="cabinet-modal__actions">
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  const intent = ask;
                  setAsk(null);
                  void persist(intent);
                }}
              >
                {ask === "save"
                  ? post.status === "published"
                    ? "Сохранить"
                    : "Сохранить черновик"
                  : ask === "publish"
                    ? "Опубликовать"
                    : "Снять с публикации"}
              </button>
              <button
                type="button"
                className="cabinet-form__ghost"
                disabled={pending}
                onClick={() => setAsk(null)}
              >
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
      {coverAsk ? (
        <CabinetModal onClick={() => setCoverAsk(false)}>
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="blog-cover-delete-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton onClick={() => setCoverAsk(false)} />
            <h2 id="blog-cover-delete-title">Удалить обложку?</h2>
            <p>Картинка над статьёй пропадёт.</p>
            <div className="cabinet-modal__actions">
              <button
                type="button"
                onClick={() => {
                  setCoverAsk(false);
                  clearCover();
                }}
              >
                Удалить
              </button>
              <button
                type="button"
                className="cabinet-form__ghost"
                onClick={() => setCoverAsk(false)}
              >
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
      {draftAsk ? (
        <CabinetModal onClick={() => setDraftAsk(false)}>
          <div
            className="cabinet-modal__card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="blog-draft-delete-title"
            onClick={(event) => event.stopPropagation()}
          >
            <DialogCloseButton disabled={pending} onClick={() => setDraftAsk(false)} />
            <h2 id="blog-draft-delete-title">Удалить черновик?</h2>
            <p>Статья и её фото будут удалены. Вернуть их нельзя.</p>
            <div className="cabinet-modal__actions">
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  setDraftAsk(false);
                  void deleteOwnBlogDraftFn({ data: { id: post.id } })
                    .then(() => router.navigate({ to: "/me/blog" }))
                    .catch((cause) => setError(readError(cause)));
                }}
              >
                Удалить
              </button>
              <button
                type="button"
                className="cabinet-form__ghost"
                onClick={() => setDraftAsk(false)}
              >
                Отмена
              </button>
            </div>
          </div>
        </CabinetModal>
      ) : null}
    </div>
  );
  return wide ? createPortal(page, document.body) : page;
}
