/**
 * 样本分析的执行入口：调用 Python 分析管线，把结果落盘。
 *
 *   node tools/run-analysis.mjs --data data/responses.csv [--retest data/retest.csv]
 *                               [--items <path>] [--write-norm] [--min-quality ok|all]
 *
 * 分工说明：
 *   Python（tools/analyze.py）只做计算——结果以一份 JSON 打到 stdout；
 *   文件写入集中在这里，好处是路径校验、编码（BOM / CRLF）、目录创建都只有一处实现，
 *   分析逻辑本身保持纯函数、可被单独调用与单测。
 *
 * 产出
 *   reports/analysis-report.md    人读的分析报告
 *   reports/item-stats.csv        每题的统计量与修订建议
 *   reports/norm.json             初版参照分布（可直接回填 items.json 的 norm 字段）
 *   reports/quality.csv           作答质量标记（保留全部样本，不静默剔除）
 */
import { spawnSync } from "node:child_process";
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPORTS = resolve(ROOT, "reports");
const ITEMS = resolve(ROOT, "content/riasec-zh/v1.0.1/items.json");
const PY = process.env.PYTHON || "python";

/** 解析 --key value / --flag 形式的参数 */
function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) { out._.push(a); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) out[key] = true;
    else { out[key] = next; i++; }
  }
  return out;
}

/** 输出路径必须落在项目内 */
function assertInside(target, label) {
  if (!target.startsWith(ROOT + sep)) {
    console.error(`✗ 拒绝写出到项目之外：${label} → ${target}`);
    process.exit(1);
  }
  return target;
}

const args = parseArgs(process.argv.slice(2));
if (!args.data) {
  console.error("用法：node tools/run-analysis.mjs --data <样本.csv> [--retest <重测.csv>] [--write-norm]");
  process.exit(1);
}

const pyArgs = ["tools/analyze.py", "--data", String(args.data)];
if (args.retest) pyArgs.push("--retest", String(args.retest));
if (args.items) pyArgs.push("--items", String(args.items));
if (args["write-norm"]) pyArgs.push("--write-norm");
if (args["min-quality"]) pyArgs.push("--min-quality", String(args["min-quality"]));

console.log(`→ ${PY} ${pyArgs.join(" ")}`);
const proc = spawnSync(PY, pyArgs, {
  cwd: ROOT,
  encoding: "utf8",
  maxBuffer: 128 * 1024 * 1024,
  env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" },
});
if (proc.stderr) process.stderr.write(proc.stderr);
if (proc.status !== 0) {
  console.error(`✗ 分析管线退出码 ${proc.status}`);
  process.exit(proc.status || 1);
}

let result;
try {
  result = JSON.parse(proc.stdout);
} catch (e) {
  console.error(`✗ 无法解析分析结果（stdout 不是合法 JSON）：${e.message}`);
  console.error(proc.stdout.slice(0, 400));
  process.exit(1);
}

mkdirSync(REPORTS, { recursive: true });

// ── 报告
const reportPath = assertInside(resolve(REPORTS, "analysis-report.md"), "分析报告");
writeFileSync(reportPath, result.report, "utf8");

// ── item-stats.csv
const itemStatsPath = assertInside(resolve(REPORTS, "item-stats.csv"), "题目统计");
const itemCols = ["item_id", "dim", "item_total_r", "suggestion"];
const itemRows = result.item_stats.map((r) => itemCols.map((c) => r[c]).join(","));
writeFileSync(itemStatsPath, "﻿" + [itemCols.join(","), ...itemRows].join("\r\n") + "\r\n", "utf8");

// ── quality.csv
const qualityPath = assertInside(resolve(REPORTS, "quality.csv"), "质量标记");
const qCols = ["id", "tier", "sd", "infreq_hits", "consistency_big", "flags"];
const qRows = result.quality.map((r) =>
  qCols.map((c) => {
    const v = String(r[c] ?? "");
    return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  }).join(",")
);
writeFileSync(qualityPath, "﻿" + [qCols.join(","), ...qRows].join("\r\n") + "\r\n", "utf8");

// ── norm.json
const normPath = assertInside(resolve(REPORTS, "norm.json"), "参照分布");
writeFileSync(normPath, JSON.stringify({
  _note: "初版参照分布，来自内测样本；N 与采集时间见 analysis-report.md",
  _n: result.norm_meta.n,
  _generated: result.norm_meta.collected,
  dist: result.norm,
}, null, 2), "utf8");

// ── 可选：把参照分布写回题库
if (result.items_writeback) {
  const bank = result.items_writeback;
  const itemsPath = assertInside(resolve(ROOT, "content/riasec-zh/v1.0.1/items.json"), "题库");
  const current = JSON.parse(readFileSync(itemsPath, "utf8"));
  current.norm = bank.norm;
  current.norm_note = bank.norm_note;
  writeFileSync(itemsPath, JSON.stringify(current, null, 2), "utf8");
  console.log(`✓ 已把参照分布写回 ${itemsPath}`);
  console.log("  ⚠️ 题库内容变了：题库哈希只覆盖题干，写回 norm 不影响封印；但请重跑 npm run seal 确认。");
}

const s = result.summary;
console.log(`✓ 分析完成：读入 ${s.responses_read} 份，使用 ${s.responses_used} 份，质量标记 ${s.quality_flagged} 份`);
console.log(`  ${reportPath}`);
console.log(`  ${itemStatsPath}`);
console.log(`  ${normPath}`);
console.log(`  ${qualityPath}`);
