// 面向場景的著色器：一個全螢幕片段著色器畫完天空、日蝕、海（或群山）與所有東西；燈的倒影是沿反射方向真的算出來的。
// SCENE 0＝海、1＝群山、2＝星空下的靜海、3＝海裡的石像、4＝海上的台灣。物件：0 燈籠、1 船、2 島、3 石柱、4 燈塔、5 只有標籤、6 刻在山壁上的光。
import { GIANT_BOX, REGIONS } from './giant'
import { LAND_H, LAND_R } from './land'
import { toScene, TW_BOX } from './taiwan'
import { RIDGES, RIDGE_SPAN, RIDGE_UP, RIDGE_X, SLOT, SLOTS } from './ridge'

export const MAX_THINGS = 28
export const MAX_RIPPLES = 6

const f3 = (v: readonly number[]) => `vec3(${v.map((x) => x.toFixed(3)).join(',')})`
const BITS = REGIONS.flatMap((l, i) => l.map((e) => ({ i, c: f3(e.slice(0, 3)), r: f3(e.slice(3)) })))
const NW = toScene(TW_BOX.w, TW_BOX.n), SE = toScene(TW_BOX.e, TW_BOX.s)

export const FULL_VS = `#version 300 es
void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0,1);}`

export const fragment = (scene: 0 | 1 | 2 | 3 | 4, cols: number, rows: number, cell: number): string => `#version 300 es
precision highp float;precision highp int;
#define SCENE ${scene}
#define N ${MAX_THINGS}
out vec4 o;
uniform vec2 R;uniform float T,F,W,SH,BP,WW;uniform vec3 C,X,Y,Z,SD,BO,BD,ATMO2;uniform vec4 ATMO;uniform int M;
uniform vec4 L[N],K[N],J[N],H[N],G[${MAX_RIPPLES}],ZP[8],ZQ[8];uniform int ZN;uniform sampler2D Q,D,E,WA,WB;uniform float DX;uniform vec4 GV;uniform highp sampler3D B;uniform vec4 PL[24];uniform int PN;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
float fb(vec2 p){return n2(p)*.5+n2(p*2.1+3.)*.25+n2(p*4.3+7.)*.13+n2(p*8.6)*.07;}
vec3 hazeCol(){float on=ATMO2.x,tod=ATMO.x,fg=ATMO.y,au=ATMO.z,fl=ATMO.w;
 vec3 base=vec3(.03,.0165,.0165);if(on<.5)return base;
 float nt=smoothstep(.74,1.,tod);
 vec3 dawn=vec3(.092,.044,.022),noon=vec3(.068,.044,.024),dusk=vec3(.088,.032,.018),night=vec3(.007,.011,.022);
 vec3 c=tod<.33?mix(dawn,noon,tod/.33):tod<.72?mix(noon,dusk,(tod-.33)/.39):mix(dusk,night,(tod-.72)/.28);
 vec3 fcol=vec3(.044,.060,.070)*mix(1.,.24,nt);
 c=mix(c*mix(.46,1.42,au),fcol,fg*.84);
 return mix(c,vec3(.008,.030,.042),fl);}
float fogAt(float t){float k=mix(.022,mix(.008,.115,ATMO.y),ATMO2.x);return 1.-exp(-max(t-mix(16.,mix(26.,3.0,ATMO.y),ATMO2.x),0.)*k);}
vec3 sky(vec3 d,float disc){bool bare=disc<0.;disc=max(disc,0.);float y=max(d.y,0.),on=ATMO2.x,tod=ATMO.x,fg=ATMO.y,au=ATMO.z,fl=ATMO.w;
 vec3 a=mix(vec3(.034,.017,.017),vec3(.0045,.0105,.018),smoothstep(0.,.22,y));a=mix(a,vec3(.0012,.0028,.0055),smoothstep(.15,.7,y));
 vec3 glowC=vec3(.085,.036,.016);
 if(on>.5){
  float nt=smoothstep(.74,1.,tod);
  vec3 hDawn=vec3(.24,.105,.030),hNoon=vec3(.19,.108,.032),hDusk=vec3(.22,.066,.020),hNight=vec3(.007,.012,.028);
  vec3 tDawn=vec3(.008,.024,.062),tNoon=vec3(.010,.032,.076),tDusk=vec3(.010,.018,.048),tNight=vec3(.0015,.004,.014);
  vec3 hz=tod<.33?mix(hDawn,hNoon,tod/.33):tod<.72?mix(hNoon,hDusk,(tod-.33)/.39):mix(hDusk,hNight,(tod-.72)/.28);
  vec3 tp=tod<.33?mix(tDawn,tNoon,tod/.33):tod<.72?mix(tNoon,tDusk,(tod-.33)/.39):mix(tDusk,tNight,(tod-.72)/.28);
  // 高分澄金晴空 vs 高霧／低推進的冷灰靛暮色（讓兩期並排一眼分明）
  vec3 coolSky=vec3(.058,.082,.106)*mix(1.,.26,nt);
  vec3 warmHz=vec3(.30,.145,.038);
  float moody=clamp(fg*1.25+max(tod-.48,0.)*.9+(1.-au)*.42,0.,1.);
  hz=mix(mix(hz,warmHz,au*.42)*mix(.44,1.88,au),coolSky,moody*.82);
  tp=mix(tp*mix(.46,1.55,au),coolSky*.58,moody*.78);
  a=mix(hz,tp,smoothstep(0.,.34,y));a=mix(a,tp*.38,smoothstep(.26,.80,y));
  a=mix(a,mix(vec3(.012,.048,.066),vec3(.002,.012,.026),smoothstep(0.,.45,y)),fl);
  glowC=mix(mix(vec3(.04,.025,.018),vec3(.50,.23,.052),pow(au,1.15))*(1.-moody*.78)*(1.-nt*.78),vec3(.05,.15,.18),fl);
 }
 a+=glowC*exp(-y*mix(13.,5.0,on*au))*(.35+.65*exp(-pow((d.x/max(-d.z,.05)-SD.x/-SD.z)*1.45,2.)));
 float cl=bare?0.:fb(vec2(d.x/(y+.12)*1.3+T*.004,1./(y+.12)));a*=bare?1.:mix(1.,.45+cl*1.1,smoothstep(.55,.05,y));
#if SCENE==2
 float mw=dot(d,normalize(vec3(.45,.75,.5)));a+=vec3(.012,.014,.022)*exp(-mw*mw*26.)*(.4+fb(d.xy*7.)*1.4)*smoothstep(.02,.3,y);
#endif
 float q=acos(clamp(dot(d,SD),-1.,1.)),r=mix(.05,mix(.032,.072,au),on);
 float ecPulse=mix(1.,1.+.16*sin(T*1.65),on);
 float corona=mix(1.,mix(.14,4.6,pow(au,1.25))*(1.-fg*.74)*ecPulse,on),ringP=mix(1.,mix(.22,3.4,au)*(1.-fg*.48)*ecPulse,on);
 // 只要天色（給遠海融進去用）：帶上日冕的光，不含日蝕本體和星星
 if(bare)return a+mix(vec3(1.,.62,.30),vec3(.46,.88,.94),on*fl*.72)*.18*corona*exp(-max(q-r,0.)*mix(17.,mix(40.,4.2,au),on));
 vec3 ecCol=mix(vec3(1.,.62,.30),vec3(.46,.88,.94),on*fl*.72),ecRim=mix(vec3(1.,.88,.68),vec3(.65,.96,1.),on*fl*.68);
 a+=ecCol*.18*corona*exp(-max(q-r,0.)*mix(17.,mix(40.,4.2,au),on))*mix(1.,step(r,q),disc)+disc*ecRim*.92*ringP*exp(-abs(q-r)*mix(330.,mix(480.,130.,au),on))*(.55+.45*dot(normalize(d-SD+1e-5),normalize(vec3(-.6,.7,0))));
 if(disc>.5&&q<r)a=mix(vec3(.004,.006,.01),a,smoothstep(r-.0015,r,q));
 vec2 g=d.xy/(1.+abs(d.z))*300.;float s=h1(floor(g));float stOn=mix(1.,mix(.45,1.85,smoothstep(.52,.98,tod))*(1.-fg*.90),on);
 a+=disc*stOn*step(.9972,s)*smoothstep(.32,.0,length(fract(g)-.5))*.75*vec3(.8,.85,1.)*(.4+.4*sin(T*1.3+s*900.))*smoothstep(.04,.3,y)*step(r*1.5,q);return a;}
float wave(vec2 p){float spd=mix(.5,mix(.25,1.05,ATMO2.y),ATMO2.x),t=T*spd;return fb(p*.75+vec2(t*.35,t*.5))*.62+fb(p*1.9-vec2(t*.5,-t*.3))*.24+n2(p*5.2+t)*.05;}
vec3 glow(vec3 O,vec3 d,float sy,float w){vec3 a=vec3(0);for(int i=0;i<M;i++){if(K[i].a<.004||(J[i].w>5.5&&J[i].w<6.5)||(J[i].w>30.5&&J[i].w<34.5))continue;vec3 q=L[i].xyz+vec3(0,H[i].w,0)-O;float t=dot(q,d);if(t<0.)continue;vec3 e=q-d*t;e.y*=sy;float s=L[i].w,k=dot(e,e)/(s*s);a+=K[i].rgb*K[i].a*(exp(-k*w)+.055/(1.+k*1.4));}return a;}
float cellAt(float ce,vec2 c,float t,float wide){vec2 uv=(vec2(mod(ce,${cols}.),floor(ce/${cols}.))+clamp(c,vec2(.004,.003),vec2(.996,.997)))/vec2(${cols}.,${rows}.);
 float ld=log2(max(1.,2.*F*t/R.y*${cell}./wide));return textureLod(Q,uv,max(0.,ld-.6)).r;}
float inkAt(int i,float u,float v,float t,float wide){float id=floor(u+.5);if(id<0.||id>=J[i].y||v<0.||v>1.)return 0.;return cellAt(J[i].x+id,vec2(fract(u+.5),v),t,wide);}
#if SCENE==0
float land(int i,vec2 q){vec2 v=clamp(q/${(LAND_R * 2).toFixed(2)}+.5,.012,.988);return textureLod(D,vec2((float(i)+v.x)/${MAX_THINGS}.,v.y),0.).r;}
// ── 日報立體形體 SDF（1..20，全部真立體幾何組合，帶光影與水面倒影，無貼紙木桶）──
float sdBox(vec3 p,vec3 b){vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);}
float sdCap(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-5),0.,1.);return length(pa-ba*h)-r;}
float sdCylY(vec3 p,float r,float h){vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h);return min(max(d.x,d.y),0.)+length(max(d,0.));}
float sdCylZ(vec3 p,float r,float h){vec2 d=abs(vec2(length(p.xy),p.z))-vec2(r,h);return min(max(d.x,d.y),0.)+length(max(d,0.));}
float sdTor(vec3 p,vec2 t){vec2 q=vec2(length(p.xz)-t.x,p.y);return length(q)-t.y;}
vec2 opU(vec2 a,vec2 b){return a.x<b.x?a:b;}
mat2 r2(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
vec2 dayObj(vec3 p,int fid,float aux){
 vec2 d=vec2(1e4,0.);
 if(fid==1){ // 1 車：底盤、斜頂車廂、前後窗中柱、發光車窗與車燈、四輪
  vec3 cb=p-vec3(0.,.34,0.);
  d=opU(d,vec2(sdBox(cb,vec3(.88,.21,.44))-.05,0.));
  vec3 cp=p-vec3(-.05,.66,0.);cp.x+=cp.y*.42*sign(cp.x);
  d=opU(d,vec2(sdBox(cp,vec3(.44,.19,.37))-.04,0.));
  vec3 wp=p-vec3(-.05,.65,0.);
  d=opU(d,vec2(sdBox(wp,vec3(.39,.13,.395))-.02,1.));
  d=opU(d,vec2(sdBox(p-vec3(-.06,.65,0.),vec3(.04,.15,.41)),2.));
  d=opU(d,vec2(sdBox(p-vec3(0.,.18,0.),vec3(.92,.05,.46)),2.));
  vec3 wh=vec3(abs(p.x)-.54,p.y-.16,abs(p.z)-.42);
  d=opU(d,vec2(sdCylZ(wh,.17,.08),2.));
  vec3 hl=vec3(p.x-.90,p.y-.36,abs(p.z)-.27);
  d=opU(d,vec2(length(hl)-.08,1.));
  vec3 tl=vec3(p.x+.90,p.y-.37,abs(p.z)-.28);
  d=opU(d,vec2(length(tl)-.065,1.));
 }else if(fid==2){ // 2 三腳架測量儀：三張腳、雲台、全站儀與發光鏡頭、旁立稜鏡標桿
  vec3 hd=vec3(0.,.76,0.);
  d=opU(d,vec2(sdCap(p,hd,vec3(.56,-.04,.34),.042),2.));
  d=opU(d,vec2(sdCap(p,hd,vec3(-.56,-.04,.34),.042),2.));
  d=opU(d,vec2(sdCap(p,hd,vec3(0.,-.04,-.60),.042),2.));
  d=opU(d,vec2(sdCylY(p-vec3(0.,.78,0.),.22,.05),0.));
  d=opU(d,vec2(sdBox(p-vec3(0.,.98,0.),vec3(.20,.16,.12))-.02,0.));
  d=opU(d,vec2(sdCylZ(p-vec3(0.,1.04,.02),.11,.20),0.));
  d=opU(d,vec2(length(p-vec3(0.,1.04,.22))-.095,1.));
  d=opU(d,vec2(sdCap(p,vec3(.66,-.04,-.12),vec3(.66,1.24,-.12),.028),2.));
  d=opU(d,vec2(length(p-vec3(.66,1.26,-.12))-.11,1.));
 }else if(fid==3){ // 3 會議桌與人影：長桌、桌面微光、圍坐三人頭肩輪廓
  d=opU(d,vec2(sdBox(p-vec3(0.,.42,0.),vec3(.88,.055,.48))-.02,0.));
  d=opU(d,vec2(sdBox(vec3(abs(p.x)-.58,p.y-.20,p.z),vec3(.07,.21,.34)),2.));
  d=opU(d,vec2(sdBox(p-vec3(0.,.485,0.),vec3(.38,.018,.18)),1.));
  for(int k=-1;k<=1;k++){float fk=float(k),px=fk*.56,pz=k==0?-.44:-.30;
   d=opU(d,vec2(length(p-vec3(px,.94,pz))-.14,0.));
   d=opU(d,vec2(sdBox(p-vec3(px,.64,pz),vec3(.16,.18,.10))-.05,0.));}
 }else if(fid==4){ // 4 書桌燈與螢幕：書桌、發光寬螢幕、折臂檯燈與亮燈罩
  d=opU(d,vec2(sdBox(p-vec3(0.,.40,0.),vec3(.84,.05,.46))-.02,0.));
  d=opU(d,vec2(sdBox(vec3(abs(p.x)-.72,p.y-.20,p.z),vec3(.05,.20,.38)),2.));
  d=opU(d,vec2(sdBox(p-vec3(-.16,.54,-.10),vec3(.06,.12,.06)),2.));
  d=opU(d,vec2(sdBox(p-vec3(-.16,.84,-.10),vec3(.44,.27,.04))-.02,2.));
  d=opU(d,vec2(sdBox(p-vec3(-.16,.84,-.05),vec3(.39,.22,.02)),1.));
  d=opU(d,vec2(sdCap(p,vec3(.56,.44,-.04),vec3(.68,.92,-.04),.03),2.));
  d=opU(d,vec2(sdCap(p,vec3(.68,.92,-.04),vec3(.42,1.08,.06),.03),2.));
  d=opU(d,vec2(length(p-vec3(.40,1.02,.08))-.14,1.));
 }else if(fid==5){ // 5 立著的鷹架：四根立桿、三層跳板、斜向剪刀撐、工地暖光
  vec3 po=vec3(abs(p.x)-.52,p.y-.72,abs(p.z)-.32);
  d=opU(d,vec2(sdCylY(po,.036,.74),0.));
  for(int k=0;k<3;k++){float yy=.26+float(k)*.46;
   d=opU(d,vec2(sdBox(p-vec3(0.,yy,0.),vec3(.56,.035,.34)),2.));}
  d=opU(d,vec2(sdCap(p,vec3(-.52,.26,.32),vec3(.52,.72,.32),.026),0.));
  d=opU(d,vec2(sdCap(p,vec3(.52,.72,.32),vec3(-.52,1.18,.32),.026),0.));
  d=opU(d,vec2(sdBox(p-vec3(0.,.95,0.),vec3(.24,.18,.16))-.02,1.));
  d=opU(d,vec2(sdBox(p-vec3(0.,1.28,0.),vec3(.30,.06,.12)),1.));
 }else if(fid==6){ // 6 房子：屋身、人字斜屋頂、煙囪、發光窗與門
  d=opU(d,vec2(sdBox(p-vec3(0.,.42,0.),vec3(.58,.40,.46))-.02,0.));
  vec3 rp=p-vec3(0.,.84,0.);
  float rf=max(max(abs(rp.x)*.78+rp.y-.56,-rp.y-.02),abs(rp.z)-.54);
  d=opU(d,vec2(rf,2.));
  d=opU(d,vec2(sdBox(p-vec3(.32,1.16,-.14),vec3(.10,.22,.10)),2.));
  d=opU(d,vec2(sdBox(vec3(abs(p.x)-.24,p.y-.52,p.z-.46),vec3(.12,.12,.03)),1.));
  d=opU(d,vec2(sdBox(p-vec3(0.,.22,.46),vec3(.12,.22,.03)),1.));
 }else if(fid==7){ // 7 碗與筷子熱氣：深圓碗、底圈、發光熱湯、一雙筷子、兩縷熱氣
  vec3 bp=p-vec3(0.,.66,0.);
  float bw=max(abs(length(bp)-.56)-.045,bp.y);
  d=opU(d,vec2(bw,0.));
  d=opU(d,vec2(sdCylY(p-vec3(0.,.10,0.),.28,.07),0.));
  d=opU(d,vec2(sdCylY(p-vec3(0.,.54,0.),.47,.03),1.));
  d=opU(d,vec2(sdCap(p,vec3(-.20,.66,.12),vec3(.82,1.08,-.06),.024),2.));
  d=opU(d,vec2(sdCap(p,vec3(-.10,.65,.22),vec3(.88,.98,.06),.024),2.));
  vec3 s1=p-vec3(-.18+sin(p.y*9.+T*2.)*.05,.96,0.),s2=p-vec3(.12+cos(p.y*8.+T*1.8)*.05,1.02,-.06);
  d=opU(d,vec2(sdCap(s1,vec3(0.,-.22,0.),vec3(0.,.26,0.),.042),1.));
  d=opU(d,vec2(sdCap(s2,vec3(0.,-.18,0.),vec3(0.,.28,0.),.038),1.));
 }else if(fid==8){ // 8 攤開的書／卷冊：深色封面與書脊＋微亮暖頁與書籤帶
  vec3 bk=p-vec3(0.,.46,0.);bk.yz=r2(.36)*bk.yz;
  d=opU(d,vec2(sdCylZ(bk-vec3(0.,-.14,0.),.07,.54),2.));
  vec3 lp=bk;lp.x+=.42;lp.xy=r2(.40)*lp.xy;
  vec3 rp=bk;rp.x-=.42;rp.xy=r2(-.40)*rp.xy;
  d=opU(d,vec2(sdBox(lp,vec3(.42,.042,.50))-.015,0.));
  d=opU(d,vec2(sdBox(rp,vec3(.42,.042,.50))-.015,0.));
  d=opU(d,vec2(sdBox(lp-vec3(0.,-.055,0.),vec3(.46,.028,.54)),2.));
  d=opU(d,vec2(sdBox(rp-vec3(0.,-.055,0.),vec3(.46,.028,.54)),2.));
  d=opU(d,vec2(sdBox(bk-vec3(0.,-.04,0.),vec3(.04,.025,.56)),1.));
  d=opU(d,vec2(sdBox(lp-vec3(0.,.048,0.),vec3(.30,.008,.36)),1.));
  d=opU(d,vec2(sdBox(rp-vec3(0.,.048,0.),vec3(.30,.008,.36)),1.));
 }else if(fid==9){ // 9 公園樹與步道：樹幹、三簇層次樹冠、旁立公園小燈
  d=opU(d,vec2(sdCap(p,vec3(0.,-.02,0.),vec3(.04,.64,0.),.095),2.));
  d=opU(d,vec2(length(p-vec3(0.,1.00,0.))-.40,0.));
  d=opU(d,vec2(length(p-vec3(-.34,.80,.10))-.29,0.));
  d=opU(d,vec2(length(p-vec3(.34,.84,-.06))-.30,0.));
  d=opU(d,vec2(sdCap(p,vec3(.50,-.02,.24),vec3(.50,.48,.24),.025),2.));
  d=opU(d,vec2(length(p-vec3(.50,.54,.24))-.09,1.));
 }else if(fid==10){ // 10 醫療／休養十字匣：圓角醫藥盒、提把、正面發光十字
  d=opU(d,vec2(sdBox(p-vec3(0.,.48,0.),vec3(.58,.40,.28))-.06,0.));
  d=opU(d,vec2(sdCap(p,vec3(-.22,.90,0.),vec3(-.22,1.06,0.),.045),2.));
  d=opU(d,vec2(sdCap(p,vec3(.22,.90,0.),vec3(.22,1.06,0.),.045),2.));
  d=opU(d,vec2(sdCap(p,vec3(-.22,1.06,0.),vec3(.22,1.06,0.),.045),2.));
  d=opU(d,vec2(sdBox(p-vec3(0.,.48,.31),vec3(.09,.26,.04)),1.));
  d=opU(d,vec2(sdBox(p-vec3(0.,.48,.31),vec3(.26,.09,.04)),1.));
 }else if(fid==11){ // 11 遊戲手把：雙握把、中橋、發光十字鍵與按鈕
  vec3 gp=p-vec3(0.,.56,0.);gp.yz=r2(.22)*gp.yz;
  d=opU(d,vec2(sdCap(gp,vec3(-.48,-.32,0.),vec3(-.34,.14,0.),.15),0.));
  d=opU(d,vec2(sdCap(gp,vec3(.48,-.32,0.),vec3(.34,.14,0.),.15),0.));
  d=opU(d,vec2(sdBox(gp-vec3(0.,.06,0.),vec3(.42,.22,.13))-.06,0.));
  d=opU(d,vec2(sdBox(gp-vec3(-.25,.08,.16),vec3(.04,.12,.03)),1.));
  d=opU(d,vec2(sdBox(gp-vec3(-.25,.08,.16),vec3(.12,.04,.03)),1.));
  d=opU(d,vec2(length(gp-vec3(.22,.13,.16))-.055,1.));
  d=opU(d,vec2(length(gp-vec3(.34,.03,.16))-.055,1.));
 }else if(fid==12){ // 12 單帆小船：弧形船身、桅桿、鼓起三角帆
  vec3 hp=(p-vec3(0.,.22,0.))/vec3(.88,.26,.36);
  float hu=max((length(hp)-1.)*.26,p.y-.24);
  d=opU(d,vec2(hu,0.));
  d=opU(d,vec2(sdCap(p,vec3(-.06,.18,0.),vec3(-.06,1.34,0.),.03),2.));
  vec3 sp=p-vec3(.24,.80,0.);float bel=sin(clamp((p.y-.28)/1.0,0.,1.)*3.14)*.14;
  float sl=max(max(abs(sp.z-bel)-.03,p.x-.72*(1.-(p.y-.26)/1.08)),max(-.06-p.x,max(.28-p.y,p.y-1.30)));
  d=opU(d,vec2(sl,1.));
 }else if(fid==13){ // 13 通用形體：稜面水晶浮標與青銅環座（絕不誤導成特定物品）
  d=opU(d,vec2(sdTor(p-vec3(0.,.14,0.),vec2(.44,.065)),2.));
  vec3 op=p-vec3(0.,.74,0.);
  float oc=(abs(op.x)+abs(op.y)*.76+abs(op.z)-.52)*.577;
  d=opU(d,vec2(oc,0.));
  d=opU(d,vec2(sdTor(op,vec2(.36,.038)),1.));
 }else if(fid==14){ // 14 拉扯之船＋兩岸礁石棧橋＋張力繩（aux＝-1 偏左甲 .. +1 偏右乙）
  float bx=clamp(aux,-1.,1.)*.78;
  d=opU(d,vec2(sdBox(p-vec3(-1.74,.14,0.),vec3(.36,.16,.30))-.06,2.));
  d=opU(d,vec2(sdBox(p-vec3(-1.82,.34,-.04),vec3(.20,.14,.22))-.04,2.));
  d=opU(d,vec2(sdBox(p-vec3(1.74,.14,0.),vec3(.36,.16,.30))-.06,2.));
  d=opU(d,vec2(sdBox(p-vec3(1.82,.34,-.04),vec3(.20,.14,.22))-.04,2.));
  d=opU(d,vec2(length(p-vec3(-1.62,.42,0.))-.08,aux<-.15?1.:0.));
  d=opU(d,vec2(length(p-vec3(1.62,.42,0.))-.08,aux>.15?1.:0.));
  vec3 bp=p-vec3(bx,.20,0.);bp.xy=r2(aux*.22)*bp.xy;
  vec3 hp=bp/vec3(.56,.22,.28);
  d=opU(d,vec2(max((length(hp)-1.)*.22,bp.y-.08),0.));
  d=opU(d,vec2(sdCap(bp,vec3(0.,0.,0.),vec3(0.,.86,0.),.026),2.));
  d=opU(d,vec2(sdBox(bp-vec3(aux*.14,.52,0.),vec3(.24,.26,.025))-.01,1.));
  vec3 lMid=vec3((-1.54+bx-.36)*.5,.30-max(0.,aux)*.14,0.);
  vec3 rMid=vec3((1.54+bx+.36)*.5,.30-max(0.,-aux)*.14,0.);
  float lMat=aux<=.05?1.:2.,rMat=aux>=-.05?1.:2.;
  d=opU(d,vec2(sdCap(p,vec3(-1.54,.36,0.),lMid,.024),lMat));
  d=opU(d,vec2(sdCap(p,lMid,vec3(bx-.36,.24,0.),.024),lMat));
  d=opU(d,vec2(sdCap(p,vec3(1.54,.36,0.),rMid,.024),rMat));
  d=opU(d,vec2(sdCap(p,rMid,vec3(bx+.36,.24,0.),.024),rMat));
 }else if(fid==15){ // 15 推進風帆（評分：推進，aux＝0..1 決定帆高與飽滿度，含帆骨橫條）
  float lv=clamp(aux,.15,1.),sh=.65+lv*.85,sw=.36+lv*.44;
  vec3 hp=(p-vec3(0.,.14,0.))/vec3(.68,.16,.24);
  d=opU(d,vec2(max((length(hp)-1.)*.16,p.y-.16),2.));
  d=opU(d,vec2(sdCap(p,vec3(-.26,.12,0.),vec3(-.26,.22+sh,0.),.032),2.));
  float u=(p.y-.22)/max(sh,.1),bel=sin(clamp(u,0.,1.)*3.14)*(.08+lv*.26);
  float sl=max(max(abs(p.z-bel)-.032,p.x-(-.24+sw*(1.-u*.78))),max(-.26-p.x,max(.22-p.y,p.y-(.22+sh))));
  float bat=step(.992,abs(sin(u*9.42)));
  d=opU(d,vec2(sl,bat>.5?2.:1.));
 }else if(fid==16){ // 16 懸浮浮木與斷枝（盲點與懸浮，無貼紙；懸越久沉越深）
  vec3 lp=p-vec3(0.,.22,0.);lp.xy=r2(.26)*lp.xy;
  d=opU(d,vec2(sdCap(lp,vec3(-.68,0.,0.),vec3(.68,0.,0.),.14),0.));
  d=opU(d,vec2(sdCap(lp,vec3(.08,.04,0.),vec3(.36,.32,.10),.06),0.));
  d=opU(d,vec2(sdTor(lp-vec3(.42,-.16,0.),vec2(.13,.034)),2.));
  d=opU(d,vec2(length(lp-vec3(-.62,.08,0.))-.10,1.));
 }else if(fid==17){ // 17 高槓桿航標燈（細長鏤空鋼架燈塔＋發光燈冠，無文字柱）
  vec3 top=vec3(0.,1.38,0.);
  d=opU(d,vec2(sdCap(p,vec3(-.42,-.06,.26),top,.038),2.));
  d=opU(d,vec2(sdCap(p,vec3(.42,-.06,.26),top,.038),2.));
  d=opU(d,vec2(sdCap(p,vec3(0.,-.06,-.46),top,.038),2.));
  d=opU(d,vec2(sdTor(p-vec3(0.,.52,0.),vec2(.28,.028)),2.));
  d=opU(d,vec2(sdTor(p-vec3(0.,.98,0.),vec2(.16,.024)),2.));
  d=opU(d,vec2(sdCylY(p-vec3(0.,1.48,0.),.18,.15),1.));
  d=opU(d,vec2(sdCap(p,vec3(0.,1.62,0.),vec3(0.,1.82,0.),.025),2.));
 }else if(fid==18){ // 18 漂流紙船（當日段子：折紙小船，無笑臉貼紙）
  vec3 pb=p-vec3(0.,.22,0.);
  float hull=max(max(abs(pb.z)-(.36-abs(pb.x)*.34),-pb.y-.16),pb.y-.14-abs(pb.x)*.24);
  d=opU(d,vec2(hull,0.));
  float pk=max(max(abs(pb.x)*.78+pb.y-.62,-pb.y-.04),abs(pb.z)-.12*(1.-clamp(pb.y/.62,0.,1.))-.02);
  d=opU(d,vec2(pk,1.));
 }else if(fid==20){ // 20 多期出現格錨鏈（aux＝count*4096+mask，未帶 count 預設 12；斷期空缺見斷口）
  float rawCnt=floor(aux/4096.);
  int wn=rawCnt>.5?clamp(int(rawCnt+.5),2,12):12;
  float mask=mod(aux,4096.);
  float mid=(float(wn)-1.)*.5,stepW=wn<=7?.54:.44;
  for(int w=0;w<12;w++){
   if(w>=wn)break;
   float on=mod(floor(mask/exp2(float(w))+.01),2.);
   float wx=(float(w)-mid)*stepW,norm=(float(w)-mid)/max(mid,1.),sag=.24-.08*(1.-norm*norm);
   if(on>.5){
    vec3 q=p-vec3(wx,sag,0.);
    q.yz=r2(1.22)*q.yz;
    q.xz=r2(mod(float(w),2.)<.5?.34:-.34)*q.xz;
    q.x*=.82;
    d=opU(d,vec2(sdTor(q,vec2(.165,.046)),1.));
    if(w<wn-1&&mod(floor(mask/exp2(float(w+1))+.01),2.)>.5){
     d=opU(d,vec2(sdCap(p,vec3(wx+.14,sag,0.),vec3(wx+stepW-.14,sag,0.),.026),0.));
    }
   }
  }
 }else if(fid==25){ // 25 人：立於水畔的人影（頭、雙肩、長衣身、提燈暖點、立座）
  d=opU(d,vec2(sdCylY(p-vec3(0.,.05,0.),.34,.05),2.));
  d=opU(d,vec2(length(p-vec3(0.,1.24,0.))-.17,0.));
  d=opU(d,vec2(sdCap(p,vec3(-.26,.94,0.),vec3(.26,.94,0.),.11),0.));
  d=opU(d,vec2(sdCap(p,vec3(0.,.92,0.),vec3(0.,.38,0.),.19),0.));
  d=opU(d,vec2(sdCap(p,vec3(-.10,.36,0.),vec3(-.13,.08,0.),.075),2.));
  d=opU(d,vec2(sdCap(p,vec3(.10,.36,0.),vec3(.13,.08,0.),.075),2.));
  d=opU(d,vec2(sdCap(p,vec3(.26,.90,0.),vec3(.38,.62,.14),.055),0.));
  d=opU(d,vec2(length(p-vec3(.40,.54,.18))-.095,1.));
 }else if(fid==26){ // 26 信：斜立信封＋折線封口＋發光火漆印
  vec3 ep=p-vec3(0.,.54,0.);ep.yz=r2(.26)*ep.yz;
  d=opU(d,vec2(sdBox(ep,vec3(.66,.42,.055))-.02,0.));
  d=opU(d,vec2(sdCap(ep,vec3(-.62,.38,.07),vec3(0.,-.04,.07),.026),2.));
  d=opU(d,vec2(sdCap(ep,vec3(.62,.38,.07),vec3(0.,-.04,.07),.026),2.));
  d=opU(d,vec2(sdCap(ep,vec3(-.62,-.38,.065),vec3(-.14,.04,.065),.018),2.));
  d=opU(d,vec2(sdCap(ep,vec3(.62,-.38,.065),vec3(.14,.04,.065),.018),2.));
  d=opU(d,vec2(sdCylZ(ep-vec3(0.,-.05,.08),.12,.03),1.));
 }else if(fid==27){ // 27 錢：立起金幣徽章＋兩疊硬幣
  d=opU(d,vec2(sdCylY(p-vec3(-.36,.16,.14),.24,.16),0.));
  d=opU(d,vec2(sdCylY(p-vec3(.38,.10,.16),.22,.10),0.));
  vec3 mp=p-vec3(0.,.60,-.04);
  d=opU(d,vec2(sdCylZ(mp,.46,.07),1.));
  d=opU(d,vec2(sdTor(vec3(mp.x,mp.z,mp.y),vec2(.34,.045)),2.));
  d=opU(d,vec2(sdBox(mp,vec3(.13,.13,.09)),2.));
 }else if(fid==28){ // 28 行李：立體行李箱＋提把＋雙束帶＋發光吊牌
  d=opU(d,vec2(sdBox(p-vec3(0.,.48,0.),vec3(.62,.42,.24))-.05,0.));
  d=opU(d,vec2(sdBox(vec3(abs(p.x)-.34,p.y-.48,p.z),vec3(.05,.44,.27)),2.));
  d=opU(d,vec2(sdCap(p,vec3(-.20,.92,0.),vec3(-.20,1.08,0.),.042),2.));
  d=opU(d,vec2(sdCap(p,vec3(.20,.92,0.),vec3(.20,1.08,0.),.042),2.));
  d=opU(d,vec2(sdCap(p,vec3(-.20,1.08,0.),vec3(.20,1.08,0.),.042),2.));
  d=opU(d,vec2(sdBox(p-vec3(.16,.76,.26),vec3(.13,.09,.03)),1.));
 }else if(fid==29){ // 29 載貨案件船（aux>=0 推進船頭亮燈；aux<0 卡關／停滯拖錨入水）
  vec3 hp=(p-vec3(0.,.22,0.))/vec3(1.02,.28,.40);
  d=opU(d,vec2(max((length(hp)-1.)*.28,p.y-.24),0.));
  d=opU(d,vec2(sdBox(p-vec3(-.28,.44,0.),vec3(.26,.18,.24))-.02,2.));
  d=opU(d,vec2(sdBox(p-vec3(.16,.40,0.),vec3(.20,.14,.22))-.02,0.));
  d=opU(d,vec2(sdCap(p,vec3(-.46,.24,0.),vec3(-.46,1.05,0.),.028),2.));
  d=opU(d,vec2(sdBox(p-vec3(-.28,.82,0.),vec3(.18,.14,.025)),1.));
  d=opU(d,vec2(sdCap(p,vec3(.92,.24,0.),vec3(1.18,.44,0.),.025),2.));
  d=opU(d,vec2(length(p-vec3(1.22,.46,0.))-.11,1.));
  if(aux<0.){ // 卡關／停滯：垂入水面的重錨與錨鏈
   d=opU(d,vec2(sdCap(p,vec3(.48,.22,.32),vec3(.34,-.34,.44),.028),2.));
   d=opU(d,vec2(sdCap(p,vec3(.16,-.28,.44),vec3(.52,-.28,.44),.04),1.));
   d=opU(d,vec2(sdCap(p,vec3(.34,-.18,.44),vec3(.34,-.42,.44),.04),2.));
  }
 }else if(fid==30){ // 30 礁島（aux>=0 進步／開始認同＝升起亮峰；aux<0 退步／不再認同＝沉降暗礁）
  float up=aux>=0.?1.:0.;
  float hh=mix(.38,1.18,up);
  vec3 rp=p-vec3(0.,hh*.36,0.);
  float cone=(length(rp.xz)+rp.y*.65-mix(.72,.82,up))*.65;
  float rocky=cone+sin(p.x*5.2+p.z*4.7)*.06;
  d=opU(d,vec2(max(rocky,-p.y-.08),up>.5?0.:2.));
  if(up>.5){
   d=opU(d,vec2(sdCap(p,vec3(0.,hh*.78,0.),vec3(0.,hh+0.18,0.),.03),2.));
   d=opU(d,vec2(length(p-vec3(0.,hh+0.24,0.))-.11,1.));
  }else{
   d=opU(d,vec2(sdTor(p-vec3(0.,.06,0.),vec2(.74,.032)),1.));
  }
 }else if(fid==31){ // 31 模式繩結（aux<0.5 延續／強化緊繩結；<1.5 斷裂／鬆動斷繩頭；>=1.5 新出現破水光芽）
  if(aux<.5){
   d=opU(d,vec2(sdCap(p,vec3(-1.15,.44,0.),vec3(-.26,.44,0.),.045),1.));
   d=opU(d,vec2(sdCap(p,vec3(.26,.44,0.),vec3(1.15,.44,0.),.045),1.));
   vec3 k1=p-vec3(-.14,.44,0.);k1.xy=r2(.55)*k1.xy;
   vec3 k2=p-vec3(.14,.44,0.);k2.xy=r2(-.55)*k2.xy;
   d=opU(d,vec2(sdTor(k1,vec2(.22,.058)),1.));
   d=opU(d,vec2(sdTor(k2,vec2(.22,.058)),0.));
  }else if(aux<1.5){
   d=opU(d,vec2(sdCap(p,vec3(-1.18,.48,0.),vec3(-.34,.36,.04),.045),0.));
   d=opU(d,vec2(sdCap(p,vec3(.34,.36,-.04),vec3(1.18,.48,0.),.045),0.));
   d=opU(d,vec2(length(p-vec3(-.32,.35,.04))-.085,1.));
   d=opU(d,vec2(length(p-vec3(.32,.35,-.04))-.085,1.));
  }else{
   d=opU(d,vec2(sdTor(p-vec3(0.,.08,0.),vec2(.56,.032)),1.));
   vec3 sp=p-vec3(0.,.62,0.);
   float bud=(abs(sp.x)*1.3+abs(sp.y)*.65+abs(sp.z)*1.3-.46)*.58;
   d=opU(d,vec2(bud,1.));
   d=opU(d,vec2(sdCap(p,vec3(0.,.06,0.),vec3(0.,.38,0.),.05),0.));
  }
 }else if(fid==32){ // 32 里程碑海面浮物集群（aux＝style*10+count，有幾個就畫幾樣：瓶子／划痕／貨箱／燈火／碗／書／行李）
  int st=int(floor(aux/10.));
  int cnt=clamp(int(mod(aux,10.)+.5),1,8);
  float mid=(float(cnt)-1.)*.5,gap=cnt<=4?.54:.38;
  for(int k=0;k<8;k++){
   if(k>=cnt)break;
   float fk=float(k),ox=(fk-mid)*gap,oz=sin(fk*2.1)*.26;
   vec3 q=p-vec3(ox,0.,oz);
   if(st==1){ // 運動：海面發光划痕
    d=opU(d,vec2(sdCap(q,vec3(-.06,.08,-.34),vec3(.06,.08,.34),.038),1.));
   }else if(st==2){ // 完成任務：漂浮貨箱
    d=opU(d,vec2(sdBox(q-vec3(0.,.18,0.),vec3(.15,.15,.15))-.02,mod(fk,2.)<.5?1.:0.));
   }else if(st==3){ // 相處／重聯：水燈
    d=opU(d,vec2(sdCylY(q-vec3(0.,.22,0.),.12,.18),1.));
    d=opU(d,vec2(sdCylY(q-vec3(0.,.05,0.),.17,.03),2.));
   }else if(st==4){ // 去新店：小碗燈
    d=opU(d,vec2(sdCylY(q-vec3(0.,.14,0.),.16,.09),0.));
    d=opU(d,vec2(sdCylY(q-vec3(0.,.24,0.),.13,.025),1.));
   }else if(st==5){ // 作品／心得：小書冊
    d=opU(d,vec2(sdBox(q-vec3(0.,.20,0.),vec3(.13,.19,.04))-.01,1.));
   }else if(st==6){ // 旅行：小行李
    d=opU(d,vec2(sdBox(q-vec3(0.,.18,0.),vec3(.15,.13,.08))-.02,0.));
    d=opU(d,vec2(length(q-vec3(0.,.34,0.))-.05,1.));
   }else{ // 新想法／實行：漂流瓶
    d=opU(d,vec2(sdCylY(q-vec3(0.,.20,0.),.11,.18),1.));
    d=opU(d,vec2(sdCylY(q-vec3(0.,.44,0.),.05,.08),2.));
   }
  }
 }else if(fid==33){ // 33 地平線遠光（下週／下月／下季／明年觀察展望：遠方發光海門）
  d=opU(d,vec2(sdCap(p,vec3(-.66,-.04,0.),vec3(-.66,1.16,0.),.055),2.));
  d=opU(d,vec2(sdCap(p,vec3(.66,-.04,0.),vec3(.66,1.16,0.),.055),2.));
  d=opU(d,vec2(sdCap(p,vec3(-.82,1.18,0.),vec3(.82,1.18,0.),.065),0.));
  d=opU(d,vec2(length(p-vec3(0.,.74,0.))-.24,1.));
  d=opU(d,vec2(sdTor(p-vec3(0.,.74,0.),vec2(.44,.03)),1.));
 }else if(fid==34){ // 34 靠岸浮標（任務進度：近岸浮標，aux>0.5 逾期警示）
  d=opU(d,vec2(sdCylY(p-vec3(0.,.16,0.),.34,.14),0.));
  d=opU(d,vec2(sdCap(p,vec3(-.22,.28,0.),vec3(0.,.98,0.),.032),2.));
  d=opU(d,vec2(sdCap(p,vec3(.22,.28,0.),vec3(0.,.98,0.),.032),2.));
  d=opU(d,vec2(sdCap(p,vec3(0.,.28,-.22),vec3(0.,.98,0.),.032),2.));
  d=opU(d,vec2(sdTor(p-vec3(0.,1.02,0.),vec2(.16,.042)),1.));
  d=opU(d,vec2(length(p-vec3(0.,1.04,0.))-.09,1.));
 }else if(fid==35){ // 35 空水域站點（拿不到日報的日子或占位水域：平鋪海面的光環）
  d=opU(d,vec2(sdTor(p-vec3(0.,.06,0.),vec2(.52,.038)),1.));
  d=opU(d,vec2(sdTor(p-vec3(0.,.05,0.),vec2(.26,.024)),0.));
 }
 return d;
}
vec3 shadeDay(vec3 m,vec3 n,vec3 V,int i,float mat,float cool){
 float gr=fb(m.xy*9.+m.z*7.);
 vec3 keyL=normalize(vec3(SD.x,max(SD.y,.18),SD.z));
 float ndl=max(dot(n,keyL),0.),ndv=max(dot(n,V),0.),rim=pow(1.-ndv,2.6);
 float rawHot=J[i].y,foc=rawHot>.5?1.:0.;
 float breathe=.92+.13*sin(T*1.85+float(i)*1.37);
 vec3 warm=mix(K[i].rgb,vec3(.45,.86,.94),cool);
 vec3 col;
 if(mat>.5&&mat<1.5){
  col=warm*(.38+K[i].a*(1.15+foc*.55)*breathe)*(.82+.18*gr)+vec3(1.,.90,.74)*rim*(.22+K[i].a*.45*breathe)*(1.-cool*.55);
 }else{
  vec3 base=mat>1.5?vec3(.028,.030,.034):vec3(.058,.046,.038);
  base=mix(base,vec3(.026,.050,.060),cool*.75);
  col=base*(.42+.85*gr)*(.38+.62*max(n.y*.5+.5,0.)+.85*ndl);
  col+=warm*(.12+K[i].a*(.48+foc*.35)*breathe)*rim;
  col+=vec3(.07,.08,.10)*max(dot(n,normalize(vec3(-.5,.8,.5))),0.)*(.5+gr*.5);
 }
 if(rawHot>1.5){
  vec3 targetP=rawHot<2.5?vec3(-.22,.45,0.):rawHot<3.5?vec3(.36,-.10,.42):vec3(1.16,.46,0.);
  float spot=smoothstep(.92,.14,length(m-targetP));
  vec3 spotCol=rawHot>=2.5&&rawHot<3.5?vec3(1.,.48,.22):vec3(1.,.82,.45);
  col=col*mix(.58,1.35,spot)+spotCol*spot*(.52+.32*rim)*breathe;
 }
 return col;
}
float dayRad(int fid){return fid==20?3.15:fid==14||fid==32?2.70:fid==29||fid==31||fid==33?2.35:fid==15||fid==17||fid==19||fid==30?2.15:1.85;}
// 單一形體的局部光線追蹤（含原形體或倒影下半部）
float marchDayOne(vec3 O,vec3 d,int i,int fid,float aux,float maxT,int steps,float cool,float invY,out vec3 col){
 col=vec3(0.);
 float s=L[i].w;if(s<.02)return -1.;
 vec3 c=L[i].xyz;
 float rad=s*dayRad(fid);
 vec3 oc=O-c;float bb=dot(oc,d),cc=dot(oc,oc)-rad*rad,disc=bb*bb-cc;
 if(disc<0.)return -1.;
 float sq=sqrt(disc),t0=max(-bb-sq,.01),t1=min(-bb+sq,maxT);
 if(t0>=t1)return -1.;
 float ct=cos(H[i].x),st=sin(H[i].x),cy=cos(J[i].z),sy=sin(J[i].z);
 float t=t0,h=1.,mat=0.;
 for(int k=0;k<36;k++){
  if(k>=steps)break;
  vec3 wp=O+d*t-c;
  vec3 p=vec3(wp.x*ct+wp.y*st,-wp.x*st+wp.y*ct,wp.z)/s;
  p.xz=vec2(cy*p.x-sy*p.z,sy*p.x+cy*p.z);
  if(invY>.5){p.x+=sin(p.y*8.+T*1.4)*.006;p.y=-(p.y+.28);}else if(invY<-.5){p.y-=.24;}
  vec2 res=dayObj(p,fid,aux);h=res.x;mat=res.y;
  if(h<.004)break;
  t+=max(h*s*.88,.012);
  if(t>t1)return -1.;
 }
 if(h>.03)return -1.;
 vec3 wp=O+d*t-c;
 vec3 p=vec3(wp.x*ct+wp.y*st,-wp.x*st+wp.y*ct,wp.z)/s;
 p.xz=vec2(cy*p.x-sy*p.z,sy*p.x+cy*p.z);
 if(invY>.5){p.x+=sin(p.y*8.+T*1.4)*.006;p.y=-(p.y+.28);}else if(invY<-.5){p.y-=.24;}
 vec2 e=vec2(.012,0.);
 vec3 n=normalize(vec3(dayObj(p+e.xyy,fid,aux).x-dayObj(p-e.xyy,fid,aux).x,dayObj(p+e.yxy,fid,aux).x-dayObj(p-e.yxy,fid,aux).x,dayObj(p+e.yyx,fid,aux).x-dayObj(p-e.yyx,fid,aux).x));
 if(invY>.5)n.y=-n.y;
 n.xz=vec2(cy*n.x+sy*n.z,-sy*n.x+cy*n.z);
 vec3 V=-d;
 col=shadeDay(p,n,V,i,mat,cool);
 if(invY>.5){float rim=pow(1.-max(dot(n,V),0.),2.1);col=col*1.32+vec3(.38,.86,.96)*(.16+rim*.58);}
 return t;
}
#endif
#if SCENE==3
const vec3 BC[${BITS.length}]=vec3[](${BITS.map((b) => b.c).join(',')}),BR[${BITS.length}]=vec3[](${BITS.map((b) => b.r).join(',')});const int BI[${BITS.length}]=int[](${BITS.map((b) => b.i).join(',')});
float body(vec3 q){vec3 u=vec3(abs(q.x)/${GIANT_BOX.x},(q.y-(${GIANT_BOX.y0}))/${(GIANT_BOX.y1 - GIANT_BOX.y0).toFixed(2)},q.z/${(GIANT_BOX.z * 2).toFixed(2)}+.5);return textureLod(B,clamp(u,.01,.99),0.).r;}
// 沿視線找石像：O、dir 是世界座標，回傳距離（沒打到＝-1）與顏色
float giant(vec3 O,vec3 dir,float far,int steps,out vec3 col){col=vec3(0);float cy=cos(GV.w),sy=sin(GV.w),s=GV.z;vec3 q=O-vec3(GV.x,-.55*s,GV.y);q=vec3(cy*q.x-sy*q.z,q.y,sy*q.x+cy*q.z)/s;vec3 v=vec3(cy*dir.x-sy*dir.z,dir.y,sy*dir.x+cy*dir.z)/s;
 vec3 iv=1./(abs(v)+1e-6)*sign(v+1e-9),bx=vec3(${GIANT_BOX.x},${GIANT_BOX.y1},${GIANT_BOX.z}),lo=(vec3(-bx.x,.4,-bx.z)-q)*iv,hi=(bx-q)*iv,mn=min(lo,hi),mx=max(lo,hi);float t0=max(max(mn.x,mn.y),max(mn.z,0.)),t1=min(min(mx.x,mx.y),min(mx.z,far));if(t0>=t1)return -1.;
 float t=t0,h=1.;for(int j=0;j<steps;j++){h=body(q+v*t);if(h<.0025)break;t+=max(h,.004)*s*.92;if(t>t1)return -1.;}if(h>.03)return -1.;
 vec3 m=q+v*t;vec2 e=vec2(.022,0);vec3 n=normalize(vec3(body(m+e.xyy)-body(m-e.xyy),body(m+e.yxy)-body(m-e.yxy),body(m+e.yyx)-body(m-e.yyx)));
 float gr=fb(m.xy*7.+m.z*5.),fine=fb(m.xy*23.+m.z*17.),crk=abs(fb(m.xy*4.2+m.z*6.+9.)-.5);n=normalize(n+(vec3(gr,fine,gr*fine)-vec3(.5,.5,.25))*.35);
 vec3 L0=vec3(cy*SD.x-sy*SD.z,SD.y+.15,sy*SD.x+cy*SD.z),V=-normalize(v);
 col=vec3(.020,.024,.027)*(.35+gr*1.1)*(.45+.55*clamp(n.y*.5+.6,0.,1.)+.5*max(dot(n,V),0.));col*=mix(.55,1.,smoothstep(.0,.05,crk));
 col+=vec3(.42,.19,.09)*pow(1.-max(dot(n,V),0.),2.6)*max(dot(n,normalize(L0))*.7+.45,0.)*(.4+gr);
 col+=vec3(.05,.045,.045)*max(dot(n,normalize(vec3(-.5,.7,.6))),0.)*(.4+gr);
 vec3 f=vec3(abs(m.x),m.yz);for(int k=0;k<${BITS.length};k++){int i=BI[k];if(i>=M)continue;vec3 z=(f-BC[k])/BR[k];float w=smoothstep(1.5,.75,length(z));if(w<=0.)continue;
  float vein=smoothstep(.075,.0,crk)+.5*smoothstep(.06,.0,abs(fine-.5)),on=K[i].a;vec3 hot=K[i].rgb;
  col+=w*hot*(on*(.34+.30*gr+.5*max(dot(n,V),0.)*.55)+vein*(.05+on*.9))*(1.-H[i].z*.6);}
 col*=mix(.4,1.,smoothstep(.42,.75,m.y));return t;}
#endif
#if SCENE==4
float tw(vec2 p){vec2 u=(p-vec2(${NW[0].toFixed(3)},${NW[1].toFixed(3)}))/vec2(${(SE[0] - NW[0]).toFixed(3)},${(SE[1] - NW[1]).toFixed(3)});if(any(lessThan(u,vec2(0)))||any(greaterThan(u,vec2(1))))return -.12;return textureLod(D,u,0.).r;}
#endif
#if SCENE==1
vec2 crest(int i,float x){return textureLod(D,vec2(x/${RIDGE_SPAN}.+.5,(float(i)+.5)/${RIDGES}.),0.).rg+vec2(float(i)*${RIDGE_UP.toFixed(3)},0);}
#endif
void main(){vec2 u=(gl_FragCoord.xy*2.-R)/R.y;vec3 d=normalize(X*u.x*F+Y*u.y*F-Z);vec3 a;float far=1e3,lan=0.;
#if SCENE==1
 vec3 acc=vec3(0);float tr=1.;
 for(int i=0;i<${RIDGES};i++){float t=(-float(i)*2.1-C.z)/d.z;if(t<=.05)continue;vec3 p=C+d*t;vec2 cr=crest(i,p.x);float dy=cr.x-p.y,px=t*F*2./R.y,al=smoothstep(-px,px,dy)*smoothstep(.5,1.4,C.z+float(i)*2.1);if(al<=0.)continue;
  float gr=fb(vec2(p.x*1.1+float(i)*9.,p.y*2.2+p.x*.5)),near=smoothstep(7.,2.,t);gr=mix(gr,gr*.55+.45*(fb(vec2(p.x*5.+p.y*2.,p.y*11.+float(i)))*.6+fb(p.xy*17.)*.4),near);vec3 c=vec3(.006,.012,.015)*(.55+gr*1.1);
  float sl=crest(i,p.x+.07).x-crest(i,p.x-.07).x;c*=clamp(1.+sl*3.2,.35,2.4);c+=vec3(.05,.036,.03)*exp(-dy*5.)*(.3+gr)*clamp(1.-sl*2.5,.3,2.);
  c+=vec3(1.,.50,.20)*cr.y*(exp(-dy*20.)*1.5+exp(-dy*5.)*.12)*step(p.x,DX+.05);
  for(int k=0;k<M;k++){vec3 q=p-L[k].xyz;c+=vec3(.9,.75,.6)*K[k].rgb*K[k].a*.10*(.4+gr)/(.16+dot(q,q));}
  // 刻在山壁上的紀錄：每三天一格，越久越淡，像被風磨掉；正在看的那一次最大最亮
  float sx=(p.x+${RIDGE_X}.)/${SLOT},sn=floor(sx),cut=0.,lip=0.;vec3 ink=vec3(0);
  float hush=0.;for(int k=0;k<M;k++)if(J[k].w>5.5&&abs(L[k].z+float(i)*2.1)<.4&&L[k].w>.02)hush=max(hush,smoothstep(1.25,.85,abs((sn+.5)*${SLOT}-${RIDGE_X}.-L[k].x)/(L[k].w*.75+${SLOT}*.5)));
  if(sn>=0.&&sn<${SLOTS}.&&hush<1.){vec2 mk=texelFetch(E,ivec2(int(sn),i),0).rg;if(mk.r>.5&&mk.g<=DX+.02){float cx=(sn+.5)*${SLOT}-${RIDGE_X}.,top=min(crest(i,cx).x,min(crest(i,cx-.2).x,crest(i,cx+.2).x))-.07;
   vec2 q=vec2(fract(sx),(top-p.y)/${SLOT});if(q.y>0.&&q.y<1.){vec2 e=vec2(.012,.02),cq=vec2(.086+q.x*.828,.085+q.y*.53);float k=cellAt(mk.r-1.,cq,t,${SLOT}*1.2);cut=k*(1.-hush);lip=(cellAt(mk.r-1.,cq-e,t,${SLOT}*1.2)-k)*(1.-hush);float old=max(DX-cx,0.);if(R.x>R.y){vec2 sc=gl_FragCoord.xy/R;float ui=max(smoothstep(.40,.26,sc.x)*smoothstep(.60,.66,sc.y),smoothstep(.36,.24,sc.y)*smoothstep(.62,.42,sc.x));cut*=1.-.8*ui;lip*=1.-.8*ui;}ink=vec3(1.,.52,.22)*(.05+.42*exp(-old*.42));}}}
  for(int k=0;k<M;k++){if(J[k].w<5.5||abs(L[k].z+float(i)*2.1)>.4||L[k].w<.02)continue;float s=L[k].w,u0=(p.x-L[k].x)/(s*1.5),v0=(L[k].y-p.y)/(s*2.34);if(abs(u0)>.5||v0<0.||v0>1.)continue;
   float show=v0<.64?1.:H[k].y,g=inkAt(k,J[k].z+u0,v0,t,s*1.5)*show;cut=max(cut,g);lip+=(inkAt(k,J[k].z+u0-.012,v0-.012,t,s*1.5)*show-g)*.9;ink=max(ink,K[k].rgb*(.10+K[k].a*1.25)*g);}
  c*=1.-.55*cut;c+=vec3(.05,.035,.026)*max(lip,0.)-c*.6*max(-lip,0.);c+=ink*cut*(.72+.5*gr);
  float mist=smoothstep(.7,3.2,dy)*(.45+.75*fb(vec2(p.x*.25-T*.02+float(i)*3.,p.y*.6)));
  mist*=1.-.8*cut;c=mix(c,vec3(.024,.021,.024),clamp(mist,0.,1.));c=mix(c,vec3(.040,.024,.022),1.-exp(-max(t-9.,0.)*.035));
  acc+=tr*al*c;tr*=1.-al;if(far>900.&&al>.5)far=t;if(tr<.01)break;}
 a=acc+tr*(d.y>-.2?sky(normalize(vec3(d.x,max(d.y,.001),d.z)),1.):vec3(.02,.018,.02));
#else
 if(d.y>=-.0006){a=sky(d,1.);}
 else{float t=-C.y/d.y;far=t;vec3 p=C+d*t;float sh=SH+sin(p.x*.42)*.32+n2(p.xz*.9)*.38+sin(T*.55)*.16;float e=max(.02,t*.003);
  float zSum=0.,zHasSum=0.,zQSum=0.,zMist=0.,zCapBoost=0.,zDark=0.;vec3 zTint=vec3(0.);
  for(int k=0;k<8;k++){
   if(k>=ZN)break;
   vec2 dv=p.xz-ZP[k].xy;float zr=max(ZP[k].z,.5),d2=dot(dv,dv)/(zr*zr);
   if(d2>6.5)continue;
   float wk=exp(-d2*1.25),zq=ZP[k].w,zlit=ZQ[k].x,zhas=ZQ[k].y,dr=sqrt(d2);
   zSum+=wk;
   if(zhas>.5){
    zHasSum+=wk;zQSum+=wk*zq;
    // 高分(0.65..1)亮金平靜水盤；低分(0..0.42)深暗灰霧急浪，同一畫面並排一眼分明
    float hi=smoothstep(.46,.92,zq),lo=smoothstep(.54,.12,zq);
    vec3 hiCol=mix(vec3(.12,.34,.36),vec3(1.18,.68,.20),hi);
    float pool=exp(-d2*1.55)*(.58+.42*zlit);
    float edge=exp(-pow((dr-.78)/.13,2.))*(.24+.28*zlit);
    zTint+=hiCol*(pool*mix(.06,1.15,hi)+edge*mix(.12,.78,hi))*zlit;
    zDark=max(zDark,lo*exp(-d2*1.35)*.62);
    float fNoise=.50+.50*fb(p.xz*.55+vec2(T*.10,-T*.07)+float(k)*3.1);
    zMist=max(zMist,lo*exp(-d2*.85)*fNoise*mix(.62,1.0,lo));
    zCapBoost=max(zCapBoost,lo*exp(-d2*1.15)*1.15);
   }else{
    float ring=exp(-pow((dr-.64)/.10,2.))*(.30+.30*zlit);
    zTint+=vec3(.28,.44,.64)*ring;
   }
  }
  float zAvgQ=zHasSum>.01?zQSum/zHasSum:.5,zBlend=clamp(zHasSum,0.,1.);
  float localW=W*mix(1.,mix(.24,3.4,zAvgQ),zBlend);
  float w0=wave(p.xz);vec3 nn=normalize(vec3(w0-wave(p.xz+vec2(e,0)),e*mix(2.6,9.,smoothstep(6.,45.,t))*localW,w0-wave(p.xz+vec2(0,e))));
  for(int i=0;i<${MAX_RIPPLES};i++){if(G[i].w<=0.)continue;vec2 v=p.xz-G[i].xy;float l=length(v)+1e-3,x=l-G[i].z*1.7;nn.xz+=v/l*sin(x*9.)*exp(-x*x*3.)*G[i].w*exp(-G[i].z*.9);}nn=normalize(nn);
  vec3 r=reflect(d,nn);r.y=abs(r.y)+.004;r=normalize(r);float fr=.04+.96*pow(1.-max(dot(-d,nn),0.),5.),dk=1.;
  for(int i=0;i<M;i++){if(int(J[i].w+.5)!=2||L[i].w<.02)continue;vec3 S3=L[i].w*vec3(1.35,1.5,1.),q=(p-vec3(L[i].x,0,L[i].z))/S3,v=r/S3;float A=dot(v,v),b=dot(q,v),D2=b*b-A*(dot(q,q)-1.);if(D2>0.&&b<0.)dk=min(dk,mix(1.,.3+.4*H[i].z,smoothstep(0.,.35,D2/A)));}
  vec3 seaBase=ATMO2.x>.5?mix(mix(vec3(.004,.020,.054),vec3(.026,.040,.048),ATMO.y),vec3(.004,.026,.036),ATMO.w):vec3(.004,.011,.016);
  seaBase=mix(seaBase,mix(vec3(.010,.016,.024),vec3(.008,.044,.056),zAvgQ),zBlend*.85);
  a=seaBase+sky(r,0.)*fr*mix(.95,mix(.38,1.45,ATMO2.z)*(1.-ATMO.y*.48),ATMO2.x)*mix(1.,mix(.42,1.55,zAvgQ),zBlend)*dk+glow(p,r,.34,1.6)*(.2+fr*.8);
#if SCENE==0
  if(WW>.5){
   vec2 suv=gl_FragCoord.xy/R;
   vec2 wk=nn.xz*vec2(.036,.092)/(1.+t*.10);
   vec3 wm=vec3(0.);float wtw=0.;
   for(int wi=-3;wi<=3;wi++){
    float wgt=exp(-float(wi*wi)*.16);
    wm+=textureLod(WA,suv+wk*(1.+abs(float(wi))*.18)+vec2(0.,float(wi)*.0022),.42).rgb*wgt;
    wtw+=wgt;
   }
   wm=pow(max(wm/wtw,0.),vec3(2.2));
   a+=wm*(.78+.98*fr)*(1.-ATMO.y*.52);
   vec3 wq=textureLod(WB,suv+nn.xz*vec2(.012,.020)/(1.+t*.09),0.).rgb;
   a+=pow(max(wq,0.),vec3(2.2))*(1.-fr*.55)*vec3(.56,.94,1.18)*1.55;
  }
#endif
  if(ZN>0){
   a*=1.-zDark;
   a+=zTint*(.48+.52*fr);
   if(zMist>.01){vec3 zmCol=vec3(.13,.16,.19)*mix(.78,1.15,ATMO.z);a=mix(a,zmCol,clamp(zMist*.82,0.,.72));}
  }
  if(ATMO2.x>.5){
   // 決策水流紋＋高分金色日蝕水路＋覺察清澈深水光＋卡點海霧＋翻面水線光圈
   float nt=smoothstep(.74,1.,ATMO.x);
   float str=smoothstep(.54,.80,fb(vec2(p.x*1.15,p.z*.24+T*(.35+ATMO2.y*1.05))));
   a+=vec3(.30,.18,.07)*str*ATMO2.y*(1.-ATMO.y*.74)*smoothstep(34.,3.5,t)*(1.-ATMO.w*.7)*(1.-nt*.65);
   float sunPath=exp(-pow((r.x/max(-r.z,.08)-SD.x/-SD.z)*mix(5.5,2.4,ATMO.z),2.))*pow(ATMO.z,1.3)*(1.-ATMO.y*.86)*(1.-ATMO.w*.85)*(1.-nt*.75);
   a+=vec3(.62,.32,.09)*sunPath*(.45+.55*fr)*smoothstep(56.,3.,t);
   float clearG=pow(fb(p.xz*.55+vec2(T*.08,-T*.06)),1.8)*ATMO2.z*(1.-ATMO.y*.70)*smoothstep(18.,2.,t);
   a+=vec3(.014,.082,.115)*clearG*(1.-fr*.55);
   if(ATMO.w>.01){
    float cs=pow(fb(p.xz*.7+vec2(T*.15,-T*.1)),2.2);a+=vec3(.08,.22,.26)*cs*ATMO.w*smoothstep(32.,2.5,t);
    for(int i=0;i<M;i++){if(int(J[i].w+.5)!=29)continue;float rr=length(p.xz-L[i].xz),ring=exp(-pow((rr-L[i].w*.88)/(L[i].w*.06),2.));a+=vec3(.62,.94,1.)*ring*.92*ATMO.w;}
   }else{
#if SCENE==0
    // 真立體形體的水面倒影（沿水面反射光線追蹤，受浪與霧影響）
    float rBest=45.;vec3 rHit=vec3(0.);
    for(int i=0;i<M;i++){int shp=int(J[i].w+.5);if(!((shp>=11&&shp<=30&&shp!=29)||shp>=35)||L[i].w<.02)continue;
     vec3 rc;float rt=marchDayOne(p,r,i,shp-10,J[i].x,rBest,16,0.,0.,rc);
     if(rt>0.){rBest=rt;rHit=rc;}}
    if(rBest<44.5)a=mix(a,rHit*(.28+fr*.72),.72*mix(.42,.95,ATMO2.z)*(1.-ATMO.y*.58));
#endif
    // 水流(33)與清澈度(34)的水面有機微光呼吸（無大圓圈瑕疵）
    for(int i=0;i<M;i++){int shp=int(J[i].w+.5);if((shp!=33&&shp!=34)||L[i].w<.02)continue;
     float rr=length(p.xz-L[i].xz)/max(L[i].w,.2),pls=.5+.5*sin(T*1.7+float(i)*1.7),hot=J[i].y>.5?1.9:.82;
     float env=exp(-rr*rr*1.35);
     if(shp==33){
      float flw=smoothstep(.46,.78,fb(vec2(p.x*1.15,p.z*.32+T*.68)));
      a+=vec3(.92,.66,.32)*env*flw*(.20+.22*pls)*hot*smoothstep(24.,2.,t);
     }else{
      float cau=pow(fb(p.xz*1.25+vec2(T*.14,-T*.11)),1.7);
      a+=vec3(.24,.78,.90)*env*cau*(.22+.24*pls)*hot*smoothstep(24.,2.,t);
     }
    }
   }
   float mist=ATMO.y*smoothstep(2.2,14.5,t)*(.52+.48*fb(p.xz*.22+vec2(T*.06,-T*.03)));
   a=mix(a,vec3(.056,.074,.084)*mix(1.,.24,nt)*mix(.82,1.35,ATMO.y),clamp(mist*.95,0.,.92));
  }
  for(int i=0;i<M;i++){if(J[i].w>30.5&&J[i].w<34.5)continue;vec2 q=p.xz-L[i].xz;a+=K[i].rgb*K[i].a*.05*L[i].w/(.12+dot(q,q));}
  float cap=smoothstep(mix(.62,.42,ATMO2.x),.68,fb(p.xz*vec2(.55,1.4)+vec2(T*.14,T*.24)))*(smoothstep(1.75,.22,localW)+zCapBoost*.65)*smoothstep(55.,3.0,t);a+=cap*mix(vec3(.09,.085,.08),vec3(.34,.40,.42),ATMO2.x);
#if SCENE==3
  {vec3 gc;float gt=giant(p,r,60.,26,gc);if(gt>0.)a=mix(a,gc*(.25+fr),.82);
   // 有氧：一圈一圈從腳邊推出去的光
   vec2 gq=p.xz-GV.xy;float gl=length(gq);a+=K[8].rgb*K[8].a*(.10/(.3+gl*gl*.35)+.16*pow(.5+.5*sin(gl*5.-T*1.6),6.)*exp(-gl*.42))*step(8.5,float(M));}
#endif
#if SCENE==4
  {float hh=tw(p.xz);a+=vec3(.10,.13,.13)*smoothstep(-.05,0.,hh)*(.35+.65*n2(p.xz*9.+T*.4))+vec3(.0,.014,.018)*smoothstep(-.12,0.,hh);}
#endif
  float s=smoothstep(sh-.05,sh+.35,p.z);if(s>0.){float gr=n2(p.xz*42.)*.35+n2(p.xz*9.)*.65;vec3 sand=vec3(.010,.008,.007)*(.6+gr*.8);
  for(int i=0;i<M;i++){vec2 q=p.xz-L[i].xz;sand+=vec3(.9,.7,.5)*K[i].rgb*K[i].a*.13*(.5+gr)/(.35+dot(q,q)*1.3);}
  sand=mix(sand,sand*.45+a*.55,smoothstep(sh+1.1,sh,p.z));a=mix(a,sand,s);}
  float foam=smoothstep(.17,0.,abs(p.z-sh-.05))*smoothstep(.38,.75,fb(p.xz*5.+T*.12));a+=foam*vec3(.13,.115,.1);
  if(ATMO2.x>.5){float hz=max(fogAt(max(0.,t-(C.y-3.)*1.6)),smoothstep(26.+C.y*3.,180.+C.y*14.,t));if(hz>.004)a=mix(a,sky(normalize(vec3(d.x,max(d.y,0.)+.002,d.z)),-1.),hz);} // 遠處的水融進天色，海平線不是一刀切
  else a=mix(a,hazeCol(),fogAt(t));}
#endif
#if SCENE==3
 {vec3 gc;float gt=giant(C,d,far,64,gc);if(gt>0.){a=gc;far=gt;lan=1.;}}
#endif
#if SCENE==4
 {float t0=max((.92-C.y)/d.y,0.),t1=min(far,60.);if(d.y<0.&&t0<t1){float st=(t1-t0)/90.,t=t0,pt=t0,got=0.;for(int j=0;j<91;j++){vec3 m=C+d*t;if(m.y<tw(m.xz)){got=1.;break;}pt=t;t+=st;}
  if(got>.5){for(int j=0;j<6;j++){float h=(pt+t)*.5;vec3 m=C+d*h;if(m.y<tw(m.xz))t=h;else pt=h;}
   vec3 m=C+d*t;if(m.y>.001){vec2 e=vec2(.022,0);vec3 n=normalize(vec3(tw(m.xz-e)-tw(m.xz+e),.044,tw(m.xz-e.yx)-tw(m.xz+e.yx)));float gr=fb(m.xz*9.),hi=smoothstep(.12,.6,m.y);
    vec3 col=mix(vec3(.022,.030,.029),vec3(.050,.050,.052),hi)*(.4+gr*1.1)*(.45+.75*max(dot(n,normalize(vec3(-.6,.75,.35))),0.));
    col+=vec3(.30,.14,.065)*max(dot(n,normalize(vec3(SD.x*1.4,.3,SD.z))),0.)*(.3+gr);col+=vec3(.14,.14,.13)*smoothstep(.022,.0,m.y);
    for(int i=0;i<M;i++){if(K[i].a<.01)continue;vec3 q=m-L[i].xyz;float s2=L[i].w*L[i].w,dd=dot(q,q);vec3 hue=mix(K[i].rgb,vec3(.35,.62,.85),H[i].z);
     float nr=PN>0?.22:1.;col+=hue*K[i].a*(.10*exp(-dd/(s2*6.))+.5*nr*exp(-dd/(s2*1.6)));}
    for(int i=0;i<PN;i++){vec3 q=m-PL[i].xyz;float w=abs(PL[i].w);col+=mix(vec3(.35,.62,.85),vec3(1.,.55,.24),step(0.,PL[i].w))*(.05+gr*.3)*w*exp(-dot(q,q)*90.);}
    a=mix(col,hazeCol(),fogAt(t));far=t;lan=.7;}}}
  // 每個縣市一盞燈，立在地面上
  for(int i=0;i<M;i++){if(K[i].a<.01)continue;vec3 w=L[i].xyz+vec3(0,.05,0)-C;float t=dot(w,d);if(t<0.||t>far+.25)continue;vec3 q=w-d*t;float k=dot(q,q)/(L[i].w*L[i].w);a+=mix(vec3(1.,.72,.42),vec3(.42,.68,.92),H[i].z)*K[i].a*(exp(-k*70.)*1.6+exp(-k*9.)*.16)*(PN>0?.0:1.);}
  for(int i=0;i<PN;i++){vec3 w=PL[i].xyz+vec3(0,.02,0)-C;float t=dot(w,d);if(t<0.||t>far+.12)continue;vec3 q=w-d*t;float k=dot(q,q),b=abs(PL[i].w);a+=mix(vec3(.42,.68,.92),vec3(1.,.72,.42),step(0.,PL[i].w))*b*(exp(-k*5200.)*1.8+exp(-k*420.)*.22);}}
#endif
 vec3 lit=vec3(0);
 for(int i=0;i<M;i++){int shp=int(J[i].w+.5);if((shp>=5&&shp<9)||shp==10)continue;vec3 c=L[i].xyz;float s=L[i].w,td=length(c-C),fg=1.-exp(-max(td-14.,0.)*.03);vec2 cd=normalize((C-c).xz);vec3 rt=vec3(cd.y,0,-cd.x);vec3 fogc=mix(hazeCol(),vec3(.05,.06,.075),H[i].z);fg=max(fg,H[i].z*.45);
#if SCENE==0
  if((shp>=11&&shp<=30)||shp>=35){
   if(s<.02)continue;
   int fid=shp-10;
   float dfg=max(fogAt(td),H[i].z*.45);
   if(fid==19){ // 水面倒影：上方今天形體（正立暖金）、水面下當年形體（清晰倒立青金，上下拉開不重疊）
    int todayFid=max(1,int(H[i].y+.5)),pastFid=max(1,int(J[i].x+.5));
    vec3 uc;float ut=marchDayOne(C,d,i,pastFid,0.,120.,36,.72,1.,uc);
    if(ut>0.&&(C+d*ut).y<-.06&&ut<far+16.){a=mix(a,mix(uc,fogc,dfg*.28),.95);}
    vec3 oc;float ot=marchDayOne(C,d,i,todayFid,0.,far,36,0.,-1.,oc);
    if(ot>0.&&(C+d*ot).y>=.04&&ot<far){a=mix(oc,fogc,dfg*.35);far=ot;lan=1.;}
   }else{
    vec3 dc;float dt2=marchDayOne(C,d,i,fid,J[i].x,far,34,0.,0.,dc);
    if(dt2>0.&&dt2<far){a=mix(dc,fogc,dfg*.52);far=dt2;lan=1.;}
   }
   continue;
  }
  if(shp>=31&&shp<=34){ // 環境評分觸點：物體／自然現象本身微微呼吸發亮，不畫外圈大圓環
   if(s<.02)continue;
   float pls=.5+.5*sin(T*1.65+float(i)*1.5),hot=J[i].y>.5?1.:0.;
   if(shp==32){ // 日蝕光環：緊貼日蝕邊緣柔和呼吸，無外圈大圓
    float q=acos(clamp(dot(d,SD),-1.,1.)),r0=mix(.05,mix(.032,.072,ATMO.z),ATMO2.x);
    float glowE=exp(-max(q-r0,0.)*26.)*step(r0,q)*smoothstep(-.14,.0,d.y);
    lit+=K[i].rgb*glowE*mix(.06+.10*pls,.42,hot);
    continue;
   }
   if(shp==31){ // 海霧：有機霧氣柔和微亮呼吸，無圓框邊緣
    vec3 q=c-C;float t=dot(q,d);
    if(t>0.&&t<far+2.){
     float rr=length(q-d*t)/max(s*1.2,.1);
     float wisp=fb(vec2(d.x*7.5+T*.16,d.y*10.-T*.05));
     float soft=exp(-rr*rr*1.85)*smoothstep(.25,.82,wisp);
     lit+=K[i].rgb*soft*mix(.10+.12*pls,.44,hot);
    }
   }
   continue;
  }
#else
  if(shp>=11)continue;
#endif
  if(shp==0){vec3 S3=vec3(s,s*2.1,s),q=(C-c)/S3,v=d/S3;float hy=.56,A=dot(v,v),b=dot(q,v),Dd=b*b-A*(dot(q,q)-1.);if(Dd<=0.)continue;float t=(-b-sqrt(Dd))/A;vec3 m=q+v*t,e;
   if(abs(m.y)<hy){float f=clamp(abs(dot(normalize(m*vec3(1,.3,1)),normalize(v*vec3(1,0,1)))),0.,1.);
    float rib=smoothstep(0.,.10,abs(fract(m.y*7.+.5)-.5)),pap=.9+.1*n2(vec2(atan(m.x,m.z)*9.,m.y*30.));
    float core=exp(-pow((m.y+.16)*2.6,2.))*pow(f,3.);e=K[i].rgb*(.16+.42*f+1.5*core)*mix(.62,1.,rib)*pap*(.2+K[i].a);e+=vec3(1.,.8,.5)*core*.5*K[i].a;
    float pu=J[i].z+atan(dot(m.xz,cd.yx*vec2(1,-1)),dot(m.xz,cd))/1.5;e*=1.-.93*inkAt(i,pu,(hy-m.y)/(2.*hy),t,1.5*s);
    e*=1.-.85*smoothstep(hy-.05,hy-.03,abs(m.y));}
   else{t=(hy*sign(m.y)-q.y)/v.y;m=q+v*t;if(t<0.||length(m.xz)>sqrt(1.-hy*hy))continue;float z=length(m.xz);e=mix(K[i].rgb*vec3(1.,.85,.6)*(1.1-.7*z)*K[i].a,vec3(.03,.018,.012),smoothstep(.7,.74,z));}
   if(t>0.&&t<far){a=mix(e,fogc,fg*.55);far=t;lan=1.;}
  }else if(shp==1){float ct=cos(H[i].x),st=sin(H[i].x);vec3 up=vec3(0,ct,0)+rt*st,rx=rt*ct-vec3(0,st,0),nr=vec3(cd.x,0,cd.y);
   vec3 hc=c-up*s*1.28,q=C-hc;vec3 ql=vec3(dot(q,rx),dot(q,up),dot(q,nr))/vec3(s*1.42,s*.36,s*.5),vl=vec3(dot(d,rx),dot(d,up),dot(d,nr))/vec3(s*1.42,s*.36,s*.5);
   float A=dot(vl,vl),b=dot(ql,vl),Dd=b*b-A*(dot(ql,ql)-1.);
   if(Dd>0.){float t=(-b-sqrt(Dd))/A;vec3 m=ql+vl*t;if(m.y>.1){t=(.1-ql.y)/vl.y;m=ql+vl*t;if(dot(m.xz,m.xz)>.99)t=-1.;}
    if(t>0.&&t<far){vec3 e=vec3(.030,.017,.011)*(.6+n2(vec2(m.x*3.,m.y*22.)))+K[i].rgb*K[i].a*.16*smoothstep(-.7,.1,m.y);e+=K[i].rgb*K[i].a*.45*smoothstep(.05,.1,m.y);a=mix(e,fogc,fg*.55);far=t;lan=.6;}}
   float dn=dot(d,nr);if(abs(dn)>1e-4){float t=dot(c-C,nr)/dn;vec3 p=C+d*t-c;float su=dot(p,rx)/(s*.80),sv=dot(p,up)/(s*1.16);
    
    float seg=fract((sv+1.)*2.5+su*.09),edge=mix(1.,.84,(sv+1.)*.5)-.035*pow(abs(seg-.5)*2.,3.),top=.98-.2*(su*.5+.5);
    if(t>0.&&t<far+s*.6&&abs(su)<.022&&sv>-1.35&&sv<1.1)a=mix(vec3(.03,.018,.012)+K[i].rgb*K[i].a*.05,fogc,fg*.55);
    if(t>0.&&t<far+s*.6&&sv>-.93&&sv<top&&abs(su)<edge){float bat=smoothstep(0.,.05,abs(seg-.5));
     float cr=exp(-(su*su*1.1+pow(sv+.75,2.)*.55));vec3 e=K[i].rgb*(.12+1.05*cr)*(.16+K[i].a)*mix(.6,1.,bat)*(.88+.12*n2(vec2(su*14.,sv*20.)));
     e*=1.-.9*inkAt(i,J[i].z+su*.5,(1.-sv)*.5,t,s*1.6);e*=1.-.55*smoothstep(edge-.06,edge,abs(su));a=mix(e,fogc,fg*.55);far=min(far,t);lan=1.;}}
  }
#if SCENE==0
  else if(shp==9){float ct=cos(H[i].x),st=sin(H[i].x);vec3 up=vec3(0,ct,0)+rt*st,rx=rt*ct-vec3(0,st,0),nr=vec3(cd.x,0,cd.y);float dn=dot(d,nr);if(abs(dn)<1e-4)continue;float t=dot(c-C,nr)/dn;if(t<=0.||t>=far)continue;
   vec3 p=C+d*t-c;float su=dot(p,rx)/s,sv=dot(p,up)/s;if(abs(su)>.8||sv>1.75||sv<-1.)continue;
   // 瓶身＋瓶頸：平滑相接的外形，厚度照圓柱假裝出來
   float w=sv<.55?.62:mix(.62,.19,smoothstep(.55,.98,sv));w*=smoothstep(-.96,-.80,sv)*.12+.88;float px=t*F*2./R.y/s,al=smoothstep(px,-px,abs(su)-w)*step(-.95,sv)*smoothstep(1.36+px,1.36-px,sv);
   float cork=smoothstep(px,-px,abs(su)-.155)*step(1.30,sv)*smoothstep(1.62+px,1.62-px,sv);if(al+cork<.01)continue;
   float r=clamp(abs(su)/w,0.,1.),rim=pow(r,5.);vec3 g=mix(a,vec3(.016,.034,.034),.42)+vec3(.20,.30,.29)*rim*.55+vec3(.9,.85,.75)*.30*smoothstep(.07,.0,abs(su/w+.68))*smoothstep(-.8,-.2,sv)*smoothstep(1.2,.4,sv);
   vec2 pq=vec2(su/.86+.5,(.52-sv)/1.30);if(pq.x>0.&&pq.x<1.&&pq.y>0.&&pq.y<1.){float cr=.62+.38*sqrt(max(1.-pow(su/.46,2.),0.));vec3 e=K[i].rgb*(.30+.55*cr)*(.18+K[i].a)*(.9+.1*n2(vec2(su*22.,sv*30.)));e*=1.-.93*inkAt(i,floor(J[i].z+.5)+pq.x-.5,pq.y,t,s*.86);g=mix(e,g,.10+rim*.6);}
   g=mix(g,vec3(.075,.045,.026)*(.6+.5*(1.-r))+K[i].rgb*K[i].a*.05,cork);a=mix(a,mix(g,fogc,fg*.55),max(al,cork));if(al>.5){far=t;lan=.8;}
  }
  else if(shp==2){vec3 base=vec3(c.x,0.,c.z),q=(C-base)/s,v=d/s,iv=1./(abs(v)+1e-6)*sign(v+1e-9);
   vec3 lo=(vec3(-${LAND_R},-.03,-${LAND_R})-q)*iv,hi=(vec3(${LAND_R},${LAND_H},${LAND_R})-q)*iv,mn=min(lo,hi),mx=max(lo,hi);float t0=max(max(mn.x,mn.y),max(mn.z,0.)),t1=min(min(mx.x,mx.y),min(mx.z,far));if(t0>=t1)continue;
   float t=t0,st=(t1-t0)/42.,got=0.,pt=t0;for(int j=0;j<43;j++){vec3 m=q+v*t;if(m.y<land(i,m.xz)){got=1.;break;}pt=t;t+=st;}
   if(got<.5)continue;for(int j=0;j<6;j++){float h=(pt+t)*.5;vec3 m=q+v*h;if(m.y<land(i,m.xz))t=h;else pt=h;}
   vec3 m=q+v*t;if(m.y<-.02)continue;vec2 e=vec2(.05,0);float hx=land(i,m.xz+e)-land(i,m.xz-e),hz=land(i,m.xz+e.yx)-land(i,m.xz-e.yx);vec3 n=normalize(vec3(-hx,.1,-hz));
   float gr=fb(m.xz*4.5+m.y*vec2(1.,9.)),lay=n2(vec2(m.y*17.+gr*2.,float(i)));vec3 col=vec3(.013,.017,.018)*(.35+gr*1.3)*(.65+.6*lay);
   col*=.55+.75*max(n.y,0.);col+=vec3(.16,.075,.035)*pow(max(dot(n,normalize(vec3(SD.x,.25,SD.z))),0.),2.)*(.4+gr);
   vec3 lp=vec3(cd.x,.75,cd.y)*1.5-m;col+=K[i].rgb*K[i].a*.20*(.3+gr)*max(dot(n,normalize(lp)),0.)/(.5+dot(lp,lp)*.35);
   vec2 wc=m.xz*13.;float win=step(mix(.97,.70,clamp(K[i].a,0.,1.)),h1(floor(wc)+float(i)*3.))*smoothstep(.5,.15,length(fract(wc)-.5))*smoothstep(.42,.1,m.y)*smoothstep(.02,.07,m.y);col+=vec3(1.,.62,.28)*win*(.05+K[i].a)*(1.-H[i].z)*1.35*H[i].x;
   col+=vec3(.12,.11,.10)*smoothstep(.06,0.,m.y)*(.4+n2(m.xz*14.+T*.5));
   // 那件事刻在面向你的崖上：沿視線投上去，岩石的起伏還在，字不會歪
   vec3 nr=vec3(cd.x,0,cd.y);float dn=dot(d,nr);if(dn<-1e-4){float tq=dot(c-C,nr)/dn;vec3 pq=C+d*tq-c;float su=dot(pq,rt)/s,sv=(1.27*s-(C.y+d.y*tq))/(1.55*s);if(abs(su)<.495&&sv>0.&&sv<.64){float k=inkAt(i,J[i].z+su,sv,t,s);col*=1.-.6*k;col+=mix(K[i].rgb*vec3(1.1,1.1,1.05),vec3(.36,.44,.55),H[i].z)*k*(.22+K[i].a*1.15)*(.62+.6*gr);}}
   a=mix(col,fogc,fg*.7);far=t;lan=.6;
  }
#endif
  else if(shp==3||shp==4){float rad=s*(shp==4?mix(.62,.44,clamp((C.y+d.y*td-0.)/(H[i].y*2.),0.,1.)):.66),hh=H[i].y;vec2 q=C.xz-c.xz;float A=dot(d.xz,d.xz),b=dot(q,d.xz),Dd=b*b-A*(dot(q,q)-rad*rad);if(Dd<=0.)continue;
   float t=(-b-sqrt(Dd))/A;vec3 p=C+d*t;vec3 e;float top=c.y+hh,bot=c.y-hh;
   if(p.y>top){if(d.y>=0.)continue;t=(top-C.y)/d.y;p=C+d*t;if(dot(p.xz-c.xz,p.xz-c.xz)>rad*rad)continue;e=vec3(.05,.046,.042)*(.6+fb(p.xz*6.)*.7);}
   else{vec2 m=(p.xz-c.xz)/rad;float f=max(dot(m,cd),0.),gr=fb(vec2(atan(m.x,m.y)*3.,p.y*3.));vec3 st=shp==4?mix(vec3(.085,.074,.064),vec3(.05,.020,.016),step(.5,fract((p.y-bot)*.62))):vec3(.044,.042,.040);e=st*(.3+.75*f)*(.55+gr*.9);
    float g=atan(dot(m,cd.yx*vec2(1,-1)),dot(m,cd))/1.5,cv=(top-.08*s-p.y)/(1.5*rad/.64);e+=K[i].rgb*(.25+K[i].a*1.5)*inkAt(i,J[i].z+g,cv,t,1.5*rad);
    e*=mix(.35,1.,smoothstep(.02,.22,p.y));}
   if(t<=0.||t>=far||p.y<bot)continue;a=mix(e,fogc,fg*.55);far=t;lan=.8;
  }}
 a+=lit+glow(C,d,1.,1.1)*mix(.2,.035,lan);
 if(BP>0.){vec3 w=C-BO;float b=dot(d,BD),dd=dot(d,w),ee=dot(BD,w),den=max(1.-b*b,1e-4);for(int k=0;k<2;k++){float sg=k==0?1.:-1.;float un=max(sg*(ee-b*dd)/den,0.);vec3 pb=BO+BD*sg*un;float t=max(dot(pb-C,d),0.);if(t>far+.3)continue;float di=length(C+d*t-pb),wd=.07+un*.055;a+=vec3(1.,.8,.52)*BP*.34*exp(-di*di/(wd*wd))*exp(-un*.075)*(.75+.25*fb(vec2(un*.5-T*.2,di*4.)));}
  float t=dot(BO-C,d);float q=length(C+d*t-BO);a+=vec3(1.,.84,.6)*BP*exp(-q*q*22.)*step(t,far+.6)*1.3;}
 a*=1.-.17*dot(u*vec2(R.y/R.x,1.),u*vec2(R.y/R.x,1.));a=a*1.35/(1.+a*.75);a=pow(max(a,0.),vec3(1./2.2));a+=(h1(gl_FragCoord.xy+fract(T))-.5)/180.;o=vec4(a,1);}`

/** 星點與連線（SCENE 2）：加法疊在上面，海裡再畫一次倒影 */
export const STAR_VS = `#version 300 es
precision highp float;layout(location=0)in vec3 p;layout(location=1)in vec3 a;uniform mat4 V;uniform float P,T,U;out vec3 v;
void main(){vec3 q=p;if(U<0.){q.y=-q.y;q.x+=sin(T*1.3+p.y*3.)*.12;}gl_Position=V*vec4(q,1);gl_PointSize=min(a.x*P*(U<0.?1.6:1.),140.);v=vec3(a.y*(U<0.?.16:1.)*(.86+.14*sin(T*1.7+p.x*9.+p.y*5.)),a.z,U);}`
export const STAR_FS = `#version 300 es
precision highp float;in vec3 v;out vec4 o;void main(){vec2 q=gl_PointCoord*2.-1.;if(v.z<0.)q.y*=.45;float r=dot(q,q),k=exp(-r*26.)*1.5+exp(-r*5.)*.32+exp(-abs(q.x)*22.)*exp(-abs(q.y)*3.4)*.16+exp(-abs(q.y)*22.)*exp(-abs(q.x)*3.4)*.16;k*=smoothstep(1.,.5,r);o=vec4(mix(vec3(1.,.80,.52),vec3(.66,.80,1.),v.y)*k*v.x,1);}`
export const LINE_FS = `#version 300 es
precision highp float;in vec3 v;out vec4 o;void main(){o=vec4(vec3(1.,.8,.55)*v.x,1);}`

/** 立在水上的發光字（借用思想之海手法，改寫為支援圖集與獨立高解析度聚焦字卡，帶倒影與水波晃動） */
export const WORD_VS = `#version 300 es
precision highp float;
layout(location=0)in vec4 p;
layout(location=1)in vec4 c;
layout(location=2)in vec4 k;
uniform mat4 V;
uniform vec3 X;
uniform float M;
out vec2 u;
out vec4 v;
flat out float id;
void main(){
 vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);
 u=vec2(q.x,1.-q.y);
 id=k.x;
 v=c;
 float w0=p.w,h0=k.z,ct=cos(k.y),st=sin(k.y);
 vec2 l=vec2((q.x-.5)*w0,(q.y-.04)*h0);
 l=vec2(l.x*ct-l.y*st,l.x*st+l.y*ct);
 vec3 wp=p.xyz+X*l.x+vec3(0.,l.y,0.);
 if(M>.5)wp.y=-wp.y;
 gl_Position=V*vec4(wp,1.);
}`

export const WORD_FS = `#version 300 es
precision highp float;
in vec2 u;
in vec4 v;
flat in float id;
uniform sampler2D A;
uniform vec2 G;
uniform vec2 CS;
uniform float L;
out vec4 o;
float at(float lod){
 vec2 uv=(vec2(mod(id,G.x),floor(id/G.x))+clamp(u,.004,.996))/G;
 return textureLod(A,uv,lod).r;
}
void main(){
 vec2 dx=dFdx(u)*CS.x,dy=dFdy(u)*CS.y;
 float lod=max(0.,log2(max(length(dx),length(dy)))-.55);
 float k=at(lod);
 float h=at(min(lod+2.2,3.4))*.68+at(min(lod+3.6,4.6))*.42;
 float edge=smoothstep(0.,.04,u.x)*smoothstep(1.,.96,u.x)*smoothstep(0.,.04,u.y)*smoothstep(1.,.96,u.y);
 h*=edge*mix(1.,.22,L);
 vec3 ink=mix(v.rgb,vec3(1.,.98,.93),.42*(1.-L))*k+v.rgb*h*mix(.15,.26,L);
 float al=clamp(k*.99+h*.78*(1.-L),0.,1.);
 float outA=al*v.a;
 if(outA<.004&&L<.5)discard;
 if(max(ink.r,max(ink.g,ink.b))*v.a<.004&&L>=.5)discard;
 o=vec4(ink*v.a,outA*(1.-L));
}`
