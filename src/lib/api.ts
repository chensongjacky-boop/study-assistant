/**
 * 接口通用工具：统一的错误返回、登录检查、数据归属检查。
 * 所有"按 id 取数据"都要经过这里的 owned* 函数，保证用户只能碰自己的数据（《系统架构》第 8 节）。
 */
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import * as z from "zod/v4";
import { db, schema } from "@/db";
import { getCurrentUser, type CurrentUser } from "./auth";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Ctx<P> = { params: Promise<P> };

/** 包装接口处理函数：自动处理登录检查和错误 */
export function route<P = Record<string, never>>(
  fn: (req: Request, user: CurrentUser, params: P) => Promise<Response | unknown>,
  opts: { auth?: boolean } = {},
) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      let user: CurrentUser | null = null;
      if (opts.auth !== false) {
        user = await getCurrentUser();
        if (!user) throw new HttpError(401, "请先登录");
      }
      const result = await fn(req, user as CurrentUser, await ctx.params);
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      if (e instanceof z.ZodError) {
        return NextResponse.json({ error: `输入不正确：${e.issues.map((i) => i.message).join("；")}` }, { status: 400 });
      }
      console.error("[api]", e);
      return NextResponse.json({ error: "服务器出错了，请稍后再试" }, { status: 500 });
    }
  };
}

export async function body<S extends z.ZodType>(req: Request, s: S): Promise<z.infer<S>> {
  const data = await req.json().catch(() => {
    throw new HttpError(400, "请求格式不正确");
  });
  return s.parse(data);
}

const notFound = () => new HttpError(404, "找不到，或者你没有权限访问");

export async function ownedTopic(userId: string, topicId: string) {
  if (!z.uuid().safeParse(topicId).success) throw notFound();
  const [t] = await db
    .select()
    .from(schema.topics)
    .where(and(eq(schema.topics.id, topicId), eq(schema.topics.userId, userId)));
  if (!t) throw notFound();
  return t;
}

export async function ownedNode(userId: string, nodeId: string) {
  if (!z.uuid().safeParse(nodeId).success) throw notFound();
  const [row] = await db
    .select({ node: schema.nodes, topic: schema.topics })
    .from(schema.nodes)
    .innerJoin(schema.topics, eq(schema.topics.id, schema.nodes.topicId))
    .where(and(eq(schema.nodes.id, nodeId), eq(schema.topics.userId, userId)));
  if (!row) throw notFound();
  return row;
}

export async function ownedSource(userId: string, sourceId: string) {
  if (!z.uuid().safeParse(sourceId).success) throw notFound();
  const [s] = await db
    .select()
    .from(schema.sources)
    .where(and(eq(schema.sources.id, sourceId), eq(schema.sources.userId, userId)));
  if (!s) throw notFound();
  return s;
}

export async function ownedKeyPoint(userId: string, kpId: string) {
  if (!z.uuid().safeParse(kpId).success) throw notFound();
  const [row] = await db
    .select({ kp: schema.keyPoints })
    .from(schema.keyPoints)
    .innerJoin(schema.topics, eq(schema.topics.id, schema.keyPoints.topicId))
    .where(and(eq(schema.keyPoints.id, kpId), eq(schema.topics.userId, userId)));
  if (!row) throw notFound();
  return row.kp;
}
