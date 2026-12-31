# AGENTS.md

<!-- BEGIN DEVECO-DESIGN-SYSTEM -->
## DevEco 设计系统（轻量 AI Harness 入口）

搭建或修改 DevEco Studio / DevEco Code / 鸿蒙原生 IDE 页面与组件时，**不要直接全量吞读 `design-system/SKILL.md`**，按以下 3 步加载最小上下文（≤ 31 KB）：

1. **选包路由**：先读 `design-system/AGENTS.md`，按需求选 **1 个**任务包：
  - `ide-workbench` (ide-workbench, welcome-screen, find-in-files, profiler-lanes) → `design-system/ai/bundles/ide-workbench.md`
  - `ai-chat-agent` (ai-chat-workbench) → `design-system/ai/bundles/ai-chat-agent.md`
  - `dialog-settings` (split-settings-dialog, standard-form-dialog, alert-confirm-dialog) → `design-system/ai/bundles/dialog-settings.md`
  - `split-diff` (editor-preview-split, diff-review-split, top-bottom-split, git-commit-diff, arkui-inspector, hilog-inline-debug) → `design-system/ai/bundles/split-diff.md`
  - `tool-drawer` (studio-tool-panel, side-drawer, command-palette, plugin-mcp-market) → `design-system/ai/bundles/tool-drawer.md`
2. **轻量加载**：只读 `design-system/ai/rules.compact.md` + 对应的 1 个任务包 `design-system/ai/bundles/<task>.md`。
3. **门禁与自修**：生成/修改页面后运行 `node design-system/scripts/verify-fidelity.js --fix --json <页面.html>`，确认 0 Error 0 Warning 且深浅双主题验证通过。

> 若改动了设计系统源码（`tokens/*.css` / `scaffolds/scaffolds.json` / `ai/gotchas.json`），运行 `node design-system/scripts/build-ai-harness.js` 同步产物。
<!-- END DEVECO-DESIGN-SYSTEM -->
