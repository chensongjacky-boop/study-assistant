/**
 * 把资料正文切成带编号的段落（《系统架构》5.2 第 1 点）。
 * AI 返回要点时必须引用段落编号，系统据此核对、并让用户跳回原文。
 */

export type Segment = { idx: number; page: number | null; text: string };

/** 单个段落的最大长度；超过就按句子再切开，避免一个"段落"太长，追溯不准确 */
const MAX_LEN = 600;
/** 太短的段落（比如小标题）并入下一段 */
const MIN_LEN = 20;

function splitLong(text: string): string[] {
  if (text.length <= MAX_LEN) return [text];
  // 在句末标点后切开，保留标点
  const sentences = text.match(/[^。！？!?；;.]+[。！？!?；;.]?\s*/g) ?? [text];
  const out: string[] = [];
  let buf = "";
  for (const s of sentences) {
    if (buf && buf.length + s.length > MAX_LEN) {
      out.push(buf.trim());
      buf = "";
    }
    // 单句本身就超长（比如没有标点），只能硬切
    if (s.length > MAX_LEN) {
      for (let i = 0; i < s.length; i += MAX_LEN) out.push(s.slice(i, i + MAX_LEN).trim());
      continue;
    }
    buf += s;
  }
  if (buf.trim()) out.push(buf.trim());
  return out.filter(Boolean);
}

function splitParagraphs(text: string): string[] {
  const normalized = text.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n");
  // 有空行就按空行分段，否则按单个换行分段
  const parts = /\n\s*\n/.test(normalized) ? normalized.split(/\n\s*\n+/) : normalized.split(/\n+/);
  const merged: string[] = [];
  let carry = "";
  for (const raw of parts) {
    const p = raw.replace(/\s*\n\s*/g, " ").trim();
    if (!p) continue;
    const joined = carry ? `${carry} ${p}` : p;
    if (joined.length < MIN_LEN) {
      carry = joined;
      continue;
    }
    carry = "";
    merged.push(...splitLong(joined));
  }
  if (carry) {
    if (merged.length) merged[merged.length - 1] += ` ${carry}`;
    else merged.push(carry);
  }
  return merged;
}

/** 普通文本切段 */
export function segmentText(text: string): Segment[] {
  return splitParagraphs(text).map((t, i) => ({ idx: i + 1, page: null, text: t }));
}

/** PDF 按页切段，每段记住页码 */
export function segmentPages(pages: string[]): Segment[] {
  const out: Segment[] = [];
  pages.forEach((pageText, i) => {
    for (const t of splitParagraphs(pageText)) out.push({ idx: out.length + 1, page: i + 1, text: t });
  });
  return out;
}

/** 把段落拼成发给 AI 的格式：[P1] 第一段…… */
export function formatSegmentsForAI(segs: Pick<Segment, "idx" | "text">[]): string {
  return segs.map((s) => `[P${s.idx}] ${s.text}`).join("\n\n");
}

/**
 * 把段落按总长度分组，每组不超过 maxChars。
 * 用于超长资料：单次请求超过 10 万 token 后单价会变成 5 倍，所以分块处理（《系统架构》6.2）。
 */
export function chunkSegments<T extends { text: string }>(segs: T[], maxChars: number): T[][] {
  const chunks: T[][] = [];
  let cur: T[] = [];
  let len = 0;
  for (const s of segs) {
    if (cur.length && len + s.text.length > maxChars) {
      chunks.push(cur);
      cur = [];
      len = 0;
    }
    cur.push(s);
    len += s.text.length;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}
