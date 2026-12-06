"use client";

/**
 * 添加资料（F2.1 ~ F2.4、F2.16）：粘贴文本 / 网址 / 上传文件 / 写笔记 / 从已有资料添加；可同时选多个主题。
 */
import { useEffect, useState } from "react";
import { api } from "../api";

type Tab = "text" | "url" | "file" | "note" | "existing";
const TABS: { key: Tab; label: string }[] = [
  { key: "text", label: "粘贴文本" },
  { key: "url", label: "网页链接" },
  { key: "file", label: "上传文件" },
  { key: "note", label: "写笔记" },
  { key: "existing", label: "已有资料" },
];

export function AddSourceDialog({ topicId, onClose, onAdded }: { topicId: string; onClose: () => void; onAdded: () => void }) {
  const [tab, setTab] = useState<Tab>("text");
  const [topics, setTopics] = useState<{ id: string; name: string }[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set([topicId]));
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [existing, setExisting] = useState<{ id: string; title: string; kind: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<{ topics: { id: string; name: string }[] }>("/api/topics").then((r) => setTopics(r.topics));
  }, []);
  useEffect(() => {
    if (tab === "existing" && !existing) api<{ sources: { id: string; title: string; kind: string }[] }>("/api/sources").then((r) => setExisting(r.sources));
  }, [tab, existing]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const topicIds = [...selected];
      if (tab === "file") {
        if (!file) throw new Error("请选择文件");
        const form = new FormData();
        form.append("file", file);
        topicIds.forEach((t) => form.append("topicIds", t));
        await api("/api/sources", { method: "POST", body: form });
      } else if (tab === "url") {
        await api("/api/sources", { method: "POST", json: { kind: "url", url: url.trim(), topicIds } });
      } else if (tab === "text" || tab === "note") {
        await api("/api/sources", { method: "POST", json: { kind: tab, title, text, topicIds } });
      }
      onAdded();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function addExisting(id: string) {
    setError("");
    try {
      await api(`/api/sources/${id}/topics`, { method: "POST", json: { topicId } });
      onAdded();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form onSubmit={submit} className="card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6 shadow-xl">
        <div className="mb-4 flex items-center">
          <h2 className="text-lg font-semibold">添加资料</h2>
          <button type="button" className="btn-ghost ml-auto" onClick={onClose} aria-label="关闭">
            ✕
          </button>
        </div>
        <div className="mb-4 flex flex-wrap gap-1 border-b border-slate-200">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === t.key ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {(tab === "text" || tab === "note") && (
          <div className="space-y-3">
            <input className="input" placeholder={tab === "note" ? "笔记标题（选填）" : "资料标题（选填，不填就用开头的文字）"} value={title} onChange={(e) => setTitle(e.target.value)} />
            <textarea
              className="input"
              rows={10}
              required
              placeholder={tab === "note" ? "写下你的学习心得…" : "把文章内容粘贴到这里"}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
        )}
        {tab === "url" && (
          <div className="space-y-2">
            <input className="input" type="url" required placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
            <p className="text-xs text-slate-500">系统会自动抓取网页正文。需要登录才能看的网页（如部分公众号、付费专栏）抓不到，请把正文复制后用「粘贴文本」添加。</p>
          </div>
        )}
        {tab === "file" && (
          <div className="space-y-2">
            <input className="input" type="file" required accept=".pdf,.txt,.md,.markdown" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            <p className="text-xs text-slate-500">支持 PDF、TXT、Markdown，最大 20MB。扫描版 PDF（图片）暂不支持。</p>
          </div>
        )}
        {tab === "existing" && (
          <div className="space-y-2">
            <p className="text-xs text-slate-500">把你在其他主题里添加过的资料也用到这个主题。原文不重复保存，但会在这个主题里单独拆要点、归位。</p>
            {!existing ? (
              <p className="text-sm text-slate-500">加载中…</p>
            ) : !existing.length ? (
              <p className="text-sm text-slate-500">还没有任何资料。</p>
            ) : (
              <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded border border-slate-200">
                {existing.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{s.title}</span>
                    <button type="button" className="btn-outline px-2 py-1 text-xs" onClick={() => addExisting(s.id)}>
                      添加到本主题
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab !== "existing" && (
          <fieldset className="mt-4">
            <legend className="mb-1 text-sm font-medium">放到哪些主题（可多选）</legend>
            <div className="flex flex-wrap gap-2">
              {topics.map((t) => (
                <label key={t.id} className={`cursor-pointer rounded-full border px-3 py-1 text-sm ${selected.has(t.id) ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-300"}`}>
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={selected.has(t.id)}
                    onChange={() => setSelected((s) => (s.has(t.id) ? s.delete(t.id) : s.add(t.id), new Set(s)))}
                  />
                  {t.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        {tab !== "existing" && (
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={onClose}>
              取消
            </button>
            <button className="btn-primary" disabled={busy || !selected.size}>
              {busy ? "提交中…" : "添加"}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
