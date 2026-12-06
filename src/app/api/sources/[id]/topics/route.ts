import * as z from "zod/v4";
import { body, ownedSource, route } from "@/lib/api";
import { addSourceToTopic } from "@/modules/source";

const Input = z.object({ topicId: z.uuid() });

/** 把已有资料加到另一个主题（F2.16） */
export const POST = route<{ id: string }>(async (req, user, { id }) => {
  await ownedSource(user.id, id);
  const { topicId } = await body(req, Input);
  await addSourceToTopic(user.id, id, topicId);
});
