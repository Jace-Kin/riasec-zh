本目录下的 csv 为**合成测试数据**（`npm run synthetic` → `tools/make-synthetic.mjs` 调用
`tools/make-synthetic-data.py` 生成），用于验证分析管线的正确性
（`npm run analyze:demo` → `tools/run-analysis.mjs` 调用 `tools/analyze.py`）。

- `synthetic.csv`：320 份合成答卷，已知六因子结构
- `synthetic-retest.csv`：其中 50 份的重测子样本（间隔两周）

真实样本请另建目录存放，并在本文件追加说明。**真实答卷不进入版本库**
（见 `.gitignore` 的 `data/*.csv` 规则）——个体作答数据属于敏感资产。
