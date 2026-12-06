import * as z from "zod/v4";
import { HttpError, route } from "@/lib/api";
import { parseFile, ParseError, MAX_FILE_BYTES } from "@/lib/parse-file";
import { createSource, listUserSources, type NewSource } from "@/modules/source";

const TopicIds = z.array(z.uuid()).min(1, { message: "请至少选择一个主题" }).max(20);
const Json = z.discriminatedUnion("kind", [
  z.object({ kind: z.enum(["text", "note"]), title: z.string().max(200).default(""), text: z.string().min(1, { message: "内容不能为空" }).max(500_000), topicIds: TopicIds }),
  z.object({ kind: z.literal("url"), url: z.url({ message: "网址格式不正确" }).max(2000), topicIds: TopicIds }),
]);

export const GET = route(async (_req, user) => ({ sources: await listUserSources(user.id) }));

/** 添加资料：JSON（文本 / 笔记 / 网址）或 multipart 表单（上传文件） */
export const POST = route(async (req, user) => {
  let input: NewSource;
  let topicIds: string[];
  if (req.headers.get("content-type")?.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError(400, "请选择文件");
    if (file.size > MAX_FILE_BYTES) throw new HttpError(400, "文件太大（超过 20MB）");
    topicIds = TopicIds.parse(form.getAll("topicIds"));
    try {
      const parsed = await parseFile(file.name, new Uint8Array(await file.arrayBuffer()));
      input = { kind: "file", fileName: file.name, ...parsed };
    } catch (e) {
      if (e instanceof ParseError) throw new HttpError(400, e.message);
      throw e;
    }
  } else {
    const data = Json.parse(await req.json().catch(() => ({})));
    topicIds = data.topicIds;
    input = data.kind === "url" ? { kind: "url", url: data.url } : { kind: data.kind, title: data.title, text: data.text };
  }
  const source = await createSource(user.id, input, topicIds);
  return { source: { id: source.id } };
});
