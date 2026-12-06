"use client";

/**
 * 大纲视图（F3.1）+ 编辑结构（F3.2）：拖拽调整顺序和层级；新建、重命名、删除、合并。
 * 拖到一行的上部 = 放在它前面；下部 = 放在它后面；拖到章节中间 = 放进这个章节。
 */
import { useState } from "react";
import { api } from "../api";
import { flattenTree, STATUS_DOT, STATUS_TEXT, type TreeNode } from "./types";

type DropPos = "before" | "after" | "inside";

export function OutlineTree({
  topicId,
  nodes,
  selectedId,
  onSelect,
  onChanged,
}: {
  topicId: string;
  nodes: TreeNode[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onChanged: () => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ id: string; pos: DropPos } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [merging, setMerging] = useState<string | null>(null);
  const [error, setError] = useState("");

  const flat = flattenTree(nodes);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const isHidden = (n: TreeNode) => {
    for (let p = n.parentId; p; p = byId.get(p)?.parentId ?? null) if (collapsed.has(p)) return true;
    return false;
  };
  const isDescendant = (id: string, ancestor: string) => {
    for (let p = byId.get(id)?.parentId; p; p = byId.get(p)?.parentId) if (p === ancestor) return true;
    return false;
  };

  async function run(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function onDragOver(e: React.DragEvent, n: TreeNode) {
    if (!dragId || dragId === n.id || isDescendant(n.id, dragId)) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - rect.top) / rect.height;
    const pos: DropPos = n.kind === "chapter" && y > 0.3 && y < 0.7 ? "inside" : y < 0.5 ? "before" : "after";
    if (drop?.id !== n.id || drop.pos !== pos) setDrop({ id: n.id, pos });
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    if (!dragId || !drop) return;
    const target = byId.get(drop.id)!;
    let parentId: string | null;
    let index: number;
    if (drop.pos === "inside") {
      parentId = target.id;
      index = nodes.filter((n) => n.parentId === target.id && n.id !== dragId).length;
    } else {
      parentId = target.parentId;
      const sibs = flat.filter((n) => n.parentId === parentId && n.id !== dragId);
      index = sibs.findIndex((n) => n.id === target.id) + (drop.pos === "after" ? 1 : 0);
    }
    const id = dragId;
    setDragId(null);
    setDrop(null);
    if (parentId) setCollapsed((c) => (c.delete(parentId!), new Set(c)));
    run(() => api(`/api/nodes/${id}/move`, { method: "POST", json: { parentId, index } }));
  }

  async function addNode(parentId: string | null, kind: "chapter" | "point") {
    const title = window.prompt(kind === "chapter" ? "新章节名称" : "新知识点名称");
    if (!title?.trim()) return;
    run(async () => {
      const { node } = await api<{ node: { id: string } }>(`/api/topics/${topicId}/nodes`, {
        method: "POST",
        json: { parentId, kind, title },
      });
      if (kind === "point") onSelect(node.id);
    });
  }

  return (
    <div className="text-sm">
      {error && <p className="mb-2 rounded bg-red-50 px-2 py-1 text-xs text-red-600">{error}</p>}
      <ul onDragLeave={(e) => e.currentTarget === e.target && setDrop(null)}>
        {flat.map((n) => {
          if (isHidden(n)) return null;
          const hasChildren = nodes.some((c) => c.parentId === n.id);
          const dropCls =
            drop?.id === n.id
              ? drop.pos === "before"
                ? "border-t-2 border-t-indigo-500"
                : drop.pos === "after"
                  ? "border-b-2 border-b-indigo-500"
                  : "bg-indigo-100"
              : "";
          return (
            <li key={n.id}>
              <div
                draggable={editing !== n.id}
                onDragStart={(e) => {
                  setDragId(n.id);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragEnd={() => (setDragId(null), setDrop(null))}
                onDragOver={(e) => onDragOver(e, n)}
                onDrop={onDrop}
                className={`group flex items-center gap-1 rounded border-y-2 border-transparent py-1 pr-1 ${dropCls} ${
                  selectedId === n.id ? "bg-indigo-50 text-indigo-800" : "hover:bg-slate-100"
                } ${dragId === n.id ? "opacity-40" : ""}`}
                style={{ paddingLeft: 4 + n.depth * 16 }}
              >
                {n.kind === "chapter" ? (
                  <button
                    className="w-4 shrink-0 text-slate-400"
                    onClick={() => setCollapsed((c) => (c.has(n.id) ? c.delete(n.id) : c.add(n.id), new Set(c)))}
                    aria-label={collapsed.has(n.id) ? "展开" : "收起"}
                  >
                    {hasChildren ? (collapsed.has(n.id) ? "▸" : "▾") : ""}
                  </button>
                ) : (
                  <span className={`mx-1 h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[n.status]}`} title={STATUS_TEXT[n.status]} />
                )}
                {editing === n.id ? (
                  <input
                    autoFocus
                    defaultValue={n.title}
                    className="input py-0.5"
                    onBlur={(e) => {
                      setEditing(null);
                      const title = e.target.value.trim();
                      if (title && title !== n.title) run(() => api(`/api/nodes/${n.id}`, { method: "PATCH", json: { title } }));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") setEditing(null);
                    }}
                  />
                ) : (
                  <button
                    className={`min-w-0 flex-1 truncate text-left ${n.kind === "chapter" ? "font-semibold" : ""}`}
                    onClick={() => onSelect(n.id)}
                    onDoubleClick={() => setEditing(n.id)}
                    title={n.title}
                  >
                    {n.title}
                  </button>
                )}
                {n.kind === "point" && n.kpCount > 0 && (
                  <span className="badge shrink-0 bg-slate-100 text-slate-500" title="已收录的要点数">
                    {n.kpCount}
                  </span>
                )}
                <span className="hidden shrink-0 gap-0.5 group-hover:flex">
                  {n.kind === "chapter" && (
                    <button className="rounded px-1 text-slate-500 hover:bg-white" title="在这个章节下新增知识点" onClick={() => addNode(n.id, "point")}>
                      ＋
                    </button>
                  )}
                  <button className="rounded px-1 text-slate-500 hover:bg-white" title="重命名" onClick={() => setEditing(n.id)}>
                    ✎
                  </button>
                  <button className="rounded px-1 text-slate-500 hover:bg-white" title="合并到…" onClick={() => setMerging(merging === n.id ? null : n.id)}>
                    ⇢
                  </button>
                  <button
                    className="rounded px-1 text-red-500 hover:bg-white"
                    title="删除"
                    onClick={() => {
                      const msg =
                        n.kind === "chapter"
                          ? `删除章节「${n.title}」及其下所有内容？已收录的要点会回到"待确认"区。`
                          : `删除知识点「${n.title}」？已收录的要点会回到"待确认"区。`;
                      if (window.confirm(msg)) run(() => api(`/api/nodes/${n.id}`, { method: "DELETE" }));
                    }}
                  >
                    ✕
                  </button>
                </span>
              </div>
              {merging === n.id && (
                <div className="my-1 flex items-center gap-1 rounded bg-slate-100 p-2 text-xs" style={{ marginLeft: 4 + n.depth * 16 }}>
                  <span className="shrink-0">合并到</span>
                  <select
                    className="input py-1 text-xs"
                    defaultValue=""
                    onChange={(e) => {
                      const into = e.target.value;
                      if (!into) return;
                      const t = byId.get(into)!;
                      if (window.confirm(`把「${n.title}」合并到「${t.title}」？「${n.title}」的内容会全部移过去，然后删除它。`)) {
                        setMerging(null);
                        run(() => api(`/api/nodes/${n.id}/merge`, { method: "POST", json: { intoId: into } }));
                      }
                    }}
                  >
                    <option value="">选择{n.kind === "chapter" ? "章节" : "知识点"}…</option>
                    {flat
                      .filter((x) => x.kind === n.kind && x.id !== n.id && !isDescendant(x.id, n.id))
                      .map((x) => (
                        <option key={x.id} value={x.id}>
                          {"　".repeat(x.depth)}
                          {x.title}
                        </option>
                      ))}
                  </select>
                  <button className="btn-ghost px-1 py-0.5 text-xs" onClick={() => setMerging(null)}>
                    取消
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <button className="btn-ghost mt-2 w-full justify-start text-slate-500" onClick={() => addNode(null, "chapter")}>
        ＋ 新增章节
      </button>
      <p className="mt-3 text-xs leading-relaxed text-slate-400">提示：拖动可以调整顺序和层级；双击名称可以重命名。</p>
    </div>
  );
}
