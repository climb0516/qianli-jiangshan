// 荷花锦鲤池：WebGL2 的 2D 场景，无第三方库、无外部素材，全部由代码绘制。
// 每帧：焦散光纹→ 投影（低分辨率 + 模糊）→ 池底 → 锦鲤 → 水面浮物 → 池岸。
// 池底、池岸、鱼身花纹、荷叶荷花只在开始和改窗口大小时画一次，存成纹理。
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
  vec2 h=uWorld*.5-vec2(36.,31.); float c=abs(cos(a))/h.x, s=abs(sin(a))/h.y;
  float r=pow(pow(c,2.7)+pow(s,2.7),-1./2.7);
  return r*(1.+.018*sin(a*3.+.8)+.014*sin(a*5.+2.1)+.008*sin(a*9.));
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
  float v=web(p+vec2(t*2.2,-t*1.1),88.,t*.85,1.9)*(.55+.45*m)+web(mat2(.8,.6,-.6,.8)*p+vec2(300.-t*1.8,90.),74.,-t*.8+4.,1.7)*(.45+.45*q)+web(mat2(.6,-.8,.8,.6)*p+vec2(70.,500.+t*1.6),112.,t*.7+9.,2.5)*.62;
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
  vec3 c=mix(vec3(.165,.500,.485),vec3(.320,.700,.640),smoothstep(.28,.72,n*.65+n2*.35));
  c*=.9+.2*n3;
  vec4 a=peb(p+40.,26.,.55); c*=1.-.13*a.w; c=mix(c,mix(vec3(.13,.36,.37),vec3(.33,.55,.49),a.y)*(.72+.5*a.x),a.z*.28);
  vec4 b=peb(p*1.0+n2*8.,13.,.5); c*=1.-.10*b.w; c=mix(c,mix(vec3(.12,.34,.35),vec3(.42,.62,.54),b.y)*(.74+.45*b.x),b.z*.25);
  // 沉在池底的大块卵石
  for(int i=0;i<11;i++){ vec2 h=hash2(vec2(float(i)*3.7,5.)); vec2 c0=uWorld*(.08+.84*h); float R=38.+62.*hash(vec2(float(i),8.)); float an=h.x*9.;
    vec2 d=p-c0; d=mat2(cos(an),-sin(an),sin(an),cos(an))*d; d.y*=1.28; float l=length(d)/(R*(1.+.12*(vnoise(normalize(d+.01)*1.4+float(i))-.5)));
    vec2 e=p-c0-vec2(7,10); e=mat2(cos(an),-sin(an),sin(an),cos(an))*e; e.y*=1.28; c*=1.-.18*(1.-smoothstep(.72,1.22,length(e)/R));
    float k=1.-smoothstep(.93,1.,l); vec3 sc=mix(vec3(.17,.33,.34),vec3(.27,.42,.40),hash(vec2(float(i),2.)))*(.8+.4*fbm(p*.05+float(i))); 
    sc*=1.+.34*dot((p-c0)/R,normalize(vec2(-.6,-.8)))-.16*l*l; c=mix(c,sc,k*.45); }
  float f=pondF(p); c*=mix(1.,.45,smoothstep(.87,1.0,f)); c*=1.06-.16*length((p-uWorld*.5)/uWorld);
  o=vec4(c,1.); }`;

const FS_FLOOR = HEAD + SURF + `in vec2 vP; out vec4 o; uniform sampler2D uFloor,uCaus,uSh; uniform float uGain;
void main(){ vec3 r=ripple(vP); vec2 q=vP+swell(vP)*1.5+r.xy*9.; vec2 u=q/uWorld; u.y=1.-u.y;
  vec3 c=texture(uFloor,u).rgb; float k=texture(uCaus,u).r/uGain, g=textureLod(uCaus,u,2.6).r/uGain, g2=textureLod(uCaus,u,5.).r/uGain; vec2 s=texture(uSh,u).rg;
  float sh=1.-(1.-s.r*.62)*(1.-s.g*.60), line=smoothstep(.18,1.45,k), halo=smoothstep(.10,.92,g);
  c*=.78+.40*smoothstep(.2,.7,g2)+.24*halo;
  c+=vec3(.20,.265,.24)*halo*(1.-sh*.8);
  c+=vec3(.26,.28,.255)*line*(1.-sh*.85);
  c*=1.-sh*.78;
  c+=vec3(.55,.75,.72)*max(dot(r.xy,vec2(-.6,-.8)),0.)*.42; c-=vec3(.10,.10,.08)*max(dot(r.xy,vec2(.6,.8)),0.);
  vec2 sw=swell(vP*1.0+40.); c+=vec3(.05,.075,.075)*smoothstep(1.2,4.,sw.x+sw.y);
  o=vec4(c,1); }`;

// 鱼：贴图数组前 N 层是鱼身，后两层是胸鳍和尾鳍
const VS_FISH = HEAD + SURF + `
layout(location=0) in vec2 aP; layout(location=1) in vec2 aUV; layout(location=2) in vec2 aT; layout(location=3) in vec2 aLD; layout(location=4) in vec4 aC;
uniform float uShadow; out vec3 vUV; out vec2 vT; out vec2 vW; out float vD; out vec4 vC;
void main(){ vec2 p=aP; if(uShadow>.5) p+=vec2(17.,25.)*(1.35-aLD.y*.7); else p-=swell(p)*.55*(.4+aLD.y)+ripple(p).xy*4.; vW=p; vUV=vec3(aUV,aLD.x); vT=aT; vD=aLD.y; vC=aC;
  gl_Position=vec4(p.x/uWorld.x*2.-1.,1.-p.y/uWorld.y*2.,0,1); }`;
const PROFILE = `
float prof(float u){ // 俯视半宽轮廓（相对最大半宽），头圆、胸部最宽、尾柄收细
  float head=pow(clamp(u/.17,0.,1.),.50)*.80; float a=mix(head,1.,smoothstep(.06,.33,u)); if(u<.17) a=max(head*(1.+.0*u),a*step(.17,u)); 
  a=mix(pow(clamp(u/.21,0.,1.),.46)*.86,1.,smoothstep(.10,.36,u)); return a*mix(1.,.235,smoothstep(.40,.97,u)); }
`;
const FS_FISH = HEAD + PROFILE + `in vec3 vUV; in vec2 vT; in vec2 vW; in float vD; in vec4 vC; out vec4 o;
uniform sampler2DArray uFish; uniform sampler2D uCaus,uSh; uniform float uShadow,uBodies,uGain;
void main(){ vec4 t=texture(uFish,vUV); bool body=vUV.z<uBodies-.5;
  if(uShadow>.5){ o=vec4(0.,body?t.a:t.a*.42*vC.a,0.,1.); return; }
  vec2 u=vW/uWorld; u.y=1.-u.y; float k=texture(uCaus,u).r/uGain, g=textureLod(uCaus,u,2.6).r/uGain, pad=texture(uSh,u).r;
  float line=smoothstep(.35,1.4,k), halo=smoothstep(.22,1.05,g); vec3 c; float a;
  if(body){ a=t.a; c=t.rgb/max(t.a,.001); float y=(vUV.y*2.-1.)*1.12/max(prof(vUV.x),.05); y=clamp(y,-1.,1.); vec2 N=vec2(-vT.y,vT.x)*y; float z=sqrt(max(1.-y*y*.94,0.));
    N-=vT*(.55*(1.-smoothstep(0.,.13,vUV.x))); vec3 n=normalize(vec3(N,z+.18)); vec3 L=normalize(vec3(-.5,-.62,.85)); float d=max(dot(n,L),0.);
    float rim=smoothstep(.62,1.,abs(y)); c*=.50+.66*d; c*=1.-.26*rim; float sp=pow(max(dot(n,normalize(L+vec3(0,0,1))),0.),26.); c+=vec3(.95,1.,.98)*sp*.20;
    c+=vC.rgb*.02; }
  else { a=t.a*vC.a; c=vC.rgb*(t.rgb/max(t.a,.001)); }
  c=mix(c,c*vec3(.60,.93,.92)+vec3(.0,.035,.04),mix(.62,.20,vD));      // 水的颜色：越深越青
  c*=.90+.20*halo; c+=vec3(.20,.28,.265)*line*(body?.75:.5)+vec3(.03,.06,.055)*halo; c*=1.-pad*.50;
  a*=mix(.90,.985,vD); o=vec4(c*a,a); }`;

const FS_FISHBAKE = HEAD + NOISE + PROFILE + `in vec2 vP; out vec4 o;
uniform int uKind; uniform vec3 uBase,uC1,uC2; uniform vec4 uPat; uniform vec4 uPat2; // uPat: 种子, 红斑阈值, 黑斑阈值, 鳞片对比；uPat2: 头斑, 斑块尺度, 背部网纹, 金属感
float blob(vec2 p){ return fbm(p)*.72+vnoise(p*.55+7.)*.42; }
void main(){ vec2 uv=vP/uWorld; float u=uv.x, v=uv.y*2.-1.;
  if(uKind==1){ // 胸鳍：扇形，鳍条从根部放射
    vec2 d=vec2(u+.02,v*.5); float r=length(d), a=atan(d.y,d.x); float lim=.97-.55*a*a-.20*a; float w=.62; float e=(1.-smoothstep(lim-.05,lim,r+.018*sin(a*46.)))*(1.-smoothstep(w-.08,w,abs(a)));
    float ray=.5+.5*sin(a*74.+sin(r*7.)*.5); float al=e*(.40+.40*ray)*mix(1.,.62,smoothstep(.2,1.,r)); al=max(al,e*(1.-smoothstep(.0,.05,abs(a+w-.07)))*.75); vec3 c=vec3(.80+.22*ray); o=vec4(c*al,al); return; }
  if(uKind==2){ // 尾鳍：分叉、半透明、鳍条
    float w=mix(.13,.98,pow(u,.72)); float s=v/w; float lim=.60+.38*pow(abs(s),1.25)-.10*pow(abs(s),6.); lim+=.012*sin(s*40.);
    float e=(1.-smoothstep(.90,1.,abs(s)))*(1.-smoothstep(lim-.07,lim,u)); float ray=.5+.5*sin(s*44.+sin(u*5.+s*3.)*.6); float fine=.5+.5*sin(s*96.);
    float al=e*mix(.92,.40+.30*ray+.06*fine,smoothstep(.0,.34,u))*mix(1.,.70,smoothstep(.4,1.,u)); al=max(al,e*smoothstep(.80,.93,abs(s))*.66); vec3 c=vec3(.80+.24*ray); o=vec4(c*al,al); return; }
  float hw=prof(u), y=v*1.12, q=y/max(hw,.04); float aa=.035/max(hw,.12);
  float al=(1.-smoothstep(1.-aa,1.,abs(q)))*smoothstep(0.,.006,u)*(1.-smoothstep(.985,1.,u));
  vec2 p=vec2(u*5.2,y*.62)*uPat2.y+uPat.x*7.3; vec2 wp=p+vec2(vnoise(p*3.+3.),vnoise(p*3.+8.))*.28;
  vec3 c=uBase*(.93+.10*fbm(vec2(u*22.,y*4.)+uPat.x));
  float headless=smoothstep(.17,.23,u), nt=1.-smoothstep(.90,.97,u), top=1.-smoothstep(.62,1.02,abs(q)+.16*(vnoise(vec2(u*16.,q*2.))-.5));
  float edge=.018; float red=smoothstep(uPat.y-edge,uPat.y+edge,blob(wp))*nt*top;
  float hs=1.-smoothstep(.90,1.06,length((vec2(u,y*.235)-vec2(.115,0.))/vec2(.070,.092))+.10*vnoise(uv*30.)); red=max(red*mix(1.,smoothstep(.05,.085,u),1.),hs*uPat2.x);
  c=mix(c,uC1*(.90+.18*fbm(uv*vec2(24.,8.))),red);
  float blk=smoothstep(uPat.z-edge,uPat.z+edge,blob(wp*1.35+31.))*nt; c=mix(c,uC2*(.8+.4*fbm(uv*30.)),blk*.94);
  // 鳞片：交错排列的圆弧
  vec2 sg=vec2(u*40.,y*6.2); vec2 s1=fract(sg)-.5, s2=fract(sg+.5)-.5; float d1=length(s1), d2=length(s2), sd=min(d1,d2); float arc=smoothstep(.36,.50,sd); float inner=1.-smoothstep(0.,.42,sd);
  float sm=headless*(1.-smoothstep(.86,.97,u)); c*=1.-uPat.w*sm*arc*.30; c+=uPat.w*sm*inner*.035*(1.+uPat2.w*1.5);
  c=mix(c,c*vec3(.38,.50,.62),uPat2.z*sm*(arc*.8+.25)*(1.-smoothstep(.45,.85,abs(q))));
  // 背脊和背鳍
  float df=smoothstep(.33,.40,u)*(1.-smoothstep(.66,.74,u)); float th=.10*df*(1.-.5*smoothstep(.4,.74,u)); 
  c*=1.-.13*(1.-smoothstep(th,th+.16,abs(y+.03)))*df; c=mix(c,mix(c,vec3(1.),.42)*(.95+.05*sin(u*150.)),(1.-smoothstep(th*.15,th*.9+.004,abs(y)))*df*.45);
  c*=1.+.07*(1.-smoothstep(0.,.14,abs(y)))*(1.-df);
  // 头部：鳃盖、鼻孔、嘴、眼睛
  float gill=abs(length((vec2(u,y*.235)-vec2(.085,0.))/vec2(.125,.150))-1.); c*=1.-.30*(1.-smoothstep(.0,.055,gill))*step(.10,u)*smoothstep(.25,.6,abs(q));
  c*=1.-.10*(1.-smoothstep(.0,.05,abs(u-.035-.10*y*y)))*(1.-smoothstep(.3,.6,abs(q)));
  vec2 nz=vec2(u-.046,(abs(y)-.23)*.235); c*=1.-.55*(1.-smoothstep(.003,.0075,length(nz)));
  vec2 ey=vec2(u-.088,(abs(y)-prof(.088)*.80)*.235); float el=length(ey*vec2(1.,1.25)); c=mix(c,c*.55+vec3(.10,.08,.03),1.-smoothstep(.0145,.019,el)); c=mix(c,vec3(.015,.018,.022),1.-smoothstep(.0105,.0135,el));
  c=mix(c,vec3(1.),1.-smoothstep(.002,.0045,length(ey-vec2(-.003,-.003*sign(y)-.001))));
  o=vec4(c*al,al); }`;

const VS_SPR = HEAD + SURF + `layout(location=0) in vec2 aP; layout(location=1) in vec2 aUV; layout(location=2) in vec2 aO; layout(location=3) in vec4 aM; uniform float uShadow; out vec2 vUV,vO; out vec4 vM;
void main(){ vec2 p=aP; if(uShadow>.5) p+=vec2(9.,14.)*aM.w; vUV=aUV; vO=aO; vM=aM; gl_Position=vec4(p.x/uWorld.x*2.-1.,1.-p.y/uWorld.y*2.,0,1); }`;
const FS_SPR = HEAD + `in vec2 vUV,vO; in vec4 vM; out vec4 o; uniform sampler2D uAtlas; uniform float uShadow; // vM: 不透明度, 叠加发光, 受光, 投影
void main(){ vec4 t=texture(uAtlas,vUV); if(uShadow>.5){ o=vec4(t.a*vM.x*step(.01,vM.w),0,0,1); return; }
  t.rgb*=1.+vM.z*dot(vO,vec2(-.6,-.8)); t*=vM.x; o=vec4(t.rgb,t.a*(1.-vM.y)); }`;

const FS_STONE = HEAD + NOISE + `in vec2 vL; flat in vec4 vS; flat in vec2 vR; flat in float vA; out vec4 o; // vS: 种子, 色调, 青苔, 是否阴影
float rad(vec2 q){ float a=atan(q.y,q.x); vec2 c=vec2(cos(a),sin(a)); return length(q)/(1.+.20*(vnoise(c*1.1+vS.x*13.)-.5)+.07*(vnoise(c*2.6+vS.x*31.)-.5)); }
float H(vec2 q){ float r=rad(q)/.86; float d=pow(max(1.-pow(r,2.5),0.),.55); return d*.62+.050*fbm(q*3.2+vS.x*9.)+.022*fbm(q*11.+vS.x*5.)*d; }
void main(){ float r=rad(vL)/.86; if(vS.w>.5){ float a=(1.-smoothstep(.62,1.16,r))*.62; o=vec4(vec3(.01,.05,.045)*a,a); return; }
  float al=1.-smoothstep(1.-2.2/min(vR.x,vR.y),1.,r); if(al<=0.) discard;
  float e=.018,h=H(vL); vec2 g=vec2(H(vL+vec2(e,0))-h,H(vL+vec2(0,e))-h)/e; g/=vec2(1.,vR.y/vR.x); mat2 m=mat2(cos(vA),sin(vA),-sin(vA),cos(vA)); g=m*g; vec3 n=normalize(vec3(-g,1.05)); vec3 L=normalize(vec3(-.52,-.66,.78)); float d=max(dot(n,L),0.);
  vec2 w=vL*vR; vec3 c=mix(vec3(.43,.40,.35),vec3(.64,.575,.475),vS.y); c=mix(c,vec3(.375,.40,.40),step(.62,fract(vS.x*7.7))*.8);
  c*=.80+.42*fbm(w*.055+vS.x*50.); c*=.90+.22*vnoise(w*.55+vS.x*9.); c=mix(c,c*.66,smoothstep(.60,.66,vnoise(w*.9+vS.x*3.))*.35); float vein=1.-smoothstep(.0,.05,abs(fbm(vL*1.7+vS.x*21.)-.5)); c=mix(c,c*1.22,vein*.35);
  float ms=smoothstep(.50,.66,fbm(vL*1.9+vS.x*17.)+vS.z*.32-.16*r)*smoothstep(.1,.5,vS.z); c=mix(c,mix(vec3(.20,.31,.10),vec3(.42,.52,.20),fbm(w*.35))*(.75+.5*vnoise(w*1.3)),ms*.80);
  c*=.26+.98*d; c+=vec3(.10,.12,.11)*pow(max(n.z*.5+dot(n.xy,L.xy),0.),10.); c*=1.-.45*smoothstep(.72,1.,r)*(1.-.5*d); o=vec4(c*al,al); }`;
const VS_STONE = HEAD + `layout(location=0) in vec2 aL; layout(location=1) in vec4 aG; layout(location=2) in vec4 aS; layout(location=3) in float aA; out vec2 vL; flat out vec4 vS; flat out vec2 vR; flat out float vA;
void main(){ vL=aL*1.25; vS=aS; vR=aG.zw; vA=aA; vec2 q=vL*aG.zw; float c=cos(aA),s=sin(aA); vec2 p=aG.xy+vec2(c*q.x-s*q.y,s*q.x+c*q.y); gl_Position=vec4(p.x/uWorld.x*2.-1.,1.-p.y/uWorld.y*2.,0,1); }`;
const FS_COPY = HEAD + `in vec2 vP; out vec4 o; uniform sampler2D uT; void main(){ o=texture(uT,vP/uWorld); }`;
const VS_BANK = HEAD + `layout(location=0) in vec2 aP; out vec2 vP; void main(){ vP=aP; gl_Position=vec4(aP.x/uWorld.x*2.-1.,1.-aP.y/uWorld.y*2.,0,1); }`;
const FS_BANK = HEAD + POND + `in vec2 vP; out vec4 o; uniform sampler2D uT; // 石头外侧的草随风轻摆
void main(){ float f=pondF(vP); float m=smoothstep(1.10,1.22,f); vec2 p=vP+vec2(sin(uTime*.9+vP.x*.012+vP.y*.02)+.5*sin(uTime*1.7+vP.x*.04),.4*cos(uTime*.8+vP.x*.02))*1.7*m; vec2 u=p/uWorld; u.y=1.-u.y; o=texture(uT,u); }`;

// ---------- Canvas 2D 一次性绘制：荷叶、荷花、花瓣、鱼食、闪光、草 ----------
function paintAtlas() {
  const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024;
  const g = cv.getContext('2d'), R = rng(77);
  const cell = (i, f) => { g.save(); g.translate((i % 4) * 512 + 256, (i >> 2) * 512 + 256); f(); g.restore(); };
  const pad = (hueA, hueB, gap, seed) => {
    const r = rng(seed), N = 160, rad = 236, edge = [];
    const a0 = gap, a1 = TAU - gap;                 // 缺口朝右
    for (let i = 0; i <= N; i++) { const a = a0 + (a1 - a0) * i / N; const k = 1 + .012 * Math.sin(a * 5 + seed) + .010 * Math.sin(a * 11 + seed * 2) - .05 * Math.exp(-Math.pow(Math.min(a - a0, a1 - a) / .07, 2)); edge.push([Math.cos(a) * rad * k, Math.sin(a) * rad * k]); }
    const path = new Path2D(); path.moveTo(10, 0); path.quadraticCurveTo(rad * .5, Math.sin(a0) * rad * .36, ...edge[0]); edge.forEach(p => path.lineTo(...p)); path.quadraticCurveTo(rad * .5, -Math.sin(a0) * rad * .36, 10, 0); path.closePath();
    let gr = g.createRadialGradient(0, 0, 8, 0, 0, rad); gr.addColorStop(0, hueB); gr.addColorStop(.30, hueA[0]); gr.addColorStop(.82, hueA[1]); gr.addColorStop(1, hueA[2]);
    g.fillStyle = gr; g.fill(path); g.save(); g.clip(path);
    for (let i = 0; i < 90; i++) { const a = r() * TAU, d = Math.sqrt(r()) * rad, s = 20 + r() * 55; const b = g.createRadialGradient(Math.cos(a) * d, Math.sin(a) * d, 0, Math.cos(a) * d, Math.sin(a) * d, s); const l = r() > .5; b.addColorStop(0, l ? 'rgba(170,215,95,.10)' : 'rgba(8,60,35,.13)'); b.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = b; g.fillRect(-256, -256, 512, 512); }
    // 叶脉之间的微微隆起 + 叶脉
    const veins = 17; for (let i = 0; i < veins; i++) { const a = a0 + (a1 - a0) * (i + .5) / veins + (r() - .5) * .05, da = (a1 - a0) / veins * .5;
      g.fillStyle = 'rgba(10,60,30,.13)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a + .01) * rad * 1.1, Math.sin(a + .01) * rad * 1.1); g.lineTo(Math.cos(a + da) * rad * 1.1, Math.sin(a + da) * rad * 1.1); g.fill();
      const vein = (x0, y0, ang, len, w, al) => { const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len, nx = -Math.sin(ang), ny = Math.cos(ang); g.fillStyle = `rgba(190,226,140,${al})`; g.beginPath(); g.moveTo(x0 + nx * w, y0 + ny * w); g.lineTo(x1, y1); g.lineTo(x0 - nx * w, y0 - ny * w); g.fill(); };
      vein(0, 0, a, rad * .94, 2.6, .50); const sx = Math.cos(a) * rad * .56, sy = Math.sin(a) * rad * .56; vein(sx, sy, a + .26, rad * .40, 1.4, .34); vein(sx, sy, a - .26, rad * .40, 1.4, .34); }
    g.lineWidth = 9; g.strokeStyle = 'rgba(8,52,30,.40)'; g.stroke(path); g.lineWidth = 3; g.strokeStyle = 'rgba(176,206,110,.55)'; g.stroke(path);
    gr = g.createRadialGradient(0, 0, 0, 0, 0, 34); gr.addColorStop(0, 'rgba(214,232,160,.75)'); gr.addColorStop(1, 'rgba(180,220,130,0)'); g.fillStyle = gr; g.fillRect(-40, -40, 80, 80);
    g.restore();
    // 水珠
    for (let i = 0; i < 5; i++) { const a = a0 + .3 + r() * (a1 - a0 - .6), d = (.3 + r() * .5) * rad, s = 5 + r() * 8, x = Math.cos(a) * d, y = Math.sin(a) * d; g.fillStyle = 'rgba(5,45,25,.35)'; g.beginPath(); g.arc(x + s * .25, y + s * .35, s, 0, TAU); g.fill();
      const b = g.createRadialGradient(x + s * .3, y + s * .3, 0, x, y, s); b.addColorStop(0, 'rgba(215,245,205,.85)'); b.addColorStop(1, 'rgba(110,175,110,.65)'); g.fillStyle = b; g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(x - s * .35, y - s * .35, s * .24, 0, TAU); g.fill(); }
  };
  cell(0, () => pad(['#4f9f49', '#2f8240', '#256b38'], '#8cc46a', .30, 3));
  cell(1, () => pad(['#3f9048', '#24733f', '#1c5c36'], '#79b560', .24, 8));
  cell(2, () => pad(['#6aae4c', '#439344', '#33793a'], '#a5d076', .34, 13));
  cell(3, () => pad(['#468f44', '#2c7741', '#5b7a35'], '#86bd63', .27, 21));
  const flower = (tip, mid, base, seed) => {
    const r = rng(seed);
    const petal = (len, w, a, shade) => { g.save(); g.rotate(a); 
      const path = new Path2D(); path.moveTo(0, 0); path.bezierCurveTo(len * .22, -w * .75, len * .66, -w * 1.12, len, 0); path.bezierCurveTo(len * .66, w * 1.12, len * .22, w * .75, 0, 0);
      g.save(); g.shadowColor = 'rgba(90,10,50,.42)'; g.shadowBlur = 12; g.shadowOffsetX = 4; g.shadowOffsetY = 6; const gr = g.createLinearGradient(0, 0, len, 0); gr.addColorStop(0, base); gr.addColorStop(.52, mid); gr.addColorStop(1, tip); g.fillStyle = gr; g.fill(path); g.restore();
      g.save(); g.clip(path); g.fillStyle = `rgba(120,10,60,${shade})`; g.fillRect(0, -w * 1.2, len, w * 2.4);
      const c = g.createLinearGradient(0, -w, 0, w); c.addColorStop(0, 'rgba(255,255,255,.30)'); c.addColorStop(.45, 'rgba(255,255,255,0)'); c.addColorStop(1, 'rgba(130,10,70,.20)'); g.fillStyle = c; g.fillRect(0, -w * 1.2, len, w * 2.4);
      g.lineWidth = 1.1; for (let k = -4; k <= 4; k++) { g.strokeStyle = 'rgba(190,40,105,.20)'; g.beginPath(); g.moveTo(len * .1, k * 1.2); g.quadraticCurveTo(len * .55, k * w * .26, len * .97, k * .8); g.stroke(); }
      g.restore(); g.lineWidth = 1.4; g.strokeStyle = 'rgba(255,240,246,.55)'; g.stroke(path); g.restore(); };
    [[218, 52, 10, .10], [192, 50, 10, .05], [152, 43, 8, .02], [106, 32, 7, 0]].forEach(([len, w, n, sh], k) => { for (let i = 0; i < n; i++) petal(len * (.94 + r() * .1), w * (.93 + r() * .14), (i + k * .5) / n * TAU + (r() - .5) * .10, sh + r() * .05); });
    for (let i = 0; i < 60; i++) { const a = i / 60 * TAU + r() * .1, d = 36 + r() * 20; g.strokeStyle = '#f0b429'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(Math.cos(a) * 18, Math.sin(a) * 18); g.lineTo(Math.cos(a) * d, Math.sin(a) * d); g.stroke(); g.fillStyle = '#ffe07a'; g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, 3.6, 0, TAU); g.fill(); }
    const c = g.createRadialGradient(-7, -8, 2, 0, 0, 29); c.addColorStop(0, '#f7ec94'); c.addColorStop(1, '#bfae35'); g.fillStyle = c; g.beginPath(); g.arc(0, 0, 27, 0, TAU); g.fill(); g.fillStyle = 'rgba(110,95,20,.75)'; [[0, 0], ...Array.from({ length: 7 }, (_, i) => [Math.cos(i / 7 * TAU) * 16, Math.sin(i / 7 * TAU) * 16])].forEach(p => { g.beginPath(); g.arc(p[0], p[1], 3, 0, TAU); g.fill(); });
  };
  cell(4, () => flower('#ee4f8e', '#f78fb8', '#fde3ea', 5));
  cell(5, () => flower('#f5a3c4', '#fbd3e1', '#fffaf4', 6));
  // 6：柔和暗斑（荷花压在荷叶上的影子）
  cell(6, () => { const c = g.createRadialGradient(0, 0, 60, 0, 0, 240); c.addColorStop(0, 'rgba(4,34,22,.75)'); c.addColorStop(1, 'rgba(4,34,22,0)'); g.fillStyle = c; g.fillRect(-250, -250, 500, 500); });
  // 7：小物件 4×4
  const small = (i, f) => { g.save(); g.translate(1536 + (i % 4) * 128 + 64, 512 + (i >> 2) * 128 + 64); f(); g.restore(); };
  [['#fbd9e4', '#f29dbd'], ['#f9c3d5', '#ea7ba5'], ['#fff0f3', '#f6bfd2'], ['#fbe7b4', '#eec06c']].forEach((c, i) => small(i, () => { const p = new Path2D(); p.moveTo(-54, 0); p.bezierCurveTo(-30, -34, 26, -36, 54, -4); p.bezierCurveTo(34, 30, -24, 32, -54, 0); const gr = g.createLinearGradient(-54, 0, 54, 0); gr.addColorStop(0, c[1]); gr.addColorStop(1, c[0]); g.fillStyle = gr; g.fill(p); g.save(); g.clip(p); const s = g.createLinearGradient(0, -34, 0, 34); s.addColorStop(0, 'rgba(255,255,255,.55)'); s.addColorStop(.5, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(150,30,80,.25)'); g.fillStyle = s; g.fillRect(-60, -40, 120, 80); g.strokeStyle = 'rgba(200,70,120,.22)'; g.lineWidth = 2; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(-50, 0); g.quadraticCurveTo(0, k * 13, 46, k * 4 - 3); g.stroke(); } g.restore(); }));
  ['#d9743a', '#e0a54a', '#c95f35', '#8cb65a'].forEach((c, i) => small(4 + i, () => { g.fillStyle = c; g.beginPath(); g.ellipse(0, 0, 50, 41, .3, 0, TAU); g.fill(); const s = g.createRadialGradient(-18, -20, 2, 0, 0, 54); s.addColorStop(0, 'rgba(255,245,215,.80)'); s.addColorStop(.4, 'rgba(255,240,200,.06)'); s.addColorStop(1, 'rgba(60,20,0,.42)'); g.fillStyle = s; g.beginPath(); g.ellipse(0, 0, 50, 41, .3, 0, TAU); g.fill(); }));
  small(8, () => { const c = g.createRadialGradient(0, 0, 0, 0, 0, 22); c.addColorStop(0, 'rgba(255,255,255,1)'); c.addColorStop(.25, 'rgba(235,255,252,.5)'); c.addColorStop(1, 'rgba(220,255,250,0)'); g.fillStyle = c; g.fillRect(-30, -30, 60, 60); for (const [a, b] of [[60, 2], [2, 60]]) { const q = g.createRadialGradient(0, 0, 0, 0, 0, 60); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(1, 'rgba(230,255,252,0)'); g.fillStyle = q; g.beginPath(); g.ellipse(0, 0, a, b, 0, 0, TAU); g.fill(); } });
  return cv;
}

function blade(g, x, y, ang, len, w, bend, col) { const mx = x + Math.cos(ang) * len * .55, my = y + Math.sin(ang) * len * .55, ex = x + Math.cos(ang + bend) * len, ey = y + Math.sin(ang + bend) * len, nx = -Math.sin(ang) * w, ny = Math.cos(ang) * w; g.fillStyle = col; g.beginPath(); g.moveTo(x + nx, y + ny); g.quadraticCurveTo(mx + nx * .8, my + ny * .8, ex, ey); g.quadraticCurveTo(mx - nx * .8, my - ny * .8, x - nx, y - ny); g.fill(); }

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

  const P = { caus: prog(VS_FULL, FS_CAUS), blur: prog(VS_FULL, FS_BLUR), floor: prog(VS_FULL, FS_FLOOR), fish: prog(VS_FISH, FS_FISH), spr: prog(VS_SPR, FS_SPR), bank: prog(VS_BANK, FS_BANK) };
  const empty = gl.createVertexArray();
  const ripBuf = new Float32Array(40), ripples = [];

  // ---------- 池塘形状 ----------
  const pondR = a => { const c = Math.abs(Math.cos(a)) / (W / 2 - 36), s = Math.abs(Math.sin(a)) / (H / 2 - 31); return Math.pow(Math.pow(c, 2.7) + Math.pow(s, 2.7), -1 / 2.7) * (1 + .018 * Math.sin(a * 3 + .8) + .014 * Math.sin(a * 5 + 2.1) + .008 * Math.sin(a * 9)); };
  const pondF = (x, y) => { const dx = x - W / 2, dy = y - H / 2; return Math.hypot(dx, dy) / pondR(Math.atan2(dy, dx)); };

  // ---------- 锦鲤 ----------
  const V = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  // base 底色, c1 斑, c2 墨, pat [种子, 红阈值, 墨阈值, 鳞片], pat2 [头斑, 斑块尺度, 网纹, 金属], fin 鳍色
  const KINDS = [
    { base: '#f6f1e6', c1: '#d9401f', c2: '#111111', pat: [1.3, .60, 9, .55], pat2: [1, 1, 0, 0], fin: '#fbf6ee', L: 252 },       // 红白
    { base: '#f5efe2', c1: '#e04a22', c2: '#17181b', pat: [4.1, .64, .79, .5], pat2: [1, 1, 0, 0], fin: '#fbf4ea', L: 236 },      // 大正三色
    { base: '#f0b040', c1: '#e88a1c', c2: '#111111', pat: [2.2, .72, 9, .85], pat2: [0, 1, 0, 1], fin: '#ffd98a', L: 228 },       // 山吹黄金
    { base: '#f7f3ea', c1: '#d63a20', c2: '#111111', pat: [7.7, .57, 9, .55], pat2: [0, .9, 0, 0], fin: '#fbf6ee', L: 214 },      // 红白
    { base: '#f2efe8', c1: '#d32f1e', c2: '#111111', pat: [5.0, 9, 9, .6], pat2: [1, 1, 0, .4], fin: '#ffffff', L: 208 },         // 丹顶
    { base: '#ece9dd', c1: '#dd4a20', c2: '#16171a', pat: [9.4, .60, .66, .45], pat2: [1, 1, 0, 0], fin: '#efe6d8', L: 246 },     // 昭和三色
    { base: '#ea6a24', c1: '#d24314', c2: '#111111', pat: [3.6, .66, 9, .75], pat2: [0, 1, 0, .3], fin: '#ffb079', L: 196 },      // 绯鲤
    { base: '#eae6da', c1: '#e2b04c', c2: '#111111', pat: [6.6, .74, 9, .7], pat2: [1, 1, 0, .8], fin: '#f8f4e8', L: 222 },       // 白金（金头）
    { base: '#c5d2d6', c1: '#dc6a30', c2: '#111111', pat: [8.2, .78, 9, .8], pat2: [0, 1, 1, 0], fin: '#f3d3b8', L: 204 },        // 浅黄
    { base: '#f7f2e8', c1: '#e2502a', c2: '#111111', pat: [12.9, .62, 9, .5], pat2: [1, 1.1, 0, 0], fin: '#fdf7ef', L: 176 },     // 红白（小）
  ];
  const NF = KINDS.length, J = 24, SPAN = 1.30;                    // 关节数；链条覆盖鱼身 0..1 和尾鳍 1..1.30
  const FW = 512, FH = 192;
  let fishTex;
  function bakeFish() {
    const bp = prog(VS_FULL, FS_FISHBAKE); fishTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D_ARRAY, fishTex); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, FW, FH, NF + 2); par(gl.TEXTURE_2D_ARRAY, true);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, FW, FH); gl.disable(gl.BLEND); gl.bindVertexArray(empty);
    // 全屏三角形 y 朝下，纹理 v 朝上：鱼左右对称，翻转无影响
    const u = use(bp, 1, 1);
    for (let i = 0; i < NF + 2; i++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, fishTex, 0, i); const k = KINDS[Math.min(i, NF - 1)]; gl.uniform1i(u.uKind, i < NF ? 0 : i - NF + 1); gl.uniform3fv(u.uBase, V(k.base)); gl.uniform3fv(u.uC1, V(k.c1)); gl.uniform3fv(u.uC2, V(k.c2)); gl.uniform4fv(u.uPat, k.pat); gl.uniform4fv(u.uPat2, k.pat2); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D_ARRAY, fishTex); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.deleteFramebuffer(f); gl.deleteProgram(bp.p); progs.pop();
  }

  const R = rng(2024);
  const fish = KINDS.map((k, i) => ({ i, L: k.L, fin: V(k.fin), x: 0, y: 0, h: 0, v: 40, w: 0, depth: (i * .618 + .3) % 1, ph: R() * TAU, amp: .6, cruise: 34 + R() * 16, n1: R() * 100, n2: R() * 100, burst: 0, nextBurst: 3 + R() * 9, hungry: 0, full: 0, pf: R() * TAU, spread: .5, px: new Float32Array(J), py: new Float32Array(J), rx: new Float32Array(J), ry: new Float32Array(J) }));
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
      [.466, .660, 66, 2, -1.2, 2], [.466, .660, 43, 1, -.8, 0, 92, 52], [.592, .645, 63, 0, -.15, 0], [.745, .635, 54, 3, 1.9, 0], [.745, .635, 38, 1, 2.6, 0, 74, -48],
      [.150, .690, 50, 1, .6, 0], [.150, .690, 34, 2, 2.2, 0, 66, 44], [.880, .765, 47, 0, -2.3, 2], [.880, .765, 33, 3, .5, 0, -66, 34]];
    pads = P0.map(p => { let [x, y] = at(p[0], p[1]); x += p[6] || 0; y += p[7] || 0; return { x, y, x0: x, y0: y, r: p[2], s: p[3], a: p[4], fl: p[5], ph: r() * TAU, fa: r() * TAU, dx: 0, dy: 0 }; });
    petals = Array.from({ length: 13 }, (_, i) => { const a = r() * TAU, d = Math.sqrt(r()) * .86 * pondR(a); return { x: W / 2 + Math.cos(a) * d, y: H / 2 + Math.sin(a) * d, a: r() * TAU, va: (r() - .5) * .12, s: 11 + r() * 6, k: i % 7 === 6 ? 3 : i % 3, ph: r() * TAU }; });
    food = []; scatter(W * .60, H * .34, 26, 120, true); scatter(W * .80, H * .40, 16, 90, true);
    glints = Array.from({ length: 9 }, () => ({ t: r() * 4, d: 0, x: -99, y: -99, s: 10 }));
  }
  function scatter(cx, cy, n, spread, quiet) { for (let i = 0; i < n; i++) { const a = R() * TAU, d = Math.sqrt(R()) * spread; const x = cx + Math.cos(a) * d * 1.3, y = cy + Math.sin(a) * d; if (pondF(x, y) > .88) continue; food.push({ x, y, a: R() * TAU, s: 5.2 + R() * 2.4, k: R() > .82 ? 3 : (R() * 3) | 0, age: quiet ? 9 : -R() * .5, ph: R() * TAU, life: 60 + R() * 40 }); } }
  function addRipple(x, y, s) { ripples.push({ x, y, t: 0, s }); if (ripples.length > 10) ripples.shift(); }

  let lure = null;                                                 // 点击或投食后鱼群聚拢的位置
  const DT_MAX = .06;
  function stepFish(f, dt) {
    const c = Math.cos(f.h), s = Math.sin(f.h); let dx = c * .9, dy = s * .9;
    f.n1 += dt * .23; const wa = f.h + 1.15 * (Math.sin(f.n1 * 1.7) + .6 * Math.sin(f.n1 * 3.1 + f.n2)) * .62; dx += Math.cos(wa) * .7; dy += Math.sin(wa) * .7;
    // 同伴：太近就错开，方向略微一致，整体轻微向群体靠
    let ax = 0, ay = 0, mx = 0, my = 0, m = 0; const hx = f.x + c * f.L * .15, hy = f.y + s * f.L * .15;
    for (const o of fish) { if (o === f) continue; for (const j of [0, 7, 14]) { const ex = hx - o.px[j], ey = hy - o.py[j], d = Math.hypot(ex, ey) + .1, r = f.L * .30 + o.L * .20; if (d < r) { const k = (1 - d / r) * 3; dx += ex / d * k; dy += ey / d * k; } }
      const d = Math.hypot(o.x - f.x, o.y - f.y); if (d < 380) { ax += Math.cos(o.h); ay += Math.sin(o.h); mx += o.x; my += o.y; m++; } }
    if (m) { dx += ax / m * .28; dy += ay / m * .28; const ex = mx / m - f.x, ey = my / m - f.y, d = Math.hypot(ex, ey) + 1; const k = clamp((d - 150) / 300, 0, 1) * .35; dx += ex / d * k; dy += ey / d * k; }
    // 觅食
    let want = f.cruise, turn = .85, target = null, near = 1e9;
    if (lure && f.full <= 0) { for (const p of food) { if (p.age < .2) continue; const d = Math.hypot(p.x - f.x, p.y - f.y); if (Math.hypot(p.x - lure.x, p.y - lure.y) > 190) continue; const da = Math.abs(wrap(Math.atan2(p.y - f.y, p.x - f.x) - f.h)); const cost = d + da * f.L * .45; if (cost < near) { near = cost; target = p; target.d = d; } }
      const lx = target ? target.x : lure.x, ly = target ? target.y : lure.y, d = Math.hypot(lx - f.x, ly - f.y) + .1, react = lure.t > f.i * .13; 
      if (react && (target || d > 110)) { dx = dx * .35 + (lx - f.x) / d * 2.6; dy = dy * .35 + (ly - f.y) / d * 2.6; want = clamp(d * .75, 30, 118); turn = 1.5; }
      if (target && target.d < 13) { food.splice(food.indexOf(target), 1); addRipple(target.x, target.y, .30); f.full = 1.2 + R() * 2.2; } }
    f.full -= dt;
    // 池岸：看前方一段，提前贴着岸线转弯
    const la = f.L * .75, qx = f.x + c * la, qy = f.y + s * la, e = Math.max(pondF(qx, qy), pondF(f.x, f.y) + .06);
    if (e > .74) { const k = smooth(.74, .98, e) * 4.4; const gx = pondF(f.x + 4, f.y) - pondF(f.x - 4, f.y), gy = pondF(f.x, f.y + 4) - pondF(f.x, f.y - 4), gl2 = Math.hypot(gx, gy) + 1e-6, nx = gx / gl2, ny = gy / gl2; let tx = -ny, ty = nx; if (tx * c + ty * s < 0) { tx = -tx; ty = -ty; } dx += (tx * .8 - nx) * k; dy += (ty * .8 - ny) * k; turn += k * .16; }
    // 间歇加速：摆几下、滑一段
    f.nextBurst -= dt; if (f.nextBurst < 0) { f.burst = 1; f.nextBurst = 5 + R() * 11; } f.burst = Math.max(0, f.burst - dt * .75); want *= 1 + f.burst * .75;
    const diff = wrap(Math.atan2(dy, dx) - f.h), tw = clamp(diff * 1.25, -turn, turn); f.w += (tw - f.w) * Math.min(1, dt * 2.6);
    want *= 1 - .30 * Math.min(1, Math.abs(diff) / 2); f.v += (want - f.v) * Math.min(1, dt * (want > f.v ? 1.5 : .8));
    f.h = wrap(f.h + f.w * dt); f.x += Math.cos(f.h) * f.v * dt; f.y += Math.sin(f.h) * f.v * dt;
    const eff = clamp(.50 + f.v / f.L * 1.15 + Math.abs(f.w) * .28 + f.burst * .25, .5, 1.45); f.amp += (eff - f.amp) * Math.min(1, dt * 2); f.ph += dt * TAU * (.42 + f.v / f.L * 1.75); f.pf += dt * (1.5 + f.v * .012); f.spread += ((f.v < 40 ? .85 : .35) - f.spread) * dt;
    // 身体沿头走过的路跟随，每节弯曲有限
    const seg = SPAN * f.L / (J - 1); let pa = f.h + Math.PI - f.w * .22; f.px[0] = f.x; f.py[0] = f.y;
    for (let j = 1; j < J; j++) { const t = j / (J - 1) * SPAN; let a = Math.atan2(f.py[j] - f.py[j - 1], f.px[j] - f.px[j - 1]); const lim = t < .2 ? .035 : t < 1 ? .115 : .17; a = pa + clamp(wrap(a - pa), -lim, lim); f.px[j] = f.px[j - 1] + Math.cos(a) * seg; f.py[j] = f.py[j - 1] + Math.sin(a) * seg; pa = a; }
  }

  // ---------- 鱼的网格 ----------
  const FV = 12, MAXV = NF * 124, fv = new Float32Array(MAXV * FV), fi = new Uint16Array(NF * 600); let nv = 0, ni = 0;
  const vert = (x, y, u, v, tx, ty, l, d, c, a) => { const o = nv * FV; fv[o] = x; fv[o + 1] = y; fv[o + 2] = u; fv[o + 3] = v; fv[o + 4] = tx; fv[o + 5] = ty; fv[o + 6] = l; fv[o + 7] = d; fv[o + 8] = c[0]; fv[o + 9] = c[1]; fv[o + 10] = c[2]; fv[o + 11] = a; return nv++; };
  const strip = (b, n) => { for (let i = 0; i < n - 1; i++) { const a = b + i * 2; fi[ni++] = a; fi[ni++] = a + 1; fi[ni++] = a + 2; fi[ni++] = a + 1; fi[ni++] = a + 3; fi[ni++] = a + 2; } };
  const PROF = u => { const h = Math.pow(clamp(u / .21, 0, 1), .46) * .86, a = h + (1 - h) * smooth(.10, .36, u); return a * (1 + (.235 - 1) * smooth(.40, .97, u)); };
  function meshFish(f) {
    const L = f.L, X = f.rx, Y = f.ry, hw = L * .118, A = f.amp * L;
    for (let j = 0; j < J; j++) { const t = j / (J - 1) * SPAN, k = j ? j : 1; let tx = f.px[k - 1] - f.px[k], ty = f.py[k - 1] - f.py[k]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; const off = A * (.010 + .020 * t + .078 * t * t) * Math.sin(f.ph - t * 4.6); X[j] = f.px[j] - ty * off; Y[j] = f.py[j] + tx * off; }
    const at = t => { const q = clamp(t / SPAN * (J - 1), 0, J - 1.001), i = q | 0, m = q - i; const a = Math.max(i - 1, 0), b = Math.min(i + 2, J - 1); let tx = (X[i] - X[i + 1]) * .6 + (X[a] - X[b]) * .2, ty = (Y[i] - Y[i + 1]) * .6 + (Y[a] - Y[b]) * .2; const l = Math.hypot(tx, ty) || 1; return [X[i] + (X[i + 1] - X[i]) * m, Y[i] + (Y[i + 1] - Y[i]) * m, tx / l, ty / l]; };
    const D = f.depth, fc = f.fin;
    // 尾鳍：接在尾柄上，末端更软
    let b = nv; const TN = 9, tw = L * (.135 + .02 * Math.sin(f.ph * .5)); for (let i = 0; i < TN; i++) { const u = i / (TN - 1), p = at(.955 + u * (SPAN - .955)); const w = tw * (1 - .10 * Math.sin(f.ph - 5 - u)); vert(p[0] - p[3] * w, p[1] + p[2] * w, u, 1, p[2], p[3], NF + 1, D, fc, .92); vert(p[0] + p[3] * w, p[1] - p[2] * w, u, 0, p[2], p[3], NF + 1, D, fc, .92); } strip(b, TN);
    // 腹鳍、胸鳍
    const fin = (t, side, len, base, sw, al) => { const p = at(t), w = PROF(t) * hw * .80; const ox = p[0] - p[3] * w * side, oy = p[1] + p[2] * w * side; const fw = Math.atan2(p[3], p[2]); const b = nv, n = 6; let ang = fw + side * (base + sw), x = ox, y = oy; const bend = -side * (.10 + sw * .55) / 5;
      for (let i = 0; i < n; i++) { const u = i / (n - 1), nx = -Math.sin(ang), ny = Math.cos(ang), h = len * .5; vert(x + nx * h, y + ny * h, u, side > 0 ? 1 : 0, p[2], p[3], NF, D, fc, al); vert(x - nx * h, y - ny * h, u, side > 0 ? 0 : 1, p[2], p[3], NF, D, fc, al); x += Math.cos(ang) * len / (n - 1); y += Math.sin(ang) * len / (n - 1); ang -= bend; } strip(b, n); };
    const row = Math.sin(f.pf), tn = clamp(f.w * .35, -.4, .4);
    fin(.60, 1, L * .105, 2.42, row * .06, .75); fin(.60, -1, L * .105, 2.42, -row * .06, .75);
    fin(.265, 1, L * .185, 2.12 - f.spread * .42 - tn, row * .17, .92); fin(.265, -1, L * .185, 2.12 - f.spread * .42 + tn, Math.sin(f.pf + .5) * .17, .92);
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

  let atlas = canvasTex(paintAtlas(), true); bakeFish();

  // ---------- 随窗口尺寸重建的资源 ----------
  let S = null;
  function freeSized() { if (!S) return; for (const t of S.tex) gl.deleteTexture(t); for (const f of S.fbo) gl.deleteFramebuffer(f); for (const b of S.buf) gl.deleteBuffer(b); gl.deleteVertexArray(S.bankVAO); S = null; }

  function paintGrass(front) {
    const cv = document.createElement('canvas'); cv.width = pw; cv.height = ph; const g = cv.getContext('2d'); g.scale(pw / W, ph / H); const r = rng(front ? 91 : 90);
    const outside = m => { for (let k = 0; k < 60; k++) { const x = r() * (W + 40) - 20, y = r() * (H + 40) - 20, f = pondF(x, y); if (f > m) return [x, y, f]; } return null; };
    if (!front) {
      g.fillStyle = '#22391f'; g.beginPath(); g.rect(-5, -5, W + 10, H + 10); for (let i = 0; i <= 180; i++) { const a = -i / 180 * TAU, d = pondR(a) * 1.012; g.lineTo(W / 2 + Math.cos(a) * d, H / 2 + Math.sin(a) * d); } g.fill('evenodd');
      for (let i = 0; i < 700; i++) { const p = outside(1.05); if (!p) break; const s = 16 + r() * 50, b = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], s); const l = r(); b.addColorStop(0, l > .55 ? 'rgba(74,104,40,.20)' : l > .25 ? 'rgba(14,32,18,.28)' : 'rgba(92,80,46,.16)'); b.addColorStop(1, 'rgba(0,0,0,0)'); g.globalCompositeOperation = 'source-atop'; g.fillStyle = b; g.fillRect(p[0] - s, p[1] - s, s * 2, s * 2); } g.globalCompositeOperation = 'source-over';
    }
    const pal = ['#35602c', '#42712f', '#4f8236', '#649440', '#2c5429', '#7ba74a'];
    const n = front ? 150 : 1100;
    const ps = []; for (let i = 0; i < n; i++) { const p = outside(front ? 1.115 : 1.05); if (p) ps.push(p); } ps.sort((a, b) => a[1] - b[1]);
    for (const [x, y, f] of ps) { const k = 5 + (r() * 6 | 0), sc = (front ? .9 : .75) * (.7 + r() * .7), dark = front ? 2 : 0; for (let i = 0; i < k; i++) { const a = -Math.PI / 2 + (i / (k - 1) - .5) * 1.9 + (r() - .5) * .3; blade(g, x + (r() - .5) * 6, y, a, (17 + r() * 22) * sc, 1.35 * sc, (r() - .5) * .7 + Math.cos(a) * .35, pal[Math.min(5, dark + (r() * (6 - dark)) | 0)]); } }
    // 蕨叶：四角各几丛
    const frond = (x, y, a, len, c1, c2) => { let px = x, py = y, an = a; const N = 17, bend = (r() - .5) * .07; for (let i = 1; i <= N; i++) { const t = i / N, st = len / N; const nx = px + Math.cos(an) * st, ny = py + Math.sin(an) * st; g.strokeStyle = c1; g.lineWidth = 1.7 * (1 - t) + .5; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke(); const ll = len * .25 * Math.sin(Math.PI * Math.pow(t, .62) * .93 + .12); for (const sd of [-1, 1]) blade(g, nx, ny, an + sd * 1.05, ll, ll * .085 + .5, -sd * .28, sd < 0 ? c2 : c1); px = nx; py = ny; an += bend; } };
    const cs = [[.028, .05, 9, 92], [.966, .045, 8, 84], [.036, .955, 8, 84], [.970, .945, 8, 88]]; 
    if (front) for (const [u, v, c, l] of cs) { const x = u * W, y = v * H; const b = g.createRadialGradient(x, y, 0, x, y, l * .8); b.addColorStop(0, 'rgba(6,20,10,.55)'); b.addColorStop(1, 'rgba(6,20,10,0)'); g.fillStyle = b; g.fillRect(x - l, y - l, l * 2, l * 2); for (let i = 0; i < c; i++) frond(x, y, i / c * TAU + r() * .4, l * (.75 + r() * .35), i % 2 ? '#3f7a36' : '#2f6a35', i % 2 ? '#5e9a42' : '#4b8a3d'); }
    return cv;
  }

  function stones() {
    const r = rng(33), L = []; const per = []; let len = 0, N = 900, px, py;
    for (let i = 0; i <= N; i++) { const a = i / N * TAU, d = pondR(a), x = W / 2 + Math.cos(a) * d, y = H / 2 + Math.sin(a) * d; if (i) len += Math.hypot(x - px, y - py); per.push([len, x, y, a]); px = x; py = y; }
    const at = s => { s = (s % len + len) % len; let i = 1; while (per[i][0] < s) i++; return per[i]; };
    const nrm = p => { const e = 2, gx = pondF(p[1] + e, p[2]) - pondF(p[1] - e, p[2]), gy = pondF(p[1], p[2] + e) - pondF(p[1], p[2] - e), l = Math.hypot(gx, gy); return [gx / l, gy / l]; };
    const row = (off, jit, smin, smax, gap, moss) => { let s = r() * 20; const out = []; while (s < len - smin) { const big = Math.pow(r(), 1.6), a = smin + (smax - smin) * big, b = a * (.66 + r() * .26), p = at(s + a), n = nrm(p), o = off + (r() - .5) * jit; const along = r() > .34; const ang = Math.atan2(n[1], n[0]) + (along ? Math.PI / 2 : 0) + (r() - .5) * .7; out.push([p[1] + n[0] * o, p[2] + n[1] * o, a, b, ang, r(), r(), r() * moss]); s += (along ? a : b) * 2 * gap; } for (let i = out.length - 1; i > 0; i--) { const j = r() * (i + 1) | 0; [out[i], out[j]] = [out[j], out[i]]; } L.push(...out); };
    row(34, 14, 14, 30, 1.05, 1); row(-6, 6, 9, 17, 1.7, .25); row(9, 12, 23, 47, .84, .75); row(-10, 5, 5, 9, 4, .1);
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
    // 池岸：土和草 → 石头 → 前景草和蕨
    const cp = prog(VS_FULL, FS_COPY), sp = prog(VS_STONE, FS_STONE); gl.bindFramebuffer(gl.FRAMEBUFFER, S.bankF); gl.viewport(0, 0, pw, ph); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const layer = front => { const t = canvasTex(paintGrass(front)); const u = use(cp); bind(0, u.uT, t); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.deleteTexture(t); };
    layer(false);
    const st = stones(), sd = new Float32Array(st.length * 2 * 6 * 11); let o = 0; for (const s of st) for (const shd of [1, 0]) for (const [qx, qy] of [[-1, -1], [1, -1], [-1, 1], [1, -1], [1, 1], [-1, 1]]) { sd.set([qx, qy, s[0] + shd * s[3] * .22, s[1] + shd * s[3] * .34, s[2], s[3], s[5], s[6], s[7], shd, s[4]], o); o += 11; }
    const sb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.bufferData(gl.ARRAY_BUFFER, sd, gl.STATIC_DRAW); const sva = vao(11, [2, 4, 4, 1], sb); use(sp); gl.bindVertexArray(sva); gl.drawArrays(gl.TRIANGLES, 0, sd.length / 11); gl.deleteVertexArray(sva); gl.deleteBuffer(sb);
    layer(true); gl.deleteProgram(cp.p); gl.deleteProgram(sp.p); progs.length -= 2;
    // 只画有岸的格子，省掉池心的填充
    const cells = [], GX = 28, GY = 18; for (let y = 0; y < GY; y++) for (let x = 0; x < GX; x++) { let hit = false; for (let a = 0; a <= 4 && !hit; a++) for (let b = 0; b <= 4; b++) if (pondF((x + a / 4) * W / GX, (y + b / 4) * H / GY) > .90) { hit = true; break; } if (hit) { const x0 = x * W / GX, x1 = (x + 1) * W / GX, y0 = y * H / GY, y1 = (y + 1) * H / GY; cells.push(x0, y0, x1, y0, x0, y1, x1, y0, x1, y1, x0, y1); } }
    S.bankVAO = vao(2, [2], buf(gl.ARRAY_BUFFER, new Float32Array(cells))); S.bankN = cells.length / 2;
  }

  // ---------- 每帧 ----------
  function update(dt) {
    time += dt;
    for (let i = ripples.length; i--;) if ((ripples[i].t += dt) > 5) ripples.splice(i, 1);
    ripBuf.fill(0); ripples.forEach((r, i) => ripBuf.set([r.x, r.y, r.t, r.s], i * 4));
    if (lure) { lure.t += dt; if (lure.t > lure.life || (lure.t > 3 && !food.some(p => Math.hypot(p.x - lure.x, p.y - lure.y) < 190))) { lure = null; nextFeed = time + 24 + R() * 22; } }
    else if (!nextFeed || time > nextFeed + 20) {                    // 自动投食：隔一阵撒一小把，鱼群聚拢
      const a = R() * TAU, d = pondR(a) * (.1 + R() * .4), x = W / 2 + Math.cos(a) * d, y = H / 2 + Math.sin(a) * d; if (food.length < 40) scatter(x, y, 12, 80); lure = { x, y, t: -.6, life: 15 }; }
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
    pads.forEach(p => { if (p.fl) { const r = p.r * .47, k = 1 + .012 * Math.sin(time * .7 + p.ph), x = p.x + p.r * .06, y = p.y + 1; big(6, x + 4, y + 7, r * 1.18, 0, .62, 0, 0); big(3 + p.fl, x, y, r * k, p.fa + Math.sin(time * .15 + p.ph) * .05, 1, .10, 0); } });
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
    u = use(P.bank); bind(1, u.uT, S.bank); gl.bindVertexArray(S.bankVAO); gl.drawArrays(gl.TRIANGLES, 0, S.bankN); gl.bindVertexArray(null);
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
    tap(cx, cy) { const b = canvas.getBoundingClientRect(), x = (cx - b.left) / b.width * W, y = (cy - b.top) / b.height * H; if (pondF(x, y) > .93) return; addRipple(x, y, 1); if (food.length < 60) scatter(x, y, 6, 34); lure = { x, y, t: 0, life: 12 }; for (const f of fish) f.full = 0; },
    stats() { return { frames, cpuMsPerFrame: cpuMs / Math.max(1, frames), pixels: [pw, ph], fish: fish.map(f => [f.x | 0, f.y | 0, +pondF(f.x, f.y).toFixed(2)]) }; },
    destroy() { dead = true; halt(); document.removeEventListener('visibilitychange', onVis); canvas.removeEventListener('webglcontextlost', onLost); freeSized(); gl.deleteTexture(atlas); gl.deleteTexture(fishTex); gl.deleteBuffer(fvb); gl.deleteBuffer(fib); gl.deleteBuffer(svb); for (const p of progs) gl.deleteProgram(p.p); gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.width = canvas.height = 1; },
  };
}

(window.SCENES = window.SCENES || {}).koi = create;
})();
