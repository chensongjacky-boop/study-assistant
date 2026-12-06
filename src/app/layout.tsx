import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "学习助手", description: "围绕主题学习，把资料整理成知识地图" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
