from PIL import Image,ImageFont,ImageDraw
from pathlib import Path
import os,hashlib
os.chdir(Path(__file__).resolve().parent)
names=[c+'-'+s for c in ['knight','paladin','sorcerer','druid'] for s in 'mf']+['god','goddess']
labels=[x.split('-')[0].title() + (('  /  '+x[-1].upper()) if '-' in x else '') for x in names]
dirs=['N','NE','E','SE','S','SW','W','NW']
frames={}
unique=set()
for n in names:
    sheet=Image.open('sheets/'+n+'.png')
    assert sheet.mode=='RGBA' and sheet.size==(384,1024)
    for d in range(8):
        for f in range(3):
            x,y=f*128,d*128
            cell=sheet.crop((x,y,x+128,y+128))
            a,b,c,e=cell.getbbox()
            assert min(a,b,128-c,128-e)>0,(n,d,f,a,b,c,e)
            digest=hashlib.sha256(cell.tobytes()).digest()
            assert digest not in unique,(n,d,f)
            unique.add(digest)
            frames[n,d,f]=cell.crop((46,0,128,128))
print(len(unique),'unique frames')
fontdir=Path('/System/Library/Fonts/Supplemental')
def font(size,face='Arial Bold'):return ImageFont.truetype(str(fontdir/(face+'.ttf')),size)
bg='#0c1627';gold='#efc679';white='#ece8df'
def layout(w,h,title,sub):
    im=Image.new('RGB',(w,h),bg)
    dr=ImageDraw.Draw(im)
    dr.text((32,24),title,font=font(32,'Georgia Bold'),fill=white)
    dr.text((w-30,43),sub,font=font(16),fill=gold,anchor='rm')
    dr.line((30,83,w-30,83),fill='#786547')
    return im,dr
def put(im,frame,x,y,scale=1):
    tile=frame.resize((82*scale,128*scale),Image.Resampling.NEAREST)
    im.paste(tile,(x-41*scale,y-110*scale),tile)
im,dr=layout(1706,407,'JETYUM   /   The ten','01     •     SOUTH     /     IDLE     /     2×')
for i,n in enumerate(names):
    x=106+i*166
    dr.ellipse((x-52,306,x+52,324),fill='#172a41')
    put(im,frames[n,4,0],x,311,2)
    dr.text((x,366),labels[i],font=font(18),fill=gold,anchor='mm')
im.save('lineup.png')
im,dr=layout(1380,1460,'JETYUM   /   Turnarounds','02     •     ALL DIRECTIONS     /     1×')
for j,d in enumerate(dirs):dr.text((245+145*j,117),d,font=font(17),fill=gold,anchor='mm')
for i,n in enumerate(names):
    y=250+i*130
    if not i%2:dr.rectangle((24,y-111,1356,y+17),fill='#14243a')
    dr.text((38,y-40),labels[i],font=font(17),fill=white,anchor='lm')
    for j in range(8):put(im,frames[n,j,0],245+145*j,y)
im.save('directions.png')
# A single fixed palette keeps colors stable on the walk preview.
steps=[]
for d in [4,5,6,7,0,1,2,3]:
    for f in (0,1,2,1,2):
        im,dr=layout(1208,300,'JETYUM   /   Walk cycle','03     •     '+dirs[d]+'     /     1×')
        for i,n in enumerate(names):
            x=73+i*118
            dr.ellipse((x-26,217,x+26,227),fill='#172a41')
            put(im,frames[n,d,f],x,219)
            dr.text((x,268),labels[i],font=font(14),fill=white,anchor='mm')
        steps.append(im)
palette=steps[0].quantize(256)
seq=[i.quantize(palette=palette,dither=Image.Dither.NONE) for i in steps]
seq[0].save('walk.gif',save_all=True,append_images=seq[1:],loop=0,duration=[440,170,170,170,170]*8)
# Offline inspector embeds the original RGBA PNGs without resampling.
import base64,json
data=['data:image/png;base64,'+base64.b64encode(Path('sheets',name+'.png').read_bytes()).decode() for name in names]
page="""<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Jetyum · Sprite workshop</title><style>
*{box-sizing:border-box}body{background:#0b1424;color:#eff2fa;font:15px system-ui;margin:24px auto;padding:0 20px;max-width:1440px}
header,nav{display:flex;align-items:center;gap:8px;flex-wrap:wrap}h1{font:28px Georgia;color:#f1cd86;margin:0 auto 0 0}
button,select{font:inherit;color:inherit;cursor:pointer;background:#182943;border:1px solid #42526a;border-radius:6px;padding:8px 12px}
button[aria-pressed=true]{color:#101927;background:#edc680}
nav{margin:18px 0}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(245px,100%),1fr));gap:8px}
article{display:grid;justify-items:center;background:#172840;border:1px solid #293e57;border-radius:10px;overflow:hidden}
canvas,img{image-rendering:pixelated;max-width:100%}article button{margin:0 0 12px}dialog{background:#182a44;color:white;border:1px solid #d3ae69;border-radius:8px;max-height:90vh}dialog img{display:block}
dialog form{position:sticky;top:0;display:flex;justify-content:space-between;align-items:center;background:#182a44}
</style><header><h1>Jetyum · Sprite workshop</h1><select aria-label="Pose"><option>Walk</option><option>Idle</option><option>Left step</option><option>Right step</option></select><button id="turn">Auto rotate</button></header>
<nav></nav><main></main><dialog><form method="dialog"><strong></strong><button>Close</button></form><img alt="Complete sprite sheet"></dialog>
<script>
const urls=URLS,labels=LABELS,dir=['N','NE','E','SE','S','SW','W','NW'];
let d=4,auto=false;
const q=s=>document.querySelector(s),mode=q('select'),dialog=q('dialog');
const buttons=dir.map((name,i)=>{let b=document.createElement('button');b.textContent=name;b.onclick=()=>{auto=false;d=i;paint()};q('nav').append(b);return b});
q('#turn').onclick=()=>{auto=!auto;paint()};
const cards=urls.map((src,i)=>{
 let a=document.createElement('article'),c=document.createElement('canvas'),b=document.createElement('button'),img=new Image();
 c.width=246;c.height=366;img.src=src;b.textContent=labels[i]+' · Sheet';
 b.onclick=()=>{q('dialog img').src=src;q('strong').textContent=labels[i];dialog.showModal()};
 a.append(c,b);q('main').append(a);return {c,img}
});
function paint(){
 buttons.forEach((b,i)=>b.setAttribute('aria-pressed',d===i));q('#turn').setAttribute('aria-pressed',auto);
 const f=mode.selectedIndex?mode.selectedIndex-1:1+Math.floor(performance.now()/180)%2;
 for(const {c,img} of cards){
  if(!img.naturalWidth)continue;
  const ctx=c.getContext('2d');ctx.imageSmoothingEnabled=false;ctx.clearRect(0,0,c.width,c.height);
  ctx.drawImage(img,f*128+46,d*128,82,128,0,-15,246,384)
 }
}
setInterval(paint,90);setInterval(()=>{if(auto)d=(d+1)%8},1440);paint()
</script>"""
Path('workshop.html').write_text(page.replace('URLS',json.dumps(data)).replace('LABELS',json.dumps(labels)))
print('Bounds',min(c.getbbox()[0] for c in frames.values()),max(c.getbbox()[2] for c in frames.values()),min(c.getbbox()[1] for c in frames.values()),max(c.getbbox()[3] for c in frames.values()))
im,dr=layout(1060,595,'JETYUM   /   The divine pair','04     •     SOUTH     /     IDLE     /     3×')
for i,(name,role,theme) in enumerate([('god','Sorcerer','Destruction   •   Power   •   Judgment'),('goddess','Druid','Creation   •   Nature   •   Blessings')]):
    x=270+520*i
    dr.ellipse((x-76,424,x+76,452),fill='#1b2b42')
    put(im,frames[name,4,0],x,431,3)
    dr.text((x,488),name.title(),font=font(27,'Georgia Bold'),fill=gold,anchor='mm')
    dr.text((x,526),role,font=font(19),fill=white,anchor='mm')
    dr.text((x,559),theme,font=font(16),fill='#aac1d3',anchor='mm')
im.save('divine-pair.png')
