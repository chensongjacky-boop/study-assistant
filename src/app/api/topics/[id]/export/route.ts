import { ownedTopic, route } from "@/lib/api";
import { exportMarkdown } from "@/modules/export";

export const GET = route<{ id: string }>(async (_req, user, { id }) => {
  const topic = await ownedTopic(user.id, id);
  const md = await exportMarkdown(topic);
  return new Response(md, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(topic.name)}.md`,
    },
  });
});
