import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { Header } from "@/components/Header";
import { HttpError, ownedSource } from "@/lib/api";
import { getSourceDetail, SOURCE_KIND_TEXT } from "@/modules/source";
import { HighlightScroller } from "@/components/HighlightScroller";

export const dynamic = "force-dynamic";

/** 原文查看页：来源追溯（F2.15）。?hl=3,4 高亮第 3、4 段 */
export default async function SourcePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ hl?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const { id } = await params;
  const { hl } = await searchParams;
  const source = await ownedSource(user.id, id).catch((e) => {
    if (e instanceof HttpError) notFound();
    throw e;
  });
  const { segments, topics } = await getSourceDetail(source);
  const highlight = new Set((hl ?? "").split(",").map(Number).filter(Boolean));

  let lastPage: number | null = null;
  return (
    <>
      <Header email={user.email} />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <p className="text-sm text-slate-500">{SOURCE_KIND_TEXT[source.kind]}</p>
        <h1 className="text-2xl font-semibold">{source.title}</h1>
        {source.origin && source.kind === "url" && (
          <a href={source.origin} target="_blank" rel="noreferrer noopener" className="text-sm break-all text-indigo-600 hover:underline">
            {source.origin}
          </a>
        )}
        {topics.length > 0 && <p className="mt-2 text-sm text-slate-500">所属主题：{topics.map((t) => t.name).join("、")}</p>}
        {source.summary && (
          <div className="card mt-4 bg-violet-50 p-4 text-sm leading-relaxed">
            <span className="badge mb-1 bg-violet-100 text-violet-700">系统生成的摘要</span>
            <p>{source.summary}</p>
          </div>
        )}
        {source.status === "failed" && <p className="mt-4 text-red-600">处理失败：{source.error}</p>}
        {!segments.length && source.status !== "failed" && <p className="mt-6 text-slate-500">正文还在获取中…</p>}
        <article className="mt-6 space-y-3">
          {segments.map((s) => {
            const pageLabel = s.page !== null && s.page !== lastPage ? s.page : null;
            lastPage = s.page;
            return (
              <div key={s.idx}>
                {pageLabel !== null && <p className="mt-6 mb-2 text-xs text-slate-400">—— 第 {pageLabel} 页 ——</p>}
                <p
                  id={`p${s.idx}`}
                  className={`scroll-mt-20 rounded px-2 py-1 leading-relaxed ${highlight.has(s.idx) ? "bg-yellow-100 ring-1 ring-yellow-300" : ""}`}
                >
                  <span className="mr-2 text-xs text-slate-400 select-none">{s.idx}</span>
                  {s.text}
                </p>
              </div>
            );
          })}
        </article>
        <HighlightScroller />
      </main>
    </>
  );
}
