# DevEco Studio 8.0 · 布局响应、时间格式与交互红线规范

> 适用范围：基于 HDesign 2.0（`data-system="harmony"`）的 Next IDE 四栏工程架构（左 Sessions 栏 + 中 AI 主区 + 右多态工作区 + 最右 44px 工具条），以及双系统通用 `.de-composer` / `.nx-tabbar` 组件。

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
