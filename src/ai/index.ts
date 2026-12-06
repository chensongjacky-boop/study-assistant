/**
 * AI 网关入口：业务代码只能通过 getAI() 调用 AI，不允许直接用 SDK（《系统架构》第 6 节）。
 */
import { AnthropicProvider } from "./anthropic";
import { MockProvider } from "./mock";
import type { AIProvider } from "./types";

export * from "./types";

let provider: AIProvider | null = null;

export function aiMode(): "anthropic" | "mock" {
  return process.env.AI_PROVIDER === "mock" ? "mock" : "anthropic";
}

export function getAI(): AIProvider {
  provider ??= aiMode() === "mock" ? new MockProvider() : new AnthropicProvider(process.env.AI_MODEL || "claude-haiku-5-5");
  return provider;
}
