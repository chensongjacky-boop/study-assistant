import * as z from "zod/v4";
import { body, ownedKeyPoint, route } from "@/lib/api";
import { reviewKeyPoint } from "@/modules/integration";

const Input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept") }),
  z.object({ action: z.literal("discard") }),
  z.object({ action: z.literal("move"), nodeId: z.uuid() }),
  z.object({ action: z.literal("create"), title: z.string().trim().min(1).max(60), parentId: z.uuid().nullable() }),
  z.object({ action: z.literal("edit"), content: z.string().trim().min(1).max(2000) }),
]);

export const PATCH = route<{ id: string }>(async (req, user, { id }) => {
  const kp = await ownedKeyPoint(user.id, id);
  await reviewKeyPoint(kp, await body(req, Input));
});
