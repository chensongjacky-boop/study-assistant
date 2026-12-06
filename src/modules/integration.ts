/**
 * 整合模块：摘要 → 拆要点 → 自动归位 → 用户确认 → 更新卡片（F2.8 ~ F2.12、F2.15）。
 * processSource / updateCard 由后台任务处理器调用；其余由接口调用。
 */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getAI, AIRefusalError, PROMPT_VERSIONS, type OutlineRef } from "@/ai";
import { fetchArticle, FetchError } from "@/lib/fetch-url";
import { chunkSegments, segmentText } from "@/lib/segment";
import { enqueueUpdateCard } from "@/lib/queue";
import { HttpError } from "@/lib/api";
import { createNode, touchTopic } from "./topic";

const { sources, segments, sourceTopics, topics, nodes, keyPoints } = schema;

/**
 * 单次发给 AI 的资料最多多少字。
 * 超过 10 万 token 的请求单价会变成 5 倍，所以超长资料分块处理（《系统架构》6.2）。
 */
const CHUNK_CHARS = 40_000;

/** 不值得重试的错误：直接标记失败，把原因告诉用户 */
export class PermanentError extends Error {}

function userMessage(e: unknown): string {
  if (e instanceof AIRefusalError || e instanceof FetchError || e instanceof PermanentError) return e.message;
  return "处理失败，请稍后重试";
}

/** 第 ① 步：网址类资料先抓正文、切段落 */
async function ensureContent(source: typeof sources.$inferSelect) {
  if (source.kind !== "url" || source.content) return source;
  const article = await fetchArticle(source.origin!);
  const segs = segmentText(article.text);
  if (!segs.length) throw new FetchError("网页里没有正文");
  return db.transaction(async (tx) => {
    await tx.delete(segments).where(eq(segments.sourceId, source.id));
    await tx.insert(segments).values(segs.map((g) => ({ ...g, sourceId: source.id })));
    const [s] = await tx
      .update(sources)
      .set({ title: article.title.slice(0, 200), content: article.text })
      .where(eq(sources.id, source.id))
      .returning();
    return s;
  });
}

async function loadSegments(sourceId: string) {
  return db
    .select({ idx: segments.idx, text: segments.text })
    .from(segments)
    .where(eq(segments.sourceId, sourceId))
    .orderBy(asc(segments.idx));
}

/** 第 ③ 步：写摘要。每份资料只做一次，多个主题共用 */
async function ensureSummary(source: typeof sources.$inferSelect, segs: { idx: number; text: string }[]) {
  if (source.summary) return;
  const ai = getAI();
  const ctx = { userId: source.userId };
  const chunks = chunkSegments(segs, CHUNK_CHARS);
  let summary: string;
  if (chunks.length === 1) {
    summary = await ai.summarize({ title: source.title, segments: segs }, ctx);
  } else {
    // 超长资料：先分块写摘要，再把各块摘要合成一份
    const parts: string[] = [];
    for (const c of chunks) parts.push(await ai.summarize({ title: source.title, segments: c }, ctx));
    summary = await ai.summarize({ title: source.title, segments: parts.map((text, i) => ({ idx: i + 1, text })) }, ctx);
  }
  await db.update(sources).set({ summary, status: "ready", error: null }).where(eq(sources.id, source.id));
}

/** 第 ④⑤ 步：在某个主题里拆要点、归位，并核对 AI 的输出 */
async function integrate(st: typeof sourceTopics.$inferSelect, source: typeof sources.$inferSelect, segs: { idx: number; text: string }[]) {
  const [topic] = await db.select().from(topics).where(eq(topics.id, st.topicId));
  const tree = await db
    .select({ id: nodes.id, parentId: nodes.parentId, kind: nodes.kind, title: nodes.title })
    .from(nodes)
    .where(eq(nodes.topicId, st.topicId))
    .orderBy(asc(nodes.sort));

  // 用短编号代替数据库 id：章节 C1、C2…，知识点 K1、K2…
  const refToId = new Map<string, { id: string; kind: "chapter" | "point" }>();
  const idToRef = new Map<string, string>();
  let c = 0;
  let k = 0;
  for (const n of tree) {
    const ref = n.kind === "chapter" ? `C${++c}` : `K${++k}`;
    refToId.set(ref, { id: n.id, kind: n.kind });
    idToRef.set(n.id, ref);
  }
  const outline: OutlineRef[] = tree.map((n) => ({
    ref: idToRef.get(n.id)!,
    kind: n.kind,
    title: n.title,
    parentRef: n.parentId ? (idToRef.get(n.parentId) ?? null) : null,
  }));

  const rows: (typeof keyPoints.$inferInsert)[] = [];
  for (const chunk of chunkSegments(segs, CHUNK_CHARS)) {
    const validIdx = new Set(chunk.map((s) => s.idx));
    const out = await getAI().extractKeyPoints({ topicName: topic.name, outline, segments: chunk }, { userId: source.userId });
    for (const p of out.points) {
      const content = p.content.trim();
      // 核对：出处段落必须真实存在，否则丢弃（防止 AI 凭空编内容）
      const segmentIdxs = [...new Set(p.segments)].filter((i) => validIdx.has(i)).sort((a, b) => a - b);
      if (!content || !segmentIdxs.length) continue;
      const target = p.node_ref ? refToId.get(p.node_ref.trim()) : undefined;
      if (target?.kind === "point") {
        rows.push({ nodeId: target.id, confidence: p.confidence, content, segmentIdxs } as typeof keyPoints.$inferInsert);
      } else {
        // AI 建议新建知识点（或者填了不存在 / 不合法的编号）
        const chapter = p.new_chapter_ref ? refToId.get(p.new_chapter_ref.trim()) : undefined;
        const parentFromRef = target?.kind === "chapter" ? target.id : undefined;
        rows.push({
          nodeId: null,
          suggestedTitle: (p.new_title?.trim() || content.slice(0, 20)).slice(0, 60),
          suggestedParentId: chapter?.kind === "chapter" ? chapter.id : (parentFromRef ?? null),
          confidence: target ? "low" : p.confidence,
          content,
          segmentIdxs,
        } as typeof keyPoints.$inferInsert);
      }
    }
  }

  await db.transaction(async (tx) => {
    // 重试时先清掉上次留下的待确认要点，避免重复
    await tx.delete(keyPoints).where(and(eq(keyPoints.sourceTopicId, st.id), eq(keyPoints.status, "pending")));
    if (rows.length) {
      await tx.insert(keyPoints).values(
        rows.map((r) => ({
          ...r,
          sourceTopicId: st.id,
          topicId: st.topicId,
          sourceId: source.id,
          promptVersion: PROMPT_VERSIONS.extract,
        })),
      );
    }
    await tx
      .update(sourceTopics)
      .set({ status: rows.length ? "review" : "done", error: null })
      .where(eq(sourceTopics.id, st.id));
  });
  await touchTopic(st.topicId);
}

/**
 * 后台任务：处理一份资料。
 * 可以重复执行（幂等）：已经做完的步骤会跳过，只处理状态为"待处理"的主题。
 * @param isLastAttempt 最后一次重试时，失败就标记为"处理失败"，不再重试
 */
export async function processSource(sourceId: string, isLastAttempt: boolean) {
  let [source] = await db.select().from(sources).where(eq(sources.id, sourceId));
  if (!source) return;

  const fail = async (e: unknown) => {
    const error = userMessage(e);
    await db.update(sources).set({ status: "failed", error }).where(eq(sources.id, sourceId));
    await db
      .update(sourceTopics)
      .set({ status: "failed", error })
      .where(and(eq(sourceTopics.sourceId, sourceId), inArray(sourceTopics.status, ["pending", "processing"])));
  };

  // 资料级别的步骤：抓取、摘要
  let segs: { idx: number; text: string }[];
  try {
    source = await ensureContent(source);
    segs = await loadSegments(sourceId);
    await ensureSummary(source, segs);
  } catch (e) {
    const permanent = e instanceof FetchError || e instanceof AIRefusalError || e instanceof PermanentError;
    if (permanent || isLastAttempt) return fail(e);
    throw e; // 临时错误：交给任务队列重试
  }

  // 主题级别的步骤：每个待处理的主题各自拆要点、归位
  const pendingTopics = await db
    .select()
    .from(sourceTopics)
    .where(and(eq(sourceTopics.sourceId, sourceId), inArray(sourceTopics.status, ["pending", "processing"])));
  let retry: unknown = null;
  for (const st of pendingTopics) {
    await db.update(sourceTopics).set({ status: "processing" }).where(eq(sourceTopics.id, st.id));
    try {
      await integrate(st, source, segs);
    } catch (e) {
      const permanent = e instanceof AIRefusalError || e instanceof PermanentError;
      if (permanent || isLastAttempt) {
        await db.update(sourceTopics).set({ status: "failed", error: userMessage(e) }).where(eq(sourceTopics.id, st.id));
      } else {
        await db.update(sourceTopics).set({ status: "pending" }).where(eq(sourceTopics.id, st.id));
        retry = e;
      }
    }
  }
  if (retry) throw retry;
}

/** 后台任务：根据已接受的要点更新知识点卡片。用户改过的字段不覆盖 */
export async function updateCard(nodeId: string) {
  const [row] = await db
    .select({ node: nodes, topicName: topics.name, userId: topics.userId })
    .from(nodes)
    .innerJoin(topics, eq(topics.id, nodes.topicId))
    .where(eq(nodes.id, nodeId));
  if (!row || row.node.kind !== "point") return;
  const { node } = row;
  const kps = await db
    .select({ content: keyPoints.content })
    .from(keyPoints)
    .where(and(eq(keyPoints.nodeId, nodeId), eq(keyPoints.status, "accepted")))
    .orderBy(asc(keyPoints.createdAt));

  let generated = { definition: "", explanation: "", example: "", pitfalls: "" };
  if (kps.length) {
    const chapter = node.parentId ? (await db.select({ title: nodes.title }).from(nodes).where(eq(nodes.id, node.parentId)))[0] : undefined;
    generated = await getAI().writeCard(
      { topicName: row.topicName, chapterTitle: chapter?.title ?? null, nodeTitle: node.title, points: kps.map((k) => k.content) },
      { userId: row.userId },
    );
  }
  const card = { ...node.card };
  for (const f of ["definition", "explanation", "example", "pitfalls"] as const) {
    if (!node.cardEdited[f]) card[f] = generated[f];
  }
  await db.update(nodes).set({ card }).where(eq(nodes.id, nodeId));
}

// ---------------- 用户确认（F2.11、F2.12） ----------------

/** 待确认区：某主题下所有待确认的要点 */
export async function listInbox(topicId: string) {
  const suggestedParent = sql<string | null>`(select p.title from nodes p where p.id = "key_points"."suggested_parent_id")`;
  return db
    .select({
      id: keyPoints.id,
      content: keyPoints.content,
      confidence: keyPoints.confidence,
      nodeId: keyPoints.nodeId,
      nodeTitle: nodes.title,
      suggestedTitle: keyPoints.suggestedTitle,
      suggestedParentId: keyPoints.suggestedParentId,
      suggestedParentTitle: suggestedParent,
      segmentIdxs: keyPoints.segmentIdxs,
      sourceId: sources.id,
      sourceTitle: sources.title,
    })
    .from(keyPoints)
    .innerJoin(sources, eq(sources.id, keyPoints.sourceId))
    .leftJoin(nodes, eq(nodes.id, keyPoints.nodeId))
    .where(and(eq(keyPoints.topicId, topicId), eq(keyPoints.status, "pending")))
    .orderBy(asc(sources.title), asc(keyPoints.createdAt));
}

/** 资料的待确认要点都处理完了，就把它标记为"已完成" */
async function refreshSourceTopicStatus(sourceTopicIds: string[]) {
  if (!sourceTopicIds.length) return;
  await db
    .update(sourceTopics)
    .set({ status: "done" })
    .where(
      and(
        inArray(sourceTopics.id, sourceTopicIds),
        eq(sourceTopics.status, "review"),
        sql`not exists (select 1 from key_points k where k.source_topic_id = "source_topics"."id" and k.status = 'pending')`,
      ),
    );
}

async function assertPointInTopic(nodeId: string, topicId: string) {
  const [n] = await db.select().from(nodes).where(and(eq(nodes.id, nodeId), eq(nodes.topicId, topicId)));
  if (!n) throw new HttpError(400, "目标知识点不存在");
  if (n.kind !== "point") throw new HttpError(400, "要点只能放到知识点下，不能直接放到章节下");
  return n;
}

/** 按 AI 建议新建知识点；同名知识点已存在就直接用它（多条要点建议同一个新知识点时不会重复创建） */
async function createSuggestedNode(kp: typeof keyPoints.$inferSelect, title: string, parentId: string | null) {
  const [existing] = await db
    .select()
    .from(nodes)
    .where(and(eq(nodes.topicId, kp.topicId), eq(nodes.kind, "point"), eq(nodes.title, title)));
  if (existing) return existing;
  let parent = parentId;
  if (parent) {
    const [p] = await db.select().from(nodes).where(and(eq(nodes.id, parent), eq(nodes.topicId, kp.topicId)));
    if (!p || p.kind !== "chapter") parent = null;
  }
  return createNode(kp.topicId, { parentId: parent, kind: "point", title });
}

export type ReviewAction =
  | { action: "accept" }
  | { action: "discard" }
  | { action: "move"; nodeId: string }
  | { action: "create"; title: string; parentId: string | null }
  | { action: "edit"; content: string };

export async function reviewKeyPoint(kp: typeof keyPoints.$inferSelect, a: ReviewAction) {
  const oldNode = kp.status === "accepted" ? kp.nodeId : null;
  let newNode: string | null = null;

  switch (a.action) {
    case "accept": {
      if (kp.nodeId) newNode = kp.nodeId;
      else {
        if (!kp.suggestedTitle) throw new HttpError(400, "这条要点还没有归属，请选择知识点");
        newNode = (await createSuggestedNode(kp, kp.suggestedTitle, kp.suggestedParentId)).id;
      }
      await db.update(keyPoints).set({ status: "accepted", nodeId: newNode }).where(eq(keyPoints.id, kp.id));
      break;
    }
    case "move": {
      newNode = (await assertPointInTopic(a.nodeId, kp.topicId)).id;
      await db.update(keyPoints).set({ status: "accepted", nodeId: newNode }).where(eq(keyPoints.id, kp.id));
      break;
    }
    case "create": {
      newNode = (await createSuggestedNode(kp, a.title.trim(), a.parentId)).id;
      await db.update(keyPoints).set({ status: "accepted", nodeId: newNode }).where(eq(keyPoints.id, kp.id));
      break;
    }
    case "discard":
      await db.update(keyPoints).set({ status: "discarded" }).where(eq(keyPoints.id, kp.id));
      break;
    case "edit":
      await db.update(keyPoints).set({ content: a.content.trim() }).where(eq(keyPoints.id, kp.id));
      if (kp.status === "accepted" && kp.nodeId) newNode = kp.nodeId;
      break;
  }

  await refreshSourceTopicStatus([kp.sourceTopicId]);
  for (const n of new Set([oldNode, newNode])) if (n) await enqueueUpdateCard(n);
  await touchTopic(kp.topicId);
}

/** 一键接受所有"高把握度"且有明确归属的要点 */
export async function acceptAllHigh(topicId: string) {
  const updated = await db
    .update(keyPoints)
    .set({ status: "accepted" })
    .where(
      and(
        eq(keyPoints.topicId, topicId),
        eq(keyPoints.status, "pending"),
        eq(keyPoints.confidence, "high"),
        sql`${keyPoints.nodeId} is not null`,
      ),
    )
    .returning({ nodeId: keyPoints.nodeId, sourceTopicId: keyPoints.sourceTopicId });
  await refreshSourceTopicStatus([...new Set(updated.map((u) => u.sourceTopicId))]);
  for (const n of new Set(updated.map((u) => u.nodeId))) if (n) await enqueueUpdateCard(n);
  await touchTopic(topicId);
  return updated.length;
}
