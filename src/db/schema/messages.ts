import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  check,
  index,
  date,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { catalogProfiles } from "./catalog-profiles";
import { trainerProfiles } from "./trainer-profiles";
import { users } from "./users";

export const conversationStatusEnum = pgEnum("conversation_status", ["open", "closed"]);

export const messageReportStatusEnum = pgEnum("message_report_status", ["new", "reviewed", "dismissed"]);

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Set for a thread with a trainer card. Empty for a club card and for the portal admin. */
    trainerProfileId: uuid("trainer_profile_id").references(() => trainerProfiles.id, { onDelete: "cascade" }),
    /** Set for a thread with a club card. Empty for a trainer card and for the portal admin. */
    clubProfileId: uuid("club_profile_id").references(() => catalogProfiles.id, { onDelete: "cascade" }),
    /** Portal admin who writes the welcome. Set only when there is no trainer or club card. */
    hostUserId: uuid("host_user_id").references(() => users.id, { onDelete: "cascade" }),
    status: conversationStatusEnum("status").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
    /** Unused. A participant cannot hide a thread. Kept so existing rows stay valid. */
    userHiddenAt: timestamp("user_hidden_at", { withTimezone: true }),
    /** The client (`user_id`) cleared this thread for themselves. The other side keeps it. */
    userDeletedAt: timestamp("user_deleted_at", { withTimezone: true }),
    /** The profile owner or the portal host cleared this thread for themselves. */
    peerDeletedAt: timestamp("peer_deleted_at", { withTimezone: true }),
    /** The client opened this thread again after clearing it. Old messages stay hidden. */
    userRevivedAt: timestamp("user_revived_at", { withTimezone: true }),
    /** The profile owner or the portal host opened this thread again after clearing it. */
    peerRevivedAt: timestamp("peer_revived_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("conversations_open_pair_unique")
      .on(table.userId, table.trainerProfileId)
      .where(sql`${table.status} = 'open'`),
    uniqueIndex("conversations_open_portal_unique")
      .on(table.userId, table.hostUserId)
      .where(sql`${table.status} = 'open' AND ${table.hostUserId} IS NOT NULL`),
    uniqueIndex("conversations_open_club_unique")
      .on(table.userId, table.clubProfileId)
      .where(sql`${table.status} = 'open' AND ${table.clubProfileId} IS NOT NULL`),
    index("conversations_user_activity_idx").on(table.userId, table.lastMessageAt.desc()),
    index("conversations_trainer_activity_idx").on(table.trainerProfileId, table.lastMessageAt.desc()),
    index("conversations_club_activity_idx").on(table.clubProfileId, table.lastMessageAt.desc()),
    check(
      "conversations_party",
      sql`(
        ${table.trainerProfileId} IS NOT NULL AND ${table.clubProfileId} IS NULL AND ${table.hostUserId} IS NULL
      ) OR (
        ${table.trainerProfileId} IS NULL AND ${table.clubProfileId} IS NOT NULL AND ${table.hostUserId} IS NULL
      ) OR (
        ${table.trainerProfileId} IS NULL AND ${table.clubProfileId} IS NULL AND ${table.hostUserId} IS NOT NULL
      )`,
    ),
  ],
);

export const messages = pgTable(
  "messages",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    body: text("body").notNull(),
    clientId: uuid("client_id").notNull(),
    /** The message this one quotes. Empty when it is not a reply. */
    replyToId: bigint("reply_to_id", { mode: "number" }).references((): AnyPgColumn => messages.id, { onDelete: "set null" }),
    /** Club trainer this message is about. Empty when the message is not tied to one trainer. */
    aboutTrainerId: uuid("about_trainer_id").references(() => trainerProfiles.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("messages_conversation_client_unique").on(table.conversationId, table.clientId),
    index("messages_conversation_created_idx").on(table.conversationId, table.createdAt.desc()),
    index("messages_reply_to_idx").on(table.replyToId),
    check("messages_body_len", sql`char_length(btrim(${table.body})) <= 12000`),
  ],
);

export const messageAttachments = pgTable(
  "message_attachments",
  {
    id: uuid("id").primaryKey(),
    messageId: bigint("message_id", { mode: "number" }).references(() => messages.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    uploaderId: uuid("uploader_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull(),
    originalName: text("original_name").notNull(),
    mime: text("mime").notNull(),
    byteSize: integer("byte_size").notNull(),
    ext: text("ext").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("message_attachments_message_idx").on(table.messageId),
    index("message_attachments_client_idx").on(table.conversationId, table.clientId),
    check("message_attachments_size", sql`${table.byteSize} between 1 and 5242880`),
    check("message_attachments_name_len", sql`char_length(${table.originalName}) between 1 and 180`),
  ],
);

export const conversationReads = pgTable(
  "conversation_reads",
  {
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lastReadMessageId: bigint("last_read_message_id", { mode: "number" }).notNull(),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }).notNull().defaultNow(),
    /** Newest message id this person's client has fetched. Empty until that fetch. Read implies this. */
    lastDeliveredMessageId: bigint("last_delivered_message_id", { mode: "number" }),
  },
  (table) => [primaryKey({ columns: [table.conversationId, table.userId] })],
);

export const messageReports = pgTable(
  "message_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    /** Set only for an older complaint about one message. A chat complaint leaves this empty. */
    messageId: bigint("message_id", { mode: "number" }).references(() => messages.id, { onDelete: "cascade" }),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Russian label: Спам, Оскорбление, Нежелательный контакт, Другое. */
    reason: text("reason").notNull(),
    /** Plain words from the reporter. Not a chat message. */
    comment: text("comment").notNull(),
    /** `client` opened the chat. `trainer` owns the profile. */
    reporterSide: text("reporter_side").notNull(),
    status: messageReportStatusEnum("status").notNull().default("new"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("message_reports_conversation_reporter_unique").on(table.conversationId, table.reporterId),
    uniqueIndex("message_reports_message_reporter_unique").on(table.messageId, table.reporterId),
    index("message_reports_status_created_idx").on(table.status, table.createdAt.desc()),
    check("message_reports_comment_len", sql`char_length(btrim(${table.comment})) between 1 and 2000`),
    check("message_reports_reporter_side", sql`${table.reporterSide} in ('client', 'trainer')`),
  ],
);

export const blockedPairs = pgTable(
  "blocked_pairs",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    trainerProfileId: uuid("trainer_profile_id")
      .notNull()
      .references(() => trainerProfiles.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.trainerProfileId] })],
);

/** A letter or browser notice that still has to go out. The row survives a process restart. */
export const messageNotices = pgTable(
  "message_notices",
  {
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    recipientId: uuid("recipient_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(),
    messageId: bigint("message_id", { mode: "number" }).notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.conversationId, table.recipientId, table.channel] }),
    check("message_notices_channel", sql`${table.channel} in ('push', 'letter')`),
  ],
);

/** One phone-login message SMS per account, owner or client. `sent_on` is the Europe/Minsk day. */
export const messagePhoneSms = pgTable("message_phone_sms", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  sentOn: date("sent_on").notNull(),
  conversationId: uuid("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One thumb from one account on one message. The sender does not mark their own text. */
export const messageReactions = pgTable(
  "message_reactions",
  {
    messageId: bigint("message_id", { mode: "number" })
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.messageId, table.userId] })],
);

/** One training-time offer. The card lives on its message and the ball sits on one side. */
export const sessionRequests = pgTable(
  "session_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    messageId: bigint("message_id", { mode: "number" })
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    proposerId: uuid("proposer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** `client` opened the thread. `trainer` owns the card. Empty once the offer is closed. */
    awaiting: text("awaiting"),
    status: text("status").notNull(),
    slots: jsonb("slots").$type<string[]>().notNull(),
    /** Monday-first clocks of a schedule booking. Empty for a dated offer. */
    weekStarts: jsonb("week_starts").$type<(string | null)[] | null>(),
    /** Struck times and the replacements nested under them. Empty until the first answer. */
    offerLines: jsonb("offer_lines").$type<{ start: string; struck: boolean; for: "client" | "trainer" | null; nest: boolean }[]>().notNull().default([]),
    chosenStart: timestamp("chosen_start", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("session_requests_message_unique").on(table.messageId),
    index("session_requests_conversation_idx").on(table.conversationId, table.updatedAt.desc()),
    check("session_requests_status", sql`${table.status} in ('open', 'confirmed', 'declined', 'cancelled')`),
    check("session_requests_awaiting", sql`${table.awaiting} is null or ${table.awaiting} in ('client', 'trainer')`),
    check(
      "session_requests_slots",
      sql`(jsonb_typeof(${table.slots}) = 'array' and jsonb_array_length(${table.slots}) between 1 and 12) or (jsonb_typeof(${table.weekStarts}) = 'array' and jsonb_array_length(${table.weekStarts}) = 7 and jsonb_array_length(${table.slots}) = 0)`,
    ),
  ],
);

/** One day-before reminder for one confirmed booking and one participant. */
export const sessionReminders = pgTable(
  "session_reminders",
  {
    requestId: uuid("request_id")
      .notNull()
      .references(() => sessionRequests.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionOn: date("session_on").notNull(),
    channel: text("channel").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.requestId, table.userId, table.sessionOn] }),
    check("session_reminders_channel", sql`${table.channel} in ('email', 'sms')`),
  ],
);

export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
