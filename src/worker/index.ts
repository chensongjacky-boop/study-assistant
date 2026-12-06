/**
 * 后台任务处理器（《系统架构》第 2 节"整理员"）。
 * 启动：npm run worker。可以开多个实例来加快处理。
 */
import { PgBoss, type JobWithMetadata } from "pg-boss";
import { DATABASE_URL } from "@/db";
import { QUEUES, type ProcessSourceJob, type UpdateCardJob } from "@/lib/queue";
import { processSource, updateCard } from "@/modules/integration";
import { aiMode } from "@/ai";

const boss = new PgBoss({ connectionString: DATABASE_URL, max: 5 });
boss.on("error", (e) => console.error("[worker] 队列出错", e));
await boss.start();
for (const name of Object.values(QUEUES)) {
  if (!(await boss.getQueue(name))) await boss.createQueue(name);
}

const opts = { includeMetadata: true, pollingIntervalSeconds: 1, localConcurrency: 3 } as const;

await boss.work(QUEUES.processSource, opts, async ([job]: JobWithMetadata<ProcessSourceJob>[]) => {
  const started = Date.now();
  await processSource(job.data.sourceId, job.retryCount >= job.retryLimit);
  console.log(`[worker] 资料处理完成 ${job.data.sourceId}，耗时 ${((Date.now() - started) / 1000).toFixed(1)} 秒`);
});

await boss.work(QUEUES.updateCard, opts, async ([job]: JobWithMetadata<UpdateCardJob>[]) => {
  await updateCard(job.data.nodeId);
});

console.log(`[worker] 已启动，AI 模式：${aiMode()}`);

const shutdown = async () => {
  await boss.stop({ graceful: true, timeout: 30_000 });
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
