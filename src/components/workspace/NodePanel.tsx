"use client";

/**
 * 知识点卡片（F3.3）+ 学习状态（F1.4）+ 已收录的要点与来源（F2.15）。
 */
import { useEffect, useState } from "react";
import { api } from "../api";
import { CONFIDENCE, pointOptions, sourceLink, STATUS_TEXT, type Confidence, type NodeStatus, type TreeNode } from "./types";

type CardField = "definition" | "explanation" | "example" | "pitfalls";
type Detail = {
  node: {
    id: string;
    kind: "chapter" | "point";
    title: string;
    status: NodeStatus;
    parentTitle: string | null;
    card: Record<CardField, string>;
    cardEdited: Partial<Record<CardField, boolean>>;
  };
  keyPoints: {
    id: string;
    content: string;
    confidence: Confidence;
    segmentIdxs: number[];
    sourceId: string;
    sourceTitle: string;
  }[];
};

const FIELDS: { key: CardField; label: string }[] = [
  { key: "definition", label: "一句话定义" },
  { key: "explanation", label: "详细解释" },
  { key: "example", label: "例子" },
  { key: "pitfalls", label: "易错点" },
];

export function NodePanel({
  nodeId,
  nodes,
  version,
  onChanged,
  onSelect,
}: {
  nodeId: string;
  nodes: TreeNode[];
  version: number;
  onChanged: () => void;
  onSelect: (id: string) => void;
}) {
  const [d, setD] = useState<Detail | null>(null);
  const [editing, setEditing] = useState<CardField | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    api<Detail>(`/api/nodes/${nodeId}`)
      .then((r) => alive && setD(r))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [nodeId, version]);

  useEffect(() => setEditing(null), [nodeId]);

  async function run(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (!d) return <p className="p-6 text-slate-500">{error || "加载中…"}</p>;
  const { node, keyPoints } = d;

  if (node.kind === "chapter") {
    const children = nodes.filter((n) => n.parentId === node.id);
    return (
      <div className="p-6">
        <p className="text-xs text-slate-400">章节</p>
        <h2 className="text-xl font-semibold">{node.title}</h2>
        <ul className="mt-4 space-y-2">
          {children.map((c) => (
            <li key={c.id}>
              <button className="card flex w-full items-center justify-between p-3 text-left hover:border-indigo-300" onClick={() => onSelect(c.id)}>
                <span>{c.title}</span>
                <span className="text-xs text-slate-500">
                  {c.kind === "point" ? `${STATUS_TEXT[c.status]} · ${c.kpCount} 条要点` : "章节"}
                </span>
              </button>
            </li>
          ))}
          {!children.length && <p className="text-sm text-slate-500">这个章节还是空的。</p>}
        </ul>
      </div>
    );
  }

  const options = pointOptions(nodes).filter((o) => o.id !== node.id);
  const cardEmpty = FIELDS.every((f) => !node.card[f.key]);

  return (
    <div className="space-y-6 p-6">
      <div>
        {node.parentTitle && <p className="text-xs text-slate-400">{node.parentTitle}</p>}
        <h2 className="text-xl font-semibold">{node.title}</h2>
        <div className="mt-3 inline-flex rounded-md border border-slate-200 bg-white p-0.5">
          {(Object.keys(STATUS_TEXT) as NodeStatus[]).map((s) => (
            <button
              key={s}
              className={`rounded px-3 py-1 text-sm ${node.status === s ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}
              onClick={() => run(() => api(`/api/nodes/${node.id}`, { method: "PATCH", json: { status: s } }))}
            >
              {STATUS_TEXT[s]}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

      <section className="card divide-y divide-slate-100">
        {cardEmpty && editing === null && (
          <p className="px-4 py-3 text-sm text-slate-500">
            {keyPoints.length ? "系统正在根据要点整理卡片，稍等几秒…" : "收录要点后，系统会自动整理这张卡片。你也可以直接点「编辑」自己写。"}
          </p>
        )}
        {FIELDS.map((f) => (
          <div key={f.key} className="px-4 py-3">
            <div className="mb-1 flex items-center gap-2">
              <h3 className="text-sm font-medium text-slate-500">{f.label}</h3>
              {node.card[f.key] && (
                <span className={`badge ${node.cardEdited[f.key] ? "bg-sky-100 text-sky-700" : "bg-violet-100 text-violet-700"}`}>
                  {node.cardEdited[f.key] ? "手动修改" : "系统生成"}
                </span>
              )}
              {editing !== f.key && (
                <button
                  className="ml-auto text-xs text-indigo-600 hover:underline"
                  onClick={() => {
                    setEditing(f.key);
                    setDraft(node.card[f.key]);
                  }}
                >
                  编辑
                </button>
              )}
            </div>
            {editing === f.key ? (
              <div className="space-y-2">
                <textarea className="input" rows={f.key === "explanation" ? 6 : 3} value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
                <div className="flex gap-2">
                  <button
                    className="btn-primary"
                    onClick={() => {
                      setEditing(null);
                      run(() => api(`/api/nodes/${node.id}`, { method: "PATCH", json: { card: { [f.key]: draft } } }));
                    }}
                  >
                    保存
                  </button>
                  <button className="btn-ghost" onClick={() => setEditing(null)}>
                    取消
                  </button>
                </div>
                <p className="text-xs text-slate-400">手动修改过的内容，以后系统不会覆盖。</p>
              </div>
            ) : (
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{node.card[f.key] || <span className="text-slate-300">—</span>}</p>
            )}
          </div>
        ))}
      </section>

      <section>
        <h3 className="mb-2 font-medium">已收录的要点（{keyPoints.length}）</h3>
        {!keyPoints.length && <p className="text-sm text-slate-500">还没有要点。添加资料后，相关要点会出现在"待确认"里，确认后就会放到这里。</p>}
        <ul className="space-y-2">
          {keyPoints.map((k) => (
            <li key={k.id} className="card p-3 text-sm">
              <p className="leading-relaxed">{k.content}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <a href={sourceLink(k.sourceId, k.segmentIdxs)} target="_blank" className="truncate text-indigo-600 hover:underline" title="查看原文出处">
                  📄 {k.sourceTitle} · 第 {k.segmentIdxs.join("、")} 段
                </a>
                <span className={`badge ${CONFIDENCE[k.confidence].cls}`}>{CONFIDENCE[k.confidence].text}</span>
                <span className="ml-auto flex items-center gap-1">
                  <select
                    className="rounded border border-slate-200 bg-white px-1 py-0.5"
                    value=""
                    onChange={(e) =>
                      e.target.value && run(() => api(`/api/key-points/${k.id}`, { method: "PATCH", json: { action: "move", nodeId: e.target.value } }))
                    }
                  >
                    <option value="">移到…</option>
                    {options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <button
                    className="rounded px-1.5 py-0.5 text-red-500 hover:bg-red-50"
                    onClick={() => run(() => api(`/api/key-points/${k.id}`, { method: "PATCH", json: { action: "discard" } }))}
                  >
                    移除
                  </button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
