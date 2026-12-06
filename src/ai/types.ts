/**
 * AI 网关的任务定义（《系统架构》第 6 节）。
 * 每个任务规定好"给 AI 什么"和"AI 必须返回什么格式"。
 */
import * as z from "zod/v4";
import type { Level } from "@/db/schema";

// ---------- 生成大纲 ----------
export type OutlineInput = { name: string; goal: string; level: Level };
export const OutlineSchema = z.object({
  chapters: z.array(
    z.object({
      title: z.string().describe("章节名称"),
      points: z.array(z.object({ title: z.string().describe("知识点名称") })),
    }),
  ),
});
export type OutlineOutput = z.infer<typeof OutlineSchema>;

// ---------- 写摘要 ----------
export type SummaryInput = { title: string; segments: { idx: number; text: string }[] };
export const SummarySchema = z.object({ summary: z.string() });

// ---------- 拆要点 + 归位 ----------
/** 发给 AI 的大纲节点；用短编号（C1、K3）代替数据库 id，省 token 也防止 AI 编 id */
export type OutlineRef = { ref: string; kind: "chapter" | "point"; title: string; parentRef: string | null };
export type ExtractInput = {
  topicName: string;
  outline: OutlineRef[];
  segments: { idx: number; text: string }[];
};
export const ExtractSchema = z.object({
  points: z.array(
    z.object({
      content: z.string().describe("要点内容，一条只讲一件事，用中文简洁表述"),
      segments: z.array(z.number().int()).describe("出处段落编号，即 [P数字] 里的数字"),
      node_ref: z.string().nullable().describe("归属的现有知识点编号（如 K3）；大纲里没有合适的则为 null"),
      new_title: z.string().nullable().describe("node_ref 为 null 时，建议新建的知识点名称"),
      new_chapter_ref: z.string().nullable().describe("node_ref 为 null 时，建议把新知识点放进哪个章节（如 C2）"),
      confidence: z.enum(["high", "medium", "low"]).describe("归位的把握度"),
    }),
  ),
});
export type ExtractOutput = z.infer<typeof ExtractSchema>;

// ---------- 更新知识点卡片 ----------
export type CardInput = { topicName: string; chapterTitle: string | null; nodeTitle: string; points: string[] };
export const CardSchema = z.object({
  definition: z.string().describe("一句话定义"),
  explanation: z.string().describe("详细解释"),
  example: z.string().describe("例子；要点里没有就写空字符串"),
  pitfalls: z.string().describe("易错点；要点里没有就写空字符串"),
});
export type CardOutput = z.infer<typeof CardSchema>;

export type AIContext = { userId: string | null };

export interface AIProvider {
  readonly name: string;
  generateOutline(input: OutlineInput, ctx: AIContext): Promise<OutlineOutput>;
  summarize(input: SummaryInput, ctx: AIContext): Promise<string>;
  extractKeyPoints(input: ExtractInput, ctx: AIContext): Promise<ExtractOutput>;
  writeCard(input: CardInput, ctx: AIContext): Promise<CardOutput>;
}

/** 当前各任务提示词的版本号，存进要点记录里，方便以后比较哪版效果好 */
export const PROMPT_VERSIONS = {
  outline: "outline-v1",
  summary: "summary-v1",
  extract: "extract-v1",
  card: "card-v1",
} as const;

/** Claude 拒绝处理时抛出；不应重试 */
export class AIRefusalError extends Error {}
