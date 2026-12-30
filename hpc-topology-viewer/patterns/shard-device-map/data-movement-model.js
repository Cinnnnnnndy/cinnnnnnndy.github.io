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
      id: 'ascend950', label: 'Ascend 950DT', gen: '950',
      cross: 'URMA', crossFull: 'URMA over UB_MEM',
      transport: ['RTP', 'CTP'],
      endpoints: { eid: 'EID', jetty: 'Jetty', doorbell: 'Doorbell', port: 'Port', iommu: 'UMMU', remoteMem: 'Remote GM (UB_MEM)' },
      /* 只有 950 才有这套逻辑对象；910 / A2-A3 用 HCCS/RoCE，页面上不给 URMA 层，改给 HCCL rank / QP */
      hasUrma: true,
      intraEngines: ['MTE1', 'MTE2', 'MTE3', 'FixPipe'],
      mem: { gm: 'GM · HiZQ 2.0', l2: 'L2', l1: 'L1', ub: 'UB', l0a: 'L0A', l0b: 'L0B', l0c: 'L0C' },
      /* 10.43：按 Atlas 950 SuperPoD / 950DT 架构白皮书第 3 章 & atlas-950-explorer-v2（ascend-lab-3d 校验版）校准：
         整机 96 GB HiZQ 2.0（最高 144 GB，4 模块，带宽最高 4 TB/s）；单核局部存储 L1 512 KB · L0A/L0B 各 64 KB · L0C 256 KB · UB 合计 512 KB（2×256 KB） */
      gmGb: 96, gmMaxGb: 144, gmType: 'HiZQ 2.0', gmBw: '4 TB/s',
      l0cKb: 256, ubKb: 512,
      rackSpecs: { npusPerRack: 64, nodesPerRack: 8, npusPerNode: 8, rackMemGb: 6144, rackBw: '64 × 1.68 TB/s 双向', planes: 8, a5L2PerPlane: 2, specL2PerPlane: 4 },
      /* 板内 / Rack 内 / 跨 SuperPoD 的有效带宽量级（GB/s），样例模型用；页面上标 derived */
      bw: { board: 160, rack: 150, sp: 96, cross: 48 }
    },
    ascend910: {
      id: 'ascend910', label: 'Ascend 910B', gen: '910',
      cross: 'HCCS', crossFull: 'HCCS / RoCE · HCCL',
      transport: [],
      endpoints: { rank: 'HCCL Rank', qp: 'QP', remoteMem: 'Remote HBM (RDMA)' },
      hasUrma: false,
      intraEngines: ['MTE1', 'MTE2', 'MTE3', 'FixPipe'],
      mem: { gm: 'GM · HBM', l2: 'L2', l1: 'L1', ub: 'UB', l0a: 'L0A', l0b: 'L0B', l0c: 'L0C' },
      gmGb: 64, gmMaxGb: 64, gmType: 'HBM', gmBw: '1.6 TB/s',
      l0cKb: 128, ubKb: 192,
      bw: { board: 96, rack: 56, sp: 28, cross: 14 }
    },
    a2a3: {
      id: 'a2a3', label: 'Atlas A2 / A3', gen: '910',
      cross: 'RoCE', crossFull: 'RoCE · HCCL',
      transport: [],
      endpoints: { rank: 'HCCL Rank', qp: 'QP', remoteMem: 'Remote HBM (RDMA)' },
      hasUrma: false,
      intraEngines: ['MTE1', 'MTE2', 'MTE3', 'FixPipe'],
      mem: { gm: 'GM · HBM', l2: 'L2', l1: 'L1', ub: 'UB', l0a: 'L0A', l0b: 'L0B', l0c: 'L0C' },
      gmGb: 64, gmMaxGb: 64, gmType: 'HBM', gmBw: '1.6 TB/s',
      l0cKb: 128, ubKb: 192,
      bw: { board: 64, rack: 32, sp: 20, cross: 12.5 }
    }
  };

  /* 4 类典型瓶颈（用例 A–D，反馈「多级泳道和拓扑要能一起回答是哪一段慢」）。
     root 是这一页唯一的「根因四选一」枚举：远端未到 / 本地搬运慢 / 计算未消费 / 写回阻塞 */
  var SCENARIOS = [
    /* short 不用 URMA 字样——910/A2-A3 按钮上会原样显示；desc/label 里的 URMA 由前端按 profile.cross 替换 */
    { id: 'A', short: '远端', label: '远端 URMA 传输慢', root: 'remote-wait', desc: '链路拥塞 / 负载不均 → 远端 token 未到，compute 空等' },
    { id: 'B', short: 'MTE2', label: '本地 MTE2 搬运慢', root: 'local-move', desc: '对齐不足 / UB 受压 → DataCopy 拆成多趟' },
    { id: 'C', short: 'SYNC', label: '本地就绪但 Compute 未消费', root: 'compute-idle', desc: 'SetFlag 已到，WaitFlag 迟迟不放（调度 / Sync Stall）' },
    { id: 'D', short: 'MTE3', label: '写回 / 下游 URMA 阻塞', root: 'write-back', desc: 'MTE3 或下游发送队列满 → 结果压在本卡 UB' }
  ];

  /* 10.40：三类算子形态——体现「不是所有算子都同时经过 MTE 与 URMA」 */
  var OP_MODES = [
    { id: 'moe', short: 'MoE EP', label: 'MoE EP Dispatch（双瓶颈）', desc: 'MTE + URMA 同时出现；用例 A–D 锁在 moe.L18.dispatch' },
    { id: 'rmsnorm', short: 'RMSNorm', label: 'RMSNorm（纯片内 MTE）', desc: '仅片内搬运与计算，跨卡 URMA 退隐不制造噪音' },
    { id: 'remote-kv', short: 'KV Read', label: 'Remote KV Read（纯跨卡）', desc: '远端访存主导，不强行归因本地 MTE Stall' }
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
    var opMode = (ctx.opMode && OP_MODES.filter(function (m) { return m.id === ctx.opMode; })[0]) || OP_MODES[0];
    var prof = profile(ctx.profile || 'ascend950'), r = +ctx.rank || 0;
    var peers = (ctx.peers || []).slice();
    /* rmsnorm：不造跨卡 peer 流量；remote-kv：保留 peers 但 MTE 不标 stall */
    if (opMode.id === 'rmsnorm') peers = [r];
    var phys = { board: ctx.board != null ? ctx.board : Math.floor(r / 8), pod: ctx.pod != null ? ctx.pod : Math.floor(r / 64), sp: ctx.sp != null ? ctx.sp : Math.floor(r / 1024), slot: ctx.slot != null ? ctx.slot : r % 8 };
    var layers = ctx.layers || 61;

    /* Token Dispatch 体积：每个 rank 每个 μb 的 token 数 × hidden × 2B × top-k，分给 EP 组里其余 15 个 peer。
       全部当 bf16；页面上写清「按 topk / hidden 推出来的字节数」，不当实测。 */
    var tokens = ctx.tokens || 2048, hidden = ctx.hidden || 4096, topk = ctx.topk || 4;
    var totalBytes = tokens * hidden * 2 * topk;
    var peerCount = Math.max(1, peers.length - 1);
    var perPeer = Math.round(totalBytes / peerCount);

    /* 10.40.1：rootEff 必须在 peers.forEach 之前——remote-kv 用例 B/C 的 queue/skew 要跟 rootEff=remote-wait 一致 */
    var rootEff = scen.root;
    if (opMode.id === 'rmsnorm' && (rootEff === 'remote-wait' || rootEff === 'write-back')) rootEff = 'local-move';
    if (opMode.id === 'remote-kv' && (rootEff === 'local-move' || rootEff === 'compute-idle')) rootEff = 'remote-wait';

    /* 10.40：非 URMA 档位严禁泄漏 CTP/RTP——910B 用 HCCS、A2/A3 用 RoCE；950 才有 RTP/CTP */
    var txLocal = prof.hasUrma ? 'CTP' : (prof.cross || 'HCCS');
    var local = {
      eid: '0x' + hx(0x1a00 + r), jetty: 'J' + pad(8 + (r % 24), 2), doorbell: 'DB' + (r % 4),
      port: 'P' + ((r % 8) + 1), ummu: 'UMMU-' + pad(phys.board % 32, 2), transport: txLocal,
      port_type: prof.hasUrma ? 'UB' : (prof.id === 'a2a3' ? 'RoCE' : 'HCCS'),
      mr: { id: 'MR-' + pad(r % 64, 2), perms: 'RW', bytes: 0 }
    };

    /* 每段基准耗时（µs）：先滤掉本卡再用连续 idx 分配 access，避免丢掉 Notify/Read */
    var lv = 0, bw = prof.bw.board;
    var ops = [];
    var remotePeers = peers.filter(function (pr) { return pr !== r; });
    remotePeers.forEach(function (pr, idx) {
      var q = ctx.physOf ? ctx.physOf(pr) : null;
      var lv9 = q ? (q.sp !== phys.sp ? 3 : q.pod !== phys.pod ? 2 : q.board !== phys.board ? 1 : 0) : 0;
      var b = prof.bw[lv9 === 3 ? 'cross' : lv9 === 2 ? 'sp' : lv9 === 1 ? 'rack' : 'board'];
      var tx = perPeer / (b * 1e9) * 1e6;
      var queue = 6 + jit(r + pr, 8) + (rootEff === 'remote-wait' ? 60 + jit(pr, 90) : 0);
      var skew = rootEff === 'remote-wait' ? 1.35 + jit(pr * 3, .9) : 1 + jit(pr * 3, .15);
      /* 10.40.1：remote-kv 以 Read 主导；其它形态 Write 为主，末条 Read、首条 Notify */
      var access;
      if (opMode.id === 'remote-kv') access = idx === 0 ? 'Notify' : 'Read';
      else access = (idx === remotePeers.length - 1) ? 'Read' : (idx === 0 ? 'Notify' : 'Write');
      ops.push({
        peer_rank: pr, peer_eid: '0x' + hx(0x1a00 + pr), peer_board: q ? q.board : Math.floor(pr / 8),
        level: ['board', 'rack', 'sp', 'cross'][lv9], bytes: access === 'Notify' ? 0 : perPeer, kind: access,
        bw_gbs: round1(b / skew), queue_us: Math.round(queue), tx_us: Math.round(tx * skew),
        transport: prof.hasUrma ? (lv9 === 0 ? 'RTP' : 'CTP') : (prof.cross || 'HCCS')
      });
      lv = Math.max(lv, lv9);
    });
    var dataOps = ops.filter(function (o) { return o.kind === 'Write' || o.kind === 'Read'; });
    var urmaBytes = dataOps.reduce(function (a, o) { return a + o.bytes; }, 0);
    var urmaQueue = dataOps.reduce(function (a, o) { return a + o.queue_us; }, 0) / Math.max(1, dataOps.length);
    var urmaTx = dataOps.reduce(function (a, o) { return a + o.tx_us; }, 0) / Math.max(1, dataOps.length);
    var urmaSpan = Math.max.apply(null, dataOps.map(function (o) { return o.queue_us + o.tx_us; }).concat([1]));
    local.mr.bytes = urmaBytes;

    var ubKb = prof.ubKb;
    var ubUsed = Math.round(ubKb * (rootEff === 'local-move' ? 0.94 : 0.68 + jit(r, .08)));
    var align = rootEff === 'local-move' ? '128 B（需 512 B）' : '512 B';
    var mte2Busy = opMode.id === 'remote-kv' ? 18 + jit(r, 4) : (rootEff === 'local-move' ? 208 + jit(r, 30) : 42 + jit(r, 9));
    var computeBusy = opMode.id === 'rmsnorm' ? 96 + jit(r, 10) : (opMode.id === 'remote-kv' ? 28 + jit(r, 6) : 168 + jit(r, 14));
    var mte3Busy = opMode.id === 'remote-kv' ? 14 + jit(r, 3) : (rootEff === 'write-back' ? 226 + jit(r, 34) : 38 + jit(r, 8));
    var syncGap = rootEff === 'compute-idle' ? 132 + jit(r, 26) : 0;
    var remoteWait = rootEff === 'remote-wait' ? urmaSpan : 0;

    /* 时间轴：只让 L3/L4 主链路推进 t；L1 在 stepUs 确定后覆写对齐到同一 μs 轴（10.40.1） */
    var t = 0, timeline = [];
    function push(layer, engine, label, kind, dur, tone, note, extra) {
      var ev = {
        layer: layer, engine: engine, label: label, kind: kind, start_ts: Math.round(t * 10) / 10, end_ts: Math.round((t + dur) * 10) / 10,
        tone: tone || '', note: note || ''
      };
      if (extra) for (var k in extra) ev[k] = extra[k];
      timeline.push(ev); t += dur; return ev;
    }
    function overlay(layer, engine, label, kind, start, end, tone, note, extra) {
      var ev = {
        layer: layer, engine: engine, label: label, kind: kind,
        start_ts: Math.round(start * 10) / 10, end_ts: Math.round(end * 10) / 10,
        tone: tone || '', note: note || ''
      };
      if (extra) for (var k in extra) ev[k] = extra[k];
      timeline.push(ev); return ev;
    }
    var opLabel = opMode.id === 'rmsnorm' ? 'RMSNorm' : opMode.id === 'remote-kv' ? 'Remote KV Read' : 'MoE L18: Token Dispatch';
    var opId = opMode.id === 'rmsnorm' ? 'rmsnorm.L18' : opMode.id === 'remote-kv' ? 'attn.kv.remote' : 'moe.L18.dispatch';
    var mte2, cmp, mte3, urmaRxXfer, urmaRxEnd = 0, memEv;
    if (opMode.id !== 'rmsnorm') {
      push('L3', 'URMA', 'Jetty Submit', 'urma-submit', Math.max(4, urmaQueue * 0.15), '',
        'Doorbell ring · ' + ops.length + ' peer', { endpoint_id: 'EID-' + local.eid, link_id: 'UB-P' + ((r % 8) + 1), peers: dataOps.map(function (o) { return o.peer_rank; }) });
      urmaRxXfer = push('L3', 'URMA', 'Transfer', 'urma-xfer', Math.max(16, urmaSpan + remoteWait * 0.2), remoteWait ? 'warn' : '',
        remoteWait ? '远端 ' + dataOps.length + ' peer 未按预期到达 · 排队 ' + fmtUs(urmaQueue) : dataOps.length + ' peer · ' + fmtBytes(urmaBytes),
        { endpoint_id: 'EID-' + local.eid, link_id: 'UB-P' + ((r % 8) + 1), peers: dataOps.map(function (o) { return o.peer_rank; }), levels: dataOps.map(function (o) { return o.level; }) });
      push('L3', 'URMA', 'Completion', 'urma-cq', Math.max(3, urmaQueue * 0.08), '', 'CQ poll · MR ready',
        { endpoint_id: 'EID-' + local.eid, peers: dataOps.map(function (o) { return o.peer_rank; }) });
      memEv = push('L3', 'Memory', 'MR / Remote GM → Local Ready', 'mem', Math.max(6, 10 + jit(r, 4)), '',
        'MR ' + local.mr.id + ' · ' + local.mr.perms + ' · ' + fmtBytes(local.mr.bytes));
      urmaRxEnd = t;
    }
    mte2 = push('L4', 'MTE2', 'GM → UB', 'move', mte2Busy, rootEff === 'local-move' ? 'warn' : '',
      rootEff === 'local-move' ? 'DataCopy 对齐 ' + align + '，拆 ' + Math.ceil(mte2Busy / 46) + ' 趟，UB 占用 ' + Math.round(ubUsed / ubKb * 100) + '%' : '1 趟 · ' + align,
      { tensor_id: (opMode.id === 'rmsnorm' ? 'rms.x.r' : 'tok.dispatch.r') + r, buffer_id: 'ub.' + (r % 4) });
    if (syncGap) push('L4', 'Sync', 'SetFlag → WaitFlag', 'sync', syncGap, 'warn', '数据已就绪，WaitFlag 未放行：调度 / Sync Stall', { engine_id: 'MTE2→AIC' });
    cmp = push('L4', 'Vector/Cube', opMode.id === 'rmsnorm' ? 'RMSNorm Vector' : opMode.id === 'remote-kv' ? 'Attention Score' : 'Expert GEMM + SwiGLU', 'compute', computeBusy, rootEff === 'compute-idle' ? 'warn' : '',
      rootEff === 'compute-idle' ? 'Compute 空转 ' + fmtUs(syncGap) : (opMode.id === 'rmsnorm' ? '纯 Vector' : 'Cube/Vector 交替'));
    mte3 = push('L4', 'MTE3', 'UB → GM', 'move', mte3Busy, rootEff === 'write-back' ? 'warn' : '', rootEff === 'write-back' ? '下游发送队列满，结果压在本卡 UB' : '1 趟 · 512 B', { tensor_id: (opMode.id === 'rmsnorm' ? 'rms.y.r' : 'tok.combine.r') + r, buffer_id: 'ub.' + (r % 4) });
    if (opMode.id !== 'rmsnorm') {
      push('L3', 'URMA', 'Combine Out', 'urma-tx', Math.max(18, urmaTx), rootEff === 'write-back' ? 'warn' : '',
        '回程 ' + fmtBytes(urmaBytes) + (rootEff === 'write-back' ? ' · 下游发送队列满' : ' · ' + dataOps.length + ' 个 peer'),
        { peers: dataOps.map(function (o) { return o.peer_rank; }) });
    }
    var stepUs = t;

    /* 10.40.1：L1 覆写对齐到 L3/L4 实际区间，不推进全局 t */
    if (opMode.id === 'moe') {
      overlay('L1', 'Operator', 'Token Dispatch', 'op', 0, mte2.end_ts, '', opLabel, { operator_id: opId });
      overlay('L1', 'Operator', 'Expert Compute', 'op', cmp.start_ts, cmp.end_ts, '', 'Expert GEMM 窗口', { operator_id: opId });
      overlay('L1', 'Operator', 'Combine', 'op', mte3.start_ts, stepUs, '', 'Token Combine', { operator_id: opId });
    } else if (opMode.id === 'rmsnorm') {
      overlay('L1', 'Operator', 'RMSNorm', 'op', 0, stepUs, '', opLabel, { operator_id: opId });
    } else {
      overlay('L1', 'Operator', 'Remote KV Fetch', 'op', 0, urmaRxEnd || mte2.end_ts, '', opLabel, { operator_id: opId });
      overlay('L1', 'Operator', 'Attention Score', 'op', cmp.start_ts, stepUs, '', 'Attention Score', { operator_id: opId });
    }

    var bottleneck = rootEff === 'remote-wait' ? { stage: prof.cross, who: '远端 ' + prof.cross + ' 传输慢', at: urmaRxXfer || timeline[0] }
      : rootEff === 'local-move' ? { stage: 'MTE2', who: '本地搬运慢（对齐 / UB 容量）', at: mte2 }
      : rootEff === 'compute-idle' ? { stage: 'SYNC', who: 'Compute 未消费（Sync Stall）', at: timeline.filter(function (e) { return e.engine === 'Sync'; })[0] || cmp }
      : { stage: 'MTE3', who: '写回 / 下游阻塞', at: mte3 };
    bottleneck.root = rootEff;

    var engines = [
      { engine_id: 'MTE2', label: 'GM → UB', busy_us: Math.round(mte2Busy), stall_us: rootEff === 'local-move' ? Math.round(mte2Busy * .38) : 0, bytes: Math.max(urmaBytes, 1 << 16), align: align, state: rootEff === 'local-move' ? 'stall' : 'busy' },
      { engine_id: 'MTE1', label: 'L1 → L0A/L0B', busy_us: Math.round(computeBusy * .22), stall_us: 0, bytes: Math.round(Math.max(urmaBytes, 1 << 16) * .8), align: '512 B', state: 'busy' },
      { engine_id: 'FixPipe', label: 'L0C → UB/L1', busy_us: Math.round(computeBusy * .18), stall_us: 0, bytes: Math.round(Math.max(urmaBytes, 1 << 16) * .5), align: '512 B', state: 'busy' },
      { engine_id: 'MTE3', label: 'UB → GM', busy_us: Math.round(mte3Busy), stall_us: rootEff === 'write-back' ? Math.round(mte3Busy * .44) : 0, bytes: Math.max(urmaBytes, 1 << 16), align: align, state: rootEff === 'write-back' ? 'stall' : 'busy' }
    ];
    var tidA = (opMode.id === 'rmsnorm' ? 'rms.x.r' : opMode.id === 'remote-kv' ? 'kv.remote.r' : 'tok.dispatch.r') + r;
    var tidB = (opMode.id === 'rmsnorm' ? 'rms.y.r' : opMode.id === 'remote-kv' ? 'kv.local.r' : 'tok.combine.r') + r;
    var tensors = [
      { tensor_id: tidA, name: opMode.id === 'rmsnorm' ? 'RMSNorm X' : opMode.id === 'remote-kv' ? 'Remote KV' : 'Dispatch Tokens', bytes: Math.max(urmaBytes, 1 << 16), buffer: 'GM → UB', engine: 'MTE2', align: align, start_ts: mte2.start_ts, end_ts: mte2.end_ts },
      { tensor_id: tidB, name: opMode.id === 'rmsnorm' ? 'RMSNorm Y' : opMode.id === 'remote-kv' ? 'Local KV Cache' : 'Combine Out', bytes: Math.max(urmaBytes, 1 << 16), buffer: 'UB → GM', engine: 'MTE3', align: '512 B', start_ts: mte3.start_ts, end_ts: mte3.end_ts }
    ];
    timeline.push({ layer: 'L4', engine: 'MTE1', label: 'L1 → L0A/L0B', kind: 'move',
      start_ts: Math.round(cmp.start_ts * 10) / 10, end_ts: Math.round((cmp.start_ts + engines[1].busy_us) * 10) / 10, tone: '', note: 'Cube 输入搬运，与 compute 前半段并行' });
    timeline.push({ layer: 'L4', engine: 'FixPipe', label: 'L0C → UB', kind: 'move',
      start_ts: Math.round(Math.max(cmp.start_ts, cmp.end_ts - engines[2].busy_us) * 10) / 10, end_ts: Math.round(cmp.end_ts * 10) / 10, tone: '', note: 'Cube 累加结果取走，写回 UB / L1' });
    /* L2：本卡 + top peers（泳道侧拆子行展示；timeline 仍带 peer_rank） */
    var peerRanks = dataOps.slice().sort(function (a, b) { return (b.queue_us + b.tx_us) - (a.queue_us + a.tx_us); });
    var l2Peers = peerRanks.slice(0, 3);
    l2Peers.forEach(function (op, i) {
      var slow = i === 0;
      overlay('L2', 'Rank', 'Rank ' + op.peer_rank + (slow ? ' · straggler' : ''), 'rank', 0, Math.round((op.queue_us + op.tx_us) * 10) / 10,
        slow && rootEff === 'remote-wait' ? 'warn' : '', (slow ? '最慢 peer · ' : '') + fmtBytes(op.bytes) + ' · ' + op.level,
        { peer_rank: op.peer_rank, endpoint_id: 'EID-' + op.peer_eid, link_id: 'UB-P' + ((op.peer_rank % 8) + 1), level: op.level });
    });
    overlay('L2', 'Rank', 'Rank ' + r + ' · self', 'rank', 0, Math.round(Math.max(24, urmaSpan) * 10) / 10, '', '本卡 EP 视角',
      { peer_rank: r, endpoint_id: 'EID-' + local.eid, link_id: 'UB-P' + ((r % 8) + 1) });
    timeline.sort(function (a, b) { return a.start_ts - b.start_ts || (a.layer < b.layer ? -1 : 1); });

    var hops = buildTensorPath({
      r: r, opId: opId, opLabel: opLabel, tid: tidA, tidB: tidB, prof: prof, local: local, mte2: mte2, mte3: mte3, cmp: cmp,
      urmaRx: urmaRxXfer, memEv: memEv, stepUs: stepUs, bytes: Math.max(urmaBytes, 1 << 16), opMode: opMode, hasUrmaHop: opMode.id !== 'rmsnorm',
      timeline: timeline
    });

    return {
      rank: r, device_id: 'npu-' + pad(r, 4), profile: prof, scenario: scen, opMode: opMode.id, opModeMeta: opMode, phys: phys, layers: layers,
      contract: {
        device_id: 'npu-' + pad(r, 4), rank_id: r, core_id: 'aic-' + (r % 20),
        operator_id: opId, tensor_id: tidA, buffer_id: 'ub.' + (r % 4),
        event_id: 'evt-' + pad(r, 4) + '-' + scen.id, engine_id: bottleneck.stage === 'SYNC' ? 'AIC' : bottleneck.stage,
        /* 10.40：非 URMA 档位端点/链路不用 EID/UB-P 字样 */
        endpoint_id: prof.hasUrma ? ('EID-' + local.eid) : ((prof.endpoints.rank || 'HCCL') + '-' + local.eid),
        link_id: prof.hasUrma ? ('UB-P' + ((r % 8) + 1)) : ((prof.cross || 'HCCS') + '-P' + ((r % 8) + 1)),
        start_ts: 0, end_ts: Math.round(stepUs * 10) / 10,
        mapping_type: 'CORRELATED_WITH', confidence: 'sample', source: 'demo-model',
        relation: 'CORRELATED_WITH', relation_note: '样例关联，非因果实测（≠ CAUSED_BY）'
      },
      local: local,
      urma: {
        bytes: urmaBytes, bw_gbs: round1(prof.bw[lv === 3 ? 'cross' : lv === 2 ? 'sp' : lv === 1 ? 'rack' : 'board']),
        avg_queue_us: Math.round(urmaQueue || 0), avg_tx_us: Math.round(urmaTx || 0), span_us: Math.round(urmaSpan || 1),
        peers: dataOps.length, ops: ops, level: ['board', 'rack', 'sp', 'cross'][lv],
        mr: local.mr, port_type: local.port_type
      },
      mte: {
        ub_kb: ubKb, ub_used_kb: ubUsed, l0c_kb: prof.l0cKb || 128,
        gm_gb: prof.gmGb || 64, gm_max_gb: prof.gmMaxGb || prof.gmGb || 64, gm_type: prof.gmType || 'HBM', gm_bw: prof.gmBw || '',
        engines: engines, tensors: tensors, align: align,
        pto_pass: ['Memory Planning', 'Tiling', 'DataCopy', 'Pipeline', 'Sync'],
        l2: { hit_rate: opMode.id === 'rmsnorm' ? 0.82 : 0.61, bypass: opMode.id === 'remote-kv' }
      },
      timeline: timeline,
      tensor_path: hops,
      l2_peers: l2Peers.map(function (o) {
        return { peer_rank: o.peer_rank, end_ts: Math.round((o.queue_us + o.tx_us) * 10) / 10, bytes: o.bytes, level: o.level, queue_us: o.queue_us, tx_us: o.tx_us, peer_eid: o.peer_eid };
      }),
      bottleneck: bottleneck,
      step_us: Math.round(stepUs * 10) / 10,
      evidence: {
        topology: 'configured', timing: 'demo-model', urma: 'derived',
        note: '拓扑按配置 / EP 组公式算（configured）；耗时、带宽、Stall 是样例模型（demo-model），页面标 sample，不当实测。MTE Busy ≠ 带宽利用率；Endpoint 存在 ≠ 正在传输；时间重叠 ≠ 因果关系。'
      }
    };
  }

  /* View B：跨层 Tensor 全数据路径（跳数动态；耗时取自 timeline 实际段） */
  function buildTensorPath(o) {
    var findL = function (layer, engine) {
      var list = o.timeline || [];
      for (var i = 0; i < list.length; i++) if (list[i].layer === layer && (!engine || list[i].engine === engine)) return list[i];
      return null;
    };
    var l1 = findL('L1', 'Operator');
    var opUs = l1 ? (l1.end_ts - l1.start_ts) : (o.stepUs || 0);
    var hops = [
      { id: 'op', title: 'Operator', detail: o.opLabel, obj: o.opId, us: opUs, bytes: o.bytes, focus: 'swim-l1' },
      { id: 'tensor', title: 'Tensor', detail: o.tid, obj: o.tid, us: 0, bytes: o.bytes, focus: 'tensor', tensor_id: o.tid }
    ];
    hops.push({ id: 'src-mte', title: 'Source MTE2 / UB', detail: 'GM → UB', obj: 'MTE2', us: o.mte2 ? (o.mte2.end_ts - o.mte2.start_ts) : 0, bytes: o.bytes, focus: 'mte-engine' });
    if (o.hasUrmaHop) {
      var crossTitle = o.prof.hasUrma
        ? (o.prof.cross + ' (EID·Jetty·Port·Link)')
        : (o.prof.cross + ' (' + (o.prof.endpoints.rank || 'HCCL') + '·' + (o.prof.endpoints.qp || 'QP') + ')');
      var crossDetail = o.prof.hasUrma
        ? ('EID ' + o.local.eid + ' · ' + o.local.jetty + ' · ' + o.local.port)
        : ((o.prof.endpoints.rank || 'HCCL Rank') + ' ' + o.local.eid + ' · ' + (o.prof.endpoints.qp || 'QP') + ' ' + String(o.local.jetty).replace(/^J/, ''));
      hops.push({ id: 'urma', title: crossTitle, detail: crossDetail, obj: o.local.eid, us: o.urmaRx ? (o.urmaRx.end_ts - o.urmaRx.start_ts) : 0, bytes: o.bytes, focus: 'urma' });
      var memUs = o.memEv ? (o.memEv.end_ts - o.memEv.start_ts) : 0;
      hops.push({ id: 'remote', title: o.prof.hasUrma ? 'Remote UMMU / GM' : ('Remote ' + (o.prof.endpoints.remoteMem || 'HBM')), detail: o.local.mr.id + ' · ' + o.local.mr.perms, obj: o.local.mr.id, us: memUs, bytes: o.bytes, focus: 'urma' });
      hops.push({ id: 'dst-mte', title: 'Target MTE2 / UB', detail: '远端落点 → 本卡 UB', obj: 'UB', us: o.mte2 ? (o.mte2.end_ts - o.mte2.start_ts) * 0.4 : 0, bytes: o.bytes, focus: 'mte-mem' });
    } else {
      hops.push({ id: 'l2', title: 'L2 Cache', detail: '命中 / 旁路', obj: 'L2', us: 4, bytes: o.bytes, focus: 'mte-mem' });
      hops.push({ id: 'ub', title: 'UB Buffer', detail: '片内落点', obj: 'UB', us: 2, bytes: o.bytes, focus: 'mte-mem' });
    }
    hops.push({ id: 'compute', title: 'Cube / Vector', detail: o.cmp ? o.cmp.label : 'Compute', obj: 'Vector', us: o.cmp ? (o.cmp.end_ts - o.cmp.start_ts) : 0, bytes: o.bytes, focus: 'mte-mem' });
    hops.push({ id: 'mte3', title: 'MTE3 / Combine', detail: 'UB → GM', obj: 'MTE3', us: o.mte3 ? (o.mte3.end_ts - o.mte3.start_ts) : 0, bytes: o.bytes, focus: 'mte-engine', tensor_id: o.tidB });
    return hops;
  }

  /* 真实数据接入：fn(ctx) 返回与 rankTrace 同形的对象；没接时走样例模型 */
  var SOURCE = null;
  function attachSource(fn) { SOURCE = typeof fn === 'function' ? fn : null; }
  function trace(ctx, scenId) {
    if (SOURCE) { try { var t = SOURCE(ctx, scenId); if (t && t.timeline) return t; } catch (e) {} }
    return rankTrace(ctx, scenId);
  }

  window.PtoDataMovement = {
    CONTRACT: CONTRACT, HW_PROFILE: HW_PROFILE, SCENARIOS: SCENARIOS, OP_MODES: OP_MODES,
    profile: profile, scenario: function (id) { return SCENARIOS.filter(function (s) { return s.id === id; })[0] || SCENARIOS[0]; },
    opMode: function (id) { return OP_MODES.filter(function (m) { return m.id === id; })[0] || OP_MODES[0]; },
    getRankTopology: getRankTopology, rankTrace: rankTrace, trace: trace, attachSource: attachSource,
    buildTensorPath: buildTensorPath, fmtBytes: fmtBytes, fmtUs: fmtUs, fmtGBs: fmtGBs
  };
})();
