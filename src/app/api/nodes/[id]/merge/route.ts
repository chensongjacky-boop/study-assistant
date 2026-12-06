import * as z from "zod/v4";
import { body, ownedNode, route } from "@/lib/api";
import { mergeNode } from "@/modules/topic";

const Input = z.object({ intoId: z.uuid() });

export const POST = route<{ id: string }>(async (req, user, { id }) => {
  const { node } = await ownedNode(user.id, id);
  const { intoId } = await body(req, Input);
  const { node: target } = await ownedNode(user.id, intoId);
  await mergeNode(node, target);
});
