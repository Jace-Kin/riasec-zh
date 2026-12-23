/** 校验构建产物的新设计系统与结构 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const h = readFileSync(resolve(ROOT, "dist/riasec-zh-v1.0.0.html"), "utf8");
const intro = /<section id="s-intro">([\s\S]*?)<\/section>/.exec(h)[1];
const css = /<style>([\s\S]*?)<\/style>/.exec(h)[1];

console.log("=== 首屏结构 ===");
console.log("  水印大编号 :", (intro.match(/class="wm"/g) || []).length, "处");
console.log("  区块标题   :", [...intro.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]).join(" | "));
console.log("  六关清单行 :", (intro.match(/width:30px;height:30px/g) || []).length, "行");
console.log("  O*NET 声明 :", intro.includes("USDOL/ETA 未批准、背书或测试这些修改") ? "✓ 在首屏" : "✗ 缺失");

console.log("\n=== 视觉系统 token ===");
for (const t of ["--night-900", "--night-700", "--brand", "--warm", "--wm", "--ink-3", "--r"]) {
  const m = css.match(new RegExp(t.replace(/[-]/g, "\\-") + ":\\s*([^;]+);"));
  console.log("  " + t.padEnd(14) + " = " + (m ? m[1].trim() : "缺失"));
}

console.log("\n=== 关键版式手法 ===");
const techniques = [
  ["点阵纹理", /radial-gradient\(rgba\(255,255,255,\.13\)/],
  ["夜色渐变", /linear-gradient\(168deg/],
  ["暖色光晕", /radial-gradient\(circle,\s*rgba\(201,105,74/],
  ["水印编号", /font-size:88px/],
  ["标题下横线", /\.rule\{width:56px/],
  ["无阴影(扁平)", /box-shadow/],
];
for (const [n, re] of techniques) {
  const hit = re.test(css);
  const want = n.startsWith("无") ? !hit : hit;
  console.log("  " + n.padEnd(12) + (want ? "✓" : "✗"));
}

console.log("\n=== 交互结构 ===");
const secs = [...h.matchAll(/<section id="s-([a-z-]+)"/g)].map((m) => m[1]);
console.log("  页面分区   :", secs.join(", "));
console.log("  关卡开场页 :", secs.includes("level-intro") ? "✓" : "✗");
console.log("  关卡结束页 :", secs.includes("level") ? "✓" : "✗");
console.log("  教练开场   :", h.includes("你的探索教练") ? "✓" : "✗");
console.log("  提问式分区 :", (h.match(/class="ask"/g) || []).length, "处");
console.log("  分段结果页 :", h.includes('class="step"') ? "✓（一次一段，可继续/回看）" : "✗");
console.log("  30 天实验  :", h.includes("我要试这个") ? "✓（可选一条行动）" : "✗");
console.log("  分享卡夜色 :", h.includes('grad.addColorStop(0,"#0E0C16")') ? "✓" : "✗");

console.log("\n=== 美术 IP「小灯」 ===");
console.log("  角色出现   :", h.includes("小灯") ? "✓" : "✗");
console.log("  hero 插画  :", h.includes('class="art art-hero"') ? "✓" : "✗");
console.log("  关卡插画   :", (h.match(/class=\\"art\\"/g) || []).length + " 处（构建期注入 6 关）");
console.log("  内联 SVG   :", h.includes("ip-svg") ? "✓（无外部图片依赖）" : "✗");
