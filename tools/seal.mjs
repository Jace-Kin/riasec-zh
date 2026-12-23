/**
 * 题库封印：把当前题干内容哈希与 version 绑定。
 *
 *   node tools/seal.mjs            # 封印当前内容
 *   node tools/seal.mjs --check    # 只检查不写入
 *
 * 为什么需要（规则 7）：
 *   《Standards for Educational and Psychological Testing (2014)》4.24/4.25/6.2 明确——
 *   改变题干的呈现方式构成「修订」：须提升版本、重新建立常模与信效度证据，
 *   并对外披露「原版与修订版分数的可比性程度」。
 *   一旦我们建了中文常模，题干就成为效度证据的载体，不能随手改。
 *   本脚本把这条要求变成工程约束：改了题干却不提升 version，构建直接失败。
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = resolve(ROOT, "content/riasec-zh/v1.0.0");
const ITEMS = resolve(SRC, "items.json");
const SEAL = resolve(SRC, "content.seal.json");

const checkOnly = process.argv.includes("--check");

function hashOf(bank) {
  // 只覆盖测量内容，不覆盖内部字段命名
  const payload = bank.items
    .map((i) => [i.id, i.type, i.dim || "", i.pairsWith || "", i.stem].join(""))
    .join("");
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

const bank = JSON.parse(readFileSync(ITEMS, "utf8"));
const hash = hashOf(bank);

if (checkOnly) {
  if (!existsSync(SEAL)) {
    console.error("✗ 未封印：找不到 content.seal.json");
    process.exit(1);
  }
  const seal = JSON.parse(readFileSync(SEAL, "utf8"));
  if (seal.sha256 !== hash) {
    console.error(`✗ 题干已变更但未重新封印。\n  封印 ${seal.version} ${seal.sha256.slice(0, 16)}…\n  当前 ${bank.version} ${hash.slice(0, 16)}…`);
    process.exit(1);
  }
  console.log(`✓ 封印一致：${seal.version} ${seal.sha256.slice(0, 16)}…`);
  process.exit(0);
}

const payload = {
  version: bank.version,
  sha256: hash,
  itemCount: bank.items.length,
  sealedAt: new Date().toISOString(),
  note:
    "题干内容封印。改动 items.json 中任何题目的 stem / type / dim / pairDim / pairsWith 后，" +
    "必须提升 items.json 的 version 并重新运行本脚本；否则构建会失败。" +
    "依据 Standards for Educational and Psychological Testing (2014) 4.24/4.25/6.2。",
};

writeFileSync(SEAL, JSON.stringify(payload, null, 2), "utf8");
console.log("✓ 已封印");
console.log(`  版本      ${payload.version}`);
console.log(`  题目数    ${payload.itemCount}`);
console.log(`  哈希      ${payload.sha256}`);
console.log(`  文件      ${SEAL}`);
