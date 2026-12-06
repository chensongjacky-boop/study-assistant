"use client";

import { useState } from "react";
import { api } from "@/components/api";

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/api/auth/${mode}`, { method: "POST", json: { email, password } });
      window.location.href = "/";
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6 shadow-sm">
        <div>
          <h1 className="text-xl font-semibold">📚 学习助手</h1>
          <p className="mt-1 text-sm text-slate-500">围绕主题学习，把资料整理成知识地图</p>
        </div>
        <label className="block space-y-1">
          <span className="text-sm text-slate-600">邮箱</span>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label className="block space-y-1">
          <span className="text-sm text-slate-600">密码{mode === "register" && "（至少 8 位）"}</span>
          <input
            className="input"
            type="password"
            required
            minLength={mode === "register" ? 8 : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full py-2" disabled={busy}>
          {mode === "login" ? "登录" : "注册"}
        </button>
        <p className="text-center text-sm text-slate-500">
          {mode === "login" ? "还没有账号？" : "已有账号？"}
          <button type="button" className="text-indigo-600 hover:underline" onClick={() => setMode(mode === "login" ? "register" : "login")}>
            {mode === "login" ? "注册" : "登录"}
          </button>
        </p>
      </form>
    </main>
  );
}
