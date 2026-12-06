import { ownedTopic, route } from "@/lib/api";
import { listTopicSources } from "@/modules/source";

export const GET = route<{ id: string }>(async (_req, user, { id }) => {
  await ownedTopic(user.id, id);
  return { sources: await listTopicSources(id) };
});
