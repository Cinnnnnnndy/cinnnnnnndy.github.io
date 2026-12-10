# DevEco Studio 8.0 · 布局响应、时间格式与交互红线规范

> 适用范围：基于 HDesign 2.0（`data-system="harmony"`）的 Next IDE 四栏工程架构（左 Sessions 栏 + 中 AI 主区 + 右多态工作区 + 最右 44px 工具条），双卡浮岛 / 面性框架，以及双系统通用 `.de-composer` / `.nx-tabbar` 组件。面性配色见第 7 节。

---

## 1. 左侧 Sessions 栏宽度规范与竞品基准

### 1.1 主流竞品尺寸基准对比

| 产品 / 场景 | 默认左栏宽 | 最小可拖拽宽 | 收起 / 紧凑降级行为 | 对 DevEco 8.0 的参考结论 |
| :--- | :--- | :--- | :--- | :--- |
| **Claude Desktop** | `260px` | `200px` | 单行标题截断，无多行 meta | 极简列表可读底线在 `180px–200px` |
| **ChatGPT Desktop** | `260px` | `220px` | 窄屏切换 overlay drawer | `≤1199px` 必须由推挤改为浮层覆盖 |
| **Codex App** | `240px–280px` | `200px` | 窄态优先保障右区代码/Diff | AI 主区必须保底 `≥340px` |
| **Cursor IDE (Agent Sidebar)** | `240px–260px` | `180px–200px` | `<160px` 触发磁吸折叠 | 拖拽小于 `150px` 自动收起最自然 |
| **VS Code Explorer** | `240px` | `170px` | 单行缩进树，极紧凑 | 纯单行行高 `32px` 在 `180px` 仍清晰 |
| **IntelliJ NewUI** | `250px` | `200px` | 右侧操作图标按宽度降级 | 窄态优先隐藏次要信息（时间戳） |
| **Linear Sidebar** | `220px–244px` | `180px` | `<210px` 隐藏计数徽标 | 为 `<216px` 隐藏时间戳提供依据 |
| **DevEco 8.0 (本规范)** | **`248px`** | **`180px`** | `<216px` 隐藏时间；`<150px` 磁吸收起 | 兼顾三栏同开余量与双系统 Token 对齐 |

### 1.2 DevEco 8.0 左栏宽度梯度与阈值

- **拖拽下限（Hard Min）**：`180px`（`min-width: 180px`）
  - 含左右 `10px` 内边距与 `8px` 行内左右留白，可用文本宽约 `144px`（可稳定显示 `8–9` 个中文字符或 `16` 个英文字符，不至于碎片化折行）。
  - 含 `.de-segmented--full` 分段控件的经典侧栏仍维持 `280px` 下限；极简单行 Sessions 侧栏放宽至 `180px`。
- **拖拽磁吸收起阈值**：鼠标拖拽计算宽度 `< 150px` 时自动触发 `setLeftVisible(false)` 收起左侧栏。
- **隐藏行尾时间阈值**：依托 CSS Container Queries（`.nx-sidebar { container-type: inline-size; }`），当侧栏容器宽 `≤ 215px`（即 `< 216px`）时，自动隐藏 `.nx-sess-row__time`：
  ```css
  @container (max-width: 215px) {
    .nx-sess-row__time { display: none; }
  }
  ```
- **拖拽上限（Max Width）**：`340px`。
- **推荐默认宽度分档**：
  - `≥1680px`（外接宽屏）：`260px`
  - `1400px–1679px`（标准桌面）：`248px`
  - `1200px–1399px`（13–14 寸笔记本）：`224px`

---

## 2. 五档视口响应式矩阵与三栏展开容器降级

### 2.1 五档视口断点头等表

| 视口宽度区间 | 设备典型态 | 左 Sessions 栏 | 中 AI 主对话区 | 右多态工作区（代码/设备/性能） | 最右工具条 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`≥ 1680px`** | 27 寸 / 超宽外接屏 | 常驻 `260px` | `flex: 1 1 auto` (`min 400px`) | `min-width: 420px` 并排常驻 | `44px` |
| **`1400px–1679px`** | 标准桌面 / 16 寸 MBP | 常驻 `248px` | `flex: 1 1 auto` (`min 390px`) | `flex: 0.96` (`min 380px`) 并排 | `44px` |
| **`1200px–1399px`** | 13–14 寸笔记本 | 常驻 `224px` | `flex: 1 1 auto` (`min 340px`) | `min-width: 340px` 并排（总最小 `948px`） | `44px` |
| **`960px–1199px`** | 半屏 / 小窗三栏降级 | 右栏打开时切换为**浮层抽屉** (`position: absolute; z-index: 40`)；点选会话自动收起 | `flex: 1 1 auto` (`min 320px`) | 与中主区并排（`min 340px`） | `44px` |
| **`< 960px`** | 极窄分屏（底线 `720px`） | **互斥浮层抽屉**（覆盖主区，打开左栏时自动收起右栏） | **独占 100% 剩余宽** | **互斥浮层抽屉**（`left: auto; right: 44px`，打开右栏时自动收起左栏） | `44px` |

### 2.2 三栏同步展开时的容器内部降级（`@container`）

- 中区 `.nx-center` 与右区 `.nx-right` 均开启 `container-type: inline-size`：
  - **AI Welcome 模式卡片（`@container (max-width: 470px)`）**：当三栏并发压缩中区至 `≤470px` 时，`Goal Mode` / `Vibe mode` 卡片进入紧凑态，隐藏右侧 `.nx-mode-art` 线框插画、收窄 `padding`，确保标题与简介完整不折碎。
  - **Code 顶部工具栏（`@container (max-width: 480px)`）**：右侧 LSP 状态胶囊文案精简为紧凑徽标（隐藏冗余中文修饰语，保留 `LSP · 0` 语义与绿点）。

### 2.3 右栏收起与分割柄布局铁律

- **严禁固定中区宽度**：拖拽 `#main-splitter` 时，只允许写 `rightPanel.style.flex = '0 0 ' + rightW + 'px'`，**严禁**对 `.nx-center` 设置 `flex: 0 0 ...px`；`.nx-center` 始终保持 `flex: 1 1 auto`。
- **右栏收起清空残留**：调用 `setRightVisible(false)` 时必须确保 `centerPanel.style.flex = ''`，且 `.nx-right-stripe` 设置 `margin-left: auto`，杜绝右栏折叠后 `.de-window__body` 右半边出现空白占位。

---

## 3. 代码编辑区单行 Tab 栏与动态溢出收起规则

- **单行铁律**：代码文件页签条（`.nx-tabbar` / `.nx-code-tabs`）严禁 `flex-wrap: wrap` 折成多行；高度固定 `32px`，水平排布。
- **动态隐藏算法（`ResizeObserver`）**：
  1. 当容器宽度不足以容纳全部 `.de-tab` 时，优先保留当前 `aria-selected="true"` 激活页签；
  2. 从最右侧的非激活页签开始逐个设置 `hidden`，直至剩余可见页签 + `+N ▾` 溢出按钮总宽不溢出可用区；
  3. 当 `hiddenCount > 0` 时显示 `#btn-tabs-overflow`（文案 `+{N} ▾`），点击弹出 `#code-tabs-popover` 浮层（使用 `--surface-menu`、`--shadow-popover`、`--border-focus`）供切换隐藏页签；切换后立即重算位置确保新激活页签可见。

---

## 4. Sessions 相对时间展示规则（严禁读秒）

> Sessions 列表属于低频历史索引，严禁显示每秒跳动的 `\d+s` / `\d+m\d+s` 秒级文本，避免干扰代码阅读与触发视觉闪烁。

| 时间范围 | 极简行尾版 | Hover Tooltip（`title`） |
| :--- | :--- | :--- |
| **1 分钟内（`Δ < 60s`）** | `now` | `YYYY-MM-DD HH:mm` |
| **1–59 分钟（`1m ≤ Δ < 60m`）** | `Xm`（如 `8m`、`25m`） | `YYYY-MM-DD HH:mm` |
| **1–23 小时（`1h ≤ Δ < 24h`）** | `Xh`（如 `1h`、`3h`） | `YYYY-MM-DD HH:mm` |
| **1–29 天（`1d ≤ Δ < 30d`）** | `Xd`（如 `1d`、`8d`、`17d`） | `YYYY-MM-DD HH:mm` |
| **30 天及以上 · 同年** | `MM/DD`（如 `10/15`） | `YYYY-MM-DD HH:mm` |
| **30 天及以上 · 跨年** | `YYYY/MM`（如 `2025/07`） | `YYYY-MM-DD HH:mm` |
| **异常 / 未来时间（`Δ < 0`）** | `now` | 原始 `YYYY-MM-DD HH:mm` |

- 门禁硬要求（`verify-fidelity.js` Rule 25）：`.nx-sess-row__time` 与 `.de-nav__meta` 中严禁出现 `\d+s` 或 `\d+m\d+s`。

---

## 5. Composer 单层焦点框规范

- `.de-composer` 外框在 `:focus-within` 已承载 `1px solid var(--border-focus)`（Harmony）。
- 内部 `<textarea class="de-composer__input">` 在 `:focus-visible` **必须**保持无轮廓、无阴影（`outline: none; box-shadow: none;`），避免触发 `.de-window :focus-visible` 的 `--focus-ring` 造成“外蓝框套内蓝框”的双层焦点边框。

---

## 6. 模型入口图标槽位红线

- 左侧栏「模型」功能入口固定绑定 `semantic-map.json` 的 `sidebar.models` 映射：
  - **Harmony**：`hm-ic-ide-ai填充`
  - **NewUI**：`nu-toolwindow-spark`
- **严禁**将 `hm-ic-ide-3d`（字面带 `"3D"` 字符）用于「模型」AI 能力入口。

---

## 7. 五视觉方向：色阶与玻璃材质策略

8.0 的五个框架都坐在同一张带边框的设备大卡片里。视口展示底和设备壳分开，卡片内部再按壳、导航、主画布、工具子卡分成明度阶。每个版本在根节点写 `data-visual-dir`。基线 Harmony 别名留给其余 demo。

视口展示底 Dark `#050608`、Light `#D6DBE3`，外边距 12px。设备大卡片 Dark 边 `rgb(255 255 255 / 16%)`、顶缘高光和落地投影；Light 边 `rgb(15 23 42 / 14%)` 和柔和投影。顶栏落在 S0，不画通栏底边。工具顶栏 `.nx-pane__bar` 固定 40px 单行，不折行；`< 1200px` 且右栏展开时左栏初始化自动收起，手动展开抽屉采用高不透明实体底避免透底重影。

Dark 石墨阶：S0 `#0A0B0E` 设备壳与顶栏，S1 `#121418` 左栏、Stripe、状态栏和工具顶条，S2 `#1B1D23` 对话与右侧主画布，S3 `#252830` Composer 和工具子卡，S4 `#313540` 控件与选中。Light：S0 `#E5E8EE`，S1 `#F0F2F6`，S2 `#FFFFFF`，S3 `#F6F8FB`，S4 `#E7EBF0`。线是 `rgb(255 255 255 / 10%)` 与 `16%`，浅色是 `rgb(15 23 42 / 10%)` 与 `15%`。同心圆角 `--radius-inner: calc(var(--radius-outer) - var(--nx-inset))`，列表和 Tab 选中收口到 `--radius-item`（8px）。深色折叠条与时间用 `#A6A8B2` / `#8B8E98`。

### 7.1 精密仪表 · V1 `precision-dark`

关键词：克制 · 精密栅格 · 高信噪比 · 零干扰。

一句话理念：工具隐身于秩序之中，把 100% 的视觉带宽还给代码与决策。

设备大卡片外圆角 16px。卡内全铺四栏，栏与工具区用 1px `var(--nx-line)` 发丝线分开。顶栏 S0，左栏、Stripe、状态栏和工具顶条 S1，对话与代码 S2，Composer、Diff、真机框、泳道和批注是 S3。玻璃只出现在 Popover。

### 7.2 温润静默 · V1-Surface `tactile-minimal`

关键词：去线化 · 温润触感 · 低认知疲劳 · 沉浸对话。

一句话理念：消融生硬边界，让高频人机协作像翻阅纸页一样自然平静。

同样的设备大卡片，外圆角 16px，卡内没有结构割线。色阶改成微暖：Dark S0 `#12100E`、S1 `#1A1714`、S2 `#231F1B`、S3 `#2E2923`、S4 `#3A342D`；Light S0 `#E8E2D7`、S1 `#F2EDE3`、S2 `#FAF7F0`、S3 `#FFFFFF`、S4 `#EBE5D9`。左栏、对话、工具画布和 Stripe 只靠色块分开。对话顶部用 `blur(14px)` 的柔雾。

### 7.3 冷静双岛 · V2 `smoked-console`

关键词：双核隔离 · 同心几何 · 冷静理性 · 框景透光。

一句话理念：让 AI 编排与代码工程各据一岛，在清晰职责边界中协同并行。

设备大卡片是更沉稳的 S0（Dark `#07080B` / Light `#DCE1EA`），外圆角 20px。卡内拆成左 Code 卡和右 IDE 卡，沟槽 10px，双卡圆角 10px。双卡有 `var(--nx-line-strong)` 描边和顶光边。卡内左栏和 Stripe 是 S1，主工作区 S2，工具子卡 S3。顶栏和卡顶页签是烟熏玻璃，`blur(20px)` 配 `1px` 底线。双卡分割条热区 10px，指示线只在 hover 和拖拽时出现。

### 7.4 空间光感 · V3 `liquid-spatial`

关键词：液态玻璃 · 环境光感 · 失重浮岛 · 鸿蒙原生。

一句话理念：以光影与透感重构 Z 轴秩序，定义 2027 鸿蒙原生 AI 工作台的标志性空间美学。

设备大卡片外圆角 22px。壳上铺有三点克制冷银/微青/柔紫光域渐变，给磨砂卡提供可折射的真实背光。卡内两张主卡不画实线黑框，沟槽 10px，圆角 12px。Dark 主卡 `rgb(24 28 37 / 66%)`，`blur(32px) saturate(180%)`，顶缘 `inset 0 1px 0 rgb(255 255 255 / 26%)`，投影 `0 16px 40px rgb(0 0 0 / 48%)`。Light 主卡 `rgb(255 255 255 / 66%)`。侧栏和 Stripe 叠半透明雾（`< 1200px` 抽屉改高不透明底防透字）。Session 行不加 `backdrop-filter`。

文件类型图标保留语义色。主按钮在五个方向里都是单色：深色近白字深底，浅色近黑底浅字。

### 7.5 任务主浮岛 · V4 `task-island`

关键词：调度/执行分层 · 单任务同源 · 焦点抬升 · 后厨状态坞。

一句话理念：把历史会话沉入底层调度底座，让当前任务的对话、代码与验证同居一张主浮岛，心无旁骛完成闭环。

设备大卡片是 S0 调度底（Dark `#090A0D` / Light `#DDE2EC`），外圆角 22px。顶栏、左侧 Sessions 和最右 44px 工具条留在这张底上，左右对称托住中间的前景主浮岛。浮岛圆角 16px（`margin: 4px 6px 10px 4px`），内部闭合包裹当前对话（`S2`）、右侧工具画布（`#15171C` / `#F6F8FB` + `1px` 细分割线）和底部状态栏。顶栏与工具顶条 S1，Composer 和工具子卡 S3。

---

## 8. 右侧 6 视角

五个版本共用同一条 44px 工具条。上面三组，下面两个系统动作贴底，组与组之间用细分割线隔开。

常驻：左侧 Sessions、顶栏设备选择和 Build / Hot Reload / Run / Debug、待确认胶囊、Composer 上下文槽、这条工具条。常态、在线、空闲和 0 条待办不放状态点。角标不压在 16px 图标上，需要时落在图标下方 4px 的槽里。

点开才出现：代码选区批注、Inspector 属性卡、三通道验证画面。

收起来：模型、MCP、技能、智能体走弹窗；工程树收在代码视角顶部的抽屉；Device Manager 收在设备选择器里；完整 Profiler 从调优视角右上角的「↗ 独立 Profiler」出去。

| 视角 | 角标 | 里面有什么 |
| :--- | :--- | :--- |
| Subagent 轨迹 `pane-exec` | 后台运行时一颗 6px 绿点，贴在 32px 方形按钮右下角。图标在工具条最上面 | Subagent 轨迹、终端、构建日志、设备 Hilog、停止任务。顶栏单行，窄于 440px 时按钮收成「停止」 |
| 代码与工程 `pane-code` |  | 工程树抽屉、文件页签、LSP、编辑器、选区批注 |
| 变更审阅 `pane-diff` | 无。未审数量留在视角内部 | 变更统计、Inline / 双栏、全部接受 / 逐块回退、单块返工批注 |
| 投屏与 Inspector `pane-device` | 无。在线是常态 | 同一画面在投屏和拾取之间切换，形态、Hot Reload、设备管理、物理键 |
| 多形态自验证 `pane-verify` | 失败时一颗 6px 红点，贴在 32px 方形按钮右下角 | 直板 / 折叠 / 双折叠，后台静默或实时观看，功能链路和 UI 遮挡，失败可点回 Inspector |
| 构建与调优 `pane-perf` | 无。可优化项不是必须打断 | 构建画像、体检与 Linter、性能泳道、内嵌 HTML 报表、独立 Profiler |
| 底部 |  | 拆出到副屏、工作台偏好 |

