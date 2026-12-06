/**
 * 主题模块：主题、大纲（章节 / 知识点）、学习状态、知识点卡片（F1.x、F3.1 ~ F3.3）。
 */
import { and, asc, eq, inArray, sql, desc } from "drizzle-orm";
import { db, schema } from "@/db";
import type { CardField, Level, NodeKind, NodeStatus } from "@/db/schema";
import { getAI } from "@/ai";
import { enqueueUpdateCard } from "@/lib/queue";
import { HttpError } from "@/lib/api";

const { topics, nodes, keyPoints, sourceTopics } = schema;

export async function touchTopic(topicId: string) {
  await db.update(topics).set({ updatedAt: new Date() }).where(eq(topics.id, topicId));
}

export async function listTopics(userId: string) {
  const rows = await db
    .select({
      id: topics.id,
      name: topics.name,
      goal: topics.goal,
      level: topics.level,
      deadline: topics.deadline,
      updatedAt: topics.updatedAt,
      total: sql<number>`(select count(*)::int from nodes n where n.topic_id = "topics"."id" and n.kind = 'point')`,
      mastered: sql<number>`(select count(*)::int from nodes n where n.topic_id = "topics"."id" and n.kind = 'point' and n.status = 'mastered')`,
      pending: sql<number>`(select count(*)::int from key_points k where k.topic_id = "topics"."id" and k.status = 'pending')`,
    })
    .from(topics)
    .where(eq(topics.userId, userId))
    .orderBy(desc(topics.updatedAt));
  return rows;
}

/** 新建主题，并让 AI 生成初始大纲（F1.1、F1.2） */
export async function createTopic(
  userId: string,
  input: { name: string; goal: string; level: Level; deadline: string | null },
) {
  // 先生成大纲再建主题：AI 失败时不会留下一个空主题
  const outline = await getAI().generateOutline(input, { userId });
  return db.transaction(async (tx) => {
    const [topic] = await tx.insert(topics).values({ userId, ...input }).returning();
    for (const [ci, ch] of outline.chapters.entries()) {
      const [chapter] = await tx
        .insert(nodes)
        .values({ topicId: topic.id, kind: "chapter", title: ch.title.trim(), sort: ci })
        .returning({ id: nodes.id });
      if (ch.points.length) {
        await tx.insert(nodes).values(
          ch.points.map((p, pi) => ({ topicId: topic.id, parentId: chapter.id, kind: "point" as const, title: p.title.trim(), sort: pi })),
        );
      }
    }
    return topic;
  });
}

export async function updateTopic(
  topicId: string,
  patch: Partial<{ name: string; goal: string; level: Level; deadline: string | null }>,
) {
  await db.update(topics).set({ ...patch, updatedAt: new Date() }).where(eq(topics.id, topicId));
}

export async function deleteTopic(topicId: string) {
  await db.delete(topics).where(eq(topics.id, topicId));
}

/** 大纲树（扁平列表，前端自己拼成树）+ 每个知识点已收录的要点数 */
export async function getTree(topicId: string) {
  const list = await db
    .select({
      id: nodes.id,
      parentId: nodes.parentId,
      kind: nodes.kind,
      title: nodes.title,
      sort: nodes.sort,
      status: nodes.status,
      kpCount: sql<number>`(select count(*)::int from key_points k where k.node_id = "nodes"."id" and k.status = 'accepted')`,
    })
    .from(nodes)
    .where(eq(nodes.topicId, topicId))
    .orderBy(asc(nodes.sort), asc(nodes.createdAt));
  const [stats] = await db
    .select({
      pending: sql<number>`(select count(*)::int from key_points k where k.topic_id = ${topicId} and k.status = 'pending')`,
      processing: sql<number>`(select count(*)::int from source_topics st where st.topic_id = ${topicId} and st.status in ('pending', 'processing'))`,
    })
    .from(sql`(select 1) as one`);
  return { nodes: list, stats };
}

async function siblings(topicId: string, parentId: string | null, excludeId?: string) {
  const rows = await db
    .select({ id: nodes.id, sort: nodes.sort })
    .from(nodes)
    .where(
      and(
        eq(nodes.topicId, topicId),
        parentId ? eq(nodes.parentId, parentId) : sql`${nodes.parentId} is null`,
      ),
    )
    .orderBy(asc(nodes.sort), asc(nodes.createdAt));
  return rows.filter((r) => r.id !== excludeId);
}

/** 插到第 index 个位置时应该用的排序值（取前后两个节点的中间值） */
function sortAt(list: { sort: number }[], index: number): number {
  const i = Math.max(0, Math.min(index, list.length));
  const prev = list[i - 1]?.sort;
  const next = list[i]?.sort;
  if (prev === undefined && next === undefined) return 0;
  if (prev === undefined) return next! - 1;
  if (next === undefined) return prev + 1;
  return (prev + next) / 2;
}

async function assertValidParent(topicId: string, parentId: string | null) {
  if (!parentId) return;
  const [p] = await db.select().from(nodes).where(and(eq(nodes.id, parentId), eq(nodes.topicId, topicId)));
  if (!p) throw new HttpError(400, "上级节点不存在");
  if (p.kind !== "chapter") throw new HttpError(400, "知识点下面不能再放节点，请放到章节下面");
}

export async function createNode(topicId: string, input: { parentId: string | null; kind: NodeKind; title: string }) {
  await assertValidParent(topicId, input.parentId);
  const sibs = await siblings(topicId, input.parentId);
  const [node] = await db
    .insert(nodes)
    .values({ topicId, parentId: input.parentId, kind: input.kind, title: input.title, sort: sortAt(sibs, sibs.length) })
    .returning();
  await touchTopic(topicId);
  return node;
}

export async function updateNode(
  node: typeof nodes.$inferSelect,
  patch: { title?: string; status?: NodeStatus; card?: Partial<Record<CardField, string>> },
) {
  const set: Partial<typeof nodes.$inferInsert> = {};
  if (patch.title !== undefined) set.title = patch.title;
  if (patch.status !== undefined) set.status = patch.status;
  if (patch.card) {
    // 用户改过的字段记下来，以后 AI 更新卡片时不会覆盖它
    set.card = { ...node.card, ...patch.card };
    set.cardEdited = { ...node.cardEdited, ...Object.fromEntries(Object.keys(patch.card).map((k) => [k, true])) };
  }
  await db.update(nodes).set(set).where(eq(nodes.id, node.id));
  await touchTopic(node.topicId);
}

async function descendantIds(topicId: string, rootId: string): Promise<string[]> {
  const all = await db.select({ id: nodes.id, parentId: nodes.parentId }).from(nodes).where(eq(nodes.topicId, topicId));
  const out: string[] = [];
  const walk = (id: string) => {
    for (const n of all) if (n.parentId === id) (out.push(n.id), walk(n.id));
  };
  walk(rootId);
  return out;
}

/** 拖拽移动：放到 parentId 下面第 index 个位置（F3.2） */
export async function moveNode(node: typeof nodes.$inferSelect, parentId: string | null, index: number) {
  if (parentId === node.id || (parentId && (await descendantIds(node.topicId, node.id)).includes(parentId))) {
    throw new HttpError(400, "不能把节点移动到它自己下面");
  }
  await assertValidParent(node.topicId, parentId);
  const sibs = await siblings(node.topicId, parentId, node.id);
  await db.update(nodes).set({ parentId, sort: sortAt(sibs, index) }).where(eq(nodes.id, node.id));
  await touchTopic(node.topicId);
}

/** 删除节点及其下所有节点；已收录的要点回到"待确认"区，不会丢 */
export async function deleteNode(node: typeof nodes.$inferSelect) {
  const ids = [node.id, ...(await descendantIds(node.topicId, node.id))];
  await db.transaction(async (tx) => {
    await tx
      .update(keyPoints)
      .set({ status: "pending", nodeId: null, suggestedTitle: node.kind === "point" ? node.title : null })
      .where(and(inArray(keyPoints.nodeId, ids), eq(keyPoints.status, "accepted")));
    await tx.update(keyPoints).set({ suggestedParentId: null }).where(inArray(keyPoints.suggestedParentId, ids));
    await tx.delete(nodes).where(inArray(nodes.id, ids));
    // 要点回到待确认区后，对应资料的状态也要变回"待确认"
    await tx.execute(sql`
      update source_topics st set status = 'review'
      where st.topic_id = ${node.topicId} and st.status = 'done'
        and exists (select 1 from key_points k where k.source_topic_id = st.id and k.status = 'pending')`);
  });
  await touchTopic(node.topicId);
}

/** 合并：把 source 的要点和下级节点都并入 target，然后删掉 source（F3.2） */
export async function mergeNode(source: typeof nodes.$inferSelect, target: typeof nodes.$inferSelect) {
  if (source.id === target.id) throw new HttpError(400, "不能和自己合并");
  if (source.topicId !== target.topicId) throw new HttpError(400, "只能合并同一个主题里的节点");
  if (source.kind !== target.kind) throw new HttpError(400, "只能合并同类节点（章节和章节、知识点和知识点）");
  if ((await descendantIds(source.topicId, source.id)).includes(target.id)) throw new HttpError(400, "不能合并到自己的下级节点");
  await db.transaction(async (tx) => {
    await tx.update(keyPoints).set({ nodeId: target.id }).where(eq(keyPoints.nodeId, source.id));
    await tx.update(keyPoints).set({ suggestedParentId: target.id }).where(eq(keyPoints.suggestedParentId, source.id));
    await tx.update(nodes).set({ parentId: target.id }).where(eq(nodes.parentId, source.id));
    await tx.delete(nodes).where(eq(nodes.id, source.id));
  });
  if (target.kind === "point") await enqueueUpdateCard(target.id);
  await touchTopic(source.topicId);
}

/** 知识点详情：卡片 + 已收录的要点（带出处） */
export async function getNodeDetail(node: typeof nodes.$inferSelect) {
  const kps = await db
    .select({
      id: keyPoints.id,
      content: keyPoints.content,
      confidence: keyPoints.confidence,
      segmentIdxs: keyPoints.segmentIdxs,
      sourceId: schema.sources.id,
      sourceTitle: schema.sources.title,
      sourceOrigin: schema.sources.origin,
      sourceKind: schema.sources.kind,
    })
    .from(keyPoints)
    .innerJoin(schema.sources, eq(schema.sources.id, keyPoints.sourceId))
    .where(and(eq(keyPoints.nodeId, node.id), eq(keyPoints.status, "accepted")))
    .orderBy(asc(keyPoints.createdAt));
  const parent = node.parentId
    ? (await db.select({ title: nodes.title }).from(nodes).where(eq(nodes.id, node.parentId)))[0]
    : undefined;
  return {
    node: { ...node, parentTitle: parent?.title ?? null },
    keyPoints: kps,
  };
}
