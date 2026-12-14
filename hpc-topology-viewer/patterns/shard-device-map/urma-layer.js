/* urma-layer.js —— 板 / 集群视图上的「URMA 逻辑访问面」叠层
   ----------------------------------------------------------------------------
   为什么单独一层：板视图现在画的是物理布线（板内 fullmesh、出板 Clos、L1 → SW2、RoCE 出框），
   它回答「哪些口连着」，不回答「这一次算子实际在谁和谁之间搬了多少」。选中一颗 NPU 时把它的物理出线
   全铺成铜色，读者很容易读成「这些线都在传」——反馈里那句「这一看就都没互联」有一半是这么来的。

   这一层只画逻辑对象与实际活跃的那条路：
     · 本卡：EID / Jetty / Doorbell / Port / UMMU（按代际取名字，910 上换成 HCCL Rank / QP）；
     · 对端：按 Board 聚合（集群层）或逐 peer 画（板层），每个目标标 Remote GM 与字节数；
     · 线型区分传输语义：RTP 实线、CTP 双线；原子 / 通知这类没有数据量的只给一个端点标记，不画线；
     · 没有实测证据的边在悬停里写明「配置拓扑（非实测路径）」，页脚也标一次。

   它只画，不改宿主状态；点对端通过 onPick 交回 pattern.js（同一次 showTier2）。
*/
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs) { var n = document.createElementNS(NS, tag); for (var k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]); return n; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* 铜迹线材质：与 ep-copper.js 同一套色（选中通信链路的既有材质），这里用一条渐变 + 细高光 */
  function defs(uid) {
    var g = el('g', { 'class': 'urma-defs' });
    g.innerHTML = '<defs>'
      + '<linearGradient id="' + uid + '-cop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C58B65"/><stop offset=".45" stop-color="#B97B54"/><stop offset="1" stop-color="#9F623F"/></linearGradient>'
      + '<marker id="' + uid + '-dot" viewBox="-3 -3 6 6" markerWidth="6" markerHeight="6" markerUnits="userSpaceOnUse"><circle r="1.5" fill="#D8A381"/></marker>'
      + '</defs>';
    return g;
  }

  function pickOn(g, onPick) {
    /* 10.40：单击 = 聚焦链路（泳道过滤）；双击 = 换选对端卡。detail===2 表示双击 */
    g.addEventListener('click', function (ev) {
      var n = ev.target.closest('[data-peer]'); if (!n || !onPick) return;
      ev.stopPropagation();
      onPick(+n.getAttribute('data-peer'), ev.detail >= 2 ? 'select' : 'focus');
    });
  }

  /* opts = { selected, trace, pos(rank), mode: 'cluster'|'board', onPick(rank), hint }
     pos 返回同一坐标系里的 {x,y,w,h}；返回 null 表示这颗卡不在这一屏（板视图里换到别的板了）
     10.39：整层先在 document 外（detached）建好、最后一次挂上去——原来是先挂载再逐个 appendChild，
     集群层 20+ 个图元每个都触发一次「svg 子树变了」的重排，选中一颗卡重铺一次层就排二十几次 */
  function draw(mount, svg, opts) {
    if (!mount || !svg) return;
    var old = mount.querySelector(':scope > .urma-layer'); if (old) old.remove();
    var layer = el('g', { 'class': 'urma-layer', 'aria-hidden': 'true' });
    var uid = (svg.closest('[id]') ? svg.closest('[id]').id : 'sdm') + '-urma';
    layer.appendChild(defs(uid));
    pickOn(layer, opts.onPick);

    var vb = svg.viewBox.baseVal, T = opts.trace, sel = opts.selected;
    var P = opts.pos(sel);
    /* 10.39：选中格不在这一屏就整个不挂（原来会挂一个只有 defs 的空壳层）。
       画完统一挂载（末尾的 mount.appendChild），这里没有提前返回的空壳要清 */
    if (!P) return;
    var cx = P.x + P.w / 2, cy = P.y + P.h / 2;

    /* 本卡的 URMA 端点：给一块底牌再写字——直接压在格子上时，底下的板框与出线会把 9px 的字吃掉。
       集群层格子只有几个像素高，两行字会横着压住一整排邻居：那里只留一行（EID / Jetty / DB），
       完整字段（Port / UMMU / 队列深度）本来就在右列数据卡里，两处不重复堆。
       底牌按 viewBox 夹住，靠边的那块板也不会把字推出画布。 */
    /* 尺寸单位：这一层跟着画布一起缩放（和板视图里别的标注一致）。
       曾经试过按屏幕像素定（除以 --zk2），但这一层是「画一次、之后靠 transform 缩放」，
       缩放后牌子框不会跟着重算，框大字小，反而更难读；要按屏幕像素就得在每次缩放停手时整层重铺，
       而重铺要重新量一遍格子的 getBBox——代价不值。 */
    var u = 1;
    function tWidth(s) { var w = 0; for (var i = 0; i < s.length; i++) w += s.charCodeAt(i) > 255 ? 9 : 5.4; return w * u; }
    function plate(x, y, lines, cls) {
      var w = Math.max.apply(null, lines.map(tWidth)) + 12 * u, h = lines.length * 11 * u + 8 * u;
      var m4 = 4 * u;
      var gx = Math.max(vb.x + m4, Math.min(vb.x + vb.width - w - m4, x - w / 2));
      var gy = Math.max(vb.y + m4, Math.min(vb.y + vb.height - h - m4, y));
      var g = el('g', { 'class': 'urma-plate' + (cls ? ' ' + cls : '') });
      g.appendChild(el('rect', { x: gx, y: gy, width: w, height: h, rx: 3 * u }));
      lines.forEach(function (s, i) {
        var t = el('text', { x: gx + 6 * u, y: gy + (11 + i * 11) * u });
        t.textContent = s; g.appendChild(t);
      });
      layer.appendChild(g);
      return { x: gx, y: gy, w: w, h: h };
    }
    /* 牌上只留「这是哪颗卡的哪个端点」三样：EID / Jetty / Doorbell。Port 与 UMMU 级、队列深度都在右列
       「URMA · 跨卡」卡里，画布上不重复——板层一排 8 颗格子本来就挤，牌子多一行就压到 CPU/NIC 行。
       10.39（任务书 P1-9）：端点名按代际取——950 是 URMA 的 EID / Jetty / Doorbell；910 / A2-A3 没有
       URMA，跨卡是 HCCS / RoCE，端点按 profile.endpoints 换成 HCCL Rank / QP */
    var prof9 = opts.profile || T.profile || null;
    /* 悬停长句里的「URMA」是数据模型的内部名，显示时按代际换成 profile.cross（同 MTE 页 GM 块 / 数据卡） */
    var X = function (s) { return String(s).replace(/URMA/g, prof9 ? prof9.cross : 'URMA'); };
    var callout = prof9 && !prof9.hasUrma
      ? [(prof9.endpoints.rank || 'HCCL Rank') + ' ' + T.local.eid + ' · ' + (prof9.endpoints.qp || 'QP') + ' ' + String(T.local.jetty).replace(/^J/, '')]
      : ['EID ' + T.local.eid + ' · J' + String(T.local.jetty).replace(/^J/, '')
        + ' · DB' + String(T.local.doorbell).replace(/^DB/, '')];
    /* 牌的高度与对端那条「4.3 MB」的标注同一行：板层一排 8 颗，牌子挂在格子正上方才不压 CPU / NIC 行与出板扇出；
       集群层格子只有几像素高，改挂在格子下面那道板间隙里，靠铜环指认是哪一颗 */
    var board0 = opts.mode === 'board';
    var ly = board0 ? (P.y - 24 * u) : (P.y + P.h + 10 * u);
    var leader = el('path', { 'class': 'urma-leader', d: board0
      ? 'M' + cx + ',' + (P.y - 2 * u) + ' V' + (ly + (callout.length * 11 + 6) * u)
      : 'M' + cx + ',' + (P.y + P.h + 2 * u) + ' V' + ly });
    layer.appendChild(leader);
    plate(cx, ly, callout, 'is-local');
    /* 选中格本身给一圈铜环：集群这一屏格子小，靠环才找得到「这一屏是哪一颗」 */
    layer.appendChild(el('rect', { 'class': 'urma-ring', x: P.x - 2 * u, y: P.y - 2 * u, width: P.w + 4 * u, height: P.h + 4 * u, rx: 1.5 * u }));

    /* 对端：集群层按 board 聚合（15 个 peer 逐个画会糊成一团），板层逐个 peer 画（同一块板上看得清） */
    var fmtB = opts.fmtBytes || function (b) { return b + ' B'; };
    function arc(tx, ty, peer, bytes, level, queueUs, label, title, kind) {
      if (Math.abs(tx - cx) < 1.5 && Math.abs(ty - cy) < 1.5) return;
      /* 曲线：控制点抬高，避开板内 fullmesh 与出板 Clos 的直角走线 */
      var mx = (cx + tx) / 2, my = Math.min(cy, ty) - Math.max(24, Math.abs(tx - cx) * 0.16);
      var isRead = kind === 'Read';
      var near = level === 'board', dd = 'M' + cx + ',' + cy + ' Q' + mx + ',' + my + ' ' + tx + ',' + ty;
      /* 10.40：CTP 双线仅 hasUrma；910/A2-A3 按 HCCL 集合通信边画单线（板内 is-near，出板单弧）
         10.40.1：Read 用虚线区分 Write */
      var useCtp = !!(prof9 && prof9.hasUrma) && !near;
      var bnRemote = T.bottleneck && T.bottleneck.root === 'remote-wait';
      var path = el('path', {
        'class': 'urma-link' + (near ? ' is-near' : '') + (bnRemote ? ' is-warn' : '') + (isRead ? ' is-read' : ''),
        d: dd, 'data-peer': peer
      });
      path.appendChild(el('title', {}));
      path.firstChild.textContent = title;
      layer.appendChild(path);
      if (useCtp && !isRead) layer.appendChild(el('path', { 'class': 'urma-link is-ctp2' + (bnRemote ? ' is-warn' : ''), d: dd, style: 'transform:translateY(' + (2.2 * u) + 'px)' }));
      layer.appendChild(el('circle', { 'class': 'urma-end' + (near ? ' is-near' : '') + (isRead ? ' is-read' : ''), cx: tx, cy: ty, r: (near ? 2.4 : 3.2) * u, 'data-peer': peer }));
      /* 板层不再给每个对端挂「4.3 MB」：一排 8 颗格子本来就挤，字号再小也会压在 rank 号上，
         字节数与带宽都在悬停里（<title>）和右列卡里，画布上只留弧线本身 */
      if (opts.mode === 'board') return;
      var lab = el('text', { 'class': 'urma-lbl is-target' + (near ? '' : ' is-far'), x: tx, y: ty - 7 * u, 'text-anchor': 'middle' });
      lab.textContent = label; layer.appendChild(lab);
    }

    var offBoard = [];
    if (opts.mode === 'board') {
      T.urma.ops.forEach(function (op) {
        /* Atomic / Notify：无数据量，只在本卡端点旁打控制标记，不画粗数据弧 */
        if (op.kind === 'Notify' || op.kind === 'Atomic') {
          var mk = el('circle', { 'class': 'urma-ctrl', cx: cx + 10 * u, cy: cy - 10 * u, r: 3.2 * u, 'data-peer': op.peer_rank });
          mk.appendChild(el('title', {}));
          mk.firstChild.textContent = X(op.kind + ' · peer ' + op.peer_rank + ' · 端点控制（无数据弧）');
          layer.appendChild(mk);
          return;
        }
        var q = opts.pos(op.peer_rank);
        if (!q) { offBoard.push(op); return; }
        arc(q.x + q.w / 2, q.y + q.h / 2, op.peer_rank, op.bytes, op.level, op.queue_us, fmtB(op.bytes),
          X(prof9 ? prof9.cross : 'URMA') + ' ' + op.kind + ' · rank ' + op.peer_rank + ' · ' + fmtB(op.bytes) + ' · ' + op.bw_gbs + ' GB/s'
          + ' · 排队 ' + op.queue_us + ' µs\n' + op.level + ' 级链路 · ' + op.transport + ' · 配置拓扑（非实测路径）', op.kind);
      });
      /* 10.39（任务书 P1-6）：跨出这块板的 peer 原来 push 进 offBoard 就丢了——板视图里 URMA 层
         只画得出「板内那几根」，读者会问「剩下的流量去哪了」。现在按目标 Board 聚合，沿画布下沿
         排一排「出口桩」：肘形线从本卡下落到桩位，桩上写目标 Board · peer 数 · 字节 · 链路级；
         点桩 = 点首个 peer（showTier2 自己会切过去那块板） */
      if (offBoard.length) {
        var obG = {}, obK = [];
        offBoard.forEach(function (op) {
          var k9 = op.peer_board;
          if (!obG[k9]) { obG[k9] = { board: k9, peers: [], bytes: 0, bw: op.bw_gbs, level: op.level, queue: 0 }; obK.push(k9); }
          var g9 = obG[k9]; g9.peers.push(op.peer_rank); g9.bytes += op.bytes; g9.queue += op.queue_us;
          g9.bw = Math.min(g9.bw, op.bw_gbs);
        });
        obK.sort(function (a, b) { return a - b; });
        /* 10.40：sy9 上移预留端牌高度，避免 plate 被下边界 Math.min 顶回上方压住 urma-end 圆点 */
        var plateH = 19 * u, sy9 = vb.y + vb.height - plateH - 10 * u, my9 = sy9 - 26 * u;
        obK.forEach(function (bk, i9) {
          var grp = obG[bk], sx9 = vb.x + vb.width * (i9 + 1) / (obK.length + 1);
          var pw = el('path', { 'class': 'urma-link urma-stub-l' + (T.bottleneck && T.bottleneck.root === 'remote-wait' ? ' is-warn' : ''),
            d: 'M' + cx + ',' + cy + ' V' + my9 + ' H' + sx9 + ' V' + sy9, 'data-peer': grp.peers[0] });
          pw.appendChild(el('title', {}));
          pw.firstChild.textContent = X((prof9 ? prof9.cross : 'URMA') + ' · ' + grp.peers.length + ' peer · ' + fmtB(grp.bytes) + ' · ' + grp.bw + ' GB/s'
            + '\n出板 → 目标 Board ' + bk + ' · ' + grp.level + ' 级链路 · 配置拓扑（非实测路径）'
            + (T.bottleneck && T.bottleneck.root === 'remote-wait' ? '\n当前用例：远端 ' + (prof9 ? prof9.cross : 'URMA') + ' 慢' : ''));
          layer.appendChild(pw);
          layer.appendChild(el('circle', { 'class': 'urma-end', cx: sx9, cy: sy9, r: 2.6 * u, 'data-peer': grp.peers[0] }));
          var sp = plate(sx9, sy9 + 6 * u, ['Board ' + bk + ' · ' + grp.peers.length + ' peer · ' + fmtB(grp.bytes) + ' · ' + grp.level], 'urma-stub');
          layer.lastChild.setAttribute('data-peer', grp.peers[0]);   // 桩也可点（plate 刚 append 的 g 就是 lastChild）
          var st = el('title', {}); st.textContent = pw.firstChild.textContent;
          layer.lastChild.insertBefore(st, layer.lastChild.firstChild);
          void sp;
        });
      }
    } else {
      /* 10.40.1：集群视图同样过滤 Notify/Atomic，控制点画在本卡端牌旁；不混入 0 字节聚合 */
      var groups = {}, order = [], ctrlN = 0;
      T.urma.ops.forEach(function (op) {
        if (op.kind === 'Notify' || op.kind === 'Atomic') {
          var mk2 = el('circle', { 'class': 'urma-ctrl', cx: cx + (10 + ctrlN * 8) * u, cy: cy - 10 * u, r: 3.2 * u, 'data-peer': op.peer_rank });
          mk2.appendChild(el('title', {}));
          mk2.firstChild.textContent = X(op.kind + ' · peer ' + op.peer_rank + ' · 端点控制（无数据弧）');
          layer.appendChild(mk2); ctrlN++; return;
        }
        var k = op.peer_board;
        if (!groups[k]) { groups[k] = { board: k, peers: [], bytes: 0, bw: op.bw_gbs, level: op.level, queue: 0, kind: op.kind }; order.push(k); }
        var g = groups[k]; g.peers.push(op.peer_rank); g.bytes += op.bytes; g.queue += op.queue_us;
        g.bw = Math.min(g.bw, op.bw_gbs);
        if (op.kind === 'Read') g.kind = 'Read';
      });
      order.sort(function (a, b) { return a - b; });
      order.forEach(function (bk) {
        var grp = groups[bk], pts = grp.peers.map(opts.pos).filter(Boolean);
        if (!pts.length) return;
        var x1 = Math.min.apply(null, pts.map(function (q) { return q.x; })), x2 = Math.max.apply(null, pts.map(function (q) { return q.x + q.w; }));
        var y1 = Math.min.apply(null, pts.map(function (q) { return q.y; })), y2 = Math.max.apply(null, pts.map(function (q) { return q.y + q.h; }));
        arc((x1 + x2) / 2, (y1 + y2) / 2, grp.peers[0], grp.bytes, grp.level, grp.queue / grp.peers.length,
          (opts.mode === 'board' ? 'B' + bk + ' · ' + fmtB(grp.bytes) : 'B' + bk + ' · ' + fmtB(grp.bytes)),
          X((prof9 ? prof9.cross : 'URMA') + ' · ' + grp.kind + ' · ' + grp.peers.length + ' peer · ' + fmtB(grp.bytes) + ' · ' + grp.bw + ' GB/s · 平均排队 '
          + Math.round(grp.queue / grp.peers.length) + ' µs\n目标 Board ' + bk + ' · ' + grp.level + ' 级链路 · 配置拓扑（非实测路径）'
          + (T.bottleneck && T.bottleneck.root === 'remote-wait' ? '\n当前用例：远端 ' + (prof9 ? prof9.cross : 'URMA') + ' 慢' : '')), grp.kind);
      });
    }

    /* 配置拓扑：这一颗卡在其它并行组里要跨出去的那几段。
       只看 EP 会误读「没互联」——本预置 EP=16 正好落在两块相邻板上，dispatch 全在板内/邻板闭合；
       真正跨 Rack / 跨 SuperPoD 的是 DP 与 PP。分组口径直接取矩阵页 commGroups（同一个 rankOfCoord），
       这里不另算一套。线用各组自己的色（灰阶 + --c-*），虚线、细，与铜色「正在搬」分得开。 */
    if (opts.mode !== 'board' && opts.groups && opts.boardOf) {
      var gc = { tp: 'var(--c-tp)', cp: 'var(--c-cp)', ep: 'var(--c-ep)', dp: 'var(--c-dp)', pp: 'var(--c-pp)' };
      var dims = [['dp', 'DP'], ['pp', 'PP'], ['cp', 'CP'], ['tp', 'TP']];
      var lvName = ['板内', '跨板', '跨 Rack', '跨 SuperPoD'];
      dims.forEach(function (d, di) {
        var rs = (opts.groups[d[0]] || []).filter(function (x) { return x !== sel; });
        if (rs.length < 2) return;
        /* 挑最远的那块板做落点：读者关心的是「这一组把线拉到了多远」 */
        var far = rs[0], fb = opts.boardOf(far), fdist = -1, boards = {};
        rs.forEach(function (x) {
          var b = opts.boardOf(x); boards[b] = 1;
          var q = opts.pos(x); if (!q) return;
          var dd = Math.abs(q.x - cx) + Math.abs(q.y - cy);
          if (dd > fdist) { fdist = dd; far = x; fb = b; }
        });
        var q2 = opts.pos(far); if (!q2) return;
        var nB = Object.keys(boards).length;
        var lvq = opts.levelOf ? opts.levelOf(far) : 0;
        var mx2 = (cx + q2.x + q2.w / 2) / 2, my2 = Math.min(cy, q2.y) - Math.max(40, Math.abs(q2.x - cx) * 0.12);
        var pa = el('path', {
          'class': 'urma-cfg', 'data-peer': far,
          d: 'M' + cx + ',' + cy + ' Q' + mx2 + ',' + my2 + ' ' + (q2.x + q2.w / 2) + ',' + (q2.y + q2.h / 2),
          style: 'stroke:' + gc[d[0]]
        });
        pa.appendChild(el('title', {}));
        pa.firstChild.textContent = d[1] + ' 组 · ' + rs.length + ' 个 peer · 落在 ' + nB + ' 块板 · ' + lvName[lvq]
          + '\n配置拓扑（commGroups 推出来的分组，非实测路径）';
        layer.appendChild(pa);
        layer.appendChild(el('circle', { 'class': 'urma-cfg-dot', cx: (q2.x + q2.w / 2), cy: (q2.y + q2.h / 2), r: 2.2 * u, style: 'fill:' + gc[d[0]], 'data-peer': far }));
        var lb = el('text', { 'class': 'urma-cfg-lbl', x: (q2.x + q2.w / 2), y: (q2.y + q2.h / 2) - 7 * u, 'text-anchor': 'middle', style: 'fill:' + gc[d[0]] });
        lb.textContent = d[1] + ' · ' + nB + ' 板';
        layer.appendChild(lb);
      });
    }

    /* 页脚长句已去掉：这一层的口径改由页面自己的「sample」标注承担，画布上不再挂操作说明 */

    /* 10.39：整层在 document 外建好，这里一次挂上（见 draw 开头的注释）——
       原来挂在开头，集群层 20+ 个图元逐个 append 各排一次 */
    mount.appendChild(layer);
  }

  window.PtoUrmaLayer = { draw: draw };
})();
