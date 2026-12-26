// Live updates go out on /messages/live. Writes stay these functions.
import { createServerFn } from "@tanstack/react-start";

import { requireAuthMiddleware, requireSessionMiddleware } from "@/auth/middleware";
import { accountGatePath, mailboxStillRequired } from "@/lib/auth/auth-decisions";
import { staffNeedsTotp } from "@/lib/auth/staff-totp";
import { AuthError, isAuthError } from "@/lib/auth/errors";
import { z } from "zod";

import {
  conversationIdSchema,
  dismissReportSchema,
  editMessageSchema,
  reactMessageSchema,
  EMPTY_MESSAGING,
  ensureConversationSchema,
  listConversationsSchema,
  listMessagesSchema,
  listReportsSchema,
  markConversationReadSchema,
  reportMessageSchema,
  proposeSessionSchema,
  answerSessionSchema,
  sendMessageSchema,
  uploadMessageFileSchema,
} from "@/lib/messages/schemas";
import { reviewTextLength } from "@/lib/catalog/review-html";
import { writeLog } from "@/lib/log/logger";
import { answerSessionRequest, listMySessions, proposeSession } from "@/lib/messages/session-service";
import {
  aboutTrainerOnThread,
  blockPair,
  unblockPair,
  closeConversation,
  dismissReport,
  editMessage,
  ensureConversation,
  requireConversation,
  deleteConversationForViewer,
  hideConversation,
  listConversations,
  listMessages,
  listReports,
  markConversationRead,
  reopenConversation,
  reportMessage,
  sendMessage,
  toggleMessageLike,
  unreadSummary,
  uploadMessageFile,
} from "@/lib/messages/service";

function rethrowMessage(
  error: unknown,
  action: string,
  actorUserId: string,
  target?: string | null,
  context?: Record<string, unknown>,
): never {
  void writeLog({
    level: isAuthError(error) ? "warn" : "error",
    domain: "message",
    action,
    outcome: isAuthError(error) && (error.code === "FORBIDDEN" || error.code === "RATE_LIMITED") ? "denied" : "failure",
    message: isAuthError(error) ? error.message : "Сбой переписки.",
    actorUserId,
    target,
    error,
    context,
  });
  if (isAuthError(error)) throw error;
  throw new AuthError("Не удалось выполнить действие. Попробуйте ещё раз.", "VALIDATION");
}

function logMessage(action: string, actorUserId: string, message: string, target?: string | null, context?: Record<string, unknown>) {
  void writeLog({
    level: "info",
    domain: "message",
    action,
    outcome: "success",
    message,
    actorUserId,
    target,
    context,
  });
}

export const listConversationsFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(listConversationsSchema)
  .handler(async ({ data, context }) => {
    try {
      return await listConversations(context.user, data);
    } catch (error) {
      rethrowMessage(error, "message.list", context.user.id);
    }
  });

export const listMessagesFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(listMessagesSchema)
  .handler(async ({ data, context }) => {
    try {
      return await listMessages(context.user, data);
    } catch (error) {
      rethrowMessage(error, "message.thread", context.user.id, data.conversationId);
    }
  });

export const ensureConversationFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(ensureConversationSchema)
  .handler(async ({ data, context }) => {
    try {
      const result = await ensureConversation(context.user, data.trainerProfileSlug);
      logMessage("message.ensure", context.user.id, "Переписка открыта.", result.conversationId, {
        trainer: data.trainerProfileSlug,
        dropped: result.dropped,
      });
      return result;
    } catch (error) {
      rethrowMessage(error, "message.ensure", context.user.id, data.trainerProfileSlug);
    }
  });

export const clubTrainerNoteFn = createServerFn({ method: "GET" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({
    conversationId: z.string().uuid(),
    trainerSlug: z.string().trim().min(1).max(30),
  }))
  .handler(async ({ data, context }) => {
    const loaded = await requireConversation(context.user, data.conversationId, "read");
    const note = await aboutTrainerOnThread(
      loaded.conversation.clubProfileId,
      loaded.profile.ownerUserId,
      data.trainerSlug,
    );
    if (!note) return null;
    return { slug: note.slug, name: note.name, photo: note.photo, detail: note.detail };
  });

export const sendMessageFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(sendMessageSchema)
  .handler(async ({ data, context }) => {
    const target = data.conversationId ?? data.trainerProfileSlug ?? null;
    try {
      const result = await sendMessage(context.user, data);
      logMessage("message.send", context.user.id, "Сообщение сохранено.", target, {
        chars: data.body.length,
        files: data.attachmentIds.length,
        reply: Boolean(data.replyToId),
        about: Boolean(data.aboutTrainerSlug),
      });
      return result;
    } catch (error) {
      rethrowMessage(error, "message.send", context.user.id, target, {
        chars: data.body.length,
        files: data.attachmentIds.length,
      });
    }
  });

export const proposeSessionFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(proposeSessionSchema)
  .handler(async ({ data, context }) => {
    const target = data.conversationId ?? data.trainerProfileSlug ?? null;
    try {
      const result = await proposeSession(context.user, data);
      logMessage("message.session", context.user.id, "Запрос времени отправлен.", target, {
        slots: data.slots?.length ?? 0,
        week: Boolean(data.weekStarts),
        about: Boolean(data.aboutTrainerSlug),
      });
      return result;
    } catch (error) {
      rethrowMessage(error, "message.session", context.user.id, target, { slots: data.slots?.length ?? 0 });
    }
  });

export const proposeClubLinkFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ conversationId: z.string().uuid(), clubSlug: z.string().trim().min(1).max(30).optional() }))
  .handler(async ({ data, context }) => {
    try {
      const { proposeClubLinkInConversation } = await import("@/lib/clubs/club-link.server");
      const result = await proposeClubLinkInConversation(context.user, data.conversationId, data.clubSlug);
      logMessage("message.session", context.user.id, "Запрос привязки отправлен.", result.conversationId);
      return result;
    } catch (error) {
      rethrowMessage(error, "message.session", context.user.id, data.conversationId);
    }
  });

export const unlinkClubTrainerFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ conversationId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    try {
      const { unlinkClubTrainerInConversation } = await import("@/lib/clubs/club-link.server");
      const result = await unlinkClubTrainerInConversation(context.user, data.conversationId);
      logMessage("message.session", context.user.id, "Привязка тренера к клубу снята.", result.conversationId);
      return result;
    } catch (error) {
      rethrowMessage(error, "message.session", context.user.id, data.conversationId);
    }
  });

export const answerClubLinkFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({ requestId: z.string().uuid(), action: z.enum(["confirm", "decline"]) }))
  .handler(async ({ data, context }) => {
    try {
      const { answerClubLink } = await import("@/lib/clubs/club-link.server");
      const result = await answerClubLink(context.user, data);
      logMessage("message.session", context.user.id, "Ответ по привязке к клубу сохранён.", result.conversationId, {
        action: data.action,
      });
      return result;
    } catch (error) {
      rethrowMessage(error, "message.session", context.user.id, data.requestId, { action: data.action });
    }
  });

export const answerSessionFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(answerSessionSchema)
  .handler(async ({ data, context }) => {
    try {
      const result = await answerSessionRequest(context.user, data);
      logMessage("message.session", context.user.id, "Ответ по времени сохранён.", result.conversationId, {
        action: data.action,
      });
      return result;
    } catch (error) {
      rethrowMessage(error, "message.session", context.user.id, data.requestId, { action: data.action });
    }
  });

export const listMySessionsFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({}))
  .handler(async ({ context }) => {
    try {
      return await listMySessions(context.user);
    } catch (error) {
      rethrowMessage(error, "message.session", context.user.id);
    }
  });

export const countWaitingSessionsFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(z.object({}))
  .handler(async ({ context }) => {
    try {
      const { countWaitingSessions } = await import("@/lib/messages/session-service");
      return await countWaitingSessions(context.user);
    } catch (error) {
      rethrowMessage(error, "message.session", context.user.id);
    }
  });

export const editMessageFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(editMessageSchema)
  .handler(async ({ data, context }) => {
    try {
      const result = await editMessage(context.user, data);
      logMessage("message.edit", context.user.id, "Сообщение изменено.", result.message.conversationId, {
        chars: data.body.length,
      });
      return result;
    } catch (error) {
      rethrowMessage(error, "message.edit", context.user.id, String(data.messageId), {
        chars: data.body.length,
      });
    }
  });

export const reactMessageFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(reactMessageSchema)
  .handler(async ({ data, context }) => {
    try {
      const result = await toggleMessageLike(context.user, data.messageId);
      logMessage("message.react", context.user.id, result.liked ? "Сообщение отмечено." : "Отметка снята.", result.conversationId, {
        messageId: data.messageId,
        liked: result.liked,
      });
      return { liked: result.liked };
    } catch (error) {
      rethrowMessage(error, "message.react", context.user.id, String(data.messageId));
    }
  });

export const uploadMessageFileFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(uploadMessageFileSchema)
  .handler(async ({ data, context }) => {
    try {
      const result = await uploadMessageFile(context.user, data);
      logMessage("message.file", context.user.id, "Файл сохранён.", data.conversationId, {
        bytes: "bytes" in result ? result.bytes : undefined,
        ext: "ext" in result ? result.ext : undefined,
      });
      return { id: result.id };
    } catch (error) {
      rethrowMessage(error, "message.file", context.user.id, data.conversationId);
    }
  });

export const markConversationReadFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(markConversationReadSchema)
  .handler(async ({ data, context }) => {
    try {
      return await markConversationRead(context.user, data);
    } catch (error) {
      rethrowMessage(error, "message.read", context.user.id, data.conversationId);
    }
  });

export const closeConversationFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(conversationIdSchema)
  .handler(async ({ data, context }) => {
    try {
      const result = await closeConversation(context.user, data.conversationId);
      logMessage("message.close", context.user.id, "Переписка закрыта.", data.conversationId);
      return result;
    } catch (error) {
      rethrowMessage(error, "message.close", context.user.id, data.conversationId);
    }
  });

export const reopenConversationFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(conversationIdSchema)
  .handler(async ({ data, context }) => {
    try {
      const result = await reopenConversation(context.user, data.conversationId);
      logMessage("message.reopen", context.user.id, "Переписка открыта снова.", data.conversationId);
      return result;
    } catch (error) {
      rethrowMessage(error, "message.reopen", context.user.id, data.conversationId);
    }
  });

export const deleteConversationFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(conversationIdSchema)
  .handler(async ({ data, context }) => {
    try {
      const result = await deleteConversationForViewer(context.user, data.conversationId);
      logMessage("message.clear", context.user.id, "Переписка удалена у этого аккаунта.", data.conversationId);
      return result;
    } catch (error) {
      rethrowMessage(error, "message.clear", context.user.id, data.conversationId);
    }
  });

export const hideConversationFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(conversationIdSchema)
  .handler(async ({ data, context }) => {
    try {
      return await hideConversation(context.user, data.conversationId);
    } catch (error) {
      rethrowMessage(error, "message.hide", context.user.id, data.conversationId);
    }
  });

export const reportMessageFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(reportMessageSchema)
  .handler(async ({ data, context }) => {
    const reason = /^[a-z_]{1,32}$/.test(data.reason) ? data.reason : null;
    try {
      const result = await reportMessage(context.user, data);
      logMessage("message.report", context.user.id, "Жалоба на переписку записана.", data.conversationId, {
        reason,
        commentLength: reviewTextLength(data.comment),
      });
      return result;
    } catch (error) {
      rethrowMessage(error, "message.report", context.user.id, data.conversationId, {
        reasonLength: data.reason.length,
        commentLength: reviewTextLength(data.comment),
      });
    }
  });

export const listReportsFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(listReportsSchema)
  .handler(async ({ data, context }) => {
    try {
      const rows = await listReports(context.user);
      return data.status ? rows.filter((row) => row.status === data.status) : rows;
    } catch (error) {
      rethrowMessage(error, "message.reports", context.user.id);
    }
  });

export const dismissReportFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(dismissReportSchema)
  .handler(async ({ data, context }) => {
    try {
      const result = await dismissReport(context.user, data.reportId);
      logMessage("message.dismiss", context.user.id, "Жалоба отклонена.", data.reportId);
      return result;
    } catch (error) {
      rethrowMessage(error, "message.dismiss", context.user.id, data.reportId);
    }
  });

export const blockPairFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(conversationIdSchema)
  .handler(async ({ data, context }) => {
    try {
      const result = await blockPair(context.user, data.conversationId);
      logMessage("message.block", context.user.id, "Пара заблокирована.", data.conversationId);
      return result;
    } catch (error) {
      rethrowMessage(error, "message.block", context.user.id, data.conversationId);
    }
  });

export const unblockPairFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(conversationIdSchema)
  .handler(async ({ data, context }) => {
    try {
      const result = await unblockPair(context.user, data.conversationId);
      logMessage("message.unblock", context.user.id, "Пара разблокирована.", data.conversationId);
      return result;
    } catch (error) {
      rethrowMessage(error, "message.unblock", context.user.id, data.conversationId);
    }
  });

export const unreadCountFn = createServerFn({ method: "POST" })
  .middleware([requireSessionMiddleware])
  .validator(z.object({}))
  .handler(async ({ context }) => {
    const gated = accountGatePath({
      needsCredentials: mailboxStillRequired(context.user),
      needsDoorPassword: context.user.needsPassword && context.user.lastSignupIntent === "trainer_claim",
      needsTotp: staffNeedsTotp(context.user.roles, context.user.totpEnabled),
    });
    if (gated) return EMPTY_MESSAGING;
    try {
      return await unreadSummary(context.user.id);
    } catch (error) {
      rethrowMessage(error, "message.unread", context.user.id);
    }
  });
