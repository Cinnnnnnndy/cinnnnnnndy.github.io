#!/usr/bin/env node
/**
 * DevEco Design System — Automated Fidelity Gate (verify-fidelity.js)
 * 供任何 AI 模型（Claude / Codex / Cursor / Gemini）在生成或修改页面后执行一键还原度自检。
 *
 * 用法：
 *   node design-system/scripts/verify-fidelity.js [--json] [--fix] [path/to/page.html ...]
 *   （不传路径时默认校验 design-system/ 下全部 HTML 与 CSS）
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dsRoot = path.resolve(__dirname, "..");

const rawArgs = process.argv.slice(2);
if (rawArgs.includes("--help") || rawArgs.includes("-h")) {
  console.log(
    "用法: node design-system/scripts/verify-fidelity.js [--json] [--fix] [path/to/page.html ...]\n" +
      "选项:\n" +
      "  --json   输出结构化 JSON（含 ruleId / gotchaId / fixHint / autoFixable）\n" +
      "  --fix    自动修复高确定性机械错误（不修改 <pre> 及 tokens/*.css），随后重新校验"
  );
  process.exit(0);
}

const isJson = rawArgs.includes("--json");
const isFix = rawArgs.includes("--fix");
const pathArgs = rawArgs.filter((a) => !a.startsWith("--"));

function walk(dir, ext) {
  let out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out = out.concat(walk(full, ext));
    else if (entry.name.endsWith(ext)) out.push(full);
  }
  return out;
}

// Load gotchas.json for fixHint enrichment
const gotchaById = new Map();
const gotchasPath = path.join(dsRoot, "ai/gotchas.json");
if (fs.existsSync(gotchasPath)) {
  const gotchasData = JSON.parse(fs.readFileSync(gotchasPath, "utf8"));
  for (const item of gotchasData.items || []) {
    gotchaById.set(item.id, item);
  }
}

// Collect all defined CSS variables and .de-* classes from tokens/
const definedVars = new Set();
const definedDeClasses = new Set();
for (const tf of ["tokens/foundation.css", "tokens/semantic.css", "tokens/components.css", "tokens/ai.css", "chrome.css"]) {
  const p = path.join(dsRoot, tf);
  if (!fs.existsSync(p)) continue;
  const txt = fs.readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  let m;
  const re = /(--[a-zA-Z0-9_-]+)\s*:/g;
  while ((m = re.exec(txt)) !== null) definedVars.add(m[1]);
  const clsRe = /\.(de-[a-zA-Z0-9_-]+)/g;
  while ((m = clsRe.exec(txt)) !== null) definedDeClasses.add(m[1]);
}

// Collect all valid Pixso icon IDs from icons/manifest.json
const validIconIds = new Set();
const manifestPath = path.join(dsRoot, "icons/manifest.json");
if (fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  for (const ic of manifest.icons || []) validIconIds.add(ic.id);
}

/**
 * Apply deterministic, safe auto-fixes to HTML text (protecting <pre> blocks).
 */
function applyAutoFixes(htmlText, rel) {
  const fixes = [];
  const preBlocks = [];
  let work = htmlText.replace(/<pre[\s\S]*?<\/pre>/gi, (match) => {
    const token = `__DEVECO_PRE_BLOCK_${preBlocks.length}__`;
    preBlocks.push(match);
    return token;
  });

  // R17: .de-dot-status data-state= -> data-tone=
  work = work.replace(/<[^>]+class="[^"]*\bde-dot-status\b[^"]*"[^>]*>/g, (tag) => {
    const nextTag = tag.replace(/\bdata-state=(["'])(warn|warning|success|error)\1/gi, (_, q, val) => {
      const normalized = val.toLowerCase() === "warning" ? "warn" : val.toLowerCase();
      return `data-tone=${q}${normalized}${q}`;
    });
    if (nextTag !== tag) {
      fixes.push({
        file: rel,
        ruleId: "R17",
        gotchaId: "dot-status-data-tone",
        description: ".de-dot-status 的 data-state= 已修正为 data-tone=",
      });
    }
    return nextTag;
  });

  // R13: remove .de-studio when directly wrapping .de-titlebar
  work = work.replace(
    /(<[^>]+class=")([^"]*\bde-studio\b[^"]*)("[^>]*>\s*<[^>]+class="[^"]*\bde-titlebar\b)/gi,
    (full, prefix, clsList, suffix) => {
      const cleaned = clsList
        .split(/\s+/)
        .filter((c) => c && c !== "de-studio")
        .join(" ");
      fixes.push({
        file: rel,
        ruleId: "R13",
        gotchaId: "studio-titlebar-mutex",
        description: "已从含 .de-titlebar 的标准窗口中移除互斥的 .de-studio 类",
      });
      return `${prefix}${cleaned}${suffix}`;
    }
  );

  // R15: semantic icon slot deterministic fixes inside <button>/<a>
  work = work.replace(/<(button|a)\b[^>]*>(?:(?!<\/\1>)[\s\S]){0,600}?<\/\1>/gi, (snippet) => {
    let updated = snippet;
    const plain = snippet.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const labelWithTitle = plain + " " + (snippet.match(/\b(?:title|aria-label)="([^"]+)"/)?.[1] || "");

    if (/^(复制|copy)$/i.test(plain) && /sprite\.svg#(hm-ic-ide-add|nu-general-add)(?=["'<\s])/.test(updated)) {
      updated = updated
        .replace(/sprite\.svg#hm-ic-ide-add(?=["'<\s])/g, "sprite.svg#hm-ic-ide-copy")
        .replace(/sprite.svg#nu-general-add(?=["'<\s])/g, "sprite.svg#nu-general-copy");
      if (updated !== snippet) {
        fixes.push({
          file: rel,
          ruleId: "R15",
          gotchaId: "icon-semantic-slot-redlines",
          description: "复制按钮图标已从 add 修正为 copy 槽位图标",
        });
      }
    }

    if (
      /(mate|phone|真机|device\s*box|多形态|模拟器|设备通道)/i.test(labelWithTitle) &&
      /sprite\.svg#hm-ic-ide-设备(?=["'<\s])/.test(updated)
    ) {
      const prev = updated;
      updated = updated.replace(/sprite\.svg#hm-ic-ide-设备(?=["'<\s])/g, "sprite.svg#hm-ic-ide-设备运行");
      if (updated !== prev) {
        fixes.push({
          file: rel,
          ruleId: "R15",
          gotchaId: "icon-semantic-slot-redlines",
          description: "真机/Device Box 图标已从 #hm-ic-ide-设备 修正为 #hm-ic-ide-设备运行",
        });
      }
    }
    return updated;
  });

  // <style> block fixes: R02 (Inter), R10b (inline-grid line-height), R19 (harmony --border-control)
  const isHarmonyPage = /data-system=["']harmony["']/.test(work);
  work = work.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, openTag, cssContent, closeTag) => {
    let nextCss = cssContent;

    // R02: remove Inter font-family in <style>
    nextCss = nextCss.replace(/font-family\s*:\s*([^;{}]+);/gi, (decl, val) => {
      if (!/\bInter\b/.test(val)) return decl;
      let cleaned = val
        .replace(/["']?\bInter\b["']?\s*,\s*/g, "")
        .replace(/\s*,\s*["']?\bInter\b["']?/g, "")
        .trim();
      if (!cleaned || /^["']?\bInter\b["']?$/.test(cleaned)) {
        cleaned = "var(--font-ui)";
      }
      fixes.push({
        file: rel,
        ruleId: "R02",
        gotchaId: "forbidden-inter-font",
        description: "<style> 中禁止的 Inter 字体已清理/替换为 var(--font-ui)",
      });
      return `font-family: ${cleaned};`;
    });

    // Process CSS blocks inside <style> for R10b and R19
    nextCss = nextCss.replace(/([^{}]+)\{([^{}]*)\}/g, (blk, sel, body) => {
      let nextBody = body;

      // R10b: inline-grid without line-height
      if (/display\s*:\s*inline-grid\b/.test(nextBody) && !/line-height\s*:/.test(nextBody)) {
        const replaced = nextBody.replace(/display\s*:\s*inline-grid\s*;?/i, "display: inline-grid; line-height: 1;");
        if (replaced !== nextBody) {
          nextBody = replaced;
          fixes.push({
            file: rel,
            ruleId: "R10b",
            gotchaId: "inline-grid-line-height",
            description: `${sel.trim().split("\n").pop()} 已补全 line-height: 1`,
          });
        }
      }

      // R19: harmony non-.de-* selector using var(--border-control)
      if (isHarmonyPage && !/\.de-/.test(sel)) {
        const replaced = nextBody.replace(
          /(border(?:-(?:top|right|bottom|left))?\s*:\s*[12]px\s+solid\s+)var\(\s*--border-control(?:-hover)?\s*\)/g,
          "$1var(--line)"
        );
        if (replaced !== nextBody) {
          nextBody = replaced;
          fixes.push({
            file: rel,
            ruleId: "R19",
            gotchaId: "harmony-transparent-border-control",
            description: `${sel.trim().split("\n").pop()} 鸿蒙透明边框 var(--border-control) 已替换为 var(--line)`,
          });
        }
      }

      return `${sel}{${nextBody}}`;
    });

    return `${openTag}${nextCss}${closeTag}`;
  });

  // Restore protected <pre> blocks
  work = work.replace(/__DEVECO_PRE_BLOCK_(\d+)__/g, (_, idx) => preBlocks[Number(idx)]);
  return { text: work, changed: work !== htmlText, fixes };
}

const targetHtmlFiles = pathArgs.length
  ? pathArgs.map((a) => path.resolve(process.cwd(), a))
  : walk(dsRoot, ".html");

const allFixes = [];
const findings = [];

function addFinding({ severity, ruleId, gotchaId = null, file, message, fixHint, autoFixable = false }) {
  const gotcha = gotchaId ? gotchaById.get(gotchaId) : null;
  findings.push({
    severity,
    ruleId,
    gotchaId,
    file,
    message,
    fixHint: fixHint || (gotcha ? gotcha.good : null),
    autoFixable,
  });
}

for (const file of targetHtmlFiles) {
  const rel = path.relative(process.cwd(), file) || file;
  if (!fs.existsSync(file)) {
    addFinding({
      severity: "error",
      ruleId: "R00",
      gotchaId: null,
      file: rel,
      message: `缺失目标文件: ${file}`,
      fixHint: "确认文件路径是否正确",
    });
    continue;
  }

  let txt = fs.readFileSync(file, "utf8");
  if (isFix) {
    const fixed = applyAutoFixes(txt, rel);
    if (fixed.changed) {
      fs.writeFileSync(file, fixed.text, "utf8");
      txt = fixed.text;
      allFixes.push(...fixed.fixes);
    }
  }

  // 1. Check tokens/index.css import (for pages using .de-* classes)
  if (txt.includes('class="de-') || txt.includes("data-system=")) {
    if (!txt.includes("tokens/index.css")) {
      addFinding({
        severity: "error",
        ruleId: "R01",
        gotchaId: "missing-root-attrs",
        file: rel,
        message: "使用了 .de-* 组件或 data-system，但未引入 tokens/index.css",
      });
    }
    if (!/data-system=["'](harmony|pc-mac)["']/.test(txt)) {
      addFinding({
        severity: "error",
        ruleId: "R01",
        gotchaId: "missing-root-attrs",
        file: rel,
        message: '缺少显式的 data-system="harmony" 或 data-system="pc-mac" 声明',
      });
    }
    if (!/data-theme=["'](dark|light|light-contrast)["']/.test(txt)) {
      addFinding({
        severity: "error",
        ruleId: "R01",
        gotchaId: "missing-root-attrs",
        file: rel,
        message: '缺少显式的 data-theme="dark|light|light-contrast" 声明',
      });
    }
  }

  // 2. Check forbidden fonts (Inter)
  const styleBlocks = txt.match(/<style[\s\S]*?<\/style>/gi) || [];
  for (const sb of styleBlocks) {
    if (/\bInter\b/.test(sb)) {
      addFinding({
        severity: "error",
        ruleId: "R02",
        gotchaId: "forbidden-inter-font",
        file: rel,
        message: "<style> 中包含禁止使用的 Inter 字体（必须使用 --font-ui / HarmonyOS Sans SC）",
        autoFixable: true,
      });
    }
  }

  // 3. Check undefined CSS variables (without fallback)
  const useRe = /var\(\s*(--[a-zA-Z0-9_-]+)(?:\s*,[^)]+)?\)/g;
  let m;
  const localDefs = new Set();
  const defRe = /(--[a-zA-Z0-9_-]+)\s*:/g;
  while ((m = defRe.exec(txt)) !== null) localDefs.add(m[1]);

  while ((m = useRe.exec(txt)) !== null) {
    if (!m[0].includes(",") && !definedVars.has(m[1]) && !localDefs.has(m[1])) {
      // Ignore vars from deveco-intui-kit/src/tokens.css (--ui-*, --Gray*, --Blue*, --fs*, --lh*, --ed-*)
      if (!/^--(ui|Gray|Blue|Green|Yellow|Red|Purple|Orange|Teal|hdr|ed|term|fs|lh|font-code)/.test(m[1])) {
        addFinding({
          severity: "error",
          ruleId: "R03",
          gotchaId: null,
          file: rel,
          message: `引用了未定义的 CSS 变量: ${m[1]}`,
          fixHint: "请核对 design-system/ai/catalog.json 中的语义 Token 列表或补充本地定义",
        });
      }
    }
  }

  // 4. Check broken relative links and assets
  const linkRe = /(?:href|src)="([^"#?]+)(?:[?#][^"]*)?"/g;
  while ((m = linkRe.exec(txt)) !== null) {
    const target = m[1];
    if (/^(https?:|mailto:|data:)/.test(target)) continue;
    const resolved = path.resolve(path.dirname(file), target);
    if (!fs.existsSync(resolved)) {
      addFinding({
        severity: "error",
        ruleId: "R04",
        gotchaId: null,
        file: rel,
        message: `存在断链或缺失静态资源: ${target}`,
        fixHint: "修正相对路径或确认目标文件是否存在",
      });
    }
  }

  // 5. Check inline hardcoded colors on .de-* elements
  const inlineDeRe = /<[^>]+class="[^"]*\bde-[a-z0-9_-]+[^"]*"[^>]*style="([^"]+)"[^>]*>/g;
  while ((m = inlineDeRe.exec(txt)) !== null) {
    const st = m[1];
    if (/#[0-9a-fA-F]{3,8}\b/.test(st) && !/color:\s*#5ba854/i.test(st)) {
      addFinding({
        severity: "warning",
        ruleId: "R05",
        gotchaId: "hardcoded-hex-and-aarrggbb",
        file: rel,
        message: `.de-* 组件存在内联硬编码 HEX 颜色 (${st})，建议改用语义 Token`,
      });
    }
  }

  // 6. Check hand-drawn inline SVGs (must use Pixso sprite.svg#<id> instead of drawing paths manually)
  const noPre = txt.replace(/<pre[\s\S]*?<\/pre>/g, "");
  const handSvgs = (noPre.match(/<svg[\s\S]*?<\/svg>/g) || []).filter(
    (s) => !s.includes("sprite.svg#") && !s.includes("#i-") && !s.includes("<defs>")
  );
  if (handSvgs.length) {
    addFinding({
      severity: "error",
      ruleId: "R06",
      gotchaId: "no-hand-svg-or-emoji",
      file: rel,
      message: `发现 ${handSvgs.length} 处手绘 <svg>，必须改为引用 ../icons/sprite.svg#<pixso-id>`,
    });
  }

  // 7. Check emoji / unicode pseudo-icons outside <pre>
  const noSourceName = noPre.replace(/👉🔥【2\.0】基础范式🔥👈/g, "");
  const badEmojis = noSourceName.match(/[🔨▶🐞💻📱⊞⑂✦⚠⚡🔍📁⚙🔖⌕■]/g) || [];
  if (badEmojis.length) {
    addFinding({
      severity: "error",
      ruleId: "R07",
      gotchaId: "no-hand-svg-or-emoji",
      file: rel,
      message: `发现 Emoji/Unicode 伪图标 [${[...new Set(badEmojis)].join(" ")}]，必须改用 Pixso sprite.svg 图标`,
    });
  }

  // 8. Check system toggle button order (always harmony on left, pc-mac on right)
  const sysSeq = [...noPre.matchAll(/data-set-system="(harmony|pc-mac)"/g)].map((x) => x[1]);
  for (let i = 0; i + 1 < sysSeq.length; i += 2) {
    if (sysSeq[i] === "pc-mac" && sysSeq[i + 1] === "harmony") {
      addFinding({
        severity: "error",
        ruleId: "R08",
        gotchaId: "system-toggle-order",
        file: rel,
        message: "系统切换按钮顺序颠倒（PC/Mac 在前、鸿蒙在后），必须统一为左鸿蒙、右 PC/Mac",
      });
      break;
    }
  }

  // 9. Validate every sprite.svg#<id> reference exists in icons/manifest.json (prevent hallucinated icon IDs)
  if (validIconIds.size > 0) {
    const useIconRe = /sprite\.svg#([^"'<\s]+)/g;
    while ((m = useIconRe.exec(noPre)) !== null) {
      if (!validIconIds.has(m[1])) {
        addFinding({
          severity: "error",
          ruleId: "R09",
          gotchaId: "no-hand-svg-or-emoji",
          file: rel,
          message: `引用了不存在的 Pixso 图标 ID: sprite.svg#${m[1]}（请从 icons/manifest.json 选取）`,
          fixHint: "从 design-system/icons/semantic-map.json 按槽位选取有效图标 ID",
        });
      }
    }
  }

  // 10. Check <style> blocks for bare host selectors that bleed into [data-system], and inline-grid missing line-height
  const inlineCssBlocks = [...txt.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((x) => x[1]);
  for (const css of inlineCssBlocks) {
    const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const bareBleed = cleanCss.match(/(?:^|[}\n])\s*(footer|header|hr)\s*\{[^}]*(border|margin|padding)/gi);
    if (bareBleed) {
      addFinding({
        severity: "error",
        ruleId: "R10a",
        gotchaId: "no-bare-host-css-bleed",
        file: rel,
        message: `<style> 存在未限定作用域的裸标签规则 (${bareBleed[0].trim().slice(0, 40)}...)，会穿透污染 [data-system] 组件`,
      });
    }
    for (const blk of cleanCss.split("}")) {
      if (/display\s*:\s*inline-grid\b/.test(blk) && !/line-height\s*:/.test(blk)) {
        const sel = (blk.split("{")[0] || "").trim().split("\n").pop();
        addFinding({
          severity: "error",
          ruleId: "R10b",
          gotchaId: "inline-grid-line-height",
          file: rel,
          message: `样式 ${sel} 使用了 inline-grid 但未设置 line-height: 1，小尺寸图标/徽标会下溢错位`,
          autoFixable: true,
        });
      }
    }
  }

  // 11. Check hardcoded AARRGGBB 8-digit hex trap in inline styles or <style>
  const aarrggbbRe = /#(E5000000|99000000|66000000|33000000|E5FFFFFF|99FFFFFF|66FFFFFF)\b/i;
  if (aarrggbbRe.test(noPre)) {
    addFinding({
      severity: "error",
      ruleId: "R11",
      gotchaId: "hardcoded-hex-and-aarrggbb",
      file: rel,
      message: "检测到鸿蒙 AARRGGBB 8位色值直接用于 CSS，请改用语义 Token 或标准 rgba()",
    });
  }

  // 13. Prevent misusing .de-studio on a standard window that contains .de-titlebar
  const studioWithTitlebarRe = /<[^>]+class="[^"]*\bde-studio\b[^"]*"[^>]*>\s*<[^>]+class="[^"]*\bde-titlebar\b/i;
  if (studioWithTitlebarRe.test(noPre)) {
    addFinding({
      severity: "error",
      ruleId: "R13",
      gotchaId: "studio-titlebar-mutex",
      file: rel,
      message: "带 .de-titlebar 的标准窗口禁止叠加 .de-studio（.de-studio 会改为横向排列导致顶栏被挤到左侧，仅用于无顶栏横向工具窗）",
      autoFixable: true,
    });
  }

  // 14. Prevent misusing .de-nav__label (group heading) inside interactive items (.de-nav__item / button / a)
  const navLabelInItemRe = /<(button|a)[^>]*class="[^"]*\bde-nav__item\b[^"]*"[^>]*>(?:(?!<\/\1>)[\s\S])*?class="[^"]*\bde-nav__label\b/i;
  if (navLabelInItemRe.test(noPre) || /<(button|a)[^>]*class="[^"]*\bde-nav__label\b/i.test(noPre)) {
    addFinding({
      severity: "error",
      ruleId: "R14",
      gotchaId: "nav-label-not-interactive",
      file: rel,
      message: ".de-nav__label 仅用于侧栏分组标题（如 Today / 2026/8/30），禁止用于或嵌套在可点击会话条目内（条目请用 .de-nav__item + .de-nav__text）",
    });
  }

  // 15. Semantic icon placement guardrails
  const itemBlockRe = /<(button|a|span|div)[^>]*>(?:(?!<\/\1>)[\s\S]){0,400}?sprite\.svg#([^"'<\s]+)(?:(?!<\/\1>)[\s\S]){0,240}?<\/\1>/gi;
  while ((m = itemBlockRe.exec(noPre)) !== null) {
    const snippet = m[0];
    const tag = m[1].toLowerCase();
    const iconId = m[2];
    const plain = snippet.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (/^sa-grad-[1-8]$/.test(iconId) && /\.(md|ts|tsx|js|jsx|json|ets|css|html|png|webp)\b/i.test(plain)) {
      addFinding({
        severity: "error",
        ruleId: "R15",
        gotchaId: "icon-semantic-slot-redlines",
        file: rel,
        message: `Subagent 专属图标 #${iconId} 严禁用于文件芯片 (${plain.slice(0, 40)})，请改用 icons/semantic-map.json 中的文件类型图标`,
      });
    }
    if (iconId === "nu-nodes-homefolder" && /(mcp|skill|插件|补丁|patch)/i.test(plain)) {
      addFinding({
        severity: "error",
        ruleId: "R15",
        gotchaId: "icon-semantic-slot-redlines",
        file: rel,
        message: `房子图标 #${iconId} 严禁用于「${plain.slice(0, 30)}」，请改用 #hm-ic-ide-skill / #nu-nodes-plugin / #nu-vcs-patch`,
      });
    }
    if (/(?:^|-)add$|plus/i.test(iconId) && /^(复制|copy)$/i.test(plain)) {
      addFinding({
        severity: "error",
        ruleId: "R15",
        gotchaId: "icon-semantic-slot-redlines",
        file: rel,
        message: `复制按钮严禁使用新增图标 #${iconId}，请改用 #hm-ic-ide-copy 或 #nu-general-copy`,
        autoFixable:
          /<(button|a)\b[^>]*>(?:(?!<\/\1>)[\s\S])*sprite\.svg#(?:hm-ic-ide-add|nu-general-add)/.test(snippet) &&
          (iconId === "hm-ic-ide-add" || iconId === "nu-general-add"),
      });
    }
    const labelWithTitle = plain + " " + (snippet.match(/\b(?:title|aria-label)="([^"]+)"/)?.[1] || "");
    if (iconId === "hm-ic-ide-设备" && /(mate|phone|真机|device\s*box|多形态|模拟器|设备通道)/i.test(labelWithTitle)) {
      addFinding({
        severity: "error",
        ruleId: "R15",
        gotchaId: "icon-semantic-slot-redlines",
        file: rel,
        message: "机型/真机/Device Box 按钮严禁误用 #hm-ic-ide-设备（[OH] 绿点徽标），请改用 #hm-ic-ide-设备运行",
        autoFixable: /<(button|a)\b[^>]*>(?:(?!<\/\1>)[\s\S])*?sprite\.svg#hm-ic-ide-设备(?=["'<\s])/.test(snippet),
      });
    }
    if (iconId === "hm-ic-ide-3d" && /模型/.test(labelWithTitle)) {
      addFinding({
        severity: "error",
        ruleId: "R15",
        gotchaId: "icon-semantic-slot-redlines",
        file: rel,
        message: "「模型」入口严禁误用 #hm-ic-ide-3d（字面带 3D），请改用 #hm-ic-ide-ai填充",
      });
    }
  }

  // 16. Check undefined .de-* class names
  const localDeClasses = new Set();
  for (const css of inlineCssBlocks) {
    const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
    let cm;
    const clsDefRe = /\.(de-[a-zA-Z0-9_-]+)/g;
    while ((cm = clsDefRe.exec(clean)) !== null) localDeClasses.add(cm[1]);
  }
  const classAttrRe = /\bclass="([^"]+)"/g;
  const unknownDeSeen = new Set();
  while ((m = classAttrRe.exec(noPre)) !== null) {
    for (const token of m[1].split(/\s+/)) {
      if (token.startsWith("de-") && !definedDeClasses.has(token) && !localDeClasses.has(token) && !unknownDeSeen.has(token)) {
        unknownDeSeen.add(token);
        addFinding({
          severity: "error",
          ruleId: "R16",
          gotchaId: "no-fake-de-classes",
          file: rel,
          message: `使用了未在设计系统中定义的 .de-* 类名: .${token}（请核对 tokens/components.css 或改用自定义前缀）`,
        });
      }
    }
  }

  // 17. Check .de-dot-status attribute misuse
  const dotStatusRe = /<[^>]+class="[^"]*\bde-dot-status\b[^"]*"[^>]*>/g;
  while ((m = dotStatusRe.exec(noPre)) !== null) {
    if (/\bdata-state\s*=/.test(m[0])) {
      addFinding({
        severity: "error",
        ruleId: "R17",
        gotchaId: "dot-status-data-tone",
        file: rel,
        message: '.de-dot-status 必须使用 data-tone="warn|success|error"，禁止误用 data-state=',
        autoFixable: /\bdata-state=(["'])(warn|warning|success|error)\1/i.test(m[0]),
      });
    }
  }

  // 18 & 19 & 22b. Check <style> blocks for blue-on-blue low contrast & HarmonyOS transparent --border-control trap
  const isHarmonyPage = /data-system=["']harmony["']/.test(noPre);
  for (const css of inlineCssBlocks) {
    const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, "");
    for (const blk of cleanCss.split("}")) {
      const sel = (blk.split("{")[0] || "").trim().split("\n").pop();
      const body = blk.split("{")[1] || "";
      if (/var\(\s*--surface-selected\s*\)/.test(body) && /color\s*:\s*var\(\s*--color-info\s*\)/.test(body)) {
        addFinding({
          severity: "error",
          ruleId: "R18",
          gotchaId: "blue-on-blue-low-contrast",
          file: rel,
          message: `${sel} 使用了 --surface-selected 蓝底配 --color-info 蓝字（同色系低对比度），请改用 --surface-chip/--surface-banner-info + --text-primary/--text-on-selected`,
        });
      }
      if (isHarmonyPage && !/\.de-/.test(sel) && /border(?:-(?:top|right|bottom|left))?\s*:\s*[12]px\s+solid\s+var\(\s*--border-control(?:-hover)?\s*\)/.test(body)) {
        addFinding({
          severity: "warning",
          ruleId: "R19",
          gotchaId: "harmony-transparent-border-control",
          file: rel,
          message: `${sel} 在 data-system="harmony" 下使用了 var(--border-control)（鸿蒙为 transparent），可见边框请改用 var(--line) 或 var(--text-tertiary)`,
          autoFixable: true,
        });
      }
      if (isHarmonyPage && /(?:\.de-nav|\.[a-z0-9]+-sidebar)\b/.test(sel) && !/\.de-session-sidebar/.test(sel)) {
        const wm = body.match(/(?:^|[;\s])width\s*:\s*(\d+)px/);
        const hasSegInSidebar = /<aside\b[\s\S]*?\bde-segmented--full\b[\s\S]*?<\/aside>/i.test(noPre);
        const minSideW = hasSegInSidebar ? 280 : 180;
        if (wm && Number(wm[1]) < minSideW) {
          addFinding({
            severity: "warning",
            ruleId: "R22b",
            gotchaId: "session-sidebar-controls",
            file: rel,
            message: `${sel} 宽度 ${wm[1]}px 偏窄（当前规范下限 ${minSideW}px），鸿蒙 16vp/14vp 字阶下易引发换行或溢出`,
          });
        }
      }
    }
  }

  // 21. Session New Conversation button must use .de-session-sidebar__new (not .de-button--secondary)
  const secBtnRe = /<button[^>]*class="[^"]*\bde-button--secondary\b[^"]*"[^>]*>[\s\S]*?<\/button>/gi;
  while ((m = secBtnRe.exec(noPre)) !== null) {
    const plain = m[0].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (/(新建会话|新建任务会话|New Conversation)/i.test(plain) && m[0].includes("de-kbd")) {
      addFinding({
        severity: "error",
        ruleId: "R21",
        gotchaId: "session-sidebar-controls",
        file: rel,
        message: "侧栏新建会话入口严禁使用 .de-button--secondary（鸿蒙下会变成蓝字且易挤出 ⌘N），必须改用 .de-session-sidebar__new",
      });
    }
  }

  // 22a. Sidebar filter with >= 4 .de-chip items inside <aside class="...de-nav..."> wraps into 2 rows
  const asideRe = /<aside\b[^>]*class="[^"]*\bde-(?:nav|session-sidebar)\b[^"]*"[^>]*>[\s\S]*?<\/aside>/gi;
  while ((m = asideRe.exec(noPre)) !== null) {
    const chipRowMatch = m[0].match(/<div[^>]*class="[^"]*\bde-chip-row\b[^"]*"[^>]*>[\s\S]*?<\/div>/i);
    if (chipRowMatch) {
      const chipCount = (chipRowMatch[0].match(/\bde-chip(?!-)\b/g) || []).length;
      if (chipCount >= 4) {
        addFinding({
          severity: "error",
          ruleId: "R22a",
          gotchaId: "session-sidebar-controls",
          file: rel,
          message: "侧栏内 4 项及以上筛选器严禁使用 .de-chip-row（易折成两行），请改用单行等宽 .de-segmented.de-segmented--full",
        });
      }
    }
  }

  // 24. .de-composer must embed .de-composer__ctx inside rather than placing an external .nx-ctx-bar above it
  if (/\bclass="[^"]*\bde-composer\b/.test(noPre) && /\bclass="[^"]*\bnx-ctx-bar\b/.test(noPre)) {
    addFinding({
      severity: "error",
      ruleId: "R24",
      gotchaId: "composer-external-ctx-bar",
      file: rel,
      message: "使用 .de-composer 时严禁在外部拼接独立上下文栏（.nx-ctx-bar），请改用官方 .de-composer__ctx 内嵌在 .de-composer 顶部",
    });
  }

  // 25. Session timestamps (.nx-sess-row__time / .de-nav__meta) must NOT show seconds (\d+s / \d+m\d+s)
  const sessTimeRe = /<(span|div)\b[^>]*class="[^"]*\b(?:nx-sess-row__time|de-nav__meta)\b[^"]*"[^>]*>([\s\S]*?)<\/\1>/gi;
  while ((m = sessTimeRe.exec(noPre)) !== null) {
    const rawTime = m[2].replace(/<[^>]+>/g, "").trim();
    if (/(?:\b\d+\s*s\b|\d+m\d+s\b)/i.test(rawTime)) {
      addFinding({
        severity: "error",
        ruleId: "R25",
        gotchaId: "session-time-no-seconds",
        file: rel,
        message: `Session 行尾时间 "${rawTime}" 禁止出现秒级读秒，请按 7 档相对时间规范改用 now / Xm / Xh / Xd / MM/DD / YYYY/MM`,
      });
    }
  }
}

// 12 & 20 & 23. Audit tokens/components.css
const compCssPath = path.join(dsRoot, "tokens/components.css");
if (fs.existsSync(compCssPath)) {
  const compCss = fs.readFileSync(compCssPath, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const blk of compCss.split("}")) {
    if (/display\s*:\s*inline-grid\b/.test(blk) && !/line-height\s*:/.test(blk)) {
      const sel = (blk.split("{")[0] || "").trim().split("\n").pop();
      if (sel !== ".de-radio") {
        addFinding({
          severity: "error",
          ruleId: "R12",
          gotchaId: "inline-grid-line-height",
          file: "tokens/components.css",
          message: `${sel} 使用了 inline-grid 但未设置 line-height: 1`,
        });
      }
    }
    if (/\.de-svg-icon\s*\{/.test(blk) && /color\s*:\s*var\(--icon\)/.test(blk)) {
      addFinding({
        severity: "error",
        ruleId: "R12",
        gotchaId: "svg-icon-inherit-color",
        file: "tokens/components.css",
        message: ".de-svg-icon 禁止写死 color: var(--icon)，必须使用 color: inherit 以保留反色按钮继承",
      });
    }
    if (/border-left\s*:\s*[3-9]px\s+solid/i.test(blk)) {
      const sel = (blk.split("{")[0] || "").trim().split("\n").pop();
      addFinding({
        severity: "error",
        ruleId: "R12",
        gotchaId: "no-left-accent-border",
        file: "tokens/components.css",
        message: `${sel} 使用了左粗彩条（border-left: >=3px），不符合 DevEco 规范，请改为均匀圆角 + 1px 细边框 + 语义图标`,
      });
    }
    if (/\.de-stripe__group\s*\{/.test(blk) && !/align-items\s*:\s*center/.test(blk)) {
      addFinding({
        severity: "error",
        ruleId: "R20",
        gotchaId: "stripe-group-centering",
        file: "tokens/components.css",
        message: ".de-stripe__group 必须声明 align-items: center，防止侧边工具条按钮偏左错位",
      });
    }
    if (/(?:^|[\s,}])\.de-splitter\s*\{/.test(blk) && /\bwidth\s*:\s*([3-9]|\d{2,})px\b/.test(blk)) {
      addFinding({
        severity: "error",
        ruleId: "R23",
        gotchaId: "splitter-1px-hairline",
        file: "tokens/components.css",
        message: ".de-splitter 视觉分割线宽度不得 >= 3px（请使用 width: 1px 配 ::after 透明拖拽热区）",
      });
    }
    if (/(?:^|[\s,}])\.de-splitter--h\s*\{/.test(blk) && /\bheight\s*:\s*([3-9]|\d{2,})px\b/.test(blk)) {
      addFinding({
        severity: "error",
        ruleId: "R23",
        gotchaId: "splitter-1px-hairline",
        file: "tokens/components.css",
        message: ".de-splitter--h 视觉分割线高度不得 >= 3px（请使用 height: 1px 配 ::after 透明拖拽热区）",
      });
    }
  }
  const compFocusMatch = compCss.match(/\.de-composer__input[^{]*:focus-visible[^{]*\{([^}]*)\}/);
  if (!compFocusMatch || !/box-shadow\s*:\s*none/i.test(compFocusMatch[1])) {
    addFinding({
      severity: "error",
      ruleId: "R25",
      gotchaId: "composer-single-focus-ring",
      file: "tokens/components.css",
      message: ".de-composer__input:focus-visible 必须显式声明 box-shadow: none，防止与外框 .de-composer:focus-within 叠出双层焦点蓝框",
    });
  }
}

// R80: 8.0 框架防复发。五个 demo 与 semantic.css 每次都查，不依赖命令行是否点名这些文件。
const repoRoot = path.resolve(dsRoot, "..");
const ide80Demos = [
  "demos/35-next-ide-harmony/index.html",
  "demos/36-next-ide-cards/index.html",
  "demos/37-next-ide-surface/index.html",
  "demos/38-next-ide-harmony-surface/index.html",
  "demos/39-next-ide-task-island/index.html",
];

function cssBlocks(cssText) {
  const clean = cssText.replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = re.exec(clean)) !== null) {
    blocks.push({ selector: match[1], body: match[2] });
  }
  return blocks;
}

function normalizeColor(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "");
}

const semanticPath = path.join(dsRoot, "tokens/semantic.css");
if (fs.existsSync(semanticPath)) {
  const semanticCss = fs.readFileSync(semanticPath, "utf8");
  const steps = ["--nx-s0", "--nx-s1", "--nx-s2", "--nx-s3"];
  for (const block of cssBlocks(semanticCss)) {
    const assigned = new Map();
    for (const step of steps) {
      const found = block.body.match(new RegExp(step.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*:\\s*([^;]+)"));
      if (found) assigned.set(step, normalizeColor(found[1]));
    }
    for (const [step, value] of assigned) {
      const ref = value.match(/^var\((--nx-s[0-3])\)$/);
      if (ref && assigned.has(ref[1])) assigned.set(step, assigned.get(ref[1]));
    }
    const seen = new Map();
    for (const step of steps) {
      if (!assigned.has(step)) continue;
      const value = assigned.get(step);
      if (seen.has(value)) {
        addFinding({
          severity: "error",
          ruleId: "R80a",
          gotchaId: "ide80-surface-ladder",
          file: "tokens/semantic.css",
          message: `${seen.get(value)} 与 ${step} 在同一条规则里都是 ${value}。壳、侧栏、主工作区和子卡必须保持不同明度`,
        });
      } else {
        seen.set(value, step);
      }
    }
  }

  // R80c: semantic.css 内所有无 fallback 的 var(--*) 必须已在 foundation.css 或 semantic.css 中定义
  const foundationPath = path.join(dsRoot, "tokens/foundation.css");
  const tokenDefs = new Set();
  const collectDefs = (cssText) => {
    const clean = cssText.replace(/\/\*[\s\S]*?\*\//g, "");
    const re = /(--[a-zA-Z0-9_-]+)\s*:/g;
    let m;
    while ((m = re.exec(clean)) !== null) tokenDefs.add(m[1]);
  };
  if (fs.existsSync(foundationPath)) collectDefs(fs.readFileSync(foundationPath, "utf8"));
  collectDefs(semanticCss);
  const cleanSemantic = semanticCss.replace(/\/\*[\s\S]*?\*\//g, "");
  const varUseRe = /var\(\s*(--[a-zA-Z0-9_-]+)\s*(,)?/g;
  const reportedUndef = new Set();
  let vm;
  while ((vm = varUseRe.exec(cleanSemantic)) !== null) {
    const name = vm[1];
    const hasFallback = Boolean(vm[2]);
    if (!hasFallback && !tokenDefs.has(name) && !reportedUndef.has(name)) {
      reportedUndef.add(name);
      addFinding({
        severity: "error",
        ruleId: "R80c",
        gotchaId: "semantic-undefined-token",
        file: "tokens/semantic.css",
        message: `semantic.css 引用了未定义且无 fallback 的变量 ${name}，请核对 foundation.css 色阶定义或修正引用`,
      });
    }
  }
}

if (fs.existsSync(path.join(repoRoot, "demos"))) {
for (const rel of ide80Demos) {
  const full = path.join(repoRoot, rel);
  if (!fs.existsSync(full)) {
    addFinding({
      severity: "error",
      ruleId: "R80",
      gotchaId: "ide80-guardrails",
      file: rel,
      message: "8.0 demo 文件不存在，无法执行防复发检查",
    });
    continue;
  }
  const html = fs.readFileSync(full, "utf8");
  const styleBlocks = [];
  const styleRe = /<style[^>]*>([\s\S]*?)<\/style>/gi;
  let styleMatch;
  while ((styleMatch = styleRe.exec(html)) !== null) styleBlocks.push(styleMatch[1]);
  for (const block of cssBlocks(styleBlocks.join("\n"))) {
    const selector = block.selector;
    if (/(?:^|[\s,>+~])\.nx-pane__bar\b/.test(selector) && /flex-wrap\s*:\s*wrap\b/i.test(block.body)) {
      addFinding({
        severity: "error",
        ruleId: "R80b",
        gotchaId: "ide80-pane-bar-nowrap",
        file: rel,
        message: ".nx-pane__bar 不得使用 flex-wrap: wrap，工具顶栏和页签必须保持单行",
      });
    }
    if (/\.nx-shell-frame\.nx-app\b|\.nx-app\.nx-shell-frame\b/.test(selector) && /border\s*:\s*(?:0|none)\b/i.test(block.body)) {
      addFinding({
        severity: "error",
        ruleId: "R80c",
        gotchaId: "ide80-device-frame",
        file: rel,
        message: ".nx-shell-frame.nx-app 不得设置 border: 0，设备大卡片必须保留边框",
      });
    }
  }
  if (!/mqCompactLeft\.matches[\s\S]*setLeftVisible\(false\)/.test(html) || !/\bsyncResponsiveLayout\s*\(\s*\)\s*;/.test(html)) {
    addFinding({
      severity: "error",
      ruleId: "R80d",
      gotchaId: "ide80-compact-left-init",
      file: rel,
      message: "8.0 demo 初始化时必须调用 syncResponsiveLayout() 并在 < 1200px 收起左栏",
    });
  }
}
}

const errors = findings.filter((f) => f.severity === "error");
const warnings = findings.filter((f) => f.severity === "warning");

if (isJson) {
  const payload = {
    ok: errors.length === 0,
    checkedFiles: targetHtmlFiles.length,
    fixedCount: allFixes.length,
    fixes: allFixes,
    summary: {
      errors: errors.length,
      warnings: warnings.length,
    },
    findings,
  };
  console.log(JSON.stringify(payload, null, 2));
  process.exit(errors.length ? 1 : 0);
}

console.log(`=== DevEco 设计系统还原度门禁 (Checked ${targetHtmlFiles.length} files) ===`);
if (allFixes.length) {
  console.log(`🔧 已自动修复 (${allFixes.length}):`);
  for (const fx of allFixes) {
    console.log(`  [${fx.ruleId}/${fx.gotchaId}] [${fx.file}] ${fx.description}`);
  }
}
if (warnings.length) {
  console.log(`⚠️ 警告 (${warnings.length}):`);
  for (const w of warnings) {
    const tag = w.gotchaId ? `${w.ruleId}/${w.gotchaId}` : w.ruleId;
    console.log(`  [${tag}] [${w.file}] ${w.message}`);
  }
}
if (errors.length) {
  console.error(`❌ 失败 (${errors.length}):`);
  for (const e of errors) {
    const tag = e.gotchaId ? `${e.ruleId}/${e.gotchaId}` : e.ruleId;
    console.error(`  [${tag}] [${e.file}] ${e.message}`);
  }
  process.exit(1);
} else {
  console.log(`✅ 全部通过：0 断链、0 缺失 Token、系统与主题声明完整。`);
}
