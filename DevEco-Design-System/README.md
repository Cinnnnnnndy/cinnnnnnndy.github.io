# DevEco Design System

基于本地 Pixso 矢量 AST（133,622 矢量节点）全量提取构建的 **DevEco 双设计系统**，并吸收开源 JetBrains IntelliJ NewUI（ExpUI）与 `openharmony-sig/deveco-code` AI Agent IDE 组件。

## 在线预览（GitHub Pages）

- **设计系统总览页**：https://cinnnnnnndy.github.io/DevEco-Design-System/
- **鸿蒙 HDesign 2.0 全量色卡**：https://cinnnnnnndy.github.io/DevEco-Design-System/#tokens
- **PC/Mac NewUI 全量色阶与字阶**：https://cinnnnnnndy.github.io/DevEco-Design-System/#official-names
- **Pixso 原生图标库（995 个零重绘 SVG + Token）**：https://cinnnnnnndy.github.io/DevEco-Design-System/#icons
- **12 套官方页面脚手架（整窗 / 分屏 / 弹窗 / 抽屉）**：https://cinnnnnnndy.github.io/DevEco-Design-System/#scaffolds
- **Agent 四层 GUI 对话元件（38 类：对话流基元 16 / 编排 8 / 输入区 6 / 页面级 8）**：https://cinnnnnnndy.github.io/DevEco-Design-System/#agent-units
- **23 个核心组件文档与实时工作台**：https://cinnnnnnndy.github.io/DevEco-Design-System/#components
- **AI Coding Agent Harness（轻量路由 · 单任务 ≤ 30.2 KB）**：https://cinnnnnnndy.github.io/DevEco-Design-System/design-system/AGENTS.md
- **全局紧凑铁律与 20 条排坑库**：https://cinnnnnnndy.github.io/DevEco-Design-System/design-system/ai/rules.compact.md · [`gotchas.json`](design-system/ai/gotchas.json)
- **跨模型 Skill 与 23 项自动化门禁**：https://cinnnnnnndy.github.io/DevEco-Design-System/#skill-guide

## 双设计系统支持

| 系统 | 根节点声明 | 主题 | 核心特征 |
| :--- | :--- | :--- | :--- |
| **鸿蒙原生端（HarmonyOS NEXT HDesign 2.0）** | `data-system="harmony"` | `dark` / `light` | 正文 16vp，主色 `#0A59F7` / `#317AF7`，顶栏 44px，状态栏 32px，34vp 按钮，28vp 胶囊页签，毛玻璃侧栏 |
| **PC / Mac 当代桌面端（IntelliJ NewUI）** | `data-system="pc-mac"` | `dark` / `light` / `light-contrast` | 正文 13px，8 大官方色系（186 色），顶栏 40px，状态栏 28–29px，28px 按钮，40px 底条页签 |

## 目录结构

```text
.
├── index.html                           # GitHub Pages 根入口（设计系统总览页）
└── design-system/
    ├── AGENTS.md                        # AI Agent 轻量入口路由（5 场景任务包，单任务总上下文 ≤ 30.2 KB）
    ├── SKILL.md                         # 跨模型高还原度全量参考手册（Claude / Codex / Cursor / Gemini）
    ├── DESIGN.md                        # Pixso 矢量 AST 提取的完整规格表
    ├── ai/                              # 轻量紧凑规则、5 场景任务包 (bundles/*.md)、结构化排坑 (gotchas.json) 与机读字典 (catalog.json)
    ├── tokens/                          # foundation / semantic / components / ai / index.css
    ├── icons/                           # 1007 个 icon.pix 原生 SVG 雪碧图 (sprite.svg)、检索清单与槽位映射 (semantic-map.json)
    ├── scaffolds/scaffolds.json         # 12 套 Pixso 实测校准页面脚手架 (S1–S12)
    ├── components/                      # React / TSX 组件源码
    ├── docs/                            # 23 个核心组件文档
    ├── compare/                         # 6 组 Pixso 1:1 原稿对照
    ├── examples/                        # 整窗 Pattern 与实战诊断工作台 Demo
    └── scripts/
        ├── build-ai-harness.js          # 源码 → AGENTS.md / bundles / catalog.json 自动构建器（含 --check）
        ├── init-agent.js                # 跨工具（AGENTS.md / CLAUDE.md / .cursor/rules）一键同步器
        ├── verify-fidelity.js           # 23 项自动化还原度硬门禁（支持 --fix 与 --json）
        └── extract-pixso-icons.js       # Pixso 矢量 AST 无损图标提取脚本
```

## 快速接入与还原度校验

1. **引入样式并在容器根节点声明系统与主题**：
   ```html
   <link rel="stylesheet" href="design-system/tokens/index.css">
   <div data-system="harmony" data-theme="dark">...</div>
   ```
2. **使用 AI 模型构建页面时（轻量工作流 ≤ 30.2 KB）**：先读 `design-system/AGENTS.md` 选 **1 个**匹配任务包，再仅加载 `design-system/ai/rules.compact.md` + 对应的 `design-system/ai/bundles/<task>.md`；也可运行一键同步到业务仓库：
   ```bash
   node design-system/scripts/init-agent.js --target <你的仓库路径>
   ```
3. **运行 23 项自动化还原度门禁（支持 `--fix` 自动修复与 `--json` 结构化定位）**：
   ```bash
   node design-system/scripts/verify-fidelity.js --fix --json
   ```
