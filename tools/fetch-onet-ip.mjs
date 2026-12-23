/**
 * 拉取 O*NET Interest Profiler 官方 PDF（供逐题对照与适配流程复核）
 *
 *   node tools/fetch-onet-ip.mjs
 *
 * 安全约束：
 *   - 仅允许 http/https
 *   - 发请求前校验 host，拒绝 localhost / 环回 / 私有 / 保留地址
 *   - 不把 PDF 提交进版本库（.gitignore 已排除 .research/）
 */
import { mkdirSync, existsSync, writeFileSync, statSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import dns from "node:dns/promises";
import net from "node:net";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = resolve(ROOT, ".research", "onet");
const TARGET_URL = "https://www.onetcenter.org/dl_tools/ipsf/Interest_Profiler.pdf";

/** 允许的 host 白名单 */
const ALLOWED_HOSTS = new Set(["www.onetcenter.org", "onetcenter.org"]);

function isPrivateIPv4(ip) {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  if (a === 0) return true;                 // 0.0.0.0/8
  if (a === 10) return true;                // 私有
  if (a === 127) return true;               // 环回
  if (a === 169 && b === 254) return true;  // 链路本地
  if (a === 172 && b >= 16 && b <= 31) return true;  // 私有
  if (a === 192 && b === 168) return true;  // 私有
  if (a === 100 && b >= 64 && b <= 127) return true;  // CGNAT
  if (a >= 224) return true;               // 组播 / 保留
  return false;
}

function isPrivateIPv6(ip) {
  const v = ip.toLowerCase();
  if (v === "::1" || v === "::") return true;
  if (v.startsWith("fe80") || v.startsWith("fc") || v.startsWith("fd")) return true;
  if (v.startsWith("::ffff:")) return isPrivateIPv4(v.slice(7));
  return false;
}

/** 发请求前校验 host 与解析结果 */
async function assertSafeTarget(rawUrl) {
  let u;
  try { u = new URL(rawUrl); } catch { throw new Error(`URL 非法：${rawUrl}`); }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error(`仅允许 http/https，收到：${u.protocol}`);
  }
  const host = u.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(host)) {
    throw new Error(`host 不在白名单内，拒绝请求：${host}`);
  }
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new Error(`拒绝本地 host：${host}`);
  }
  if (net.isIP(host)) {
    const priv = host.includes(":") ? isPrivateIPv6(host) : isPrivateIPv4(host);
    if (priv) throw new Error(`拒绝私有/环回/保留地址：${host}`);
  } else {
    const addrs = await dns.lookup(host, { all: true });
    for (const { address } of addrs) {
      const priv = address.includes(":") ? isPrivateIPv6(address) : isPrivateIPv4(address);
      if (priv) throw new Error(`host ${host} 解析到私有/保留地址 ${address}，拒绝请求`);
    }
  }
  return u;
}

async function main() {
  const u = await assertSafeTarget(TARGET_URL);
  console.log(`→ 请求 ${u.href}`);
  const res = await fetch(u.href, {
    headers: { "User-Agent": "riasec-zh/1.0 (research fetch)" },
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`下载失败：HTTP ${res.status}`);

  // 重定向后再次校验最终地址
  if (res.url && res.url !== u.href) await assertSafeTarget(res.url);

  const buf = Buffer.from(await res.arrayBuffer());
  mkdirSync(OUT_DIR, { recursive: true });
  const out = resolve(OUT_DIR, "Interest_Profiler.pdf");
  writeFileSync(out, buf);
  console.log(`✓ 已保存 ${out}（${(buf.length / 1024).toFixed(0)} KB）`);
  console.log("  下一步：node tools/extract_ip.py  提取文本以复核逐题对照表");
  if (existsSync(out)) console.log(`  校验：${statSync(out).size} bytes`);
}

main().catch((e) => {
  console.error("✗ " + e.message);
  process.exit(1);
});
