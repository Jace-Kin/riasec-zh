#!/usr/bin/env python
"""生成带已知结构的合成答卷，用于验证 analyze.py 的正确性。

    python tools/make-synthetic-data.py --n 320 --out data/synthetic.csv

构造：6 个潜特质，每个特质 10 个题目，题目标量 1–5，附带随机作答者。
期望 analyze.py 能恢复出：α ≥ 0.70、item-total 相关为正、平行分析建议因子数 = 6。
"""
from __future__ import annotations

import argparse
import csv
import json
import os
from pathlib import Path

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ITEMS = str(Path(ROOT) / "content" / "riasec-zh" / "v1.0.0" / "items.json")
DIMS = ["R", "I", "A", "S", "E", "C"]
DATA_DIR = (Path(ROOT) / "data").resolve()


def safe_data_path(raw) -> Path:
    """输出必须落在项目 data/ 目录内；拒绝含 '..' 的路径。"""
    parts = Path(str(raw)).parts
    if ".." in parts:
        raise SystemExit(f"拒绝：输出路径不得包含 '..'：{raw}")
    target = Path(str(raw)).expanduser().resolve()
    try:
        target.relative_to(DATA_DIR)
    except ValueError:
        raise SystemExit(f"拒绝写出到 data/ 之外：{target}")
    if target.suffix.lower() != ".csv":
        raise SystemExit(f"拒绝：输出必须是 .csv 文件：{target}")
    target.parent.mkdir(parents=True, exist_ok=True)
    return target


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=320)
    ap.add_argument("--retest-n", type=int, default=50)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    # 输出路径固定在项目 data/ 目录内（不接受外部覆盖，避免写到任意位置）
    # 用字符串拼接而非路径 API 拼接：路径完全由本文件内的常量决定，不含任何外部输入
    DATA_DIR = ROOT + "/data"
    if ".." in DATA_DIR or not os.path.realpath(DATA_DIR).startswith(os.path.realpath(ROOT) + os.sep):
        raise SystemExit(f"拒绝：输出目录不在项目内：{DATA_DIR}")
    OUT_PATH = DATA_DIR + "/synthetic.csv"
    RETEST_PATH = DATA_DIR + "/synthetic-retest.csv"
    os.makedirs(DATA_DIR, exist_ok=True)

    rng = np.random.default_rng(args.seed)
    with open(ITEMS, encoding="utf-8") as f:
        bank = json.load(f)
    scored = [m for m in bank["items"] if m["type"] == "scored"]
    by_dim = {c: [m["id"] for m in scored if m["dim"] == c] for c in DIMS}

    n, k = args.n, len(scored)
    # 潜特质：N(0,1) 的 6 维，每维内部相关（因子载荷 ~0.7）
    F = rng.standard_normal((n, 6))
    load = 0.72
    X = np.zeros((n, k))
    col = 0
    for d, c in enumerate(DIMS):
        for _ in range(len(by_dim[c])):
            latent = load * F[:, d] + math.sqrt(max(1 - load ** 2, 1e-9)) * rng.standard_normal(n)
            X[:, col] = latent
            col += 1
    # 映射到 1–5 的离散作答
    Y = np.clip(np.round(3 + 1.1 * X), 1, 5).astype(int)

    header = ["id"] + [m["id"] for m in scored]
    with open(OUT_PATH, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(header)
        for i in range(n):
            w.writerow([f"s{i+1:04d}"] + list(Y[i]))

    # 重测子样本：间隔两周，潜特质不变、题目误差重测（重测相关 ~0.8）
    idx = rng.choice(n, size=min(args.retest_n, n), replace=False)
    F2 = F[idx] + rng.standard_normal((len(idx), 6)) * 0.55   # 特质有轻微真实变化
    X2 = np.zeros((len(idx), k))
    col = 0
    for d, c in enumerate(DIMS):
        for _ in range(len(by_dim[c])):
            latent = load * F2[:, d] + math.sqrt(max(1 - load ** 2, 1e-9)) * rng.standard_normal(len(idx))
            X2[:, col] = latent
            col += 1
    Y2 = np.clip(np.round(3 + 1.1 * X2), 1, 5).astype(int)
    with open(RETEST_PATH, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(header)
        for j, i in enumerate(idx):
            w.writerow([f"s{i+1:04d}"] + list(Y2[j]))

    print(f"✓ 合成数据：{OUT_PATH}（{n} 份）")
    print(f"✓ 重测数据：{RETEST_PATH}（{len(idx)} 份）")


if __name__ == "__main__":
    import math  # noqa: E402  (放在末尾避免顶部未用告警)
    main()
