/**
 * 违禁词扫描器
 *
 *   node tools/check-forbidden-terms.mjs            # 扫描全部内容
 *   node tools/check-forbidden-terms.mjs --json     # 机器可读输出
 *
 * 词表来源（合并两份决策书的禁用清单）：
 *   M0-1 §7.1  他方商标与工具名
 *   M0-1 §7.3  通用知识产权词
 *   M0-2 §6.1  广告法 / 国标 / 临床化用语
 *
 * 判定分两级：
 *   BLOCK —— 出现即失败（构建期硬失败）
 *   WARN  —— 出现需人工确认（不阻断）
 *
 * 否定语境处理：临床化与承诺类词在否定句中是必要的（例如「它不是心理测评」、
 * 「不提供任何诊断」），因此对这类词做**否定窗口检测**——词前 24 字内出现否定标记
 * 则放行。这是一个启发式规则，不替代人工复核。
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/* --------------------------- 词表 --------------------------- */

// 否定标记（词组级）
const NEGATORS = ["不是", "不提供", "不能", "不得", "不做", "不会", "不予", "未", "非", "无法", "不属于", "不构成",
  "禁止", "避免", "绝不", "永不", "而非", "无须", "不用", "不可以", "不可", "不应", "不算", "无需", "并不"];

// 否定字（单字级，用于中文习惯的"不诊断"式紧邻否定）
const NEG_CHARS = ["不", "未", "非", "无", "免", "禁", "拒", "别"];
// 否定字与被检词之间若出现这些，说明否定关系已被打断
const NEG_BREAK = /[，。；：！？、,.;:!?\s]|以及|并且|但是|而且/;

const BLOCK = [
  // —— 他方商标与工具名（M0-1 §7.1）：全语境阻断，**不适用否定豁免** ——
  { p: /\bMBTI\b/i, why: "商标：Myers & Briggs Foundation，中国第 9/35 类已注册" },
  { p: /迈尔斯|Myers[\s-]?Briggs/i, why: "商标：Myers-Briggs 为他人注册商标" },
  { p: /盖洛普/, why: "商标：盖洛普公司 35 类已注册（有效期至 2031-03-13）" },
  { p: /\bGallup\b/i, why: "商标：Gallup, Inc. 注册商标" },
  { p: /Clifton\s?Strengths/i, why: "商标：Gallup 注册商标，且 34 个主题名逐项受保护" },
  { p: /StrengthsFinder/i, why: "商标：Gallup 注册商标" },
  { p: /\bQ12\b/, why: "商标：Gallup 注册商标" },
  { p: /Everything\s?DiSC/i, why: "商标 + 版权：Wiley 授权，禁止改编与再分发" },
  { p: /\bNEO[\s-]?PI[\s-]?R\b/i, why: "商标 + 版权：PAR 持有（NEO-PI-R / NEO-FFI / NEO-PI-3）" },
  { p: /\bNEO[\s-]?FFI\b/i, why: "商标 + 版权：PAR 持有" },
  { p: /\bStrong\s+Interest\b/i, why: "商标 + 版权：The Myers-Briggs Company" },
  { p: /职业锚(?=测评|测试|量表|工具)/, why: "商标：第 41 类「职业锚」虽已销亡，但原权利人可申请撤三复活" },
  { p: /生涯锚(?=测评|测试|量表|工具)/, why: "商标：同类在先权利，建议仅作学术引用" },

  // —— 临床化用语（M0-2 §6.1）——
  // scope:'service' —— 只在我们自己的服务/产品表述中阻断；
  // 题目题干里出现「康复训练」「护理」等属于**正当的职业活动描述**
  // （康复治疗师、护士是真实职业），不构成《广告法》第 17 条的"疾病治疗用语"。
  { p: /抑郁症|焦虑症|双相|精神障碍|人格障碍|心理疾病|障碍症/, scope: "service", why: "《广告法》第 17 条：非医疗广告禁用疾病治疗用语与医疗用语；罚则第 58 条" },
  // 「治疗/康复」在两种语境下要分开：
  //   · 描述**职业活动**（康复治疗师、康复训练）→ 正当，不阻断
  //   · 描述**我们提供的服务** → 《广告法》第 17 条，阻断
  // 因此「康复」单列为 WARN（人工确认），「治疗/诊断/疗愈」仍为 BLOCK。
  { p: /诊断|治疗|疗愈|病理性/, scope: "service", why: "《广告法》第 17 条 + 《精神卫生法》第 29 条：诊断须由精神科执业医师作出" },
  { p: /心理评估中心|心理咨询中心|心理诊所/, scope: "service", why: "涉及需资质的执业场所表述" },

  // —— 承诺与绝对化（M0-2 §6.1）——
  { p: /最准|最准确|最权威|最好的测评|史上最强/, scope: "service", why: "《广告法》第 9 条第 3 款：禁用绝对化用语" },
  { p: /国家级|最高级|全球领先|世界第一/, scope: "service", why: "《广告法》第 9 条第 3 款" },
  { p: /保证就业|保offer|保录取|保证通过/, scope: "service", why: "《广告法》第 24、25 条：不得对效果作保证性承诺" },
  { p: /一定能|必然成功|百分百准确|100%准确/, scope: "service", why: "《广告法》第 28 条：虚假或无法验证的效果承诺" },
  { p: /准确率\s*\d|通过率\s*\d|信度\s*0\.9\d/, scope: "service", why: "《广告法》第 28 条 + 第 11 条：引证数据须真实、标明出处与适用范围" },
  { p: /淘汰|一票否决/, scope: "service", why: "就业歧视风险：《就业促进法》；《民法典》隐私权" },
  { p: /录用建议|用人建议/, scope: "service", why: "不得作招聘录用决策依据（M0-2 §9.7）" },

  // —— 自称合规（M0-2 §6.1）——
  { p: /符合\s*GB\/T|通过\s*国标认证|国标认证/, scope: "service", why: "我们不做国标符合性声明（M0-2 路径 A：对标但不宣称）" },
  { p: /心理测评服务/, scope: "service", why: "M0-2 路径 A：不得自称「心理测评服务」" },
];

/** 免责声明/许可声明语境：出现这些词是**正确用法**，一律放行 */
const ALLOW_CONTEXT = [
  /不能替代|不得替代|无法替代|不替代/,
  /未批准[、,]?\s*背书|未批准.*背书/,
  /不得用于招聘|不用于招聘/,
  /不提供任何诊断/,
  // 引用国家标准的**全名**时，其中的"心理测评服务"是标准名称，不是我们的自称
  /GB\/T\s*45253|互联网心理服务/,
];

const WARN = [
  { p: /咨询师|解读专家|心理顾问/, why: "暗示有人工专业解读，但 P0 是纯自助式，需确认措辞不误导" },
  { p: /权威|专业机构/, why: "需有出处，否则《广告法》第 11 条风险" },
  // 「测出」本身是我们的正常用语（测出形状），只有夸大式表述才告警
  { p: /一次测出你的|测出你的性格是|测出你适合|测出你的人生/, why: "暗示测评可穷尽测量，易构成夸大" },
  { p: /你的性格是|你就是.{0,4}型/, why: "分型式表述；我们只报剖面与相对位置（Holland：720 种模式可能性）" },
  { p: /康复/, why: "职业活动语境合法（如康复治疗师），但需确认不是描述我们提供的服务" },
];

/* --------------------------- 文件分类 --------------------------- */
// 题干数据文件：临床化词在此语境下不阻断（它们描述的是被测者将来从事的职业活动）
const ITEM_FILES = new Set([
  "content/riasec-zh/v1.0.1/items.json",
  "content/riasec-zh/v1.0.1/questionnaire-order.csv",
  "content/riasec-zh/v1.0.1/themes.json",
]);
// 内部记录：只 WARN，不阻断（决策书本来就要讨论被禁词本身）
const INTERNAL_FILES = new Set([
  "content/riasec-zh/v1.0.1/adaptation-map.md",
  "M0-1-题目版权与许可路线决策书.md",
  "M0-2-GB45253-适用性判定与表述规范.md",
  "career-assessment-plan.md",
  "落地方案-零主体免费验证版.md",
  "设计对齐-风变IDP交互模式.md",
  "P0-执行清单.md",
  "content/riasec-zh/v1.0.1/content.seal.json",
  "docs/专家评审邀约包.md",
  "docs/问卷平台建卷说明书.md",
  "docs/建卷稿-RIASEC-68题.md",
  "docs/部署说明.md",
  "README.md",
]);

/* --------------------------- 扫描范围 --------------------------- */
const TARGET_DIRS = ["content", "src", "docs", "site", "dist-site"];
const TARGET_FILES = ["dist/riasec-zh-v1.0.1.html", "career-assessment-plan.md",
  "M0-1-题目版权与许可路线决策书.md", "M0-2-GB45253-适用性判定与表述规范.md",
  "落地方案-零主体免费验证版.md", "设计对齐-风变IDP交互模式.md", "P0-执行清单.md"];

function walk(dir, out = []) {
  let entries;
  try { entries = readdirSync(dir); } catch { return out; }
  for (const name of entries) {
    if (["node_modules", ".git", ".research", ".mimosa", ".playwright-mcp"].includes(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(md|html|js|mjs|json|csv|txt)$/i.test(name)) out.push(p);
  }
  return out;
}

/* --------------------------- 题干识别 ---------------------------
 * 临床化词（如「康复训练」）在**题干语境**下是正当的职业活动描述
 * （康复治疗师、护士是真实职业），不构成《广告法》第 17 条的"疾病治疗用语"。
 * 题干是**已知的确切字符串**，所以按匹配位置判定最准确：
 * 若命中位置落在某个题干的字符串范围内 → 视为题干语境，放行。
 */
const ITEM_STEMS = (() => {
  try {
    const p = resolve(ROOT, "content/riasec-zh/v1.0.1/items.json");
    const bank = JSON.parse(readFileSync(p, "utf8"));
    return bank.items.map((i) => i.stem).filter(Boolean);
  } catch { return []; }
})();

function inItemStem(line, index) {
  for (const stem of ITEM_STEMS) {
    const at = line.indexOf(stem);
    if (at === -1) continue;
    if (index >= at && index < at + stem.length) return true;
  }
  return false;
}

/* --------------------------- 执行 --------------------------- */
function negated(text, index) {
  // (a) 词组级否定
  const win = text.slice(Math.max(0, index - 28), index);
  if (NEGATORS.some((n) => win.includes(n))) return true;
  // (b) 单字级否定：中文习惯的"不诊断""未诊断""不治疗"式紧邻否定
  const w2 = text.slice(Math.max(0, index - 14), index);
  let last = -1;
  for (let i = 0; i < w2.length; i++) if (NEG_CHARS.includes(w2[i])) last = i;
  if (last === -1) return false;
  // 否定字与被检词之间不能有标点或连接词，否则否定关系已被打断
  return !NEG_BREAK.test(w2.slice(last + 1));
}
function allowContext(line) {
  return ALLOW_CONTEXT.some((re) => re.test(line));
}

/** 去掉 HTML 标签后的纯文本——否定检测必须在文本上做，
 *  因为 "不</b>诊断" 这种写法会让标记把否定词与被检词隔断。 */
function plainText(line) {
  return line.replace(/<[^>]+>/g, "");
}

/** 该词在本行的**所有**出现是否都处于否定语境 */
function allOccurrencesNegated(line, pattern) {
  const plain = plainText(line);
  const flags = pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g";
  const ms = [...plain.matchAll(new RegExp(pattern.source, flags))];
  if (ms.length === 0) return false;           // 只在标记里出现（极少见）→ 按未否定处理
  return ms.every((m) => negated(plain, m.index));
}

/** 该词在本行的所有出现是否都在题干（职业活动）语境 */
function allOccurrencesInStem(line, pattern) {
  const plain = plainText(line);
  const flags = pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g";
  const ms = [...plain.matchAll(new RegExp(pattern.source, flags))];
  if (ms.length === 0) return false;
  return ms.every((m) => inItemStem(plain, m.index));
}

const files = [];
for (const d of TARGET_DIRS) files.push(...walk(resolve(ROOT, d)));
for (const f of TARGET_FILES) {
  const p = resolve(ROOT, f);
  try { statSync(p); files.push(p); } catch { /* 缺失则跳过 */ }
}

const violations = [];
for (const file of files) {
  const rel = relative(ROOT, file).replace(/\\/g, "/");
  const isInternal = INTERNAL_FILES.has(rel);
  const text = readFileSync(file, "utf8");
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    const scan = (list, level) => {
      for (const item of list) {
        const m = item.p.exec(line);
        if (!m) continue;
        if (level === "BLOCK") {
          if (isInternal) continue;                                     // 内部记录：只人工看
          if (item.scope === "service") {
            if (allOccurrencesInStem(line, item.p)) continue;           // 题干语境：职业活动描述
            if (allOccurrencesNegated(line, item.p)) continue;           // 否定语境（如「不是心理测评」）
          }
          if (allowContext(line)) continue;                             // 免责声明 / 标准全名
        } else {
          if (isInternal) continue;
          if (allOccurrencesInStem(line, item.p)) continue;
          if (allOccurrencesNegated(line, item.p)) continue;
          if (allowContext(line)) continue;
        }
        violations.push({ level, file: rel, line: i + 1, match: m[0], why: item.why });
      }
    };
    scan(BLOCK, "BLOCK");
    scan(WARN, "WARN");
  });
}

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ total: files.length, violations }, null, 2));
} else {
  const blocks = violations.filter((v) => v.level === "BLOCK");
  const warns = violations.filter((v) => v.level === "WARN");
  console.log(`扫描 ${files.length} 个文件`);
  for (const v of blocks) console.log(`  ✗ BLOCK ${v.file}:${v.line} 「${v.match}」 — ${v.why}`);
  for (const v of warns) console.log(`  ⚠ WARN  ${v.file}:${v.line} 「${v.match}」 — ${v.why}`);
  console.log(`\nBLOCK ${blocks.length} 项 / WARN ${warns.length} 项`);
  if (blocks.length) {
    console.log("\n✗ 存在阻断项，构建不通过（依据 M0-1 §7.3 / M0-2 §6.1）");
    process.exit(1);
  }
  console.log("✓ 无阻断项");
  if (warns.length) console.log("⚠ WARN 项需人工确认后再上线");
}
