#!/usr/bin/env node
/**
 * DevEco Design System — Cross-Tool Agent Initializer (init-agent.js)
 * 一键将 DevEco 双设计系统轻量 AI Harness 入口同步到目标仓库的：
 *   - AGENTS.md（Codex / 通用 Coding Agent，受控区块注入）
 *   - CLAUDE.md（Claude Code，受控区块追加，100% 保留原有规则）
 *   - .cursor/rules/deveco-design-system.mdc（Cursor 规则文件）
 *
 * 用法：
 *   node design-system/scripts/init-agent.js [--target <dir>] [--dry-run] [--check]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dsRoot = path.resolve(__dirname, "..");
const defaultRepoRoot = path.resolve(dsRoot, "..");

const BEGIN_MARKER = "<!-- BEGIN DEVECO-DESIGN-SYSTEM -->";
const END_MARKER = "<!-- END DEVECO-DESIGN-SYSTEM -->";

const rawArgs = process.argv.slice(2);
if (rawArgs.includes("--help") || rawArgs.includes("-h")) {
  console.log(
    "用法: node design-system/scripts/init-agent.js [--target <dir>] [--dry-run] [--check]\n" +
      "选项:\n" +
      "  --target <dir>  目标仓库根目录（默认当前 design-system 所在仓库根）\n" +
      "  --dry-run       仅预览变更，不写入磁盘\n" +
      "  --check         校验目标配置是否已与最新模板同步（不同步则 exit 1）"
  );
  process.exit(0);
}

const isDryRun = rawArgs.includes("--dry-run");
const isCheck = rawArgs.includes("--check");

let targetArg = null;
for (let i = 0; i < rawArgs.length; i++) {
  if (rawArgs[i] === "--target" && rawArgs[i + 1]) {
    targetArg = rawArgs[i + 1];
    i++;
  } else if (rawArgs[i].startsWith("--target=")) {
    targetArg = rawArgs[i].slice("--target=".length);
  }
}

const targetDir = path.resolve(process.cwd(), targetArg || defaultRepoRoot);
if (!fs.existsSync(targetDir)) {
  console.error(`❌ 目标目录不存在: ${targetDir}`);
  process.exit(1);
}

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function resolveDsRel(target) {
  const localDsAgents = path.join(target, "design-system/AGENTS.md");
  if (fs.existsSync(localDsAgents)) {
    return "design-system";
  }
  const rel = toPosix(path.relative(target, dsRoot));
  return rel || ".";
}

function loadTasksSummary() {
  const tasksPath = path.join(dsRoot, "ai/tasks.json");
  if (!fs.existsSync(tasksPath)) return [];
  const data = JSON.parse(fs.readFileSync(tasksPath, "utf8"));
  return data.tasks || [];
}

function buildManagedBlock(dsRel, tasks) {
  const taskLines = tasks.map(
    (t) => `  - \`${t.id}\` (${t.scaffoldIds.join(", ")}) → \`${dsRel}/ai/bundles/${t.id}.md\``
  );
  return [
    BEGIN_MARKER,
    "## DevEco 设计系统（轻量 AI Harness 入口）",
    "",
    `搭建或修改 DevEco Studio / DevEco Code / 鸿蒙原生 IDE 页面与组件时，**不要直接全量吞读 \`${dsRel}/SKILL.md\`**，按以下 3 步加载最小上下文（≤ 31 KB）：`,
    "",
    `1. **选包路由**：先读 \`${dsRel}/AGENTS.md\`，按需求选 **1 个**任务包：`,
    ...taskLines,
    `2. **轻量加载**：只读 \`${dsRel}/ai/rules.compact.md\` + 对应的 1 个任务包 \`${dsRel}/ai/bundles/<task>.md\`。`,
    `3. **门禁与自修**：生成/修改页面后运行 \`node ${dsRel}/scripts/verify-fidelity.js --fix --json <页面.html>\`，确认 0 Error 0 Warning 且深浅双主题验证通过。`,
    "",
    `> 若改动了设计系统源码（\`tokens/*.css\` / \`scaffolds/scaffolds.json\` / \`ai/gotchas.json\`），运行 \`node ${dsRel}/scripts/build-ai-harness.js\` 同步产物。`,
    END_MARKER,
  ].join("\n");
}

function buildCursorRule(dsRel, tasks) {
  const taskList = tasks
    .map((t) => `- \`${t.id}\`: ${t.whenToUse} → \`${dsRel}/ai/bundles/${t.id}.md\``)
    .join("\n");
  return [
    "---",
    "description: 使用 DevEco 双设计系统（鸿蒙 HDesign 2.0 / PC-Mac NewUI）搭建或重构页面时的轻量 AI Harness 入口与门禁",
    "globs:",
    '  - "demos/**"',
    '  - "design-system/**"',
    '  - "**/*.html"',
    "alwaysApply: false",
    "---",
    "",
    "# DevEco 双设计系统工作流",
    "",
    `1. **路由入口**：先读 [\`${dsRel}/AGENTS.md\`](${dsRel}/AGENTS.md) 与 [\`${dsRel}/ai/rules.compact.md\`](${dsRel}/ai/rules.compact.md)。`,
    "2. **按场景只加载 1 个任务包**（无需全量读 38KB `SKILL.md`）：",
    taskList,
    `3. **图标与白名单**：图标查 \`${dsRel}/icons/semantic-map.json\`（严禁手绘 SVG 或 Emoji），类名查任务包白名单或 \`${dsRel}/ai/catalog.json\`。`,
    `4. **门禁验收**：改完必跑 \`node ${dsRel}/scripts/verify-fidelity.js --fix --json <页面.html>\`，并在浏览器验证 \`data-system="harmony"|"pc-mac"\` 与 \`data-theme="dark"|"light"\`。`,
    "",
  ].join("\n");
}

function mergeManagedSection(existingText, managedBlock, defaultHeader = null) {
  if (existingText === null) {
    return (defaultHeader ? `${defaultHeader}\n\n` : "") + managedBlock + "\n";
  }
  const startIdx = existingText.indexOf(BEGIN_MARKER);
  const endIdx = existingText.indexOf(END_MARKER);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = existingText.slice(0, startIdx);
    const after = existingText.slice(endIdx + END_MARKER.length);
    const normalizedAfter = after.startsWith("\n") ? after : "\n" + after;
    return before + managedBlock + normalizedAfter;
  }
  const trimmedEnd = existingText.replace(/\n+$/g, "");
  return (trimmedEnd ? `${trimmedEnd}\n\n` : "") + managedBlock + "\n";
}

function main() {
  const dsRel = resolveDsRel(targetDir);
  const tasks = loadTasksSummary();
  const managedBlock = buildManagedBlock(dsRel, tasks);

  const targets = [
    {
      rel: "AGENTS.md",
      abs: path.join(targetDir, "AGENTS.md"),
      computeNext: (prev) => mergeManagedSection(prev, managedBlock, "# AGENTS.md"),
    },
    {
      rel: "CLAUDE.md",
      abs: path.join(targetDir, "CLAUDE.md"),
      computeNext: (prev) => mergeManagedSection(prev, managedBlock, "# CLAUDE.md"),
    },
    {
      rel: ".cursor/rules/deveco-design-system.mdc",
      abs: path.join(targetDir, ".cursor/rules/deveco-design-system.mdc"),
      computeNext: () => buildCursorRule(dsRel, tasks),
    },
  ];

  const actions = [];
  for (const t of targets) {
    const exists = fs.existsSync(t.abs);
    const prev = exists ? fs.readFileSync(t.abs, "utf8") : null;
    const next = t.computeNext(prev);
    let status = "unchanged";
    if (!exists) status = "create";
    else if (prev !== next) status = "update";
    actions.push({ ...t, status, next });
  }

  if (isCheck) {
    const outOfSync = actions.filter((a) => a.status !== "unchanged");
    if (outOfSync.length) {
      console.error(`❌ 目标仓库 Agent 配置未与设计系统同步 (${targetDir})：`);
      for (const a of outOfSync) {
        console.error(`  - [${a.status}] ${a.rel}`);
      }
      console.error(`请运行: node ${toPosix(path.relative(process.cwd(), path.join(dsRoot, "scripts/init-agent.js")))} --target "${targetDir}"`);
      process.exit(1);
    }
    console.log(`✅ Agent 同步检查通过 (${targetDir})：3 个跨工具配置文件均已同步 (dsRel="${dsRel}")。`);
    return;
  }

  if (isDryRun) {
    console.log(`=== init-agent --dry-run (target: ${targetDir}, dsRel: ${dsRel}) ===`);
    for (const a of actions) {
      console.log(`  [${a.status.toUpperCase()}] ${a.rel}`);
    }
    return;
  }

  console.log(`=== init-agent 同步完成 (target: ${targetDir}, dsRel: ${dsRel}) ===`);
  for (const a of actions) {
    if (a.status !== "unchanged") {
      fs.mkdirSync(path.dirname(a.abs), { recursive: true });
      fs.writeFileSync(a.abs, a.next, "utf8");
    }
    console.log(`  [${a.status.toUpperCase()}] ${a.rel}`);
  }
}

main();
