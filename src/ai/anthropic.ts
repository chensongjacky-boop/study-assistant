/**
 * 调用真正的 Claude（默认 Claude Haiku 5.5）。
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type * as z from "zod/v4";
import { db, schema } from "@/db";
import { cardPrompt, extractPrompt, outlinePrompt, summaryPrompt } from "./prompts";
import {
  AIRefusalError,
  CardSchema,
  ExtractSchema,
  OutlineSchema,
  SummarySchema,
  type AIContext,
  type AIProvider,
} from "./types";

/** 每百万 token 的价格（美元），以 Anthropic 官网为准。超过 longThreshold 的请求按 long 价格算 */
const PRICES: Record<string, { input: number; output: number; longThreshold?: number; longInput?: number; longOutput?: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, longThreshold: 100_000, longInput: 0.5, longOutput: 2.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
};

export function estimateCost(model: string, inputTokens: number, outputTokens: number): number {
  const p = PRICES[model];
  if (!p) return 0;
  const long = p.longThreshold !== undefined && inputTokens > p.longThreshold;
  const inPrice = long ? p.longInput! : p.input;
  const outPrice = long ? p.longOutput! : p.output;
  return (inputTokens * inPrice + outputTokens * outPrice) / 1_000_000;
}

type Effort = "low" | "medium" | "high";

export class AnthropicProvider implements AIProvider {
  readonly name = "anthropic";
  private client = new Anthropic();
  constructor(private model: string) {}

  private async call<S extends z.ZodType>(
    task: string,
    prompt: { system: string; user: string },
    outSchema: S,
    effort: Effort,
    ctx: AIContext,
  ): Promise<z.infer<S>> {
    const res = await this.client.messages.parse({
      model: this.model,
      max_tokens: 16000,
      system: prompt.system,
      messages: [{ role: "user", content: prompt.user }],
      output_config: { effort, format: zodOutputFormat(outSchema) },
    });

    // 用量记录（《系统架构》6.2）：每次调用都记一笔，失败不影响主流程
    const inputTokens =
      res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0);
    await db
      .insert(schema.aiUsage)
      .values({
        userId: ctx.userId,
        task,
        model: this.model,
        inputTokens,
        outputTokens: res.usage.output_tokens,
        costUsd: estimateCost(this.model, inputTokens, res.usage.output_tokens),
      })
      .catch((e) => console.error("[ai] 记录用量失败", e));

    if (res.stop_reason === "refusal") throw new AIRefusalError("AI 无法处理这份内容");
    if (res.stop_reason === "max_tokens") throw new Error("AI 输出超出长度上限");
    if (!res.parsed_output) throw new Error("AI 返回的格式不正确");
    return res.parsed_output as z.infer<S>;
  }

  async generateOutline(i: Parameters<AIProvider["generateOutline"]>[0], ctx: AIContext) {
    return this.call("outline", outlinePrompt(i), OutlineSchema, "medium", ctx);
  }

  async summarize(i: Parameters<AIProvider["summarize"]>[0], ctx: AIContext) {
    return (await this.call("summary", summaryPrompt(i), SummarySchema, "low", ctx)).summary;
  }

  async extractKeyPoints(i: Parameters<AIProvider["extractKeyPoints"]>[0], ctx: AIContext) {
    return this.call("extract", extractPrompt(i), ExtractSchema, "medium", ctx);
  }

  async writeCard(i: Parameters<AIProvider["writeCard"]>[0], ctx: AIContext) {
    return this.call("card", cardPrompt(i), CardSchema, "low", ctx);
  }
}
