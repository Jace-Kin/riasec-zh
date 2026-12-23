/**
 * 美术 IP「小灯」与扁平矢量插画 v1.0.0
 *
 * 这是**原创**角色与插画（不复制任何第三方角色、插画或案例库）。
 * 全部为内联 SVG，零外部资源，随单文件测评页一起分发。
 *
 * 角色设定
 *   名字：小灯
 *   身份：一盏会走路的小提灯，你的同路人
 *   一句话：灯只照见下一步，路还是你自己走。
 *   性格：话不多，不替你做决定；你走，他照。
 *   视觉：暖色灯罩 + 夜色提手与短腿 + 两点眼睛；光晕是暖橙，灯身是米白。
 *
 * 出现位置
 *   引导页 hero（ART.hero）/ 关卡开场页（ART.levels[code]）/
 *   关卡结束页（ART.mini + IP.doneLines）/ 结果页教练开场（ART.mini）
 *
 * 边界
 *   剧情只出现在**关卡边界**（开场 / 结束）与**结果层**；
 *   题干保持标准化陈述，构建期守卫（guardNoNarrative）继续生效。
 */

/* 小灯本体（坐标系 0..120 × 0..150） */
const DENG = `
<circle cx="60" cy="82" r="54" fill="#C9694A" opacity=".12"/>
<path d="M60 14v12" stroke="#2E2743" stroke-width="5" stroke-linecap="round"/>
<path d="M38 34Q60 14 82 34" fill="none" stroke="#2E2743" stroke-width="5" stroke-linecap="round"/>
<rect x="34" y="32" width="52" height="12" rx="6" fill="#2E2743"/>
<rect x="26" y="42" width="68" height="70" rx="20" fill="#F3E1BD" stroke="#2E2743" stroke-width="5"/>
<circle cx="47" cy="72" r="4.5" fill="#2E2743"/>
<circle cx="73" cy="72" r="4.5" fill="#2E2743"/>
<path d="M52 84q8 7 16 0" fill="none" stroke="#2E2743" stroke-width="4.5" stroke-linecap="round"/>
<circle cx="36" cy="82" r="5" fill="#C9694A" opacity=".28"/>
<circle cx="84" cy="82" r="5" fill="#C9694A" opacity=".28"/>
<rect x="40" y="110" width="40" height="9" rx="4.5" fill="#2E2743"/>
<path d="M50 119v11" stroke="#2E2743" stroke-width="5" stroke-linecap="round"/>
<path d="M70 119v11" stroke="#2E2743" stroke-width="5" stroke-linecap="round"/>
<path d="M42 130h16" stroke="#2E2743" stroke-width="5" stroke-linecap="round"/>
<path d="M62 130h16" stroke="#2E2743" stroke-width="5" stroke-linecap="round"/>
`.trim();

function dengAt(x, y, s) {
  return `<g transform="translate(${x} ${y}) scale(${s})">${DENG}</g>`;
}

function scene(inner) {
  return `<svg class="art" viewBox="0 0 320 170" role="img" aria-hidden="true">${inner}</svg>`;
}

/** 角色台词与叙事文本（固定文本，不随作答变化） */
export const IP = {
  name: "小灯",
  role: "你的同路人",
  tagline: "灯只照见下一步，路还是你自己走。",
  intro: "我是小灯。接下来的六段路，我照亮，你走。",
  /** 关卡开场：小灯在门口说的一句 */
  levelLines: {
    T1: "第一段路，从你做过的事开始。照实走就行。",
    T2: "重复的日子里，藏着最多的线索。今天只看平常。",
    T3: "换个地方，感受会变。想想那个让你自在的角落。",
    T4: "没有答案的时候，人最容易露出本来的样子。慢慢选。",
    T5: "路要走得远，总得和人打交道。想想你愿意靠近谁。",
    T6: "最后一段。灯还亮着，看看你愿意把时间放在哪儿。",
  },
  /** 关卡结束：小灯的一句话（固定文本，不解读个人作答） */
  doneLines: {
    T1: "灯亮了一格。你回头看，第一段路已经在脚下了。",
    T2: "灯又亮了一格。重复里看见的东西，往往最真实。",
    T3: "灯又亮了一格。你心里大概有了一个想待的地方。",
    T4: "灯又亮了一格。难题面前的选择，也是一种偏好。",
    T5: "灯又亮了一格。你开始看清自己愿意靠近谁。",
    T6: "六段路走完了。灯照见的是你脚下的形状，不是终点。",
  },
  resultLine: "六段路走完了。下面这段，我照着你的作答，替你念出来。",
};

export const ART = {
  /* 引导页 hero：小灯站在路的起点，前面还有五个光点 */
  hero: `
<svg class="art art-hero" viewBox="0 0 380 210" role="img" aria-label="小灯站在六段路的起点">
<g fill="#fff" opacity=".35">
<circle cx="36" cy="26" r="1.6"/><circle cx="118" cy="14" r="1.2"/><circle cx="262" cy="24" r="1.6"/>
<circle cx="332" cy="44" r="1.2"/><circle cx="356" cy="16" r="1"/>
</g>
<path d="M40 190C96 166 128 182 168 156S224 130 250 132 312 104 356 88" fill="none" stroke="#3D8A74" stroke-width="3" stroke-dasharray="1 12" stroke-linecap="round" opacity=".8"/>
<circle cx="356" cy="88" r="18" fill="#C9694A" opacity=".25"/>
<circle cx="356" cy="88" r="7" fill="#C9694A"/>
<circle cx="148" cy="168" r="4" fill="#3D8A74" opacity=".7"/>
<circle cx="214" cy="140" r="4" fill="#3D8A74" opacity=".7"/>
<circle cx="286" cy="118" r="4" fill="#3D8A74" opacity=".7"/>
<circle cx="320" cy="104" r="4" fill="#3D8A74" opacity=".7"/>
${dengAt(14, 82, 0.74)}
</svg>`.trim(),

  /* 小灯头像（用于教练卡 / 关卡结束 / 对话行） */
  mini: `<svg class="ip-svg" viewBox="0 0 120 150" role="img" aria-label="小灯">${DENG}</svg>`,

  /* 六个关卡场景（扁平矢量，统一画框 320×170） */
  levels: {
    /* 起点：一扇门、光铺出来、三枚脚印 */
    T1: scene(`
<rect width="320" height="170" rx="16" fill="#16131F"/>
<circle cx="250" cy="34" r="52" fill="#2E2743" opacity=".55"/>
<rect y="126" width="320" height="44" fill="#221C31"/>
<path d="M128 126L74 170h156l-24-44z" fill="#C9694A" opacity=".18"/>
<rect x="120" y="30" width="86" height="96" rx="8" fill="#2F6F5E"/>
<rect x="130" y="40" width="66" height="76" rx="4" fill="#F3E1BD"/>
<circle cx="186" cy="82" r="4" fill="#2E2743"/>
<ellipse cx="150" cy="138" rx="8" ry="4" fill="#3D8A74" opacity=".85" transform="rotate(-10 150 138)"/>
<ellipse cx="176" cy="146" rx="8" ry="4" fill="#3D8A74" opacity=".6" transform="rotate(-10 176 146)"/>
<ellipse cx="204" cy="156" rx="8" ry="4" fill="#3D8A74" opacity=".4" transform="rotate(-10 204 156)"/>
${dengAt(14, 64, 0.5)}
`),

    /* 日常：书桌、杯子、时钟、日程本 */
    T2: scene(`
<rect width="320" height="170" rx="16" fill="#16131F"/>
<rect y="126" width="320" height="44" fill="#221C31"/>
<rect x="44" y="108" width="232" height="10" rx="5" fill="#2E2743"/>
<rect x="60" y="118" width="10" height="44" fill="#2E2743"/>
<rect x="250" y="118" width="10" height="44" fill="#2E2743"/>
<circle cx="240" cy="56" r="26" fill="#F3E1BD"/>
<circle cx="240" cy="56" r="26" fill="none" stroke="#2E2743" stroke-width="4"/>
<path d="M240 56V42" stroke="#2E2743" stroke-width="4" stroke-linecap="round"/>
<path d="M240 56h13" stroke="#2E2743" stroke-width="4" stroke-linecap="round"/>
<rect x="86" y="82" width="30" height="26" rx="5" fill="#2F6F5E"/>
<path d="M116 90h7a9 9 0 0 1 0 18h-7" fill="none" stroke="#2F6F5E" stroke-width="4"/>
<path d="M96 74q5-8 0-16" fill="none" stroke="#F3E1BD" stroke-width="3" stroke-linecap="round" opacity=".5"/>
<rect x="140" y="94" width="78" height="14" rx="3" fill="#3D8A74"/>
<rect x="146" y="78" width="66" height="16" rx="3" fill="#F3E1BD"/>
<circle cx="70" cy="96" r="8" fill="#C9694A"/>
${dengAt(14, 64, 0.5)}
`),

    /* 环境：窗、植物、台灯 */
    T3: scene(`
<rect width="320" height="170" rx="16" fill="#16131F"/>
<rect y="130" width="320" height="40" fill="#221C31"/>
<rect x="50" y="26" width="112" height="92" rx="8" fill="#2E2743"/>
<rect x="58" y="34" width="42" height="76" fill="#3D8A74" opacity=".55"/>
<rect x="112" y="34" width="42" height="76" fill="#3D8A74" opacity=".35"/>
<rect x="102" y="30" width="4" height="84" fill="#16131F"/>
<rect x="54" y="68" width="104" height="4" fill="#16131F"/>
<path d="M206 130v-34" stroke="#2F6F5E" stroke-width="4"/>
<path d="M206 104c-20-4-26-18-26-32 18 2 26 16 26 32z" fill="#3D8A74"/>
<path d="M206 110c22-6 28-20 28-34-18 2-28 16-28 34z" fill="#2F6F5E"/>
<rect x="190" y="126" width="32" height="26" rx="4" fill="#C9694A"/>
<path d="M256 130h44" stroke="#2E2743" stroke-width="6" stroke-linecap="round"/>
<path d="M278 130V90" stroke="#2E2743" stroke-width="5" stroke-linecap="round"/>
<circle cx="278" cy="78" r="22" fill="#C9694A" opacity=".2"/>
<path d="M262 90h32l-6-22h-20z" fill="#F3E1BD"/>
${dengAt(14, 64, 0.5)}
`),

    /* 难题：一团纠缠的线 + 一个问号 */
    T4: scene(`
<rect width="320" height="170" rx="16" fill="#16131F"/>
<rect y="130" width="320" height="40" fill="#221C31"/>
<path d="M92 50c30-24 68 2 52 30-14 22-54 22-68 0-12-20 10-40 32-40 32 0 54 28 38 56-14 22-54 24-76 8" fill="none" stroke="#2F6F5E" stroke-width="6" stroke-linecap="round"/>
<circle cx="74" cy="104" r="7" fill="#C9694A"/>
<text x="228" y="102" font-family="sans-serif" font-size="56" font-weight="700" fill="#3D8A74" opacity=".85">?</text>
${dengAt(14, 64, 0.5)}
`),

    /* 与人：两个人和两个对话框 */
    T5: scene(`
<rect width="320" height="170" rx="16" fill="#16131F"/>
<rect y="132" width="320" height="38" fill="#221C31"/>
<circle cx="104" cy="76" r="22" fill="#F3E1BD"/>
<path d="M64 132c0-26 18-40 40-40s40 14 40 40z" fill="#2F6F5E"/>
<circle cx="216" cy="76" r="22" fill="#F3E1BD"/>
<path d="M176 132c0-26 18-40 40-40s40 14 40 40z" fill="#C9694A"/>
<rect x="120" y="22" width="70" height="36" rx="12" fill="#F3E1BD"/>
<path d="M132 58l-6 12v-12z" fill="#F3E1BD"/>
<g fill="#2E2743"><circle cx="140" cy="40" r="3"/><circle cx="155" cy="40" r="3"/><circle cx="170" cy="40" r="3"/></g>
<rect x="196" y="36" width="58" height="30" rx="11" fill="#3D8A74"/>
<path d="M236 66l4 12 6-12z" fill="#3D8A74"/>
<g fill="#F3E1BD"><circle cx="213" cy="51" r="3"/><circle cx="225" cy="51" r="3"/><circle cx="237" cy="51" r="3"/></g>
${dengAt(12, 66, 0.5)}
`),

    /* 投入：山、旗与日出 */
    T6: scene(`
<rect width="320" height="170" rx="16" fill="#16131F"/>
<circle cx="252" cy="44" r="24" fill="#C9694A" opacity=".85"/>
<path d="M0 140L84 66l58 74z" fill="#2E2743"/>
<path d="M96 140l84-92 92 92z" fill="#221C31"/>
<path d="M180 48l-34 92h68z" fill="#2F6F5E" opacity=".45"/>
<path d="M180 48V12" stroke="#F3E1BD" stroke-width="4" stroke-linecap="round"/>
<path d="M180 16l24 9-24 9z" fill="#C9694A"/>
<rect y="140" width="320" height="30" fill="#221C31"/>
${dengAt(14, 68, 0.5)}
`),
  },
};

/** 关卡标识 → 图片键（目前一一对应，留出解耦） */
export const LEVEL_ART = { T1: "T1", T2: "T2", T3: "T3", T4: "T4", T5: "T5", T6: "T6" };

export default { IP, ART, LEVEL_ART };
