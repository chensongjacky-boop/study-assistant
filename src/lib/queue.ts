/**
 * 任务队列（用 PostgreSQL 实现，见《系统架构》第 3 节 pg-boss）。
 * 网页应用只负责"登记任务单"，后台任务处理器负责"领任务、干活"。
 */
import { PgBoss } from "pg-boss";
import { DATABASE_URL } from "@/db";

export const QUEUES = {
  /** 处理一份资料：抓取正文 → 写摘要 → 对每个待处理主题拆要点、归位 */
  processSource: "process-source",
  /** 根据已接受的要点更新知识点卡片 */
  updateCard: "update-card",
} as const;

export type ProcessSourceJob = { sourceId: string };
export type UpdateCardJob = { nodeId: string };

const g = globalThis as unknown as { __boss?: Promise<PgBoss> };

/** 网页应用用的队列连接：只发任务，不做维护工作 */
function senderBoss(): Promise<PgBoss> {
  g.__boss ??= (async () => {
    const boss = new PgBoss({ connectionString: DATABASE_URL, max: 2, supervise: false, schedule: false, migrate: false });
    boss.on("error", (e) => console.error("[queue]", e));
    await boss.start();
    return boss;
  })();
  return g.__boss;
}

const RETRY = { retryLimit: 3, retryDelay: 5, retryBackoff: true } as const;

export async function enqueueProcessSource(sourceId: string) {
  const boss = await senderBoss();
  await boss.send(QUEUES.processSource, { sourceId } satisfies ProcessSourceJob, RETRY);
}

export async function enqueueUpdateCard(nodeId: string) {
  const boss = await senderBoss();
  // 同一个知识点 5 秒内多次触发只更新一次（用户连续确认多条要点时省钱）
  await boss.send(QUEUES.updateCard, { nodeId } satisfies UpdateCardJob, {
    ...RETRY,
    singletonKey: nodeId,
    singletonSeconds: 5,
    singletonNextSlot: true,
  });
}
