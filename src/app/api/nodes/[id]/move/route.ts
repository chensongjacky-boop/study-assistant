import * as z from "zod/v4";
import { body, ownedNode, route } from "@/lib/api";
import { moveNode } from "@/modules/topic";

const Input = z.object({ parentId: z.uuid().nullable(), index: z.number().int().min(0) });

export const POST = route<{ id: string }>(async (req, user, { id }) => {
  const { node } = await ownedNode(user.id, id);
  const { parentId, index } = await body(req, Input);
  await moveNode(node, parentId, index);
});
