#!/usr/bin/env python
"""生成带已知结构的合成答卷，用于验证分析管线的正确性（纯计算，不落盘）。

    python tools/make-synthetic-data.py

构造：6 个潜特质，每个特质 10 个题目，题目标量 1–5，附带随机作答者。
期望分析管线能恢复出：α ≥ 0.70、item-total 相关为正、平行分析建议因子数 = 6。

本脚本只做计算：两份 CSV 的文本以 JSON 打到 stdout，由 Node 包装器
（tools/make-synthetic.mjs）负责落盘到 data/。

stdout
    一个 JSON 对象：{"synthetic": "<CSV 文本>", "retest": "<CSV 文本>"}
stderr
    过程日志

样本量、种子写死在下方的常量里——结果必须可复现，随手改数会让
"同一份代码能复现同一份报告"这句话失效。
"""
from __future__ import annotations

import csv
import io
import json
import math
import os
import sys

import numpy as np

# ------------------------------------------------------------------ 常量
N_SAMPLES = 320      # 主样本份数
N_RETEST = 50        # 重测子样本份数
SEED = 42            # 随机种子（固定，保证结果可复现）
DIMS = ["R", "I", "A", "S", "E", "C"]
FACTOR_LOADING = 0.72
ITEMS_JSON = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "content", "riasec-zh", "v1.0.1", "items.json",
)


def log(msg):
    print(msg, file=sys.stderr)


def to_csv(header, rows):
    """把表头与行转成 CSV 文本（UTF-8 BOM 与 Excel 兼容，跟导出工具保持一致）。"""
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\n")
    w.writerow(header)
    for r in rows:
        w.writerow(r)
    return buf.getvalue()


def main():
    with open(ITEMS_JSON, encoding="utf-8") as f:
        bank = json.load(f)
    scored = [m for m in bank["items"] if m["type"] == "scored"]
    by_dim = {c: [m["id"] for m in scored if m["dim"] == c] for c in DIMS}

    rng = np.random.default_rng(SEED)
    n, k = N_SAMPLES, len(scored)

    # 潜特质：N(0,1) 的 6 维，每维内部相关（因子载荷 ~0.72）
    F = rng.standard_normal((n, 6))
    X = np.zeros((n, k))
    col = 0
    for d in range(len(DIMS)):
        for _ in range(len(by_dim[DIMS[d]])):
            latent = FACTOR_LOADING * F[:, d] + math.sqrt(max(1 - FACTOR_LOADING ** 2, 1e-9)) * rng.standard_normal(n)
            X[:, col] = latent
            col += 1
    # 映射到 1–5 的离散作答
    Y = np.clip(np.round(3 + 1.1 * X), 1, 5).astype(int)

    header = ["id"] + [m["id"] for m in scored]
    rows = [[f"s{i+1:04d}"] + list(Y[i]) for i in range(n)]
    synthetic_csv = to_csv(header, rows)

    # 重测子样本：间隔两周，潜特质不变、题目误差重测（重测相关 ~0.8）
    idx = rng.choice(n, size=min(N_RETEST, n), replace=False)
    F2 = F[idx] + rng.standard_normal((len(idx), 6)) * 0.55   # 特质有轻微真实变化
    X2 = np.zeros((len(idx), k))
    col = 0
    for d in range(len(DIMS)):
        for _ in range(len(by_dim[DIMS[d]])):
            latent = FACTOR_LOADING * F2[:, d] + math.sqrt(max(1 - FACTOR_LOADING ** 2, 1e-9)) * rng.standard_normal(len(idx))
            X2[:, col] = latent
            col += 1
    Y2 = np.clip(np.round(3 + 1.1 * X2), 1, 5).astype(int)
    retest_rows = [[f"s{i+1:04d}"] + list(Y2[j]) for j, i in enumerate(idx)]
    retest_csv = to_csv(header, retest_rows)

    log(f"合成数据 {n} 份，重测 {len(idx)} 份")
    sys.stdout.write(json.dumps({"synthetic": synthetic_csv, "retest": retest_csv}, ensure_ascii=False))
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
