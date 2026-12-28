# AI 内核（Agent Runtime & Host）· 学习笔记 01：宿主解耦、共享 Harness 与 IDE 跨框协同

> 整理日期：2026-12-28
> 资料来源：VS Code 官网（`code.visualstudio.com`）、v1.146–v1.151 发布说明、官方博客《The Copilot harness: Building on a shared foundation》（2026-11-18）、`microsoft/vscode` 源码（`main` 分支）及本轮 DevEco 8.0 竞品分析讨论
> 核实来源：直接读取 `microsoft/vscode` 源码（`src/vs/platform/agentHost/AGENTS.md`、`common/agent.ts`、`common/agentService.ts`、`common/state/protocol/version/registry.ts`）与官方博客/发布页原文
> 定位：AI 内核研究线索第 01 篇；配合 [Core AI Debugger · 学习笔记 04](../core-ai-debugger/core-ai-debugger-学习笔记04-概念总览与AI内核协同.md) 共同构成「Agent 运行时底座 × 端侧能力调试」双篇笔记

---

## 0. 一句话结论

IDE 中的 **「AI 内核」不是大模型本身，而是包裹在模型外围的「宿主进程（Agent Host）+ 状态协议（AHP）+ 执行底座（Harness）」三层运行时**；它把 AI 会话生命周期从单个编辑器窗口中解耦出来，从而在工程上支撑「关窗不断连、多端续接、跨测试/源码/Diff/详情多个框架反复跳转仍共享同一份执行现场」。

---

## 1. 基准记号

理解 AI 内核时，任何界面交互或跨端能力都可以写成同一个五元组与状态变换式：

$$\text{View}_t = \text{Client}_i \xleftrightarrow{\text{AHP}} \text{Host}\big(\text{Harness}_k(\text{Model}_m,\; \text{Context}_t,\; \text{Tools})\big)$$

- $\text{Client}_i$：前端视图客户端（编辑器侧栏、Editor Tab、独立 Agents 窗、Web、Mobile、CLI）。
- $\text{AHP}$：Agent Host Protocol，定义客户端与宿主之间的动作派发（`dispatchAction`）与状态订阅（`subscribe` / `snapshot`）。
- $\text{Host}$：常驻后台或远端的宿主进程（Agent Host），独占会话与目录持久态（`agent-host.db`）。
- $\text{Harness}_k$：执行底座/运行时适配器（Copilot SDK、Claude Agent SDK、Codex 等），负责上下文拼装、工具循环、权限与沙箱。
- $\text{Model}_m$：实际推理的大语言模型（Claude / GPT / DeepSeek 等，可热切换或路由）。

**这个记号的价值在于直接推算“变什么、不变什么”**：
1. **窗口关闭 / 换手机查看**：只换 $\text{Client}_i$，$\text{Host}$ 与 $\text{Harness}_k$ 不变 → 任务不断连、状态全同步。
2. **同会话切 Agent 底座**：在 $\text{Host}$ 编排器下通过 Handoff 切换 $\text{Harness}_k$，$\text{Client}_i$ 视图与会话编目不变。
3. **同底座换模型 / 路由**：只换 $\text{Model}_m$，$\text{Harness}_k$ 的工具调用、权限拦截与上下文管理不变。

---

## 2. 用语约定

| 本篇用语 | 源码/官方原词 | 指什么 | 别名与易混点 |
|---|---|---|---|
| AI 内核 | Agent Runtime (`Agent Host` + `AHP` + `Harness`) | 模型之外负责会话持久化、工具循环、权限与多端同步的运行时底座 | 不是大模型本身，也不等于右侧聊天 UI 面板 |
| 宿主进程 | `Agent Host` (`AgentService` / `AgentHostStateManager`) | 独立于单个编辑器窗口运行的后台/远端进程，拥有会话与持久化主权 | 区别于传统 `Extension Host`（后者绑定单个 IDE 窗口，关窗即停） |
| 编排会话 | `Orchestrator session` (`ahp-session:/<id>`) | 协议可见的会话实体，打包了会话元数据、Chat 目录与持久化状态 | 对应多对话的父容器，不要与单个 `Chat` 混淆（`AGENTS.md:31, 355`） |
| 对话线程 | `Chat` (`ahp-chat:/<uuid>`) | 由 URI 寻址的一条对话轮次流，受 `AgentService` 与 `Harness` 共同管理 | 一个 Session 可含默认 Chat、Peer Chat、Fork 与 Side Chat（`/btw`） |
| SDK 底层会话 | `SDK conversation` | 各模型/Agent SDK 原生维护的线程及其恢复标识与运行时资源 | 属于 Harness 内部实现细节，通过不透明 `providerData` 映射（`AGENTS.md:29, 342`） |
| 执行底座 | `Harness`（如 `Copilot Harness`、`Local Harness`） | 围绕模型运行的引擎层：上下文收集、工具派发、读写文件、权限审批、断点恢复 | 旧 `Local Harness` 运行在编辑器进程内，已在 v1.146 弃用（计划 2027-02 移除） |
| 程序化工具调用 | `Programmatic Tool Calling`（`run_program`） | 让模型在受限本地 JS 沙箱中编写短脚本，一次性串联多步依赖工具并过滤大输出 | 不是让模型直接执行任意系统脚本，每次调用仍受既有权限/Hook/沙箱约束 |
| 内核级触点 | In-IDE AI Hooks（`Alt+Enter`、Testing `Add to Chat` 等） | 把 AI 嵌入编译器、测试器、调试器、Profiler 原生工作流中的触发点 | 偏向 IDE 宿主向 Agent 喂现场的入口层，与后台 `Agent Host` 互补 |

---

## 3. 常见误解

❌ **错误直觉 1**：把“AI 内核”理解成切换不同大模型（如从 GPT 换成 Claude），或者理解为右侧聊天框的 UI 改版。
✅ **正确机制**：模型只提供推理；**AI 内核（Host + AHP + Harness）决定了会话能不能关窗不停跑、工具调用走不走沙箱、换客户端能不能接着看**。在 VS Code 源码里，模型选择只是 `ModelSelection`，而真正管状态的是 `AgentService` 与 `IAgent`（`src/vs/platform/agentHost/common/agent.ts:33`）。

❌ **错误直觉 2**：以为 VS Code 里的 Copilot 一直在老的 `Extension Host` 里运行。
✅ **正确机制**：2026 年下半年起，VS Code 将 AI 会话从绑定单窗的 `Extension Host` 迁出到独立的 `Agent Host` 进程；同时基于 Copilot SDK 的共享 `Copilot Harness` 取代了原先绑定编辑器的 `Local Harness`（`code.visualstudio.com/blogs/2026/11/18/copilot-harness` ✅ 已核实-原文）。

❌ **错误直觉 3**：以为 Release Notes 里写的协议版本就是代码库里的唯一版本。
✅ **正确机制**：源码核实发现版本存在滚动演进——VS Code `v1.148` 发布说明公告了 `Agent Host Protocol 1.1.0`，而 `microsoft/vscode` 仓库 `main` 分支中 `PROTOCOL_VERSION` 已推进至 `'1.2.0'`，对外握手协商兼容基线为 `['1.0.0', '0.9.0']`（`src/vs/platform/agentHost/common/state/protocol/version/registry.ts:19, 36-39` ✅ 已核实-原文）。引用时必须写清对应版本或分支时间。

---

## 4. 四层解耦架构：发生在哪里，持续到哪里

### 4.1 架构层次图（还原源码拓扑）

依据 `microsoft/vscode` `src/vs/platform/agentHost/AGENTS.md:116-141`（✅ 已核实-原文）：

```
第 1 层：UI / 客户端视图层（轻量化、可多开、可关闭）
  ├─ VS Code Editor Window（代码编辑、Diff、Testing 树、内联框）
  ├─ VS Code Agents Window（多任务 Inbox、Changes、Details 环绕面板）
  └─ Web / GitHub Mobile / Copilot CLI（远端或终端视图）
        │
        │  AHP（JSON-RPC over IPC / WebSocket / Dev Tunnel）
        │  action 派发 + 分页/全量状态快照订阅
        ▼
第 2 层：编排宿主层（Agent Host 独立进程，拥有 Session 主权）
  ├─ AgentService（node/agentService.ts）：路由 (session, chat) ↔ provider
  ├─ AgentHostStateManager：纯 Reducer 维护不可变状态与广播包络
  └─ 持久化真相源：agent-host.db（sessions_v2 + Peer Chat 目录）
        │
        │  Chats Seam（IAgent.chats：createChat / fork / sendMessage）
        ▼
第 3 层：Harness 适配层（IAgent，各自驱动子进程）
  ├─ CopilotAgent（Copilot SDK，v1.146 起默认）
  ├─ ClaudeAgent（Claude Agent SDK）
  └─ CodexAgent（Codex runtime）
        │
        │  工具调用 / 沙箱执行 / MCP / 模型请求
        ▼
第 4 层：模型与工程环境层（Model & Workspace）
  ├─ 本地工作区 / Git Worktree / Dev Container（含 Apple Container）
  └─ 远端构建机（SSH / GitHub Environments / Cloud Sandbox）
```

### 4.2 作用范围与生命周期（一次性 vs 持续性）

| 机制 / 实体 | 发生在哪里 | 效果持续到哪里 | 源码/文档依据 |
|---|---|---|---|
| **Orchestrator Session 创建** | `Agent Host` 进程写入 `agent-host.db` (`sessions_v2`) | **跨窗口、跨重启持久化**，直到用户显式删除或清理 | `AGENTS.md:33, 355` ✅ 已核实-原文 |
| **目录（Catalog）与 `providerData` 绑定** | `AgentService.createChat` / `_onChatSpawned` | **持久绑定**；恢复时由 `materializeChat` 原样回传给 Harness（I1 不变量） | `AGENTS.md:342-344` ✅ 已核实-原文 |
| **历史记录分页视图（`subscribe.view.turns`）** | `ProtocolServerHandler` 按单次订阅生成（目标 ≤ 4 MiB UTF-8 JSON） | **仅对该订阅连接生效**；私有分页不进入共享动作重放 | `AGENTS.md:37-40` ✅ 已核实-原文 |
| **连接通道（如 `x-vscode-nap:`、搜索）** | 针对单一客户端连接的即时订阅 | **连接断开即销毁**；断线重连需重新订阅 | `AGENTS.md:273` ✅ 已核实-原文 |
| **工作区文件快照（`<workspace_info>`）** | 新建会话首轮发往模型前一次性注入（上限 2,000 字符目录名，不读文件内容） | **仅首轮发送一次**；首轮发给 Provider 后即标记消耗，不重发 | `AGENTS.md:253` ✅ 已核实-原文 |
| **Programmatic Tool Calling（`run_program`）** | 单轮模型响应内，在本地受限 JS 沙箱执行 | **单轮聚合**，只把脚本最终输出返回给模型，权限仍逐次校验 | `v1.151` Release Notes ✅ 已核实-原文 |

---

## 5. 共享 Harness 与最新内核能力（v1.144–v1.151）

### 5.1 为什么用共享 Copilot Harness 淘汰 Local Harness

在 `v1.146`（2026-11-11）前，VS Code 默认使用编辑器进程内的 `Local Harness`；自 `v1.144–v1.146` 起全面切换为基于 Copilot SDK 的共享 `Copilot Harness`（与 Copilot CLI、GitHub Copilot app 共用底层运行时），并正式宣布旧 `Local Harness` 于 **2027 年 2 月移除**。

关键工程变化（✅ 已核实-原文，`code.visualstudio.com/blogs/2026/11/18/copilot-harness`）：
1. **改文件写盘方式变化，倒逼重构审阅追踪**：旧 `Local Harness` 通过 VS Code 编辑器 API 改代码；新 `Copilot Harness` 运行在独立 `Agent Host` 进程中**直接写盘**，因此团队必须重建文件变更追踪与 `Keep / Undo` 审阅体验（`v1.144` 上线）。
2. **线上灰度效率提升**：在 2026 年 10 月 Stable Business/Enterprise 线上对照灰度中，默认使用 `Copilot Harness` 组相比 `Local Harness` 组：
   - 每活跃设备 Token 消耗 **减少 14.2%**
   - 每活跃设备模型请求数 **减少 7.7%**
   - 每活跃设备估算处理成本 **降低 9.6%**（每次请求降低 2.3%）
3. **离线长任务可靠性提升**：跨 7 个模型跑 `DeepSWE` 基准中的 **112 个长编码任务**（累计 **12,845 次**端到端并排对照）：
   - 报错终止率：`5.3% → 1.9%`
   - 挂起或崩溃率：`3.1% → 0.2%`
   - 任务完成率（含报错记未完成）：`54.8% → 61.2%`

### 5.2 2026.12 最新特性（v1.150–v1.151）

| 版本 | 特性 | 核心机制 | 证据 |
|---|---|---|---|
| **v1.145 / v1.150** | 多 Harness 热切换与模型路由器 | 同一会话切换 `Copilot / Claude / Codex`；支持远端 Agent Host 使用自有 Key（BYOK）与 Model Router | ✅ 已核实-原文（v1.150 Notes） |
| **v1.151** | `GitHub Environments` GA & 无客户端定时任务 | 本机共享为环境后，Web / GitHub Mobile 远程续接；`chat.automations.runInBackground` 允许无客户端时 `code agent host` 在后台执行定时任务 | ✅ 已核实-原文（v1.151 Notes） |
| **v1.151** | `Custom Agent Handoffs`（实验） | 在 Agent Host 会话中直接通过 `request_agent_handoff` 从规划 Agent 交棒给执行 Agent，不新开会话 | ✅ 已核实-原文（v1.151 Notes） |
| **v1.151** | `run_program`（Preview） | 模型写短 JS 程序串联依赖工具、循环与过滤，仅最终结果回传模型上下文 | ✅ 已核实-原文（v1.151 Notes） |
| **v1.151** | `Apple container`（实验） | Apple Silicon Mac（macOS 26+）在 Agents 窗内免 Docker 原生运行 Dev Container（不支持 Compose 与终端沙箱） | ✅ 已核实-原文（v1.151 Notes） |

---

## 6. 跨页面/多框架跳转的界面协同

在 `code.visualstudio.com` 官网交互演示（`Code → Collaborate → Orchestrate → Continue`）与 `v1.151` 测试协同实录中，对话不再被锁死在右侧窄栏，而是反复穿梭在多个页面与框架组件之间：

```
[左栏 Testing 树] ──右键 Add to Chat──▶ [右栏 Chat]（自动注入失败栈与测试摘要）
                                             │
                                      模型诊断 + runTests 复跑
                                             │
                                             ▼
[左栏 Testing 全绿] ◀──点击 Keep 确认── [中央 Suggested Edits Multi-Diff]
```

同时支持交互细节（✅ 已核实-原文，`v1.151` Notes）：
- 对话与 Markdown 里的文件链接支持三种打开方式：普通点击（当前组）、`Option+Click`（分栏保持原对话可见）、中键点击（**Modal 浮层编辑器**，`Esc` 瞬间退回原布局）。
- `Details` 面板支持 `Above Editor / Below Editor / Left / Right / Floating` 五向停靠。

**设计启示**：界面敢让对话在多个面板/浮层/窗口之间跳来跳去而不断线，**前提正是底层的 `Agent Host + AHP` 把会话状态与 UI 视图彻底解耦**。这既支撑 DevEco 8.0 当代版「七类 IDE 工具与 AI 双向互跳」，也为其 Demo（戴帽）呈现提供了“蓝框高亮引导 + 跨框闭环动线”的视觉叙事方式。

---

## 7. 概念间关系：四维正交矩阵

在 AI 内核解耦后，以下四个维度彼此正交（可独立组合，不互相锁死）：

| 维度 | 可选值 | 决定什么 | 约束 / 例外 |
|---|---|---|---|
| **UI 视图** ($\text{Client}$) | Editor 窗 / Agents 窗 / Modal / Mobile / CLI | 开发者从哪个入口看现场、做审阅 | 多个客户端可同时连向同一个 Host 实时同步 |
| **宿主位置** ($\text{Host}$) | 本机 `Agent Host` / SSH 远端 / Dev Tunnel / Cloud | 会话持久化与工具运行在哪台机器 | 远程 Host 不提供本地插件/定制安装能力（`AGENTS.md:177`） |
| **执行底座** ($\text{Harness}$) | Copilot SDK / Claude SDK / Codex | 工具协议、上下文管理、沙箱与文件读写策略 | 虚拟工作区（非 `file:`）仅 Copilot 接入且禁用 Shell/Git（`AGENTS.md:145`） |
| **推理模型** ($\text{Model}$) | Claude / GPT / DeepSeek / BYOK / Router | 推理能力与计费成本 | 可跨轮切换或按子任务路由，不改变宿主会话 ID |

---

## 8. 成本-收益（含“什么时候不用”）

| 机制 | 代价 | 收益 | 净效果与不使用条件 |
|---|---|---|---|
| **独立 `Agent Host` + `AHP` 解耦** | 必须重建编辑追踪（直写盘无法借编辑器 Undo 栈）、增加 IPC/数据库状态同步复杂度 | 关窗不丢任务、多窗/移动端共享状态、不同 Harness 统一编排 | **净效果**：长程多任务与跨端工作流几乎必用；**不用条件**：纯单行补全（NES/Inline）仍走低延迟直连路径，不走重型 Host 编排 |
| **共享 `Copilot Harness`** | 迁移期需处理旧定制文件（`.prompt` 转 Skill）、直写盘与编辑器缓冲同步 | 在线 Token 降 14.2%、成本降 9.6%、长任务挂起率 3.1%→0.2% | **净效果**：全面取代旧 `Local Harness`（2027-02 移除旧版） |
| **脚本化工具调用（`run_program`）** | 需维护本地受限 JS 执行沙箱与权限穿透校验 | 消除每调一次工具等一轮模型的延迟与中间大输出噪声 | **不用条件**：只需单次简单读写时，直接普通 tool call 更简单 |
| **跨框架跳转 + Modal 浮层** | 若缺少蓝框焦点引导，用户易迷失当前所在面板 | 保持对话上下文连续，同时获得大视野 Diff / 测试树上下文 | **不用条件**：全自动夜间后台批处理任务无需频繁弹出前台模态框 |

---

## 9. 手算示例（数据闭环复核）

用官方博客《The Copilot harness: Building on a shared foundation》（2026-11-18）披露的两组核心数据做独立验算，算式如下：

### 算例 1：线上处理成本与请求降幅的自洽核验
已知线上灰度对照中，Copilot Harness 相比 Local Harness：
- 每活跃设备 Token 降幅：$-14.2\%$（即相对保留率 $0.858$）
- 每活跃设备模型请求数降幅：$-7.7\%$（相对保留率 $0.923$）
- 每次请求估算成本降幅：$-2.3\%$（相对保留率 $0.977$）
- 报告给出的「每活跃设备总估算成本降幅」：$-9.6\%$

**两条路径交叉验算**：
$$\text{设备总成本保留率} = \text{请求数保留率} \times \text{单次请求成本保留率} = 0.923 \times 0.977 = 0.901771 \approx 0.902 \implies -9.8\%$$
与官方报告的 $-9.6\%$ 在四舍五入与缓存命中权重差异范围内基本吻合（差值约 $0.2\%$）。注意：Token 降 $14.2\%$ 而总成本仅降 $9.6\%$，说明节省的主要是较便宜的输入/缓存上下文 Token 或模型路由结构存在差异。

### 算例 2：DeepSWE 离线基准规模与故障率绝对降幅
已知测试集为 DeepSWE 基准的 $112$ 个长编码任务，覆盖 $7$ 个模型，累计运行 $12,845$ 次并排对照：
- 单轮覆盖 $112 \times 7 = 784$ 组模型-任务对；
- 约等效重复轮数：$12,845 \div 784 \approx 16.38$ 轮/对（印证博客原文“across our evaluation suites, repeated runs over multiple days”，即不仅含 DeepSWE 112 题，还包含其他内部评测套件的多次重跑）。
- 报错率相对降幅：$(5.3\% - 1.9\%) \div 5.3\% = 3.4 \div 5.3 \approx 64.2\%$；
- 挂起/崩溃率相对降幅：$(3.1\% - 0.2\%) \div 3.1\% = 2.9 \div 3.1 \approx 93.5\%$；
- 任务完成率绝对提升：$61.2\% - 54.8\% = +6.4$ 个百分点（相对提升 $6.4 \div 54.8 \approx +11.7\%$）。

---

## 10. 例外与边界

1. **虚拟工作区受限边界**：非 `file:` 协议工作区目前仅 `Copilot` 接入，覆盖 host-side `grep/glob` 绕过权限提示，但**不支持 Shell、Git/Worktree、磁盘变更聚合与额外根目录**（`AGENTS.md:145` ✅ 已核实-原文）。
2. **远程 Agent Host 安装边界**：Skill、MCP 服务器和目录插件的本地安装（`CopilotCustomizationInstallations`）只走本机 IPC；**远端 Agent Host 不暴露任何安装方法**（`AGENTS.md:177` ✅ 已核实-原文）。
3. **AHP 协议 vs VS Code 专有扩展 RPC 边界**：并非所有能力都进了开放的 AHP 标准。源码明确区分了 `vscode/removeSessionArtifact`、`vscode/stopBackgroundWork`、`vscode/answerShellAuthentication`、`vscode/askDecisions` 等 VS Code 专属扩展 RPC，注明 **“does not extend the generated AHP protocol”**（`AGENTS.md:259-269` ✅ 已核实-原文）。
4. **对 DevEco 8.0 的直接边界**：DevEco CLI 目前仍依赖本机 DevEco Studio 且缺少 Linux 版，这是将端侧工程能力彻底下沉为「无头 Agent Host 底座」的前置工程约束（见 [Core AI Debugger · 学习笔记 04](../core-ai-debugger/core-ai-debugger-学习笔记04-概念总览与AI内核协同.md)）。

---

## 待深化

- [ ] 精读 `microsoft/vscode` 中 `src/vs/platform/agentHost/common/state/protocol/channels-session/actions.ts`，核对 `ChatTurnStarted` 到 `ChatTurnComplete` 的精确状态机动作列表。
- [ ] 核实 `run_program`（Programmatic Tool Calling）所用的本地 JS 沙箱实现（Node VM / QuickJS / Worker）及其超时与内存上限。
- [ ] 对照 DevEco 8.0 的 ACP / MCP 接入方案，确认哪些能力应作为开放协议、哪些保留为 DevEco Studio 内部扩展通道。

## 参考

- `microsoft/vscode` 源码：`src/vs/platform/agentHost/AGENTS.md:25-33, 116-145, 177, 253-273, 342-355`（✅ 已核实-原文）
- `microsoft/vscode` 源码：`src/vs/platform/agentHost/common/state/protocol/version/registry.ts:19, 36-39`（✅ 已核实-原文）
- `microsoft/vscode` 源码：`src/vs/platform/agentHost/common/agent.ts:33` & `agentService.ts`（✅ 已核实-原文）
- [The Copilot harness: Building on a shared foundation](https://code.visualstudio.com/blogs/2026/11/18/copilot-harness)（2026-11-18 官方博客，✅ 已核实-原文）
- [Visual Studio Code 1.151 Release Notes](https://code.visualstudio.com/updates/v1_151)（2026-12-15 官方发布说明，✅ 已核实-原文）
- [Visual Studio Code 1.146 Release Notes](https://code.visualstudio.com/updates/v1_146)（2026-11-11 官方发布说明，✅ 已核实-原文）
- [DevEco 8.0 · 传统 IDE 的 AI 嵌入与界面优化竞品分析](../../reports/2026-12/DevEco8.0_传统IDE的AI嵌入与界面优化竞品分析_20261218.html) / [用户体验系统报告第 13 章](../ai-experience-system-report/index.html#comp-vscode-kernel)
