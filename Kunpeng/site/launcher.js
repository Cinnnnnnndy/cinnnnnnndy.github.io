/* 鲲鹏领域启动页交互 —— 与 DevEco 启动页同一套渲染与筛选逻辑，零依赖，file:// 直接可用。 */
(function(){
  'use strict';
  var C = window.KUNPENG_CATALOG;
  var groupsEl = document.getElementById('groups');
  if(!C){ groupsEl.innerHTML='<div class="empty">没有找到 site/catalog.js</div>'; return; }

  var $ = function(s,el){ return (el||document).querySelector(s); };
  var esc = function(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); };
  var url = function(h){ return encodeURI(h); };
  var VIEW = {
    doc:    { label: '深度分析', hint: '白皮书 / 调研报告' },
    ready:  { label: '可体验',   hint: '交互原型 / 工作台' },
    sketch: { label: '规划中',   hint: '草图 / 占位' }
  };
  var DOC_ACCENT = { MD: '--ui-info', PPTX: '--ui-warning', HTML: '--ui-accent', README: '--ui-fg-info' };

  document.title = C.title;
  $('#title').textContent = C.title;

  var all = [];
  C.groups.forEach(function(g){
    g.items = g.items.map(function(it,i){ return {it:it,i:i}; })
      .sort(function(a,b){ return ((b.it.key?1:0)-(a.it.key?1:0)) || (a.i-b.i); })
      .map(function(x){ return x.it; });
    g.items.forEach(function(it){ all.push(it); it._group = g; });
  });

  function thumbHTML(it, idx){
    var t = it.thumb || (it.view==='sketch' ? {type:'sketch'} : {type:'doc',kind:'HTML'});
    if(t.type==='image'){
      var attrs = idx < 2 ? 'fetchpriority="high"' : 'loading="lazy"';
      return '<div class="thumb"><img src="'+url(t.src)+'" alt="" decoding="async" '+attrs+'></div>';
    }
    if(t.type==='doc'){
      var accentVar = DOC_ACCENT[t.kind] || DOC_ACCENT.README;
      return '<div class="thumb doc" style="--ac:var('+accentVar+')">'
        + '<span class="filechip">'+esc(t.kind||'DOC')+'</span>'
        + '<div class="skel"><span class="skel-h"></span>'
        + '<span class="skel-l" style="width:86%"></span>'
        + '<span class="skel-l" style="width:71%"></span>'
        + '<span class="skel-l" style="width:79%"></span>'
        + '<span class="skel-l" style="width:56%"></span></div></div>';
    }
    return '<div class="thumb sketch"><svg viewBox="0 0 640 400" preserveAspectRatio="none" aria-hidden="true">'
      + '<rect x="16" y="16" width="608" height="368" rx="10" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="7 7"/>'
      + '<rect x="32" y="32" width="576" height="38" rx="6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="4 5" opacity=".7"/>'
      + '<rect x="32" y="86" width="140" height="282" rx="6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="4 5" opacity=".7"/>'
      + '<rect x="188" y="86" width="420" height="282" rx="6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="4 5" opacity=".45"/>'
      + '</svg><span class="sketch-label">规划中 · 待补充</span></div>';
  }

  function card(it, idx){
    var v = it.view || (it.href ? 'ready' : 'sketch'), vinfo = VIEW[v] || VIEW.doc;
    var links = (it.links||[]).map(function(l){
      var attrs = l.ext ? ' target="_blank" rel="noopener noreferrer"' : '';
      return '<a href="'+url(l.href)+'"'+attrs+'>'+esc(l.label)+'</a>';
    }).join('');
    var text = [
      it.no || '', it.title, it.desc || '',
      (it.tags || []).join(' '),
      it._group.title,
      vinfo.label,
      it.key ? '重点' : ''
    ].join(' ').toLowerCase();

    var chips = (it.no ? '<span class="no">'+esc(it.no)+'</span>' : '')
      + (it.key ? '<span class="keyb" title="核心重点">重点</span>' : '')
      + '<span class="status '+v+'">'+vinfo.label+'</span>';

    var hero = it.href
      ? '<a class="hero" href="'+url(it.href)+'">'+thumbHTML(it, idx)+'</a>'
      : '<div class="hero">'+thumbHTML(it, idx)+'</div>';

    return '<article class="card '+v+(it.key?' key':'')+'"'+(it.no?' id="card-'+esc(it.no)+'"':'')
      + ' data-view="'+v+'" data-key="'+(it.key?'1':'')+'" data-cat="'+esc(it._group.id)+'" data-href="'+(it.href?url(it.href):'')+'" data-text="'+esc(text)+'">'
      + hero
      + '<div class="body">'
      + (chips ? '<div class="chips">'+chips+'</div>' : '')
      + '<h4 class="title">'+(it.href?'<a href="'+url(it.href)+'">'+esc(it.title)+'</a>':esc(it.title))+'</h4>'
      + (it.desc ? '<p class="desc">'+esc(it.desc)+'</p>' : '')
      + (links ? '<div class="links">'+links+'</div>' : '')
      + '</div></article>';
  }

  var cardIdx = 0;
  groupsEl.innerHTML = C.groups.map(function(g){
    return '<section class="grp" id="'+esc(g.id)+'" data-g="'+esc(g.id)+'" data-sec="'+esc(g.section||'')+'">'
      + '<div class="ghead"><h3>'+esc(g.title)+'</h3><span class="cnt" data-cnt></span></div>'
      + '<div class="grid">'+g.items.map(function(it){ return card(it, cardIdx++); }).join('')+'</div></section>';
  }).join('') + '<div class="empty" id="empty" hidden>没有匹配的条目</div>';

  groupsEl.addEventListener('click', function(e){
    if(e.target.closest('a')) return;
    var c = e.target.closest('.card'); if(!c || !c.dataset.href) return;
    if(window.getSelection && String(window.getSelection())) return;
    window.location.href = c.dataset.href;
  });

  /* ---- 左侧分类导航 ---- */
  var catsEl = $('#cats'), cat = '全部';
  var catRow = function(id,title,icon,count){
    return '<button type="button" class="cat'+(id===cat?' on':'')+'" data-cat="'+esc(id)+'">'
      + '<svg><use href="#'+icon+'"/></svg><span class="lbl">'+esc(title)+'</span><span class="cnt">'+count+'</span></button>';
  };
  var keyCount = all.filter(function(i){ return i.key; }).length;
  var SECTIONS = C.sections || [];
  var secOf = {}; SECTIONS.forEach(function(s){ secOf[s.id] = s; });
  var secRow = function(s){
    var n = C.groups.filter(function(g){ return g.section===s.id; }).reduce(function(a,g){ return a+g.items.length; },0);
    return '<button type="button" class="cat sec'+(s.id===cat?' on':'')+'" data-cat="'+esc(s.id)+'" data-sec="1" title="查看「'+esc(s.title)+'」下的全部分类">'
      + '<span class="lbl">'+esc(s.title)+'</span><span class="cnt">'+n+'</span></button>';
  };
  catsEl.innerHTML = catRow('全部','全部','i-cat-all',all.length)
    + (keyCount ? catRow('key','核心重点','i-flag',keyCount) : '')
    + C.groups.map(function(g, i){
        var prev = C.groups[i-1];
        var head = (g.section && secOf[g.section] && (!prev || prev.section!==g.section)) ? secRow(secOf[g.section]) : '';
        return head + catRow(g.id, g.title, g.icon, g.items.length);
      }).join('');
  catsEl.addEventListener('click', function(e){
    var b = e.target.closest('.cat'); if(!b) return;
    cat = b.dataset.cat;
    catsEl.querySelectorAll('.cat').forEach(function(x){ x.classList.toggle('on', x===b); });
    apply();
  });

  /* ---- 状态图例 ---- */
  var legendEl = $('#legend'), viewFilter = null;
  var activeViews = Object.keys(VIEW).filter(function(k){
    return all.some(function(it){ return (it.view || 'ready') === k; });
  });
  legendEl.innerHTML = activeViews.map(function(k){
    var v = VIEW[k];
    return '<button type="button" class="lg v-'+k+'" data-view="'+k+'"><span class="dot"></span><b>'+v.label+'</b>&nbsp;<small>'+v.hint+'</small></button>';
  }).join('');
  legendEl.addEventListener('click', function(e){
    var b = e.target.closest('.lg'); if(!b) return;
    var k = b.dataset.view;
    viewFilter = (viewFilter===k) ? null : k;
    legendEl.querySelectorAll('.lg').forEach(function(x){ x.classList.toggle('on', x.dataset.view===viewFilter); });
    apply();
  });

  /* ---- 搜索 ---- */
  var q = '';
  $('#search').addEventListener('input', function(e){
    q = e.target.value.trim().toLowerCase();
    apply();
  });

  function apply(){
    var visibleTotal = 0;
    groupsEl.querySelectorAll('section.grp').forEach(function(sec){
      var secCat = sec.id;
      var showSection = (cat==='全部' || cat==='key' || cat===secCat || (secOf[cat] && sec.dataset.sec===cat));
      var n = 0;
      sec.querySelectorAll('.card').forEach(function(c){
        var ok = showSection && (cat!=='key' || c.dataset.key==='1') && (!viewFilter || c.dataset.view===viewFilter) && (!q || c.dataset.text.indexOf(q)>=0);
        c.hidden = !ok; if(ok) n++;
      });
      sec.hidden = n===0;
      if(showSection) visibleTotal += n;
      sec.querySelector('[data-cnt]').textContent = n + ' 项';
    });

    var gMatch = C.groups.filter(function(g){ return g.id===cat; })[0];
    $('#section-title').textContent = cat==='全部' ? '全部项目'
      : cat==='key' ? '核心重点'
      : secOf[cat] ? secOf[cat].title
      : gMatch ? gMatch.title : '全部项目';

    var totalForCat = cat==='全部' ? all.length
      : cat==='key' ? keyCount
      : all.filter(function(i){ return secOf[cat] ? i._group.section===cat : i._group.id===cat; }).length;

    $('#count').textContent = visibleTotal + ' / ' + totalForCat;
    $('#empty').hidden = visibleTotal>0;
  }
  apply();

  var initialCat = Array.from(catsEl.querySelectorAll('.cat')).find(function(b){ return b.dataset.cat === location.hash.slice(1); });
  if(initialCat) initialCat.click();

  /* ---- 主题切换（与站点总入口/DevEco 共用显式切换习惯） ---- */
  var root = document.documentElement, KEY = 'cindy-hub-theme';
  try{ var saved = localStorage.getItem(KEY); if(saved) root.setAttribute('data-theme', saved); }catch(e){}
  function effective(){
    return root.getAttribute('data-theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  }
  function paintBtn(){
    var dark = effective()==='dark';
    $('#theme-btn use').setAttribute('href', dark ? '#i-sun' : '#i-moon');
    $('#theme-label').textContent = dark ? '浅色' : '深色';
  }
  $('#theme-btn').addEventListener('click', function(){
    var next = effective()==='dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try{ localStorage.setItem(KEY, next); }catch(e){}
    paintBtn();
  });
  paintBtn();
})();
