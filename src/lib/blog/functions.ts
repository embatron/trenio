import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { consumeRateLimit, RATE_LIMITED_MESSAGE } from "@/auth/rate-limit";
import { optionalAuthMiddleware, requireAuthMiddleware } from "@/auth/middleware";
import { getSessionUserFromToken } from "@/auth/service";
import { readSessionToken } from "@/auth/session";
import { AuthError } from "@/lib/auth/errors";
import { notifyAuthorAboutBlogPost, notifyStaffAboutBlogPost } from "@/lib/blog/mail.server";
import { recordBlogDecisionNotice } from "@/lib/notices/service";
import { listBlogTagCatalog } from "@/lib/blog/tag-catalog";
import { BLOG_COMMENT_INPUT_CAP } from "@/lib/blog/document";
import { BLOG_TAG_MAX } from "@/lib/blog/tags";
import { joinTrainerName } from "@/lib/catalog/trainer-name";
import { reviewTextLength } from "@/lib/catalog/review-html";
import { logCaught, writeLog } from "@/lib/log/logger";
import {
  addBlogComment,
  createOwnBlogDraft,
  deleteOwnBlogComment,
  deleteOwnBlogDraft,
  hideReportedBlogComment,
  reportBlogComment,
  getBlogAuthor,
  getOwnBlogPost,
  getOwnBlogPreview,
  getPublicBlogArticle,
  getClubPublicBlog,
  getTrainerPublicBlog,
  listBlogAuthors,
  listBlogMentionNicks,
  listBlogMentions,
  listBlogSubmissions,
  listCategoryBlogTiles,
  listOwnBlogPosts,
  listBlogThemes,
  listPublicBlogTiles,
  moderateBlogPost,
  recordBlogPostView,
  saveOwnBlogPost,
  setBlogPostHidden,
  storeBlogImage,
  toggleBlogCommentVote,
  toggleBlogVote,
} from "@/lib/blog/service";

export type { BlogSubmission } from "@/lib/blog/service";

const idSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-f-]{36}$/i);

function missingTable(error: unknown) {
  return Boolean(
    error &&
    typeof error === "object" &&
    "code" in error &&
    (error as { code?: string }).code === "42P01",
  );
}

export const createOwnBlogDraftFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    const limit = await consumeRateLimit(`blog:create:${context.user.id}`, 60 * 60_000, 30);
    if (!limit.ok) throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    try {
      const created = await createOwnBlogDraft(context.user);
      void writeLog({
        level: "info",
        domain: "form",
        action: "trainer.blog.create",
        outcome: "success",
        message: "Черновик статьи создан.",
        actorUserId: context.user.id,
        target: created.id,
        route: "/me/blog",
      });
      return created;
    } catch (error) {
      logCaught("form", "trainer.blog.create", error, {
        actorUserId: context.user.id,
        route: "/me/blog",
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось создать статью.", "VALIDATION");
    }
  });

export const listOwnBlogPostsFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    try {
      return await listOwnBlogPosts(context.user);
    } catch (error) {
      if (missingTable(error)) return { tiles: [], authorNick: "" };
      logCaught("form", "trainer.blog.list", error, {
        actorUserId: context.user.id,
        route: "/me/blog",
      });
      throw new AuthError("Не удалось открыть статьи.", "VALIDATION");
    }
  });

export const getOwnBlogPostFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ id: idSchema }))
  .handler(async ({ data, context }) => {
    try {
      return await getOwnBlogPost(context.user, data.id);
    } catch (error) {
      logCaught("form", "trainer.blog.read", error, {
        actorUserId: context.user.id,
        target: data.id,
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось открыть статью.", "VALIDATION");
    }
  });

export const getOwnBlogPreviewFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ id: idSchema }))
  .handler(async ({ data, context }) => {
    try {
      return await getOwnBlogPreview(context.user, data.id);
    } catch (error) {
      logCaught("form", "trainer.blog.preview", error, {
        actorUserId: context.user.id,
        target: data.id,
      });
      if (error instanceof AuthError) throw error;
      return null;
    }
  });

export const listBlogTagCatalogFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    try {
      return await listBlogTagCatalog();
    } catch (error) {
      logCaught("form", "trainer.blog.tag", error, {
        actorUserId: context.user.id,
        route: "/me/blog",
      });
      return [];
    }
  });

export const saveOwnBlogPostFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      id: idSchema,
      title: z.string().max(400),
      dek: z.string().max(2000),
      coverPath: z.string().max(300),
      coverFocus: z.string().max(7),
      tags: z.array(z.string().max(80)).max(BLOG_TAG_MAX),
      section: z.string().trim().max(40).optional().default(""),
      editor: z.unknown(),
      intent: z.enum(["save", "publish", "unpublish"]),
    }),
  )
  .handler(async ({ data, context }) => {
    const limit = await consumeRateLimit(`blog:save:${context.user.id}`, 60 * 60_000, 120);
    if (!limit.ok) throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    try {
      if (data.editor == null || typeof data.editor !== "object") {
        throw new AuthError("Пустой текст статьи.", "VALIDATION");
      }
      let packed = "";
      try {
        packed = JSON.stringify(data.editor);
      } catch {
        throw new AuthError("Пустой текст статьи.", "VALIDATION");
      }
      if (packed.length > 300_000) {
        throw new AuthError("Текст статьи слишком большой.", "VALIDATION");
      }
      const saved = await saveOwnBlogPost(context.user, { ...data, editor: data.editor });
      const action =
        data.intent === "publish"
          ? "trainer.blog.publish"
          : data.intent === "unpublish"
            ? "trainer.blog.unpublish"
            : "trainer.blog.save";
      void writeLog({
        level: "info",
        domain: "form",
        action,
        outcome: "success",
        message:
          data.intent === "publish"
            ? saved.held
              ? "Изменения статьи отправлены на модерацию."
              : "Статья отправлена на модерацию."
            : data.intent === "unpublish"
              ? "Статья возвращена в черновик."
              : saved.held
                ? "Правки опубликованной статьи сохранены."
                : "Статья сохранена.",
        actorUserId: context.user.id,
        target: data.id,
        route: "/me/blog",
        context: { status: saved.status, category: saved.tags[0]?.slug ?? "", held: saved.held },
      });
      if (data.intent === "publish" && (saved.status === "pending" || saved.held)) {
        try {
          await notifyStaffAboutBlogPost({
            title: saved.title,
            authorName: joinTrainerName(context.user.firstName, context.user.lastName),
            update: saved.held,
          });
        } catch (error) {
          logCaught("email", "email.blog", error, {
            actorUserId: context.user.id,
            target: data.id,
            route: "/me/blog",
          });
        }
      }
      return saved;
    } catch (error) {
      logCaught("form", "trainer.blog.save", error, {
        actorUserId: context.user.id,
        target: data.id,
        route: "/me/blog",
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось сохранить статью.", "VALIDATION");
    }
  });

export const deleteOwnBlogDraftFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ id: idSchema }))
  .handler(async ({ data, context }) => {
    try {
      await deleteOwnBlogDraft(context.user, data.id);
      void writeLog({
        level: "info",
        domain: "form",
        action: "trainer.blog.delete",
        outcome: "success",
        message: "Черновик статьи удалён.",
        actorUserId: context.user.id,
        target: data.id,
        route: "/me/blog",
      });
      return { ok: true as const };
    } catch (error) {
      logCaught("form", "trainer.blog.delete", error, {
        actorUserId: context.user.id,
        target: data.id,
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось удалить черновик.", "VALIDATION");
    }
  });

export const uploadBlogImageFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ id: idSchema, image: z.string().max(2_900_000) }))
  .handler(async ({ data, context }) => {
    const limit = await consumeRateLimit(`blog:image:${context.user.id}`, 60 * 60_000, 40);
    if (!limit.ok) throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    try {
      const stored = await storeBlogImage(context.user, data.id, data.image);
      void writeLog({
        level: "info",
        domain: "form",
        action: "trainer.blog.image",
        outcome: "success",
        message: "Фото статьи сохранено.",
        actorUserId: context.user.id,
        target: data.id,
        route: "/me/blog",
      });
      return stored;
    } catch (error) {
      logCaught("form", "trainer.blog.image", error, {
        actorUserId: context.user.id,
        target: data.id,
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось сохранить фото.", "VALIDATION");
    }
  });

export const listPublicBlogFn = createServerFn({ method: "GET" })
  .validator(z.object({ tag: z.string().trim().max(60).optional() }).optional())
  .handler(async ({ data }) => {
    try {
      const [tiles, catalog] = await Promise.all([
        listPublicBlogTiles(data?.tag ?? ""),
        listBlogThemes(),
      ]);
      return { tiles, themes: catalog.themes, total: catalog.total };
    } catch (error) {
      if (missingTable(error)) return { tiles: [], themes: [], total: 0 };
      logCaught("catalog", "blog.list", error, { route: "/blog" });
      return { tiles: [], themes: [], total: 0 };
    }
  });

export const listBlogThemesFn = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return await listBlogThemes();
  } catch (error) {
    if (missingTable(error)) return { themes: [], total: 0 };
    logCaught("catalog", "blog.themes", error, { route: "/blog" });
    return { themes: [], total: 0 };
  }
});

export const listCategoryBlogFn = createServerFn({ method: "GET" })
  .validator(z.object({ category: z.string().trim().max(40) }))
  .handler(async ({ data }) => {
    try {
      return await listCategoryBlogTiles(data.category);
    } catch (error) {
      if (missingTable(error)) return [];
      logCaught("catalog", "blog.category", error, { target: data.category, route: "/blog" });
      return [];
    }
  });

export const getBlogArticleFn = createServerFn({ method: "GET" })
  .middleware([optionalAuthMiddleware])
  .validator(
    z.object({
      category: z.string().trim().max(40),
      slug: z.string().trim().max(60),
      review: z.boolean().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    try {
      return await getPublicBlogArticle(data.category, data.slug, context.user, data.review === true);
    } catch (error) {
      if (missingTable(error)) return null;
      logCaught("catalog", "blog.article", error, {
        target: `${data.category}/${data.slug}`,
        route: "/blog",
      });
      return null;
    }
  });

export const toggleBlogVoteFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ id: idSchema }))
  .handler(async ({ data, context }) => {
    const limit = await consumeRateLimit(`blog:vote:${context.user.id}`, 60 * 60_000, 40);
    if (!limit.ok) throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    try {
      const result = await toggleBlogVote(context.user.id, data.id);
      void writeLog({
        level: "info",
        domain: "form",
        action: "form.blog.vote",
        outcome: "success",
        message: result.on ? "Статья отмечена полезной." : "Отметка «полезно» снята.",
        actorUserId: context.user.id,
        target: data.id,
        context: { kind: "useful" },
      });
      return result;
    } catch (error) {
      logCaught("form", "form.blog.vote", error, { actorUserId: context.user.id, target: data.id });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось сохранить голос.", "VALIDATION");
    }
  });

export const toggleBlogCommentVoteFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ id: idSchema, direction: z.enum(["up", "down"]) }))
  .handler(async ({ data, context }) => {
    const limit = await consumeRateLimit(`blog:comment-vote:${context.user.id}`, 60 * 60_000, 80);
    if (!limit.ok) throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    try {
      const result = await toggleBlogCommentVote(context.user.id, data.id, data.direction);
      void writeLog({
        level: "info",
        domain: "form",
        action: "form.blog.comment.vote",
        outcome: "success",
        message: result.direction ? "Оценка комментария сохранена." : "Оценка комментария снята.",
        actorUserId: context.user.id,
        target: data.id,
        context: { direction: result.direction ?? "off" },
      });
      return result;
    } catch (error) {
      logCaught("form", "form.blog.comment.vote", error, {
        actorUserId: context.user.id,
        target: data.id,
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось сохранить оценку.", "VALIDATION");
    }
  });

export const addBlogCommentFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      id: idSchema,
      body: z.string().max(BLOG_COMMENT_INPUT_CAP),
      parentId: z.string().max(40).optional(),
      image: z
        .object({
          fileName: z.string().trim().min(1).max(180),
          dataUrl: z.string().min(32).max(7_200_000),
        })
        .optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const limit = await consumeRateLimit(`blog:comment:${context.user.id}`, 60 * 60_000, 20);
    if (!limit.ok) throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    try {
      const comment = await addBlogComment(
        context.user,
        data.id,
        data.body,
        data.parentId ?? "",
        data.image,
      );
      void writeLog({
        level: "info",
        domain: "form",
        action: "form.blog.comment",
        outcome: "success",
        message: "Комментарий к статье сохранён.",
        actorUserId: context.user.id,
        target: data.id,
        context: { chars: reviewTextLength(comment.body), image: comment.image },
      });
      return comment;
    } catch (error) {
      logCaught("form", "form.blog.comment", error, {
        actorUserId: context.user.id,
        target: data.id,
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось сохранить комментарий.", "VALIDATION");
    }
  });

export const reportBlogCommentFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      id: idSchema,
      reason: z.enum(["spam", "abuse", "contact", "other"]),
      comment: z.string().max(2000),
    }),
  )
  .handler(async ({ data, context }) => {
    const limit = await consumeRateLimit(`blog:comment-report:${context.user.id}`, 60 * 60_000, 20);
    if (!limit.ok) throw new AuthError(RATE_LIMITED_MESSAGE, "RATE_LIMITED");
    try {
      const result = await reportBlogComment(context.user, data.id, data.reason, data.comment);
      void writeLog({
        level: "info",
        domain: "form",
        action: "form.blog.comment.report",
        outcome: "success",
        message: result.duplicate
          ? "Повторная жалоба на комментарий не записана."
          : "Жалоба на комментарий записана.",
        actorUserId: context.user.id,
        target: data.id,
        context: { reason: data.reason, commentLength: reviewTextLength(data.comment) },
      });
      return result;
    } catch (error) {
      logCaught("form", "form.blog.comment.report", error, {
        actorUserId: context.user.id,
        target: data.id,
        context: { reason: data.reason, commentLength: reviewTextLength(data.comment) },
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось отправить жалобу.", "VALIDATION");
    }
  });

export const hideReportedBlogCommentFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ id: idSchema }))
  .handler(async ({ data, context }) => {
    try {
      const hidden = await hideReportedBlogComment(context.user, data.id);
      void writeLog({
        level: "info",
        domain: "form",
        action: "form.blog.comment.hide",
        outcome: "success",
        message: "Комментарий скрыт по жалобе.",
        actorUserId: context.user.id,
        target: hidden.commentId,
      });
      return { ok: true as const };
    } catch (error) {
      logCaught("form", "form.blog.comment.hide", error, {
        actorUserId: context.user.id,
        target: data.id,
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось скрыть комментарий.", "VALIDATION");
    }
  });

export const deleteOwnBlogCommentFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ id: idSchema }))
  .handler(async ({ data, context }) => {
    try {
      const removed = await deleteOwnBlogComment(context.user, data.id);
      void writeLog({
        level: "info",
        domain: "form",
        action: "form.blog.comment",
        outcome: "success",
        message: removed.keptId
          ? "Комментарий к статье снят, ответы оставлены."
          : "Комментарий к статье удалён.",
        actorUserId: context.user.id,
        target: removed.postId,
      });
      return { ok: true as const, keptId: removed.keptId, removedIds: removed.removedIds };
    } catch (error) {
      logCaught("form", "form.blog.comment", error, {
        actorUserId: context.user.id,
        target: data.id,
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось удалить комментарий.", "VALIDATION");
    }
  });

export const setBlogHiddenFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ id: idSchema, hidden: z.boolean() }))
  .handler(async ({ data, context }) => {
    try {
      const result = await setBlogPostHidden(context.user, data.id, data.hidden);
      void writeLog({
        level: "info",
        domain: "admin",
        action: "trainer.blog.hide",
        outcome: "success",
        message: data.hidden ? "Статья скрыта сотрудником." : "Статья возвращена сотрудником.",
        actorUserId: context.user.id,
        target: result.trainerSlug,
        context: { postId: data.id, status: result.status },
      });
      return result;
    } catch (error) {
      logCaught("admin", "trainer.blog.hide", error, {
        actorUserId: context.user.id,
        target: data.id,
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось изменить видимость статьи.", "VALIDATION");
    }
  });

export const listBlogSubmissionsFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async ({ context }) => {
    if (!context.user.roles.some((role) => role === "admin" || role === "superadmin")) {
      throw new AuthError("Недостаточно прав.", "FORBIDDEN");
    }
    try {
      return await listBlogSubmissions();
    } catch (error) {
      if (missingTable(error)) return [];
      logCaught("admin", "trainer.blog.queue", error, {
        actorUserId: context.user.id,
        route: "/admin/blog",
      });
      return [];
    }
  });

export const moderateBlogPostFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(
    z.object({
      id: idSchema,
      status: z.enum(["published", "rejected"]),
      note: z.string().trim().max(500).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    try {
      const result = await moderateBlogPost(context.user, data.id, data.status, data.note ?? "");
      void writeLog({
        level: "info",
        domain: "admin",
        action: "trainer.blog.moderate",
        outcome: "success",
        message: result.update
          ? data.status === "published"
            ? "Изменения статьи опубликованы."
            : "Изменения статьи отклонены."
          : data.status === "published"
            ? "Статья опубликована модератором."
            : "Статья отклонена модератором.",
        actorUserId: context.user.id,
        target: result.trainerSlug,
        context: { postId: data.id, status: result.status, update: result.update },
      });
      await recordBlogDecisionNotice({
        userId: result.authorUserId,
        postId: data.id,
        title: result.title,
        decision: data.status,
        update: result.update,
        path: result.path,
      });
      try {
        await notifyAuthorAboutBlogPost({
          email: result.email,
          emailVerifiedAt: result.emailVerifiedAt,
          title: result.title,
          status: data.status,
          note: result.note,
          path: result.path,
          update: result.update,
        });
      } catch (error) {
        logCaught("email", "email.blog", error, {
          actorUserId: context.user.id,
          target: data.id,
          route: "/admin/blog",
        });
      }
      return { status: result.status };
    } catch (error) {
      logCaught("admin", "trainer.blog.moderate", error, {
        actorUserId: context.user.id,
        target: data.id,
        route: "/admin/blog",
      });
      if (error instanceof AuthError) throw error;
      throw new AuthError("Не удалось сохранить решение.", "VALIDATION");
    }
  });

export const listBlogMentionNicksFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async () => {
    try {
      return await listBlogMentionNicks();
    } catch (error) {
      if (missingTable(error)) return [];
      logCaught("catalog", "blog.mentions", error, { route: "/blog" });
      return [];
    }
  });

export const listBlogMentionsFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .handler(async () => {
    try {
      return await listBlogMentions();
    } catch (error) {
      if (missingTable(error)) return [];
      logCaught("catalog", "blog.mentions", error, { route: "/blog" });
      return [];
    }
  });

export const listBlogAuthorsFn = createServerFn({ method: "GET" }).handler(async () => {
  try {
    return await listBlogAuthors();
  } catch (error) {
    if (missingTable(error)) return [];
    logCaught("catalog", "blog.authors", error, { route: "/blog/author" });
    return [];
  }
});

export const getClubPublicBlogFn = createServerFn({ method: "GET" })
  .validator(z.object({ slug: z.string().trim().max(80) }))
  .handler(async ({ data }) => {
    try {
      return await getClubPublicBlog(data.slug);
    } catch (error) {
      if (missingTable(error)) return null;
      logCaught("catalog", "blog.trainer", error, { target: data.slug, route: "/clubs" });
      return null;
    }
  });

export const getTrainerPublicBlogFn = createServerFn({ method: "GET" })
  .validator(z.object({ slug: z.string().trim().max(60) }))
  .handler(async ({ data }) => {
    try {
      return await getTrainerPublicBlog(data.slug);
    } catch (error) {
      if (missingTable(error)) return null;
      logCaught("catalog", "blog.trainer", error, { target: data.slug, route: "/trainers" });
      return null;
    }
  });

export const getBlogAuthorFn = createServerFn({ method: "GET" })
  .validator(
    z.object({ nick: z.string().trim().max(60), tag: z.string().trim().max(60).optional() }),
  )
  .handler(async ({ data }) => {
    try {
      return await getBlogAuthor(data.nick, data.tag ?? "");
    } catch (error) {
      if (missingTable(error)) return null;
      logCaught("catalog", "blog.author", error, { target: data.nick, route: "/blog/author" });
      return null;
    }
  });

export const recordBlogViewFn = createServerFn({ method: "POST" })
  .validator(
    z.object({
      id: idSchema,
      referrer: z.string().max(500).optional(),
      src: z.string().max(16).optional(),
    }),
  )
  .handler(async ({ data }) => {
    try {
      const session = await getSessionUserFromToken(readSessionToken());
      await recordBlogPostView(data.id, session, { referrer: data.referrer, src: data.src });
    } catch (error) {
      if (!missingTable(error)) logCaught("catalog", "blog.view", error, { target: data.id });
    }
    return { ok: true as const };
  });
