/* mte-stage.js —— 单卡层的「片内 MTE 数据搬运拓扑」（反馈「我理解核心是 mte 拓扑和 urma 拓扑」）
   ------------------------------------------------------------------------------------------
   这张图只回答一个问题：这一颗 NPU 的一个 Core 里，数据从 GM 进来、经过谁、又从哪里出去，现在卡在哪一段。

   画法（黑白灰 + 铜色只给「正在搬的那条路」+ 状态色只给瓶颈段）：
     · 存储层级按代际取名字（HW_PROFILE.mem）：GM → L2 → L1 / UB → L0A / L0B / L0C；
     · 搬运与计算引擎：MTE2（GM→L1/UB）、MTE1（L1→L0A/L0B）、Cube / Vector、FixPipe（L0C→UB）、MTE3（UB→GM）；
       GM 画在右侧、片内画在左侧，右进左出——与「远端 token 从 URMA 进来、结果再经 URMA 出去」同一个方向；
     · 同步边（SetFlag / WaitFlag）走最上面一条独立的轨，不横穿任何存储块；Sync Stall 标在这条上；
     · 底部按通道铺时间轴（URMA / MTE2 / MTE1·FixPipe / Vector·Cube / MTE3），瓶颈那一段上状态色。

   数据：window.PtoDataMovement.rankTrace()。数值是样例模型（页面标 sample）；真实接 profiler 后只换数据源，
   这里不读任何全局变量，也不写宿主状态——点选通过 onPick 交回 pattern.js。
*/
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var D = null;
  function dm() { return D || (D = window.PtoDataMovement); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* 版式：1140×740 的固定画布（xMidYMid meet，随窗口缩放）。片内在左、GM 在右，两条跨边界通道上下分开 */
  var V = { W: 1140, H: 740 };

  /* sub 允许传数组：窄框里「忙时 / 字节数」分两行摆，硬挤一行会被右边的 GM 块盖掉 */
  function engBox(x, y, w, h, id, name, sub, state, pick) {
    var on = pick && pick.kind === 'engine' && pick.id === id ? ' is-pick' : '';
    var st = state === 'stall' ? ' is-stall' : '';
    var lines = Array.isArray(sub) ? sub : [sub];
    return '<g class="mte-eng' + on + st + '" data-mte="engine" data-id="' + id + '" role="button" tabindex="0" aria-label="' + name + '">'
      + '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="5"/>'
      + '<text class="mte-eng-n" x="' + (x + 10) + '" y="' + (y + 18) + '">' + name + '</text>'
      + lines.map(function (t, i) { return '<text class="mte-eng-s" x="' + (x + 10) + '" y="' + (y + 31 + i * 12) + '">' + t + '</text>'; }).join('')
      + '<title>' + name + (lines.length ? ' · ' + esc(lines.join(' · ')) : '') + '</title></g>';
  }
  /* 10.40.1：可视细线 + 宽透明命中层，解决 1.2px 几乎点不中 */
  function flow(d, pathId, cls) {
    return '<g class="mte-flow-g" data-mte="path" data-id="' + pathId + '" role="button" tabindex="0">'
      + '<path class="mte-flow-hit" d="' + d + '"/>'
      + '<path class="mte-flow' + (cls ? ' ' + cls : '') + '" d="' + d + '" marker-end="url(#mte-arrow)"/>'
      + '</g>';
  }
  function lbl(x, y, t, cls, anchor) { return '<text class="' + (cls || 'mte-l') + '" x="' + x + '" y="' + y + '"' + (anchor ? ' text-anchor="' + anchor + '"' : '') + '>' + t + '</text>'; }
  /* 引擎 / mem / path / ev 双向匹配：点引擎亮对应时序条与相关路径；点时序条亮引擎+路径 */
  function matchEv(pick, e) {
    if (!pick || !e) return false;
    if (pick.kind === 'ev' && pick.id === e.label) return true;
    if (pick.kind === 'engine') {
      if (pick.id === 'SYNC') return e.engine === 'Sync';
      return e.engine === pick.id;
    }
    if (pick.kind === 'mem' && pick.id === 'Vector') return e.engine === 'Vector/Cube' || e.engine === 'AIC';
    if (pick.kind === 'path') {
      var m = PATH_META[pick.id];
      return m && (e.engine === m.engine || (m.engine === 'Vector/Cube' && (e.engine === 'Vector/Cube' || e.engine === 'AIC')));
    }
    return false;
  }
  var PATH_META = {
    'l1-mte1': { src: 'L1', dst: 'MTE1', engine: 'MTE1', bytesKey: 'mte1' },
    'mte1-l0a': { src: 'MTE1', dst: 'L0A', engine: 'MTE1', bytesKey: 'mte1' },
    'mte1-l0b': { src: 'MTE1', dst: 'L0B', engine: 'MTE1', bytesKey: 'mte1' },
    'l0a-cube': { src: 'L0A', dst: 'Cube', engine: 'Vector/Cube', bytesKey: 'mte1' },
    'l0b-cube': { src: 'L0B', dst: 'Cube', engine: 'Vector/Cube', bytesKey: 'mte1' },
    'cube-l0c': { src: 'Cube', dst: 'L0C', engine: 'Vector/Cube', bytesKey: 'compute' },
    'l0c-fixpipe': { src: 'L0C', dst: 'FixPipe', engine: 'FixPipe', bytesKey: 'fixpipe' },
    'fixpipe-ub': { src: 'FixPipe', dst: 'UB', engine: 'FixPipe', bytesKey: 'fixpipe' },
    'vec-ub': { src: 'Vector', dst: 'UB', engine: 'Vector/Cube', bytesKey: 'compute' },
    'ub-vec': { src: 'UB', dst: 'Vector', engine: 'Vector/Cube', bytesKey: 'compute' },
    'gm-mte2': { src: 'GM', dst: 'MTE2', engine: 'MTE2', bytesKey: 'mte2' },
    'mte2-l1': { src: 'MTE2', dst: 'L1', engine: 'MTE2', bytesKey: 'mte2' },
    'mte2-ub': { src: 'MTE2', dst: 'UB', engine: 'MTE2', bytesKey: 'mte2' },
    'ub-mte3': { src: 'UB', dst: 'MTE3', engine: 'MTE3', bytesKey: 'mte3' },
    'mte3-gm': { src: 'MTE3', dst: 'GM', engine: 'MTE3', bytesKey: 'mte3' },
    'gm-l2': { src: 'GM', dst: 'L2', engine: 'MTE2', bytesKey: 'mte2' },
    'l2-mte2': { src: 'L2', dst: 'MTE2', engine: 'MTE2', bytesKey: 'mte2' }
  };
  function pathHot(pick, pathId) {
    if (!pick) return '';
    if (pick.kind === 'path' && pick.id === pathId) return ' is-hot';
    var m = PATH_META[pathId]; if (!m) return '';
    if (pick.kind === 'engine' && (pick.id === m.engine || (pick.id === 'SYNC' && false))) return ' is-hot';
    if (pick.kind === 'mem' && (pick.id === m.src || pick.id === m.dst)) return ' is-hot';
    if (pick.kind === 'ev') {
      /* ev 在宿主已映射为 engine/mem，这里兜底：若仍带 label 则按 PATH_META.engine 对 */
      return '';
    }
    /* 点引擎后亮相关铜线：MTE2/MTE3 原有；扩展到所有引擎相关 path */
    if (pick.kind === 'engine' && pick.id === m.engine) return ' is-hot';
    if (pick.kind === 'mem' && pick.id === 'Vector' && m.engine === 'Vector/Cube') return ' is-hot';
    return '';
  }

  /* 时间轴：5 条通道。X 按 step_us 归一；事件来自 trace.timeline（L3 / L4），映射到通道 */
  var CH = [
    { id: 'URMA', label: 'URMA', match: function (e) { return e.engine === 'URMA'; } },
    { id: 'MTE2', label: 'MTE2', match: function (e) { return e.engine === 'MTE2'; } },
    { id: 'MTE1', label: 'MTE1 · FixPipe', match: function (e) { return e.engine === 'MTE1' || e.engine === 'FixPipe'; } },
    { id: 'COMP', label: 'Vector · Cube', match: function (e) { return e.engine === 'Vector/Cube' || e.engine === 'Sync' || e.engine === 'AIC'; } },
    { id: 'MTE3', label: 'MTE3', match: function (e) { return e.engine === 'MTE3'; } }
  ];

  function render(el, o) {
    if (!el) return;
    var t = o.trace, prof = t.profile, pick = o.pick || null, sc = t.scenario;
    /* 10.39（任务书 P1-8）：点选闭环——存储块（mem）原来没有 is-pick 态（只有 engine / tensor 有），
       选中一个块只有描边变化那一套里漏了它；统一一个 pk()，每个节点都补上 */
    var pk = function (kind, id) { return pick && pick.kind === kind && pick.id === id ? ' is-pick' : ''; };
    /* 10.40：时序条高亮匹配当前 pick 对应的通道/引擎（不只 kind==='ev'） */
    var pkEv = function (e) { return matchEv(pick, e) ? ' is-pick' : ''; };
    var scen = (dm() && dm().SCENARIOS) || [];
    var fmtB = dm().fmtBytes, fmtU = dm().fmtUs;
    var ubPct = Math.round(t.mte.ub_used_kb / t.mte.ub_kb * 100);
    var b = t.bottleneck;
    var coord = 'Board ' + t.phys.board + ' · Slot ' + t.phys.slot + ' · ' + (o.coord || '');
    var ph = function (id, base) { return pathHot(pick, id) || (base || ''); };

    /* ── 头部：哪张卡、哪个用例、证据口径 ── */
    var hd = '<div class="mte-hd">'
      + '<div class="mte-hd-l"><b>片内 MTE 数据搬运拓扑</b>'
      + '<span class="mte-hd-sub">' + esc(t.device_id) + ' · ' + esc(coord) + ' · ' + esc(prof.label) + ' · ' + esc(prof.cross) + ' 跨卡</span></div>'
      + '<div class="mte-hd-r">'
      + '<span class="mte-lg" title="铜色 = 这一步正在搬的通道；灰色 = 片上常驻的通路"><i></i>在搬</span>'
      + '<span class="mte-scen">' + ((dm().OP_MODES) || []).map(function (m) {
        return '<button type="button" class="mte-sb' + (m.id === (t.opMode || 'moe') ? ' is-on' : '') + '" data-mte="op" data-id="' + m.id + '" title="' + esc(m.desc) + '">' + esc(m.short) + '</button>';
      }).join('') + '</span>'
      + '<span class="mte-scen">' + scen.map(function (s) {
        return '<button type="button" class="mte-sb' + (s.id === sc.id ? ' is-on' : '') + '" data-mte="scen" data-id="' + s.id + '" title="' + esc(s.desc) + '">' + s.id + ' · ' + esc(s.short) + '</button>';
      }).join('') + '</span>'
      + '<span class="mte-ev" title="' + esc(t.evidence.note) + '">' + esc(String(b.who).replace(/URMA/g, prof.cross)) + ' · sample</span>'
      + '</div></div>';

    /* ── 版式锚点（一处定义，线跟着块走）── */
    var chip = { x: 24, y: 56, w: 736, h: 430 };
    var L1 = { x: 598, y: 108, w: 142, h: 72 };
    var M1 = { x: 506, y: 132, w: 86, h: 34 };
    var L0A = { x: 382, y: 104, w: 104, h: 34 };
    var L0B = { x: 382, y: 152, w: 104, h: 34 };
    var CU = { x: 250, y: 100, w: 104, h: 88 };
    var L0C = { x: 124, y: 100, w: 104, h: 88 };
    var FP = { x: 124, y: 206, w: 104, h: 32 };
    var UB = { x: 382, y: 282, w: 300, h: 150 };
    var VE = { x: 124, y: 282, w: 232, h: 150 };
    var GM = { x: 876, y: 120, w: 220, h: 300 };
    /* 10.40：L2 Cache 置于 GM 与 MTE2 之间 */
    var L2 = { x: 780, y: 220, w: 84, h: 56 };
    var E2 = { x: 780, y: 156, w: 84, h: 48 }, E3 = { x: 780, y: 386, w: 84, h: 48 };
    var hideUrma = !!(t.opMode && t.opMode === 'rmsnorm');
    var ptoPass = (t.mte && t.mte.pto_pass) || ['Memory Planning', 'Tiling', 'DataCopy', 'Pipeline', 'Sync'];

    var svg = '<svg class="mte-svg" viewBox="0 0 ' + V.W + ' ' + V.H + '" preserveAspectRatio="xMidYMid meet" xmlns="' + NS + '">'
      + '<defs>'
      + '<marker id="mte-arrow" viewBox="-4 -4 8 8" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto"><path d="M-4,-2.2 L0,0 L-4,2.2" fill="none" stroke="currentColor" stroke-width="1.1"/></marker>'
      + '</defs>'
      + '<rect class="mte-chip" x="' + chip.x + '" y="' + chip.y + '" width="' + chip.w + '" height="' + chip.h + '" rx="10"/>'
      + lbl(44, 80, 'AI Core · 片上', 'mte-zone')
      + lbl(chip.x + chip.w - 16, 80, esc(prof.gen === '950' ? 'CANN 9.1 MTE' : 'CANN MTE'), 'mte-zone', 'end')

      /* 存储层级 */
      + '<g class="mte-mem">'
      + '<g class="mte-node' + pk('mem', 'L1') + '" data-mte="mem" data-id="L1"><rect x="' + L1.x + '" y="' + L1.y + '" width="' + L1.w + '" height="' + L1.h + '" rx="5"/>'
      + lbl(L1.x + 12, L1.y + 24, 'L1 · 512 KB') + lbl(L1.x + 12, L1.y + 44, 'MTE2 落点 / MTE1 取数', 'mte-sub') + lbl(L1.x + 12, L1.y + 62, '3 路 bank · 512 B 对齐', 'mte-sub')
      + '<title>L1：MTE2 自 GM 搬入的第一站；MTE1 从这里取数去 L0A/L0B</title></g>'
      + '<g class="mte-node' + pk('mem', 'L0A') + '" data-mte="mem" data-id="L0A"><rect x="' + L0A.x + '" y="' + L0A.y + '" width="' + L0A.w + '" height="' + L0A.h + '" rx="4"/>' + lbl(L0A.x + 12, L0A.y + 22, 'L0A · 64 KB') + '</g>'
      + '<g class="mte-node' + pk('mem', 'L0B') + '" data-mte="mem" data-id="L0B"><rect x="' + L0B.x + '" y="' + L0B.y + '" width="' + L0B.w + '" height="' + L0B.h + '" rx="4"/>' + lbl(L0B.x + 12, L0B.y + 22, 'L0B · 64 KB') + '</g>'
      + '<g class="mte-node' + pk('mem', 'Cube') + '" data-mte="mem" data-id="Cube"><rect x="' + CU.x + '" y="' + CU.y + '" width="' + CU.w + '" height="' + CU.h + '" rx="5"/>'
      + lbl(CU.x + 12, CU.y + 24, 'Cube') + lbl(CU.x + 12, CU.y + 44, 'MMAD') + lbl(CU.x + 12, CU.y + 62, 'L0A × L0B', 'mte-sub') + lbl(CU.x + 12, CU.y + 80, '→ L0C', 'mte-sub') + '</g>'
      + '<g class="mte-node' + pk('mem', 'L0C') + '" data-mte="mem" data-id="L0C"><rect x="' + L0C.x + '" y="' + L0C.y + '" width="' + L0C.w + '" height="' + L0C.h + '" rx="5"/>'
      + lbl(L0C.x + 12, L0C.y + 24, 'L0C · ' + (t.mte.l0c_kb || 256) + ' KB') + lbl(L0C.x + 12, L0C.y + 44, 'fp32 累加', 'mte-sub') + lbl(L0C.x + 12, L0C.y + 64, '→ FixPipe', 'mte-sub') + '</g>'
      + '<g class="mte-node mte-fixpie' + pk('engine', 'FixPipe') + '" data-mte="engine" data-id="FixPipe" role="button" tabindex="0"><rect x="' + FP.x + '" y="' + FP.y + '" width="' + FP.w + '" height="' + FP.h + '" rx="4"/>'
      + lbl(FP.x + 12, FP.y + 21, 'FixPipe') + lbl(FP.x + FP.w - 12, FP.y + 21, 'L0C → UB', 'mte-sub', 'end') + '<title>FixPipe：把 L0C 的累加结果搬到 UB / L1</title></g>'
      + '<g class="mte-node' + pk('mem', 'Vector') + '" data-mte="mem" data-id="Vector"><rect x="' + VE.x + '" y="' + VE.y + '" width="' + VE.w + '" height="' + VE.h + '" rx="5"/>'
      + lbl(VE.x + 14, VE.y + 26, 'Vector') + lbl(VE.x + 14, VE.y + 46, 'SwiGLU · token 归一') + lbl(VE.x + 14, VE.y + 64, '↔ UB 直读直写', 'mte-sub') + '</g>'
      /* UB：容量与占用是这张图最该读的一个数 */
      + '<g class="mte-node is-ub' + pk('mem', 'UB') + '" data-mte="mem" data-id="UB"><rect x="' + UB.x + '" y="' + UB.y + '" width="' + UB.w + '" height="' + UB.h + '" rx="6"/>'
      + lbl(UB.x + 14, UB.y + 26, 'UB · ' + t.mte.ub_kb + ' KB') + lbl(UB.x + UB.w - 14, UB.y + 26, ubPct + '% 占用', ubPct > 90 ? 'mte-sub is-warn' : 'mte-sub', 'end')
      + '<rect class="mte-ubbar" x="' + (UB.x + 14) + '" y="' + (UB.y + 36) + '" width="' + (UB.w - 28) + '" height="9" rx="2"/>'
      + '<rect class="mte-ubfill' + (ubPct > 90 ? ' is-warn' : '') + '" x="' + (UB.x + 14) + '" y="' + (UB.y + 36) + '" width="' + ((UB.w - 28) * ubPct / 100) + '" height="9" rx="2"/>'
      + t.mte.tensors.map(function (tn, i) {
        var tw = Math.max(92, (UB.w - 28) / t.mte.tensors.length - 12);
        var tx = UB.x + 14 + i * (tw + 8);
        var step = Math.max(1, t.step_us);
        var lifeX = tx + tw * Math.max(0, Math.min(1, tn.start_ts / step));
        var lifeW = Math.max(6, tw * Math.max(0, Math.min(1, (tn.end_ts - tn.start_ts) / step)));
        if (lifeX + lifeW > tx + tw) lifeW = Math.max(6, tx + tw - lifeX);
        return '<g class="mte-tensor' + (pick && pick.kind === 'tensor' && pick.id === tn.tensor_id ? ' is-pick' : '') + '" data-mte="tensor" data-id="' + esc(tn.tensor_id) + '">'
          + '<rect x="' + tx + '" y="' + (UB.y + 56) + '" width="' + tw + '" height="20" rx="3"/>'
          + '<text x="' + (tx + 6) + '" y="' + (UB.y + 70) + '">' + esc(tn.tensor_id.split('.')[1] || tn.name) + '</text>'
          /* 10.40.1：生命周期条夹在当前 tensor 宽 tw 内，暗底槽 + clamp 高亮条 */
          + '<rect class="mte-life-bg" x="' + tx + '" y="' + (UB.y + 80) + '" width="' + tw + '" height="4" rx="1"/>'
          + '<rect class="mte-life" x="' + lifeX + '" y="' + (UB.y + 80) + '" width="' + lifeW + '" height="4" rx="1"/>'
          + '<title>' + esc(tn.name) + ' · ' + fmtB(tn.bytes) + ' · ' + esc(tn.buffer)
          + '\n生命周期 ' + fmtU(tn.start_ts) + ' → ' + fmtU(tn.end_ts) + ' · 点开查看跨层全数据路径</title></g>';
      }).join('')
      + lbl(UB.x + 14, UB.y + 100, '在飞 tensor · ' + fmtB((t.urma.bytes || (t.mte.tensors[0] && t.mte.tensors[0].bytes) || 0)) + ' · 对齐 ' + esc(t.mte.align), 'mte-sub' + (t.mte.align.indexOf('128') === 0 ? ' is-warn' : ''))
      + lbl(UB.x + 14, UB.y + 116, 'PyPTO · ' + ptoPass.slice(0, 3).join(' / '), 'mte-sub')
      + lbl(UB.x + 14, UB.y + 132, ptoPass.slice(3).join(' / ') + ' · MTE2→UB→MTE3', 'mte-sub')
      + '<title>UB：' + ubPct + '% 占用（' + t.mte.ub_used_kb + ' / ' + t.mte.ub_kb + ' KB）</title></g>'
      + '</g>'

      /* 片内通路（灰）与正在搬的那几条（铜）——15+ 条均带 data-path，可点 */
      + '<g class="mte-flows">'
      + flow('M' + (L1.x - 6) + ',' + (L1.y + 30) + ' H' + (M1.x + M1.w + 6), 'l1-mte1', ph('l1-mte1'))
      + flow('M' + (M1.x - 6) + ',' + (M1.y + 18) + ' H' + (L0A.x + L0A.w + 10) + ' V' + (L0A.y + L0A.h / 2) + ' H' + (L0A.x + L0A.w + 4), 'mte1-l0a', ph('mte1-l0a'))
      + flow('M' + (M1.x - 6) + ',' + (M1.y + 18) + ' H' + (L0A.x + L0A.w + 18) + ' V' + (L0B.y + L0B.h / 2) + ' H' + (L0B.x + L0B.w + 4), 'mte1-l0b', ph('mte1-l0b'))
      + flow('M' + (L0A.x - 6) + ',' + (L0A.y + L0A.h / 2) + ' H' + (CU.x + CU.w + 6), 'l0a-cube', ph('l0a-cube'))
      + flow('M' + (L0B.x - 6) + ',' + (L0B.y + L0B.h / 2) + ' H' + (CU.x + CU.w + 6), 'l0b-cube', ph('l0b-cube'))
      + flow('M' + (CU.x - 6) + ',' + (CU.y + CU.h / 2) + ' H' + (L0C.x + L0C.w + 6), 'cube-l0c', ph('cube-l0c'))
      + flow('M' + (L0C.x + L0C.w / 2) + ',' + (L0C.y + L0C.h + 6) + ' V' + (FP.y - 2), 'l0c-fixpipe', ph('l0c-fixpipe'))
      + flow('M' + (FP.x + FP.w / 2) + ',' + (FP.y + FP.h + 6) + ' V264 H' + (UB.x + 44) + ' V' + (UB.y - 2), 'fixpipe-ub', ph('fixpipe-ub'))
      + flow('M' + (VE.x + VE.w + 6) + ',' + (VE.y + 48) + ' H' + (UB.x - 6), 'vec-ub', ph('vec-ub'))
      + flow('M' + (UB.x - 6) + ',' + (VE.y + 96) + ' H' + (VE.x + VE.w + 6), 'ub-vec', ph('ub-vec'))
      /* 跨边界：GM → L2 → MTE2 → L1/UB；MTE3 → GM */
      + flow('M' + (GM.x - 6) + ',' + (E2.y + 22) + ' H' + (E2.x + E2.w + 6), 'gm-mte2', 'is-copper' + ph('gm-mte2'))
      + flow('M' + (E2.x - 6) + ',' + (E2.y + 22) + ' H752 V' + (L1.y + 36) + ' H' + (L1.x + L1.w + 6), 'mte2-l1', 'is-copper' + ph('mte2-l1'))
      + flow('M752,' + (E2.y + 40) + ' V' + (UB.y - 20) + ' H' + (UB.x + UB.w - 24) + ' V' + (UB.y - 4), 'mte2-ub', 'is-copper' + ph('mte2-ub'))
      + flow('M' + (UB.x + UB.w + 6) + ',' + (E3.y + 22) + ' H' + (E3.x - 6), 'ub-mte3', 'is-copper' + ph('ub-mte3'))
      + flow('M' + (E3.x + E3.w + 6) + ',' + (E3.y + 22) + ' H' + (GM.x - 6), 'mte3-gm', 'is-copper' + ph('mte3-gm'))
      + flow('M' + (GM.x - 6) + ',' + (L2.y + 28) + ' H' + (L2.x + L2.w + 6), 'gm-l2', ph('gm-l2'))
      + flow('M' + (L2.x + L2.w / 2) + ',' + (L2.y - 2) + ' V' + (E2.y + E2.h + 4), 'l2-mte2', ph('l2-mte2'))
      + '</g>'
      + '<g class="mte-node' + pk('mem', 'L2') + '" data-mte="mem" data-id="L2"><rect x="' + L2.x + '" y="' + L2.y + '" width="' + L2.w + '" height="' + L2.h + '" rx="4"/>'
      + lbl(L2.x + 10, L2.y + 22, 'L2') + lbl(L2.x + 10, L2.y + 40, '命中/旁路', 'mte-sub')
      + '<title>L2 Cache：GM 与 MTE2 之间；命中则旁路 HBM 直读，未命中走 GM→L2→MTE2（样例口径）</title></g>'

      /* 同步边：最上面一条独立轨（SetFlag / WaitFlag），不横穿存储块 */
      + '<g class="mte-sync' + (t.timeline.some(function (e) { return e.engine === 'Sync'; }) ? ' is-stall' : '') + pk('engine', 'SYNC') + '" data-mte="engine" data-id="SYNC" role="button" tabindex="0">'
      + '<path d="M752,' + (E2.y + 8) + ' V88 H' + (CU.x + 40) + ' V' + (CU.y - 4) + '" marker-end="url(#mte-arrow)"/>'
      + '<rect x="' + (CU.x + 130) + '" y="74" width="150" height="24" rx="4"/>'
      + '<text x="' + (CU.x + 205) + '" y="90" text-anchor="middle">SetFlag · WaitFlag</text>'
      + '<title>同步边：搬运完成 → SetFlag → 计算侧 WaitFlag 放行</title></g>'

      /* 引擎块 */
      + engBox(E2.x, E2.y, E2.w, E2.h, 'MTE2', 'MTE2', t.mte.engines[0] ? [fmtU(t.mte.engines[0].busy_us), fmtB(t.mte.engines[0].bytes)] : [], t.mte.engines[0] && t.mte.engines[0].state === 'stall' ? 'stall' : '', pick)
      + engBox(E3.x, E3.y, E3.w, E3.h, 'MTE3', 'MTE3', t.mte.engines[3] ? [fmtU(t.mte.engines[3].busy_us), fmtB(t.mte.engines[3].bytes)] : [], t.mte.engines[3] && t.mte.engines[3].state === 'stall' ? 'stall' : '', pick)
      + engBox(M1.x, M1.y, M1.w, M1.h, 'MTE1', 'MTE1', t.mte.engines[1] ? fmtU(t.mte.engines[1].busy_us) : '', '', pick)

      /* GM（右侧）。10.39（任务书 P1-9）：跨卡这一节按代际取名字——950 是 URMA 的 EID / Jetty / Doorbell /
         Port / UMMU；910 / A2-A3 没有 URMA，换成 profile.endpoints 的 HCCL Rank / QP（HCCS / RoCE） */
      + '<g class="mte-gm' + pk('mem', 'GM') + '" data-mte="mem" data-id="GM"><rect x="' + GM.x + '" y="' + GM.y + '" width="' + GM.w + '" height="' + GM.h + '" rx="8"/>'
      + lbl(GM.x + 16, GM.y + 28, esc((prof.mem && prof.mem.gm) || 'GM · HBM'))
      + lbl(GM.x + 16, GM.y + 48, esc((t.mte.gm_gb || 96) + ' GB' + (t.mte.gm_max_gb > t.mte.gm_gb ? ' (最高 ' + t.mte.gm_max_gb + ' GB)' : '') + (t.mte.gm_bw ? ' · ' + t.mte.gm_bw : '')), 'mte-sub')
      + '<line x1="' + (GM.x + 16) + '" y1="' + (GM.y + 62) + '" x2="' + (GM.x + GM.w - 16) + '" y2="' + (GM.y + 62) + '"/>'
      + lbl(GM.x + 16, GM.y + 88, '远端写入（' + esc(prof.cross) + '）', 'mte-sub')
      + lbl(GM.x + 16, GM.y + 110, fmtB(t.urma.bytes) + ' · ' + t.urma.peers + ' 个 peer')
      + lbl(GM.x + 16, GM.y + 138, '本卡写回（MTE3）', 'mte-sub')
      + lbl(GM.x + 16, GM.y + 160, fmtB(t.mte.tensors[1] ? t.mte.tensors[1].bytes : 0))
      + '<line x1="' + (GM.x + 16) + '" y1="' + (GM.y + 180) + '" x2="' + (GM.x + GM.w - 16) + '" y2="' + (GM.y + 180) + '"/>'
      + (hideUrma
        ? lbl(GM.x + 16, GM.y + 204, '纯片内算子 · 无跨卡传输', 'mte-sub')
          + lbl(GM.x + 16, GM.y + 226, 'RMSNorm · 不经 ' + esc(prof.cross), 'mte-sub')
        : lbl(GM.x + 16, GM.y + 204, esc(prof.cross) + ' · ' + t.local.transport + ' · ' + dm().fmtGBs(t.urma.bw_gbs))
          + (prof.hasUrma
            ? lbl(GM.x + 16, GM.y + 226, 'EID ' + t.local.eid + ' · Jetty ' + t.local.jetty, 'mte-sub')
            + lbl(GM.x + 16, GM.y + 246, 'Doorbell ' + t.local.doorbell + ' · Port ' + t.local.port + ' · ' + esc(t.local.port_type || 'UB'), 'mte-sub')
            + lbl(GM.x + 16, GM.y + 266, 'UMMU · MR ' + esc(t.local.mr && t.local.mr.id || '') + ' · ' + esc(t.urma.level) + ' 级', 'mte-sub')
            : lbl(GM.x + 16, GM.y + 226, (prof.endpoints.rank || 'HCCL Rank') + ' ' + t.local.eid, 'mte-sub')
            + lbl(GM.x + 16, GM.y + 246, (prof.endpoints.qp || 'QP') + ' ' + t.local.jetty.replace(/^J/, '') + ' · ' + esc(t.urma.level) + ' 级', 'mte-sub')))
      + '<title>GM：跨卡访问的落点。远端经 ' + esc(prof.cross) + ' 写进来，本卡结果经 MTE3 写回后再由 ' + esc(prof.cross) + ' 发走</title></g>';

    /* ── 时间轴 ── */
    var AX = { x: 112, y: 520, w: 1000, h: 130 };
    var T = Math.max(1, t.step_us);
    var xOf = function (us) { return AX.x + (us / T) * AX.w; };
    svg += '<g class="mte-tl">' + lbl(24, AX.y - 12, 'Step 内时序（µs）', 'mte-zone');
    for (var k = 0; k <= 4; k++) {
      var us = T * k / 4, gx = xOf(us);
      svg += '<line class="mte-grid" x1="' + gx + '" y1="' + AX.y + '" x2="' + gx + '" y2="' + (AX.y + AX.h) + '"/>'
        + lbl(gx, AX.y + AX.h + 16, Math.round(us) + ' µs', 'mte-sub', k === 0 ? 'start' : k === 4 ? 'end' : 'middle');
    }
    CH.forEach(function (ch, i) {
      var ry = AX.y + 10 + i * 24;
      /* 通道名按代际换（10.39）：引擎名在 trace 里统一叫 URMA，显示名用 profile.cross（950 URMA / 910 HCCS / A2-A3 RoCE） */
      svg += lbl(AX.x - 14, ry + 12, ch.id === 'URMA' ? prof.cross : ch.label, 'mte-tl-l', 'end');
      svg += '<line class="mte-grid" x1="' + AX.x + '" y1="' + (ry + 16) + '" x2="' + (AX.x + AX.w) + '" y2="' + (ry + 16) + '"/>';
      if (hideUrma && ch.id === 'URMA') {
        svg += lbl(AX.x + 8, ry + 12, '（纯片内 · 跨卡通道退隐）', 'mte-sub');
        return;
      }
      t.timeline.filter(ch.match).forEach(function (e) {
        var x1 = xOf(e.start_ts), x2 = Math.max(x1 + 2, xOf(e.end_ts));
        var hot = b.at && b.at.label === e.label;
        svg += '<g class="mte-ev' + (e.tone === 'warn' ? ' is-warn' : '') + (hot ? ' is-bn' : '') + pkEv(e) + '" data-mte="ev" data-id="' + esc(e.label) + '">'
          + '<rect x="' + x1 + '" y="' + ry + '" width="' + (x2 - x1) + '" height="16" rx="3"/>'
          + (x2 - x1 > 64 ? '<text x="' + (x1 + 6) + '" y="' + (ry + 11) + '">' + esc(e.engine === 'URMA' ? prof.cross : e.engine) + '</text>' : '')
          + '<title>' + esc(e.label) + ' · ' + fmtU(e.start_ts) + ' → ' + fmtU(e.end_ts) + (e.note ? '\n' + esc(e.note) : '') + '</title></g>';
      });
    });
    svg += '</g>';

    /* 瓶颈一句话 */
    svg += '<g class="mte-bn"><rect x="' + AX.x + '" y="680" width="' + AX.w + '" height="30" rx="5"/>'
      + lbl(AX.x + 14, 700, '瓶颈 · ' + esc(b.who) + '：' + esc(sc.desc.replace(/URMA/g, prof.cross)) + '　（' + fmtU(t.step_us) + ' / step · 样例模型）', 'mte-bn-t')
      + '</g>';

    svg += '</svg>';
    el.innerHTML = hd + '<div class="mte-wrap">' + svg + '</div>';

    el.onclick = function (ev) {
      var n = ev.target.closest('[data-mte]'); if (!n) return;
      var kind = n.getAttribute('data-mte'), id = n.getAttribute('data-id');
      if (kind === 'scen') { o.onScenario && o.onScenario(id); return; }
      if (kind === 'op') { o.onOpMode && o.onOpMode(id); return; }
      /* 10.39（任务书 P1-8）：时间线事件条（ev）也交给宿主——原来 return 掉，事件条点了没反应。
         事件本身没有对应块，宿主（pattern.js）把它映射到所在通道的引擎 / 存储块 / URMA 逻辑层 */
      o.onPick && o.onPick(kind, id);
    };
    el.onkeydown = function (ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      var n = ev.target.closest('[data-mte][role="button"]'); if (!n) return;
      ev.preventDefault(); el.onclick({ target: n });
    };
  }

  window.PtoMteStage = { render: render, PATH_META: PATH_META };
})();
