---
name: deveco-design-system
description: 使用 DevEco 双设计系统（鸿蒙原生端 HarmonyOS NEXT HDesign 2.0 与 PC/Mac 当代桌面端 IntelliJ NewUI）构建或重构 IDE 页面与组件。当需要搭建 DevEco Studio、DevEco Code、鸿蒙原生 IDE 界面、工具窗口、代码编辑器、弹窗或使用 design-system/ 时触发此 skill。
---

# DevEco 设计系统 Skill（v2 · Pixso 矢量 AST 全量对齐版）

人和任意 AI 模型（Claude / Codex / Cursor / Gemini）共用同一份规范。构建或重构 DevEco Studio / DevEco Code / 鸿蒙原生 IDE 界面时必须遵循本 Skill，确保跨模型搭建依然保持 Pixso 原稿级高还原度。

## 必读顺序（AI 建模前必须先读）

> **推荐轻量入口（总上下文 ≤ 45 KB）**：无需全量吞读本手册（38KB）与 `scaffolds.json`（36KB）。优先读取 **[AGENTS.md](AGENTS.md)** → **[ai/rules.compact.md](ai/rules.compact.md)** → 对应的 **1 个 [ai/bundles/\<task\>.md](ai/bundles)**（含脚手架、组件白名单、图标槽位、专属排坑与 Gold Example）；仅当遇到任务包未覆盖的特殊边界时，再查阅本全量深度参考手册。
>
> **源码同步**：若改动 `tokens/*.css`、`scaffolds/scaffolds.json`、`icons/semantic-map.json`、`ai/gotchas.json` 或 `ai/tasks.json`，完成后必须运行 `node design-system/scripts/build-ai-harness.js` 同步刷新生成产物。

1. **[AGENTS.md](AGENTS.md) & [ai/rules.compact.md](ai/rules.compact.md)**：意图路由表、全局紧凑铁律与高频排坑速查（也可直接查阅本文件 `design-system/SKILL.md` 全量参考）。
2. **[scaffolds/scaffolds.json](scaffolds/scaffolds.json)**（已按场景切分进 `ai/bundles/*.md`）：18 套源自 Pixso 原稿的页面级脚手架（整窗：`S1` IDE 主工作台 / `S2` AI Agent 会话工作台 / `S5` 欢迎页 / `S13` 全局搜索与替换 / `S16` Profiler 性能调优泳道；分屏：`S10` 代码+预览左右分屏 / `S11` Diff 对比分屏 / `S12` 上下诊断分屏 / `S14` Git Commit & AI Diff / `S17` ArkUI Inspector 三栏检视器 / `S18` 调试 Inline Value + HiLog；弹窗：`S3` 双栏设置弹窗 / `S6` 标准表单弹窗 / `S7` 危险告警弹窗；抽屉与面板：`S4` 无顶栏工具窗 / `S8` 右侧滑出抽屉 / `S9` 全局命令面板 / `S15` 插件/MCP/Skill 市场）——**写任何页面、分屏或弹层前必须先选脚手架，严禁从零手拼布局**。
3. **[icons/semantic-map.json](icons/semantic-map.json)** & **[icons/manifest.json](icons/manifest.json)** & **[icons/sprite.svg](icons/sprite.svg)**：1007 个 `icon.pix` 原生 SVG 图标（零重绘 + CSS Token 绑定，按槽位精确取用）。
4. **[ai/catalog.json](ai/catalog.json) & [references/quick-reference.md](references/quick-reference.md)**：`data-system`、`data-theme`、全部 `.de-*` 类名与状态属性字典、Token 速查。
5. **[preview/index.html](preview/index.html)**：一页总览（含全量色卡、图标库 `#icons`、页面脚手架 `#scaffolds`、双系统工作台 `#specimens`、组件文档 `#components` 与 6 组 Pixso 原稿对照 `#compare`）。

---

## 一、两套设计系统选择规则（MUST）

写任何页面或组件前，**必须在容器根节点显式声明 `data-system` 与 `data-theme`**：

| 系统名 | 根节点属性 | Pixso 真相源 | 几何尺寸与视觉特征（严禁混用） |
| :--- | :--- | :--- | :--- |
| **鸿蒙原生端 (HDesign 2.0)** | `data-system="harmony"`<br>`data-theme="dark" \| "light"` | `鸿蒙IDE_v1.1.0_PC端组件库.pix`<br>`👉🔥【2.0】基础范式🔥👈.pix`<br>`DevEco Studio NEXT-AI IDE.pix` | • 正文 `16vp`（行高 `22px`），补充 `14vp`，标题 `20vp`<br>• 主色浅 `#0A59F7` / 深 `#317AF7`；面板底浅 `#F1F3F5` / 深 `#202224`；代码编辑区浅 `#FFFFFF` / 深 `#131416`<br>• 顶栏高 `44px`，底栏高 `32px`，侧边图标条宽 `44px`<br>• 按钮高 `34px` `r=8px`（次按钮 `10%` 叠加底配蓝字，告警按钮 `10%` 底配红字）<br>• 输入框 / 搜索 / 下拉 / 树行 / 菜单项高 `28px` `r=4px`<br>• 代码页签高 `28px` 胶囊形 `r=6px`（选中 `10%` 叠加底）<br>• 弹窗 `r=16px` + `Elevation 55` 阴影 |
| **PC / Mac 当代桌面端 (NewUI)** | `data-system="pc-mac"`<br>`data-theme="dark" \| "light" \| "light-contrast"` | `【NewUI】鸿蒙IDE-当代.pix`<br>`icon.pix`<br>`DevEco Studio（当代）chat.pix`<br>+ 只读输入 `deveco-intui-kit/` | • 正文 `13px`（行高 `16px/18px`），小字 `12px`<br>• 官方色阶 `Light/Dark Gray 1–14`；主色 `#3574F0`；深色面板 `#2B2D30`、编辑器 `#1E1F22`、列表选中 `#2E436E`<br>• 顶栏高 `40px`，底栏高 `24px`，侧边图标条宽 `40px`<br>• 按钮 / 输入框高 `28px`（小号 `24px`）`r=4px`，次按钮带 `1px` 描边<br>• 树行高 `24px` `r=4px`；菜单项高 `26px`<br>• 代码页签高 `40px` 矩形，选中态底部 `3px` 蓝色指示条 |

---

## 二、保证高还原度的五条铁律（MUST & MUST NOT）

### 1. 严禁手写私有组件 CSS，100% 走 `tokens/index.css` 与 `.de-*` 类名
- 页面头部必须引入 `design-system/tokens/index.css`。
- 若页面是分析报告或规范卡片页，外框统一引入 `deveco-intui-kit/src/tokens.css` + `site/launcher.css`（复用 `.page`、`.mast`、`.sidebar .cat`、`.card` 岛屿卡片），内部样张舞台挂载 `<div data-system="..." data-theme="...">`。
- **禁止**在页面的 `<style>` 或内联 `style` 中硬编码 `#xxx` 十六进制颜色、私有圆角或私有阴影。所有表面色走 `var(--surface-*)`，文字走 `var(--text-*)`，描边走 `var(--line)` / `var(--border-control)`。

### 2. 直接复制标准页面脚手架（18 套 Pixso 原稿核准骨架，严禁从零手拼）
其他模型搭建任何页面、分屏、弹窗或抽屉前，**必须先从 `design-system/scaffolds/scaffolds.json` 中选取对应骨架直接复制**，并严格遵守下表经 Pixso 矢量 AST 实测核准的像素基准：

| 分类 | 脚手架 ID | Pixso 原稿实测像素基准（不得随意缩放） |
| :--- | :--- | :--- |
| **整窗工作台** | `S1 · ide-workbench`<br>`S2 · ai-chat-workbench`<br>`S5 · welcome-screen`<br>`S13 · find-in-files`<br>`S16 · profiler-lanes` | • `Main Window (1536×960)`：窗口 `r=10px`，NewUI 顶栏 `40px` / 状态栏 `28–29px` / 左右 Stripe `40–41px`（鸿蒙顶栏 `44px` / 状态栏 `32px` / Stripe `44px`）<br>• `TUI / Chat (1440×800)`：顶部 `40px` + 侧栏日期分组 `.de-nav__label` + 单行截断 `.de-nav__item`，**严禁叠加 `.de-studio`**<br>• `Welcome Screen (797×649)`：左侧导航宽 `220px`（原稿 `221px`）<br>• `S13 Find in Files`：`.de-find-bar` + StarCode 搜索双级高亮（选中 60%/70%、未选中 30%/35%）<br>• `S16 Profiler Lanes`：`.de-lane-row` 严格使用 `--lane-*` 18 色与 `--heat-cool..escape` 8 级热力板 |
| **分屏场景** | `S10 · editor-preview-split`<br>`S11 · diff-review-split`<br>`S12 · top-bottom-split`<br>`S14 · git-commit-diff`<br>`S17 · arkui-inspector`<br>`S18 · hilog-inline-debug` | • 左右分屏 `.de-split-pane` + 垂直分割柄 `.de-splitter (1px + 7px 热区)`；上下分屏 `.de-split-pane--vertical` + 横向分割柄 `.de-splitter--h`<br>• Diff 对比严格走 Pixso `replaceRed/replaceGreen` 与 StarCode `60%` 行号槽（`.de-code-diff-row--del/--add`）<br>• `S17 Inspector` 三栏（Tree + 2D/3D Canvas + Attributes），`S18` 行内变量值固定 `20px` 间隔 + HiLog `V/D/I/W/E/F` 6 级筛选 |
| **设置与弹窗** | `S3 · split-settings-dialog`<br>`S6 · standard-form-dialog`<br>`S7 · alert-confirm-dialog` | • `Settings (883×606)`：左侧树含搜索框、宽 `240–283px`，有纵向分栏时**必须保留**顶栏 (`36px`) 与底栏 (`54px`) 1px 分割线<br>• `Modal Form (507×259)` / `鸿蒙 6.1.1`：无纵向分栏时**不加**顶/底分割线；NewUI `r=8px`、鸿蒙 `r=16px` `pad=16/20px`、按钮 `gap=12px`<br>• `Alert (420×172)`：内边距 `20px`，左图标 `28×28` + `12px` 间距，**「不再提示」复选框在正文下方**（不与底栏按钮同行） |
| **抽屉与面板** | `S4 · studio-tool-panel`<br>`S8 · side-drawer`<br>`S9 · command-palette`<br>`S15 · plugin-mcp-market` | • `S4` 是**唯一**合法使用 `.de-window.de-studio` 的无顶栏纯工具窗（严禁放 `.de-titlebar`）<br>• `Side Drawer`：宽 `340px`，固定头/滚动体/固定底 + 左 1px 描边<br>• `Search Everywhere (650×320)`：宽 `650px`，Tab 栏 `40px`，搜索栏 `37px`，**结果行高 `24px`**，底栏 `34–36px`<br>• `S15 Marketplace & Skills`：`.de-market-card` 含全局/工程 Skill 与关闭态图标标题置灰规范 |

#### 骨架 A：鸿蒙原生 IDE 整窗 (`HarmonyIdeWindow`)
```html
<section class="de-window" data-system="harmony" data-theme="dark" style="min-height:480px">
  <!-- 1. 44px 顶栏 -->
  <header class="de-titlebar">
    <span class="de-titlebar__mark">A</span>
    <div class="de-titlebar__group">
      <button type="button" class="de-titlebar__pill">Healthy_life ▾</button>
      <button type="button" class="de-titlebar__pill">⑂ Master ▾</button>
    </div>
    <span class="de-titlebar__spacer"></span>
    <div class="de-titlebar__group">
      <button type="button" class="de-titlebar__pill">💻 MyPC (Designed for phone) ▾</button>
      <button type="button" class="de-titlebar__pill">⊞ Entry ▾</button>
    </div>
    <span class="de-titlebar__spacer"></span>
    <div class="de-window__controls" aria-hidden="true">
      <button type="button" tabindex="-1">🔨</button>
      <button type="button" tabindex="-1" style="color:var(--color-success)">▶</button>
      <button type="button" tabindex="-1" style="color:var(--color-success)">🐞</button>
      <button type="button" tabindex="-1">–</button>
      <button type="button" tabindex="-1" data-close>×</button>
    </div>
  </header>

  <!-- 2. 主体区：左侧图标条 + Project 树 + 右侧代码主区 -->
  <div class="de-window__body">
    <nav class="de-stripe" aria-label="侧边工具条">
      <button type="button" class="de-icon-button de-icon-button--m" aria-label="Project" aria-pressed="true">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M1.8 3.5A1.3 1.3 0 0 1 3.1 2.2h3.1c.4 0 .78.18 1.02.5l.86 1.1h4.82A1.3 1.3 0 0 1 14.2 5.1v7.4a1.3 1.3 0 0 1-1.3 1.3H3.1a1.3 1.3 0 0 1-1.3-1.3V3.5Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>
      </button>
      <button type="button" class="de-icon-button de-icon-button--m" aria-label="Search">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M10.2 10.2 13.5 13.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>
      </button>
    </nav>

    <!-- 目录节点自动渲染矢量文件夹图标；文件节点使用 .de-tree__badge -->
    <aside class="de-nav" aria-label="Project" style="width:220px">
      <div class="de-toolbar" style="padding:0 6px;min-height:36px;background:transparent">
        <span class="de-toolbar__title">Project ▾</span>
      </div>
      <ul class="de-tree">
        <li>
          <details class="de-tree__node" open>
            <summary class="de-tree__row">
              <span class="de-tree__chevron">›</span>
              <span class="de-tree__name"><strong>MyApplication</strong></span>
            </summary>
            <ul class="de-tree__children">
              <li><div class="de-tree__row" data-selected="true"><span class="de-tree__badge">A</span><span class="de-tree__name">EntryAbility.ets</span></div></li>
              <li><div class="de-tree__row"><span class="de-tree__badge" data-ext="cpp">C</span><span class="de-tree__name">BadgeCardComponent.cpp</span></div></li>
              <li><div class="de-tree__row"><span class="de-tree__badge" data-ext="json">&#123;&#125;</span><span class="de-tree__name">module.json5</span></div></li>
            </ul>
          </details>
        </li>
      </ul>
    </aside>

    <div class="de-main">
      <div class="de-tabs" role="tablist" data-tabs>
        <div class="de-tab" data-selected="true">
          <button type="button" role="tab" class="de-tab__main" aria-selected="true"><span class="de-tree__badge">A</span> EntryAbility.ets</button>
          <button type="button" class="de-tab__close" aria-label="关闭">×</button>
        </div>
      </div>
      <div class="de-code-editor">
        <div class="de-code-alert-card"><span style="color:var(--color-success)">✓</span> 0 告警 · ArkTS Linter</div>
        <div class="de-code-line"><span class="de-code-gutter">1</span><span class="de-code-content"><span class="kw">import</span> UIAbility <span class="kw">from</span> <span class="str">'@ohos.app.ability.UIAbility'</span>;</span></div>
        <div class="de-code-line" data-current="true"><span class="de-code-gutter">2</span><span class="de-code-content"><span class="kw">export default class</span> <span class="fn">EntryAbility</span> <span class="kw">extends</span> UIAbility &#123;&#125;</span></div>
      </div>
      <footer class="de-statusbar">
        <span class="de-crumb">Healthy_life › entry › src › main › ets › <strong>EntryAbility.ets</strong></span>
        <span class="de-statusbar__group">
          <span class="de-lsp-pill"><span class="de-lsp-pill__dot">2</span> LSP Service</span>
          <span>134/2,275</span>
          <span>UTF-8</span>
        </span>
      </footer>
    </div>
  </div>
</section>
```

#### 骨架 B：模态弹窗与表单控件 (`Dialog` + `Select` + `Switch` + `Button`)
```html
<div class="de-dialog">
  <header class="de-dialog__header">
    <h3 class="de-dialog__title">新建鸿蒙模块</h3>
  </header>
  <div class="de-dialog__body">
    <div class="de-field">
      <span class="de-field__label">Module Name</span>
      <label class="de-input" data-state="error">
        <input type="text" value="entry_invalid!" aria-label="Module Name">
      </label>
      <div class="de-error-tip">模块名称仅支持字母、数字与下划线（4.6报错tips）</div>
    </div>
    <div class="de-field">
      <span class="de-field__label">Device Type</span>
      <span class="de-select">
        <select aria-label="Device Type"><option>Phone / Tablet / 2in1</option></select>
      </span>
    </div>
    <div class="de-row">
      <label class="de-choice"><input type="checkbox" class="de-checkbox" checked> <span>启用 Stage 模型</span></label>
      <label class="de-choice"><input type="checkbox" role="switch" class="de-switch" checked> <span>自动生成 Native C++</span></label>
    </div>
  </div>
  <footer class="de-dialog__footer">
    <button type="button" class="de-button de-button--secondary de-button--m">Cancel</button>
    <button type="button" class="de-button de-button--primary de-button--m">Confirm</button>
  </footer>
</div>
```

### 3. 图标库规范（MUST USE Pixso SVG + Token，严禁重新绘制）
- 所有 IDE 图标已从本地 `icon.pix` 矢量 AST 无损提取为 995 个官方 SVG（354 个鸿蒙 NEXT + 641 个 PC/Mac NewUI），并自动将单色/语义色绑定至 `currentColor`（`var(--icon)`）与 `var(--color-info / success / warning / error)`：
  - 雪碧图：`design-system/icons/sprite.svg`
  - 检索清单：`design-system/icons/manifest.json`
- **禁止模型手写或重绘 `<svg><path .../></svg>`**；必须通过 `<svg class="de-svg-icon"><use href="../icons/sprite.svg#<id>"/></svg>` 引用，或直接拷贝 `manifest.json` 中对应图标的 Token 化 `<svg>`。

### 4. 保护区、样式隔离与高频防坑硬规则（MUST FOLLOW）
- **严禁修改 `deveco-intui-kit/` 目录下的任何文件**。
- **严禁再用操作系统自带的「文件管理器」「备忘录」「记事本」充当 DevEco IDE 窗口**。
- **严禁使用 `Inter` 或 `Helvetica` 字体**；UI 字体必须走 `--font-ui`（HarmonyOS Sans SC），代码字体走 `--font-mono`（JetBrains Mono）。
- **严禁把鸿蒙 AARRGGBB（如 `#E5000000`）当成 CSS `#RRGGBBAA` 直接写进样式**。
- **宿主样式穿透隔离**：任何文档页/外层壳禁止写裸标签样式（如 `footer`、`p`、`code`、`hr`）去影响 `[data-system]` 内部；组件预览画布（`.stage` / `.comp-stage` / `.workbench-stage`）必须始终使用自身 `[data-theme]` 对应的 `var(--surface-window)`，绝不继承外层页面的浅/深背景，杜绝反色（白底白字或黑底黑字）。
- **小尺寸徽标与图标居中**：任何高度 ≤ 24px 的徽标/图标按钮（如 `.de-tree__badge`、`.de-titlebar__mark`、`.de-menu__icon`）必须使用 `display: inline-flex; align-items: center; justify-content: center; line-height: 1;`，严禁省略 `line-height: 1` 导致继承行高下溢贴底。
- **严禁 Emoji / Unicode 伪图标与手绘 `<svg>`**：不得使用 `🔨 ▶ 🐞 💻 ⊞ ⑂ ✦ ⚠ 🔖 ⌕ ■` 等符号替代图标，也不得手写 `<svg><path .../></svg>`；一律引用 `design-system/icons/sprite.svg#<pixso-id>`。
- **交互切换控件顺序固定**：所有双系统切换栏统一为 **左 `harmony`（鸿蒙 2.0）、右 `pc-mac`（PC/Mac NewUI）**，主题顺序统一为 **深色 → 浅色 → 高对比**，禁止随默认卡片翻转位置。
- **色卡与 Token 必须全量直出**：展示色板时直接从源 JSON（`pc_lib-styles.json`、`tokens.json`）全量生成，避免只做局部摘要导致缺失色阶。
- **`.de-window` 与 `.de-studio` 严格互斥**：只要窗口包含顶栏 `.de-titlebar`，就**只能使用 `.de-window` + `.de-window__body`**（顶栏在上，下方图标条/侧栏/主区横向排列），**严禁再叠加 `.de-studio`**；`.de-studio` 仅用于无顶栏的纯横向工具窗（`StudioToolWindow`）。
- **侧栏分组标题与会话条目严格区分**：日期/分类分组标题（如 `Today`、`2026/8/30`）用 `<div class="de-nav__label">`，可点击会话/导航条目必须用 `<button class="de-nav__item"><span class="de-nav__text">...</span></button>`（自动单行省略号截断），**严禁把 `.de-nav__label` 用在或嵌套在可点击条目里**。
- **图标颜色继承铁律**：`.de-svg-icon` 必须保持 `color: inherit`（禁止在图标类本身写死 `color: var(--icon)`），保证蓝色激活态、主按钮、深色顶栏内图标自动反白。
- **AI Agent IDE 实战组件与工程细节（吸收自 `gitcode.com/openharmony-sig/deveco-code`）**：
  - 工具调用折叠卡用 `.de-tool-call`（`<details>` + `.de-tool-call__trigger`），工具报错重试用 `.de-tool-error`，Diff 增删统计用 `.de-diff-changes`（配 5 格红绿条），快捷键键帽统一用 `<kbd class="de-kbd">`，会话 Token 占用用 `.de-context-pill`，AI 思考流光用 `.de-shimmer`，轻提示用 `.de-toast-inline`。
  - **Agent 四层 GUI 对话元件体系（共 38 类，参考 DevKit TUI 四层架构并针对 GUI IDE 深化）**：
    - `01 对话流基元（16 类）`：`.de-unit-user`（不折）、`.de-chat-bubble`、`.de-unit-thinking`（默认单行）、`ContextToolGroup`、`.de-unit-action`（固定 24px 三段式）、`.de-unit-result`（封顶 200px 内滚）、行内 Diff 预览卡、`.de-unit-plan`、`.de-unit-approval`（永不折）、`.de-tool-error`（永不折）、`.de-ai-status`、`.de-progress`、`.de-compaction`、`.de-unit-footer`、GUI 多媒体/真机预览卡、门禁验证证据卡。
    - `02 编排类元件（8 类）`：角色归属徽标、`.de-subagent` 子 Agent 任务卡、并行泳道摘要、后台任务胶囊、跨 Agent 交接分隔线、审批队列条、`.de-phase-bar` 阶段时间线、中断恢复锚点。
    - `03 输入区单元（6 类）`：`.de-composer` 多行富输入栏、上下文引用芯片栏、Agent/Plan/Ask 模式与模型选择器、`.de-queued` 队列预备条、`.de-context-pill` 环形上下文占用、斜杠命令补全条。
    - `04 页面级元件（8 类）`：会话头部状态栏、会话侧栏运行蓝点/待审琥珀点（`.de-dot-status`）、折叠时机偏好、权限策略开关、MCP/技能连接开关、变更文件审查头、快捷键速查条、底栏全局状态锚点。
  - 所有耗时、Token 计数、Diff 行数必须声明 `font-variant-numeric: tabular-nums` 防止数字跳动；动效必须提供 `@media (prefers-reduced-motion: reduce)` 降级。

---

## 三、跨模型高还原度验证闭环（Automated Fidelity Gate）

任何模型完成页面编写或修改后，**必须按顺序执行以下两步验证才允许汇报完成**：

### 第一步：运行自动化门禁脚本（0.2 秒 CLI 静态与 Token 检查）
```bash
node design-system/scripts/verify-fidelity.js <你的页面路径.html>
```
该脚本会自动拦截（26 项硬门禁）：
1. 未引入 `tokens/index.css` 或缺失 `data-system` / `data-theme` 声明；
2. 误用 `Inter` 字体或引用了不存在的 `--*` CSS 变量；
3. `.de-*` 组件上硬编码了私有 HEX 颜色，或误把鸿蒙 8 位 `AARRGGBB` 当 CSS 颜色；
4. 页面存在断链或缺失图片/静态资源；
5. 手绘 `<svg>` 或使用 Emoji/Unicode 伪图标（`🔨 ▶ 🐞 💻 ⊞ ⑂ ✦ ⚠ 🔖 ⌕ ■`）；
6. 编造不存在的 `sprite.svg#<id>` 图标 ID（实时核对 `icons/manifest.json` 995 个真实 ID）；
7. 系统切换按钮顺序颠倒（必须左鸿蒙、右 PC/Mac）；
8. `<style>` 中出现未限域的裸 `footer`/`header`/`hr` 穿透规则，或 `inline-grid` 缺少 `line-height: 1` 导致小徽标下溢错位；
9. `.de-svg-icon` 写死 `color: var(--icon)` 导致反色按钮内图标变灰；
10. 带 `.de-titlebar` 的标准窗口误加 `.de-studio` 导致顶栏被挤到左侧，或将 `.de-nav__label` 错用于会话条目内；
11. 卡片/提示块/Callout 使用禁止的左侧加粗彩色竖条（`border-left: >=3px solid ...`）；
12. `components.css` 内 `inline-grid` 缺 `line-height: 1`、`.de-svg-icon` 破坏继承、或 `.de-stripe__group` 缺少 `align-items: center`；
13. 语义图标槽位违规（`sa-grad-*` 外溢到文件芯片、`nu-nodes-homefolder` 误用于 MCP/Skill/Patch、`add` 误用于复制）；
14. **未定义 `.de-*` 伪造类名拦截（Rule 16）**：所有 `class="de-*"` 必须真实存在于 `tokens/components.css` / `tokens/ai.css` / `chrome.css` 或页内 `<style>`，严禁凭记忆编造类名（如 `.de-diff-row`）；
15. **`.de-dot-status` 属性校验（Rule 17）**：必须使用 `data-tone="warn|success|error"`，严禁误用 `data-state=`；
16. **同色系蓝底蓝字低对比度拦截（Rule 18）**：禁止同一规则同时写 `var(--surface-selected)` 背景与 `color: var(--color-info)` 蓝字；
17. **鸿蒙版 `--border-control` 透明边框预警（Rule 19）**：`data-system="harmony"` 下 `--border-control` 为 `transparent`，自定义卡片/设备外框严禁依赖 `--border-control` 描边，必须改用 `var(--line)` 或 `var(--text-tertiary)`；
18. **`.de-stripe__group` 居中审计（Rule 20）**：保障 44px 侧边工具条内按钮严格水平居中，禁止贴左错位；
19. **Session 新建入口规范拦截（Rule 21）**：侧栏「新建会话 / New Conversation」严禁用 `.de-button--secondary`，必须使用 `.de-session-sidebar__new`；
20. **侧栏多筛选器单行与宽度规范拦截（Rule 22）**：侧栏内 ≥ 4 项筛选器严禁用 `.de-chip-row` 折行，必须改用单行等宽 `.de-segmented.de-segmented--full`；鸿蒙侧栏宽建议 `300px`；
21. **`.de-splitter` 1px 细线分割线规范拦截（Rule 23）**：`.de-splitter` / `.de-splitter--h` 视觉实线厚度必须 ≤ `2px`（推荐 `1px` 配 `::after` 7px 透明拖拽热区），禁止直接使用 `width: 4px` / `height: 4px` 实色粗灰条；
22. **`.de-composer__ctx` 内置与工具条防折行拦截（Rule 24）**：使用 `.de-composer` 时上下文芯片栏（`.de-composer__ctx`）必须内置于输入框顶部，严禁在外部堆叠 `.nx-ctx-bar`，底部栏按单行不折行排布。
23. **Session 相对时间禁秒与单层焦点框拦截（Rule 25）**：Session 列表（`.nx-sess-row__time` / `.de-nav__meta`）严禁出现 `\d+s` 读秒（须使用 7 档梯度：`now` / `Xm` / `Xh` / `Xd` / `MM/DD` / `YYYY/MM`）；`.de-composer__input:focus-visible` 严禁残留 `box-shadow` 引发双层蓝框；模型入口禁错用 `#hm-ic-ide-3d`。
24. **`semantic.css` 未定义 Token 引用防复发拦截（Rule 80c）**：每次运行都会扫描 `tokens/semantic.css` 内所有无 fallback 的 `var(--*)` 引用，必须在 `tokens/foundation.css` 或 `tokens/semantic.css` 中真实定义（例如 `pc-mac dark` 的 `--color-error` 必须指向已定义的 `--ij-dark-red-6` `#db5c5c`，严禁引用不存在的 `--ij-dark-red-7` 导致错误色回退为普通文字色）。

### 第二步：浏览器实测与深浅双主题走查
1. 在浏览器中打开页面，分别切换 `data-theme="dark"` 与 `data-theme="light"`（以及 `data-system="harmony"` 与 `data-system="pc-mac"`）。
2. 对照 `design-system/preview/index.html#compare` 中的 Pixso 原稿帧，确认：
   - 顶栏、状态栏、页签栏、横幅均保持单行不折行（`white-space: nowrap`）；
   - 深色模式下弹窗标题（`.de-dialog__title`）、次级说明文字（`--text-secondary` >= 4.5:1）、菜单快捷键对比度清晰可读；
   - 工程树目录节点带有矢量文件夹图标，文件节点带有彩色扩展名徽标（`.de-tree__badge`）。


---

## 九、Agent 对话流与 AI 体验融合硬规范（源自 `Code&Studio体验融合.pix`）

构建 DevEco Code / Studio AI 对话、Subagent 编排、组合输入区与 Session 管理时，必须严格遵守以下从 Pixso 官方稿件抽取的视觉与状态机铁律：

1. **AI 正文回答严禁套卡片（`.de-unit-prose`）**：无底色、无边框、无圆角，直接裸排在对话流画布上；仅用户提问（`.de-unit-user`）使用 `r=8` 无描边浅底色块作为每轮起点锚点，且最后一条提问支持点击原地编辑（与底部输入框共存）。
2. **Deep Thinking 严禁使用螺旋 Logo（`.de-unit-thinking`）**：仅保留 `16×16` 折叠箭头（`sprite.svg#hm-ic-ide-arrow`）+ `Deep Thinking` + 耗时 `(已思考 5分30秒)`；思考中内容区高度上限 **`160px`**，手动展开无上限，思考结束后自动收起。
3. **工具调用无卡片化（`.de-unit-toolcall`）与代码块折叠规则**：工具调用/检索过程（如 `正在搜索... 代码库 已搜索 120 个文件`）**严禁套外框卡片与底色**，采用「`20px` 标题行 + 左侧 `1px` 竖线 + 最多 **5 行** `20px` 文件行（`max-height: 100px` 贴底滚动）」，调用结束自动折叠，多次调用统一收纳折叠；代码块（`r=8` 细边框卡）默认 **5 行**，展开上限 **10 行**；手动滚动离开底部时出现 `32×32` 圆形去底部按钮（`.de-scroll-bottom`）。
4. **Task / Plan 待办与变更文件联动**：待办清单严格三态（规划态点击无效 / 执行态绿完成可定位、白黑进行可跟随、灰未执行无反应 / 完成态全绿）；出现修改文件列表（`680×28 r=4` + `全部拒绝/全部接纳`）后底部待办清单**自动折叠**；停止生成后保留进度并给「继续生成」入口。
5. **互动式意图确认三类分级**：① **强交互**（阻塞、不可跳过，全步骤有效后 `Submit` 激活）；② **弱交互**（默认项 + 倒计时自动执行，可取消）；③ **通知类**（不阻塞）。
6. **Subagent 并行协作卡片流**：顶部折叠条 `并行协作 · 当前对话 · N 运行中 · M 已完成 · K 失败`，**全部结束后自动折叠**；单卡含状态点 + 名称 + 模型标签 + **严格单行简介**；滚出视口时输入框上方提示，主结束子仍跑时提供「一键结束全部」。
7. **输入区与 Token 三段阈值**：模式分段 `Goal / Plan / Build` + 模型下拉 + `默认审批` + 4 类附件芯片 + 底部 `10px` 免责行；Token 圆环 `1%~75%` 亮灰 → `≥75%` 告警色（70%~80% 静默压缩）→ `100%` 输入框置灰禁用（悬浮支持编辑上限，最小 `50K`）。
8. **Session 侧栏（最小宽 `300px`）与 AI 设置**：会话 5 态（未开始 / 运行中 / 已暂停待确认 / 已结束 / 异常未读）+ 4 鼠标态（失焦 / 悬浮出停止或删除 / 聚焦 / 锁定失焦），收藏区按收藏瞬时时间排序，普通区按天切分且运行中置顶。
9. **补齐的 10 类 `NEW` 基本单元（共 4 层 48 类）**：对话流基元补齐检查点回滚（Checkpoint）、引用来源证据链（Citations）、末条提问原地编辑态、结构化产物卡（Artifact Card）；编排类补齐上下文压缩/记忆写入撤销条、并发审批队列批量决策条；输入区补齐生成中排队消息条（`.de-queued`）、`/` 斜杠命令补全浮层；页面级补齐模型供应商校验行、规则/记忆/归档管理行（均在预览页标注 `.de-tag--new` `NEW` 徽标）。
10. **AI 输出内容的结构性处理与渲染优化（`NEW`）**：
    - **固定四段节奏**：`结论先行（1–2 句）→ 结构化依据（文件行号芯片 / 紧致清单 / 指标表 / 受限代码块）→ 风险提示（均匀圆角 + 1px 中性细边 + 语义图标，严禁左粗彩条拼接卡片）→ 1–3 枚可点击后续动作芯片（.de-next-actions）`。
    - **禁止廉价装饰样式**：严禁使用「左 3px/4px 彩条 + 左直右圆」类 Notion/Bootstrap 拼接提示卡；辅助微标（如 `NEW`）统一采用无描边小圆角（`r=4px`）+ 低饱和半透底色，严禁高饱和粗彩框胶囊。
    - **标题与排版克制**：AI 正文内标题封顶 `H3/H4`（`13.5px–14px` 粗体），禁止出现大号 `H1/H2` 抢占视觉层级。
    - **实体自动链接化**：文件路径与行号（如 `EntryAbility.ets:13`）自动渲染为可点击 `.de-file-link` 芯片直跳编辑器，与普通行内 `<code>` 视觉分离。
    - **代码块与表格治理**：代码块默认 **5 行**、展开上限 **10 行**，超长整文件输出自动转为 **Artifact 产物卡**；表格（`.de-prose-table`）支持横向滚动、数值列 `tabular-nums` 右对齐。
    - **流式输出防抖**：未闭合代码块提前占位外壳、未闭合表格稳定行高；用户手动上滚时锁定视口不再抢焦点，底部浮现 `32×32` 去底部按钮。


---

## 十、Pixso 全 12 画布全量复查补漏规则（源自 `Code&Studio体验融合.pix`）

针对 `视觉飞机稿`、`飞机稿`、`Chat对话`、`Session管理`、`AI设置`、`登录+安装&引流`、`930版本`、`典型页面` 全 12 个画布复查补齐的精确交互边界：

1. **对话区宽度与工具输出上限**：对话内容区最大宽约 `600px`（约占 2/3）；工具运行中单行三段式为「加载态图标 + 固定工具名 + 单行动态步骤」；文件检索展开上限 **5 行**（超 5 项且悬停才出滚动条，新文件贴底），结果输出上限 **7 行**；无参工具仅留名称痕不展开，云端知识库可展开看引用链接。
2. **Diff 确认权限边界**：仅**最新一轮**修改文件支持文件级「接纳/拒绝」（悬浮显单文件操作，异常文件常驻），历史轮次未确认文件仅可打开浏览；单个 Diff 块不允许单独拒绝，仅支持单独接纳或批量拒绝/接纳。
3. **意图确认弹窗量化规范**：与输入框等宽且吸附其上方，弹出期间禁用输入框的添加文件/输入/切 Agent；单步选项 **1–9 个**（视口最多显 5 项，6–9 项滚动），总步骤 **≤5 步最佳（上限 9 步）**；按钮 **2–3 个**（确定居右、撤销居左；多步骤不提供跳过机制）。
4. **排队、异常与通知中心**：排队数字动态递减，轮到或手动/异常停止即消失（不驻留对话流）；InlineChat 排队不显具体数字；网络/设备/权限等不可修复异常仅提示原因不给修复按钮；聚合任务进度用「通知与决策中心」（收起 `2 task` / 展开 `task + 2 todo`）。
5. **Session 唯一性与筛选器**：全列表仅允许存在 **1 个**未开始的空对话且永远置顶；类型筛选器支持 `全部 / 待办 / 运行中 / 已完成`（筛选态隐藏按天时间印记）；卡片悬浮外露「停止生成」，`...` 菜单收「重命名 / 取消收藏 / 归档 / 停止并删除」。
6. **模型下拉、提示词库、迁移与登录空态**：模型下拉分「搜索(吸顶) / 列表(最多 5 条滚动) / 添加(吸顶)」，收藏模型后收藏在上；提示词库最多收藏 **3 个**（满额置灰提示）；未登录时 AI 设置子项可点但仅显登录链接；首次登录需勾选隐私条款，930 集成版安装结果弹窗 **5s 自动消失**；AI 卡片响应式最小宽：单行 `1062px` / 双行 `564px` / 三行 `496px`。
7. **Subagent 渐变形象规范（`方案一：渐变风格 1–8`）**：优先采用立体渐变几何形象（`.de-subagent-avatar` / `#sa-grad-1..8`，浅/深双底自适应），按角色固定映射：01 琥珀三瓣（协调）、02 粉红星芒（设计/视觉）、03 青绿三角（检索）、04 蓝紫倒三角（架构）、05 珊瑚 S 曲线（构建）、06 翠绿四叶环（测试）、07 天蓝四角星（审阅）、08 紫罗兰光束（调优），替代无辨识度的纯色圆点。


---

## 十一、图标槽位映射与防错红线（`icons/semantic-map.json` · MUST FOLLOW）

还原 DevEco IDE 或 AI Agent 界面时，**严禁按英文词根在 1007 个 `manifest.json` 原始 ID 中盲猜**。必须优先查 [`design-system/icons/semantic-map.json`](icons/semantic-map.json) 或下表按 **UI 槽位** 精准取用：

| 槽位分组 | UI 位置 / 语义 | 鸿蒙原生 (`harmony`) | PC / Mac (`pc-mac`) | 禁止误用提示 |
| :--- | :--- | :--- | :--- | :--- |
| 顶栏工具 | 运行 / 调试 / 停止 | `hm-工具栏-ic-ide-play` / `hm-工具栏-ic-ide-debug` / `hm-工具栏-stop` | `nu-general-actions-playback` / `nu-toolwindow-debug` / `nu-run-stop` | 勿用普通箭头替代 Run |
| 顶栏工具 | 构建 / 搜索 / 设置 / 分支 | `hm-工具栏-ic-ide-build` / `hm-工具栏-ic-ide-search` / `hm-工具栏-ic-ide-set` / `hm-工具栏-ic-ide-git` | `nu-toolwindow-build` / `nu-general-search` / `nu-general-settings` / `nu-vcs-branch` | 设置必用齿轮 |
| 顶栏与设备 | 设备选择器 / 运行模块 Entry | `hm-ic-ide-设备运行` / `hm-工具栏-ic-ide-application` | `hm-ic-ide-设备运行` / `nu-nodes-module` | **严禁用 `hm-ic-ide-设备`（OH 绿点徽标）充当真机或 Device Box 图标** |
| 左侧边栏 | AI 入口 / 文件树 / Git / 终端 | `hm-工具栏-ic-ide-chat` / `hm-工具栏-ic-ide-folder` / `hm-工具栏-ic-ide-git` / `hm-工具栏-ic-ide-terminal` | `nu-general-tool-windows-aiassistanttoolwindow` / `nu-toolwindow-project` / `nu-toolwindow-vcs` / `nu-toolwindow-terminal` | 保持单栏风格一致 |
| 左侧边栏 | Models / MCP & Skills / 历史 | `hm-ic-ide-ai填充` / `hm-ic-ide-skill` / `hm-ic-ide-history` | `nu-toolwindow-spark` / `nu-nodes-plugin` / `nu-general-history` | **严禁用 `nu-nodes-homefolder`（房子）充当 MCP/Skills** |
| 文件类型 | `.ets` / `.md` / `.ts` / `.json` | `hm-文件类型-树结构-arkts` / `nu-filetypes-markdown` / `nu-filetypes-javascript` / `hm-文件类型-树结构-json` | `hm-文件类型-树结构-arkts` / `nu-filetypes-markdown` / `nu-filetypes-javascript` / `nu-filetypes-json` | **同页同后缀必须唯一，严禁用 `sa-grad-*` 充当文件图标** |
| 代码变更 | Diff / 生成补丁 | `hm-ic-ide-diff` | `nu-vcs-diff` / `nu-vcs-patch` | **补丁按钮严禁用房子图标** |
| 对话操作 | 复制 / 重试 / 发送 / 语音 / 新建 | `hm-ic-ide-copy` / `hm-ic-ide-refresh` / `hm-ic-ide-send` / `hm-ic-ide-mic` / `hm-ic-ide-add` | `nu-general-copy` / `nu-general-refresh` / `hm-ic-ide-send` / `hm-ic-ide-mic` / `nu-general-add` | **复制必用双纸 Copy，严禁用 `add`/`plus`** |
| 状态与时间 | 完成 / 警告 / 失败 / 耗时 | `hm-ic-ide-ok` / `hm-ic-ide-warning` / `hm-ic-ide-fail` / `hm-调优-ic-ide-time` | `nu-general-actions-checked` / `nu-nodes-warningintroduction` / `nu-nodes-errorintroduction` / `nu-general-tool-windows-toolwindowclock` | 耗时用时钟，勿混用 Token 进度环 |
| 多智能体 | Subagent 角色与子任务 | `sa-grad-1` ~ `sa-grad-8` | `sa-grad-1` ~ `sa-grad-8` | **严禁外溢到普通文件芯片或非 Subagent 按钮** |

**图标防错 5 条硬红线（已接入 `verify-fidelity.js` 自动拦截）**：
1. `sa-grad-1..8` 仅允许用于 Subagent 角色菜单、子任务监控卡与编排条，禁止贴在 `.md`/`.ts`/`.json` 文件芯片旁；
2. 同一页面内相同扩展名文件（如多个 `.md` 页签）必须使用同一个图标 ID，禁止同后缀混色；
3. `nu-nodes-homefolder`（小房子）禁止出现在 `MCP`、`Skills`、`补丁`、`Patch`、`插件` 等非首页/非用户目录按钮中；
4. 「复制」按钮禁止使用 `add`/`plus` 类图标，必须使用 `hm-ic-ide-copy` 或 `nu-general-copy`；
5. 设备选择器 / 真机 / Device Box 禁止使用 `hm-ic-ide-设备`（OH 绿点徽标），必须使用 `hm-ic-ide-设备运行`，运行模块 Entry 使用 `hm-工具栏-ic-ide-application`。

---

## 十二、鸿蒙版（HDesign 2.0）实测防错与迭代式 Harness 规范

基于真实浏览器渲染走查与 `design-system/compare/frames/harmony-ide-light.jpg` / `tabs.jpg` 原稿对照，将以下 5 类高频渲染陷阱固化为可自动校验的工程 Harness：

1. **`.de-stripe`（44px）与 `.de-stripe__group` 居中铁律**：
   - 鸿蒙侧边活动条宽 `44px`，内含 `32×32px` 图标按钮（`.de-icon-button--m`）。包裹分组容器 `.de-stripe__group` 必须 `width: 100%; display: flex; flex-direction: column; align-items: center;`，禁止未定义 `.de-stripe__group` 直接套用导致默认块级左对齐贴边。
2. **鸿蒙 `--border-control: transparent` 透明边框陷阱**：
   - HDesign 2.0 语义中 `--border-control` 为 `transparent`（输入框靠 5%/10% 叠灰底区分）。因此自定义卡片、真机外壳、代码批注框、泳道 Slice 及 `.de-composer` 在 `data-system="harmony"` 下**严禁依赖 `var(--border-control)` 充当可见外框**，必须显式使用 `var(--line)`（10% 分割线）或 `var(--text-tertiary)`。
3. **杜绝蓝底蓝字低对比度（`--surface-selected` × `--color-info`）**：
   - `--surface-selected` 在鸿蒙下是 40% 透明品牌蓝。自定义上下文芯片（如 `.nx-ctx-chip`）、激活卡片或选中组件节点**严禁**同时写 `background: var(--surface-selected)` 与 `color: var(--color-info)`；普通引用芯片走 `var(--surface-chip)` + `1px solid var(--line)` + `var(--text-primary)`，选中态走 `var(--surface-banner-info)` + `var(--border-focus)` + `var(--text-primary)`（或 `--surface-selected` + `var(--text-on-selected)`）。
4. **严禁伪造 `.de-*` 类名与错用状态属性**：
   - 任何设计系统组件必须核对 `tokens/components.css` 真实定义（如状态点 `.de-dot-status` 使用 `data-tone="warn|success|error"`，而非 `data-state=`）；自定义业务布局类名一律使用 demo 专属前缀（如 `.nx-*`），绝不用 `.de-*` 编造未定义类。
5. **鸿蒙 16vp/14vp 字阶空间与原稿对齐基准**：
   - 鸿蒙正文 `16vp`、次级 `14vp` 比 NewUI `13px` 更舒展：左侧 `.de-nav` 推荐宽度 `300px`；顶部标题栏 `.de-titlebar`（`44px`）中部设备与运行胶囊需置于柔和底框内；右侧多页签栏（`28px` 胶囊 `r=6px`）控制页签短标题，确保常规视口下完整可见不截断。
6. **Session 侧栏复合组件规范（严禁手拼 `.de-button--secondary` 与折行芯片）**：
   - 侧栏新建会话入口必须使用 `.de-session-sidebar__new`（中性 `--surface-field` 底色 + `--text-primary` + `r=4px` + 右侧 `<kbd class="de-kbd">⌘N</kbd>`），严禁用鸿蒙蓝字次按钮 `.de-button--secondary`；
   - 4 项及以上的会话状态筛选器（`全部 / 待确认 / 运行中 / 已完成`）必须使用 `.de-segmented.de-segmented--full` 单行均分，严禁用 `.de-chip-row` 折成两行；分组头用 `.de-session-sidebar__label`。
7. **`.de-splitter` 1px 细线 + 透明拖拽热区，与样式缓存刷新约定**：
   - `.de-splitter` / `.de-splitter--h` 视觉必须为 `1px` `var(--line)` 细线，并通过 `::after { inset: 0 -3px }`（横向 `-3px 0`）扩展 `7px` 拖拽热区，禁止把分隔线本体设为 `4px` 实色粗条；
   - 每次改动 `design-system/tokens/*.css` 后，必须同步递增 `tokens/index.css`（及引用页 `<link>`）的 `?v=YYYYMMDDx` 版本号，并在本地预览服务附加 `Cache-Control: no-store`，防止浏览器磁盘缓存导致修复未生效。
8. **`.de-composer` 上下文芯片内置与底部栏单行护栏**：
   - 上下文芯片区必须使用 `.de-composer__ctx` 放在 `.de-composer` **内部首行**（位于 `<textarea>` 上方），严禁在 `.de-composer` 外部上方拼 `.nx-ctx-bar`；
   - 芯片文本设 `max-width` + 单行省略，`.de-composer__bar` 设为 `flex-wrap: nowrap`，窄列下左侧紧凑容纳模式/模型/Token 环，防止底部栏折成两行或截断。
9. **四栏响应式、时间去秒与单行 Tab 规范（[`references/layout-responsive-rules.md`](references/layout-responsive-rules.md)）**：
   - 精简 Sessions 侧栏默认 `248px`（拖拽下限 `180px`，`<216px` 隐藏时间，`<150px` 磁吸收起），`≤1199px` 右栏展开时左栏切浮层抽屉、`<960px` 左右互为互斥浮层；
   - 右栏收起时必须重置 `.nx-center` 内联 `flex` 并配合 `.nx-right-stripe { margin-left: auto; }`；代码区 Tab 必须单行配 `+N ▾` 溢出弹窗；Session 行尾时间严禁读秒（`\d+s`）；`.de-composer__input:focus-visible` 须 `box-shadow: none`。
10. **共享 Token 色阶完整性（`pc-mac` 深浅色 `--ij-*` 引用）**：
   - 修改 `tokens/semantic.css` 或 `tokens/foundation.css` 时，严禁引用未定义的底层 `--ij-*` 色阶（如历史缺陷 `pc-mac dark` 引用不存在的 `--ij-dark-red-7` 导致 `--color-error` 失效回退为文字色，现已修正为 `--ij-dark-red-6` 并补齐 20 个官方 JetBrains 色阶）；已由 `verify-fidelity.js` 的 `R80c` 自动守卫，无需在单个 demo 中写局部覆写兜底。

### 四步迭代式 Harness 闭环（每次交付必跑）
```text
Write（按 scaffolds.json + semantic-map.json 编写）
  → Gate（node design-system/scripts/verify-fidelity.js 0 Error 0 Warning）
  → Bundle（python3 site/tools/inline.py 打包且 missing []）
  → Visual Feedback & Harness Update（浏览器深浅双主题走查发现新坑 → 先补 components.css + verify-fidelity.js + SKILL.md，再修页面）
```


---

## 十三、全场景 IDE 扩展规范（源自新增 69 份鸿蒙版 Pixso 交付稿）

以下规范全部无损抽取自 `deveco studio 鸿蒙版 设计稿/`（`StarCode星辰代码语义化配色规范`、`【色彩】甬道取色`、`【交付】搜索`、`【交付】Git`、`【交付】插件_MCP市场`、`【交付】inspector`、`【交付】调试 inline value`、`相关需求整合【Hilog/Output】`、`MCP集成&模型自定义`、`【TUI】DevEco Code 基础UI规范`），全量色板数据源见 [`tokens/extended-palettes.json`](tokens/extended-palettes.json)：

1. **StarCode 星辰代码语义化配色与编辑区状态色（`--starcode-*`）**：
   - 语法 11 阶全量达 WCAG AA+/AAA+ 对比度：默认文本 `--starcode-text-primary`（浅 `#393939` / 深 `#D1D1D1`）、注释 `--starcode-text-gray`（`#939393` / `#777777`）、函数/类名 `--starcode-code-1`（`#0067D1` / `#5CA2E9`）、正则/公式 `--starcode-code-3`（`#058358` / `#36C18D`）、运算符 `--starcode-code-4`（`#127180` / `#55CCD9`）、字符串 `--starcode-code-5`（`#5531EB` / `#A89FF9`）、关键字 `--starcode-code-7`（`#C98208` / `#F8CD75`）、装饰器 `--starcode-code-8`（`#C76207`）、语法错 `--starcode-code-9`（`#E02128` / `#EE696F`）。
   - 编辑区搜索命中高亮严格分两级：当前选中 `--starcode-bg-search-active`（深 `rgba(153,126,57,.60)` / 浅 `rgba(255,222,97,.70)`），其余未选中 `--starcode-bg-search-match`（深 `30%` / 浅 `35%`）；AI 代码变更行号槽使用 `60%` 红/绿（`--starcode-bg-diff-del-gutter` / `--starcode-bg-diff-add-gutter`），代码行底使用 `40%`（深）/`20%`（浅）。
2. **Profiler 性能调优泳道色板（`--lane-*` 18 色 + `--heat-*` 8 级热力）**：
   - 性能时间轴与火焰图泳道严禁随意手挑高饱和杂色，统一使用 `【色彩】甬道取色.pix` 新版色板（`--lane-slateblue` 至 `--lane-other`）以及 8 级负载热力梯阶（`--heat-cool` 低负载 → `normal` → `warm` → `hot` → `overheated` → `warning` → `emergency` → `--heat-escape` 掉帧失控），脚手架见 **S16 (`profiler-lanes`)**。
3. **调试行内值（`.de-inline-val`）与 HiLog 6 级筛选（`.de-log-bar`）**：
   - 调试态变量值紧跟代码行尾，**与行尾代码固定间隔 `20px`**（`--inline-val-gap: 20px`），默认灰态 `--inline-val-fg`，变更值高亮 `--inline-val-changed`；
   - HiLog 日志类型（`V / D / I / W / E / F`）采用首字母平铺一键显隐（默认全选，悬浮提示全称），分栏拉伸热区 `5px`，低频项（Layout / Format / Console Settings）收纳至更多菜单，脚手架见 **S18 (`hilog-inline-debug`)**。
4. **插件 / MCP / Skill 市场与本地知识库（`.de-market-card` & S15）**：
   - Skill 分**全局 Skill**与**工程 Skill**（仅支持导入、重名弹窗校验），开关关闭态**图标与标题置灰**且不可被模型调用，卡片简介严格单行省略悬浮看详情；
   - 本地知识库按**会话维度绑定**，添加后紧邻上下文区顶部单行显示（多条折叠），弹窗最多显 7 项整体滚动，上传成功通知 **3s 自动消失**；
   - 切换三方自定义模型时需在输入框上方/Agent 设置上方提示「自定义模型生成效果可能存在差异」。
5. **ArkUI Inspector、Git Commit 与快捷键/微调器表单（S14 / S17 / `.de-stepper` / `.de-keymap-row`）**：
   - Inspector 固定三栏（Component Tree + 2D/3D 预览画布 + Attributes），点击对象映射源码行框选色，顶部 Tips 最大宽 `615vp`、最多 2 行、新提示压旧提示；
   - Git Commit 未勾选文件或未填描述时提交按钮禁用并悬浮报错 Tips，勾选修正后按钮文案切为「修正 / 修正并推送」，双击 Diff 只读对比不支持编辑；
   - 表单微调器用 `.de-stepper`，快捷键录入冲突态使用 `.de-keymap-row[data-conflict="true"]` 配 `Keep / Remove / Cancel`。
6. **DevEco Code TUI（终端 CLI）交互与配色规范（`.de-tui`）**：
   - 终端深色画布固定语义色：`Thinking` 标题 `--tui-thinking` (`#F8CD75`)、`Exploration` `--tui-explore` (`#53CFFF`)、快捷键与模型名 `--tui-shortcut` (`#55CCD9`)、Goal/选中项 `--tui-selected` (`#36C18D`)、一级辅助 `60%` 白、Thinking 正文与底栏说明 `40%` 白；底部统一提供 `Enter confirm · ↑↓ select · Ctrl+f fullscreen` 键位提示。
