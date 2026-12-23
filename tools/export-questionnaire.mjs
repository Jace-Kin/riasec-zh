/**
 * 导出问卷建卷稿
 *
 *   node tools/export-questionnaire.mjs
 *
 * 产出（写到 docs/ 与 content/）：
 *   content/riasec-zh/v1.0.0/questionnaire-order.csv   68 题顺序清单（建卷/导出对齐的唯一依据）
 *   docs/建卷稿-RIASEC-68题.md                        可直接照抄进问卷平台的题目稿
 *
 * 为什么需要它：
 *   1. 问卷平台的免费版没有「选项配额」，无法按分层关停收集 → 配额只能靠
 *      「人工停收 + 渠道标记题」实现，而前提是**每份问卷的题目顺序完全一致**；
 *   2. 导出的 CSV 列名往往是「题目1」「题干文本」，我们的分析管线靠题目 id 对齐 →
 *      建卷时必须把题号写进每道题的标题开头；
 *   3. 68 道题 × 5 个选项，手抄必错 → 必须有唯一权威清单。
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = resolve(ROOT, "content/riasec-zh/v1.0.0");
const OUT = resolve(ROOT, "docs");

const bank = JSON.parse(readFileSync(resolve(SRC, "items.json"), "utf8"));
const themes = JSON.parse(readFileSync(resolve(SRC, "themes.json"), "utf8"));

const byId = Object.fromEntries(bank.items.map((i) => [i.id, i]));
const levelOf = {};
const LEVELS = [];
let start = 0;
for (const th of themes.themes) {
  const ids = themes.assignment[th.code] || [];
  const dimCover = {};
  for (const id of ids) {
    const it = byId[id];
    levelOf[id] = th.code;
    if (it.type === "scored") dimCover[it.dim] = (dimCover[it.dim] || 0) + 1;
  }
  LEVELS.push({ code: th.code, name: th.name, subtitle: th.subtitle, scene: th.scene,
                ids, dimCover, start, count: ids.length });
  start += ids.length;
}

/* ---- 与 build.mjs 相同的关内轮转顺序（保证建卷顺序 = 施测顺序） ---- */
function orderWithin(ids) {
  const byDim = new Map();
  for (const id of ids) {
    const it = byId[id];
    const d = it.type === "scored" ? it.dim : "Q";
    if (!byDim.has(d)) byDim.set(d, []);
    byDim.get(d).push(id);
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

const ORDER = [];
for (const th of themes.themes) ORDER.push(...orderWithin(themes.assignment[th.code] || []));

/* ---- CSV：顺序清单 ---- */
const esc = (s) => '"' + String(s).replace(/"/g, '""') + '"';
const csvRows = [["序号", "题号", "类型", "维度", "关卡", "关卡名", "题干", "选项", "建议分值"]];
ORDER.forEach((id, i) => {
  const it = byId[id];
  const th = themes.themes.find((t) => t.code === levelOf[id]);
  const type = it.type === "scored" ? "计分题" : (it.role === "infrequency" ? "质量题·低频" : "质量题·一致性");
  const scores = it.type === "scored"
    ? bank.responseScale.labels.map((l, k) => `${k + 1}=${l}`).join(" / ")
    : "不计分";
  csvRows.push([
    i + 1, id, type, it.dim || "", levelOf[id], th ? th.name : "",
    it.stem, bank.responseScale.labels.join(" / "), scores,
  ].map(esc).join(","));
});
mkdirSync(OUT, { recursive: true });
const csvPath = resolve(SRC, "questionnaire-order.csv");
writeFileSync(csvPath, "\ufeff" + csvRows.join("\n"), "utf8");

/* ---- Markdown：建卷稿 ---- */
const md = [];
md.push("# 建卷稿 · 职业兴趣探索（RIASEC 六型）v" + bank.version);
md.push("");
md.push("> **给建卷人的硬要求**：");
md.push("> 1. **题目顺序必须与本稿完全一致**（这是我们按位置对齐导出数据的前提）；");
md.push("> 2. **每道题的标题必须以题号开头**（如 `R01 组装一件定制的木质柜子…`），否则导出列名对不上；");
md.push("> 3. 质量题**照常放在原位**，不要打乱、不要删除——它们用于识别敷衍与前后不一致；");
md.push("> 4. 反应量表固定为 **5 点**，选项文案照抄，不要换词（换词会改变反应）；");
md.push("> 5. 全部题目设为**必答**，不设倒计时、不设随机顺序、不限制回改。");
md.push("");
md.push("| 项 | 值 |");
md.push("|---|---|");
md.push(`| 题库版本 | ${bank.version} |`);
md.push(`| 题目总数 | ${ORDER.length}（计分 ${ORDER.filter(i => byId[i].type === "scored").length} + 质量 ${ORDER.filter(i => byId[i].type !== "scored").length}） |`);
md.push(`| 反应量表 | ${bank.responseScale.labels.join(" / ")} |`);
md.push(`| 建议完成时长 | ${bank.estimatedMinutes} 分钟 |`);
md.push(`| 顺序清单 | \`content/riasec-zh/v1.0.0/questionnaire-order.csv\` |`);
md.push("");
md.push("---");
md.push("");
md.push("## 第 0 部分：知情同意（放在所有题目之前）");
md.push("");
md.push("> 复制下方整段。**放在所有题目之前**。");
md.push("");
md.push("```text");
md.push("【研究说明与知情同意】");
md.push("");
md.push("本次测评用于「职业兴趣量表的中文化校准研究」（内测阶段）。");
md.push("");
md.push("· 你的作答仅用于量表校准，不会用于任何商业用途，也不出售给第三方");
md.push("· 我们只收集：逐题作答 + 年龄段 + 性别 + 当前状态 + 职业类别 + 来源渠道");
md.push("· 我们不收集：姓名、手机号、单位名称、身份证号、精确位置");
md.push("· 原始作答在正式站上线前删除并去标识化；对外只发布聚合统计");
md.push("· 如需撤回填写或删除你的作答，请联系 {收集邮箱}，我们会在 24–48 小时内处理");
md.push("");
md.push("本测评不是心理测评，不提供任何诊断，不能替代精神科医师或心理咨询师的意见；");
md.push("结果不得用于招聘录用、晋升或淘汰决策。");
md.push("");
md.push("请阅读后继续。");
md.push("```");
md.push("");
md.push("---");
md.push("");

let n = 0;
for (const L of LEVELS) {
  md.push(`## 第 ${L.code} 关 · ${L.name}（${L.subtitle}）`);
  md.push("");
  md.push(`> **开场引言（展示在这一关第一题之前，不计分、不随题变化）**`);
  md.push("> " + L.scene);
  md.push("");
  md.push(`> 本关共 ${L.count} 题，覆盖 ${Object.entries(L.dimCover).map(([d, c]) => d + "×" + c).join("、")}`);
  md.push("");
  for (const id of L.ids) {
    const it = byId[id];
    n++;
    const type = it.type === "scored" ? "" : `　**［${it.role === "infrequency" ? "质量题·低频" : "质量题·一致性"}${it.pairsWith ? "（与 " + it.pairsWith + " 配对）" : ""}］**`;
    md.push(`### ${n}. \`${id}\` ${it.stem}${type}`);
    md.push("");
    if (it.type === "scored") {
      md.push(`- 类型：单选题｜计分维度：${it.dim}｜选项分值：${bank.responseScale.labels.map((l, k) => `${k + 1}=${l}`).join("，")}`);
    } else {
      md.push("- 类型：单选题｜**不计入任何维度分数**");
    }
    md.push("");
    for (let k = 0; k < bank.responseScale.labels.length; k++) {
      md.push(`  - \`${k + 1}\` ${bank.responseScale.labels[k]}`);
    }
    md.push("");
  }
  md.push("---");
  md.push("");
}

md.push("## 末尾部分（放在最后，用于渠道追踪）");
md.push("");
md.push("```text");
md.push("【第 1 题（末尾）】");
md.push("");
md.push("你从哪里知道这个测评？（用于统计来源渠道，不影响你的结果）");
md.push("  □ 微信群 / 朋友圈");
md.push("  □ 小红书");
md.push("  □ 知乎");
md.push("  □ 公众号");
md.push("  □ 抖音 / B站");
md.push("  □ 学校 / 老师 / 就业中心推荐");
md.push("  □ 公司 / HR / 同事推荐");
md.push("  □ 其他：______");
md.push("");
md.push("【第 2 题（末尾）】");
md.push("");
md.push("以下信息用于保证样本的代表性，不会进入你的测评结果。");
md.push("  1. 你的年龄段：  □ 18–24  □ 25–34  □ 35 岁及以上");
md.push("  2. 你的性别：    □ 男  □ 女  □ 其他 / 不便回答");
md.push("  3. 你目前的状态：□ 在校学生  □ 职场 0–3 年  □ 职场 3 年以上  □ 暂未就业 / 在找工作");
md.push("  4. 你目前的职业大类（可选）：______");
md.push("```");
md.push("");
md.push("---");
md.push("");
md.push("## 建卷自检清单");
md.push("");
md.push("| # | 检查项 | 通过 |");
md.push("|---|---|---|");
md.push(`| 1 | 题目总数 = ${ORDER.length}，顺序与本稿一致 | ☐ |`);
md.push("| 2 | 每题标题以题号开头（`R01 `、`QIF1 `…） | ☐ |");
md.push("| 3 | 反应量表 5 点，选项文案照抄未改 | ☐ |");
md.push("| 4 | 全部题目必答，无倒计时、无随机顺序、可回改 | ☐ |");
md.push("| 5 | 质量题在原位、未删除、未改题干 | ☐ |");
md.push("| 6 | 知情同意在第一题之前 | ☐ |");
md.push("| 7 | 渠道与分层题在最后 | ☐ |");
md.push("| 8 | 开启「微信号限制 1 次」（防重复） | ☐ |");
md.push("| 9 | 开启「导出 Excel / CSV（含逐题数据）」 | ☐ |");
md.push("| 10 | 先用 5 人小样跑一遍，导出检查列名是否以题号开头 | ☐ |");
md.push("| 11 | 试导出一次，确认能被 `tools/analyze.py` 正确读入 | ☐ |");
md.push("");
md.push("> **第 10、11 步不能省。** 免费版的导出列名规则与题目标题并不总是对应，只有实测才知道。");
md.push("");

const mdPath = resolve(OUT, "建卷稿-RIASEC-68题.md");
writeFileSync(mdPath, md.join("\n"), "utf8");

console.log("✓ 已导出建卷材料");
console.log(`  顺序清单  ${csvPath}  (${ORDER.length} 题)`);
console.log(`  建卷稿    ${mdPath}`);
for (const L of LEVELS) {
  console.log(`    ${L.code} ${L.name.padEnd(4)} ${String(L.count).padStart(2)} 题  维度 ${Object.entries(L.dimCover).map(([d, c]) => d + "×" + c).join(" ")}`);
}
