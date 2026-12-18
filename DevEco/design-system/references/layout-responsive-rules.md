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

### 7.1 V1 · Zenith · 极序 `precision-dark`

关键词：`理性秩序` · `1px 发丝线` · `高信噪比` · `精密工程`

一句话理念：以精密仪器的刻度致敬经典四栏 IDE，用 1px 发丝线与冷灰明度阶梯（S0–S4）确立稳定坐标，工具隐身于秩序之后。

设备大卡片外圆角 16px，默认浅色。卡内全铺四栏，顶栏底边与各栏、工具区统一以 1px `var(--nx-line)` 发丝线贯通分隔。顶栏与底栏 S0，左栏、Stripe 和工具顶条 S1，对话与代码 S2，Composer、Diff、真机框、泳道和批注是 S3。玻璃只出现在 Popover。

### 7.2 V1-Surface · Nature · 素境 `tactile-minimal`

关键词：`去线化` · `复古人文` · `素纸浅石` · `沉静专注`

一句话理念：消融机械刚性的分割线条，以低饱和度素纸与浅石色面自然区隔信息域，带来如翻阅纸本般的松弛专注。

同样的设备大卡片，外圆角 16px，卡内零结构割线。微降饱和的纸石色阶：Light S0 `#EDEBE6`、S1 `#F4F3EF`、S2 `#FAF9F6`、S3 `#FFFFFF`、S4 `#EAE8E2`；Dark S0 `#141413`、S1 `#1C1B19`、S2 `#242320`、S3 `#2E2C28`、S4 `#393732`。顶栏与底栏同归 S0，左侧、对话、工具画布与 Stripe 纯靠色面关系区隔，欢迎主标题采用人文衬线字体。

### 7.3 V2 · Prism · 棱镜 `smoked-console`

关键词：`双核隔离` · `同心几何` · `冷静分界` · `职责明晰`

一句话理念：如棱镜折射分光般将工作台解构为「左 Code 编排岛」与「右 IDE 工程岛」，在清晰职责边界中协同并行。

设备大卡片是更沉稳的 S0（Dark `#07080B` / Light `#DCE1EA`），外圆角 20px；顶栏落在 S0，不画通栏底线。卡内拆成左 Code 卡和右 IDE 卡，沟槽 10px，双卡圆角 10px，带 `var(--nx-line-strong)` 描边与连续顶光边，卡内左栏、Stripe 与底部状态栏恢复 1px 细线分隔。卡内页签与头栏使用 S1 清晰底色配 `1px` 底线。

### 7.4 V3 · Aura · 光韵 `liquid-spatial`

关键词：`毛玻璃侧栏` · `环境透光` · `实心画布` · `空间纵深`

一句话理念：以材质通透度定义视觉权重——侧栏与工具轨半透毛玻璃承接环境微光，核心对话与工程画布维持 94%–95% 实心质感确保锐利读写。

设备大卡片外圆角 22px。壳上铺有三点克制冷银/微青/柔紫光韵渐变背光。卡内左右两张卡片不画实线外框，靠连续 `.nx-card::after` 顶缘亮边（Light 96% / Dark 24%）与内光边界定浮岛。左侧会话栏与右侧 44px Stripe 采用半透毛玻璃 `blur(32px) saturate(180%)`（Dark `rgb(18 22 32 / 46%)` / Light `rgb(238 244 252 / 52%)`）；中间对话主区与右侧工作区采用高不透明实心面（Dark `rgb(23 25 32 / 94%)` / Light `rgb(255 255 255 / 95%)`），保证强对比读写。

### 7.5 V4 · Immerse · 浸屿 `task-island`

关键词：`任务沉浸` · `调度归底` · `主岛直切` · `焦点抬升`

一句话理念：面向 Agent-Native 终局的单任务沉浸架构——历史会话静沉于 S0 调度底，当前任务浮升为一体主岛并无边距直切右侧工程画布，对话区右上角就近收展右侧视域。

设备大卡片与左侧 Projects/Sessions 统一为 S0 调度底（Light `#DDE2EC` / Dark `#090A0D`），外圆角 22px。前景任务主浮岛圆角 16px，右侧工作画布无外边距直切嵌入主岛（1px 竖线分割、自带 44px 垂直工具条与专属底栏，支持独立折叠至 44px），右侧栏展开/收起开关仅在此形态中置于对话区右上角。

---

## 8. 极简顶栏、项目首页、精简 6+更多工具轨与输入区鸿蒙特征规范

五个版本默认均采用浅色模式。顶栏左侧在品牌 Logo 后仅展示精简标题 `DevEco`（对话列表顶部行按「[侧栏开关] [搜索] [上一条] [下一条]」图标化排布；收起时左栏展开键置于对话区左上角；V4 · Immerse 在顶栏左侧依次保留左栏开关及「搜索 / 上一条 / 下一条」会话导航图标），顶部 `[设备 ▾ | ▶ ▾]` Split 胶囊始终在外部大框架顶栏居中显示；工程选择下拉（切换项目、项目首页、同步工程、项目结构）放在对话框上方胶囊栏管理，且欢迎快捷入口移除 `Goal模式` 标签。输入区背景融入参考 `iCSS#137` 的慢速朦胧鸿蒙破晓星环与水波涟漪倒影（SVG `<feTurbulence>` + `<feDisplacementMap>` `16s–18s` 慢速涟漪及 `12s–22s` 缓动呼吸，按 5 套主题与浅/深色和谐调色并严格维持单层焦点框红线）。顶栏右侧精简为全局搜索、通知铃铛、唯一设置入口与圆形用户头像（V1–V3 右侧面板开关在顶栏，V4 · Immerse 在对话区右上角）；独立「打开 IDE」图标位于右侧 44px 垂直工具轨最底部。Git 分支选择下沉至底部状态栏左侧；所有相邻卡片/分栏之间均支持拖拽调宽。深色切换与模型、MCP、技能、智能体统一收进设置弹窗。

左侧边栏按 `Projects` 组织会话，点击项目名可直达「项目首页」总览全项目产物、关键代码与活跃任务。右侧 44px 垂直工具条大幅减噪，仅外露 8.0 规划的 **6 个核心必要视角**（Subagent 轨迹 + 代码工程与批注、变更 Diff、精致真机/折叠屏与轻量 Inspector、Loop 三形态并行自验证、冷启动多轨泳道/构建画像/内嵌 HTML 报表）与 **「更多」收纳按钮**（点击向左展开 `#rtool-more-popover`，收起文件与产物、终端、日志及 DevEco Studio 的 Problems、Git、服务与 TODO 共 6 项），最底部为独立「打开 IDE」；所有右轨图标均配备即时左侧 Hover 功能名称 Tooltip（`#nx-rail-tooltip`）。对话框上方 `Healthy_life ▾` 工程胶囊与快捷建议保持单行左对齐。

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

---

## 9. 8.0 双模同窗切换（Code ⇄ IDE）、分级保活、受控分屏与态势悬浮卡规范

1. **同窗双模切换 + 独立窗口副路径（决策 01）**：
   - 顶栏左上角 `DevEco` 后常驻紧凑分段切换 `[Code | IDE]`（`.nx-mode-switch`），默认处于 `Code` 态；切换至 `IDE` 态时在同一个宿主窗口内展开三栏完整 IDE 视图（`#ide-full-stage`：工程目录树 + 多文件编辑器/底部工具抽屉 + 可折叠 AI 侧栏），与 `Code` 态共享同一当前会话实例，确保零上下文丢失。
   - 右轨最底部 `#btn-open-ide` 定位为副路径「在新窗口打开 IDE」，用于双屏外接显示器场景的独立窗口跳出。
2. **右侧工作区分级绑定策略（决策 02）**：
   - **会话级（Session-Scoped）**：`Subagent 轨迹`、`Diff 审阅`、`产物 Artifacts`、`多形态自验证`、`构建与调优`，切换会话时随会话上下文自动刷新。
   - **工程级保活（Project-Scoped）**：`源码编辑器`、`投屏 & Inspector`、`终端`、`构建与 Hilog 日志`、`Problems / Git / Services / 自定义扩展`，同项目下切换会话不强制重置或打断真机连接与终端进程，并在 `#nx-scope-bar` 显示保活状态与「直达本会话推荐视图」快捷入口；跨项目切换时整体刷新工程上下文。
3. **产物区与效果区二分 + 统一结果联动**：
   - `产物 Artifacts`（`#pane-artifacts`）承载静态可追溯交付物并支持面板内直接预览（`#artifact-preview-box`），通过二级按钮跳转效果区实时视图；对话内的文件/Diff/Inspector/Profiler 链接统一经 `openLinkedResult()` 展开右栏并触发目标脉冲高亮，后台任务变化不抢占用户焦点。
4. **对话区高频快捷条与 `Cmd+K` 命令面板**：
   - `.nx-composer-toprow` 严格单行不折行（`flex-wrap: nowrap`），全态常驻 Git 分支切换（与状态栏/项目首页双向同步）、工作区 Diff 统计入口与终端快捷开关，解决右栏收起后丢失分支操作的问题。
   - 顶栏全局搜索按钮与 `Cmd+K` / `Ctrl+K` 统一唤起全局命令面板（`#cmd-palette`）。
5. **对话右上角悬浮态势卡**：
   - `.nx-float-status` 在 V1–V3/Nature 位于对话区右上角（`right: 14px`），在 V4 · Immerse 位于 `.nx-center-toggle-right` 左侧（`right: 48px`）保持零重叠；默认折叠为状态呼吸胶囊，点击展开聚合活跃 Subagent、待审 Diff/遮挡告警与最新会话产物。
6. **受控双分屏、底部抽屉与高频多实例**：
   - 仅在视口 `≥ 1200px` 时允许通过右轨 `#btn-toggle-split` 或 `Alt/Meta + 点击` 开启右侧左右 2 槽位分屏（`< 1200px` 自动降级为底部工具抽屉 `#right-bottom-drawer`），严禁无限制自由多窗格。
   - 同功能多实例聚焦终端（`zsh #1` / `hvigor-watch #2` / `hilog #3` / `+`）与双设备并排对比（`#btn-device-dual`：直板 Mate 70 Pro ⇄ 折叠 Mate X6）。
7. **自定义扩展轻入口（自己开发自己）**：
   - 右轨「更多」弹层与设置弹窗「扩展」Tab 提供 AI 生成的自定义检查面板（`#pane-custom-ext`），支持一键固定/取消固定到右侧 44px 工具轨。


