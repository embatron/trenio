import { accountNick } from "@/lib/auth/login-name";
import { isPendingSignupEmail } from "@/lib/auth/pending-email";
import {
  getSportTaxonomyChild,
  getTopLevelSportCategory,
  isPublishedSportCategory,
  listPublishedSportCategories,
  trainerSectionBySlug,
} from "@/lib/catalog/sport-taxonomy";

export const BLOG_TITLE_MAX = 140;
export const BLOG_DEK_MAX = 400;
export const BLOG_BODY_MAX = 20_000;
export const BLOG_BLOCKS_MAX = 80;
export const BLOG_GALLERY_MAX = 9;
export const BLOG_TABLE_ROWS_MAX = 12;
export const BLOG_TABLE_COLS_MAX = 6;
export const BLOG_IMAGE_BYTES = 2 * 1024 * 1024;
export const BLOG_SLUG_MAX = 60;
export const BLOG_COMMENT_MAX = 2000;
/** Code units, not graphemes. A longer body is refused before it is read. */
export const BLOG_COMMENT_INPUT_CAP = 8000;

const STOP_WORDS = new Set(["i", "v", "na", "k", "po", "dlya", "s"]);

const CYRILLIC: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "j",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "c",
  ч: "ch",
  ш: "sh",
  щ: "sch",
  ъ: "",
  ы: "y",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
};

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export type BlogSpan = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  href?: string;
  /** Set when the page is drawn. A stored document does not keep it. */
  mention?: string;
};

export type BlogImage = { src: string; alt: string };
export type BlogGalleryLayout = "tile" | "slider";

export type BlogBlock =
  | { type: "paragraph"; spans: BlogSpan[] }
  | { type: "heading"; level: 2 | 3; spans: BlogSpan[] }
  | { type: "quote"; spans: BlogSpan[] }
  | { type: "list"; ordered: boolean; items: BlogSpan[][] }
  | { type: "table"; rows: BlogSpan[][][] }
  | { type: "image"; src: string; alt: string }
  | { type: "gallery"; layout: BlogGalleryLayout; images: BlogImage[] }
  | { type: "instagram"; url: string }
  | { type: "threads"; url: string }
  | { type: "youtube"; url: string }
  | { type: "tiktok"; url: string };

export type BlogEmbedType = "instagram" | "threads" | "youtube" | "tiktok";

export type BlogDocument = { version: 1; blocks: BlogBlock[] };

export const EMPTY_BLOG_DOCUMENT: BlogDocument = { version: 1, blocks: [] };

export type BlogCategoryChoice = { slug: string; label: string };

export function blogTextLength(value: string) {
  return [...graphemes.segment(value)].length;
}

/** Cover center as `x y` percent. Anything else is the middle. */
export function readCoverFocus(value: string | null | undefined) {
  const match = /^(\d{1,3}(?:\.\d+)?) (\d{1,3}(?:\.\d+)?)$/.exec((value ?? "").trim());
  const cut = (raw: string | undefined) => {
    const number = Number(raw);
    if (!Number.isFinite(number)) return 50;
    return Math.min(100, Math.max(0, number));
  };
  if (!match) return { x: 50, y: 50 };
  return { x: cut(match[1]), y: cut(match[2]) };
}

export function coverFocusValue(x: number, y: number) {
  const point = readCoverFocus(`${x} ${y}`);
  return `${Math.round(point.x)} ${Math.round(point.y)}`;
}

export function coverFocusPosition(value: string | null | undefined) {
  const point = readCoverFocus(value);
  return `${point.x}% ${point.y}%`;
}

export function clipBlogText(value: string, max: number) {
  const parts = [...graphemes.segment(value)];
  if (parts.length <= max) return value;
  return parts
    .slice(0, max)
    .map((part) => part.segment)
    .join("")
    .trimEnd();
}

/** A grapheme is at most a handful of code units. The rest of a huge paste is never read. */
function textPrefix(value: string, graphemes: number) {
  const cap = Math.max(graphemes, 1) * 16;
  return value.length > cap ? value.slice(0, cap) : value;
}

/** Latin slug for one article. Catalog stop-words stay out. Empty when the title has no word left. */
export function blogSlugFromTitle(title: string) {
  const lower = title.trim().toLowerCase();
  let latin = "";
  for (const char of lower) latin += CYRILLIC[char] ?? char;
  const tokens = latin
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => token && !STOP_WORDS.has(token));
  let slug = tokens.join("-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  if (slug.length > BLOG_SLUG_MAX) {
    const cut = slug.slice(0, BLOG_SLUG_MAX);
    const hyphen = cut.lastIndexOf("-");
    slug = (hyphen > 20 ? cut.slice(0, hyphen) : cut).replace(/-$/g, "");
  }
  return slug;
}

export function blogSportLabel(slug: string): string | null {
  const clean = slug.trim().toLowerCase();
  const child = getSportTaxonomyChild(clean);
  if (child) {
    const parent = getTopLevelSportCategory(child.parentSlug);
    if (!isPublishedSportCategory(parent)) return null;
    return child.label;
  }
  return trainerSectionBySlug(clean)?.label ?? null;
}

/** The general section stored for a post. A child sport becomes its parent. */
export function blogSectionSlug(value: string) {
  const clean = value.trim().toLowerCase();
  if (!clean) return "";
  if (trainerSectionBySlug(clean)) return clean;
  const child = getSportTaxonomyChild(clean);
  if (child && trainerSectionBySlug(child.parentSlug)) return child.parentSlug;
  return "";
}

/** General sport sections an article can be published in. */
export function blogSectionChoices() {
  return listPublishedSportCategories().map((category) => ({
    slug: category.slug,
    label: category.label,
  }));
}

/** A slug that already belongs to a blog section, an author list, or a preview. */
export function blogRootReserved(slug: string) {
  const clean = slug.trim().toLowerCase();
  return !clean || clean === "author" || clean === "preview" || Boolean(blogSportLabel(clean));
}

/** Sports already on the trainer card that can be a public rubric. */
export function blogCategoryChoices(sports: Array<{ slug?: string }>): BlogCategoryChoice[] {
  const seen = new Set<string>();
  const choices: BlogCategoryChoice[] = [];
  for (const sport of sports) {
    const slug = sport.slug?.trim().toLowerCase() ?? "";
    if (!slug || seen.has(slug)) continue;
    const label = blogSportLabel(slug);
    if (!label) continue;
    seen.add(slug);
    choices.push({ slug, label });
  }
  return choices;
}

/** A real nick. A phone-only account has none, so the visible name is used. */
export function blogAuthorLabel(email: string, personName: string) {
  if (!isPendingSignupEmail(email)) {
    const nick = accountNick(email).trim();
    if (nick && nick !== "не указана" && nick !== "Сотрудник") return nick.slice(0, 120);
  }
  const name = personName.trim();
  return (name || "Тренер").slice(0, 120);
}

const MENTION_NICK = /^[a-z0-9][a-z0-9._-]{1,29}$/;

/** A latin nick that can be written as @nick. An empty handle is not a nick. */
export function blogMentionNick(value: string | null | undefined) {
  const nick = (value ?? "").trim().replace(/^@+/, "").toLowerCase();
  return MENTION_NICK.test(nick) ? nick : "";
}

/** The token written after @. The handle wins, then the mailbox, then the card address. */
export function trainerMentionToken(input: {
  email: string;
  handle?: string | null;
  slug: string;
}) {
  const handle = blogMentionNick(input.handle);
  const mailbox = isPendingSignupEmail(input.email)
    ? ""
    : blogMentionNick(blogAuthorLabel(input.email, ""));
  return handle || mailbox || blogMentionNick(input.slug);
}

export function blogAuthorPath(nick: string) {
  return nick ? `/blog/author/${nick}` : "";
}

const AUTHOR_SLUG = /^[a-z0-9][a-z0-9._-]{0,59}$/;

/**
 * The public author page. The path is the person's name, transliterated like
 * an article title. The Instagram handle and the mailbox nick stay aliases:
 * an old `/blog/author/{handle}` redirects, and `@handle` in a post still
 * points here. A phone-only card has no @term.
 */
export function blogAuthorKey(input: {
  email: string;
  handle?: string | null;
  personName: string;
  trainerSlug: string;
}) {
  const person = input.personName.trim().replace(/\s+/g, " ");
  const label = (person || blogAuthorLabel(input.email, person)).slice(0, 120);
  const fromName = blogSlugFromTitle(person);
  const trainer = input.trainerSlug.trim().toLowerCase();
  const trainerSlug = AUTHOR_SLUG.test(trainer) ? trainer : "";
  const handle = blogMentionNick(input.handle);
  const mailbox = isPendingSignupEmail(input.email)
    ? ""
    : blogMentionNick(blogAuthorLabel(input.email, ""));
  const nick = (AUTHOR_SLUG.test(fromName) ? fromName : "") || trainerSlug;
  const aliases = [
    ...new Set([handle, mailbox, trainerSlug].filter((item) => item && item !== nick)),
  ];
  const mentionNick = handle || mailbox;
  return { nick, label, mention: Boolean(mentionNick), mentionNick, aliases };
}

const MENTION_PATTERN = /(^|[^A-Za-z0-9._])@([A-Za-z0-9][A-Za-z0-9._-]{1,29})/g;

/** @nicks in plain text. A mailbox address in the middle of a word is not one. */
export function blogMentionNicksIn(text: string) {
  const found: string[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(new RegExp(MENTION_PATTERN.source, "g"))) {
    const nick = (match[2] ?? "").toLowerCase().replace(/[._-]+$/, "");
    if (!blogMentionNick(nick) || seen.has(nick)) continue;
    seen.add(nick);
    found.push(nick);
  }
  return found;
}

/** @nicks written in the article text. Photos and embeds have none. */
export function documentMentionNicks(document: BlogDocument) {
  const chunks: string[] = [];
  for (const block of document.blocks) {
    if (block.type === "paragraph" || block.type === "heading" || block.type === "quote") {
      chunks.push(block.spans.map((span) => span.text).join(""));
    } else if (block.type === "list") {
      for (const item of block.items) chunks.push(item.map((span) => span.text).join(""));
    }
  }
  const seen = new Set<string>();
  const nicks: string[] = [];
  for (const chunk of chunks) {
    for (const nick of blogMentionNicksIn(chunk)) {
      if (seen.has(nick)) continue;
      seen.add(nick);
      nicks.push(nick);
    }
  }
  return nicks;
}

/** Split plain text into words and @nicks that belong to published trainers. */
export function splitBlogMentions(text: string, nicks: ReadonlySet<string>) {
  if (!text || nicks.size === 0) return [{ text }];
  const parts: Array<{ text: string; nick?: string }> = [];
  let last = 0;
  for (const match of text.matchAll(MENTION_PATTERN)) {
    const prefix = match[1] ?? "";
    const raw = match[2] ?? "";
    const nick = raw.toLowerCase();
    if (!nicks.has(nick)) continue;
    const start = (match.index ?? 0) + prefix.length;
    if (start > last) parts.push({ text: text.slice(last, start) });
    parts.push({ text: `@${raw}`, nick });
    last = start + raw.length + 1;
  }
  if (last === 0) return [{ text }];
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts.filter((part) => part.text);
}

export function applyBlogMentions(
  document: BlogDocument,
  nicks: ReadonlySet<string>,
): BlogDocument {
  if (nicks.size === 0) return document;
  const spans = (list: BlogSpan[]): BlogSpan[] =>
    list.flatMap((span) => {
      if (span.href) return [span];
      return splitBlogMentions(span.text, nicks).map((part) => {
        const next: BlogSpan = { text: part.text };
        if (span.bold) next.bold = true;
        if (span.italic) next.italic = true;
        if (part.nick) next.mention = part.nick;
        return next;
      });
    });
  return {
    version: 1,
    blocks: document.blocks.map((block) => {
      if (block.type === "paragraph" || block.type === "heading" || block.type === "quote") {
        return { ...block, spans: spans(block.spans) };
      }
      if (block.type === "list") return { ...block, items: block.items.map(spans) };
      return block;
    }),
  };
}

export function blogImagePath(postId: string, name: string) {
  return `/media/blog/${postId}/${name}.jpg`;
}

/** The upload is one image data URL, any type except SVG, at most 2 MB. */
export function readBlogImage(
  image: string,
): { ok: true; bytes: Uint8Array } | { ok: false; reason: "type" | "size" } {
  const match = /^data:image\/([a-z0-9][a-z0-9.+-]{0,40});base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    image.trim(),
  );
  if (!match) return { ok: false, reason: "type" };
  const subtype = match[1].toLowerCase();
  if (subtype.includes("svg") || subtype.includes("xml")) return { ok: false, reason: "type" };
  let binary = "";
  try {
    binary = atob(match[2].replace(/\s/g, ""));
  } catch {
    return { ok: false, reason: "type" };
  }
  if (binary.length === 0) return { ok: false, reason: "type" };
  if (binary.length > BLOG_IMAGE_BYTES) return { ok: false, reason: "size" };
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return { ok: true, bytes };
}

export function isOwnBlogImage(src: string, postId: string) {
  const id = postId.trim().toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) return false;
  if (src !== src.trim()) return false;
  const prefix = `/media/blog/${id}/`;
  if (!src.startsWith(prefix)) return false;
  return /^[a-f0-9]{12}\.jpg$/.test(src.slice(prefix.length));
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const HANDLE = /^[A-Za-z0-9._]{1,30}$/;
const POST_CODE = /^[A-Za-z0-9_-]{3,40}$/;
const TIKTOK_ID = /^\d{8,22}$/;
const CHECK_NOTE = "Адрес приведён к ссылке на публикацию. Проверьте, что открывается нужный пост.";

export type BlogEmbedRead =
  { ok: true; type: BlogEmbedType; url: string; note: string } | { ok: false; message: string };

function embedHost(url: URL) {
  return url.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
}

function embedPlatform(host: string): BlogEmbedType | "" {
  if (
    host === "youtu.be" ||
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com" ||
    host === "youtube-nocookie.com"
  )
    return "youtube";
  if (host === "instagram.com") return "instagram";
  if (host === "threads.net" || host === "threads.com") return "threads";
  if (host === "tiktok.com" || host === "vm.tiktok.com" || host === "vt.tiktok.com")
    return "tiktok";
  return "";
}

function toEmbedUrl(value: string) {
  let text = value.trim().replace(/[),.;\]]+$/g, "");
  if (!text || text.length > 500 || /[\s<>"']/.test(text)) return null;
  if (text.startsWith("//")) text = `https:${text}`;
  else if (!/^https?:\/\//i.test(text)) text = `https://${text}`;
  try {
    const url = new URL(text);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

function embedCandidates(raw: string) {
  const text = raw.replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/&amp;/g, "&");
  const found = new Set<string>();
  for (const match of text.matchAll(
    /(?:href|src|cite|data-[\w-]*permalink)\s*=\s*["']([^"']+)["']/gi,
  )) {
    if (match[1]) found.add(match[1]);
  }
  for (const match of text.matchAll(/(?:https?:\/\/|www\.)[^\s"'<>]+/gi)) found.add(match[0]);
  for (const match of text.matchAll(
    /(?:(?:m|vm|vt|music|www)\.)?(?:youtu\.be|youtube(?:-nocookie)?\.com|instagram\.com|threads\.(?:net|com)|tiktok\.com)\/[^\s"'<>]+/gi,
  )) {
    found.add(match[0]);
  }
  return [...found];
}

function instagramKind(value: string): "p" | "reel" | "tv" | "" {
  if (value === "p") return "p";
  if (value === "reel" || value === "reels") return "reel";
  if (value === "tv") return "tv";
  return "";
}

function instagramPost(parts: string[]) {
  const direct = instagramKind(parts[0] ?? "");
  if (direct && POST_CODE.test(parts[1] ?? "")) return { kind: direct, code: parts[1] ?? "" };
  if (parts[0] === "share") {
    const shared = instagramKind(parts[1] ?? "");
    if (shared && POST_CODE.test(parts[2] ?? "")) return { kind: shared, code: parts[2] ?? "" };
  }
  const nested = instagramKind(parts[1] ?? "");
  const user = (parts[0] ?? "").replace(/^@/, "");
  if (HANDLE.test(user) && nested && POST_CODE.test(parts[2] ?? ""))
    return { kind: nested, code: parts[2] ?? "" };
  return null;
}

/** One local rewrite for a wrapper that already carries the post address. No request. */
function unwrapEmbed(url: URL) {
  const host = embedHost(url);
  const parts = url.pathname.split("/").filter(Boolean);
  if (host === "l.instagram.com") {
    const inner = url.searchParams.get("u");
    const next = inner ? toEmbedUrl(inner) : null;
    if (next && embedPlatform(embedHost(next)) === "instagram") return next;
  }
  if (
    embedPlatform(host) === "youtube" &&
    (parts[0] === "attribution_link" || parts[0] === "redirect")
  ) {
    const raw = url.searchParams.get("u") || url.searchParams.get("q") || "";
    let decoded = raw;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      decoded = raw;
    }
    const next = decoded.startsWith("/")
      ? toEmbedUrl(`https://www.youtube.com${decoded}`)
      : toEmbedUrl(decoded);
    if (next && embedPlatform(embedHost(next)) === "youtube") return next;
  }
  return url;
}

function classifyEmbed(url: URL): BlogEmbedRead {
  const host = embedHost(url);
  const platform = embedPlatform(host);
  const parts = url.pathname.split("/").filter(Boolean);
  if (platform === "youtube") {
    let id = "";
    if (host === "youtu.be") id = parts[0] ?? "";
    else if (parts[0] === "watch") id = url.searchParams.get("v") || parts[1] || "";
    else if (
      parts[0] === "embed" ||
      parts[0] === "shorts" ||
      parts[0] === "live" ||
      parts[0] === "v" ||
      parts[0] === "e"
    )
      id = parts[1] ?? "";
    id = id.split(/[?&#]/)[0] ?? "";
    if (!YOUTUBE_ID.test(id)) {
      return {
        ok: false,
        message:
          "В ссылке YouTube не видно ролика. Откройте ролик и скопируйте адрес из строки браузера.",
      };
    }
    return { ok: true, type: "youtube", url: `https://www.youtube.com/watch?v=${id}`, note: "" };
  }
  if (platform === "instagram") {
    const post = instagramPost(parts);
    if (post) {
      return {
        ok: true,
        type: "instagram",
        url: `https://www.instagram.com/${post.kind}/${post.code}`,
        note: "",
      };
    }
    if ((parts[0] ?? "") === "stories" || (parts[0] ?? "") === "share") {
      return {
        ok: false,
        message:
          "История и короткая ссылка Instagram сюда не вставляются. Нужен адрес поста или ролика.",
      };
    }
    return { ok: false, message: "Это не публикация Instagram. Нужна ссылка на пост или ролик." };
  }
  if (platform === "threads") {
    const user = (parts[0] ?? "").replace(/^@/, "");
    const code = parts[2] ?? "";
    if (parts[0] === "t") {
      return {
        ok: false,
        message: "Короткая ссылка Threads не содержит пост. Откройте пост и скопируйте полный адрес.",
      };
    }
    if (HANDLE.test(user) && parts[1] === "post" && POST_CODE.test(code)) {
      return {
        ok: true,
        type: "threads",
        url: `https://www.threads.net/@${user}/post/${code}`,
        note: "",
      };
    }
    return { ok: false, message: "Это не пост Threads. Нужна ссылка на сам пост." };
  }
  if (platform === "tiktok") {
    if (host === "vm.tiktok.com" || host === "vt.tiktok.com" || parts[0] === "t") {
      return {
        ok: false,
        message:
          "Короткая ссылка TikTok не содержит номер ролика. Откройте ролик и скопируйте полный адрес.",
      };
    }
    const user = (parts[0] ?? "").replace(/^@/, "");
    const kind = parts[1] ?? "";
    const id =
      kind === "video" || kind === "photo"
        ? (parts[2] ?? "")
        : parts[0] === "v"
          ? (parts[1] ?? "").replace(/\.html$/, "")
          : parts[0] === "embed" && parts[1] === "v2"
            ? (parts[2] ?? "")
            : parts[0] === "embed"
              ? (parts[1] ?? "")
              : parts[0] === "player" && parts[1] === "v1"
                ? (parts[2] ?? "")
                : "";
    if (TIKTOK_ID.test(id) && HANDLE.test(user) && (kind === "video" || kind === "photo")) {
      return {
        ok: true,
        type: "tiktok",
        url: `https://www.tiktok.com/@${user}/${kind}/${id}`,
        note: "",
      };
    }
    if (TIKTOK_ID.test(id)) {
      return { ok: true, type: "tiktok", url: `https://www.tiktok.com/embed/v2/${id}`, note: "" };
    }
    return { ok: false, message: "Это не ролик TikTok. Нужна ссылка на сам ролик." };
  }
  return { ok: false, message: "" };
}

export function readBlogEmbed(raw: string): BlogEmbedRead {
  const text = raw.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
  if (!text) return { ok: false, message: "Вставьте ссылку на публикацию или ролик." };
  const list = embedCandidates(text);
  if (list.length === 0) {
    return { ok: false, message: "Ссылка не ведёт на Instagram, Threads, YouTube или TikTok." };
  }
  let specific = "";
  for (const candidate of list) {
    const url = toEmbedUrl(candidate);
    if (!url) continue;
    const read = classifyEmbed(unwrapEmbed(url));
    if (!read.ok) {
      if (read.message) specific = specific || read.message;
      continue;
    }
    const trimmed = text.trim();
    const messy = trimmed !== read.url && trimmed !== `${read.url}/`;
    return { ...read, note: messy ? CHECK_NOTE : "" };
  }
  return {
    ok: false,
    message: specific || "Ссылка не ведёт на Instagram, Threads, YouTube или TikTok.",
  };
}

export function youtubeVideoId(url: string) {
  const id = url.match(/[?&]v=([A-Za-z0-9_-]{11})/)?.[1] ?? "";
  return YOUTUBE_ID.test(id) ? id : "";
}

export function youtubeEmbedSrc(url: string) {
  const id = youtubeVideoId(url);
  return id ? `https://www.youtube-nocookie.com/embed/${id}` : "";
}

export function tiktokEmbedSrc(url: string) {
  const id = url.match(/\/(?:video|photo|v2)\/(\d{8,22})/)?.[1] ?? "";
  return TIKTOK_ID.test(id) ? `https://www.tiktok.com/embed/v2/${id}` : "";
}

export function parseBlogEmbed(raw: string): { type: BlogEmbedType; url: string } | null {
  const read = readBlogEmbed(raw);
  return read.ok ? { type: read.type, url: read.url } : null;
}

function cleanHref(value: string) {
  const href = value.trim();
  if (!href || href.length > 500 || /[\s<>"']/.test(href)) return "";
  try {
    const url = new URL(href);
    if (url.protocol !== "https:") return "";
    if (url.username || url.password) return "";
    url.hash = "";
    return url.toString();
  } catch {
    return "";
  }
}

function cleanAlt(value: unknown) {
  if (typeof value !== "string") return "";
  return clipBlogText(
    value
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim(),
    180,
  );
}

function stripControls(value: string) {
  let out = "";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 8 || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127)
      continue;
    if (/\p{Cf}/u.test(char)) continue;
    out += char;
  }
  return out;
}

function cleanSpans(value: unknown, budget: { left: number }): BlogSpan[] {
  if (!Array.isArray(value) || budget.left <= 0) return [];
  const spans: BlogSpan[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || budget.left <= 0) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.text !== "string") continue;
    const room = Math.min(4000, budget.left);
    const text = clipBlogText(stripControls(textPrefix(record.text, room)), room);
    if (!text) continue;
    budget.left -= blogTextLength(text);
    const span: BlogSpan = { text };
    if (record.bold === true) span.bold = true;
    if (record.italic === true) span.italic = true;
    if (typeof record.href === "string") {
      const href = cleanHref(record.href);
      if (href) span.href = href;
    }
    const mention = blogMentionNick(typeof record.mention === "string" ? record.mention : "");
    if (mention && text.replace(/^@/, "").toLowerCase() === mention) span.mention = mention;
    const prev = spans[spans.length - 1];
    if (
      prev &&
      !prev.mention &&
      !span.mention &&
      prev.bold === span.bold &&
      prev.italic === span.italic &&
      prev.href === span.href
    ) {
      prev.text += span.text;
    } else {
      spans.push(span);
    }
  }
  return spans;
}

function spansHaveText(spans: BlogSpan[]) {
  return spans.some((span) => span.text.trim());
}

/** A pasted grid stays rectangular. The first row is the header. */
function cleanTable(value: unknown, budget: { left: number }): BlogSpan[][][] | null {
  if (!Array.isArray(value)) return null;
  const limited = value.slice(0, BLOG_TABLE_ROWS_MAX).map((row) => {
    if (!Array.isArray(row)) return [];
    return row
      .slice(0, BLOG_TABLE_COLS_MAX)
      .map((cell) => (Array.isArray(cell) ? cleanSpans(cell, budget) : []));
  });
  const width = Math.min(
    BLOG_TABLE_COLS_MAX,
    limited.reduce((max, row) => Math.max(max, row.length), 0),
  );
  if (width === 0) return null;
  const rows = limited
    .map((row) => {
      const next = row.slice(0, width);
      while (next.length < width) next.push([]);
      return next;
    })
    .filter((row) => row.some(spansHaveText));
  return rows.length > 0 ? rows : null;
}

/** Drop anything the editor is not allowed to store. Image files must belong to this post. */
export function sanitizeBlogDocument(input: unknown, postId: string): BlogDocument {
  const source = input && typeof input === "object" ? (input as { blocks?: unknown }).blocks : null;
  if (!Array.isArray(source)) return EMPTY_BLOG_DOCUMENT;
  const budget = { left: BLOG_BODY_MAX };
  const blocks: BlogBlock[] = [];
  for (const item of source) {
    if (blocks.length >= BLOG_BLOCKS_MAX || !item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const type = record.type;
    if (type === "paragraph" || type === "quote") {
      const spans = cleanSpans(record.spans, budget);
      if (!spansHaveText(spans)) continue;
      blocks.push(type === "quote" ? { type: "quote", spans } : { type: "paragraph", spans });
      continue;
    }
    if (type === "heading") {
      const spans = cleanSpans(record.spans, budget);
      if (!spansHaveText(spans)) continue;
      blocks.push({ type: "heading", level: record.level === 3 ? 3 : 2, spans });
      continue;
    }
    if (type === "list") {
      if (!Array.isArray(record.items)) continue;
      const items = record.items
        .slice(0, 40)
        .map((entry) => cleanSpans(entry, budget))
        .filter(spansHaveText);
      if (items.length === 0) continue;
      blocks.push({ type: "list", ordered: record.ordered === true, items });
      continue;
    }
    if (type === "table") {
      const rows = cleanTable(record.rows, budget);
      if (rows) blocks.push({ type: "table", rows });
      continue;
    }
    if (type === "image") {
      const src = typeof record.src === "string" ? record.src : "";
      if (!isOwnBlogImage(src, postId)) continue;
      blocks.push({ type: "image", src, alt: cleanAlt(record.alt) });
      continue;
    }
    if (type === "gallery" && Array.isArray(record.images)) {
      const images = record.images
        .slice(0, BLOG_GALLERY_MAX)
        .map((image) => {
          if (!image || typeof image !== "object") return null;
          const row = image as Record<string, unknown>;
          const src = typeof row.src === "string" ? row.src : "";
          if (!isOwnBlogImage(src, postId)) return null;
          return { src, alt: cleanAlt(row.alt) };
        })
        .filter((image): image is BlogImage => Boolean(image));
      if (images.length >= 2)
        blocks.push({
          type: "gallery",
          layout: record.layout === "slider" ? "slider" : "tile",
          images,
        });
      else if (images.length === 1)
        blocks.push({ type: "image", src: images[0].src, alt: images[0].alt });
      continue;
    }
    if (type === "instagram" || type === "threads" || type === "youtube" || type === "tiktok") {
      const parsed = parseBlogEmbed(typeof record.url === "string" ? record.url : "");
      if (!parsed || parsed.type !== type) continue;
      blocks.push({ type, url: parsed.url });
    }
  }
  return { version: 1, blocks };
}

export function blogPlainText(document: BlogDocument) {
  const parts: string[] = [];
  for (const block of document.blocks) {
    if (block.type === "paragraph" || block.type === "heading" || block.type === "quote") {
      parts.push(block.spans.map((span) => span.text).join(""));
    } else if (block.type === "list") {
      for (const item of block.items) parts.push(item.map((span) => span.text).join(""));
    } else if (block.type === "table") {
      for (const row of block.rows) {
        parts.push(row.map((cell) => cell.map((span) => span.text).join("")).join(" "));
      }
    }
  }
  return parts
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The first two sentences, for the short text under the article. */
export function blogDekFromDocument(document: BlogDocument) {
  const text = blogPlainText(document).replace(/\s+/g, " ").trim();
  if (!text) return "";
  const sentences = text.split(/(?<=[.!?…])\s+/).filter(Boolean);
  let lead = "";
  for (const sentence of sentences) {
    const next = lead ? `${lead} ${sentence}` : sentence;
    if (lead && blogTextLength(next) > 280) break;
    lead = next;
    if (/[.!?…]$/.test(lead) && lead.split(/(?<=[.!?…])\s+/).length >= 2) break;
  }
  return clipBlogText(lead || text, 280);
}

/** The public page already prints the short text. Skip a first paragraph that repeats it. */
export function publicBlogDocument(document: BlogDocument, dek: string): BlogDocument {
  const lead = dek.replace(/\s+/g, " ").trim();
  const first = document.blocks[0];
  if (!lead || !first || first.type !== "paragraph") return document;
  if (first.spans.some((span) => span.mention)) return document;
  const text = first.spans
    .map((span) => span.text)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  if (text !== lead) return document;
  return { version: 1, blocks: document.blocks.slice(1) };
}

export function blogHasBody(document: BlogDocument) {
  if (blogPlainText(document)) return true;
  return document.blocks.some(
    (block) =>
      block.type === "image" ||
      block.type === "gallery" ||
      block.type === "instagram" ||
      block.type === "threads" ||
      block.type === "youtube" ||
      block.type === "tiktok",
  );
}

export function sanitizeBlogTitle(value: string) {
  return clipBlogText(
    stripControls(textPrefix(value, BLOG_TITLE_MAX))
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim(),
    BLOG_TITLE_MAX,
  );
}

export function sanitizeBlogDek(value: string) {
  return clipBlogText(
    stripControls(textPrefix(value, BLOG_DEK_MAX))
      .replace(/\r/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
    BLOG_DEK_MAX,
  );
}

export function sanitizeBlogComment(value: string) {
  if (typeof value !== "string" || value.length > BLOG_COMMENT_INPUT_CAP) return "";
  const text = stripControls(value)
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text || blogTextLength(text) > BLOG_COMMENT_MAX) return "";
  if (!/[^\p{Cf}\p{Cc}\s]/u.test(text)) return "";
  return text;
}

/** Why this article cannot be published. Null means the checks passed. */
export function publishBlockReason(input: {
  isTrainer: boolean;
  confirmed: boolean;
  pagePublished: boolean;
  title: string;
  document: BlogDocument;
}) {
  if (!input.isTrainer) return "Статьи доступны тренеру.";
  if (!input.confirmed) return "Сначала подтвердите почту или телефон.";
  if (!input.pagePublished) return "Сначала опубликуйте страницу тренера.";
  if (!sanitizeBlogTitle(input.title)) return "Добавьте заголовок.";
  if (!blogHasBody(input.document)) return "Напишите текст или добавьте фото.";
  return null;
}

type TipTapNode = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Array<{ type?: string; attrs?: Record<string, unknown> }>;
  content?: TipTapNode[];
};

function rawSpansFromInline(nodes: TipTapNode[] | undefined): BlogSpan[] {
  const spans: BlogSpan[] = [];
  for (const node of nodes ?? []) {
    if (node.type === "hardBreak") {
      const prev = spans[spans.length - 1];
      if (prev) prev.text += "\n";
      else spans.push({ text: "\n" });
      continue;
    }
    if (node.type === "trainerMention") {
      const nick = blogMentionNick(typeof node.attrs?.nick === "string" ? node.attrs.nick : "");
      if (nick) spans.push({ text: `@${nick}`, mention: nick });
      continue;
    }
    if (node.type !== "text" || typeof node.text !== "string") continue;
    const span: BlogSpan = { text: node.text };
    for (const mark of node.marks ?? []) {
      if (mark.type === "bold") span.bold = true;
      if (mark.type === "italic") span.italic = true;
      if (mark.type === "link" && typeof mark.attrs?.href === "string") span.href = mark.attrs.href;
    }
    spans.push(span);
  }
  return spans;
}

function spansFromInline(nodes: TipTapNode[] | undefined, budget: { left: number }): BlogSpan[] {
  return cleanSpans(rawSpansFromInline(nodes), budget);
}

function paragraphSpans(node: TipTapNode, budget: { left: number }) {
  return spansFromInline(node.content, budget);
}

function cellSpans(cell: TipTapNode, budget: { left: number }) {
  const raw: BlogSpan[] = [];
  for (const child of cell.content ?? []) {
    if (child.type !== "paragraph") continue;
    if (raw.length > 0) {
      const prev = raw[raw.length - 1];
      if (prev && !prev.text.endsWith("\n")) prev.text += "\n";
    }
    raw.push(...rawSpansFromInline(child.content));
  }
  return cleanSpans(raw, budget);
}

/** TipTap JSON from the cabinet editor becomes the stored document. */
export function tiptapToBlogDocument(json: unknown, postId: string): BlogDocument {
  const content =
    json && typeof json === "object" ? (json as { content?: TipTapNode[] }).content : null;
  if (!Array.isArray(content)) return EMPTY_BLOG_DOCUMENT;
  const budget = { left: BLOG_BODY_MAX };
  const blocks: BlogBlock[] = [];
  for (const node of content.slice(0, 200)) {
    if (node.type === "paragraph") {
      blocks.push({ type: "paragraph", spans: paragraphSpans(node, budget) });
    } else if (node.type === "heading") {
      const level = node.attrs?.level === 3 ? 3 : 2;
      blocks.push({ type: "heading", level, spans: paragraphSpans(node, budget) });
    } else if (node.type === "blockquote") {
      const spans = (node.content ?? []).flatMap((child) =>
        child.type === "paragraph" ? paragraphSpans(child, budget) : [],
      );
      blocks.push({ type: "quote", spans });
    } else if (node.type === "bulletList" || node.type === "orderedList") {
      const items = (node.content ?? []).map((item) => {
        const paragraph = (item.content ?? []).find((child) => child.type === "paragraph");
        return paragraph ? paragraphSpans(paragraph, budget) : [];
      });
      blocks.push({ type: "list", ordered: node.type === "orderedList", items });
    } else if (node.type === "table") {
      const rows = (node.content ?? []).map((row) =>
        (row.content ?? []).map((cell) => cellSpans(cell, budget)),
      );
      blocks.push({ type: "table", rows });
    } else if (node.type === "image") {
      blocks.push({
        type: "image",
        src: typeof node.attrs?.src === "string" ? node.attrs.src : "",
        alt: typeof node.attrs?.alt === "string" ? node.attrs.alt : "",
      });
    } else if (node.type === "gallery") {
      blocks.push({
        type: "gallery",
        layout: node.attrs?.layout === "slider" ? "slider" : "tile",
        images: Array.isArray(node.attrs?.images) ? (node.attrs.images as BlogImage[]) : [],
      });
    } else if (
      node.type === "instagram" ||
      node.type === "threads" ||
      node.type === "youtube" ||
      node.type === "tiktok"
    ) {
      blocks.push({
        type: node.type,
        url: typeof node.attrs?.url === "string" ? node.attrs.url : "",
      });
    }
  }
  return sanitizeBlogDocument({ version: 1, blocks }, postId);
}

function inlineFromSpans(spans: BlogSpan[]): TipTapNode[] {
  return spans.map((span) => {
    if (span.mention) return { type: "trainerMention", attrs: { nick: span.mention } };
    const marks: TipTapNode["marks"] = [];
    if (span.bold) marks.push({ type: "bold" });
    if (span.italic) marks.push({ type: "italic" });
    if (span.href) marks.push({ type: "link", attrs: { href: span.href } });
    const node: TipTapNode = { type: "text", text: span.text };
    if (marks.length) node.marks = marks;
    return node;
  });
}

/** Stored document opened again in the editor. An empty article still has a paragraph to type into. */
export function blogDocumentToTiptap(document: BlogDocument) {
  const content: TipTapNode[] = document.blocks.map((block) => {
    if (block.type === "paragraph")
      return { type: "paragraph", content: inlineFromSpans(block.spans) };
    if (block.type === "heading")
      return {
        type: "heading",
        attrs: { level: block.level },
        content: inlineFromSpans(block.spans),
      };
    if (block.type === "quote") {
      return {
        type: "blockquote",
        content: [{ type: "paragraph", content: inlineFromSpans(block.spans) }],
      };
    }
    if (block.type === "list") {
      return {
        type: block.ordered ? "orderedList" : "bulletList",
        content: block.items.map((item) => ({
          type: "listItem",
          content: [{ type: "paragraph", content: inlineFromSpans(item) }],
        })),
      };
    }
    if (block.type === "table") {
      return {
        type: "table",
        content: block.rows.map((row, rowIndex) => ({
          type: "tableRow",
          content: row.map((cell) => ({
            type: rowIndex === 0 ? "tableHeader" : "tableCell",
            content: [
              {
                type: "paragraph",
                content: cell.length > 0 ? inlineFromSpans(cell) : undefined,
              },
            ],
          })),
        })),
      };
    }
    if (block.type === "image") return { type: "image", attrs: { src: block.src, alt: block.alt } };
    if (block.type === "gallery")
      return { type: "gallery", attrs: { images: block.images, layout: block.layout } };
    return { type: block.type, attrs: { url: block.url } };
  });
  if (content.length === 0) content.push({ type: "paragraph" });
  return { type: "doc", content };
}
