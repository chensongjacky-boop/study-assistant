import { migrate } from "drizzle-orm/postgres-js/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { PgBoss } from "pg-boss";
import { DATABASE_URL } from "./index";
import { QUEUES } from "../lib/queue";

const client = postgres(DATABASE_URL, { max: 1 });
await migrate(drizzle(client), { migrationsFolder: "src/db/migrations" });
await client.end();

// 同时初始化任务队列需要的表和队列
const boss = new PgBoss(DATABASE_URL);
await boss.start();
for (const name of Object.values(QUEUES)) {
  if (!(await boss.getQueue(name))) await boss.createQueue(name);
}
await boss.stop();
console.log("数据库迁移完成");
process.exit(0);
