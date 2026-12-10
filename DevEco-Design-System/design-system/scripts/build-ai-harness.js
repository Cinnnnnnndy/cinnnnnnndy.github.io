#!/usr/bin/env node
/**
 * DevEco Design System — AI Harness Builder (build-ai-harness.js)
 * 从唯一真相源（tokens/*.css, scaffolds/scaffolds.json, icons/semantic-map.json, ai/gotchas.json, ai/tasks.json）
 * 自动构建面向 Coding Agent 的轻量上下文包：
 *   - design-system/AGENTS.md
 *   - design-system/ai/rules.compact.md
 *   - design-system/ai/bundles/<task>.md
 *   - design-system/ai/catalog.json
 *   - design-system/ai/manifest.json
 *   - design-system/llms.txt
 *
 * 用法：
 *   node design-system/scripts/build-ai-harness.js           # 生成全部产物
 *   node design-system/scripts/build-ai-harness.js --check   # 校验磁盘产物是否与源码同步
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dsRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(dsRoot, "..");
const isCheck = process.argv.includes("--check");

const BUDGET = {
  agentsMaxBytes: 5 * 1024,
  compactRulesMaxBytes: 8 * 1024,
  bundleMaxBytes: 36 * 1024,
  totalContextMaxBytes: 48 * 1024,
};

function readJson(relFromDs) {
  return JSON.parse(fs.readFileSync(path.join(dsRoot, relFromDs), "utf8"));
}

function readText(relFromDs) {
  return fs.readFileSync(path.join(dsRoot, relFromDs), "utf8");
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function categorizeToken(name) {
  if (name.startsWith("--surface-")) return "surface";
  if (name.startsWith("--text-")) return "text";
  if (name.startsWith("--border-") || name === "--line" || name.startsWith("--stroke-") || name === "--focus-ring" || name.startsWith("--tab-indicator")) return "border";
  if (name.startsWith("--color-") || name.startsWith("--icon")) return "color";
  if (name.startsWith("--size-")) return "size";
  if (name.startsWith("--radius-")) return "radius";
  if (name.startsWith("--shadow-")) return "shadow";
  if (name.startsWith("--font-") || name.startsWith("--line-height-")) return "font";
  if (name.startsWith("--ed-")) return "editor";
  return "other";
}

function parseSemanticTokens() {
  const css = stripCssComments(readText("tokens/semantic.css"));
  const all = new Set();
  for (const m of css.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) {
    all.add(m[1]);
  }
  const grouped = {};
  for (const v of [...all].sort()) {
    const cat = categorizeToken(v);
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(v);
  }
  return { total: all.size, byCategory: grouped };
}

function parseCssClassesAndAttrs() {
  const sources = ["tokens/components.css", "tokens/ai.css", "chrome.css"];
  const blockMap = new Map();
  const classAttrs = new Map();
  const allClasses = new Set();

  for (const src of sources) {
    const abs = path.join(dsRoot, src);
    if (!fs.existsSync(abs)) continue;
    const css = stripCssComments(fs.readFileSync(abs, "utf8"));

    for (const m of css.matchAll(/\.(de-[a-zA-Z0-9_-]+)/g)) {
      const cls = m[1];
      allClasses.add(cls);
      const base = cls.split("__")[0].split("--")[0];
      if (!blockMap.has(base)) {
        blockMap.set(base, { block: base, sources: new Set(), classes: new Set() });
      }
      const entry = blockMap.get(base);
      entry.sources.add(src);
      entry.classes.add(cls);
    }

    // Parse attributes attached directly to .de-* selectors: .de-foo[data-tone="warn"]
    for (const m of css.matchAll(/\.(de-[a-zA-Z0-9_-]+)((?:\[(?:data|aria)-[a-z-]+(?:=["']?[^"'\]]+["']?)?\])+)/g)) {
      const cls = m[1];
      const attrChain = m[2];
      if (!classAttrs.has(cls)) classAttrs.set(cls, new Set());
      for (const am of attrChain.matchAll(/\[((?:data|aria)-[a-z-]+)(?:=["']?([^"'\]]+)["']?)?\]/g)) {
        const attrSpec = am[2] ? `${am[1]}="${am[2]}"` : am[1];
        classAttrs.get(cls).add(attrSpec);
      }
    }
  }

  const blocks = [...blockMap.values()]
    .map((b) => {
      const attrs = {};
      for (const cls of b.classes) {
        if (classAttrs.has(cls) && classAttrs.get(cls).size > 0) {
          attrs[cls] = [...classAttrs.get(cls)].sort();
        }
      }
      return {
        block: b.block,
        sources: [...b.sources].sort(),
        classes: [...b.classes].sort(),
        attributes: attrs,
      };
    })
    .sort((a, b) => a.block.localeCompare(b.block));

  return {
    totalClasses: allClasses.size,
    blocks,
    allClasses: [...allClasses].sort(),
  };
}

function expandIconToken(val) {
  if (val === "sa-grad-1 ~ sa-grad-8") {
    return Array.from({ length: 8 }, (_, i) => `sa-grad-${i + 1}`);
  }
  return [val];
}

function runInputValidations({ scaffoldsData, semanticMap, manifestIcons, tasksData }) {
  const errors = [];

  // 1. All 12 scaffolds covered by tasks.json
  const scaffoldIds = new Set((scaffoldsData.scaffolds || []).map((s) => s.id));
  const coveredScaffolds = new Set();
  for (const t of tasksData.tasks) {
    for (const sid of t.scaffoldIds) {
      if (!scaffoldIds.has(sid)) {
        errors.push(`tasks.json [${t.id}] 引用了不存在的脚手架 ID: ${sid}`);
      }
      coveredScaffolds.add(sid);
    }
  }
  for (const sid of scaffoldIds) {
    if (!coveredScaffolds.has(sid)) {
      errors.push(`scaffolds.json 中的脚手架 [${sid}] 未被 tasks.json 任何任务包覆盖`);
    }
  }

  // 2. All icons in semantic-map.json exist in icons/manifest.json
  const validIcons = new Set((manifestIcons.icons || []).map((ic) => ic.id));
  for (const g of semanticMap.groups || []) {
    for (const slot of g.slots || []) {
      for (const key of ["harmony", "pcMac"]) {
        for (const id of expandIconToken(slot[key])) {
          if (!validIcons.has(id)) {
            errors.push(`icons/semantic-map.json [${slot.slot}.${key}] 引用了不存在的图标 ID: ${id}`);
          }
        }
      }
    }
  }

  // 3. All goldExamples exist on disk (skip demos/* when running inside standalone DevEco-Design-System repo)
  const hasDemosDir = fs.existsSync(path.join(repoRoot, "demos"));
  for (const t of tasksData.tasks) {
    for (const ge of t.goldExamples || []) {
      const cleanPath = ge.path.split("#")[0];
      if (cleanPath.startsWith("demos/") && !hasDemosDir) {
        continue;
      }
      const abs = path.join(repoRoot, cleanPath);
      if (!fs.existsSync(abs)) {
        errors.push(`tasks.json [${t.id}] goldExample 文件不存在: ${ge.path}`);
      }
    }
  }

  if (errors.length) {
    console.error("❌ 输入校验失败：");
    errors.forEach((e) => console.error("  - " + e));
    process.exit(1);
  }
}

function buildCatalog({ tokens, cssCatalog, scaffoldsData, semanticMap, gotchasData, tasksData }) {
  return {
    version: "1.0.0",
    generatedBy: "design-system/scripts/build-ai-harness.js",
    entryCss: "design-system/tokens/index.css",
    systems: ["harmony", "pc-mac"],
    themes: {
      harmony: ["dark", "light"],
      "pc-mac": ["dark", "light", "light-contrast"],
    },
    stats: {
      componentBlocks: cssCatalog.blocks.length,
      classes: cssCatalog.totalClasses,
      semanticTokens: tokens.total,
      scaffolds: (scaffoldsData.scaffolds || []).length,
      gotchas: (gotchasData.items || []).length,
      bundles: tasksData.tasks.length,
    },
    semanticTokens: tokens.byCategory,
    scaffolds: (scaffoldsData.scaffolds || []).map((s) => ({
      id: s.id,
      no: s.no,
      name: s.name,
      group: s.group,
      defaultSystem: s.defaultSystem,
      defaultTheme: s.defaultTheme,
      whenToUse: s.whenToUse,
      structure: s.structure,
    })),
    iconGroups: (semanticMap.groups || []).map((g) => ({
      id: g.id,
      title: g.title,
      slotCount: (g.slots || []).length,
    })),
    components: cssCatalog.blocks,
  };
}

function buildCompactRules(gotchasData) {
  const globalGotchas = (gotchasData.items || []).filter((g) => g.scopes.includes("global"));
  const lines = [
    "<!-- AUTO-GENERATED by design-system/scripts/build-ai-harness.js — DO NOT EDIT DIRECTLY -->",
    "# DevEco Design System — 全局紧凑铁律 (Compact Rules)",
    "",
    "## 1. 双系统声明与几何基准（严禁混用）",
    "",
    "写任何页面或组件前，必须在容器根节点声明 `data-system` 与 `data-theme`，并引入 `design-system/tokens/index.css`：",
    "",
    "| 系统 | 根节点属性 | 几何与视觉基准 |",
    "| :--- | :--- | :--- |",
    "| **鸿蒙原生 HDesign 2.0** | `data-system=\"harmony\"` `data-theme=\"dark\\|light\"` | 正文 `16vp` / 辅 `14vp`；主色浅 `#0A59F7` 深 `#317AF7`；顶栏 `44px` / 底栏 `32px` / Stripe `44px`；按钮 `34px r=8px`；输入/树/页签 `28px`（页签胶囊 `r=6px`）；弹窗 `r=16px` + Elevation 55；`--border-control` 为 `transparent` |",
    "| **PC/Mac 当代 NewUI** | `data-system=\"pc-mac\"` `data-theme=\"dark\\|light\\|light-contrast\"` | 正文 `13px` / 小字 `12px`；主色 `#3574F0`；顶栏 `40px` / 底栏 `24px` / Stripe `40px`；按钮/输入 `28px r=4px`；树行 `24px`；页签 `40px` 矩形底 `3px` 蓝条；次按钮 `1px` 描边 |",
    "",
    "## 2. 五条全局铁律（MUST & MUST NOT）",
    "",
    "1. **零私有组件样式**：100% 走 `tokens/index.css` + `.de-*` 类与 `var(--surface-*)` / `var(--text-*)` / `var(--line)`；自定义业务类用页面专属前缀（如 `.nx-*`），严禁编造未定义的 `.de-*` 类名。",
    "2. **先选脚手架再填空**：必须从对应任务包内的 Pixso 核准骨架（`S1–S12`）起步，严禁从零手拼布局或用操作系统自带文件管理器/记事本冒充 IDE。",
    "3. **严禁手绘 SVG 与 Emoji**：所有图标使用 `<svg class=\"de-svg-icon\" aria-hidden=\"true\"><use href=\"../icons/sprite.svg#<id>\"/></svg>`，必须按 `icons/semantic-map.json` 槽位取用（严禁词根盲猜）。",
    "4. **只读保护与样式隔离**：严禁修改 `deveco-intui-kit/`；文档页 `<style>` 禁止裸 `footer`/`header`/`hr` 规则穿透；预览舞台背景须用自身 `var(--surface-window)` 杜绝反色；改动 `tokens/*.css` 须同步递增 `?v=` 版本号。",
    "5. **数字与动效底线**：耗时、Token、行号、Diff 增删数声明 `font-variant-numeric: tabular-nums`；动效提供 `@media (prefers-reduced-motion: reduce)` 降级。",
    "",
    "## 3. 全局高频排坑速查（源自 `ai/gotchas.json`）",
    "",
    "| Gotcha ID | 错误写法（禁止） | 正确写法 | 门禁 |",
    "| :--- | :--- | :--- | :--- |",
  ];

  for (const g of globalGotchas) {
    const bad = g.bad.replace(/\|/g, "\\|");
    const good = g.good.replace(/\|/g, "\\|");
    lines.push(`| \`${g.id}\` | ${bad} | ${good} | ${g.ruleRef || "—"} |`);
  }

  lines.push(
    "",
    "## 4. 交付闭环验证（缺一不可）",
    "",
    "```bash",
    "# 1. 静态与 Token / 图标 / 23 项规则门禁（支持 --fix 自动修机械错误、--json 结构化定位）",
    "node design-system/scripts/verify-fidelity.js --fix --json <页面.html>",
    "",
    "# 2. 若需单文件预览或截图，先内联打包并确认 missing []",
    "python3 site/tools/inline.py <demos/xx/index.html> <demos/xx/standalone.html>",
    "```",
    "",
    "3. **浏览器实测**：分别切换 `harmony` / `pc-mac` 与 `dark` / `light`，确认单行不折行、目录图标与 `.de-tree__badge` 居中、对比度 ≥ 4.5:1。",
    ""
  );

  return lines.join("\n");
}

function matchClassPrefix(blockName, prefixes) {
  return prefixes.some((p) => (p.endsWith("-") ? blockName.startsWith(p) : blockName === p || blockName.startsWith(p + "-")));
}

function buildTaskBundle(task, { scaffoldsById, cssCatalog, semanticMap, gotchasData }) {
  const lines = [
    "<!-- AUTO-GENERATED by design-system/scripts/build-ai-harness.js — DO NOT EDIT DIRECTLY -->",
    `# Task Bundle: ${task.id} — ${task.title}`,
    "",
    `> **适用场景**：${task.whenToUse}`,
    "",
    "## 1. Gold Examples（高保真参照样张）",
    "",
  ];

  for (const ge of task.goldExamples || []) {
    lines.push(`- \`${ge.path}\` — ${ge.note}`);
  }

  lines.push("", "## 2. 场景专属设计规范（Domain Rules）", "");
  for (const r of task.domainRules || []) {
    lines.push(`- ${r}`);
  }

  lines.push("", "### 质量底线（Quality Bars）", "");
  for (const q of task.qualityBars || []) {
    lines.push(`- [ ] ${q}`);
  }

  lines.push("", "## 3. 必选页面脚手架（直接复制起步）", "");
  for (const sid of task.scaffoldIds) {
    const sc = scaffoldsById.get(sid);
    lines.push(
      `### ${sc.no} · \`${sc.id}\` — ${sc.name}`,
      `- **Pixso 来源**：${sc.pixsoSource}`,
      `- **默认系统/主题**：\`data-system="${sc.defaultSystem}" data-theme="${sc.defaultTheme}"\``,
      `- **结构树**：\`${sc.structure}\``,
      "",
      "```html",
      sc.html,
      "```",
      ""
    );
  }

  // Filter classes whitelist
  const matchedBlocks = cssCatalog.blocks.filter((b) => matchClassPrefix(b.block, task.classPrefixes));
  lines.push("## 4. 本场景合法 `.de-*` 类名与状态属性白名单", "");
  lines.push("仅允许使用以下真实存在于 CSS 中的 `.de-*` 类（禁止凭记忆编造）：", "");
  lines.push("| 组件块 | 合法类名 | 支持状态属性 |", "| :--- | :--- | :--- |");
  for (const b of matchedBlocks) {
    const clsList = b.classes.map((c) => `\`.${c}\``).join(" ");
    const attrPairs = Object.entries(b.attributes || {}).map(
      ([cls, attrs]) => `\`.${cls}\`: ${attrs.map((a) => `\`${a}\``).join(", ")}`
    );
    lines.push(`| \`${b.block}\` | ${clsList} | ${attrPairs.length ? attrPairs.join("；") : "—"} |`);
  }

  // Filter icon slots
  const groupsById = new Map((semanticMap.groups || []).map((g) => [g.id, g]));
  lines.push("", "## 5. 本场景图标槽位映射（严禁词根盲猜）", "");
  lines.push("| 槽位 | 语义 | 鸿蒙 (`harmony`) | PC/Mac (`pc-mac`) | 约束 |", "| :--- | :--- | :--- | :--- | :--- |");
  for (const gid of task.iconGroups || []) {
    const grp = groupsById.get(gid);
    if (!grp) continue;
    for (const s of grp.slots || []) {
      lines.push(`| \`${s.slot}\` | ${s.label} | \`${s.harmony}\` | \`${s.pcMac}\` | ${s.usage} |`);
    }
  }

  // Filter scoped gotchas (exclude pure global already in compact rules)
  const scopeSet = new Set(task.gotchaScopes || []);
  const scopedGotchas = (gotchasData.items || []).filter(
    (g) => !g.scopes.includes("global") && g.scopes.some((sc) => scopeSet.has(sc))
  );
  lines.push("", "## 6. 本场景高频排坑（Scoped Gotchas）", "");
  if (scopedGotchas.length === 0) {
    lines.push("本场景无额外专属坑点，严格遵循 `ai/rules.compact.md` 即可。", "");
  } else {
    for (const g of scopedGotchas) {
      lines.push(
        `- **\`${g.id}\` · ${g.title}**（${g.ruleRef || "设计规范"}）`,
        `  - **禁止**：${g.bad}`,
        `  - **必须**：${g.good}`,
        `  - **原因**：${g.why}`
      );
    }
    lines.push("");
  }

  return lines.join("\n");
}

function buildAgentsMd({ tasksData, compactRulesBytes, bundleSizes, selfBytesEstimate }) {
  const lines = [
    "<!-- AUTO-GENERATED by design-system/scripts/build-ai-harness.js — DO NOT EDIT DIRECTLY -->",
    "# DevEco Design System — AI Coding Agent 入口路由 (`AGENTS.md`)",
    "",
    "面向 Claude / Codex / Cursor / Gemini 的轻量级上下文分发入口（基于 Pixso 矢量 AST + 23 项自动门禁）。**无需全量吞读 `SKILL.md`（38KB）和 `scaffolds.json`（36KB）**，按以下 3 步执行即可：",
    "",
    "## 标准工作流（3 步闭环）",
    "",
    "1. **路由选包**：根据需求在下表选 **1 个**最匹配的任务包。",
    "2. **轻量加载**：只读取 `design-system/ai/rules.compact.md` + 对应的 `design-system/ai/bundles/<task>.md`（单次总上下文 ≤ 45 KB）。",
    "3. **门禁验收**：生成或修改页面后，运行 `node design-system/scripts/verify-fidelity.js --fix --json <页面.html>` 至 **0 Error 0 Warning**，并在浏览器验证 `harmony` / `pc-mac` 与 `dark` / `light`。",
    "",
    "## 任务包路由表（Task Bundles）",
    "",
    "| 任务包 ID | 适用场景 | 覆盖脚手架 | 必读路径 | 单包大小 | 总上下文（含本路由+铁律） |",
    "| :--- | :--- | :--- | :--- | :--- | :--- |",
  ];

  for (const t of tasksData.tasks) {
    const bSize = bundleSizes[t.id];
    const total = selfBytesEstimate + compactRulesBytes + bSize;
    const scaffolds = t.scaffoldIds.join(", ");
    lines.push(
      `| \`${t.id}\` | ${t.whenToUse} | \`${scaffolds}\` | \`ai/bundles/${t.id}.md\` | ${formatKb(bSize)} | ${formatKb(total)} |`
    );
  }

  lines.push(
    "",
    "## 按需检索字典（不要预先全量读入）",
    "",
    "- **全量机读字典**：`design-system/ai/catalog.json`（全部 `.de-*` 类、合法状态属性、135 个语义 Token、脚手架索引）",
    "- **全量排坑清单**：`design-system/ai/gotchas.json`（20 条高频渲染/对比度/结构陷阱及正反例）",
    "- **图标槽位映射**：`design-system/icons/semantic-map.json`（按 UI 槽位查 `hm-*` / `nu-*`；`icons/manifest.json` 含全部 1007 个 ID）",
    "- **深度全量手册**：`design-system/SKILL.md`（Pixso 原稿像素详表、全 12 画布细则，仅在任务包未覆盖特殊边界时查阅）",
    "",
    "## 源码修改与同步构建",
    "",
    "当修改 `tokens/*.css`、`scaffolds/scaffolds.json`、`icons/semantic-map.json`、`ai/gotchas.json` 或 `ai/tasks.json` 后，同步构建 AI Harness 并分发到跨工具入口：",
    "",
    "```bash",
    "node design-system/scripts/build-ai-harness.js",
    "node design-system/scripts/init-agent.js   # 同步 AGENTS.md / CLAUDE.md / .cursor/rules",
    "```",
    ""
  );

  return lines.join("\n");
}

function buildLlmsTxt({ catalog, tasksData, bundleSizes, agentsBytes, compactRulesBytes }) {
  const lines = [
    "# DevEco Design System (v2 · Pixso AST Extracted)",
    "",
    `PC/Mac 当代桌面端（\`data-system="pc-mac"\`）与鸿蒙原生端（\`data-system="harmony"\`）双系统组件库。包含 ${catalog.stats.componentBlocks} 个组件块 / ${catalog.stats.classes} 个 \`.de-*\` 类名、${catalog.stats.semanticTokens} 个语义 Token、${catalog.stats.scaffolds} 套 Pixso 脚手架与 1007 个无损 SVG 图标。\`deveco-intui-kit/\` 保持只读零改动。`,
    "",
    "## AI Agent 推荐阅读顺序（按需轻量加载）",
    "",
    `1. design-system/AGENTS.md (${formatKb(agentsBytes)}) — 意图路由表与 3 步工作流`,
    `2. design-system/ai/rules.compact.md (${formatKb(compactRulesBytes)}) — 双系统几何基准、五条铁律与全局排坑`,
    "3. 按场景只读 1 个任务包：",
  ];

  for (const t of tasksData.tasks) {
    lines.push(`   - design-system/ai/bundles/${t.id}.md (${formatKb(bundleSizes[t.id])}) — ${t.title}`);
  }

  lines.push(
    "",
    "## 机读清单与校验工具",
    "",
    "- 机读组件与 Token 目录：design-system/ai/catalog.json",
    "- 结构化排坑库：design-system/ai/gotchas.json",
    "- 图标槽位映射：design-system/icons/semantic-map.json",
    "- 自动化还原度门禁（23 项检查）：design-system/scripts/verify-fidelity.js",
    "- 全量深度参考手册：design-system/SKILL.md",
    "",
    "## 整窗示例与对照",
    "",
    "- 鸿蒙原生 IDE 工作台：design-system/examples/file-window.html",
    "- AI Agent 诊断工作台：design-system/examples/ai-diagnostic-workbench.html",
    "- 当代桌面工具窗与弹窗：design-system/examples/studio-tool-window.html",
    "- Pixso 设计稿对照：design-system/compare/index.html",
    ""
  );
  return lines.join("\n");
}

function main() {
  const scaffoldsData = readJson("scaffolds/scaffolds.json");
  const semanticMap = readJson("icons/semantic-map.json");
  const manifestIcons = readJson("icons/manifest.json");
  const gotchasData = readJson("ai/gotchas.json");
  const tasksData = readJson("ai/tasks.json");

  runInputValidations({ scaffoldsData, semanticMap, manifestIcons, tasksData });

  const tokens = parseSemanticTokens();
  const cssCatalog = parseCssClassesAndAttrs();
  const scaffoldsById = new Map((scaffoldsData.scaffolds || []).map((s) => [s.id, s]));

  const catalog = buildCatalog({
    tokens,
    cssCatalog,
    scaffoldsData,
    semanticMap,
    gotchasData,
    tasksData,
  });
  const compactRulesContent = buildCompactRules(gotchasData);
  const compactRulesBytes = Buffer.byteLength(compactRulesContent, "utf8");

  const bundleContents = {};
  const bundleSizes = {};
  for (const task of tasksData.tasks) {
    const content = buildTaskBundle(task, { scaffoldsById, cssCatalog, semanticMap, gotchasData });
    bundleContents[task.id] = content;
    bundleSizes[task.id] = Buffer.byteLength(content, "utf8");
  }

  // Two-pass fixed-point calculation so AGENTS.md self-size in its own table is exact
  let agentsContent = buildAgentsMd({
    tasksData,
    compactRulesBytes,
    bundleSizes,
    selfBytesEstimate: 2048,
  });
  for (let i = 0; i < 3; i++) {
    const sz = Buffer.byteLength(agentsContent, "utf8");
    agentsContent = buildAgentsMd({
      tasksData,
      compactRulesBytes,
      bundleSizes,
      selfBytesEstimate: sz,
    });
  }
  const agentsBytes = Buffer.byteLength(agentsContent, "utf8");

  const llmsContent = buildLlmsTxt({
    catalog,
    tasksData,
    bundleSizes,
    agentsBytes,
    compactRulesBytes,
  });

  const catalogContent = JSON.stringify(catalog, null, 2) + "\n";

  const outputs = [
    { rel: "AGENTS.md", content: agentsContent },
    { rel: "ai/rules.compact.md", content: compactRulesContent },
    { rel: "ai/catalog.json", content: catalogContent },
    { rel: "llms.txt", content: llmsContent },
    ...tasksData.tasks.map((t) => ({
      rel: `ai/bundles/${t.id}.md`,
      content: bundleContents[t.id],
    })),
  ];

  // Budget check
  const budgetFailures = [];
  if (agentsBytes > BUDGET.agentsMaxBytes) {
    budgetFailures.push(`AGENTS.md (${agentsBytes} B) 超过预算 ${BUDGET.agentsMaxBytes} B`);
  }
  if (compactRulesBytes > BUDGET.compactRulesMaxBytes) {
    budgetFailures.push(`ai/rules.compact.md (${compactRulesBytes} B) 超过预算 ${BUDGET.compactRulesMaxBytes} B`);
  }
  let maxBundleId = "";
  let maxBundleBytes = 0;
  for (const t of tasksData.tasks) {
    const sz = bundleSizes[t.id];
    if (sz > maxBundleBytes) {
      maxBundleBytes = sz;
      maxBundleId = t.id;
    }
    if (sz > BUDGET.bundleMaxBytes) {
      budgetFailures.push(`ai/bundles/${t.id}.md (${sz} B) 超过单包预算 ${BUDGET.bundleMaxBytes} B`);
    }
  }
  const maxTotalBytes = agentsBytes + compactRulesBytes + maxBundleBytes;
  if (maxTotalBytes > BUDGET.totalContextMaxBytes) {
    budgetFailures.push(
      `最大单任务上下文开销 [${maxBundleId}] (${maxTotalBytes} B = ${formatKb(maxTotalBytes)}) 超过总预算 ${formatKb(BUDGET.totalContextMaxBytes)}`
    );
  }
  if (budgetFailures.length) {
    console.error("❌ 上下文预算门禁失败：");
    budgetFailures.forEach((f) => console.error("  - " + f));
    process.exit(1);
  }

  const manifestObj = {
    version: "1.0.0",
    generatedBy: "design-system/scripts/build-ai-harness.js",
    stats: {
      ...catalog.stats,
      icons: (manifestIcons.icons || []).length,
      maxSingleTaskContextBytes: maxTotalBytes,
      maxSingleTaskBundle: maxBundleId,
    },
    files: outputs.map((o) => ({
      path: `design-system/${o.rel}`,
      bytes: Buffer.byteLength(o.content, "utf8"),
    })),
  };
  const manifestContent = JSON.stringify(manifestObj, null, 2) + "\n";
  outputs.push({ rel: "ai/manifest.json", content: manifestContent });

  if (isCheck) {
    const drift = [];
    for (const o of outputs) {
      const abs = path.join(dsRoot, o.rel);
      if (!fs.existsSync(abs)) {
        drift.push(`缺失文件: design-system/${o.rel}`);
        continue;
      }
      const existing = fs.readFileSync(abs, "utf8");
      if (existing !== o.content) {
        drift.push(`内容漂移: design-system/${o.rel}`);
      }
    }
    if (drift.length) {
      console.error("❌ AI Harness 产物与源码不同步，请运行 `node design-system/scripts/build-ai-harness.js`：");
      drift.forEach((d) => console.error("  - " + d));
      process.exit(1);
    }
    console.log(
      `✅ AI Harness 校验通过：${outputs.length} 个产物完全同步，最大单任务上下文 ${formatKb(maxTotalBytes)} (${maxBundleId}) ≤ ${formatKb(BUDGET.totalContextMaxBytes)}。`
    );
    return;
  }

  for (const o of outputs) {
    const abs = path.join(dsRoot, o.rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, o.content, "utf8");
  }

  console.log("=== DevEco AI Harness 构建完成 ===");
  console.log(
    `统计: ${catalog.stats.componentBlocks} 组件块 / ${catalog.stats.classes} 类名 / ${catalog.stats.semanticTokens} 语义 Token / ${catalog.stats.scaffolds} 脚手架 / ${catalog.stats.gotchas} 排坑 / ${catalog.stats.bundles} 任务包`
  );
  for (const o of outputs) {
    const bytes = Buffer.byteLength(o.content, "utf8");
    console.log(`  - design-system/${o.rel} (${formatKb(bytes)}, ${bytes} B)`);
  }
  console.log(
    `✅ 上下文预算达标：最大单任务开销 [${maxBundleId}] = ${formatKb(maxTotalBytes)} (${maxTotalBytes} B ≤ ${BUDGET.totalContextMaxBytes} B)`
  );
}

main();
