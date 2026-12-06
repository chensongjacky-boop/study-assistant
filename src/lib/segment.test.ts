import { describe, expect, it } from "vitest";
import { chunkSegments, formatSegmentsForAI, segmentPages, segmentText } from "./segment";

describe("segmentText", () => {
  it("按空行分段，编号从 1 开始", () => {
    const segs = segmentText("第一段内容，这里有足够长的文字来组成一段。\n\n第二段内容，也有足够长的文字来组成一段。");
    expect(segs.map((s) => s.idx)).toEqual([1, 2]);
    expect(segs[0].text).toContain("第一段");
  });

  it("太短的段落（如小标题）并入下一段", () => {
    const segs = segmentText("小标题\n\n这是正文内容，长度足够组成一个独立的段落。");
    expect(segs).toHaveLength(1);
    expect(segs[0].text.startsWith("小标题")).toBe(true);
  });

  it("超长段落按句子切开，每段不超过 600 字", () => {
    const long = "这是一个句子，用来测试切分。".repeat(100);
    const segs = segmentText(long);
    expect(segs.length).toBeGreaterThan(1);
    for (const s of segs) expect(s.text.length).toBeLessThanOrEqual(600);
  });

  it("空内容返回空数组", () => {
    expect(segmentText("  \n\n ")).toEqual([]);
  });
});

describe("segmentPages", () => {
  it("记录页码，编号连续", () => {
    const segs = segmentPages(["第一页的内容足够长，可以成为一个段落。", "第二页的内容也足够长，可以成为一个段落。"]);
    expect(segs.map((s) => [s.idx, s.page])).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });
});

describe("chunkSegments / formatSegmentsForAI", () => {
  it("按长度分组", () => {
    const segs = [{ text: "a".repeat(5) }, { text: "b".repeat(5) }, { text: "c".repeat(5) }];
    expect(chunkSegments(segs, 10).map((c) => c.length)).toEqual([2, 1]);
  });
  it("格式为 [P编号] 内容", () => {
    expect(formatSegmentsForAI([{ idx: 3, text: "你好" }])).toBe("[P3] 你好");
  });
});
