# 职业兴趣探索（RIASEC 六型）· 中文本土化内测项目

> **A Chinese-localised RIASEC vocational-interest instrument, built as an open research project.**
> 题目改编自美国劳工部 O\*NET® Interest Profiler；连续施测（68 题，每题一个工作现场）、本地计分、方法学公开、逐题可溯源。
> 当前阶段：**研究性内测**，样本收集中，尚未建立正式常模，不开展经营性业务。

🌐 **在线体验**：<https://jace-kin.github.io/riasec-zh/>
📦 **源码**：<https://github.com/Jace-Kin/riasec-zh>

```bash
npm run build          # 构建：单文件测评页 + 静态站点
npm test               # 全部校验：112 项链路断言 + 269 项站点断言 + 题库封印 + 违禁词扫描
npm run analyze:demo   # 用合成数据跑一遍分析管线（α / item-total / 重测 / EFA + 平行分析）
```

| 产物 | 说明 |
|---|---|
| `dist/riasec-zh-v1.0.0.html` | **单文件测评页**（80 KB，零外部依赖，双击即跑，可单独分享） |
| `dist-site/` | **完整静态站点**（首页 / 方法学 / 测评落地页 / 关于 / 隐私 / 条款 / 404 + sitemap + robots） |
| `reports/` | 样本分析产物（分析报告 / 题目统计 / 参照分布 / 作答质量标记） |

---

## English summary

A Chinese-localised vocational-interest instrument (RIASEC) built as an **open, methodologically transparent research project**.

- **Item bank**: 60 scored items + 8 response-quality items, adapted from the **O\*NET® Interest Profiler** (USDOL/ETA) under the O\*NET Tools Developer License — activity domains preserved, stems independently rewritten for a Chinese occupational context (no line-by-line translation).
- **Delivery**: six levels organised by *life theme* rather than by RIASEC dimension, so that same-dimension items are never answered in a block (which would inflate that dimension via response-set effects).
- **Scoring**: fully client-side — no backend, no data leaves the browser.
- **Transparency**: the methodology page publishes the source, the licensing position, the **current honest state** of reliability/validity work (including "not yet started"), and the known limitations.
- **Guards**: the build fails if item stems are narrative-ified, if the item bank changes without a version bump, or if forbidden terms (other parties' trademarks, clinical language, unsubstantiated accuracy claims) appear in public copy.
- **Not** a diagnostic instrument, **not** career counselling, **not** usable for hiring decisions.

Licensing: code under MIT; adapted item content under the O\*NET Tools Developer License — see [NOTICE](NOTICE).

---

## 文档索引

### 战略与决策
| 文档 | 内容 |
|---|---|
| [career-assessment-plan.md](career-assessment-plan.md) | 全网调研与完整战略（12 章）：测评谱系、竞品、合规、计分引擎、职业推荐引擎、技术架构、路线图 |
| [落地方案-零主体免费验证版.md](落地方案-零主体免费验证版.md) | **零主体、零付费**的 4 周验证期执行方案 |
| [P0-执行清单.md](P0-执行清单.md) | 逐周任务、验收标准、每周自检 |
| [设计对齐-风变IDP交互模式.md](设计对齐-风变IDP交互模式.md) | 对标「风变人生设计」的调研与设计规格：方法论溯源、效度证据链、8 条边界规则、10 条警戒线 |
| [docs/美术IP-许寻.md](docs/美术IP-许寻.md) | 原创美术 IP「许寻」与六类工作现场插画的设定、视觉规范、场景化答题与边界 |

### 合规
| 文档 | 内容 |
|---|---|
| [M0-1-题目版权与许可路线决策书.md](M0-1-题目版权与许可路线决策书.md) | 逐量表的题目来源与许可路径、禁用词表、创作证据链、发版前检查表 |
| [M0-2-GB45253-适用性判定与表述规范.md](M0-2-GB45253-适用性判定与表述规范.md) | 国标适用性判定（路径 A/B）、禁用词表、逐条销项自评表 |

### 执行
| 文档 | 内容 |
|---|---|
| [docs/问卷平台建卷说明书.md](docs/问卷平台建卷说明书.md) | 平台选型、建卷步骤、导出列名对齐、三个常见坑 |
| [docs/专家评审邀约包.md](docs/专家评审邀约包.md) | 邀约文案、逐题评审表、附录 A.2 正式效度检验对接 |
| [docs/部署说明.md](docs/部署说明.md) | 零主体托管路径、未来境内零改动迁移、发布前检查清单 |

---

## 目录结构

```
content/riasec-zh/v1.0.0/     题库、主题、报告模板、改编对照表、内容封印
src/app.template.html          单文件测评页模板
site/                          站点：layout + pages + assets
tools/                         构建 / 测试 / 分析 / 封印 / 扫描 / 导出
docs/                          执行类文档
```

> `.research/`（O\*NET 官方 PDF 与一次性抓取脚本）**不纳入版本库**；用
> `node tools/fetch-onet-ip.mjs` 可在本地重新拉取。

---

## 三条不可破的规则

1. **题干不可被剧情化改写** —— 改变题目结构与所测构念就不再是同一把尺（题目层面收敛 r≈.17，预测绩效反而更差）。构建期校验，不通过直接失败。
2. **改了题干必须提升版本并重建常模** —— 题库内容与版本号绑定（封印机制），且须对外披露分数可比性程度。
3. **结果页必须写清它没告诉你什么** —— 能力、行业现实、终点、变化；并且不得用于招聘录用决策。

---

## 为什么开源

- **方法学要能被检验。** 一份测评声称"专业"，最直接的检验方式就是让所有人看到它的题目、算法、样本构成与局限，然后自己去重算。我们把 α、item-total、EFA 都写成了可复现的脚本。
- **中文职业测量工具的公共品稀缺。** 商业量表要么授权成本高、限制多，要么只能在特定职业场景用；中文语境的兴趣测量与常模几乎空白。
- **护城河不在题目上。** 题目可以被人照抄——**真正难复制的是常模、信效度数据、职业任务库和这套工程约束**。公开题目不损害这件事。

**参与方式**：最直接的是**样本**与**专业评审**——我们正缺这两样（见 [P0-执行清单](P0-执行清单.md)）。代码层面的 issue 与 PR 也欢迎。

---

## 授权

代码、构建脚本、界面、报告文案与文档采用 **MIT**（见 [LICENSE](LICENSE)）。

测评题目的授权与署名见 **[NOTICE](NOTICE)**——含 O\*NET Tools Developer License 所要求的署名、
改动说明、非背书声明与责任限制。

> 题目改编自 **O\*NET® Interest Profiler**（美国劳工部 USDOL/ETA 开发）。
> **USDOL/ETA has not approved, endorsed, or tested these modifications.**
> O\*NET® is a trademark of USDOL/ETA.
> 本项目与 USDOL/ETA 无隶属、授权或背书关系。

---

## 重要声明

- 本项目**不是**心理测评，**不提供任何诊断**，不能替代精神科医师或心理咨询师的意见。
- 测评结果**不得**用于招聘录用、晋升或淘汰决策。
- 当前**尚无正式常模**，结果只与使用者自身比较，不与任何人群比较。
- 正式常模建立前，本项目为**研究性内测**，不提供付费服务。
