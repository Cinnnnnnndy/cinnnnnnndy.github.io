/* 场景 ② 算子图（Structure Viewer）
 * 高密度左→右（L→R）正交算子原理图引擎（对标 Apple Core AI Debugger 原图精度）
 * - 28×28px 精密几何符号块（纯 SVG，无 foreignObject）
 * - 正交圆角导线（水平 + 垂直 + 8px Q 贝塞尔转角）
 * - 选中节点直接关联导线 1.8px 品牌蓝置顶高亮，其余保持静默淡灰
 * - 节点 / 左栏 / 源码行联动仅切换 class 与高亮边，零整图重绘闪烁
 * 视觉 Token 严格消费 DevEco HDesign 2.0 / PTO 语义变量（见 pto-graph-bridge.css）
 */
(function initReceiptOperatorGraph(global) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var NODE_W = 30, NODE_H = 28, CORNER_R = 8;
  var COL_STEP = 76, ROW_STEP = 58;

  var state = {
    mount: null, opts: null, svg: null,
    world: null, wiresBase: null, wiresActive: null, nodesLayer: null,
    nodes: {}, edges: [], groups: [],
    width: 1080, height: 640,
    colorMode: 'semantic',
    traceMode: false,
    selectedId: null,
    logicalId: null,
    causeId: null,
    transform: { zoom: 1, tx: 0, ty: 0 },
    userMoved: false,
    hoverCard: null
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function svgEl(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (attrs[k] != null) el.setAttribute(k, String(attrs[k]));
    });
    return el;
  }
  function fmtBytes(n) {
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }
  function parseBytes(shape, dtype) {
    var m = String(shape || '').match(/^([\d×x?]+)/);
    if (!m) return 409600;
    var dims = m[1].split(/[×x]/).map(function (d) { return d === '?' ? 200 : (+d || 1); });
    return dims.reduce(function (a, b) { return a * b; }, 1) * (dtype === 'int8' ? 1 : dtype === 'fp16' ? 2 : 4);
  }
  function cssVar(name) {
    return getComputedStyle(document.getElementById('ide-root') || document.documentElement).getPropertyValue(name).trim();
  }
  function latencyOf(s, spec, kind) {
    if (!spec.specialized) return null;
    var k = kind || (s && s.kind);
    if (k === 'FusedConvBNAct') return 7.4;
    if (k === 'Matmul') return 5.2;
    if (k === 'Reshape') return 4.6 + (s.i % 3) * 0.4;
    if (k === 'Sdpa') return 6.2 + (s.i % 4) * 0.6;
    if (k === 'Concat') return 2.8 + (s.i % 3) * 0.5;
    if (k === 'Pad') return 1.4 + (s.i % 2) * 0.3;
    return 1.8 + ((s ? s.i : 0) % 5) * 0.5;
  }
  /* PTO Turbo 连续色带采样（热力模式） */
  var TURBO = [
    [48, 18, 59], [65, 68, 135], [70, 117, 237], [53, 162, 252],
    [27, 207, 241], [69, 245, 132], [144, 244, 76], [244, 215, 44],
    [250, 132, 18], [201, 48, 3], [122, 4, 2]
  ];
  function turboColor(t) {
    t = Math.max(0, Math.min(1, t));
    var pos = t * (TURBO.length - 1), i = Math.min(TURBO.length - 2, Math.floor(pos)), f = pos - i;
    var c = TURBO[i].map(function (v, k) { return Math.round(v + (TURBO[i + 1][k] - v) * f); });
    return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
  }

  /* 几何算子符号（SVG 基础图元动态绘制） */
  function drawGlyph(g, kind, fused) {
    var stroke = 'currentColor';
    function p(d) { g.appendChild(svgEl('path', { d: d, fill: 'none', stroke: stroke, 'stroke-width': 1.35, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })); }
    function c(cx, cy, r, fill) { g.appendChild(svgEl('circle', { cx: cx, cy: cy, r: r, fill: fill || 'none', stroke: stroke, 'stroke-width': 1.2 })); }
    function rc(x, y, w, h, rx) { g.appendChild(svgEl('rect', { x: x, y: y, width: w, height: h, rx: rx || 1, fill: 'none', stroke: stroke, 'stroke-width': 1.2 })); }
    switch (kind) {
      case 'Sdpa':
        c(-6, -5, 1.6); c(-6, 5, 1.6); c(5, 0, 2.2);
        p('M -4.4 -4.4 L 2.8 -0.8 M -4.4 4.4 L 2.8 0.8 M 8 0 L 11 0 M 5 -5.5 L 5 -3.2 M 5 3.2 L 5 5.5');
        break;
      case 'Concat':
        p('M -10 -6 H -4 C -1 -6 0 -2 4 -2 H 10 M -10 0 H 10 M -10 6 H -4 C -1 6 0 2 4 2 H 10');
        break;
      case 'Reshape':
        rc(-9, -5, 18, 10, 2); p('M -5 -2 H 5 M 3 -4 L 5.5 -2 L 3 0.5 M 5 2.5 H -5 M -3 0.5 L -5.5 2.5 L -3 5');
        break;
      case 'Add':
        c(0, 0, 7.5); p('M -3.5 0 H 3.5 M 0 -3.5 V 3.5');
        break;
      case 'Mul': case 'Matmul':
        c(0, 0, 7.5); p('M -3 -3 L 3 3 M 3 -3 L -3 3');
        break;
      case 'Pad':
        rc(-6.5, -6.5, 13, 13, 2); p('M 0 -3 V 3 M -3 0 H 3 M -9 -9 L -6.5 -6.5 M 9 9 L 6.5 6.5');
        break;
      case 'FusedConvBNAct':
        rc(-8, -7, 16, 14, 2.5); p('M -8 -2 H 8 M -8 3 H 8 M -3 -7 V -2');
        if (fused) c(4, -4.5, 1.4, 'currentColor');
        break;
      case 'Conv': case 'Conv2d': case 'DigitConv':
        rc(-8, -6, 16, 12, 2); p('M -8 -1.5 H 8 M -8 2.5 H 8');
        break;
      case 'BatchNorm2d':
        rc(-8, -6, 16, 12, 2); p('M -2 -6 V 6 M 3 -3 H 6 M 3 0 H 6 M 3 3 H 6');
        break;
      case 'SiLU': case 'Relu':
        p('M -9 5 C -4 5 -3 -5 2 -5 C 6 -5 7 -2 9 -2');
        break;
      case 'WindowPartition':
        rc(-8, -7, 16, 14, 2); p('M 0 -7 V 7 M -8 0 H 8');
        break;
      case 'RotaryEmb':
        c(0, 0, 7.5); p('M -5 1 C -3 -4 -1 4 1 -1 C 3 -5 4 1 5 0');
        break;
      case 'Const':
        g.appendChild(svgEl('rect', { x: -4, y: -4, width: 8, height: 8, rx: 1.5, fill: 'currentColor' }));
        break;
      default:
        c(0, 0, 6); p('M -3 0 H 3');
    }
  }

  /* 正交圆角折线（水平 + 垂直 + 8px Q 贝塞尔转角） */
  function roundedPath(pts, r) {
    var clean = pts.filter(function (p, i) { return i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 0.5; });
    if (clean.length < 2) return '';
    var d = 'M ' + clean[0].x.toFixed(1) + ' ' + clean[0].y.toFixed(1);
    for (var i = 1; i < clean.length - 1; i++) {
      var a = clean[i - 1], b = clean[i], c = clean[i + 1];
      var len1 = Math.hypot(b.x - a.x, b.y - a.y), len2 = Math.hypot(c.x - b.x, c.y - b.y);
      var rr = Math.min(r, len1 / 2, len2 / 2);
      var p1x = b.x + (a.x - b.x) / len1 * rr, p1y = b.y + (a.y - b.y) / len1 * rr;
      var p2x = b.x + (c.x - b.x) / len2 * rr, p2y = b.y + (c.y - b.y) / len2 * rr;
      d += ' L ' + p1x.toFixed(1) + ' ' + p1y.toFixed(1) + ' Q ' + b.x.toFixed(1) + ' ' + b.y.toFixed(1) + ' ' + p2x.toFixed(1) + ' ' + p2y.toFixed(1);
    }
    d += ' L ' + clean[clean.length - 1].x.toFixed(1) + ' ' + clean[clean.length - 1].y.toFixed(1);
    return d;
  }

  function colX(c) { return 76 + Math.max(0.2, c) * COL_STEP; }

  function buildSchematic() {
    var sps = state.opts.getSyncPoints();
    var spec = state.opts.getGraphSpec();
    var sp = spec.specialized;
    var nodes = {}, edges = [], groups = [];
    function spByHex(hex) { return sps.filter(function (s) { return s.id === hex; })[0] || null; }
    function extraByKind(kind, n) { return sps.filter(function (s) { return !s.featured && s.kind === kind; })[n] || null; }

    function addOp(id, s, kind, col, rowY, opts2) {
      opts2 = opts2 || {};
      var ev = s ? state.opts.evaluate(s) : null;
      var lat = (s || opts2.fused || kind === 'Matmul') ? latencyOf(s, spec, kind) : null;
      var node = Object.assign({
        id: id, sp: s ? s.i : null, kind: kind, x: colX(col), y: rowY,
        label: opts2.label || (s ? s.op : kind),
        sub: opts2.sub || '',
        isCpu: Boolean(sp && kind === 'Reshape'),
        fused: Boolean(opts2.fused),
        logical: opts2.logical || null,
        latencyMs: lat != null ? lat : 1.6,
        level: ev ? ev.level : 'ok',
        text: ev ? ev.text : (lat != null ? lat.toFixed(1) + 'ms' : ''),
        group: opts2.group || 'fpn'
      }, opts2);
      nodes[id] = node;
      return node;
    }
    function addChip(id, label, sub, col, rowY, group, tone, width) {
      var n = { id: id, kind: 'chip', label: label, sub: sub, x: colX(col), y: rowY, group: group || 'fpn', tone: tone || 'tensor', w: width || 112, h: 26 };
      nodes[id] = n;
      return n;
    }
    function wire(src, dst, opts2) {
      opts2 = opts2 || {};
      edges.push(Object.assign({ source: src, target: dst, dashed: false, weight: false }, opts2));
    }

    /* ---- Backbone：多分支注意力 + 残差汇聚 ---- */
    var bbIds = ['bb-win', 'bb-rope'];
    addChip('t-input', 'Input Image', '1×3×640×640', 0, 308, 'backbone', 'input', 96);
    var sdpaHex = ['0x1C2D', '0x1C50', '0x1E63', '0x1E86', '0x1F0C', '0x1F3B', '0x1F7E'];
    var sdpaY = [76, 134, 192, 250, 308, 366, 424];
    sdpaHex.forEach(function (hex, k) {
      var s = spByHex(hex);
      var id = 'op-' + s.i;
      addOp(id, s, 'Sdpa', 1.8, sdpaY[k], { group: 'backbone' });
      bbIds.push(id);
      if (k < 4) {
        var pre = extraByKind(k % 2 ? 'Conv' : 'Add', k);
        addOp('bb-pre-' + k, pre, pre ? pre.kind : 'Conv', 0.9, sdpaY[k], { group: 'backbone', label: pre ? pre.op : 'Conv2d' });
        bbIds.push('bb-pre-' + k);
        wire('bb-pre-' + k, id);
      }
    });
    addOp('bb-win', spByHex('0x1C2D'), 'WindowPartition', 0.95, 468, { group: 'backbone', label: 'WindowPartition' });
    addOp('bb-rope', spByHex('0x1E63'), 'RotaryEmb', 1.85, 478, { group: 'backbone', label: 'RotaryEmb' });
    addChip('bb-state', 'rotary_pos_cache', '1×200×64 fp32', 1.85, 534, 'backbone', 'state', 108);
    wire('t-input', 'bb-pre-1'); wire('t-input', 'bb-pre-3');
    wire('bb-win', 'bb-rope');
    wire('bb-state', 'bb-rope', { dashed: true });
    wire('bb-rope', 'op-' + spByHex('0x1C2D').i, { dashed: true });
    addOp('bb-add-0', extraByKind('Add', 0), 'Add', 2.75, 134, { group: 'backbone', label: 'Add' });
    addOp('bb-add-1', extraByKind('Add', 1), 'Add', 2.75, 250, { group: 'backbone', label: 'Add' });
    addOp('bb-add-2', extraByKind('Add', 2), 'Add', 2.75, 366, { group: 'backbone', label: 'Add' });
    wire('op-' + spByHex('0x1C2D').i, 'bb-add-0'); wire('op-' + spByHex('0x1C50').i, 'bb-add-0');
    wire('op-' + spByHex('0x1E63').i, 'bb-add-1'); wire('op-' + spByHex('0x1E86').i, 'bb-add-1');
    wire('op-' + spByHex('0x1F0C').i, 'bb-add-2'); wire('op-' + spByHex('0x1F3B').i, 'bb-add-2');
    addOp('bb-merge', extraByKind('Add', 3), 'Add', 3.55, 238, { group: 'backbone', label: 'Add' });
    wire('bb-add-0', 'bb-merge'); wire('bb-add-1', 'bb-merge'); wire('bb-add-2', 'bb-merge'); wire('op-' + spByHex('0x1F7E').i, 'bb-merge');
    addChip('t-feats', 'Backbone Features', 'c3 · c4 · c5', 4.4, 238, 'backbone', 'tensor', 96);
    bbIds.push('bb-add-0', 'bb-add-1', 'bb-add-2', 'bb-merge', 't-input', 't-feats', 'bb-state');
    wire('bb-merge', 't-feats');

    /* ---- Neck · FPN：4 条并行支路 → 4 路汇入 Concat [0x204D] ---- */
    var fpnIds = ['t-feats', 'w-conv3'];
    var fpnHex = ['0x2021', '0x202F', '0x203D', '0x204B'];
    var branchY = [134, 196, 258, 320];
    var reshapeNames = ['0x2030', '0x2022', '0x203e', '0x204c'];
    wire('t-feats', 'fpn-c0'); wire('t-feats', 'fpn-c1'); wire('t-feats', 'fpn-c2'); wire('t-feats', 'fpn-c3');
    fpnHex.forEach(function (hex, k) {
      var cat = spByHex(hex);
      var catId = 'op-' + cat.i;
      var yy = branchY[k];
      if (sp) {
        addOp('fpn-c' + k, null, 'FusedConvBNAct', 5.25, yy, { fused: true, group: 'fpn', label: 'FusedConvBNAct · ' + (k + 1), sub: 'Conv+BN+SiLU' });
        addOp('fpn-r' + k, null, 'Reshape', 6.1, yy, { group: 'fpn', label: 'Reshape [0x' + reshapeNames[k].slice(2) + ']', syntheticHex: '0x' + reshapeNames[k].slice(2) });
        addOp(catId, cat, 'Concat', 6.95, yy, { group: 'fpn' });
        wire('fpn-c' + k, 'fpn-r' + k); wire('fpn-r' + k, catId);
        fpnIds.push('fpn-c' + k, 'fpn-r' + k);
      } else {
        addOp('fpn-c' + k, null, 'Conv2d', 5.1, yy, { logical: 'Conv2d', group: 'fpn', label: 'Conv2d · conv' + (k + 1) });
        addOp('fpn-b' + k, null, 'BatchNorm2d', 5.95, yy, { logical: 'BatchNorm2d', group: 'fpn', label: 'BatchNorm2d' });
        addOp('fpn-a' + k, null, 'SiLU', 6.8, yy, { logical: 'SiLU', group: 'fpn', label: 'SiLU' });
        addOp(catId, cat, 'Concat', 7.6, yy, { group: 'fpn' });
        wire('fpn-c' + k, 'fpn-b' + k); wire('fpn-b' + k, 'fpn-a' + k); wire('fpn-a' + k, catId);
        fpnIds.push('fpn-c' + k, 'fpn-b' + k, 'fpn-a' + k);
      }
      fpnIds.push(catId);
      /* 4 路汇入 Concat [0x204D]（节点 op-13） */
      wire(catId, 'op-' + spByHex('0x204D').i, { targetPort: k, tag: '1×200×128' });
    });
    addChip('w-conv3', 'conv3.weight', 'int8 · 144 KB', 5.3, 376, 'fpn', 'weight', 104);
    wire('w-conv3', 'fpn-c2', { dashed: true, weight: true });
    addOp('fpn-const', null, 'Const', 7.0, 376, { group: 'fpn', label: 'Const · axis=1' });
    wire('fpn-const', 'op-' + spByHex('0x204D').i, { targetPort: 4, tag: 'int32' });

    /* 核心 4 路汇聚节点：Concat [0x204D] */
    var coreCat = spByHex('0x204D');
    addOp('op-' + coreCat.i, coreCat, 'Concat', sp ? 7.95 : 8.5, 227, { group: 'fpn', multiIn: 5 });
    fpnIds.push('op-' + coreCat.i, 'fpn-const');

    /* ---- Head：下游 Reshape / Matmul / Pad / 输出 ---- */
    var headIds = ['op-' + coreCat.i, 't-out'];
    var r1 = spByHex('0x205D'), r2 = spByHex('0x2067'), cat90 = spByHex('0x2078');
    var pad28 = spByHex('0x1EEE'), pad29 = spByHex('0x1EEF');
    addOp('op-' + r1.i, r1, 'Reshape', 8.9, 172, { group: 'head' });
    addOp('op-' + r2.i, r2, 'Reshape', 8.9, 282, { group: 'head' });
    addOp('hd-mm', extraByKind('Matmul', 0) || extraByKind('Mul', 0), 'Matmul', 8.9, 376, { group: 'head', label: 'Stitched [0x204e]' });
    wire('op-' + coreCat.i, 'op-' + r1.i); wire('op-' + coreCat.i, 'op-' + r2.i); wire('op-' + coreCat.i, 'hd-mm');
    addOp('op-' + cat90.i, cat90, 'Concat', 9.85, 227, { group: 'head' });
    wire('op-' + r1.i, 'op-' + cat90.i); wire('op-' + r2.i, 'op-' + cat90.i);
    addOp('hd-add', extraByKind('Add', 4), 'Add', 9.85, 376, { group: 'head', label: 'Add' });
    wire('hd-mm', 'hd-add'); wire('op-' + cat90.i, 'hd-add');
    addOp('op-' + pad28.i, pad28, 'Pad', 10.8, 172, { group: 'head' });
    addOp('op-' + pad29.i, pad29, 'Pad', 10.8, 282, { group: 'head' });
    wire('op-' + cat90.i, 'op-' + pad28.i); wire('op-' + cat90.i, 'op-' + pad29.i); wire('hd-add', 'op-' + pad29.i);
    addOp('hd-digit', extraByKind('Conv', 5), 'DigitConv', 11.75, 227, { group: 'head', label: 'Head · Digit / Box' });
    wire('op-' + pad28.i, 'hd-digit'); wire('op-' + pad29.i, 'hd-digit');
    addChip('t-out', 'Receipt Output', '1×200×512 fp32', 12.7, 227, 'head', 'output', 108);
    headIds = headIds.concat(['op-' + r1.i, 'op-' + r2.i, 'hd-mm', 'op-' + cat90.i, 'hd-add', 'op-' + pad28.i, 'op-' + pad29.i, 'hd-digit', 't-out']);
    wire('hd-digit', 't-out');

    /* 展开其余同步点：在 Backbone 与 Head 补充辅助算子列 */
    if (state.showExtra) {
      var extraList = sps.filter(function (s) { return !s.featured; }).slice(0, 16);
      extraList.forEach(function (s, k) {
        var col = k < 8 ? 0.9 : 11.7;
        var yy = 640 + (k % 8) * 48;
        var id = 'op-' + s.i;
        addOp(id, s, s.kind, col, yy, { group: k < 8 ? 'backbone' : 'head' });
        wire(k < 8 ? 'bb-win' : 'hd-digit', id, { dashed: true });
        (k < 8 ? bbIds : headIds).push(id);
      });
    }

    groups.push({ id: 'cl-backbone', label: 'Backbone', members: bbIds });
    groups.push({ id: 'cl-fpn', label: 'Neck · FPN', members: fpnIds });
    groups.push({ id: 'cl-head', label: 'Head', members: headIds });

    var maxX = 0, maxY = 0;
    Object.keys(nodes).forEach(function (id) {
      var n = nodes[id], hw = (n.w || NODE_W) / 2, hh = (n.h || NODE_H) / 2;
      maxX = Math.max(maxX, n.x + hw); maxY = Math.max(maxY, n.y + hh);
    });
    return { nodes: nodes, edges: edges, groups: groups, width: maxX + 56, height: maxY + 56 };
  }

  /* 节点输入端口分配：多输入算子（如 Concat [0x204D]）均匀分布在左侧引脚 */
  function portY(node, edge, isTarget) {
    if (isTarget && node.multiIn) {
      var idx = edge.targetPort || 0, cnt = node.multiIn;
      return node.y + (idx - (cnt - 1) / 2) * 4.6;
    }
    return node.y;
  }

  function render(preserveTransform) {
    var prev = preserveTransform ? state.transform : null;
    hideHover();
    state.mount.innerHTML = '';
    var data = buildSchematic();
    state.nodes = data.nodes; state.edges = data.edges; state.groups = data.groups;
    state.width = data.width; state.height = data.height;

    var svg = svgEl('svg', { class: 'sc-svg', viewBox: '0 0 ' + data.width + ' ' + data.height, role: 'img', 'aria-label': 'ReceiptOCR 正交算子原理图' });
    var world = svgEl('g', { class: 'sc-world' });
    var groupLayer = svgEl('g', { class: 'sc-groups' });
    var wiresBase = svgEl('g', { class: 'sc-wires-base' });
    var wiresActive = svgEl('g', { class: 'sc-wires-active' });
    var nodesLayer = svgEl('g', { class: 'sc-nodes' });
    world.appendChild(groupLayer); world.appendChild(wiresBase); world.appendChild(wiresActive); world.appendChild(nodesLayer);
    svg.appendChild(world);
    state.svg = svg; state.world = world; state.wiresBase = wiresBase; state.wiresActive = wiresActive; state.nodesLayer = nodesLayer;

    /* 模块虚线分组框 */
    data.groups.forEach(function (grp) {
      var xs = grp.members.map(function (id) { return data.nodes[id]; }).filter(Boolean);
      if (!xs.length) return;
      var minX = Math.min.apply(null, xs.map(function (n) { return n.x - (n.w || NODE_W) / 2; }));
      var maxX = Math.max.apply(null, xs.map(function (n) { return n.x + (n.w || NODE_W) / 2; }));
      var minY = Math.min.apply(null, xs.map(function (n) { return n.y - (n.h || NODE_H) / 2; }));
      var maxY = Math.max.apply(null, xs.map(function (n) { return n.y + (n.h || NODE_H) / 2; }));
      var g = svgEl('g', { class: 'sc-group', 'data-group-id': grp.id });
      g.appendChild(svgEl('rect', { x: minX - 26, y: minY - 26, width: maxX - minX + 52, height: maxY - minY + 52, rx: 12 }));
      var label = svgEl('text', { x: minX - 16, y: minY - 12 });
      label.textContent = grp.label;
      g.appendChild(label);
      groupLayer.appendChild(g);
    });

    /* 正交导线：为同排多输入支路分配外侧正交通道，避免穿模 */
    var coreId = 'op-13';
    data.edges.forEach(function (e, idx) {
      var s = data.nodes[e.source], t = data.nodes[e.target];
      if (!s || !t) return;
      var x1 = s.x + (s.w || NODE_W) / 2, x2 = t.x - (t.w || NODE_W) / 2;
      var y1 = portY(s, e, false), y2 = portY(t, e, true);
      var pts;
      if (Math.abs(y1 - y2) < 0.5) {
        pts = [{ x: x1, y: y1 }, { x: x2, y: y2 }];
      } else if (e.target === coreId && e.targetPort != null) {
        /* 4 路汇入 Concat [0x204D]：每条支路使用独立垂直通道，整齐汇聚 */
        var lane = x2 - 16 - (3 - e.targetPort) * 11;
        pts = [{ x: x1, y: y1 }, { x: lane, y: y1 }, { x: lane, y: y2 }, { x: x2, y: y2 }];
      } else if (x2 - x1 < 26) {
        var mx = (x1 + x2) / 2;
        pts = [{ x: x1, y: y1 }, { x: mx, y: y1 }, { x: mx, y: y2 }, { x: x2, y: y2 }];
      } else {
        var midX = x1 + Math.max(22, Math.min(44, (x2 - x1) / 2));
        pts = [{ x: x1, y: y1 }, { x: midX, y: y1 }, { x: midX, y: y2 }, { x: x2, y: y2 }];
      }
      var p = svgEl('path', {
        class: 'sc-wire' + (e.dashed ? ' is-dashed' : '') + (e.weight ? ' is-weight' : ''),
        d: roundedPath(pts, CORNER_R),
        'data-source': e.source, 'data-target': e.target
      });
      e.el = p; e.pts = pts;
      wiresBase.appendChild(p);
    });

    /* 算子符号块与张量芯片 */
    Object.keys(data.nodes).forEach(function (id) {
      var n = data.nodes[id];
      var g = svgEl('g', {
        class: 'sc-node' + (n.kind === 'chip' ? ' is-chip tone-' + n.tone : '') + (n.logical ? ' is-logical' : ''),
        transform: 'translate(' + n.x + ',' + n.y + ')',
        'data-node-id': id, tabindex: '0', role: 'button', 'aria-label': n.label
      });
      if (n.kind === 'chip') {
        var w = n.w, h = n.h;
        g.appendChild(svgEl('rect', { class: 'sc-chip-rect', x: -w / 2, y: -h / 2, width: w, height: h, rx: 6 }));
        var t1 = svgEl('text', { class: 'sc-chip-title', x: 0, y: -1, 'text-anchor': 'middle' }); t1.textContent = n.label;
        var t2 = svgEl('text', { class: 'sc-chip-sub', x: 0, y: 10, 'text-anchor': 'middle' }); t2.textContent = n.sub;
        g.appendChild(t1); g.appendChild(t2);
      } else {
        g.appendChild(svgEl('rect', { class: 'sc-hit', x: -NODE_W / 2, y: -NODE_H / 2, width: NODE_W, height: NODE_H, rx: 5 }));
        var glyph = svgEl('g', { class: 'sc-glyph' });
        drawGlyph(glyph, n.kind, n.fused);
        g.appendChild(glyph);
        if (n.fused) {
          var fl = svgEl('text', { class: 'sc-fused-tag', x: 0, y: -18, 'text-anchor': 'middle' }); fl.textContent = 'FUSED';
          g.appendChild(fl);
        }
        if (n.isCpu) {
          var cpu = svgEl('text', { class: 'sc-cpu-tag', x: NODE_W / 2 + 4, y: -NODE_H / 2 + 4 });
          cpu.textContent = 'CPU';
          g.appendChild(cpu);
        }
        var tag = n.sp != null ? state.opts.getSyncPoints()[n.sp].id : (n.syntheticHex ? '0x' + n.syntheticHex : '');
        if (tag) {
          var lbl = svgEl('text', { class: 'sc-node-tag', x: NODE_W / 2 + 4, y: 3 });
          lbl.textContent = tag.toLowerCase();
          g.appendChild(lbl);
        }
      }
      g.addEventListener('click', function (ev) {
        ev.stopPropagation();
        if (n.kind === 'chip') return;
        if (n.logical && state.opts.onLogicalSelect) state.opts.onLogicalSelect(n.logical, id);
        else if (n.sp != null) state.opts.onSelect(n.sp);
        else if (state.opts.onFusedSelect) state.opts.onFusedSelect(n.label);
      });
      g.addEventListener('dblclick', function (ev) {
        ev.stopPropagation();
        if (n.kind !== 'chip') centerNode(id);
      });
      g.addEventListener('pointerenter', function (ev) { showHover(n, ev); });
      g.addEventListener('pointerleave', hideHover);
      n.el = g;
      nodesLayer.appendChild(g);
    });

    state.mount.appendChild(svg);
    applyVisualState();
    bindPanZoom(svg);
    if (!prev) requestAnimationFrame(fitGraph);
    else { state.transform = prev; applyTransform(); }
  }

  function applyVisualState() {
    if (!state.svg) return;
    var spec = state.opts.getGraphSpec();
    var compare = state.opts.mode() === 'compare';
    var isHeat = state.colorMode !== 'semantic';
    Object.keys(state.nodes).forEach(function (id) {
      var n = state.nodes[id];
      if (!n.el) return;
      n.el.classList.toggle('is-selected', id === state.selectedId);
      n.el.classList.toggle('is-cause', id === state.causeId);
      if (n.kind === 'chip') return;
      var rect = n.el.querySelector('.sc-hit');
      var lv = compare && !spec.mixed ? n.level : 'ok';
      n.el.setAttribute('data-lv', lv);
      if (n.fused && compare && !spec.mixed) n.el.setAttribute('data-lv', 'bad');
      if (isHeat) {
        var t = state.colorMode === 'error'
          ? 0.14 + 0.86 * Math.max(0, Math.min(1, (42 - (n.sp != null ? state.opts.getPsnr(state.opts.getSyncPoints()[n.sp]) : 18)) / 30))
          : 0.14 + 0.86 * Math.min(1, (n.latencyMs || 1) / 8);
        rect.style.fill = turboColor(t);
        n.el.classList.add('is-heat');
      } else {
        rect.style.fill = '';
        n.el.classList.remove('is-heat');
      }
    });
    updateActiveWires();
  }

  /* 选中节点关联导线置顶高亮（1.8px 品牌蓝），其余静默淡灰 */
  function updateActiveWires() {
    if (!state.wiresActive) return;
    state.wiresActive.innerHTML = '';
    var focusId = state.traceMode ? state.causeId : state.selectedId;
    var related = {};
    if (state.traceMode) {
      related['fpn-c2'] = true; related['op-11'] = true; related['op-14'] = true; related['op-13'] = true;
    } else if (focusId) {
      related[focusId] = true;
      state.edges.forEach(function (e) {
        if (e.source === focusId) related[e.target] = true;
        if (e.target === focusId) related[e.source] = true;
      });
    }
    state.edges.forEach(function (e) {
      if (!e.el) return;
      var active = focusId ? (e.source === focusId || e.target === focusId) : false;
      if (state.traceMode) active = (e.source === 'fpn-c2' && e.target === 'op-11') || (e.source === 'op-11' && e.target === 'op-14') || (e.source === 'op-14' && e.target === 'op-13');
      e.el.classList.toggle('is-muted', Boolean(focusId && !active));
      e.el.classList.toggle('is-trace-dim', Boolean(state.traceMode && !active));
      if (active) {
        var clone = e.el.cloneNode(false);
        clone.classList.remove('is-muted', 'is-trace-dim');
        clone.classList.add('is-active');
        state.wiresActive.appendChild(clone);
      }
    });
  }

  function applyTransform() {
    if (!state.world) return;
    var t = state.transform;
    state.world.setAttribute('transform', 'translate(' + t.tx.toFixed(2) + ',' + t.ty.toFixed(2) + ') scale(' + t.zoom.toFixed(4) + ')');
    if (state.opts.onZoom) state.opts.onZoom(Math.round(t.zoom * 100));
  }

  function fitGraph() {
    if (!state.svg) return;
    var r = state.mount.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var z = Math.min(1.15, Math.max(0.42, Math.min((r.width - 32) / state.width, (r.height - 40) / state.height)));
    state.transform = {
      zoom: z,
      tx: Math.round((r.width - state.width * z) / 2),
      ty: Math.max(10, Math.round((r.height - 28 - state.height * z) / 2))
    };
    state.userMoved = false;
    applyTransform();
  }

  function zoomAt(cx, cy, factor) {
    var t = state.transform;
    var z1 = Math.max(0.3, Math.min(2.6, t.zoom * factor));
    state.transform = {
      zoom: z1,
      tx: cx - (cx - t.tx) * (z1 / t.zoom),
      ty: cy - (cy - t.ty) * (z1 / t.zoom)
    };
    state.userMoved = true;
    applyTransform();
  }

  function bindPanZoom(svg) {
    if (svg.dataset.bound === '1') return;
    svg.dataset.bound = '1';
    var drag = null;
    svg.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.sc-node')) return;
      drag = { x: e.clientX, y: e.clientY, tx: state.transform.tx, ty: state.transform.ty };
      svg.classList.add('is-panning');
      try { svg.setPointerCapture(e.pointerId); } catch (err) {}
    });
    svg.addEventListener('pointermove', function (e) {
      if (!drag) return;
      state.transform.tx = drag.tx + (e.clientX - drag.x);
      state.transform.ty = drag.ty + (e.clientY - drag.y);
      state.userMoved = true;
      applyTransform();
    });
    function end() { drag = null; svg.classList.remove('is-panning'); }
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('dblclick', function (e) { if (!e.target.closest('.sc-node')) fitGraph(); });
    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      var rect = svg.getBoundingClientRect();
      zoomAt(e.clientX - rect.left, e.clientY - rect.top, e.deltaY < 0 ? 1.1 : 1 / 1.1);
    }, { passive: false });
  }

  function showHover(n, ev) {
    if (n.kind === 'chip' || !state.mount) return;
    hideHover();
    var card = document.createElement('div');
    card.className = 'pto-model-graphviz-hover md-opgraph-hover';
    var s = n.sp != null ? state.opts.getSyncPoints()[n.sp] : null;
    var shape = s ? s.io.out.shape : '1×200×128 float32';
    card.innerHTML = '<div class="md-hover-head"><small>' + esc(n.syntheticHex || (s ? s.id : n.id)) + '</small><strong>' + esc(n.label) + '</strong></div>' +
      '<div class="md-hover-chips"><span>' + esc(n.kind) + '</span>' + (n.isCpu ? '<span>CPU 回落</span>' : '<span>NPU</span>') + '</div>' +
      '<p>形状 <code>' + esc(shape) + '</code> · ' + fmtBytes(parseBytes(shape, 'float32')) + '</p>' +
      '<p>' + (n.text ? '读数 <b>' + esc(n.text) + '</b> · ' : '') + '耗时 ' + (n.latencyMs || 1.6).toFixed(1) + ' ms</p>' +
      (s ? '<p class="md-hover-src">receipt_ocr.py:' + s.line + '</p>' : '<p class="md-hover-src">特化融合算子 · 点击查看详情</p>');
    state.mount.appendChild(card);
    state.hoverCard = card;
    var r = state.mount.getBoundingClientRect();
    var x = (ev.clientX || r.left + r.width / 2) - r.left + 16;
    var y = (ev.clientY || r.top + r.height / 2) - r.top + 14;
    card.style.left = Math.min(x, r.width - 250) + 'px';
    card.style.top = Math.min(y, r.height - 150) + 'px';
  }
  function hideHover() {
    if (state.hoverCard) { state.hoverCard.remove(); state.hoverCard = null; }
  }

  function bindToolbar() {
    if (!state.opts.toolbar) return;
    state.opts.toolbar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-gact]');
      if (state.opts.isActive && !state.opts.isActive()) return;
      if (!b) return;
      var act = b.getAttribute('data-gact');
      if (act === 'in') zoomAt(state.mount.clientWidth / 2, state.mount.clientHeight / 2, 1.18);
      else if (act === 'out') zoomAt(state.mount.clientWidth / 2, state.mount.clientHeight / 2, 1 / 1.18);
      else if (act === 'fit') fitGraph();
      else if (act === 'all') {
        state.showExtra = !state.showExtra;
        if (state.opts.onExtraChange) state.opts.onExtraChange(state.showExtra);
        render(true);
      } else if (act === 'trace') {
        state.traceMode = !state.traceMode;
        state.opts.toolbar.querySelectorAll('[data-gact="trace"]').forEach(function (x) { x.setAttribute('aria-pressed', String(state.traceMode)); });
        if (state.traceMode) {
          state.causeId = 'fpn-c2';
          if (state.opts.onSelect) state.opts.onSelect(11);
          if (state.opts.onTrace) state.opts.onTrace(true);
          centerNode('fpn-c2');
        } else {
          state.causeId = null;
          if (state.opts.onTrace) state.opts.onTrace(false);
        }
        applyVisualState();
      }
    });
  }

  function centerNode(id) {
    var n = state.nodes[id];
    if (!n) return;
    var r = state.mount.getBoundingClientRect();
    var z = Math.max(state.transform.zoom, 0.9);
    state.transform = { zoom: z, tx: r.width / 2 - n.x * z, ty: r.height / 2 - n.y * z };
    state.userMoved = true;
    applyTransform();
  }

  global.ReceiptSchematicGraph = {
    init: function (opts) {
      state.opts = opts;
      state.mount = typeof opts.mount === 'string' ? document.querySelector(opts.mount) : opts.mount;
      state.showExtra = false;
      bindToolbar();
      if (typeof ResizeObserver !== 'undefined') {
        var timer = null;
        new ResizeObserver(function () {
          if (!state.svg || !state.mount.clientWidth) return;
          clearTimeout(timer);
          timer = setTimeout(function () { if (!state.userMoved) fitGraph(); }, 80);
        }).observe(state.mount);
      }
    },
    rebuild: function () { render(true); },
    onShow: function () { if (!state.svg) render(false); else if (!state.userMoved) fitGraph(); },
    select: function (spIndex) {
      state.traceMode = false; state.logicalId = null;
      var id = 'op-' + spIndex;
      if (!state.nodes[id]) return;
      state.selectedId = id;
      applyVisualState();
    },
    selectNodeById: function (nodeId, center) {
      if (!state.nodes[nodeId]) return;
      state.selectedId = nodeId; state.logicalId = null; state.traceMode = false;
      applyVisualState();
      if (center) centerNode(nodeId);
    },
    selectModule: function (modId) {
      var grp = state.groups.filter(function (g) { return g.id === 'cl-' + modId.replace(/^mod-/, ''); })[0];
      if (!grp) return;
      state.selectedId = grp.members.filter(function (id) { return state.nodes[id] && state.nodes[id].sp != null; })[0] || grp.members[0];
      applyVisualState();
    },
    selectFused: function () {
      state.selectedId = 'fpn-c2'; state.logicalId = null;
      applyVisualState();
    },
    selectLogical: function (kind, nodeId) {
      state.selectedId = nodeId || ('fpn-c0');
      state.logicalId = kind;
      applyVisualState();
    },
    setColorMode: function (mode) { state.colorMode = mode; applyVisualState(); },
    setCause: function (nodeId) {
      state.causeId = nodeId === 'fpn-conv3' ? 'fpn-c2' : nodeId;
      applyVisualState();
      if (state.causeId) centerNode(state.causeId);
    },
    clearCause: function () { state.causeId = null; state.traceMode = false; applyVisualState(); },
    fit: function () { fitGraph(); },
    refreshTheme: function () { applyVisualState(); },
    clear: function () {
      state.svg = null; state.nodes = {}; state.edges = []; state.groups = [];
      state.userMoved = false;
      if (state.mount) state.mount.innerHTML = '';
    }
  };
})(window);
