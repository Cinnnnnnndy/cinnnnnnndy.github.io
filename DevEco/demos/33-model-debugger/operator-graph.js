/* 场景 ② 算子图（Structure Viewer）
 * 渲染与交互契约：pto-design-system patterns/model-graphviz（renderController + Layer Pager + 语义色板/热力图）
 *                + patterns/model-graphviz/capsule.js（Pass-IR 紧凑胶囊算子）
 *                + patterns/pass-ir-graph-node（fx 图标槽与胶囊几何）
 * 布局：中轴主干（自上而下）+ 左侧 Parameter/Weight 通道 + 右侧 State/Cache 通道。
 */
(function initReceiptOperatorGraph(global) {
  'use strict';

  var CX = 480, LX = 130, RX = 830, STAGE_W = 960;
  var OP_W = 236, OP_H = 46;
  var TENSOR_W = 196, TENSOR_H = 38;
  var RANK_STEP = 82;
  var CLUSTER_TOP = 44;
  var CLUSTER_BOTTOM = 24;
  var BAND_GAP = 36;

  var SEMANTIC = {
    Conv: 'sem:linear', Conv2d: 'sem:linear', FusedConvBNAct: 'sem:linear', Add: 'sem:act',
    Sdpa: 'sem:attention', Concat: 'sem:gate', Reshape: 'sem:norm', Pad: 'sem:norm',
    BatchNorm2d: 'sem:norm', SiLU: 'sem:act', WindowPartition: 'sem:embedding', RotaryEmb: 'sem:rope',
    DigitConv: 'sem:head', BoxConv: 'sem:head', Mul: 'sem:act', Relu: 'sem:act'
  };

  var ATTRS = {
    Sdpa: 'heads=16, head_dim=64, causal=false, window=8×8',
    Pad: 'pad=[(0,0),(0,0),(1,0),(0,0)], mode=constant, value=0',
    Concat: 'axis=1, num_inputs=4, quant=int8 per-channel',
    Reshape: 'target_shape=[1,200,8,64], allowzero=false',
    Conv: 'kernel=3×3, stride=1, padding=1, quant=int8 per-channel',
    Conv2d: 'kernel=3×3, stride=1, padding=1, bias=false',
    FusedConvBNAct: 'kernel=3×3, stride=1, fused=Conv+BN+SiLU, quant=int8',
    BatchNorm2d: 'eps=1e-5, momentum=0.1, fused_into_conv=false',
    SiLU: 'inplace=false, approximate=none',
    WindowPartition: 'window_size=8, shift_size=0',
    RotaryEmb: 'dim=64, theta=10000, max_seq_len=2048',
    DigitConv: 'kernel=1×1, out_channels=10, quant=int8',
    BoxConv: 'kernel=1×1, out_channels=4, quant=int8'
  };

  var state = {
    mount: null,
    opts: null,
    collapsed: { 'cl-backbone': true, 'cl-fpn': false, 'cl-head': true, 'cl-extra': true },
    backboneStage: 1,
    showExtra: false,
    colorMode: 'semantic',
    traceMode: false,
    controller: null,
    svg: null,
    graph: null,
    fittedOnce: false,
    causeNodeId: null,
    userMoved: false
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtBytes(n) {
    if (n >= 1048576) return (n / 1048576).toFixed(1) + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }
  function parseShape(shape) {
    var m = String(shape || '').match(/^([\d×?x]+)\s+(\w+)/);
    if (!m) return { dims: [1], dtype: 'float32', bytes: 4 };
    var dims = m[1].split(/[×x]/).map(function (d) { return d === '?' ? 200 : (+d || 1); });
    var bytes = dims.reduce(function (a, b) { return a * b; }, 1) * (m[2] === 'float16' || m[2] === 'fp16' ? 2 : m[2] === 'int8' ? 1 : 4);
    return { dims: dims, dtype: m[2], bytes: bytes };
  }
  function shortShape(shape) {
    return String(shape || '').replace(' float32', ' fp32').replace(' float16', ' fp16');
  }

  /* 算子延迟（ms，示意）：Reshape 在 NPU 不支持时回落 CPU，耗时明显抬升 */
  function latencyOf(s, spec) {
    if (!spec.specialized) return null;
    if (s.kind === 'Reshape') return 4.6 + (s.i % 3) * 0.4;
    if (s.kind === 'Sdpa') return 6.2 + (s.i % 4) * 0.6;
    if (s.kind === 'Concat') return 2.8 + (s.i % 3) * 0.5;
    if (s.kind === 'Pad') return 1.4 + (s.i % 2) * 0.3;
    return 1.8 + (s.i % 5) * 0.5;
  }

  function buildGraph() {
    var sps = state.opts.getSyncPoints();
    var spec = state.opts.getGraphSpec();
    var sp = spec.specialized;
    var nodes = [], edges = [], clusters = [], nodeById = {};
    var stage = state.backboneStage;
    var stageSps = sps.filter(function (s) { return s.path.indexOf('Backbone 1') >= 0 && s.path[2] === 'Stage ' + stage; });
    var fpnSps = sps.filter(function (s) { return s.path.indexOf('FPN 1') >= 0 && !s.featured; });
    var headSps = sps.filter(function (s) { return s.path.indexOf('Head 1') >= 0 && !s.featured; });

    function add(node) {
      nodeById[node.id] = node;
      nodes.push(node);
      return node;
    }
    function addTensor(id, label, typeLabel, colorKey, x, y, extra) {
      return add(Object.assign({
        id: id, label: label, typeLabel: typeLabel, kind: 'tensor',
        width: TENSOR_W, height: TENSOR_H, x: x, y: y, colorKey: colorKey || 'io:activation'
      }, extra || {}));
    }
    function addOp(id, s, label, kind, x, y, parent, extra) {
      var evalRes = s ? state.opts.evaluate(s) : null;
      var lat = s ? latencyOf(s, spec) : null;
      var typeLabel = '';
      if (!sp) typeLabel = 'PyTorch';
      else if (s && s.kind === 'Reshape') typeLabel = 'CPU回落';
      else if (kind === 'Reshape') typeLabel = 'CPU回落';
      else if (lat != null) typeLabel = lat.toFixed(1) + 'ms';
      else typeLabel = 'NPU';
      if (state.colorMode === 'semantic' && s && state.opts.mode() === 'compare') {
        typeLabel = evalRes.text;
      }
      var node = add(Object.assign({
        id: id, sp: s ? s.i : null, label: label, typeLabel: typeLabel,
        kind: 'op', opKind: kind, width: OP_W, height: OP_H, x: x, y: y, parent: parent || null,
        colorKey: SEMANTIC[kind] || 'sem:linear',
        latencyMs: lat != null ? lat : (s ? 2.5 + (s.i % 4) : 1.8),
        errScore: s ? Math.pow(10, -s.psnr / 10) : 0.01
      }, extra || {}));
      if (s && state.opts.mode() === 'compare' && !spec.mixed && state.colorMode !== 'semantic') {
        var lv = evalRes.level;
        if (lv === 'bad') node.reportPriority = 'P0';
        else if (lv === 'mid') node.reportPriority = 'P1';
      }
      if (state.causeNodeId === id) node.reportPriority = 'P0';
      return node;
    }
    function addWeight(id, label, dtype, targetId, y, side, width) {
      var isLeft = side !== 'right';
      var w = width || 168;
      var n = addTensor(id, label, dtype, 'io:parameter', isLeft ? LX : RX, y, {
        stateType: 'parameter', isWeight: true, width: w, height: 36
      });
      edges.push({
        source: id, target: targetId, sourceAnchor: isLeft ? 'right' : 'left', targetAnchor: isLeft ? 'left' : 'right',
        edgeType: 'weight', hover: { title: label, lines: ['角色：模型权重 Parameter', '精度：' + dtype, '来源：receipt_ocr_int8.ms'] }
      });
      return n;
    }
    function addState(id, label, dtype, targetId, y, width) {
      var n = addTensor(id, label, dtype, 'io:state', RX, y, {
        stateType: 'state', width: width || 168, height: 36
      });
      edges.push({
        source: id, target: targetId, sourceAnchor: 'left', targetAnchor: 'right',
        dashed: true,
        hover: { title: label, lines: ['角色：运行状态 / 只读缓存', 'dtype：' + dtype] }
      });
      return n;
    }
    function edge(a, b, opts) {
      opts = opts || {};
      edges.push(Object.assign({ source: a, target: b }, opts));
    }
    function cluster(id, moduleId, label, x, y, w, h, extra) {
      var c = Object.assign({
        id: id, moduleId: moduleId, label: label, x: x, y: y, width: w, height: h, collapsible: true
      }, extra || {});
      clusters.push(c);
      return c;
    }

    /* 0. 输入张量 */
    addTensor('t-input', 'Input Image', '1×3×640×640 fp16', 'io:input', CX, 48, { width: 224 });
    var yNext = 48 + 18 + BAND_GAP;

    /* 1. Backbone 1（原生纵向 Rank + PTO Layer Pager） */
    var yBb = yNext;
    if (state.collapsed['cl-backbone']) {
      addOp('mod-backbone', null, 'Backbone 1', 'Conv', CX, yBb + 23, null, {
        kind: 'module', collapsed: true, width: 260, typeLabel: '4 stages'
      });
      yNext = yBb + 46 + BAND_GAP;
    } else {
      var bbTop = yBb;
      var pagerPad = 104;
      var winY = bbTop + pagerPad + 23;
      var ropeY = winY + RANK_STEP;
      var sdpaY = ropeY + RANK_STEP;
      var addY = sdpaY + RANK_STEP;

      var winSp = stageSps.filter(function (s) { return s.kind === 'Conv' || s.kind === 'Mul'; })[0] || stageSps[0];
      var ropeSp = stageSps.filter(function (s) { return s.kind === 'Add' || s.kind === 'Relu'; })[0] || stageSps[1] || stageSps[0];
      var feats = stageSps.filter(function (s) { return s.featured; });
      var addSp = stageSps.filter(function (s) { return s.kind === 'Add'; })[1] || stageSps[stageSps.length - 1];

      addOp('bb-win', winSp, 'WindowPartition', 'WindowPartition', CX, winY, 'cl-backbone');
      addWeight('w-patch', 'patch_embed.weight', 'int8', 'bb-win', winY);
      addOp('bb-rope', ropeSp, 'RotaryEmb', 'RotaryEmb', CX, ropeY, 'cl-backbone');
      addState('st-rope', 'rotary_pos_cache', '1×200×64 fp32', 'bb-rope', ropeY);

      var leftSdpa = feats[0] || stageSps[0];
      var rightSdpa = feats[1] || stageSps[1] || leftSdpa;
      addOp('bb-sdpa-l', leftSdpa, leftSdpa.kind + ' ' + leftSdpa.id, 'Sdpa', CX - 132, sdpaY, 'cl-backbone', { width: 220 });
      addWeight('w-qkv', 'attn.qkv.weight', 'fp16', 'bb-sdpa-l', sdpaY, 'left', 152);
      if (rightSdpa.i !== leftSdpa.i) {
        addOp('bb-sdpa-r', rightSdpa, rightSdpa.kind + ' ' + rightSdpa.id, 'Sdpa', CX + 132, sdpaY, 'cl-backbone', { width: 220 });
        addWeight('w-proj', 'attn.proj.weight', 'fp16', 'bb-sdpa-r', sdpaY, 'right', 152);
      }
      addOp('bb-add', addSp, 'Add · residual', 'Add', CX, addY, 'cl-backbone');

      edge('t-input', 'bb-win', { tag: '1×3×640×640', tensor: { name: 'input_image', shape: '1×3×640×640', dtype: 'fp16', bytes: 2457600 } });
      edge('bb-win', 'bb-rope', { tag: '1×200×128 fp32' });
      edge('bb-rope', 'bb-sdpa-l', { sourceAnchor: 'bottom', targetAnchor: 'top', waypoints: [{ x: CX - 132, y: (ropeY + sdpaY) / 2 }] });
      if (rightSdpa.i !== leftSdpa.i) {
        edge('bb-rope', 'bb-sdpa-r', { sourceAnchor: 'bottom', targetAnchor: 'top', waypoints: [{ x: CX + 132, y: (ropeY + sdpaY) / 2 }] });
        edge('bb-sdpa-l', 'bb-add', { sourceAnchor: 'bottom', targetAnchor: 'top', waypoints: [{ x: CX - 132, y: (sdpaY + addY) / 2 }] });
        edge('bb-sdpa-r', 'bb-add', { sourceAnchor: 'bottom', targetAnchor: 'top', waypoints: [{ x: CX + 132, y: (sdpaY + addY) / 2 }] });
      } else {
        edge('bb-sdpa-l', 'bb-add', {});
      }

      var extraH = 0;
      if (state.showExtra) {
        var shown = { 'bb-win': 1, 'bb-rope': 1, 'bb-sdpa-l': 1, 'bb-sdpa-r': 1, 'bb-add': 1 };
        var rest = stageSps.filter(function (s) { return !shown['op-' + s.i] && s.i !== winSp.i && s.i !== ropeSp.i && s.i !== addSp.i; });
        if (rest.length) {
          var cols = 3, cw = 220, gap = 22, rowH = 66;
          var gw = cols * cw + (cols - 1) * gap;
          rest.forEach(function (s, i) {
            var col = i % cols, row = (i / cols) | 0;
            addOp('op-' + s.i, s, s.kind + ' ' + s.id, s.kind, CX - gw / 2 + cw / 2 + col * (cw + gap), addY + 56 + 23 + row * rowH, 'cl-backbone', { width: cw, height: 42 });
          });
          extraH = Math.ceil(rest.length / cols) * rowH + 12;
          edge('bb-add', 'op-' + rest[0].i, { dashed: true });
        }
      }

      var bbBottom = addY + 23 + (extraH ? extraH + 8 : 0) + CLUSTER_BOTTOM;
      var hotBb = stageSps.some(function (s) { return state.opts.evaluate(s).level === 'bad'; });
      cluster('cl-backbone', 'mod-backbone', 'Backbone 1 · Stage', CX - 440, bbTop, 880, bbBottom - bbTop, {
        repeat: true, repeatCount: 4, instanceIndices: [1, 2, 3, 4], selectedInstanceIndex: stage,
        instanceMetrics: [1, 2, 3, 4].map(function (k) { return { instanceIndex: k, timeUs: 7800 + k * 420, heatLevel: k === 1 ? 3 : 2 }; }),
        reportPriority: hotBb && !spec.mixed && state.colorMode !== 'semantic' ? 'P1' : null,
        colorKey: 'module:decoder'
      });
      yNext = bbBottom + BAND_GAP;
    }

    /* 2. 多尺度特征张量 */
    addTensor('t-feats', 'Backbone Features', 'c3 · c4 · c5 多尺度', 'io:activation', CX, yNext + 19, { width: 220 });
    edge(state.collapsed['cl-backbone'] ? 'mod-backbone' : 'bb-add', 't-feats', {
      tag: 'c3/c4/c5', tensor: { name: 'pyramid_feats', shape: '1×256×80×80 / 1×512×40×40 / 1×1024×20×20', dtype: 'fp32' }
    });
    var fpnTop = yNext + TENSOR_H + BAND_GAP;

    /* 3. Neck 1 · FPN 1（双列对称支路 + 独立权重通道） */
    var fpnSpsFeatured = sps.filter(function (s) { return s.path.indexOf('FPN 1') >= 0 && s.featured; });
    function spByHex(hex) { return sps.filter(function (s) { return s.id === hex; })[0] || null; }
    var fpnHot = !spec.mixed && fpnSpsFeatured.some(function (s) { return state.opts.evaluate(s).level === 'bad'; });
    if (state.collapsed['cl-fpn']) {
      addOp('mod-fpn', null, 'Neck 1 · FPN 1', 'Concat', CX, fpnTop + 23, null, {
        kind: 'module', collapsed: true, width: 260, typeLabel: '31 ops',
        reportPriority: fpnHot && state.colorMode !== 'semantic' ? 'P0' : null
      });
      yNext = fpnTop + 46 + BAND_GAP;
    } else {
      var cat85 = spByHex('0x2021'), cat86 = spByHex('0x202F'), cat87 = spByHex('0x203D');
      var cat88 = spByHex('0x204B'), mul348 = spByHex('0x205D'), cat89 = spByHex('0x204D');
      var mul349 = spByHex('0x2067'), cat90 = spByHex('0x2078');
      var rowCount = sp ? 6 : 7;
      var r0 = fpnTop + CLUSTER_TOP + 23;
      function ry(i) { return r0 + i * RANK_STEP; }

      if (sp) {
        addOp('fpn-conv1', null, 'FusedConvBNAct · 1', 'FusedConvBNAct', CX - 132, ry(0), 'cl-fpn', { fused: true, width: 220 });
        addWeight('w-conv1', 'conv1.weight', 'int8', 'fpn-conv1', ry(0));
        addOp('fpn-conv2', null, 'FusedConvBNAct · 2', 'FusedConvBNAct', CX - 132, ry(1), 'cl-fpn', { fused: true, width: 220 });
        addWeight('w-conv2', 'conv2.weight', 'int8', 'fpn-conv2', ry(1));
        addOp('fpn-conv3', null, 'FusedConvBNAct · 3', 'FusedConvBNAct', CX - 132, ry(2), 'cl-fpn', { fused: true, width: 220 });
        addWeight('w-conv3', 'conv3.weight', 'int8', 'fpn-conv3', ry(2));
      } else {
        ['conv1', 'conv2', 'conv3'].forEach(function (nm, idx) {
          var yy = ry(idx);
          addOp('fpn-' + nm + '-c', stageSps[0] || null, 'Conv2d · ' + nm, 'Conv2d', CX - 315, yy, 'cl-fpn', { width: 168 });
          addOp('fpn-' + nm + '-b', stageSps[1] || null, 'BatchNorm2d', 'BatchNorm2d', CX - 105, yy, 'cl-fpn', { width: 168 });
          addOp('fpn-' + nm + '-a', stageSps[2] || null, 'SiLU', 'SiLU', CX + 105, yy, 'cl-fpn', { width: 160 });
          edge('t-feats', 'fpn-' + nm + '-c', {});
          edge('fpn-' + nm + '-c', 'fpn-' + nm + '-b', {});
          edge('fpn-' + nm + '-b', 'fpn-' + nm + '-a', {});
        });
      }

      var concatX = sp ? (CX + 132) : (CX + 315);
      var concatW = sp ? 220 : 168;
      addOp('op-' + cat85.i, cat85, cat85.kind + ' ' + cat85.id, 'Concat', concatX, ry(0), 'cl-fpn', { width: concatW });
      addOp('op-' + cat86.i, cat86, cat86.kind + ' ' + cat86.id, 'Concat', concatX, ry(1), 'cl-fpn', { width: concatW });
      addOp('op-' + cat87.i, cat87, cat87.kind + ' ' + cat87.id, 'Concat', concatX, ry(2), 'cl-fpn', { width: concatW });
      addOp('op-' + cat88.i, cat88, cat88.kind + ' ' + cat88.id, 'Concat', CX - 132, ry(3), 'cl-fpn', { width: 220 });
      addOp('op-' + mul348.i, mul348, mul348.kind + ' ' + mul348.id, 'Reshape', CX + 132, ry(3), 'cl-fpn', { width: 220 });
      addOp('op-' + cat89.i, cat89, cat89.kind + ' ' + cat89.id, 'Concat', CX - 132, ry(4), 'cl-fpn', { width: 220 });
      addOp('op-' + mul349.i, mul349, mul349.kind + ' ' + mul349.id, 'Reshape', CX + 132, ry(4), 'cl-fpn', { width: 220 });
      addOp('op-' + cat90.i, cat90, cat90.kind + ' ' + cat90.id, 'Concat', CX, ry(5), 'cl-fpn', { width: 220 });

      var outConv1 = sp ? 'fpn-conv1' : 'fpn-conv1-a';
      var outConv2 = sp ? 'fpn-conv2' : 'fpn-conv2-a';
      var outConv3 = sp ? 'fpn-conv3' : 'fpn-conv3-a';
      if (sp) {
        edge('t-feats', 'fpn-conv1', { sourceAnchor: 'bottom', targetAnchor: 'top', waypoints: [{ x: CX - 132, y: (fpnTop + 10 + ry(0)) / 2 }] });
        edge('t-feats', 'fpn-conv2', {});
        edge('t-feats', 'fpn-conv3', {});
      }
      edge(outConv1, 'op-' + cat85.i, { tensor: { name: 'p5_proj', shape: '1×200×128', dtype: 'float32', bytes: 102400 } });
      edge(outConv2, 'op-' + cat86.i, {});
      edge(outConv3, 'op-' + cat87.i, { tensor: { name: 'fpn_p3_cat', shape: '1×200×512', dtype: 'float32', bytes: 409600 } });
      edge('op-' + cat85.i, 'op-' + cat86.i, { dashed: true });
      edge('op-' + cat86.i, 'op-' + cat87.i, { dashed: true });
      edge('op-' + cat85.i, 'op-' + cat88.i, { dashed: true });
      edge('op-' + cat86.i, 'op-' + cat89.i, { dashed: true });
      edge('op-' + cat87.i, 'op-' + mul348.i, { tag: sp ? '1×200×512 · CPU' : '1×200×512', tensor: { name: 'reshape_in', shape: '1×200×512', dtype: 'float32', bytes: 409600 } });
      edge('op-' + cat88.i, 'op-' + mul348.i, {});
      edge('op-' + cat88.i, 'op-' + mul349.i, {});
      edge('op-' + mul348.i, 'op-' + cat90.i, {});
      edge('op-' + mul349.i, 'op-' + cat90.i, {});

      var fpnExtraBottom = 0;
      if (state.showExtra && fpnSps.length) {
        var cols2 = 3, cw2 = 220, gap2 = 22, rowH2 = 66;
        var gw2 = cols2 * cw2 + (cols2 - 1) * gap2;
        fpnSps.forEach(function (s, i) {
          var col = i % cols2, row = (i / cols2) | 0;
          addOp('op-' + s.i, s, s.kind + ' ' + s.id, s.kind, CX - gw2 / 2 + cw2 / 2 + col * (cw2 + gap2), ry(5) + 56 + 23 + row * rowH2, 'cl-fpn', { width: cw2, height: 42 });
        });
        fpnExtraBottom = Math.ceil(fpnSps.length / cols2) * rowH2 + 8;
        edge('op-' + cat90.i, 'op-' + fpnSps[0].i, { dashed: true });
      }

      var fpnBottom = ry(5) + 23 + fpnExtraBottom + CLUSTER_BOTTOM;
      cluster('cl-fpn', 'mod-fpn', 'Neck 1 · FPN 1', CX - 440, fpnTop, 880, fpnBottom - fpnTop, {
        reportPriority: fpnHot && state.colorMode !== 'semantic' ? 'P0' : null, colorKey: 'module:ffn'
      });
      yNext = fpnBottom + BAND_GAP;
    }

    /* 4. Head 1 */
    var headTop = yNext;
    if (state.collapsed['cl-head']) {
      addOp('mod-head', null, 'Head 1', 'DigitConv', CX, headTop + 23, null, {
        kind: 'module', collapsed: true, width: 240, typeLabel: '14 ops'
      });
      yNext = headTop + 46 + BAND_GAP;
    } else {
      var hY = headTop + CLUSTER_TOP + 23;
      var pad28 = spByHex('0x1EEE'), pad29 = spByHex('0x1EEF');
      addOp('op-' + pad28.i, pad28, pad28.kind + ' ' + pad28.id, 'Pad', CX - 132, hY, 'cl-head', { width: 220 });
      addOp('op-' + pad29.i, pad29, pad29.kind + ' ' + pad29.id, 'Pad', CX + 132, hY, 'cl-head', { width: 220 });
      edge(state.collapsed['cl-fpn'] ? 'mod-fpn' : 'op-' + cat90.i, 'op-' + pad28.i, {});
      edge(state.collapsed['cl-fpn'] ? 'mod-fpn' : 'op-' + mul348.i, 'op-' + pad29.i, {});
      addWeight('w-digit', 'digit.weight', 'int8', 'op-' + pad28.i, hY);
      addState('st-rpb', 'rpb_bias_table', '1×8×201×200 fp32', 'op-' + pad29.i, hY);

      var hExtraH = 0;
      if (state.showExtra && headSps.length) {
        var cols3 = 3, cw3 = 220, gap3 = 22, rowH3 = 66;
        var gw3 = cols3 * cw3 + (cols3 - 1) * gap3;
        headSps.forEach(function (s, i) {
          var col = i % cols3, row = (i / cols3) | 0;
          addOp('op-' + s.i, s, s.kind + ' ' + s.id, s.kind, CX - gw3 / 2 + cw3 / 2 + col * (cw3 + gap3), hY + 56 + 23 + row * rowH3, 'cl-head', { width: cw3, height: 42 });
        });
        hExtraH = Math.ceil(headSps.length / cols3) * rowH3 + 8;
        edge('op-' + pad29.i, 'op-' + headSps[0].i, { dashed: true });
      }
      var hBottom = hY + 23 + hExtraH + CLUSTER_BOTTOM;
      var hotHead = state.opts.evaluate(pad29).level === 'bad';
      cluster('cl-head', 'mod-head', 'Head 1', CX - 440, headTop, 880, hBottom - headTop, {
        colorKey: 'module:mtp', reportPriority: hotHead && !spec.mixed && state.colorMode !== 'semantic' ? 'P1' : null
      });
      yNext = hBottom + BAND_GAP;
    }

    /* 5. 输出张量 */
    var outY = yNext + 19;
    addTensor('t-out', 'Receipt Output', '1×200×512 fp32 · 400 KB', 'io:output', CX, outY, { width: 236 });
    edge(state.collapsed['cl-head'] ? 'mod-head' : 'op-' + pad28.i, 't-out', {
      tensor: { name: 'receipt_result', shape: '1×200×512', dtype: 'float32', bytes: 409600 }
    });

    return { width: STAGE_W, height: outY + 42, nodes: nodes, edges: edges, clusters: clusters, nodeById: nodeById };
  }

  /* 上游因果路径：fpn.conv3 → Concat 0x203D → Reshape 0x205D → Concat 0x2078 */
  function applyCausePath() {
    if (!state.svg) return;
    state.svg.querySelectorAll('.is-cause').forEach(function (el) { el.classList.remove('is-cause'); });
    if (!state.traceMode || !state.controller) return;
    var ids = ['fpn-conv3'];
    var sps = state.opts.getSyncPoints();
    ['0x203D', '0x205D', '0x2078'].forEach(function (hex) {
      var s = sps.filter(function (x) { return x.id === hex; })[0];
      if (s) ids.push('op-' + s.i);
    });
    ids.forEach(function (id) {
      var g = state.svg.querySelector('[data-node-id="' + id + '"]');
      if (g) g.classList.add('is-cause');
    });
    state.controller.setFocus({ nodeId: ids[ids.length - 1], relatedNodeIds: ids, source: 'trace' });
  }

  function applyHeatmapOverlay() {
    if (!state.svg || !state.controller || state.colorMode === 'semantic') return;
    var helper = global.PtoModelGraphvizPattern;
    var graph = state.graph;
    var isErr = state.colorMode === 'error';
    var res = helper.applyPerformanceHeatmap(state.svg, graph, {
      enabled: true,
      value: function (n) { return isErr ? n.errScore : n.latencyMs; }
    });
    if (!res.enabled) return;
    /* 让 Pass-IR foreignObject 胶囊同步呈现 PTO Turbo 热力色 */
    state.svg.querySelectorAll('.opv-pass-ir-capsule-node.is-performance-heatmap-node').forEach(function (g) {
      var pill = g.querySelector('.opv-pass-ir-capsule-host .op-pill');
      if (!pill) return;
      var fill = g.style.getPropertyValue('--model-graphviz-performance-fill');
      pill.style.background = 'linear-gradient(180deg, color-mix(in srgb, ' + fill + ' 88%, white), color-mix(in srgb, ' + fill + ' 88%, black))';
    });
  }

  function render(preserveTransform) {
    var prev = state.controller && preserveTransform ? state.controller.getTransform() : null;
    if (state.controller) { state.controller.destroy(); state.controller = null; }
    var graph = buildGraph();
    state.graph = graph;
    state.mount.setAttribute('data-graph-mode', state.colorMode);
    state.mount.setAttribute('data-work-mode', state.opts.mode());
    var helper = global.PtoModelGraphvizPattern;
    var themeHost = document.getElementById('ide-root') || document.getElementById('stage') || document.documentElement;
    var theme = themeHost.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    state.controller = helper.renderController(state.mount, graph, {
      ariaLabel: 'ReceiptOCR 算子图',
      viewportPadding: 32,
      fitMode: 'readable',
      minReadableZoom: 0.68,
      autoFit: false,
      initialTransform: prev,
      colormap: helper.modelArchitectureColormap(graph, { theme: theme }),
      performanceHeatmap: { enabled: false },
      interaction: {
        panZoom: true,
        selectable: true,
        selectableClusters: true,
        relatedHighlight: true,
        wheelZoomWithoutModifier: false
      },
      overlays: { evidence: true, edgeTags: !(state.colorMode === 'semantic' && state.opts.mode() === 'compare'), edgeHover: true },
      renderEdgeHover: function (edge) {
        var t = edge.tensor || {};
        var dims = t.shape ? parseShape(t.shape + ' ' + (t.dtype || 'float32')) : null;
        return '<div class="pto-model-graphviz-hover-title"><div><small>' + esc(edge.edgeType || 'activation') + '</small><strong>' + esc(t.name || edge.tag || 'Tensor') + '</strong></div></div>' +
          (dims ? '<p>形状 <code>' + esc(t.shape) + '</code> · ' + esc(t.dtype || 'float32') + ' · ' + fmtBytes(dims.bytes) + '</p>' : '') +
          '<p style="color:var(--text-tertiary);font-size:11px">' + esc(edge.source) + ' → ' + esc(edge.target) + '</p>';
      },
      onSelect: function (info) {
        if (info.source !== 'graph') return;
        if (info.nodeId && info.nodeId.indexOf('op-') === 0) {
          var idx = +info.nodeId.slice(3);
          if (!isNaN(idx)) state.opts.onSelect(idx);
        } else if (info.nodeId === 'fpn-conv3') {
          state.opts.onFusedSelect('FusedConvBNAct · fpn.conv3');
        } else if (info.nodeId && info.nodeId.indexOf('cl-') === 0) {
          var cl = graph.clusters.filter(function (c) { return c.id === info.nodeId; })[0];
          if (cl) state.opts.onModuleSelect(cl.moduleId);
        }
      },
      onToggle: function (info) {
        var cid = info.nodeId;
        if (cid === 'mod-backbone') cid = 'cl-backbone';
        else if (cid === 'mod-fpn') cid = 'cl-fpn';
        else if (cid === 'mod-head') cid = 'cl-head';
        state.collapsed[cid] = !state.collapsed[cid];
        state.traceMode = false;
        render(true);
        state.opts.onGraphChange();
      },
      onRepeatInstanceChange: function (info) {
        state.backboneStage = info.instanceIndex;
        render(true);
      }
    });
    state.svg = state.controller.svg;
    global.PtoModelGraphvizCapsule.apply(state.mount, graph);
    applyHeatmapOverlay();
    applyCausePath();
    if (!prev) requestAnimationFrame(fitGraph);
    updateZoomReadout();
  }

  function fitGraph() {
    if (!state.controller || !state.graph) return;
    var r = state.mount.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var widthZoom = (r.width - 32) / state.graph.width;
    var heightZoom = (r.height - 32) / state.graph.height;
    var narrow = r.width < 700;
    var zoom = narrow
      ? Math.max(0.62, Math.min(1.0, heightZoom))
      : Math.max(0.42, Math.min(1.0, widthZoom, heightZoom));
    var contentW = state.graph.width * zoom;
    var contentH = state.graph.height * zoom;
    state.controller.setTransform({
      zoom: zoom,
      tx: narrow ? 16 : Math.round((r.width - contentW) / 2),
      ty: Math.max(12, Math.round((r.height - contentH) / 2))
    });
    updateZoomReadout();
  }

  function updateZoomReadout() {
    var t = state.controller && state.controller.getTransform();
    if (state.opts.onZoom) state.opts.onZoom(t ? Math.round(t.zoom * 100) : 100);
    if (state.mount) state.mount.setAttribute('data-zoom-low', t && t.zoom < 0.34 ? 'true' : 'false');
  }

  function ensureVisible(nodeId) {
    if (!state.controller || !nodeId) return;
    var n = state.graph.nodeById[nodeId];
    if (!n) return;
    var r = state.mount.getBoundingClientRect();
    var t = state.controller.getTransform();
    var sx = n.x * t.zoom + t.tx, sy = n.y * t.zoom + t.ty;
    var m = 110, dx = 0, dy = 0;
    if (sx < m || sx > r.width - m) dx = r.width / 2 - sx;
    if (sy < m || sy > r.height - m) dy = r.height * 0.45 - sy;
    if (dx || dy) state.controller.setTransform({ tx: t.tx + dx, ty: t.ty + dy });
  }

  function expandForSp(s) {
    if (!s) return false;
    var changed = false;
    if (s.path.indexOf('Backbone 1') >= 0) {
      var st = +s.path[2].slice(6);
      if (state.collapsed['cl-backbone']) { state.collapsed['cl-backbone'] = false; changed = true; }
      if (state.backboneStage !== st) { state.backboneStage = st; changed = true; }
    } else if (s.path.indexOf('FPN 1') >= 0) {
      if (state.collapsed['cl-fpn']) { state.collapsed['cl-fpn'] = false; changed = true; }
      if (!s.featured && !state.showExtra) { state.showExtra = true; changed = true; }
    } else if (s.path.indexOf('Head 1') >= 0) {
      if (state.collapsed['cl-head']) { state.collapsed['cl-head'] = false; changed = true; }
      if (!s.featured && !state.showExtra) { state.showExtra = true; changed = true; }
    }
    return changed;
  }

  function bindToolbar() {
    var bar = state.opts.toolbar;
    if (!bar) return;
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-gact]');
      if (!b || !state.controller) return;
      var act = b.getAttribute('data-gact');
      if (act === 'in') zoomStep(1.18);
      else if (act === 'out') zoomStep(1 / 1.18);
      else if (act === 'fit') { state.userMoved = false; fitGraph(); }
      else if (act === 'all') {
        var anyCollapsed = Object.keys(state.collapsed).some(function (k) { return state.collapsed[k]; }) || !state.showExtra;
        Object.keys(state.collapsed).forEach(function (k) { state.collapsed[k] = !anyCollapsed; });
        state.showExtra = anyCollapsed;
        state.opts.onExtraChange(anyCollapsed);
        render(true);
      } else if (act === 'trace') {
        state.traceMode = !state.traceMode;
        b.setAttribute('aria-pressed', String(state.traceMode));
        if (state.traceMode) {
          applyCausePath();
          state.opts.onTrace(true);
        } else {
          render(true);
          state.opts.onTrace(false);
        }
      }
    });
    state.mount.addEventListener('wheel', function (e) {
      if (e.ctrlKey || e.metaKey) state.userMoved = true;
    }, { passive: true, capture: true });
  }

  function zoomStep(factor) {
    var t = state.controller.getTransform();
    var r = state.mount.getBoundingClientRect();
    var z1 = Math.max(0.3, Math.min(2.2, t.zoom * factor));
    var px = r.width / 2, py = r.height / 2;
    state.controller.setTransform({
      zoom: z1,
      tx: px - (px - t.tx) * (z1 / t.zoom),
      ty: py - (py - t.ty) * (z1 / t.zoom)
    });
    updateZoomReadout();
  }

  global.ReceiptOperatorGraph = {
    init: function (opts) {
      state.opts = opts;
      state.mount = typeof opts.mount === 'string' ? document.querySelector(opts.mount) : opts.mount;
      bindToolbar();
      if (typeof ResizeObserver !== 'undefined') {
        var timer = null;
        new ResizeObserver(function () {
          if (!state.controller || !state.mount.clientWidth) return;
          clearTimeout(timer);
          timer = setTimeout(function () { if (!state.userMoved) fitGraph(); }, 80);
        }).observe(state.mount);
      }
    },
    rebuild: function () { render(true); },
    onShow: function () {
      if (!state.controller) render(false);
      else if (!state.userMoved) fitGraph();
      var sel = state.opts.getSelected();
      if (sel != null && state.graph && state.graph.nodeById['op-' + sel]) {
        state.controller.selectNode('op-' + sel, { source: 'external' });
        if (state.mount.clientWidth < 700) ensureVisible('op-' + sel);
      }
    },
    select: function (spIndex, center) {
      var s = state.opts.getSyncPoints()[spIndex];
      if (!s || !state.controller) return;
      var changed = expandForSp(s);
      if (changed) render(true);
      var id = 'op-' + spIndex;
      if (state.graph.nodeById[id]) {
        state.controller.selectNode(id, { source: 'external' });
        if (center) ensureVisible(id);
      }
    },
    selectModule: function (modId) {
      if (!state.controller) return;
      if (modId === 'mod-backbone' && state.collapsed['cl-backbone']) { state.collapsed['cl-backbone'] = false; render(true); }
      if (modId === 'mod-fpn' && state.collapsed['cl-fpn']) { state.collapsed['cl-fpn'] = false; render(true); }
      if (modId === 'mod-head' && state.collapsed['cl-head']) { state.collapsed['cl-head'] = false; render(true); }
      state.controller.selectNode('cl-' + modId.replace(/^mod-/, ''), { source: 'external' });
    },
    selectFused: function () {
      if (state.controller && state.graph.nodeById['fpn-conv3']) state.controller.selectNode('fpn-conv3', { source: 'external' });
    },
    setColorMode: function (mode) { state.colorMode = mode; render(true); },
    setCause: function (nodeId) { state.causeNodeId = nodeId; render(true); if (nodeId) ensureVisible(nodeId); },
    clearCause: function () { state.causeNodeId = null; },
    fit: function () { if (state.controller) fitGraph(); },
    refreshTheme: function () { if (state.controller) render(true); }
  };
})(window);
