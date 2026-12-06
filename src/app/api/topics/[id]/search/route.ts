import { ownedTopic, route } from "@/lib/api";
import { searchTopic } from "@/modules/export";

export const GET = route<{ id: string }>(async (req, user, { id }) => {
  await ownedTopic(user.id, id);
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (!q) return { nodes: [], keyPoints: [] };
  return searchTopic(id, q.slice(0, 100));
});
