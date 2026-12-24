/**
 * 美术 IP「许寻」与「职业状态」扁平矢量插画 v1.0.0
 *
 * 原创角色与原创插画（不使用任何第三方角色、插画或案例库）。
 * 全部内联 SVG，零外部资源，随单文件测评页一起分发。
 *
 * 角色设定
 *   名字：许寻
 *   身份：27 岁，换过两次工作；现在是一个「职业现场记录者」。
 *   作用：把六个工作现场摊开给你看——不评判、不替你选。
 *   视觉：短发，米白 / 莫兰迪色上衣，深色下装；不做卡通化处理（无夸张头身比、无拟人五官）。
 *   画风：编辑插画式扁平矢量——有限色块、少量细节、写实比例、无阴影。
 *
 * 六个「职业状态」现场（每类工作活动一张，按 RIASEC 维度）：
 *   R 工作台 / I 实验台 / A 夜里的工作室 / S 对话的桌前 / E 会议室 / C 办公位
 *
 * 出现位置
 *   引导页 hero（ART.hero）/ 每一道题的现场插画（ART.scenes[art]）/
 *   结果页教练小像（ART.mini）/ 分享卡 canvas
 *
 * 边界
 *   场景只做呈现：每道题一个固定的工作现场（scenarios.json），
 *   题干保持原样（内容封印不变）；不随作答变化、不做游戏化。
 */

const SKIN = "#E9C6A5";
const SKIN_D = "#D6A98A";
const HAIR = "#2A2338";

/** 半身人物：x,y 为底部中心，s 为缩放 */
function bust(x, y, s, shirt, opts) {
  opts = opts || {};
  var hair = opts.hair || HAIR;
  var collar = opts.collar;
  var out = `<g transform="translate(${x} ${y}) scale(${s})">`;
  out += `<rect x="-6" y="-92" width="12" height="16" fill="${SKIN_D}"/>`;
  out += `<path d="M-34 -16 Q-37 -66 -22 -80 Q-10 -88 0 -88 Q10 -88 22 -80 Q37 -66 34 -16 Z" fill="${shirt}"/>`;
  if (collar) out += `<path d="M-12 -88 L0 -72 L12 -88 Z" fill="${collar}"/>`;
  out += `<path d="M-17 -110 q1 -21 17 -21 q16 0 17 21 q-8 -10 -17 -10 q-9 0 -17 10z" fill="${hair}"/>`;
  out += `<ellipse cx="0" cy="-108" rx="16" ry="19" fill="${SKIN}"/>`;
  out += `<path d="M-17 -112 q1 -20 17 -20 q16 0 17 20 q-8 -11 -17 -11 q-9 0 -17 11z" fill="${hair}"/>`;
  out += `<path d="M-9 -108 h5" stroke="${HAIR}" stroke-width="2" stroke-linecap="round"/>`;
  out += `<path d="M4 -108 h5" stroke="${HAIR}" stroke-width="2" stroke-linecap="round"/>`;
  out += `<path d="M-3 -97 q3 2 6 0" stroke="#B07A5E" stroke-width="1.8" fill="none" stroke-linecap="round"/>`;
  out += `</g>`;
  return out;
}

/** 手臂：从肩到手的二次曲线，袖子 + 手 */
function arm(x1, y1, x2, y2, cx, cy, sleeve, handR) {
  return `<path d="M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}" stroke="${sleeve}" stroke-width="13" fill="none" stroke-linecap="round"/>` +
         `<circle cx="${x2}" cy="${y2}" r="${handR || 7}" fill="${SKIN}"/>`;
}

function scene(inner) {
  return `<svg class="art" viewBox="0 0 320 200" role="img" aria-hidden="true">${inner}</svg>`;
}

export const IP = {
  name: "许寻",
  role: "职业现场记录者",
  tagline: "先看清楚，再决定。",
  intro: "我是许寻。这 68 个现场，是我从不同人的工作里记下来的。你只需要回答一件事：这件事，你愿不愿意做。",
  prompt: "这件事，你愿意做吗？",
};

export const ART = {
  /* 引导页 hero：许寻的半身像 + 手里的记录本 */
  hero: `
<svg class="art art-hero" viewBox="0 0 380 220" role="img" aria-label="许寻，职业现场记录者">
<circle cx="246" cy="112" r="96" fill="#221C31"/>
<circle cx="312" cy="52" r="44" fill="#C9694A" opacity=".22"/>
<circle cx="66" cy="34" r="2.2" fill="#fff" opacity=".28"/>
<circle cx="104" cy="66" r="1.6" fill="#fff" opacity=".2"/>
<circle cx="54" cy="96" r="1.6" fill="#fff" opacity=".18"/>
${bust(246, 214, 1.28, "#F3E1BD", { collar: "#2F6F5E" })}
<rect x="258" y="150" width="62" height="42" rx="4" fill="#2F6F5E"/>
<rect x="264" y="158" width="36" height="3" rx="1.5" fill="#F3E1BD" opacity=".85"/>
<rect x="264" y="166" width="44" height="3" rx="1.5" fill="#F3E1BD" opacity=".55"/>
<rect x="264" y="174" width="28" height="3" rx="1.5" fill="#F3E1BD" opacity=".55"/>
<circle cx="262" cy="168" r="7" fill="${SKIN}"/>
</svg>`.trim(),

  /* 小像：用于教练卡落款 */
  mini: `<svg class="ip-svg" viewBox="0 0 120 130" role="img" aria-label="许寻"><circle cx="60" cy="66" r="56" fill="#F3E1BD" opacity=".22"/>${bust(60, 128, 0.95, "#2F6F5E", { collar: "#F3E1BD" })}</svg>`,

  /* 六个「职业状态」现场 + 一个通用现场 Q */
  scenes: {
    /* R 现实型：工作台 —— 工具墙、半成品柜子、工装 */
    R: scene(`
<rect width="320" height="200" rx="16" fill="#16131F"/>
<circle cx="264" cy="44" r="50" fill="#2E2743" opacity=".55"/>
<rect x="18" y="22" width="120" height="88" rx="8" fill="#221C31"/>
<g stroke="#3D8A74" stroke-width="4" fill="none" stroke-linecap="round">
<path d="M40 40v20"/><path d="M40 40l5-6"/><path d="M40 40l-5-6"/>
<rect x="64" y="40" width="20" height="12" rx="2" fill="#3D8A74" stroke="none"/>
<path d="M104 40v24"/><path d="M104 52h12"/>
</g>
<rect x="30" y="84" width="96" height="4" rx="2" fill="#2E2743"/>
<rect x="36" y="68" width="10" height="16" rx="2" fill="#3D8A74"/>
<rect x="52" y="72" width="10" height="12" rx="2" fill="#C9694A"/>
${bust(212, 168, 1.0, "#2F6F5E", { collar: "#F3E1BD" })}
${arm(184, 100, 152, 146, 166, 118, "#2F6F5E")}
<rect y="150" width="320" height="50" fill="#221C31"/>
<rect x="96" y="110" width="92" height="40" rx="3" fill="#C9694A"/>
<rect x="96" y="110" width="92" height="7" rx="3" fill="#B4533A"/>
<path d="M118 117v33 M142 117v33 M166 117v33" stroke="#B4533A" stroke-width="2" opacity=".55"/>
<rect x="52" y="160" width="34" height="5" rx="2" fill="#3D8A74"/>
<rect x="206" y="158" width="34" height="5" rx="2" fill="#3D8A74"/>
`),

    /* I 研究型：实验台 —— 架子上的器皿、显微镜、实验记录 */
    I: scene(`
<rect width="320" height="200" rx="16" fill="#16131F"/>
<circle cx="44" cy="40" r="42" fill="#2E2743" opacity=".55"/>
<rect x="188" y="26" width="116" height="5" rx="2" fill="#2E2743"/>
<path d="M206 26l8-16h14l8 16z" fill="#3D8A74" opacity=".85"/>
<rect x="250" y="10" width="7" height="16" rx="2" fill="#F3E1BD" opacity=".8"/>
<rect x="264" y="6" width="7" height="20" rx="2" fill="#C9694A" opacity=".8"/>
<g stroke="#3D8A74" stroke-width="2" fill="none" opacity=".65">
<circle cx="34" cy="70" r="7"/><circle cx="56" cy="54" r="4.5"/><circle cx="52" cy="86" r="4.5"/>
<path d="M40 65l12-8"/><path d="M38 76l10 6"/>
</g>
${bust(104, 168, 1.0, "#EFE6D2", { collar: "#F3E1BD" })}
${arm(130, 100, 160, 142, 146, 126, "#EFE6D2")}
<rect y="150" width="320" height="50" fill="#221C31"/>
<rect x="212" y="142" width="58" height="8" rx="4" fill="#2E2743"/>
<rect x="236" y="90" width="10" height="54" rx="5" fill="#2E2743"/>
<path d="M246 98q22 0 22 24" stroke="#2E2743" stroke-width="8" fill="none"/>
<rect x="228" y="72" width="24" height="14" rx="4" fill="#3D8A74"/>
<rect x="238" y="54" width="8" height="20" rx="4" fill="#2E2743"/>
<rect x="60" y="140" width="58" height="9" rx="3" fill="#2E2743"/>
<rect x="68" y="112" width="6" height="28" fill="#3D8A74"/>
<rect x="80" y="112" width="6" height="28" fill="#C9694A"/>
<rect x="92" y="112" width="6" height="28" fill="#3D8A74"/>
`),

    /* A 艺术型：夜里的工作室 —— 草图墙、台灯、耳机、速写本 */
    A: scene(`
<rect width="320" height="200" rx="16" fill="#16131F"/>
<circle cx="266" cy="70" r="60" fill="#C9694A" opacity=".14"/>
<rect x="22" y="24" width="58" height="42" rx="2" fill="#F3E1BD" opacity=".9"/>
<rect x="90" y="32" width="44" height="34" rx="2" fill="#F3E1BD" opacity=".65"/>
<rect x="38" y="74" width="60" height="36" rx="2" fill="#F3E1BD" opacity=".5"/>
<circle cx="51" cy="24" r="3" fill="#C9694A"/><circle cx="112" cy="32" r="3" fill="#C9694A"/><circle cx="68" cy="74" r="3" fill="#C9694A"/>
${bust(168, 168, 1.0, "#F3E1BD", { collar: "#C9694A" })}
<path d="M150 58q18-30 36 0" stroke="#2E2743" stroke-width="5" fill="none" stroke-linecap="round"/>
<rect x="146" y="58" width="8" height="16" rx="3" fill="#2E2743"/>
<rect x="182" y="58" width="8" height="16" rx="3" fill="#2E2743"/>
${arm(196, 102, 224, 142, 214, 124, "#F3E1BD")}
<rect y="150" width="320" height="50" fill="#221C31"/>
<path d="M278 150v-38" stroke="#2E2743" stroke-width="6" stroke-linecap="round"/>
<path d="M262 112h32l-8-22h-16z" fill="#F3E1BD"/>
<circle cx="278" cy="96" r="24" fill="#C9694A" opacity=".22"/>
<rect x="216" y="140" width="52" height="12" rx="2" fill="#F3E1BD"/>
<rect x="222" y="128" width="40" height="12" rx="2" fill="#F3E1BD" opacity=".8"/>
`),

    /* S 社会型：对话的桌前 —— 一个人在听，一个人背对着你 */
    S: scene(`
<rect width="320" height="200" rx="16" fill="#16131F"/>
<rect x="24" y="26" width="84" height="66" rx="6" fill="#2E2743"/>
<rect x="30" y="32" width="34" height="54" fill="#3D8A74" opacity=".5"/>
<rect x="68" y="32" width="34" height="54" fill="#3D8A74" opacity=".3"/>
<rect y="150" width="320" height="50" fill="#221C31"/>
${bust(104, 168, 1.0, "#F3E1BD", { collar: "#2F6F5E" })}
${arm(130, 100, 158, 146, 146, 128, "#F3E1BD")}
<circle cx="244" cy="124" r="24" fill="#2A2338"/>
<path d="M198 168Q202 140 244 138Q286 140 290 168 Z" fill="#3D8A74"/>
<rect x="168" y="142" width="16" height="12" rx="3" fill="#C9694A"/>
`),

    /* E 企业型：会议室 —— 白板前的陈述，前景是听众 */
    E: scene(`
<rect width="320" height="200" rx="16" fill="#16131F"/>
<rect x="176" y="24" width="124" height="88" rx="6" fill="#F3E1BD"/>
<rect x="192" y="76" width="14" height="24" fill="#3D8A74"/>
<rect x="212" y="62" width="14" height="38" fill="#3D8A74" opacity=".8"/>
<rect x="232" y="48" width="14" height="52" fill="#C9694A"/>
<path d="M190 100h100" stroke="#2E2743" stroke-width="2" opacity=".35"/>
<path d="M190 42l70 14" stroke="#C9694A" stroke-width="3" stroke-linecap="round"/>
${bust(96, 168, 1.0, "#3D8A74", { collar: "#F3E1BD" })}
${arm(122, 98, 176, 86, 148, 78, "#3D8A74")}
<circle cx="212" cy="150" r="14" fill="#2F6F5E"/>
<path d="M188 200q2-26 24-26 22 0 24 26z" fill="#2F6F5E"/>
<circle cx="262" cy="152" r="13" fill="#3D8A74" opacity=".85"/>
<path d="M240 200q2-24 22-24 20 0 22 24z" fill="#3D8A74" opacity=".85"/>
`),

    /* C 常规型：办公位 —— 排序好的文件夹、双屏表格、台账 */
    C: scene(`
<rect width="320" height="200" rx="16" fill="#16131F"/>
<rect x="22" y="24" width="84" height="6" rx="2" fill="#2E2743"/>
<rect x="28" y="8" width="12" height="16" fill="#3D8A74"/>
<rect x="44" y="10" width="12" height="14" fill="#C9694A"/>
<rect x="60" y="6" width="12" height="18" fill="#F3E1BD" opacity=".8"/>
<rect x="76" y="12" width="12" height="12" fill="#3D8A74" opacity=".7"/>
${bust(84, 168, 1.0, "#F3E1BD", { collar: "#2F6F5E" })}
<rect x="150" y="66" width="64" height="52" rx="4" fill="#2E2743"/>
<rect x="155" y="71" width="54" height="42" rx="2" fill="#1B2430"/>
<path d="M160 78h44 M160 86h44 M160 94h30 M160 102h38" stroke="#3D8A74" stroke-width="3" opacity=".8" stroke-linecap="round"/>
<rect x="222" y="76" width="72" height="52" rx="4" fill="#2E2743"/>
<rect x="227" y="81" width="62" height="42" rx="2" fill="#1B2430"/>
<path d="M232 88h50 M232 96h32 M232 104h42" stroke="#3D8A74" stroke-width="3" opacity=".8" stroke-linecap="round"/>
<rect y="150" width="320" height="50" fill="#221C31"/>
<rect x="188" y="130" width="22" height="20" rx="2" fill="#F3E1BD"/>
<rect x="214" y="136" width="10" height="14" rx="2" fill="#C9694A"/>
<rect x="260" y="140" width="34" height="10" rx="2" fill="#F3E1BD" opacity=".85"/>
`),

    /* Q 通用现场：桌前的日常 */
    Q: scene(`
<rect width="320" height="200" rx="16" fill="#16131F"/>
<circle cx="270" cy="48" r="44" fill="#2E2743" opacity=".5"/>
${bust(160, 168, 1.0, "#F3E1BD", { collar: "#3D8A74" })}
${arm(190, 100, 218, 142, 206, 124, "#F3E1BD")}
<rect y="150" width="320" height="50" fill="#221C31"/>
<rect x="220" y="134" width="52" height="16" rx="2" fill="#F3E1BD"/>
<rect x="226" y="124" width="40" height="12" rx="2" fill="#F3E1BD" opacity=".7"/>
<rect x="66" y="140" width="20" height="14" rx="3" fill="#C9694A"/>
<rect x="104" y="140" width="40" height="4" rx="2" fill="#3D8A74"/>
`),
  },
};

export default { IP, ART };
