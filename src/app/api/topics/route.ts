import * as z from "zod/v4";
import { body, route } from "@/lib/api";
import { createTopic, listTopics } from "@/modules/topic";

export const TopicInput = z.object({
  name: z.string().trim().min(1, { message: "请填写主题名称" }).max(100),
  goal: z.string().trim().max(500).default(""),
  level: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
  deadline: z.iso.date().nullable().default(null),
});

export const GET = route(async (_req, user) => ({ topics: await listTopics(user.id) }));

export const POST = route(async (req, user) => {
  const input = await body(req, TopicInput);
  const topic = await createTopic(user.id, input);
  return { topic };
});
