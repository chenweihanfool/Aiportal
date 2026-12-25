// 時間之海的光粒：時間是一條由光粒匯成的水流，每件事是水流上的一處光漩；字從光粒裡聚出來。
// 位置全部在頂點著色器裡由「編號＋時間」算出，沒有逐格模擬，也沒有上傳成本。
import { clamp, type WordMood } from './types'

/** 光漩的動法：rise 往上升、sink 往下沉、chain 一節一節（斷掉的那節是空的）、poles 兩端拉扯、beam 遠方的光柱、ring 沒有資料、puffs 有幾個就幾團 */
export type FlowMode = 0 | 1 | 2 | 3 | 4 | 5 | 6
export const FLOW = { rise: 0, sink: 1, chain: 2, poles: 3, beam: 4, ring: 5, puffs: 6 } as const

export interface FlowSpot {
  x: number; y: number; z: number; s: number
  mode: FlowMode
  /** rise 的高度、chain／puffs 的節數、poles 的偏向 -1～1 */
  a: number
  /** chain 的出現格 */
  mask: number
  mood: WordMood
  /** 亮度 0～1.3 */
  lit: number
  count: number
  seed: number
  /** 水面下當年那一側 */
  under: boolean
}

export const flowModeOf = (form: number, stuck: boolean): FlowMode =>
  form === 20 ? 2 : form === 14 ? 3 : form === 17 || form === 33 ? 4 : form === 35 ? 5 : form === 32 ? 6 : stuck ? 1 : 0
/** 光漩升多高：越亮（分數越高、越完整）越高 */
export const riseOf = (lit: number): number => 0.55 + 0.85 * clamp(lit, 0, 1.25)

/** 光漩相對自己大小的半寬與高，排字時拿來避開 */
export function flowExtent(mode: FlowMode, a: number): readonly [number, number] {
  if (mode === 2) return [((a - 1) / 2) * (a <= 7 ? 0.54 : 0.44) + 0.2, 0.4]
  if (mode === 6) return [((a - 1) / 2) * 0.42 + 0.18, 0.45]
  if (mode === 1) return [0.85, 0.3]
  if (mode === 3) return [1.5, 0.75]
  if (mode === 4) return [0.36, 1.85]
  if (mode === 5) return [0.58, 0.14]
  return [0.8, a * 0.5]
}

const HEAD = `#version 300 es
precision highp float;
uniform mat4 V;uniform float T,PX,MIR,LOW;
out vec4 c;
float h(float n){return fract(sin(n*12.9898)*43758.5453);}
void put(vec3 p,float size,vec4 col){
 if(MIR>.5)p.y=-p.y;
 vec4 q=V*vec4(p,1.);gl_Position=q;
 float px=PX*size/max(.3,q.w);
 gl_PointSize=clamp(px,1.3,64.);
 // 底部的按鈕與時間軸留乾淨
 col.a*=smoothstep(LOW,LOW+.16,q.y/max(.001,q.w));
 c=vec4(col.rgb,col.a*min(1.,px/1.3)*(MIR>.5?.75:1.));
}`

export const SPOT_VS = `${HEAD}
uniform vec4 C;uniform vec4 A;uniform vec3 COL;uniform float AL,SEED;
void main(){
 float i=float(gl_VertexID)+SEED*97.,a=h(i),b=h(i+.37),e=h(i+.71),g=h(i+1.13);
 float mode=A.x,al=1.,sz=mix(.010,.030,g*g*g);vec3 p=vec3(0.);
 float life=fract(b+T*mix(.035,.085,e)),ang=a*6.2832;
 if(mode<.5){
  if(e<.80){ // 攤在水面上的光漩：三條旋臂，外圈慢、裡面快
   float r=.06+1.02*pow(b,.72),arm=floor(a*3.)*2.0944+(g-.5)*(g-.5)*sign(g-.5)*5.2;
   ang=arm+log(r+.12)*2.3-T*.16/(r*.6+.35);
   p=vec3(cos(ang)*r,.025+.05*exp(-r*5.)+.015*sin(T*1.3+a*20.),sin(ang)*r);al=1.15*exp(-r*1.15);sz*=mix(1.25,.8,r);
  }else{ // 從漩心散出去的光，往上飄、越高越散
   float r=(.05+.42*g)*(.35+life*1.25);ang=b*37.+T*.10+life*1.4;
   p=vec3(cos(ang)*r,.05+pow(life,.85)*A.y*(.35+.65*h(i+2.3)),sin(ang)*r);al=sin(life*3.1416)*.62;sz*=.85;}
 }else if(mode<1.5){
  float r=.86*pow(1.-life,.8)+.05;ang=floor(a*4.)*1.5708+life*8.+T*.22+(g-.5)*.7;
  p=vec3(cos(ang)*r,.16-life*.42,sin(ang)*r);al=sin(life*3.1416)*.95;
 }else if(mode<2.5){
  float n=A.y,k=floor(a*n),on=mod(floor(A.z/exp2(k)+.01),2.),st=n<=7.?.54:.44;
  ang=b*6.2832+T*.5*(mod(k,2.)<.5?1.:-1.);float r=.15+(g-.5)*.07;
  p=vec3((k-(n-1.)*.5)*st+cos(ang)*r,.18+sin(ang)*r*.85,sin(ang)*r*.5);al=on>.5?1.:.05;
 }else if(mode<3.5){
  float lean=.5+A.y*.32;
  if(e<.24){float u=fract(b+T*.06*(A.y<0.?-1.:1.));p=vec3(mix(-1.1,1.1,u),.18+.34*sin(u*3.1416)+(g-.5)*.05,(a-.5)*.08);al=.55;}
  else{float side=a<lean?1.:-1.,w=side>0.?lean:1.-lean,r=(.12+.34*w)*sqrt(b);ang=g*6.2832+T*.4*side/(r+.2);p=vec3(side*1.1+cos(ang)*r,.05+.5*w*e*b,sin(ang)*r);al=.9;}
 }else if(mode<4.5){
  if(e<.3){float r=.10+.24*sqrt(b);ang+=T*.5;p=vec3(cos(ang)*r,.03,sin(ang)*r);al=.6;}
  else{float r=.075*(.3+.7*g)*(1.-life*.5);ang+=life*9.+T;p=vec3(cos(ang)*r,life*1.8,sin(ang)*r);al=.35+.75*smoothstep(.55,.95,life)*(1.-smoothstep(.96,1.,life));if(life>.93)p.xz*=2.6;}
 }else if(mode<5.5){
  float r=.5+(g-.5)*.07;ang+=T*.12;p=vec3(cos(ang)*r,.03,sin(ang)*r);al=.5;
 }else{
  float n=A.y,k=floor(a*n);float r=.13*pow(b,.4);ang=g*6.2832+T*.35;float q=e*3.1416;
  p=vec3((k-(n-1.)*.5)*.42+cos(ang)*sin(q)*r,.17+cos(q)*r+.03*sin(T+k*1.7),sin(ang)*sin(q)*r);al=.9;
 }
 if(A.w>.5)p.y=-p.y;
 float tw=.72+.28*sin(T*(1.5+2.*g)+a*40.);
 put(C.xyz+p*C.w,sz*C.w,vec4(mix(COL,vec3(1.,.95,.86),g*g*.55),AL*al*tw));
}`

export const STREAM_VS = `${HEAD}
uniform vec4 P[20];uniform int NP;uniform float NOW,WID,DUST,SZ,DIM;uniform vec3 EYE;
vec4 at(int k){return P[clamp(k,0,NP-1)];}
vec4 cr(float u,out vec3 tan){
 float s=u*float(NP-1);int k=int(min(floor(s),float(NP-2)));float t=s-float(k);
 vec4 a=at(k-1),b=at(k),c1=at(k+1),d=at(k+2);
 vec4 r=.5*(2.*b+(c1-a)*t+(2.*a-5.*b+4.*c1-d)*t*t+(3.*b-a-3.*c1+d)*t*t*t);
 tan=.5*((c1-a)+2.*(2.*a-5.*b+4.*c1-d)*t+3.*(3.*b-a-3.*c1+d)*t*t).xyz;return r;
}
void main(){
 float i=float(gl_VertexID),a=h(i),b=h(i+.37),e=h(i+.71),g=h(i+1.13);
 if(DUST>.5){
  vec3 p=vec3(EYE.x+(a-.5)*26.,.05+2.6*e*e,EYE.z-4.-b*26.);p.x+=sin(T*.1+g*30.)*.5;p.y+=sin(T*.23+a*40.)*.12;
  put(p,.018,vec4(1.,.82,.58,.16*(.4+.6*sin(T*.7+g*50.))));return;
 }
 float u=fract(a+T*mix(.0035,.0085,b));vec3 tan;vec4 q=cr(u,tan);
 vec3 n=normalize(vec3(-tan.z,0.,tan.x)+1e-4);float k=floor(e*5.);
 float w=WID*(.62+.38*sin(u*7.+k)),sp=(g-.5)*(a*7.-floor(a*7.)-.5)*4.,off=e<.6?sin(u*(9.+k*2.1)+k*1.9+T*.08)*w+sp*.16*WID:sp*1.5*WID;
 vec3 p=vec3(q.x,0.,q.z)+n*off;p.y=.035+.05*sin(p.x*1.3+T*.8)*cos(p.z*1.1)+g*g*.07;
 float s=u*float(NP-1),past=1.-smoothstep(NOW-.1,NOW+.35,s),ql=clamp(q.w,0.,1.);
 float ends=smoothstep(0.,.05,u)*smoothstep(1.,.90,u);
 vec3 col=mix(vec3(1.,.46,.26),vec3(1.,.80,.46),smoothstep(.15,.7,ql));
 col=mix(vec3(.48,.62,.74),col,past);
 bool haze=h(i+3.1)>.86;
 if(haze)put(p,.36*SZ,vec4(col,ends*DIM*.016*mix(.3,.5+.6*ql,past)));
 else put(p,mix(.013,.036,g*g*g*g)*SZ,vec4(mix(col,vec3(1.,.96,.88),g*g*.4),ends*DIM*(e<.6?1.:.6)*mix(.24,.62+.55*ql,past)*(.7+.3*sin(T*2.+a*60.))));
}`

const GATHER_VS = `${HEAD}
layout(location=0)in vec2 uv;
uniform vec4 C,Q;uniform vec3 K,X,COL;uniform float G,AL;
void main(){
 float i=float(gl_VertexID),a=h(i),b=h(i+.37),e=h(i+.71),g=h(i+1.13);
 float ang=a*6.2832+T*.6,r=C.w*(.15+.6*b);vec3 s=C.xyz+vec3(cos(ang)*r,C.w*e*1.1,sin(ang)*r);
 float ct=cos(K.y),st=sin(K.y);vec2 l=vec2((uv.x-.5)*Q.w,((1.-uv.y)-.04)*K.z);l=vec2(l.x*ct-l.y*st,l.x*st+l.y*ct);
 vec3 d=Q.xyz+X*l.x+vec3(0.,l.y,0.);
 float t=smoothstep(0.,1.,clamp((G-uv.x*.28-g*.12)/.6,0.,1.));
 vec3 m=mix(s,d,.5)+vec3(0.,C.w*(.35+.5*e),0.);
 vec3 p=mix(mix(s,m,t),mix(m,d,t),t)+X*sin(T*1.6+a*50.)*.004*C.w;
 float hold=mix(1.,.10,smoothstep(.86,1.,G));
 put(p,mix(.014,.024,g)*C.w,vec4(mix(COL,vec3(1.,.97,.9),g*.5),AL*hold));
}`

export const RAY_VS = `${HEAD}
uniform vec4 C;uniform vec3 X,Y;uniform float RAY[8];uniform int NR;uniform float EY,AL;
float n1(float x){float i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(h(i),h(i+1.),f);}
float ray(int k){return max(RAY[k-(k/NR)*NR],0.);}
void main(){
 float i=float(gl_VertexID),a=h(i),b=h(i+.37),e=h(i+.71),g=h(i+1.13);
 // 日全蝕的光冕：整圈連續，各方向伸多遠由那一格的分數決定，中間平滑接過去；細絲只是紋理
 float th=a*6.2832,u=a*float(NR),f=fract(u);int k=int(floor(u));
 float v=mix(ray(k),ray(k+1),f*f*(3.-2.*f));
 float silk=n1(a*46.+3.)*.6+n1(a*131.)*.4,reach=(.35+2.1*v)*mix(.75,1.2,silk);
 float life=fract(b+T*mix(.012,.035,e)),d=C.w*(1.+pow(life,1.7)*reach);
 th+=sin(life*2.4+a*19.)*.10*life+sin(T*.13+a*12.)*.02;
 vec3 p=C.xyz+(X*sin(th)+Y*cos(th))*d;
 float al=smoothstep(0.,.05,life)*pow(1.-life,1.9)*mix(.55,1.,silk)*AL;
 al*=smoothstep(EY-.1,EY+1.2,p.y)*(.8+.2*sin(T*(.8+g)+a*40.));
 put(p,mix(.018,.038,g*g*g)*(C.w/1.6),vec4(mix(vec3(1.,.93,.82),vec3(1.,.68,.36),smoothstep(0.,.7,life)),al));
}`

export const FLOW_FS = `#version 300 es
precision mediump float;
in vec4 c;out vec4 o;
void main(){vec2 q=gl_PointCoord*2.-1.;float d=dot(q,q);if(d>1.)discard;float k=exp(-d*3.2)*(1.-d);o=vec4(c.rgb*c.a*k*1.5,0.);}`

export const MOOD_RGB: Readonly<Record<WordMood, readonly [number, number, number]>> = {
  done: [1.0, 0.72, 0.34],
  stuck: [1.0, 0.33, 0.19],
  echo: [0.42, 0.80, 1.0],
  normal: [0.96, 0.80, 0.60],
}

const GATHER_N = 3400

export interface TimeFlowPrograms {
  spot: WebGLProgram
  stream: WebGLProgram
  ray: WebGLProgram
}

export class TimeFlow {
  private readonly spot: WebGLProgram
  private readonly stream: WebGLProgram
  private gather: WebGLProgram | null = null
  private readonly ray: WebGLProgram
  private readonly compileProgram: (vs: string, fs: string) => WebGLProgram
  private readonly bare: WebGLVertexArrayObject
  private readonly vao: WebGLVertexArrayObject
  private readonly buf: WebGLBuffer
  private readonly locs = new Map<string, WebGLUniformLocation | null>()
  private n = 0
  /** 光粒淡掉的高度（裁切座標 -1～1，底部操作列的上緣） */
  low = -1.2

  constructor(
    private readonly gl: WebGL2RenderingContext,
    program: (vs: string, fs: string) => WebGLProgram,
    precompiled?: TimeFlowPrograms,
  ) {
    this.compileProgram = program
    this.spot = precompiled?.spot ?? program(SPOT_VS, FLOW_FS)
    this.stream = precompiled?.stream ?? program(STREAM_VS, FLOW_FS)
    this.ray = precompiled?.ray ?? program(RAY_VS, FLOW_FS)
    // gather 只有靠近單一站點聚焦時才用到，延後到第一次 drawGather 才編譯
    this.bare = gl.createVertexArray()!
    this.vao = gl.createVertexArray()!
    this.buf = gl.createBuffer()!
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)
  }

  private u(p: WebGLProgram, k: string) {
    const key = `${p === this.spot ? 's' : p === this.stream ? 't' : p === this.ray ? 'r' : 'g'}${k}`
    if (!this.locs.has(key)) this.locs.set(key, this.gl.getUniformLocation(p, k))
    return this.locs.get(key)!
  }

  private begin(p: WebGLProgram, vp: Float32Array, t: number, px: number, mir: boolean) {
    const gl = this.gl
    gl.useProgram(p)
    gl.uniformMatrix4fv(this.u(p, 'V'), false, vp)
    gl.uniform1f(this.u(p, 'T'), t)
    gl.uniform1f(this.u(p, 'PX'), px)
    gl.uniform1f(this.u(p, 'MIR'), mir ? 1 : 0)
    gl.uniform1f(this.u(p, 'LOW'), this.low)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
  }

  drawSpots(list: readonly FlowSpot[], vp: Float32Array, t: number, px: number, mir: boolean) {
    const gl = this.gl, p = this.spot
    this.begin(p, vp, t, px, mir)
    gl.bindVertexArray(this.bare)
    for (const s of list) {
      if (s.s < 0.02 || s.lit < 0.02) continue
      gl.uniform4f(this.u(p, 'C'), s.x, s.y, s.z, s.s)
      gl.uniform4f(this.u(p, 'A'), s.mode, s.a, s.mask, s.under ? 1 : 0)
      gl.uniform3fv(this.u(p, 'COL'), MOOD_RGB[s.under ? 'echo' : s.mood])
      gl.uniform1f(this.u(p, 'AL'), Math.min(1.15, s.lit))
      gl.uniform1f(this.u(p, 'SEED'), s.seed)
      gl.drawArrays(gl.POINTS, 0, mir ? s.count >> 1 : s.count)
    }
    gl.bindVertexArray(null)
  }

  /** 時間的水流：沿著 pts 走，now＝走到第幾個點（之後的還沒發生，是冷的） */
  drawStream(pts: ReadonlyArray<readonly [number, number, number]>, now: number, width: number, size: number, dim: number, count: number, eye: readonly number[], vp: Float32Array, t: number, px: number, mir: boolean) {
    const gl = this.gl, p = this.stream
    this.begin(p, vp, t, px, mir)
    gl.bindVertexArray(this.bare)
    const n = Math.min(20, pts.length)
    if (n >= 2) {
      const a = new Float32Array(80)
      for (let i = 0; i < n; i++) a.set([pts[i]![0], 0, pts[i]![1], pts[i]![2]], i * 4)
      gl.uniform4fv(this.u(p, 'P'), a)
      gl.uniform1i(this.u(p, 'NP'), n)
      gl.uniform1f(this.u(p, 'NOW'), now)
      gl.uniform1f(this.u(p, 'WID'), width)
      gl.uniform1f(this.u(p, 'SZ'), size)
      gl.uniform1f(this.u(p, 'DIM'), dim)
      gl.uniform1f(this.u(p, 'DUST'), 0)
      gl.drawArrays(gl.POINTS, 0, mir ? count >> 1 : count)
    }
    if (!mir) {
      gl.uniform3f(this.u(p, 'EYE'), eye[0]!, eye[1]!, eye[2]!)
      gl.uniform1f(this.u(p, 'DUST'), 1)
      gl.drawArrays(gl.POINTS, 0, 900)
    }
    gl.bindVertexArray(null)
  }

  /** 日蝕的光冕：分數繞成一圈，高的方向伸得遠 */
  drawRays(c: readonly [number, number, number], r: number, rays: readonly number[], X: readonly number[], Y: readonly number[], eyeY: number, count: number, vp: Float32Array, t: number, px: number, mir: boolean) {
    if (rays.length === 0) return
    const gl = this.gl, p = this.ray, v = new Float32Array(8)
    v.set(rays.slice(0, 8))
    this.begin(p, vp, t, px, mir)
    gl.bindVertexArray(this.bare)
    gl.uniform4f(this.u(p, 'C'), c[0], c[1], c[2], r)
    gl.uniform3f(this.u(p, 'X'), X[0]!, X[1]!, X[2]!)
    gl.uniform3f(this.u(p, 'Y'), Y[0]!, Y[1]!, Y[2]!)
    gl.uniform1fv(this.u(p, 'RAY'), v)
    gl.uniform1i(this.u(p, 'NR'), Math.min(8, rays.length))
    gl.uniform1f(this.u(p, 'EY'), eyeY)
    gl.uniform1f(this.u(p, 'AL'), mir ? 0.3 : 0.36)
    gl.drawArrays(gl.POINTS, 0, mir ? count >> 1 : count)
    gl.bindVertexArray(null)
  }

  /** 從寫好的字裡取點，光粒要飛去的地方 */
  sample(src: { bytes: Uint8Array; w: number; h: number }) {
    const w = 384, k = src.w / w, h = Math.floor(src.h / k), on: number[] = []
    for (let y = 0; y < h; y++) { const row = Math.floor((y + 0.5) * k) * src.w; for (let x = 0; x < w; x++) if (src.bytes[row + Math.floor((x + 0.5) * k)]! > 110) on.push(y * w + x) }
    this.n = on.length === 0 ? 0 : Math.min(GATHER_N, on.length)
    const a = new Float32Array(this.n * 2)
    for (let i = 0; i < this.n; i++) {
      const k = on[Math.floor(((i + 0.5) / this.n) * on.length)]!
      a[i * 2] = ((k % w) + 0.5) / w; a[i * 2 + 1] = (Math.floor(k / w) + 0.5) / h
    }
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buf)
    this.gl.bufferData(this.gl.ARRAY_BUFFER, a, this.gl.DYNAMIC_DRAW)
  }

  drawGather(from: FlowSpot, quad: Float32Array, camX: readonly number[], g: number, vp: Float32Array, t: number, px: number) {
    if (this.n === 0) return
    if (!this.gather) {
      try { this.gather = this.compileProgram(GATHER_VS, FLOW_FS) } catch { return }
    }
    const gl = this.gl, p = this.gather
    this.begin(p, vp, t, px, false)
    gl.bindVertexArray(this.vao)
    gl.uniform4f(this.u(p, 'C'), from.x, from.y, from.z, from.s)
    gl.uniform4f(this.u(p, 'Q'), quad[0]!, quad[1]!, quad[2]!, quad[3]!)
    gl.uniform3f(this.u(p, 'K'), 0, quad[9]!, quad[10]!)
    gl.uniform3f(this.u(p, 'X'), camX[0]!, camX[1]!, camX[2]!)
    gl.uniform3fv(this.u(p, 'COL'), MOOD_RGB[from.mood])
    gl.uniform1f(this.u(p, 'G'), g)
    gl.uniform1f(this.u(p, 'AL'), 0.9)
    gl.drawArrays(gl.POINTS, 0, this.n)
    gl.bindVertexArray(null)
  }

  destroy() {
    const gl = this.gl
    for (const p of [this.spot, this.stream, this.gather, this.ray]) if (p) gl.deleteProgram(p)
    gl.deleteBuffer(this.buf); gl.deleteVertexArray(this.vao); gl.deleteVertexArray(this.bare)
  }
}
