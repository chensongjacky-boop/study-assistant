"use client";

/**
 * 主题下的资料列表：处理状态、摘要、重试、移出、添加到其他主题（F2.8、F2.16）。
 */
import { useEffect, useState } from "react";
import { api, timeAgo } from "../api";

type Row = {
  sourceTopicId: string;
  status: "pending" | "processing" | "review" | "done" | "failed";
  error: string | null;
  sourceId: string;
  kind: "text" | "url" | "file" | "note";
  title: string;
  origin: string | null;
  summary: string | null;
  createdAt: string;
  pending: number;
  accepted: number;
};

const KIND_ICON = { text: "📝", url: "🌐", file: "📎", note: "✏️" };
const STATUS: Record<Row["status"], { text: string; cls: string }> = {
  pending: { text: "排队中", cls: "bg-slate-100 text-slate-600" },
  processing: { text: "处理中", cls: "bg-sky-100 text-sky-700" },
  review: { text: "待确认", cls: "bg-amber-100 text-amber-800" },
  done: { text: "已完成", cls: "bg-emerald-100 text-emerald-800" },
  failed: { text: "处理失败", cls: "bg-red-100 text-red-700" },
};

export function SourcesPanel({
  topicId,
  version,
  onChanged,
  onAdd,
}: {
  topicId: string;
  version: number;
  onChanged: () => void;
  onAdd: () => void;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [topics, setTopics] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let alive = true;
    api<{ sources: Row[] }>(`/api/topics/${topicId}/sources`).then((r) => alive && setRows(r.sources));
    return () => {
      alive = false;
    };
  }, [topicId, version]);

  useEffect(() => {
    api<{ topics: { id: string; name: string }[] }>("/api/topics").then((r) => setTopics(r.topics.filter((t) => t.id !== topicId)));
  }, [topicId]);

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setError("");
    setMsg("");
    try {
      await fn();
      if (ok) setMsg(ok);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!rows) return <p className="p-6 text-slate-500">加载中…</p>;

  return (
    <div className="space-y-4 p-6">
      <div className="flex items-center gap-3">
        <h2 className="text-lg font-semibold">资料（{rows.length}）</h2>
        <button className="btn-primary ml-auto" onClick={onAdd}>
          ＋ 添加资料
        </button>
      </div>
      {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      {msg && <p className="rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{msg}</p>}
      {!rows.length && <p className="text-sm text-slate-500">还没有资料。可以粘贴文字、贴网址、上传 PDF，或者写自己的笔记。</p>}
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.sourceTopicId} className="card p-4">
            <div className="flex items-start gap-2">
              <span>{KIND_ICON[r.kind]}</span>
              <div className="min-w-0 flex-1">
                <a href={`/sources/${r.sourceId}`} target="_blank" className="font-medium hover:text-indigo-600 hover:underline">
                  {r.title}
                </a>
                {r.origin && r.kind === "url" && <p className="truncate text-xs text-slate-400">{r.origin}</p>}
              </div>
              <span className={`badge shrink-0 ${STATUS[r.status].cls}`}>
                {STATUS[r.status].text}
                {r.status === "review" && ` ${r.pending}`}
              </span>
            </div>
            {r.status === "failed" && r.error && <p className="mt-2 text-sm text-red-600">原因：{r.error}</p>}
            {r.summary && <p className="mt-2 text-sm leading-relaxed text-slate-600">{r.summary}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>{timeAgo(r.createdAt)}添加</span>
              <span>· 已收录 {r.accepted} 条要点</span>
              <span className="ml-auto flex flex-wrap items-center gap-1">
                {r.status === "failed" && (
                  <button className="btn-outline px-2 py-1 text-xs" onClick={() => run(() => api(`/api/source-topics/${r.sourceTopicId}/retry`, { method: "POST" }))}>
                    重试
                  </button>
                )}
                {topics.length > 0 && (
                  <select
                    className="rounded border border-slate-200 bg-white px-1 py-1"
                    value=""
                    onChange={(e) => {
                      const t = topics.find((x) => x.id === e.target.value);
                      if (t)
                        run(
                          () => api(`/api/sources/${r.sourceId}/topics`, { method: "POST", json: { topicId: t.id } }),
                          `已添加到「${t.name}」，系统会在那个主题里单独拆要点。`,
                        );
                    }}
                  >
                    <option value="">添加到其他主题…</option>
                    {topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  className="rounded px-2 py-1 text-red-500 hover:bg-red-50"
                  onClick={() => {
                    if (window.confirm(`把「${r.title}」从这个主题移除？它在这个主题里的要点会一起删除（其他主题不受影响）。`))
                      run(() => api(`/api/source-topics/${r.sourceTopicId}`, { method: "DELETE" }));
                  }}
                >
                  移出主题
                </button>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
