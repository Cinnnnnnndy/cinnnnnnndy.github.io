/*! © 2026 王欣迪 (Cindy_wxd) · SPDX-License-Identifier: Apache-2.0 · 使用、修改或再分发须保留本署名与 NOTICE */
/* 硬件图元 2D 图标（v2 高保真器件 SVG，合入自 training-graph/deployment-pattern）
   直接挂入 #hw-cpu / #hw-npu / #hw-dpu / #hw-nic / #hw-sw 供全页 <use> 引用，
   内置独立深色 / 浅色资产（[data-asset-theme="dark" | "light"]）。
   ── 10.39 性能（任务书 P0-1：4096 卡画布的 SVG 高斯模糊滤镜开销）──────────────
   集群 4096 卡画布有 3,968–8,064 个 <use href="#hw-*">，而高保真图元每个内嵌 1–5 个
   <filter><feGaussianBlur> + <mask> + 深/浅双主题 <svg> 子树——每次重栅格化都按
   图元×滤镜 逐项执行。本页是深色单主题，所以：
     · #hw-*（高保真）只挂暗色分支（去掉浅色那一份 shadow 树），只给板视图（~26 个器件）用；
     · 新增 #hw-*-lite：零 <filter>、零 <mask>、零渐变的极简几何（hw-glyphs-v2.js 的
       originals 数据集），给集群画布 #physStage 的所有 <use> 引用。
   轻量图元与高保真图元同骨架（160×160 画框、居中 meet），尺寸档位逐像素一致，
   换引用不改任何画布坐标。 */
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
      /* 轻量符号（集群画布用）：originals 原始几何——纯 rect/circle，没有滤镜、mask、渐变。
         同一个 160×160 画框（draw(type,{original:true}) 自带的 translate/scale 包装），
         与上面高保真符号的 meet 居中结果一致，画布换引用不用改坐标 */
      var lite = document.createElementNS(NS, 'symbol');
      lite.id = 'hw-' + type + '-lite';
      lite.setAttribute('viewBox', '0 0 48 ' + height);
      lite.innerHTML = '<svg data-user-glyph="' + type + '" xmlns="' + NS + '" x="0" y="0" width="48" height="' + height
        + '" viewBox="0 0 160 160" fill="none" preserveAspectRatio="xMidYMid meet">'
        + LingquDeviceGlyphsV2.draw(type, { original: true }) + '</svg>';
      defs.appendChild(lite);
    });
  }
  document.body.insertBefore(root, document.body.firstChild);
})();
