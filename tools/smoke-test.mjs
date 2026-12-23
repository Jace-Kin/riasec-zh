/**
 * 单文件测评页冒烟测试
 *
 *   node tools/smoke-test.mjs
 *
 * 在 Node 里用一个最小 DOM 桩跑通构建产物的真实脚本，覆盖：
 *   载入 → 恢复作答 → 进入答题 → 走完最后一题 → 渲染结果页
 * 并对结果页做内容断言。
 *
 * 目的：把"页面能打开"升级为"计分与报告渲染链路真的通"。
 * 之前 build 阶段的字符串替换曾经跨函数删掉一个局部变量，
 * 只有运行时才暴露——这个测试就是为拦住那类问题。
 */
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = resolve(ROOT, "dist/riasec-zh-v1.0.0.html");

/* ------------------------- 最小 DOM 桩 ------------------------- */
function makeCtx() {
  const noop = () => {};
  return {
    save: noop, restore: noop, fillRect: noop, fillText: noop,
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    arc: noop, stroke: noop, fill: noop, setLineDash: noop, roundRect: noop,
    measureText: () => ({ width: 10 }), translate: noop, scale: noop,
    fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", textAlign: "",
  };
}
function makeEl(id) {
  const el = {
    id, innerHTML: "", textContent: "", value: "", disabled: false,
    style: { width: "" }, className: "", children: [],
    classList: { add: () => {}, remove: () => {}, contains: () => false, toggle: () => {} },
    querySelector: () => ({ onchange: null, checked: false }),
    querySelectorAll: () => [],
    appendChild(c) { el.children.push(c); return c; },
    remove: () => {},
    addEventListener: () => {},
    getContext: () => makeCtx(),
    toBlob(cb) { cb(null); },
    getBoundingClientRect: () => ({ width: 0, height: 0 }),
    focus: () => {},
  };
  return el;
}

const store = new Map();
const elements = new Map();
const document = {
  readyState: "complete",
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, makeEl(id));
    return elements.get(id);
  },
  querySelectorAll: () => [],
  createElement: () => makeEl("created"),
  body: makeEl("body"),
  addEventListener: () => {},
};
const localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

/* ------------------------- 提取并执行内联脚本 ------------------------- */
const html = readFileSync(DIST, "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
if (scripts.length < 2) {
  console.error("✗ 未能在产物中找到内联脚本");
  process.exit(1);
}

const sandbox = {
  document, localStorage, console,
  window: { scrollTo: () => {}, location: { reload: () => {} } },
  location: { reload: () => {} },
  confirm: () => true,
  alert: () => {},
  Blob: class { constructor(p) { this.parts = p; } },
  URL: { createObjectURL: () => "blob:x", revokeObjectURL: () => {} },
  setTimeout: (fn) => fn(),
  Date, Math, JSON, Object, Array, String, Number, Boolean, parseInt, parseFloat, isNaN,
};
sandbox.window.scrollTo = () => {};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

/* ------------------------- 准备一份作答 ------------------------- */
const bank = JSON.parse(
  readFileSync(resolve(ROOT, "content/riasec-zh/v1.0.0/items.json"), "utf8")
);
// 以构建产物里的 BANK 为准（构建期会把关卡主题合并进题目）
const bankBuilt = JSON.parse(/const BANK = (\{[\s\S]*?\});\nconst ITEM_ORDER/.exec(html)[1]);
const order = /const ITEM_ORDER = (\[[\s\S]*?\]);/.exec(html);
if (!order) { console.error("✗ 产物中找不到 ITEM_ORDER"); process.exit(1); }
const ITEM_ORDER = JSON.parse(order[1]);

const target = { R: 5, I: 4, A: 3, S: 2, E: 3, C: 2 };
const answers = {}, times = {};
const byId = Object.fromEntries(bank.items.map((i) => [i.id, i]));
let k = 0;
for (const id of ITEM_ORDER) {
  const it = byId[id];
  if (it.type === "scored") {
    k++;
    answers[id] = Math.max(1, Math.min(5, target[it.dim] + [0, 1, -1, 0, 1][k % 5]));
    times[id] = 12000 + (k % 7) * 3000;
  }
}
for (const it of bank.items.filter((i) => i.role === "infrequency")) { answers[it.id] = 1; times[it.id] = 9000; }
for (const it of bank.items.filter((i) => i.role === "consistency")) { answers[it.id] = answers[it.pairsWith]; times[it.id] = 11000; }
// 留最后一题（质量题，不计分）未答，用来验证「最后一题 → 查看结果」这条路
delete answers[ITEM_ORDER[ITEM_ORDER.length - 1]];

store.set("riasec-zh:" + bank.id + ":" + bank.version, JSON.stringify({
  answers, times, idx: ITEM_ORDER.length - 2, startedAt: Date.now(), done: false,
}));

/* ------------------------- 执行 ------------------------- */
let failed = 0;
try {
  for (const s of scripts) vm.runInContext(s, sandbox, { filename: "inline.js" });
  console.log("✓ 脚本执行无异常");
} catch (e) {
  console.error("✗ 脚本执行抛错：" + e.message);
  console.error(e.stack.split("\n").slice(0, 6).join("\n"));
  process.exit(1);
}

/* ------------------------- 断言 ------------------------- */
function assert(cond, msg) {
  if (cond) { console.log("  ✓ " + msg); }
  else { console.error("  ✗ " + msg); failed++; }
}

const startBtn = document.getElementById("btn-start");
assert(typeof startBtn.onclick === "function", "开始按钮已绑定");
startBtn.onclick();
assert(document.getElementById("s-quiz").hidden === false, "进入答题页");
assert(document.getElementById("qidx").textContent === "第 67 / 68 题", "从断点（倒数第二题）继续");

const nextBtn = document.getElementById("btn-next");
assert(nextBtn.textContent === "下一题", "倒数第二题的按钮为「下一题」");
nextBtn.onclick();
assert(document.getElementById("qidx").textContent === "第 68 / 68 题", "进入最后一题");
assert(nextBtn.textContent === "查看结果", "最后一题按钮文案正确");
nextBtn.onclick();

const res = document.getElementById("s-result");
const h = res.innerHTML;
assert(document.getElementById("s-result").hidden === false, "进入结果页");
assert(h.includes("<svg"), "渲染出六边形 SVG");
assert(h.includes("你的兴趣形状"), "含标题「你的兴趣形状」");
assert(h.includes("你的探索教练"), "含教练式开场");
assert(h.includes("小灯 · 你的探索教练"), "教练开场由美术 IP「小灯」出场");
assert(h.includes("它没有告诉你的事"), "含「未选中的方向」段落");
assert(h.includes("六个维度分别意味着什么") === false, "旧的图表清单式标题已移除（改为叙事式分区）");
assert((h.match(/class="ask"/g) || []).length >= 4, "结果页含 4 个以上叙事式提问分区");
assert(h.includes("可以马上做的三件事") === false, "旧的「三件事」标题已替换为提问式");
assert(h.includes("接下来 30 天，我具体做什么？"), "含行动类提问分区");
assert(h.includes("原型体验") && h.includes("原型对话"), "行动建议带「原型类型」标签（原型体验 / 原型对话）");
assert(h.includes("成本：低") || h.includes("成本：中"), "行动建议带成本三档标签");
assert(h.includes("彻底改变了你对"), "含职业转折点提问（叙事 diff 的入口）");
assert(h.includes("不计入任何分数"), "转折点提问声明不计分");
assert(h.includes("这份结果的边界") === false, "局限声明改为独立分区呈现");
assert(h.includes("不是能力高低") && h.includes("不得用于招聘录用") && h.includes("不提供任何诊断"),
  "结果页本身保留完整局限声明（这是最常被截图分享的一页）");
assert(h.includes("量表来源与授权"), "含授权说明");
assert(h.includes("USDOL/ETA has not approved, endorsed, or tested these modifications."),
  "含 O*NET 非背书声明（英文原句）");
assert(h.includes("O*NET® is a trademark of USDOL/ETA"), "含 O*NET 商标声明");
assert(h.includes("will not be liable"), "含 USDOL/ETA 免责条款");
assert(h.includes("职业兴趣探索"), "含量表标题");
assert(!/\*\*[^*]+\*\*/.test(h), "结果页无残留 markdown 星号");
assert(!/undefined|NaN|\[object Object\]/.test(h), "结果页无 undefined/NaN/[object Object]");

/* ---- 对话式结果：分段展开 + 回看 ---- */
assert(h.includes('class="step"'), "结果页按段（step）渲染，而不是一屏长文");
assert(h.includes("我要试这个"), "行动建议可以选中为「30 天原型实验」");
assert(h.includes('class="card protocard"') === false, "未选中行动时不显示原型实验卡");
assert(h.includes("下面是「镜」"), "结果页标明这是「镜」阶段（对话式解读）");
{
  const ind = document.getElementById("step-ind").textContent;
  const m = /^第 1 \/ (\d+) 段$/.exec(ind);
  assert(!!m, "分段指示显示「第 1 / N 段」");
  const totalSteps = m ? Number(m[1]) : 0;
  assert(totalSteps >= 7, "结果页至少 7 段（教练开场 → 形状 → 逐维 → 方向 → 行动 → 边界 → 原始数据 → 收尾）");
  assert(typeof document.getElementById("btn-step-next").onclick === "function", "有「继续」分段按钮");
  assert(typeof document.getElementById("btn-step-prev").onclick === "function", "有「上一段」回看按钮");
  document.getElementById("btn-step-next").onclick();
  assert(document.getElementById("step-ind").textContent === "第 2 / " + totalSteps + " 段", "点「继续」进入下一段");
  document.getElementById("btn-step-prev").onclick();
  assert(document.getElementById("step-ind").textContent === "第 1 / " + totalSteps + " 段", "点「上一段」可以回看");
}

/* ---- 关卡结构 ---- */
const LEVELS = JSON.parse(/const LEVELS = (\[[\s\S]*?\]);/.exec(html)[1]);
assert(LEVELS.length === 6, "共 6 关");
assert(LEVELS.reduce((s, L) => s + L.count, 0) === ITEM_ORDER.length, "各关题数之和 = 总题数");
assert(new Set(LEVELS.map((L) => L.code)).size === 6, "关卡编号唯一");
for (const L of LEVELS) {
  assert(L.name && L.subtitle && L.scene && L.microTask, `关卡 ${L.code} 的名称/副题/场景/任务齐全`);
  assert(Object.keys(L.dimCover).length >= 4, `关卡 ${L.code} 至少覆盖 4 个维度`);
}
// 同维度连续不超过 2 题
{
  let maxRun = 1, run = 1;
  for (const L of LEVELS) {
    const d = L.itemIds.map((id) => {
      const it = bank.items.find((x) => x.id === id);
      return it.type === "scored" ? it.dim : "Q";
    });
    for (let i = 1; i < d.length; i++) {
      run = d[i] === d[i - 1] ? run + 1 : 1;
      if (run > maxRun) maxRun = run;
    }
  }
  assert(maxRun <= 2, "同维度连续不超过 2 题（防止应答定势）");
}

/* ---- 守护：题干不得被剧情化包装 ---- */
{
  const bad = bank.items.filter((it) => /你/.test(it.stem));
  assert(bad.length === 0, "所有题干均不含第二人称「你」——保持标准化陈述，不做角色代入包装");
  const bad2 = bank.items.filter((it) => /如果|假如|假设你|你会/.test(it.stem));
  assert(bad2.length === 0, "所有题干均不含假设性情境引导");
  assert(bankBuilt.items.every((it) => it.type !== "scored" || it.dim), "计分题均绑定维度");
  assert(bankBuilt.items.every((it) => it.theme), "每题均绑定关卡主题");
}

// 首屏（引导页静态 HTML）必须持续展示 O*NET 声明 —— Developer License §3(b)(3)
const introMatch = /<section id="s-intro">([\s\S]*?)<\/section>/.exec(html);
assert(!!introMatch, "产物中存在引导页区块");
const intro = introMatch ? introMatch[1] : "";
assert(intro.includes("USDOL/ETA 未批准、背书或测试这些修改"), "首屏含 O*NET 非背书声明（中文）");
assert(intro.includes("O*NET® Interest Profiler"), "首屏含 O*NET® 工具名（带 ®）");
assert(intro.includes("onetcenter.org/license_toolsdev.html"), "首屏含许可页链接");
assert(intro.includes("不是</b>心理测评"), "首屏明示不是心理测评");
for (const L of LEVELS) assert(intro.includes(L.name), `首屏列出关卡「${L.name}」`);

// 规则 8：兴趣量表指导语标准（Standards 4.16 对兴趣量表的点名要求）
assert(intro.includes("怎么答才准"), "首屏含「怎么答才准」指导语块");
assert(intro.includes("喜欢这个活动本身"), "指导语：判断活动喜欢程度，而非能力");
assert(intro.includes("按理想条件回答"), "指导语：理想条件 vs 现实条件（Standards 4.16 Comment 点名要求）");
assert(intro.includes("第一个浮现的念头"), "指导语：给第一个浮现的念头（Standards 4.16 Comment）");
assert(intro.includes("施测条件"), "指导语说明其本身属施测条件的一部分");

/* ---- 美术 IP「小灯」与扁平矢量插画 ---- */
assert(intro.includes("小灯"), "首屏出现美术 IP 角色「小灯」");
assert(intro.includes('class="art art-hero"'), "首屏 hero 含扁平矢量插画（内联 SVG）");
assert(intro.includes('class="ip-svg"'), "首屏含小灯头像（内联 SVG）");
assert(!/<img[^>]+src="http/.test(html), "所有插画都是内联 SVG（无外部图片）");
{
  const artMatch = /const ART = (\{.*\});\n/.exec(html);
  assert(!!artMatch, "产物中含 ART 插画常量");
  if (artMatch) {
    const ART = JSON.parse(artMatch[1]);
    assert(!!ART.hero && !!ART.mini, "ART 含 hero 与 mini 插画");
    for (const L of LEVELS) assert(!!ART.levels[L.code] && ART.levels[L.code].includes("<svg"), `关卡 ${L.code} 有对应的扁平矢量插画`);
  }
}

// 规则 7：题干内容封印
{
  const sealPath = resolve(ROOT, "content/riasec-zh/v1.0.0/content.seal.json");
  assert(existsSync(sealPath), "题库封印文件存在（规则 7）");
  if (existsSync(sealPath)) {
    const seal = JSON.parse(readFileSync(sealPath, "utf8"));
    const payload = bankBuilt.items
      .map((i) => [i.id, i.type, i.dim || "", i.pairsWith || "", i.stem].join(""))
      .join("");
    const h = createHash("sha256").update(payload, "utf8").digest("hex");
    assert(seal.sha256 === h, "封印哈希与当前题干一致（改题干必须提升 version 并重新封印）");
    assert(seal.version === bankBuilt.version, "封印版本与 items.json 一致");
  }
}
assert(!/\bO\*NET[''s]|\bO\*NETs\b|includes O\*NET(?!®)/.test(intro + h),
  "未出现 O*NET 的名词/动词用法或所有格/复数形式");

// 分数合理性：目标 R>I>E≈A>C≈S
const rowRe = /<td>([R|I|A|S|E|C]) [^<]*<\/td><td>(\d+) \/ 50<\/td>/g;
const scores = {};
let m;
while ((m = rowRe.exec(h))) scores[m[1]] = Number(m[2]);
assert(Object.keys(scores).length === 6, "分数表含 6 个维度");
if (Object.keys(scores).length === 6) {
  assert(scores.R > scores.I, "R 高于 I");
  assert(scores.I > scores.S, "I 高于 S");
  assert(scores.S < scores.A, "S 低于 A");
  assert(scores.C < scores.A, "C 低于 A");
  console.log("    实际分数：" + JSON.stringify(scores));
}

// 分数表必须 60 题满分 = 50
assert(Object.values(scores).every((v) => v >= 10 && v <= 50), "各维度原始分在 10–50 之间");

// 分享卡与导出按钮已绑定
assert(typeof document.getElementById("btn-share").onclick === "function", "分享卡按钮已绑定");
assert(typeof document.getElementById("btn-export").onclick === "function", "导出按钮已绑定");
assert(typeof document.getElementById("btn-retry").onclick === "function", "重测按钮已绑定");

/* ---- 第二阶段：关卡流转（只答完第 1 关 → 应进入关卡结束页） ---- */
{
  const L1 = LEVELS[0];
  const bankB = bankBuilt;
  const seed = {};
  const times2 = {};
  const tgt = { R: 5, I: 4, A: 3, S: 2, E: 3, C: 2 };
  let j = 0;
  for (const id of L1.itemIds) {
    const it = bankB.items.find((x) => x.id === id);
    if (it.type === "scored") { j++; seed[id] = Math.max(1, Math.min(5, tgt[it.dim] + [0,1,-1,0,1][j%5])); times2[id] = 11000; }
    else { seed[id] = 1; times2[id] = 9000; }
  }
  const KEY2 = "riasec-zh:" + bankB.id + ":" + bankB.version;
  store.set(KEY2, JSON.stringify({ answers: seed, times: times2, idx: L1.itemIds.length - 1, startedAt: Date.now() }));

  // 重跑内联脚本，得到一个读取了新作答的新实例（必须用全新上下文，const 不可重复声明）
  const sandbox2 = {
    document, localStorage, console,
    window: { scrollTo: () => {}, location: { reload: () => {} } },
    location: { reload: () => {} },
    confirm: () => true, alert: () => {},
    Blob: class { constructor(p) { this.parts = p; } },
    URL: { createObjectURL: () => "blob:x", revokeObjectURL: () => {} },
    setTimeout: (fn) => fn(),
    Date, Math, JSON, Object, Array, String, Number, Boolean, parseInt, parseFloat, isNaN,
  };
  sandbox2.globalThis = sandbox2;
  vm.createContext(sandbox2);
  for (const s of scripts) vm.runInContext(s, sandbox2, { filename: "inline-2.js" });

  document.getElementById("btn-start").onclick();
  // 走到第 1 关最后一题后点「下一题」→ 应切到关卡结束页
  document.getElementById("btn-next").onclick();
  const lvlHtml = document.getElementById("s-level").innerHTML;
  assert(document.getElementById("s-level").hidden === false, "答完第 1 关 → 进入关卡结束页");
  assert(lvlHtml.includes("现场作业"), "关卡结束页含「现场作业」");
  assert(lvlHtml.includes("小灯"), "关卡结束页有小灯的一句话");
  assert(lvlHtml.includes(L1.microTask), "关卡结束页含本关的具体任务文案");
  assert(lvlHtml.includes("到目前为止"), "关卡结束页给出累积轮廓");
  assert(lvlHtml.includes("还很粗糙"), "关卡结束页提示轮廓尚不稳固（防过度解读）");
  assert(lvlHtml.includes("不会影响你的分数"), "关卡结束页声明任务不计分");
  assert(lvlHtml.includes("第 2 关"), "提供进入下一关的入口");
  assert(!lvlHtml.includes("undefined") && !lvlHtml.includes("NaN"), "关卡结束页无 undefined/NaN");
  // 第 1 关的 10 道题覆盖全部六个维度 → 结束时每个维度都应可测并显示名次
  const rankCells = [...lvlHtml.matchAll(/class="dimval">(\d+)\/(\d+)</g)];
  assert(rankCells.length === 6, "关卡结束时六个维度都已可测并显示名次（第 1 关即覆盖全维度）");
  assert(!lvlHtml.includes("未测"), "全部维度均已作答，不出现「未测」占位");

  // —— 回归：点「继续」后必须真的进入第 2 关（此前只改了 state.idx 却没切回答题页）
  document.getElementById("btn-nextlevel").onclick();
  const introEl = document.getElementById("s-level-intro");
  assert(document.getElementById("s-level").hidden === true, "点「继续」后离开关卡结束页");
  assert(introEl.hidden === false, "先进入第 2 关的关卡开场页（关卡解锁节奏）");
  assert(introEl.innerHTML.includes(LEVELS[1].name), "关卡开场页显示第 2 关名称");
  assert(introEl.innerHTML.includes("进入第 2 关"), "关卡开场页有「进入第 2 关」按钮");
  assert(introEl.innerHTML.includes(LEVELS[1].scene), "关卡开场页显示本关场景");
  assert(introEl.innerHTML.includes("class=\"art\""), "关卡开场页含本关的扁平矢量插画");
  assert(introEl.innerHTML.includes("小灯"), "关卡开场页有小灯的台词");
  assert(introEl.innerHTML.includes("class=\"map\""), "关卡开场页含六关进度路径");
  assert(document.getElementById("s-quiz").hidden === true, "关卡开场页时答题页保持隐藏");
  document.getElementById("btn-enter-level").onclick();
  assert(document.getElementById("s-quiz").hidden === false, "点「进入第 2 关」后真正进入答题页");
  assert(document.getElementById("qidx").textContent === "第 11 / 68 题", "第 2 关从第 11 题开始");
  assert(document.getElementById("qlevel").innerHTML.includes(LEVELS[1].name), "答题页显示第 2 关名称");
}

/* ---- 第三阶段：首次进入 → 第 1 关开场页 → 第 1 题 ---- */
{
  store.clear();
  const sandbox3 = {
    document, localStorage, console,
    window: { scrollTo: () => {}, location: { reload: () => {} } },
    location: { reload: () => {} },
    confirm: () => true, alert: () => {},
    Blob: class { constructor(p) { this.parts = p; } },
    URL: { createObjectURL: () => "blob:x", revokeObjectURL: () => {} },
    setTimeout: (fn) => fn(),
    Date, Math, JSON, Object, Array, String, Number, Boolean, parseInt, parseFloat, isNaN,
  };
  sandbox3.globalThis = sandbox3;
  vm.createContext(sandbox3);
  for (const s of scripts) vm.runInContext(s, sandbox3, { filename: "inline-3.js" });

  document.getElementById("btn-start").onclick();
  assert(document.getElementById("s-level-intro").hidden === false, "首次点击「开始探索」→ 先看到第 1 关开场页");
  assert(document.getElementById("s-level-intro").innerHTML.includes("进入第 1 关"), "第 1 关开场页有「进入第 1 关」按钮");
  document.getElementById("btn-enter-level").onclick();
  assert(document.getElementById("s-quiz").hidden === false, "点「进入第 1 关」→ 答题页");
  assert(document.getElementById("qidx").textContent === "第 1 / 68 题", "从第 1 题开始");
}

console.log(failed ? `\n✗ ${failed} 项断言未通过` : "\n✓ 全部断言通过");
process.exit(failed ? 1 : 0);