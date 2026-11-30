import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireAuthMiddleware } from "@/auth/middleware";
import { listNotices, markNoticesRead } from "@/lib/notices/service";

const listSchema = z.object({
  at: z.string().min(1).optional(),
  id: z.string().uuid().optional(),
});

const markSchema = z
  .object({
    id: z.string().uuid().optional(),
    all: z.boolean().optional(),
  })
  .refine((value) => value.all === true || Boolean(value.id), {
    message: "Не выбрано оповещение.",
  });

export const listNoticesFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(listSchema)
  .handler(async ({ data, context }) =>
    listNotices(context.user.id, data.at && data.id ? { at: data.at, id: data.id } : null),
  );

export const markNoticeReadFn = createServerFn({ method: "POST" })
  .middleware([requireAuthMiddleware])
  .validator(markSchema)
  .handler(async ({ data, context }) => markNoticesRead(context.user.id, data));
