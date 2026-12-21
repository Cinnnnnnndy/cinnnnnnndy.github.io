#!/usr/bin/env python3
"""Build the browsable design handoff, QA contact sheets and import ZIP."""
from __future__ import annotations
import json
import zipfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent
MANIFEST = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
STEPS = MANIFEST["steps"]
WIDTH, HEIGHT = MANIFEST["artboardSize"]

for step in STEPS:
    with Image.open(ROOT / "pixso-artboards" / step["file"]) as image:
        assert image.size == (WIDTH, HEIGHT), f"Wrong size: {step['file']} {image.size}"
assert not json.loads((ROOT / "layout-audit.json").read_text(encoding="utf-8")), "Layout audit is not clean"

TEMPLATE = r'''<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>DevEco 8.0 当代版 · 1920×1080 设计稿</title>
<style>
:root{color-scheme:dark;--bg:#111315;--panel:#1b1e21;--line:#30353a;--text:#edf0f2;--muted:#9aa3ad;--blue:#0a59f7}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:13px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif}button,a{font:inherit}button{cursor:pointer}.top{height:64px;display:flex;align-items:center;gap:18px;padding:0 24px;border-bottom:1px solid var(--line);background:#181b1e;position:sticky;top:0;z-index:5}.brand{font-size:16px;font-weight:650;white-space:nowrap}.meta{color:var(--muted);font-size:12px}.spacer{flex:1}.btn{height:32px;padding:0 12px;border:1px solid var(--line);border-radius:6px;background:#24282c;color:var(--text);text-decoration:none;display:inline-flex;align-items:center;justify-content:center}.btn:hover,.btn.active{border-color:#527dd3;background:#25344d}.layout{display:grid;grid-template-columns:248px minmax(0,1fr);min-height:calc(100vh - 64px)}.side{border-right:1px solid var(--line);background:var(--panel);padding:18px 12px;position:sticky;top:64px;height:calc(100vh - 64px);overflow:auto}.side h2{font-size:11px;color:var(--muted);font-weight:500;margin:0 8px 12px}.group-link{display:flex;align-items:center;gap:8px;width:100%;padding:9px 10px;border:0;border-radius:6px;background:transparent;color:var(--text);text-align:left}.group-link:hover{background:#272c31}.group-link span{margin-left:auto;color:var(--muted);font-size:11px}.notice{margin:20px 6px 0;padding:12px;border:1px solid var(--line);border-radius:8px;color:var(--muted);font-size:11px}.content{padding:28px 32px 64px;min-width:0}.group{margin:0 0 38px;scroll-margin-top:86px}.group-head{display:flex;align-items:baseline;gap:12px;margin:0 0 16px}.group-head h2{font-size:17px;margin:0}.group-head span{color:var(--muted);font-size:12px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:18px}.card{padding:0;border:1px solid var(--line);border-radius:9px;background:var(--panel);overflow:hidden;color:var(--text);text-align:left}.card:hover{border-color:#527dd3;transform:translateY(-1px)}.thumb{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;background:#17191b;border-bottom:1px solid var(--line)}.card-info{display:flex;align-items:center;gap:10px;padding:11px 12px}.num{font:11px ui-monospace,SFMono-Regular,monospace;color:#80a8ff}.card-title{font-weight:550}.card-step{margin-left:auto;color:var(--muted);font-size:11px}.viewer{display:none;height:calc(100vh - 64px);grid-template-rows:48px minmax(0,1fr) 112px;background:#0e1012}.viewer-bar{display:flex;align-items:center;gap:12px;padding:0 20px;border-bottom:1px solid var(--line);background:var(--panel)}.viewer-title{font-weight:600}.stage{display:flex;align-items:center;justify-content:center;min-height:0;padding:20px}.stage img{display:block;max-width:100%;max-height:100%;object-fit:contain;box-shadow:0 8px 36px #0008}.film{display:flex;gap:10px;padding:12px 16px;overflow:auto;border-top:1px solid var(--line);background:var(--panel)}.film button{flex:0 0 142px;padding:0;border:2px solid transparent;border-radius:5px;background:#111;overflow:hidden}.film button.active{border-color:#5d91ff}.film img{width:100%;display:block}.film span{display:block;padding:3px 4px;color:var(--muted);font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}body.single .layout,body.single .top .overview-only{display:none}body.single .viewer{display:grid}body.single .top{position:relative}@media(max-width:800px){.layout{grid-template-columns:1fr}.side{display:none}.content{padding:20px 14px}.meta{display:none}.top{padding:0 14px;gap:10px}.brand{font-size:14px}}
</style>
</head>
<body>
<header class="top"><div class="brand">DevEco 8.0 当代版</div><div class="meta">修复后设计稿 · 1920 × 1080 · <span id="count"></span> 个步骤</div><div class="spacer"></div><button class="btn" id="overviewBtn">步骤总览</button><a class="btn" href="deveco-1920x1080-pixso.zip" download>下载画板包</a><a class="btn overview-only" href="prototype/standalone.html?right=preview" target="_blank">打开修复原型</a></header>
<div class="layout"><aside class="side"><h2>PIXSO 页面 / PAGE TREE</h2><nav id="groups"></nav><div class="notice">PNG 为 1920×1080 实际像素，可按编号批量导入 Pixso。此包是栅格设计稿交付，不是原生 .pix 矢量工程。</div></aside><main class="content" id="content"></main></div>
<section class="viewer" id="viewer"><div class="viewer-bar"><button class="btn" id="backBtn">← 总览</button><button class="btn" id="prevBtn">上一步</button><span class="viewer-title" id="viewerTitle"></span><div class="spacer"></div><span class="meta" id="viewerMeta"></span><a class="btn" id="downloadBtn" download>下载当前页</a><button class="btn" id="nextBtn">下一步</button></div><div class="stage"><img id="stageImg" alt="当前设计稿"></div><div class="film" id="film"></div></section>
<script>
const data=__MANIFEST__,steps=data.steps,content=document.getElementById('content'),groups=document.getElementById('groups'),film=document.getElementById('film');
let current=0;const src=s=>'pixso-artboards/'+encodeURIComponent(s.file);document.getElementById('count').textContent=steps.length;
const names=[...new Set(steps.map(s=>s.group))];
names.forEach((name,i)=>{const list=steps.filter(s=>s.group===name),section=document.createElement('section');section.className='group';section.id='group-'+i;section.innerHTML=`<div class="group-head"><h2>${name}</h2><span>${list.length} 个画板</span></div><div class="grid"></div>`;const grid=section.querySelector('.grid');list.forEach(s=>{const b=document.createElement('button');b.className='card';b.innerHTML=`<img class="thumb" loading="lazy" src="${src(s)}" alt="${s.title}"><div class="card-info"><span class="num">${String(s.order).padStart(2,'0')}</span><span class="card-title">${s.title}</span><span class="card-step">STEP ${String(s.groupStep).padStart(2,'0')}</span></div>`;b.onclick=()=>openStep(s.order-1);grid.appendChild(b)});content.appendChild(section);const a=document.createElement('button');a.className='group-link';a.innerHTML=`${name}<span>${list.length}</span>`;a.onclick=()=>{document.body.classList.remove('single');section.scrollIntoView({behavior:'smooth'})};groups.appendChild(a)});
steps.forEach(s=>{const b=document.createElement('button');b.innerHTML=`<img loading="lazy" src="${src(s)}" alt=""><span>${String(s.order).padStart(2,'0')} ${s.title}</span>`;b.onclick=()=>openStep(s.order-1);film.appendChild(b)});
function openStep(i){current=(i+steps.length)%steps.length;const s=steps[current];document.body.classList.add('single');document.getElementById('stageImg').src=src(s);document.getElementById('viewerTitle').textContent=s.title;document.getElementById('viewerMeta').textContent=`${String(s.order).padStart(2,'0')} / ${steps.length} · ${s.group} · 1920×1080`;const d=document.getElementById('downloadBtn');d.href=src(s);d.download=s.file;[...film.children].forEach((b,j)=>b.classList.toggle('active',j===current));film.children[current].scrollIntoView({block:'nearest',inline:'center'});window.scrollTo(0,0)}
function overview(){document.body.classList.remove('single')}document.getElementById('overviewBtn').onclick=overview;document.getElementById('backBtn').onclick=overview;document.getElementById('prevBtn').onclick=()=>openStep(current-1);document.getElementById('nextBtn').onclick=()=>openStep(current+1);document.addEventListener('keydown',e=>{if(!document.body.classList.contains('single'))return;if(e.key==='ArrowLeft')openStep(current-1);if(e.key==='ArrowRight')openStep(current+1);if(e.key==='Escape')overview()});
</script></body></html>'''
(ROOT / "index.html").write_text(TEMPLATE.replace("__MANIFEST__", json.dumps(MANIFEST, ensure_ascii=False)), encoding="utf-8")

review = ROOT / "review"
review.mkdir(exist_ok=True)
font_path = Path("/System/Library/Fonts/PingFang.ttc")
font = ImageFont.truetype(str(font_path), 18) if font_path.exists() else ImageFont.load_default(size=18)
for sheet_index in range((len(STEPS) + 8) // 9):
    sheet = Image.new("RGB", (1440, 930), "#15181b")
    draw = ImageDraw.Draw(sheet)
    for slot, step in enumerate(STEPS[sheet_index * 9:sheet_index * 9 + 9]):
        x, y = (slot % 3) * 480, (slot // 3) * 310
        with Image.open(ROOT / "pixso-artboards" / step["file"]) as image:
            image = image.convert("RGB").resize((480, 270), Image.Resampling.LANCZOS)
            sheet.paste(image, (x, y))
        draw.text((x + 10, y + 280), f"{step['order']:02d}  {step['title']}", fill="#edf0f2", font=font)
    sheet.save(review / f"contact-{sheet_index + 1:02d}.png")

zip_path = ROOT / "deveco-1920x1080-pixso.zip"
with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as bundle:
    for path in sorted(ROOT.rglob("*")):
        if not path.is_file() or path == zip_path or "review" in path.parts or "__pycache__" in path.parts or "deveco-1920x1080-pixso" in path.parts:
            continue
        bundle.write(path, path.relative_to(ROOT))
print(f"Verified {len(STEPS)} artboards at {WIDTH}x{HEIGHT}; index and ZIP built: {zip_path.name}")
