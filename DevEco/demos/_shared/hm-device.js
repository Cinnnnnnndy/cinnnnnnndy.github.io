/*
 * HM Device · 鸿蒙真机/模拟器「真实比例」渲染器
 * 屏幕内容按设备逻辑分辨率（vp，1vp = 1px 画布）布局，整体等比缩放；
 * 与 hm-device.css 配套。用于 demos/39 与 demos/41。
 *
 * API：
 *   HMDevice.init(el, opts)  首次渲染并观察尺寸
 *   HMDevice.set(el, opts)   局部更新（form/fixed/guides/overlay/…）
 *   HMDevice.get(el)         读取状态
 *   HMDevice.on(el, 'pick'|'change'|'zoom', fn)
 *   HMDevice.refreshAll()    重排全部实例（窗口 resize 后）
 *   HMDevice.specs() / order()
 *
 * 声明式：
 *   <div data-hm-device data-hm-form="fold" data-hm-fixed="false"
 *        data-hm-meta="false" data-hm-zoom="false"></div>
 *
 * opts：
 *   form          'bar'|'purax'|'fold'|'tri'|'pad'|'pc'|'watch'
 *   fixed         已修复底栏 SafeArea（未修复时 CheckoutBtn 与手势区重叠 12vp）
 *   hover         折叠屏半折悬停（仅 fold，画面旋转为 750×688）
 *   guides        安全区/折痕辅助线
 *   overlay       设计稿叠底比对
 *   overlayAlpha  叠底透明度 0-100
 *   livewin       实况窗胶囊
 *   inspect       拾取模式描边
 *   pick          当前选中节点名（HeaderBar/AddressCard/GoodsList/CheckoutBtn）
 *   pickEnabled   点击屏幕内节点发 pick 事件
 *   nodes         ['HeaderBar',...] 仅渲染这些节点，其余用等宽占位条（缩略对照）
 *   nodeMap       { 'top':'AddressCard' } 把别名节点渲染成真实节点名
 *   meta          渲染比例/分辨率元信息条
 *   zoom          渲染缩放控件
 *   zoomLevel     null=fit 或 1/0.75/0.5/0.33
 *   frameless     无外框（Previewer 模式）
 *   maxHeight     缩放时的高度上限（px），防止小视口内无限放大
 *   fillHeight    缩放到接近容器高度（用于双机并排统一高度）
 *   screenId      给屏幕节点指定 id（兼容旧代码如 'sim-screen'）
 *   badge         标题栏右侧小字（默认取设备布局名）
 *   srcRef        遮挡标注里的源码位置（默认 'CartFooter.ets:28'）
 *   theme         'light'|'dark'|'auto'（auto 跟随最近 [data-theme] 祖先）
 *   className     附加到 .hmd-host 的自定义类
 */
(function () {
  'use strict';

  /* ---------- 设备规格（逻辑分辨率按官方「一多」断点；安全区/挖孔为近似值） ---------- */
  var SPECS = {
    bar: {
      key: 'bar', name: 'Mate 70 Pro', kind: '直板', ratio: '9:19.4', vpW: 404, vpH: 869,
      px: '1316×2832', inch: '6.9', bp: 'SM', layout: 'SM 单列',
      hw: {
        frame: 'phone', bezel: 10, radius: 62, corner: 46,
        cutout: { type: 'hole', d: 28, top: 13, cx: 0.5 },
        safeTop: 36, safeBottom: 28,
        keys: [{ side: 'right', top: 0.21, h: 0.115, w: 3 }, { side: 'right', top: 0.365, h: 0.075, w: 3 }]
      }
    },
    purax: {
      key: 'purax', name: 'Pura X', kind: '阔折叠', ratio: '10:16', vpW: 476, vpH: 762,
      px: '1320×2120', inch: '6.3', bp: 'SM', layout: 'SM 阔屏',
      hw: {
        frame: 'phone', bezel: 10, radius: 56, corner: 42,
        cutout: { type: 'pill', w: 96, h: 26, top: 12, cx: 0.5 },
        safeTop: 40, safeBottom: 28,
        creases: [{ pos: 0.5, w: 2.5, axis: 'h', label: '折痕 · 上下半折' }],
        keys: [{ side: 'right', top: 0.24, h: 0.1, w: 3 }]
      }
    },
    fold: {
      key: 'fold', name: 'Mate X6', kind: '折叠展开', ratio: '10.1:11', vpW: 688, vpH: 750,
      px: '2240×2440', inch: '7.93', bp: 'MD', layout: 'MD 双列',
      hw: {
        frame: 'phone', bezel: 12, radius: 44, corner: 32,
        cutout: { type: 'hole', d: 26, top: 12, cx: 0.5 },
        safeTop: 40, safeBottom: 28,
        creases: [{ pos: 0.5, w: 2.5, axis: 'v', label: '折痕 · 中线避让' }],
        keys: [{ side: 'right', top: 0.24, h: 0.1, w: 3 }]
      }
    },
    tri: {
      key: 'tri', name: 'Mate XT', kind: '三折全展', ratio: '10:7', vpW: 980, vpH: 686,
      px: '3184×2232', inch: '10.2', bp: 'LG', layout: 'LG 三栏',
      hw: {
        frame: 'phone', bezel: 12, radius: 36, corner: 26,
        cutout: { type: 'hole', d: 26, top: 12, cx: 0.5 },
        safeTop: 40, safeBottom: 28,
        creases: [
          { pos: 0.3333, w: 2.5, axis: 'v', label: '折痕 · Z 折' },
          { pos: 0.6666, w: 2.5, axis: 'v', label: '折痕 · 外折' }
        ],
        keys: [{ side: 'right', top: 0.18, h: 0.12, w: 3 }]
      }
    },
    pad: {
      key: 'pad', name: 'MatePad Pro 13.2', kind: '平板', ratio: '3:2', vpW: 1440, vpH: 960,
      px: '2880×1920', inch: '13.2', bp: 'XL', layout: 'XL 分栏',
      hw: {
        frame: 'pad', bezel: 16, radius: 36, corner: 24,
        cam: { side: 'top', cx: 0.5, off: 4, d: 8 },
        safeTop: 28, safeBottom: 24
      }
    },
    pc: {
      key: 'pc', name: 'MateBook Pro', kind: '鸿蒙电脑', ratio: '3:2', vpW: 1560, vpH: 1040,
      px: '3120×2080', inch: '14.2', bp: 'XL', layout: 'XL 桌面窗',
      hw: {
        frame: 'laptop', bezel: 10, radius: 16, corner: 8,
        cam: { side: 'top', cx: 0.5, off: 2, d: 6 },
        base: { w: 1.12, h: 14, top: 10 },
        safeTop: 0, safeBottom: 0
      }
    },
    watch: {
      key: 'watch', name: 'WATCH GT 5 Pro', kind: '圆屏', ratio: '1:1', vpW: 233, vpH: 233,
      px: '466×466', inch: '1.43', bp: 'XS', layout: 'XS 穿戴',
      hw: {
        frame: 'watch', bezel: 14, radius: 0.5, corner: 0.5,
        crown: [{ side: 'right', top: 0.28, h: 0.18, w: 10, d: 0 }, { side: 'right', top: 0.55, h: 0.12, w: 8, d: 0 }],
        safeTop: 0, safeBottom: 0
      }
    }
  };
  var ORDER = ['bar', 'purax', 'fold', 'tri', 'pad', 'pc', 'watch'];
  /* 无底部手势区的形态（底栏遮挡故事仅适用于手机/折叠） */
  var SAFE_FORMS = { bar: 1, purax: 1, fold: 1, tri: 1 };

  /* ---------- 工具 ---------- */
  function roundHalfPx(n) { return Math.round(n * 2) / 2; }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function readPrefs(root) {
    var el = root.closest('[data-theme]');
    return { ideDark: !!(el && el.getAttribute('data-theme') === 'dark') };
  }

  /* ---------- 应用内容（HarmonyOS 结算三级页，七形态自适应） ---------- */
  var GOODS = [
    { name: 'MatePad Pro 13.2" 柔光版', spec: '砚黑 · 12GB+256GB', price: '4,699', qty: '×1', thumb: 'hmd-thumb--pad' },
    { name: 'HUAWEI FreeClip 耳夹耳机', spec: '星空黑 · 组合立减 -¥120', price: '1,299', qty: '×1', thumb: 'hmd-thumb--clip' }
  ];
  function nodeAttrs(name, pick) {
    return ' data-node="' + name + '" data-node-label="' + name + '"' +
      ' data-selected="' + (pick === name ? 'true' : 'false') + '"';
  }
  function headerBar(pick) {
    return '<div class="hmd-nav"' + nodeAttrs('HeaderBar', pick) + '>' +
      '<span class="hmd-nav__btn" aria-hidden="true"><span class="hmd-chev"></span></span>' +
      '<span class="hmd-nav__title">确认订单</span>' +
      '<span class="hmd-nav__sub">' + esc(curBadge) + '</span>' +
      '<span class="hmd-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>';
  }
  var curBadge = '';
  function addrCard(pick) {
    return '<div class="hmd-card"' + nodeAttrs('AddressCard', pick) + '>' +
      '<div class="hmd-addr__who"><span class="hmd-pin" aria-hidden="true"></span><span>林同学</span><span class="hmd-addr__tel">138****6021</span>' +
      '<span class="hmd-tag hmd-tag--brand" style="margin-left:auto">默认</span></div>' +
      '<div class="hmd-addr__line">广东省深圳市南山区高新南一道 华为研发中心 B3 栋</div>' +
      '<div class="hmd-addr__ship"><span>顺丰次晨达 · 预计明天 12:00 前送达</span><span class="hmd-chev hmd-chev--r" aria-hidden="true"></span></div></div>';
  }
  function goodsCard(pick, compact) {
    var items = GOODS.map(function (g, i) {
      if (compact && i > 0) return '';
      return '<div class="hmd-item">' +
        '<span class="hmd-thumb ' + g.thumb + '" aria-hidden="true"></span>' +
        '<span class="hmd-item__main"><span class="hmd-item__title">' + g.name + '</span>' +
        '<span class="hmd-item__spec">' + g.spec + '</span>' +
        '<span class="hmd-item__row"><span class="hmd-price"><small>¥</small>' + g.price + '</span><span class="hmd-qty">' + g.qty + '</span></span></span></div>';
    }).join('');
    return '<div class="hmd-card"' + nodeAttrs('GoodsList', pick) + '>' +
      '<div class="hmd-card__head"><span class="hmd-shop"><span class="hmd-shop__logo" aria-hidden="true"></span><span>华为商城</span></span>' +
      '<span class="hmd-tag hmd-tag--line">7 天价保</span></div>' + items + '</div>';
  }
  function payCard(pick) {
    return '<div class="hmd-card"' + nodeAttrs('PayCard', pick) + '>' +
      '<div class="hmd-pay"><span class="hmd-pay__logo" aria-hidden="true"></span>' +
      '<span class="hmd-pay__main"><strong>Huawei Pay</strong><span>招商银行 (6021) · 默认</span></span><span class="hmd-radio" data-on="true"></span></div>' +
      '<div class="hmd-pay"><span class="hmd-pay__logo hmd-pay__logo--wallet" aria-hidden="true"></span>' +
      '<span class="hmd-pay__main"><strong>零钱</strong><span>账户余额 ¥26.80</span></span><span class="hmd-radio" data-on="false"></span></div>' +
      '<div class="hmd-row"><span class="hmd-row__k">鸿蒙礼遇券</span><span class="hmd-row__v hmd-red">-¥1,299</span></div>' +
      '<div class="hmd-row"><span class="hmd-row__k">运费</span><span class="hmd-row__v">顺丰包邮</span></div>' +
      '<div class="hmd-row"><span class="hmd-row__k">电子发票</span><span class="hmd-row__v" style="color:var(--hmd-a-fg3)">企业 · 发票信息<span class="hmd-chev hmd-chev--r"></span></span></div></div>';
  }
  /* 结算底栏：未修复时按钮底边 16vp，伸入 28vp 手势区 → 遮挡 12vp；修复后底部留白到安全区上方 */
  function footerBar(pick, fixed, spec) {
    var safeB = spec.hw.safeBottom;
    var pb = fixed ? (safeB + 8) : 16;
    return '<div class="hmd-footer"' + nodeAttrs('CheckoutBtn', pick) +
      ' data-occluded="' + (!fixed) + '" data-safe="' + (fixed ? 'ok' : 'warn') + '"' +
      ' style="padding-bottom:' + pb + 'px">' +
      '<div class="hmd-footer__sum"><span class="hmd-footer__hint">共 2 件 · 已省 ¥1,419</span>' +
      '<span class="hmd-footer__val">实付<b>¥4,579</b><i>去结算</i></span></div>' +
      '<span class="hmd-btn" style="width:180px">提交订单</span></div>';
  }
  function summaryCard(pick, fixed) {
    return '<div class="hmd-summary">' +
      '<div class="hmd-card">' +
      '<div class="hmd-row"><span class="hmd-row__k">商品金额</span><span class="hmd-row__v">¥5,998</span></div>' +
      '<div class="hmd-row"><span class="hmd-row__k">鸿蒙礼遇券</span><span class="hmd-row__v hmd-red">-¥1,299</span></div>' +
      '<div class="hmd-row"><span class="hmd-row__k">组合立减</span><span class="hmd-row__v hmd-red">-¥120</span></div>' +
      '<div class="hmd-row"><span class="hmd-row__k">运费</span><span class="hmd-row__v">顺丰包邮</span></div>' +
      '<div class="hmd-row" style="border-top:0.5px solid var(--hmd-a-line)"><span class="hmd-row__k">支付方式</span><span class="hmd-row__v">Huawei Pay · 招行 (6021)</span></div>' +
      '</div>' +
      '<div class="hmd-card"' + nodeAttrs('CheckoutBtn', pick) +
      ' data-occluded="false" data-safe="ok" style="flex:1 1 auto;display:flex;flex-direction:column;gap:10px">' +
      '<div class="hmd-summary__val"><span style="color:var(--hmd-a-fg2)">共 2 件 · 已省 ¥1,419</span><b>实付 ¥4,579</b></div>' +
      '<span class="hmd-btn hmd-btn--block" style="margin-top:auto">提交订单</span></div>' +
      '</div>';
  }
  function watchPay() {
    return '<div class="hmd-watch">' +
      '<div class="hmd-watch__time">19:52</div>' +
      '<div class="hmd-watch__app">Huawei Pay</div>' +
      '<div class="hmd-watch__amt"><small>¥</small>4,579</div>' +
      '<div class="hmd-watch__sub">确认订单 · 共 2 件</div>' +
      '<span class="hmd-watch__btn">双击侧键支付</span></div>';
  }
  function pcDesktop(pick) {
    return '<div class="hmd-desktop">' +
      '<div class="hmd-desk-bar"><span class="hmd-desk-bar__l"><span class="hmd-desk-logo"></span><span>DevEco Studio</span><span>文件</span><span>编辑</span><span>窗口</span></span>' +
      '<span class="hmd-desk-bar__r"><span>5G · 92%</span><span>19:52</span></span></div>' +
      '<div class="hmd-win" style="left:6%;top:11%;width:76%;height:78%">' +
      '<div class="hmd-win__bar"><span class="hmd-win__icon"></span><span class="hmd-win__title">确认订单 · Healthy_life</span><span class="hmd-win__ctl"><i></i><i></i><i></i></span></div>' +
      '<div style="position:relative;inset:auto;flex:1;display:flex;overflow:hidden">' +
      '<div class="hmd-body" style="flex:1;grid-template-columns:1fr 340px;padding:16px 20px 0">' +
      '<div class="hmd-col">' + addrCard(pick) + goodsCard(pick, false) + payCard(pick) + '</div>' +
      '<div class="hmd-col">' + summaryCard(pick, true) + '</div></div></div>' +
      '</div>' +
      '<div class="hmd-dock"><i style="background:linear-gradient(135deg,#2fd17b,#0f9a58)" data-on="true"></i><i style="background:linear-gradient(135deg,#4d7fdc,#2b4fb8)"></i><i style="background:linear-gradient(135deg,#f7a325,#e9781a)"></i><i style="background:linear-gradient(135deg,#8f6bd9,#5b3ea8)"></i></div>' +
      '</div>';
  }

  /* ---------- 状态栏 ---------- */
  function statusBar(safeTop, live) {
    return '<div class="hmd-sb" style="height:' + safeTop + 'px">' +
      '<span class="hmd-sb__l"><span class="hmd-sb__time">19:52</span></span>' +
      (live ? '<span class="hmd-live"><i></i><span>顺丰次晨达 · 配送中</span></span>' : '') +
      '<span class="hmd-sb__r"><span class="hmd-sig" aria-hidden="true"><i></i><i></i><i></i><i></i></span>' +
      '<span class="hmd-sb__net">5G</span>' +
      '<span class="hmd-bat" aria-hidden="true"><i style="width:92%"></i></span></span></div>';
  }

  /* ---------- 节点过滤（缩略对照：未选中节点渲染为占位条，保持列宽比例） ---------- */
  function wantNode(st, name) {
    if (!st.nodes) return true;
    var nm = st.nodeMap || {};
    for (var i = 0; i < st.nodes.length; i++) {
      var n = st.nodes[i];
      if (n === name || nm[n] === name) return true;
    }
    return false;
  }
  function placeholderH(name) {
    return { HeaderBar: 56, AddressCard: 118, GoodsList: 200, CheckoutBtn: 64, PayCard: 210 }[name] || 60;
  }
  function filterNode(st, name, html) {
    if (wantNode(st, name)) return html;
    var h = placeholderH(name);
    if (name === 'HeaderBar') return '<div class="hmd-nav" style="opacity:.0;height:' + h + 'px"></div>';
    if (name === 'CheckoutBtn') return '<div style="height:' + h + 'px;background:var(--hmd-a-fill);border-radius:12px;margin:0 16px 12px"></div>';
    return '<div style="height:' + h + 'px;background:var(--hmd-a-fill);border-radius:12px"></div>';
  }

  /* ---------- 应用布局（SM 单列 / MD 双列 / LG 三栏 / XL 分栏） ---------- */
  function appLayout(key, st) {
    var fixed = st.fixed;
    var pick = st.pick;
    var spec = SPECS[key];
    if (key === 'watch') return watchPay();
    if (key === 'pc') return pcDesktop(pick);
    var sb = statusBar(spec.hw.safeTop, st.livewin);
    curBadge = st.badge || spec.layout;
    var nav = filterNode(st, 'HeaderBar', headerBar(pick));
    var body = '';
    var foot = '';
    var addr = filterNode(st, 'AddressCard', addrCard(pick));
    var goods = filterNode(st, 'GoodsList', goodsCard(pick, key === 'bar'));
    var pay = filterNode(st, 'PayCard', payCard(pick));
    var checkout = function () { return filterNode(st, 'CheckoutBtn', footerBar(pick, fixed, spec)); };
    if (key === 'bar' || key === 'purax') {
      body = '<div class="hmd-body">' + addr + goods + pay + '</div>';
      foot = checkout();
    } else if (key === 'fold') {
      body = '<div class="hmd-body" style="grid-template-columns:1fr 1fr">' +
        '<div class="hmd-col">' + addr + pay + '</div>' +
        '<div class="hmd-col">' + goods + '</div></div>';
      foot = checkout();
    } else if (key === 'tri') {
      body = '<div class="hmd-body" style="grid-template-columns:1fr 1.1fr 0.9fr;padding:4px 24px 0;align-items:stretch">' +
        '<div class="hmd-col">' + addr + '</div>' +
        '<div class="hmd-col">' + goods + '</div>' +
        '<div class="hmd-col">' + filterNode(st, 'CheckoutBtn', summaryCard(pick, fixed)) + '</div></div>';
    } else if (key === 'pad') {
      body = '<div class="hmd-body" style="grid-template-columns:1fr 420px;padding:8px 32px 0;align-items:stretch">' +
        '<div class="hmd-col">' + addr + goods + pay + '</div>' +
        '<div class="hmd-col">' + filterNode(st, 'CheckoutBtn', summaryCard(pick, fixed)) + '</div></div>';
    }
    return '<div class="hmd-app">' + sb + nav + body + foot +
      (SAFE_FORMS[key] ? '<span class="hmd-navbar" style="bottom:11px;width:' + Math.round(spec.vpW * 0.34) + 'px" aria-hidden="true"></span>' : '') +
      '</div>';
  }

  /* ---------- 辅助层（安全区 / 折痕 / 遮挡标注）：位置按 vp，线宽/字号按恒定屏幕像素 ---------- */
  function guidesLayer(key, st) {
    if (!st.guides) return '';
    var spec = SPECS[key], hw = spec.hw;
    var vpW = st.hover && key === 'fold' ? spec.vpH : spec.vpW;
    var vpH = st.hover && key === 'fold' ? spec.vpW : spec.vpH;
    var parts = '';
    if (hw.creases && !st.hover) {
      hw.creases.forEach(function (c) {
        if (c.axis === 'h' && key === 'purax') {
          var top = (c.pos * vpH) - (c.w / 2);
          parts += '<span class="hmd-g-crease" data-axis="h" style="top:' + top + 'px;height:' + c.w + 'px"></span>' +
            '<span class="hmd-g-label hmd-g-label--crease" style="left:16px;top:' + Math.max(40, top - 26) + 'px">' + esc(c.label) + '</span>';
        } else if (c.axis === 'v') {
          var left = (c.pos * vpW) - (c.w / 2);
          parts += '<span class="hmd-g-crease" data-axis="v" style="left:' + left + 'px;width:' + c.w + 'px"></span>' +
            '<span class="hmd-g-label hmd-g-label--crease" style="left:' + left + 'px;top:' + Math.round(vpH * 0.09) + 'px">' + esc(c.label) + '</span>';
        }
      });
    }
    if (SAFE_FORMS[key]) {
      var safeY = vpH - hw.safeBottom;
      if (!st.fixed) {
        var ov = hw.safeBottom - 16; /* 12vp 遮挡带：按钮底边(16vp) 到手势区底 */
        var bandTop = vpH - (16 + ov); /* 从按钮底边向下 */
        parts += '<span class="hmd-g-band" style="top:' + bandTop + 'px;height:' + (16 + ov) + 'px"></span>' +
          '<span class="hmd-g-hit" style="top:' + bandTop + 'px;right:16px;width:180px;height:' + (16 + ov) + 'px"></span>' +
          '<span class="hmd-g-dim" style="top:' + bandTop + 'px;left:' + (vpW - 16 - 180 - 34) + 'px;height:' + (16 + ov) + 'px"></span>' +
          '<span class="hmd-g-label hmd-g-label--err" style="top:' + Math.max(hw.safeTop + 6, bandTop - 30) + 'px;right:16px">遮挡 ' + ov + 'vp · ' + esc(st.srcRef || 'CartFooter.ets:28') + '</span>';
      } else {
        parts += '<span class="hmd-g-band hmd-g-band--ok" style="top:' + safeY + 'px;height:' + hw.safeBottom + 'px"></span>' +
          '<span class="hmd-g-label hmd-g-label--ok" style="top:' + Math.max(hw.safeTop + 6, safeY - 30) + 'px;right:16px">SafeArea 已避让 ' + hw.safeBottom + 'vp · 0 遮挡</span>';
      }
      parts += '<span class="hmd-g-band hmd-g-band--ok" style="top:0;height:' + hw.safeTop + 'px;opacity:.55"></span>';
    }
    if (key === 'watch') {
      var r = Math.round(spec.vpW * 0.40);
      var c = Math.round(spec.vpW / 2);
      parts += '<span class="hmd-g-ring" style="left:' + (c - r) + 'px;top:' + (c - r) + 'px;width:' + r * 2 + 'px;height:' + r * 2 + 'px"></span>' +
        '<span class="hmd-g-label" style="top:' + Math.round(spec.vpH * 0.16) + 'px;left:50%;transform:translateX(-50%)">安全圈 · 0 裁切</span>';
    }
    return '<div class="hmd-guides">' + parts + '</div>';
  }

  /* ---------- 设计稿叠底 ---------- */
  function overlayLayer(key, st) {
    if (!st.overlay) return '';
    var spec = SPECS[key];
    var hp = st.hover && key === 'fold' ? spec.vpW : spec.vpH;
    var wp = st.hover && key === 'fold' ? spec.vpH : spec.vpW;
    var boxes = '';
    if (key === 'bar' || key === 'purax') {
      var y1 = Math.round(hp * 0.10);
      boxes = '<span class="hmd-ov__box" style="left:16px;top:' + y1 + 'px;right:16px;height:' + Math.round(hp * 0.17) + 'px"></span>' +
        '<span class="hmd-ov__box" style="left:16px;top:' + Math.round(hp * 0.31) + 'px;right:16px;height:' + Math.round(hp * 0.30) + 'px"></span>' +
        '<span class="hmd-ov__label hmd-g-label" style="top:' + (y1 - 24) + 'px;left:16px">Figma · 参考稿 ' + esc(wp + '×' + hp + 'vp') + '</span>';
    } else if (key === 'fold' || key === 'tri') {
      boxes = '<span class="hmd-ov__box" style="left:16px;top:' + Math.round(hp * 0.11) + 'px;width:' + Math.round((wp - 44) / 2) + 'px;height:' + Math.round(hp * 0.2) + 'px"></span>' +
        '<span class="hmd-ov__box" style="right:16px;top:' + Math.round(hp * 0.11) + 'px;width:' + Math.round((wp - 44) / 2) + 'px;height:' + Math.round(hp * 0.44) + 'px"></span>' +
        '<span class="hmd-ov__label hmd-g-label" style="top:' + Math.round(hp * 0.07) + 'px;left:16px">Figma · 参考稿 ' + esc(wp + '×' + hp + 'vp') + '</span>';
    }
    return '<div class="hmd-ov" style="--hmd-ov-alpha:' + (st.overlayAlpha != null ? st.overlayAlpha / 100 : 0.45) + '">' +
      '<span class="hmd-ov__grid"></span>' + boxes + '</div>';
  }

  /* ---------- 悬停态（半折）：旋转成 750×688，中缝横向，上屏预览 / 下屏操控 ---------- */
  function hoverMask(key, st) {
    if (!st.hover || key !== 'fold') return '';
    var half = Math.round(SPECS[key].vpW / 2);
    return '<div style="position:absolute;left:0;right:0;top:' + (half - 1) + 'px;height:2px;background:linear-gradient(90deg,transparent,rgb(124 92 255/.8),transparent);z-index:21;pointer-events:none"></div>' +
      '<div class="hmd-g-label" style="left:50%;top:' + half + 'px;transform:translate(-50%,-50%);z-index:22">悬停态 · 上屏预览 / 下屏操控</div>';
  }

  /* ---------- 状态存储 ---------- */
  var ZOOMS = [{ id: 'fit', label: '适应' }, { id: '1', label: '100%' }, { id: '0.75', label: '75%' }, { id: '0.5', label: '50%' }, { id: '0.33', label: '33%' }];
  var stores = typeof WeakMap === 'function' ? new WeakMap() : null;
  var allHosts = [];
  function readStore(host) { return stores ? stores.get(host) : null; }
  function writeStore(host, st) { if (stores) stores.set(host, st); }

  function defaultStore(host) {
    return {
      listeners: {},
      form: host.getAttribute('data-hm-form') || 'fold',
      fixed: host.getAttribute('data-hm-fixed') === 'true',
      pick: host.getAttribute('data-hm-pick') || 'CheckoutBtn',
      guides: host.getAttribute('data-hm-guides') !== 'false',
      overlay: false,
      overlayAlpha: 45,
      livewin: false,
      hover: false,
      inspect: host.getAttribute('data-hm-inspect') === 'true',
      pickEnabled: host.getAttribute('data-hm-pick') != null,
      nodes: null,
      nodeMap: null,
      meta: host.getAttribute('data-hm-meta') !== 'false',
      zoom: host.getAttribute('data-hm-zoom') === 'true',
      zoomLevel: null,
      frameless: host.getAttribute('data-hm-frameless') === 'true',
      maxHeight: 0,
      fillHeight: false,
      screenId: host.getAttribute('data-hm-screen-id') || '',
      badge: '',
      srcRef: host.getAttribute('data-hm-src-ref') || '',
      theme: 'auto',
      uiTheme: 'light',
      className: host.getAttribute('data-hm-class') || ''
    };
  }
  function store(host) {
    var st = readStore(host);
    if (!st) {
      st = defaultStore(host);
      writeStore(host, st);
    }
    return st;
  }

  /* ---------- 主渲染 ---------- */
  function buildDOM(host, st) {
    var spec = SPECS[st.form];
    var hw = spec.hw;
    var hovering = st.hover && st.form === 'fold';
    var vpW = hovering ? spec.vpH : spec.vpW;
    var vpH = hovering ? spec.vpW : spec.vpH;
    var bezel = hw.bezel;
    var isWatch = hw.frame === 'watch';
    var r = isWatch ? '50%' : Math.round(hw.radius) + 'px';
    var scrX = bezel, scrY = bezel;
    var frameW = vpW + bezel * 2;
    var frameH = vpH + bezel * 2;
    var corner = Math.max(2, Math.round(hw.corner * 100) / 100);
    var baseH = hw.base ? (hw.base.h + 6) : 0;

    host.className = 'hmd-host' + (st.className ? ' ' + st.className : '');
    host.setAttribute('data-frame', hw.frame);
    host.setAttribute('data-form', st.form);
    host.setAttribute('data-frameless', st.frameless ? 'true' : 'false');

    /* 硬件细节 */
    var hwHtml = '';
    (hw.keys || []).forEach(function (k) {
      hwHtml += '<span class="hmd-key" aria-hidden="true" style="' + k.side + ':' + Math.max(1, Math.round(-k.w / 2)) + 'px;top:' + Math.round(k.top * frameH) + 'px;height:' + Math.round(k.h * frameH) + 'px;width:' + k.w + 'px"></span>';
    });
    (hw.crown || []).forEach(function (k) {
      hwHtml += '<span class="hmd-crown" aria-hidden="true" style="' + k.side + ':' + Math.round(-k.w / 2) + 'px;top:' + Math.round(k.top * frameH) + 'px;height:' + Math.round(k.h * frameH) + 'px;width:' + k.w + 'px"></span>';
    });
    if (hw.cam) {
      hwHtml += '<span class="hmd-cam" aria-hidden="true" style="width:' + hw.cam.d + 'px;height:' + hw.cam.d + 'px;left:' + Math.round(hw.cam.cx * frameW - hw.cam.d / 2) + 'px;top:' + hw.cam.off + 'px"></span>';
    }
    if (hw.base) {
      var baseW = Math.round(frameW * hw.base.w);
      hwHtml += '<span class="hmd-base" aria-hidden="true" style="left:' + Math.round((frameW - baseW) / 2) + 'px;top:' + (frameH + 6) + 'px;width:' + baseW + 'px;height:' + hw.base.h + 'px"></span>';
    }
    var cutout = '';
    if (hw.cutout && !st.frameless) {
      var cw = hw.cutout.type === 'pill' ? hw.cutout.w : hw.cutout.d;
      var ch = hw.cutout.type === 'pill' ? hw.cutout.h : hw.cutout.d;
      cutout = '<span class="hmd-cutout" data-type="' + hw.cutout.type + '" style="width:' + cw + 'px;height:' + ch + 'px;left:' + Math.round((scrX + hw.cutout.cx * vpW) - cw / 2) + 'px;top:' + hw.cutout.top + 'px"></span>';
    }

    var frameRadius = st.frameless ? corner + 'px' : r;
    var screenRadius = isWatch ? '50%' : corner + 'px';
    var screenId = st.screenId || (host.id ? host.id + '-screen' : '');
    var frame =
      '<div class="hmd-frame" data-frame="' + hw.frame + '" style="left:0;top:0;width:' + frameW + 'px;height:' + frameH + 'px;border-radius:' + frameRadius + '">' + hwHtml +
        '<div class="hmd-screen"' + (screenId ? ' id="' + esc(screenId) + '"' : '') +
        ' data-inspect="' + (st.inspect ? 'true' : 'false') + '"' +
        ' style="left:' + scrX + 'px;top:' + scrY + 'px;width:' + vpW + 'px;height:' + vpH + 'px;border-radius:' + screenRadius + '">' +
        cutout + appLayout(st.form, st) + overlayLayer(st.form, st) + guidesLayer(st.form, st) + hoverMask(st.form, st) +
        '</div></div>';

    var meta = '';
    if (st.meta) {
      meta = '<div class="hmd-meta">' +
        '<span class="hmd-meta__spec" title="' + esc(spec.name + ' · ' + vpW + '×' + vpH + ' vp') + '"><b>' + esc(spec.ratio) + '</b> · ' + esc(vpW + '×' + vpH) + ' vp · ' + esc(spec.px) + ' · ' + esc(spec.inch) + '" · ' + esc(spec.bp) + ' · ' + esc(spec.layout) + '</span>' +
        (st.zoom ? '<span class="hmd-zoom" role="group" aria-label="预览缩放"></span>' : '') +
        '</div>';
    }
    host.innerHTML =
      '<div class="hmd-scroll">' +
        '<div class="hmd-sizer">' +
          '<div class="hmd-stage">' + frame + '</div>' +
        '</div></div>' + meta;

    if (st.zoom) {
      var zoomBar = host.querySelector('.hmd-zoom');
      if (zoomBar) {
        zoomBar.innerHTML = ZOOMS.map(function (z) {
          return '<button type="button" data-hmd-zoom="' + z.id + '" aria-pressed="false">' + z.label + '</button>';
        }).join('');
        zoomBar.addEventListener('click', function (e) {
          var b = e.target.closest('[data-hmd-zoom]');
          if (!b) return;
          var v = b.getAttribute('data-hmd-zoom');
          st.zoomLevel = v === 'fit' ? null : Number(v);
          applyZoom(host, st);
          emit(host, 'zoom', { zoom: st.zoomLevel == null ? 'fit' : st.zoomLevel });
        });
      }
    }
    var screenEl = host.querySelector('.hmd-screen');
    if (screenEl && st.pickEnabled) {
      screenEl.addEventListener('click', function (e) {
        if (!st.inspect) return;
        var node = e.target.closest('[data-node]');
        if (!node) return;
        st.pick = node.getAttribute('data-node');
        host.querySelectorAll('[data-node]').forEach(function (n) {
          n.setAttribute('data-selected', n.getAttribute('data-node') === st.pick ? 'true' : 'false');
        });
        emit(host, 'pick', { node: st.pick, form: st.form });
      });
    }
    return { frameW: frameW, frameH: frameH, baseH: baseH };
  }

  function emit(host, name, detail) {
    try { host.dispatchEvent(new CustomEvent('hmdevice:' + name, { detail: detail, bubbles: true })); } catch (e) {}
    (store(host).listeners[name] || []).forEach(function (fn) { try { fn(detail); } catch (e) {} });
  }

  function applyZoom(host, st) {
    var spec = SPECS[st.form];
    var dims = st._dims || { frameW: spec.vpW + 20, frameH: spec.vpH + 20, baseH: 0 };
    var totalH = dims.frameH + dims.baseH;
    var scroll = host.querySelector('.hmd-scroll');
    var sizer = host.querySelector('.hmd-sizer');
    var stage = host.querySelector('.hmd-stage');
    if (!scroll || !sizer || !stage) return;
    if (scroll.clientWidth < 120 || scroll.clientHeight < 120) return;
    var availW = Math.max(80, scroll.clientWidth - 4);
    var availH = Math.max(80, scroll.clientHeight - 4);
    var capH = st.maxHeight ? Math.min(availH, st.maxHeight) : availH;
    var kFitW = availW / dims.frameW;
    var kFitH = capH / totalH;
    var kFit = Math.min(kFitW, kFitH);
    var k = st.zoomLevel == null ? Math.min(1, kFit) : st.zoomLevel;
    k = roundHalfPx(Math.min(1.25, k) * 1000) / 1000;
    var w = Math.round(dims.frameW * k);
    var h = Math.round(totalH * k);
    sizer.style.width = w + 'px';
    sizer.style.height = h + 'px';
    stage.style.width = dims.frameW + 'px';
    stage.style.height = totalH + 'px';
    stage.style.transform = 'scale(' + k + ')';
    host.style.setProperty('--hmd-k', String(Math.max(0.2, k)));
    var zoomBar = host.querySelector('.hmd-zoom');
    if (zoomBar) {
      zoomBar.querySelectorAll('button').forEach(function (b) {
        var v = b.getAttribute('data-hmd-zoom');
        var active = (st.zoomLevel == null && v === 'fit') || (st.zoomLevel != null && Number(v) === st.zoomLevel);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
        if (v === 'fit') b.textContent = '适应 ' + Math.round(Math.min(1, kFit) * 100) + '%';
      });
    }
    if (w > availW) sizer.style.marginLeft = '0';
    else sizer.style.marginLeft = Math.max(0, (availW - w) / 2) + 'px';
  }

  function mount(host, opts) {
    if (!host) return null;
    var st = store(host);
    var isInit = !st._dims;
    Object.keys(opts || {}).forEach(function (k) {
      if (opts[k] !== undefined) st[k] = opts[k];
    });
    if (!SPECS[st.form]) st.form = 'fold';
    if (!st.badge) st.badge = SPECS[st.form].layout;
    if (st.theme === 'auto') {
      st.uiTheme = readPrefs(host).ideDark ? 'dark' : 'light';
    } else {
      st.uiTheme = st.theme;
    }
    host.setAttribute('data-ui-theme', st.uiTheme);
    st._dims = buildDOM(host, st);
    applyZoom(host, st);
    if (isInit) emit(host, 'change', { form: st.form, fixed: st.fixed });
    return st;
  }

  /* ---------- 尺寸监听 ---------- */
  var ro = (typeof ResizeObserver === 'function') ? new ResizeObserver(function (entries) {
    entries.forEach(function (en) {
      var host = en.target;
      var st = readStore(host);
      if (st) applyZoom(host, st);
    });
  }) : null;

  var HMDevice = {
    init: function (host, opts) {
      var st = mount(host, opts || {});
      if (ro && host) {
        ro.observe(host);
        var sc = host.querySelector('.hmd-scroll');
        if (sc) ro.observe(sc);
      }
      if (allHosts.indexOf(host) === -1) allHosts.push(host);
      return st;
    },
    set: function (host, opts) { return mount(host, opts || {}); },
    get: function (host) { return store(host); },
    on: function (host, name, fn) {
      var st = store(host);
      (st.listeners[name] = st.listeners[name] || []).push(fn);
    },
    refreshAll: function () {
      allHosts.forEach(function (host) {
        if (!host.isConnected) return;
        var st = readStore(host);
        if (st) applyZoom(host, st);
      });
    },
    specs: function () { return SPECS; },
    order: function () { return ORDER.slice(); }
  };
  window.HMDevice = HMDevice;

  /* 自动初始化 */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto);
  else auto();
  function auto() {
    document.querySelectorAll('[data-hm-device]').forEach(function (host) {
      if (!readStore(host)) HMDevice.init(host, {});
    });
  }
})();
