/**
 * 解析上传的文件（F2.3）：PDF、TXT、Markdown。
 * 文件只解析、不执行；按文件内容判断类型，不只看扩展名（《系统架构》第 8 节）。
 */
import { extractText, getDocumentProxy } from "unpdf";
import { segmentPages, segmentText, type Segment } from "./segment";

export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export class ParseError extends Error {}

export async function parseFile(name: string, bytes: Uint8Array): Promise<{ text: string; segments: Segment[] }> {
  if (bytes.byteLength > MAX_FILE_BYTES) throw new ParseError("文件太大（超过 20MB）");
  const lower = name.toLowerCase();
  const isPdfMagic = bytes.length > 4 && Buffer.from(bytes.subarray(0, 5)).toString("latin1") === "%PDF-";

  if (lower.endsWith(".pdf")) {
    if (!isPdfMagic) throw new ParseError("文件内容不是 PDF");
    let pages: string[];
    try {
      const pdf = await getDocumentProxy(bytes);
      ({ text: pages } = await extractText(pdf, { mergePages: false }));
    } catch {
      throw new ParseError("PDF 解析失败，文件可能已损坏或加密");
    }
    const segments = segmentPages(pages);
    if (!segments.length) throw new ParseError("PDF 里没有可提取的文字（可能是扫描件）");
    return { text: pages.join("\n\n"), segments };
  }

  if (lower.endsWith(".txt") || lower.endsWith(".md") || lower.endsWith(".markdown")) {
    if (isPdfMagic || bytes.includes(0)) throw new ParseError("文件内容不是纯文本");
    const text = new TextDecoder("utf-8").decode(bytes);
    const segments = segmentText(text);
    if (!segments.length) throw new ParseError("文件是空的");
    return { text, segments };
  }

  throw new ParseError("目前只支持 PDF、TXT、Markdown 文件");
}
