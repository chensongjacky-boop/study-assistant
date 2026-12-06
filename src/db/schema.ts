/**
 * 数据库表定义（对应《系统架构》第 7 节）。
 * 改了这里之后运行 `npm run db:generate` 生成迁移脚本。
 */
import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  doublePrecision,
  jsonb,
  date,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
});

export const sessions = pgTable("sessions", {
  // 存的是令牌的哈希值，数据库泄露也拿不到可用的登录令牌
  id: text("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export type Level = "beginner" | "intermediate" | "advanced";

export const topics = pgTable(
  "topics",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    goal: text("goal").notNull().default(""),
    level: text("level").$type<Level>().notNull().default("beginner"),
    deadline: date("deadline"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("topics_user_idx").on(t.userId)],
);

export type NodeKind = "chapter" | "point";
export type NodeStatus = "todo" | "learning" | "mastered";
export type CardField = "definition" | "explanation" | "example" | "pitfalls";
export type Card = Record<CardField, string>;
/** 卡片每个字段是谁写的：用户改过的字段，AI 不会覆盖 */
export type CardEdited = Partial<Record<CardField, boolean>>;

export const nodes = pgTable(
  "nodes",
  {
    id: id(),
    topicId: uuid("topic_id").notNull().references(() => topics.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    kind: text("kind").$type<NodeKind>().notNull(),
    title: text("title").notNull(),
    /** 用小数排序：插到 1 和 2 之间就取 1.5，不用改其他节点 */
    sort: doublePrecision("sort").notNull().default(0),
    status: text("status").$type<NodeStatus>().notNull().default("todo"),
    card: jsonb("card").$type<Card>().notNull().default({ definition: "", explanation: "", example: "", pitfalls: "" }),
    cardEdited: jsonb("card_edited").$type<CardEdited>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("nodes_topic_idx").on(t.topicId), index("nodes_parent_idx").on(t.parentId)],
);

export type SourceKind = "text" | "url" | "file" | "note";
export type SourceStatus = "pending" | "ready" | "failed";

export const sources = pgTable(
  "sources",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<SourceKind>().notNull(),
    title: text("title").notNull(),
    /** 网址或文件名 */
    origin: text("origin"),
    content: text("content").notNull().default(""),
    summary: text("summary"),
    status: text("status").$type<SourceStatus>().notNull().default("pending"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("sources_user_idx").on(t.userId)],
);

/** 资料切出来的段落，编号从 1 开始，是"来源追溯"的基础 */
export const segments = pgTable(
  "segments",
  {
    id: id(),
    sourceId: uuid("source_id").notNull().references(() => sources.id, { onDelete: "cascade" }),
    idx: integer("idx").notNull(),
    page: integer("page"),
    text: text("text").notNull(),
  },
  (t) => [uniqueIndex("segments_source_idx").on(t.sourceId, t.idx)],
);

export type SourceTopicStatus = "pending" | "processing" | "review" | "done" | "failed";

/** 资料和主题多对多：同一份资料在每个主题里各自拆要点、各自归位 */
export const sourceTopics = pgTable(
  "source_topics",
  {
    id: id(),
    sourceId: uuid("source_id").notNull().references(() => sources.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id").notNull().references(() => topics.id, { onDelete: "cascade" }),
    status: text("status").$type<SourceTopicStatus>().notNull().default("pending"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("source_topics_unique").on(t.sourceId, t.topicId), index("source_topics_topic_idx").on(t.topicId)],
);

export type Confidence = "high" | "medium" | "low";
export type KeyPointStatus = "pending" | "accepted" | "discarded";

export const keyPoints = pgTable(
  "key_points",
  {
    id: id(),
    sourceTopicId: uuid("source_topic_id").notNull().references(() => sourceTopics.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id").notNull().references(() => topics.id, { onDelete: "cascade" }),
    sourceId: uuid("source_id").notNull().references(() => sources.id, { onDelete: "cascade" }),
    /** 出处段落编号（segments.idx） */
    segmentIdxs: integer("segment_idxs").array().notNull().default(sql`'{}'::integer[]`),
    content: text("content").notNull(),
    /** 归属的知识点；为空表示 AI 建议新建知识点 */
    nodeId: uuid("node_id").references(() => nodes.id, { onDelete: "set null" }),
    suggestedTitle: text("suggested_title"),
    suggestedParentId: uuid("suggested_parent_id").references(() => nodes.id, { onDelete: "set null" }),
    confidence: text("confidence").$type<Confidence>().notNull(),
    status: text("status").$type<KeyPointStatus>().notNull().default("pending"),
    promptVersion: text("prompt_version").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("key_points_topic_status_idx").on(t.topicId, t.status),
    index("key_points_node_idx").on(t.nodeId),
  ],
);

export const aiUsage = pgTable(
  "ai_usage",
  {
    id: id(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    task: text("task").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    /** 估算费用，单位：美元 */
    costUsd: doublePrecision("cost_usd").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("ai_usage_user_idx").on(t.userId)],
);
