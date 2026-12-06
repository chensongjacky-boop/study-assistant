import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export const DATABASE_URL = process.env.DATABASE_URL ?? "postgres://postgres@localhost:5432/study_assistant";

// 开发时 Next.js 会反复热加载模块，把连接挂在全局上避免连接越开越多
const g = globalThis as unknown as { __sql?: ReturnType<typeof postgres> };
const client = g.__sql ?? postgres(DATABASE_URL, { max: 10 });
if (process.env.NODE_ENV !== "production") g.__sql = client;

export const db = drizzle(client, { schema });
export type DB = typeof db;
export { schema };
