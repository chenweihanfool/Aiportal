// 思想之海的引擎（6.6.0）：每個想法是立在海上的字，水面有它的倒影；做成的發金光、還沒動手的隨浪漂、放下的沉在水裡。
// 同一個念頭回來過：一道浪從第一次想到的地方推到下一次。由 ThoughtStage.tsx 懶載入；位置與文字由 thoughtSeaModel.ts 決定。
import type { OriginKey } from '../thoughtModel'
import { fresh, inMode, seaAgo, seaDate, seaSpots, type Sea, type SeaMode, type SeaSpots } from '../thoughtSeaModel'

/** 正在看哪一個；屬於某條念頭時，是第幾條的第幾次；moving＝浪正在推向下一次 */
export interface SeaLook { word: number | null; thread: number | null; step: number; moving: boolean }
export interface SeaHooks { onLook: (l: SeaLook) => void; onWhen: (text: string) => void; onFail: (e: unknown) => void }
export interface SeaOptions { sea: Sea; still: boolean; save: boolean; /** 開場從最早的想法一路開回今天 */ intro: boolean }
export interface SeaParts { box: HTMLElement; stage: HTMLElement; /** 海平線上的來源，一個子元素一個 */ lanes: HTMLElement; note: HTMLElement; head: HTMLElement; foot: HTMLElement }
export interface ThoughtSeaScene {
  show: (mode: SeaMode, from: OriginKey | null) => void
  open: (word: number) => void
  next: () => void
  again: () => void
  leave: () => void
  /** 鍵盤：換上一個、下一個；往過去、往現在開 */
  step: (dir: 1 | -1) => void
  sail: (by: number) => void
  setPaused: (on: boolean) => void
  destroy: () => void
}

type V3 = [number, number, number]
interface Body { p: V3; a: number; lift: number; size: number; tilt: number; hot: number }

const CW = 512, CH = 192, FONT = '"Noto Sans TC","Noto Sans CJK TC","PingFang TC","Microsoft JhengHei",sans-serif', RIPPLES = 12
/** 海面最多算幾個像素：再大的螢幕也不多算，字另外畫在上面、照樣清楚 */
const WATER_PX = 1.5e6
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x)), mix = (a: number, b: number, k: number) => a + (b - a) * k
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

// ── 著色器 ──
const LIB = `#version 300 es
precision highp float;
uniform float T,F,SW,SA,SH;uniform vec2 R;uniform vec3 C,X,Y,Z;uniform vec4 G[${RIPPLES}];uniform int GN;
const vec3 SD=normalize(vec3(.5,.135,-1.));
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
float fb(vec2 p){return n2(p)*.5+n2(p*2.1+3.)*.25+n2(p*4.3+7.)*.13+n2(p*8.6)*.07;}
vec3 sky(vec3 d,float disc){
 float y=max(d.y,0.);vec3 a=mix(vec3(.034,.017,.017),vec3(.0045,.0105,.018),smoothstep(0.,.22,y));a=mix(a,vec3(.0012,.0028,.0055),smoothstep(.15,.7,y));
 a+=vec3(.085,.036,.016)*exp(-y*13.)*(.35+.65*exp(-pow((d.x/max(-d.z,.05)-.5)*1.7,2.)));
 float cl=fb(vec2(d.x/(y+.12)*1.3+T*.004,1./(y+.12)));a*=mix(1.,.45+cl*1.1,smoothstep(.55,.05,y));
 float q=acos(clamp(dot(d,SD),-1.,1.)),r=.05;
 a+=vec3(1.,.62,.34)*.15*exp(-max(q-r,0.)*17.)*mix(1.,step(r,q),disc)+disc*vec3(1.,.86,.68)*.8*exp(-abs(q-r)*330.)*(.55+.45*dot(normalize(d-SD+1e-5),normalize(vec3(-.6,.7,0))));
 if(disc>.5&&q<r)a=mix(vec3(.004,.006,.01),a,smoothstep(r-.0015,r,q));
 vec2 g=d.xy/(1.+abs(d.z))*300.;float s=h1(floor(g));
 a+=disc*step(.9972,s)*smoothstep(.32,.0,length(fract(g)-.5))*.75*vec3(.8,.85,1.)*(.4+.4*sin(T*1.3+s*900.))*smoothstep(.04,.3,y)*step(r*1.5,q);
 return a;}
`
const FULL = `#version 300 es
void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0,1);}`
// A＝字的倒影、B＝沉在水裡的字；SW／SA＝推念頭那道浪走到哪、多高；G＝手划出來的漣漪
const WATER = `${LIB}out vec4 o;uniform sampler2D A,B;
// 遠處看不到細浪，就不算
float wave(vec2 p,float far){float t=T*.5;vec2 a=p*.75+vec2(t*.35,t*.5),b=p*1.9-vec2(t*.5,-t*.3);float s=(n2(a)*.5+n2(a*2.1+3.)*.25+n2(a*4.3+7.)*.13)*.62+n2(b)*.12;
 if(far<26.)s+=n2(a*8.6)*.043+(n2(b*2.1+3.)*.25+n2(b*4.3+7.)*.13)*.24+n2(p*5.2+t)*.05;return s;}
float swell(vec2 p){float x=p.y-SW+sin(p.x*.35+1.)*.5+n2(vec2(p.x*.6,T*.4))*.5;return SA*(exp(-x*x*(x>0.?2.2:.45))-.25*exp(-pow(x-1.6,2.)));}
void main(){
 vec2 u=(gl_FragCoord.xy*2.-R)/R.y,uv=gl_FragCoord.xy/R;vec3 d=normalize(X*u.x*F+Y*u.y*F-Z),a;
 if(d.y>=-.0006)a=sky(d,1.);
 else{
  float t=-C.y/d.y;vec3 p=C+d*t;float e=max(.02,t*.003),w0=wave(p.xz,t);
  vec3 nn=vec3(w0-wave(p.xz+vec2(e,0),t),e*mix(1.9,8.,smoothstep(6.,45.,t)),w0-wave(p.xz+vec2(0,e),t));nn/=nn.y;
  float s0=0.;if(SA>.004&&abs(p.z-SW)<8.){s0=swell(p.xz);nn.xz+=vec2(s0-swell(p.xz+vec2(.08,0)),s0-swell(p.xz+vec2(0,.08)))/.08*.75;}
  for(int i=0;i<GN;i++){vec2 v=p.xz-G[i].xy;float l=length(v)+1e-3,x=l-G[i].z*1.5;nn.xz+=v/l*sin(x*9.)*exp(-x*x*3.)*G[i].w*exp(-G[i].z*1.1);}
  vec3 n=normalize(nn),r=reflect(d,n);r.y=abs(r.y)+.004;r=normalize(r);float fr=.04+.96*pow(1.-max(dot(-d,n),0.),5.);
  a=vec3(.004,.011,.016)+sky(r,0.)*fr*.95;
  vec2 k=nn.xz*vec2(.045,.13)/(1.+t*.10);vec3 m=vec3(0);float tw=0.;
  for(int i=-2;i<=3;i++){float j=float(i)*1.6,w=exp(-j*j*.09);m+=textureLod(A,uv+k*(1.+abs(j)*.22)+vec2(0,j*.0032),0.).rgb*w;tw+=w;}
  m=pow(m/tw,vec3(2.));a+=m*(1.5+1.6*fr);
  vec3 q=textureLod(B,uv+nn.xz*vec2(.020,.036)/(1.+t*.09),0.).rgb;a+=pow(q,vec3(2.))*(1.-fr)*vec3(.6,.95,1.15)*1.25;
  float cr=smoothstep(.45,.95,s0/max(SA,.01))*SA;
  if(cr>0.)a+=cr*(vec3(.05,.034,.02)+smoothstep(.50,.72,fb(p.xz*vec2(2.6,7.)+vec2(T*.2,-T*.5)))*smoothstep(.6,1.,s0/max(SA,.01))*vec3(.50,.42,.33));
  if(t<40.)a+=smoothstep(.62,.74,fb(p.xz*vec2(.5,1.3)+vec2(T*.12,T*.2)))*smoothstep(40.,8.,t)*vec3(.010,.009,.008);
  if(p.z>SH-1.3){float sh=SH+sin(p.x*.42)*.32+n2(p.xz*.9)*.38+sin(T*.55)*.16,s=smoothstep(sh-.05,sh+.35,p.z);
  if(s>0.){float gr=n2(p.xz*42.)*.35+n2(p.xz*9.)*.65;vec3 sand=vec3(.010,.008,.007)*(.6+gr*.8);sand=mix(sand,sand*.45+a*.55,smoothstep(sh+1.1,sh,p.z));a=mix(a,sand,s);}
  a+=smoothstep(.17,0.,abs(p.z-sh-.05))*smoothstep(.38,.75,fb(p.xz*5.+T*.12))*vec3(.13,.115,.1);}
  a=mix(a,vec3(.03,.0165,.0165),1.-exp(-max(t-16.,0.)*.022));}
 a*=1.-.17*dot(uv*2.-1.,uv*2.-1.);a=a*1.35/(1.+a*.75);a=pow(max(a,0.),vec3(1./2.2));a+=(h1(gl_FragCoord.xy+fract(T))-.5)/180.;o=vec4(a,1);}`
// 字：M＝畫鏡像、L＝只留光（給倒影與水裡用）；N＝字集幾欄幾列、K＝字集縮了幾級
const WORD_V = `#version 300 es
precision highp float;layout(location=0)in vec4 p;layout(location=1)in vec4 c;layout(location=2)in vec2 k;uniform mat4 V;uniform vec3 X;uniform float M;out vec2 u;out vec4 v;flat out float id;
void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);u=vec2(q.x,1.-q.y);id=k.x;v=c;float s=p.w,ct=cos(k.y),st=sin(k.y);vec2 l=(q-vec2(.5,.08))*vec2(1.,.375)*s;l=vec2(l.x*ct-l.y*st,l.x*st+l.y*ct);vec3 w=p.xyz+X*l.x+vec3(0,l.y,0);if(M>.5)w.y=-w.y;gl_Position=V*vec4(w,1);}`
const WORD_F = `#version 300 es
precision highp float;in vec2 u;in vec4 v;flat in float id;uniform sampler2D A;uniform float L,K;uniform vec2 N;out vec4 o;
float at(float l){return textureLod(A,(vec2(mod(id,N.x),floor(id/N.x))+clamp(u,.01,.99))/N,max(0.,l-K)).r;}
void main(){vec2 dx=dFdx(u)*512.,dy=dFdy(u)*192.;float l=max(0.,log2(max(length(dx),length(dy)))-.5),k=at(l),h=at(4.6)*.8+at(5.6)*.7;
 h*=smoothstep(0.,.12,u.x)*smoothstep(1.,.88,u.x)*smoothstep(0.,.12,u.y)*mix(1.,.35,L);
 vec3 c=mix(v.rgb,vec3(1.,.95,.86),.28*(1.-L))*k+v.rgb*h*.34;float a=clamp(k*.95+h*.55*(1.-L),0.,1.);o=vec4(c*v.a,a*v.a*(1.-L));}`
const LINE_V = `#version 300 es
precision highp float;layout(location=0)in vec4 p;layout(location=1)in vec4 c;uniform mat4 V;out vec4 v;out float s;void main(){gl_Position=V*vec4(p.xyz,1);v=c;s=p.w;}`
const LINE_F = `#version 300 es
precision highp float;in vec4 v;in float s;out vec4 o;void main(){o=vec4(v.rgb*v.a*(exp(-s*s*5.)*.35+exp(-s*s*60.)*.8),0);}`

// ── 字集 ──
function wrap(g: CanvasRenderingContext2D, t: string, max: number): string[] {
  const l = ['']
  for (const c of t.match(/[\x21-\x7e]+|[\s\S]/gu) ?? []) { const was = l[l.length - 1]!, q = was + c; if (was && g.measureText(q).width > max) l.push(c.trim()); else l[l.length - 1] = q }
  return l
}
/** 放得下的最大字級；行數不變的前提下把寬度收窄，每行就差不多長 */
function fit(g: CanvasRenderingContext2D, t: string): { lines: string[]; px: number } {
  const room = CW - 56
  for (const px of [58, 50, 43, 37, 31, 26]) {
    g.font = `900 ${px}px ${FONT}`
    let lines = wrap(g, t, room)
    if (px > 26 && (lines.length * px * 1.16 > 132 || lines.some((x) => g.measureText(x).width > CW - 16))) continue
    for (let m = room - 12; m > 120; m -= 12) { const q = wrap(g, t, m); if (q.length > lines.length || q.some((x) => g.measureText(x).width > room)) break; lines = q }
    return { lines: lines.slice(0, 4), px }
  }
  return { lines: [t], px: 26 }
}
interface Atlas { cols: number; rows: number; scale: number }
/** 想法越多，每格縮小一點，不超過裝置能放的貼圖 */
export function atlasOf(n: number, side: number): Atlas {
  for (const scale of [1, 0.75, 0.5, 0.375, 0.25]) { const cols = Math.min(Math.floor(side / (CW * scale)), 8 / scale), rows = Math.ceil(n / cols); if (rows * CH * scale <= side) return { cols, rows: Math.max(1, rows), scale } }
  return { cols: Math.floor(side / 128), rows: Math.floor(side / 48), scale: 0.25 }
}

export function createThoughtSea({ box, stage, lanes, note, head, foot }: SeaParts, { sea, still, save, intro }: SeaOptions, hooks: SeaHooks): ThoughtSeaScene {
  const cv = document.createElement('canvas')
  cv.className = 'ds-gl'; cv.setAttribute('aria-hidden', 'true')
  const gl = cv.getContext('webgl2', { antialias: false, alpha: false, powerPreference: save ? 'low-power' : 'high-performance' })
  if (!gl) throw new Error('沒有 WebGL2')
  const { words, threads } = sea
  const prog = (vs: string, fs: string) => {
    const p = gl.createProgram()!, at = new Map<string, WebGLUniformLocation | null>()
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? '著色器編不過'); gl.attachShader(p, s); gl.deleteShader(s) }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) ?? '著色器接不起來')
    return { p, u: (n: string) => { if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n)); return at.get(n)! } }
  }
  const pWater = prog(FULL, WATER), pWord = prog(WORD_V, WORD_F), pLine = prog(LINE_V, LINE_F)

  const atlas = atlasOf(words.length, Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 4096)), ink = gl.createTexture()
  const paint = () => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, { cols, rows, scale } = atlas
    c.width = cols * CW * scale; c.height = rows * CH * scale
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.scale(scale, scale); g.fillStyle = '#fff'; g.textAlign = 'center'
    words.forEach((w, i) => {
      const x = ((i % cols) + 0.5) * CW, y = Math.floor(i / cols) * CH, { lines, px } = fit(g, w.t)
      lines.forEach((s, k) => g.fillText(s, x, y + 142 - (lines.length - 1 - k) * px * 1.16 - px * 0.1, CW - 12))
      g.font = `700 27px ${FONT}`; g.globalAlpha = 0.8; g.fillText(w.foot, x, y + 176, CW - 40); g.globalAlpha = 1
    })
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ink); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    c.width = 0; need = 4
  }

  const none = gl.createVertexArray(), wordVao = gl.createVertexArray(), wordBuf = gl.createBuffer(), lineVao = gl.createVertexArray(), lineBuf = gl.createBuffer()
  gl.bindVertexArray(wordVao); gl.bindBuffer(gl.ARRAY_BUFFER, wordBuf)
  for (const [i, n, o] of [[0, 4, 0], [1, 4, 16], [2, 2, 32]] as const) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, o); gl.vertexAttribDivisor(i, 1) }
  gl.bindVertexArray(lineVao); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf)
  for (const [i, o] of [[0, 0], [1, 16]] as const) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, o) }
  gl.bindVertexArray(null)
  const pool = () => ({ tex: gl.createTexture(), fb: gl.createFramebuffer() }), mirror = pool(), deep = pool(), water = pool()

  // ── 狀態 ──
  let w = 1, h = 1, bw = 1, bh = 1, ww = 1, wh = 1, bar = 1, floor = 0, wides: number[] = [], noteW = 0, noteH = 0, quality = save ? 0.66 : 1, need = 4, dead = false, paused = false, raf = 0
  let mode: SeaMode = 'all', from: OriginKey | null = null, spots: SeaSpots = seaSpots(sea, mode, from, 1.5)
  const body: Body[] = words.map(() => ({ p: [0, 0, 0], a: 0, lift: 0, size: 2.7, tilt: 0, hot: 0 })), glow = threads.map(() => 0)
  let cam: V3 = [0, 2.7, 7], aim: V3 = [0, 0.3, -4], fov = 0.42, ax: { X: V3; Y: V3; Z: V3 } = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] }
  let sail = 0, sailTo = 0, sel: number | null = null, run: { thread: number; i: number; since: number; push: number | null; dur: number } | null = null
  let t = 0, last = 0, drawn = 0, slow = 0, crawl = 0, opening = intro && !still && !save && words.length > 12, front = 99, high = 0
  let mouse: [number, number] | null = null, lastRipple = 0, ripples: { x: number; z: number; t: number; a: number }[] = [], when = '', busy = 0
  const VP = new Float32Array(16), G = new Float32Array(RIPPLES * 4), wordData = new Float32Array(words.length * 10)
  const spot = (i: number): [number, number] => spots.at[i] ?? [body[i]!.p[0], body[i]!.p[2]]

  /** 疊在上面的字佔多大：只在版面變了才量，不在每一格量 */
  const measure = () => { const top = cv.getBoundingClientRect().top; bar = foot.getBoundingClientRect().top - top + 6; floor = head.getBoundingClientRect().bottom - top + 2; wides = [...lanes.children].map((e) => (e as HTMLElement).offsetWidth); noteW = note.offsetWidth; noteH = note.offsetHeight; need = 4 }
  const place = () => { spots = seaSpots(sea, mode, from, w / h); need = 4 }
  const size = () => {
    const r = box.getBoundingClientRect(); w = Math.max(1, r.width || innerWidth); h = Math.max(1, r.height || innerHeight)
    const k = Math.min(devicePixelRatio || 1, 1.5), sea2 = Math.min(1, Math.sqrt(WATER_PX / (w * h * k * k))) * quality
    cv.width = Math.round(w * k); cv.height = Math.round(h * k); bw = Math.max(1, cv.width >> 1); bh = Math.max(1, cv.height >> 1); ww = Math.max(1, Math.round(cv.width * sea2)); wh = Math.max(1, Math.round(cv.height * sea2))
    for (const [f, fw, fh] of [[mirror, bw, bh], [deep, bw, bh], [water, ww, wh]] as const) {
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, f.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, a, b)
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.tex, 0)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); place()
  }

  /** 世界座標 → 畫面上的 [x, y, 離鏡頭多遠]；在背後是 null */
  const project = (p: V3): V3 | null => { const v: V3 = [p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]], z = -dot(v, ax.Z); return z < 0.4 ? null : [w / 2 + ((dot(v, ax.X) / z / fov) * h) / 2, h / 2 - ((dot(v, ax.Y) / z / fov) * h) / 2, z] }
  const onWater = (x: number, y: number): [number, number] | null => { const u = ((x * 2 - w) / h) * fov, v = ((h - y * 2) / h) * fov, d = [0, 1, 2].map((k) => ax.X[k]! * u + ax.Y[k]! * v - ax.Z[k]!); if (d[1]! > -0.012) return null; const k = -cam[1] / d[1]!; return [cam[0] + d[0]! * k, cam[2] + d[2]! * k] }
  const ripple = (x: number, z: number, a: number) => { if (!still) ripples = [{ x, z, t, a }, ...ripples].slice(0, RIPPLES) }
  const under = (x: number, y: number): number | null => {
    let best: number | null = null, near = 1e9
    body.forEach((o, i) => {
      if (o.a < 0.25) return
      const c = project([o.p[0], o.p[1] + o.size * 0.17, o.p[2]]); if (!c || c[2] > 34) return
      const k = ((o.size / c[2] / fov) * h) / 2
      if (Math.abs(x - c[0]) < Math.max(26, k * 0.46) && Math.abs(y - c[1]) < Math.max(20, k * 0.18) && c[2] < near) { near = c[2]; best = i }
    })
    return best
  }

  // ── 看哪一個、浪推到哪 ──
  const tell = () => { need = 4; hooks.onLook({ word: sel, thread: run?.thread ?? null, step: run?.i ?? 0, moving: run?.push != null }) }
  const focus = (i: number) => { sel = i; const [x, z] = spot(i); ripple(x, z, 0.7); tell() }
  const start = (thread: number) => { run = { thread, i: 0, since: t, push: null, dur: 1 }; focus(threads[thread]!.words[0]!) }
  const next = () => {
    if (!run || run.push !== null) return
    const l = threads[run.thread]!.words; if (run.i >= l.length - 1) return
    if (still) { run.i++; focus(l[run.i]!); return }
    run.push = t; run.dur = clamp(Math.abs(spot(l[run.i + 1]!)[1] - spot(l[run.i]!)[1]) / 16, 2.2, 5.5); tell()
  }
  const leave = () => { if (sel === null) return; sail = sailTo = clamp(-spot(sel)[1], 0, -spots.depth); sel = null; run = null; tell() }
  const open = (i: number) => {
    opening = false
    const th = words[i]!.thread
    if (th < 0) { run = null; focus(i) } else if (run?.thread === th) next(); else start(th)
  }
  const go = (by: number) => { opening = false; if (sel !== null) leave(); sailTo = clamp(sailTo + by, 0, -spots.depth); need = 4 }

  // ── 手勢 ──
  let drag: { x: number; y: number; from: number; far: number } | null = null, fade = 0
  const onUi = (e: Event) => (e.target as HTMLElement | null)?.closest?.('button,a,input,nav') != null
  const xy = (e: PointerEvent): [number, number] => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  const down = (e: PointerEvent) => { if (e.button !== 0 || onUi(e)) return; const [x, y] = xy(e); mouse = [x, y]; drag = { x, y, from: sailTo, far: 0 }; opening = false; need = 4; try { stage.setPointerCapture(e.pointerId) } catch { /* 指標已經放開 */ } }
  const move = (e: PointerEvent) => {
    const [x, y] = xy(e); mouse = [x, y]; need = 4
    if (!drag && onUi(e)) { stage.style.cursor = ''; return }
    const g = onWater(x, y); if (g && t - lastRipple > 0.12) { lastRipple = t; ripple(g[0], g[1], drag ? 0.3 : 0.16) }
    if (!drag) { stage.style.cursor = under(x, y) === null ? '' : 'pointer'; return }
    drag.far = Math.max(drag.far, Math.hypot(x - drag.x, y - drag.y))
    if (drag.far <= 7) return
    if (sel !== null) { leave(); drag.from = sailTo }
    sailTo = clamp(drag.from + ((y - drag.y) / h) * 30, 0, -spots.depth)
  }
  const up = (e: PointerEvent) => {
    const d = drag; drag = null
    if (e.pointerType !== 'mouse') { clearTimeout(fade); fade = window.setTimeout(() => { if (!drag) { mouse = null; need = 4 } }, 1500) }
    if (!d || d.far > 7) return
    const [x, y] = xy(e), i = under(x, y)
    if (i !== null) open(i); else if (sel !== null) leave(); else { const g = onWater(x, y); if (g) ripple(g[0], g[1], 0.8) }
  }
  const cancel = () => { drag = null }, out = () => { if (!drag) { mouse = null; need = 4 } }
  const wheel = (e: WheelEvent) => { if (e.ctrlKey) return; e.preventDefault(); go(-e.deltaY * (e.deltaMode ? 20 : 1) * 0.022) }
  const lost = (e: Event) => { e.preventDefault(); if (!dead) hooks.onFail(new Error('畫面掉線')) }

  // ── 每一格 ──
  const tints = words.map((o): V3 => { if (o.b === 'land') return [1, 0.74, 0.42]; if (o.b === 'drop') return [0.52, 0.72, 0.84]; const k = fresh(o) ? clamp((o.age - 5) / 45, 0, 1) : 0; return [1.15, mix(0.66, 0.3, k), mix(0.34, 0.17, k)] })
  const drawWords = (list: number[], flip: boolean, light: boolean) => {
    if (list.length === 0) return
    const d = wordData
    list.forEach((i, n) => {
      const o = body[i]!, c = tints[i]!, b = words[i]!.b, m = (b === 'open' ? 1.05 + (still ? 0 : 0.22 * Math.sin(t * 1.6 + words[i]!.h * 30)) : b === 'drop' ? 0.85 : 1.02) * (1 + o.hot * 0.35)
      // 靠近看時說明寫在倒影上：那一個的倒影壓暗
      const k = n * 10; d[k] = o.p[0]; d[k + 1] = o.p[1]; d[k + 2] = o.p[2]; d[k + 3] = o.size; d[k + 4] = c[0] * m; d[k + 5] = c[1] * m; d[k + 6] = c[2] * m; d[k + 7] = o.a * (flip && i === sel && run?.push == null ? 0.3 : 1); d[k + 8] = i; d[k + 9] = o.tilt
    })
    gl.useProgram(pWord.p); gl.bindVertexArray(wordVao); gl.bindBuffer(gl.ARRAY_BUFFER, wordBuf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW, 0, list.length * 10)
    gl.uniformMatrix4fv(pWord.u('V'), false, VP); gl.uniform3fv(pWord.u('X'), ax.X); gl.uniform1f(pWord.u('M'), flip ? 1 : 0); gl.uniform1f(pWord.u('L'), light ? 1 : 0)
    gl.uniform2f(pWord.u('N'), atlas.cols, atlas.rows); gl.uniform1f(pWord.u('K'), -Math.log2(atlas.scale)); gl.uniform1i(pWord.u('A'), 0)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ink); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, list.length)
  }
  /** 連著同一個念頭的光，躺在水面上；浪推過的那一段才亮起來 */
  const drawThread = (n: number, ease: (k: number) => number) => {
    const th = threads[n]!, on = run ? (run.thread === n ? 1 : 0) : sel === null && th.words.every((i) => spots.at[i]) ? 0.55 : 0
    glow[n] = mix(glow[n]!, on, ease(3)); if (glow[n]! < 0.01) return
    // 整條都在背後或遠到看不見，就不畫
    const zs = th.words.map((i) => body[i]!.p[2]); if (Math.min(...zs) > cam[2] - 1 || Math.max(...zs) < cam[2] - 75) return
    const v: number[] = [], c = words[th.words.at(-1)!]!.b === 'open' ? [1, 0.42, 0.24] : [1, 0.76, 0.44], N = 36, S = th.words.length - 1
    for (let i = 0; i < S; i++) {
      const a = body[th.words[i]!]!.p, b = body[th.words[i + 1]!]!.p
      for (let k = 0; k <= N; k++) {
        const u = k / N, x = mix(a[0], b[0], u * u * (3 - 2 * u)) + Math.sin(u * Math.PI) * 0.35 * (i % 2 ? 1 : -1) + (still ? 0 : Math.sin(u * 14 + t * 0.9) * 0.05), z = mix(a[2], b[2], u), d = cam[2] - z, wide = 0.1 + Math.max(0, d) * 0.006
        const lit = !run || run.i > i || (run.push !== null && run.i === i && z < front), al = glow[n]! * (lit ? 1 : 0.12) * clamp(d - 1, 0, 1) * Math.exp(-Math.max(d - 16, 0) * 0.045) * (0.65 + (still ? 0 : 0.35 * Math.sin(u * 20 - t * 3)))
        const A = [x - wide, 0.015, z, -1, ...c, al], B = [x + wide, 0.015, z, 1, ...c, al]
        if (k === 0 && i > 0) v.push(...A)
        v.push(...A, ...B)
        if (k === N && i < S - 1) v.push(...B)
      }
    }
    gl.useProgram(pLine.p); gl.bindVertexArray(lineVao); gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW)
    gl.uniformMatrix4fv(pLine.u('V'), false, VP); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.TRIANGLE_STRIP, 0, v.length / 8)
  }

  const tick = (dt: number) => {
    const ease = (k: number) => (still ? 1 : 1 - Math.exp(-dt * k)), narrow = w / h < 0.8
    if (opening) { const k = clamp(t / 6.5, 0, 1); sail = sailTo = -spots.depth * (1 - k) ** 3; if (k >= 1) opening = false } else sail = mix(sail, sailTo, ease(5))
    // 鏡頭：平常在海上開；靠近一個字；跟著浪走
    let to: V3, look: V3
    if (run && run.push !== null) {
      const l = threads[run.thread]!.words, a = spot(l[run.i]!), b = spot(l[run.i + 1]!), k = clamp((t - run.push) / run.dur, 0, 1), e = k * k * (3 - 2 * k), x = mix(a[0], b[0], e)
      front = mix(a[1] - 1, b[1] + 0.4, e); high = mix(high, 0.62 * Math.sin(Math.PI * Math.min(1, k * 1.05 + 0.02)), ease(6))
      to = [x * 0.8, 2.3 + Math.sin(k * Math.PI) * 1.1, front + 6.6]; look = [x, 0.4, front - 1.5]
      if (k >= 1) { run.i++; run.push = null; run.since = t; ripple(b[0], b[1], 1); focus(l[run.i]!) }
    } else {
      high = mix(high, 0, ease(1.6)); front += dt * 2.2
      if (sel !== null) {
        // 說明寫在字的下面：說明越長，字就抬得越高；上面放不下就退遠一點
        const [x, z] = spot(sel), f0 = narrow ? 0.62 : 0.42, L0 = narrow ? 5.1 : 4.3, base = Math.max(90, bar - noteH - (narrow ? 32 : 42)), room = Math.max(56, base - (run ? floor : 62)), L = Math.max(L0, (1.12 * h) / 2 / f0 / room), cy = (1.65 * L) / L0
        to = [narrow ? x : x * 0.94, cy, z + L]; look = [x, Math.min(narrow ? -0.1 : 0.12, cy - L * Math.tan(Math.atan(cy / L) - Math.atan(((base * 2 - h) / h) * f0))), z]
      }
      else { const z = -sail, back = mode === 'back'; to = [0, narrow ? (back ? 4.6 : 3.3) : 2.7, z + (back ? (narrow ? 7.6 : 7.4) : 6.8)]; look = [0, narrow ? 0.2 : 0.5, z - (back ? 5 : 4)] }
      // 看完這一次的說明，浪自己往下一次推
      if (run && !still && run.i < threads[run.thread]!.words.length - 1 && t - run.since > 5.5 + words[sel!]!.w.length * 0.05) next()
    }
    const k = opening ? 1 : ease(run?.push != null ? 4 : 2.6)
    cam = cam.map((v, i) => mix(v, to[i]!, k)) as V3; aim = aim.map((v, i) => mix(v, look[i]!, k)) as V3; fov = mix(fov, narrow ? 0.62 : 0.42, ease(3))
    const Z = unit([cam[0] - aim[0], cam[1] - aim[1], cam[2] - aim[2]]), X = unit(cross([0, 1, 0], Z)), Y = cross(Z, X); ax = { X, Y, Z }
    const f = 1 / fov, zn = 0.1, zf = 300, A = (zf + zn) / (zn - zf), B = (2 * zf * zn) / (zn - zf), e = [-dot(X, cam), -dot(Y, cam), -dot(Z, cam)]
    for (let c = 0; c < 4; c++) { const x = c < 3 ? X[c]! : e[0]!, y = c < 3 ? Y[c]! : e[1]!, z = c < 3 ? Z[c]! : e[2]!; VP[c * 4] = (x * f * h) / w; VP[c * 4 + 1] = y * f; VP[c * 4 + 2] = z * A + (c === 3 ? B : 0); VP[c * 4 + 3] = -z }

    const hand = mouse && sel === null ? onWater(...mouse) : null, line = run ? threads[run.thread]!.words : []
    body.forEach((o, i) => {
      const x = words[i]!, step = line.indexOf(i), mine = step >= 0, on = inMode(x, mode, from) || mine || i === sel, reached = mine && step <= run!.i + (run!.push !== null ? 1 : 0), sunk = x.b === 'drop' && i !== sel && !reached, live = still ? 0 : 1, loose = x.b === 'open' ? 1 : 0.35, [tx, tz] = spot(i)
      o.lift = mix(o.lift, hand && Math.hypot(hand[0] - o.p[0], (hand[1] - o.p[2]) * 0.8) < 2.1 ? 1 : 0, ease(o.lift > 0.5 ? 1.2 : 4))
      const crest = high * Math.exp(-(((o.p[2] - front) / 1.3) ** 2))
      const y = on ? (sunk ? mix(-0.62, 0.1, o.lift) : 0.1) + live * (Math.sin(t * 0.8 + x.h * 40) * 0.05 + Math.sin(t * 0.47 + x.h * 90) * 0.03) * loose + crest * 0.9 : -1.5
      const slide = ease(opening ? 20 : 2.4)
      o.p[0] = mix(o.p[0], tx + live * loose * Math.sin(t * 0.13 + x.h * 50) * 0.12, slide); o.p[2] = mix(o.p[2], tz, slide); o.p[1] = mix(o.p[1], y, ease(3)); o.size = mix(o.size, i === sel ? 2.9 : spots.size, ease(4))
      const d = cam[2] - o.p[2], c = project(o.p)
      let a = on && d >= 1.2 ? Math.exp(-Math.max(d - 10, 0) * 0.085) * clamp((d - 1.4) / 1.6, 0, 1) : 0
      if (c && i !== sel) a *= clamp((bar - c[1]) / 36, 0, 1)
      if (run) a *= mine ? (step <= run.i || (run.push !== null && step === run.i + 1 && front > tz - 1.4) ? (i === sel || run.push !== null ? 1 : 0.4) : 0) : 0.05
      else if (sel !== null && i !== sel) a *= 0.16
      o.a = mix(o.a, a, ease(4)); o.tilt = live * Math.sin(t * 0.7 + x.h * 60) * 0.035 * loose; o.hot = mix(o.hot, crest > 0.12 || i === sel ? 1 : 0, ease(3))
    })

    const seen = body.flatMap((o, i) => (o.a > 0.01 && o.p[2] < cam[2] - 1 && o.p[2] > cam[2] - 70 ? [i] : [])).sort((a, b) => body[a]!.p[2] - body[b]!.p[2]), above = seen.filter((i) => body[i]!.p[1] > -0.12), below = seen.filter((i) => body[i]!.p[1] <= -0.12)
    gl.clearColor(0, 0, 0, 0)
    for (const [f2, l, flip] of [[mirror, above, true], [deep, below, false]] as const) { gl.bindFramebuffer(gl.FRAMEBUFFER, f2.fb); gl.viewport(0, 0, bw, bh); gl.clear(gl.COLOR_BUFFER_BIT); drawWords(l, flip, true) }
    gl.bindFramebuffer(gl.FRAMEBUFFER, water.fb); gl.viewport(0, 0, ww, wh); gl.disable(gl.BLEND); gl.useProgram(pWater.p); gl.bindVertexArray(none)
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mirror.tex); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, deep.tex)
    ripples = ripples.filter((r) => t - r.t < 4)
    ripples.forEach((r, i) => G.set([r.x, r.z, t - r.t, r.a], i * 4))
    const u = pWater.u
    gl.uniform1i(u('A'), 1); gl.uniform1i(u('B'), 2); gl.uniform4fv(u('G'), G); gl.uniform1i(u('GN'), ripples.length); gl.uniform1f(u('T'), still ? 7 : t); gl.uniform1f(u('F'), fov); gl.uniform1f(u('SW'), front); gl.uniform1f(u('SA'), high); gl.uniform1f(u('SH'), 2.6)
    gl.uniform2f(u('R'), ww, wh); gl.uniform3fv(u('C'), cam); gl.uniform3fv(u('X'), X); gl.uniform3fv(u('Y'), Y); gl.uniform3fv(u('Z'), Z); gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, water.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, ww, wh, 0, 0, cv.width, cv.height, gl.COLOR_BUFFER_BIT, gl.LINEAR); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height)
    threads.forEach((_, n) => drawThread(n, ease))
    drawWords(above, false, false)
    labels(narrow)
  }

  let shown = true
  const moved = new WeakMap<HTMLElement, string>(), move2 = (el: HTMLElement, to: string) => { if (moved.get(el) !== to) { moved.set(el, to); el.style.transform = to } }
  /** 跟著鏡頭走的 HTML：海平線上的來源、靠近時的說明、開到哪一天 */
  const labels = (narrow: boolean) => {
    const far = project([cam[0] - ax.Z[0] * 200, 0, cam[2] - ax.Z[2] * 200])?.[1] ?? 0, show = sel === null && !opening && mode === 'all', kids = lanes.children, per = narrow ? 3 : kids.length, rows = Math.ceil(kids.length / per)
    if (show !== shown) { shown = show; lanes.classList.toggle('is-off', !show) }
    const top = Math.max(far - 46 - (rows - 1) * 38, floor)
    if (show) for (let i = 0; i < kids.length; i++) { const x = narrow ? (w * ((i % 3) + 0.5)) / 3 : w * (0.07 + (0.86 * (i + 0.5)) / per); move2(kids[i] as HTMLElement, `translate(${(x - (wides[i] ?? 0) / 2).toFixed(1)}px,${(top + Math.floor(i / per) * 38).toFixed(1)}px)`) }
    if (sel !== null) { const [x, z] = spot(sel), c = project([x, 0, z]); if (c) move2(note, `translate(${clamp(c[0] - noteW / 2, 8, Math.max(8, w - noteW - 8)).toFixed(1)}px,${Math.max(floor, Math.min(c[1] + (narrow ? 16 : 26), bar - noteH - 12)).toFixed(1)}px)`) }
    let near = sel, best = 1e9
    if (near === null) spots.at.forEach((p, i) => { if (!p) return; const d = Math.abs(p[1] + sail + 1); if (d < best) { best = d; near = i } })
    const say = near === null ? '' : `${seaDate(words[near]!.born)}，${seaAgo(words[near]!.age)}`
    if (say !== when) { when = say; hooks.onWhen(say) }
  }

  const loop = (now: number) => {
    if (dead) return
    raf = requestAnimationFrame(loop)
    if (need > 0) busy = now + 2500
    // 沒人在動時海流得慢，30 格就夠；省電模式一律 30 格；減少動態時沒事就不畫
    const calm = save || (now > busy && !opening && run === null)
    if (paused || (still && need <= 0) || (calm && now - drawn < 30)) return
    need--; drawn = now
    const real = last ? now - last : 16; last = now
    const dt = Math.min(0.05, real / 1000); t += dt
    // 太慢就把畫面縮小一點；縮到底還是動不了，交回上一層換別的畫法
    if (!still && !calm && t > 3 && real < 1000 && !document.hidden) {
      slow = real > 36 ? slow + 1 : Math.max(0, slow - 1); crawl = real > 160 ? crawl + 1 : 0
      if (slow > 70 && quality > 0.5) { quality *= 0.8; slow = 0; size() } else if (crawl > 40) { hooks.onFail(new Error('太慢了')); return }
    }
    try { tick(dt) } catch (e) { hooks.onFail(e) }
  }

  box.prepend(cv)
  paint(); size(); words.forEach((_, i) => { const [x, z] = spot(i); body[i]!.p = [x, 0, z] })
  if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(() => { if (!dead) { paint(); measure() } }).catch(() => {})
  const watch = new ResizeObserver((l) => { if (dead) return; if (l.some((x) => x.target === box)) size(); measure() }); for (const el of [box, head, foot, note, lanes]) watch.observe(el)
  measure()
  const on: [string, (e: never) => void][] = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', cancel], ['pointerleave', out]]
  on.forEach(([k, f]) => stage.addEventListener(k, f as EventListener)); stage.addEventListener('wheel', wheel, { passive: false }); cv.addEventListener('webglcontextlost', lost)
  raf = requestAnimationFrame(loop)

  return {
    show: (m, k) => { if (m === mode && k === from) return; opening = false; leave(); mode = m; from = k; sail = sailTo = 0; place() },
    open: (i) => { if (words[i]) open(i) }, next, leave,
    again: () => { if (run) start(run.thread) },
    step: (dir) => {
      if (run && dir === -1 && run.i < threads[run.thread]!.words.length - 1) { next(); return }
      if (mode === 'back') { if (threads.length > 0) start(clamp(run ? run.thread + dir : 0, 0, threads.length - 1)); return }
      const l = words.flatMap((x, i) => (inMode(x, mode, from) ? [i] : [])); if (l.length === 0) return
      opening = false; const at = sel === null ? -1 : l.indexOf(sel); run = null
      // 還沒靠近任何一個時，從眼前那一段開始
      if (at < 0) { let near = l[0]!, best = 1e9; for (const i of l) { const d = Math.abs(spot(i)[1] + sail + 1); if (d < best) { best = d; near = i } } focus(near) } else focus(l[clamp(at + dir, 0, l.length - 1)]!)
    },
    sail: go,
    setPaused: (x) => { paused = x; last = 0; need = 4 },
    destroy: () => { dead = true; cancelAnimationFrame(raf); clearTimeout(fade); watch.disconnect(); on.forEach(([k, f]) => stage.removeEventListener(k, f as EventListener)); stage.removeEventListener('wheel', wheel); cv.removeEventListener('webglcontextlost', lost); stage.style.cursor = ''; gl.getExtension('WEBGL_lose_context')?.loseContext(); cv.remove() },
  }
}
