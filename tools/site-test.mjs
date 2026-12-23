/**
 * 站点测试（不依赖浏览器）
 *
 *   node tools/site-test.mjs
 *
 * 检查项：
 *   结构   每页恰有一个 h1、nav/footer 齐全、占位符无残留
 *   SEO    title/description/canonical/og:* 齐备、description 长度合理、JSON-LD 可解析
 *   链接   所有内部链接指向存在的文件；无失效锚点
 *   合规   每页页脚含 O*NET 署名与非背书声明；测评页含关键免责表述
 *   自包含 测评工具页无任何外部资源引用（保证可单独分享）
 *   隐私   测评页与隐私政策含"不收集/浏览器本地/可删除"等关键承诺
 */
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { resolve, join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(ROOT, "dist-site");

let pass = 0, fail = 0;
const problems = [];
function ok(cond, msg) { if (cond) pass++; else { fail++; problems.push(msg); } }

if (!existsSync(OUT)) {
  console.error("✗ dist-site 不存在，先跑 node tools/build-site.mjs");
  process.exit(1);
}

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (n.endsWith(".html")) out.push(p);
  }
  return out;
}

const pages = walk(OUT);
const byPath = new Set(pages.map((p) => relative(OUT, p).replace(/\\/g, "/")));
ok(byPath.has("index.html"), "存在 index.html");
ok(byPath.has("method.html"), "存在 method.html");
ok(byPath.has("assess/index.html"), "存在测评落地页 assess/index.html");
ok(byPath.has("assess/riasec.html"), "存在测评工具页 assess/riasec.html");
ok(existsSync(resolve(OUT, "sitemap.xml")), "存在 sitemap.xml");
ok(existsSync(resolve(OUT, "robots.txt")), "存在 robots.txt");

for (const file of pages) {
  const rel = relative(OUT, file).replace(/\\/g, "/");
  const html = readFileSync(file, "utf8");
  const dir = dirname(file);

  /* ---- 占位符 ---- */
  const left = [...html.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]);
  ok(left.length === 0, `${rel}：占位符未替换 ${[...new Set(left)].join(",")}`);

  /* ---- 结构 ---- */
  const h1s = (html.match(/<h1[\s>]/g) || []).length;
  ok(h1s === 1, `${rel}：h1 数量应为 1，实际 ${h1s}`);
  if (rel !== "assess/riasec.html") {
    ok(html.includes('class="nav"'), `${rel}：缺少导航`);
    ok(html.includes('class="foot"'), `${rel}：缺少页脚`);
  }

  /* ---- SEO ---- */
  const isTool = rel === "assess/riasec.html";
  const title = (/<title>([^<]*)<\/title>/.exec(html) || [])[1] || "";
  const desc = (/<meta name="description" content="([^"]*)"/.exec(html) || [])[1] || "";
  const canon = (/<link rel="canonical" href="([^"]*)"/.exec(html) || [])[1] || "";
  ok(title.length > 0 && title.length <= 70, `${rel}：title 长度 ${title.length}（应 1–70）`);
  ok(desc.length >= 50 && desc.length <= 200, `${rel}：description 长度 ${desc.length}（应 50–200）`);
  ok(html.includes('name="robots"'), `${rel}：缺少 robots meta`);
  if (!isTool) {
    // 工具页是 noindex 的应用页，不需要 canonical / og:url / JSON-LD
    ok(canon.startsWith("http"), `${rel}：canonical 应为绝对地址`);
    for (const prop of ["og:title", "og:description", "og:url", "og:image", "og:type"]) {
      ok(html.includes(`property="${prop}"`), `${rel}：缺少 ${prop}`);
    }
    const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    ok(ld.length >= 1, `${rel}：缺少 JSON-LD`);
    for (const m of ld) {
      try { JSON.parse(m[1]); } catch (e) { ok(false, `${rel}：JSON-LD 无法解析 — ${e.message}`); }
    }
  } else {
    for (const prop of ["og:title", "og:description", "og:type"]) {
      ok(html.includes(`property="${prop}"`), `${rel}：缺少 ${prop}`);
    }
    ok(html.includes('content="noindex'), `${rel}：工具页应为 noindex`);
  }

  /* ---- 链接 ---- */
  for (const m of html.matchAll(/href="([^"]+)"/g)) {
    const href = m[1];
    if (/^(https?:|mailto:|tel:|data:)/.test(href)) continue;
    const [p, hash] = href.split("#");
    if (!p) continue;
    const target = resolve(dir, p);
    ok(existsSync(target), `${rel}：链接目标不存在 ${href}`);
    // 锚点存在性（同页锚点与跨页锚点都查）
    if (hash && existsSync(target) && target.endsWith(".html")) {
      const th = readFileSync(target, "utf8");
      ok(th.includes(`id="${hash}"`), `${rel}：锚点 #${hash} 在 ${p} 中不存在`);
    }
  }

  /* ---- 合规 ---- */
  if (rel !== "assess/riasec.html") {
    ok(html.includes("USDOL/ETA has not approved, endorsed, or tested these modifications."),
      `${rel}：页脚缺 O*NET 非背书声明`);
    ok(html.includes("O*NET® is a trademark of USDOL/ETA"), `${rel}：页脚缺 O*NET 商标声明`);
  }
}

/* ---- 方法学页的关键内容 ---- */
{
  const m = readFileSync(resolve(OUT, "method.html"), "utf8");
  for (const k of ["尚未开始采集", "内部一致性", "重测稳定性", "已知局限", "O*NET Tools Developer License", "逐题对照表"]) {
    ok(m.includes(k), `method.html 缺少关键内容：${k}`);
  }
  ok(m.includes('id="sources"'), "method.html 缺少 #sources 锚点（授权章节）");
  ok(m.includes('id="sourcemap"'), "method.html 缺少 #sourcemap 锚点（逐题对照表）");
}

/* ---- 隐私政策关键承诺 ---- */
{
  const p = readFileSync(resolve(OUT, "privacy.html"), "utf8");
  for (const k of ["不收集", "浏览器", "撤回", "删除", "不出境"]) {
    ok(p.includes(k), `privacy.html 缺少关键承诺：${k}`);
  }
}

/* ---- 发布前检查（未完成不算失败，但要报出来） ---- */
const prelaunch = [];
for (const f of walk(OUT)) {
  const html = readFileSync(f, "utf8");
  if (/TODO-正式发布前替换为真实邮箱/.test(html)) {
    prelaunch.push(`${relative(OUT, f).replace(/\\/g, "/")}：仍有未替换的联系邮箱占位符`);
  }
  if (/example\.com/.test(html)) {
    prelaunch.push(`${relative(OUT, f).replace(/\\/g, "/")}：canonical 仍指向 example.com（发布前设 SITE_URL）`);
  }
  if (/assets\/og\.png/.test(html) && !existsSync(resolve(OUT, "assets", "og.png"))) {
    prelaunch.push(`${relative(OUT, f).replace(/\\/g, "/")}：og:image 指向尚未生成的 assets/og.png`);
  }
}

/* ---- 测评工具页自包含 ---- */
{
  const t = readFileSync(resolve(OUT, "assess", "riasec.html"), "utf8");
  const ext = [...t.matchAll(/<(?:link[^>]+href|script[^>]+src|img[^>]+src)="(https?:[^"]+)"/g)].map((m) => m[1]);
  ok(ext.length === 0, `测评页含外部资源引用，破坏自包含：${ext.join(", ")}`);
  ok(t.includes("O*NET® Interest Profiler"), "测评页缺 O*NET 署名");
  ok(t.includes("USDOL/ETA 未批准、背书或测试这些修改"), "测评页缺非背书声明");
  ok(t.includes("不是</b>心理测评"), "测评页缺『不是心理测评』声明");
}

/* ---- 首页承诺一致性 ---- */
{
  const h = readFileSync(resolve(OUT, "index.html"), "utf8");
  ok(h.includes("样本收集中"), "首页缺『样本收集中』标注");
  ok(h.includes("正式常模"), "首页缺『正式常模』相关表述");
  ok(h.includes("不能用于招聘录用决策") || h.includes("不用于招聘录用决策"), "首页缺『不用于招聘录用决策』");
}

console.log(`\n站点测试：${pass} 项通过，${fail} 项未通过`);
if (problems.length) {
  console.log("\n未通过：");
  for (const p of problems) console.log("  ✗ " + p);
}
if (prelaunch.length) {
  console.log("\n⚠ 发布前待办（不影响当前构建，但正式上线前必须处理）：");
  for (const p of prelaunch) console.log("  ⚠ " + p);
}
process.exit(fail ? 1 : 0);
