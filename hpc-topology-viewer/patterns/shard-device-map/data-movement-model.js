/* data-movement-model.js —— 跨视图数据契约（11 字段）+ 硬件代际适配 + MoE EP Token Dispatch 样例轨迹
   ------------------------------------------------------------------------------------------------
   为什么单独一层：拓扑（空间）与泳道（时间）原来各算各的——集群图知道 rank 落在哪块板，泳道知道第几段
   在跑 1F1B，单卡页知道显存里压着哪几块，但三处没有同一个对象 id，点一处另一处接不上。这一层把「同一件事」
   写成一条记录：一颗卡、一个 core、一个算子、一个 tensor、一个 endpoint、一条 link，各自带 id 与起止时间。

   证据口径（§19 的原则，写进数据里而不是只写在文档里）：
     · configured —— 从配置 / 公式算出来的（EP 组、落位、链路级别）。物理线只说明「可达」，不说明「正在传」。
     · measured   —— 真实 profiler / kernel trace 采到的。当前没有接，样例数据里一条也没有。
     · derived    —— 由样例模型推出来的（带宽、耗时、瓶颈归属）。页面对这类数字明确标「样例模型」。
     · demo-model —— 本文件的数值全是这一类；真实接入时只换 rankTrace() 的来源，字段与前端不动。

   硬件代际（feedback「我理解核心是 mte 拓扑和 urma 拓扑」）：
     · ascend950   跨卡 = URMA（EID / Jetty / Doorbell / Port / UMMU，RTP·CTP 可靠传输）+ UB_MEM；
                   片内 = CANN 9.1 的 MTE1 / MTE2 / MTE3 / FixPipe。
     · ascend910   跨卡 = HCCS / RoCE + HCCL；**不套 URMA 对象**（910 上没有 Jetty / Doorbell 这套语义）。
     · a2a3        同上，跨超节点走 RoCE。
   前端只认 profile 里给的跨卡对象名，不把 URMA 硬写死在画法里。

   真实接入点（P2，不改前端）：window.PtoDataMovement.attachSource(fn) —— fn(ctx) 返回与 rankTrace 同形的
   记录；HCCL 拓扑查询用 getRankTopology()，已按 HcclRankGraphGetLayers / GetRanksByLayer 的语义留好形状。
*/
(function () {
  'use strict';

  /* ── 11 字段契约：跨视图唯一标识 ────────────────────────────────────────────
     前端任何一处要指「同一个东西」，只用这些字段，不再各拼各的字符串。start/end 单位 μs，相对一个 step 的起点
     （样例模型里 step 0 就是这一次 MoE Layer 18 的 Token Dispatch）；真实接入时带 profiler 的绝对时间戳与时钟域。 */
  var CONTRACT = [
    'device_id', 'rank_id', 'core_id', 'operator_id', 'tensor_id', 'buffer_id',
    'event_id', 'engine_id', 'endpoint_id', 'link_id', 'start_ts', 'end_ts'
  ];

  var HW_PROFILE = {
    ascend950: {
      id: 'ascend950', label: 'Ascend 950', gen: '950',
      cross: 'URMA', crossFull: 'URMA over UB_MEM',
      transport: ['RTP', 'CTP'],
      endpoints: { eid: 'EID', jetty: 'Jetty', doorbell: 'Doorbell', port: 'Port', iommu: 'UMMU', remoteMem: 'Remote GM (UB_MEM)' },
      /* 只有 950 才有这套逻辑对象；910 / A2-A3 用 HCCS/RoCE，页面上不给 URMA 层，改给 HCCL rank / QP */
      hasUrma: true,
      intraEngines: ['MTE1', 'MTE2', 'MTE3', 'FixPipe'],
      mem: { gm: 'GM · HBM', l2: 'L2', l1: 'L1', ub: 'UB', l0a: 'L0A', l0b: 'L0B', l0c: 'L0C' },
      /* 板内 / Rack 内 / 跨 SuperPoD 的有效带宽量级（GB/s），样例模型用；页面上标 derived */
      bw: { board: 160, rack: 150, sp: 96, cross: 48 },
      ubKb: 256
    },
    ascend910: {
      id: 'ascend910', label: 'Ascend 910B', gen: '910',
      cross: 'HCCS', crossFull: 'HCCS / RoCE · HCCL',
      transport: [],
      endpoints: { rank: 'HCCL Rank', qp: 'QP', remoteMem: 'Remote HBM (RDMA)' },
      hasUrma: false,
      intraEngines: ['MTE1', 'MTE2', 'MTE3', 'FixPipe'],
      mem: { gm: 'GM · HBM', l2: 'L2', l1: 'L1', ub: 'UB', l0a: 'L0A', l0b: 'L0B', l0c: 'L0C' },
      bw: { board: 96, rack: 56, sp: 28, cross: 14 },
      ubKb: 192
    },
    a2a3: {
      id: 'a2a3', label: 'Atlas A2 / A3', gen: '910',
      cross: 'RoCE', crossFull: 'RoCE · HCCL',
      transport: [],
      endpoints: { rank: 'HCCL Rank', qp: 'QP', remoteMem: 'Remote HBM (RDMA)' },
      hasUrma: false,
      intraEngines: ['MTE1', 'MTE2', 'MTE3', 'FixPipe'],
      mem: { gm: 'GM · HBM', l2: 'L2', l1: 'L1', ub: 'UB', l0a: 'L0A', l0b: 'L0B', l0c: 'L0C' },
      bw: { board: 64, rack: 32, sp: 20, cross: 12.5 },
      ubKb: 192
    }
  };

  /* 4 类典型瓶颈（用例 A–D，反馈「多级泳道和拓扑要能一起回答是哪一段慢」）。
     root 是这一页唯一的「根因四选一」枚举：远端未到 / 本地搬运慢 / 计算未消费 / 写回阻塞 */
  var SCENARIOS = [
    { id: 'A', short: 'URMA', label: '远端 URMA 传输慢', root: 'remote-wait', desc: '链路拥塞 / 负载不均 → 远端 token 未到，compute 空等' },
    { id: 'B', short: 'MTE2', label: '本地 MTE2 搬运慢', root: 'local-move', desc: '对齐不足 / UB 受压 → DataCopy 拆成多趟' },
    { id: 'C', short: 'SYNC', label: '本地就绪但 Compute 未消费', root: 'compute-idle', desc: 'SetFlag 已到，WaitFlag 迟迟不放（调度 / Sync Stall）' },
    { id: 'D', short: 'MTE3', label: '写回 / 下游 URMA 阻塞', root: 'write-back', desc: 'MTE3 或下游发送队列满 → 结果压在本卡 UB' }
  ];

  function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
  function hx(n) { return (n >>> 0).toString(16).toUpperCase(); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function round1(v) { return Math.round(v * 10) / 10; }
  /* 稳定的小抖动：同一张卡每次刷新同一个数（不是随机，避免读者以为在「实时采样」） */
  function jit(seed, span) { var x = Math.sin(seed * 12.9898) * 43758.5453; return (x - Math.floor(x)) * span; }

  function fmtBytes(b) {
    if (b >= 1 << 30) return round1(b / (1 << 30)) + ' GB';
    if (b >= 1 << 20) return round1(b / (1 << 20)) + ' MB';
    if (b >= 1 << 10) return round1(b / (1 << 10)) + ' KB';
    return b + ' B';
  }
  function fmtUs(us) { return us >= 1000 ? round1(us / 1000) + ' ms' : (us >= 10 ? Math.round(us) : round1(us)) + ' µs'; }
  function fmtGBs(v) { return (v >= 10 ? Math.round(v) : round1(v)) + ' GB/s'; }

  function profile(id) { return HW_PROFILE[id] || HW_PROFILE.ascend950; }

  /* ── Rank → 跨卡拓扑（真实接入点）────────────────────────────────────────────
     现在按 EP 组 + 落位算一份：每个 peer 一条 endpoint → 一级 link。字段按
     HcclRankGraphGetLayers（层级列表）/ HcclRankGraphGetRanksByLayer（每层的邻居）的形状给，
     以后把这两个 API 的结果填进来即可，renderer 不改。 */
  function getRankTopology(ctx, prof) {
    var P = prof || HW_PROFILE.ascend950, peers = ctx.peers || [], out = { local: ctx.rank, layers: [], peers: [] };
    var layerNames = ['board', 'rack', 'sp', 'cross'];
    peers.forEach(function (pr, i) {
      if (pr === ctx.rank) return;
      var q = ctx.physOf ? ctx.physOf(pr) : ctx.phys, lv = q.sp !== ctx.sp ? 3 : q.pod !== ctx.pod ? 2 : q.board !== ctx.board ? 1 : 0;
      out.peers.push({ rank: pr, level: layerNames[lv], levelIdx: lv, endpoint_id: 'EID-0x' + hx(0x1a00 + pr), link_id: 'UB-P' + ((pr % 8) + 1) });
    });
    layerNames.forEach(function (name, lv) {
      var rs = out.peers.filter(function (p) { return p.levelIdx === lv; }).map(function (p) { return p.rank; });
      if (rs.length) out.layers.push({ layer: name, peers: rs, bw: P.bw[name] });
    });
    return out;
  }

  /* ── 样例轨迹 ────────────────────────────────────────────────────────────────
     ctx = { rank, world, tp, cp, dp, ep, pp, peers, physOf?, board, pod, sp, slot, layers }
     所有耗时都按「一个 μb 的 MoE Layer 18 Token Dispatch → Expert Compute → Combine」这一段给，
     不是实测；页面统一标 sample。 */
  function rankTrace(ctx, scenId) {
    var scen = SCENARIOS.filter(function (s) { return s.id === scenId; })[0] || SCENARIOS[0];
    var prof = profile(ctx.profile || 'ascend950'), r = +ctx.rank || 0;
    var peers = (ctx.peers || []).slice();
    var phys = { board: ctx.board != null ? ctx.board : Math.floor(r / 8), pod: ctx.pod != null ? ctx.pod : Math.floor(r / 64), sp: ctx.sp != null ? ctx.sp : Math.floor(r / 1024), slot: ctx.slot != null ? ctx.slot : r % 8 };
    var layers = ctx.layers || 61;

    /* Token Dispatch 体积：每个 rank 每个 μb 的 token 数 × hidden × 2B × top-k，分给 EP 组里其余 15 个 peer。
       全部当 bf16；页面上写清「按 topk / hidden 推出来的字节数」，不当实测。 */
    var tokens = ctx.tokens || 2048, hidden = ctx.hidden || 4096, topk = ctx.topk || 4;
    var totalBytes = tokens * hidden * 2 * topk;
    var peerCount = Math.max(1, peers.length - 1);
    var perPeer = Math.round(totalBytes / peerCount);

    var local = {
      eid: '0x' + hx(0x1a00 + r), jetty: 'J' + pad(8 + (r % 24), 2), doorbell: 'DB' + (r % 4),
      port: 'P' + ((r % 8) + 1), ummu: 'UMMU-' + pad(phys.board % 32, 2), transport: 'CTP'
    };

    /* 每段基准耗时（µs）：URMA 发送 = 字节 / 带宽 + 排队；MTE2/MTE3 = 搬运量 / 片内带宽；compute = 固定量级 */
    var lv = 0, bw = prof.bw.board;
    var ops = [];
    peers.forEach(function (pr, i) {
      if (pr === r) return;
      var q = ctx.physOf ? ctx.physOf(pr) : null;
      var lv9 = q ? (q.sp !== phys.sp ? 3 : q.pod !== phys.pod ? 2 : q.board !== phys.board ? 1 : 0) : 0;
      var b = prof.bw[lv9 === 3 ? 'cross' : lv9 === 2 ? 'sp' : lv9 === 1 ? 'rack' : 'board'];
      var tx = perPeer / (b * 1e9) * 1e6;                              // µs
      var queue = 6 + jit(r + pr, 8) + (scen.root === 'remote-wait' ? 60 + jit(pr, 90) : 0);
      var skew = scen.root === 'remote-wait' ? 1.35 + jit(pr * 3, .9) : 1 + jit(pr * 3, .15);
      ops.push({
        peer_rank: pr, peer_eid: '0x' + hx(0x1a00 + pr), peer_board: q ? q.board : Math.floor(pr / 8),
        level: ['board', 'rack', 'sp', 'cross'][lv9], bytes: perPeer, kind: 'Write',
        /* 10.39（任务书 P1-9）：传输语义分档——板内是 RTP（无连接、无排队队列），出板才排队走 CTP。
           URMA 层的弧按它区分（RTP 实线 / CTP 双线），原来全写 CTP，板内那几根的画法是错的 */
        bw_gbs: round1(b / skew), queue_us: Math.round(queue), tx_us: Math.round(tx * skew), transport: lv9 === 0 ? 'RTP' : 'CTP'
      });
      lv = Math.max(lv, lv9);
    });
    var urmaBytes = perPeer * ops.length;
    var urmaQueue = ops.reduce(function (a, o) { return a + o.queue_us; }, 0) / Math.max(1, ops.length);
    var urmaTx = ops.reduce(function (a, o) { return a + o.tx_us; }, 0) / Math.max(1, ops.length);
    var urmaSpan = Math.max.apply(null, ops.map(function (o) { return o.queue_us + o.tx_us; }).concat([1]));

    var ubKb = prof.ubKb;
    var ubUsed = Math.round(ubKb * (scen.root === 'local-move' ? 0.94 : 0.68 + jit(r, .08)));
    var align = scen.root === 'local-move' ? '128 B（需 512 B）' : '512 B';
    var mte2Busy = scen.root === 'local-move' ? 208 + jit(r, 30) : 42 + jit(r, 9);
    var computeBusy = 168 + jit(r, 14);
    var mte3Busy = scen.root === 'write-back' ? 226 + jit(r, 34) : 38 + jit(r, 8);
    var syncGap = scen.root === 'compute-idle' ? 132 + jit(r, 26) : 0;
    var remoteWait = scen.root === 'remote-wait' ? urmaSpan : 0;

    /* 时间轴：0 起点 = Dispatch 开始。URMA 收数 → MTE2 搬进 UB → Vector/Cube → MTE3 写回 → 下游 URMA。
       段与段之间留 grow/shrink，瓶颈段单独标 tone（页面上只给这一段上状态色）。 */
    var t = 0, timeline = [];
    function push(layer, engine, label, kind, dur, tone, note, extra) {
      var ev = {
        layer: layer, engine: engine, label: label, kind: kind, start_ts: Math.round(t * 10) / 10, end_ts: Math.round((t + dur) * 10) / 10,
        tone: tone || '', note: note || ''
      };
      if (extra) for (var k in extra) ev[k] = extra[k];
      timeline.push(ev); t += dur; return ev;
    }
    /* L3 通信：URMA 收（远端 token 到本卡 GM） */
    push('L3', 'URMA', 'Remote Tokens In', 'urma-rx', Math.max(24, urmaSpan + remoteWait * 0.2), remoteWait ? 'warn' : '',
      remoteWait ? '远端 ' + ops.length + ' 个 peer 的 token 未按预期到达：排队 ' + fmtUs(urmaQueue) + '，最长 ' + fmtUs(urmaSpan) : ops.length + ' 个 peer · ' + fmtBytes(urmaBytes));
    /* L4 搬运：MTE2 */
    var mte2 = push('L4', 'MTE2', 'GM → UB', 'move', mte2Busy, scen.root === 'local-move' ? 'warn' : '',
      scen.root === 'local-move' ? 'DataCopy 对齐 ' + align + '，拆 ' + Math.ceil(mte2Busy / 46) + ' 趟，UB 占用 ' + Math.round(ubUsed / ubKb * 100) + '%' : '1 趟 · ' + align,
      { tensor_id: 'tok.dispatch.r' + r, buffer_id: 'ub.' + (r % 4) });
    if (syncGap) push('L4', 'Sync', 'SetFlag → WaitFlag', 'sync', syncGap, 'warn', '数据已就绪，WaitFlag 未放行：调度 / Sync Stall', { engine_id: 'MTE2→AIC' });
    var cmp = push('L4', 'Vector/Cube', 'Expert GEMM + SwiGLU', 'compute', computeBusy, scen.root === 'compute-idle' ? 'warn' : '',
      scen.root === 'compute-idle' ? 'Compute 空转 ' + fmtUs(syncGap) : 'Cube/Vector 交替');
    var mte3 = push('L4', 'MTE3', 'UB → GM', 'move', mte3Busy, scen.root === 'write-back' ? 'warn' : '', scen.root === 'write-back' ? '下游发送队列满，结果压在本卡 UB' : '1 趟 · 512 B', { tensor_id: 'tok.combine.r' + r, buffer_id: 'ub.' + (r % 4) });
    push('L3', 'URMA', 'Combine Out', 'urma-tx', Math.max(18, urmaTx), scen.root === 'write-back' ? 'warn' : '',
      '回程 ' + fmtBytes(urmaBytes) + (scen.root === 'write-back' ? ' · 下游发送队列满' : ' · ' + ops.length + ' 个 peer'));
    var stepUs = t;

    var bottleneck = scen.root === 'remote-wait' ? { stage: 'URMA', who: '远端 URMA 传输慢', at: timeline[0] }
      : scen.root === 'local-move' ? { stage: 'MTE2', who: '本地搬运慢（对齐 / UB 容量）', at: mte2 }
      : scen.root === 'compute-idle' ? { stage: 'SYNC', who: 'Compute 未消费（Sync Stall）', at: timeline[2] }
      : { stage: 'MTE3', who: '写回 / 下游阻塞', at: mte3 };
    /* 卡片「归属」直接显示根因枚举（remote-wait / local-move / compute-idle / write-back），
       和四选一根因一一对应；who 是人话版，放悬停 */
    bottleneck.root = scen.root;

    var engines = [
      { engine_id: 'MTE2', label: 'GM → UB', busy_us: Math.round(mte2Busy + (scen.root === 'local-move' ? 0 : 0)), stall_us: scen.root === 'local-move' ? Math.round(mte2Busy * .38) : 0, bytes: urmaBytes, align: align, state: scen.root === 'local-move' ? 'stall' : 'busy' },
      { engine_id: 'MTE1', label: 'L1 → L0A/L0B', busy_us: Math.round(computeBusy * .22), stall_us: 0, bytes: Math.round(urmaBytes * .8), align: '512 B', state: 'busy' },
      { engine_id: 'FixPipe', label: 'L0C → UB/L1', busy_us: Math.round(computeBusy * .18), stall_us: 0, bytes: Math.round(urmaBytes * .5), align: '512 B', state: 'busy' },
      { engine_id: 'MTE3', label: 'UB → GM', busy_us: Math.round(mte3Busy), stall_us: scen.root === 'write-back' ? Math.round(mte3Busy * .44) : 0, bytes: urmaBytes, align: align, state: scen.root === 'write-back' ? 'stall' : 'busy' }
    ];
    var tensors = [
      { tensor_id: 'tok.dispatch.r' + r, name: 'Dispatch Tokens', bytes: urmaBytes, buffer: 'GM → UB', engine: 'MTE2', align: align, start_ts: mte2.start_ts, end_ts: mte2.end_ts },
      { tensor_id: 'tok.combine.r' + r, name: 'Combine Out', bytes: urmaBytes, buffer: 'UB → GM', engine: 'MTE3', align: '512 B', start_ts: mte3.start_ts, end_ts: mte3.end_ts }
    ];
    /* 片上还有两段搬运，不走 step 的顺序链（它们与 compute 并行）：MTE1 在 compute 起点供数、FixPipe 在 compute 末尾取结果。
       单独补进 timeline，通道时序图里 L1 → L0 与 L0C → UB 两行才不是空的；start/end 都在 compute 的窗口里，不改变 step 总时长。 */
    timeline.push({ layer: 'L4', engine: 'MTE1', label: 'L1 → L0A/L0B', kind: 'move',
      start_ts: Math.round(cmp.start_ts * 10) / 10, end_ts: Math.round((cmp.start_ts + engines[1].busy_us) * 10) / 10, tone: '', note: 'Cube 输入搬运，与 compute 前半段并行' });
    timeline.push({ layer: 'L4', engine: 'FixPipe', label: 'L0C → UB', kind: 'move',
      start_ts: Math.round(Math.max(cmp.start_ts, cmp.end_ts - engines[2].busy_us) * 10) / 10, end_ts: Math.round(cmp.end_ts * 10) / 10, tone: '', note: 'Cube 累加结果取走，写回 UB / L1' });
    timeline.sort(function (a, b) { return a.start_ts - b.start_ts; });

    return {
      rank: r, device_id: 'npu-' + pad(r, 4), profile: prof, scenario: scen, phys: phys, layers: layers,
      contract: {
        device_id: 'npu-' + pad(r, 4), rank_id: r, core_id: 'aic-' + (r % 20),
        operator_id: 'moe.L18.dispatch', tensor_id: 'tok.dispatch.r' + r, buffer_id: 'ub.' + (r % 4),
        event_id: 'evt-' + pad(r, 4) + '-' + scen.id, engine_id: bottleneck.stage === 'SYNC' ? 'AIC' : bottleneck.stage,
        endpoint_id: 'EID-' + local.eid, link_id: 'UB-P' + ((r % 8) + 1),
        start_ts: 0, end_ts: Math.round(stepUs * 10) / 10,
        mapping_type: 'derived', confidence: 'sample', source: 'demo-model'
      },
      local: local,
      urma: {
        bytes: urmaBytes, bw_gbs: round1(prof.bw[lv === 3 ? 'cross' : lv === 2 ? 'sp' : lv === 1 ? 'rack' : 'board']),
        avg_queue_us: Math.round(urmaQueue), avg_tx_us: Math.round(urmaTx), span_us: Math.round(urmaSpan),
        peers: ops.length, ops: ops, level: ['board', 'rack', 'sp', 'cross'][lv]
      },
      mte: { ub_kb: ubKb, ub_used_kb: ubUsed, engines: engines, tensors: tensors, align: align },
      timeline: timeline,
      bottleneck: bottleneck,
      step_us: Math.round(stepUs * 10) / 10,
      evidence: {
        topology: 'configured', timing: 'demo-model', urma: 'derived',
        note: '拓扑按配置 / EP 组公式算（configured）；耗时、带宽、Stall 是样例模型（demo-model），页面标 sample，不当实测'
      }
    };
  }

  /* 真实数据接入：fn(ctx) 返回与 rankTrace 同形的对象；没接时走样例模型 */
  var SOURCE = null;
  function attachSource(fn) { SOURCE = typeof fn === 'function' ? fn : null; }
  function trace(ctx, scenId) {
    if (SOURCE) { try { var t = SOURCE(ctx, scenId); if (t && t.timeline) return t; } catch (e) {} }
    return rankTrace(ctx, scenId);
  }

  window.PtoDataMovement = {
    CONTRACT: CONTRACT, HW_PROFILE: HW_PROFILE, SCENARIOS: SCENARIOS,
    profile: profile, scenario: function (id) { return SCENARIOS.filter(function (s) { return s.id === id; })[0] || SCENARIOS[0]; },
    getRankTopology: getRankTopology, rankTrace: rankTrace, trace: trace, attachSource: attachSource,
    fmtBytes: fmtBytes, fmtUs: fmtUs, fmtGBs: fmtGBs
  };
})();
