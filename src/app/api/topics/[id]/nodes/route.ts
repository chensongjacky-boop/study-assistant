import * as z from "zod/v4";
import { body, ownedTopic, route } from "@/lib/api";
import { createNode } from "@/modules/topic";

const Input = z.object({
  parentId: z.uuid().nullable(),
  kind: z.enum(["chapter", "point"]),
  title: z.string().trim().min(1, { message: "名称不能为空" }).max(100),
});

export const POST = route<{ id: string }>(async (req, user, { id }) => {
  await ownedTopic(user.id, id);
  return { node: await createNode(id, await body(req, Input)) };
});
