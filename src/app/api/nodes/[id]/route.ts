import * as z from "zod/v4";
import { body, ownedNode, route } from "@/lib/api";
import { deleteNode, getNodeDetail, updateNode } from "@/modules/topic";

type P = { id: string };

const Patch = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  status: z.enum(["todo", "learning", "mastered"]).optional(),
  card: z
    .object({
      definition: z.string().max(5000),
      explanation: z.string().max(20000),
      example: z.string().max(5000),
      pitfalls: z.string().max(5000),
    })
    .partial()
    .optional(),
});

export const GET = route<P>(async (_req, user, { id }) => getNodeDetail((await ownedNode(user.id, id)).node));

export const PATCH = route<P>(async (req, user, { id }) => {
  const { node } = await ownedNode(user.id, id);
  await updateNode(node, await body(req, Patch));
});

export const DELETE = route<P>(async (_req, user, { id }) => {
  const { node } = await ownedNode(user.id, id);
  await deleteNode(node);
});
