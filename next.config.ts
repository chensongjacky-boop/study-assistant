import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 这些包依赖 Node 原生能力，不让 Next 打包它们
  serverExternalPackages: ["jsdom", "pg-boss", "unpdf", "postgres"],
};

export default nextConfig;
