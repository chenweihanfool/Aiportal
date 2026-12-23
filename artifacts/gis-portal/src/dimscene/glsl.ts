// 面向場景的著色器：一個全螢幕片段著色器畫完天空、日蝕、海（或群山）與所有東西；燈的倒影是沿反射方向真的算出來的。
// SCENE 0＝海、1＝群山、2＝星空下的靜海、3＝海裡的石像、4＝海上的台灣。物件：0 燈籠、1 船、2 島、3 石柱、4 燈塔、5 只有標籤、6 刻在山壁上的光。
import { GIANT_BOX, REGIONS } from './giant'
import { LAND_H, LAND_R } from './land'
import { toScene, TW_BOX } from './taiwan'
import { RIDGES, RIDGE_SPAN, RIDGE_UP, RIDGE_X, SLOT, SLOTS } from './ridge'

export const MAX_THINGS = 22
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
uniform vec2 R;uniform float T,F,W,SH,BP;uniform vec3 C,X,Y,Z,SD,BO,BD;uniform int M;
uniform vec4 L[N],K[N],J[N],H[N],G[${MAX_RIPPLES}];uniform sampler2D Q,D,E;uniform float DX;uniform vec4 GV;uniform highp sampler3D B;uniform vec4 PL[24];uniform int PN;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
float fb(vec2 p){return n2(p)*.5+n2(p*2.1+3.)*.25+n2(p*4.3+7.)*.13+n2(p*8.6)*.07;}
const vec3 HAZE=vec3(.03,.0165,.0165);
float fogAt(float t){return 1.-exp(-max(t-16.,0.)*.022);}
vec3 sky(vec3 d,float disc){float y=max(d.y,0.);
 vec3 a=mix(vec3(.034,.017,.017),vec3(.0045,.0105,.018),smoothstep(0.,.22,y));a=mix(a,vec3(.0012,.0028,.0055),smoothstep(.15,.7,y));
 a+=vec3(.085,.036,.016)*exp(-y*13.)*(.35+.65*exp(-pow((d.x/max(-d.z,.05)-SD.x/-SD.z)*1.7,2.)));
 float cl=fb(vec2(d.x/(y+.12)*1.3+T*.004,1./(y+.12)));a*=mix(1.,.45+cl*1.1,smoothstep(.55,.05,y));
#if SCENE==2
 float mw=dot(d,normalize(vec3(.45,.75,.5)));a+=vec3(.012,.014,.022)*exp(-mw*mw*26.)*(.4+fb(d.xy*7.)*1.4)*smoothstep(.02,.3,y);
#endif
 float q=acos(clamp(dot(d,SD),-1.,1.)),r=.05;
 a+=vec3(1.,.62,.34)*.15*exp(-max(q-r,0.)*17.)*mix(1.,step(r,q),disc)+disc*vec3(1.,.86,.68)*.8*exp(-abs(q-r)*330.)*(.55+.45*dot(normalize(d-SD+1e-5),normalize(vec3(-.6,.7,0))));
 if(disc>.5&&q<r)a=mix(vec3(.004,.006,.01),a,smoothstep(r-.0015,r,q));
 vec2 g=d.xy/(1.+abs(d.z))*300.;float s=h1(floor(g));a+=disc*step(.9972,s)*smoothstep(.32,.0,length(fract(g)-.5))*.75*vec3(.8,.85,1.)*(.4+.4*sin(T*1.3+s*900.))*smoothstep(.04,.3,y)*step(r*1.5,q);return a;}
float wave(vec2 p){float t=T*.5;return fb(p*.75+vec2(t*.35,t*.5))*.62+fb(p*1.9-vec2(t*.5,-t*.3))*.24+n2(p*5.2+t)*.05;}
vec3 glow(vec3 O,vec3 d,float sy,float w){vec3 a=vec3(0);for(int i=0;i<M;i++){if(K[i].a<.004||(J[i].w>5.5&&J[i].w<6.5))continue;vec3 q=L[i].xyz+vec3(0,H[i].w,0)-O;float t=dot(q,d);if(t<0.)continue;vec3 e=q-d*t;e.y*=sy;float s=L[i].w,k=dot(e,e)/(s*s);a+=K[i].rgb*K[i].a*(exp(-k*w)+.055/(1.+k*1.4));}return a;}
float cellAt(float ce,vec2 c,float t,float wide){vec2 uv=(vec2(mod(ce,${cols}.),floor(ce/${cols}.))+clamp(c,vec2(.004,.003),vec2(.996,.997)))/vec2(${cols}.,${rows}.);
 float ld=log2(max(1.,2.*F*t/R.y*${cell}./wide));return textureLod(Q,uv,max(0.,ld-.6)).r;}
float inkAt(int i,float u,float v,float t,float wide){float id=floor(u+.5);if(id<0.||id>=J[i].y||v<0.||v>1.)return 0.;return cellAt(J[i].x+id,vec2(fract(u+.5),v),t,wide);}
#if SCENE==0
float land(int i,vec2 q){vec2 v=clamp(q/${(LAND_R * 2).toFixed(2)}+.5,.012,.988);return textureLod(D,vec2((float(i)+v.x)/${MAX_THINGS}.,v.y),0.).r;}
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
  float w0=wave(p.xz);vec3 nn=normalize(vec3(w0-wave(p.xz+vec2(e,0)),e*mix(2.6,9.,smoothstep(6.,45.,t))*W,w0-wave(p.xz+vec2(0,e))));
  for(int i=0;i<${MAX_RIPPLES};i++){if(G[i].w<=0.)continue;vec2 v=p.xz-G[i].xy;float l=length(v)+1e-3,x=l-G[i].z*1.7;nn.xz+=v/l*sin(x*9.)*exp(-x*x*3.)*G[i].w*exp(-G[i].z*.9);}nn=normalize(nn);
  vec3 r=reflect(d,nn);r.y=abs(r.y)+.004;r=normalize(r);float fr=.04+.96*pow(1.-max(dot(-d,nn),0.),5.),dk=1.;
  for(int i=0;i<M;i++){if(int(J[i].w+.5)!=2||L[i].w<.02)continue;vec3 S3=L[i].w*vec3(1.35,1.5,1.),q=(p-vec3(L[i].x,0,L[i].z))/S3,v=r/S3;float A=dot(v,v),b=dot(q,v),D2=b*b-A*(dot(q,q)-1.);if(D2>0.&&b<0.)dk=min(dk,mix(1.,.3+.4*H[i].z,smoothstep(0.,.35,D2/A)));}
  a=vec3(.004,.011,.016)+sky(r,0.)*fr*.95*dk+glow(p,r,.34,1.6)*(.2+fr*.8);
  for(int i=0;i<M;i++){vec2 q=p.xz-L[i].xz;a+=K[i].rgb*K[i].a*.05*L[i].w/(.12+dot(q,q));}
  float cap=smoothstep(.62,.74,fb(p.xz*vec2(.5,1.3)+vec2(T*.12,T*.2)))*smoothstep(1.,.45,W)*smoothstep(40.,8.,t);a+=cap*vec3(.09,.085,.08);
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
  a=mix(a,HAZE,fogAt(t));}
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
    a=mix(col,HAZE,fogAt(t));far=t;lan=.7;}}}
  // 每個縣市一盞燈，立在地面上
  for(int i=0;i<M;i++){if(K[i].a<.01)continue;vec3 w=L[i].xyz+vec3(0,.05,0)-C;float t=dot(w,d);if(t<0.||t>far+.25)continue;vec3 q=w-d*t;float k=dot(q,q)/(L[i].w*L[i].w);a+=mix(vec3(1.,.72,.42),vec3(.42,.68,.92),H[i].z)*K[i].a*(exp(-k*70.)*1.6+exp(-k*9.)*.16)*(PN>0?.0:1.);}
  for(int i=0;i<PN;i++){vec3 w=PL[i].xyz+vec3(0,.02,0)-C;float t=dot(w,d);if(t<0.||t>far+.12)continue;vec3 q=w-d*t;float k=dot(q,q),b=abs(PL[i].w);a+=mix(vec3(.42,.68,.92),vec3(1.,.72,.42),step(0.,PL[i].w))*b*(exp(-k*5200.)*1.8+exp(-k*420.)*.22);}}
#endif
 vec3 lit=vec3(0);
 for(int i=0;i<M;i++){int shp=int(J[i].w+.5);if(shp>=5&&shp!=9)continue;vec3 c=L[i].xyz;float s=L[i].w,td=length(c-C),fg=1.-exp(-max(td-14.,0.)*.03);vec2 cd=normalize((C-c).xz);vec3 rt=vec3(cd.y,0,-cd.x);vec3 fogc=mix(HAZE,vec3(.05,.06,.075),H[i].z);fg=max(fg,H[i].z*.45);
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
