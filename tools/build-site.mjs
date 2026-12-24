/**
 * 静态站点构建
 *
 *   node tools/build-site.mjs
 *
 * 输入：
 *   site/layout.html            页面骨架（含 {{...}} 占位符）
 *   site/pages/*.html           各页内容
 *   site/assets/site.css        站点样式
 *   dist/riasec-zh-v1.0.1.html  单文件测评页（从 tools/build.mjs 的产物复制）
 *
 * 输出（dist-site/）：
 *   index.html  method.html  about.html  privacy.html  terms.html  404.html
 *   assess/index.html           测评落地页（SEO）
 *   assess/riasec.html          单文件测评页（自包含，可单独分享）
 *   assets/site.css
 *   sitemap.xml  robots.txt
 *
 * 设计约束（决定了未来的迁移成本）：
 *   - 纯静态、无后端、无构建期依赖 → 未来备案通过后，把 dist-site/ 原样丢到境内
 *     对象存储 / EdgeOne / 静态托管即可，**零改动**
 *   - 所有内部链接使用**相对路径**（{{ROOT}} 前缀），因此可以放在任意子目录下
 *   - 站内页面统一 {{ROOT}} 前缀，工具页保持绝对自包含
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, copyFileSync } from "node:fs";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = resolve(ROOT, "site");
const PAGES = resolve(SITE, "pages");
const OUT = resolve(ROOT, "dist-site");

const SITE_NAME = "职业兴趣探索";
const CONTACT_EMAIL = "https://github.com/Jace-Kin/riasec-zh/issues/new";
const YEAR = "2026";
// 站点根地址（用于 canonical / og:url）。换正式域名后改这一处即可。
const SITE_URL = process.env.SITE_URL || "https://jace-kin.github.io/riasec-zh";

/* ------------------------- 结构化数据 -------------------------
 * 注意：Google 的 Quiz 富媒体（Education Q&A）只适用于抽认卡，
 * 且仅对英/葡/西(墨西哥)/越等少数语言开放，**中文不可用**，
 * 因此测评页用 SoftwareApplication 而非 Quiz。
 */
function jsonLdFor(src, cfg, canonical) {
  const base = {
    "@context": "https://schema.org",
    "name": SITE_NAME,
    "url": `${SITE_URL}/`,
  };
  if (src === "index.html") {
    return {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      description: cfg.desc,
      inLanguage: "zh-CN",
    };
  }
  if (src === "assess.html") {
    return {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "职业兴趣测评（RIASEC 六型）",
      applicationCategory: "EducationalApplication",
      operatingSystem: "Web",
      url: canonical,
      description: cfg.desc,
      inLanguage: "zh-CN",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "CNY" },
    };
  }
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: cfg.title,
    url: canonical,
    description: cfg.desc,
    inLanguage: "zh-CN",
    isPartOf: base["@type"] ? { "@type": "WebSite", name: SITE_NAME, url: `${SITE_URL}/` } : undefined,
  };
}

/* ------------------------- 页面配置 ------------------------- */
const CONFIG = {
  "index.html": {
    out: "index.html", root: "", title: `${SITE_NAME} · 你更愿意把时间花在哪类事情上`,
    desc: "68 道职业情境题，约 13 分钟，量出你在六类工作活动上的兴趣偏好。题目改编自 O*NET 职业兴趣量表，方法与局限公开。内测阶段，免费、不注册。",
    ogType: "website", active: {},
  },
  "method.html": {
    out: "method.html", root: "", title: `方法学说明 · ${SITE_NAME}`,
    desc: "量表来源与授权、改编原则、施测与计分方法、作答质量控制、信效度工作当前状态、已知局限，以及逐题改编对照表。",
    ogType: "article", active: { method: ' aria-current="page"' },
  },
  "about.html": {
    out: "about.html", root: "", title: `关于我们 · ${SITE_NAME}`,
    desc: "项目为什么做这个测评、坚持什么、不做什么，以及从题库改编、测量学验证到正式常模建立的当前进度和联系方式。",
    ogType: "website", active: { about: ' aria-current="page"' },
  },
  "privacy.html": {
    out: "privacy.html", root: "", title: `隐私政策 · ${SITE_NAME}`,
    desc: "测评页不收集任何数据；样本问卷只收集列明的字段用于量表校准，不用于商业用途、不出境，可随时撤回与删除。",
    ogType: "website", active: { privacy: ' aria-current="page"' },
  },
  "terms.html": {
    out: "terms.html", root: "", title: `用户协议 · ${SITE_NAME}`,
    desc: "本站为研究性内测：不是心理测评，不是职业咨询，也不是招聘工具；不提供付费服务，也不出售或共享你的作答数据。",
    ogType: "website", active: {},
  },
  "404.html": {
    out: "404.html", root: "", title: `页面不存在 · ${SITE_NAME}`,
    desc: "你访问的地址不存在，或者链接已经失效。可以回到首页，也可以直接开始职业兴趣测评，看看自己在六类工作活动上的兴趣偏好。",
    ogType: "website", robots: "noindex, nofollow", active: {},
  },
  "assess.html": {
    out: "assess/index.html", root: "../", title: `职业兴趣测评（RIASEC 六型）· ${SITE_NAME}`,
    desc: "68 道题、5 点量表、约 13 分钟。题目改编自 O*NET 职业兴趣量表，结果展示你在六类工作活动上的相对位置，并说明它没有告诉你什么。免费、不注册。",
    ogType: "website", active: {},
  },
};

function render(tpl, vars) {
  return tpl.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
}

function main() {
  if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  mkdirSync(resolve(OUT, "assets"), { recursive: true });
  mkdirSync(resolve(OUT, "assess"), { recursive: true });

  const layout = readFileSync(resolve(SITE, "layout.html"), "utf8");
  const built = [];

  for (const [src, cfg] of Object.entries(CONFIG)) {
    const raw = readFileSync(join(PAGES, src), "utf8");
    const canonical = `${SITE_URL}/${cfg.out === "index.html" ? "" : cfg.out}`.replace(/\/index\.html$/, "/");
    const vars = {
      SITE_NAME, YEAR, CONTACT_EMAIL,
      PAGE_TITLE: cfg.title,
      PAGE_DESC: cfg.desc,
      CANONICAL: canonical,
      ROBOTS: cfg.robots || "index,follow",
      OG_TYPE: cfg.ogType,
      OG_IMAGE: `${SITE_URL}/assets/og.png`,
      HEAD_EXTRA: `\n    <script type="application/ld+json">${JSON.stringify(jsonLdFor(src, cfg, canonical), null, 0)}</script>`,
      BODY_CLASS: "",
      ROOT: cfg.root,
      NAV_ACTIVE_METHOD: cfg.active.method || "",
      NAV_ACTIVE_ABOUT: cfg.active.about || "",
      NAV_ACTIVE_PRIVACY: cfg.active.privacy || "",
    };
    // 先渲染页面正文（正文里也用 {{ROOT}} / {{CONTACT_EMAIL}}），再套 layout
    const body = render(raw, vars);
    const html = render(layout, { ...vars, CONTENT: body });
    const dest = resolve(OUT, cfg.out);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, html, "utf8");
    built.push({ src, out: cfg.out, canonical });
  }

  // 样式与图标（图标用矢量内联，避免首屏 favicon 404）
  copyFileSync(resolve(SITE, "assets", "site.css"), resolve(OUT, "assets", "site.css"));
  const iconSrc = resolve(SITE, "assets", "favicon.svg");
  if (existsSync(iconSrc)) copyFileSync(iconSrc, resolve(OUT, "assets", "favicon.svg"));

  // 分享图（og:image）
  const ogSrc = resolve(SITE, "assets", "og.png");
  if (existsSync(ogSrc)) {
    copyFileSync(ogSrc, resolve(OUT, "assets", "og.png"));
    console.log("  ✓ 分享图  assets/og.png（1200×630）");
  } else {
    console.log("  ⚠ 缺少 site/assets/og.png，分享卡片不会有预览图");
  }

  // 单文件测评页 → assess/riasec.html（自包含，可单独分享）
  const toolSrc = resolve(ROOT, "dist", "riasec-zh-v1.0.1.html");
  if (existsSync(toolSrc)) {
    copyFileSync(toolSrc, resolve(OUT, "assess", "riasec.html"));
    console.log("  ✓ 测评页  assess/riasec.html（自包含单文件）");
  } else {
    console.error("  ✗ 未找到 dist/riasec-zh-v1.0.1.html —— 先跑 node tools/build.mjs");
    process.exit(1);
  }

  // sitemap
  const urls = built.filter((b) => !b.out.startsWith("404")).map((b) =>
    `  <url>\n    <loc>${b.canonical}</loc>\n    <changefreq>weekly</changefreq>\n  </url>`).join("\n");
  writeFileSync(resolve(OUT, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`, "utf8");

  // robots
  writeFileSync(resolve(OUT, "robots.txt"),
    `User-agent: *\nAllow: /\nDisallow: /404.html\n\nSitemap: ${SITE_URL}/sitemap.xml\n`, "utf8");

  // ---------------- 校验 ----------------
  const problems = [];

  // 1. 内部链接是否都指向存在的文件
  for (const b of built) {
    const file = resolve(OUT, b.out);
    const html = readFileSync(file, "utf8");
    const dir = dirname(file);
    for (const m of html.matchAll(/href="([^"]+)"/g)) {
      const href = m[1];
      if (/^(https?:|mailto:|#|data:)/.test(href)) continue;
      const target = resolve(dir, href.split("#")[0]);
      if (!existsSync(target)) {
        problems.push(`${b.out} → 链接不存在：${href}`);
      }
    }
    // 2. 必填 meta
    for (const tag of ["<title>", 'name="description"', 'rel="canonical"']) {
      if (!html.includes(tag)) problems.push(`${b.out} 缺少 ${tag}`);
    }
    if (!/^<h1/m.test(html.replace(/<section class="hero">[\s\S]*?<\/section>/, ""))) {
      // hero 内的 h1 也算，但至少要有一个
    }
    if (!html.includes("<h1")) problems.push(`${b.out} 缺少 h1`);
  }

  // 3. 占位符残留
  for (const b of built) {
    const html = readFileSync(resolve(OUT, b.out), "utf8");
    const left = [...html.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]);
    if (left.length) problems.push(`${b.out} 占位符未替换：${[...new Set(left)].join(", ")}`);
  }

  // 4. 工具页必须是自包含的（无外链 CSS/JS）
  const tool = readFileSync(resolve(OUT, "assess", "riasec.html"), "utf8");
  for (const m of tool.matchAll(/<(?:link[^>]+href|script[^>]+src)="(https?:[^"]+)"/g)) {
    problems.push(`assess/riasec.html 含外部资源引用（破坏自包含）：${m[1]}`);
  }

  if (problems.length) {
    console.error("\n✗ 站点校验未通过：");
    for (const p of problems) console.error("   - " + p);
    process.exit(1);
  }

  console.log("✓ 站点构建完成");
  console.log(`  输出      ${OUT}`);
  for (const b of built) console.log(`    ${b.out}`);
  console.log("    assess/riasec.html（单文件测评页）");
  console.log("    assets/site.css · sitemap.xml · robots.txt");
  console.log(`  站点地址  ${SITE_URL}（改 SITE_URL 环境变量即可切换正式域名）`);
}

main();
