"use client";

import Link from "next/link";
import { api } from "./api";

export function Header({ email, children }: { email: string; children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
        <Link href="/" className="font-semibold text-indigo-700">
          📚 学习助手
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
        <span className="hidden text-sm text-slate-500 sm:inline">{email}</span>
        <button
          className="btn-ghost"
          onClick={async () => {
            await api("/api/auth/logout", { method: "POST" });
            window.location.href = "/login";
          }}
        >
          退出
        </button>
      </div>
    </header>
  );
}
