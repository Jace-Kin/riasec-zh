/**
 * 合成数据的落盘入口：调用 Python 生成器，把两份 CSV 写进 data/。
 *
 *   node tools/make-synthetic.mjs
 *
 * 分工同 tools/run-analysis.mjs：Python 只做计算并把 CSV 文本以 JSON 打到 stdout，
 * 文件写入集中在这里（统一处理 BOM 与行尾，保证 Excel 直接打开不乱码）。
 */
import { spawnSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = resolve(ROOT, "data");
const PY = process.env.PYTHON || "python";

function assertInside(target, label) {
  if (!target.startsWith(ROOT + sep)) {
    console.error(`✗ 拒绝写出到项目之外：${label} → ${target}`);
    process.exit(1);
  }
  return target;
}

console.log(`→ ${PY} tools/make-synthetic-data.py`);
const proc = spawnSync(PY, ["tools/make-synthetic-data.py"], {
  cwd: ROOT,
  encoding: "utf8",
  maxBuffer: 128 * 1024 * 1024,
  env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" },
});
if (proc.stderr) process.stderr.write(proc.stderr);
if (proc.status !== 0) {
  console.error(`✗ 生成器退出码 ${proc.status}`);
  process.exit(proc.status || 1);
}

let result;
try {
  result = JSON.parse(proc.stdout);
} catch (e) {
  console.error(`✗ 无法解析生成结果（stdout 不是合法 JSON）：${e.message}`);
  process.exit(1);
}

mkdirSync(DATA, { recursive: true });
const syntheticPath = assertInside(resolve(DATA, "synthetic.csv"), "合成数据");
const retestPath = assertInside(resolve(DATA, "synthetic-retest.csv"), "重测数据");

// 带 BOM，Excel 直接双击打开不乱码
writeFileSync(syntheticPath, "﻿" + result.synthetic, "utf8");
writeFileSync(retestPath, "﻿" + result.retest, "utf8");

const n1 = result.synthetic.trim().split("\n").length - 1;
const n2 = result.retest.trim().split("\n").length - 1;
console.log(`✓ 合成数据：${syntheticPath}（${n1} 份）`);
console.log(`✓ 重测数据：${retestPath}（${n2} 份）`);
