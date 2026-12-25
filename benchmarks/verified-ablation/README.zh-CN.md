# TEA 消融计划与收益验收表

**实验起点**为 [PR #28 合并后的提交 a0bd571](https://github.com/Wh0rigin/tea/commit/a0bd5718cf90d11f5f3c80f8ac10c9391fab171d)，保留在 [archive/pre-ablation-pr28](https://github.com/Wh0rigin/tea/tree/archive/pre-ablation-pr28)。用提交号标识实际运行的版本，分支名只供查找。

**状态**　[42 组消融表](matrix.csv) 和 [194 道题清单](tasks.csv) 已生成。所有成绩留空，`not_run` 表示未执行。这里提供排期、配置和离线核算，不包含自动运行不受信任代码的执行器。上一批 [DeepSWE 试跑](../reports/deepswe-qwen-cache/README.zh-CN.md) 的零通过结果不计入本表。

## 为什么换题

从 [SWE-bench Verified 固定版本](https://huggingface.co/datasets/princeton-nlp/SWE-bench_Verified/tree/c104f840cc67f8b6eec6f759ebc8b2693d585d4a) 的 test 集选择 `difficulty == "<15 min fix"` 的全部 194 题，覆盖 11 个仓库。该字段描述人类修复时间估计，未承诺模型难度。仍然需要定位真实代码、提交补丁和通过测试。Django 占 92 题，应同时列出分仓库结果。本项目的分组和门槛均为实验设计，不能当作官方完整榜单成绩。

|阶段|独立题数|两组各跑一次|用途|
|---|---:|---:|---|
|pilot|8|16|按题量选最大的八个仓库各一题，验证镜像、提交、评分与用量。两边都零解时暂停扩量，先诊断模型或工具链|
|dev|42|84|逐项对照，可以反复调试但保留失败记录。连同 pilot 按仓库题量近似比例分配|
|confirm|144|288|在开发结束后一次性确认冻结的候选与对照。不得轮流在这个集合上选参数|

固定盐与题号的 SHA-256 决定仓库内顺序。三个集合互斥。确认集只对本轮调参保留，公开数据不保证模型训练时未见。用完后标为已见，后续开发不得称它为全新盲测。完整 42 × 194 表有 8,148 个组合，不建议把它们全部跑一遍。

## 先做哪几组

|次序|保持其他设置一致|对照 → 候选|主要问题|
|---|---|---|---|
|1|自动检索、读去重、反馈开|C-v1-1 → F-v1-1|关闭主动历史替换后，任务是否仍能解决，实际耗时是否下降？|
|2|同上|F-v1-1 → T-v1-1|只压缩工具输出有无收益？|
|3|保留完整历史、反馈开|F-v1-inventory-auto-1 → F-v1-1|重复文件读取去重是否省时？|
|4|保留完整历史、去重开|F-v1-0 → F-v1-1|工具失败反馈是否能挽回失败任务？|
|5|保留完整历史、去重关、反馈开|F-baseline-1 → F-v1-inventory-1|按任务排序的目录是否改善首次定位？|
|6|同上|F-v1-inventory-1 → F-v1-inventory-auto-1|按需扩展查询有无收益？|
|7|同上|F-v1-inventory-auto-1 → F-v1-inventory-expanded-1|每次扩展是否更好？|

F、T、C 对应 full-history、compact-tools、contextos。最后一位是能力反馈开关，中间为 [TEA 检索策略](../../src/tools.mjs#L171-L181)。[读取去重开关](../../src/agent.mjs#L100) 也随策略变化。去掉与 v1 行为相同的 v1-auto，得到 3 种历史策略 × 7 种有效检索与去重组合 × 2 种反馈设置。没有虚构程序不支持的开关。所有组保留自动摘要、权限、版本检查和验证规则。第一组检验整套历史政策的净效果，不能把差异归因于单独的系统提示位置。

## 每次改动如何验收

先记录假设、主指标、最低有意义收益和允许的代价，再生成任务计划。建议作为首轮内部评审规则，后续变更必须在看结果前声明。

|拟主张的收益|最低检查|不能据此认定有效的情况|
|---|---|---|
|多解决任务|列出新增解决与回退题号，至少新增一题且没有已解决题回退，列出总时间代价|只看客户端 completed，或直接丢弃超时任务|
|同等质量下省时|已解决题集合相同且非空，全体尝试总耗时至少下降 5%，复测方向一致|少跑步骤、提前失败、仅缓存命中率上升|
|降低推理开销|相同通过集合，报告未命中输入、输出、请求次数和总耗时，注明实际触发该机制的题数|只报序列化字节，或者未触发候选路径|
|安全和正确性修复|给出能区分修改前后的回归测试，必要时单列性能代价|强求每次修复都减少 token|

以上阈值用于筛选，不等于统计显著性。开发阶段可交换先后顺序复测。正式确认前选定一个候选、一个主指标和样本规模，报告配对差异与不确定性。多个不同提交同时变动时只能评价整体效果。不能把多次尝试当成更多独立题。

## 生成任务

在仓库根目录使用 Node 20+。首轮为已归档版本的两种配置，后续代码改动需分别记录两边实际提交和差异。先在临时目录保存输出。PowerShell 5 用户需要保证重定向文件采用 UTF-8。

```sh
node --test benchmarks/verified-ablation/plan.test.mjs
node benchmarks/verified-ablation/cli.mjs plan pilot C-v1-1 F-v1-1
```

默认使用归档提交。测量代码修改时，给同一配置分别追加 `@原版完整提交号` 和 `@候选完整提交号`，例如在候选提交已提交且工作区干净时用 PowerShell 生成相对归档的计划。

```powershell
$candidate = git rev-parse HEAD
node benchmarks/verified-ablation/cli.mjs plan dev C-v1-1 "C-v1-1@$candidate"
```

每行 JSON 包含题号、仓库、起始提交、TEA 提交、实验组、独立缓存盐、请求和时间上限、配置环境。每题交替先后顺序。实验调度器须使用同一份计划，在全新隔离工作区执行每条记录。只把题面和初始仓库提供给 Agent，隔离参考答案、验收测试及其他尝试。不要给任务容器挂载凭证、宿主 Docker 套接字或其他工作目录。

- 适配器使用本地 Qwen3-4B-Instruct-2507、BF16、温度 0、关闭思考、上下文 24,576、输出上限 4,096。固定工具权限、同一服务版本和预算。显式传递计划中的 env，避免继承用户配置。TEA_CONFIG_PROFILE=pi 是 TEA 配置名，执行的都是 TEA。
- 执行器负责把 cache_salt 传给 vLLM，同次尝试内复用，跨尝试隔离。强制每题每组最多 24 次模型请求和 180 秒 Agent 总时间，包含工具和摘要。pilot 合计最多 384 次、48 分钟串行 Agent 时间，另计镜像准备和官方验收。仅用本地推理，不自动回退云端，不自动重试。记录冷启动命中量。
- 按 [官方评测指南](https://www.swebench.com/SWE-bench/guides/evaluation/) 运行 SWE-bench harness。各组分别生成 predictions 文件，每条含 instance_id、model_name_or_path、model_patch。无补丁也保留空字符串。检查数据版本、镜像与清单初始提交，保存 harness 提交号和每题原始报告。用官方 resolved_ids 判定成功。

## 离线核算

将每组的官方汇总 JSON 保存为 `<arm>.official.json`，对应的用量 JSON 数组保存为 `<arm>.usage.json`，两组共四个文件。每条用量记录需要下列字段。

|字段|定义|
|---|---|
|arm、instance_id、base_commit、tea_commit|实验组全名、题号、任务初始提交、实际运行的 TEA 提交，与计划严格匹配|
|timeout|是否因时间预算停止，布尔值|
|wall_ms|从启动 Agent 到结束的总毫秒数，包括失败、工具和摘要，不含镜像与评分|
|requests、uncached、output|实际提交请求数、总输入减缓存读取、输出 token 数。未知值用 null，禁止补零|

```sh
node benchmarks/verified-ablation/cli.mjs compare pilot C-v1-1 F-v1-1 benchmarks/results/pilot
```

脚本对照 [官方字段](https://github.com/SWE-bench/SWE-bench/blob/main/swebench/harness/reporting.py)，拒绝缺题、额外题、重复记录和多因素对照。每解一题耗时使用全部尝试时间除以解决数，零解时留空。缺用量、环境错误、歧义失败或任一组零解标为 insufficient_evidence。review_candidate 只是初筛信号，仍需人工核对上表的幅度、质量、交叉复测、环境和实际触发情况。不会自动合并或修改默认配置。

## 复建清单

```sh
uv run benchmarks/verified-ablation/freeze.py
node benchmarks/verified-ablation/cli.mjs matrix
git diff -- benchmarks/verified-ablation
```

freeze.py 可选传入已下载的固定版本 parquet 文件路径，先校验摘要，只导出元数据。matrix 命令重建空白模板，成绩另存于运行目录。脚本测试中的模拟用量只用于验证核算规则。
