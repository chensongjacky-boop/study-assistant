import { ownedTopic, route } from "@/lib/api";
import { acceptAllHigh, listInbox } from "@/modules/integration";

type P = { id: string };

export const GET = route<P>(async (_req, user, { id }) => {
  await ownedTopic(user.id, id);
  return { items: await listInbox(id) };
});

/** 一键接受所有高把握度要点 */
export const POST = route<P>(async (_req, user, { id }) => {
  await ownedTopic(user.id, id);
  return { accepted: await acceptAllHigh(id) };
});
