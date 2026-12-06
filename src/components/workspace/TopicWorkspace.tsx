"use client";

/**
 * 主题工作台：左边大纲，右边「知识点 / 待确认 / 资料」三个页签。
 * 后台还在处理资料时，每 3 秒自动刷新一次（《系统架构》5.3）。
 */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../api";
import { AddSourceDialog } from "./AddSourceDialog";
import { InboxPanel } from "./InboxPanel";
import { NodePanel } from "./NodePanel";
import { OutlineTree } from "./OutlineTree";
import { SourcesPanel } from "./SourcesPanel";
import type { TopicData } from "./types";

type Tab = "node" | "inbox" | "sources";
type SearchResult = {
  nodes: { id: string; title: string; kind: string }[];
  keyPoints: { id: string; content: string; nodeId: string | null; nodeTitle: string | null; status: string }[];
};

export function TopicWorkspace({ topicId }: { topicId: string }) {
  const [data, setData] = useState<TopicData | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("node");
  const [version, setVersion] = useState(0);
  const [showAdd, setShowAdd] = useState(false);
  const lastAction = useRef(Date.now());

  const refresh = useCallback(async () => {
    try {
      const d = await api<TopicData>(`/api/topics/${topicId}`);
      setData(d);
      setVersion((v) => v + 1);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [topicId]);

  const changed = useCallback(() => {
    lastAction.current = Date.now();
    refresh();
  }, [refresh]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // 默认选中第一个知识点
  useEffect(() => {
    if (data && !selected) setSelected(data.nodes.find((n) => n.kind === "point")?.id ?? data.nodes[0]?.id ?? null);
    if (data && selected && !data.nodes.some((n) => n.id === selected)) setSelected(null);
  }, [data, selected]);

  // 有资料在处理，或者刚操作过（卡片在后台更新），就定时刷新
  useEffect(() => {
    const t = setInterval(() => {
      if (document.hidden) return;
      if ((data?.stats.processing ?? 0) > 0 || Date.now() - lastAction.current < 20_000) refresh();
    }, 3000);
    return () => clearInterval(t);
  }, [data?.stats.processing, refresh]);

  if (error) return <p className="p-8 text-red-600">{error}</p>;
  if (!data) return <p className="p-8 text-slate-500">加载中…</p>;

  const points = data.nodes.filter((n) => n.kind === "point");
  const mastered = points.filter((n) => n.status === "mastered").length;
  const pct = points.length ? Math.round((mastered / points.length) * 100) : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-4">
      {data.aiMode === "mock" && (
        <p className="mb-3 rounded bg-amber-50 px-3 py-2 text-sm text-amber-800">
          ⚠️ 当前是<b>演示模式</b>：没有调用真正的 AI，大纲、摘要、要点都是用简单规则模拟的。配置 Claude API 密钥后即可使用真正的 AI。
        </p>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link href="/" className="text-sm text-slate-500 hover:text-slate-700">
          ← 全部主题
        </Link>
        <h1 className="text-xl font-semibold">{data.topic.name}</h1>
        <span className="text-sm text-slate-500">
          已掌握 {mastered}/{points.length}（{pct}%）
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <SearchBox
            topicId={topicId}
            onPick={(nodeId) => {
              if (nodeId) {
                setSelected(nodeId);
                setTab("node");
              } else setTab("inbox");
            }}
          />
          <a className="btn-outline" href={`/api/topics/${topicId}/export`}>
            导出 Markdown
          </a>
          <button className="btn-primary" onClick={() => setShowAdd(true)}>
            ＋ 添加资料
          </button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-[300px_1fr]">
        <aside className="card h-fit p-3 md:sticky md:top-18">
          <h2 className="mb-2 px-1 text-sm font-medium text-slate-500">学习大纲</h2>
          <OutlineTree
            topicId={topicId}
            nodes={data.nodes}
            selectedId={tab === "node" ? selected : null}
            onSelect={(id) => {
              setSelected(id);
              setTab("node");
            }}
            onChanged={changed}
          />
        </aside>

        <section className="card min-h-[60vh]">
          <nav className="flex border-b border-slate-200 px-2">
            {(
              [
                ["node", "知识点"],
                ["inbox", `待确认${data.stats.pending ? ` (${data.stats.pending})` : ""}`],
                ["sources", `资料${data.stats.processing ? " ⏳" : ""}`],
              ] as [Tab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                className={`-mb-px border-b-2 px-4 py-3 text-sm ${tab === k ? "border-indigo-600 font-medium text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-700"}`}
                onClick={() => setTab(k)}
              >
                {label}
              </button>
            ))}
          </nav>
          {tab === "node" &&
            (selected ? (
              <NodePanel nodeId={selected} nodes={data.nodes} version={version} onChanged={changed} onSelect={setSelected} />
            ) : (
              <p className="p-6 text-slate-500">在左边大纲里选一个知识点开始学习。</p>
            ))}
          {tab === "inbox" && <InboxPanel topicId={topicId} nodes={data.nodes} version={version} processing={data.stats.processing} onChanged={changed} />}
          {tab === "sources" && <SourcesPanel topicId={topicId} version={version} onChanged={changed} onAdd={() => setShowAdd(true)} />}
        </section>
      </div>

      {showAdd && (
        <AddSourceDialog
          topicId={topicId}
          onClose={() => setShowAdd(false)}
          onAdded={() => {
            setShowAdd(false);
            setTab("sources");
            changed();
          }}
        />
      )}
    </div>
  );
}

function SearchBox({ topicId, onPick }: { topicId: string; onPick: (nodeId: string | null) => void }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<SearchResult | null>(null);

  useEffect(() => {
    if (!q.trim()) return setRes(null);
    const t = setTimeout(() => {
      api<SearchResult>(`/api/topics/${topicId}/search?q=${encodeURIComponent(q.trim())}`).then(setRes);
    }, 300);
    return () => clearTimeout(t);
  }, [q, topicId]);

  const pick = (nodeId: string | null) => {
    onPick(nodeId);
    setQ("");
    setRes(null);
  };

  return (
    <div className="relative">
      <input className="input w-56 py-1.5" placeholder="🔍 在主题内搜索" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setQ("")} />
      {res && (
        <div className="absolute right-0 z-30 mt-1 max-h-96 w-96 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 text-sm shadow-lg">
          {!res.nodes.length && !res.keyPoints.length && <p className="p-2 text-slate-500">没有找到"{q}"</p>}
          {res.nodes.length > 0 && <p className="px-2 pt-1 text-xs text-slate-400">知识点 / 章节</p>}
          {res.nodes.map((n) => (
            <button key={n.id} className="block w-full rounded px-2 py-1.5 text-left hover:bg-slate-100" onClick={() => pick(n.id)}>
              {n.kind === "chapter" ? "📁 " : "• "}
              {n.title}
            </button>
          ))}
          {res.keyPoints.length > 0 && <p className="px-2 pt-2 text-xs text-slate-400">要点</p>}
          {res.keyPoints.map((k) => (
            <button key={k.id} className="block w-full rounded px-2 py-1.5 text-left hover:bg-slate-100" onClick={() => pick(k.status === "accepted" ? k.nodeId : null)}>
              <span className="line-clamp-2">{k.content}</span>
              <span className="text-xs text-slate-400">{k.status === "pending" ? "待确认" : `在「${k.nodeTitle}」`}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
