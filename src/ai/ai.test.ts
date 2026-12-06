import { describe, expect, it } from "vitest";
import { estimateCost } from "./anthropic";
import { MockProvider } from "./mock";

describe("estimateCost", () => {
  it("Haiku 5.5：10 万 token 以内按普通价格", () => {
    expect(estimateCost("claude-haiku-5-5", 5000, 2000)).toBeCloseTo(0.0015, 6);
  });
  it("Haiku 5.5：超过 10 万 token 按高价", () => {
    expect(estimateCost("claude-haiku-5-5", 200_000, 1000)).toBeCloseTo(0.1025, 6);
  });
});

describe("MockProvider.extractKeyPoints", () => {
  it("能匹配到名称相近的知识点，匹配不到的建议新建", async () => {
    const out = await new MockProvider().extractKeyPoints(
      {
        topicName: "机器学习",
        outline: [
          { ref: "C1", kind: "chapter", title: "基础", parentRef: null },
          { ref: "K1", kind: "point", title: "过拟合", parentRef: "C1" },
        ],
        segments: [
          { idx: 1, text: "过拟合是指模型在训练集上表现很好，在新数据上表现很差。" },
          { idx: 2, text: "今天天气晴朗。" },
        ],
      },
    );
    expect(out.points[0]).toMatchObject({ node_ref: "K1", confidence: "high", segments: [1] });
    expect(out.points[1]).toMatchObject({ node_ref: null, new_chapter_ref: "C1" });
  });
});
