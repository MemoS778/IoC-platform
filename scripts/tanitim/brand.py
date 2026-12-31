import sys
B=sys.argv[1]; mark=open(f'{B}/mark.svg').read()
fonts='<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@400..800&family=JetBrains+Mono:wght@500;600;700&display=swap">'
base='''html,body{margin:0}body{width:WWpx;height:HHpx;overflow:hidden;background:#0a0f14;color:#e6eef0;font-family:Archivo,sans-serif;position:relative}
.grid{position:absolute;inset:0;background-image:linear-gradient(#ffffff08 1px,transparent 1px),linear-gradient(90deg,#ffffff08 1px,transparent 1px);background-size:48px 48px;mask-image:radial-gradient(ellipse at 30% 50%,#000 30%,transparent 80%)}
.glow{position:absolute;width:1100px;height:1100px;border-radius:50%;background:radial-gradient(circle,#3cc4cc22,transparent 65%)}
.word{font:700 WORDpx 'JetBrains Mono',monospace;letter-spacing:-0.03em;margin:0}
.tag{font-size:TAGpx;line-height:1.3;color:#c9d8dc;margin:0}
.meta{font:500 METApx 'JetBrains Mono',monospace;color:#7f969c;margin:0}
.strip{display:flex;gap:7px}.strip i{flex:1;height:14px;border-radius:4px;background:#4a5a63}
.strip .f{background:#ff5f4a}.strip .c{background:#f0b03c}.strip .k{background:#3fbf8a}.strip .n{background:none;border:2px dashed #4a5a63;box-sizing:border-box}
.shot{position:absolute;border-radius:18px;overflow:hidden;border:2px solid #22323c;box-shadow:0 40px 120px #000a,0 0 0 1px #3cc4cc33}
.shot img{display:block;width:100%}
'''
strip='<div class="strip"><i class="f"></i><i class="f"></i><i class="c"></i><i class="k"></i><i class="k"></i><i class="k"></i><i class="k"></i><i class="n"></i><i class="n"></i></div>'
def page(name,w,h,word,tag,meta,body):
    css=base.replace('WW',str(w)).replace('HH',str(h)).replace('WORD',str(word)).replace('TAG',str(tag)).replace('META',str(meta))
    open(f'{B}/{name}.html','w').write(f'<!doctype html><html><head><meta charset="utf-8">{fonts}<style>{css}</style></head><body><div class="grid"></div>{body}</body></html>')
m=lambda px: mark.replace('<svg ',f'<svg width="{px}" height="{px}" ',1)
page('banner',1920,1080,112,40,26,f'''<div class="glow" style="left:-300px;top:-200px"></div>
<div class="shot" style="left:1010px;top:150px;width:1240px;transform:perspective(1800px) rotateY(-14deg) rotateX(4deg);transform-origin:left center"><img src="shot.png"></div>
<div style="position:absolute;left:128px;top:0;bottom:0;width:900px;display:flex;flex-direction:column;justify-content:center;gap:34px">
{m(132)}
<p class="word">IoC Platform</p>
<p class="tag">Tehdit göstergesini on beş ücretsiz kaynağa sor.<br>Kanıtıyla, tek bir soruşturma dosyasında gör.</p>
<div style="width:560px">{strip}</div>
<p class="meta">pasif · yerel · birleşik risk puanı yok · STIX 2.1</p>
</div>''')
page('social',1280,640,84,30,22,f'''<div class="glow" style="left:-380px;top:-420px"></div>
<div class="shot" style="left:720px;top:96px;width:860px;transform:perspective(1400px) rotateY(-14deg) rotateX(4deg);transform-origin:left center"><img src="shot.png"></div>
<div style="position:absolute;left:84px;top:0;bottom:0;width:640px;display:flex;flex-direction:column;justify-content:center;gap:26px">
{m(96)}<p class="word">IoC Platform</p>
<p class="tag">On beş ücretsiz kaynak, tek soruşturma dosyası.</p>
<div style="width:420px">{strip}</div></div>''')
page('outro',1920,1080,120,44,28,f'''<div class="glow" style="left:410px;top:-10px"></div>
<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:36px;text-align:center">
{m(150)}<p class="word">IoC Platform</p>
<p class="tag">Kanıtı kaynağıyla göster, hükmü analiste bırak.</p>
<div style="width:560px">{strip}</div>
<p class="meta">github.com/MemoS778/IoC-platform</p></div>''')
