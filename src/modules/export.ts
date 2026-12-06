/**
 * 导出与搜索模块（F3.8、F3.9）。
 */
import { and, asc, eq, ilike, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";

const { nodes, keyPoints, sources, segments } = schema;

const LEVEL_TEXT = { beginner: "零基础", intermediate: "入门", advanced: "进阶" } as const;
const STATUS_TEXT = { todo: "未开始", learning: "学习中", mastered: "已掌握" } as const;

/** 把整个主题导出为 Markdown：大纲层级 → 知识点卡片 → 要点（带来源） */
export async function exportMarkdown(topic: typeof schema.topics.$inferSelect): Promise<string> {
  const tree = await db.select().from(nodes).where(eq(nodes.topicId, topic.id)).orderBy(asc(nodes.sort), asc(nodes.createdAt));
  const kps = await db
    .select({
      nodeId: keyPoints.nodeId,
      content: keyPoints.content,
      segmentIdxs: keyPoints.segmentIdxs,
      sourceId: sources.id,
      sourceTitle: sources.title,
      sourceOrigin: sources.origin,
      sourceKind: sources.kind,
    })
    .from(keyPoints)
    .innerJoin(sources, eq(sources.id, keyPoints.sourceId))
    .where(and(eq(keyPoints.topicId, topic.id), eq(keyPoints.status, "accepted")))
    .orderBy(asc(keyPoints.createdAt));

  // 带页码的资料，引用时写上页码
  const pages = await db
    .select({ sourceId: segments.sourceId, idx: segments.idx, page: segments.page })
    .from(segments)
    .innerJoin(keyPoints, and(eq(keyPoints.sourceId, segments.sourceId), sql`${segments.idx} = any(${keyPoints.segmentIdxs})`))
    .where(and(eq(keyPoints.topicId, topic.id), eq(keyPoints.status, "accepted"), sql`${segments.page} is not null`));
  const pageOf = new Map(pages.map((p) => [`${p.sourceId}:${p.idx}`, p.page]));

  const sourceList: { id: string; title: string; origin: string | null }[] = [];
  const sourceNo = (s: { sourceId: string; sourceTitle: string; sourceOrigin: string | null }) => {
    let i = sourceList.findIndex((x) => x.id === s.sourceId);
    if (i < 0) i = sourceList.push({ id: s.sourceId, title: s.sourceTitle, origin: s.sourceOrigin }) - 1;
    return i + 1;
  };

  const lines: string[] = [`# ${topic.name}`, ""];
  if (topic.goal) lines.push(`- 学习目标：${topic.goal}`);
  lines.push(`- 当前水平：${LEVEL_TEXT[topic.level]}`, `- 导出时间：${new Date().toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}`, "");

  const children = (parentId: string | null) => tree.filter((n) => n.parentId === parentId);
  const walk = (parentId: string | null, depth: number) => {
    for (const n of children(parentId)) {
      const h = "#".repeat(Math.min(depth + 2, 6));
      if (n.kind === "chapter") {
        lines.push(`${h} ${n.title}`, "");
        walk(n.id, depth + 1);
        continue;
      }
      lines.push(`${h} ${n.title}（${STATUS_TEXT[n.status]}）`, "");
      const c = n.card;
      if (c.definition) lines.push(`**定义**：${c.definition}`, "");
      if (c.explanation) lines.push(`**解释**：${c.explanation}`, "");
      if (c.example) lines.push(`**例子**：${c.example}`, "");
      if (c.pitfalls) lines.push(`**易错点**：${c.pitfalls}`, "");
      const mine = kps.filter((k) => k.nodeId === n.id);
      if (mine.length) {
        lines.push("**要点**：", "");
        for (const k of mine) {
          const pg = [...new Set(k.segmentIdxs.map((i) => pageOf.get(`${k.sourceId}:${i}`)).filter(Boolean))];
          const where = pg.length ? `，第 ${pg.join("、")} 页` : `，第 ${k.segmentIdxs.join("、")} 段`;
          lines.push(`- ${k.content} [来源 ${sourceNo(k)}${where}]`);
        }
        lines.push("");
      }
    }
  };
  walk(null, 0);

  if (sourceList.length) {
    lines.push("## 参考资料", "");
    sourceList.forEach((s, i) => lines.push(`${i + 1}. ${s.title}${s.origin && s.origin !== s.title ? `（${s.origin}）` : ""}`));
    lines.push("");
  }
  return lines.join("\n");
}

/** 主题内全文搜索：搜知识点名称、卡片内容、要点内容 */
export async function searchTopic(topicId: string, q: string) {
  const pattern = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  const nodeHits = await db
    .select({ id: nodes.id, title: nodes.title, kind: nodes.kind })
    .from(nodes)
    .where(and(eq(nodes.topicId, topicId), or(ilike(nodes.title, pattern), sql`${nodes.card}::text ilike ${pattern}`)))
    .limit(30);
  const kpHits = await db
    .select({ id: keyPoints.id, content: keyPoints.content, nodeId: keyPoints.nodeId, nodeTitle: nodes.title, status: keyPoints.status })
    .from(keyPoints)
    .leftJoin(nodes, eq(nodes.id, keyPoints.nodeId))
    .where(and(eq(keyPoints.topicId, topicId), sql`${keyPoints.status} <> 'discarded'`, ilike(keyPoints.content, pattern)))
    .limit(50);
  return { nodes: nodeHits, keyPoints: kpHits };
}
