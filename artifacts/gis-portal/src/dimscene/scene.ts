// 面向場景的引擎（6.3.0，原生 WebGL2，沒有函式庫）：只管畫、鏡頭、手勢與標籤，不抓資料、不寫說明文字。
// 由 DimStage.tsx 懶載入；有哪些東西、在哪裡由各面向的 Story 決定（stories/）。
import { FULL_VS, LINE_FS, MAX_RIPPLES, MAX_THINGS, STAR_FS, STAR_VS, fragment } from './glsl'
import { giantMap, GIANT_N, SPOTS } from './giant'
import { landMap, LAND_N } from './land'
import { twMap, TW_N } from './taiwan'
import { crestAt, dayX, ridgeBase, RIDGES, RIDGE_SPAN, RIDGE_X, SLOTS } from './ridge'
import { drawIcon } from './icons'
import { clamp, mix, periodCamPose, type Cell, type Story, type Put, type SceneKind, type SkyNote, type Star, type Shape, type Thing } from './types'

type V3 = [number, number, number]
export interface SceneState {
  puts: ReadonlyArray<Put | null>
  sel: number | null
  at: number
  turn: 'cells' | 'things'
  mates: ReadonlyArray<[number, number]>
  /** 有選分類：每個東西轉到第幾格，-1＝沒有這類的事 */
  chipAt: readonly number[] | null
  pullable: readonly boolean[]
  pulled: number | null
  rough: number
  beam: number | null
  day: number
  playing: boolean
  sky: { stars: readonly Star[]; lines: ReadonlyArray<[number, number]>; notes: readonly SkyNote[] } | null
  /** 石像轉到哪個角度 */
  face: number
  /** 單日／週月季年場景的天氣與時刻（非時間軸場景為 null） */
  atmo?: { time: number; fog: number; aura: number; flip: number; flow: number; clarity: number } | null
  /** 海面鏡頭高度級別（0 日、1 週、2 月、3 季、4 年） */
  altitude?: number
  /** 各站水域的局部海況（位置、半徑、品質、亮起與有無資料） */
  zones?: ReadonlyArray<{ x: number; z: number; r: number; q: number; lit: number; has: number }>
}
export interface SceneHooks {
  onPick: (i: number | null) => void
  onTurn: (at: number) => void
  onStep: (dir: 1 | -1) => void
  onPull: (i: number | null) => void
  onNote: (id: number) => void
  onFail: (why: 'gl' | 'slow' | 'lost') => void
  onSwipeDay?: (dir: -1 | 1) => void
}
export interface DimScene { set: (s: SceneState) => void; setPaused: (on: boolean) => void; focus: (i: number) => void; destroy: () => void; /** 測試用：東西在畫面上的位置 */ at: (i: number) => [number, number] | null }
export interface SceneSetup { kind: SceneKind; things: readonly Thing[]; ridges?: NonNullable<Story['ridges']>; still: boolean; save: boolean; altitude?: number }

/** 同一個海面在日→週→月→季→年之間切換時記住上一鏡頭位置，讓鏡頭平滑升高／降下 */
let lastSeaPose: { cam: V3; tar: V3; fov: number; alt: number; at: number } | null = null
const isEnvForm = (f?: number) => !!f && f >= 21 && f <= 24

const SHAPE: Record<Shape, number> = { lantern: 0, boat: 1, isle: 2, stone: 3, tower: 4, star: 5, carve: 6, part: 7, spot: 8, bottle: 9 }
const CELL_W = 256, CELL_H = 400
/** 最多幾格；超過 160 格就用小一點的格子，貼圖邊長不超過 4096 */
const Z_MAP = -4.6
export const MAX_CELLS = 360
const FONT = '"Noto Sans TC","Noto Sans CJK TC","PingFang TC","Microsoft JhengHei",sans-serif'
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
interface Item { el: HTMLButtonElement; b: HTMLElement; sub: HTMLElement; off: number; w: V3; seen: boolean; s: number; lit: number; ember: number; fog: number; tilt: number; tall: number; spin: number; first: number; hot: number; scr: [number, number, number] | null }

function wrap(g: CanvasRenderingContext2D, text: string, sizes: readonly number[], max: number): { lines: string[]; size: number } {
  let out: string[] = [], size = sizes[0]!
  for (size of sizes) {
    g.font = `900 ${size}px ${FONT}`
    out = ['']
    for (const c of text) { const t = out[out.length - 1]! + c; if (g.measureText(t).width > CELL_W - 22 && out[out.length - 1]) out.push(c.trim()); else out[out.length - 1] = t }
    if (out.length <= max) {
      const all = [...text], per = Math.ceil(all.length / out.length)
      return { lines: out.length < 2 || /[\x20-\x7e]{3}/.test(text) ? out : out.map((_, i) => all.slice(i * per, (i + 1) * per).join('')).filter(Boolean), size }
    }
  }
  out = out.slice(0, max); out[max - 1] = `${[...out[max - 1]!].slice(0, -1).join('')}…`
  return { lines: out, size }
}
function drawCell(g: CanvasRenderingContext2D, c: Cell, x: number, y: number) {
  g.globalAlpha = c.strong ? 1 : 0.78
  g.fillStyle = '#fff'
  if (c.icon) {
    g.drawImage(drawIcon(c.icon, 212, '#fff'), x + 22, y + 34)
    const t = wrap(g, c.text, [58, 50, 44, 38], 1)
    g.font = `900 ${t.size}px ${FONT}`; g.fillText(t.lines[0]!, x + CELL_W / 2, y + 314)
  } else {
    const t = wrap(g, c.text, [66, 58, 50, 44], 4), lh = t.size * 1.22, y0 = y + 178 - ((t.lines.length - 1) * lh) / 2 + t.size * 0.35
    g.font = `900 ${t.size}px ${FONT}`; t.lines.forEach((l, i) => g.fillText(l, x + CELL_W / 2, y0 + i * lh))
  }
  if (c.foot) { g.font = `700 34px ${FONT}`; g.fillText(c.foot, x + CELL_W / 2, y + 362) }
  g.globalAlpha = 1
}

export function createDimScene(host: HTMLElement, stage: HTMLElement, setup: SceneSetup, hooks: SceneHooks): DimScene {
  const { kind, still } = setup
  const things = setup.things.slice(0, MAX_THINGS)
  const cv = document.createElement('canvas')
  cv.className = 'ds-gl'; cv.setAttribute('aria-hidden', 'true')
  const glx = cv.getContext('webgl2', { failIfMajorPerformanceCaveat: true, antialias: false, alpha: false, powerPreference: 'high-performance' })
  if (!glx) throw new Error('webgl2 unavailable')
  const gl: WebGL2RenderingContext = glx
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  const drop = () => gl.getExtension('WEBGL_lose_context')?.loseContext()
  if (/swiftshader|llvmpipe|softpipe|basic render/i.test(renderer)) { drop(); throw new Error('software rendering') }
  const tags = document.createElement('div')
  tags.className = 'ds-tags'

  const program = (vs: string, fs: string): WebGLProgram => {
    const p = gl.createProgram()!
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) { const s = gl.createShader(t)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader') }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) ?? 'link')
    return p
  }
  let cells = 0
  const offs = things.map((t) => { const o = cells; cells = Math.min(MAX_CELLS, cells + t.cells.length); return o })
  const cols = cells > 160 ? 24 : 16, shrink = cells > 160 ? 170 / CELL_W : 1, cellW = Math.round(CELL_W * shrink), cellH = Math.round(CELL_H * shrink), rows = Math.max(1, Math.ceil(cells / cols))
  let main: WebGLProgram, stars: WebGLProgram | null = null, lines: WebGLProgram | null = null
  try {
    main = program(FULL_VS, fragment(kind === 'sea' ? 0 : kind === 'ridge' ? 1 : kind === 'body' ? 3 : kind === 'map' ? 4 : 2, cols, rows, cellW))
    if (kind === 'sky' || kind === 'sea') { stars = program(STAR_VS, STAR_FS); lines = program(STAR_VS, LINE_FS) }
  } catch (e) { drop(); throw e }
  const locs = new Map<string, WebGLUniformLocation | null>()
  const U = (n: string, p = main) => { const k = `${p === main ? '' : p === stars ? 's' : 'l'}${n}`; if (!locs.has(k)) locs.set(k, gl.getUniformLocation(p, n)); return locs.get(k)! }

  // ── 剪影圖集 ──
  const ink = gl.createTexture()!
  const paint = () => {
    const c = document.createElement('canvas'); c.width = cols * cellW; c.height = rows * cellH
    const g = c.getContext('2d')!
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.textAlign = 'center'
    things.forEach((t, i) => t.cells.slice(0, MAX_CELLS - offs[i]!).forEach((cell, j) => { const k = offs[i]! + j; g.setTransform(shrink, 0, 0, shrink, (k % cols) * cellW, Math.floor(k / cols) * cellH); drawCell(g, cell, 0, 0) }))
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ink); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    wake()
  }
  // ── 山稜資料 ──
  if (kind === 'ridge') {
    const N = 1536, a = new Float32Array(N * RIDGES * 2)
    for (let i = 0; i < RIDGES; i++) {
      const r = setup.ridges?.[i]
      for (let k = 0; k < N; k++) {
        const x = ((k + 0.5) / N - 0.5) * RIDGE_SPAN, day = ((x + RIDGE_X) / (RIDGE_X * 2)) * 89, near = Math.round(day)
        a[(i * N + k) * 2] = crestAt(r?.height ?? [], i, x) - ridgeBase(i)
        a[(i * N + k) * 2 + 1] = (r?.ember[near] ?? 0) * Math.exp(-(((day - near) / 0.3) ** 2))
      }
    }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, N, RIDGES, 0, gl.RG, gl.FLOAT, a)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v)
  }
  // ── 山壁上的刻痕：每道山、每三天一格，放圖集的第幾格與第幾天；島的地形：每座島一塊高度圖 ──
  const table = (unit: number, w: number, h: number, inner: number, fmt: number, data: Float32Array, filter: number) => {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, fmt, gl.FLOAT, data)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v)
  }
  if (kind === 'ridge') {
    const a = new Float32Array(SLOTS * RIDGES * 2)
    setup.ridges?.slice(0, RIDGES).forEach((r, i) => [...(r.marks ?? [])].sort((x, y) => x.day - y.day).forEach((m) => {
      const cell = (offs[m.thing] ?? MAX_CELLS) + m.cell
      if (m.day >= 0 && m.day <= 89 && cell < MAX_CELLS) a.set([cell + 1, dayX(m.day)], (i * SLOTS + Math.min(SLOTS - 1, Math.floor(m.day / 90 * SLOTS))) * 2)
    }))
    table(2, SLOTS, RIDGES, gl.RG16F, gl.RG, a, gl.NEAREST)
  }
  if (kind === 'sea' && things.some((x) => x.shape === 'isle')) {
    const list = Array.from({ length: MAX_THINGS }, (_, i) => ({ kind: things[i]?.land ?? 'peaks' as const, id: things[i]?.id ?? '' }))
    table(1, LAND_N * MAX_THINGS, LAND_N, gl.R16F, gl.RED, landMap(list), gl.LINEAR)
  }
  if (kind === 'map') table(1, TW_N[0], TW_N[1], gl.R16F, gl.RED, twMap(), gl.LINEAR)
  if (kind === 'body') {
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_3D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R16F, GIANT_N[0], GIANT_N[1], GIANT_N[2], 0, gl.RED, gl.FLOAT, giantMap())
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_3D, k, v)
  }
  /** 石像：站在哪、多大、轉了幾度 */
  const GI = { x: 1.35, z: -3.6, s: 1.62, r: 0, to: 0, drag: 0 }
  const limbs = kind === 'body' ? things.map(() => { const l = document.createElement('i'); l.className = 'ds-limb'; return l }) : []
  /** 石像身上的點 → 世界座標；左右對稱，挑靠近標籤那一欄的 */
  const onBody = (i: number): V3 => {
    const p = SPOTS[i]!, c = Math.cos(GI.r), s = Math.sin(GI.r), side = (c * p.at[0] >= 0 ? 1 : -1) * p.side, x = p.at[0] * side
    return [GI.x + (c * x + s * p.at[2]) * GI.s, (p.at[1] - 0.55) * GI.s, GI.z + (-s * x + c * p.at[2]) * GI.s]
  }
  const vao = gl.createVertexArray(), starVao = gl.createVertexArray(), starBuf = gl.createBuffer(), idxBuf = gl.createBuffer()
  gl.bindVertexArray(starVao); gl.bindBuffer(gl.ARRAY_BUFFER, starBuf)
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bindVertexArray(null)

  // ── 狀態 ──
  let st: SceneState = { puts: [], sel: null, at: 0, turn: 'cells', mates: [], chipAt: null, pullable: [], pulled: null, rough: 0.4, beam: null, day: 89, playing: false, sky: null, face: 0, altitude: setup.altitude ?? 0 }
  let W = 1, H = 1, q = setup.save ? 0.6 : 1, last = 0, slow = 0, crawl = 0, now = still ? 8 : 0, born = 0, dead = false, paused = false, raf = 0, dirty = 3
  const keepPose = kind === 'sea' && !still && lastSeaPose && performance.now() - lastSeaPose.at < 2500 && lastSeaPose.alt !== (setup.altitude ?? 0)
  let cam: V3 = keepPose ? [...lastSeaPose!.cam] : [0, 3, 9], tar: V3 = keepPose ? [...lastSeaPose!.tar] : [0, 1, -6], fov = keepPose ? lastSeaPose!.fov : 0.4, rough = 0.4, beamA = 2.4, dx = RIDGE_X, yaw = 0, tilt = 0, first = !keepPose
  let atmo = { on: 0, time: 0.7, fog: 0, aura: 0.5, flip: 0, flow: 0.5, clarity: 0.6 }
  let ax = { X: [1, 0, 0] as V3, Y: [0, 1, 0] as V3, Z: [0, 0, 1] as V3 }
  let rip: Array<{ x: number; z: number; t: number; a: number }> = []
  let pull: { i: number; w: V3 | null } | null = null
  let hovered: number | null = null
  let sdUnit: V3 = unit([0.4, 0.1, -1])
  let drag: { id: number; x: number; y: number; yaw: number; tilt: number; far: number; i: number | null; spin: number; step: number; t0: number; touch: boolean } | null = null
  let avoid: DOMRect[] = []
  const narrow = () => W / H < 0.8
  const wake = () => { dirty = 3; if (!raf && !dead && !paused) raf = requestAnimationFrame(frame) }
  const fail = (why: 'slow' | 'lost') => { if (dead) return; destroy(); hooks.onFail(why) }
  const ripple = (x: number, z: number, a = 0.5) => { if (still || kind === 'ridge') return; rip = [{ x, z, t: now, a }, ...rip].slice(0, MAX_RIPPLES) }

  const items: Item[] = things.map((t, i) => {
    const el = document.createElement('button'), b = document.createElement('b'), s = document.createElement('span')
    el.type = 'button'; el.className = 'ds-tag'; el.dataset['testid'] = 'ds-thing'; b.textContent = t.name; el.append(b, s); el.style.opacity = '0'
    el.onclick = () => hooks.onPick(st.sel === i ? null : i)
    tags.append(el)
    return { el, b, sub: s, off: offs[i]!, w: [0, 0, 0], seen: false, s: 0, lit: 0, ember: 0, fog: 0, tilt: 0, tall: 0, spin: 0, first: 0, hot: -99, scr: null }
  })
  const notes: Array<{ el: HTMLButtonElement; n: SkyNote }> = []
  tags.append(...limbs)
  host.append(cv, tags)

  const size = () => {
    W = innerWidth; H = innerHeight
    const k = Math.min(devicePixelRatio || 1, 1.5) * q
    cv.width = Math.max(1, Math.round(W * k)); cv.height = Math.max(1, Math.round(H * k)); gl.viewport(0, 0, cv.width, cv.height); wake()
  }

  // ── 手勢：東西＝拖它，空白＝轉視角，點海＝水波 ──
  /** 石柱與燈塔很高、大半在水下：看的是頂端刻字的地方；日報 3D 形體看形體中心 */
  const aimOf = (i: number): V3 => {
    const it = items[i]!, p = st.puts[i], k = things[i]!.shape
    const so = i === st.sel && p?.stepOffset ? p.stepOffset : null
    if (p?.form) {
      let base: V3
      if (p.form === 19) base = [it.w[0], 0.0, it.w[2]]
      else if (p.form === 17) base = [it.w[0], it.w[1] + it.s * 0.95, it.w[2]]
      else if (isEnvForm(p.form)) base = it.w
      else if (p.form === 33) base = [it.w[0], it.w[1] + it.s * 0.72, it.w[2]]
      else if (p.form === 35) base = [it.w[0], it.w[1] + 0.12, it.w[2]]
      else base = [it.w[0], it.w[1] + it.s * 0.55, it.w[2]]
      return so ? [base[0] + so[0], base[1] + so[1], base[2] + so[2]] : base
    }
    return k === 'stone' || k === 'tower' ? [it.w[0], it.w[1] + it.tall - it.s * 0.8, it.w[2]] : k === 'carve' ? [it.w[0], it.w[1] - it.s * 0.75, it.w[2]] : it.w
  }
  const project = (p: V3): [number, number, number] | null => { const v = sub(p, cam), z = -dot(v, ax.Z); return z < 0.3 ? null : [W / 2 + dot(v, ax.X) / z / fov * H / 2, H / 2 - dot(v, ax.Y) / z / fov * H / 2, z] }
  const ray = (x: number, y: number): V3 => { const u = (x * 2 - W) / H * fov, v = (H - y * 2) / H * fov; return unit([0, 1, 2].map((k) => ax.X[k]! * u + ax.Y[k]! * v - ax.Z[k]!) as V3) }
  const sea = (x: number, y: number): [number, number] | null => { const d = ray(x, y); if (d[1] > -0.012) return null; const t = -cam[1] / d[1]; return [cam[0] + d[0] * t, cam[2] + d[2] * t] }
  const hit = (x: number, y: number): number | null => {
    let best: number | null = null, bd = 1
    items.forEach((it, i) => {
      const p = st.puts[i]
      if (!it.scr || !p || (st.sel !== null && i !== st.sel && !st.mates.some(([m]) => m === i))) return
      if (p.y < -0.25 && p.form !== 19) return
      const wide = p.form === 14 || p.form === 20 || p.form === 32 ? 2.2 : p.form === 22 || p.form === 29 || p.form === 31 || p.form === 33 ? 1.55 : 1
      const rx = Math.max(isEnvForm(p.form) ? 44 : 30, it.scr[2] * wide)
      const ry = Math.max(isEnvForm(p.form) ? 44 : 32, it.scr[2] * (p.form === 19 ? 1.75 : 1.35))
      const d = Math.hypot((it.scr[0] - x) / rx, (it.scr[1] - y) / ry)
      if (d < bd) { bd = d; best = i }
    })
    return best
  }
  /** 觸控時字不收指標（才滑得動），輕點落在哪個字上由這裡認 */
  const wordAt = (x: number, y: number): HTMLElement | null => ([...tags.children] as HTMLElement[]).find((e) => { if (e.style.pointerEvents === 'none' || e.style.opacity === '0') return false; const r = e.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom }) ?? null
  /** 這一下擋掉了捲頁（onTouch）：瀏覽器就不會再送 click */
  let held = false
  let tap: { x: number; y: number; i: number | null } | null = null
  const onDown = (e: PointerEvent) => {
    tap = null; held = false
    if (e.button !== 0 || (e.target as HTMLElement).closest('button,a,input,summary,[data-ds-text]')) return
    const i = hit(e.clientX, e.clientY)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw, tilt, far: 0, i, spin: kind === 'body' ? GI.drag : st.sel === null ? 0 : items[st.sel]!.spin, step: 0, t0: performance.now(), touch: e.pointerType === 'touch' }
    if (st.sel === null && i !== null && st.pullable[i] && !st.playing) pull = { i, w: null }
    stage.setPointerCapture(e.pointerId)
  }
  const onMove = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) {
      if (e.pointerType === 'mouse') {
        const h = (e.target as HTMLElement).closest('button,a,input,summary,[data-ds-text]') ? null : hit(e.clientX, e.clientY)
        stage.style.cursor = h !== null ? 'pointer' : ''
        if (h !== hovered) { hovered = h; wake() }
      }
      return
    }
    const mx = e.clientX - drag.x, my = e.clientY - drag.y
    drag.far = Math.max(drag.far, Math.hypot(mx, my))
    if (drag.far < 7) return
    wake()
    if (st.sel !== null && kind !== 'body') {
      if (st.turn === 'things' || things[st.sel]!.shape === 'star' || st.puts[st.sel]?.n === 1) { const n = Math.trunc(mx / -90); if (n !== drag.step) { const dir = n > drag.step ? 1 : -1; drag.step = n; if (st.turn === 'things') hooks.onStep(dir); else hooks.onTurn(st.at + dir) } return }
      const p = st.puts[st.sel], it = items[st.sel]!
      if (!p) return
      it.spin = clamp(drag.spin - mx / (narrow() ? 120 : 170), p.first - 0.45, p.first + p.n - 0.55)
      const at = Math.round(it.spin) - p.first
      if (at !== st.at && at >= 0 && at < p.n) hooks.onTurn(at)
      return
    }
    if (pull) {
      const it = items[pull.i]!, size = it.scr?.[2] ?? 0
      let near = false
      if (kind === 'ridge') {
        const d = ray(e.clientX, e.clientY), z = it.w[2], t = (z - cam[2]) / d[2]
        const x = clamp(cam[0] + d[0] * t, -RIDGE_X, RIDGE_X)
        pull.w = [x, crestAt(setup.ridges?.[pull.i]?.height ?? [], pull.i, x) - 0.1, z]; near = x > RIDGE_X - 1.6
      } else {
        const g = sea(e.clientX, e.clientY + size)
        if (!g) return
        pull.w = [clamp(g[0], -14, 14), it.w[1], clamp(g[1], -26, 1.6)]; near = g[1] > -6
      }
      const said = near ? pull.i : null
      if (said !== st.pulled) { if (said !== null) ripple(pull.w[0], pull.w[2], 0.8); hooks.onPull(said) }
      return
    }
    if (kind === 'body') { GI.drag = drag.spin + mx / Math.min(W, 1100) * 4.4; return }
    yaw = clamp(drag.yaw - (mx / W) * 1.1, -0.55, 0.55)
    if (e.pointerType === 'mouse') tilt = clamp(drag.tilt + (my / H) * 9, -1.4, 9)
  }
  const onUp = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return
    if (e.type === 'pointerup' && drag.far < 7) tap = { x: e.clientX, y: e.clientY, i: drag.i }
    else if (e.type === 'pointerup' && drag.touch && st.sel === null && !pull && hooks.onSwipeDay) {
      const mx = e.clientX - drag.x, my = e.clientY - drag.y
      if (Math.abs(mx) > 90 && Math.abs(my) < 55 && performance.now() - drag.t0 < 420) hooks.onSwipeDay(mx > 0 ? -1 : 1)
    }
    drag = null; pull = null; wake()
    if (held) onClick()
  }
  // 等瀏覽器真的送出 click 才開卡：放開手指就開的話，隨後補送的 click 會落在剛出現的卡片按鈕上，馬上又關掉
  const onClick = () => {
    const c = tap
    tap = null
    if (!c) return
    const word = wordAt(c.x, c.y)
    if (word) word.click()
    else if (c.i !== null) hooks.onPick(st.sel === c.i ? null : c.i)
    else { const g = kind === 'ridge' ? null : sea(c.x, c.y); if (g) ripple(g[0], g[1], 0.7); if (st.pulled !== null) hooks.onPull(null) }
    wake()
  }
  // 手指壓在東西上＝要拖它，不讓頁面跟著捲；壓在空白處照樣上下捲頁
  const onTouch = (e: TouchEvent) => { const t = e.touches[0]; if (e.touches.length === 1 && t && !(e.target as HTMLElement).closest('button,a,input,summary,[data-ds-text]')) { const i = st.sel === null ? hit(t.clientX, t.clientY) : null; if (i !== null && st.pullable[i]) { held = true; e.preventDefault() } } }
  const onLeave = () => { if (hovered !== null) { hovered = null; wake() } }
  const onLost = (e: Event) => { e.preventDefault(); fail('lost') }

  /** 島不會讓路：靠近看一座時，擋在鏡頭跟它中間的先不畫 */
  const inWay = (i: number): boolean => { const a = st.sel === null || i === st.sel || things[i]!.shape !== 'isle' ? null : st.puts[st.sel], p = st.puts[i]; return !!a && !!p && p.z > a.z + 0.4 }

  function targetOf(i: number, p: Put, t: number): V3 {
    if (pull && pull.i === i && pull.w) return pull.w
    if (p.form === 22) return [cam[0] + sdUnit[0] * 32, cam[1] + sdUnit[1] * 32, cam[2] + sdUnit[2] * 32]
    if (kind === 'body') return onBody(i)
    if (kind === 'ridge' || kind === 'map') return [p.x, p.y, p.z]
    // 靠近看一個東西時，其他的都退到它後面，不擋鏡頭
    const front = things[i]!.shape !== 'isle' && p.form !== 19 && p.form !== 20 && !isEnvForm(p.form) && st.sel !== null && i !== st.sel && kind === 'sea' && !['stone', 'tower'].includes(things[i]!.shape) && !st.mates.some(([m]) => m === i) ? st.puts[st.sel] : null
    if (front) p = { ...p, z: Math.min(p.z, front.z - 7 - (i % 4) * 2.4), x: p.x + (Math.abs(p.x - front.x) < 2.2 ? (p.x < front.x ? -2 : 2) : 0) }
    // 石柱與燈塔不會走開：擋在鏡頭前的先沉進水裡，退回全景再浮上來
    const at = st.sel !== null && i !== st.sel && kind === 'sea' && ['stone', 'tower'].includes(things[i]!.shape) && !st.mates.some(([m]) => m === i) ? st.puts[st.sel] : null
    if (at && p.z > at.z + 0.3 && Math.abs(p.x - at.x) < 2.4) p = { ...p, y: p.y - 6 }
    const floats = p.form ? (p.form >= 1 && p.form <= 16) || p.form === 18 || (p.form >= 25 && p.form <= 29) || p.form === 31 || p.form === 32 || p.form === 34 || p.form === 35 : ['lantern', 'boat', 'bottle'].includes(things[i]!.shape)
    let y = p.y
    if (floats && !still) {
      y += Math.sin(t * 0.8 + i * 1.7) * (0.03 + rough * 0.11)
      if (kind === 'sea') for (const r of rip) { const l = Math.hypot(p.x - r.x, p.z - r.z) - (t - r.t) * 1.7; y += Math.sin(l * 5) * Math.exp(-l * l * 2) * r.a * 0.35 * Math.exp(-(t - r.t) * 0.7) }
    }
    return [p.x + (floats && !still ? Math.sin(t * 0.11 + i * 2) * 0.10 : 0), y, p.z]
  }

  function frame(ms: number) {
    raf = 0
    if (dead || paused) return
    const real = last ? ms - last : 33 // 第一格一定要畫：省電模式會略過短於 30 毫秒的
    if (setup.save && !still && real < 30) { raf = requestAnimationFrame(frame); return }
    last = ms
    const dt = Math.min(0.05, real / 1000)
    if (!still) now += dt
    born += dt
    const t = now, ease = (k: number) => (still || first ? 1 : 1 - Math.exp(-dt * k))
    // 畫不動就先降解析度，降到底還是很慢才放棄
    if (born > 2.5 && real < 1000 && !still) {
      const limit = setup.save ? 50 : 38 // 鎖在 30 fps 的手機不算慢
      slow = real > limit ? slow + (real > 90 ? 6 : 1) : Math.max(0, slow - 1)
      if (slow > 40 && q > 0.45) { q *= 0.78; slow = 0; size() }
      crawl = real > 120 ? crawl + 1 : Math.max(0, crawl - 1)
      if (crawl > 24 && q <= 0.45) { fail('slow'); return }
    }
    const nw = narrow(), M = things.length
    const L = new Float32Array(MAX_THINGS * 4), K = new Float32Array(MAX_THINGS * 4), J = new Float32Array(MAX_THINGS * 4), HH = new Float32Array(MAX_THINGS * 4)
    rough = mix(rough, st.rough, ease(1.6)); dx = mix(dx, dayX(st.day), ease(6))
    if (st.atmo) {
      const a = st.atmo, ka = ease(3.2)
      atmo = { on: 1, time: mix(atmo.time, a.time, ka), fog: mix(atmo.fog, a.fog, ka), aura: mix(atmo.aura, a.aura, ka), flip: mix(atmo.flip, a.flip, ease(2.8)), flow: mix(atmo.flow, a.flow, ka), clarity: mix(atmo.clarity, a.clarity, ka) }
    } else { atmo.on = 0 }
    const sdNow: V3 = atmo.on > 0.5
      ? [mix(nw ? 0.175 : mix(0.42, -0.08, atmo.time), nw ? 0.14 : 0.34, atmo.flip), mix((nw ? 0.036 : 0.056) + (nw ? 0.022 : 0.048) * Math.sin(atmo.time * Math.PI), 0.105, atmo.flip), -1]
      : kind === 'ridge' ? [0.62, 0.2, -1] : kind === 'sky' ? [0.66, 0.115, -1] : kind === 'body' ? [0.27, 0.235, -1] : [0.5, 0.135, -1]
    sdUnit = unit(sdNow)
    if (kind === 'body') { GI.x = nw ? 0 : 1.35; GI.s = nw ? 1.35 : 1.62; GI.to = st.face + GI.drag; GI.r = mix(GI.r, GI.to, ease(drag ? 12 : 3)) + (still || drag || st.sel !== null ? 0 : Math.sin(t * 0.25) * 0.0012) }
    items.forEach((it, i) => {
      const p = st.puts[i], shape = things[i]!.shape
      if (!p) { it.lit = mix(it.lit, 0, ease(5)); it.s = it.lit < 0.02 ? 0 : it.s; it.seen = it.s > 0; J[i * 4 + 3] = 5; if (it.s > 0) { L.set([...it.w, it.s], i * 4); K.set([1, 0.5, 0.2, it.lit], i * 4); HH.set([it.tilt, it.tall, it.fog, 0], i * 4); J.set([it.off + it.first, 1, 0, SHAPE[shape]], i * 4) } return }
      if (!it.seen) { it.w = targetOf(i, p, t); it.spin = p.first; it.first = p.first; it.s = p.s; it.tall = p.tall ?? 0; it.seen = true; if (shape === 'isle' && !still) it.fog = 1 }
      if (p.first < it.first && st.playing) { ripple(it.w[0], it.w[2], 0.6); it.hot = t }
      it.first = p.first
      let g = 0
      const mate = st.mates.find(([m]) => m === i)
      if (i === st.sel) g = st.turn === 'cells' ? st.at : 0
      else if (mate) g = mate[1]
      else if (st.chipAt) g = Math.max(0, st.chipAt[i]!)
      else if (!still && !st.playing && st.sel === null && st.pulled === null && !['carve', 'part', 'spot'].includes(things[i]!.shape)) g = Math.floor(t / 5 + i * 0.37) % Math.max(1, Math.min(3, p.n))
      if (!(drag && i === st.sel && drag.far >= 7)) it.spin = mix(it.spin, p.first + Math.min(g, Math.max(0, p.n - 1)), ease(3.5))
      const w = targetOf(i, p, t), k = kind === 'body' ? 1 : ease(pull?.i === i ? 14 : 3.2)
      it.w = [mix(it.w[0], w[0], k), mix(it.w[1], w[1], k), mix(it.w[2], w[2], k)]
      const dim = st.sel !== null ? (i === st.sel || mate ? 1 : 0.3) : st.chipAt ? (st.chipAt[i]! >= 0 ? 1.15 : 0.1) : 1
      const lit = st.pulled === i ? 1 : i === st.sel && p.form ? Math.max(0.95, p.lit) : p.lit
      it.lit = mix(it.lit, Math.max(i === st.sel && shape !== 'star' ? 0.75 : 0, lit) * dim, ease(5)); it.ember = mix(it.ember, st.pulled === i ? 0 : p.ember ?? 0, ease(4)); it.fog = mix(it.fog, st.pulled === i ? 0 : i === st.sel ? 0 : p.fog ?? 0, ease(3))
      const altNow = st.altitude ?? setup.altitude ?? 0
      const baseS = i === st.sel && altNow > 0 ? Math.max(p.s, 0.85) : nw && M > 9 && st.sel === null && altNow === 0 ? p.s * 0.8 : p.s
      it.s = mix(it.s, (kind === 'ridge' && st.sel !== null && i !== st.sel) || inWay(i) ? 0.001 : baseS, ease(4)); it.tall = mix(it.tall, p.tall ?? 0, ease(3)); it.tilt = mix(it.tilt, st.pulled === i ? 0 : p.tilt ?? 0, ease(3))
      const flick = still ? 1 : 1 + 0.05 * Math.sin(t * 5 + i * 9) * Math.sin(t * 2.3 + i)
      const weak = p.form ? 1 : shape === 'stone' ? 0.35 : shape === 'tower' ? 0.5 : 1
      L.set([...it.w, it.s], i * 4)
      K.set([1, mix(0.56, 0.24, it.ember), mix(0.25, 0.11, it.ember), (it.lit + Math.exp(-(t - it.hot) * 1.6) * 0.5) * flick * weak * (1 - it.fog * 0.75)], i * 4)
      if (p.form) {
        const isHot = (p.focus || i === hovered || i === st.sel || st.mates.some(([m]) => m === i) || i === st.pulled) ? 1 : 0
        const hotVal = i === st.sel && p.stepPart ? 1 + p.stepPart : isHot
        const bobs = (p.form >= 1 && p.form <= 16) || p.form === 18 || (p.form >= 25 && p.form <= 29) || p.form === 31 || p.form === 32 || p.form === 34
        J.set([p.aux ?? 0, hotVal, p.yaw ?? 0, 10 + p.form], i * 4)
        HH.set([it.tilt + (bobs && !still ? Math.sin(t * 0.9 + i * 2.1) * (0.025 + rough * 0.11) : 0), it.tall, it.fog, p.form === 17 ? it.s * 1.48 : p.form === 19 ? 0 : p.form === 33 ? it.s * 0.74 : it.s * 0.55], i * 4)
      } else {
        J.set([it.off + p.first, Math.min(p.n, MAX_CELLS - it.off - p.first), it.spin - p.first, SHAPE[shape]], i * 4)
        HH.set([it.tilt + ((shape === 'boat' || shape === 'bottle') && !still ? Math.sin(t * 0.9 + i * 2.1) * (0.03 + rough * 0.13) : 0), it.tall, it.fog, shape === 'boat' ? -it.s * 0.7 : shape === 'stone' ? it.tall * 0.6 : shape === 'tower' ? it.tall : 0], i * 4)
        if (shape === 'isle') HH[i * 4] = things[i]!.land === 'mesa' ? 0.25 : 1
      }
    })

    // ── 鏡頭 ──
    let cp: V3, ct: V3, ff = nw ? 0.52 : 0.4
    const on = st.sel !== null && st.puts[st.sel] ? st.sel : null, s = on === null ? null : { w: aimOf(on), s: items[on]!.s }, z = s ? (st.puts[st.sel!]!.zoom ?? 3.6) : 0
    if (kind === 'sky') {
      cp = [0, 1.7, 10]
      const star = s ? st.sky?.notes.find((n) => n.id === st.at) : undefined
      if (s && star) { const f = nw ? 1 : 0.5; s.w = [mix(s.w[0], star.x, f), mix(s.w[1], star.y, f), mix(s.w[2], star.z, f)] }
      if (s) {
        const v = sub(s.w, cp), dist = Math.hypot(...v), f = things[st.sel!]!.shape === 'star' ? (nw ? 0.34 : 0.26) : clamp((s.s * 2.6) / dist, 0.1, 0.4), r = unit(cross(unit(v), [0, 1, 0]))
        ff = f; const k = f * dist
        ct = nw ? [s.w[0], s.w[1] + k * (things[st.sel!]!.shape === 'star' ? 0.06 : 0.2), s.w[2]] : [s.w[0] + r[0] * k * 0.42, s.w[1], s.w[2] + r[2] * k * 0.42]
      } else { const yw = yaw * 1.5, pt = (nw ? 0.3 : 0.235) + tilt * 0.03; ct = [cp[0] + Math.sin(yw) * 10, cp[1] + Math.tan(pt) * 10, cp[2] - Math.cos(yw) * 10] }
    } else if (kind === 'body') {
      if (s) { const c = items[on!]!.w, k = nw ? 1.5 : 1; cp = [c[0] * 0.85 + 0.1, c[1] + 0.35, GI.z + 6.4 * k]; ct = nw ? [c[0], c[1] - 0.5, GI.z] : [c[0] + 1.05, c[1] - 0.05, GI.z] }
      else { cp = [nw ? 0 : -1.1, (nw ? 3.4 : 2.9) + tilt * 0.3, nw ? 9.5 : 6.9]; ct = [nw ? 0 : -0.55, nw ? 1.75 : 2.35, -5] }
    } else if (kind === 'map') {
      if (s) { const f = st.sky?.notes.find((n) => n.id === st.at), w: V3 = f ? [mix(s.w[0], f.x, 0.6), s.w[1], mix(s.w[2], f.z, 0.6)] : s.w; cp = [w[0] + Math.sin(yaw) * z, w[1] + z * 0.72, w[2] + Math.cos(yaw) * z * (nw ? 1.2 : 0.95)]; ct = nw ? [w[0], w[1] - 0.25, w[2]] : [w[0] + z * 0.24, w[1], w[2]] }
      else { const R = nw ? 17 : 12.4; cp = [(nw ? 0 : -1.5) + Math.sin(yaw) * R, (nw ? 14.5 : 11.4) + tilt * 0.4, Z_MAP + Math.cos(yaw) * R]; ct = [nw ? 0 : -1.5, 0, Z_MAP + (nw ? 1.4 : 1.15)] }
    } else if (s) {
      cp = [s.w[0] + (nw ? 0.1 : 0.2), s.w[1] + (kind === 'ridge' ? 0.5 : 0.8), s.w[2] + z * (nw ? 1.12 : 1)]
      ct = nw ? [s.w[0] - 0.06, s.w[1] + z * 0.012, s.w[2]] : [s.w[0] + z * 0.115, s.w[1] + 0.1, s.w[2]]
    } else if (kind === 'ridge') {
      // 站在那一天旁邊看：拖時間就是沿著山走
      const at = dx - (nw ? 1.7 : 4.3)
      cp = [at + Math.sin(yaw) * 13, 6.8 + tilt * 0.4, nw ? 13.5 : 12.2]; ct = [at + (nw ? 0 : 0.3), nw ? 4.7 : 3.75 - 0.9 * clamp((780 - H) / 180, 0, 1), -8]
    } else {
      // 同一片海，愈看愈遠：alt 0=日、1=週、2=月、3=季、4=年 鏡頭逐級升高拉遠；日報倒影貼近水線清楚對照上下形體
      const alt = clamp(st.altitude ?? setup.altitude ?? 0, 0, 4)
      const isles = things[0]?.shape === 'isle'
      if (alt > 0) {
        const pose = periodCamPose(alt, nw)
        ff = pose.fov
        cp = [Math.sin(yaw) * pose.R0, pose.baseY + tilt * 0.5, -4 + Math.cos(yaw) * pose.R0]
        ct = [0, pose.tarY, pose.tarZ]
      } else {
        const R0 = nw ? mix(16.5, 13.8, atmo.flip) : isles ? 14 : mix(13, 11.0, atmo.flip)
        const baseY = nw ? (isles ? 8.4 : mix(6.1, 3.05, atmo.flip)) : isles ? 6.2 : mix(3.6, 2.35, atmo.flip)
        const tarZ = mix(-5, -6.4, atmo.flip)
        const tarY = mix(nw ? 0 : 0.72, nw ? -0.35 : -0.26, atmo.flip)
        cp = [Math.sin(yaw) * R0, baseY + tilt * 0.5, -4 + Math.cos(yaw) * R0]; ct = [0, tarY, tarZ]
      }
    }
    const k = ease(2.6)
    cam = cam.map((v, i) => mix(v, cp[i]!, k)) as V3; tar = tar.map((v, i) => mix(v, ct[i]!, k)) as V3; fov = mix(fov, ff, k)
    if (kind === 'sea' && st.sel === null && atmo.on > 0.5) lastSeaPose = { cam: [...cam], tar: [...tar], fov, alt: st.altitude ?? setup.altitude ?? 0, at: performance.now() }
    const Z = unit(sub(cam, tar)), X = unit(cross([0, 1, 0], Z)), Y = cross(Z, X)
    ax = { X, Y, Z }

    // ── 畫 ──
    gl.disable(gl.BLEND); gl.useProgram(main); gl.bindVertexArray(vao)
    const G = new Float32Array(MAX_RIPPLES * 4)
    rip = rip.filter((r) => t - r.t < 5); rip.forEach((r, i) => G.set([r.x, r.z, t - r.t, r.a], i * 4))
    gl.uniform2f(U('R'), cv.width, cv.height); gl.uniform1f(U('T'), t); gl.uniform1f(U('F'), fov)
    gl.uniform3fv(U('C'), cam); gl.uniform3fv(U('X'), X); gl.uniform3fv(U('Y'), Y); gl.uniform3fv(U('Z'), Z)
    gl.uniform3fv(U('SD'), sdUnit)
    gl.uniform4f(U('ATMO'), atmo.time, atmo.fog, atmo.aura, atmo.flip)
    gl.uniform3f(U('ATMO2'), atmo.on, atmo.flow, atmo.clarity)
    gl.uniform1f(U('W'), atmo.on > 0.5 ? mix(3.6, 0.18, clamp(rough, 0, 1)) : mix(2, 0.5, clamp(rough, 0, 1))); gl.uniform1f(U('SH'), kind === 'sky' || kind === 'body' || kind === 'map' || atmo.flip > 0.5 ? 99 : 2.15); gl.uniform1f(U('DX'), dx)
    const ZP = new Float32Array(32), ZQ = new Float32Array(32)
    const zones = (st.zones ?? []).slice(0, 8)
    zones.forEach((zn, i) => { ZP.set([zn.x, zn.z, zn.r, zn.q], i * 4); ZQ.set([zn.lit, zn.has, 0, 0], i * 4) })
    gl.uniform1i(U('M'), M); gl.uniform4fv(U('L'), L); gl.uniform4fv(U('K'), K); gl.uniform4fv(U('J'), J); gl.uniform4fv(U('H'), HH); gl.uniform4fv(U('G'), G)
    gl.uniform4fv(U('ZP'), ZP); gl.uniform4fv(U('ZQ'), ZQ); gl.uniform1i(U('ZN'), zones.length)
    gl.uniform1i(U('Q'), 0); gl.uniform1i(U('D'), 1); gl.uniform1i(U('E'), 2); gl.uniform1i(U('B'), 3)
    if (kind === 'map') {
      const l = st.sel === null ? [] : (st.sky?.notes ?? []).slice(0, 24), a = new Float32Array(96)
      l.forEach((n, i) => a.set([n.x, n.y, n.z, (n.id === st.at ? 1.25 : 0.55) * (n.cold ? -1 : 1)], i * 4)); gl.uniform4fv(U('PL'), a); gl.uniform1i(U('PN'), l.length)
    }
    gl.uniform4f(U('GV'), GI.x, GI.z, GI.s, -GI.r)
    // 光束從正在看的那座塔出來；沒有在看就從最亮的那座
    const lamp = things.flatMap((x, i) => (x.shape === 'tower' && st.puts[i] ? [i] : [])), tw = st.beam === null || lamp.length === 0 ? -1 : st.sel !== null && lamp.includes(st.sel) ? st.sel : lamp.reduce((a, b) => (st.puts[b]!.lit > st.puts[a]!.lit ? b : a)), tower = tw >= 0 && st.puts[tw] ? items[tw]! : null
    if (tower) {
      beamA += dt * (0.1 + (st.beam ?? 0) * 0.32) * (still ? 0 : 1)
      const tp = st.puts[tw]
      const boY = tp?.form === 17 ? tower.w[1] + tower.s * 1.48 : tower.w[1] + tower.tall + 0.22
      gl.uniform3f(U('BO'), tower.w[0], boY, tower.w[2]); gl.uniform3f(U('BD'), Math.cos(beamA), -0.015, Math.sin(beamA))
    }
    gl.uniform1f(U('BP'), tower ? 0.35 + tower.lit * 0.6 : 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (st.sky && stars && lines) drawSky(st.sky, t, X, Y, Z)
    labels(nw)
    first = false
    // 這一格裡面可能已經排過下一格（降畫質時）：不要排兩次，不然會越畫越多
    if (!raf && (!still || --dirty > 0)) raf = requestAnimationFrame(frame)
  }

  function drawSky(sky: NonNullable<SceneState['sky']>, t: number, X: V3, Y: V3, Z: V3) {
    const n = sky.stars.length
    if (n === 0) return
    const a = new Float32Array(n * 6)
    sky.stars.forEach((s, i) => a.set([s.x, s.y, s.z, s.size, s.lit, s.cool], i * 6))
    const asp = W / H, f = 1 / fov, zn = 0.1, zf = 400, A = (zf + zn) / (zn - zf), B = (2 * zf * zn) / (zn - zf)
    const v = new Float32Array(16), e: V3 = [-dot(X, cam), -dot(Y, cam), -dot(Z, cam)]
    for (let c = 0; c < 4; c++) { const x = c < 3 ? X[c]! : e[0], y = c < 3 ? Y[c]! : e[1], z = c < 3 ? Z[c]! : e[2]; v[c * 4] = (x * f) / asp; v[c * 4 + 1] = y * f; v[c * 4 + 2] = z * A + (c === 3 ? B : 0); v[c * 4 + 3] = -z }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(starVao); gl.bindBuffer(gl.ARRAY_BUFFER, starBuf); gl.bufferData(gl.ARRAY_BUFFER, a, gl.DYNAMIC_DRAW)
    const use = (p: WebGLProgram, up: number) => { gl.useProgram(p); gl.uniformMatrix4fv(U('V', p), false, v); gl.uniform1f(U('P', p), (cv.height / 900) * Math.sqrt(0.4 / fov)); gl.uniform1f(U('T', p), t); gl.uniform1f(U('U', p), up) }
    if (sky.lines.length > 0) { use(lines!, 1); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(sky.lines.flat()), gl.DYNAMIC_DRAW); gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, (st.altitude ?? setup.altitude ?? 0) > 0 ? 0.74 : 0.5); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE); gl.drawElements(gl.LINES, sky.lines.length * 2, gl.UNSIGNED_SHORT, 0); gl.blendFunc(gl.ONE, gl.ONE) }
    use(stars!, 1); gl.drawArrays(gl.POINTS, 0, n)
    // 倒影只畫在地平線以下
    const hz = project([cam[0] - Z[0] * 300, 0, cam[2] - Z[2] * 300])
    if (hz && hz[1] < H) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, cv.width, Math.max(0, Math.round((1 - hz[1] / H) * cv.height))); use(stars!, -1); gl.drawArrays(gl.POINTS, 0, n); gl.disable(gl.SCISSOR_TEST) }
    gl.bindVertexArray(null)
  }

  function labels(nw: boolean) {
    type B = [number, number, number, number]
    const used: B[] = [], hits = (a: B, b: B) => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1]
    let names = nw && things[0]?.shape !== 'carve' ? (kind === 'sky' && things[0]?.shape === 'lantern' ? 5 : 9) : 99
    const text: B[] = avoid.map((r) => [r.left - 6, r.top - 4, r.width + 12, r.height + 8])
    const order = items.map((it, i) => ({ it, i })).sort((a, b) => {
      const pa = st.puts[a.i], pb = st.puts[b.i]
      const pri = (idx: number, p: Put | null | undefined) => (idx === hovered || document.activeElement === items[idx]!.el ? 3 : idx === st.pulled ? 2 : p?.focus ? 1 : 0)
      const dp = pri(b.i, pb) - pri(a.i, pa)
      if (dp !== 0) return dp
      return names < 99 ? b.it.lit - a.it.lit : b.it.w[2] - a.it.w[2]
    })
    // 山壁上的刻痕：名字寫在它右邊的岩面（右邊是還沒到的日子，不會壓到舊刻痕），放不下才換左邊或上面
    const carved: Array<{ i: number; b: B }> = !['carve', 'isle'].includes(things[0]?.shape ?? '') ? [] : items.flatMap((it, i) => { const isle = things[i]!.shape === 'isle', c = st.puts[i] && project([it.w[0], it.w[1] - it.s * (isle ? 0.13 : 0.75), it.w[2]]); if (!c) return []; const r = (it.s / c[2] / fov) * H / 2 * (isle ? 0.42 : 1); return [{ i, b: [c[0] - r * 0.72, c[1] - r * 0.72, r * 1.44, r * 1.44] as B }] })
    if (kind === 'body') { bodyLabels(nw, text); return }
    const maxY = H - (nw ? 80 : 12)
    for (const { it, i } of order) {
      const p = st.puts[i], e = it.el
      it.scr = p ? project(aimOf(i)) : null
      if (it.scr) it.scr[2] = p?.form === 22 ? Math.max(48, Math.min(W, H) * 0.08) : (it.s / it.scr[2] / fov) * H / 2
      const quietOk = !p?.quiet || i === hovered || i === st.pulled || p.focus === true || document.activeElement === e || (st.sel !== null && st.mates.some(([m]) => m === i))
      const shown = p && (st.sel === null || st.mates.some(([m]) => m === i)) && quietOk
      const top = p ? project(p.form === 22 ? [it.w[0], it.w[1] - 2.6, it.w[2]] : [it.w[0], it.w[1] + (p.top ?? it.s * 1.5), it.w[2]]) : null
      const none = () => { e.style.opacity = '0'; e.style.pointerEvents = 'none'; e.tabIndex = p && (st.sel === null || st.mates.some(([m]) => m === i)) ? 0 : -1 }
      if (!p || !it.scr || !top || top[0] < -40 || top[0] > W + 40 || (p.y < -0.25 && p.form !== 19)) { none(); continue }
      if (it.sub.textContent !== p.sub) it.sub.textContent = p.sub
      e.classList.toggle('is-late', p.late === true)
      // 手機上島一多，名字寫在島的外側、只留一行
      const pack = nw && things.length > 4 && things[i]!.shape === 'isle' && st.sel === null; e.classList.toggle('is-pack', pack)
      const w = e.offsetWidth || 60, h = e.offsetHeight || 44, x = clamp(top[0] - w / 2, 6, W - w - 6)
      let y = top[1] - h
      if (!shown || names <= 0) { none(); continue }
      const mine = carved.find((c) => c.i === i)?.b
      if (mine && st.sel === null) {
        const mid = mine[1] + mine[3] / 2 - h / 2
        const cx = mine[0] + mine[2] / 2 - w / 2, foot = project([it.w[0], 0, it.w[2] + it.s * 1.1])
        // 腳下被前面的島擋住時，寫在那裡會像是前面那座的名字
        const behind = foot && items.some((o, j) => { if (j === i || !st.puts[j] || o.w[2] <= it.w[2]) return false; const f = project([o.w[0], 0, o.w[2] + o.s]), c = project([o.w[0], o.s * 1.2, o.w[2]]), hw = f ? (o.s * 1.5 / f[2] / fov) * H / 2 : 0; return !!f && !!c && Math.abs(f[0] - foot[0]) < hw + w / 2 && foot[1] + h > c[1] && foot[1] < f[1] + 4 })
        // 島：名字在山頂上方，壓到後面的島就改寫在腳下的水面
        const spots: Array<readonly [number, number]> = pack ? [14, -4, 32].map((d) => [top[0] < W / 2 ? Math.max(5, mine[0] - w - 12) : Math.min(W - w - 5, mine[0] + mine[2] + 12), mid + d] as const) : things[i]!.shape === 'isle' ? [[cx, top[1] - h], ...(foot && !behind ? [[cx, foot[1] + 2] as const] : []), [cx, top[1] - h - 26]] : [[mine[0] + mine[2] + 6, mid], [mine[0] - w - 6, mid], [cx, mine[1] - h - 2], [cx, mine[1] - h - 20], [cx, mine[1] - h - 38]]
        const at = spots.map(([a, b]): B => [a, b, w, h])
          .find((b) => b[0] > 4 && b[0] + w < W - 4 && b[1] > 56 && b[1] + h < H - 6 && ![...text, ...used, ...carved.filter((c) => c.i !== i).map((c) => c.b)].some((o) => hits(b, o)))
        if (!at) { none(); continue }
        used.push(at); names--
        e.style.transform = `translate(${at[0].toFixed(1)}px,${at[1].toFixed(1)}px)`
        e.style.opacity = st.chipAt && st.chipAt[i]! < 0 ? '0.4' : '1'; e.style.pointerEvents = ''; e.tabIndex = 0
        continue
      }
      // 疊到字就往上讓；讓太多就先收起名字（清單與鍵盤照樣找得到）
      let lift = 0
      for (let g = 0; g < 7; g++) { const o = used.find((b) => hits([x - 4, y - 4, w + 8, h + 8], b)); if (!o) break; lift += y - (o[1] - h - 4); y = o[1] - h - 4 }
      if (text.some((b) => hits([x - 4, y - 4, w + 8, h + 8], b)) || y < 58) { y = it.scr[1] + Math.max(22, it.scr[2] * 1.15); lift = 0 }
      const box: B = [x - 4, y - 4, w + 8, h + 8]
      if (lift > (nw ? 74 : 96) || y < 58 || y + h > maxY || x < 4 || x + w > W - 4 || text.some((b) => hits(box, b)) || used.some((b) => hits(box, b))) { none(); continue }
      used.push(box); names--
      e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
      e.style.opacity = st.chipAt && st.sel === null && st.chipAt[i]! < 0 ? '0.4' : '1'; e.style.pointerEvents = ''; e.tabIndex = 0
    }
    for (const { el, n } of notes) {
      const p = project([n.x, n.y, n.z])
      const w = el.offsetWidth || 90, h = el.offsetHeight || 30
      const x = p ? clamp(p[0] + 12, 4, W - w - 4) : 0, y = p ? p[1] - h / 2 : 0, box: B = [x, y, w, h]
      const ok = p && p[0] > -20 && p[0] < W + 20 && y > 56 && y < H - 150 && !text.some((b) => hits(box, b)) && !used.some((b) => hits(box, b))
      el.style.opacity = ok ? '1' : '0'; el.style.pointerEvents = ok ? '' : 'none'; el.tabIndex = ok ? 0 : -1
      if (ok) { used.push(box); el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)` }
    }
  }

  /** 石像兩旁各一欄：名字排好、拉一條細線指到那塊肌肉 */
  function bodyLabels(nw: boolean, text: ReadonlyArray<[number, number, number, number]>) {
    const mid = project([GI.x, 2, GI.z]), edge = project([GI.x + 1.05 * GI.s, 2, GI.z])
    if (!mid || !edge) return
    const wide = Math.max(nw ? 92 : 150, edge[0] - mid[0] + (nw ? 4 : 46)), bottom = Math.min(H - 40, ...text.filter((b) => b[1] > H * 0.55).map((b) => b[1])) - 8, head = nw ? Math.max(70, ...text.filter((b) => b[1] < H * 0.4).map((b) => b[1] + b[3])) : 84
    for (const side of [-1, 1] as const) {
      const list = items.map((it, i) => ({ it, i, a: project(it.w) })).filter((x) => { const ok = SPOTS[x.i]!.side === side && st.puts[x.i] && x.a && st.sel === null; x.it.scr = x.a && st.puts[x.i] ? [x.a[0], x.a[1], nw ? 26 : 34] : null; if (SPOTS[x.i]!.side === side && !ok) { x.it.el.style.opacity = '0'; x.it.el.style.pointerEvents = 'none'; limbs[x.i]!.style.opacity = '0' } return ok }).sort((a, b) => SPOTS[b.i]!.at[1] - SPOTS[a.i]!.at[1])
      const step = nw ? 47 : 58, room = Math.max(0, bottom - head - step * list.length)
      let y = head + room * 0.12
      list.forEach(({ it, i, a }, n) => {
        const e = it.el, p = st.puts[i]!, h = e.offsetHeight || 46, w = e.offsetWidth || 70, rest = bottom - step * (list.length - n)
        y = Math.max(y, Math.min(rest, a![1] - h / 2)); const x = clamp(mid[0] + side * wide - (side < 0 ? w : 0), 2, W - w - 2), y0 = y; y += step
        if (it.sub.textContent !== p.sub) it.sub.textContent = p.sub
        e.classList.toggle('is-late', p.late === true); e.style.transform = `translate(${x.toFixed(1)}px,${y0.toFixed(1)}px)`
        const off = st.chipAt ? st.chipAt[i]! < 0 : false; e.style.opacity = off ? '0.35' : '1'; e.style.pointerEvents = ''; e.tabIndex = 0
        // 在背面的，線畫成虛線
        const face = Math.cos(GI.r) * (SPOTS[i]!.back ? -1 : 1), fx = side < 0 ? x + w + 2 : x - 2, fy = y0 + h / 2, l = limbs[i]!, vx = a![0] - fx, vy = a![1] - fy
        l.style.width = `${Math.hypot(vx, vy).toFixed(1)}px`; l.style.transform = `translate(${fx.toFixed(1)}px,${fy.toFixed(1)}px) rotate(${Math.atan2(vy, vx).toFixed(4)}rad)`
        l.style.opacity = off ? '0.12' : face < -0.15 && ![5, 8].includes(i) ? '0.4' : '0.85'; l.classList.toggle('is-behind', face < -0.15 && ![5, 8].includes(i)); l.classList.toggle('is-late', p.late === true)
      })
    }
  }

  const measure = () => {
    const els = [...stage.querySelectorAll<HTMLElement>('[data-ds-text]'), ...document.querySelectorAll<HTMLElement>('header, .m-top, .m-bottom-nav')]
    avoid = els.filter((e) => getComputedStyle(e).visibility !== 'hidden' && Number(getComputedStyle(e).opacity) > 0.05).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)
    wake()
  }
  const timer = window.setInterval(measure, 400)

  function set(next: SceneState) {
    const old = st
    st = next
    if (kind === 'body' && (next.sel !== old.sel || next.face !== old.face)) { GI.drag = 0; if (drag) drag.spin = 0 }
    if (next.sel !== null && next.sel !== old.sel) { const it = items[next.sel]; if (it) ripple(it.w[0], it.w[2]) }
    if (next.sky !== old.sky) {
      const want = next.sky?.notes ?? []
      while (notes.length > want.length) notes.pop()!.el.remove()
      want.forEach((n, i) => {
        if (!notes[i]) { const el = document.createElement('button'); el.type = 'button'; el.className = 'ds-note'; el.dataset['testid'] = 'ds-note'; el.style.opacity = '0'; tags.append(el); notes[i] = { el, n } }
        const o = notes[i]!
        o.n = n; if (o.el.textContent !== n.text) o.el.textContent = n.text; o.el.onclick = () => hooks.onNote(n.id)
      })
    }
    items.forEach((it, i) => it.el.setAttribute('aria-pressed', String(next.sel === i)))
    requestAnimationFrame(measure); wake()
  }
  function destroy() {
    if (dead) return
    dead = true; cancelAnimationFrame(raf); clearInterval(timer)
    removeEventListener('resize', size); stage.removeEventListener('pointerdown', onDown); stage.removeEventListener('pointermove', onMove); stage.removeEventListener('pointerup', onUp); stage.removeEventListener('pointercancel', onUp); stage.removeEventListener('pointerleave', onLeave); stage.removeEventListener('click', onClick); stage.removeEventListener('touchstart', onTouch); cv.removeEventListener('webglcontextlost', onLost)
    stage.style.cursor = ''; cv.remove(); tags.remove(); drop()
  }
  addEventListener('resize', size); stage.addEventListener('pointerdown', onDown); stage.addEventListener('pointermove', onMove); stage.addEventListener('pointerup', onUp); stage.addEventListener('pointercancel', onUp); stage.addEventListener('pointerleave', onLeave); stage.addEventListener('click', onClick); stage.addEventListener('touchstart', onTouch, { passive: false }); cv.addEventListener('webglcontextlost', onLost)
  paint(); size(); measure()
  document.fonts?.ready.then(() => { if (!dead) paint() }).catch(() => {})
  return { set, destroy, focus: (i) => items[i]?.el.focus({ preventScroll: true }), at: (i) => { const s = items[i]?.scr; return s ? [s[0], s[1]] : null }, setPaused: (on) => { if (paused === on) return; paused = on; last = 0; tags.style.visibility = on ? 'hidden' : ''; if (on) { cancelAnimationFrame(raf); raf = 0 } else wake() } }
}
