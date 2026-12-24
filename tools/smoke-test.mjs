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
    id, textContent: "", value: "", disabled: false,
    style: { width: "" }, className: "", children: [],
    classList: { add: () => {}, remove: () => {}, contains: () => false, toggle: () => {} },
    querySelector: () => ({ onchange: null, checked: false }),
    querySelectorAll: () => [],
    appendChild(c) { el.children.push(c); return c; },
    remove: () => {},
    setAttribute: () => {},
    getAttribute: () => null,
    addEventListener: () => {},
    getContext: () => makeCtx(),
    toBlob(cb) { cb(null); },
    getBoundingClientRect: () => ({ width: 0, height: 0 }),
    focus: () => {},
  };
  let html = "";
  Object.defineProperty(el, "innerHTML", {
    get: () => html,
    set: (v) => { html = String(v); el.children.length = 0; },
  });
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
const SCENARIOS = JSON.parse(/const SCENARIOS = (\{.*\});\n/.exec(html)[1]);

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

/* ---- 场景化答题：现场插画 + 场景句 + 题干 + 5 档刻度 ---- */
{
  const id66 = ITEM_ORDER[ITEM_ORDER.length - 2];
  const it66 = bank.items.find((x) => x.id === id66);
  const scn66 = SCENARIOS[id66];
  assert(document.getElementById("qart").innerHTML.includes("<svg"), "每题显示一个工作现场插画");
  assert(document.getElementById("qscene").textContent === scn66.scene, "每题显示对应的场景句（scenarios.json）");
  assert(document.getElementById("qstem").textContent === it66.stem, "题干保持原样（未被改写）");
  assert(document.getElementById("qprompt").textContent === "这件事，你愿意做吗？", "统一提问语");
  const segs = document.getElementById("qscale").children;
  assert(segs.length === 5, "5 档愿意程度刻度");
  assert(segs[0].innerHTML.includes("非常不喜欢") && segs[4].innerHTML.includes("非常喜欢"), "刻度两端的标签正确");
  assert(typeof segs[0].onclick === "function", "刻度可点击作答");
  segs[2].onclick();
  assert(document.getElementById("qidx").textContent === "第 68 / 68 题", "作答后自动进入下一题（连续作答，无打断）");
  document.getElementById("qscale").children[1].onclick();
}

const res = document.getElementById("s-result");
const h = res.innerHTML;
assert(document.getElementById("s-result").hidden === false, "进入结果页");
assert(h.includes("<svg"), "渲染出六边形 SVG");
assert(h.includes("你的兴趣形状"), "含标题「你的兴趣形状」");
assert(h.includes("你的探索教练") === false, "旧的美术 IP「小灯」教练已替换");
assert(h.includes("许寻 · 职业现场记录者"), "结果页教练卡由美术 IP「许寻」出场");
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

/* ---- 连续作答：已移除关卡开场 / 结束页 ---- */
assert(!html.includes('id="s-level-intro"') && !html.includes('id="s-level"'), "已移除关卡开场 / 结束页（答题不被打断）");
assert(!html.includes("btn-nextlevel") && !html.includes("btn-enter-level"), "不再有「进入下一关」类按钮");
assert(html.includes("不设关卡"), "首屏明示不设关卡");

/* ---- 出题顺序：同维度连续不超过 2 题（防止应答定势） ---- */
{
  const dimOfId = (id) => {
    const it = bank.items.find((x) => x.id === id);
    return it.type === "scored" ? it.dim : "Q";
  };
  let maxRun = 1, run = 1;
  for (let i = 1; i < ITEM_ORDER.length; i++) {
    run = dimOfId(ITEM_ORDER[i]) === dimOfId(ITEM_ORDER[i - 1]) ? run + 1 : 1;
    if (run > maxRun) maxRun = run;
  }
  assert(maxRun <= 2, "同维度连续不超过 2 题（防止应答定势）");
  assert(ITEM_ORDER.length === 68 && new Set(ITEM_ORDER).size === 68, "68 题、出题顺序无重复");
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
assert(intro.includes("六类工作现场"), "首屏含「六类工作现场」区块");
for (const d of bank.dimensions) assert(intro.includes(d.name), `首屏列出工作现场「${d.name}」`);
assert(intro.includes("每题一个工作现场"), "首屏说明每题一个工作现场");

// 规则 8：兴趣量表指导语标准（Standards 4.16 对兴趣量表的点名要求）
assert(intro.includes("怎么答才准"), "首屏含「怎么答才准」指导语块");
assert(intro.includes("喜欢这个活动本身"), "指导语：判断活动喜欢程度，而非能力");
assert(intro.includes("按理想条件回答"), "指导语：理想条件 vs 现实条件（Standards 4.16 Comment 点名要求）");
assert(intro.includes("第一个浮现的念头"), "指导语：给第一个浮现的念头（Standards 4.16 Comment）");
assert(intro.includes("施测条件"), "指导语说明其本身属施测条件的一部分");

/* ---- 美术 IP「许寻」与职业状态插画 ---- */
assert(intro.includes("许寻"), "首屏出现美术 IP 角色「许寻」");
assert(intro.includes("职业现场记录者"), "首屏说明角色身份");
assert(intro.includes('class="art art-hero"'), "首屏 hero 含扁平矢量插画（内联 SVG）");
assert(intro.includes('class="ip-svg"'), "首屏含许寻头像（内联 SVG）");
assert(!/<img[^>]+src="http/.test(html), "所有插画都是内联 SVG（无外部图片）");
{
  const artMatch = /const ART = (\{.*\});\n/.exec(html);
  assert(!!artMatch, "产物中含 ART 插画常量");
  if (artMatch) {
    const ART = JSON.parse(artMatch[1]);
    assert(!!ART.hero && !!ART.mini, "ART 含 hero 与 mini 插画");
    for (const k of ["R", "I", "A", "S", "E", "C", "Q"]) {
      assert(!!ART.scenes[k] && ART.scenes[k].includes("<svg"), `现场 ${k} 有对应的扁平矢量插画`);
    }
  }
}
/* ---- 每道题一个工作现场 ---- */
{
  const keys = Object.keys(SCENARIOS).filter((k) => !k.startsWith("_"));
  assert(keys.length === 68, "scenarios.json 覆盖 68 题");
  const missing = bank.items.filter((it) => !SCENARIOS[it.id] || !SCENARIOS[it.id].scene);
  assert(missing.length === 0, "每道题都有场景句");
  const badArt = bank.items.filter((it) => !SCENARIOS[it.id] || !["R", "I", "A", "S", "E", "C", "Q"].includes(SCENARIOS[it.id].art));
  assert(badArt.length === 0, "每道题的场景都指向一个存在的现场插画");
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

/* ---- 第二阶段：首次进入 → 直接答题（无关卡开场）；作答 → 推进 → 回看 ---- */
{
  store.clear();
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
  assert(document.getElementById("s-quiz").hidden === false, "首次点击开始 → 直接进入答题页（无关卡开场）");
  assert(document.getElementById("qidx").textContent === "第 1 / 68 题", "从第 1 题开始");
  const id0 = ITEM_ORDER[0];
  const it0 = bank.items.find((x) => x.id === id0);
  assert(document.getElementById("qstem").textContent === it0.stem, "第 1 题题干正确（未被改写）");
  assert(document.getElementById("qscene").textContent === SCENARIOS[id0].scene, "第 1 题显示对应场景");
  assert(document.getElementById("qart").innerHTML.includes("<svg"), "第 1 题显示现场插画");

  document.getElementById("qscale").children[3].onclick();
  assert(document.getElementById("qidx").textContent === "第 2 / 68 题", "作答后自动进入下一题（不中断）");
  const KEY2 = "riasec-zh:" + bank.id + ":" + bank.version;
  const saved = JSON.parse(store.get(KEY2));
  assert(saved.answers[id0] === 4, "作答写入本地（第 1 题选的是第 4 档）");
  assert(typeof saved.times[id0] === "number", "作答用时被记录");

  document.getElementById("btn-prev").onclick();
  assert(document.getElementById("qidx").textContent === "第 1 / 68 题", "「上一题」可回看");
  assert(document.getElementById("qscale").children[3].className.includes("sel"), "回看时恢复已选的档位");
  assert(document.getElementById("qnote").textContent.includes("比较喜欢"), "已选项的标签回显");
}

console.log(failed ? `\n✗ ${failed} 项断言未通过` : "\n✓ 全部断言通过");
process.exit(failed ? 1 : 0);