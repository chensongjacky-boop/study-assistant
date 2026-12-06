"use client";

/**
 * 待确认区（F2.11、F2.12）：AI 拆出的要点先放这里，用户接受 / 改位置 / 新建知识点 / 丢弃。
 */
import { useEffect, useState } from "react";
import { api } from "../api";
import { CONFIDENCE, flattenTree, pointOptions, sourceLink, type Confidence, type TreeNode } from "./types";

type Item = {
  id: string;
  content: string;
  confidence: Confidence;
  nodeId: string | null;
  nodeTitle: string | null;
  suggestedTitle: string | null;
  suggestedParentId: string | null;
  suggestedParentTitle: string | null;
  segmentIdxs: number[];
  sourceId: string;
  sourceTitle: string;
};

export function InboxPanel({
  topicId,
  nodes,
  version,
  processing,
  onChanged,
}: {
  topicId: string;
  nodes: TreeNode[];
  version: number;
  processing: number;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [creating, setCreating] = useState<{ id: string; title: string; parentId: string } | null>(null);

  useEffect(() => {
    let alive = true;
    api<{ items: Item[] }>(`/api/topics/${topicId}/inbox`).then((r) => alive && setItems(r.items));
    return () => {
      alive = false;
    };
  }, [topicId, version]);

  async function act(id: string, json: unknown) {
    setError("");
    setBusy((b) => new Set(b).add(id));
    try {
      await api(`/api/key-points/${id}`, { method: "PATCH", json });
      setItems((list) => list?.filter((i) => i.id !== id) ?? null);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy((b) => (b.delete(id), new Set(b)));
    }
  }

  if (!items) return <p className="p-6 text-slate-500">加载中…</p>;
  const options = pointOptions(nodes);
  const chapters = flattenTree(nodes).filter((n) => n.kind === "chapter");
  const highCount = items.filter((i) => i.confidence === "high" && i.nodeId).length;
  const groups = new Map<string, Item[]>();
  for (const i of items) groups.set(i.sourceId, [...(groups.get(i.sourceId) ?? []), i]);

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">待确认的要点（{items.length}）</h2>
        {highCount > 0 && (
          <button
            className="btn-outline ml-auto"
            onClick={async () => {
              await api(`/api/topics/${topicId}/inbox`, { method: "POST" });
              onChanged();
            }}
          >
            ✓ 一键接受所有"把握高"的要点（{highCount}）
          </button>
        )}
      </div>
      {processing > 0 && <p className="rounded bg-sky-50 px-3 py-2 text-sm text-sky-700">⏳ 还有 {processing} 份资料正在处理，完成后要点会自动出现在这里。</p>}
      {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      {!items.length && !processing && <p className="text-sm text-slate-500">没有待确认的要点。添加新资料后，AI 拆出的要点会先放在这里等你确认。</p>}

      {[...groups.values()].map((list) => (
        <section key={list[0].sourceId} className="space-y-2">
          <h3 className="text-sm font-medium text-slate-500">📄 {list[0].sourceTitle}</h3>
          {list.map((i) => (
            <div key={i.id} className={`card p-4 ${busy.has(i.id) ? "opacity-50" : ""}`}>
              <p className="text-sm leading-relaxed">{i.content}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className={`badge ${CONFIDENCE[i.confidence].cls}`}>{CONFIDENCE[i.confidence].text}</span>
                {i.nodeId ? (
                  <span className="text-slate-600">
                    → 放到 <b>{i.nodeTitle}</b>
                  </span>
                ) : (
                  <span className="text-slate-600">
                    → 大纲里没有合适位置，建议新建知识点 <b>{i.suggestedTitle}</b>
                    {i.suggestedParentTitle && <>（放在「{i.suggestedParentTitle}」下）</>}
                  </span>
                )}
                <a href={sourceLink(i.sourceId, i.segmentIdxs)} target="_blank" className="text-indigo-600 hover:underline">
                  查看原文（第 {i.segmentIdxs.join("、")} 段）
                </a>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button className="btn-primary" disabled={busy.has(i.id)} onClick={() => act(i.id, { action: "accept" })}>
                  {i.nodeId ? "接受" : "接受并新建"}
                </button>
                <select
                  className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
                  value=""
                  disabled={busy.has(i.id)}
                  onChange={(e) => e.target.value && act(i.id, { action: "move", nodeId: e.target.value })}
                >
                  <option value="">改放到…</option>
                  {options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <button
                  className="btn-outline"
                  disabled={busy.has(i.id)}
                  onClick={() =>
                    setCreating({ id: i.id, title: i.suggestedTitle ?? "", parentId: i.suggestedParentId ?? chapters[0]?.id ?? "" })
                  }
                >
                  新建知识点…
                </button>
                <button className="btn-danger ml-auto" disabled={busy.has(i.id)} onClick={() => act(i.id, { action: "discard" })}>
                  丢弃
                </button>
              </div>
              {creating?.id === i.id && (
                <form
                  className="mt-3 flex flex-wrap items-center gap-2 rounded bg-slate-50 p-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!creating.title.trim()) return;
                    act(i.id, { action: "create", title: creating.title, parentId: creating.parentId || null });
                    setCreating(null);
                  }}
                >
                  <input
                    className="input max-w-xs py-1.5"
                    placeholder="新知识点名称"
                    value={creating.title}
                    onChange={(e) => setCreating({ ...creating, title: e.target.value })}
                    autoFocus
                  />
                  <span className="text-sm text-slate-500">放在</span>
                  <select className="input max-w-xs py-1.5" value={creating.parentId} onChange={(e) => setCreating({ ...creating, parentId: e.target.value })}>
                    <option value="">（不放进章节）</option>
                    {chapters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {"　".repeat(c.depth)}
                        {c.title}
                      </option>
                    ))}
                  </select>
                  <button className="btn-primary">创建并放入</button>
                  <button type="button" className="btn-ghost" onClick={() => setCreating(null)}>
                    取消
                  </button>
                </form>
              )}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
