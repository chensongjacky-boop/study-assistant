"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "./api";

export function NewTopicForm() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", goal: "", level: "beginner", deadline: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { topic } = await api<{ topic: { id: string } }>("/api/topics", {
        method: "POST",
        json: { ...form, deadline: form.deadline || null },
      });
      router.push(`/topics/${topic.id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-5 p-6">
      <div>
        <h1 className="text-xl font-semibold">新建学习主题</h1>
        <p className="mt-1 text-sm text-slate-500">填好后，AI 会帮你生成一份学习大纲，你可以随时修改。</p>
      </div>
      <label className="block space-y-1">
        <span className="text-sm font-medium">主题名称 *</span>
        <input className="input" required maxLength={100} placeholder="例如：机器学习入门" value={form.name} onChange={set("name")} />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium">学习目标</span>
        <textarea className="input" rows={2} maxLength={500} placeholder="例如：能看懂并跑通常见模型" value={form.goal} onChange={set("goal")} />
      </label>
      <div className="grid grid-cols-2 gap-4">
        <label className="block space-y-1">
          <span className="text-sm font-medium">当前水平</span>
          <select className="input" value={form.level} onChange={set("level")}>
            <option value="beginner">零基础</option>
            <option value="intermediate">入门</option>
            <option value="advanced">进阶</option>
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">计划完成时间</span>
          <input className="input" type="date" value={form.deadline} onChange={set("deadline")} />
        </label>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn-primary w-full py-2" disabled={busy}>
        {busy ? "AI 正在生成大纲，请稍候…" : "创建并生成大纲"}
      </button>
    </form>
  );
}
