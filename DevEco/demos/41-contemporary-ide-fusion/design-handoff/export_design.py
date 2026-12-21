#!/usr/bin/env python3
"""Export the repaired DevEco prototype as ordered 1920×1080 artboards."""
from __future__ import annotations
import base64
import json
import time
import urllib.request
from pathlib import Path
import websocket

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "prototype" / "standalone.html"
OUT = ROOT / "pixso-artboards"
WIDTH, HEIGHT, SCALE, PORT = 1920, 1080, 1, 9223

# group, title, URL state, optional post-load interaction
STEPS = [
    ("01 主流程 · 安全区修复到提交", "定位 SafeArea 问题", "?right=none", ""),
    ("01 主流程 · 安全区修复到提交", "查看代码 Diff", "?mode=full&right=chat&file=CartFooter.ets&edview=diff", ""),
    ("01 主流程 · 安全区修复到提交", "一键应用 SafeArea 修复", "?right=none", "document.querySelector('[data-chat-act=fix-sa]').click()"),
    ("01 主流程 · 安全区修复到提交", "版本守卫与意图操作", "?mode=full&right=chat&file=CartFooter.ets&modal=intention", ""),
    ("01 主流程 · 安全区修复到提交", "查看 HiLog 历史日志", "?mode=full&right=chat&file=CartFooter.ets&drawer=hilog", ""),
    ("01 主流程 · 安全区修复到提交", "真机断点验收", "?mode=full&right=preview&file=CartFooter.ets&run=1", ""),
    ("01 主流程 · 安全区修复到提交", "性能泳道分析", "?mode=full&right=perf&file=CartFooter.ets", ""),
    ("01 主流程 · 安全区修复到提交", "验证与上架预检", "?mode=full&right=verify&file=CartFooter.ets", ""),
    ("01 主流程 · 安全区修复到提交", "AGC 截图预检", "?mode=full&right=verify&file=CartFooter.ets&shots=1", ""),
    ("01 主流程 · 安全区修复到提交", "签名驳回与修复", "?mode=full&right=verify&file=CartFooter.ets&reject=1", ""),
    ("01 主流程 · 安全区修复到提交", "Commit 提交预审", "?mode=full&right=preview&file=CartFooter.ets&modal=commit", ""),
    ("02 轻量 Code · 对话与协作", "对话工作台", "?right=none", ""),
    ("02 轻量 Code · 对话与协作", "对话更多菜单", "?right=none", "document.getElementById('btn-sess-filter-pop').click()"),
    ("02 轻量 Code · 对话与协作", "添加机器结果", "?right=none", "document.getElementById('btn-sess-filter-pop').click();document.getElementById('btn-ct-add-machine').click()"),
    ("02 轻量 Code · 对话与协作", "多 Agent 调度", "?right=none", "document.getElementById('btn-dock-agents').click()"),
    ("02 轻量 Code · 对话与协作", "已安装插件", "?right=none", "document.getElementById('btn-dock-plugins').click()"),
    ("02 轻量 Code · 对话与协作", "插件市场", "?right=none", "document.getElementById('btn-dock-plugins').click();document.querySelector('[data-cp-tab=market]').click()"),
    ("02 轻量 Code · 对话与协作", "创建本地插件", "?right=none", "document.getElementById('btn-dock-plugins').click();document.querySelector('[data-cp-tab=dev]').click()"),
    ("02 轻量 Code · 对话与协作", "新建对话", "?right=none", "document.getElementById('btn-dock-new').click()"),
    ("02 轻量 Code · 对话与协作", "Search Everywhere", "?right=preview&modal=search", ""),
    ("02 轻量 Code · 对话与协作", "代码搜索 · 浅色", "?theme=light&right=none&modal=search", "document.getElementById('btn-code-search').click()"),
    ("02 轻量 Code · 对话与协作", "工作台快捷设置", "?right=preview", "document.getElementById('btn-tb-settings').click()"),
    ("03 完整 IDE · 工程与调试", "Project 工程树", "?mode=full&right=none&file=CartFooter.ets", ""),
    ("03 完整 IDE · 工程与调试", "全局搜索结果", "?mode=full&right=none&file=CartFooter.ets", "document.querySelector('[data-ct-ltool=search]').click()"),
    ("03 完整 IDE · 工程与调试", "Git 变更列表", "?mode=full&right=none&file=CartFooter.ets", "document.querySelectorAll('[data-ct-ltool=git]')[1].click()"),
    ("03 完整 IDE · 工程与调试", "Debug 断点现场", "?mode=full&right=none&file=audio_render.cpp", "document.querySelector('[data-ct-ltool=debug]').click()"),
    ("03 完整 IDE · 工程与调试", "Problems 问题诊断", "?mode=full&right=none&file=CartFooter.ets", "document.querySelector('[data-ct-ltool=problems]').click()"),
    ("03 完整 IDE · 工程与调试", "工程结构与服务", "?mode=full&right=none&file=CartFooter.ets", "document.querySelector('[data-ct-ltool=services]').click()"),
    ("03 完整 IDE · 工程与调试", "Build 输出", "?mode=full&right=none&file=CartFooter.ets&drawer=build", ""),
    ("03 完整 IDE · 工程与调试", "Terminal 终端", "?mode=full&right=none&file=CartFooter.ets&drawer=term", ""),
    ("03 完整 IDE · 工程与调试", "C++ LLDB 调试", "?mode=full&right=none&file=audio_render.cpp&drawer=lldb", ""),
    ("03 完整 IDE · 工程与调试", "轨迹预览", "?mode=full&right=none&file=CartFooter.ets&drawer=trace", ""),
    ("03 完整 IDE · 工程与调试", "SDK 版本锁内联提示", "?mode=full&right=none&modal=inline", ""),
    ("03 完整 IDE · 工程与调试", "Resource Manager 浮层", "?mode=full&right=preview&file=CartFooter.ets&plugin=1", ""),
    ("04 设备预览 · Previewer 与 Device Box", "设备与真机预览", "?right=preview", ""),
    ("04 设备预览 · Previewer 与 Device Box", "直板 Mate 70 Pro", "?right=preview&bp=sm", ""),
    ("04 设备预览 · Previewer 与 Device Box", "三折 Mate XT", "?right=preview&bp=lg", ""),
    ("04 设备预览 · Previewer 与 Device Box", "检查器 · 设置", "?right=preview", "document.querySelector('[data-ct-dbtab=settings]').click()"),
    ("04 设备预览 · Previewer 与 Device Box", "检查器 · 场景", "?right=preview", "document.querySelector('[data-ct-dbtab=scene]').click()"),
    ("04 设备预览 · Previewer 与 Device Box", "检查器 · 诊断", "?right=preview", "document.querySelector('[data-ct-dbtab=diag]').click()"),
    ("04 设备预览 · Previewer 与 Device Box", "参考稿叠层比对", "?right=preview&overlay=1", ""),
    ("05 规范与设置 · 弹窗状态", "Spec 工程规范", "?right=preview&modal=harness&htab=spec", ""),
    ("05 规范与设置 · 弹窗状态", "Harness 门禁", "?right=preview&modal=harness&htab=harness", ""),
    ("05 规范与设置 · 弹窗状态", "规则沉淀", "?right=preview&modal=harness&htab=memory", ""),
    ("05 规范与设置 · 弹窗状态", "设置 · 外观与主题", "?right=preview&modal=settings", ""),
    ("05 规范与设置 · 弹窗状态", "设置 · OS 菜单与布局", "?right=preview&modal=settings", "document.querySelector('[data-s3-tab=menus]').click()"),
    ("05 规范与设置 · 弹窗状态", "设置 · 模型与 BYOK", "?right=preview&modal=settings", "document.querySelector('[data-s3-tab=models]').click()"),
    ("05 规范与设置 · 弹窗状态", "设置 · MCP 与官方文档", "?right=preview&modal=settings", "document.querySelector('[data-s3-tab=mcp]').click()"),
    ("05 规范与设置 · 弹窗状态", "设置 · 快捷键红线表", "?right=preview&modal=settings", "document.querySelector('[data-s3-tab=keymap]').click()"),
    ("05 规范与设置 · 弹窗状态", "导出脱敏诊断包", "?mode=full&right=preview&file=CartFooter.ets&modal=diag", ""),
    ("06 平台与主题 · 对照", "macOS · 深色 · 轻量 Code", "?right=preview", ""),
    ("06 平台与主题 · 对照", "macOS · 浅色 · 轻量 Code", "?theme=light&right=preview", ""),
    ("06 平台与主题 · 对照", "macOS · 深色 · 完整 IDE", "?mode=full&right=preview&file=CartFooter.ets", ""),
    ("06 平台与主题 · 对照", "Windows · 深色 · 完整 IDE", "?os=win&mode=full&right=preview&file=CartFooter.ets", ""),
    ("06 平台与主题 · 对照", "Windows · 浅色 · 轻量 Code", "?os=win&theme=light&right=preview", ""),
]

AUDIT_JS = r"""
(() => {
  const errors = [];
  const tabs = document.querySelectorAll('[data-left-swap], .ct-dock-view-switch').length;
  const models = document.querySelectorAll('.ct-sess-model').length;
  if (tabs) errors.push(`left tabs remain: ${tabs}`);
  if (models) errors.push(`inline model labels remain: ${models}`);
  if (document.getElementById('btn-dock-review')) errors.push('review entry remains');
  if (document.querySelector('.ct-dock-more > summary')) errors.push('more group summary remains');
  if (document.querySelector('[data-prev-mode]')) errors.push('preview mode switch remains');
  if (document.querySelector('.ct-dock-foot')) errors.push('dock footer remains');
  if (document.querySelector('.ct-wt-primary')) errors.push('primary badge remains');
  if (document.getElementById('btn-tb-theme')) errors.push('toolbar theme shortcut remains');
  const searchIcon = document.querySelector('#btn-open-search use');
  if (!searchIcon || searchIcon.getAttribute('href') !== '#hm-ic-ide-search') errors.push('search icon is not repaired');
  if (!new URLSearchParams(location.search).has('modal')) {
    for (const el of document.querySelectorAll('.ct-backdrop')) if (!el.hidden) errors.push(`unexpected modal: ${el.id}`);
  }
  for (const el of document.querySelectorAll('.de-segmented')) {
    if (!el.getClientRects().length) continue;
    const r = el.getBoundingClientRect();
    for (const child of el.children) {
      const q = child.getBoundingClientRect();
      if (q.top < r.top-.6 || q.bottom > r.bottom+.6 || q.left < r.left-.6 || q.right > r.right+.6)
        errors.push(`segment overflow: ${child.textContent.trim()}`);
    }
  }
  for (const el of document.querySelectorAll('button:not([hidden]),select:not([hidden]),input:not([hidden]),textarea:not([hidden])')) {
    if (!el.getClientRects().length || el.closest('[hidden]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.left < -1 || r.right > innerWidth+1 || r.top < -1 || r.bottom > innerHeight+1) {
      let scrollable = false;
      for (let p = el.parentElement; p; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight) { scrollable = true; break; }
      }
      if (!scrollable) errors.push(`viewport clipped control: ${el.id || el.textContent.trim().slice(0,35)}`);
    }
  }
  return {errors, tabs, models};
})()
"""

class CDP:
    def __init__(self, url):
        self.ws = websocket.create_connection(url, timeout=30, suppress_origin=True)
        self.seq = 0
    def call(self, method, params=None):
        self.seq += 1
        seq = self.seq
        self.ws.send(json.dumps({"id":seq,"method":method,"params":params or {}}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == seq:
                if "error" in msg: raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})
    def eval(self, expression):
        result = self.call("Runtime.evaluate", {"expression":expression,"returnByValue":True,"awaitPromise":True})
        if "exceptionDetails" in result: raise RuntimeError(result["exceptionDetails"])
        return result.get("result",{}).get("value")
    def close(self): self.ws.close()

def target():
    with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/list") as response:
        pages = json.load(response)
    for page in pages:
        if page.get("type") == "page" and "standalone.html" in page.get("url", ""):
            return page["webSocketDebuggerUrl"]
    raise RuntimeError("No prototype page found on CDP port 9223")

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.png"): old.unlink()
    cdp = CDP(target())
    cdp.call("Page.enable")
    cdp.call("Runtime.enable")
    cdp.call("Emulation.setDeviceMetricsOverride", {"width":WIDTH,"height":HEIGHT,"deviceScaleFactor":SCALE,"mobile":False,"screenWidth":WIDTH,"screenHeight":HEIGHT})
    manifest, previous_group, group_step = [], None, 0
    try:
        for index, (group, title, query, action) in enumerate(STEPS, 1):
            group_step = 1 if group != previous_group else group_step + 1
            previous_group = group
            cdp.call("Page.navigate", {"url":SOURCE.as_uri()+query})
            deadline = time.time()+12
            while time.time() < deadline:
                try:
                    if cdp.eval("document.readyState==='complete' && !!document.getElementById('ct-root')"): break
                except RuntimeError: pass
                time.sleep(.08)
            else: raise RuntimeError(f"Page did not load: {title}")
            if action: cdp.eval(action)
            time.sleep(.18)
            cdp.eval("document.getElementById('ct-toast').hidden=true")
            audit = cdp.eval(AUDIT_JS)
            filename = f"{index:02d}-{title.replace(' ','-').replace('/','-')}.png"
            image = cdp.call("Page.captureScreenshot", {"format":"png","fromSurface":True,"captureBeyondViewport":False})["data"]
            (OUT/filename).write_bytes(base64.b64decode(image))
            manifest.append({"order":index,"group":group,"groupStep":group_step,"title":title,"file":filename,"width":WIDTH,"height":HEIGHT,"pixelRatio":SCALE,"sourceQuery":query,"action":action or "初始状态","audit":audit})
            print(f"[{index:02d}/{len(STEPS)}] {group} / {title} | issues={len(audit['errors'])}", flush=True)
    finally: cdp.close()
    (ROOT/"manifest.json").write_text(json.dumps({"name":"DevEco 8.0 当代版 · 修复后设计稿","artboardSize":[WIDTH,HEIGHT],"pixelRatio":SCALE,"source":"prototype/standalone.html","steps":manifest},ensure_ascii=False,indent=2),encoding="utf-8")
    issues = [{"step":m["order"],"title":m["title"],"errors":m["audit"]["errors"]} for m in manifest if m["audit"]["errors"]]
    (ROOT/"layout-audit.json").write_text(json.dumps(issues,ensure_ascii=False,indent=2),encoding="utf-8")
    print(f"Exported {len(manifest)} artboards; states with audit findings: {len(issues)}")

if __name__ == "__main__": main()
