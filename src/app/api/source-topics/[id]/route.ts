import { route } from "@/lib/api";
import { removeSourceFromTopic } from "@/modules/source";

/** 从主题里移除资料（资料本身和其他主题不受影响） */
export const DELETE = route<{ id: string }>(async (_req, user, { id }) => removeSourceFromTopic(user.id, id));
