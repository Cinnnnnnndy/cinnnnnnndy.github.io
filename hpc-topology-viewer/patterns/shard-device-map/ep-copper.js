/* EP / 选中通信链路铜迹线材质 + 居中端接焊盘（合入自 training-graph/deployment-pattern/ep-copper.js）
   仅做视觉叠加层（pointer-events: none），保留原线中心线、元数据与悬停热区。 */
function applyEPCopper(root, selector) {
  if (!root) return;
  var NS = 'http://www.w3.org/2000/svg';
  root.querySelectorAll('[data-ep-copper-overlay],[data-ep-copper-defs]').forEach(function (n) { n.remove(); });
  root.querySelectorAll('.ep-copper-path').forEach(function (n) {
    n.classList.remove('ep-copper-path');
    n.style.removeProperty('stroke-opacity');
    n.style.removeProperty('marker-start');
    n.style.removeProperty('marker-end');
  });
  if (!selector) return;
  var paths = Array.prototype.slice.call(root.querySelectorAll(selector));
  if (!paths.length) return;
  var svg = root.tagName && root.tagName.toLowerCase() === 'svg' ? root : root.querySelector('svg');
  if (!svg) return;
  var uid = (svg.closest('[id]') ? svg.closest('[id]').id : 'sdm') + '-ep';
  /* 两段式：先把要量的东西（getBBox / getComputedStyle）全量完，再动 DOM。
     原来一边量一边插 <defs> / overlay——每插一次就把布局打脏，下一颗的 getBBox 又要重排整张 svg
     （4096 格那层量一次约 8 ms，17 根线就是 130 ms 以上）。读写分开后整套只重排一次。 */
  var items = [];
  paths.forEach(function (source, index) {
    var b;
    try { b = source.getBBox(); } catch (e) { return; }
    var cs = getComputedStyle(source);
    items.push({
      source: source, index: index, b: b,
      markers: ['start', 'end'].filter(function (end) { return cs.getPropertyValue('marker-' + end) !== 'none'; })
    });
  });
  var defs = document.createElementNS(NS, 'defs');
  defs.setAttribute('data-ep-copper-defs', '');
  svg.insertBefore(defs, svg.firstChild);
  defs.innerHTML = '<marker id="' + uid + '-port" viewBox="-3 -3 6 6" markerWidth="6" markerHeight="6" markerUnits="userSpaceOnUse" orient="auto-start-reverse" refX="0" refY="0"><circle r="1.2" fill="#B87952"/></marker>';
  items.forEach(function (it) {
    var source = it.source, index = it.index, b = it.b;
    var id = uid + '-g-' + index;
    var g = document.createElementNS(NS, 'linearGradient');
    g.id = id;
    g.setAttribute('gradientUnits', 'userSpaceOnUse');
    g.setAttribute('x1', '0');
    g.setAttribute('x2', '0');
    g.setAttribute('y1', String(b.y - 3));
    g.setAttribute('y2', String(b.y + Math.max(1, b.height) + 3));
    g.innerHTML = '<stop offset="0" stop-color="#C58B65"/><stop offset=".18" stop-color="#B97B54"/><stop offset=".48" stop-color="#C98F69"/><stop offset=".72" stop-color="#AF704A"/><stop offset="1" stop-color="#9F623F"/>';
    defs.appendChild(g);

    var markers = it.markers;
    var overlay = document.createElementNS(NS, 'g');
    overlay.setAttribute('data-ep-copper-overlay', '');
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.pointerEvents = 'none';
    source.classList.add('ep-copper-path');

    var isFanLine = source.matches('.b-fan') && source.tagName.toLowerCase() === 'line';
    var isRel = !!source.closest('.rel');

    function trimPath(d, inset) {
      if (!d) return d;
      if (source.matches('.b-mesh')) {
        return d
          .replace(/^(M[-\d.]+,)([-\d.]+)/, function (_, m, y) { return m + (+y - inset); })
          .replace(/([LV])([-\d.]+)$/, function (_, cmd, y) { return cmd + (+y - inset); })
          .replace(/(L[-\d.]+,)([-\d.]+)$/, function (_, m, y) { return m + (+y - inset); });
      }
      if (source.matches('.b-fan')) {
        return d
          .replace(/^(M[-\d.]+,)([-\d.]+)/, function (_, m, y) { return m + (+y + inset); })
          .replace(/(L[-\d.]+,)([-\d.]+)$/, function (_, m, y) { return m + (+y - inset); });
      }
      return d;
    }

    /* 10.43：线宽同时约束「缩放放大时不膨大成管子」与「缩小时（板视图默认 --zk2≈0.66）不反向变粗
       超过车道间距（BP=2.2 / BQ=0.5）导致多根铜线糊成橙色色块」——用 min(本地上限, 屏幕px / --zk2)。 */
    function make(width, maxLocal, stroke, opacity) {
      var n = document.createElementNS(NS, isFanLine ? 'path' : source.tagName);
      ['d', 'x1', 'y1', 'x2', 'y2'].forEach(function (name) {
        if (source.hasAttribute(name)) n.setAttribute(name, source.getAttribute(name));
      });
      if (isFanLine) {
        var x1 = +source.getAttribute('x1'), y1 = +source.getAttribute('y1');
        var x2 = +source.getAttribute('x2'), y2 = +source.getAttribute('y2');
        n.setAttribute('d', 'M' + x1 + ',' + (y1 + 1.6) + ' L' + x2 + ',' + (y2 - 7) + ' V' + (y2 - 1.6));
      } else if (source.hasAttribute('d') && !isRel) {
        n.setAttribute('d', trimPath(source.getAttribute('d'), 1.6));
      }
      n.style.setProperty('fill', 'none');
      n.style.setProperty('stroke', stroke, 'important');
      n.style.setProperty('stroke-width', 'min(' + maxLocal + 'px, calc(' + width + 'px / var(--zk2, 1)))', 'important');
      n.style.setProperty('stroke-opacity', String(opacity), 'important');
      n.style.setProperty('vector-effect', 'none', 'important');
      n.style.setProperty('stroke-linecap', 'butt');
      n.style.setProperty('stroke-linejoin', 'round');
      n.style.setProperty('marker-start', 'none', 'important');
      n.style.setProperty('marker-end', 'none', 'important');
      return n;
    }

    if (isRel) {
      overlay.appendChild(make(1.35, 0.42, '#A96C47', 1));
      overlay.appendChild(make(0.98, 0.30, 'url(#' + id + ')', 1));
      overlay.appendChild(make(0.22, 0.08, '#D8A381', 0.28));
    } else {
      overlay.appendChild(make(1.45, 1.35, '#A96C47', 1));
      overlay.appendChild(make(1.05, 0.98, 'url(#' + id + ')', 1));
      overlay.appendChild(make(0.22, 0.20, '#D8A381', 0.28));
    }

    if (!isRel) {
      var ports = make(1.45, 1.35, 'none', 0);
      markers.forEach(function (end) {
        ports.style.setProperty('marker-' + end, 'url(#' + uid + '-port)', 'important');
      });
      overlay.appendChild(ports);
    }

    source.style.setProperty('stroke-opacity', '0', 'important');
    source.style.setProperty('marker-start', 'none', 'important');
    source.style.setProperty('marker-end', 'none', 'important');
    source.parentNode.insertBefore(overlay, source.nextSibling);
  });
}
