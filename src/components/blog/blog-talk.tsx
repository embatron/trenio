import { Link, useRouter } from "@tanstack/react-router";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";
import { createPortal } from "react-dom";

import { DialogCloseButton } from "@/components/dialog-close";
import { DirectMark } from "@/components/messages/direct-mark";
import { ShareProfileButton } from "@/components/share-profile";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/user-avatar";
import { isAuthorizationRequired } from "@/lib/auth/errors";
import { REVIEW_PREVIEW_CHARS, reviewExcerpt, reviewTextLength } from "@/lib/catalog/review-html";
import { commentImageIssue, commentImageSrc } from "@/lib/blog/comment-image";
import { BLOG_COMMENT_MAX, blogTextLength } from "@/lib/blog/document";
import { formatBlogDate } from "@/lib/blog/format";
import { BlogMentionFaces, BlogMentionText, MentionComposer } from "@/components/blog/blog-mention-ui";
import {
  addBlogCommentFn,
  listBlogMentionsFn,
  deleteOwnBlogCommentFn,
  reportBlogCommentFn,
  setBlogHiddenFn,
  toggleBlogCommentVoteFn,
  toggleBlogVoteFn,
} from "@/lib/blog/functions";
import { clipboardFiles, preparePastedFile } from "@/lib/messages/clipboard-images";
import { REPORT_COMMENT_MAX_LENGTH, REPORT_REASONS } from "@/lib/messages/schemas";
import type { BlogMention } from "@/lib/blog/mention-suggest";
import type { BlogArticle, BlogCommentView } from "@/lib/blog/service";

type DraftPhoto = { name: string; url: string; dataUrl: string };

async function readDataUrl(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return `data:${file.type || "image/jpeg"};base64,${btoa(binary)}`;
}

async function draftPhoto(file: File, pasted: boolean): Promise<DraftPhoto> {
  const ready = pasted ? await preparePastedFile(file) : file;
  const issue = commentImageIssue(ready);
  if (issue) throw new Error(issue);
  const dataUrl = await readDataUrl(ready);
  if (!dataUrl.startsWith("data:image/")) throw new Error("Можно прикрепить фото (JPG, PNG, WEBP, GIF).");
  return { name: ready.name || "photo.jpg", url: URL.createObjectURL(ready), dataUrl };
}

function pastedImage(data: DataTransfer | null) {
  return clipboardFiles(data).find((file) => file.type.startsWith("image/") || file.type === "") ?? null;
}

const LIKE =
  "M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z";
const COMMENT = "M5 6h14v9H8l-3 3V6z";
const EYE = "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z";

function stepCommentVote(comment: BlogCommentView, direction: "up" | "down"): BlogCommentView {
  const current = comment.viewerVote;
  let up = comment.upCount;
  let down = comment.downCount;
  if (current === "up") up = Math.max(0, up - 1);
  if (current === "down") down = Math.max(0, down - 1);
  if (current !== direction) {
    if (direction === "up") up += 1;
    else down += 1;
  }
  return {
    ...comment,
    upCount: up,
    downCount: down,
    viewerVote: current === direction ? null : direction,
  };
}

const COMMENT_DEPTH = 5;

function ReplyMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h11a4 4 0 0 1 4 4v6" />
    </svg>
  );
}

function readError(error: unknown) {
  return error instanceof Error && error.message
    ? error.message
    : "Не получилось. Попробуйте ещё раз.";
}

function BlogLightbox({ src, onClose }: { src: string; onClose: () => void }) {
  const [turn, setTurn] = useState(0);
  const sideways = turn % 180 !== 0;
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  return createPortal(
    <div className="blog-lightbox" role="dialog" aria-modal="true" aria-label="Изображение" onClick={onClose}>
      <div className="blog-lightbox__bar" onClick={(event) => event.stopPropagation()}>
        <button type="button" onClick={() => setTurn((value) => (value + 270) % 360)} aria-label="Повернуть влево">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
          </svg>
        </button>
        <button type="button" onClick={() => setTurn((value) => (value + 90) % 360)} aria-label="Повернуть вправо">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M21 12a9 9 0 1 1-9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
            <path d="M21 3v5h-5" />
          </svg>
        </button>
        <button type="button" className="blog-lightbox__close" onClick={onClose} aria-label="Закрыть">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12" />
            <path d="M18 6 6 18" />
          </svg>
        </button>
      </div>
      <img
        src={src}
        alt=""
        className={sideways ? "is-sideways" : undefined}
        style={{ transform: `rotate(${turn}deg)` }}
        onClick={(event) => event.stopPropagation()}
      />
    </div>,
    document.body,
  );
}

function CommentPicture({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="blog-comment__photo" aria-label="Открыть изображение" onClick={() => setOpen(true)}>
        <img src={commentImageSrc(id, true)} alt="" />
      </button>
      {open ? <BlogLightbox src={commentImageSrc(id)} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function PhotoButton({ disabled, onPick }: { disabled: boolean; onPick: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className="blog-comment-form__clip"
        aria-label="Прикрепить изображение"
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
        hidden
        accept="image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif"
        onChange={(event) => {
          const input = event.target;
          const file = input.files?.[0];
          if (!file) return;
          void file.arrayBuffer().then((buffer) => {
            input.value = "";
            onPick(new File([buffer], file.name || "photo.jpg", { type: file.type || "image/jpeg" }));
          });
        }}
      />
    </>
  );
}

function CommentField({
  field,
  id,
  label,
  text,
  pending,
  sendLabel,
  canSend,
  onText,
  onPaste,
  onPick,
}: {
  field?: RefObject<HTMLElement | null>;
  id?: string;
  label?: string;
  text: string;
  pending: boolean;
  sendLabel: string;
  canSend: boolean;
  onText: (value: string) => void;
  onPaste: (event: ClipboardEvent<HTMLElement>) => void;
  onPick: (file: File) => void;
}) {
  const people = useContext(BlogMentionFaces);
  return (
    <div className="blog-comment-form__compose">
      <div className="blog-comment-form__box">
        <PhotoButton disabled={pending} onPick={onPick} />
        <MentionComposer
          ref={field}
          id={id}
          label={label}
          placeholder="Оставьте ваш комментарий"
          text={text}
          people={people}
          disabled={pending}
          onText={onText}
          onPaste={onPaste}
        />
        <button
          type="submit"
          className="blog-comment-form__go"
          aria-label={sendLabel}
          aria-busy={pending}
          disabled={pending || !canSend}
        >
          <DirectMark />
        </button>
      </div>
    </div>
  );
}

function PhotoDraft({ photo, onClear }: { photo: DraftPhoto; onClear: () => void }) {
  return (
    <span className="blog-comment-photo">
      <img src={photo.url} alt="" />
      <button type="button" aria-label="Убрать изображение" onClick={onClear}>
        ×
      </button>
    </span>
  );
}

function CommentText({ body, quote }: { body: string; quote?: boolean }) {
  const people = useContext(BlogMentionFaces);
  const long = reviewTextLength(body) > REVIEW_PREVIEW_CHARS;
  const [open, setOpen] = useState(false);
  return (
    <div className="blog-comment__excerpt">
      <p className={quote ? "blog-comment__text is-quote" : "blog-comment__text"}>
        {long && !open ? reviewExcerpt(body) : <BlogMentionText body={body} people={people} />}
      </p>
      {long ? (
        <button
          type="button"
          className="blog-comment__more"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Свернуть" : "Читать полностью"}
        </button>
      ) : null}
    </div>
  );
}

function CommentVotes({
  comment,
  onVote,
}: {
  comment: BlogCommentView;
  onVote: (direction: "up" | "down") => void;
}) {
  return (
    <span className="blog-comment__votes">
      <button
        type="button"
        className={`blog-comment__vote is-down${comment.viewerVote === "down" ? " is-on" : ""}`}
        aria-label={`Не нравится: ${comment.downCount}`}
        onClick={() => onVote("down")}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={LIKE} />
        </svg>
        <span>{comment.downCount}</span>
      </button>
      <button
        type="button"
        className={`blog-comment__vote is-up${comment.viewerVote === "up" ? " is-on" : ""}`}
        aria-label={`Нравится: ${comment.upCount}`}
        onClick={() => onVote("up")}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={LIKE} />
        </svg>
        <span>{comment.upCount}</span>
      </button>
    </span>
  );
}

function CommentBody({
  comment,
  onAskDelete,
  onReply,
  onReport,
  onVote,
  replyHref,
  reply,
  replying,
}: {
  comment: BlogCommentView;
  onAskDelete: (id: string) => void;
  onReply?: () => void;
  onReport?: () => void;
  onVote: (direction: "up" | "down") => void;
  replyHref?: string;
  reply?: boolean;
  replying?: boolean;
}) {
  if (comment.removed) {
    return <p className="blog-comment__gone">Комментарий удалён пользователем</p>;
  }
  const name = comment.authorSlug ? (
    <Link
      className="blog-comment__author"
      to="/trainers/$slug"
      params={{ slug: comment.authorSlug }}
    >
      {comment.authorNick}
    </Link>
  ) : (
    <span className="blog-comment__author">{comment.authorNick}</span>
  );
  return (
    <>
      <div className="blog-comment__head">
        <span className="blog-comment__who">
          <UserAvatar name={comment.authorNick} src={comment.avatarPath} size={reply ? 28 : 40} />
          {name}
        </span>
        <time dateTime={comment.createdAt}>{formatBlogDate(comment.createdAt)}</time>
      </div>
      {comment.body ? <CommentText body={comment.body} quote={!reply} /> : null}
      {comment.image ? <CommentPicture id={comment.id} /> : null}
      <p className="blog-comment__actions">
        <span className="blog-comment__tools">
          {onReply ? (
            <button
              type="button"
              className="blog-comment__icon"
              aria-label="Ответить"
              aria-expanded={replying}
              onClick={onReply}
            >
              <ReplyMark />
              <span className="blog-comment__tip" aria-hidden="true">Ответить</span>
            </button>
          ) : replyHref ? (
            <Link
              className="blog-comment__icon"
              to="/auth/login"
              search={{ redirect: replyHref }}
              aria-label="Ответить"
            >
              <ReplyMark />
              <span className="blog-comment__tip" aria-hidden="true">Ответить</span>
            </Link>
          ) : null}
          {comment.mine ? (
            <button
              type="button"
              className="blog-comment__icon"
              aria-label="Удалить"
              onClick={() => onAskDelete(comment.id)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 7h16" />
                <path d="M9 7V5h6v2" />
                <path d="M6 7l1 13h10l1-13" />
                <path d="M10 11v6M14 11v6" />
              </svg>
              <span className="blog-comment__tip" aria-hidden="true">Удалить</span>
            </button>
          ) : null}
          {onReport ? (
            <button
              type="button"
              className="blog-comment__icon blog-comment__report"
              aria-label="Пожаловаться"
              onClick={onReport}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
                <path d="M4 22v-7" />
              </svg>
              <span className="blog-comment__tip" aria-hidden="true">Пожаловаться</span>
            </button>
          ) : null}
        </span>
        <CommentVotes comment={comment} onVote={onVote} />
      </p>
    </>
  );
}

type AuthGate = { title: string; message: string; hash?: string };

const USEFUL_GATE: AuthGate = {
  title: "Войдите, чтобы отметить статью",
  message: "Отметить, что статья была полезна, можно после входа.",
};
const COMMENT_VOTE_GATE: AuthGate = {
  title: "Войдите, чтобы оценить комментарий",
  message: "Оценка комментария доступна после входа.",
  hash: "#blog-comments",
};
const COMMENT_REPORT_GATE: AuthGate = {
  title: "Войдите, чтобы пожаловаться",
  message: "Жалоба на комментарий доступна после входа.",
  hash: "#blog-comments",
};
type BlogLiveState = {
  liked: boolean;
  likeCount: number;
  comments: BlogCommentView[];
  setComments: Dispatch<SetStateAction<BlogCommentView[]>>;
  signedIn: boolean;
  vote: () => void;
  voteError: string;
  openGate: (gate: AuthGate) => void;
};

const BlogLiveContext = createContext<BlogLiveState | null>(null);

function useBlogLive() {
  const live = useContext(BlogLiveContext);
  if (!live) throw new Error("BlogLive");
  return live;
}

export function BlogLive({ article, children }: { article: BlogArticle; children: ReactNode }) {
  const [liked, setLiked] = useState(article.viewerLike || article.viewerUseful);
  const [likeCount, setLikeCount] = useState(article.likeCount + article.usefulCount);
  const [comments, setComments] = useState(article.comments);
  const [voteError, setVoteError] = useState("");
  const [gate, setGate] = useState<AuthGate | null>(null);
  const redirect =
    article.path ||
    (article.categorySlug
      ? `/blog/${article.categorySlug}/${article.slug}`
      : `/blog/${article.slug}`);

  async function vote() {
    setVoteError("");
    const was = liked;
    setLiked(!was);
    setLikeCount((count) => count + (was ? -1 : 1));
    try {
      const result = await toggleBlogVoteFn({ data: { id: article.id } });
      setLiked(result.on);
    } catch (cause) {
      setLiked(was);
      setLikeCount((count) => count + (was ? 1 : -1));
      if (isAuthorizationRequired(cause)) {
        setGate(USEFUL_GATE);
        return;
      }
      setVoteError(readError(cause));
    }
  }

  return (
    <BlogLiveContext.Provider
      value={{
        liked,
        likeCount,
        comments,
        setComments,
        signedIn: article.signedIn,
        vote,
        voteError,
        openGate: setGate,
      }}
    >
      {children}
      {gate ? (
        <BlogAuthGate
          gate={gate}
          redirect={`${redirect}${gate.hash ?? ""}`}
          onClose={() => setGate(null)}
        />
      ) : null}
    </BlogLiveContext.Provider>
  );
}

export function BlogStats({ viewCount, path }: { viewCount: number; path: string | null }) {
  const { comments } = useBlogLive();
  return (
    <span className="blog-meta">
      <span className="blog-meta__item" aria-label={`Просмотры: ${viewCount}`}>
        <svg viewBox="0 4 24 16" aria-hidden="true">
          <path d={EYE} />
        </svg>
        <span>{viewCount}</span>
      </span>
      <a
        className="blog-meta__item"
        href="#blog-comments"
        aria-label={`Комментарии: ${comments.length}`}
        onClick={(event) => {
          const node = document.getElementById("blog-comments");
          if (!node) return;
          event.preventDefault();
          const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          node.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
          if (window.location.hash !== "#blog-comments") {
            history.pushState(null, "", "#blog-comments");
          }
        }}
      >
        <svg viewBox="4 5 16 14" aria-hidden="true">
          <path d={COMMENT} />
        </svg>
        <span>{comments.length}</span>
      </a>
      {path ? (
        <ShareProfileButton path={path} className="blog-meta__item" label="Скопировать ссылку" />
      ) : null}
    </span>
  );
}

function BlogLike() {
  const { liked, likeCount, vote, voteError, signedIn, openGate } = useBlogLive();
  return (
    <div className="blog-like">
      <p className="blog-like__ask">Статья была полезна?</p>
      <button
        type="button"
        className={liked ? "is-on" : undefined}
        onClick={() => {
          if (!signedIn) {
            openGate(USEFUL_GATE);
            return;
          }
          void vote();
        }}
        aria-pressed={liked}
        aria-label={
          liked
            ? `Убрать отметку, статья была полезна: ${likeCount}`
            : `Статья была полезна: ${likeCount}`
        }
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={LIKE} />
        </svg>
        <span>{likeCount}</span>
      </button>
      {voteError ? <span role="alert">{voteError}</span> : null}
    </div>
  );
}

function ReplySlot({ open, children }: { open: boolean; children: (live: boolean) => ReactNode }) {
  const [present, setPresent] = useState(false);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (open) setPresent(true);
    else setShown(false);
  }, [open]);
  useEffect(() => {
    if (!present || !open) return;
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, [present, open]);
  useEffect(() => {
    if (open || !present) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPresent(false);
      return;
    }
    const timer = window.setTimeout(() => setPresent(false), 380);
    return () => window.clearTimeout(timer);
  }, [open, present]);
  if (!present) return null;
  return (
    <div
      className={shown ? "blog-reply-slot is-open" : "blog-reply-slot"}
      onTransitionEnd={(event) => {
        if (event.target !== event.currentTarget || event.propertyName !== "grid-template-rows")
          return;
        if (!open) setPresent(false);
      }}
    >
      <div className="blog-reply-slot__clip">{children(shown)}</div>
    </div>
  );
}

function ReplyForm({
  name,
  live,
  text,
  photo,
  pending,
  error,
  onText,
  onPhoto,
  onCancel,
  onSubmit,
}: {
  name: string;
  live: boolean;
  text: string;
  photo: DraftPhoto | null;
  pending: boolean;
  error: string;
  onText: (value: string) => void;
  onPhoto: (file: File | null, pasted?: boolean) => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  const field = useRef<HTMLElement>(null);
  const length = blogTextLength(text);
  useEffect(() => {
    if (!live) return;
    const node = field.current;
    if (!node) return;
    node.focus({ preventScroll: true });
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(
      () => {
        node.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
      },
      reduce ? 0 : 280,
    );
    return () => window.clearTimeout(timer);
  }, [live]);
  return (
    <form
      className="blog-reply-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="blog-reply-form__head">
        <span>Ответ для {name}</span>
        <button type="button" className="blog-reply-cancel" onClick={onCancel}>
          Отмена
        </button>
      </div>
      {photo ? <PhotoDraft photo={photo} onClear={() => onPhoto(null)} /> : null}
      <CommentField
        field={field}
        label={`Ответ для ${name}`}
        text={text}
        pending={pending}
        sendLabel="Ответить"
        canSend={(Boolean(text.trim()) || Boolean(photo)) && length <= BLOG_COMMENT_MAX}
        onText={onText}
        onPaste={(event) => {
          const image = pastedImage(event.clipboardData);
          if (!image) return;
          event.preventDefault();
          onPhoto(image, true);
        }}
        onPick={(file) => onPhoto(file)}
      />
      <p
        className={
          length > BLOG_COMMENT_MAX
            ? "blog-comment-form__count is-over"
            : "blog-comment-form__count"
        }
      >
        {length}/{BLOG_COMMENT_MAX}
      </p>
      {error ? (
        <p className="blog-reply-form__error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function CommentThread({
  comment,
  depth,
  comments,
  signedIn,
  commentReturn,
  onReply,
  onReport,
  onGate,
  onVote,
  onAskDelete,
  onError,
  replyTo,
  replyText,
  replyPhoto,
  replyPending,
  replyError,
  onReplyText,
  onReplyPhoto,
  onReplyCancel,
  onReplySubmit,
}: {
  comment: BlogCommentView;
  depth: number;
  comments: BlogCommentView[];
  signedIn: boolean;
  commentReturn: string;
  onReply: (id: string) => void;
  onReport: (id: string) => void;
  onGate: () => void;
  onVote: (id: string, direction: "up" | "down") => void;
  onAskDelete: (id: string) => void;
  onError: (message: string) => void;
  replyTo: string;
  replyText: string;
  replyPhoto: DraftPhoto | null;
  replyPending: boolean;
  replyError: string;
  onReplyText: (value: string) => void;
  onReplyPhoto: (file: File | null, pasted?: boolean) => void;
  onReplyCancel: () => void;
  onReplySubmit: () => void;
}) {
  const children = comments.filter((item) => item.parentId === comment.id);
  const canReply = depth < COMMENT_DEPTH && !comment.removed;
  const body = (
    <CommentBody
      comment={comment}
      reply={depth > 1}
      onAskDelete={onAskDelete}
      onReply={canReply && signedIn ? () => onReply(comment.id) : undefined}
      onReport={
        comment.mine
          ? undefined
          : () => {
              if (!signedIn) {
                onGate();
                return;
              }
              onReport(comment.id);
            }
      }
      replyHref={canReply && !signedIn ? commentReturn : undefined}
      onVote={(direction) => onVote(comment.id, direction)}
      replying={replyTo === comment.id}
    />
  );
  const composer = canReply ? (
    <ReplySlot open={replyTo === comment.id}>
      {(live) => (
        <ReplyForm
          name={comment.authorNick}
          live={live}
          text={replyText}
          photo={replyPhoto}
          pending={replyPending}
          error={replyError}
          onText={onReplyText}
          onPhoto={onReplyPhoto}
          onCancel={onReplyCancel}
          onSubmit={onReplySubmit}
        />
      )}
    </ReplySlot>
  ) : null;
  const below = children.map((child) => (
    <CommentThread
      key={child.id}
      comment={child}
      depth={depth + 1}
      comments={comments}
      signedIn={signedIn}
      commentReturn={commentReturn}
      onReply={onReply}
      onReport={onReport}
      onGate={onGate}
      onVote={onVote}
      onAskDelete={onAskDelete}
      onError={onError}
      replyTo={replyTo}
      replyText={replyText}
      replyPending={replyPending}
      replyError={replyError}
      onReplyText={onReplyText}
      onReplyCancel={onReplyCancel}
      onReplySubmit={onReplySubmit}
    />
  ));
  if (depth === 1) {
    return (
      <article className="blog-comment" id={`comment-${comment.id}`}>
        {body}
        {composer}
        {below}
      </article>
    );
  }
  return (
    <div className="blog-comment__reply" id={`comment-${comment.id}`}>
      {body}
      {composer}
      {below}
    </div>
  );
}

export function BlogTalk({ article }: { article: BlogArticle }) {
  const router = useRouter();
  const { comments, setComments, openGate } = useBlogLive();
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<DraftPhoto | null>(null);
  const [replyId, setReplyId] = useState("");
  const [replyText, setReplyText] = useState("");
  const [replyPhoto, setReplyPhoto] = useState<DraftPhoto | null>(null);
  const [replyError, setReplyError] = useState("");
  const [replyPending, setReplyPending] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [reportId, setReportId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState<(typeof REPORT_REASONS)[number]["id"]>(
    REPORT_REASONS[0].id,
  );
  const [reportNote, setReportNote] = useState("");
  const [reportError, setReportError] = useState("");
  const [reporting, setReporting] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [directory, setDirectory] = useState<BlogMention[]>([]);
  const mentions = useMemo(() => {
    const faces = new Map<string, BlogMention>();
    for (const person of article.mentions) faces.set(person.nick, person);
    for (const person of directory) faces.set(person.nick, person);
    return [...faces.values()];
  }, [article.mentions, directory]);
  useEffect(() => {
    if (!article.signedIn) return;
    let live = true;
    void listBlogMentionsFn()
      .then((rows) => {
        if (live) setDirectory(rows);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [article.signedIn]);
  const commentLength = blogTextLength(text);
  const reportLength = reviewTextLength(reportNote);
  const here =
    article.path ||
    (article.categorySlug
      ? `/blog/${article.categorySlug}/${article.slug}`
      : `/blog/${article.slug}`);
  const commentReturn = `${here}#blog-comments`;

  function openReply(id: string) {
    setReplyError("");
    if (replyId === id) {
      setReplyId("");
      return;
    }
    setReplyText("");
    setReplyPhoto((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
    setReplyId(id);
  }

  function keepPhoto(
    current: DraftPhoto | null,
    file: File | null,
    pasted: boolean,
    set: (photo: DraftPhoto | null) => void,
    fail: (message: string) => void,
  ) {
    if (!file) {
      if (current) URL.revokeObjectURL(current.url);
      set(null);
      return;
    }
    void draftPhoto(file, pasted)
      .then((next) => {
        if (current) URL.revokeObjectURL(current.url);
        set(next);
        fail("");
      })
      .catch((cause) => fail(cause instanceof Error ? cause.message : "Не удалось прочитать фото."));
  }

  function submitReply() {
    if (!replyId || replyPending || (!replyText.trim() && !replyPhoto)) return;
    if (blogTextLength(replyText) > BLOG_COMMENT_MAX) return;
    const parentId = replyId;
    setReplyPending(true);
    setReplyError("");
    void addBlogCommentFn({
      data: {
        id: article.id,
        body: replyText,
        parentId,
        image: replyPhoto ? { fileName: replyPhoto.name, dataUrl: replyPhoto.dataUrl } : undefined,
      },
    })
      .then((comment) => {
        setComments((list) => [...list, { ...comment, mine: true }]);
        setReplyText("");
        setReplyPhoto((current) => {
          if (current) URL.revokeObjectURL(current.url);
          return null;
        });
        setReplyId("");
      })
      .catch((cause) => setReplyError(readError(cause)))
      .finally(() => setReplyPending(false));
  }

  function voteComment(id: string, direction: "up" | "down") {
    if (!article.signedIn) {
      openGate(COMMENT_VOTE_GATE);
      return;
    }
    const previous = comments.find((item) => item.id === id);
    if (!previous) return;
    setComments((list) =>
      list.map((item) => (item.id === id ? stepCommentVote(item, direction) : item)),
    );
    void toggleBlogCommentVoteFn({ data: { id, direction } })
      .then((result) => {
        setComments((list) =>
          list.map((item) =>
            item.id === id
              ? {
                  ...item,
                  upCount: result.up,
                  downCount: result.down,
                  viewerVote: result.direction,
                }
              : item,
          ),
        );
      })
      .catch((cause) => {
        setComments((list) => list.map((item) => (item.id === id ? previous : item)));
        if (isAuthorizationRequired(cause)) {
          openGate(COMMENT_VOTE_GATE);
          return;
        }
        setError(readError(cause));
      });
  }

  return (
    <BlogMentionFaces.Provider value={mentions}>
    <section className="blog-talk" aria-label="Комментарии">
      <BlogLike />
      {article.viewerStaff && article.status !== "draft" ? (
        <button
          type="button"
          className="blog-staff"
          onClick={() => {
            void setBlogHiddenFn({ data: { id: article.id, hidden: article.status !== "hidden" } })
              .then(() => router.invalidate())
              .catch((cause) => setError(readError(cause)));
          }}
        >
          {article.status === "hidden" ? "Вернуть на сайт" : "Скрыть статью"}
        </button>
      ) : null}
      <div className="blog-comments" id="blog-comments">
        <div className="blog-comments__head">
          <h2>
            Комментарии
            {comments.length > 0 ? ` · ${comments.length}` : ""}
          </h2>
        </div>
        {comments.length === 0 ? (
          <p className="blog-comments__empty">Комментариев пока нет.</p>
        ) : null}
        {comments
          .filter((comment) => !comment.parentId)
          .map((comment) => (
            <CommentThread
              key={comment.id}
              comment={comment}
              depth={1}
              comments={comments}
              signedIn={article.signedIn}
              commentReturn={commentReturn}
              onReply={openReply}
              onReport={(id) => {
                setReportError("");
                setReportId(id);
              }}
              onGate={() => openGate(COMMENT_REPORT_GATE)}
              onVote={voteComment}
              onAskDelete={setDeleteId}
              onError={setError}
              replyTo={replyId}
              replyText={replyText}
              replyPhoto={replyPhoto}
              replyPending={replyPending}
              replyError={replyError}
              onReplyText={setReplyText}
              onReplyPhoto={(file, pasted) => keepPhoto(replyPhoto, file, pasted === true, setReplyPhoto, setReplyError)}
              onReplyCancel={() => setReplyId("")}
              onReplySubmit={submitReply}
            />
          ))}
        {article.signedIn ? (
          <form
            className="blog-comment-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (pending) return;
              setPending(true);
              setError("");
              void addBlogCommentFn({
                data: {
                  id: article.id,
                  body: text,
                  image: photo ? { fileName: photo.name, dataUrl: photo.dataUrl } : undefined,
                },
              })
                .then((comment) => {
                  setComments((list) => [...list, { ...comment, mine: true }]);
                  setText("");
                  setPhoto((current) => {
                    if (current) URL.revokeObjectURL(current.url);
                    return null;
                  });
                })
                .catch((cause) => setError(readError(cause)))
                .finally(() => setPending(false));
            }}
          >
            {photo ? <PhotoDraft photo={photo} onClear={() => keepPhoto(photo, null, false, setPhoto, setError)} /> : null}
            <CommentField
              id="blog-comment"
              label="Комментарий"
              text={text}
              pending={pending}
              sendLabel="Отправить"
              canSend={(Boolean(text.trim()) || Boolean(photo)) && commentLength <= BLOG_COMMENT_MAX}
              onText={setText}
              onPaste={(event) => {
                const image = pastedImage(event.clipboardData);
                if (!image) return;
                event.preventDefault();
                keepPhoto(photo, image, true, setPhoto, setError);
              }}
              onPick={(file) => keepPhoto(photo, file, false, setPhoto, setError)}
            />
            <p
              className={
                commentLength > BLOG_COMMENT_MAX
                  ? "blog-comment-form__count is-over"
                  : "blog-comment-form__count"
              }
            >
              {commentLength}/{BLOG_COMMENT_MAX}
            </p>
          </form>
        ) : (
          <div className="blog-comment-gate">
            <Link
              className="blog-comment-add"
              to="/auth/login"
              search={{ redirect: commentReturn }}
            >
              Оставьте ваш комментарий
            </Link>
          </div>
        )}
      </div>
      <Dialog
        open={reportId !== null}
        onOpenChange={(open) => {
          if (open || reporting) return;
          setReportId(null);
          setReportNote("");
          setReportError("");
          setReportReason(REPORT_REASONS[0].id);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Пожаловаться на комментарий</DialogTitle>
          </DialogHeader>
          <form
            className="blog-report"
            onSubmit={(event) => {
              event.preventDefault();
              if (
                !reportId ||
                reporting ||
                !reportNote.trim() ||
                reportLength > REPORT_COMMENT_MAX_LENGTH
              )
                return;
              setReporting(true);
              setReportError("");
              void reportBlogCommentFn({
                data: { id: reportId, reason: reportReason, comment: reportNote.trim() },
              })
                .then((result) => {
                  if (result.duplicate) {
                    setReportError("Вы уже жаловались на этот комментарий.");
                    return;
                  }
                  setReportId(null);
                  setReportNote("");
                  setReportReason(REPORT_REASONS[0].id);
                })
                .catch((cause) => setReportError(readError(cause)))
                .finally(() => setReporting(false));
            }}
          >
            <label>
              Причина
              <select
                value={reportReason}
                onChange={(event) =>
                  setReportReason(event.target.value as (typeof REPORT_REASONS)[number]["id"])
                }
              >
                {REPORT_REASONS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Комментарий
              <textarea
                value={reportNote}
                onChange={(event) => setReportNote(event.target.value)}
                placeholder="Опишите, что случилось"
                maxLength={2000}
                required
              />
            </label>
            <p className={reportLength > REPORT_COMMENT_MAX_LENGTH ? "is-over" : undefined}>
              {reportLength}/{REPORT_COMMENT_MAX_LENGTH}
            </p>
            {reportError ? (
              <p className="blog-report__error" role="alert">
                {reportError}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={reporting || !reportNote.trim() || reportLength > REPORT_COMMENT_MAX_LENGTH}
            >
              {reporting ? "Отправка…" : "Отправить"}
            </button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={deleteId !== null}
        onOpenChange={(open) => {
          if (open || deleting) return;
          setDeleteId(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Удалить комментарий?</DialogTitle>
          </DialogHeader>
          <p className="blog-comment-delete__note">
            Если ответов нет, комментарий исчезнет. Если ответы есть, на его месте останется пометка,
            а сами ответы сохранятся.
          </p>
          <div className="blog-comment-delete__actions">
            <button
              type="button"
              disabled={deleting || !deleteId}
              onClick={() => {
                if (!deleteId || deleting) return;
                const id = deleteId;
                setDeleting(true);
                setError("");
                void deleteOwnBlogCommentFn({ data: { id } })
                  .then((result) => {
                    const gone = new Set(result.removedIds);
                    setComments((list) =>
                      list
                        .filter((item) => !gone.has(item.id))
                        .map((item) =>
                          item.id === result.keptId
                            ? { ...item, removed: true, mine: false, body: "", image: false }
                            : item,
                        ),
                    );
                    if (replyId === id || gone.has(replyId)) setReplyId("");
                    setDeleteId(null);
                  })
                  .catch((cause) => setError(readError(cause)))
                  .finally(() => setDeleting(false));
              }}
            >
              {deleting ? "Удаление…" : "Удалить"}
            </button>
            <button type="button" disabled={deleting} onClick={() => setDeleteId(null)}>
              Отмена
            </button>
          </div>
        </DialogContent>
      </Dialog>
      {error ? (
        <p className="blog-talk__error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
    </BlogMentionFaces.Provider>
  );
}

function BlogAuthGate({
  gate,
  redirect,
  onClose,
}: {
  gate: AuthGate;
  redirect: string;
  onClose: () => void;
}) {
  const titleId = useId();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="blog-gate-backdrop" onClick={onClose}>
      <div
        className="blog-gate"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <DialogCloseButton onClick={onClose} />
        <h2 id={titleId}>{gate.title}</h2>
        <p>{gate.message}</p>
        <div className="blog-gate__actions">
          <Link className="blog-gate__go" to="/auth/login" search={{ redirect }}>
            Войти
          </Link>
          <button type="button" className="blog-gate__close" onClick={onClose}>
            Закрыть
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
