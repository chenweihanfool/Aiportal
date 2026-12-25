// 遊記之海引擎（原生 WebGL2）：海就是介面，相片是立在水面上的發光帆、字立在海上、皆有隨波扭曲的倒影。
// 沿用思想之海（thoughtSea.ts）的水面著色器、倒影緩衝、降畫質與放棄機制、手勢；由 TripStage.tsx 懶載入。
import { isProtectedMediaUrl, thumbOf } from '../AuthImage'
import { clamp, mix } from './types'
import {
  buildTripSea,
  cameraTarget,
  coverPhotoSlots,
  coverPoint,
  coverProgressAtZ,
  coverSky,
  hiResRange,
  isUtilityPhoto,
  mixSky,
  nearestStop,
  photoSlots,
  routeXAtZ,
  skyAt,
  snapStop,
  wordSpot,
  type SkyPalette,
  type TripSeaData,
  type Vec3,
} from '../tripSeaModel'
import type { TripStop } from '../tripStopsModel'

/** 目前場景狀態回報給外層 UI（HTML 操作列與 aria-live） */
export interface TripSeaLook {
  /** 目前停靠的站索引（0 起算）；null＝高處封面或自由航行 */
  stop: number | null
  /** 是否在開場高處封面 */
  cover: boolean
  /** 鏡頭最靠近哪一站（自由航行時同步天數與操作列） */
  near: number
  /** 該站目前的主相片索引 */
  photo: number
  /** 鏡頭是否正在沿航線開往下一站 */
  moving: boolean
}

export interface TripSeaHooks {
  onLook: (l: TripSeaLook) => void
  onFail: (e: unknown) => void
}

export interface TripSeaOptions {
  stops: readonly TripStop[]
  pw: string
  still: boolean
  save: boolean
}

export interface TripSeaScene {
  /** 沿航線開到指定站（0 起算），可指定那站要哪張相片在前 */
  goTo: (stopIndex: number, photoIndex?: number) => void
  /** 回到開場高處封面 */
  goCover: () => void
  /** 上一站（-1）或下一站（+1）；從封面按 +1 進第 1 站，從第 1 站按 -1 回封面 */
  step: (dir: 1 | -1) => void
  /** 鍵盤或按鈕前後推進航行 */
  sail: (by: number) => void
  /** 切換目前站的主相片 */
  pickPhoto: (photoIndex: number) => void
  /** 暫停或恢復繪製（分頁隱藏、抽屜或對話框蓋住時） */
  setPaused: (on: boolean) => void
  /** 釋放所有 WebGL 資源、貼圖、請求與監聽 */
  destroy: () => void
}

const API_BASE = import.meta.env.BASE_URL ?? '/'
const CW = 512, CH = 224
const FONT = '"Noto Sans TC","Noto Sans CJK TC","PingFang TC","Microsoft JhengHei",sans-serif'
const RIPPLES = 12
/** 海面最多算幾個像素（與思想之海一致，確保 144Hz 1.5x 螢幕流暢） */
const WATER_PX = 1.5e6
/** 滾輪或拖曳停手後自動對齊到站的延遲（毫秒） */
const SNAP_DELAY_MS = 350

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

type Rect2 = [number, number, number, number]
const overlaps = (a: Rect2, b: Rect2) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]

// ── 著色器（與思想之海同等級算力：展開 fb、簡化 wave、無多餘貼圖採樣） ──
const LIB = `#version 300 es
precision highp float;
uniform float T,F,US;uniform vec2 R;uniform vec3 C,X,Y,Z,SD,UH,UM,UZ,UG,UF;uniform vec4 G[${RIPPLES}];uniform int GN;
float h1(vec2 p){p=mod(p,256.);p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
float fb(vec2 p){return n2(p)*.5+n2(p*2.1+3.)*.25+n2(p*4.3+7.)*.13+n2(p*8.6)*.07;}
vec3 sky(vec3 d,float disc){
 float y=max(d.y,0.);vec3 a=mix(UH,UM,smoothstep(0.,.22,y));a=mix(a,UZ,smoothstep(.15,.72,y));
 a+=UG*exp(-y*11.5)*(.38+.62*exp(-pow((d.x/max(-d.z,.05)-.48)*1.7,2.)));
 float cl=fb(vec2(d.x/(y+.12)*1.3+T*.004,1./(y+.12)));a*=mix(1.,.48+cl*1.05,smoothstep(.55,.05,y));
 float q=acos(clamp(dot(d,SD),-1.,1.)),r=.05;
 a+=mix(vec3(1.,.62,.34),UG*3.5+vec3(.35,.28,.20),.38)*.16*exp(-max(q-r,0.)*17.)*mix(1.,step(r,q),disc)+disc*vec3(1.,.86,.68)*.78*exp(-abs(q-r)*330.)*(.55+.45*dot(normalize(d-SD+1e-5),normalize(vec3(-.6,.7,0))));
 if(disc>.5&&q<r)a=mix(vec3(.004,.006,.01),a,smoothstep(r-.0015,r,q));
 vec2 g=d.xy/(1.+abs(d.z))*300.;float s=h1(floor(g));
 a+=disc*US*step(.9968,s)*smoothstep(.32,.0,length(fract(g)-.5))*.85*vec3(.82,.87,1.)*(.45+.4*sin(T*1.3+s*900.))*smoothstep(.04,.28,y)*step(r*1.5,q);
 return a;}
`
const FULL = `#version 300 es
void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0,1);}`

// 水面著色器：A＝倒影緩衝；倒影隨波扭曲並在畫面底部平滑壓暗，讓左下操作列清楚可讀（無底板）
const WATER = `${LIB}out vec4 o;uniform sampler2D A;
float wave(vec2 p,float far){
 float t=T*.46;const mat2 m1=mat2(.82,-.57,.57,.82),m2=mat2(.62,.78,-.78,.62);
 vec2 a=m1*(p*.72)+vec2(t*.32,t*.48),b=m2*(p*1.65)-vec2(t*.42,-t*.26);
 float s=(n2(a)*.52+n2(m1*a*2.05+3.1)*.26+n2(m2*a*4.1+7.3)*.13)*.64+n2(b)*.14;
 if(far<26.)s+=n2(m1*a*8.2)*.04+(n2(m2*b*2.08+2.7)*.24+n2(m1*b*4.15+6.1)*.12)*.22+n2(m2*p*4.8+t)*.04;
 return s;}
void main(){
 vec2 u=(gl_FragCoord.xy*2.-R)/R.y,uv=gl_FragCoord.xy/R;vec3 d=normalize(X*u.x*F+Y*u.y*F-Z),a;
 if(d.y>=-.0006)a=sky(d,1.);
 else{
  float t=-C.y/d.y;vec3 p=C+d*t;float e=max(.02,t*.003),w0=wave(p.xz,t);
  vec3 nn=vec3(w0-wave(p.xz+vec2(e,0),t),e*mix(1.95,8.0,smoothstep(6.,46.,t)),w0-wave(p.xz+vec2(0,e),t));nn/=nn.y;
  for(int i=0;i<GN;i++){vec2 v=p.xz-G[i].xy;float l=length(v)+1e-3,x=l-G[i].z*1.5;nn.xz+=v/l*sin(x*9.)*exp(-x*x*3.)*G[i].w*exp(-G[i].z*1.1);}
  vec3 n=normalize(nn),r=reflect(d,n);r.y=abs(r.y)+.004;r=normalize(r);float fr=.04+.96*pow(1.-max(dot(-d,n),0.),5.);
  a=UF*.14+sky(r,0.)*fr*.98;
  // 倒影隨波扭曲（6 次採樣同時抽出散光，不多加貼圖讀取），並越近畫面底部越暗以襯托操作列
  vec2 k=nn.xz*vec2(.046,.13)/(1.+t*.09);vec3 m=vec3(0),glw=vec3(0);float tw=0.;
  for(int i=-2;i<=3;i++){
   float j=float(i)*1.55,w=exp(-j*j*.10);
   vec3 s=textureLod(A,clamp(uv+k*(1.+abs(j)*.22)+vec2(0,j*.0032),0.002,0.998),0.).rgb;
   m+=s*w;tw+=w;if(i==-2||i==3)glw+=s*.5;
  }
  m=pow(m/tw,vec3(1.85));glw=pow(glw,vec3(2.0));
  float botFade=smoothstep(.02,.28,uv.y);
  a+=(m*(1.12+1.32*fr)+glw*(.22+.24*fr))*botFade;
  if(t<40.)a+=smoothstep(.63,.75,fb(p.xz*vec2(.48,1.25)+vec2(T*.11,T*.19)))*smoothstep(40.,8.,t)*vec3(.009,.0085,.008);
  a=mix(a,UF,1.-exp(-max(t-18.,0.)*.019));}
 a*=1.-.16*dot(uv*2.-1.,uv*2.-1.);a=a*1.35/(1.+a*.75);a=pow(max(a,0.),vec3(1./2.2));a+=(h1(gl_FragCoord.xy+fract(T))-.5)/180.;o=vec4(a,1);}`

// 相片帆著色器：底邊沒入水面、交界一道細細亮水線與漣漪、封面提亮、單據降亮、遠處融進海霧
const PHOTO_V = `#version 300 es
precision highp float;
uniform mat4 V;uniform vec3 P,X,F0;uniform vec2 SZ;uniform float TILT,YAW,M;
out vec2 u;out float vd;out vec3 wp;
void main(){
 vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);u=vec2(q.x,1.-q.y);
 float ct=cos(TILT),st=sin(TILT),cy=cos(YAW),sy=sin(YAW);
 vec3 right=normalize(X*cy+F0*sy);
 vec2 l=vec2((q.x-.5)*SZ.x,q.y*SZ.y);
 vec2 r=vec2(l.x*ct-l.y*st,l.x*st+l.y*ct);
 vec3 w=P+right*r.x+vec3(0.,r.y,0.);
 wp=w;
 if(M>.5)w.y=-max(w.y,0.);
 vec4 cp=V*vec4(w,1.);gl_Position=cp;vd=cp.w;}`

const PHOTO_F = `#version 300 es
precision highp float;
in vec2 u;in float vd;in vec3 wp;
uniform sampler2D TX;uniform float A,M,READY,HOT,DIM,COVER,GROUNDED,T;uniform vec3 UF,UG;
out vec4 o;
void main(){
 float ex=smoothstep(0.,.065,u.x)*smoothstep(1.,.935,u.x);
 float waveY=sin(wp.x*3.6+T*2.1+wp.z*1.4)*.018+sin(wp.x*7.8-T*2.9)*.010;
 float ey;
 if(GROUNDED>.5){
  // 底邊真的沒入水面：水面以下平滑裁掉，不浮在空中
  ey=smoothstep(0.,.055,u.y)*(M>.5?smoothstep(0.,.04,wp.y):smoothstep(waveY-.012,waveY+.024,wp.y));
 }else{
  ey=smoothstep(0.,.06,u.y)*smoothstep(1.,.89,u.y);
 }
 float mask=ex*ey;
 if(mask<.004)discard;
 vec3 col;
 if(READY>.5){
  col=texture(TX,u).rgb;
 }else{
  col=mix(vec3(.09,.10,.12),vec3(.24,.18,.14),smoothstep(0.,1.,1.-u.y));
 }
 // 單據／截圖等白底圖片壓暗到約七成；封面模式整體提亮讓 25 張相片清楚可辨
 col*=DIM*mix(1.,1.18,COVER);
 // 遠處受海霧與餘暉影響變暗變暖；走近時（vd < 10）或封面展開時保持清晰辨識度
 float rawFog=clamp(1.-exp(-max(vd-10.,0.)*.036),0.,.82);
 float fog=mix(rawFog,rawFog*.34,COVER);
 vec3 haze=pow(clamp(UF*1.25+UG*.35,0.,1.),vec3(1./2.2));
 col=mix(col,col*vec3(1.06,.88,.74)*.52+haze*.52,fog);
 if(GROUNDED>.5&&M<.5){
  // 相片底邊與水面交界的一道細細亮水線與微微漣漪
  float dy=wp.y-waveY;
  float wl=exp(-pow(dy/.022,2.))*ex*(.72+.28*sin(wp.x*13.+T*3.4));
  float rip=exp(-pow((dy-.055)/.036,2.))*ex*(.45+.55*sin(wp.x*9.-T*2.6));
  vec3 tint=mix(vec3(.92,.82,.66),vec3(1.,.90,.74),COVER);
  col+=(tint*wl*.58+tint*rip*.16)*(1.-fog*.45);
 }
 float a=mask*A;
 if(M>.5){
  float fade=smoothstep(0.,.35,1.-u.y);
  col=mix(col,col*1.08,HOT)*(.78+.18*fade);
  o=vec4(col*a*.86,a);
 }else{
  o=vec4(col*a,a);
 }}`

// 文字著色器（與思想之海同源）
const WORD_V = `#version 300 es
precision highp float;layout(location=0)in vec4 p;layout(location=1)in vec4 c;layout(location=2)in vec2 k;
uniform mat4 V;uniform vec3 X;uniform float M;out vec2 u;out vec4 v;flat out float id;
void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);u=vec2(q.x,1.-q.y);id=k.x;v=c;float s=p.w,ct=cos(k.y),st=sin(k.y);vec2 l=(q-vec2(.5,.06))*vec2(1.,.4375)*s;l=vec2(l.x*ct-l.y*st,l.x*st+l.y*ct);vec3 w=p.xyz+X*l.x+vec3(0,l.y,0);if(M>.5)w.y=-w.y;gl_Position=V*vec4(w,1);}`

const WORD_F = `#version 300 es
precision highp float;in vec2 u;in vec4 v;flat in float id;uniform sampler2D A;uniform float L,K;uniform vec2 N;out vec4 o;
float at(float l){return textureLod(A,(vec2(mod(id,N.x),floor(id/N.x))+clamp(u,.01,.99))/N,max(0.,l-K)).r;}
void main(){vec2 dx=dFdx(u)*512.,dy=dFdy(u)*224.;float l=max(0.,log2(max(length(dx),length(dy)))-.5),k=at(l),h=at(4.5)*.82+at(5.5)*.72;
 h*=smoothstep(0.,.11,u.x)*smoothstep(1.,.89,u.x)*smoothstep(0.,.11,u.y)*mix(1.,.38,L);
 vec3 c=mix(v.rgb,vec3(1.,.96,.88),.32*(1.-L))*k+v.rgb*h*.38;float a=clamp(k*.96+h*.58*(1.-L),0.,1.);o=vec4(c*v.a,a*v.a*(1.-L));}`

// 航線光帶著色器（參考 thoughtSea drawThread）
const LINE_V = `#version 300 es
precision highp float;layout(location=0)in vec4 p;layout(location=1)in vec4 c;uniform mat4 V;out vec4 v;out float s;void main(){gl_Position=V*vec4(p.xyz,1);v=c;s=p.w;}`
const LINE_F = `#version 300 es
precision highp float;in vec4 v;in float s;out vec4 o;void main(){o=vec4(v.rgb*v.a*(exp(-s*s*5.)*.38+exp(-s*s*55.)*.85),0);}`

// ── 字集排版 ──
function wrap(g: CanvasRenderingContext2D, t: string, max: number): string[] {
  const l = ['']
  for (const c of t.match(/[\x21-\x7e]+|[\s\S]/gu) ?? []) {
    const was = l[l.length - 1]!, q = was + c
    if (was && g.measureText(q).width > max) l.push(c.trim())
    else l[l.length - 1] = q
  }
  return l
}

function fitText(g: CanvasRenderingContext2D, t: string, isDay: boolean): { lines: string[]; px: number } {
  const room = CW - 44
  const sizes = isDay ? [46, 40, 34] : [52, 44, 38, 32, 27, 23]
  const maxH = isDay ? 90 : 152
  const maxLines = isDay ? 1 : 4
  for (const px of sizes) {
    g.font = `900 ${px}px ${FONT}`
    let lines = wrap(g, t, room)
    if (lines.length > maxLines || lines.length * px * 1.18 > maxH || lines.some((x) => g.measureText(x).width > CW - 14)) continue
    for (let m = room - 12; m > 130; m -= 12) {
      const q = wrap(g, t, m)
      if (q.length > lines.length || q.some((x) => g.measureText(x).width > room)) break
      lines = q
    }
    return { lines: lines.slice(0, maxLines), px }
  }
  g.font = `900 ${sizes[sizes.length - 1]!}px ${FONT}`
  const lines = wrap(g, t, room).slice(0, maxLines)
  if (lines.length === maxLines) {
    const last = lines[maxLines - 1]!
    if ([...last].length > 14) lines[maxLines - 1] = `${[...last].slice(0, 13).join('')}…`
  }
  return { lines, px: sizes[sizes.length - 1]! }
}

interface Atlas { cols: number; rows: number; scale: number }
function atlasOf(n: number, side: number): Atlas {
  for (const scale of [1, 0.75, 0.5, 0.375, 0.25]) {
    const cols = Math.min(Math.floor(side / (CW * scale)), Math.max(1, Math.floor(8 / scale)))
    const rows = Math.ceil(n / cols)
    if (rows * CH * scale <= side) return { cols, rows: Math.max(1, rows), scale }
  }
  return { cols: Math.max(1, Math.floor(side / 128)), rows: Math.max(1, Math.floor(side / 56)), scale: 0.25 }
}

/** 一張相片的動態狀態與貼圖生命週期 */
interface PhotoItem {
  stopIndex: number
  photoIndex: number
  globalIndex: number
  url: string
  thumbUrl: string
  isUtility: boolean
  aspect: number
  p: Vec3
  scale: number
  yaw: number
  a: number
  grounded: boolean
  thumbTex: WebGLTexture | null
  hiTex: WebGLTexture | null
  thumbLoading: boolean
  hiLoading: boolean
  hiAbort: AbortController | null
  thumbAbort: AbortController | null
  thumbFails: number
  hiFails: number
}

export function createTripSea(
  box: HTMLElement,
  stage: HTMLElement,
  { stops, pw, still, save }: TripSeaOptions,
  hooks: TripSeaHooks,
): TripSeaScene {
  const cv = document.createElement('canvas')
  cv.className = 'ds-gl'; cv.setAttribute('aria-hidden', 'true')
  const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: save ? 'low-power' : 'high-performance' })
  if (!gl) throw new Error('沒有 WebGL2')

  const prog = (vs: string, fs: string) => {
    const p = gl.createProgram()!, at = new Map<string, WebGLUniformLocation | null>()
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src); gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? '著色器編不過')
      gl.attachShader(p, s); gl.deleteShader(s)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) ?? '著色器接不起來')
    return { p, u: (n: string) => { if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n)); return at.get(n)! } }
  }

  const pWater = prog(FULL, WATER)
  const pPhoto = prog(PHOTO_V, PHOTO_F)
  const pWord = prog(WORD_V, WORD_F)
  const pLine = prog(LINE_V, LINE_F)

  const sea: TripSeaData = buildTripSea(stops)
  // 字集項目：前 stops.length 個為每一站的字，後續 sea.days.length 個為換日日期字
  const wordEntries: { text: string; foot: string; isDay: boolean }[] = [
    ...sea.stops.map((s) => ({ text: s.text, foot: s.when, isDay: false })),
    ...sea.days.map((d) => ({ text: d.label, foot: `第 ${d.day} 天`, isDay: true })),
  ]
  const atlas = atlasOf(Math.max(1, wordEntries.length), Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 4096))
  const ink = gl.createTexture()!

  const paintWords = () => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, { cols, rows, scale } = atlas
    c.width = Math.max(1, Math.round(cols * CW * scale))
    c.height = Math.max(1, Math.round(rows * CH * scale))
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height)
    g.scale(scale, scale); g.fillStyle = '#fff'; g.textAlign = 'center'
    wordEntries.forEach((w, i) => {
      const x = ((i % cols) + 0.5) * CW, y = Math.floor(i / cols) * CH
      const { lines, px } = fitText(g, w.text, w.isDay)
      const baseBottom = w.isDay ? y + 148 : y + 168
      lines.forEach((s, k) => g.fillText(s, x, baseBottom - (lines.length - 1 - k) * px * 1.18 - px * 0.1, CW - 14))
      if (w.foot) {
        g.font = `700 ${w.isDay ? 24 : 26}px ${FONT}`
        g.globalAlpha = w.isDay ? 0.68 : 0.85
        g.fillText(w.foot, x, y + (w.isDay ? 186 : 206), CW - 36)
        g.globalAlpha = 1
      }
    })
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ink); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    c.width = 0; need = 4
  }

  // VAO / Buffers / FBOs
  const none = gl.createVertexArray()!
  const wordVao = gl.createVertexArray()!, wordBuf = gl.createBuffer()!
  const lineVao = gl.createVertexArray()!, lineBuf = gl.createBuffer()!
  gl.bindVertexArray(wordVao); gl.bindBuffer(gl.ARRAY_BUFFER, wordBuf)
  for (const [i, n, o] of [[0, 4, 0], [1, 4, 16], [2, 2, 32]] as const) {
    gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, o); gl.vertexAttribDivisor(i, 1)
  }
  gl.bindVertexArray(lineVao); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf)
  for (const [i, o] of [[0, 0], [1, 16]] as const) {
    gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, o)
  }
  gl.bindVertexArray(null)
  const pool = () => ({ tex: gl.createTexture()!, fb: gl.createFramebuffer()! })
  const mirror = pool(), water = pool()

  // ── 相片項目與非同步貼圖管理 ──
  const initRect = box.getBoundingClientRect()
  const initAsp = Math.max(0.42, (initRect.width || innerWidth) / Math.max(1, initRect.height || innerHeight))
  const initCoverSlots = coverPhotoSlots(sea, initAsp)
  const activePhoto = sea.stops.map(() => 0)
  const photos: PhotoItem[] = []
  let gIdx = 0
  sea.stops.forEach((s) => {
    s.stop.photos.forEach((ph, pi) => {
      const cs = initCoverSlots[gIdx]
      const asp = ph.w && ph.h && ph.h > 0 ? clamp(ph.w / ph.h, 0.45, 2.4) : 1.33
      photos.push({
        stopIndex: s.index,
        photoIndex: pi,
        globalIndex: gIdx,
        url: ph.url,
        thumbUrl: ph.thumb ?? thumbOf(ph.url),
        isUtility: isUtilityPhoto(ph.url),
        aspect: asp,
        p: cs ? [cs.x, cs.y, cs.z] : [s.x, -0.08, s.z],
        scale: cs ? cs.scale : 1,
        yaw: cs ? cs.yaw : 0,
        a: 0,
        grounded: true,
        thumbTex: null,
        hiTex: null,
        thumbLoading: false,
        hiLoading: false,
        hiAbort: null,
        thumbAbort: null,
        thumbFails: 0,
        hiFails: 0,
      })
      gIdx++
    })
  })

  const fetchBitmap = async (url: string, signal: AbortSignal): Promise<ImageBitmap> => {
    const target = isProtectedMediaUrl(url) ? `${API_BASE}${url.slice(1)}` : url
    const headers: Record<string, string> = isProtectedMediaUrl(url) && pw ? { 'x-admin-password': pw } : {}
    const res = await fetch(target, { headers, signal })
    if (!res.ok) throw new Error(String(res.status))
    const blob = await res.blob()
    return createImageBitmap(blob)
  }

  const uploadTexture = (bmp: ImageBitmap): WebGLTexture => {
    const tex = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE3)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return tex
  }

  /** 同一張抓不到幾次就算了，不要每換一站又全部重抓 */
  const PHOTO_TRIES = 2
  const loadThumb = (item: PhotoItem) => {
    if (dead || item.thumbTex || item.thumbLoading || item.thumbFails >= PHOTO_TRIES) return
    item.thumbLoading = true
    const ctl = new AbortController()
    item.thumbAbort = ctl
    void fetchBitmap(item.thumbUrl, ctl.signal)
      .then((bmp) => {
        if (dead || ctl.signal.aborted) { bmp.close(); return }
        if (bmp.width > 0 && bmp.height > 0) item.aspect = clamp(bmp.width / bmp.height, 0.45, 2.4)
        item.thumbTex = uploadTexture(bmp)
        bmp.close()
        item.thumbLoading = false
        item.thumbAbort = null
        need = 4
      })
      .catch(() => {
        if (ctl.signal.aborted) return
        item.thumbFails++
        item.thumbLoading = false
        item.thumbAbort = null
      })
  }

  const loadHi = (item: PhotoItem) => {
    if (dead || item.hiTex || item.hiLoading || item.hiFails >= PHOTO_TRIES) return
    if (item.url === item.thumbUrl) { loadThumb(item); return }
    item.hiLoading = true
    const ctl = new AbortController()
    item.hiAbort = ctl
    void fetchBitmap(item.url, ctl.signal)
      .then((bmp) => {
        if (dead || ctl.signal.aborted) { bmp.close(); return }
        if (bmp.width > 0 && bmp.height > 0) item.aspect = clamp(bmp.width / bmp.height, 0.45, 2.4)
        item.hiTex = uploadTexture(bmp)
        bmp.close()
        item.hiLoading = false
        item.hiAbort = null
        need = 4
      })
      .catch(() => {
        if (ctl.signal.aborted) return
        item.hiFails++
        item.hiLoading = false
        item.hiAbort = null
      })
  }

  let lastWindowCenter = -99
  /** 只保留目前站前後約 6 站的大圖；離遠的大圖 gl.deleteTexture 釋放顯存 */
  const syncPhotoTextures = (centerStop: number) => {
    if (centerStop === lastWindowCenter) return
    lastWindowCenter = centerStop
    const [lo, hi] = hiResRange(centerStop, sea.stops.length, 6)
    const [keepLo, keepHi] = hiResRange(centerStop, sea.stops.length, 8)
    const ordered = [...photos].sort((a, b) => Math.abs(a.stopIndex - centerStop) - Math.abs(b.stopIndex - centerStop))
    for (const ph of ordered) {
      loadThumb(ph)
      if (ph.stopIndex >= lo && ph.stopIndex <= hi) {
        loadHi(ph)
      } else if (ph.stopIndex < keepLo || ph.stopIndex > keepHi) {
        if (ph.hiAbort) { ph.hiAbort.abort(); ph.hiAbort = null; ph.hiLoading = false }
        if (ph.hiTex) { gl.deleteTexture(ph.hiTex); ph.hiTex = null }
      }
    }
  }

  // ── 場景狀態 ──
  let w = 1, h = 1, bw = 1, bh = 1, ww = 1, wh = 1, quality = save ? 0.66 : 1
  let need = 4, dead = false, paused = false, raf = 0, t = 0, last = 0, drawn = 0, slow = 0, crawl = 0, busy = 0
  let mode: 'cover' | 'sail' | 'stop' = 'cover'
  let coverBlend = 1
  let selStop: number | null = null
  let nearStop = 0
  let sailZ = sea.stops[0]?.z ?? -5.2
  let sailZTo = sailZ
  let sailDir: -1 | 0 | 1 = 0
  let snapTimer: number | null = null
  /** 沿航線平滑開往目標站的動畫狀態（1.2～2 秒，可隨時被打斷） */
  let travel: { fromCam: Vec3; fromAim: Vec3; fromZ: number; toStop: number; start: number; dur: number } | null = null

  const initGoal = cameraTarget(sea, 'cover', 0, sailZ, initAsp < 0.8)
  let cam: Vec3 = [...initGoal.cam]
  let aim: Vec3 = [...initGoal.aim]
  let fov = initGoal.fov
  let ax: { X: Vec3; Y: Vec3; Z: Vec3 } = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] }
  // 封面一開場就使用傍晚黑金餘暉
  let sky: SkyPalette = coverSky()

  const VP = new Float32Array(16)
  const G = new Float32Array(RIPPLES * 4)
  const wordData = new Float32Array(Math.max(1, wordEntries.length) * 10)
  const routeData = new Float32Array(264 * 16)
  let ripples: { x: number; z: number; t: number; a: number }[] = []
  let lastRipple = 0
  let lastLookKey = ''

  const clearSnap = () => {
    if (snapTimer !== null) { clearTimeout(snapTimer); snapTimer = null }
  }

  const scheduleSnap = () => {
    clearSnap()
    snapTimer = window.setTimeout(() => {
      snapTimer = null
      if (dead || drag || mode !== 'sail' || sea.stops.length === 0) return
      const firstZ = sea.stops[0]!.z
      if (sailZTo > firstZ + 1.4 && sailDir < 0) { goCover(); return }
      const target = snapStop(sea, sailZTo, sailDir)
      if (target >= 0) {
        const dist = Math.abs(sailZ - sea.stops[target]!.z)
        goToInternal(target, undefined, clamp(0.48 + dist * 0.05, 0.48, 0.95))
      }
    }, SNAP_DELAY_MS)
  }

  const notify = () => {
    const pIdx = selStop !== null ? (activePhoto[selStop] ?? 0) : 0
    const key = `${selStop}|${mode === 'cover'}|${nearStop}|${pIdx}|${travel !== null}`
    if (key === lastLookKey) return
    lastLookKey = key
    hooks.onLook({ stop: selStop, cover: mode === 'cover', near: nearStop, photo: pIdx, moving: travel !== null })
  }

  let coverSlotsCache = initCoverSlots
  let coverSlotsAsp = initAsp
  const getCoverSlots = (asp: number) => {
    if (Math.abs(asp - coverSlotsAsp) > 0.01) {
      coverSlotsAsp = asp
      coverSlotsCache = coverPhotoSlots(sea, asp)
    }
    return coverSlotsCache
  }

  const size = () => {
    const r = box.getBoundingClientRect()
    w = Math.max(1, r.width || innerWidth)
    h = Math.max(1, r.height || innerHeight)
    const k = Math.min(devicePixelRatio || 1, 1.5)
    const sea2 = Math.min(1, Math.sqrt(WATER_PX / (w * h * k * k))) * quality
    cv.width = Math.round(w * k); cv.height = Math.round(h * k)
    bw = Math.max(1, cv.width >> 1); bh = Math.max(1, cv.height >> 1)
    ww = Math.max(1, Math.round(cv.width * sea2)); wh = Math.max(1, Math.round(cv.height * sea2))
    for (const [f, fw, fh] of [[mirror, bw, bh], [water, ww, wh]] as const) {
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, f.tex)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) {
        gl.texParameteri(gl.TEXTURE_2D, a, b)
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.tex, 0)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    need = 4
  }

  const project = (p: Vec3): Vec3 | null => {
    const v: Vec3 = [p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]]
    const z = -dot(v, ax.Z)
    return z < 0.35 ? null : [w / 2 + ((dot(v, ax.X) / z / fov) * h) / 2, h / 2 - ((dot(v, ax.Y) / z / fov) * h) / 2, z]
  }
  const onWater = (x: number, y: number): [number, number] | null => {
    const u = ((x * 2 - w) / h) * fov, v = ((h - y * 2) / h) * fov
    const dy = ax.X[1] * u + ax.Y[1] * v - ax.Z[1]
    if (dy > -0.012) return null
    const k = -cam[1] / dy
    const dx = ax.X[0] * u + ax.Y[0] * v - ax.Z[0]
    const dz = ax.X[2] * u + ax.Y[2] * v - ax.Z[2]
    return [cam[0] + dx * k, cam[2] + dz * k]
  }
  const ripple = (x: number, z: number, a: number) => {
    if (!still) ripples = [{ x, z, t, a }, ...ripples].slice(0, RIPPLES)
  }

  /** 依原比例計算相片帆的世界寬高（直式、橫式各保持原比例） */
  const photoDims = (aspect: number, scale: number, narrow: boolean): [number, number] => {
    const base = narrow ? 1.88 : 2.18
    let pw0: number, ph0: number
    if (aspect >= 1) {
      pw0 = clamp(base * Math.sqrt(aspect), 1.5, narrow ? 2.45 : 2.95)
      ph0 = pw0 / aspect
    } else {
      ph0 = clamp(base / Math.sqrt(aspect), 1.5, narrow ? 2.35 : 2.62)
      pw0 = ph0 * aspect
    }
    return [pw0 * scale, ph0 * scale]
  }

  // ── 互動控制 ──
  const goToInternal = (stopIndex: number, photoIndex?: number, customDur?: number) => {
    if (sea.stops.length === 0) return
    clearSnap()
    const idx = clamp(stopIndex, 0, sea.stops.length - 1)
    if (photoIndex !== undefined && photoIndex >= 0 && photoIndex < sea.stops[idx]!.stop.photos.length) {
      activePhoto[idx] = photoIndex
    }
    const target = sea.stops[idx]!
    nearStop = idx
    selStop = idx
    mode = 'stop'
    sailZ = sailZTo = target.z
    sailDir = 0
    syncPhotoTextures(idx)
    if (still) {
      travel = null
      coverBlend = 0
      const g = cameraTarget(sea, 'stop', idx, target.z, w / h < 0.8)
      cam = [...g.cam]; aim = [...g.aim]; fov = g.fov; sky = skyAt(target.hour)
    } else {
      const dist = Math.hypot(cam[0] - target.x, cam[2] - (target.z + 5.2))
      const dur = customDur ?? clamp(1.18 + dist * 0.028, 1.2, 1.95)
      travel = { fromCam: [...cam], fromAim: [...aim], fromZ: cam[2] - 5.2, toStop: idx, start: t, dur }
    }
    ripple(target.x, target.z, 0.75)
    need = 6; notify()
  }

  const goTo = (stopIndex: number, photoIndex?: number) => goToInternal(stopIndex, photoIndex)

  const goCover = () => {
    clearSnap()
    travel = null
    mode = 'cover'
    selStop = null
    sailDir = 0
    sailZ = sailZTo = sea.stops[0]?.z ?? -5.2
    if (still) {
      coverBlend = 1
      const g = cameraTarget(sea, 'cover', 0, sailZ, w / h < 0.8)
      cam = [...g.cam]; aim = [...g.aim]; fov = g.fov; sky = coverSky()
    }
    need = 6; notify()
  }

  const step = (dir: 1 | -1) => {
    if (sea.stops.length === 0) return
    if (mode === 'cover') {
      if (dir > 0) goTo(0)
      return
    }
    const cur = selStop ?? nearStop
    const nextIdx = cur + dir
    if (nextIdx < 0) goCover()
    else if (nextIdx < sea.stops.length) goTo(nextIdx)
  }

  const sailBy = (by: number) => {
    if (sea.stops.length === 0) return
    travel = null
    sailDir = by > 0.001 ? 1 : by < -0.001 ? -1 : sailDir
    if (mode === 'cover') {
      if (by > 0) {
        mode = 'sail'
        selStop = null
        sailZ = sailZTo = clamp((sea.stops[0]?.z ?? -5) - by * 0.6, sea.depth - 1, sea.stops[0]?.z ?? -5)
        scheduleSnap()
      }
    } else {
      mode = 'sail'
      selStop = null
      const minZ = sea.depth - 1.2, maxZ = (sea.stops[0]?.z ?? -5) + 1.8
      const nextZ = sailZTo - by
      if (nextZ > maxZ + 1.0) { goCover(); return }
      sailZTo = clamp(nextZ, minZ, maxZ)
      scheduleSnap()
    }
    need = 6; notify()
  }

  const pickPhoto = (photoIndex: number) => {
    const idx = selStop ?? nearStop
    const st = sea.stops[idx]
    if (!st || photoIndex < 0 || photoIndex >= st.stop.photos.length) return
    activePhoto[idx] = photoIndex
    ripple(st.x, st.z, 0.6)
    need = 6; notify()
  }

  // ── 命中檢測（點相片、點字、點換日日期） ──
  type Hit = { kind: 'photo'; stop: number; photo: number } | { kind: 'word'; stop: number } | { kind: 'day'; stop: number } | null
  const hitTest = (x: number, y: number): Hit => {
    const narrow = w / h < 0.8
    let best: Hit = null, bestZ = Infinity

    // 先測相片帆
    for (const ph of photos) {
      if (ph.a < 0.15) continue
      const [pw0, ph0] = photoDims(ph.aspect, ph.scale, narrow)
      const c = project([ph.p[0], ph.p[1] + ph0 * 0.5, ph.p[2]])
      if (!c || c[2] > 65) continue
      const halfW = ((pw0 * 0.5) / c[2] / fov) * (h / 2)
      const halfH = ((ph0 * 0.5) / c[2] / fov) * (h / 2)
      if (Math.abs(x - c[0]) <= Math.max(24, halfW) && Math.abs(y - c[1]) <= Math.max(24, halfH) && c[2] < bestZ) {
        bestZ = c[2]
        best = { kind: 'photo', stop: ph.stopIndex, photo: ph.photoIndex }
      }
    }

    // 封面模式不命中已淡掉的站字
    if (mode !== 'cover') {
      for (const s of sea.stops) {
        const ws = wordSpot(s, narrow)
        const c = project([ws.p[0], ws.p[1] + ws.size * 0.2, ws.p[2]])
        if (!c || c[2] > 55) continue
        const k = (ws.size / c[2] / fov) * (h / 2)
        if (Math.abs(x - c[0]) <= Math.max(28, k * 0.48) && Math.abs(y - c[1]) <= Math.max(22, k * 0.22) && c[2] < bestZ) {
          bestZ = c[2]
          best = { kind: 'word', stop: s.index }
        }
      }
    }

    // 再測日期字
    const asp = w / Math.max(1, h)
    for (let di = 0; di < sea.days.length; di++) {
      if (mode === 'cover' && di === 0) continue
      const d = sea.days[di]!
      const cpt = coverPoint(coverProgressAtZ(sea, d.z), asp)
      const dx = mix(d.x, cpt.x, coverBlend), dz = mix(d.z, cpt.z, coverBlend)
      const c = project([dx, 0.35, dz])
      if (!c || c[2] > 55) continue
      const k = (2.6 / c[2] / fov) * (h / 2)
      if (Math.abs(x - c[0]) <= Math.max(28, k * 0.46) && Math.abs(y - c[1]) <= Math.max(20, k * 0.2) && c[2] < bestZ) {
        bestZ = c[2]
        best = { kind: 'day', stop: d.stopIndex }
      }
    }
    return best
  }

  // ── 手勢（滑鼠／觸控拖曳、滾輪、點擊） ──
  let drag: { x: number; y: number; fromZ: number; lastY: number; far: number } | null = null
  const onUi = (e: Event) => (e.target as HTMLElement | null)?.closest?.('button,a,input,nav') != null
  const xy = (e: PointerEvent): [number, number] => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || onUi(e)) return
    clearSnap()
    const [x, y] = xy(e)
    drag = { x, y, fromZ: mode === 'cover' ? (sea.stops[0]?.z ?? -5) : sailZTo, lastY: y, far: 0 }
    need = 4
    try { stage.setPointerCapture(e.pointerId) } catch { /* 指標已放開 */ }
  }
  const onMove = (e: PointerEvent) => {
    const [x, y] = xy(e)
    if (!drag && onUi(e)) { stage.style.cursor = ''; return }
    const g = onWater(x, y)
    if (g && t - lastRipple > 0.14) { lastRipple = t; ripple(g[0], g[1], drag ? 0.28 : 0.14) }
    if (!drag) { stage.style.cursor = hitTest(x, y) ? 'pointer' : ''; return }
    drag.far = Math.max(drag.far, Math.hypot(x - drag.x, y - drag.y))
    if (drag.far <= 7) return
    clearSnap()
    travel = null
    mode = 'sail'
    if (selStop !== null) selStop = null
    const stepDy = y - drag.lastY
    if (Math.abs(stepDy) > 0.5) sailDir = stepDy < 0 ? 1 : -1
    drag.lastY = y
    const dy = (y - drag.y) / h
    // 往上滑（dy < 0）往前開向下一站／海平線，往下滑（dy > 0）退回前一站
    const minZ = sea.depth - 1.2, maxZ = (sea.stops[0]?.z ?? -5) + 1.8
    sailZTo = clamp(drag.fromZ + dy * 28, minZ, maxZ)
    need = 4; notify()
  }
  const onUp = (e: PointerEvent) => {
    const d = drag; drag = null
    if (!d) return
    if (d.far > 7) {
      if (mode === 'sail') scheduleSnap()
      return
    }
    const [x, y] = xy(e)
    const hit = hitTest(x, y)
    if (hit?.kind === 'photo') {
      if (mode === 'stop' && selStop === hit.stop) {
        if (activePhoto[hit.stop] !== hit.photo) pickPhoto(hit.photo)
      } else {
        goTo(hit.stop, hit.photo)
      }
    } else if (hit?.kind === 'word' || hit?.kind === 'day') {
      goTo(hit.stop)
    } else {
      const g = onWater(x, y)
      if (g) ripple(g[0], g[1], 0.8)
    }
  }
  const onCancel = () => {
    if (drag && drag.far > 7 && mode === 'sail') scheduleSnap()
    drag = null
  }
  const onWheel = (e: WheelEvent) => {
    if (e.ctrlKey) return
    e.preventDefault()
    const delta = e.deltaY * (e.deltaMode ? 20 : 1) * 0.02
    // 往下滾（delta > 0）往前開向下一站／海平線，往上滾退回前一站或封面
    sailBy(delta)
  }
  const onLost = (e: Event) => { e.preventDefault(); if (!dead) hooks.onFail(new Error('畫面掉線')) }

  // ── 繪製副程式 ──
  const drawRoute = () => {
    if (sea.stops.length === 0) return
    const asp = w / Math.max(1, h)
    const zStart = sea.stops[0]!.z + 2.8
    const zEnd = sea.depth - 1.2
    const progressZ = mode === 'stop' && selStop !== null ? sea.stops[selStop]!.z : sailZ
    const steps = Math.min(240, Math.max(56, sea.stops.length * 10))
    let ptr = 0
    for (let k = 0; k <= steps; k++) {
      const u = k / steps
      const zReg = mix(zStart, zEnd, u)
      const xReg = routeXAtZ(sea, zReg)
      const cpt = coverPoint(u, asp)
      const x = mix(xReg, cpt.x, coverBlend) + (still ? 0 : Math.sin(u * 22 + t * 0.7) * 0.035)
      const z = mix(zReg, cpt.z, coverBlend)
      const d = cam[2] - z
      if (d < 0.8 || d > 95) continue
      const wide = (0.11 + Math.max(0, d) * 0.0062) * mix(1, 1.28, coverBlend)
      const been = coverBlend > 0.5 || z >= progressZ - 0.6
      const fade = clamp((d - 1.2) / 1.6, 0, 1) * Math.exp(-Math.max(d - 24, 0) * 0.03)
      const pulse = still ? 1 : 0.8 + 0.2 * Math.sin(u * 28 - t * 2.4)
      const al = fade * (coverBlend > 0.5 ? 0.68 * pulse : been ? 0.92 * pulse : 0.2)
      const r = been ? 1.0 : 0.72, g = been ? 0.78 : 0.56, b = been ? 0.46 : 0.40
      routeData[ptr++] = x - wide; routeData[ptr++] = 0.018; routeData[ptr++] = z; routeData[ptr++] = -1
      routeData[ptr++] = r; routeData[ptr++] = g; routeData[ptr++] = b; routeData[ptr++] = al
      routeData[ptr++] = x + wide; routeData[ptr++] = 0.018; routeData[ptr++] = z; routeData[ptr++] = 1
      routeData[ptr++] = r; routeData[ptr++] = g; routeData[ptr++] = b; routeData[ptr++] = al
    }
    if (ptr < 16) return
    gl.useProgram(pLine.p); gl.bindVertexArray(lineVao); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf)
    gl.bufferData(gl.ARRAY_BUFFER, routeData.subarray(0, ptr), gl.DYNAMIC_DRAW)
    gl.uniformMatrix4fv(pLine.u('V'), false, VP)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, ptr / 8)
  }

  const drawPhotos = (list: PhotoItem[], flip: boolean, narrow: boolean) => {
    if (list.length === 0) return
    gl.useProgram(pPhoto.p); gl.bindVertexArray(none)
    gl.uniformMatrix4fv(pPhoto.u('V'), false, VP)
    gl.uniform3fv(pPhoto.u('X'), ax.X)
    gl.uniform3fv(pPhoto.u('F0'), ax.Z)
    gl.uniform1f(pPhoto.u('M'), flip ? 1 : 0)
    gl.uniform1f(pPhoto.u('COVER'), coverBlend)
    gl.uniform1f(pPhoto.u('T'), still ? 7 : t)
    gl.uniform3fv(pPhoto.u('UF'), sky.fog)
    gl.uniform3fv(pPhoto.u('UG'), sky.glow)
    gl.uniform1i(pPhoto.u('TX'), 3)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

    for (const ph of list) {
      const [pw0, ph0] = photoDims(ph.aspect, ph.scale, narrow)
      const tex = ph.hiTex ?? ph.thumbTex
      const bob = still ? 0 : Math.sin(t * 0.85 + ph.stopIndex * 1.9 + ph.photoIndex * 2.7) * 0.024
      const tilt = still ? 0 : Math.sin(t * 0.65 + ph.stopIndex * 2.3 + ph.photoIndex * 1.5) * 0.018
      gl.uniform3f(pPhoto.u('P'), ph.p[0], ph.p[1] + bob, ph.p[2])
      gl.uniform2f(pPhoto.u('SZ'), pw0, ph0)
      gl.uniform1f(pPhoto.u('TILT'), tilt)
      gl.uniform1f(pPhoto.u('YAW'), ph.yaw)
      gl.uniform1f(pPhoto.u('A'), ph.a)
      gl.uniform1f(pPhoto.u('READY'), tex ? 1 : 0)
      gl.uniform1f(pPhoto.u('DIM'), ph.isUtility ? 0.7 : 1.0)
      gl.uniform1f(pPhoto.u('GROUNDED'), ph.grounded ? 1 : 0)
      gl.uniform1f(pPhoto.u('HOT'), selStop === ph.stopIndex && activePhoto[ph.stopIndex] === ph.photoIndex ? 1 : 0)
      if (tex) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tex) }
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
  }

  interface WordDrawItem { id: number; p: Vec3; sz: number; col: Vec3; alpha: number; tilt: number }

  const drawWordBatch = (items: WordDrawItem[], flip: boolean, light: boolean) => {
    if (items.length === 0) return
    items.forEach((it, idx) => {
      const k = idx * 10
      wordData[k] = it.p[0]; wordData[k + 1] = it.p[1]; wordData[k + 2] = it.p[2]; wordData[k + 3] = it.sz
      wordData[k + 4] = it.col[0]; wordData[k + 5] = it.col[1]; wordData[k + 6] = it.col[2]; wordData[k + 7] = it.alpha
      wordData[k + 8] = it.id; wordData[k + 9] = it.tilt
    })
    gl.useProgram(pWord.p); gl.bindVertexArray(wordVao); gl.bindBuffer(gl.ARRAY_BUFFER, wordBuf)
    gl.bufferData(gl.ARRAY_BUFFER, wordData, gl.DYNAMIC_DRAW, 0, items.length * 10)
    gl.uniformMatrix4fv(pWord.u('V'), false, VP)
    gl.uniform3fv(pWord.u('X'), ax.X)
    gl.uniform1f(pWord.u('M'), flip ? 1 : 0)
    gl.uniform1f(pWord.u('L'), light ? 1 : 0)
    gl.uniform2f(pWord.u('N'), atlas.cols, atlas.rows)
    gl.uniform1f(pWord.u('K'), -Math.log2(atlas.scale))
    gl.uniform1i(pWord.u('A'), 0)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ink)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, items.length)
  }

  /** 計算某個 3D 文字的畫面投影包圍盒（用於避免遠方相片或日期字壓在目前站文字後方） */
  const wordScreenBox = (p: Vec3, size: number, padX = 0, padY = 0): Rect2 | null => {
    const c = project([p[0], p[1] + size * 0.2, p[2]])
    if (!c) return null
    const k = (size / c[2] / fov) * (h / 2)
    const hw = k * 0.50 + padX
    const hh = k * 0.24 + padY
    return [c[0] - hw, c[1] - hh, c[0] + hw, c[1] + hh]
  }

  /** 計算相片帆的畫面投影包圍盒 */
  const photoScreenBox = (ph: PhotoItem, narrow: boolean): Rect2 | null => {
    const [pw0, ph0] = photoDims(ph.aspect, ph.scale, narrow)
    const c = project([ph.p[0], ph.p[1] + ph0 * 0.5, ph.p[2]])
    if (!c) return null
    const hw = ((pw0 * 0.5) / c[2] / fov) * (h / 2)
    const hh = ((ph0 * 0.5) / c[2] / fov) * (h / 2)
    return [c[0] - hw, c[1] - hh, c[0] + hw, c[1] + hh]
  }

  /** 依 z 由遠到近交錯畫相片與字：確保遠處的字絕不會蓋在近處的相片上 */
  const drawObjectsSorted = (
    visiblePhotos: PhotoItem[],
    visibleWords: WordDrawItem[],
    flip: boolean,
    light: boolean,
    narrow: boolean,
  ) => {
    // 倒影緩衝只畫近處與夠亮的物件，省下大量遠景透明重疊與填充率
    const pList = flip ? visiblePhotos.filter((ph) => cam[2] - ph.p[2] < 34 && ph.a > 0.08) : visiblePhotos
    const wList = flip ? visibleWords.filter((it) => cam[2] - it.p[2] < 30 && it.alpha > 0.08) : visibleWords

    type DrawNode = { z: number; kind: 'p'; item: PhotoItem } | { z: number; kind: 'w'; item: WordDrawItem }
    const nodes: DrawNode[] = [
      ...pList.map((item): DrawNode => ({ z: item.p[2], kind: 'p', item })),
      ...wList.map((item): DrawNode => ({ z: item.p[2], kind: 'w', item })),
    ]
    nodes.sort((a, b) => a.z - b.z)

    let i = 0
    while (i < nodes.length) {
      const kind = nodes[i]!.kind
      if (kind === 'p') {
        const batch: PhotoItem[] = []
        while (i < nodes.length && nodes[i]!.kind === 'p') { batch.push((nodes[i]! as { kind: 'p'; item: PhotoItem }).item); i++ }
        drawPhotos(batch, flip, narrow)
      } else {
        const batch: WordDrawItem[] = []
        while (i < nodes.length && nodes[i]!.kind === 'w') { batch.push((nodes[i]! as { kind: 'w'; item: WordDrawItem }).item); i++ }
        drawWordBatch(batch, flip, light)
      }
    }
  }

  // ── 每一格更新與繪製 ──
  const tick = (dt: number) => {
    const ease = (k: number) => (still ? 1 : 1 - Math.exp(-dt * k))
    const asp = w / Math.max(1, h)
    const narrow = asp < 0.8

    coverBlend = mix(coverBlend, mode === 'cover' ? 1 : 0, ease(4.2))
    if (mode === 'sail') sailZ = mix(sailZ, sailZTo, ease(5.5))

    // 計算鏡頭位置與注視點
    if (travel) {
      const k = clamp((t - travel.start) / travel.dur, 0, 1)
      const e = k * k * (3 - 2 * k)
      const goal = cameraTarget(sea, 'stop', travel.toStop, sea.stops[travel.toStop]!.z, narrow)
      const curZ = mix(travel.fromZ, sea.stops[travel.toStop]!.z, e)
      const routeCurveX = routeXAtZ(sea, curZ)
      const linX = mix(travel.fromCam[0], goal.cam[0], e)
      const arc = Math.sin(e * Math.PI)
      cam = [
        mix(linX, routeCurveX, arc * 0.55),
        mix(travel.fromCam[1], goal.cam[1], e) + arc * 0.5,
        mix(travel.fromCam[2], goal.cam[2], e),
      ]
      aim = [
        mix(travel.fromAim[0], goal.aim[0], e),
        mix(travel.fromAim[1], goal.aim[1], e),
        mix(travel.fromAim[2], goal.aim[2], e),
      ]
      fov = mix(fov, goal.fov, ease(4))
      if (k >= 1) { travel = null; notify() }
    } else {
      const goal = cameraTarget(sea, mode, selStop ?? nearStop, sailZ, narrow)
      const k = ease(3.2)
      cam = [mix(cam[0], goal.cam[0], k), mix(cam[1], goal.cam[1], k), mix(cam[2], goal.cam[2], k)]
      aim = [mix(aim[0], goal.aim[0], k), mix(aim[1], goal.aim[1], k), mix(aim[2], goal.aim[2], k)]
      fov = mix(fov, goal.fov, ease(3.5))
    }

    // 同步目前最靠近的站點、天光與大圖載入窗口
    const focusStop = mode === 'stop' && selStop !== null ? selStop : Math.max(0, nearestStop(sea, cam[2] - 5.2))
    if (focusStop !== nearStop) { nearStop = focusStop; notify() }
    syncPhotoTextures(focusStop)

    // 封面用傍晚黑金餘暉；進入各站後依真實時刻平滑過渡
    const targetSky = mode === 'cover' ? coverSky() : skyAt(sea.stops[focusStop]?.hour ?? 14)
    sky = mixSky(sky, targetSky, ease(2.2))

    // 攝影機正交基底與 VP 矩陣
    const Z = unit([cam[0] - aim[0], cam[1] - aim[1], cam[2] - aim[2]])
    const X = unit(cross([0, 1, 0], Z))
    const Y = cross(Z, X)
    ax = { X, Y, Z }
    const f = 1 / fov, zn = 0.1, zf = 320, A = (zf + zn) / (zn - zf), B = (2 * zf * zn) / (zn - zf)
    const e: Vec3 = [-dot(X, cam), -dot(Y, cam), -dot(Z, cam)]
    for (let c = 0; c < 4; c++) {
      const x = c < 3 ? X[c]! : e[0], y = c < 3 ? Y[c]! : e[1], z = c < 3 ? Z[c]! : e[2]
      VP[c * 4] = (x * f * h) / w; VP[c * 4 + 1] = y * f; VP[c * 4 + 2] = z * A + (c === 3 ? B : 0); VP[c * 4 + 3] = -z
    }

    // 靠近某一站時，算出該站文字的畫面佔位，任何投影重疊到文字後方的其他站相片／字／日期一律淡到看不見
    let curWordBox: Rect2 | null = null
    if (selStop !== null && coverBlend < 0.25) {
      const curS = sea.stops[selStop]!
      const curWs = wordSpot(curS, narrow)
      curWordBox = wordScreenBox(curWs.p, curWs.size, 32, 26)
    }

    // 更新相片位置（封面展開 ↔ 站點排布平滑過渡）與透明度
    const coverSlots = getCoverSlots(asp)
    const slotCache = sea.stops.map((s) => photoSlots(s, s.stop.photos.length, activePhoto[s.index] ?? 0, narrow))
    const visiblePhotos: PhotoItem[] = []
    for (const ph of photos) {
      const sl = slotCache[ph.stopIndex]![ph.photoIndex]!
      const cs = coverSlots[ph.globalIndex]
      const tx = cs ? mix(sl.x, cs.x, coverBlend) : sl.x
      const ty = cs ? mix(sl.y, cs.y, coverBlend) : sl.y
      const tz = cs ? mix(sl.z, cs.z, coverBlend) : sl.z
      const ts = cs ? mix(sl.scale, cs.scale, coverBlend) : sl.scale
      const tyaw = cs ? mix(sl.yaw, cs.yaw, coverBlend) : sl.yaw
      const k = ease(5.5)
      ph.p[0] = mix(ph.p[0], tx, k); ph.p[1] = mix(ph.p[1], ty, k); ph.p[2] = mix(ph.p[2], tz, k)
      ph.scale = mix(ph.scale, ts, k); ph.yaw = mix(ph.yaw, tyaw, k)
      ph.grounded = ph.p[1] <= 0.12

      const d = cam[2] - ph.p[2]
      // 鏡頭近處提早淡出（d < 4.5 開始淡、d < 2.6 全淡），避免經過時糊滿畫面
      const nearFade = clamp((d - 2.6) / 1.9, 0, 1)
      let targetA = d > 2.4 && d < 92 ? nearFade * Math.exp(-Math.max(d - 38, 0) * 0.03) : 0
      if (mode === 'cover') {
        // 封面模式全部 25 張相片清楚呈現
        targetA = d > 2.4 && d < 65 ? nearFade * 0.96 : 0
      } else if (selStop !== null && ph.stopIndex !== selStop) {
        targetA *= 0.34
        if (curWordBox) {
          const pb = photoScreenBox(ph, narrow)
          if (pb && overlaps(pb, curWordBox)) targetA = 0
        }
      } else if (selStop === ph.stopIndex && !sl.isMain) {
        targetA *= 0.80
      }
      ph.a = mix(ph.a, targetA, ease(6.0))
      if (ph.a > 0.015 && d > 2.4 && d < 92) {
        // 畫面外剔除：完全在左右視窗外就不送進 GPU
        const pb = photoScreenBox(ph, narrow)
        if (pb && pb[2] > -40 && pb[0] < w + 40 && pb[3] > -40 && pb[1] < h + 40) visiblePhotos.push(ph)
      }
    }

    // 準備可見文字清單（站字 + 換日日期字），同步套用封面淡出與重疊淡出規則
    const visibleWords: WordDrawItem[] = []
    if (coverBlend < 0.98) {
      const stopWordVis = 1 - coverBlend
      for (const s of sea.stops) {
        const d = cam[2] - s.z
        if (d < 2.5 || d > 68) continue
        const ws = wordSpot(s, narrow)
        const isCur = selStop === s.index
        const bob = still ? 0 : Math.sin(t * 0.78 + s.index * 2.1) * 0.028
        const tilt = still ? 0 : Math.sin(t * 0.58 + s.index * 1.7) * 0.015
        const nearFade = clamp((d - 2.7) / 1.8, 0, 1)
        let alpha = Math.exp(-Math.max(d - 11, 0) * 0.075) * nearFade * stopWordVis
        if (selStop !== null && !isCur) {
          alpha *= 0.10
          if (curWordBox) {
            const wb = wordScreenBox(ws.p, ws.size, 8, 8)
            if (wb && overlaps(wb, curWordBox)) alpha = 0
          }
        }
        if (alpha < 0.015) continue
        const wb = wordScreenBox(ws.p, ws.size)
        if (!wb || wb[2] < -40 || wb[0] > w + 40) continue
        const col: Vec3 = isCur ? [1.05, 0.93, 0.75] : s.hasPhotos ? [0.95, 0.80, 0.60] : [1.04, 0.86, 0.56]
        visibleWords.push({ id: s.index, p: [ws.p[0], ws.p[1] + bob, ws.p[2]], sz: ws.size, col, alpha, tilt })
      }
    }
    sea.days.forEach((day, di) => {
      const cpt = coverPoint(coverProgressAtZ(sea, day.z), asp)
      const dx = mix(day.x, cpt.x, coverBlend)
      const dz = mix(day.z, cpt.z, coverBlend)
      const d = cam[2] - dz
      if (d < 2.5 || d > 78) return
      const bob = still ? 0 : Math.sin(t * 0.6 + di * 3.1) * 0.022
      const nearFade = clamp((d - 2.7) / 1.8, 0, 1)
      let alpha = Math.exp(-Math.max(d - 16, 0) * 0.048) * nearFade
      if (mode === 'cover') {
        // 封面只留換日的日期字（第 2 天起）
        alpha *= di === 0 ? 0 : 0.90
      } else if (selStop !== null) {
        alpha *= 0.24
        if (curWordBox) {
          const db = wordScreenBox([dx, 0.08, dz], narrow ? 2.3 : 2.85, 16, 16)
          if (db && overlaps(db, curWordBox)) alpha = 0
        }
      }
      if (alpha < 0.015) return
      const sz = narrow ? 2.25 : 2.85
      const db = wordScreenBox([dx, 0.08, dz], sz)
      if (!db || db[2] < -40 || db[0] > w + 40) return
      visibleWords.push({ id: sea.stops.length + di, p: [dx, 0.10 + bob, dz], sz, col: [0.94, 0.78, 0.54], alpha, tilt: 0 })
    })

    // 1. 畫倒影緩衝（只畫近處與夠亮的物件）
    gl.bindFramebuffer(gl.FRAMEBUFFER, mirror.fb)
    gl.viewport(0, 0, bw, bh)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    drawObjectsSorted(visiblePhotos, visibleWords, true, true, narrow)

    // 2. 畫天空與海面（含倒影扭曲、底部壓暗、日蝕、星星、漣漪）
    gl.bindFramebuffer(gl.FRAMEBUFFER, water.fb)
    gl.viewport(0, 0, ww, wh)
    gl.disable(gl.BLEND)
    gl.useProgram(pWater.p); gl.bindVertexArray(none)
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mirror.tex)
    ripples = ripples.filter((r) => t - r.t < 4)
    ripples.forEach((r, i) => G.set([r.x, r.z, t - r.t, r.a], i * 4))
    const u = pWater.u
    gl.uniform1i(u('A'), 1)
    gl.uniform4fv(u('G'), G); gl.uniform1i(u('GN'), ripples.length)
    gl.uniform1f(u('T'), still ? 7 : t); gl.uniform1f(u('F'), fov); gl.uniform1f(u('US'), sky.stars)
    gl.uniform2f(u('R'), ww, wh)
    gl.uniform3fv(u('C'), cam); gl.uniform3fv(u('X'), X); gl.uniform3fv(u('Y'), Y); gl.uniform3fv(u('Z'), Z)
    gl.uniform3fv(u('SD'), unit([0.48, sky.sunY, -1]))
    gl.uniform3fv(u('UH'), sky.horizon); gl.uniform3fv(u('UM'), sky.mid); gl.uniform3fv(u('UZ'), sky.zenith)
    gl.uniform3fv(u('UG'), sky.glow); gl.uniform3fv(u('UF'), sky.fog)
    gl.drawArrays(gl.TRIANGLES, 0, 3)

    // 3. 把海面 blit 到主畫布，再疊上蜿蜒航線、正立相片與發光字
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, water.fb)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null)
    gl.blitFramebuffer(0, 0, ww, wh, 0, 0, cv.width, cv.height, gl.COLOR_BUFFER_BIT, gl.LINEAR)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, cv.width, cv.height)

    drawRoute()
    drawObjectsSorted(visiblePhotos, visibleWords, false, false, narrow)
  }

  const loop = (now: number) => {
    if (dead) return
    raf = requestAnimationFrame(loop)
    if (need > 0) busy = now + 2600
    const calm = save || (now > busy && !travel && !drag)
    if (paused || document.hidden || (still && need <= 0) || (calm && now - drawn < 30)) return
    need--; drawn = now
    const real = last ? now - last : 16; last = now
    const dt = Math.min(0.05, real / 1000); t += dt
    // 效能保護：太慢先降水面解析度，縮到底仍卡頓就退回 TripWalk
    if (!still && !calm && t > 3 && real < 1000) {
      slow = real > 36 ? slow + 1 : Math.max(0, slow - 1)
      crawl = real > 160 ? crawl + 1 : 0
      if (slow > 70 && quality > 0.5) { quality *= 0.8; slow = 0; size() }
      else if (crawl > 40) { hooks.onFail(new Error('遊記之海太慢了')); return }
    }
    try { tick(dt) } catch (e) { hooks.onFail(e) }
  }

  // 初始化
  box.prepend(cv)
  paintWords()
  size()
  syncPhotoTextures(0)
  notify()

  if (document.fonts && document.fonts.status !== 'loaded') {
    document.fonts.ready.then(() => { if (!dead) paintWords() }).catch(() => {})
  }
  const watch = new ResizeObserver(() => { if (!dead) size() })
  watch.observe(box)
  const onVis = () => { last = 0; need = 4 }
  document.addEventListener('visibilitychange', onVis)
  const listeners: [string, (e: never) => void][] = [
    ['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onCancel],
  ]
  listeners.forEach(([k, f]) => stage.addEventListener(k, f as EventListener))
  stage.addEventListener('wheel', onWheel, { passive: false })
  cv.addEventListener('webglcontextlost', onLost)
  raf = requestAnimationFrame(loop)

  return {
    goTo,
    goCover,
    step,
    sail: sailBy,
    pickPhoto,
    setPaused: (on) => { paused = on; last = 0; need = 4 },
    destroy: () => {
      dead = true
      clearSnap()
      cancelAnimationFrame(raf)
      watch.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      listeners.forEach(([k, f]) => stage.removeEventListener(k, f as EventListener))
      stage.removeEventListener('wheel', onWheel)
      cv.removeEventListener('webglcontextlost', onLost)
      stage.style.cursor = ''
      for (const ph of photos) {
        ph.thumbAbort?.abort()
        ph.hiAbort?.abort()
        if (ph.thumbTex) gl.deleteTexture(ph.thumbTex)
        if (ph.hiTex) gl.deleteTexture(ph.hiTex)
      }
      gl.deleteTexture(ink)
      gl.deleteTexture(mirror.tex); gl.deleteFramebuffer(mirror.fb)
      gl.deleteTexture(water.tex); gl.deleteFramebuffer(water.fb)
      gl.deleteBuffer(wordBuf); gl.deleteBuffer(lineBuf)
      gl.deleteVertexArray(none); gl.deleteVertexArray(wordVao); gl.deleteVertexArray(lineVao)
      gl.deleteProgram(pWater.p); gl.deleteProgram(pPhoto.p); gl.deleteProgram(pWord.p); gl.deleteProgram(pLine.p)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
      cv.remove()
    },
  }
}
