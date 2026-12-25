// 山海日蝕的場景引擎（5.6.0 首頁，6.0.0 起全站共用，原生 WebGL2，沒有函式庫）。只管畫與點選，不抓資料、不碰路由。
// 由 HorizonStage.tsx 懶載入，各頁共用同一個，換頁只換鏡頭。資料怎麼來見 horizonModel.ts；著色器在 horizonGlsl.ts。
// 座標：x＝時間（-13 是 90 天前、0 是今天），z＝六道山脊（k 由後往前），y＝高度，水面 y=0。
import { SHADERS } from './horizonGlsl'
import { LABEL_H, nearestBox, placeLabels, riverLayout, rowLabels, type Box } from './horizonModel'

type V3 = [number, number, number]
export interface SceneNote { id: string; title: string; dim: number; i: number }
export interface SeaItem { id: string; title: string; meta: string; depth: number }
export interface SceneData {
  dims: ReadonlyArray<{ label: string; color: string }>
  heights: ReadonlyArray<ReadonlyArray<number>>
  values: ReadonlyArray<ReadonlyArray<number | null>>
  camps: readonly SceneNote[]
  dayLabel: (i: number) => string
}
/** 目標的一件依據：掛在哪條山脊的哪一天 */
export interface SceneEvidence { id: string; i: number; k: number; title: string; meta: string }
export interface SceneView {
  /** home＝山海全景（climb 時沿著一條稜線）、sea＝海面、thing＝海面但左邊留給標題、goal＝對著日蝕 */
  page: 'home' | 'sea' | 'thing' | 'goal'
  evidence: readonly SceneEvidence[]
  day: number
  climb: { k: number; i: number } | null
  /** 大數字；空字串＝這天沒有分數，不畫 */
  score: string
  sea: readonly SeaItem[]
  /** 事情頁：來龍去脈浮在海上，捲頁就沿著往回走。step＝捲多少像素走一件事 */
  river?: { step: number; items: ReadonlyArray<{ id: string; title: string; meta: string; /** 影響的面向顏色 */ tint?: string | null; /** 從這件事岔出去的人、案件 */ folk?: ReadonlyArray<{ id: string; title: string; meta: string }> }>; /** 正在讀其中一件：字先退到旁邊 */ read?: boolean } | null
  sel: string | null
  /** 目標離對準多近 0～1；null＝看不出來 */
  near: number | null
  rough: number
  disc: { title: string; word: string } | null
  /** 首頁天上的那盞燈：想法庫的入口。null＝不掛 */
  lamp?: { title: string; word: string } | null
}
export interface SceneHooks {
  onRidge: (k: number, i: number) => void
  onSea: (id: string) => void
  onEvidence: (id: string) => void
  onDisc: () => void
  onLamp: () => void
  /** 畫不動或顯示卡掉線：呼叫端要換回一般畫面 */
  onFail: (why: 'gl' | 'slow' | 'lost') => void
}
export interface HorizonScene {
  set: (v: SceneView) => void
  setSave: (on: boolean) => void
  setPaused: (on: boolean) => void
  destroy: () => void
}
interface Program { p: WebGLProgram; u: (n: string) => WebGLUniformLocation | null }
interface Target { b: WebGLFramebuffer; w: number; h: number; t: WebGLTexture | null; free: Array<() => void> }
interface Word extends SeaItem { el: HTMLButtonElement; tw: number; a: number; d: number; wait: number; rung: boolean; c: number[] | null }

const X0 = -13
/** 首頁那盞燈在畫面上的位置（0～1） */
const LAMP_WIDE = [0.455, 0.2], LAMP_TALL = [0.27, 0.41]
const ridgeZ = (k: number) => (k - 2.5) * 1.3
const norm = (a: number[]): V3 => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l) as V3 }
const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]) as V3
const cross = (a: number[], b: number[]): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k) as V3
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
const sstep = (a: number, b: number, v: number) => { const x = clamp((v - a) / (b - a), 0, 1); return x * x * (3 - 2 * x) }
const fract = (x: number) => x - Math.floor(x)
const hash = (x: number, y: number) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453)
const noise = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y)
  let f = x - i, g = y - j
  f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g)
  return (hash(i, j) * (1 - f) + hash(i + 1, j) * f) * (1 - g) + (hash(i, j + 1) * (1 - f) + hash(i + 1, j + 1) * f) * g
}
const fbm = (x: number, y: number) => noise(x, y) * 0.52 + noise(x * 2.1 + 7, y * 2.1 + 3) * 0.27 + noise(x * 4.3 + 1, y * 4.3 + 9) * 0.14 + noise(x * 8.7, y * 8.7) * 0.07
const linear = (h: string) => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2))

/** 太陽方向，與它左右、上下兩軸 */
const S = norm([0.7, 0.172, -0.7])
const SX = norm([S[2], 0, -S[0]])
const SY = cross(S, SX)
const SUN_R = 0.082
/** 水波模擬涵蓋的水面：中心 x、z 與邊長 */
const POND = [7, -2, 27]
const ROWS = 6, FOLK = 4, ALL = ROWS + FOLK, ROW_H = 208, ROW_W = 1536, FONT_PX = 84
const SANS = '"Noto Sans TC","Noto Sans CJK TC","PingFang TC","Microsoft JhengHei",sans-serif'

type Shot = [V3, V3]
const WIDE: Record<string, Shot> = { home: [[-4.6, 2.9, 9.6], [2.6, 2.4, -1.4]], sea: [[2.4, 4.4, 8], [7.2, 1.7, 0.3]], goal: [[-5.6, 3.3, 5.2], [1.3, 3.5, -5.4]], map: [[-2.5, 14, 8], [-3, 0, -0.6]] }
const TALL: Shot = [[-7.4, 4.6, 12.4], [1.4, 3.1, -1.4]]
const PHONE: Shot = [[-7.4, 4.6, 12.4], [3.1, 3.2, -1.4]]
const TALL_GOAL: Shot = [[-6.6, 4.4, 6.4], [2.6, 3.6, -4.6]]
const PHONE_GOAL: Shot = [[-6.6, 4.6, 6.4], [3.4, 6, -4.6]]

export function createHorizonScene(host: HTMLElement, scroller: HTMLElement, data: SceneData, hooks: SceneHooks, opt: { still: boolean; save: boolean }): HorizonScene {
  const N = data.heights[0].length, still = opt.still
  const cv = document.createElement('canvas')
  cv.className = 'hsk-gl'
  cv.setAttribute('aria-hidden', 'true')
  // failIfMajorPerformanceCaveat：沒有顯示卡加速（純軟體繪圖）時直接說不行，否則整個分頁會卡死
  const glx = cv.getContext('webgl2', { failIfMajorPerformanceCaveat: true, antialias: false, alpha: false, powerPreference: 'high-performance' })
  if (!glx) throw new Error('webgl2 unavailable')
  // 有些瀏覽器用純軟體繪圖也不算「效能警告」，所以再認一次繪圖裝置的名稱
  const info = glx.getExtension('WEBGL_debug_renderer_info')
  const renderer = String(glx.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : glx.RENDERER))
  if (/swiftshader|llvmpipe|softpipe|basic render/i.test(renderer)) { glx.getExtension('WEBGL_lose_context')?.loseContext(); throw new Error('software rendering') }
  const gl: WebGL2RenderingContext = glx
  const tags = document.createElement('div')
  tags.className = 'hsk-tags'
  host.append(cv, tags)

  let view: SceneView = { page: 'home', evidence: [], day: N - 1, climb: null, score: '', sea: [], sel: null, near: null, rough: 1, disc: null }
  let save = opt.save, paused = false, dead = false
  let W = innerWidth, H = innerHeight
  const xOf = (i: number) => X0 - (i / (N - 1)) * X0

  // ── 地形 ──
  /** [山脊高, 底高]；底高 < 0 是海 */
  const land = (x: number, z: number): [number, number] => {
    const u = clamp((x - X0) / -X0 * (N - 1), 0, N - 1.001), i = Math.floor(u), f = u - i
    let h = 0
    for (let k = 0; k < 6; k++) {
      const d = (z - ridgeZ(k)) / 0.5
      if (Math.abs(d) < 3) h += (data.heights[k][i] * (1 - f) + data.heights[k][i + 1] * f) * Math.exp(-d * d)
    }
    const m = sstep(1.5, -0.15, x) * sstep(-17, -12, x)
    const r1 = 1 - Math.abs(noise(x * 1.7 + 3, z * 1.7) * 2 - 1), r2 = 1 - Math.abs(noise(x * 4.1, z * 4.1 + 5) * 2 - 1)
    const far = sstep(-7.5, -15, z) * sstep(9, -5, x) * Math.pow(fbm(x * 0.23 + 4, z * 0.23), 1.5) * 8.5
    return [h * m * (0.76 + r1 * 0.26 + r2 * 0.09), -0.42 + m * sstep(4.6, 3.2, Math.abs(z)) * (0.2 + 0.35 * fbm(x * 1.3, z * 1.3)) + far]
  }
  let grow = still ? 1 : 0, sink = 0, focusAll = 0, focus = [0, 0, 0, 0, 0, 0]
  const rise = (k: number) => 1 - sink * 0.96 * (1 - focus[k])
  const crest = (i: number, k: number, up: number): V3 => { const x = xOf(i), z = ridgeZ(k), a = land(x, z); return [x, a[0] * grow * rise(k) + a[1] + up, z] }

  // ── 鏡頭 ──
  let VP = new Float32Array(16), cam: V3 = [0, 0, 0], B: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], asp = 1, fov = 0.7
  const basis = (p: number[], t: number[]): V3[] => { const z = norm(sub(p, t)), x = norm(cross([0, 1, 0], z)); return [x, cross(z, x), z] }
  const setCam = (p: V3, t: V3) => {
    const [x, y, z] = (B = basis(p, t))
    const f = 1 / Math.tan(fov / 2), n = 0.1, F = 400, a = (F + n) / (n - F), b = 2 * F * n / (n - F)
    const v = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, p), -dot(y, p), -dot(z, p), 1]
    cam = p; VP = new Float32Array(16)
    for (let c = 0; c < 4; c++) { VP[c * 4] = v[c * 4] * f / asp; VP[c * 4 + 1] = v[c * 4 + 1] * f; VP[c * 4 + 2] = v[c * 4 + 2] * a + v[c * 4 + 3] * b; VP[c * 4 + 3] = -v[c * 4 + 2] }
  }
  const proj = (p: number[], w1 = 1): [number, number] | null => {
    const w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15] * w1
    if (w <= 0.05) return null
    return [(VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12] * w1) / w * 0.5 + 0.5, 0.5 - (VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13] * w1) / w * 0.5]
  }
  const rayOf = (b: V3[], x: number, y: number): V3 => { const f = Math.tan(fov / 2), a = (x * 2 - 1) * f * asp, o = (1 - y * 2) * f; return [0, 1, 2].map((i) => b[0][i] * a + b[1][i] * o - b[2][i]) as V3 }
  /** 畫面上一點 → 水面上的 [x, z, 距離] */
  const onWater = (c: number[], b: V3[], x: number, y: number): number[] | null => {
    const d = rayOf(b, x, y)
    if (d[1] > -0.02) return null
    const k = -c[1] / d[1]
    return k > 45 ? null : [c[0] + d[0] * k, c[2] + d[2] * k, k]
  }
  /** 畫面上一點 → 打到哪座山、哪一天 */
  const onRidge = (nx: number, ny: number): { k: number; i: number } | null => {
    const d = norm(rayOf(B, nx, ny))
    for (let q = 1; q < 30; q += 0.1 + q * 0.006) {
      const x = cam[0] + d[0] * q, y = cam[1] + d[1] * q, z = cam[2] + d[2] * q
      if (y < -0.1 || (y > 6 && d[1] > 0)) return null
      if (x < X0 - 0.2 || x > 0.3 || Math.abs(z) > 3.9) continue
      const k = clamp(Math.round(z / 1.3 + 2.5), 0, 5), l = land(x, z)
      // 分數低的山幾乎是平的，甚至在水面下：只要點在那條稜線的位置就算
      if (y < Math.max(0, l[0] * grow * rise(k) + l[1])) return { k, i: clamp(Math.round((x - X0) / -X0 * (N - 1)), 0, N - 1) }
    }
    return null
  }

  // ── 轉視角：拖曳時繞著山轉，左右 yaw、上下 pitch；aim 是拖到的角度，turn 是畫面上慢慢跟過去的 ──
  let turn: [number, number] = [0, 0], aim: [number, number] = [0, 0]
  let grab: { id: number; x: number; y: number; from: [number, number]; moved: boolean } | null = null, dragged = false
  const orbit = (c: Shot, pivot: V3, k: number): Shot => {
    const yaw = turn[0] * k, pitch = turn[1] * k
    if (Math.abs(yaw) + Math.abs(pitch) < 1e-4) return c
    const o = sub(c[0], pivot), r = Math.hypot(...o), a = Math.atan2(o[0], o[2]) + yaw, e = clamp(Math.asin(clamp(o[1] / r, -1, 1)) + pitch, 0.06 + Math.max(0, -yaw) * 0.85, 1.25)
    const eye: V3 = [pivot[0] + Math.sin(a) * Math.cos(e) * r, pivot[1] + Math.sin(e) * r, pivot[2] + Math.cos(a) * Math.cos(e) * r]
    // 不鑽進山裡（往過去那側轉時，上面那行會順便抬高，從山頂上方看過去）
    const l = land(eye[0], eye[2]); eye[1] = Math.max(eye[1], l[0] + l[1] + 0.7, 0.7)
    // 轉得越多，越把山擺到畫面中間
    const q = sub(c[1], pivot), cs = Math.cos(yaw), sn = Math.sin(yaw)
    const look: V3 = [pivot[0] + q[0] * cs + q[2] * sn, c[1][1], pivot[2] + q[2] * cs - q[0] * sn]
    return [eye, mix(look, pivot, 0.75 * Math.min(1, Math.abs(yaw) / 0.8 + Math.abs(pitch) / 0.5))]
  }

  // ── 顯示卡資源 ──
  const small = W < 700
  const hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
  gl.getExtension('OES_texture_float_linear')
  const compile = ([vs, fs]: [string, string], name: string): Program => {
    const p = gl.createProgram()!
    for (const [type, code] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, code); gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${name}: ${gl.getShaderInfoLog(s)}`)
      gl.attachShader(p, s)
    }
    ;['p', 'dn', 'co'].forEach((n, i) => gl.bindAttribLocation(p, i, n))
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${name}: ${gl.getProgramInfoLog(p)}`)
    const cache: Record<string, WebGLUniformLocation | null> = {}
    return { p, u: (n) => (n in cache ? cache[n] : (cache[n] = gl.getUniformLocation(p, n))) }
  }
  const mesh = (d: Float32Array, sizes: number[], ix?: Uint32Array) => {
    const v = gl.createVertexArray()!, stride = sizes.reduce((a, b) => a + b) * 4
    gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW)
    let o = 0
    sizes.forEach((s, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, stride, o); o += s * 4 })
    if (ix) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW) }
    return v
  }
  const gridIndex = (gx: number, gz: number) => {
    const a = new Uint32Array(gx * gz * 6)
    let n = 0
    for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) { const q = j * (gx + 1) + i, b = q + gx + 1; a.set([q, b, q + 1, q + 1, b, b + 1], n); n += 6 }
    return a
  }
  const texture = (w: number, h: number, f: number) => {
    const x = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h)
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b)
    return x
  }
  const makeTarget = (w0: number, h0: number, o: { samples?: number; depth?: boolean } = {}): Target => {
    const w = Math.max(2, w0 | 0), h = Math.max(2, h0 | 0), f = hdr ? gl.RGBA16F : gl.RGBA8, b = gl.createFramebuffer()!
    const r: Target = { b, w, h, t: null, free: [] }
    gl.bindFramebuffer(gl.FRAMEBUFFER, b)
    const buffer = (fm: number, at: number) => {
      const x = gl.createRenderbuffer()
      gl.bindRenderbuffer(gl.RENDERBUFFER, x); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, o.samples ?? 0, fm, w, h)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, x); r.free.push(() => gl.deleteRenderbuffer(x))
    }
    if (o.samples !== undefined) buffer(f, gl.COLOR_ATTACHMENT0)
    else { const t = (r.t = texture(w, h, f)); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); r.free.push(() => gl.deleteTexture(t)) }
    if (o.depth) buffer(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT)
    r.free.push(() => gl.deleteFramebuffer(b))
    return r
  }

  let P: Record<string, Program>
  try { P = Object.fromEntries(Object.entries(SHADERS).map(([k, s]) => [k, compile(s, k)])) } catch (e) { cv.remove(); tags.remove(); throw e }
  let seed = 11
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const vEmpty = gl.createVertexArray()!
  const gx = small ? 280 : 440, gz = small ? 170 : 260
  const landIx = gridIndex(gx, gz)
  const vLand = (() => {
    const C = data.dims.map((d) => linear(d.color)), d = new Float32Array((gx + 1) * (gz + 1) * 11), e = 0.035
    let n = 0
    for (let j = 0; j <= gz; j++) for (let i = 0; i <= gx; i++) {
      const x = -22 + i / gx * 31, q = j / gz * 2 - 1, z = q * (4.8 + Math.abs(q) ** 3 * (q < 0 ? 22 : 2)), a = land(x, z), b = land(x + e, z), c = land(x, z + e)
      let w = 1e-4, col = [0, 0, 0]
      for (let m = 0; m < 6; m++) { const g = Math.exp(-(((z - ridgeZ(m)) / 0.62) ** 2)); w += g; col = col.map((v, y) => v + C[m][y] * g) }
      d.set([x, z, a[0], a[1], (b[0] - a[0]) / e, (c[0] - a[0]) / e, (b[1] - a[1]) / e, (c[1] - a[1]) / e, ...col.map((v) => v / w)], n); n += 11
    }
    return mesh(d, [4, 4, 3], landIx)
  })()
  const gw = small ? 130 : 200, waterIx = gridIndex(gw, gw)
  const vWater = (() => {
    const d = new Float32Array((gw + 1) ** 2 * 4), s = (q: number) => q * (9 + Math.abs(q) ** 5 * 330)
    let n = 0
    for (let j = 0; j <= gw; j++) for (let i = 0; i <= gw; i++) { const x = s(i / gw * 2 - 1) - 4, z = s(j / gw * 2 - 1), a = land(x, z); d.set([x, z, a[0], Math.abs(z) > 19 || x < -21 ? -0.42 : a[1]], n); n += 4 }
    return mesh(d, [4], waterIx)
  })()
  const nDust = small ? 500 : 1100, vDust = mesh(Float32Array.from({ length: nDust * 4 }, rnd), [4])
  const numTex = gl.createTexture(), seaTex = gl.createTexture()
  let pond = hdr ? [makeTarget(256, 256), makeTarget(256, 256)] : null
  for (const x of pond ?? []) { gl.bindFramebuffer(gl.FRAMEBUFFER, x.b); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT) }

  let q = save ? 0.6 : 1, slow = 0, crawl = 0
  let F0: { ms: Target; sc: Target; rf: Target; ry: Target; bl: Target[] } | null = null
  let madeH = H
  const size = () => {
    W = innerWidth; H = madeH = innerHeight
    const r = Math.min(devicePixelRatio || 1, 1.5) * q
    cv.width = Math.max(2, Math.round(W * r)); cv.height = Math.max(2, Math.round(H * r)); asp = W / H
    if (F0) [F0.ms, F0.sc, F0.rf, F0.ry, ...F0.bl].forEach((x) => x.free.forEach((f) => f()))
    const w = cv.width, h = cv.height
    const most = (gl.getInternalformatParameter(gl.RENDERBUFFER, hdr ? gl.RGBA16F : gl.RGBA8, gl.SAMPLES) as Int32Array | null)?.[0] ?? 0
    F0 = { ms: makeTarget(w, h, { samples: q > 0.6 ? Math.min(4, most) : 0, depth: true }), sc: makeTarget(w, h), rf: makeTarget(w / 2, h / 2, { depth: true }), ry: makeTarget(w / 4, h / 4), bl: [1, 2, 3, 4, 5, 6].map((i) => makeTarget(w >> i, h >> i)) }
  }

  // ── 大數字：畫成貼圖立在海上 ──
  let numKey = '', numAsp = 0.8
  const drawNum = () => {
    if (view.score === numKey || !view.score) return
    numKey = view.score
    const c = document.createElement('canvas'); c.width = c.height = 512
    const x = c.getContext('2d')!
    x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '200 640px "Saira Condensed","Arial Narrow",sans-serif'
    const m = x.measureText(numKey), w = m.width || 1, h = m.actualBoundingBoxAscent || 1
    x.setTransform(490 / w, 0, 0, 500 / h, 256, 506); x.fillText(numKey, 0, 0); numAsp = w / h
    gl.bindTexture(gl.TEXTURE_2D, numTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  }

  // ── 知識海：文字浮在水面，深度＝多久以前 ──
  let drops: number[][] = [], bank = 0
  const drop = (x: number, z: number, k: number, rad = 0.32) => { if (drops.length < 8 && !still) drops.push([(x - POND[0]) / POND[2] + 0.5, (z - POND[1]) / POND[2] + 0.5, k, rad / POND[2]]) }
  const rgbOf = (c: string | null | undefined): number[] => { const m = c ? /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(c) : null; return m ? [1, 2, 3].map((i) => (parseInt(m[i]!, 16) / 255) ** 1.6 * 1.25) : [1, 0.58, 0.26] }
  const page2d = document.createElement('canvas'); page2d.width = ROW_W; page2d.height = ALL * ROW_H
  let flow = 0, stones: Array<(Word & { at: number }) | null> = [], stoneKey = '', folk: Word[] = [], folkKey = ''
  let words: Word[] = [], wordKey = '\u0000', hotWord: string | null = null
  const paintWords = () => {
    const x = page2d.getContext('2d')!
    x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#000'; x.fillRect(0, 0, ROW_W, ALL * ROW_H); x.fillStyle = '#fff'; x.textAlign = 'center'
    words.forEach((it, i) => {
      x.font = `700 ${FONT_PX}px ${SANS}`; it.tw = clamp(x.measureText(it.title).width, 300, 1440); x.fillText(it.title, 768, i * ROW_H + 96, 1440)
      x.font = `500 50px ${SANS}`; x.globalAlpha = 0.8; x.fillText(it.meta, 768, i * ROW_H + 172, 1440); x.globalAlpha = 1
    })
    gl.bindTexture(gl.TEXTURE_2D, seaTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page2d); gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  }
  const setWords = (items: readonly SeaItem[]) => {
    words.forEach((w) => w.el.remove())
    words = items.slice(0, ROWS).map((it, i) => {
      const el = document.createElement('button')
      el.type = 'button'; el.className = 'hsk-word'; el.textContent = `${it.title}，${it.meta}`; el.style.visibility = 'hidden'
      el.onclick = () => { const w = words.find((v) => v.id === it.id); if (w?.c) drop(w.c[0], w.c[1], 0.09, 0.6); hooks.onSea(it.id) }
      el.onpointerenter = el.onfocus = () => { hotWord = it.id }
      el.onpointerleave = el.onblur = () => { if (hotWord === it.id) hotWord = null }
      tags.append(el)
      return { ...it, el, tw: 300, a: 0, d: 1, wait: i * 0.16, rung: false, c: null }
    })
    hotWord = null
    paintWords()
  }
  // 時間之河的一排：長的標題折成兩行，照原文寫
  const paintStone = (row: number, title: string, meta: string): number => {
    const x = page2d.getContext('2d')!, y = row * ROW_H
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.fillStyle = '#000'; x.fillRect(0, y, ROW_W, ROW_H); x.fillStyle = '#fff'; x.textAlign = 'center'
    x.font = `700 ${FONT_PX}px ${SANS}`
    let w = x.measureText(title).width
    if (w <= 1240) x.fillText(title, 768, y + 88)
    else {
      x.font = `700 68px ${SANS}`
      const most = clamp(x.measureText(title).width * 0.54, 700, 1440), out = ['']
      for (const c of title.match(/[（「『《(]?(?:[\w.,:/#%+-]{1,16}|[\s\S])[，。、；：！？）」』》)…]*/gu) ?? [title]) { if (out[out.length - 1] && x.measureText(out[out.length - 1]! + c).width > most && out.length < 2) out.push(c.trim()); else out[out.length - 1] += c }
      if (x.measureText(out[1]!).width > 1440) { while (x.measureText(`${out[1]}…`).width > 1440) out[1] = [...out[1]!].slice(0, -1).join(''); out[1] += '…' }
      out.forEach((l, i) => x.fillText(l, 768, y + 62 + i * 74)); w = Math.max(...out.map((l) => x.measureText(l).width))
    }
    x.font = `500 46px ${SANS}`; x.globalAlpha = 0.85; x.fillText(meta, 768, y + (w <= 1240 && title.length < 18 ? 160 : 192), 1440); x.globalAlpha = 1
    return clamp(w, 300, 1440)
  }
  // 窄螢幕：底下的按鈕與上面的說明各佔到哪裡，水面的字排在中間，不跟按鈕疊在一起
  let bed: { oarTop: number | null; textBottom: number } = { oarTop: null, textBottom: 0 }, bedAt = 0, bedY = 0.75
  const lay = () => riverLayout({ W, H, folk: folk.length, oarTop: bed.oarTop })
  /** 離眼前第 u 件的位置：0＝眼前、越遠越靠近日蝕底下，負的從腳邊流走 */
  const along = (u: number): [number, number, number] => {
    const k = u >= 0 ? 1 - Math.exp(-u * 0.52) : u * 0.55, m = W < 900
    return m ? [0.5 + 0.1 * k, bedY - (bedY - 0.46) * k, (W < 600 ? 21 : 30) * (1 - 0.5 * Math.max(0, k))] : [0.585 + 0.155 * k, 0.79 - 0.5 * k, 37 * (1 - 0.56 * Math.max(0, k))]
  }
  /** 從眼前那件事岔出去的支流字 */
  const fork = (i: number): [number, number, number] => (W < 900 ? lay().folk[i] ?? [0.5, 0.8, 15] : [Math.min(0.885 - i * 0.012, 1 - (((folk[i]?.tw ?? 300) * (23 - i * 1.3)) / FONT_PX / 2 + 56) / W), 0.86 - i * 0.105, 23 - i * 1.3])
  /** 每一則在基準鏡頭下的畫面位置（0～1）與字級（px） */
  const spot = (i: number, n: number): [number, number, number] => {
    if (view.page === 'home') return [Math.min(0.83, 1 - 250 / W), (view.day < N - 10 ? [0.59, 0.665, 0.74] : [0.635, 0.725, 0.825])[i] ?? 0.8, [21, 24, 27][i] ?? 24]
    const u = n > 1 ? i / (n - 1) : 0
    const sea = view.page === 'sea'
    if (W < 900) return [0.5 + [-0.04, 0.05, -0.03, 0.04, -0.05, 0.03][i], (sea ? 0.7 : 0.62) - u * (sea ? 0.2 : 0.24), (W < 600 ? 20 : 27) - u * 4]
    return sea ? [[0.58, 0.8, 0.55, 0.78, 0.6, 0.8][i], 0.68 - u * 0.38, 32 - u * 10] : [[0.6, 0.8, 0.56, 0.77, 0.62, 0.8][i], 0.66 - u * 0.36, 31 - u * 8]
  }

  // ── 標籤（真的按鈕，鍵盤也點得到） ──
  let hover: { k: number; i: number; title?: string } | null = null, hotDim = -1, discHot = false, probe: [number, number] | null = null, ridgeX = -20
  const dimEls = data.dims.map((d, k) => {
    const b = document.createElement('button'), n = document.createElement('span'), v = document.createElement('b')
    b.type = 'button'; b.className = 'hsk-dim'; b.style.setProperty('--c', d.color); n.textContent = d.label; b.append(n, v)
    b.onclick = () => hooks.onRidge(k, view.day)
    b.onpointerenter = b.onfocus = () => { hotDim = k }
    b.onpointerleave = b.onblur = () => { hotDim = -1 }
    tags.append(b)
    return { b, v, w: 0, at: null as [number, number] | null }
  })
  let textBoxes: Box[] = [], wordBoxes: Box[] = [], clear = true, textAt = 0, row: [number, number] = [20, 84], inRow = false, rowLock = false, setAt = performance.now()
  const tip = document.createElement('div'); tip.className = 'hsk-tip'
  const tipHead = document.createElement('b'), tipDay = document.createElement('span'), tipNote = document.createElement('em')
  tip.append(tipHead, tipDay, tipNote)
  const disc = document.createElement('button'); disc.type = 'button'; disc.className = 'hsk-disc'; disc.dataset.testid = 'hsk-disc'
  const discTitle = document.createElement('b'), discWord = document.createElement('span')
  disc.append(discTitle, discWord); disc.onclick = () => hooks.onDisc()
  disc.onpointerenter = disc.onfocus = () => { discHot = true }
  disc.onpointerleave = disc.onblur = () => { discHot = false }
  const lamp = document.createElement('button'); lamp.type = 'button'; lamp.className = 'hsk-lamp'; lamp.dataset.testid = 'hsk-lamp'; lamp.style.visibility = 'hidden'
  const lampPaper = document.createElement('i'), lampTitle = document.createElement('b'), lampWord = document.createElement('span')
  lamp.append(lampPaper, lampTitle, lampWord); lamp.onclick = () => hooks.onLamp()
  let lampHot = false, lampOn = 0, lampAt: V3 = [0, 0, 0]
  lamp.onpointerenter = lamp.onfocus = () => { lampHot = true }
  lamp.onpointerleave = lamp.onblur = () => { lampHot = false }
  const back = document.createElement('button'); back.type = 'button'; back.className = 'hsk-turn'; back.dataset.testid = 'hsk-turn'; back.textContent = '轉回正面'; back.style.visibility = 'hidden'
  back.onclick = () => { aim = [0, 0]; hover = null; probe = null; rowLock = false; setAt = lastInput = performance.now() }
  tags.append(tip, disc, lamp, back)
  const place = (el: HTMLElement, p: number[] | null, ax: number, ay: number) => {
    const a = p && proj(p)
    if (!a || a[0] < -0.02 || a[0] > 1.02 || a[1] < 0.1 || a[1] > 1) { el.style.visibility = 'hidden'; return }
    el.style.visibility = ''
    const w = el.offsetWidth
    el.style.transform = `translate(${clamp(a[0] * W + ax * w, 10, Math.max(10, W - w - 10)).toFixed(1)}px,${(a[1] * H + ay * el.offsetHeight).toFixed(1)}px)`
  }

  // ── 每一格 ──
  let C: Shot = [[-9, 1.1, 11], [3, 1.8, -2]], scan = 0, numFade = 0, expo = still ? 1 : 0, moon = 0.05, rough = 1.2
  let mx = 0, my = 0, sx = 0, sy = 0, last = 0, t = 20, raf = 0, lastInput = performance.now()
  interface Beam { i: number; k: number; w: number; p: V3; q: V3; el: HTMLButtonElement }
  let beams: Beam[] = [], beamKey = '', hotBeam = -1
  const setBeams = (list: readonly SceneEvidence[]) => {
    const key = list.map((e) => `${e.id}|${e.i}|${e.k}|${e.title}`).join('\n')
    if (key === beamKey) return
    beamKey = key; hotBeam = -1
    beams.forEach((e) => e.el.remove())
    beams = list.slice(0, 3).map((e, n) => {
      const el = document.createElement('button'), day2 = document.createElement('span')
      el.type = 'button'; el.className = 'hsk-ev'; el.style.visibility = 'hidden'; day2.textContent = e.meta; el.append(e.title, day2)
      el.onclick = () => hooks.onEvidence(e.id)
      el.onpointerenter = el.onfocus = () => { hotBeam = n }
      el.onpointerleave = el.onblur = () => { if (hotBeam === n) hotBeam = -1 }
      tags.append(el)
      return { i: e.i, k: e.k, w: 0, p: [0, 0, 0], q: [0, 0, 0], el }
    })
  }
  const target = (r: Target | null) => { gl.bindFramebuffer(gl.FRAMEBUFFER, r ? r.b : null); gl.viewport(0, 0, r ? r.w : cv.width, r ? r.h : cv.height) }

  const frame = (now: number) => {
    raf = 0
    if (dead || paused || document.hidden) return
    raf = requestAnimationFrame(frame)
    const real = now - last
    // 省電、減少動態、或 20 秒沒動：降到約 30 fps
    if ((save || still || now - lastInput > 20_000) && real < 30) return
    last = now
    const dt = Math.min(0.05, real / 1000 || 0.016), f0 = F0!
    if (!still) t += dt
    if (real < 400) {
      const limit = save || still || now - lastInput > 20_000 ? 48 : 38 // 鎖在 30 fps 的手機不算慢
      slow = real > limit ? slow + (real > 90 ? 6 : 1) : Math.max(0, slow - 1)
      if (slow > 40 && q > 0.45) { q *= 0.78; slow = 0; size(); return }
    }
    // 已經降到最低還是慢到像幻燈片：交給呼叫端換回一般畫面
    crawl = real > 140 ? crawl + 1 : Math.max(0, crawl - 1)
    if (crawl > 20 && q <= 0.45) { fail('slow'); return }

    const E = (r: number) => (still ? 1 : 1 - Math.exp(-dt * r)), k = E(1.7)
    const { page, climb, day } = view, home = page === 'home', goal = page === 'goal'
    expo += (1 - expo) * E(0.9)
    if (expo > 0.2) grow += (1 - grow) * E(0.95)
    scan += (xOf(day) - scan) * E(9); sx += (mx - sx) * k; sy += (my - sy) * k
    const away = Math.hypot(aim[0], aim[1]) > 0.01 || Math.hypot(turn[0], turn[1]) > 0.02
    numFade += ((home && !climb && view.score && !away ? 1 : 0) - numFade) * E(away ? 8 : 3.5)
    // 轉過視角，立在海上的大數字會跑出畫面：改由頁面上的小數字接手
    scroller.toggleAttribute('data-turned', away && home)
    const tall = asp < 0.95
    let g: Shot = goal ? (asp < 0.6 ? PHONE_GOAL : tall ? TALL_GOAL : WIDE.goal) : !home ? WIDE.sea : asp < 0.6 ? PHONE : tall ? TALL : WIDE.home
    if (climb && home) {
      const x = xOf(climb.i), h = data.heights[climb.k][climb.i], z = ridgeZ(climb.k)
      g = tall ? [[x - 1.9, h * 0.7 + 2.6, z + 8.6], [x + (asp < 0.6 ? 0.7 : 2), h * 0.4 - (asp < 0.6 ? 0.5 : 0.3), z - 0.6]] : [[x - 2.6, h * 0.55 + 2, z + 7], [x - 0.1, h * 0.5 + 1.15, z - 0.6]]
    }
    const river = page === 'thing' && view.river && view.river.items.length > 0 ? view.river : null, long = river ? (river.items.length - 1) * river.step : 0
    const want0 = river ? clamp(scroller.scrollTop / river.step, 0, river.items.length - 1) : 0
    flow = river ? (Math.abs(want0 - flow) > 6 ? want0 : flow + (want0 - flow) * E(7)) : 0
    if (river) { const go = 1.8 * (1 - Math.exp(-flow * 0.18)); g = [[g[0][0] + go * 0.5, g[0][1] - go * 0.25, g[0][2] - go], [g[1][0] + go * 0.5, g[1][1] - go * 0.1, g[1][2] - go]] }
    const base = g, s = Math.min(1, Math.max(0, scroller.scrollTop - long) / (H * 0.9))
    if (s > 0) { const e = s * s * (3 - 2 * s); g = [mix(g[0], WIDE.map[0], e), mix(g[1], WIDE.map[1], e)] }
    const pull = home && !climb ? (day - (N - 1)) / (N - 1) * 2.4 : 0, sway = still ? 0 : Math.sin(t * 0.11) * 0.3
    C = [mix(C[0], [g[0][0] + pull + sx * 0.8, Math.max(0.7, g[0][1] - sy * 0.5), g[0][2] + sway + sx * 0.4], k), mix(C[1], [g[1][0] + pull * 1.3, g[1][1], g[1][2]], k)]
    fov = tall ? 0.92 : 0.7
    turn = [turn[0] + (aim[0] - turn[0]) * E(9), turn[1] + (aim[1] - turn[1]) * E(9)]
    // 往下捲時收回來，下面的內文配固定的俯瞰鏡頭
    const eye = orbit(C, climb && home ? [xOf(climb.i), data.heights[climb.k][climb.i] * 0.5, ridgeZ(climb.k)] : [-3, 0.9, 0], 1 - Math.min(1, s * 1.6))
    const turned = Math.hypot(turn[0], turn[1])
    back.style.visibility = home && s < 0.25 && Math.hypot(aim[0], aim[1]) > 0.01 ? '' : 'hidden'
    if (probe && home && s < 0.25) {
      const h: typeof hover = onRidge(probe[0], probe[1])
      if (h) { const n = data.camps.filter((c) => c.dim === h.k && Math.abs(c.i - h.i) <= 2).sort((a, b) => Math.abs(a.i - h.i) - Math.abs(b.i - h.i))[0]; if (n) { h.i = n.i; h.title = n.title } }
      hover = h; probe = null; scroller.style.cursor = h ? 'pointer' : 'grab'
    }
    const F = home ? hover ?? climb ?? (hotDim >= 0 ? { k: hotDim, i: day } : null) : null, main = climb ?? F
    focusAll += ((F ? 1 : 0) - focusAll) * E(6)
    if (main) focus = focus.map((v, j) => v + ((j === main.k || j === F?.k ? 1 : 0) - v) * E(7))
    sink += ((climb && home ? 1 : 0) - sink) * E(2)
    if (F) ridgeX += (xOf(F.i) - ridgeX) * (focusAll < 0.1 ? 1 : E(14))
    // 露出的光：越近越多；看不出來就只留一線
    moon += (((view.near === null ? 0.03 : Math.pow(0.15 + 0.4 * view.near, 1.5) * 0.5) + (discHot ? 0.13 : 0)) - moon) * E(3)
    rough += ((home ? view.rough : 0.5) - rough) * E(1.4)
    setCam(eye[0], eye[1])
    drawNum()

    // 沒用到的光束長度也要大於 0，否則著色器除以 0，整個畫面變死白
    const f = Math.tan(fov / 2), rays = new Float32Array([1, 0, 1.6, 0, 1, 0, 1.6, 0, 1, 0, 1.6, 0])
    beams.forEach((e, i) => {
      e.w += ((goal ? (hotBeam < 0 ? 0.34 : hotBeam === i ? 1 : 0.1) : home && !climb && discHot ? 0.8 : 0) - e.w) * E(5)
      const a = crest(e.i, e.k, -0.05), d = norm(sub(a, cam)), v = [dot(d, SX), dot(d, SY)], l = Math.hypot(...v) || 1
      e.p = a; e.q = S.map((x, j) => x + (SX[j] * (v[0] / l) + SY[j] * (v[1] / l)) * SUN_R * 1.1) as V3
      rays.set([v[0] / l, v[1] / l, 1.6, e.w * 0.9], i * 4)
    })
    const use = (n: string, mirror: number) => {
      const p = P[n]
      gl.useProgram(p.p); gl.uniformMatrix4fv(p.u('VP'), false, VP); gl.uniform3fv(p.u('cam'), cam); gl.uniform3fv(p.u('S'), S)
      const one: Record<string, number> = { t, grow, mir: mirror, mn: moon, snk: sink, foa: focusAll, hx: ridgeX, scan: home && s < 0.6 && !climb ? scan : -99, H: mirror ? f0.rf.h : cv.height }
      for (const u in one) gl.uniform1f(p.u(u), one[u])
      gl.uniform2f(p.u('res'), cv.width, cv.height); gl.uniform1fv(p.u('foc'), focus); gl.uniform4fv(p.u('ry'), rays)
      return p
    }
    const world = (m: number) => {
      const p = use('sky', m)
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND)
      ;['bx', 'by', 'bz'].forEach((n, i) => gl.uniform3fv(p.u(n), B[i])); gl.uniform2f(p.u('ta'), f * asp, f)
      gl.bindVertexArray(vEmpty); gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.enable(gl.DEPTH_TEST); use('ter', m); gl.bindVertexArray(vLand); gl.drawElements(gl.TRIANGLES, landIx.length, gl.UNSIGNED_INT, 0)
    }
    // 數字的位置依首頁取景換算，鏡頭移動時像立在遠處
    const [bx, by, bz] = basis(base[0], base[1]), D = 30, nh = (tall ? 0.26 : 0.5) * f * D, ny = (tall ? 0.4 : 0.1) * f * D
    const ncx = (2 * Math.max(20, (W - 1320) / 2) / W - 1) * f * asp * D + nh * numAsp * 0.5
    // 天上的燈：掛在大數字與日蝕中間，跟著取景換算，轉視角時像真的在那裡
    const LD = 16, lx = tall ? LAMP_TALL : LAMP_WIDE
    lampAt = base[0].map((v, i) => v + bx[i] * (lx[0] * 2 - 1) * f * asp * LD + by[i] * ((1 - lx[1] * 2) * f * LD + (still ? 0 : Math.sin(t * 0.5) * 0.05)) - bz[i] * LD) as V3
    lampOn += ((home && !climb && view.lamp ? (lampHot ? 1.5 : 1) : 0) - lampOn) * E(4)
    const glow = (m: number) => {
      let p: Program
      gl.enable(gl.BLEND); gl.depthMask(false); gl.bindVertexArray(vEmpty)
      if (numFade > 0.01 && numKey) {
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA)
        p = use('num', m); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, numTex)
        gl.uniform3fv(p.u('at'), base[0].map((v, i) => v + bx[i] * ncx + by[i] * ny - bz[i] * D)); gl.uniform3fv(p.u('ex'), bx.map((v) => v * nh * numAsp * 1.02)); gl.uniform3f(p.u('ey'), 0, nh, 0)
        gl.uniform1f(p.u('k'), numFade * Math.min(1, grow * 1.2) * (1 - Math.min(1, s * 2.2))); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
      gl.blendFunc(gl.ONE, gl.ONE)
      if (beams.some((e) => e.w > 0.01)) {
        p = use('beam', m)
        const beam = (e: Beam, h: number, c: number[], side: number[], up: number[], flow: number) => {
          gl.uniform3fv(p.u('at'), e.p); gl.uniform3fv(p.u('bx'), side); gl.uniform3fv(p.u('up'), up); gl.uniform1f(p.u('fl'), flow); gl.uniform1f(p.u('k'), h); gl.uniform3fv(p.u('tint'), c); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        }
        for (const e of beams) {
          beam(e, 1.5, [1.5 * e.w, 0.8 * e.w, 0.4 * e.w], B[0], [0, 1, 0], 0)
          if (m) continue
          const u = e.q.map((v, i) => cam[i] + v * 46 - e.p[i])
          beam(e, 1, [2.2 * e.w, 1.3 * e.w, 0.7 * e.w], norm(cross(u, sub(e.p, cam))).map((v) => v * 0.62), u, 1)
        }
      }
      if (lampOn > 0.01) {
        p = use('camp', m); gl.uniform3f(p.u('tint'), 2.2, 1.2, 0.5); gl.uniform3fv(p.u('at'), lampAt)
        gl.uniform1f(p.u('k'), lampOn * (m ? 2.4 : 1.3) * Math.min(1, grow)); gl.drawArrays(gl.POINTS, 0, 1)
      }
      if (!m && (home || goal)) {
        p = use('camp', m); gl.uniform3f(p.u('tint'), 1, 0.72, 0.42)
        for (const d of data.camps) {
          gl.uniform3fv(p.u('at'), crest(d.i, d.dim, 0.05))
          gl.uniform1f(p.u('k'), (0.5 + focusAll * focus[d.dim] * 1.1) * Math.min(1, grow) * (climb ? 1 - sink + sink * focus[d.dim] : goal ? 0.6 : 1)); gl.drawArrays(gl.POINTS, 0, 1)
        }
      }
      gl.depthMask(true); gl.disable(gl.BLEND)
    }

    if (!river && stones.length > 0) { stones.forEach((x) => x?.el.remove()); folk.forEach((x) => x.el.remove()); stones = []; folk = []; folkKey = stoneKey = ''; wordKey = '\u0000' }
    if (river) {
      const k2 = river.items.map((x) => x.id + x.title).join('|')
      if (k2 !== stoneKey) { words.forEach((x) => x.el.remove()); words = []; stones.forEach((x) => x?.el.remove()); folk.forEach((x) => x.el.remove()); folk = []; folkKey = ''; stones = Array.from({ length: ROWS }, () => null); stoneKey = k2 }
      const from = clamp(Math.floor(flow + 0.25) - 1, 0, Math.max(0, river.items.length - 1))
      let fresh = false
      for (let n = from; n < Math.min(river.items.length, from + ROWS); n++) {
        const r = n % ROWS, it = river.items[n]!
        if (stones[r]?.at === n) continue
        stones[r]?.el.remove()
        const el = document.createElement('button')
        el.type = 'button'; el.className = 'hsk-word'; el.dataset.at = String(n); el.textContent = it.meta ? `${it.meta}，${it.title}` : it.title; el.style.visibility = 'hidden'
        el.onclick = () => hooks.onSea(it.id); el.onpointerenter = el.onfocus = () => { hotWord = it.id }; el.onpointerleave = el.onblur = () => { if (hotWord === it.id) hotWord = null }
        tags.append(el)
        stones[r] = { id: it.id, title: it.title, meta: it.meta, depth: 0, el, tw: paintStone(r, it.title, it.meta), a: 0, d: 0.6, wait: 0, rung: false, c: null, at: n }
        fresh = true
      }
      stones.forEach((x, r) => { if (x && (x.at < from || x.at >= from + ROWS)) { x.el.remove(); stones[r] = null } })
      // 支流：眼前這件換了，舊的先沉下去再浮新的
      const nowAt = clamp(Math.round(want0), 0, river.items.length - 1), fk = `${nowAt}`
      if (fk !== folkKey) {
        let gone = true
        for (const w of folk) { w.a += (0 - w.a) * E(12); if (w.a > 0.04) gone = false }
        if (gone || still) {
          folk.forEach((x) => x.el.remove()); folkKey = fk; fresh = true
          folk = (river.items[nowAt]!.folk ?? []).slice(0, W < 900 ? 3 : FOLK).map((it, i) => {
            const el = document.createElement('button')
            el.type = 'button'; el.className = 'hsk-word'; el.dataset.at = 'k'; el.textContent = `${it.title}，${it.meta}`; el.style.visibility = 'hidden'
            el.onclick = () => hooks.onSea(it.id); el.onpointerenter = el.onfocus = () => { hotWord = it.id }; el.onpointerleave = el.onblur = () => { if (hotWord === it.id) hotWord = null }
            tags.append(el)
            return { id: it.id, title: it.title, meta: it.meta, depth: 0, el, tw: paintStone(ROWS + i, it.title, it.meta), a: 0, d: 0.7, wait: 0.12 + i * 0.13, rung: false, c: null }
          })
        }
      } else for (const w of folk) {
        if ((w.wait -= dt) > 0 && !still) continue
        const hot = hotWord === w.id
        w.a += ((expo > 0.5 ? (river.read ? 0 : hot ? 1 : 0.72) : 0) - w.a) * E(4); w.d += ((hot ? 0 : 0.12) - w.d) * E(4)
      }
      if (fresh) { gl.bindTexture(gl.TEXTURE_2D, seaTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page2d); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE) }
      if (W < 900) {
        // 捲過最後一件之後按鈕會跟著往上走，那時不重量
        if (now > bedAt && s === 0) {
          bedAt = now + 250
          const oar = scroller.querySelector('.hsk-oar'), text = scroller.querySelector('.hsk-bank-in')
          bed = { oarTop: oar ? oar.getBoundingClientRect().top : null, textBottom: text ? text.getBoundingClientRect().bottom : 0 }
        }
        const y = lay().stoneY; bedY = Math.abs(y - bedY) > 0.2 ? y : bedY + (y - bedY) * E(6)
      }
      for (const x of stones) {
        if (!x) continue
        const u = x.at - flow, hot = hotWord === x.id, at = along(u)
        // 會壓到上面說明的那幾件先不浮出來，往回走就會輪到
        const under = W < 900 && u > 0.5 && at[1] * H - at[2] < bed.textBottom, lit = under ? 0 : (u < 0 ? clamp(1 + u * (W < 900 ? 3.4 : 1.9), 0, 1) : clamp(1.1 - u * 0.24, 0, 1)) * (river.read ? 0 : 1)
        x.a += ((expo > 0.5 ? (hot && !river.read && !under ? 1 : lit) : 0) - x.a) * E(5); x.d += ((hot ? 0 : clamp(Math.abs(u) * 0.09, 0, 0.5)) - x.d) * E(5)
        if (Math.abs(u) < 0.3 && !x.rung && x.c) { x.rung = true; drop(x.c[0], x.c[1], 0.07, 0.6) }
        if (Math.abs(u) > 0.8) x.rung = false
      }
    }
    // 換一批文字：先沉下去，再浮新的
    const key = page + view.sea.map((x) => x.id).join('|')
    if (river) { /* 海上的字由時間之河管 */ } else if (key !== wordKey) {
      let gone = true
      for (const it of words) { it.a += (0 - it.a) * E(7); it.d += (1 - it.d) * E(5); if (it.a > 0.03) gone = false }
      if (gone || still) { wordKey = key; setWords(view.sea) }
    } else for (const it of words) {
      if ((it.wait -= dt) > 0 && !still) continue
      const on = expo > 0.6 && !climb && turned < 0.4, hot = hotWord === it.id || view.sel === it.id
      it.a += ((on ? (view.sel && !hot ? 0.4 : 1) : 0) - it.a) * E(1.8); it.d += ((hot ? 0 : it.depth) - it.d) * E(hot ? 6 : 1.6)
      if (on && !it.rung && it.c) { it.rung = true; drop(it.c[0], it.c[1], 0.05, 0.5) }
    }
    const ic = new Float32Array(ALL * 4), ia = new Float32Array(ALL * 4), tb = new Float32Array(FOLK * 4), hc = new Float32Array(24).fill(1)
    const sb: Shot = [[base[0][0] + pull * 0.62, base[0][1], base[0][2]], [base[1][0] + pull * 0.806, base[1][1], base[1][2]]], bb = basis(sb[0], sb[1])
    const rv = new Float32Array(32), show: Array<Word | null> = river ? [...stones, ...folk] : words
    show.forEach((it, i) => {
      if (!it) return
      const side = river !== null && i >= ROWS, u0 = river && !side ? (it as Word & { at: number }).at - flow : 0
      const [x, y, fs] = side ? fork(i - ROWS) : river ? along(u0) : spot(i, words.length), z = fs / FONT_PX, hh = ROW_H * z / 2 / H
      const c = onWater(sb[0], bb, x, y), u = onWater(sb[0], bb, x, Math.max(0.12, y - hh)), d = onWater(sb[0], bb, x, y + hh)
      if (!c || !u || !d) { it.el.style.visibility = 'hidden'; return }
      it.c = c
      const r = norm([-(c[1] - sb[0][2]), 0, c[0] - sb[0][0]])
      ic.set([(u[0] + d[0]) / 2, (u[1] + d[1]) / 2, 768 * z * 2 * f / H * c[2], Math.hypot(u[0] - d[0], u[1] - d[1]) / 2], i * 4)
      ia.set([r[0], r[2], it.d, it.a * (1 - Math.min(1, s * 2.4))], i * 4)
      const w = it.tw * z + 20, h = ROW_H * z * 0.92, a = proj([c[0], 0, c[1]])
      if (river && !side) it.el.toggleAttribute('data-now', Math.abs(u0) < 0.5)
      if (side) { const e = onWater(sb[0], bb, x - (it.tw * z) / 2 / W - 0.008, y); if (e) tb.set([e[0], e[1], it.a * (1 - Math.min(1, s * 2.4)), 0], (i - ROWS) * 4) }
      if (!a || it.a < 0.25) { it.el.style.visibility = 'hidden'; return }
      it.el.style.cssText = `width:${w.toFixed(0)}px;height:${h.toFixed(0)}px;transform:translate(${(a[0] * W - w / 2).toFixed(1)}px,${(a[1] * H - h / 2).toFixed(1)}px)`
    })

    // 串起來的光路：從腳邊一路通到日蝕底下
    if (river) for (let n = 0; n < 8; n++) {
      const u = -0.9 + n * 0.95, a = along(u), c = onWater(sb[0], bb, a[0], Math.min(1.25, a[1])), last = river.items.length - 1 - flow
      if (c) rv.set([c[0], c[1], clamp(last + 0.5 - u, 0, 1) * (1 - Math.min(1, s * 2.4)) * clamp(expo, 0, 1) * (river.read ? 0.35 : 1), 0], n * 4)
      hc.set(rgbOf(river.items[clamp(Math.round(flow + u), 0, river.items.length - 1)]!.tint), n * 3)
    }
    if (pond) {
      bank = Math.min(bank + dt, 0.05)
      for (let n = 0; bank >= 1 / 60 && n < 3; n++) {
        bank -= 1 / 60; target(pond[1])
        const p = P.rip, a = new Float32Array(32).fill(1)
        gl.useProgram(p.p); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pond[0].t); gl.uniform2f(p.u('px'), 1 / 256, 1 / 256)
        for (let i = 0; i < 8; i++) a.set(drops[i] ?? [0, 0, 0, 1], i * 4)
        drops = []; gl.uniform4fv(p.u('dr'), a); gl.bindVertexArray(vEmpty); gl.drawArrays(gl.TRIANGLES, 0, 3); pond = [pond[1], pond[0]]
      }
    }
    target(f0.rf); gl.clear(gl.DEPTH_BUFFER_BIT); world(1); glow(1)
    target(f0.ms); gl.clear(gl.DEPTH_BUFFER_BIT); world(0)
    let p = use('sea', 0)
    ;([['a', f0.rf.t], ['txt', seaTex], ['rip', pond ? pond[0].t : seaTex]] as const).forEach(([n, x], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(p.u(n), i) })
    gl.activeTexture(gl.TEXTURE0); gl.uniform4fv(p.u('ic'), ic); gl.uniform4fv(p.u('ia'), ia); gl.uniform4f(p.u('rc'), POND[0], POND[1], POND[2], pond ? 1 : 0); gl.uniform1f(p.u('rough'), rough); gl.uniform4fv(p.u('rv'), rv); gl.uniform4fv(p.u('tb'), tb); gl.uniform3fv(p.u('hc'), hc)
    gl.bindVertexArray(vWater); gl.drawElements(gl.TRIANGLES, waterIx.length, gl.UNSIGNED_INT, 0); glow(0)
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE); gl.depthMask(false); use('pts', 0); gl.bindVertexArray(vDust); gl.drawArrays(gl.POINTS, 0, nDust)
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f0.ms.b); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, f0.sc.b); gl.blitFramebuffer(0, 0, cv.width, cv.height, 0, 0, cv.width, cv.height, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    gl.bindVertexArray(vEmpty)
    const pass = (n: string, to: Target | null, ins: Target[], u: Record<string, number | number[]> = {}) => {
      target(to); p = P[n]; gl.useProgram(p.p)
      ins.forEach((r, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, r.t); gl.uniform1i(p.u('abc'[i]), i) })
      gl.uniform2f(p.u('px'), 1 / ins[0].w, 1 / ins[0].h)
      for (const n2 in u) { const v = u[n2]; if (Array.isArray(v)) gl.uniform2fv(p.u(n2), v); else gl.uniform1f(p.u(n2), v) }
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const bl = f0.bl
    bl.forEach((r, i) => pass('dn', r, [i ? bl[i - 1] : f0.sc])); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
    for (let i = 5; i > 0; i--) pass('up', bl[i - 1], [bl[i]], { k: 0.9 })
    gl.disable(gl.BLEND)
    const sun = proj(S, 0)
    pass('ray', f0.ry, [f0.sc], { sun: sun ? [sun[0], 1 - sun[1]] : [0.5, 0.5], k: sun ? Math.max(0, 1 - Math.max(0, Math.hypot(sun[0] - 0.5, sun[1] - 0.5) - 0.55) * 1.6) : 0 })
    pass('fin', null, [f0.sc, bl[0], f0.ry], { t, ex: expo }); gl.activeTexture(gl.TEXTURE0)

    tags.style.opacity = s > 0.25 || grow < 0.75 ? '0' : '1'; tags.style.visibility = s > 0.3 ? 'hidden' : ''
    // 六個標籤跟著各自的山頂，讓開彼此、大數字、標題、說明和時間軸；那天沒紀錄的面向不掛（下面那行字會說）。
    // 只要有一個放不下（較早的日子，山頂在標題底下），就六個一起在標題上方排成一列，不會有人不見
    // 滑到山上時也留著：前面高的山會擋住後面矮的，標籤是點得到矮山的路
    const showDims = home && !climb && !grab?.moved && W > 900 && s < 0.3
    if (showDims && now > textAt) {
      textAt = now + 250
      const rects = Array.from(scroller.querySelectorAll('.hsk-score > span, [data-turned] .hsk-score b, .hsk h1 span, .hsk-say p, .hsk-scrub'), (e) => e.getBoundingClientRect())
      const left = Math.max(20, (W - 1320) / 2)
      textBoxes = rects.map((r) => [r.left - 8, r.top - 2, r.right + 8, r.bottom + 2] as const)
      const numR = left + H * 0.25 * numAsp + 90
      const num = view.score && !away
      if (num) textBoxes.push([left, H * 0.19, numR, H * 0.46])
      if (lamp.style.visibility !== 'hidden') { const b = lamp.getBoundingClientRect(); textBoxes.push([b.left, b.top, b.right, b.bottom]) }
      wordBoxes = words.filter((w) => w.el.style.visibility !== 'hidden').map((w) => { const b = w.el.getBoundingClientRect(), y = b.height * 0.12; return [b.left, b.top + y, b.right, b.bottom - y] as const })
      // 矮螢幕：標題上方就是大數字，整列改從數字右邊開始
      if (rects[0]) { const y = Math.min(rects[0].top, rects[1]?.top ?? H) - LABEL_H - 8; row = [num && y < H * 0.48 ? numR : rects[0].left - 6, y] }
    }
    const width = dimEls.map((e, i) => (showDims && data.values[i][view.day] !== null ? (e.w ||= e.b.offsetWidth) : null))
    const want = width.map((w, i) => {
      const a = w === null ? null : proj(crest(day, i, 0.2))
      return w === null || !a || a[0] < 0.01 || a[0] > 0.99 || a[1] < 0.1 || a[1] > 1 ? null : { x: clamp(a[0] * W, 10, W - w - 10), y: a[1] * H - 30, w }
    })
    // 已經排成一列時，要更寬裕才回到山頂，免得在邊界上來回跳
    // 鏡頭停穩後若是一列，這一天就固定成一列（鏡頭會輕輕晃，邊界上的日子才不會來回跳）
    // 先試著連海面上的字也讓開；讓不開才只顧頁面上的字
    let spots = placeLabels(want, [...textBoxes, ...wordBoxes], 84, clear ? undefined : 80)
    clear = !spots.some((a, i) => !a && want[i] !== null)
    if (!clear || inRow) spots = placeLabels(want, textBoxes, 84, inRow ? 70 : undefined)
    inRow = rowLock || spots.some((a, i) => !a && width[i] !== null)
    if (inRow && now - setAt > 1800) rowLock = true
    if (inRow) spots = rowLabels(width, row[0], row[1])
    spots.forEach((a, i) => {
      const e = dimEls[i], st = e.b.style
      st.visibility = a ? '' : 'hidden'
      if (!a) { e.at = null; return }
      // 換位置時滑過去；平常跟著鏡頭走，不拖尾巴
      const far = e.at && Math.hypot(a.x - e.at[0], a.y - e.at[1]) > 14, q2 = far ? E(12) : 1
      e.at = e.at ? [e.at[0] + (a.x - e.at[0]) * q2, e.at[1] + (a.y - e.at[1]) * q2] : [a.x, a.y]
      st.transform = `translate(${e.at[0].toFixed(1)}px,${e.at[1].toFixed(1)}px)`
    })
    const h = home && s < 0.25 ? hover ?? climb : null
    if (h) {
      const v = data.values[h.k][h.i], camp = data.camps.find((c) => c.dim === h.k && Math.abs(c.i - h.i) <= 2)
      tip.style.setProperty('--c', data.dims[h.k].color); tipHead.textContent = `${data.dims[h.k].label} ${v === null ? '沒有紀錄' : Math.round(v)}`
      tipDay.textContent = data.dayLabel(h.i); tipNote.textContent = camp?.title ?? ''
      place(tip, crest(h.i, h.k, 0.32), h.i > N * 0.78 ? -0.9 : -0.12, -1)
    } else tip.style.visibility = 'hidden'
    // 日蝕的圓面：字寫在月亮上（被山擋住、或轉到「轉回正面」底下時不寫）
    const c = proj(S.map((v, i) => v + (SX[i] * 0.8 + SY[i] * 0.6) * moon * SUN_R), 0), rr = SUN_R * H / 2 / Math.tan(fov / 2) * 1.02
    if (c && view.disc && (goal || (home && !climb)) && expo > 0.5 && s < 0.25 && c[0] * W + rr * 0.7 < W && c[1] * H > rr && (turned < 0.05 || (!onRidge(c[0], c[1]) && !(c[0] * W - rr < Math.max(20, (W - 1320) / 2) + 124 && c[1] * H - rr < 120)))) {
      discTitle.textContent = view.disc.title; discWord.textContent = view.disc.word
      disc.style.cssText = `width:${(rr * 2).toFixed(0)}px;height:${(rr * 2).toFixed(0)}px;padding:0 ${(rr * 0.26).toFixed(0)}px;transform:translate(${(c[0] * W - rr).toFixed(1)}px,${(c[1] * H - rr).toFixed(1)}px)`
    } else disc.style.visibility = 'hidden'
    if (view.lamp && home && !climb && s < 0.25 && expo > 0.5) {
      if (lampTitle.textContent !== view.lamp.title) lampTitle.textContent = view.lamp.title
      if (lampWord.textContent !== view.lamp.word) lampWord.textContent = view.lamp.word
      place(lamp, lampAt, -0.5, 0)
    } else lamp.style.visibility = 'hidden'
    beams.forEach((e) => place(e.el, goal && W > 600 && s < 0.25 && expo > 0.5 ? [e.p[0], e.p[1] + 0.3, e.p[2]] : null, -0.5, -1))
  }
  const wake = () => { if (!raf && !dead && !paused && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame) } }
  const fail = (why: 'slow' | 'lost') => { if (dead) return; destroy(); hooks.onFail(why) }

  // ── 滑鼠與觸控：只在場景空白處有反應 ──
  const bare = (e: Event) => { const el = e.target as Element | null; return !!el?.closest?.('#meridian-scroll') && !el.closest('button,a,input,select,textarea,summary,.hsk-body') }
  let px = 0, py = 0
  const stir = (e: PointerEvent, tap: boolean) => {
    if (scroller.scrollTop > H * 0.4 || !bare(e)) return
    const v = Math.hypot(e.clientX - px, e.clientY - py)
    if (!tap && v < 9) return
    px = e.clientX; py = e.clientY
    const p = onWater(cam, B, e.clientX / W, e.clientY / H)
    if (p) drop(p[0], p[1], tap ? 0.16 : Math.min(0.075, 0.02 + v * 0.0012), tap ? 0.5 : 0.3)
  }
  const ctl = new AbortController(), on = { signal: ctl.signal }
  // 時間之河的字不擋捲頁：點選與滑過都由捲動區自己算
  const stoneAt = (x: number, y: number): Word | null => {
    const seen = [...folk, ...stones].filter((w): w is NonNullable<typeof w> => !!w && w.el.style.visibility !== 'hidden')
    const i = nearestBox(seen.map((w) => { const b = w.el.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom] as const }), x, y)
    return i === null ? null : seen[i]!
  }
  addEventListener('pointermove', (e) => {
    lastInput = performance.now()
    if (stoneKey && e.pointerType === 'mouse') { const w = bare(e) ? stoneAt(e.clientX, e.clientY) : null; hotWord = w?.id ?? null; scroller.style.cursor = w ? 'pointer' : '' }
    if (grab && e.pointerId === grab.id) {
      const dx = e.clientX - grab.x, dy = e.clientY - grab.y
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) letGo()
      else if (grab.moved || (e.pointerType === 'touch' ? Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) : Math.hypot(dx, dy) > 6)) {
        if (!grab.moved) { grab.moved = true; hover = null; probe = null; scroller.style.cursor = 'grabbing' }
        aim = [clamp(grab.from[0] - dx / Math.min(W, 1100) * 2.6, -0.9, 1.5), clamp(grab.from[1] + (e.pointerType === 'touch' ? 0 : dy / H * 1.8), -0.2, 1)]
        rowLock = false; setAt = lastInput
        return
      }
    }
    if (e.pointerType === 'mouse') {
      mx = e.clientX / W * 2 - 1; my = e.clientY / H * 2 - 1
      if (bare(e)) probe = [e.clientX / W, e.clientY / H]
      else { hover = null; probe = null; scroller.style.cursor = '' }
    }
    stir(e, false)
  }, on)
  // 只碰歪一點點就彈回正面。手機斜著滑：瀏覽器決定捲頁時會取消這次觸控，已經轉的退回去
  const letGo = (e?: Event) => { if (grab?.moved) { if (e?.type === 'pointercancel') aim = grab.from; else if (Math.hypot(aim[0], aim[1]) < 0.05) aim = [0, 0]; dragged = true; scroller.style.cursor = '' } grab = null }
  addEventListener('pointerdown', (e) => {
    lastInput = performance.now(); stir(e, true)
    if (!e.isPrimary) { letGo(); return }
    dragged = false; grab = null
    if (e.button === 0 && view.page === 'home' && scroller.scrollTop <= H * 0.25 && bare(e)) grab = { id: e.pointerId, x: e.clientX, y: e.clientY, from: [aim[0], aim[1]], moved: false }
  }, on)
  addEventListener('pointerup', letGo, on); addEventListener('pointercancel', letGo, on); addEventListener('blur', letGo, on)
  // 拖曳轉視角時不要順便選到標題的字
  document.addEventListener('selectstart', (e) => { if (grab) e.preventDefault() }, on)
  scroller.addEventListener('scroll', () => { lastInput = performance.now() }, { ...on, passive: true })
  scroller.addEventListener('click', (e) => {
    if (dragged) { dragged = false; return }
    if (stoneKey) { const w = bare(e) ? stoneAt(e.clientX, e.clientY) : null; if (w) hooks.onSea(w.id); return }
    if (view.page !== 'home' || scroller.scrollTop > H * 0.25 || !bare(e)) return
    // 鏡頭會輕輕飄：滑鼠指著時以提示框寫的那座為準，看到什麼就點到什麼
    const h = hover && (e as PointerEvent).pointerType === 'mouse' ? hover : onRidge(e.clientX / W, e.clientY / H)
    if (h) hooks.onRidge(h.k, h.i)
  }, on)
  // 標籤層不在捲動區裡，滾輪要轉交過去
  tags.addEventListener('wheel', (e) => { scroller.scrollBy(0, e.deltaY) }, { ...on, passive: true })
  addEventListener('resize', () => { rowLock = false; if (innerWidth !== W || Math.abs(innerHeight - madeH) > 90 || !small) size(); else { H = innerHeight; asp = W / H } bedAt = 0 }, on)
  document.addEventListener('visibilitychange', () => { cancelAnimationFrame(raf); raf = 0; wake() }, on)
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail('lost') }, on)

  const set = (v: SceneView) => {
    const prev = view
    view = v; lastInput = performance.now(); textAt = 0; bedAt = 0; setBeams(v.evidence)
    if (v.day !== prev.day || v.page !== prev.page || v.climb !== prev.climb) { rowLock = false; setAt = lastInput }
    dimEls.forEach((e, k) => { const x = data.values[k][v.day]; e.v.textContent = x === null ? '—' : String(Math.round(x)); e.w = 0 })
    if (v.day !== prev.day) data.values.forEach((a, k) => { const x = a[v.day], y = a[prev.day]; if (x !== null && y !== null && Math.abs(x - y) > 0.5) drop(2.1, ridgeZ(k), Math.min(0.07, Math.abs(x - y) * 0.02), 0.35) })
    if (v.page !== prev.page || !!v.climb !== !!prev.climb) { hover = null; probe = null; discHot = false; hotBeam = -1; grab = null; aim = [0, 0]; scroller.style.cursor = '' }
  }
  const destroy = () => {
    if (dead) return
    dead = true; cancelAnimationFrame(raf); ctl.abort(); scroller.style.cursor = ''; scroller.removeAttribute('data-turned')
    cv.remove(); tags.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  size()
  // 字型晚到就重畫一次（先用系統字，不等）
  document.fonts?.load('200 100px "Saira Condensed"', '0123456789').then(() => { numKey = '' }).catch(() => {})
  document.fonts?.load(`700 ${FONT_PX}px "Noto Sans TC"`, '早上').then(() => { if (dead) return; if (stoneKey) stoneKey = '\u0001'; else paintWords() }).catch(() => {})
  wake()
  return {
    set, destroy,
    setSave: (on2) => { if (save === on2) return; save = on2; q = on2 ? 0.6 : 1; slow = 0; crawl = 0; size() },
    setPaused: (p2) => { paused = p2; tags.style.display = p2 ? 'none' : ''; if (p2) { cancelAnimationFrame(raf); raf = 0 } else wake() },
  }
}
