import { ownedSource, route } from "@/lib/api";
import { getSourceDetail } from "@/modules/source";

export const GET = route<{ id: string }>(async (_req, user, { id }) => getSourceDetail(await ownedSource(user.id, id)));
