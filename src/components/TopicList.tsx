"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, timeAgo } from "./api";

type Topic = {
  id: string;
  name: string;
  goal: string;
  updatedAt: string;
  total: number;
  mastered: number;
  pending: number;
};

export function TopicList() {
  const [topics, setTopics] = useState<Topic[] | null>(null);
  useEffect(() => {
    api<{ topics: Topic[] }>("/api/topics").then((d) => setTopics(d.topics));
  }, []);

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">我的学习主题</h1>
        <Link href="/topics/new" className="btn-primary">
          ＋ 新建主题
        </Link>
      </div>
      {topics === null ? (
        <p className="text-slate-500">加载中…</p>
      ) : topics.length === 0 ? (
        <div className="card p-10 text-center text-slate-500">
          <p className="mb-4">还没有学习主题。先定一个想学的东西吧！</p>
          <Link href="/topics/new" className="btn-primary">
            新建第一个主题
          </Link>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {topics.map((t) => {
            const pct = t.total ? Math.round((t.mastered / t.total) * 100) : 0;
            return (
              <li key={t.id}>
                <Link href={`/topics/${t.id}`} className="card block p-5 transition hover:border-indigo-300 hover:shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-semibold">{t.name}</h2>
                    {t.pending > 0 && <span className="badge shrink-0 bg-amber-100 text-amber-800">待确认 {t.pending}</span>}
                  </div>
                  {t.goal && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{t.goal}</p>}
                  <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-2 flex justify-between text-xs text-slate-500">
                    <span>
                      已掌握 {t.mastered} / {t.total} 个知识点（{pct}%）
                    </span>
                    <span>{timeAgo(t.updatedAt)}学过</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
