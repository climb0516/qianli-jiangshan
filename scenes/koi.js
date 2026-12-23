// 荷花锦鲤池：WebGL2 的 2D 场景，无第三方库、无外部素材，全部由代码绘制。
// 每帧：焦散光纹→ 投影（低分辨率 + 模糊）→ 池底 → 锦鲤 → 水面浮物 → 池岸。
// 池底、池岸、鱼身花纹、荷叶荷花、草叶图集只在开始和改窗口大小时画一次，存成纹理；草丛是静态顶点，随风摆动只在顶点着色器里算。
// 坐标：世界单位，画面面积恒为 1600×1000，所以任何窗口比例下鱼和荷叶大小都合适。
(() => {
'use strict';

const FPS = 30, MAX_PIXELS = 2.6e6;
const TAU = Math.PI * 2;
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrap = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

// ---------- 着色器 ----------
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform vec2 uWorld; uniform float uTime;
`;
const NOISE = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 hash2(vec2 p){ return vec2(hash(p),hash(p+17.17)); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; mat2 m=mat2(1.6,1.2,-1.2,1.6); for(int i=0;i<5;i++){ s+=a*vnoise(p); p=m*p+3.1; a*=.5; } return s; }
`;
const POND = `
float pondR(float a){ // 池岸半径（和 JS 里的 pondR 保持一致）
  vec2 h=uWorld*.5-vec2(56.,49.); float c=abs(cos(a))/h.x, s=abs(sin(a))/h.y;
  float r=pow(pow(c,2.4)+pow(s,2.4),-1./2.4);
  return r*(1.+.014*sin(a*3.+.8)+.010*sin(a*5.+2.1)+.006*sin(a*9.));
}
float pondF(vec2 p){ vec2 d=p-uWorld*.5; return length(d)/pondR(atan(d.y,d.x)); }
`;
// 水面起伏：几列慢波 + 点击涟漪，返回折射位移（世界单位）
const SURF = `
uniform vec4 uRip[10];
vec2 swell(vec2 p){ float t=uTime;
  return vec2(cos(p.x*.021+p.y*.013+t*.9)+.6*cos(p.x*-.017+p.y*.034+t*1.25)+.35*cos(p.x*.055+p.y*-.03+t*1.9),
              cos(p.x*-.012+p.y*.024+t*.8)+.6*cos(p.x*.031+p.y*.019-t*1.1)+.35*cos(p.x*.028+p.y*.06+t*1.7))*1.5; }
vec3 ripple(vec2 p){ vec2 o=vec2(0); float h=0.;
  for(int i=0;i<10;i++){ vec4 r=uRip[i]; if(r.w<=0.) break; vec2 d=p-r.xy; float l=length(d)+.001, age=r.z, rad=age*95.;
    float x=(l-rad)/ (13.+age*9.); float e=exp(-x*x)*r.w*exp(-age*.95)*smoothstep(0.,.12,age); float w=sin((l-rad)*.30/(1.+age*.35));
    o+=d/l*w*e; h+=w*e; }
  return vec3(o,h); }
`;
const VS_FULL = HEAD + `out vec2 vP; void main(){ vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.; vP=q*uWorld; gl_Position=vec4(q.x*2.-1.,1.-q.y*2.,0,1); }`;

// 焦散光纹：三层流动噪声的零等值线（圆润的环状细网），按梯度归一，线宽均匀
const FS_CAUS = HEAD + `in vec2 vP; out vec4 o; uniform float uGain;
float h1(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.3+p.y*3.1); }
float gn(vec2 p,float t){ vec2 i=floor(p),f=p-i,w=f*f*f*(f*(f*6.-15.)+10.); vec4 v; for(int k=0;k<4;k++){ vec2 c=vec2(k&1,k>>1); float h=h1(i+c+71.), a=h*6.2832+t*(.55+.7*fract(h*17.)); v[k]=dot(vec2(cos(a),sin(a)),f-c); }
  return mix(mix(v.x,v.y,w.x),mix(v.z,v.w,w.x),w.y); }
float web(vec2 p,float cell,float t,float wd){ float n=gn(p/cell,t); vec2 g=vec2(dFdx(n),dFdy(n))/length(dFdx(vP)); float d=abs(n)/(length(g)+.0028); return 1./(1.+d*d/(wd*wd)); }
void main(){ float t=uTime; vec2 p=vP+7.*vec2(sin(vP.y*.019+t*.55)+.5*sin(vP.x*.031-t*.7),cos(vP.x*.021-t*.5)+.5*cos(vP.y*.034+t*.6));
  float m=.62+.75*gn(vP/230.+3.,t*.35), q=.62-.75*gn(vP/230.+3.,t*.35);
  float v=web(p+vec2(t*2.2,-t*1.1),84.,t*.85,2.3)*(.55+.45*m)+web(mat2(.8,.6,-.6,.8)*p+vec2(300.-t*1.8,90.),70.,-t*.8+4.,2.1)*(.45+.45*q)+web(mat2(.6,-.8,.8,.6)*p+vec2(70.,500.+t*1.6),104.,t*.7+9.,2.8)*.8;
  o=vec4(v*uGain); }`;

const FS_BLUR = HEAD + `in vec2 vP; out vec4 o; uniform sampler2D uT; uniform vec2 uD;
void main(){ vec2 u=vP/uWorld; u.y=1.-u.y; vec4 s=texture(uT,u)*.227; s+=(texture(uT,u+uD*1.385)+texture(uT,u-uD*1.385))*.316; s+=(texture(uT,u+uD*3.231)+texture(uT,u-uD*3.231))*.0703; o=s; }`;

const FS_FLOORBAKE = HEAD + NOISE + POND + `in vec2 vP; out vec4 o;
vec4 peb(vec2 p,float s,float dens){ // 小石子：返回 (明暗, 色相随机, 覆盖, 阴影)
  vec2 g=p/s,i=floor(g); vec4 r=vec4(0); float sh=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 c=i+vec2(x,y); vec2 h=hash2(c+s); if(hash(c*1.7+s)>dens) continue;
    float a=h.x*6.28; mat2 m=mat2(cos(a),-sin(a),sin(a),cos(a)); vec2 d0=g-(c+.25+.5*h); vec2 d=m*d0; d.x*=1.+.9*h.y; float R=.18+.2*hash(c+9.);
    float l=length(d)/R; vec2 ds=m*(d0-vec2(.05,.07)); ds.x*=1.+.9*h.y; sh=max(sh,1.-smoothstep(.7,1.35,length(ds)/R));
    float k=1.-smoothstep(.86,1.,l); if(k>r.z){ float lit=.5+.5*dot(normalize(d0+1e-4),normalize(vec2(-.6,-.8)))*min(l,1.); r=vec4(lit,hash(c+3.3),k,0); } }
  r.w=sh; return r; }
void main(){ vec2 p=vP; float n=fbm(p*.0042+2.), n2=fbm(p*.016+9.), n3=fbm(p*.09);
  vec3 c=mix(vec3(.225,.540,.515),vec3(.290,.620,.590),smoothstep(.28,.72,n*.65+n2*.35));
  c*=.95+.10*n3;
  vec4 a=peb(p+40.,26.,.55); c*=1.-.05*a.w; c=mix(c,mix(vec3(.22,.50,.48),vec3(.42,.68,.61),a.y)*(.72+.5*a.x),a.z*.20);
  vec4 b=peb(p*1.0+n2*8.,13.,.5); c*=1.-.04*b.w; c=mix(c,mix(vec3(.20,.47,.46),vec3(.46,.70,.63),b.y)*(.74+.45*b.x),b.z*.14);
  // 沉在池底的大块卵石
  for(int i=0;i<9;i++){ vec2 h=hash2(vec2(float(i)*3.7,5.)); vec2 c0=uWorld*(.08+.84*h); float R=44.+58.*hash(vec2(float(i),8.)); float an=h.x*9.;
    vec2 d=p-c0; d=mat2(cos(an),-sin(an),sin(an),cos(an))*d; d.y*=1.28; float l=length(d)/(R*(1.+.12*(vnoise(normalize(d+.01)*1.4+float(i))-.5)));
    float k=1.-smoothstep(.975,1.,l); vec3 sc=mix(vec3(.20,.34,.35),vec3(.33,.44,.43),hash(vec2(float(i),2.)))*(1.10-.22*l*l);
    c=mix(c,sc,k*.50); }
  float f=pondF(p); c*=mix(1.,.74,smoothstep(.93,1.0,f)); c*=1.06-.16*length((p-uWorld*.5)/uWorld);
  o=vec4(c,1.); }`;

const FS_FLOOR = HEAD + SURF + `in vec2 vP; out vec4 o; uniform sampler2D uFloor,uCaus,uSh; uniform float uGain;
void main(){ vec3 r=ripple(vP); vec2 q=vP+swell(vP)*1.5+r.xy*9.; vec2 u=q/uWorld; u.y=1.-u.y;
  vec3 c=texture(uFloor,u).rgb; float k=texture(uCaus,u).r/uGain, g=textureLod(uCaus,u,2.6).r/uGain, g2=textureLod(uCaus,u,5.).r/uGain; vec2 s=texture(uSh,u).rg;
  float sh=1.-(1.-s.r*.62)*(1.-s.g*.60), line=smoothstep(.15,1.7,k), halo=smoothstep(.12,1.15,g);
  c=c*(.86+.28*smoothstep(.2,.8,g2)+.18*halo)+vec3(.022,.018,.018);
  c+=vec3(.180,.190,.180)*halo*(1.-sh*.8);
  c+=vec3(.175,.125,.125)*line*(1.-sh*.8);
  c*=1.-sh*.60;
  c+=vec3(.55,.75,.72)*max(dot(r.xy,vec2(-.6,-.8)),0.)*.42; c-=vec3(.10,.10,.08)*max(dot(r.xy,vec2(.6,.8)),0.);
  vec2 sw=swell(vP*1.0+40.); c+=vec3(.05,.075,.075)*smoothstep(1.2,4.,sw.x+sw.y);
  o=vec4(c,1); }`;

// 鱼：贴图数组前 N 层是鱼身，后两层是胸鳍和尾鳍
const VS_FISH = HEAD + SURF + `
layout(location=0) in vec2 aP; layout(location=1) in vec2 aUV; layout(location=2) in vec2 aT; layout(location=3) in vec2 aLD; layout(location=4) in vec4 aC;
uniform float uShadow; out vec3 vUV; out vec2 vT; out vec2 vW; out float vD; out vec4 vC;
void main(){ vec2 p=aP; if(uShadow>.5) p+=vec2(13.6,20.)*(1.35-aLD.y*.7); else p-=swell(p)*.55*(.4+aLD.y)+ripple(p).xy*4.; vW=p; vUV=vec3(aUV,aLD.x); vT=aT; vD=aLD.y; vC=aC;
  gl_Position=vec4(p.x/uWorld.x*2.-1.,1.-p.y/uWorld.y*2.,0,1); }`;
const PROFILE = `
float prof(float u){ // 俯视半宽轮廓（相对最大半宽），头圆、胸部最宽、尾柄收细
  float head=pow(clamp(u/.17,0.,1.),.50)*.80; float a=mix(head,1.,smoothstep(.06,.33,u)); if(u<.17) a=max(head*(1.+.0*u),a*step(.17,u)); 
  a=mix(pow(clamp(u/.21,0.,1.),.46)*.86,1.,smoothstep(.10,.36,u)); return a*mix(1.,.30,smoothstep(.38,.97,u)); }
`;
const FS_FISH = HEAD + PROFILE + `in vec3 vUV; in vec2 vT; in vec2 vW; in float vD; in vec4 vC; out vec4 o;
uniform sampler2DArray uFish; uniform sampler2D uCaus,uSh; uniform float uShadow,uBodies,uGain;
void main(){ vec4 t=texture(uFish,vUV); bool body=vUV.z<uBodies-.5;
  if(uShadow>.5){ o=vec4(0.,body?t.a:t.a*.42*vC.a,0.,1.); return; }
  vec2 u=vW/uWorld; u.y=1.-u.y; float k=texture(uCaus,u).r/uGain, g=textureLod(uCaus,u,2.6).r/uGain, pad=texture(uSh,u).r;
  float line=smoothstep(.35,1.4,k), halo=smoothstep(.22,1.05,g); vec3 c; float a;
  if(body){ a=t.a; c=t.rgb/max(t.a,.001); float y=(vUV.y*2.-1.)*1.12/max(prof(vUV.x),.05); y=clamp(y,-1.,1.); vec2 N=vec2(-vT.y,vT.x)*y; float z=sqrt(max(1.-y*y*.94,0.));
    float d=max(dot(normalize(vec3(N,z+.6)),normalize(vec3(-.5,-.62,.85))),0.); c*=.84+.18*d; }          // 插画感：只留很淡的明暗
  else { a=t.a*vC.a; c=vC.rgb*(t.rgb/max(t.a,.001)); }
  c=mix(c,c*vec3(.60,.93,.92)+vec3(.0,.035,.04),mix(.34,.10,vD));      // 水的颜色：越深越青
  c+=vec3(.10,.15,.14)*line*(body?.55:.5)+vec3(.02,.04,.035)*halo; c*=1.-pad*.42;
  a*=mix(.90,.97,vD); o=vec4(c*a,a); }`;

const FS_FISHBAKE = HEAD + NOISE + PROFILE + `in vec2 vP; out vec4 o;
uniform int uKind; uniform vec3 uBase; uniform vec4 uSp[9]; uniform vec4 uSc[9]; uniform vec2 uPat; uniform vec4 uNet, uBelly; uniform vec3 uDorsal; // uSp: 斑块 (沿身位置, 横向位置, 长半径, 宽半径)；uSc: 颜色 + 是否墨斑；uPat: 种子, 纵向银纹；uNet: 鳞片网纹颜色 + 强度；uBelly: 腹侧颜色 + 强度；uDorsal: 背鳞颜色（x<0 为无）
const float ASP=.128;                                        // 半宽 / 身长
float seg(vec2 p,vec2 a,vec2 b){ vec2 d=b-a; return length(p-a-d*clamp(dot(p-a,d)/dot(d,d),0.,1.)); }
void main(){ vec2 uv=vP/uWorld; float u=uv.x, v=uv.y*2.-1.;
  if(uKind==1){ // 胸鳍：柳叶形，半透明
    float w=.40*pow(sin(3.1416*pow(clamp(u,0.,1.),.72)),.8)+.03*(1.-u); float s=v/max(w,.01); float e=(1.-smoothstep(.90,1.,abs(s)))*smoothstep(0.,.02,u)*(1.-smoothstep(.96,1.,u));
    float ray=.5+.5*sin(s*13.); float al=e*(.56+.05*ray+.14*smoothstep(.72,.95,abs(s))); vec3 c=vec3(.95+.05*ray); o=vec4(c*al,al); return; }
  if(uKind==2){ // 尾鳍：两片长而软的薄纱，中间收进去
    float w=mix(.16,.99,pow(u,.85)); float s=v/w; float lim=.60+.40*pow(abs(s),1.3)-.16*pow(abs(s),9.);
    float e=(1.-smoothstep(.95,1.,abs(s)))*(1.-smoothstep(lim-.03,lim,u)); float ray=.5+.5*sin(s*30.+sin(u*4.+s*3.)*.5);
    float al=e*mix(.82,.54+.05*ray,smoothstep(.0,.40,u))*mix(1.,.86,smoothstep(.5,1.,u)); vec3 c=vec3(.98+.04*ray); o=vec4(c*al,al); return; }
  float hw=prof(u), y=v*1.12, q=y/max(hw,.04), aa=.030/max(hw,.12), Y=abs(y)*ASP;
  float al=(1.-smoothstep(1.-aa,1.,abs(q)))*smoothstep(0.,.006,u)*(1.-smoothstep(.985,1.,u));
  float wob=(fbm(vec2(u*9.,y*1.3)+uPat.x*7.)-.48);
  vec3 c=uBase*(.97+.06*fbm(vec2(u*14.,y*3.)+uPat.x));
  // 银鳞鱼：沿身子的细长纹
  float st=fbm(vec2(u*2.6+uPat.x*3.,q*6.5)), ln=smoothstep(.16,.22,u)*(1.-smoothstep(.93,.99,u));
  c=mix(c,vec3(.63,.63,.55),uPat.y*ln*smoothstep(.50,.56,st)*.62); c=mix(c,vec3(.95,.97,.93),uPat.y*ln*(1.-smoothstep(.36,.41,st))*.6);
  // 鳞片网纹（浅黄、黄金）：每片鳞中间深、边缘浅
  vec2 sg=vec2(u*34.,y*5.2); float sd=min(length(fract(sg)-.5),length(fract(sg+.5)-.5)), body=smoothstep(.20,.27,u)*(1.-smoothstep(.90,.97,u));
  c=mix(c,uNet.rgb,uNet.a*body*smoothstep(.30,.46,sd));
  // 腹侧色带：从鳃后沿两侧到尾柄，边缘略有起伏
  c=mix(c,uBelly.rgb,uBelly.a*smoothstep(.50,.56,abs(q)+wob*.55)*smoothstep(.05,.10,u)*(1.-smoothstep(.80,.90,u+wob*.2)));
  // 斑块：边缘干净的圆润色块；墨斑拉成几道笔触
  for(int i=0;i<9;i++){ vec4 p=uSp[i]; if(p.z<=0.) continue; vec2 d=vec2(u-p.x,y-p.y)/p.zw; float r=length(d)+wob*.62+(fbm(vec2(u*24.,y*3.)+uPat.x*3.+float(i))-.48)*.55, k;
    if(uSc[i].w>.5){ float b=fbm(vec2(u*7.+uPat.x,y*8.)); k=(1.-smoothstep(.80,1.05,length(d)))*smoothstep(.40,.44,b+.10*(1.-r)); } else k=1.-smoothstep(.955,1.,r);
    c=mix(c,uSc[i].rgb*(.96+.10*vnoise(uv*vec2(60.,20.))),k); c*=1.-.16*k*smoothstep(.86,.97,r); }
  // 鳞片：极淡
  c*=1.-.07*smoothstep(.38,.50,sd)*smoothstep(.22,.28,u)*(1.-smoothstep(.86,.97,u));
  // 中脊一道暗带、两侧暗边：由体色压暗得到，花色不会被盖灰
  float band=(1.-smoothstep(.20,.25,abs(q)))*smoothstep(.02,.05,u); c=mix(c,c*vec3(.66,.72,.75)+.02,band*.40);
  float rim=smoothstep(.70,.77,abs(q)); c=mix(c,c*vec3(.60,.68,.69)+.015,rim*.80);
  // 秋翠的背鳞：沿中脊一列深蓝大鳞
  if(uDorsal.x>=0.){ float dl=length(vec2((fract(u*21.)-.5)/.44,y/mix(.20,.10,u))); c=mix(c,uDorsal*(.85+.35*smoothstep(.2,1.,dl)),(1.-smoothstep(.86,1.02,dl))*step(.238,u)*step(u,.905)); }
  c=mix(c,vec3(.95,.98,.96),(1.-smoothstep(.02,.05,abs(y)))*smoothstep(.76,.84,u)*(1.-smoothstep(.95,.98,u))*.75);
  // 鳃线、嘴、描边
  c*=1.-.42*(1.-smoothstep(.0035,.0075,abs(u-.222+.050*q*q)));
  c=mix(c,vec3(.20,.36,.36),(1.-smoothstep(.013,.019,length(vec2(u-.002,Y))))*.9);
  c=mix(c,vec3(.27,.36,.36),smoothstep(1.-aa*2.6,1.-aa*1.2,abs(q))*.62); c=mix(c,vec3(.27,.36,.36),max(1.-smoothstep(.004,.012,u),smoothstep(.975,.986,u))*.6);
  // 触须、眼睛：略微伸出身体轮廓
  float ba=1.-smoothstep(.0035,.0065,seg(vec2(u,Y),vec2(.010,.052),vec2(.046,.086))); c=mix(c,vec3(.55,.63,.62),ba*(1.-al)); al=max(al,ba*.85);
  vec2 ey=vec2(u-.082,Y-prof(.082)*ASP*.90); float el=length(ey); float eb=1.-smoothstep(.0165,.0195,el); c=mix(c,vec3(.035,.055,.065),eb); al=max(al,eb);
  c=mix(c,vec3(.24,.32,.33),eb*(1.-smoothstep(.006,.009,el))*.7); c=mix(c,vec3(1.),1.-smoothstep(.0028,.0052,length(ey-vec2(-.005,.005))));
  o=vec4(c*al,al); }`;

const VS_SPR = HEAD + SURF + `layout(location=0) in vec2 aP; layout(location=1) in vec2 aUV; layout(location=2) in vec2 aO; layout(location=3) in vec4 aM; uniform float uShadow; out vec2 vUV,vO; out vec4 vM;
void main(){ vec2 p=aP; if(uShadow>.5) p+=vec2(9.,14.)*aM.w; vUV=aUV; vO=aO; vM=aM; gl_Position=vec4(p.x/uWorld.x*2.-1.,1.-p.y/uWorld.y*2.,0,1); }`;
const FS_SPR = HEAD + `in vec2 vUV,vO; in vec4 vM; out vec4 o; uniform sampler2D uAtlas; uniform float uShadow; // vM: 不透明度, 叠加发光, 受光, 投影
void main(){ vec4 t=texture(uAtlas,vUV); if(uShadow>.5){ o=vec4(t.a*vM.x*step(.01,vM.w),0,0,1); return; }
  t.rgb*=1.+vM.z*dot(vO,vec2(-.6,-.8)); t*=vM.x; o=vec4(t.rgb,t.a*(1.-vM.y)); }`;

const FS_STONE = HEAD + NOISE + `in vec2 vL; flat in vec4 vS; flat in vec2 vR; flat in float vA; out vec4 o; // vS: 种子, 色调, 青苔, 是否阴影
void main(){ float r=length(vL)*(1.+.05*sin(2.*atan(vL.y,vL.x)+vS.x*20.))/.86, w=fwidth(r)*1.3;   // 光滑的椭圆卵石
  if(vS.w>.5){ float a=(1.-smoothstep(.90,1.06,r))*.46; o=vec4(vec3(.02,.13,.13)*a,a); return; }
  float al=1.-smoothstep(1.-w,1.,r); if(al<=0.) discard; mat2 m=mat2(cos(vA),sin(vA),-sin(vA),cos(vA)); vec2 q=m*vL;    // q：不随石头转的方向，光从左上来
  vec3 c=mix(vec3(.50,.495,.465),vec3(.655,.605,.525),smoothstep(.35,.65,vS.y)); c*=.80+.30*fract(vS.x*7.7);
  c*=1.12-.46*smoothstep(.0,1.05,length(q-vec2(-.16,-.20))); c*=.97+.06*fbm(vL*vR*.12+vS.x*50.);
  vec2 d=(vL-vec2(.10,.22))/vec2(.46,.27); c=mix(c,vec3(.36,.47,.22),(1.-smoothstep(.72,1.05,length(d)))*step(.66,vS.z)*.60);
  c*=1.-.48*smoothstep(1.-.10-w,1.-.03,r); o=vec4(c*al,al); }`;
const VS_STONE = HEAD + `layout(location=0) in vec2 aL; layout(location=1) in vec4 aG; layout(location=2) in vec4 aS; layout(location=3) in float aA; out vec2 vL; flat out vec4 vS; flat out vec2 vR; flat out float vA;
void main(){ vL=aL*1.25; vS=aS; vR=aG.zw; vA=aA; vec2 q=vL*aG.zw; float c=cos(aA),s=sin(aA); vec2 p=aG.xy+vec2(c*q.x-s*q.y,s*q.x+c*q.y); gl_Position=vec4(p.x/uWorld.x*2.-1.,1.-p.y/uWorld.y*2.,0,1); }`;
const FS_COPY = HEAD + `in vec2 vP; out vec4 o; uniform sampler2D uT; void main(){ o=texture(uT,vP/uWorld); }`;
const VS_BANK = HEAD + `layout(location=0) in vec2 aP; out vec2 vP; void main(){ vP=aP; gl_Position=vec4(aP.x/uWorld.x*2.-1.,1.-aP.y/uWorld.y*2.,0,1); }`;
const FS_BANK = HEAD + `in vec2 vP; out vec4 o; uniform sampler2D uT; void main(){ vec2 u=vP/uWorld; u.y=1.-u.y; o=texture(uT,u); }`;
// 草丛：根部不动，越往叶尖摆得越多；一阵阵的风从左往右扫过
const VS_GRASS = HEAD + `layout(location=0) in vec2 aP; layout(location=1) in vec2 aR; layout(location=2) in vec2 aUV; layout(location=3) in vec4 aK; uniform float uShadow; out vec2 vUV; out float vT; // aP 相对根部, aR 根部, aK: 高度 0..1, 摆幅, 明暗, 相位
void main(){ float t=uTime, w=dot(aR,vec2(.0052,.0021)), g=.55+.45*sin(t*.37-w*1.3), h=aK.x*aK.x*aK.y;
  vec2 p=aR+aP+h*vec2(g*(.45+.75*sin(t*1.25-w*2.+aK.w))+.16*sin(t*2.9+aK.w*3.),.30*g*cos(t*1.05-w*2.+aK.w));
  p+=uShadow*(vec2(2.,3.)+vec2(4.,7.)*aK.x); vUV=aUV; vT=aK.z; gl_Position=vec4(p.x/uWorld.x*2.-1.,1.-p.y/uWorld.y*2.,0,1); }`;
const FS_GRASS = HEAD + `in vec2 vUV; in float vT; out vec4 o; uniform sampler2D uAtlas; uniform float uShadow; void main(){ vec4 t=texture(uAtlas,vUV); o=uShadow>.5?vec4(vec3(.02,.07,.05)*t.a,t.a)*.42:vec4(t.rgb*vT,t.a); }`;

// ---------- Canvas 2D 一次性绘制：荷叶、荷花、花瓣、鱼食、闪光、草 ----------
function paintAtlas() {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024;
  const g = cv.getContext('2d'), R = rng(77);
  const cell = (i, f) => { g.save(); g.translate((i % 4) * 512 + 256, (i >> 2) * 512 + 256); f(); g.restore(); };
  const pad = (c0, c1, c2, gap, hl, seed) => {       // 圆叶 + 直边缺口（朝右）+ 细直叶脉 + 偏心高光
    const r = rng(seed), rad = 234, path = new Path2D(); path.moveTo(0, 0); path.arc(0, 0, rad, gap, TAU - gap); path.closePath();
    const hx = Math.cos(hl) * rad * .42, hy = Math.sin(hl) * rad * .42;
    let gr = g.createRadialGradient(hx, hy, 0, 0, 0, rad); gr.addColorStop(0, c0); gr.addColorStop(.62, c1); gr.addColorStop(1, c2); g.fillStyle = gr; g.fill(path);
    g.save(); g.clip(path);
    const veins = 16; for (let i = 0; i < veins; i++) { const a = gap + (TAU - gap * 2) * (i + .5) / veins, x = Math.cos(a) * rad * .93, y = Math.sin(a) * rad * .93; gr = g.createLinearGradient(0, 0, x, y); gr.addColorStop(0, 'rgba(176,220,140,.62)'); gr.addColorStop(1, 'rgba(150,205,120,.22)'); g.strokeStyle = gr; g.lineWidth = 3.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(x, y); g.stroke(); }
    gr = g.createRadialGradient(0, 0, rad * .80, 0, 0, rad); gr.addColorStop(0, 'rgba(12,60,34,0)'); gr.addColorStop(1, 'rgba(12,60,34,.38)'); g.fillStyle = gr; g.fillRect(-256, -256, 512, 512);
    g.lineWidth = 12; g.lineJoin = 'round'; g.strokeStyle = 'rgba(14,66,38,.85)'; g.stroke(path); g.restore();
    for (let i = 0; i < 2; i++) { const a = gap + .2 + r() * (TAU - gap * 2 - .4), d = (.35 + r() * .3) * rad; g.fillStyle = 'rgba(214,240,214,.85)'; g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, 8.5, 0, TAU); g.fill(); }
  };
  cell(0, () => pad('#83bd72', '#3f8f45', '#22683a', .38, 2.6, 3));
  cell(1, () => pad('#74b26c', '#33803f', '#1d5c37', .42, 1.9, 8));
  cell(2, () => pad('#93c97d', '#48984a', '#286f3b', .40, .6, 13));
  cell(3, () => pad('#7db870', '#2f7a43', '#1c5a38', .34, 1.2, 21));
  const flower = (tip, mid, base, line) => {         // 三层尖瓣，每瓣描一圈浅边
    const petal = (len, w, a) => { g.save(); g.rotate(a); const p = new Path2D(); p.moveTo(0, 0); p.bezierCurveTo(len * .30, -w * .95, len * .70, -w * 1.05, len, 0); p.bezierCurveTo(len * .70, w * 1.05, len * .30, w * .95, 0, 0);
      const gr = g.createLinearGradient(0, 0, len, 0); gr.addColorStop(0, base); gr.addColorStop(.55, mid); gr.addColorStop(1, tip); g.fillStyle = gr; g.fill(p);
      g.save(); g.clip(p); g.fillStyle = 'rgba(150,20,80,.10)'; g.fillRect(0, 0, len, w * 1.2); g.restore();
      g.strokeStyle = 'rgba(160,40,95,.22)'; g.lineWidth = 2; g.beginPath(); g.moveTo(len * .2, 0); g.lineTo(len * .86, 0); g.stroke(); g.lineWidth = 4; g.strokeStyle = line; g.stroke(p); g.restore(); };
    [[230, 62, 10, 0], [178, 52, 8, .3], [120, 38, 8, 0]].forEach(([len, w, n, off]) => { for (let i = 0; i < n; i++) petal(len, w, (i + off) / n * TAU); });
    g.fillStyle = '#e8a91c'; g.beginPath(); g.arc(0, 0, 36, 0, TAU); g.fill(); g.fillStyle = '#ffd93d'; g.beginPath(); g.arc(-2, -3, 28, 0, TAU); g.fill();
  };
  cell(4, () => flower('#f27aa8', '#ee5c95', '#d83f7c', 'rgba(255,196,216,.75)'));
  cell(5, () => flower('#fbe6ee', '#f5cfde', '#eba6c2', 'rgba(255,255,255,.85)'));
  // 6：柔和暗斑（荷花压在荷叶上的影子）
  cell(6, () => { const c = g.createRadialGradient(0, 0, 60, 0, 0, 240); c.addColorStop(0, 'rgba(4,34,22,.75)'); c.addColorStop(1, 'rgba(4,34,22,0)'); g.fillStyle = c; g.fillRect(-250, -250, 500, 500); });
  // 7：小物件 4×4
  const small = (i, f) => { g.save(); g.translate(1536 + (i % 4) * 128 + 64, 512 + (i >> 2) * 128 + 64); f(); g.restore(); };
  [['#fbd9e4', '#f29dbd'], ['#f9c3d5', '#ea7ba5'], ['#fff0f3', '#f6bfd2'], ['#fbe7b4', '#eec06c']].forEach((c, i) => small(i, () => { const p = new Path2D(); p.moveTo(-54, 0); p.bezierCurveTo(-30, -34, 26, -36, 54, -4); p.bezierCurveTo(34, 30, -24, 32, -54, 0); const gr = g.createLinearGradient(-54, 0, 54, 0); gr.addColorStop(0, c[1]); gr.addColorStop(1, c[0]); g.fillStyle = gr; g.fill(p); g.save(); g.clip(p); const s = g.createLinearGradient(0, -34, 0, 34); s.addColorStop(0, 'rgba(255,255,255,.55)'); s.addColorStop(.5, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(150,30,80,.25)'); g.fillStyle = s; g.fillRect(-60, -40, 120, 80); g.strokeStyle = 'rgba(200,70,120,.22)'; g.lineWidth = 2; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(-50, 0); g.quadraticCurveTo(0, k * 13, 46, k * 4 - 3); g.stroke(); } g.restore(); }));
  ['#d9743a', '#e0a54a', '#c95f35', '#8cb65a'].forEach((c, i) => small(4 + i, () => { g.fillStyle = c; g.beginPath(); g.ellipse(0, 0, 50, 41, .3, 0, TAU); g.fill(); const s = g.createRadialGradient(-18, -20, 2, 0, 0, 54); s.addColorStop(0, 'rgba(255,245,215,.80)'); s.addColorStop(.4, 'rgba(255,240,200,.06)'); s.addColorStop(1, 'rgba(60,20,0,.42)'); g.fillStyle = s; g.beginPath(); g.ellipse(0, 0, 50, 41, .3, 0, TAU); g.fill(); }));
  small(8, () => { const c = g.createRadialGradient(0, 0, 0, 0, 0, 22); c.addColorStop(0, 'rgba(255,255,255,1)'); c.addColorStop(.25, 'rgba(235,255,252,.5)'); c.addColorStop(1, 'rgba(220,255,250,0)'); g.fillStyle = c; g.fillRect(-30, -30, 60, 60); for (const [a, b] of [[60, 2], [2, 60]]) { const q = g.createRadialGradient(0, 0, 0, 0, 0, 60); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(1, 'rgba(230,255,252,0)'); g.fillStyle = q; g.beginPath(); g.ellipse(0, 0, a, b, 0, 0, TAU); g.fill(); } });
  return cv;
}

// 一片草叶：沿弧线收尖，根暗尖亮，背光半边压暗，受光侧一道细高光。curl 为整片的弯曲角度
function leaf(g, x, y, ang, len, w, curl, c, o = {}) {
  const N = 14, L = [], M = [], Q = []; let px = x, py = y;
  for (let i = 0; i <= N; i++) { const t = i / N, a = ang + curl * Math.pow(t, 1.5), k = w * Math.min(1, .55 + t * (o.wide || 1.6)) * (1 - Math.pow(t, o.tip || 2.4)), nx = -Math.sin(a) * k, ny = Math.cos(a) * k; L.push([px + nx, py + ny]); Q.push([px - nx, py - ny]); M.push([px, py, nx, ny]); px += Math.cos(a) * len / N; py += Math.sin(a) * len / N; }
  const poly = (A, B) => { g.beginPath(); A.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); for (let i = N; i >= 0; i--) g.lineTo(B[i][0], B[i][1]); g.closePath(); };
  const gr = g.createLinearGradient(x, y, M[N][0], M[N][1]); gr.addColorStop(0, c[0]); gr.addColorStop(.45, c[1]); gr.addColorStop(1, c[2]);
  poly(L, Q); g.fillStyle = gr; g.fill();
  const lit = M[N >> 1][2] * -.6 + M[N >> 1][3] * -.8 > 0 ? 1 : -1; poly(lit > 0 ? Q : L, M); g.fillStyle = 'rgba(8,34,20,.24)'; g.fill();
  const line = (off, a, b, col, lw) => { g.beginPath(); for (let i = a; i <= b; i++) { const m = M[i], X = m[0] + m[2] * off, Y = m[1] + m[3] * off; i > a ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.stroke(); };
  if (o.vein) line(0, 1, N - 2, o.vein, Math.max(1.2, w * .22));
  line(lit * .5, 3, N - 3, `rgba(226,240,168,${o.hl ?? .38})`, Math.max(.9, w * .26));
}
// [根, 中, 尖]：从墨绿到黄绿
const GREENS = [['#17351f', '#2b5a30', '#477c3c'], ['#1a3d22', '#357038', '#5f9845'], ['#1f4422', '#47803a', '#86b050'], ['#26471f', '#5d8f3d', '#a5c05c'], ['#183a2a', '#2f6b4a', '#5e9c6c'], ['#2c4620', '#71893e', '#c0bd6a']];
// 草叶图集 8×4 格，每格 256，根在格子底边中央。0-7 细长草丛，8-10 宽叶，11-13 穗草，14-15 矮草，16-19 蕨叶，20-25 垂叶，31 石灯笼
function paintGrassAtlas() {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024; const g = cv.getContext('2d'), r = rng(411), n1 = (a, b) => a + r() * (b - a);
  const cell = (i, f) => { g.save(); g.beginPath(); g.rect((i % 8) * 256 + 3, (i >> 3) * 256 + 3, 250, 250); g.clip(); g.translate((i % 8) * 256 + 128, (i >> 3) * 256 + 246); f(); g.restore(); };
  const UP = -Math.PI / 2, near = (k, d) => GREENS[clamp(k + (r() * 2 | 0) - d, 0, 3)];
  // 后排暗而矮，前排亮而长；外侧的叶子往外弯
  const tuft = (n, k, len, w, fan, curl, o) => { for (let i = 0; i < n; i++) { const back = i < n * .45, s = (r() + r() - 1), l = len * n1(.55, 1) * (1 - .25 * Math.abs(s)) * (back ? .85 : 1); leaf(g, s * 15, 0, UP + s * fan, l, w * n1(.75, 1.1), s * curl + n1(-.22, .22), Array.isArray(k) ? k : near(k, back ? 1 : 0), o); } };
  for (let i = 0; i < 8; i++) cell(i, () => tuft(13 + (i % 3) * 3, i < 6 ? 1 + i % 3 : GREENS[i === 6 ? 4 : 5], 205 - (i % 4) * 14, 4.6, .52 + (i % 3) * .1, .95));
  for (let i = 0; i < 3; i++) cell(8 + i, () => tuft(9, [GREENS[4], GREENS[1], GREENS[2]][i], 185, 9.5, .72, .95, { wide: 2.4, tip: 3, vein: i ? 'rgba(206,226,150,.30)' : 'rgba(216,232,196,.55)', hl: .24 }));
  for (let i = 0; i < 3; i++) cell(11 + i, () => { tuft(11, 1 + i % 2, 140, 4.2, .6, .9);
    for (let j = 0; j < 4 + i; j++) { const s = n1(-.8, .8), c = s * .7 + n1(-.12, .12), len = n1(165, 205), a0 = UP + s * .26; leaf(g, s * 8, 0, a0, len, 1.7, c, GREENS[3], { hl: .2, tip: 6 });
      let x = s * 8, y = 0; for (let q = 0; q < 40; q++) { const t = q / 40, a = a0 + c * Math.pow(t, 1.5); x += Math.cos(a) * len / 40; y += Math.sin(a) * len / 40; if (t > .72) { const u = (t - .72) / .28, z = 7.5 * Math.sin(Math.PI * (.12 + u * .80)); for (const sd of [-1, 1]) { g.fillStyle = sd < 0 ? '#d3c98a' : '#a59a5a'; g.beginPath(); g.ellipse(x + Math.cos(a + sd * 1.3) * z * .55, y + Math.sin(a + sd * 1.3) * z * .55, z * .72, 2.3, a + sd * .5, 0, TAU); g.fill(); } } } } });
  for (let i = 0; i < 2; i++) cell(14 + i, () => tuft(15, 2 + i, 130, 4.4, 1.0, .7));
  // 蕨：弯茎 + 两排由长到短的尖小叶
  for (let i = 0; i < 4; i++) cell(16 + i, () => { const c = [['#1a3f24', '#33713a', '#5c9a4c'], GREENS[1], GREENS[2], ['#1b4128', '#38774a', '#69a35f']][i], N = 25, len = 232, bend = [.5, -.45, .3, -.65][i]; let x = 0, y = 0; const P = []; for (let j = 0; j <= N; j++) { const t = j / N, a = UP - bend * .35 + bend * Math.pow(t, 1.3); P.push([x, y, a, t]); x += Math.cos(a) * len / N; y += Math.sin(a) * len / N; }
    for (const [px, py, a, t] of P) { if (t < .10) continue; const l = 50 * Math.pow(Math.sin(Math.PI * Math.min(1, .20 + t * .78)), .9) + 5; for (const sd of [-1, 1]) leaf(g, px, py, a + sd * (1.12 - t * .35), l, 4.2 - t * 1.6, -sd * .42, sd < 0 ? [c[1], c[1], c[2]] : [c[0], c[1], c[1]], { wide: 4, tip: 2, hl: .26 }); }
    g.strokeStyle = c[0]; g.lineCap = 'round'; for (let j = 0; j < N; j++) { g.lineWidth = 4.6 * (1 - j / N) + 1; g.beginPath(); g.moveTo(P[j][0], P[j][1]); g.lineTo(P[j + 1][0], P[j + 1][1]); g.stroke(); } });
  // 垂叶：细长叶伸出去再分向两边垂下，给池边用
  for (let i = 0; i < 6; i++) cell(20 + i, () => { const n = 10 + i % 3 * 2; for (let j = 0; j < n; j++) { const s = ((j + .5) / n * 2 - 1) * (j % 2 ? 1 : -1) * n1(.7, 1), back = j < n * .4; leaf(g, s * 16, 0, UP + s * .42, 218 * n1(.62, 1) * (1 - .16 * Math.abs(s)), 5 * n1(.8, 1.15), s * 1.25 + n1(-.3, .3), near(1 + i % 3, back ? 1 : 0), { wide: 2, hl: .44 }); } });
  // 石灯笼：俯视的八角顶（112 像素 = 45 单位）
  cell(31, () => { g.translate(0, -118); g.scale(1.7, 1.7); const R0 = 45, sh = g.createRadialGradient(9, 13, R0 * .7, 9, 13, R0 * 1.28); sh.addColorStop(0, 'rgba(12,24,14,.62)'); sh.addColorStop(1, 'rgba(12,24,14,0)'); g.fillStyle = sh; g.fillRect(-80, -80, 160, 160);
    const pt = i => { const a = (i + .5) / 8 * TAU; return [Math.cos(a) * R0, Math.sin(a) * R0]; }; g.lineJoin = 'round';
    for (let i = 0; i < 8; i++) { const a = (i + 1) / 8 * TAU, l = .5 + .5 * Math.cos(a - 3.93), p = pt(i), q = pt(i + 1); g.fillStyle = `rgb(${112 + 50 * l | 0},${105 + 47 * l | 0},${90 + 42 * l | 0})`; g.beginPath(); g.moveTo(0, 0); g.lineTo(...p); g.lineTo(...q); g.closePath(); g.fill(); g.strokeStyle = 'rgba(66,60,50,.85)'; g.lineWidth = 1.8; g.stroke(); }
    g.fillStyle = '#a59b87'; g.beginPath(); g.arc(0, 0, 9.5, 0, TAU); g.fill(); g.stroke(); });
  return cv;
}

function create(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const hf = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const GAIN = hf ? 1 : 1 / 3;
  let W = 1600, H = 1000, pw = 0, ph = 0, dead = false, paused = false, timer = 0, raf = 0, last = 0, time = 20, frames = 0, cpuMs = 0;

  const progs = [], prog = (vs, fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); gl.deleteShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error('[koi]', gl.getShaderInfoLog(h)); }
    gl.linkProgram(p); const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a.replace('[0]', '')] = gl.getUniformLocation(p, a); } const o = { p, u }; progs.push(o); return o; };
  const use = (o, w = W, h = H) => { gl.useProgram(o.p); gl.uniform2f(o.u.uWorld, w, h); if (o.u.uTime) gl.uniform1f(o.u.uTime, time); if (o.u.uGain) gl.uniform1f(o.u.uGain, GAIN); if (o.u.uRip) gl.uniform4fv(o.u.uRip, ripBuf); return o.u; };
  const bind = (unit, loc, tex, target = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, tex); gl.uniform1i(loc, unit); };
  const tex = (w, h, ifmt, mip) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, mip ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, ifmt, w, h); par(gl.TEXTURE_2D, mip); return t; };
  const par = (T, mip) => { gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(T, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(T, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
  const fbo = t => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; };
  const vao = (stride, attrs, buf, idx) => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, buf); let o = 0; attrs.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, o * 4); o += n; }); if (idx) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx); gl.bindVertexArray(null); return v; };
  const canvasTex = (cv, mip) => { const t = tex(cv.width, cv.height, gl.RGBA8, mip); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, cv); if (mip) gl.generateMipmap(gl.TEXTURE_2D); cv.width = cv.height = 0; return t; };

  const P = { caus: prog(VS_FULL, FS_CAUS), blur: prog(VS_FULL, FS_BLUR), floor: prog(VS_FULL, FS_FLOOR), fish: prog(VS_FISH, FS_FISH), spr: prog(VS_SPR, FS_SPR), bank: prog(VS_BANK, FS_BANK), grass: prog(VS_GRASS, FS_GRASS) };
  const empty = gl.createVertexArray();
  const ripBuf = new Float32Array(40), ripples = [];

  // ---------- 池塘形状 ----------
  const pondR = a => { const c = Math.abs(Math.cos(a)) / (W / 2 - 56), s = Math.abs(Math.sin(a)) / (H / 2 - 49); return Math.pow(Math.pow(c, 2.4) + Math.pow(s, 2.4), -1 / 2.4) * (1 + .014 * Math.sin(a * 3 + .8) + .010 * Math.sin(a * 5 + 2.1) + .006 * Math.sin(a * 9)); };
  const pondF = (x, y) => { const dx = x - W / 2, dy = y - H / 2; return Math.hypot(dx, dy) / pondR(Math.atan2(dy, dx)); };

  // ---------- 锦鲤 ----------
  const V = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  // base 底色, L 身长, seed 种子, silver 银纹, sp 斑块 [沿身位置, 横向位置, 长半径, 宽半径, 颜色, 墨斑?]
  const RED = '#d6532f', TAN = '#c48f45', GOLD = '#d3b04e', ORANGE = '#e8842f', INK = '#262b2d', WHITE = '#e4eae0', PALE = '#cfdcdc', head = c => [.115, 0, .098, .60, c];
  const KINDS = [
    { name: '红白', base: WHITE, L: 212, seed: 1.3, sp: [head(RED), [.47, .12, .125, .66, RED], [.735, -.05, .085, .52, RED]] },
    { name: '山吹黄金', base: '#efbf3a', L: 232, seed: 6.6, net: ['#fbe08a', .55], fin: '#f7dc8c' },
    { name: '昭和三色', base: INK, L: 216, seed: 7.7, fin: '#c3cccb', sp: [[.105, .22, .095, .52, RED], [.255, -.62, .120, .50, WHITE], [.40, .34, .150, .62, RED], [.52, -.62, .110, .46, WHITE], [.60, .52, .070, .34, WHITE], [.70, -.02, .070, .40, RED], [.86, .10, .055, .34, WHITE]] },
    { name: '大正三色', base: WHITE, L: 206, seed: 4.1, sp: [[.125, .02, .085, .56, RED], [.43, -.12, .120, .62, RED], [.70, .10, .085, .46, RED], [.300, .52, .050, .26, INK], [.520, .34, .075, .24, INK], [.590, -.52, .050, .22, INK], [.815, -.12, .050, .16, INK]] },
    { name: '浅黄', base: '#54758f', L: 222, seed: 3.2, net: ['#a9c3d0', .80], belly: ['#d8653a', 1], fin: '#ecc3a6', sp: [[.09, 0, .125, .62, PALE]] },
    { name: '橙黄金', base: ORANGE, L: 188, seed: 5.0, net: ['#f8b465', .50], fin: '#f6c796' },
    { name: '白写', base: WHITE, L: 220, seed: 9.4, sp: [[.075, -.34, .075, .46, INK], [.285, .30, .085, .62, INK], [.475, -.34, .095, .60, INK], [.665, .22, .075, .56, INK], [.845, -.05, .050, .52, INK]] },
    { name: '秋翠', base: '#a9c8d6', L: 194, seed: 2.2, belly: ['#e07a48', 1], dorsal: '#27425c', fin: '#efd0b8', sp: [[.09, 0, .12, .70, '#dbe6e4']] },
  ].map(k => ({ silver: 0, sp: [], net: [WHITE, 0], belly: [WHITE, 0], fin: '#dfeae4', ...k }));
  const NF = KINDS.length, J = 24, SPAN = 1.36;                    // 关节数；链条覆盖鱼身 0..1 和尾鳍 1..1.36
  const FW = 512, FH = 192;
  let fishTex;
  function bakeFish() {
    const bp = prog(VS_FULL, FS_FISHBAKE); fishTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D_ARRAY, fishTex); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, FW, FH, NF + 2); par(gl.TEXTURE_2D_ARRAY, true);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, FW, FH); gl.disable(gl.BLEND); gl.bindVertexArray(empty);
    // 全屏三角形 y 朝下，纹理 v 朝上：鱼左右对称，翻转无影响
    const u = use(bp, 1, 1);
    for (let i = 0; i < NF + 2; i++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, fishTex, 0, i); const k = KINDS[Math.min(i, NF - 1)]; gl.uniform1i(u.uKind, i < NF ? 0 : i - NF + 1); gl.uniform3fv(u.uBase, V(k.base)); const sp = new Float32Array(36), sc = new Float32Array(36); k.sp.forEach((p, j) => { sp.set(p.slice(0, 4), j * 4); sc.set([...V(p[4]), p[5] || 0], j * 4); }); gl.uniform4fv(u.uSp, sp); gl.uniform4fv(u.uSc, sc); gl.uniform2f(u.uPat, k.seed, k.silver); gl.uniform4f(u.uNet, ...V(k.net[0]), k.net[1]); gl.uniform4f(u.uBelly, ...V(k.belly[0]), k.belly[1]); gl.uniform3fv(u.uDorsal, k.dorsal ? V(k.dorsal) : [-1, 0, 0]); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D_ARRAY, fishTex); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.deleteFramebuffer(f); gl.deleteProgram(bp.p); progs.pop();
  }

  const FS = .80;                                                  // 鱼的整体比例：身长、游速、避让和觅食距离一起缩放，动作节奏不变
  const R = rng(2024);
  const fish = KINDS.map((k, i) => ({ i, L: k.L * FS, fin: V(k.fin), x: 0, y: 0, h: 0, v: 40 * FS, w: 0, depth: (i * .618 + .3) % 1, ph: R() * TAU, amp: .6, cruise: (34 + R() * 16) * FS, n1: R() * 100, n2: R() * 100, burst: 0, nextBurst: 3 + R() * 9, hungry: 0, full: 0, pf: R() * TAU, spread: .5, px: new Float32Array(J), py: new Float32Array(J), rx: new Float32Array(J), ry: new Float32Array(J) }));
  const order = fish.slice().sort((a, b) => a.depth - b.depth);
  function placeFish() { // 开场就散成一群，围着池心缓缓绕
    fish.forEach((f, i) => { const a = i / NF * TAU + .4, r = .30 + .30 * ((i * .618) % 1), rr = pondR(a) * r; f.x = W / 2 + Math.cos(a) * rr; f.y = H / 2 + Math.sin(a) * rr; f.h = a + (i % 3 ? 1.9 : -1.6); for (let j = 0; j < J; j++) { const d = j * SPAN * f.L / (J - 1); f.px[j] = f.x - Math.cos(f.h) * d; f.py[j] = f.y - Math.sin(f.h) * d; } });
  }

  // ---------- 水面浮物 ----------
  let pads = [], petals = [], food = [], glints = [], nextFeed = 16;
  function placeFloaters() {
    const at = (u, v) => [u * W, v * H], r = rng(5);
    // [u, v, 半径, 样式, 缺口方向, 荷花(0无/1粉/2浅)]
    const P0 = [[.292, .365, 62, 0, .12, 1], [.292, .365, 54, 1, -.9, 1, 108, 14], [.292, .365, 40, 2, -1.7, 0, 194, 34],
      [.745, .300, 55, 1, -.75, 0], [.745, .300, 43, 2, 2.7, 0, 109, 26], [.745, .300, 41, 3, -.9, 0, 56, 84], [.745, .300, 40, 0, 2.6, 0, 163, 88],
      [.466, .660, 66, 2, -1.2, 2], [.466, .660, 43, 1, -.8, 0, 92, 52], [.592, .645, 63, 0, -.15, 0], [.745, .635, 54, 3, 1.9, 0], [.745, .635, 38, 1, 2.6, 0, 74, -48]];
    const base = {};                                               // 窄屏上整丛往池心挪，直到不碰岸石
    for (const p of P0) { const k = p[0] + ',' + p[1]; if (base[k]) continue; let [x, y] = at(p[0], p[1]); const g = P0.filter(q => q[0] === p[0] && q[1] === p[1]);
      const out = () => g.some(q => { const X = x + (q[6] || 0), Y = y + (q[7] || 0), d = Math.hypot(X - W / 2, Y - H / 2) + 1, e = 1 + (q[2] + 26) / d; return pondF(W / 2 + (X - W / 2) * e, H / 2 + (Y - H / 2) * e) > 1; });
      for (let i = 0; i < 40 && out(); i++) { x += (W / 2 - x) * .05; y += (H / 2 - y) * .01; } base[k] = [x, y]; }
    pads = P0.map(p => { let [x, y] = base[p[0] + ',' + p[1]]; x += p[6] || 0; y += p[7] || 0; return { x, y, x0: x, y0: y, r: p[2], s: p[3], a: p[4], fl: p[5], ph: r() * TAU, fa: r() * TAU, dx: 0, dy: 0 }; });
    petals = Array.from({ length: 13 }, (_, i) => { const a = r() * TAU, d = Math.sqrt(r()) * .86 * pondR(a); return { x: W / 2 + Math.cos(a) * d, y: H / 2 + Math.sin(a) * d, a: r() * TAU, va: (r() - .5) * .12, s: 11 + r() * 6, k: i % 7 === 6 ? 3 : i % 3, ph: r() * TAU }; });
    food = []; scatter(W * .59, H * .37, 34, 120, true); scatter(W * .80, H * .36, 24, 92, true);
    glints = Array.from({ length: 9 }, () => ({ t: r() * 4, d: 0, x: -99, y: -99, s: 10 }));
  }
  function scatter(cx, cy, n, spread, quiet) { for (let i = 0; i < n; i++) { const a = R() * TAU, d = Math.sqrt(R()) * spread; const x = cx + Math.cos(a) * d * 1.3, y = cy + Math.sin(a) * d; if (pondF(x, y) > .88) continue; food.push({ x, y, a: R() * TAU, s: 5.8 + R() * 2.2, k: R() > .82 ? 3 : (R() * 3) | 0, age: quiet ? 9 : -R() * .5, ph: R() * TAU, life: 60 + R() * 40 }); } }
  function addRipple(x, y, s) { ripples.push({ x, y, t: 0, s }); if (ripples.length > 10) ripples.shift(); }

  let lure = null;                                                 // 点击或投食后鱼群聚拢的位置
  const DT_MAX = .06;
  function stepFish(f, dt) {
    const c = Math.cos(f.h), s = Math.sin(f.h); let dx = c * .9, dy = s * .9;
    f.n1 += dt * .23; const wa = f.h + 1.15 * (Math.sin(f.n1 * 1.7) + .6 * Math.sin(f.n1 * 3.1 + f.n2)) * .62; dx += Math.cos(wa) * .7; dy += Math.sin(wa) * .7;
    // 同伴：太近就错开，方向略微一致，整体轻微向群体靠
    let ax = 0, ay = 0, mx = 0, my = 0, m = 0; const hx = f.x + c * f.L * .15, hy = f.y + s * f.L * .15;
    for (const o of fish) { if (o === f) continue; for (const j of [0, 7, 14]) { const ex = hx - o.px[j], ey = hy - o.py[j], d = Math.hypot(ex, ey) + .1, r = f.L * .30 + o.L * .20; if (d < r) { const k = (1 - d / r) * 3; dx += ex / d * k; dy += ey / d * k; } }
      const d = Math.hypot(o.x - f.x, o.y - f.y); if (d < 380 * FS) { ax += Math.cos(o.h); ay += Math.sin(o.h); mx += o.x; my += o.y; m++; } }
    if (m) { dx += ax / m * .28; dy += ay / m * .28; const ex = mx / m - f.x, ey = my / m - f.y, d = Math.hypot(ex, ey) + 1; const k = clamp((d - 150 * FS) / (300 * FS), 0, 1) * .35; dx += ex / d * k; dy += ey / d * k; }
    // 觅食
    let want = f.cruise, turn = .85, target = null, near = 1e9;
    if (lure && f.full <= 0) { for (const p of food) { if (p.age < .2) continue; const d = Math.hypot(p.x - f.x, p.y - f.y); if (Math.hypot(p.x - lure.x, p.y - lure.y) > 190 * FS) continue; const da = Math.abs(wrap(Math.atan2(p.y - f.y, p.x - f.x) - f.h)); const cost = d + da * f.L * .45; if (cost < near) { near = cost; target = p; target.d = d; } }
      const lx = target ? target.x : lure.x, ly = target ? target.y : lure.y, d = Math.hypot(lx - f.x, ly - f.y) + .1, react = lure.t > f.i * .13; 
      if (react && (target || d > 110 * FS)) { dx = dx * .35 + (lx - f.x) / d * 2.6; dy = dy * .35 + (ly - f.y) / d * 2.6; want = clamp(d * .75, 30 * FS, 118 * FS); turn = 1.5; }
      if (target && target.d < 13 * FS) { food.splice(food.indexOf(target), 1); addRipple(target.x, target.y, .30); f.full = 1.2 + R() * 2.2; } }
    f.full -= dt;
    // 池岸：看前方一段，提前贴着岸线转弯
    const la = f.L * .75, qx = f.x + c * la, qy = f.y + s * la, e = Math.max(pondF(qx, qy), pondF(f.x, f.y) + .06);
    if (e > .74) { const k = smooth(.74, .98, e) * 4.4; const gx = pondF(f.x + 4, f.y) - pondF(f.x - 4, f.y), gy = pondF(f.x, f.y + 4) - pondF(f.x, f.y - 4), gl2 = Math.hypot(gx, gy) + 1e-6, nx = gx / gl2, ny = gy / gl2; let tx = -ny, ty = nx; if (tx * c + ty * s < 0) { tx = -tx; ty = -ty; } dx += (tx * .8 - nx) * k; dy += (ty * .8 - ny) * k; turn += k * .16; }
    // 间歇加速：摆几下、滑一段
    f.nextBurst -= dt; if (f.nextBurst < 0) { f.burst = 1; f.nextBurst = 5 + R() * 11; } f.burst = Math.max(0, f.burst - dt * .75); want *= 1 + f.burst * .75;
    const diff = wrap(Math.atan2(dy, dx) - f.h), tw = clamp(diff * 1.25, -turn, turn); f.w += (tw - f.w) * Math.min(1, dt * 2.6);
    want *= 1 - .30 * Math.min(1, Math.abs(diff) / 2); f.v += (want - f.v) * Math.min(1, dt * (want > f.v ? 1.5 : .8));
    f.h = wrap(f.h + f.w * dt); f.x += Math.cos(f.h) * f.v * dt; f.y += Math.sin(f.h) * f.v * dt;
    const eff = clamp(.50 + f.v / f.L * 1.15 + Math.abs(f.w) * .28 + f.burst * .25, .5, 1.45); f.amp += (eff - f.amp) * Math.min(1, dt * 2); f.ph += dt * TAU * (.42 + f.v / f.L * 1.75); f.pf += dt * (1.5 + f.v / FS * .012); f.spread += ((f.v < 40 * FS ? .85 : .35) - f.spread) * dt;
    // 身体沿头走过的路跟随，每节弯曲有限
    const seg = SPAN * f.L / (J - 1); let pa = f.h + Math.PI - f.w * .22; f.px[0] = f.x; f.py[0] = f.y;
    for (let j = 1; j < J; j++) { const t = j / (J - 1) * SPAN; let a = Math.atan2(f.py[j] - f.py[j - 1], f.px[j] - f.px[j - 1]); const lim = t < .2 ? .035 : t < 1 ? .115 : .17; a = pa + clamp(wrap(a - pa), -lim, lim); f.px[j] = f.px[j - 1] + Math.cos(a) * seg; f.py[j] = f.py[j - 1] + Math.sin(a) * seg; pa = a; }
  }

  // ---------- 鱼的网格 ----------
  const FV = 12, MAXV = NF * 124, fv = new Float32Array(MAXV * FV), fi = new Uint16Array(NF * 600); let nv = 0, ni = 0;
  const vert = (x, y, u, v, tx, ty, l, d, c, a) => { const o = nv * FV; fv[o] = x; fv[o + 1] = y; fv[o + 2] = u; fv[o + 3] = v; fv[o + 4] = tx; fv[o + 5] = ty; fv[o + 6] = l; fv[o + 7] = d; fv[o + 8] = c[0]; fv[o + 9] = c[1]; fv[o + 10] = c[2]; fv[o + 11] = a; return nv++; };
  const strip = (b, n) => { for (let i = 0; i < n - 1; i++) { const a = b + i * 2; fi[ni++] = a; fi[ni++] = a + 1; fi[ni++] = a + 2; fi[ni++] = a + 1; fi[ni++] = a + 3; fi[ni++] = a + 2; } };
  const PROF = u => { const h = Math.pow(clamp(u / .21, 0, 1), .46) * .86, a = h + (1 - h) * smooth(.10, .36, u); return a * (1 + (.30 - 1) * smooth(.38, .97, u)); };
  function meshFish(f) {
    const L = f.L, X = f.rx, Y = f.ry, hw = L * .128, A = f.amp * L;
    for (let j = 0; j < J; j++) { const t = j / (J - 1) * SPAN, k = j ? j : 1; let tx = f.px[k - 1] - f.px[k], ty = f.py[k - 1] - f.py[k]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; const off = A * (.010 + .020 * t + .078 * t * t) * Math.sin(f.ph - t * 4.6); X[j] = f.px[j] - ty * off; Y[j] = f.py[j] + tx * off; }
    const at = t => { const q = clamp(t / SPAN * (J - 1), 0, J - 1.001), i = q | 0, m = q - i; const a = Math.max(i - 1, 0), b = Math.min(i + 2, J - 1); let tx = (X[i] - X[i + 1]) * .6 + (X[a] - X[b]) * .2, ty = (Y[i] - Y[i + 1]) * .6 + (Y[a] - Y[b]) * .2; const l = Math.hypot(tx, ty) || 1; return [X[i] + (X[i + 1] - X[i]) * m, Y[i] + (Y[i + 1] - Y[i]) * m, tx / l, ty / l]; };
    const D = f.depth, fc = f.fin;
    // 尾鳍：接在尾柄上，末端更软
    let b = nv; const TN = 9, tw = L * (.155 + .02 * Math.sin(f.ph * .5)); for (let i = 0; i < TN; i++) { const u = i / (TN - 1), p = at(.955 + u * (SPAN - .955)); const w = tw * (1 - .10 * Math.sin(f.ph - 5 - u)); vert(p[0] - p[3] * w, p[1] + p[2] * w, u, 1, p[2], p[3], NF + 1, D, fc, .92); vert(p[0] + p[3] * w, p[1] - p[2] * w, u, 0, p[2], p[3], NF + 1, D, fc, .92); } strip(b, TN);
    // 胸鳍
    const fin = (t, side, len, base, sw, al) => { const p = at(t), w = PROF(t) * hw * .80; const ox = p[0] - p[3] * w * side, oy = p[1] + p[2] * w * side; const fw = Math.atan2(p[3], p[2]); const b = nv, n = 6; let ang = fw + side * (base + sw), x = ox, y = oy; const bend = -side * (.10 + sw * .55) / 5;
      for (let i = 0; i < n; i++) { const u = i / (n - 1), nx = -Math.sin(ang), ny = Math.cos(ang), h = len * .5; vert(x + nx * h, y + ny * h, u, side > 0 ? 1 : 0, p[2], p[3], NF, D, fc, al); vert(x - nx * h, y - ny * h, u, side > 0 ? 0 : 1, p[2], p[3], NF, D, fc, al); x += Math.cos(ang) * len / (n - 1); y += Math.sin(ang) * len / (n - 1); ang -= bend; } strip(b, n); };
    const row = Math.sin(f.pf), tn = clamp(f.w * .35, -.4, .4);
    fin(.265, 1, L * .215, 2.12 - f.spread * .42 - tn, row * .17, .92); fin(.265, -1, L * .215, 2.12 - f.spread * .42 + tn, Math.sin(f.pf + .5) * .17, .92);
    // 鱼身
    b = nv; const BN = 26; for (let i = 0; i < BN; i++) { const u = i / (BN - 1), p = at(u), w = hw * 1.12; vert(p[0] - p[3] * w, p[1] + p[2] * w, u, 1, p[2], p[3], f.i, D, fc, 1); vert(p[0] + p[3] * w, p[1] - p[2] * w, u, 0, p[2], p[3], f.i, D, fc, 1); } strip(b, BN);
  }
  const fvb = gl.createBuffer(), fib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, fvb); gl.bufferData(gl.ARRAY_BUFFER, fv.byteLength, gl.DYNAMIC_DRAW); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, fib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, fi.byteLength, gl.DYNAMIC_DRAW);
  const fishVAO = vao(FV, [2, 2, 2, 2, 4], fvb, fib);

  // ---------- 贴片 ----------
  const SV = 10, sv = new Float32Array(260 * 6 * SV); let sn = 0; const svb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, svb); gl.bufferData(gl.ARRAY_BUFFER, sv.byteLength, gl.DYNAMIC_DRAW); const sprVAO = vao(SV, [2, 2, 2, 4], svb);
  function spr(x, y, r, a, cx, cy, cw, al, glow, lit, sh) { if (sn >= 260) return; const c = Math.cos(a) * r, s = Math.sin(a) * r; let o = sn++ * 6 * SV; for (const [qx, qy] of [[-1, -1], [1, -1], [-1, 1], [1, -1], [1, 1], [-1, 1]]) { const ox = c * qx - s * qy, oy = s * qx + c * qy; sv[o++] = x + ox; sv[o++] = y + oy; sv[o++] = (cx + (qx * .5 + .5) * cw) / 2048; sv[o++] = (cy + (qy * .5 + .5) * cw) / 1024; sv[o++] = ox / r; sv[o++] = oy / r; sv[o++] = al; sv[o++] = glow; sv[o++] = lit; sv[o++] = sh; } }
  const big = (i, x, y, r, a, al, lit, sh) => spr(x, y, r * 256 / 236, a, (i % 4) * 512, (i >> 2) * 512, 512, al, 0, lit, sh);
  const little = (i, x, y, r, a, al, glow, sh) => spr(x, y, r, a, 1536 + (i % 4) * 128, 512 + (i >> 2) * 128, 128, al, glow, 0, sh);

  let atlas = canvasTex(paintAtlas(), true), grassTex = canvasTex(paintGrassAtlas(), true); bakeFish();

  // ---------- 随窗口尺寸重建的资源 ----------
  let S = null;
  function freeSized() { if (!S) return; for (const t of S.tex) gl.deleteTexture(t); for (const f of S.fbo) gl.deleteFramebuffer(f); for (const b of S.buf) gl.deleteBuffer(b); gl.deleteVertexArray(S.bankVAO); gl.deleteVertexArray(S.grassVAO); S = null; }

  // 池岸外到岸线的距离（世界单位）和指向池心的方向
  const shore = (x, y) => { const f = pondF(x, y), gx = pondF(x + 2, y) - pondF(x - 2, y), gy = pondF(x, y + 2) - pondF(x, y - 2), l = Math.hypot(gx, gy) + 1e-9; return [(f - 1) * 4 / l, -gx / l, -gy / l]; };
  // 地面：苔土底色 + 深浅斑块 + 一层贴地短草（静态，和石头一起烘焙）
  function paintGround() {
    const cv = document.createElement('canvas'); cv.width = pw; cv.height = ph; const g = cv.getContext('2d'); g.scale(pw / W, ph / H); const r = rng(90);
    const outside = m => { for (let k = 0; k < 60; k++) { const x = r() * (W + 40) - 20, y = r() * (H + 40) - 20, f = pondF(x, y); if (f > m) return [x, y, f]; } return null; };
    g.fillStyle = '#28431f'; g.beginPath(); g.rect(-5, -5, W + 10, H + 10); for (let i = 0; i <= 180; i++) { const a = -i / 180 * TAU, d = pondR(a) * 1.006; g.lineTo(W / 2 + Math.cos(a) * d, H / 2 + Math.sin(a) * d); } g.fill('evenodd'); g.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 300; i++) { const p = outside(1.02); if (!p) break; const s = 18 + r() * 60, b = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], s), l = r(); b.addColorStop(0, l > .55 ? 'rgba(86,120,46,.24)' : l > .2 ? 'rgba(12,32,18,.30)' : 'rgba(96,82,46,.18)'); b.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = b; g.fillRect(p[0] - s, p[1] - s, s * 2, s * 2); }
    const ps = []; for (let i = 0; i < 2600; i++) { const p = outside(1.03); if (p) ps.push(p); } ps.sort((a, b) => a[1] - b[1]);
    const col = ['rgba(28,62,32,.8)', 'rgba(46,88,42,.75)', 'rgba(66,110,48,.65)', 'rgba(98,136,58,.5)']; g.lineCap = 'round';
    for (const [x, y] of ps) { const a = -Math.PI / 2 + (r() - .5) * 1.5, l = 7 + r() * 11, b = (r() - .5) * 8; g.strokeStyle = col[Math.min(3, r() * r() * 5 | 0)]; g.lineWidth = 1 + r() * .9; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * .5, y + Math.sin(a) * l * .5, x + Math.cos(a) * l + b, y + Math.sin(a) * l + 1); g.stroke(); }
    return cv;
  }
  // 摆放草丛：疏密由低频噪声决定，留出空地；返回静态顶点
  function plantGrass() {
    const r = rng(117), L = [], UP = -Math.PI / 2, LX = 52, LY = 128, n2 = (x, y) => Math.sin(x * .0113 + 1.7) * Math.cos(y * .0137 + .6) + .6 * Math.sin(x * .027 - y * .021);
    const add = (c, x, y, s, a, sway, tone, z = y) => { const tx = x + Math.cos(a) * s * .55, ty = y + Math.sin(a) * s * .55; if (tx < -s || tx > W + s || ty < -s || ty > H + s) return; L.push({ c, x, y, s, a, sway, tone, z, fl: r() < .5 ? -1 : 1, ph: r() * 2.4 }); };
    const lantern = (x, y, m) => Math.hypot(x - LX, y - LY) < m;
    // 蕨丛：几片蕨叶从一点向四周散开
    const ferns = [[70, 34, 9, 104, 2], [128, 92, 6, 84, 0], [W - 52, 30, 9, 98, 0], [W - 26, H - 34, 8, 88, 1], [26, H - 40, 8, 94, 3]];
    for (const [x, y, n, s, k] of ferns) for (let i = 0; i < n; i++) { const a = i / n * TAU + r() * .4; add(16 + (k + (i % 3 ? 0 : 1)) % 4, x, y, s * (.76 + r() * .3), a, 2.6, .82 + .22 * (.5 - .5 * Math.sin(a)) + r() * .08, y - 30 + (i % 2) * 6); }
    // 主体：细草为主，夹杂宽叶、穗草、矮草
    const area = 1100; for (let i = 0; i < area; i++) { const x = r() * (W + 60) - 30, y = r() * (H + 90) - 20, d = shore(x, y)[0], dn = n2(x, y), q = r(), v = r(); if (d < 50 || dn < -1.15 + q * 1.5 || lantern(x, y - 20, 74) || ferns.some(f => Math.hypot(f[0] - x, f[1] - y) < 46) || L.some(o => Math.hypot(o.x - x, (o.y - y) * 1.5) < 21)) continue;
      const c = v < .56 ? r() * 8 | 0 : v < .70 ? 8 + (r() * 3 | 0) : v < .79 ? 11 + (r() * 3 | 0) : 14 + (r() * 2 | 0), s = (c > 13 ? 52 : c > 10 ? 96 : c > 7 ? 76 : 82) * (.72 + r() * .5); add(c, x, y, s, UP + (r() - .5) * .3, s * .075, .78 + r() * .30 + dn * .06); }
    // 池边：几簇垂叶从石头后面探出来，朝水面弯；一簇一簇的，中间留空
    for (let i = 0; i < 15; i++) { const a0 = (i + .15 + r() * .7) / 15 * TAU, m = 1 + (r() * 3 | 0); for (let j = 0; j < m; j++) { const a = a0 + (j - (m - 1) / 2) * .055, R0 = pondR(a); let x = W / 2 + Math.cos(a) * R0, y = H / 2 + Math.sin(a) * R0; const n = shore(x, y), o = 54 + r() * 10; x -= n[1] * o; y -= n[2] * o; if (lantern(x, y, 100)) continue;
        const inw = Math.atan2(n[2], n[1]), s = 92 + r() * 28; add(20 + (r() * 6 | 0), x, y, s, inw + (r() - .5) * .7 + wrap(UP - inw) * .16, s * .085, .86 + r() * .22, y + 40); } }
    L.sort((a, b) => a.z - b.z); L.push({ c: 31, x: LX, y: LY + 118 / 1.7, s: 256 / 1.7, a: UP, sway: 0, tone: 1, fl: 1, ph: 0 });
    const SEG = 4, VN = 10, d = new Float32Array(L.length * SEG * 6 * VN); let o = 0;
    for (const q of L) { const ux = Math.cos(q.a), uy = Math.sin(q.a), s = q.s, cx = (q.c % 8) * 256, cy = (q.c >> 3) * 256;   // 根在格子底边上方 10 像素
      const put = (sx, h) => { const X = sx * s * .5 * q.fl, Y = h * s - s * 10 / 256; d.set([-uy * X + ux * Y, ux * X + uy * Y, q.x, q.y, (cx + 128 + sx * 127) / 2048, (cy + 255.5 - h * 255) / 1024, h, q.sway, q.tone, q.ph], o); o += VN; };
      for (let i = 0; i < SEG; i++) { const a = i / SEG, b = (i + 1) / SEG; put(-1, a); put(1, a); put(-1, b); put(1, a); put(1, b); put(-1, b); } }
    return { data: d, n: o / VN, vn: VN, count: L.length };
  }

  function stones() {
    const r = rng(33), L = []; const per = []; let len = 0, N = 900, px, py;
    for (let i = 0; i <= N; i++) { const a = i / N * TAU, d = pondR(a), x = W / 2 + Math.cos(a) * d, y = H / 2 + Math.sin(a) * d; if (i) len += Math.hypot(x - px, y - py); per.push([len, x, y, a]); px = x; py = y; }
    const at = s => { s = (s % len + len) % len; let i = 1; while (per[i][0] < s) i++; return per[i]; };
    const nrm = p => { const e = 2, gx = pondF(p[1] + e, p[2]) - pondF(p[1] - e, p[2]), gy = pondF(p[1], p[2] + e) - pondF(p[1], p[2] - e), l = Math.hypot(gx, gy); return [gx / l, gy / l]; };
    // 单排卵石骑在水边上，长轴多半朝外，彼此压住一点，偶尔留个缝
    let s = 6; while (s < len - 22) {
      const a = 25 + 21 * Math.pow(r(), 1.5), b = a * (.52 + r() * .42), radial = r() < .68, tilt = (r() - .5) * 1.0;
      const half = Math.hypot(Math.cos(tilt) * (radial ? b : a), Math.sin(tilt) * (radial ? a : b)) * .86, p = at(s + half), n = nrm(p), o = 7 + (r() - .5) * 18, ang = Math.atan2(n[1], n[0]) + (radial ? 0 : Math.PI / 2) + tilt;
      const x = p[1] + n[0] * o, y = p[2] + n[1] * o; if (r() < .30) { const k = .85 + r() * .2, t = (r() - .5) * 26; L.push([x + n[0] * 13 - n[1] * t, y + n[1] * 13 + n[0] * t, a * k, b * k, ang + (r() - .5) * .5, r(), r(), r(), n]); }
      L.push([x, y, a, b, ang, r(), r(), r(), n]); s += half * 2 * (.72 + r() * .16) + (r() < .10 ? 10 + r() * 16 : 0);
    }
    return L;
  }

  function build() {
    freeSized();
    const cw = canvas.clientWidth || innerWidth, ch = canvas.clientHeight || innerHeight, dpr = Math.min(devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (cw * ch)));
    pw = canvas.width = Math.max(2, Math.round(cw * dpr)); ph = canvas.height = Math.max(2, Math.round(ch * dpr));
    const k = Math.sqrt(1.6e6 / (cw * ch)); W = cw * k; H = ch * k;
    const lin = (m, e) => Math.max(8, Math.round(m * e)), cx = Math.min(1, 1280 / Math.max(pw, ph)), CW = lin(pw, cx), CH = lin(ph, cx), SW = lin(CW, .36), SH = lin(CH, .36), FW2 = lin(pw, .62), FH2 = lin(ph, .62);
    S = { tex: [], fbo: [], buf: [], CW, CH, SW, SH };
    const T = (w, h, f, m) => { const t = tex(w, h, f, m); S.tex.push(t); const b = fbo(t); S.fbo.push(b); return [t, b]; };
    [S.floor, S.floorF] = T(FW2, FH2, gl.RGBA8); [S.bank, S.bankF] = T(pw, ph, gl.RGBA8); [S.caus, S.causF] = T(CW, CH, hf ? gl.R16F : gl.R8, true); [S.sh, S.shF] = T(SW, SH, gl.RG8); [S.sh2, S.sh2F] = T(SW, SH, gl.RG8);
    const buf = (t, d) => { const b = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(t, b); gl.bufferData(t, d, gl.STATIC_DRAW); S.buf.push(b); return b; };
    // 池底
    const fb = prog(VS_FULL, FS_FLOORBAKE); gl.bindFramebuffer(gl.FRAMEBUFFER, S.floorF); gl.viewport(0, 0, FW2, FH2); gl.disable(gl.BLEND); use(fb); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.deleteProgram(fb.p); progs.pop();
    // 池岸：地面短草 → 石头 → 草丛的影子；草丛本身每帧画（只有一次静态绘制调用）
    const cp = prog(VS_FULL, FS_COPY), sp = prog(VS_STONE, FS_STONE); gl.bindFramebuffer(gl.FRAMEBUFFER, S.bankF); gl.viewport(0, 0, pw, ph); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const layer = cv => { const t = canvasTex(cv); const u = use(cp); bind(0, u.uT, t); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.deleteTexture(t); };
    layer(paintGround());
    const st = stones(), sd = new Float32Array(st.length * 2 * 6 * 11); let o = 0; for (const s of st) for (const shd of [1, 0]) for (const [qx, qy] of [[-1, -1], [1, -1], [-1, 1], [1, -1], [1, 1], [-1, 1]]) { sd.set([qx, qy, s[0] - shd * s[8][0] * 10 + shd * 3, s[1] - shd * s[8][1] * 10 + shd * 4, s[2], s[3], s[5], s[6], s[7], shd, s[4]], o); o += 11; }
    const sb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.bufferData(gl.ARRAY_BUFFER, sd, gl.STATIC_DRAW); const sva = vao(11, [2, 4, 4, 1], sb); use(sp); gl.bindVertexArray(sva); gl.drawArrays(gl.TRIANGLES, 0, sd.length / 11); gl.deleteVertexArray(sva); gl.deleteBuffer(sb);
    const gd = plantGrass(); S.grassVAO = vao(gd.vn, [2, 2, 2, 4], buf(gl.ARRAY_BUFFER, gd.data)); S.grassN = gd.n; S.tufts = gd.count;
    const gu = use(P.grass); gl.uniform1f(gu.uShadow, 1); bind(1, gu.uAtlas, grassTex); gl.bindVertexArray(S.grassVAO); gl.drawArrays(gl.TRIANGLES, 0, S.grassN - 24);
    gl.deleteProgram(cp.p); gl.deleteProgram(sp.p); progs.length -= 2;
    // 只画有岸的格子，省掉池心的填充
    const cells = [], GX = 28, GY = 18; for (let y = 0; y < GY; y++) for (let x = 0; x < GX; x++) { let hit = false; for (let a = 0; a <= 4 && !hit; a++) for (let b = 0; b <= 4; b++) if (pondF((x + a / 4) * W / GX, (y + b / 4) * H / GY) > .86) { hit = true; break; } if (hit) { const x0 = x * W / GX, x1 = (x + 1) * W / GX, y0 = y * H / GY, y1 = (y + 1) * H / GY; cells.push(x0, y0, x1, y0, x0, y1, x1, y0, x1, y1, x0, y1); } }
    S.bankVAO = vao(2, [2], buf(gl.ARRAY_BUFFER, new Float32Array(cells))); S.bankN = cells.length / 2;
  }

  // ---------- 每帧 ----------
  function update(dt) {
    time += dt;
    for (let i = ripples.length; i--;) if ((ripples[i].t += dt) > 5) ripples.splice(i, 1);
    ripBuf.fill(0); ripples.forEach((r, i) => ripBuf.set([r.x, r.y, r.t, r.s], i * 4));
    if (lure) { lure.t += dt; if (lure.t > lure.life || (lure.t > 3 && !food.some(p => Math.hypot(p.x - lure.x, p.y - lure.y) < 190 * FS))) { lure = null; nextFeed = time + 24 + R() * 22; } }
    else if (!nextFeed || time > nextFeed + 20) {                    // 自动投食：隔一阵撒一小把，鱼群聚拢
      const a = R() * TAU, d = pondR(a) * (.1 + R() * .4), x = W / 2 + Math.cos(a) * d, y = H / 2 + Math.sin(a) * d; if (food.length < 60) scatter(x, y, 12, 80 * FS); lure = { x, y, t: -.6, life: 15 }; }
    for (const f of fish) stepFish(f, dt);
    const flow = (x, y) => [Math.sin(y * .006 + time * .05) * 3.2 + Math.sin(x * .004 - time * .07) * 1.6, Math.cos(x * .005 + time * .06) * 2.6];
    const push = o => { for (const r of ripples) { const dx = o.x - r.x, dy = o.y - r.y, d = Math.hypot(dx, dy) + 1, q = Math.abs(d - r.t * 95); if (q < 30) { const k = r.s * Math.exp(-r.t) * 16 * dt * (1 - q / 30); o.x += dx / d * k; o.y += dy / d * k; } } const f = pondF(o.x, o.y); if (f > .9) { o.x += (W / 2 - o.x) * .02 * dt; o.y += (H / 2 - o.y) * .02 * dt; } };
    for (const p of petals) { const v = flow(p.x, p.y); p.x += v[0] * dt; p.y += v[1] * dt; p.a += p.va * dt; push(p); }
    for (let i = food.length; i--;) { const p = food[i]; p.age += dt; if (p.age > p.life) { food.splice(i, 1); continue; } const v = flow(p.x, p.y); p.x += v[0] * .5 * dt; p.y += v[1] * .5 * dt; push(p); }
    for (const p of pads) { p.x = p.x0 + Math.sin(time * .23 + p.ph) * 2.6; p.y = p.y0 + Math.cos(time * .19 + p.ph) * 2.2; }
    for (const g of glints) { g.t -= dt; if (g.t < 0) { const a = R() * TAU, d = Math.sqrt(R()) * .85 * pondR(a); g.x = W / 2 + Math.cos(a) * d; g.y = H / 2 + Math.sin(a) * d; g.d = g.t = 1.3 + R() * 2; g.s = 8 + R() * 13; } }
  }
  function draw() {
    nv = ni = 0; for (const f of order) meshFish(f);
    gl.bindBuffer(gl.ARRAY_BUFFER, fvb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, fv, 0, nv * FV); gl.bindVertexArray(fishVAO); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, fi, 0, ni);
    sn = 0; for (const p of food) { const pop = smooth(0, .25, p.age) * smooth(p.life, p.life - 3, p.age); if (pop > 0) little(4 + p.k, p.x, p.y, p.s * (1.5 - .5 * smooth(0, .4, p.age)), p.a + Math.sin(time * .5 + p.ph) * .3, pop, 0, .45); }
    pads.forEach(p => { const a = p.a + Math.sin(time * .17 + p.ph) * .05; big(p.s, p.x, p.y, p.r, a, 1, .20, .9); });
    pads.forEach(p => { if (p.fl) { const r = p.r * .50, k = 1 + .012 * Math.sin(time * .7 + p.ph), x = p.x + p.r * .06, y = p.y + 1; big(6, x + 4, y + 7, r * 1.18, 0, .62, 0, 0); big(3 + p.fl, x, y, r * k, p.fa + Math.sin(time * .15 + p.ph) * .05, 1, .10, 0); } });
    petals.forEach(p => little(p.k, p.x, p.y, p.s, p.a, 1, 0, .5)); glints.forEach(g => { if (g.d) little(8, g.x, g.y, g.s, 0, Math.pow(Math.sin(Math.PI * clamp(g.t / g.d, 0, 1)), 2) * .9, 1, 0); });
    gl.bindBuffer(gl.ARRAY_BUFFER, svb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, sv, 0, sn * 6 * SV);
    let u;
    // 焦散
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, S.causF); gl.viewport(0, 0, S.CW, S.CH); use(P.caus); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, S.caus); gl.generateMipmap(gl.TEXTURE_2D);
    // 投影：R 荷叶，G 鱼
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.shF); gl.viewport(0, 0, S.SW, S.SH); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.blendEquation(gl.MAX);
    u = use(P.fish); gl.uniform1f(u.uShadow, 1); gl.uniform1f(u.uBodies, NF); bind(0, u.uFish, fishTex, gl.TEXTURE_2D_ARRAY); bind(1, u.uCaus, S.caus); bind(2, u.uSh, atlas); gl.bindVertexArray(fishVAO); gl.drawElements(gl.TRIANGLES, ni, gl.UNSIGNED_SHORT, 0);
    u = use(P.spr); gl.uniform1f(u.uShadow, 1); bind(1, u.uAtlas, atlas); gl.bindVertexArray(sprVAO); gl.drawArrays(gl.TRIANGLES, 0, sn * 6); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.bindVertexArray(empty);
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.sh2F); u = use(P.blur); bind(1, u.uT, S.sh); gl.uniform2f(u.uD, 1.15 / S.SW, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.shF); bind(1, u.uT, S.sh2); gl.uniform2f(u.uD, 0, 1.15 / S.SH); gl.drawArrays(gl.TRIANGLES, 0, 3);
    // 上屏
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, pw, ph); u = use(P.floor); bind(1, u.uFloor, S.floor); bind(2, u.uCaus, S.caus); bind(3, u.uSh, S.sh); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    u = use(P.fish); gl.uniform1f(u.uShadow, 0); gl.uniform1f(u.uBodies, NF); bind(0, u.uFish, fishTex, gl.TEXTURE_2D_ARRAY); bind(2, u.uCaus, S.caus); bind(3, u.uSh, S.sh); gl.bindVertexArray(fishVAO); gl.drawElements(gl.TRIANGLES, ni, gl.UNSIGNED_SHORT, 0);
    u = use(P.spr); gl.uniform1f(u.uShadow, 0); bind(1, u.uAtlas, atlas); gl.bindVertexArray(sprVAO); gl.drawArrays(gl.TRIANGLES, 0, sn * 6);
    u = use(P.bank); bind(1, u.uT, S.bank); gl.bindVertexArray(S.bankVAO); gl.drawArrays(gl.TRIANGLES, 0, S.bankN);
    u = use(P.grass); gl.uniform1f(u.uShadow, 0); bind(1, u.uAtlas, grassTex); gl.bindVertexArray(S.grassVAO); gl.drawArrays(gl.TRIANGLES, 0, S.grassN); gl.bindVertexArray(null);
  }

  function tick(t) {
    raf = 0; if (dead || paused || document.hidden) return;
    if (last && t - last < 1000 / FPS - 5) { raf = requestAnimationFrame(tick); return; }   // 严格限帧
    const t0 = performance.now(), dt = last ? Math.min(DT_MAX, (t - last) / 1000) : 1 / FPS; last = t;
    update(dt); draw(); frames++; cpuMs += performance.now() - t0; schedule(t);
  }
  // 定时器等到快到下一帧再要 rAF：高刷屏上也只醒 30 次/秒
  function schedule(t) { if (dead || paused || document.hidden || raf || timer) return; const wait = t ? Math.max(0, 1000 / FPS - 9 - (performance.now() - t)) : 0; timer = setTimeout(() => { timer = 0; raf = requestAnimationFrame(tick); }, wait); }
  function halt() { clearTimeout(timer); cancelAnimationFrame(raf); timer = raf = 0; last = 0; }
  const onVis = () => document.hidden ? halt() : schedule();
  const onLost = e => { e.preventDefault(); halt(); };
  document.addEventListener('visibilitychange', onVis); canvas.addEventListener('webglcontextlost', onLost);

  build(); placeFish(); placeFloaters();
  for (let i = 0; i < 90; i++) update(1 / 30);                       // 先游几秒，开场姿态就是自然的
  draw(); schedule();

  return {
    pause(v) { paused = v; v ? halt() : schedule(); },
    resize() { if (dead) return; const ow = W, oh = H; build(); const sx = W / ow, sy = H / oh; for (const f of fish) { const nx = f.x * sx, ny = f.y * sy; for (let j = 0; j < J; j++) { f.px[j] += nx - f.x; f.py[j] += ny - f.y; } f.x = nx; f.y = ny; } for (const p of [...petals, ...food]) { p.x *= sx; p.y *= sy; } for (const p of pads) { p.x0 *= sx; p.y0 *= sy; } lure = null; update(0); draw(); },
    // 点击水面：涟漪 + 几粒鱼食，附近的鱼游过来
    tap(cx, cy) { const b = canvas.getBoundingClientRect(), x = (cx - b.left) / b.width * W, y = (cy - b.top) / b.height * H; if (pondF(x, y) > .93) return; addRipple(x, y, 1); if (food.length < 80) scatter(x, y, 6, 34 * FS); lure = { x, y, t: 0, life: 12 }; for (const f of fish) f.full = 0; },
    stats() { return { frames, cpuMsPerFrame: cpuMs / Math.max(1, frames), pixels: [pw, ph], tufts: S.tufts, fish: fish.map(f => [f.x | 0, f.y | 0, +pondF(f.x, f.y).toFixed(2)]) }; },
    destroy() { dead = true; halt(); document.removeEventListener('visibilitychange', onVis); canvas.removeEventListener('webglcontextlost', onLost); freeSized(); gl.deleteTexture(atlas); gl.deleteTexture(grassTex); gl.deleteTexture(fishTex); gl.deleteBuffer(fvb); gl.deleteBuffer(fib); gl.deleteBuffer(svb); for (const p of progs) gl.deleteProgram(p.p); gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.width = canvas.height = 1; },
  };
}

(window.SCENES = window.SCENES || {}).koi = create;
})();
