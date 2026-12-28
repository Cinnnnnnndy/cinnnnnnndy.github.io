# Core AI Debugger · 学习笔记 04：核心概念总览与 AI 内核协同

> 整理日期：2026-12-28
> 资料来源：Apple Core AI Debugger 产品页（`developer.apple.com/core-ai-debugger/`）、系列笔记 01–03（界面分析、场景截图、38 项全量对标）及 `_findings-devecocode.md` / `HANDOFF.md`
> 核实来源：Apple Core AI Debugger 产品页原文（2026-12-28 复抓核实）；`03-全量对标.html` 已核实的 Apple 10 篇官方文档与 `coreai-torch` API；VS Code `Agent Host` 源码对照
> 定位：系列第 04 篇。承接 [笔记 01](core-ai-debugger-学习笔记01-调试器界面与分析逻辑.md)、[笔记 02](core-ai-debugger-学习笔记02-场景价值与截图研究.md) 与 `03-全量对标`，把 Core AI Debugger 的概念体系收拢成“一张全景图”，并打通它与 [AI 内核学习笔记 01](../ai-kernel/ai-kernel-学习笔记01-宿主解耦与IDE协同架构.md) 之间的架构协同边界。

---

## 0. 一句话结论

**Core AI Debugger 不是单一窗口，而是覆盖「转换 → 特化 → 比对 → 剖析 → 评测」的五件套工具体系**；在 Agent 时代，它的最佳定位是与「AI 内核」正交分层——**算子比对、能力埋点与评测门禁下沉到无头 CLI / MCP（可被任意 Agent Host 调度），可视化图形界面留在 Studio / Debugger，DevEco Code 仅作为预装首方调用方承担修复闭环**。

---

## 1. 基准记号

沿用笔记 02 的算子记号，并将其扩展到**模型变换链**与**应用能力全链路**：

1. **模型变换与特化式**：
   $$\text{Model}_{\text{exec}}(d, u) = \text{Specialize}\big(\text{Convert}(M_{\text{PyTorch}}),\; d,\; u\big)$$
   其中 $\text{Convert}$ 产出跨设备可移植但未特化的 `.aimodel`（`AIModelAsset`）；$\text{Specialize}$ 绑定目标设备 $d$ 与计算单元选项 $u \in \{\text{CPU}, \text{GPU}, \text{Neural Engine}\}$ 生成可执行 `AIModel` 并缓存（`AIModelCache`）。

2. **双层校验式（数值一致性 vs 业务任务质量）**：
   $$\text{Accuracy}(o) = \text{sim}\big(T_o(r),\; T_o^{\text{ref}}\big) \quad \perp \quad \text{Quality}(C) = \text{Eval}(D_{\text{test}})$$
   其中 $T_o(r)$ 是设备运行 $r$ 中第 $o$ 个**同步点（Sync Point）**算子的输出张量，$T_o^{\text{ref}}$ 是 PyTorch 参考中间值；$C$ 是应用对外的端侧能力链路：
   $$C = \text{Event}_{\text{UI}} \rightarrow \text{Pre}_{\text{ArkTS}} \rightarrow \text{Infer}\big(\text{Model}_{\text{exec}}\big) \rightarrow \text{Post}_{\text{ArkTS}} \rightarrow \text{Render}$$

**记号推论**：
- 若 $\text{Accuracy}(o)$ 全绿但 $\text{Quality}(C)$ 出错 → 问题不在模型转换，而在前后处理 $\text{Pre/Post}_{\text{ArkTS}}$ 或业务数据本身；
- 若更换设备 $d$ 或系统版本，只影响 $\text{Specialize}$ 产物与缓存，不影响未特化的 `.aimodel` 资产。

---

## 2. 用语约定（含极易混淆词对）

| 本篇用语 | 英文原词 / 对应 | 指什么 | 易混点与纠偏 |
|---|---|---|---|
| **应用端侧模型** | On-device Model (`.aimodel` / `.ms`) | App 自带的端侧推理模型（如 OCR、票据识别、超分） | **极易与 Agent 大模型撞车**：规划 23 号里“本地模型”指编码 Agent 用的 LLM，CLI 命名应避开 `deveco model`，改用 `deveco aimodel`（`_findings-devecocode.md:102` 🔸 推断） |
| **模型资产 vs 特化模型** | `AIModelAsset` vs `AIModel` | `.aimodel` 是可移植未特化文件；`AIModel` 是针对设备硬件与 OS 编译后的可执行体 | 结构视图默认展示**未特化**图；在 Scheme 里选设备并 Run 后才变为**特化后**的图（✅ 已核实-原文） |
| **导出时调试元数据** | Debug Metadata / Stack Traces | 模型转换时嵌入的「算子 → Python 源码行、模块路径」映射 | **区别于运行调试开关**：没有它 Source Viewer 不可用，变更归为 `<unknown>`（`03` §22 ✅ 已核实-原文） |
| **运行时调试信息** | `Include Model Debug Information` | Xcode Scheme 中的开关，使 App 运行期特化保留可跳转调试信息 | 仅增加 `Specialization` 阶段耗时，**不影响加载和推理速度**；测特化性能时需关闭（✅ 已核实-原文） |
| **同步点** | Sync Point | Core AI 侧算子与 PyTorch 参考运行中“输出应当一致”的一对配对算子 | 由 Debugger 自动识别，**并非覆盖所有算子**（被融合的算子可能无同步点 🔸 推断） |
| **计算计划** | Compute Plan | 每个算子被调度到哪种计算单元（CPU / GPU / Neural Engine）的分配表 | 跨配置比对时通过 `compare_compute_plans` 找出“哪些算子回落到了 CPU”（✅ 已核实-原文） |
| **算子级调试（模型 vs 芯片）** | Core AI Debugger vs 昇腾 Ascend C | 前者调试**由现成算子拼成的模型**哪层偏了；后者调试**单个算子 C/核函数源码**内存越界或指令慢 | 两者都包含逐算子精度比对，但用户群体与运行环境完全不同（`03` §14 🔍 第三方分析/🔸 推断） |
| **小艺的双重角色** | 入口 vs 被调试对象 | 现有工作流 demo 中小艺是“唤醒 DevEco 的入口”；能力追踪中“小艺调用应用意图”是**被调试对象** | 汇报时必须显式切分，不可混为一谈（`HANDOFF.md:57`） |

---

## 3. 常见误解（整合笔记 01–03 核实修正）

❌ **误解 1：对标 Core AI Debugger 就是做一个桌面比对窗口。**
✅ **正确机制**：Apple 端侧调试由 **五件工具协同** 完成——`Core AI Debugger`（GUI 结构与同步点比对）、`Xcode`（模型查看器 + Debug Gauge 事件表）、`Instruments`（Core AI 四事件泳道）、`coreai-torch`（Python API：NaN 定位、计算计划差异、算子级耗时 `benchmark_coreai_program`、中间值保存 `save_intermediates`）与 `Evaluations`（任务质量评测）。（`03-全量对标` §16 ✅ 已核实-原文）

❌ **误解 2：截图列表按错误严重度排序，第一项或分数最低项就是根因。**
✅ **正确机制**：Navigator 既支持按 `Operation` 执行顺序也支持按 `Similarity` 排序；低分算子只是误差**明显暴露点**（可能放大了上游误差），需沿计算图向**上游**定位“第一个明显下降的节点或聚集模块”。（`03` §20 修正笔记 01 ✅ 已核实-原文）

❌ **误解 3：相似度 PSNR 分数全绿说明模型没问题。**
✅ **正确机制**：产品页明确定义为 `hints`，仅说明**转换或量化有没有改变输出**；业务任务准确率必须靠独立测试集跑 `Evaluations`（数值比对 $\perp$ 任务质量）。（✅ 已核实-原文）

❌ **误解 4：二分搜索（Bisection）查错一定比全量导出快。**
✅ **正确机制**：**默认全量比对反而更便宜**。因为二分搜索每一批都需要设备与参考侧各完整跑一次模型，只有当单批中间张量极大占爆磁盘、或需提前退出时，二分才划算。（`03` §16–17 ✅ 已核实-原文）

---

## 4. 五件套工具分工与模型变换链

```
PyTorch (nn.Module)
   │
   ├── torch.export ──▶ ExportedProgram ──[save_intermediates]──▶ ① 参考中间值 (.aimodelintermediates)
   │
   ├── to_coreai() ───▶ Core AI Program ──[DEBUG 调试元数据]───▶ 写入 Python 源码行 & 模块路径
   │
   ▼
.aimodel (未特化资产)
   │
   ├── [Mac 构建期 coreai-build] ──▶ 提前编译（减少端侧首次特化耗时）
   │
   ▼
设备 Specialize(设备, Compute Units, OS) ──▶ 特化后 AIModel ──▶ AIModelCache（OS 升级必然失效）
   │
   ├─ 运行期监测：Xcode Debug Gauge（Specialization / Load / Inference）→ 一键 Open in Core AI Debugger
   ├─ 细粒度泳道：Instruments Core AI 模板（4 轨道，但性能只到 Inference 事件级）
   └─ 算子级深挖：Core AI Debugger GUI（正确性到元素）+ coreai-torch（耗时到算子）
```

> **力度边界对照（✅ 已核实-原文）**：
> - **正确性粒度**：`模块实例` → `算子` → `Python 源码行` → `张量切片元素`（Table / Image / Split 三视图）。
> - **性能粒度**：GUI（Instruments）只到 `Inference` 事件及其子事件；**算子级耗时**与**计算计划迁移**目前仅在 Python API（`benchmark_coreai_program` / `compare_compute_plans`）中提供。

---

## 5. 与「AI 内核」的协同架构（鸿蒙三层扩展）

把 `Core AI Debugger` 思路与 [AI 内核学习笔记 01](../ai-kernel/ai-kernel-学习笔记01-宿主解耦与IDE协同架构.md) 的三层解耦模型结合，得到鸿蒙端侧模型调试的协同架构：

```
第 1 层：视图与深挖客户端（Studio / 浏览器 HTML / 外部 Agent 终端）
  ├─ DevEco Studio：结构图、同步点 A↔B 热力图、五段能力泳道、Code Lens、源码跳转
  └─ 外部 Agent 终端（Claude Code / Codex / DevEco Code）：只看 JSON 摘要与结论卡
        ▲
        │  统一协议边界（CLI / MCP / 标准化 JSON + HTML 报告，参考 AHP 解耦思路）
        ▼
第 2 层：Agent Host + 无头执行能力本体（CLI / MCP / 运行时埋点）
  ├─ 模型比对能力：deveco aimodel inspect / run / compare --gate（供 CI 与夜间调度）
  ├─ 能力追踪能力：capability.trace / eval、intent.replay（覆盖 ArkUI→ArkTS→推理→意图）
  └─ 多 Harness 调度：任意外部 Agent Host 均可挂载官方 Skill 调用同一套底层工具
        ▲
        │  真机执行与源码回改闭环
        ▼
第 3 层：首方修复与多框跳转（DevEco Code + Studio 联动）
  └─ 参考 VS Code Add to Chat 跨框闭环：泳道/比对发现异常 → 一键携带同步点/堆栈入对话
     → DevEco Code 修改 model-config.json（混合精度回退）或 ArkTS 前后处理 → 回原真机复验
```

### 为什么必须「能力在 CLI/MCP，DevEco Code 不独占」？

对照 `_findings-devecocode.md`（✅ 已核实内部研究材料）：
1. **客户分层现实**：头部大厂开发者（如 I02 样本）常在无界面或外部 Agent（Claude Code / Codex）中跑夜间调优与 `--gate` 门禁，极少打开重型 IDE；而中小团队与个人需要 Studio 融合面板里「一键定位、改完真机复验」。
2. **避免双套实现漂移**：将算子对比、门禁校验和能力埋点全部收敛到无头 CLI / MCP，使任何 `Agent Host`（无论外部 Agent 还是 DevEco Code）调用的是同一套基准能力；DevEco Code 的差异化来自**预装 Skill、零配置与跳回 Studio 图形视图的一键联动**，而非独占能力。

---

## 6. 概念间关系（开关正交与职责矩阵）

### 6.1 两个独立调试开关的正交关系

| 组合 | 导出嵌入调试元数据 | 运行时 `Include Model Debug Info` | 结果与边界 |
|---|---|---|---|
| **全开** | 开 | 开 | 既能从运行期 Debug Gauge 跳入 Debugger，又能看清模块/源码行（调试期标准态） |
| **仅开导出** | 开 | 关 | 可离线在 Debugger 对比静态/Scheme 运行，App 内无法把现场推理直接送入 Debugger |
| **仅开运行** | 关 | 开 | 可从 App 现场抓进 Debugger，但看不到源码映射，算子变更全归 `<unknown>` |
| **全关** | 关 | 关 | 正式发布 / **测特化耗时性能基准**时的标准态 |

### 6.2 鸿蒙三层职责边界矩阵（🔸 推断/规划建议）

| 能力层 | 能力本体（算 / 采） | 谁来可视化查看 | 谁来执行修复 |
|---|---|---|---|
| **① 模型比对**（补齐 Apple） | CLI / MCP：`inspect / run / compare --gate` | Studio（结构图/同步点/热力图）+ 独立 HTML 兜底 | 任意 Agent（改混合精度/量化配置并重跑） |
| **② 能力追踪**（鸿蒙差异化） | CLI / MCP + 运行时埋点：`capability.trace`、`intent.replay` | Studio（Profiler 泳道 / Device Box / 编辑器 Code Lens） | **DevEco Code 主力**（改 ArkTS 前后处理、改意图描述） |
| **③ Agent 原生**（接 AI 内核） | CLI + MCP + 官方 Skill（可装入外部 Agent Host） | 调用方终端/面板内的结构化结论卡 | 外部 Agent（Claude Code/Codex）+ DevEco Code 并行 |

---

## 7. 成本-收益（含“什么时候不用”）

| 机制 | 代价 | 收益 | 净效果 / 什么时候不用 |
|---|---|---|---|
| **保存逐算子参考中间值** | 大模型每个节点存张量，磁盘占用极高 | 逐算子计算同步点相似度的前提 | **折中**：用 `node_filter` 仅保存 `conv / linear / matmul` 等关键层；**不用条件**：仅测端到端任务准确率时直接跑 `Evaluations` |
| **真机 Specialize 运行** | 需配对真机（OS 27+），首次特化耗时 | 暴露真实 NPU/GPU 硬件数值差异与回落情况 | **不用条件**：只怀疑 PyTorch→导出本身出错时，先在本机 Mac/桌面端快速比对 |
| **在 IDE 之外开放 CLI/MCP 能力** | 需解除 CLI 对本机 Studio 的强依赖并支持 Linux | 融入外部 Agent Host 生态与 CI 自动化门禁 | **不用条件**：强交互的张量切片/热力图深挖仍须留在 Studio/Debugger UI |

---

## 8. 手算示例（闭环复核）

### 算例 1：代码行分数差 `13.40 dB` 代表多少均方误差差距？
沿用笔记 01 截图数据（`modeling_sam3.py` 第 1755 行 `16.03 dB` vs 第 1764 行 `29.43 dB`，假设参考峰值相同）：
$$\Delta\text{PSNR} = 29.43 - 16.03 = 13.40\text{ dB}, \quad \frac{\text{MSE}_1}{\text{MSE}_2} = 10^{13.40 / 10} = 10^{1.34} \approx 21.88$$
**另一条路交叉验算**：$10^{1.603} \approx 40.09$，$10^{2.943} \approx 877.00$，$877.00 \div 40.09 \approx 21.88\;\checkmark$
说明同一段源码内，相邻两行的均方误差相差约 **22 倍**，算子级切分有效。

### 算例 2：全量导出 vs 二分搜索的运行次数对比
假设模型图深 $64$ 层，仅存在 $1$ 处转换误差：
- **全量导出**：两边各跑 $1$ 次完整模型 = **$2$ 次**完整推理，存储 $64$ 层全部中间张量；
- **二分搜索**：定位到唯一失败层需 $\log_2(64) = 6$ 批，每批两端各完整跑 $1$ 次 = $6 \times 2 =$ **$12$ 次**完整推理，但每批只保留少量候选张量。
结论：运行次数 **全量（2 次）远低于二分（12 次）**，因此默认全量更便宜；只有单层张量大到存不下时才选二分。

---

## 9. 例外与边界

1. **Apple 系统与设备硬门槛**：Core AI Debugger 处于 Beta 阶段，查看模型需 **macOS 27+**，配对真机执行需 **iOS / iPadOS / macOS 27+**（产品页原文 ✅ 已核实-原文）。
2. **颜色阈值规则未公开**：文档仅说明配色为 `metric-aware`（随指标方向变化），未公布绿/黄/红的固定数值阈值；演示原型中的“PSNR ≥ 30 dB”为内部假设门槛，不可误标为 Apple 官方标准。
3. **鸿蒙底座当前前置缺口（需联审确认）**：
   - DevEco CLI 目前依赖本机 Studio（社区转述 ≥ 6.1.0）且无 Linux 版，在解决之前“无头 CLI 进 Linux 门禁”无法闭环；
   - MindSpore Lite / CANN 能否按算子粒度导出中间张量与计算计划、保留转换前源码映射，尚未向工具链团队核实；
   - 小艺/HMAF 意图匹配与参数抽取的调用 trace 尚未公开接口，能力追踪中的意图部分当前仅作概念推演。

---

## 待深化

- [ ] 向工具链团队确认 MindSpore Lite / CANN 的逐算子中间值导出、计算计划导出与源码映射能力边界。
- [ ] 向 DevEco CLI 团队核实去除本机 Studio 依赖与 Linux 版本的时间窗（决定 AI 内核协同层何时可接入 CI 门禁）。
- [ ] 统计上架鸿蒙应用中实际集成 MindSpore Lite / CANN 端侧模型的规模，验证需求基本盘。
- [ ] 补充 1 份从“VS Code `Agent Host` 协议通道”映射到“DevEco `aimodel` / `capability` MCP 工具契约”的接口示例草案。

## 参考

- [Core AI Debugger · 学习笔记 01：调试器界面与分析逻辑](core-ai-debugger-学习笔记01-调试器界面与分析逻辑.md)
- [Core AI Debugger · 学习笔记 02：场景价值与截图研究](core-ai-debugger-学习笔记02-场景价值与截图研究.md)
- `core-ai-debugger-学习笔记03-全量对标.html`（`DevEco-repo/analysis/core-ai-debugger/`）
- [Core AI Debugger 交接文档](HANDOFF.md) & [与 DevEco Code 关系分析](_findings-devecocode.md)
- [Core AI Debugger · Apple Developer](https://developer.apple.com/core-ai-debugger/)（✅ 已核实-原文）
- [AI 内核 · 学习笔记 01：宿主解耦、共享 Harness 与 IDE 协同架构](../ai-kernel/ai-kernel-学习笔记01-宿主解耦与IDE协同架构.md)
