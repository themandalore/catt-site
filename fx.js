/* Line drawings for CATT: a wormhole, a forking tube, a field of timelines and a throat. Canvas 2D, no dependencies. */
(()=>{
const INK='#000',F='#2a78d6',S='#d9602b',TAU=Math.PI*2;
const ss=(a,b,x)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)};
const clamp=(x,a,b)=>x<a?a:x>b?b:x;
const rnd=n=>{let x=Math.imul(n^0x9e3779b9,0x85ebca6b);x^=x>>>13;x=Math.imul(x,0xc2b2ae35);x^=x>>>16;return (x>>>0)/4294967296};
const noise=(x,k)=>{const i=Math.floor(x),f=x-i,u=f*f*(3-2*f);return (rnd(i*131+k*7919)*(1-u)+rnd((i+1)*131+k*7919)*u)*2-1};
const cs=(()=>{const m={};return n=>m[n]||(m[n]=Array.from({length:n+1},(_,i)=>[Math.cos(i/n*TAU),Math.sin(i/n*TAU)]))})();

/* 1. Flight through a wormhole that keeps dividing. The traveller follows one branch; the other falls away. */
const L=46,FORK=17;
const side=i=>rnd(i*17+3)<.5?-1:1, ang=i=>rnd(i*29+11)*Math.PI-Math.PI/2;
const wander=z=>[1.5*Math.sin(z*.071)+.8*Math.sin(z*.131+1),1.2*Math.sin(z*.059+2)+.7*Math.sin(z*.113)];
const cum=[[0,0]];
const drift=i=>{for(let k=cum.length;k<=i;k++){const a=ang(k-1),s=side(k-1),p=cum[k-1];cum[k]=[p[0]-Math.cos(a)*s*1.7,p[1]-Math.sin(a)*s*1.7]}return cum[i]};
const mainC=z=>{const i=Math.max(0,Math.floor(z/L)),u=z-i*L,w=wander(z),d=drift(i),b=1.7*ss(FORK,FORK+15,u),a=ang(i),s=side(i);return [w[0]+d[0]-Math.cos(a)*s*b,w[1]+d[1]-Math.sin(a)*s*b]};
const sib=z=>{const i=Math.max(0,Math.floor(z/L)),u=z-i*L;if(u<=FORK||u>FORK+27)return null;const q=u-FORK,a=ang(i),s=side(i),D=3.4*ss(0,15,q)+Math.max(0,q-9)*.22;const m=mainC(z);return [m[0]+Math.cos(a)*s*D,m[1]+Math.sin(a)*s*D,1-ss(16,27,q),D]};
function flight(g,w,h,t,o){
 const V=8.5,zc=t*V+4,R=1,fi=o.fine?2:1,NA=60*fi,far=40,sp=.62/fi,f=Math.min(w,h*1.25)*.60;
 const c0=mainC(zc),c1=mainC(zc+7),tx=(c1[0]-c0[0])/7*.75,ty=(c1[1]-c0[1])/7*.75,mx=(o.mx||0)*.46,my=(o.my||0)*.46,roll=.16*Math.sin(t*.21),cr=Math.cos(roll),sr=Math.sin(roll);
 const X=w/2,Y=h/2;
 const P=(x,y,dz)=>{x=x-c0[0]-tx*dz-mx;y=y-c0[1]-ty*dz-my;const k=f/dz;return [X+(x*cr-y*sr)*k,Y+(x*sr+y*cr)*k]};
 const near=dz=>ss(.75,2.3,dz)*(1-ss(far*.62,far,dz));
 const C=cs(NA),z0=Math.ceil((zc+.55)/sp)*sp;let prev=null;
 for(let z=z0;z<zc+far;z+=sp){
  const ring=Math.round(z/sp),sub=fi>1&&ring%2!==0,dz=z-zc;if(sub&&dz>17)continue;const al=near(dz),m=mainC(z),b=sib(z),tw=z*.035,ct=Math.cos(tw),st=Math.sin(tw);
  const mk=(cx,cy,ox,oy)=>{const a=[];for(let i=0;i<=NA;i++){const x=cx+(C[i][0]*ct-C[i][1]*st)*R,y=cy+(C[i][0]*st+C[i][1]*ct)*R;const q=P(x,y,dz);q[2]=ox!=null&&Math.hypot(x-ox,y-oy)<R*.999;a.push(q)}return a};
  const A=mk(m[0],m[1],b&&b[0],b&&b[1]),B=b&&mk(b[0],b[1],m[0],m[1]),cur=[A,B,b?b[2]:0];
  let seam=null;if(b&&b[3]>.05&&b[3]<2){const hx=(b[0]-m[0])/2,hy=(b[1]-m[1])/2,d=Math.hypot(hx,hy),q=Math.sqrt(Math.max(0,1-d*d));seam=[P(m[0]+hx-hy/d*q,m[1]+hy+hx/d*q,dz),P(m[0]+hx+hy/d*q,m[1]+hy-hx/d*q,dz)]}
  if(seam&&prev&&prev.seam){g.globalAlpha=al;g.strokeStyle=INK;g.lineWidth=1.3;g.beginPath();for(const j of [0,1]){g.moveTo(prev.seam[j][0],prev.seam[j][1]);g.lineTo(seam[j][0],seam[j][1])}g.stroke()}cur.seam=seam;
  for(let s=0;s<2;s++){const q=cur[s];if(!q)continue;const a=al*(s?cur[2]:1);if(a<.02)continue;
   g.globalAlpha=a*(sub?.3*(1-ss(9,17,dz)):ring/fi%4?.42:.95);g.strokeStyle=INK;g.lineWidth=sub?.6:1;g.beginPath();let on=false;
   for(let i=0;i<=NA;i++){if(q[i][2]){on=false;continue}on?g.lineTo(q[i][0],q[i][1]):g.moveTo(q[i][0],q[i][1]);on=true}g.stroke();
   const p=prev&&prev[s];if(p){const step=(dz>19?6:dz>9?4:2)*fi,run=(i0,al,wd)=>{g.globalAlpha=al;g.lineWidth=wd;g.beginPath();for(let i=i0;i<NA;i+=step){if(q[i][2]||p[i][2])continue;g.moveTo(p[i][0],p[i][1]);g.lineTo(q[i][0],q[i][1])}g.stroke()};const la=fi>1?near(dz+.31)*(s?cur[2]:1):a;run(0,la*.6,1);if(fi>1&&dz<17)run(step/2,la*.28*(1-ss(9,17,dz)),.6)}
  }
  prev=cur;
 }
 /* travellers: blue on the branch taken as fast, orange as slow */
 g.lineCap='round';
 for(let k=0;k<46;k++){const spd=10+rnd(k)*20,ph=rnd(k+99)*far,dir=k%3?1:-1;let dz=((ph-dir*t*spd)%far+far)%far;if(dz<.8)continue;
  const a0=(rnd(k+7)*60)|0,len=.9+rnd(k+5)*1.6,col=k%2?F:S;const pts=[],u0=sib(zc+dz);
  for(let j=0;j<=12;j++){const d=dz+len*j/12,z=zc+d,m=mainC(z),b=sib(z);if(!b!==!u0)break;const useB=b&&(k%2)===(side(Math.floor(z/L))>0?1:0),c=useB?b:m,tw=z*.035,a=a0/60*TAU+tw,x=c[0]+Math.cos(a)*R,y=c[1]+Math.sin(a)*R,n=useB?m:b;if(n&&Math.hypot(x-n[0],y-n[1])<R)continue;pts.push(P(x,y,d))}
  if(pts.length<3)continue;g.globalAlpha=near(dz)*.95;g.strokeStyle=col;g.lineWidth=clamp(5/dz,1.2,2.6);g.beginPath();pts.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.stroke()}
 g.lineCap='butt';g.globalAlpha=1}

/* 2. One tube seen from outside: it forks, two timelines run in parallel, a verdict closes one. */
const LP=30;
function tubeAt(u,i){/* u in [0,LP): offsets of the two bores */
 const D=2.05*ss(5,12,u),win=rnd(i*41+5)<.5?0:1;if(u<5)return {one:1};
 const v=ss(19,22.5,u),back=ss(21.5,28,u);
 return {win,D,close:v,back,u}}
function fork(g,w,h,t,o){
 const V=6.2,sc=o.scale||Math.min(w<700?w/12:w/17,h/10.2),yaw=o.yaw==null?.62+.05*Math.sin(t*.2)+(o.mx||0)*.15:o.yaw,pit=o.pitch==null?.30+(o.my||0)*.13:o.pitch,fi=o.fine?2:1,NA=48*fi,C=cs(NA),sp=.5/fi;
 const x0=t*V+(o.at||0),cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pit),sp2=Math.sin(pit),cam=o.cam||26;
 const P=(x,y,z)=>{const a=x*cy-z*sy,b=x*sy+z*cy,y2=y*cp-b*sp2,b2=y*sp2+b*cp,k=cam/(cam+b2);return [w/2+a*sc*k,h/2+y2*sc*k,b2]};
 const half=o.half||15,edge=x=>ss(half,half*.72,Math.abs(x));
 let prev=null,sm=null;const marks=[];
 for(let wx=Math.ceil((x0-half)/sp)*sp;wx<x0+half;wx+=sp){
  const x=wx-x0,i=Math.floor(wx/LP),u=wx-i*LP,q=tubeAt(u,i),al=edge(x);
  const bores=[];
  if(q.one)bores.push([0,1,null,0]);else for(let b=0;b<2;b++){const sgn=b?1:-1,lose=b!==q.win;const y=sgn*q.D*(lose?1:1-q.back),r=lose?1-q.close:1;bores.push([y,r,b,q.D])}
  const cur=bores.map((B,bi)=>{const [y,r,b]=B,oth=bores[1-bi],a=[];if(r<=.001)return null;for(let k=0;k<=NA;k++){const Y=y+C[k][0]*r,Z=C[k][1]*r,p=P(x,Y,Z);const hid=bores.length>1&&oth[1]>.001&&Math.hypot(Y-oth[0],Z)<oth[1]*.999;
    /* facing: outward normal toward camera */const n=(C[k][0]*sp2+C[k][1]*cy*cp);p[2]=hid;p[3]=n<.0;a.push(p)}a.b=b;a.y=y;return a});
  const n=Math.round(wx/sp),sub=fi>1&&n%2!==0;
  cur.forEach((q2,bi)=>{if(!q2)return;for(const front of [false,true]){g.globalAlpha=al*(front?(sub?.3:n/fi%4?.55:1):sub?.06:.13);g.strokeStyle=INK;g.lineWidth=sub?.6:1;g.beginPath();let on=false;for(let k=0;k<=NA;k++){const p=q2[k];if(p[2]||p[3]!==front){on=false;continue}on?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]);on=true}g.stroke()}
   const pr=prev&&(prev.length===1?prev[0]:prev.length>cur.length?prev[tubeAt(LP-.01,i-1).win]:prev[bi]);if(pr)for(const half2 of fi>1?[0,1]:[0])for(const front of [false,true]){g.globalAlpha=al*(front?.5:.1)*(half2?.55:1);g.lineWidth=half2?.6:1;g.beginPath();for(let k=half2*2*fi;k<NA;k+=4*fi){const a=pr[k],b=q2[k];if(a[2]||b[2]||b[3]!==front)continue;g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1])}g.stroke()}});
  if(!q.one&&q.close>=.999&&n%(2*fi)===0){const y=(q.win?-1:1)*q.D,a=P(x,y,0),b=P(x+.45,y,0);g.globalAlpha=al*.6*(1-q.back*.8);g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.stroke()}
  if(Math.abs(u-6)<sp/2)marks.push(['fork',x,-2.5,al]);if(Math.abs(u-20)<sp/2)marks.push(['verdict',x,-3.7,al]);
  if(Math.abs(u-14)<sp/2){marks.push(['Timeline F',x,-3.75,al,F]);marks.push(['Timeline S',x,3.9,al,S])}
  if(!q.one&&q.D>.02&&q.D<1.02){const z=Math.sqrt(Math.max(0,1-q.D*q.D)),a=[P(x,0,-z),P(x,0,z)];g.lineWidth=1;if(sm){for(const j of [0,1]){g.globalAlpha=al*(j?.15:1);g.beginPath();g.moveTo(sm[j][0],sm[j][1]);g.lineTo(a[j][0],a[j][1]);g.stroke()}}sm=a}else sm=null;
  prev=cur.every(c=>!c)?null:cur}
 /* prices running inside the bores */
 for(let b=0;b<2;b++)for(let j=0;j<3;j++){g.strokeStyle=b?S:F;g.lineWidth=1.6;let on=false;const step=fi>1?.08:.16,head=((t*(9+j*2.3)+j*11.3)%(half*2.4))-half*1.2;for(let x=head;x>head-5.5;x-=step){const wx=x+x0,i=Math.floor(wx/LP),u=wx-i*LP,q=tubeAt(((u%LP)+LP)%LP,i);if(Math.abs(x)>half){on=false;continue}let y=0,r=.62;if(!q.one){const lose=b!==q.win;if(lose&&q.close>.8){on=false;continue}y=(b?1:-1)*q.D*(lose?1:1-q.back);if(lose)r*=1-q.close}
   const jag=b?.35*noise(wx*.55,3+j)*r:(.5*noise(wx*1.5,j)+.5*noise(wx*4,j+9))*r;const p=P(x,y+jag,r*.5*noise(wx*.5,j+30));if(on){g.globalAlpha=edge(x)*(1-(head-x)/5.5);g.beginPath();g.moveTo(on[0],on[1]);g.lineTo(p[0],p[1]);g.stroke()}on=p}}
 if(o.labels){g.font='12px "Geist Mono",ui-monospace,Menlo,monospace';g.textAlign='center';marks.forEach(([s,x,y,a,c])=>{const p=P(x,y,0),q=P(x,y>0?y-.5:y+.62,0);g.globalAlpha=a;g.fillStyle=INK;g.fillText(s,p[0],p[1]+(y>0?10:0));if(!c){g.strokeStyle=INK;g.lineWidth=1;g.beginPath();g.moveTo(p[0],p[1]+6);g.lineTo(q[0],q[1]);g.stroke()}else{const wd=g.measureText(s).width;g.fillStyle=c;g.beginPath();g.arc(p[0]-wd/2-9,p[1]+(y>0?10:0)-4,3,0,TAU);g.fill()}})}
 g.globalAlpha=1}

/* 3. One price that keeps dividing. It forks into as many as ten timelines, which open outward in space like a bouquet; they fail
   one after another, and the last one left carries on as the single price until the next event. */
const RW=.25,TR=.21,field={n:0,rows:[],ends:[],live:null,id:0,st:0,next:3,ep:0};
const PEAK=[10,5,8,10,3,9,6,10,4,8];
function grow(to){const f=field;if(!f.live)f.live=[{id:f.id++,p:[0,0],v:[0,0],w:1,age:99,k:0,end:0,an:.7}];
 while(f.n*RW<to){const x=f.n*RW,L=f.live.filter(s=>!s.end);
  if(x>=f.next){
   if(f.st===0){f.peak=PEAK[f.ep++%PEAK.length];f.st=1}
   if(f.st===1){if(L.length>=f.peak){f.st=2;f.keep=L[(rnd(f.n)*L.length)|0].id;f.next=x+1.4}
    else{let b=null,q=-1;for(const s of L){const c=Math.min(s.age,6)+rnd(f.n+s.id)*1.4;if(s.age>=2&&c>q){q=c;b=s}}
     if(b){const an=b.an+Math.PI/2+(rnd(f.n+5)-.5)*.7,u=[Math.cos(an),Math.sin(an)],mk=(k,d)=>({id:f.id++,from:b.id,p:[b.p[0]+u[0]*d*.01,b.p[1]+u[1]*d*.01],v:b.v.slice(),w:.55,age:0,k,end:0,an});f.live.splice(f.live.indexOf(b),1,mk(1,-1),mk(2,1));f.next=x+(L.length<3?.8:.55)+rnd(f.n+1)*.45}else f.next=x+RW}}
   else if(f.st===2){const can=L.filter(s=>s.id!==f.keep&&s.age>1.8);if(can.length){const s=can[(rnd(f.n+9)*can.length)|0];s.end=x;const r=f.rows[f.rows.length-1].find(q=>q.id===s.id);if(r)f.ends.push({n:f.n-1,b:r});f.next=x+.55+rnd(f.n+2)*.7}else f.next=x+RW;if(L.length<=1){f.st=0;f.next=x+5+rnd(f.n)*2}}}
  const c=[.95*noise(x*.17,3),.8*noise(x*.15,8)],row=[];
  for(const s of f.live){s.w=s.end?1-ss(s.end,s.end+4,x):Math.min(1,s.w+.05);const a=[.42*(c[0]-s.p[0])-1.3*s.v[0],.42*(c[1]-s.p[1])-1.3*s.v[1]];
   for(const q of f.live)if(q!==s){const dx=s.p[0]-q.p[0],dy=s.p[1]-q.p[1],d=Math.hypot(dx,dy)||1e-6;if(d<4.6){const k=.92*q.w*(1-d/4.6)*Math.min(1,d*9+.25)/d;a[0]+=dx*k;a[1]+=dy*k}}s.a=a}
  for(const s of f.live){for(const i of [0,1]){s.v[i]+=s.a[i]*RW;s.p[i]+=s.v[i]*RW}s.age+=RW;if(!s.end)row.push({id:s.id,from:s.age<=RW?s.from:null,p:s.p.slice(),v:s.v.slice(),k:s.k,c:s.k?1-ss(3.5,7,s.age):0})}
  f.live=f.live.filter(s=>s.w>.004);f.rows.push(row);f.n++}}
const TINT=[[0,0,0],[42,120,214],[217,96,43]],tint=(k,c)=>{const q=Math.round(c*12)/12;return q?`rgb(${TINT[k].map(v=>Math.round(v*q)).join()})`:INK};
function many(g,w,h,t,o){
 const V=11,half=16.5,x0=t*V+30;grow(x0+half+1);const f=field,r=TR;let n0=f.n-f.rows.length;while(f.rows.length&&n0*RW<x0-half-1){f.rows.shift();n0++}while(f.ends.length&&f.ends[0].n<n0)f.ends.shift();
 const sc=w<700?h/15:Math.min(w/20.5,h/11.4),roll=t*.16+(o.mx||0)*.25,cr=Math.cos(roll),sr=Math.sin(roll),yaw=.78+(o.mx||0)*.13,pit=.2+(o.my||0)*.2,cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pit),sp=Math.sin(pit),cam=25,NA=o.fine?12:8;
 const V3=(x,y,z)=>{const a=x*cy-z*sy,b=x*sy+z*cy;return [a,y*cp-b*sp,y*sp+b*cp]};/* to the reader's axes: right, down, away */
 const P=q=>{const k=cam/(cam+q[2]);return [w/2+q[0]*sc*k,h/2-h*.02+q[1]*sc*k,q[2],k]};
 const edge=x=>ss(half,half*.74,Math.abs(x));
 /* a ring square to the path, turned so that angle 0 faces the reader */
 const ring=(x,b)=>{const y=b.p[0]*cr-b.p[1]*sr,z=b.p[0]*sr+b.p[1]*cr,vy=b.v[0]*cr-b.v[1]*sr,vz=b.v[0]*sr+b.v[1]*cr,c=V3(x,y,z),T=V3(1,vy,vz),l=Math.hypot(...T);T[0]/=l;T[1]/=l;T[2]/=l;
  let e=[-c[0],-c[1],-cam-c[2]];const m=e[0]*T[0]+e[1]*T[1]+e[2]*T[2];e=[e[0]-m*T[0],e[1]-m*T[1],e[2]-m*T[2]];const q=Math.hypot(...e);e=e.map(v=>v/q);const u=[T[1]*e[2]-T[2]*e[1],T[2]*e[0]-T[0]*e[2],T[0]*e[1]-T[1]*e[0]];
  return {c,e,u,T,at:a=>{const C=Math.cos(a)*r,S=Math.sin(a)*r;return [c[0]+e[0]*C+u[0]*S,c[1]+e[1]*C+u[1]*S,c[2]+e[2]*C+u[2]*S]}}};
 const Q=[];let prev=null;
 for(let j=0;j<f.rows.length;j++){const n=n0+j,x=n*RW-x0,al=edge(x);if(al<.01){prev=null;continue}const cur=new Map();
  const R=f.rows[j].map(b=>({b,R:ring(x,b)}));
  for(const a of R){const nb=R.filter(q=>q!==a&&Math.hypot(q.b.p[0]-a.b.p[0],q.b.p[1]-a.b.p[1])<r*2.3),pt=q=>{const v=a.R.at(q),s=P(v);s[4]=nb.some(m=>{const d=[v[0]-m.R.c[0],v[1]-m.R.c[1],v[2]-m.R.c[2]],k=d[0]*m.R.T[0]+d[1]*m.R.T[1]+d[2]*m.R.T[2];return Math.hypot(d[0]-k*m.R.T[0],d[1]-k*m.R.T[1],d[2]-k*m.R.T[2])<r*.985});return s};
   const arc=[];for(let k=0;k<=NA;k++)arc.push(pt(-Math.PI/2+k/NA*Math.PI));const e={arc,b:a.b,R:a.R,n};cur.set(a.b.id,e);const q=prev&&(prev.get(a.b.id)||prev.get(a.b.from));if(q)Q.push({d:(a.R.c[2]+q.R.c[2])/2,al,a:q,b:e})}
  prev=cur}
 for(const e of f.ends){const x=e.n*RW-x0,al=edge(x);if(al>.02){const R=ring(x,e.b);Q.push({d:R.c[2]-.12,al,end:R})}}
 Q.sort((a,b)=>b.d-a.d);g.lineJoin='round';
 const move=(a,b)=>{if(a[4]&&b[4])return;g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1])};
 for(const s of Q){const near=clamp(.95-(s.d+3)/24,.34,1);g.globalAlpha=s.al;
  if(s.end){const away=s.end.c[0]*s.end.T[0]+s.end.c[1]*s.end.T[1]+(s.end.c[2]+cam)*s.end.T[2]>0,pts=[];for(let k=0;k<=24;k++)pts.push(P(s.end.at(away?-Math.PI/2+k/24*Math.PI:k/24*TAU)));g.beginPath();pts.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));if(!away){g.closePath();g.fillStyle='#fff';g.fill()}/* the open end shows only when it points at the reader */g.strokeStyle=INK;g.lineWidth=1.5;g.globalAlpha=s.al*Math.max(.55,near);g.stroke();
   const c=s.end,p=P([c.c[0]+c.T[0]*.4,c.c[1]+c.T[1]*.4,c.c[2]+c.T[2]*.4]),q=4.4*p[3];g.beginPath();move([p[0]-q,p[1]-q],[p[0]+q,p[1]+q]);move([p[0]+q,p[1]-q],[p[0]-q,p[1]+q]);g.stroke();continue}
  const A=s.a.arc,B=s.b.arc;g.beginPath();A.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));for(let i=NA;i>=0;i--)g.lineTo(B[i][0],B[i][1]);g.closePath();g.fillStyle='#fff';g.fill();
  g.strokeStyle=tint(s.b.b.k,s.b.b.c);const sub=s.b.n%2!==0,al=s.al*near;
  if(o.fine){g.globalAlpha=al*.34;g.lineWidth=.6;g.beginPath();for(const q of [2,4,6,8,10])move(A[q],B[q]);g.stroke()}
  if(!sub||o.fine)for(const q of [s.b,s.a]){const sb=q.n%2!==0;if(sb&&!o.fine)continue;g.globalAlpha=al*(sb?.34:.85);g.lineWidth=sb?.6:1;g.beginPath();for(let i=0;i<NA;i++)if(!q.arc[i][4]&&!q.arc[i+1][4]){g.moveTo(q.arc[i][0],q.arc[i][1]);g.lineTo(q.arc[i+1][0],q.arc[i+1][1])}g.stroke()}
  g.globalAlpha=al;g.lineWidth=1.3;g.beginPath();move(A[0],B[0]);move(A[NA],B[NA]);g.stroke()}
 g.globalAlpha=1}

/* 4. The throat between two sheets; everything drawn in at the top leaves at the bottom. */
function throat(g,w,h,t,o){
 const sc=o.scale||Math.min(w/15.5,h/9.6),pit=.42+(o.my||0)*.21,rot=t*.12+(o.mx||0)*.5,fi=o.fine?2:1,NA=72*fi,C=cs(NA),cp=Math.cos(pit),sp=Math.sin(pit),M=6.4;
 const prof=l=>{const a=Math.abs(l),r=Math.sqrt(1+l*l*.92),y=Math.sign(l)*1.55*Math.log(a*.95+Math.sqrt(a*a*.9+1));return [r,y]};
 const P=(l,a)=>{const [r,y]=prof(l),x=Math.cos(a)*r,z=Math.sin(a)*r;const b=y*sp+z*cp,k=30/(30+b);return [w/2+x*sc*k,h/2+(y*cp-z*sp)*sc*k]};
 const tw=l=>rot+2.1/(1+l*l*.35)*(l<0?1:1);const ed=l=>ss(M,M*.62,Math.abs(l));
 const sp1=.34/fi,off=(t*2.6)%1.36;
 for(let l=-M-1.36+off;l<M;l+=sp1){if(l<-M)continue;const n=Math.round((l-off+M+1.36)/sp1),sub=fi>1&&n%2!==0;for(const fr of [0,1]){g.globalAlpha=ed(l)*(fr?(sub?.27:n/fi%4?.5:1):sub?.1:.22);g.strokeStyle=INK;g.lineWidth=sub?.6:1;g.beginPath();let on=false;for(let i=0;i<=NA;i++){const front=(Math.sin(i/NA*TAU)<0)===(l<0?false:true)?0:1;/* visible half */const vis=l<-1.2||l>2.6?1:Math.sin(i/NA*TAU)<0?1:0;if((vis?1:0)!==fr){on=false;continue}const p=P(l,i/NA*TAU);on?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]);on=true}g.stroke()}}
 for(let i=0;i<36*fi;i++){const sub=i%fi;g.lineWidth=sub?.6:1;let pr=null;for(let l=-M;l<=M;l+=.2/fi){const p=P(l,i/36/fi*TAU+tw(l));if(pr){g.globalAlpha=ed(l)*(sub?.22:.42);g.beginPath();g.moveTo(pr[0],pr[1]);g.lineTo(p[0],p[1]);g.stroke()}pr=p}}
 g.lineCap='round';for(let k=0;k<30;k++){const q=((rnd(k)+t*(.16+rnd(k+4)*.2))%1),l0=-M+q*2*M*1.05,i=(rnd(k+50)*36)|0;let pr=null;g.strokeStyle=k%2?F:S;g.lineWidth=2;for(let j=0;j<=6;j++){const l=l0+j*.13;const p=P(l,i/36*TAU+tw(l));if(pr){g.globalAlpha=ed(l)*(j/6);g.beginPath();g.moveTo(pr[0],pr[1]);g.lineTo(p[0],p[1]);g.stroke()}pr=p}}
 g.lineCap='butt';g.globalAlpha=1}

window.FX={flight,fork,many,throat,INK,F,S,TAU,ss,clamp,rnd,noise,cs};
})();
