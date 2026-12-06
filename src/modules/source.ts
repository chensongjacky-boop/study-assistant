/**
 * 资料模块：收集资料、关联主题（F2.1 ~ F2.4、F2.16）。
 * 文件在上传时当场解析成文字（MVP 不单独保存原始文件）；网址交给后台任务去抓取。
 */
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { SourceKind } from "@/db/schema";
import { enqueueProcessSource, enqueueUpdateCard } from "@/lib/queue";
import { segmentText, type Segment } from "@/lib/segment";
import * as z from "zod/v4";
import { HttpError } from "@/lib/api";
import { touchTopic } from "./topic";

const { sources, segments, sourceTopics, topics, keyPoints } = schema;

async function assertTopicsOwned(userId: string, topicIds: string[]) {
  if (!topicIds.length) throw new HttpError(400, "请至少选择一个主题");
  const rows = await db
    .select({ id: topics.id })
    .from(topics)
    .where(and(eq(topics.userId, userId), inArray(topics.id, topicIds)));
  if (rows.length !== new Set(topicIds).size) throw new HttpError(404, "找不到所选主题");
}

export type NewSource =
  | { kind: "text" | "note"; title: string; text: string }
  | { kind: "url"; url: string }
  | { kind: "file"; fileName: string; text: string; segments: Segment[] };

export async function createSource(userId: string, input: NewSource, topicIds: string[]) {
  await assertTopicsOwned(userId, topicIds);
  let values: typeof sources.$inferInsert;
  let segs: Segment[] = [];
  if (input.kind === "url") {
    values = { userId, kind: "url", title: input.url, origin: input.url };
  } else if (input.kind === "file") {
    values = { userId, kind: "file", title: input.fileName, origin: input.fileName, content: input.text };
    segs = input.segments;
  } else {
    segs = segmentText(input.text);
    if (!segs.length) throw new HttpError(400, "内容不能为空");
    const title = input.title.trim() || segs[0].text.slice(0, 30);
    values = { userId, kind: input.kind, title, content: input.text };
  }

  const source = await db.transaction(async (tx) => {
    const [s] = await tx.insert(sources).values(values).returning();
    if (segs.length) await tx.insert(segments).values(segs.map((g) => ({ ...g, sourceId: s.id })));
    await tx.insert(sourceTopics).values([...new Set(topicIds)].map((topicId) => ({ sourceId: s.id, topicId })));
    return s;
  });
  await enqueueProcessSource(source.id);
  await Promise.all(topicIds.map(touchTopic));
  return source;
}

/** 把已有资料加到另一个主题（F2.16）：原文、摘要复用，在新主题里单独拆要点 */
export async function addSourceToTopic(userId: string, sourceId: string, topicId: string) {
  await assertTopicsOwned(userId, [topicId]);
  const inserted = await db
    .insert(sourceTopics)
    .values({ sourceId, topicId })
    .onConflictDoNothing()
    .returning({ id: sourceTopics.id });
  if (!inserted.length) throw new HttpError(400, "这份资料已经在这个主题里了");
  await enqueueProcessSource(sourceId);
  await touchTopic(topicId);
}

/** 重新处理某份资料在某个主题里的整合 */
export async function retrySourceTopic(userId: string, sourceTopicId: string) {
  if (!z.uuid().safeParse(sourceTopicId).success) throw new HttpError(404, "找不到");
  const [row] = await db
    .select({ st: sourceTopics, source: sources })
    .from(sourceTopics)
    .innerJoin(sources, eq(sources.id, sourceTopics.sourceId))
    .where(and(eq(sourceTopics.id, sourceTopicId), eq(sources.userId, userId)));
  if (!row) throw new HttpError(404, "找不到");
  if (row.st.status !== "failed") throw new HttpError(400, "只有处理失败的才能重试");
  await db.transaction(async (tx) => {
    if (row.source.status === "failed") {
      await tx.update(sources).set({ status: "pending", error: null }).where(eq(sources.id, row.source.id));
      // 资料本身失败（如网页打不开）时，它关联的所有主题都要重来
      await tx
        .update(sourceTopics)
        .set({ status: "pending", error: null })
        .where(and(eq(sourceTopics.sourceId, row.source.id), eq(sourceTopics.status, "failed")));
    } else {
      await tx.update(sourceTopics).set({ status: "pending", error: null }).where(eq(sourceTopics.id, sourceTopicId));
    }
  });
  await enqueueProcessSource(row.source.id);
}

/** 从某个主题移除资料：只删这个主题里的要点，资料本身和其他主题不受影响 */
export async function removeSourceFromTopic(userId: string, sourceTopicId: string) {
  if (!z.uuid().safeParse(sourceTopicId).success) throw new HttpError(404, "找不到");
  const [row] = await db
    .select({ st: sourceTopics })
    .from(sourceTopics)
    .innerJoin(sources, eq(sources.id, sourceTopics.sourceId))
    .where(and(eq(sourceTopics.id, sourceTopicId), eq(sources.userId, userId)));
  if (!row) throw new HttpError(404, "找不到");
  const affected = await db
    .selectDistinct({ nodeId: keyPoints.nodeId })
    .from(keyPoints)
    .where(and(eq(keyPoints.sourceTopicId, sourceTopicId), eq(keyPoints.status, "accepted")));
  await db.delete(sourceTopics).where(eq(sourceTopics.id, sourceTopicId));
  for (const a of affected) if (a.nodeId) await enqueueUpdateCard(a.nodeId);
  await touchTopic(row.st.topicId);
}

/** 某个主题下的资料列表 */
export async function listTopicSources(topicId: string) {
  return db
    .select({
      sourceTopicId: sourceTopics.id,
      status: sourceTopics.status,
      error: sourceTopics.error,
      sourceId: sources.id,
      kind: sources.kind,
      title: sources.title,
      origin: sources.origin,
      summary: sources.summary,
      createdAt: sourceTopics.createdAt,
      pending: sql<number>`(select count(*)::int from key_points k where k.source_topic_id = "source_topics"."id" and k.status = 'pending')`,
      accepted: sql<number>`(select count(*)::int from key_points k where k.source_topic_id = "source_topics"."id" and k.status = 'accepted')`,
    })
    .from(sourceTopics)
    .innerJoin(sources, eq(sources.id, sourceTopics.sourceId))
    .where(eq(sourceTopics.topicId, topicId))
    .orderBy(desc(sourceTopics.createdAt));
}

/** 用户的全部资料（用于"从已有资料添加"） */
export async function listUserSources(userId: string) {
  return db
    .select({ id: sources.id, title: sources.title, kind: sources.kind, status: sources.status, createdAt: sources.createdAt })
    .from(sources)
    .where(eq(sources.userId, userId))
    .orderBy(desc(sources.createdAt))
    .limit(200);
}

/** 资料详情：原文段落 + 关联的主题（用于来源追溯页面） */
export async function getSourceDetail(source: typeof sources.$inferSelect) {
  const segs = await db
    .select({ idx: segments.idx, page: segments.page, text: segments.text })
    .from(segments)
    .where(eq(segments.sourceId, source.id))
    .orderBy(asc(segments.idx));
  const linked = await db
    .select({ topicId: topics.id, name: topics.name, status: sourceTopics.status })
    .from(sourceTopics)
    .innerJoin(topics, eq(topics.id, sourceTopics.topicId))
    .where(eq(sourceTopics.sourceId, source.id));
  return { source: { ...source, content: undefined }, segments: segs, topics: linked };
}

export const SOURCE_KIND_TEXT: Record<SourceKind, string> = { text: "文本", url: "网页", file: "文件", note: "笔记" };
