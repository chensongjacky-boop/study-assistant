/**
 * 安全地抓取网页正文（F2.2）。
 * 安全措施见《系统架构》第 8 节"借网址抓取攻击内网"：
 * 只允许 http/https，禁止访问内网和本机地址，每次跳转都重新检查，限制大小和时间。
 */
import { lookup } from "node:dns/promises";
import net from "node:net";
import { JSDOM, VirtualConsole } from "jsdom";
import { Readability } from "@mozilla/readability";

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;

export class FetchError extends Error {}

/** 判断 IP 是否属于内网、本机、保留地址 */
export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    if (v === "::" || v === "::1") return true;
    const mapped = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(v);
  }
  return true;
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new FetchError("网址格式不正确");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new FetchError("只支持 http 和 https 网址");
  if (url.username || url.password) throw new FetchError("网址里不能带用户名密码");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new FetchError("找不到这个网站");
  if (addrs.some((a) => isPrivateIp(a.address))) throw new FetchError("不允许访问内网地址");
  return url;
}

async function readLimited(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      throw new FetchError("网页太大（超过 5MB）");
    }
    chunks.push(value);
  }
  const buf = Buffer.concat(chunks);
  const charset = res.headers.get("content-type")?.match(/charset=([\w-]+)/i)?.[1];
  try {
    return new TextDecoder(charset ?? "utf-8").decode(buf);
  } catch {
    return new TextDecoder("utf-8").decode(buf);
  }
}

export async function fetchArticle(raw: string): Promise<{ title: string; text: string; url: string }> {
  let url = await assertPublicUrl(raw);
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": "Mozilla/5.0 (compatible; StudyAssistant/0.1)", accept: "text/html,text/plain" },
    }).catch((e: Error) => {
      throw new FetchError(e.name === "TimeoutError" ? "网页打开超时" : "网页打不开");
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new FetchError("网页跳转出错");
      url = await assertPublicUrl(new URL(loc, url).toString());
      continue;
    }
    if (!res.ok) throw new FetchError(`网页打不开（状态码 ${res.status}）`);
    const type = res.headers.get("content-type") ?? "";
    const body = await readLimited(res);
    if (type.includes("text/plain")) return { title: url.hostname, text: body, url: url.toString() };
    if (!type.includes("html")) throw new FetchError("这个网址不是网页（可能是文件，请下载后上传）");
    return { ...extractReadable(body, url.toString()), url: url.toString() };
  }
  throw new FetchError("网页跳转次数太多");
}

/** 用"阅读模式"提取正文，去掉广告和导航 */
export function extractReadable(html: string, url: string): { title: string; text: string } {
  // 不执行网页里的脚本，也不把网页的报错打到日志里
  const dom = new JSDOM(html, { url, virtualConsole: new VirtualConsole() });
  const article = new Readability(dom.window.document).parse();
  const title = article?.title?.trim() || dom.window.document.title || url;
  let text = "";
  if (article?.content) {
    // 保留段落结构：块级元素之间加空行
    const frag = new JSDOM(article.content).window.document;
    const blocks = frag.querySelectorAll("p, li, h1, h2, h3, h4, h5, h6, pre, blockquote, td");
    text = Array.from(blocks)
      .map((el) => el.textContent?.trim() ?? "")
      .filter(Boolean)
      .join("\n\n");
    if (!text) text = article.textContent ?? "";
  }
  if (!text.trim()) throw new FetchError("没能从网页里提取到正文（可能需要登录才能看），请把正文复制粘贴进来");
  return { title, text };
}
