/**
 * 演示模式：不调用真正的 AI，用简单规则模拟输出。
 * 用途：没有 API 密钥时也能体验和测试完整流程。效果当然远不如真的 AI。
 */
import type { AIProvider, CardInput, ExtractInput, ExtractOutput, OutlineInput, SummaryInput } from "./types";

function bigrams(s: string): Set<string> {
  const clean = s.toLowerCase().replace(/[\s\p{P}]/gu, "");
  const out = new Set<string>();
  for (let i = 0; i < clean.length - 1; i++) out.add(clean.slice(i, i + 2));
  return out;
}

/** 知识点名称里有多少比例的"两字词"出现在这段文字里 */
function overlap(title: string, text: string): number {
  const t = bigrams(title);
  if (!t.size) return 0;
  const body = bigrams(text);
  let hit = 0;
  for (const b of t) if (body.has(b)) hit++;
  return hit / t.size;
}

function firstSentence(text: string, max = 80): string {
  const s = text.match(/^[^。！？!?]+[。！？!?]?/)?.[0] ?? text;
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

export class MockProvider implements AIProvider {
  readonly name = "mock";

  async generateOutline({ name }: OutlineInput) {
    return {
      chapters: [
        { title: `${name}概览`, points: [{ title: `什么是${name}` }, { title: `${name}的应用场景` }, { title: "核心术语" }] },
        { title: "核心概念", points: [{ title: "基本原理" }, { title: "关键方法" }, { title: "常见误区" }] },
        { title: "实践应用", points: [{ title: "动手练习" }, { title: "案例分析" }, { title: "进阶方向" }] },
      ],
    };
  }

  async summarize({ segments }: SummaryInput) {
    const text = segments.slice(0, 2).map((s) => s.text).join(" ");
    return `（演示模式摘要）${text.length > 120 ? `${text.slice(0, 120)}…` : text}`;
  }

  async extractKeyPoints({ outline, segments }: ExtractInput): Promise<ExtractOutput> {
    const points = outline.filter((n) => n.kind === "point");
    const firstChapter = outline.find((n) => n.kind === "chapter");
    return {
      points: segments.slice(0, 10).map((seg) => {
        const content = firstSentence(seg.text);
        let best: { ref: string; score: number } | null = null;
        for (const p of points) {
          const score = overlap(p.title, seg.text);
          if (score > (best?.score ?? 0)) best = { ref: p.ref, score };
        }
        if (!best) {
          return {
            content,
            segments: [seg.idx],
            node_ref: null,
            new_title: content.replace(/[\p{P}\s]/gu, "").slice(0, 12) || "新知识点",
            new_chapter_ref: firstChapter?.ref ?? null,
            confidence: "low" as const,
          };
        }
        const confidence = best.score >= 0.5 ? "high" : best.score >= 0.25 ? "medium" : "low";
        return { content, segments: [seg.idx], node_ref: best.ref, new_title: null, new_chapter_ref: null, confidence };
      }),
    };
  }

  async writeCard({ points }: CardInput) {
    return {
      definition: points[0] ?? "",
      explanation: points.join("\n"),
      example: "",
      pitfalls: "",
    };
  }
}
