import { describe, expect, it } from "vitest";
import { assertPublicUrl, extractReadable, isPrivateIp } from "./fetch-url";

describe("isPrivateIp", () => {
  it.each(["127.0.0.1", "10.1.2.3", "192.168.0.1", "172.16.5.5", "169.254.169.254", "0.0.0.0", "::1", "fd00::1", "::ffff:127.0.0.1"])(
    "%s 是内网地址",
    (ip) => expect(isPrivateIp(ip)).toBe(true),
  );
  it.each(["8.8.8.8", "1.1.1.1", "2606:4700::1111"])("%s 是公网地址", (ip) => expect(isPrivateIp(ip)).toBe(false));
});

describe("assertPublicUrl", () => {
  it("拒绝非 http 协议", async () => {
    await expect(assertPublicUrl("file:///etc/passwd")).rejects.toThrow("只支持");
  });
  it("拒绝内网地址", async () => {
    await expect(assertPublicUrl("http://127.0.0.1:5432/")).rejects.toThrow("内网");
    await expect(assertPublicUrl("http://localhost/")).rejects.toThrow("内网");
  });
});

describe("extractReadable", () => {
  it("提取正文段落，去掉导航", () => {
    const body = "<p>" + "机器学习是人工智能的一个分支，它让计算机从数据中学习规律。".repeat(5) + "</p>";
    const html = `<html><head><title>测试文章</title></head><body><nav>首页 | 关于</nav><article><h1>测试文章</h1>${body}${body}</article></body></html>`;
    const r = extractReadable(html, "https://example.com/a");
    expect(r.title).toBe("测试文章");
    expect(r.text).toContain("机器学习");
    expect(r.text).not.toContain("首页 | 关于");
  });
});
