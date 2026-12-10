/*! © 2026 王欣迪 (Cindy_wxd) · SPDX-License-Identifier: Apache-2.0 · 使用、修改或再分发须保留本署名与 NOTICE */
/* 硬件图元 2D 图标（v2 高保真器件 SVG，合入自 training-graph/deployment-pattern）
   直接挂入 #hw-cpu / #hw-npu / #hw-dpu / #hw-nic / #hw-sw 供全页 <use> 引用，
   内置独立深色 / 浅色资产（[data-asset-theme="dark" | "light"]）。 */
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
      var symbol = document.createElementNS(NS, 'symbol');
      var height = type === 'sw' ? 12 : 36;
      symbol.id = 'hw-' + type;
      symbol.setAttribute('viewBox', '0 0 48 ' + height);
      symbol.innerHTML = LingquDeviceGlyphsV2.draw(type);
      symbol.querySelectorAll('[data-user-glyph]').forEach(function (asset) {
        asset.setAttribute('x', '0');
        asset.setAttribute('y', '0');
        asset.setAttribute('width', '48');
        asset.setAttribute('height', String(height));
      });
      defs.appendChild(symbol);
    });
  }
  document.body.insertBefore(root, document.body.firstChild);
})();
