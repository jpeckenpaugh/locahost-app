// Offline character workshop. Run with node render.cjs. No game data is written.
const path = require('node:path');
const fs = require('node:fs');
const {encode} = require('../../../../jetyum/editor/lib/png.js');
const cast = [
 // name, complexion, hair, style, main, secondary, trim
 ['knight-m','995434','30202a','fade','b92643','adb9d2','ffbf51'],
 ['knight-f','d39262','392334','braid','a2213d','9daecb','ffca64'],
 ['paladin-m','e7a063','273052','knot','234688','bb6933','ffc263'],
 ['paladin-f','8e482e','3a2030','puff','fff2c9','9f552b','ffbc4b'],
 ['sorcerer-m','af6844','d9d4dc','locs','372576','6440ac','ffba4f'],
 ['sorcerer-f','f4b18a','b83a20','waves','712697','a241b9','ffc961'],
 ['druid-m','f2b18a','b7431d','copper','37592b','92ad33','e7a545'],
 ['druid-f','ac5936','40202c','curls','0e624d','569638','ffc14a'],
 ['god','248af0','dce5ff','mane','301952','5962a2','ffc052'],
 ['goddess','51bd75','f69070','bloom','127668','a4d64b','ffda72']
];
const tau=Math.PI*2, {sin,cos,round,sqrt,hypot,abs,max,min}=Math;
const shade=(c,f)=>c.match(/../g).map(a=>max(0,min(255,round(parseInt(a,16)*f))).toString(16).padStart(2,'0')).join('');
const leather='673427', ink='241629', cream='fff3cb', steel='c3d7e9';
const N=128, stride=N*N, idx=(x,y,z)=>x+64+(y+64)*N+(z+5)*stride;
function sculpt([id,skin,hair,style,main,accent,gold],step){
 const vox=new Uint32Array(stride*N);
 const knight=id.startsWith('knight'), divine=id==='god', druid=id.startsWith('druid')||id==='goddess',
 archer=id.startsWith('paladin'), mage=id.startsWith('sorcerer'), woman=id.endsWith('f')||id==='goddess';
 const goddess=id==='goddess', celestial=divine||goddess;
 const metal=knight||divine, robe=mage||druid||divine;
 const lift=step?1:0, deep=shade(main,.53), shadow=shade(hair,.66), light=shade(hair,1.26);
 // Fill opaque ellipsoids in a common model space. +y is forward, +z is up.
 function ell(c,x,y,z,w,d=w,h=w){
   const color=parseInt(c,16);
   for(let k=Math.ceil(z-h);k<=z+h;k++) for(let j=Math.ceil(y-d);j<=y+d;j++){
     const r=1-((k-z)/h)**2-((j-y)/d)**2;
     if(r<0)continue;
     const dx=w*sqrt(r);
     vox.fill(color,idx(Math.ceil(x-dx),j,k),idx(Math.floor(x+dx)+1,j,k));
   }
 }
 function line(c,a,b,r=1,t=r){
   const n=Math.ceil(hypot(...a.map((v,i)=>v-b[i]))*1.3)||1;
   for(let i=0;i<=n;i++)ell(c,...a.map((v,j)=>v+(b[j]-v)*i/n),r+(t-r)*i/n);
 }
 function chain(c,points,r,t=r){points.slice(1).forEach((b,i)=>line(c,points[i],b,r,t))}
 const gem=(x,y,z,c)=>{ell(gold,x,y,z,3,2,4);ell(c,x,y+1.5,z,2,1.6,2.8);ell('fffbea',x-1,y+3,z+1,1)};
 // Tapered, fluted travelling cloak with woven borders and a split hem.
 const hem=divine?6:knight?16:archer?23:9;
 for(let z=hem;z<=64;z++){
   const t=(64-z)/(64-hem), w=15+7*t, flutter=step*t*2;
   for(let x=-Math.floor(w);x<=w;x++){
     const u=x/w, fold=cos(u*15);
     if(z<hem+abs(u)*4+fold*1.5)continue;
     const y=-8-t*6+u*u*8+fold*1.4+flutter*u;
     const edge=abs(x)>w-2||z<hem+abs(u)*4+fold*1.5+2;
     ell(edge?gold:shade(main,.8+.16*fold),x,y,z,1.2,1.6,1);
   }
 }
 // Articulated legs and metal greaves. Feet move in opposing phases.
 for(const s of [-1,1]){
   const phase=step*s, x=s*(woman?5:6), y=phase*8, up=phase<0?4:0;
   line('453245',[x,0,34],[x,y*.65+1,18+up],5,4.2);
   line(metal?accent:leather,[x,y*.65+1,18+up],[x,y,5+up],5,4);
   ell(metal?steel:'95532c',x,y*.65+2,17+up,5,5,5);
   ell(gold,x,y*.65+2,16+up,5.3,5.1,1.4);
   ell(ink,x,y+2,1+up,5,7,1.6);
   ell(metal?accent:leather,x,y+2,4+up,5,7,3.4);
   ell(gold,x,y+1,7+up,4.7,5,1.2);
 }
 if(robe||knight||archer){
   const bottom=robe?10:24;
   for(let z=bottom;z<=39;z++){
     const t=(39-z)/(39-bottom), w=10+t*(robe?7:4), d=7+t*4;
     const edge=z<bottom+2;
     ell(edge?gold:deep,0,0,z,w,d,1.2);
     for(const s of [-1,1]){
       ell(edge?gold:main,s*w*.59,3,z,w*.46,d*.81,1);
       ell(gold,s*(4+t*2),d,z,1.1,1.1,1.2);
     }
     ell(edge?gold:(druid?cream:main),0,d,z,4+t*2,1.5,1.1);
   }
   for(const s of [-1,1])chain(gold,[[0,12,bottom+3],[s*3,12,bottom+7],[0,11,bottom+11]],1);
 }
 // Mantle and raised embroidery on the back.
 ell(main,0,-8,60,16,5,6);
 if(knight||style==='copper'){
   for(const side of [-1,1]){
     chain(gold,[[0,-14,56],[side*6,-14,48],[0,-15,40]],1.25);
     line(gold,[0,-15,47],[side*9,-13,54],1.2);
   }
   line(gold,[0,-14,56],[0,-16,35],1.2);
   ell(cream,0,-16,47,2);
 }
 const armor=metal?accent:archer?'aa602e':main;
 ell(armor,0,0,49,13,8,17);
 ell(armor,0,0,56,woman?14:16,10,10);
 for(const s of [-1,1]){
    chain(gold,[[s*12,6,60],[s*6,10,55],[0,10,52]],1.5);
    line(shade(armor,.65),[s*11,5,50],[0,9,46],1.4);
    if(metal)line(cream,[s*10,7,56],[s*5,10,54],1);
 }
 if(archer||druid)line(leather,[-12,8,61],[10,9,41],2.4);
 ell(leather,0,0,40,13,9.4,4.6);
 ell(gold,0,10,40,4,2,3.8);ell(ink,0,12,40,2,1,2);
 ell('944420',-10,7,37,4,3,5);ell(gold,-10,10,38,1.5);
 ell(skin,0,0,67,6,6,6);
 ell(main,0,0,62,17,10,5);
 gem(0,10,60,divine?'45ecff':mage?'64fafa':druid?'82dd70':knight?'bb2444':'317edc');
 for(const s of [-1,1]){
   if(celestial){
     // Three separated shoulder sockets, elbows, gold cuffs and articulated hands.
     // Rear palms point up, middle palms face out, the lower hands open down.
     for(const tier of [-1,0,1]){
       const x=s*(tier===0?30:26),y=3-tier*8+step*s,z=55+tier*20+lift;
       const elbow=[s*22,y*.5,54+tier*10];
       const wrist=[x-s*2,y,z-tier*4];
       line(armor,[s*12,0,55+tier*6],elbow,4.5,3.5);
       line(skin,elbow,wrist,3.6,2.3);
       ell(gold,...wrist,3.3,3.2,2.6);
       ell(skin,x,y,z,3.9,2.6,4.6);
       const angle=tier===1?.12:tier===0?1.12:2.62;
       for(let f=0;f<4;f++){
         const a=angle+(f-1.5)*.26;
         const len=[7,9,8,6][f]-(tier===0&&f>=2?2:0);
         const point=(r,dy)=>[x+s*(sin(a)*r+(f-1.5)*.95*cos(angle)),y+dy,
                              z+cos(a)*r-(f-1.5)*.95*sin(angle)];
         line(skin,point(2,0),point(len,tier===0?2:0),1.25,.9);
       }
       line(skin,[x,y+1,z],[x+s*5*sin(angle-1.2),y+2,z+5*cos(angle-1.2)],1.65,1);
       ell(shade(skin,1.24),x,y+2,z,2,1,2);
     }
   }else{
   const arm=s*17, swing=-s*step*4, handZ=(mage&&s===1?57:42)+lift;
   const hx=mage&&s===1?25:s*19, hy=10+swing;
   line(armor,[s*14,0,60],[arm,1,48],5.2,4.5);
   line(robe?main:armor,[arm,1,48],[hx,hy,handZ],5,robe?6:4);
   ell(gold,hx,hy-2,handZ+1,5,3,4);
   ell(knight?leather:skin,hx,hy+4,handZ,4,4,4);
   if(mage&&s===1)ell(skin,hx,hy+3,handZ+3,5,4,2.6);
   }
   if(metal){
     for(let i=0;i<3;i++){
       ell(gold,s*(16+i),0,55+i*4,7.5,9,4);
       ell(accent,s*(16+i),0,57+i*4,7.7,9,4.7);
     }
     ell(gold,s*18,8,62,2);
   }else if(druid){
     for(let i=0;i<5;i++){
       const a=i*.77;
       line(i%2?accent:shade(accent,.78),[s*9,0,66],[s*(14+8*sin(a)),9*cos(a),53+i%3*3],4,1);
     }
   }else{
     ell(main,s*16,0,60,7,8,6);
     line(gold,[s*12,6,63],[s*20,6,58],1.4);
   }
 }
 // Class props.
 if(knight){
   const x=-19,y=15+step*4;
   line(leather,[x,y,34],[x,y,49],2);
   ell(gold,x,y,50,3);ell(gold,x,y,35,9,2,2);
   for(const s of [-1,1])line(gold,[x,y,36],[x+s*9,y,32],2,1);
   line(steel,[x,y,32],[x,y,8],3.5,1);
   line(cream,[x-1,y+3,32],[x,y+1,8],1.1,.6);
   gem(x,y+2,35,'b21937');
   if(woman){
     for(let z=20;z<56;z++){
       const w=min(10,(z-19)*.55,(60-z)*1.75);
       ell(gold,19,14,z,w,3,1);
       if(w>2)ell('293450',19,16,z,w-2,2,1);
     }
     line(gold,[19,19,29],[19,19,49],1);
     for(const s of [-1,1])line(gold,[19,19,35],[19+s*5,19,44],1.3);
   }
 }
 if(archer){
   const y=14-step*4;
   for(const s of [-1,1]){
     chain(gold,[[19,y,43],[24,y,43+s*11],[23,y,43+s*19],[19,y,43+s*25]],2,1.2);
     line('e2d7b1',[18,y,43],[19,y,43+s*25],.7);
   }
   line(leather,[-4,-12,36],[-16,-12,65],5);
   ell(gold,-16,-12,65,6,6,2);
   for(let i=0;i<4;i++){
     const x=-21+i*3;line('b47c44',[-14,-12,59],[x,-13,76+i%2*3],1);
     line(cream,[x+1,-13,73],[x,-13,78+i%2*3],1.5,.9);
   }
 }
 if(mage){
   const c=woman?'48fff6':'cb65ff';
   for(let i=-7;i<=7;i++)ell(c,26,11-step*4,72+i,(8-abs(i))*.7,(8-abs(i))*.7,1);
   line(cream,[25,15-step*4,70],[24,14-step*4,75],1);
   if(woman)chain(c,[[26,11,74],[23,12,80],[27,11,85],[25,11,89]],2.5,.7);
   for(let i=0;i<4;i++)ell(c,26+7*cos(i*1.6),11,72+9*sin(i*1.6),1);
 }
 if(druid&&!goddess){
   const y=14+step*4;
   line('a9612c',[-21,y,3],[-19,y,64],2,2.5);
   chain('c18845',[[-19,y,63],[-24,y,71],[-23,y,80],[-19,y,86]],2.6,1);
   for(const s of [-1,1]){
     chain(gold,[[-22,y,72],[-22+s*7,y,78],[-22+s*8,y,84]],1.7,1);
     if(woman)ell('9acc33',-22+s*6,y,78,3,2,4);
   }
 }
 // Head, ears, eyes, eyebrows, nose and lower lip.
 ell(skin,0,1,79,13,12,14);
 ell(skin,0,4,74,10,10,9);
 for(const s of [-1,1]){
   ell(skin,s*12,1,77,2.5,3,4);
   ell(gold,s*13,2,74,1.5);
   ell('ffecd0',s*5,12.7,78,2.7,1.4,2.3);
   ell(ink,s*5,14,78,1.7,1.1,2.4);
   ell('ffffff',s*5-1,15,79,.95);
   line(shadow,[s*3,13,81],[s*8,11,82],1.15);
 }
 ell(shade(skin,1.1),0,14,75,1.7,1.6,2);
 ell(woman?'92383b':'61312a',0,13.8,71,2.4,1,1);
 ell(hair,0,-3,82,14,13,13);
 ell(hair,0,0,88,14,12,7);
 if(style==='fade'||style==='copper'||style==='curls'||style==='puff'){
   for(let j=0;j<22;j++){
     const a=j*2.4;
     ell(j%3===0?light:hair,12*cos(a),11*sin(a),88+sin(j*4)*2,3.4);
   }
 }
 if(style==='braid')for(let i=-5;i<=5;i++){
    ell(i%2?light:shadow,i*2.5,9-abs(i),91-abs(i)*.4,3.6,4,3.6);
    if(i%3===0)ell(gold,i*2.5,12-abs(i),92-abs(i)*.4,1.6);
 }
 if(['fade','copper','mane','locs'].includes(style)){
   const beard=style==='mane'?4:style==='copper'?6:2;
   for(let i=-9;i<=9;i++)ell(i%3?hair:light,i,12-i*i*.06,68+abs(i)*.55,2,2.2,beard);
   for(const s of [-1,1])line(hair,[s*1,14,72],[s*7,12,70],1.4,1.8);
 }
 for(const s of [-1,1]){
   if(style!=='fade')line(hair,[s*10,6,88],[s*13,3,77],4,2);
   if(style==='knot'||style==='braid'){
     for(let i=0;i<9;i++)ell(i%2?light:hair,s*13*sin(i*.34),11*cos(i*.34),86+i*.5,3,3,3.5);
     ell(gold,s*10,9,87,1.5);
   }
 }
 if(style==='fade'||style==='copper'){
   for(let i=0;i<44;i++){
     const a=i*2.4,r=sqrt(i/44);
     ell(i%3?hair:light,12*r*cos(a),10*r*sin(a),94-7*r*r,3.5,3.5,3.2);
   }
 }
 if(style==='knot'||style==='braid'||style==='puff'){
   ell(hair,0,-8,94,7,7,6);ell(gold,0,-12,92,7.5,3,4);
   for(let i=0;i<11;i++){
     const x=style==='braid'?(-12-3*sin(i*.6)):sin(i*.5)*3;
     const y=style==='braid'?min(12,-2+3*i):-17;
     const z=(style==='braid'?83:92)-i*3.6;
     if(style==='puff'){
       if(i<7)for(let j=0;j<7;j++)ell((j+i)%3?hair:light,x+8*cos(j+i),y+6*sin(j+i),z+sin(j)*2,4.6);
     }else ell(i===9?gold:i%2?light:hair,x+i%2*2,y,z,style==='braid'?4:6,4,4);
   }
 }
 if(['waves','curls','locs','mane','bloom'].includes(style)){
   for(let j=0;j<14;j++){
     const a=(j/13-.5)*3.7, length=style==='mane'?13:style==='curls'?8:10;
     const r=style==='locs'?2.4:style==='curls'?5.3:4;
     for(let i=0;i<=length;i++){
       const wave=style==='locs'?sin(i+j):sin(i*1.4+j)*2;
       const x=sin(a)*(12+min(i,4)+wave),y=-cos(a)*(12+min(i,5))-2;
       const z=87-i*4+j%3;
       ell(style==='locs'&&i===8&&j%2?gold:j%3===0?light:j%3===1?shadow:hair,x,y,z,r,r,4.8);
     }
   }
   for(let j=-4;j<=4;j++){
     ell(j%2?light:hair,j*3,8-abs(j),89-abs(j),4,5,5);
     if(style==='curls'&&j%2){
       for(let i=0;i<5;i++)ell(gold,j*3+2*cos(i*tau/5),12-abs(j),90-abs(j)+2*sin(i*tau/5),1.6);
       ell('cf6325',j*3,13-abs(j),90-abs(j),1.4);
     }
   }
 }
 if(goddess){
   // Garland around the crown, with alternating white and rose blossoms.
   for(let i=0;i<20;i++){
     const a=tau*i/20,x=15*cos(a),y=14*sin(a),z=91+cos(a*2);
     ell('23643c',x,y,z,3.7);
     line('95cf48',[x,y,z],[x*1.2,y*1.2,z+6],2,.7);
     if(i%2)continue;
     for(let j=0;j<5;j++){
       const b=tau*j/5;
       ell(i%4?cream:'ff5784',x*1.12+2.5*sin(a)*cos(b),y*1.12-2.5*cos(a)*cos(b),z+2.5*sin(b),2);
     }
     ell(gold,x*1.25,y*1.25,z,1.8);
   }
   for(let i=0;i<11;i++){
     const a=i*Math.PI/10;
     line('67bf65',[18*cos(a),-12,78+19*sin(a)],[24*cos(a),-12,78+27*sin(a)],3,.6);
     ell(gold,20*cos(a),-11,78+22*sin(a),1.7);
   }
 }
 if(divine){
   for(let i=0;i<96;i++){
     const a=i*tau/96;
     ell(gold,20*cos(a),-13,81+20*sin(a),1.4);
     if(i%6===0)line(gold,[20*cos(a),-13,81+20*sin(a)],[26*cos(a),-13,81+26*sin(a)],1,.65);
     ell(gold,14*cos(a),13*sin(a),89,1.8);
   }
   gem(0,13,90,'69f6ff');
 }
 return vox;
}

// Extract surface voxels, estimating normals across a small neighbourhood.
function surface(v){
 const points=[];
 for(let i=0;i<v.length;i++){
   const c=v[i]; if(!c||v[i-1]&&v[i+1]&&v[i-N]&&v[i+N]&&v[i-stride]&&v[i+stride])continue;
   const normal=[1,N,stride].map(d=>[1,2,3].reduce((a,k)=>a+!!v[i-k*d]-!!v[i+k*d],0));
   const len=hypot(...normal)||1;
   points.push([(i%N)-64,((i>>7)%N)-64,(i>>14)-5,c,...normal.map(x=>x/len)]);
 }
 return points;
}
function project(points,dir){
 const a=(4-dir)*Math.PI/4,C=cos(a),S=sin(a), tilt=.445,up=sqrt(1-tilt*tilt);
 const depth=new Float32Array(stride).fill(-999),pix=new Uint32Array(stride);
 for(const [x,y,z,c,nx,ny,nz] of points){
   const h=y*C-x*S,px=87+x*C+y*S,py=110+h*tilt-z*up;
   const l=-(nx*C+ny*S)*.46+(ny*C-nx*S)*.47+nz*.75;
   const factor=l>.82?1.21:l>.5?1.05:l>.13?.88:l>-.28?.71:.54;
   const value=(min(255,round((c>>16)*factor))<<16)+(min(255,round(((c>>8)&255)*factor))<<8)+min(255,round((c&255)*factor));
   for(let j=Math.floor(py);j<=Math.ceil(py);j++)for(let i=Math.floor(px);i<=Math.ceil(px);i++){
     const k=j*N+i,dist=(i-px)**2+(j-py)**2, d=h*up+z*tilt-dist*.8;
     if(dist>1.15||depth[k]>=d)continue;
     if(i<1||i>126||j<1||j>126)throw Error('Outside frame '+[dir,i,j]);
     depth[k]=d;pix[k]=value;
   }
 }
 const data=Buffer.alloc(stride*4);
 for(let i=0;i<stride;i++){
   const adjacent=[i-1,i+1,i-N,i+N];
   let color=pix[i];
   if(!color){
     if(!adjacent.some(k=>pix[k]))continue;
     color=0x171326;
   }else if(adjacent.some(k=>depth[k]-depth[i]>4))color=(color&0xfefefe)>>1;
   data.writeUInt32BE(color*256+255,i*4);
 }
 return data;
}
for(const actor of cast){
 const sheet=Buffer.alloc(384*1024*4);
 for(const [f,step] of [0,1,-1].entries()){
   const mesh=surface(sculpt(actor,step));
   for(let d=0;d<8;d++){
     const frame=project(mesh,d);
     for(let y=0;y<N;y++)frame.copy(sheet,((d*N+y)*384+f*N)*4,y*N*4,(y+1)*N*4);
   }
 }
 fs.writeFileSync(path.join(__dirname,'sheets',actor[0]+'.png'),encode(384,1024,sheet));
 console.log(actor[0]);
}
