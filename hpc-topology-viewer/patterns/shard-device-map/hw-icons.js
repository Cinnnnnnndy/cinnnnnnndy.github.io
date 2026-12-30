/*! © 2026 王欣迪 (Cindy_wxd) · SPDX-License-Identifier: Apache-2.0 · 使用、修改或再分发须保留本署名与 NOTICE */
/* 硬件图元 2D 图标（v2 高保真器件 SVG，合入自 training-graph/deployment-pattern）
   直接挂入 #hw-cpu / #hw-npu / #hw-dpu / #hw-nic / #hw-sw 供全页 <use> 引用，
   内置独立深色 / 浅色资产（[data-asset-theme="dark" | "light"]）。
   ── 10.43 视觉恢复 + 万卡性能兼得 ─────────────────────────────────────────────
   10.39 曾把 #hw-*-lite 换成旧版 originals 几何，导致集群视图节点样式退回旧图标。
   高保真 v2 图元在 4096 卡画布上卡顿的唯一原因是每个图元内嵌 1–5 个 <filter><feGaussianBlur>
   高斯模糊滤镜；去掉滤镜后纯向量几何与渐变开销极低。因此：
     · #hw-*（完整高保真，含投影滤镜）：给板视图（~26 个器件）用；
     · #hw-*-lite（同款 v2 深色图元、剥离 <filter> / filter 属性、独立 ID 前缀）：给集群画布
       #physStage 的所有 <use> 引用——与板视图及 approved v2 图元外观完全一致，且零高斯模糊开销。 */
(function () {
  var NS = 'http://www.w3.org/2000/svg';
  var root = document.createElementNS(NS, 'svg');
  root.setAttribute('width', '0');
  root.setAttribute('height', '0');
  root.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  root.setAttribute('aria-hidden', 'true');
  var defs = document.createElementNS(NS, 'defs');
  root.appendChild(defs);
  if (typeof LingquDeviceGlyphsV2 !== 'undefined') {
    ['cpu', 'npu', 'dpu', 'nic', 'sw'].forEach(function (type) {
      var height = type === 'sw' ? 12 : 36;
      /* 高保真符号（板视图用）：只挂暗色分支——本页是深色单主题，浅色那棵子树挂着
         永远不会被命中，白占一份解析与内存 */
      var symbol = document.createElementNS(NS, 'symbol');
      symbol.id = 'hw-' + type;
      symbol.setAttribute('viewBox', '0 0 48 ' + height);
      symbol.innerHTML = LingquDeviceGlyphsV2.draw(type);
      symbol.querySelectorAll('[data-user-glyph]').forEach(function (asset) {
        asset.setAttribute('x', '0');
        asset.setAttribute('y', '0');
        asset.setAttribute('width', '48');
        asset.setAttribute('height', String(height));
      });
      var light = symbol.querySelector('[data-asset-theme="light"]');
      if (light) light.remove();
      defs.appendChild(symbol);
      /* 轻量高保真符号（集群画布用）：同款 v2 深色几何与渐变，仅剥离 <filter> 高斯模糊并隔离 ID，
         保留 100% 一致的 v2 芯片/开关外观（3+3 HBM NPU、4 螺丝 CPU、DPU/NIC、2×10 口 SW），
         同时避免 4096 卡缩放时的滤镜重栅格化开销。 */
      var lite = document.createElementNS(NS, 'symbol');
      lite.id = 'hw-' + type + '-lite';
      lite.setAttribute('viewBox', '0 0 48 ' + height);
      var liteHtml = symbol.innerHTML
        .replace(/<filter[\s\S]*?<\/filter>/g, '')
        .replace(/\s+filter="url\([^"]*\)"/g, '')
        .replace(/provided-/g, 'provided-lite-');
      lite.innerHTML = liteHtml;
      defs.appendChild(lite);
    });
  }
  document.body.insertBefore(root, document.body.firstChild);
})();
