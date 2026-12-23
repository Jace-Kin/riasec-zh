#!/usr/bin/env python
"""RIASEC 中文版 · 样本分析管线

    python tools/analyze.py --data data/responses.csv [--retest data/retest.csv]

只依赖 numpy（其余全部用标准库），可在任何装了 numpy 的机器上直接跑。

产出
    reports/analysis-report.md      人读的分析报告
    reports/item-stats.csv          每题的统计量与修订建议
    reports/norm.json               初版参照分布（可直接回填 items.json 的 norm 字段）
    reports/quality.csv             作答质量标记（保留全部样本，不静默剔除）

设计原则
    - 样本质量标记与统计结论分开：先标质量，再按预设规则分析，剔除规则事先写死，不事后挑数据
    - n 较小时所有比率给置信区间，不只给点估计
    - 常模只是"参照分布"，不是"人群百分位"，输出里必须带 N 与采集时间
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import os
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path

import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parent.parent


def _under(base: Path, target: Path) -> bool:
    """target 是否位于 base 之内（防止 ../ 逃逸）。"""
    try:
        target.relative_to(base)
        return True
    except ValueError:
        return False


def safe_write_path(base: Path, filename: str) -> Path:
    """输出文件必须落在 base 目录之内，且 filename 必须是纯文件名。"""
    if os.path.basename(filename) != filename:
        raise SystemExit(f"拒绝：输出文件名必须是纯文件名，收到 {filename!r}")
    base_abs = Path(base).resolve()
    target = (base_abs / filename).resolve()
    if not _under(base_abs, target):
        raise SystemExit(f"拒绝写出到 {base_abs} 之外：{target}")
    return target


def resolve_outdir(raw) -> Path:
    """把 --outdir 规范化：拒绝含 '..' 的路径，解析为绝对路径并确保存在。"""
    parts = Path(str(raw)).parts
    if ".." in parts:
        raise SystemExit(f"拒绝：输出目录不得包含 '..'：{raw}")
    d = Path(str(raw)).expanduser().resolve()
    d.mkdir(parents=True, exist_ok=True)
    return d


def safe_content_file(p) -> Path:
    """只允许改写项目 content/ 目录内的题库文件。"""
    target = Path(p).resolve()
    if not _under((PROJECT_ROOT / "content").resolve(), target):
        raise SystemExit(f"拒绝改写 content/ 之外的题库文件：{target}")
    return target


def safe_data_file(p) -> Path:
    """只允许在项目 data/ 目录内写文件（合成数据与真实样本都属敏感资产）。"""
    target = Path(p).resolve()
    if not _under((PROJECT_ROOT / "data").resolve(), target):
        raise SystemExit(f"拒绝写出到 data/ 之外：{target}")
    return target

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ITEMS_PATH = os.path.join(ROOT, "content", "riasec-zh", "v1.0.0", "items.json")
CST = timezone(timedelta(hours=8))


# ---------------------------------------------------------------- 输入
def read_csv(path):
    """读 CSV，自动去 BOM，兼容 UTF-8 与 GBK。"""
    for enc in ("utf-8-sig", "gbk", "utf-8"):
        try:
            with open(path, "r", encoding=enc, newline="") as f:
                return list(csv.reader(f))
        except UnicodeDecodeError:
            continue
    raise SystemExit(f"无法解码文件：{path}")


def load_wide(path, item_ids, id_col_candidates, order_hint=None):
    """宽表：每行一个被试，列为题目。

    对齐策略（依次尝试）：
      1. 表头与题目 id 精确匹配 → 用匹配到的列（允许只含部分题目，例如只有 60 道计分题）
      2. 无精确匹配 → 按问卷顺序位置对齐（顺序由 order_hint 提供）
    返回 (ids, 矩阵, 实际存在的题目 id 列表)。
    """
    rows = read_csv(path)
    if not rows:
        raise SystemExit(f"空文件：{path}")
    header = [h.strip() for h in rows[0]]

    id_idx = None
    for cand in id_col_candidates:
        for i, h in enumerate(header):
            if h.lower() == cand.lower():
                id_idx = i
                break
        if id_idx is not None:
            break

    data_cols = [i for i in range(len(header)) if i != id_idx] if id_idx is not None \
        else list(range(len(header)))

    # ① 精确匹配
    col_to_item = {i: header[i] for i in data_cols if header[i] in item_ids}
    if not col_to_item:
        # ② 位置对齐
        hint = order_hint or item_ids
        seq = data_cols[: len(hint)]
        if len(seq) < len(hint):
            raise SystemExit(
                f"表头只有 {len(data_cols)} 列，少于题目数 {len(hint)}；"
                "请确认导出是否完整。"
            )
        col_to_item = {c: it for c, it in zip(seq, hint)}

    cols = [col_to_item[i] for i in sorted(col_to_item)]
    col_pos = {it: j for j, it in enumerate(cols)}

    ids, matrix = [], []
    for r in rows[1:]:
        if not any(x.strip() for x in r):
            continue
        vals = np.full(len(cols), np.nan)
        for it, j in col_pos.items():
            c = None
            for c_i, it_i in col_to_item.items():
                if it_i == it:
                    c = c_i
                    break
            if c is None or c >= len(r):
                continue
            raw = r[c].strip()
            if raw == "":
                continue
            try:
                vals[j] = float(raw)
            except ValueError:
                pass
        if np.all(np.isnan(vals)):
            continue
        rid = r[id_idx].strip() if id_idx is not None and id_idx < len(r) else f"r{len(ids)+1}"
        ids.append(rid)
        matrix.append(vals)

    return ids, np.array(matrix, dtype=float), cols


# ---------------------------------------------------------------- 统计
def cronbach_alpha(X):
    """X: n×k 完整数据。Cronbach's α = k/(k-1) * (1 - Σσ²i / σ²tot)。"""
    if X.shape[0] < 3 or X.shape[1] < 2:
        return float("nan"), float("nan")
    item_var = X.var(axis=0, ddof=1).sum()
    tot_var = X.sum(axis=1).var(ddof=1)
    if tot_var <= 0:
        return float("nan"), float("nan")
    k = X.shape[1]
    a = k / (k - 1) * (1 - item_var / tot_var)
    # α 的近似 95% CI（Feldman & Schumann 风格）
    n = X.shape[0]
    se = math.sqrt(max(k / (k - 1) ** 2 * (k * a - (k - 1) * a * a), 1e-12) / (n - 1))
    return a, 1.96 * se


def pearson(x, y):
    m = ~(np.isnan(x) | np.isnan(y))
    x, y = x[m], y[m]
    if len(x) < 4:
        return float("nan"), 0
    if x.std() == 0 or y.std() == 0:
        return float("nan"), len(x)
    return float(np.corrcoef(x, y)[0, 1]), len(x)


def r_with_ci(r, n, conf=0.95):
    """相关系数的 Fisher z 置信区间。"""
    if not np.isfinite(r) or n < 5 or abs(r) >= 1:
        return (float("nan"), float("nan"))
    z = 0.5 * math.log((1 + r) / (1 - r))
    se = 1 / math.sqrt(n - 3)
    zc = {0.95: 1.96, 0.90: 1.645}[conf]
    lo, hi = z - zc * se, z + zc * se
    return (math.tanh(lo), math.tanh(hi))


def corrected_item_total(X):
    """每题与其余题之和的相关（校正 item-total 相关）。"""
    k = X.shape[1]
    out = np.full(k, np.nan)
    for i in range(k):
        rest = np.delete(X, i, axis=1).sum(axis=1)
        out[i], _ = pearson(X[:, i], rest)
    return out


def varimax(L, tol=1e-5, max_iter=300):
    L = np.asarray(L, dtype=float)
    p, k = L.shape
    R = np.eye(k)
    d = 0.0
    for _ in range(max_iter):
        d_old = d
        Ls = L @ R
        u, s, vt = np.linalg.svd(L.T @ (Ls ** 3 - (1.0 / p) * Ls @ np.diag(np.diag(L.T @ Ls))))
        R = u @ vt
        d = s.sum()
        if d_old != 0 and abs(d - d_old) / d < tol:
            break
    return L @ R, R


def parallel_analysis(X, n_sim=500, pct=95, seed=20261223):
    """平行分析：返回 (特征值, 平行分析 95 分位阈值, 建议因子数)。"""
    rng = np.random.default_rng(seed)
    R = np.corrcoef(X, rowvar=False)
    R = np.nan_to_num(R)
    eig = np.sort(np.linalg.eigvalsh(R))[::-1]
    n, k = X.shape
    sims = np.empty((n_sim, k))
    for b in range(n_sim):
        sim = rng.standard_normal((n, k))
        sims[b] = np.sort(np.linalg.eigvalsh(np.corrcoef(sim, rowvar=False)))[::-1]
    thresh = np.percentile(sims, pct, axis=0)
    n_factors = int(np.sum(eig > thresh))
    return eig, thresh, max(n_factors, 1)


def efa(X, n_factors=None):
    """主轴因子 + varimax 旋转。返回 (loadings, 特征值, 阈值)。"""
    R = np.nan_to_num(np.corrcoef(X, rowvar=False))
    eig, thresh, pa_n = parallel_analysis(X)
    nf = n_factors or pa_n
    nf = max(1, min(nf, X.shape[1] - 1))
    vals, vecs = np.linalg.eigh(R)
    order = np.argsort(vals)[::-1]
    vals, vecs = vals[order], vecs[:, order]
    load = vecs[:, :nf] * np.sqrt(np.maximum(vals[:nf], 0))
    rot, _ = varimax(load)
    return rot, vals, thresh, pa_n


# ---------------------------------------------------------------- 质量标记
def quality_flags(ids, X, item_meta, cols, total_ms=None):
    """按预设规则给每个被试打质量标记。规则事先写死，结果全部保留在 quality.csv。"""
    present = set(cols)
    scored = [m["id"] for m in item_meta if m["type"] == "scored" and m["id"] in present]
    infreq = [m["id"] for m in item_meta if m.get("role") == "infrequency" and m["id"] in present]
    consist = [(m["id"], m["pairsWith"]) for m in item_meta
               if m.get("role") == "consistency" and m["id"] in present and m["pairsWith"] in present]
    idx = {c: i for i, c in enumerate(cols)}

    rows = []
    seen = {}
    for r, rid in enumerate(ids):
        vals = X[r]
        flags = []

        scored_vals = np.array([vals[idx[mid]] for mid in scored], dtype=float)
        sd_all = float(np.nanstd(scored_vals, ddof=1)) if len(scored_vals) > 1 else 0.0

        inf_hits = int(sum(1 for i in infreq if not np.isnan(vals[idx[i]]) and vals[idx[i]] >= 4))
        if inf_hits >= 2:
            flags.append(f"低频题高兴趣命中 {inf_hits} 项")

        diffs = []
        for a, b in consist:
            va, vb = vals[idx[a]], vals[idx[b]]
            if not (np.isnan(va) or np.isnan(vb)):
                diffs.append(abs(va - vb))
        big = sum(1 for d in diffs if d >= 2)
        if big >= 2:
            flags.append(f"一致性题分歧 {big} 对")

        if len(scored_vals) >= 10 and sd_all < 0.8:
            flags.append(f"作答标准差过低 {sd_all:.2f}")

        if total_ms is not None and total_ms[r] > 0 and total_ms[r] < 240_000:
            flags.append(f"作答过快 {total_ms[r]/1000:.0f}s")

        key = tuple(np.round(scored_vals, 3))
        seen.setdefault(key, []).append(rid)
        if len(seen[key]) > 1:
            flags.append(f"与 {seen[key][0]} 作答完全相同")

        tier = "low" if flags else "ok"
        rows.append({
            "id": rid,
            "tier": tier,
            "sd": round(sd_all, 3),
            "infreq_hits": inf_hits,
            "consistency_big": big,
            "flags": "; ".join(flags),
        })
    return rows


# ---------------------------------------------------------------- 主流程
def main():
    ap = argparse.ArgumentParser(description="RIASEC 中文版样本分析")
    ap.add_argument("--data", required=True, help="主样本 CSV（宽表）")
    ap.add_argument("--retest", help="重测样本 CSV（宽表，含相同的 id 列）")
    ap.add_argument("--items", default=ITEMS_PATH)
    ap.add_argument("--outdir", default=os.path.join(ROOT, "reports"))
    ap.add_argument("--write-norm", action="store_true", help="把初版参照分布写回 items.json")
    ap.add_argument("--min-quality", default="ok", choices=["ok", "all"],
                    help="ok=只用质量合格样本做统计；all=全部")
    args = ap.parse_args()

    # 路径一律在此处规范化并校验；后续写入处不再直接引用 args.*
    OUT_DIR = resolve_outdir(args.outdir)
    ITEMS_IN = Path(args.items).resolve()
    ITEMS_WRITE = safe_content_file(args.items) if args.write_norm else None
    # 全部输出路径在此一次性算好并校验，写入处只引用常量
    OUT_FILES = {
        "quality": safe_write_path(OUT_DIR, "quality.csv"),
        "item_stats": safe_write_path(OUT_DIR, "item-stats.csv"),
        "norm": safe_write_path(OUT_DIR, "norm.json"),
        "report": safe_write_path(OUT_DIR, "analysis-report.md"),
    }

    with open(ITEMS_IN, encoding="utf-8") as f:
        bank = json.load(f)
    item_meta = bank["items"]
    item_ids = [m["id"] for m in item_meta]
    dims = [d["code"] for d in bank["dimensions"]]
    dim_of = {m["id"]: m.get("dim") for m in item_meta}

    stamp = datetime.now(CST).strftime("%Y-%m-%d %H:%M")

    ids, X, cols = load_wide(args.data, item_ids, ["id", "序号", "编号", "respondent", "提交id"],
                              order_hint=item_ids)
    print(f"读入 {len(ids)} 份答卷，{X.shape[1]} 列题目（匹配到 {len(cols)} 道）")

    # 作答时长：若表里有时间列则用，否则留空
    total_ms = None

    # 质量标记
    qrows = quality_flags(ids, X, item_meta, cols, total_ms)
    bad = {r["id"] for r in qrows if r["tier"] == "low"}
    with open(safe_write_path(OUT_DIR, "quality.csv"), "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(qrows[0].keys()))
        w.writeheader()
        w.writerows(qrows)

    keep_idx = list(range(len(ids)))
    if args.min_quality == "ok" and bad:
        keep_idx = [i for i, rid in enumerate(ids) if rid not in bad]
        print(f"质量标记为低的 {len(bad)} 份已标记（不静默剔除，见 quality.csv）；本次统计使用 {len(keep_idx)} 份")
    Xa = X[keep_idx]
    kept_ids = [ids[i] for i in keep_idx]

    # 维度矩阵（只用数据里实际存在的题目）
    dim_items = {c: [m["id"] for m in item_meta
                     if m["type"] == "scored" and m["dim"] == c and m["id"] in set(cols)] for c in dims}
    dim_idx = {c: [cols.index(i) for i in dim_items[c]] for c in dims}
    missing = {c: len(dim_items[c]) for c in dims if len(dim_items[c]) != 10}
    if missing:
        print(f"⚠️ 以下维度的题目数不是 10：{missing}")

    report = []
    report.append(f"# RIASEC 中文版 · 样本分析报告\n")
    report.append(f"- 生成时间：{stamp}（UTC+8）\n- 数据文件：`{os.path.basename(args.data)}`\n"
                  f"- 原始答卷 {len(ids)} 份，本次统计使用 {len(keep_idx)} 份\n"
                  f"- 量表：{bank['id']} v{bank['version']}｜计分题 {len(item_ids) and sum(1 for m in item_meta if m['type']=='scored')} 道\n")
    report.append("\n> 本报告为**内测阶段的中间分析**，不是正式常模报告。"
                  "所有比率均附 95% 置信区间；样本量偏小时点估计不稳定，请以区间为准。\n")

    # 1) 维度 α
    report.append("\n## 1. 内部一致性（Cronbach's α）\n")
    report.append("| 维度 | 题数 | α | 95% CI | 门槛 | 判定 |")
    report.append("|---|---|---|---|---|---|")
    alpha_by_dim = {}
    for c in dims:
        D = Xa[:, dim_idx[c]]
        D = D[~np.isnan(D).any(axis=1)]
        a, half = cronbach_alpha(D)
        lo, hi = (a - half, a + half) if np.isfinite(a) else (float("nan"),) * 2
        alpha_by_dim[c] = a
        thr = 0.70
        ok = "✅ 达标" if np.isfinite(a) and a >= thr else "⚠️ 未达标"
        report.append(f"| {c} {bank['dimensions'][dims.index(c)]['name']} | {D.shape[1]} | "
                      f"{a:.3f} | [{lo:.3f}, {hi:.3f}] | ≥{thr:.2f} | {ok} |")

    # 2) item-total
    report.append("\n## 2. 题目分析（校正 item-total 相关）\n")
    report.append("| 题目 | 维度 | item-total r | 建议 |")
    report.append("|---|---|---|---|")
    item_stats = []
    low_items = []
    for c in dims:
        D = Xa[:, dim_idx[c]]
        D = D[~np.isnan(D).any(axis=1)]
        r = corrected_item_total(D)
        for j, it in enumerate(dim_items[c]):
            rr = r[j]
            if np.isnan(rr):
                sug = "数据不足"
            elif rr < 0.30:
                sug = "🔴 建议改写或删除"
                low_items.append(it)
            elif rr < 0.40:
                sug = "⚠️ 建议复核"
            else:
                sug = "保留"
            report.append(f"| {it} | {c} | {rr:.3f} | {sug} |")
            item_stats.append({"item_id": it, "dim": c, "item_total_r": round(float(rr), 4),
                               "suggestion": sug.replace("🔴", "").replace("⚠️", "").strip()})
    with open(OUT_FILES["item_stats"], "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=["item_id", "dim", "item_total_r", "suggestion"])
        w.writeheader()
        w.writerows(item_stats)

    # 3) 重测稳定性
    if args.retest:
        report.append("\n## 3. 重测稳定性（与首次作答的相关）\n")
        ids2, X2, cols2 = load_wide(args.retest, item_ids,
                                     ["id", "序号", "编号", "respondent", "提交id"], order_hint=item_ids)
        map2 = {rid: i for i, rid in enumerate(ids2)}
        pairs = [(i, map2[rid]) for i, rid in enumerate(ids) if rid in map2]
        report.append(f"匹配到 {len(pairs)} 对重测记录\n")
        report.append("| 维度 | r | 95% CI | 门槛 | 判定 |")
        report.append("|---|---|---|---|---|")
        for c in dims:
            if not pairs or not dim_items[c]:
                continue
            if not all(it in cols2 for it in dim_items[c]):
                report.append(f"| {c} | — | — | ≥0.60 | 重测表缺该维度题目 |")
                continue
            v1 = np.array([X[i][dim_idx[c]].mean() for i, _ in pairs])
            v2 = np.array([np.mean([X2[j][cols2.index(it)] for it in dim_items[c]])
                           for _, j in pairs])
            r, n = pearson(v1, v2)
            lo, hi = r_with_ci(r, n)
            ok = "✅" if np.isfinite(r) and r >= 0.60 else "⚠️"
            report.append(f"| {c} | {r:.3f} | [{lo:.3f}, {hi:.3f}] | ≥0.60 | {ok} |")
        report.append("\n> ⚠️ 间隔 2 周测的是**短期稳定性**，记忆效应会把它抬高，"
                      "不能等同于教科书意义上的重测信度；n 小时 r 的置信区间很宽，以区间为准。")
    else:
        report.append("\n## 3. 重测稳定性\n\n未提供 `--retest` 数据，跳过。"
                      "（P0 需留 50 份子样本，第 2 周与第 4 周各测一次）\n")

    # 4) EFA
    report.append("\n## 4. 结构探索（EFA + 平行分析）\n")
    all_scored = [m["id"] for m in item_meta if m["type"] == "scored" and m["id"] in set(cols)]
    sc_idx = [cols.index(i) for i in all_scored]
    E = Xa[:, sc_idx]
    E = E[~np.isnan(E).any(axis=1)]
    report.append(f"参与分析：{E.shape[0]} 份 × {E.shape[1]} 道计分题\n")
    if E.shape[0] < 100:
        report.append("⚠️ 样本量 <100，EFA 结果极不稳定，仅作参考，不足以支撑结构结论。\n")
    else:
        rot, eig, thresh, pa_n = efa(E)
        report.append(f"平行分析建议因子数：**{pa_n}**（保留观察特征值高于模拟数据第 95 百分位者）\n")
        report.append("| 题目 | " + " | ".join(f"F{i+1}" for i in range(rot.shape[1])) + " | 主归属 | 载荷 |")
        report.append("|---" * (rot.shape[1] + 3) + "|")
        assign = {}
        for j, it in enumerate(all_scored):
            load_row = rot[j]
            f = int(np.argmax(np.abs(load_row)))
            assign.setdefault(f, []).append(it)
            report.append(f"| {it} | " + " | ".join(f"{v:+.2f}" for v in load_row) +
                          f" | F{f+1} | {load_row[f]:+.2f} |")
        report.append("\n**各因子的题数与 α：**\n")
        report.append("| 因子 | 题数 | α |")
        report.append("|---|---|---|")
        for f, its in sorted(assign.items()):
            ix = [item_ids.index(i) for i in its]
            F_ = Xa[:, ix]
            F_ = F_[~np.isnan(F_).any(axis=1)]
            a, _ = cronbach_alpha(F_)
            report.append(f"| F{f+1} | {len(its)} | {a:.3f} |")
        report.append("\n> **EFA 是探索性分析**：它回答「这批中文题在数据里长出了几个因子」，"
                      "不回答「它们是否等于 RIASEC 六型」。要回答后者需要 CFA（n ≥ 600），"
                      "或先做跨样本验证。**若因子数明显不是 6、或题目的因子归属与 RIASEC 不符，"
                      "说明改编或翻译改变了题目所测的构念，必须回到题目层修正。**\n")

    # 5) 初版参照分布
    report.append("\n## 5. 初版参照分布（**不是正式常模**）\n")
    norm = {}
    report.append("| 维度 | N | 均值 | 标准差 | 最低 | 最高 |")
    report.append("|---|---|---|---|---|---|")
    for c in dims:
        D = Xa[:, dim_idx[c]]
        D = D[~np.isnan(D).any(axis=1)]
        per_item = D.mean(axis=1)  # 每题均分（1–5）
        norm[c] = [round(float(v), 4) for v in np.sort(per_item)]
        report.append(f"| {c} | {len(per_item)} | {per_item.mean():.3f} | {per_item.std(ddof=1):.3f} | "
                      f"{per_item.min():.2f} | {per_item.max():.2f} |")
    with open(OUT_FILES["norm"], "w", encoding="utf-8") as f:
        json.dump({"_note": "初版参照分布，来自内测样本；N 与采集时间见 analysis-report.md",
                   "_n": len(Xa), "_generated": stamp, "dist": norm}, f, ensure_ascii=False, indent=2)

    report.append("\n> ⚠️ 这是**本次内测样本**的经验分布，不是中国大陆人群的常模。"
                  "在样本达到 n ≥ 1500、分层覆盖达标之前，任何对外表述都必须写明 N 与采集时间，"
                  "不得说「高于 XX% 的中国人」。\n")

    report.append("\n## 6. 结论与下一步\n")
    bad_dims = [c for c in dims if not (np.isfinite(alpha_by_dim[c]) and alpha_by_dim[c] >= 0.70)]
    if bad_dims:
        report.append(f"- 🔴 α 未达 0.70 的维度：**{'、'.join(bad_dims)}** → 回到题目层修订，"
                      "优先处理 item-total r < 0.30 的题。\n")
    if low_items:
        report.append(f"- 🔴 建议改写或删除的题目（{len(low_items)} 道）：{', '.join(low_items)}\n")
    else:
        report.append("- ✅ 没有 item-total r < 0.30 的题目。\n")
    report.append("- 下一步：① 完成 2 周重测子样本（n ≥ 50）；② 补收敛效度与 DIF；"
                  "③ 若要把本量表对外发布，按 O*NET Tools Developer License §3(b) 还需完成 Validation Study。\n")

    with open(OUT_FILES["report"], "w", encoding="utf-8") as f:
        f.write("\n".join(report))
    print(f"✓ 报告：{OUT_FILES['report']}")

    if args.write_norm:
        bank["norm"] = norm
        bank["norm_note"] = {
            "type": "内测初版参照分布",
            "n": len(Xa),
            "collected": stamp,
            "source_file": os.path.basename(args.data),
            "warning": "内测中间产物，非正式常模；对外表述必须注明 N 与采集时间",
        }
        with open(ITEMS_WRITE, "w", encoding="utf-8") as f:
            json.dump(bank, f, ensure_ascii=False, indent=2)
        print(f"✓ 已把参照分布写回 {args.items}")


if __name__ == "__main__":
    main()
