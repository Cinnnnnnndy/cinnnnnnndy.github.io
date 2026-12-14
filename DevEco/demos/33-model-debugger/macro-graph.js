/* 场景 ② 算子图（Structure Viewer）
 * 渲染与交互契约：pto-design-system patterns/model-graphviz（renderController + Layer Pager + 语义色板/热力图）
 *                + patterns/model-graphviz/capsule.js（Pass-IR 紧凑胶囊算子）
 *                + patterns/pass-ir-graph-node（fx 图标槽与胶囊几何）
 * 布局：中轴主干（自上而下）+ 左侧 Parameter/Weight 通道 + 右侧 State/Cache 通道。
 */
(function initReceiptOperatorGraph(global) {
  'use strict';

  var CX = 380, LX = 44, RX = 716, STAGE_W = 780;
  var OP_W = 232, OP_H = 46;
  var TENSOR_W = 196, TENSOR_H = 38;
  var RANK_STEP = 60;
  var CLUSTER_TOP = 34;
  var CLUSTER_BOTTOM = 14;
  var BAND_GAP = 16;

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

  /* 算子延迟（ms，示意）：与 Inspector 共用同一公式，Reshape 在 NPU 不支持时回落 CPU */
  function latencyOf(s, spec, kind) {
    if (!spec.specialized) return null;
    var k = kind || (s && s.kind);
    if (k === 'FusedConvBNAct') return 7.4;
    if (k === 'Reshape') return 4.6 + (s.i % 3) * 0.4;
    if (k === 'Sdpa') return 6.2 + (s.i % 4) * 0.6;
    if (k === 'Concat') return 2.8 + (s.i % 3) * 0.5;
    if (k === 'Pad') return 1.4 + (s.i % 2) * 0.3;
    return 1.8 + ((s ? s.i : 0) % 5) * 0.5;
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
      var isFused = Boolean(extra && extra.fused);
      var lat = (s || isFused) ? latencyOf(s, spec, kind) : null;
      var typeLabel = '';
      if (!sp) typeLabel = 'PyTorch';
      else if (s && s.kind === 'Reshape') typeLabel = 'CPU回落';
      else if (kind === 'Reshape') typeLabel = 'CPU回落';
      else if (lat != null) typeLabel = lat.toFixed(1) + 'ms';
      else typeLabel = 'NPU';
      if (state.colorMode === 'semantic' && s && state.opts.mode() === 'compare') {
        typeLabel = evalRes.text;
      } else if (state.colorMode === 'semantic' && isFused && state.opts.mode() === 'compare') {
        typeLabel = spec.mixed ? 'fp16' : '跳水点';
      }
      var ps = s ? (state.opts.getPsnr ? state.opts.getPsnr(s) : s.psnr) : 0;
      var node = add(Object.assign({
        id: id, sp: s ? s.i : null, label: label, typeLabel: typeLabel,
        kind: 'op', opKind: kind, width: OP_W, height: OP_H, x: x, y: y, parent: parent || null,
        colorKey: SEMANTIC[kind] || 'sem:linear',
        latencyMs: lat != null ? lat : 1.8,
        errScore: s ? Math.pow(10, -ps / 10) : (isFused ? 0.06 : 0.01)
      }, extra || {}));
      if (node.logical) node.typeLabel = '未融合';
      if (s) evidenceMap[id] = evidenceFor(s);
      else if (node.logical) evidenceMap[id] = { what: '未特化逻辑算子 ' + node.logical + '（特化后与相邻算子融合下发）', sources: ['receipt_ocr.py:30–33'] };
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
        hover: { title: label, lines: ['角色：模型权重 Parameter', '精度：' + dtype, '来源：receipt_ocr_int8.ms'] }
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
    function autoCluster(id, moduleId, label, memberIds, top, bottom, extra) {
      var xs = memberIds.map(function (mid) { return nodeById[mid]; }).filter(Boolean);
      if (!xs.length) return null;
      var minX = Math.min.apply(null, xs.map(function (n) { return n.x - n.width / 2; }));
      var maxX = Math.max.apply(null, xs.map(function (n) { return n.x + n.width / 2; }));
      var left = Math.floor(minX - 28);
      var width = Math.ceil(maxX - minX + 56);
      return cluster(id, moduleId, label, left, top, width, bottom - top, extra);
    }
    function evidenceFor(s, extra) {
      if (!s) return null;
      var ev = state.opts.evaluate(s);
      var st = parseShape(s.io.out.shape + ' ' + (s.io.out.dtype || 'float32'));
      return Object.assign({
        what: OP_DESC[s.kind] || '算子输出张量',
        metric: state.opts.mode() === 'compare' ? (s.op + ' · ' + ev.text) : null,
        evidence: [
          '输出形状 ' + s.io.out.shape + ' · ' + fmtBytes(st.bytes),
          s.kind === 'Reshape' && sp ? 'NPU 不支持动态 Reshape，回落 CPU 执行' : '计算单元：' + (s.kind === 'Reshape' ? 'CPU 回落' : 'NPU')
        ],
        sources: ['receipt_ocr.py:' + s.line]
      }, extra || {});
    }
    var OP_DESC = {
      Sdpa: '缩放点积注意力，输出各 head 加权结果',
      Concat: '沿 axis=1 拼接输入张量',
      Reshape: '重排张量形状，元素数量不变',
      Pad: '在输入张量边缘填充常量值',
      FusedConvBNAct: 'Conv2d + BatchNorm2d + SiLU 融合算子',
      Conv: '二维卷积特征提取',
      WindowPartition: '将特征图划分为 8×8 局部窗口',
      RotaryEmb: '注入二维旋转位置编码',
      Add: '残差连接逐元素相加'
    };
    var evidenceMap = {};

    /* 0. 输入张量 */
    addTensor('t-input', 'Input Image', '1×3×640×640 fp16', 'io:input', CX, 30, { width: 216 });
    var yNext = 30 + 18 + BAND_GAP;

    /* 1. Backbone 1（原生纵向 Rank + PTO Layer Pager） */
    var yBb = yNext;
    if (state.collapsed['cl-backbone']) {
      addOp('mod-backbone', null, 'Backbone 1', 'Conv', CX, yBb + 23, null, {
        kind: 'module', collapsed: true, width: 232, typeLabel: '4 stages'
      });
      evidenceMap['mod-backbone'] = { what: 'Backbone 1 · 4 个 Swin Stage（点击右上角 + 展开）', sources: ['receipt_ocr.py:1052'] };
      yNext = yBb + 46 + BAND_GAP;
    } else {
      var bbTop = yBb;
      var pagerPad = 92;
      var winY = bbTop + pagerPad + 23;
      var ropeY = winY + RANK_STEP;
      var sdpaY = ropeY + RANK_STEP;
      var addY = sdpaY + RANK_STEP;

      var winSp = stageSps.filter(function (s) { return s.kind === 'Conv' || s.kind === 'Mul'; })[0] || stageSps[0];
      var ropeSp = stageSps.filter(function (s) { return s.kind === 'Add' || s.kind === 'Relu'; })[0] || stageSps[1] || stageSps[0];
      var feats = stageSps.filter(function (s) { return s.featured; });
      var addSp = stageSps.filter(function (s) { return s.kind === 'Add'; })[1] || stageSps[stageSps.length - 1];

      addOp('bb-win', winSp, 'WindowPartition', 'WindowPartition', CX, winY, 'cl-backbone');
      addOp('bb-rope', ropeSp, 'RotaryEmb', 'RotaryEmb', CX, ropeY, 'cl-backbone');
      addTensor('st-rope', 'rotary_pos_cache', '1×200×64 fp32', 'io:state', 60, ropeY, {
        stateType: 'state', width: 144, height: 36, parent: 'cl-backbone'
      });
      edges.push({
        source: 'st-rope', target: 'bb-rope', sourceAnchor: 'right', targetAnchor: 'left', dashed: true,
        hover: { title: 'rotary_pos_cache', lines: ['角色：运行状态 / 只读缓存', 'dtype：fp32'] }
      });

      var leftSdpa = feats[0] || stageSps[0];
      var rightSdpa = feats[1] || stageSps[1] || leftSdpa;
      addOp('bb-sdpa-l', leftSdpa, leftSdpa.kind + ' ' + leftSdpa.id, 'Sdpa', CX - 128, sdpaY, 'cl-backbone');
      if (rightSdpa.i !== leftSdpa.i) {
        addOp('bb-sdpa-r', rightSdpa, rightSdpa.kind + ' ' + rightSdpa.id, 'Sdpa', CX + 128, sdpaY, 'cl-backbone');
      }
      addOp('bb-add', addSp, 'Add · residual', 'Add', CX, addY, 'cl-backbone');

      edge('t-input', 'bb-win', { tensor: { name: 'input_image', shape: '1×3×640×640', dtype: 'fp16', bytes: 2457600 } });
      edge('bb-win', 'bb-rope', {});
      edge('bb-rope', 'bb-sdpa-l', { sourceAnchor: 'bottom', targetAnchor: 'top', waypoints: [{ x: CX - 128, y: (ropeY + sdpaY) / 2 }] });
      if (rightSdpa.i !== leftSdpa.i) {
        edge('bb-rope', 'bb-sdpa-r', { sourceAnchor: 'bottom', targetAnchor: 'top', waypoints: [{ x: CX + 128, y: (ropeY + sdpaY) / 2 }] });
        edge('bb-sdpa-l', 'bb-add', { sourceAnchor: 'bottom', targetAnchor: 'top', waypoints: [{ x: CX - 128, y: (sdpaY + addY) / 2 }] });
        edge('bb-sdpa-r', 'bb-add', { sourceAnchor: 'bottom', targetAnchor: 'top', waypoints: [{ x: CX + 128, y: (sdpaY + addY) / 2 }] });
      } else {
        edge('bb-sdpa-l', 'bb-add', {});
      }

      var extraH = 0, bbMemberIds = ['bb-win', 'bb-rope', 'st-rope', 'bb-sdpa-l', 'bb-sdpa-r', 'bb-add'];
      if (state.showExtra) {
        var shown = { 'bb-win': 1, 'bb-rope': 1, 'bb-sdpa-l': 1, 'bb-sdpa-r': 1, 'bb-add': 1 };
        var rest = stageSps.filter(function (s) { return !shown['op-' + s.i] && s.i !== winSp.i && s.i !== ropeSp.i && s.i !== addSp.i; });
        if (rest.length) {
          var cols = 3, cw = 232, gap = 20, rowH = 60;
          var gw = cols * cw + (cols - 1) * gap;
          rest.forEach(function (s, i) {
            var col = i % cols, row = (i / cols) | 0;
            var nid = 'op-' + s.i;
            addOp(nid, s, s.kind + ' ' + s.id, s.kind, CX - gw / 2 + cw / 2 + col * (cw + gap), addY + 52 + 23 + row * rowH, 'cl-backbone', { height: 44 });
            bbMemberIds.push(nid);
          });
          extraH = Math.ceil(rest.length / cols) * rowH + 12;
          edge('bb-add', 'op-' + rest[0].i, { dashed: true });
        }
      }

      var bbBottom = addY + 23 + (extraH ? extraH + 8 : 0) + CLUSTER_BOTTOM;
      var hotBb = stageSps.some(function (s) { return state.opts.evaluate(s).level === 'bad'; });
      autoCluster('cl-backbone', 'mod-backbone', 'Backbone 1 · Stage', bbMemberIds, bbTop, bbBottom, {
        repeat: true, repeatCount: 4, instanceIndices: [1, 2, 3, 4], selectedInstanceIndex: stage,
        instanceMetrics: [1, 2, 3, 4].map(function (k) { return { instanceIndex: k, timeUs: 7800 + k * 420, heatLevel: k === 1 ? 3 : 2 }; }),
        reportPriority: hotBb && !spec.mixed && state.colorMode !== 'semantic' ? 'P1' : null,
        colorKey: 'module:decoder'
      });
      evidenceMap['cl-backbone'] = { what: 'Backbone 1 · Stage ' + stage + '（重复 4 层）', relatedNodeIds: bbMemberIds };
      yNext = bbBottom + BAND_GAP;
    }

    /* 2. 多尺度特征张量 */
    addTensor('t-feats', 'Backbone Features', 'c3 · c4 · c5 多尺度', 'io:activation', CX, yNext + 19, { width: 212 });
    edge(state.collapsed['cl-backbone'] ? 'mod-backbone' : 'bb-add', 't-feats', {
      tag: 'c3/c4/c5', tensor: { name: 'pyramid_feats', shape: '1×256×80×80 / 1×512×40×40 / 1×1024×20×20', dtype: 'fp32' }
    });
    var fpnTop = yNext + TENSOR_H + BAND_GAP;

    /* 3. Neck 1 · FPN 1（特化：6 主干 + conv3.weight；未特化：双列纵向串联） */
    var fpnSpsFeatured = sps.filter(function (s) { return s.path.indexOf('FPN 1') >= 0 && s.featured; });
    function spByHex(hex) { return sps.filter(function (s) { return s.id === hex; })[0] || null; }
    var fpnHot = !spec.mixed && fpnSpsFeatured.some(function (s) { return state.opts.evaluate(s).level === 'bad'; });
    if (state.collapsed['cl-fpn']) {
      addOp('mod-fpn', null, 'Neck 1 · FPN 1', 'Concat', CX, fpnTop + 23, null, {
        kind: 'module', collapsed: true, width: 232, typeLabel: '31 ops',
        reportPriority: fpnHot ? 'P0' : null
      });
      evidenceMap['mod-fpn'] = { what: 'Neck 1 · FPN 1 · 多尺度特征融合（31 个算子）', sources: ['receipt_ocr.py:30–36'] };
      yNext = fpnTop + 46 + BAND_GAP;
    } else {
      var cat85 = spByHex('0x2021'), cat86 = spByHex('0x202F'), cat87 = spByHex('0x203D');
      var cat88 = spByHex('0x204B'), mul348 = spByHex('0x205D'), cat89 = spByHex('0x204D');
      var mul349 = spByHex('0x2067'), cat90 = spByHex('0x2078');
      var r0 = fpnTop + CLUSTER_TOP + 23;
      function ry(i) { return r0 + i * RANK_STEP; }
      var LX_COL = sp ? CX - 128 : CX - 150;
      var RX_COL = sp ? CX + 128 : CX + 150;
      var featsBottom = yNext + TENSOR_H;
      var fpnMembers = [];
      var lastRow = sp ? 5 : 13;

      addOp('op-' + cat88.i, cat88, cat88.kind + ' ' + cat88.id, 'Concat', LX_COL, ry(sp ? 3 : 11), 'cl-fpn');
      addOp('op-' + mul348.i, mul348, mul348.kind + ' ' + mul348.id, 'Reshape', RX_COL, ry(sp ? 3 : 11), 'cl-fpn');
      addOp('op-' + cat89.i, cat89, cat89.kind + ' ' + cat89.id, 'Concat', LX_COL, ry(sp ? 4 : 12), 'cl-fpn');
      addOp('op-' + mul349.i, mul349, mul349.kind + ' ' + mul349.id, 'Reshape', RX_COL, ry(sp ? 4 : 12), 'cl-fpn');
      addOp('op-' + cat90.i, cat90, cat90.kind + ' ' + cat90.id, 'Concat', CX, ry(lastRow), 'cl-fpn');

      if (sp) {
        addOp('fpn-conv1', null, 'FusedConvBNAct · 1', 'FusedConvBNAct', LX_COL, ry(0), 'cl-fpn', { fused: true });
        addOp('fpn-conv2', null, 'FusedConvBNAct · 2', 'FusedConvBNAct', LX_COL, ry(1), 'cl-fpn', { fused: true });
        addOp('fpn-conv3', null, 'FusedConvBNAct · 3', 'FusedConvBNAct', LX_COL, ry(2), 'cl-fpn', { fused: true });
        addWeight('w-conv3', 'conv3.weight', 'int8', 'fpn-conv3', ry(2), 'left', 112);
        addOp('op-' + cat85.i, cat85, cat85.kind + ' ' + cat85.id, 'Concat', RX_COL, ry(0), 'cl-fpn');
        addOp('op-' + cat86.i, cat86, cat86.kind + ' ' + cat86.id, 'Concat', RX_COL, ry(1), 'cl-fpn');
        addOp('op-' + cat87.i, cat87, cat87.kind + ' ' + cat87.id, 'Concat', RX_COL, ry(2), 'cl-fpn');
        fpnMembers = ['fpn-conv1', 'fpn-conv2', 'fpn-conv3', 'w-conv3', 'op-' + cat85.i, 'op-' + cat86.i, 'op-' + cat87.i];

        edge('t-feats', 'fpn-conv1', { sourceAnchor: 'bottom', targetAnchor: 'top', waypoints: [{ x: LX_COL, y: fpnTop + 20 }] });
        edge('t-feats', 'fpn-conv2', { sourceAnchor: 'bottom', targetAnchor: 'left', waypoints: [{ x: 122, y: featsBottom + 10 }, { x: 122, y: ry(1) }] });
        edge('t-feats', 'fpn-conv3', { sourceAnchor: 'bottom', targetAnchor: 'left', waypoints: [{ x: 114, y: featsBottom + 14 }, { x: 114, y: ry(2) }] });
        edge('fpn-conv1', 'op-' + cat85.i, { sourceAnchor: 'right', targetAnchor: 'left' });
        edge('fpn-conv2', 'op-' + cat86.i, { sourceAnchor: 'right', targetAnchor: 'left' });
        edge('fpn-conv3', 'op-' + cat87.i, { sourceAnchor: 'right', targetAnchor: 'left', tag: '1×200×128', tensor: { name: 'fpn_p3_proj', shape: '1×200×128', dtype: 'float32', bytes: 102400 } });
        edge('op-' + cat85.i, 'op-' + cat86.i, { dashed: true });
        edge('op-' + cat86.i, 'op-' + cat87.i, { dashed: true });
        edge('op-' + cat85.i, 'op-' + cat88.i, { dashed: true, sourceAnchor: 'right', targetAnchor: 'bottom', waypoints: [{ x: 658, y: ry(0) }, { x: 658, y: ry(3) + 30 }, { x: LX_COL, y: ry(3) + 30 }] });
        edge('op-' + cat86.i, 'op-' + cat89.i, { dashed: true, sourceAnchor: 'right', targetAnchor: 'bottom', waypoints: [{ x: 650, y: ry(1) }, { x: 650, y: ry(4) + 30 }, { x: LX_COL, y: ry(4) + 30 }] });
      } else {
        ['conv1', 'conv2', 'conv3'].forEach(function (nm, k) {
          var base = k * 4, cat = [cat85, cat86, cat87][k];
          var cId = 'fpn-' + nm + '-c', bId = 'fpn-' + nm + '-b', aId = 'fpn-' + nm + '-a';
          addOp(cId, null, 'Conv2d · ' + nm, 'Conv2d', LX_COL, ry(base), 'cl-fpn', { logical: 'Conv2d' });
          addOp(bId, null, 'BatchNorm2d · ' + nm, 'BatchNorm2d', LX_COL, ry(base + 1), 'cl-fpn', { logical: 'BatchNorm2d' });
          addOp(aId, null, 'SiLU · ' + nm, 'SiLU', LX_COL, ry(base + 2), 'cl-fpn', { logical: 'SiLU' });
          addOp('op-' + cat.i, cat, cat.kind + ' ' + cat.id, 'Concat', RX_COL, ry(base + 2), 'cl-fpn');
          fpnMembers.push(cId, bId, aId, 'op-' + cat.i);
          if (k === 0) edge('t-feats', cId, { sourceAnchor: 'bottom', targetAnchor: 'top', waypoints: [{ x: LX_COL, y: fpnTop + 18 }] });
          else edge('t-feats', cId, { sourceAnchor: 'bottom', targetAnchor: 'left', waypoints: [{ x: k === 1 ? 98 : 90, y: featsBottom + 12 + k * 4 }, { x: k === 1 ? 98 : 90, y: ry(base) }] });
          edge(cId, bId, { sourceAnchor: 'bottom', targetAnchor: 'top' });
          edge(bId, aId, { sourceAnchor: 'bottom', targetAnchor: 'top' });
          edge(aId, 'op-' + cat.i, { sourceAnchor: 'right', targetAnchor: 'left' });
        });
        edge('op-' + cat85.i, 'op-' + cat86.i, { dashed: true, sourceAnchor: 'right', targetAnchor: 'right', waypoints: [{ x: 672, y: ry(2) }, { x: 672, y: ry(6) }] });
        edge('op-' + cat86.i, 'op-' + cat87.i, { dashed: true, sourceAnchor: 'right', targetAnchor: 'right', waypoints: [{ x: 672, y: ry(6) }, { x: 672, y: ry(10) }] });
        edge('op-' + cat85.i, 'op-' + cat88.i, { dashed: true, sourceAnchor: 'right', targetAnchor: 'right', waypoints: [{ x: 664, y: ry(2) }, { x: 664, y: ry(11) }] });
        edge('op-' + cat86.i, 'op-' + cat89.i, { dashed: true, sourceAnchor: 'right', targetAnchor: 'right', waypoints: [{ x: 672, y: ry(6) }, { x: 672, y: ry(12) }] });
      }

      var rTail1 = sp ? 3 : 11, rTail2 = sp ? 4 : 12, midBus = ry(rTail2) + 32;
      edge('op-' + cat87.i, 'op-' + mul348.i, { tag: '1×200×512 · CPU', tensor: { name: 'reshape_in', shape: '1×200×512', dtype: 'float32', bytes: 409600 } });
      edge('op-' + cat88.i, 'op-' + mul348.i, { sourceAnchor: 'right', targetAnchor: 'left' });
      edge('op-' + cat88.i, 'op-' + mul349.i, { sourceAnchor: 'right', targetAnchor: 'left', waypoints: [{ x: CX, y: ry(rTail1) }, { x: CX, y: ry(rTail2) }] });
      edge('op-' + cat89.i, 'op-' + mul348.i, { sourceAnchor: 'right', targetAnchor: 'left' });
      edge('op-' + mul348.i, 'op-' + cat90.i, { sourceAnchor: 'right', targetAnchor: 'top', waypoints: [{ x: sp ? 654 : 672, y: ry(rTail1) }, { x: sp ? 654 : 672, y: midBus }, { x: CX, y: midBus }] });
      edge('op-' + mul349.i, 'op-' + cat90.i, { sourceAnchor: 'bottom', targetAnchor: 'top', waypoints: [{ x: RX_COL, y: midBus }] });

      var fpnExtraBottom = 0;
      if (state.showExtra && fpnSps.length) {
        var cols2 = 2, cw2 = 232, gap2 = 36, rowH2 = 60;
        var gw2 = cols2 * cw2 + (cols2 - 1) * gap2;
        fpnSps.forEach(function (s, i) {
          var col = i % cols2, row = (i / cols2) | 0;
          var nid = 'op-' + s.i;
          addOp(nid, s, s.kind + ' ' + s.id, s.kind, CX - gw2 / 2 + cw2 / 2 + col * (cw2 + gap2), ry(lastRow) + 52 + 23 + row * rowH2, 'cl-fpn', { height: 44 });
          fpnMembers.push(nid);
        });
        fpnExtraBottom = Math.ceil(fpnSps.length / cols2) * rowH2 + 8;
        edge('op-' + cat90.i, 'op-' + fpnSps[0].i, { dashed: true });
      }

      var fpnBottom = ry(lastRow) + 23 + fpnExtraBottom + CLUSTER_BOTTOM;
      fpnMembers = fpnMembers.concat(['op-' + cat88.i, 'op-' + mul348.i, 'op-' + cat89.i, 'op-' + mul349.i, 'op-' + cat90.i]);
      autoCluster('cl-fpn', 'mod-fpn', 'Neck 1 · FPN 1', fpnMembers, fpnTop, fpnBottom, {
        reportPriority: fpnHot ? 'P0' : null, colorKey: 'module:ffn'
      });
      evidenceMap['cl-fpn'] = { what: 'Neck 1 · FPN 1 · 多尺度特征融合（首个精度跳水点所在模块）', relatedNodeIds: fpnMembers, sources: ['receipt_ocr.py:30–36'] };
      yNext = fpnBottom + BAND_GAP;
    }

    /* 4. Head 1 */
    var headTop = yNext;
    if (state.collapsed['cl-head']) {
      addOp('mod-head', null, 'Head 1', 'DigitConv', CX, headTop + 23, null, {
        kind: 'module', collapsed: true, width: 232, typeLabel: '14 ops'
      });
      evidenceMap['mod-head'] = { what: 'Head 1 · 数字 / 框体检测头（14 个算子）', sources: ['receipt_ocr.py:40'] };
      yNext = headTop + 46 + BAND_GAP;
    } else {
      var hY = headTop + CLUSTER_TOP + 23;
      var pad28 = spByHex('0x1EEE'), pad29 = spByHex('0x1EEF');
      addOp('op-' + pad28.i, pad28, pad28.kind + ' ' + pad28.id, 'Pad', CX - 128, hY, 'cl-head');
      addOp('op-' + pad29.i, pad29, pad29.kind + ' ' + pad29.id, 'Pad', CX + 128, hY, 'cl-head');
      edge(state.collapsed['cl-fpn'] ? 'mod-fpn' : 'op-' + cat90.i, 'op-' + pad28.i, { sourceAnchor: 'bottom', targetAnchor: 'top', waypoints: [{ x: CX - 128, y: headTop + 18 }] });
      edge(state.collapsed['cl-fpn'] ? 'mod-fpn' : 'op-' + mul348.i, 'op-' + pad29.i, {});

      var hExtraH = 0, headMembers = ['op-' + pad28.i, 'op-' + pad29.i];
      if (state.showExtra && headSps.length) {
        var cols3 = 2, cw3 = 232, gap3 = 36, rowH3 = 60;
        var gw3 = cols3 * cw3 + (cols3 - 1) * gap3;
        headSps.forEach(function (s, i) {
          var col = i % cols3, row = (i / cols3) | 0;
          var nid = 'op-' + s.i;
          addOp(nid, s, s.kind + ' ' + s.id, s.kind, CX - gw3 / 2 + cw3 / 2 + col * (cw3 + gap3), hY + 52 + 23 + row * rowH3, 'cl-head', { height: 44 });
          headMembers.push(nid);
        });
        hExtraH = Math.ceil(headSps.length / cols3) * rowH3 + 8;
        edge('op-' + pad29.i, 'op-' + headSps[0].i, { dashed: true });
      }
      var hBottom = hY + 23 + hExtraH + CLUSTER_BOTTOM;
      var hotHead = state.opts.evaluate(pad29).level === 'bad';
      autoCluster('cl-head', 'mod-head', 'Head 1', headMembers, headTop, hBottom, {
        colorKey: 'module:mtp', reportPriority: hotHead && !spec.mixed && state.colorMode !== 'semantic' ? 'P1' : null
      });
      evidenceMap['cl-head'] = { what: 'Head 1 · 数字与框体输出头', relatedNodeIds: headMembers };
      yNext = hBottom + BAND_GAP;
    }

    /* 5. 输出张量 */
    var outY = yNext + 19;
    addTensor('t-out', 'Receipt Output', '1×200×512 fp32 · 400 KB', 'io:output', CX, outY, { width: 220 });
    edge(state.collapsed['cl-head'] ? 'mod-head' : 'op-' + pad28.i, 't-out', {
      tensor: { name: 'receipt_result', shape: '1×200×512', dtype: 'float32', bytes: 409600 }
    });

    /* 6. 归一化画布包围盒：避免负坐标或超宽节点被 SVG viewBox 裁切 */
    var minX = Infinity, maxX = -Infinity;
    nodes.forEach(function (n) {
      minX = Math.min(minX, n.x - n.width / 2);
      maxX = Math.max(maxX, n.x + n.width / 2);
    });
    clusters.forEach(function (c) {
      minX = Math.min(minX, c.x);
      maxX = Math.max(maxX, c.x + c.width);
    });
    edges.forEach(function (e) {
      (e.waypoints || []).forEach(function (p) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); });
    });
    var shiftX = Math.round(24 - minX);
    if (shiftX !== 0) {
      nodes.forEach(function (n) { n.x += shiftX; });
      clusters.forEach(function (c) { c.x += shiftX; });
      edges.forEach(function (e) { (e.waypoints || []).forEach(function (p) { p.x += shiftX; }); });
    }
    var stageWidth = Math.ceil(maxX - minX + 48);
    return { width: stageWidth, height: outY + 34, nodes: nodes, edges: edges, clusters: clusters, nodeById: nodeById, evidenceMap: evidenceMap };
  }

  /* 上游因果路径：fpn.conv3 → Concat 0x203D → Reshape 0x205D → Concat 0x2078 */
  function applyCausePath() {
    if (!state.svg) return;
    state.svg.querySelectorAll('.is-cause').forEach(function (el) { el.classList.remove('is-cause'); });
    state.svg.querySelectorAll('.is-cause-edge').forEach(function (el) { el.classList.remove('is-cause-edge'); });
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
    for (var i = 0; i < ids.length - 1; i++) {
      var p = state.svg.querySelector('path.pto-model-graphviz-edge[data-source="' + ids[i] + '"][data-target="' + ids[i + 1] + '"]');
      if (p) p.classList.add('is-cause-edge');
    }
    state.controller.setFocus({ nodeId: ids[ids.length - 1], relatedNodeIds: ids, source: 'trace' });
    ensureVisible(ids[0]);
    ensureVisible(ids[2]);
  }

  function centerNodeSmooth(nodeId) {
    if (!state.controller || !state.graph) return;
    var n = state.graph.nodeById[nodeId];
    if (!n) return;
    var r = state.mount.getBoundingClientRect();
    var t = state.controller.getTransform();
    var target = { zoom: Math.max(t.zoom, 0.82), tx: 0, ty: 0 };
    target.tx = r.width / 2 - n.x * target.zoom;
    target.ty = r.height / 2 - n.y * target.zoom;
    if (t.tx === target.tx && t.ty === target.ty && t.zoom === target.zoom) return;
    var t0 = performance.now();
    function step(now) {
      var k = Math.min(1, (now - t0) / 220);
      var e = 1 - Math.pow(1 - k, 3);
      if (!state.controller) return;
      state.controller.setTransform({
        zoom: t.zoom + (target.zoom - t.zoom) * e,
        tx: t.tx + (target.tx - t.tx) * e,
        ty: t.ty + (target.ty - t.ty) * e
      });
      if (k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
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
      viewportPadding: 24,
      fitMode: 'readable',
      minReadableZoom: 0.68,
      autoFit: false,
      initialTransform: prev,
      evidenceMap: graph.evidenceMap,
      colormap: helper.modelArchitectureColormap(graph, { theme: theme }),
      performanceHeatmap: { enabled: false },
      interaction: {
        panZoom: true,
        selectable: true,
        selectableClusters: true,
        relatedHighlight: true,
        wheelZoomWithoutModifier: false
      },
      overlays: { evidence: true, edgeTags: true, edgeHover: true },
      renderEdgeHover: function (edge) {
        var t = edge.tensor || {};
        var dims = t.shape ? parseShape(t.shape + ' ' + (t.dtype || 'float32')) : null;
        return '<div class="pto-model-graphviz-hover-title"><div><small>' + esc(edge.edgeType || 'activation') + '</small><strong>' + esc(t.name || edge.tag || 'Tensor') + '</strong></div></div>' +
          (dims ? '<p>形状 <code>' + esc(t.shape) + '</code> · ' + esc(t.dtype || 'float32') + ' · ' + fmtBytes(dims.bytes) + '</p>' : '') +
          '<p style="color:var(--text-tertiary);font-size:11px">' + esc(edge.source) + ' → ' + esc(edge.target) + '</p>';
      },
      onSelect: function (info) {
        if (info.source !== 'graph') return;
        var picked = info.nodeId ? graph.nodeById[info.nodeId] : null;
        if (picked && picked.logical) {
          if (state.opts.onLogicalSelect) state.opts.onLogicalSelect(picked.logical, info.nodeId);
        } else if (info.nodeId && info.nodeId.indexOf('op-') === 0) {
          var idx = +info.nodeId.slice(3);
          if (!isNaN(idx)) state.opts.onSelect(idx);
        } else if (info.nodeId && info.nodeId.indexOf('fpn-conv') === 0) {
          state.opts.onFusedSelect('FusedConvBNAct · ' + info.nodeId.replace('fpn-', ''));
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
        render(!state.userMoved);
        state.opts.onGraphChange();
      },
      onRepeatInstanceChange: function (info) {
        state.backboneStage = info.instanceIndex;
        render(true);
      }
    });
    state.svg = state.controller.svg;
    global.PtoModelGraphvizCapsule.apply(state.mount, graph);
    state.mount.querySelectorAll('.opv-pass-ir-capsule-node[data-node-id]').forEach(function (g) {
      var n = graph.nodeById[g.getAttribute('data-node-id')];
      if (n && n.sp != null) {
        var s = state.opts.getSyncPoints()[n.sp];
        if (s) g.setAttribute('data-lv', state.opts.evaluate(s).level);
      } else if (n && n.fused && state.opts.mode() === 'compare' && !state.opts.getGraphSpec().mixed) {
        g.setAttribute('data-lv', 'bad');
      }
    });
    applyHeatmapOverlay();
    applyCausePath();
    if (!prev) requestAnimationFrame(fitGraph);
    updateZoomReadout();
  }

  function fitGraph() {
    if (!state.controller || !state.graph) return;
    var r = state.mount.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var widthZoom = (r.width - 20) / state.graph.width;
    var bottomInset = 38;
    var heightZoom = (r.height - bottomInset - 10) / state.graph.height;
    var narrow = r.width < 520;
    var zoom = narrow
      ? Math.max(0.62, Math.min(1.0, heightZoom))
      : Math.max(0.42, Math.min(1.0, widthZoom, heightZoom));
    var contentW = state.graph.width * zoom;
    var contentH = state.graph.height * zoom;
    state.controller.setTransform({
      zoom: zoom,
      tx: narrow ? 16 : Math.round((r.width - contentW) / 2),
      ty: Math.max(8, Math.round((r.height - bottomInset - contentH) / 2))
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
      if (state.opts.isActive && !state.opts.isActive()) return;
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
        state.opts.toolbar.querySelectorAll('[data-gact="trace"]').forEach(function (x) { x.setAttribute('aria-pressed', String(state.traceMode)); });
        if (state.traceMode) {
          if (state.collapsed['cl-fpn']) {
            state.collapsed['cl-fpn'] = false;
            state.traceMode = true;
            render(true);
          }
          applyCausePath();
          state.opts.onTrace(true);
          var targetSp = state.opts.getSyncPoints().filter(function (x) { return x.id === '0x203D'; })[0];
          if (targetSp) {
            state.controller.selectNode('op-' + targetSp.i, { source: 'external' });
            requestAnimationFrame(function () { centerNodeSmooth('op-' + targetSp.i); });
          }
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

  global.ReceiptMacroGraph = {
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
    rebuild: function () {
      if (!state.opts.getGraphSpec().specialized && state.traceMode) {
        state.traceMode = false;
        if (state.opts.toolbar) state.opts.toolbar.querySelectorAll('[data-gact="trace"]').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
        if (state.opts.onTrace) state.opts.onTrace(false);
      }
      render(true);
    },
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
      if (!state.controller) return;
      if (state.collapsed['cl-fpn']) { state.collapsed['cl-fpn'] = false; render(true); }
      if (state.graph.nodeById['fpn-conv3']) state.controller.selectNode('fpn-conv3', { source: 'external' });
    },
    selectLogical: function (kind, nodeId) {
      if (!state.controller) return;
      var id = nodeId;
      if (!id) {
        var hit = state.graph.nodes.filter(function (n) { return n.logical === kind; })[0];
        id = hit && hit.id;
      }
      if (id) state.controller.selectNode(id, { source: 'external' });
    },
    selectNodeById: function (nodeId, center) {
      if (!state.controller || !state.graph) return;
      var node = state.graph.nodeById[nodeId];
      if (!node) return;
      var sp = node.sp != null ? node.sp : (node.id.indexOf('op-') === 0 ? parseInt(node.id.slice(3), 10) : null);
      if (sp != null && !isNaN(sp)) {
        var changed = expandForSp(state.opts.getSyncPoints()[sp]);
        if (changed) render(true);
      }
      state.controller.selectNode(node.id, { source: 'external' });
      if (center) ensureVisible(node.id);
    },
    clear: function () {
      if (state.controller) { state.controller.destroy(); state.controller = null; }
      state.userMoved = false;
      if (state.mount) state.mount.innerHTML = '';
    },
    setColorMode: function (mode) { state.colorMode = mode; render(true); },
    setCause: function (nodeId) { state.causeNodeId = nodeId; render(true); if (nodeId) ensureVisible(nodeId); },
    clearCause: function () { state.causeNodeId = null; },
    fit: function () { if (state.controller) fitGraph(); },
    refreshTheme: function () { if (state.controller) render(true); }
  };
})(window);
