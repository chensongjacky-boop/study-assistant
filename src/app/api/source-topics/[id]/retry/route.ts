import { route } from "@/lib/api";
import { retrySourceTopic } from "@/modules/source";

export const POST = route<{ id: string }>(async (_req, user, { id }) => retrySourceTopic(user.id, id));
