import { body, ownedTopic, route } from "@/lib/api";
import { deleteTopic, getTree, updateTopic } from "@/modules/topic";
import { aiMode } from "@/ai";
import { TopicInput } from "../route";

type P = { id: string };

export const GET = route<P>(async (_req, user, { id }) => {
  const topic = await ownedTopic(user.id, id);
  return { topic, ...(await getTree(id)), aiMode: aiMode() };
});

export const PATCH = route<P>(async (req, user, { id }) => {
  await ownedTopic(user.id, id);
  await updateTopic(id, await body(req, TopicInput.partial()));
});

export const DELETE = route<P>(async (_req, user, { id }) => {
  await ownedTopic(user.id, id);
  await deleteTopic(id);
});
