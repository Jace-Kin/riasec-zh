/**
 * 构建单文件测评页
 *
 *   node tools/build.mjs
 *
 * 输入：
 *   content/riasec-zh/v1.0.1/items.json
 *   content/riasec-zh/v1.0.1/report-templates.js
 *   src/app.template.html
 * 输出：
 *   dist/riasec-zh-v1.0.1.html   （单文件，双击即可运行，无任何外部依赖）
 *
 * 构建前会做题库校验，任何不通过都直接失败，不产出文件。
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import TEMPLATES from "../content/riasec-zh/v1.0.1/report-templates.js";
import { IP, ART } from "../content/riasec-zh/v1.0.1/illustrations.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = resolve(ROOT, "content/riasec-zh/v1.0.1");
const OUT_DIR = resolve(ROOT, "dist");

/* ------------------------- 六关（人生主题） -------------------------
 * 每关内部按维度轮转取题，避免同一维度的题连续出现造成应答定势。
 */
function orderWithinTheme(ids, bank) {
  const byDim = new Map();
  for (const id of ids) {
    const it = bank.items.find((x) => x.id === id);
    const d = it.dim || "Q";
    if (!byDim.has(d)) byDim.set(d, []);
    byDim.get(d).push(it.id);
  }
  const dims = [...byDim.keys()];
  const out = [];
  let more = true;
  while (more) {
    more = false;
    for (const d of dims) {
      const arr = byDim.get(d);
      if (arr.length) { out.push(arr.shift()); more = true; }
    }
  }
  return out;
}

function fail(msg) {
  console.error("✗ 题库校验未通过：" + msg);
  process.exit(1);
}

function validate(bank) {
  const items = bank.items;
  const ids = new Set();
  for (const it of items) {
    if (ids.has(it.id)) fail(`题目 id 重复：${it.id}`);
    ids.add(it.id);
    if (!it.stem || !it.stem.trim()) fail(`题目缺少题干：${it.id}`);
  }

  const dims = bank.dimensions.map((d) => d.code);
  if (dims.length !== 6) fail(`维度数应为 6，实际 ${dims.length}`);

  // 每个维度必须恰好 10 道计分题
  for (const code of dims) {
    const n = items.filter((i) => i.type === "scored" && i.dim === code).length;
    if (n !== 10) fail(`维度 ${code} 的计分题应为 10 道，实际 ${n}`);
  }
  const scoredTotal = items.filter((i) => i.type === "scored").length;
  if (scoredTotal !== 60) fail(`计分题总数应为 60，实际 ${scoredTotal}`);

  // 质量题：4 道低频 + 4 道一致性，且一致性题必须指向存在的计分题
  const infreq = items.filter((i) => i.role === "infrequency");
  const consist = items.filter((i) => i.role === "consistency");
  if (infreq.length !== 4) fail(`低频题应为 4 道，实际 ${infreq.length}`);
  if (consist.length !== 4) fail(`一致性题应为 4 道，实际 ${consist.length}`);
  for (const c of consist) {
    if (!c.pairsWith) fail(`一致性题缺少 pairsWith：${c.id}`);
    if (!ids.has(c.pairsWith)) fail(`一致性题 ${c.id} 指向的配对题不存在：${c.pairsWith}`);
    const pair = items.find((i) => i.id === c.pairsWith);
    if (pair.dim !== c.pairDim) fail(`一致性题 ${c.id} 与配对题 ${c.pairsWith} 的维度不一致（${c.pairDim} vs ${pair.dim}）`);
    // 一致性题不得带 dim 字段：否则任何按 dim 聚合的统计都会把它算成计分题
    if ("dim" in c) fail(`一致性题 ${c.id} 不得带 dim 字段（请用 pairDim），否则会被误计入维度题量`);
  }
  // 任何 type != "scored" 的题目都不得带非空 dim 字段
  for (const it of items) {
    if (it.type !== "scored" && it.dim) {
      fail(`非计分题 ${it.id} 不得带 dim 字段（计分题数会被误算）`);
    }
  }

  // 计分题必须全部有来源标注
  for (const i of items.filter((x) => x.type === "scored")) {
    if (!i.src) fail(`计分题缺少来源标注：${i.id}`);
  }

  // 反应量表
  const sc = bank.responseScale;
  if (!sc || sc.labels.length !== sc.max - sc.min + 1) fail("反应量表标签数与 min/max 不匹配");
  if (sc.min !== 1 || sc.max !== 5) fail("反应量表必须保持 5 点李克特（1–5）；改动反应形式需重做效度（Do We Match 权衡表 #8）");
  if ("timeLimit" in sc || "time_limit" in sc) fail("施测不得引入倒计时/速度压力（Standards 4.14）");

  // 报告模板必须覆盖 6 维 × 5 层
  for (const code of dims) {
    for (const lv of ["L1", "L2", "L3", "L4", "L5"]) {
      if (!TEMPLATES.DIM_TEXT?.[code]?.[lv]) fail(`报告模板缺失：${code}.${lv}`);
    }
  }
  // 15 种 Top2 组合
  const pairs = [];
  for (let i = 0; i < dims.length; i++)
    for (let j = i + 1; j < dims.length; j++) pairs.push(dims[i] + dims[j]);
  for (const p of pairs) if (!TEMPLATES.PAIR_TEXT?.[p]) fail(`报告模板缺失组合：${p}`);

  return { scoredTotal, qualityTotal: items.length - scoredTotal, pairs: pairs.length };
}

/* ------------------------------------------------------------------
 * 边界规则守卫
 *
 * 依据（均为已核实的同行评议证据或官方标准）：
 *   Landers & Collmus 2022, IJSA —— 把人格量表 storify 成故事版本后，
 *     题目层面收敛均值仅 r=.17（−.02~.40），且对绩效的预测**比原量表更差**；
 *     作者结论：storification 是「一种独立的量表开发策略」，不是保持原量表心理测量特质的改版。
 *   Sackett et al. 2012, Personnel Psychology —— 情境化 vs 非情境化效度 .24 vs .11；
 *     收益来自 frame-of-reference（题干指向工作行为），**不来自再加一层故事**。
 *   Zhai et al. 2021 —— 情境变异本身构成 substantial 的构念无关变异 ⇒ 情境必须统一。
 *   Krumm et al. 2015 —— 移除 SJT 情境描述后，43–71% 的题目不产生显著差异 ⇒ 逐题加情境是纯成本。
 *   VASSIP 2024, PLoS ONE —— 游戏完成度污染尽责性 d=−.664 ⇒ 施测段不得引入行为后果。
 *   Standards for Educational and Psychological Testing (2014) 4.13/4.15/4.16/4.24/4.25/6.0–6.2
 * ------------------------------------------------------------------ */

// 规则 1：题干不可被剧情化改写
const NARRATIVE_MARKERS = [
  "你", "如果", "假如", "假设", "你会", "被安排", "被派去", "遭遇", "此刻",
  "有一天", "你的老板", "你的同事", "一天早上", "场景中", "进入公司",
];
function guardNoNarrative(items) {
  for (const it of items) {
    for (const m of NARRATIVE_MARKERS) {
      if (it.stem.includes(m)) {
        fail(`题目 ${it.id} 含叙事化标记「${m}」——题干必须保持标准化的工作活动陈述句` +
             `（规则 1：Landers & Collmus 2022 显示 storify 后题目层面收敛均值仅 r=.17，且预测绩效变差）`);
      }
    }
  }
}

// 规则 3/4：施测界面与量表零改动、施测段无行为后果
const REWARD_MARKERS = ["score", "reward", "star", "ending", "unlock", "levelup", "badge"];
function guardNoGamification(bank) {
  const sc = JSON.stringify(bank.responseScale).toLowerCase();
  for (const m of REWARD_MARKERS) {
    if (sc.includes(m)) fail(`反应量表含行为后果语义「${m}」（规则 4，VASSIP 2024：游戏完成度污染构念）`);
  }
}

// 规则 2：情境只能加在关卡层，同一关背景固定且长度受限
function guardUnifiedScene(themesRaw) {
  for (const th of themesRaw.themes) {
    if (!th.scene) fail(`关卡 ${th.code} 缺少 scene（统一情境）`);
    if (th.scene.length > 120) {
      fail(`关卡 ${th.code} 的 scene 过长（${th.scene.length} 字）——背景叙事膨胀会成为隐性刺激` +
           `（Zhai et al. 2021：情境变异的构念无关变异可达 substantial）`);
    }
  }
}

// 美术 IP 守卫：插画必须是内联 SVG、零外链、零脚本；六类现场 + 通用现场都要有图
function guardArt(art) {
  const keys = ["R", "I", "A", "S", "E", "C", "Q"];
  const all = [
    ["hero", art.hero],
    ["mini", art.mini],
    ...keys.map((c) => [`scenes.${c}`, art.scenes?.[c]]),
  ];
  for (const [name, s] of all) {
    if (typeof s !== "string" || !s.includes("<svg")) fail(`插画 ${name} 不是合法的内联 SVG`);
    if (/<script/i.test(s) || /https?:\/\//i.test(s) || /\son[a-z]+\s*=/i.test(s)) {
      fail(`插画 ${name} 不得包含脚本、事件属性或外部链接（单文件必须自包含）`);
    }
  }
  for (const code of keys) {
    if (!art.scenes?.[code]) fail(`缺少现场插画：${code}`);
  }
}

// 场景守卫：每道题都要有一个固定的「工作现场」，且引用的插画键必须存在
function guardScenarios(scenarios, bank, art) {
  const itemIds = bank.items.map((i) => i.id);
  for (const id of itemIds) {
    const s = scenarios[id];
    if (!s || typeof s.scene !== "string" || !s.scene.trim()) fail(`题目 ${id} 缺少场景（scenarios.json）`);
    if (s.scene.length > 70) fail(`题目 ${id} 的场景过长（${s.scene.length} 字）；场景只做呈现，不是剧情`);
    if (!s.art || !art.scenes?.[s.art]) fail(`题目 ${id} 引用了不存在的插画键：${s.art}`);
  }
  for (const k of Object.keys(scenarios)) {
    if (k.startsWith("_")) continue;
    if (!itemIds.includes(k)) fail(`scenarios.json 含未知题目 id：${k}`);
  }
}

// 规则 7：效度证据一旦建立，题干呈现方式即为锁定项（version ↔ 内容哈希绑定）
// 哈希只覆盖**测量内容**（id / type / 计分归属 / 题干 / 配对关系），
// 不覆盖内部字段命名——改字段名不应触发"修订"告警，改题干必须触发。
function contentHash(bank) {
  const payload = bank.items
    .map((i) => [i.id, i.type, i.dim || "", i.pairsWith || "", i.stem].join(""))
    .join("");
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

function buildOrder(bank) {
  const themes = bank.themes.themes;
  const order = [];
  const levels = [];
  for (const th of themes) {
    const ids = bank.themes.assignment[th.code];
    const seq = orderWithinTheme(ids, bank);
    order.push(...seq);
    const dimCover = {};
    for (const id of seq) {
      const it = bank.items.find((x) => x.id === id);
      if (it.type === "scored") dimCover[it.dim] = (dimCover[it.dim] || 0) + 1;
    }
    levels.push({ code: th.code, name: th.name, subtitle: th.subtitle, scene: th.scene,
                  difficulty: th.difficulty, microTask: bank.themes.microTasks[th.code],
                  dimCover, itemIds: seq, start: order.length - seq.length, count: seq.length });
  }
  return { order, levels };
}

function main() {
  const bank = JSON.parse(readFileSync(resolve(SRC, "items.json"), "utf8"));
  const themesRaw = JSON.parse(readFileSync(resolve(SRC, "themes.json"), "utf8"));
  const tpl = readFileSync(resolve(SRC, "report-templates.js"), "utf8");
  let html = readFileSync(resolve(ROOT, "src/app.template.html"), "utf8");

  // 合并主题到题目
  bank.themes = { themes: themesRaw.themes, assignment: themesRaw.assignment, microTasks: themesRaw.microTasks };
  const themeOf = {};
  for (const th of themesRaw.themes) {
    for (const id of themesRaw.assignment[th.code] || []) {
      if (themeOf[id]) fail(`题目 ${id} 被分配到多个主题：${themeOf[id]} 与 ${th.code}`);
      themeOf[id] = th.code;
    }
  }
  for (const it of bank.items) {
    const t = themeOf[it.id];
    if (!t) fail(`题目未分配主题：${it.id}`);
    it.theme = t;
  }
  const assigned = Object.keys(themeOf).length;
  if (assigned !== bank.items.length) fail(`主题分配数 ${assigned} ≠ 题目数 ${bank.items.length}`);

  const stats = validate(bank);

  // 边界规则守卫
  guardNoNarrative(bank.items);
  guardNoGamification(bank);
  guardUnifiedScene(themesRaw);

  // 违禁词扫描（依据 M0-1 §7 / M0-2 §6.1）
  {
    try {
      const out = execFileSync(process.execPath,
        [resolve(ROOT, "tools/check-forbidden-terms.mjs")], { encoding: "utf8" });
      process.stdout.write(out.split("\n").map((l) => (l.trim() ? "  " + l : l)).join("\n") + "\n");
    } catch (e) {
      process.stdout.write(e.stdout || "");
      fail("违禁词扫描未通过（依据 M0-1 §7.3 / M0-2 §6.1）");
    }
  }

  // 规则 7：题干内容与 version 绑定（封印）
  const sealPath = resolve(SRC, "content.seal.json");
  const hash = contentHash(bank);
  if (existsSync(sealPath)) {
    const seal = JSON.parse(readFileSync(sealPath, "utf8"));
    if (seal.sha256 !== hash) {
      fail(`题干内容已变更（封印哈希不匹配）。\n` +
           `  封印版本 ${seal.version} / ${seal.sha256.slice(0, 16)}…\n` +
           `  当前版本 ${bank.version} / ${hash.slice(0, 16)}…\n` +
           `  依据 Standards 4.24/4.25/6.2：改题干即构成「修订」，必须提升 version、` +
           `重做中文常模与信效度建设，并对外披露分数可比性程度。\n` +
           `  若这是有意的修订：提升 items.json 的 version 后运行 node tools/seal.mjs 重新封印。`);
    }
    if (seal.version !== bank.version) {
      fail(`封印版本 ${seal.version} 与 items.json 的 version ${bank.version} 不一致`);
    }
  } else {
    console.warn("⚠ 未找到 content.seal.json（规则 7 未启用）。首次封印：node tools/seal.mjs");
  }

  // 每关的维度分布与每维总数校验
  // 允许一关只覆盖 4 个维度（如「与人」天然只测 S/E/A/C）——硬塞其他维度会破坏题目语义。
  const dimTotals = {};
  for (const th of themesRaw.themes) {
    const ids = themesRaw.assignment[th.code] || [];
    const cnt = {};
    for (const id of ids) {
      const it = bank.items.find((x) => x.id === id);
      const d = it.type === "scored" ? it.dim : "Q";
      cnt[d] = (cnt[d] || 0) + 1;
      if (it.type === "scored") dimTotals[it.dim] = (dimTotals[it.dim] || 0) + 1;
    }
    const nd = Object.entries(cnt).filter(([d]) => d !== "Q").length;
    if (nd < 4) fail(`主题 ${th.code} 覆盖的维度只有 ${nd} 个（应 ≥4）`);
    const scoredN = ids.filter((id) => bank.items.find((x) => x.id === id).type === "scored").length;
    if (scoredN !== 10) fail(`主题 ${th.code} 的计分题应为 10 道，实际 ${scoredN}`);
  }
  for (const d of bank.dimensions.map((x) => x.code)) {
    if (dimTotals[d] !== 10) fail(`维度 ${d} 的计分题总数应为 10，实际 ${dimTotals[d]}`);
  }

  const { order, levels } = buildOrder(bank);
  if (order.length !== bank.items.length) fail("出题顺序长度与题目数不一致");
  if (new Set(order).size !== order.length) fail("出题顺序存在重复");

  // 同维度连续出现不得超过 2 题（防止应答定势把某一维度系统性抬高）
  for (const L of levels) {
    const dims = L.itemIds.map((id) => {
      const it = bank.items.find((x) => x.id === id);
      return it.type === "scored" ? it.dim : "Q";
    });
    let run = 1;
    for (let i = 1; i < dims.length; i++) {
      run = dims[i] === dims[i - 1] ? run + 1 : 1;
      if (run > 2) fail(`关卡 ${L.code} 中维度 ${dims[i]} 连续出现 ${run} 题（上限 2）`);
    }
  }

  const bankLiteral = JSON.stringify(bank);
  const tplLiteral = JSON.stringify(TEMPLATES);
  const scenarios = JSON.parse(readFileSync(resolve(SRC, "scenarios.json"), "utf8"));

  // 美术 IP 守卫（内联 SVG、零外链）+ 每道题的场景守卫
  guardArt(ART);
  guardScenarios(scenarios, bank, ART);

  if (!html.includes("/*__BANK__*/")) fail("模板缺少 /*__BANK__*/ 占位符");
  if (!html.includes("/*__TPL__*/")) fail("模板缺少 /*__TPL__*/ 占位符");
  if (!html.includes("/*__IP__*/")) fail("模板缺少 /*__IP__*/ 占位符");
  if (!html.includes("/*__SCEN__*/")) fail("模板缺少 /*__SCEN__*/ 占位符");

  html = html.replace("/*__BANK__*/", `const BANK = ${bankLiteral};\nconst ITEM_ORDER = ${JSON.stringify(order)};`);
  html = html.replace("/*__TPL__*/", `const TPL = ${tplLiteral};`);
  html = html.replace("/*__IP__*/", `const IP = ${JSON.stringify(IP)};\nconst ART = ${JSON.stringify(ART)};`);
  html = html.replace("/*__SCEN__*/", `const SCENARIOS = ${JSON.stringify(scenarios)};`);

  // 首屏静态渲染六类工作现场（保持静态，不依赖 JS）
  const SCENE_LABEL = { R: "工作台现场", I: "实验台现场", A: "工作室现场", S: "对话的桌前", E: "会议室现场", C: "办公位现场" };
  const dimsHtml = bank.dimensions.map((d) => `
        <div style="display:flex;gap:14px;padding:14px 0;border-top:1px solid var(--line-2)">
          <div style="flex:0 0 auto;width:30px;height:30px;border-radius:50%;background:var(--brand-soft);color:var(--c-${d.code});font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center">${d.code}</div>
          <div style="min-width:0">
            <div style="font-weight:600;font-size:15.5px;line-height:1.5">${d.name} <span style="font-weight:400;color:var(--ink-3);font-size:14px">· ${d.gloss}</span></div>
            <div style="font-size:13px;color:var(--ink-3);line-height:1.7;margin-top:2px">${SCENE_LABEL[d.code] || ""}</div>
          </div>
        </div>`).join("");
  if (!html.includes("<!--__DIMS_HTML__-->")) fail("模板缺少 <!--__DIMS_HTML__--> 占位符");
  html = html.replace("<!--__DIMS_HTML__-->", dimsHtml);

  // 美术 IP：把内联 SVG 注入静态首屏（许寻 + hero 插画）
  if (html.includes("<!--__HERO_ART__-->")) html = html.replace("<!--__HERO_ART__-->", ART.hero);
  if (html.includes("<!--__IP_MINI__-->")) html = html.split("<!--__IP_MINI__-->").join(ART.mini);

  mkdirSync(OUT_DIR, { recursive: true });
  const out = resolve(OUT_DIR, `riasec-zh-v${bank.version}.html`);
  writeFileSync(out, html, "utf8");

  const kb = (Buffer.byteLength(html, "utf8") / 1024).toFixed(1);
  console.log("✓ 构建完成");
  console.log(`  输出      ${out}`);
  console.log(`  体积      ${kb} KB（单文件，零外部依赖）`);
  console.log(`  计分题    ${stats.scoredTotal}（6 维 × 10）`);
  console.log(`  质量题    ${stats.qualityTotal}（4 低频 + 4 一致性，不计分）`);
  console.log(`  场景      ${order.length} 个现场（每题一个，见 scenarios.json），按主题交错排序`);
  console.log(`  插画      hero + 6 类现场 + 通用现场 + 小像（内联 SVG，零外链）`);
  console.log(`  报告组合  ${stats.pairs} 种 Top2 组合全部覆盖`);
  console.log(`  题目总数  ${order.length}`);
}

main();
