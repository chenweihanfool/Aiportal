// 立體首頁的著色器（5.6.0）。原生 WebGL2，沒有函式庫；由 horizonScene.ts 編譯。
// sky 天空與日蝕／ter 山脊／num 大數字／sea 海面與水中文字／rip 水波／pts 光塵／beam 光束／camp 光點／dn、up、ray、fin 後製。
/* eslint-disable */
const lib=`#version 300 es
precision highp float;precision highp sampler2D;
uniform mat4 VP;uniform vec3 cam,S;uniform float t,scan,grow,mir,H,mn,snk,foa,hx,foc[6];uniform vec4 ry[3];uniform vec2 res;
const vec3 gold=vec3(1.,.56,.24);const float R=.082;
float hs(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.+p.y*91.7);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return ns(p)*.5+ns(p*2.1+7.)*.27+ns(p*4.3+3.)*.15+ns(p*8.9)*.08;}
vec3 haze(vec3 d){float c=max(dot(normalize(vec3(d.x,.03,d.z)),normalize(vec3(S.x,.03,S.z))),0.);return vec3(.0065,.0175,.0265)+vec3(.80,.31,.10)*pow(c,34.)*.25+vec3(.13,.055,.04)*pow(c,7.)*.34;}
vec3 sky(vec3 d){float up=max(d.y,0.),c=dot(d,S),an=acos(clamp(c,-1.,1.));
vec3 col=mix(vec3(.0045,.011,.019),vec3(.0012,.002,.006),smoothstep(0.,.55,up));col=mix(col,haze(d),exp(-up*10.));
vec3 X=normalize(cross(vec3(0,1,0),S)),Y=cross(S,X);vec2 e=vec2(dot(d,X),dot(d,Y));vec2 q=e/max(length(e),.0001);float r=an/R;
if(c>0.){float ray=ns(q*4.+11.+t*.02)*.5+ns(q*13.+3.)*.3+ns(q*31.)*.2;float eq=.55+.75*pow(abs(dot(q,normalize(vec2(1.,.35)))),2.);
float o=step(1.,r);r=max(r,1.);col+=o*(vec3(1.,.70,.44)*pow(r,-6.)*.42+vec3(1.,.60,.34)*pow(r,-2.15)*pow(ray*1.75,3.6)*eq*.25+gold*pow(r,-2.)*.03);}
for(int i=0;i<3;i++){float cr=q.x*ry[i].y-q.y*ry[i].x;col+=step(1.,an/R)*step(0.,dot(q,ry[i].xy))*step(0.,c)*vec3(1.,.72,.42)*exp(-cr*cr*r*r*520.)*exp(-(r-1.)/ry[i].z)*ry[i].w;}
float cl=0.;if(d.y>0.){vec2 u=d.xz/(d.y+.09);cl=smoothstep(.43,.8,fb(u*vec2(.55,1.05)+vec2(t*.012,0.)))*smoothstep(.0,.06,up)*exp(-up*3.6);}
if(d.y>.02){vec2 g=vec2(atan(d.z,d.x)*110.,d.y*125.);vec2 id=floor(g);float s=hs(id);vec2 o=vec2(hs(id+3.),hs(id+7.))*.6+.2;float l=length(fract(g)-o);col+=vec3(.75,.88,1.)*step(.955,s)*exp(-l*l*160.)*(.15+pow(fract(s*77.),5.)*1.6)*smoothstep(.03,.25,up)*(.7+.3*sin(t*1.7+s*999.))*step(1.6,an/R);}
col=mix(col,vec3(.006,.011,.016)+vec3(.85,.40,.17)*pow(max(c,0.),40.)*.34+vec3(.035,.03,.034)*pow(max(c,0.),5.),cl*.8);
col=mix(col,vec3(1.,.74,.46)*1.9,smoothstep(1.,.985,an/R));
col+=vec3(1.,.80,.58)*exp(-abs(an-R)*330.)*(.55+.95*smoothstep(-.4,1.,dot(q,normalize(vec2(-.8,-.6)))));
vec2 dm=e-vec2(-.0656,-.0492);float l=length(dm);col+=vec3(1.,.86,.66)*(exp(-l*230.)*5.+exp(-l*60.)*.18);if(c>0.){float am=length(e-vec2(.8,.6)*mn*R)/(R*1.012);col=mix(col,vec3(.0012,.0017,.0025)+vec3(.010,.0065,.004)*smoothstep(.55,1.,am),smoothstep(1.,.985,am));}col=mix(col,haze(d),exp(-up*30.));return col;}
`
const tri='void main(){vec2 q=vec2((gl_VertexID<<1)&2,gl_VertexID&2);u=q;gl_Position=vec4(q*2.-1.,mir>9.?0.:1.,1.);}',post='#version 300 es\nprecision highp float;uniform sampler2D a,b,c;uniform vec2 px,sun;uniform float k,t,ex;in vec2 u;out vec4 o;'
export const SHADERS: Record<string, [string, string]> = {sky:[lib+'out vec2 u;'+tri,lib+`in vec2 u;out vec4 o;uniform vec3 bx,by,bz;uniform vec2 ta;void main(){vec2 q=u*2.-1.;vec3 d=normalize(bx*q.x*ta.x+by*q.y*ta.y-bz);if(mir>.5)d.y=-d.y;o=vec4(d.y<0.?haze(d):sky(d),1.);}`],
ter:[lib+`in vec4 p;in vec4 dn;in vec3 co;out vec3 w,n,c;out float al;float fw(float z){float f=0.;for(int k=0;k<6;k++){float d=(z-(float(k)-2.5)*1.3)/.7;f=max(f,foc[k]*exp(-d*d*d*d));}return f;}
void main(){float G=grow*mix(1.,.04+.96*fw(p.y),snk);float h=p.w+p.z*G;w=vec3(p.x,h,p.y);n=vec3(-dn.x*G-dn.z,1.,-dn.y*G-dn.w);c=co;al=clamp(p.z*2.,0.,1.);vec3 q=w;if(mir>.5)q.y=-q.y;gl_Position=VP*vec4(q,1.);}`,lib+`in vec3 w,n,c;in float al;out vec4 o;
void main(){if(w.y<-.02)discard;float D=length(cam-w);vec3 e=(cam-w)/D;vec2 bp=w.xz*7.+w.y*3.;float b0=fb(bp),bx=fb(bp+vec2(.2,0.))-b0,bz=fb(bp+vec2(0.,.2))-b0;vec3 N=normalize(normalize(n)+vec3(bx,0.,bz)*-2.6*exp(-D*.05));
float nv=max(dot(N,e),0.),nl=max(dot(N,S),0.);vec3 hh=normalize(e+S);float sp=pow(max(dot(N,hh),0.),38.)*1.15+pow(max(dot(N,hh),0.),260.)*3.5;
vec3 col=vec3(.0035,.0048,.0065)+vec3(.010,.018,.026)*(.35+.65*N.y)+gold*nl*.055+vec3(1.,.66,.38)*sp*smoothstep(-.05,.25,dot(normalize(n),S))*.5;
float toS=pow(max(dot(-e,S),0.),3.);col+=mix(vec3(.02,.05,.07),vec3(1.,.50,.22)*1.5,toS)*pow(1.-nv,4.)*.42;
float y=w.y*8.,f=fwidth(y),y5=y/5.,f5=fwidth(y5);float ln=(1.-smoothstep(0.,1.2,abs(fract(y-.5)-.5)/max(f,1e-4)))*smoothstep(.7,.15,f),mj=(1.-smoothstep(0.,1.7,abs(fract(y5-.5)-.5)/max(f5,1e-4)))*smoothstep(.7,.15,f5);
float rec=smoothstep(-13.,0.,w.x);vec3 lc=mix(vec3(.10,.15,.18),c,al);float top=smoothstep(.3,2.6,w.y);
col+=lc*(ln*.16+mj*.85)*mix(.25,(.3+1.1*top)*mix(.35,1.,rec),al)*exp(-D*.035);col+=c*al*top*top*.035;
float fz=0.;for(int k=0;k<6;k++){float d=(w.z-(float(k)-2.5)*1.3)/.62;fz=max(fz,foc[k]*exp(-d*d*d*d));}col*=mix(1.,.42+.75*fz,foa);col+=c*(ln*.25+mj*.8+.05*top)*fz*foa*al;float sh=abs(w.x-hx);col+=(c*.6+vec3(.5,.42,.32))*(exp(-sh*sh*5200.)*2.2+exp(-sh*sh*40.)*.07)*fz*foa*al;
float sd=abs(w.x-scan);col+=vec3(1.,.80,.55)*(exp(-sd*sd*1500.)*5.+exp(-sd*sd*14.)*.07)*al;
float fog=1.-exp(-D*D*.0011);o=vec4(mix(col,haze(-e),fog),0.);}`],
num:[lib+`uniform vec3 at,ex,ey;out vec2 u;void main(){vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1);u=k;vec3 w=at+ex*(k.x-.5)+ey*k.y;if(mir>.5)w.y=-w.y;gl_Position=VP*vec4(w,1.);}`,lib+`uniform sampler2D a;uniform float k;in vec2 u;out vec4 o;void main(){float m=texture(a,vec2(u.x,1.-u.y)).r;vec3 c=mix(vec3(.75,.62,.52),vec3(1.05,1.,.94),smoothstep(0.,.7,u.y));o=vec4(c*.95,m*k*smoothstep(-.02,.28,u.y));}`],
sea:[lib+`in vec4 p;out vec3 w;out float h;void main(){w=vec3(p.x,0.,p.y);h=p.w+p.z*grow;gl_Position=VP*vec4(w,1.);}`,lib+`uniform sampler2D a,rip,txt;uniform vec4 ic[10],ia[10],rc,rv[8],tb[4];uniform vec3 hc[8];uniform float rough;in vec3 w;in float h;out vec4 o;
vec2 gr(vec2 p){float e=.18,c=ns(p);return vec2(ns(p+vec2(e,0.))-c,ns(p+vec2(0.,e))-c)/e;}
void main(){float D=length(cam-w);vec3 e=(cam-w)/D;vec2 p=w.xz;float nr=exp(-D*.03);vec2 g=gr(p*1.1+vec2(t*.22,t*.1))*.045+gr(p*3.1-vec2(t*.3,-t*.21))*.04+gr(p*8.3+vec2(t*.5,t*.33))*.035*nr+gr(p*21.+t*.7)*.03*nr;
g*=rough;vec2 px=dFdx(p),py=dFdy(p);float calm=0.;for(int i=0;i<10;i++){if(ia[i].w<.004)continue;vec2 q=p-ic[i].xy,R=ia[i].xy;vec2 k=abs(vec2(dot(q,R)/ic[i].z,dot(q,vec2(R.y,-R.x))/ic[i].w));calm=max(calm,ia[i].w*smoothstep(1.25,.5,k.x)*smoothstep(1.7,.45,k.y)*(1.-ia[i].z*.35));}
g*=1.-.72*calm;
if(rc.w>.5){vec2 ru=(p-rc.xy)/rc.z+.5,E=vec2(1./256.,0.);if(all(greaterThan(ru,vec2(.01)))&&all(lessThan(ru,vec2(.99))))g+=vec2(texture(rip,ru+E).r-texture(rip,ru-E).r,texture(rip,ru+E.yx).r-texture(rip,ru-E.yx).r)*(128./rc.z);}
vec3 N=normalize(vec3(-g.x,1.,-g.y));float F=.025+.975*pow(1.-max(dot(e,N),0.),5.);vec2 uv=gl_FragCoord.xy/res;vec3 rf=texture(a,clamp(uv+vec2(g.x*.55,g.y*.9)*(.25+.75*nr),.002,.998)).rgb;
vec3 col=vec3(.0015,.0045,.0065)+min(rf,vec3(6.))*(.16+.84*F);
vec3 r=reflect(-e,N);float s=max(dot(r,S),0.);vec2 hz=normalize(S.xz);float al=max(dot(normalize(-e.xz),hz),0.);
float sp=pow(ns(p*34.+t*1.3)*ns(p*51.-t*1.1),5.)*46.;col+=vec3(1.,.66,.36)*(pow(s,160.)*.42+pow(s,42.)*.045+pow(s,70.)*sp*.95*nr)*(1.-calm);col+=vec3(1.,.55,.26)*pow(al,420.)*.05*smoothstep(7.,22.,D);
float dp=-h;float f=fwidth(dp*16.);float ln=(1.-smoothstep(0.,1.3,abs(fract(dp*16.-.5-t*.05)-.5)/max(f,1e-4)))*smoothstep(.6,.1,f);col+=vec3(.42,.60,.66)*ln*exp(-dp*9.)*.22*step(0.,dp);col+=vec3(.8,.85,.85)*exp(-max(dp,0.)*70.)*.10*(h>0.?1.-snk:1.);
col=mix(col,vec3(.0035,.0085,.0115)+min(rf,vec3(.5))*.05,calm*.86);
vec3 tc=vec3(0.);for(int i=0;i<10;i++){float A=ia[i].w;if(A<.004)continue;float d=ia[i].z;vec2 R=ia[i].xy,Fw=vec2(R.y,-R.x),q=p+g*(.10+d*.75)-ic[i].xy;vec2 k=vec2(dot(q,R)/ic[i].z,dot(q,Fw)/ic[i].w);if(abs(k.x)>.99||abs(k.y)>.97)continue;
vec2 uv=vec2(k.x*.5+.5,(float(i)+.5-k.y*.5)/10.);float b=.75+d*2.4;vec2 gx=vec2(dot(px,R)/ic[i].z*.5,-dot(px,Fw)/ic[i].w/20.)*b,gy=vec2(dot(py,R)/ic[i].z*.5,-dot(py,Fw)/ic[i].w/20.)*b;float m=textureGrad(txt,uv,gx,gy).r;
tc+=mix(vec3(1.05,.99,.90),vec3(.30,.62,.68),smoothstep(0.,.75,d))*m*A*mix(1.15,.42,d)*(1.+dot(g,vec2(1.6)));}
// 時間之河：光點串成一條路，碎在波紋上
vec2 wq=p+g*.9;vec3 way=vec3(0.),core=vec3(0.);for(int i=0;i<7;i++){float A=min(rv[i].z,rv[i+1].z);if(A<.01)continue;vec2 v=rv[i+1].xy-rv[i].xy,u=wq-rv[i].xy;float k=clamp(dot(u,v)/max(dot(v,v),1e-5),0.,1.),dd=length(u-v*k),wd=.05+D*.006;vec3 hu=mix(hc[i],hc[i+1],k);way=max(way,hu*A*exp(-dd*dd/(wd*wd*14.)));core=max(core,hu*A*exp(-dd*dd/(wd*wd)));}
vec2 o0=mix(rv[0].xy,rv[1].xy,.95);for(int i=0;i<4;i++){float A=tb[i].z;if(A<.01)continue;vec2 v=tb[i].xy-o0,u=wq-o0;float k=clamp(dot(u,v)/max(dot(v,v),1e-5),0.,1.),dd=length(u-v*k-vec2(0.,sin(k*3.14)*.12)),wd=.018+D*.003;core=max(core,hc[1]*A*.8*(.3+.7*k)*exp(-dd*dd/(wd*wd)));}
float gl2=.35+1.3*pow(ns(p*vec2(9.,9.)+vec2(0.,t*.9)),2.);tc+=(way*.055+core*.34*gl2)*(1.-calm*.75);
o=vec4(mix(col,haze(-e),1.-exp(-D*D*.00042))+tc,0.);}`],
rip:['#version 300 es\nout vec2 u;'+tri.replace('mir>9.?0.:1.','0.'),`#version 300 es
precision highp float;uniform sampler2D a;uniform vec2 px;uniform vec4 dr[8];in vec2 u;out vec4 o;void main(){vec2 c=texture(a,u).rg;vec2 x=vec2(px.x,0.),y=vec2(0.,px.y);float s=(texture(a,u+x).r+texture(a,u-x).r+texture(a,u+y).r+texture(a,u-y).r)*.5-c.g;s=mix(s,c.r,.02)*.986;for(int i=0;i<8;i++){vec2 d=(u-dr[i].xy)/dr[i].w;s-=dr[i].z*exp(-dot(d,d));}vec2 b=min(u,1.-u);o=vec4(s*smoothstep(0.,.06,min(b.x,b.y)),c.r,0.,1.);}`],
pts:[lib+`in vec4 p;out vec4 c;void main(){float r=fract(p.w+t*(.012+p.z*.02));vec3 w;
if(p.z<.45){w=vec3(p.x*13.-13.,.2+r*4.2,(p.y-.5)*8.);w.x+=sin(t*.17+p.w*40.)*.4;c=vec4(1.,.80,.58,(1.-r)*r*3.);}
else{float s=r;vec2 d=normalize(S.xz);vec2 q=d*s*s*46.+vec2(-d.y,d.x)*(p.y-.5)*(1.2+s*3.);w=vec3(q.x,.12+p.x*p.x*(.5+s*1.6),q.y-1.);c=vec4(1.,.70,.42,smoothstep(0.,.08,s)*smoothstep(1.,.7,s)*1.7);}
if(mir>.5)w.y=-w.y;gl_Position=VP*vec4(w,1.);gl_PointSize=clamp(H*(.007+.017*p.w*p.w)/gl_Position.w,1.,H*.016);}`,lib+`in vec4 c;out vec4 o;void main(){float r=length(gl_PointCoord-.5)*2.;o=vec4(c.rgb*c.a*exp(-r*r*5.)*1.4,0.);}`],
beam:[lib+`uniform vec3 at,bx,up;uniform float k;out vec2 u;void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);u=q;vec3 w=at+bx*(q.x-.5)*.5+up*q.y*k;if(mir>.5)w.y=-w.y;gl_Position=VP*vec4(w,1.);}`,lib+`in vec2 u;out vec4 o;uniform vec3 tint;uniform float fl;void main(){float d=abs(u.x-.5)*2.;float v=pow(clamp(1.-u.y,0.,1.),1.4);if(fl>.5){float a=fract(log2(u.y*24.+1.)*1.1+t*.55);v=(.30+1.5*pow(a,5.))*smoothstep(1.,.7,u.y);}o=vec4(tint*(exp(-d*d*900.)*3.+exp(-d*d*22.)*.09)*v,0.);}`],
camp:[lib+`uniform vec3 at;uniform float k;void main(){vec3 w=at;if(mir>.5)w.y=-w.y;gl_Position=VP*vec4(w,1.);gl_PointSize=clamp(H*.34*(.6+k*.5)/gl_Position.w,5.,H*.06);}`,lib+`uniform vec3 tint;uniform float k;out vec4 o;void main(){float d=length(gl_PointCoord-.5)*2.;o=vec4(tint*(exp(-d*d*60.)*5.+exp(-d*d*7.)*.22)*smoothstep(1.,.7,d)*k,0.);}`],
dn:['#version 300 es\nout vec2 u;'+tri.replace('mir>9.?0.:1.','0.'),post+`void main(){vec3 s=texture(a,u).rgb*.25;for(int i=0;i<4;i++){vec2 d=vec2(i&1,i>>1)*2.-1.;s+=texture(a,u+d*px).rgb*.1875;}o=vec4(min(s,vec3(24.)),1.);}`],
up:['#version 300 es\nout vec2 u;'+tri.replace('mir>9.?0.:1.','0.'),post+`void main(){vec3 s=vec3(0.);for(int i=0;i<9;i++){vec2 d=vec2(i%3,i/3)-1.;s+=texture(a,u+d*px*1.1).rgb*(2.-abs(d.x))*(2.-abs(d.y))/16.;}o=vec4(s*k,1.);}`],
ray:['#version 300 es\nout vec2 u;'+tri.replace('mir>9.?0.:1.','0.'),post+`float h(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5);}void main(){vec2 d=(sun-u)/44.*.92;vec2 p=u+d*h(gl_FragCoord.xy);vec3 s=vec3(0.);float w=1.;for(int i=0;i<44;i++){vec4 q=texture(a,p);s+=min(q.rgb,vec3(2.5))*q.a*w;w*=.965;p+=d;}o=vec4(s/44.*k,1.);}`],
fin:['#version 300 es\nout vec2 u;'+tri.replace('mir>9.?0.:1.','0.'),post+`float h(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5);}void main(){vec2 q=u-.5;float r=dot(q,q);vec2 s=q*r*.006;vec3 x=vec3(texture(a,u+s).r,texture(a,u).g,texture(a,u-s).b);
x+=texture(b,u).rgb*.022+texture(c,u).rgb*.15;x*=ex*(1.-r*1.05)*1.12;x=max(x-.0016,0.);x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);x=pow(clamp(x,0.,1.),vec3(1./2.2));x=mix(x,x*vec3(.97,1.01,1.04),1.-smoothstep(0.,.5,x.g));x+=(h(gl_FragCoord.xy+fract(t)*91.)-.5)*.028;o=vec4(x,1.);}`]}
