// 面向場景的引擎（6.3.0，原生 WebGL2，沒有函式庫）：只管畫、鏡頭、手勢與標籤，不抓資料、不寫說明文字。
// 由 DimStage.tsx 懶載入；有哪些東西、在哪裡由各面向的 Story 決定（stories/）。
import { FULL_VS, LINE_FS, MAX_RIPPLES, MAX_THINGS, STAR_FS, STAR_VS, WORD_FS, WORD_VS, fragment } from './glsl'
import { giantMap, GIANT_N, SPOTS } from './giant'
import { landMap, LAND_N } from './land'
import { twMap, TW_N } from './taiwan'
import { crestAt, dayX, ridgeBase, RIDGES, RIDGE_SPAN, RIDGE_X, SLOTS } from './ridge'
import { drawIcon } from './icons'
import { FLOW, FLOW_FS, flowExtent, flowModeOf, RAY_VS, riseOf, SPOT_VS, STREAM_VS, TimeFlow, type FlowSpot } from './timeFlow'
import { FOCUS_WORD_ASPECT, moodVisual, WATER_WORD_ASPECT, WaterWordRenderer, type WaterWordRect } from './waterWords'
import { clamp, mix, periodCamPose, type Cell, type Story, type Put, type SceneKind, type SkyNote, type Star, type Shape, type Thing, type WordMood } from './types'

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
  /** 時間軸水上字：聚焦物件的標題、狀態小字與一句話 */
  focusCard?: { title: string; state: string; now: string; solo?: boolean } | null
  /** 前後兩站的字：趁空檔先寫好 */
  soon?: ReadonlyArray<{ title: string; state: string; now: string; solo?: boolean }>
  /** 時間軸目前航路格數（供滾輪／拖曳沿航路前進與時間軸同步） */
  axis?: { cur: number; end: number } | null
}
export interface SceneHooks {
  /** k＝指名第幾格（點到某一顆星） */
  onPick: (i: number | null, k?: number) => void
  onTurn: (at: number) => void
  onStep: (dir: 1 | -1) => void
  onPull: (i: number | null) => void
  onNote: (id: number) => void
  onFail: (why: 'gl' | 'slow' | 'lost') => void
  onSwipeDay?: (dir: -1 | 1) => void
  onSail?: (nextDay: number) => void
  /** 順著時間之流往前／往回一站；走到頭了回 false */
  onVoyage?: (dir: -1 | 1) => boolean
}
export interface DimScene {
  set: (s: SceneState) => void
  /** 時間之海切換期別或日／週／月／季／年時原地更換物件與鏡頭高度，沿用 WebGL2 context 與已編譯著色器 */
  resetSetup: (things: readonly Thing[], altitude?: number) => void
  setPaused: (on: boolean) => void
  focus: (i: number) => void
  destroy: () => void
  /** 測試用：東西在畫面上的位置 */
  at: (i: number) => [number, number] | null
  /** 測試與驗收用：目前立在水上的每個字之投影螢幕矩形與最小投影字高 */
  waterWords: () => WaterWordRect[]
}
/** 這一處光漩怎麼動、多高、幾節 */
const flowOf = (p: Put): { mode: FlowSpot['mode']; a: number; mask: number } => {
  const form = p.form ?? 13, aux = p.aux ?? 0, mode = flowModeOf(form, p.wordMood === 'stuck' || p.late === true || (p.ember ?? 0) > 0.4)
  if (mode === FLOW.chain) return { mode, a: clamp(Math.floor(aux / 4096) || 12, 2, 12), mask: aux % 4096 }
  if (mode === FLOW.puffs) return { mode, a: clamp(Math.round(aux % 10), 1, 8), mask: 0 }
  if (mode === FLOW.poles) return { mode, a: clamp(aux, -1, 1), mask: 0 }
  return { mode, a: riseOf(p.lit), mask: 0 }
}
const extentOf = (p: Put): readonly [number, number] => { const f = flowOf(p); return flowExtent(f.mode, f.a) }
/** 找字的位置時左右試幾處：<1＝字寬的幾成、>=1＝排在形體旁邊 */
const WORD_DX = [0, 0.3, -0.3, 0.55, -0.55, 0.8, -0.8, 1, -1, 2, -2, 3.5, -3.5] as const
export interface SceneSetup { kind: SceneKind; things: readonly Thing[]; ridges?: NonNullable<Story['ridges']>; still: boolean; save: boolean; altitude?: number; waterWords?: boolean }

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

/** 手指離一顆星多近算點到它（像素） */
const STAR_REACH = 30

export function createDimScene(host: HTMLElement, stage: HTMLElement, setup: SceneSetup, hooks: SceneHooks): DimScene {
  const { kind, still } = setup
  const useWaterWords = Boolean(setup.waterWords && kind === 'sea')
  let things = setup.things.slice(0, MAX_THINGS)
  let curAltitude = setup.altitude ?? 0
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
  tags.className = useWaterWords ? 'ds-tags is-water' : 'ds-tags'

  // 啟動平行著色器編譯擴充（若驅動支援，批次 compile/link 可在背景多執行緒重疊進行）
  gl.getExtension('KHR_parallel_shader_compile')
  const compilePrograms = (specs: ReadonlyArray<readonly [string, string]>): WebGLProgram[] => {
    // 第一階段：全部送出 compileShader + linkProgram，中間不查詢狀態，避免主執行緒被逐支阻塞
    const built = specs.map(([vs, fs]) => {
      const p = gl.createProgram()!
      const shaders: WebGLShader[] = []
      for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
        const s = gl.createShader(t)!
        gl.shaderSource(s, src)
        gl.compileShader(s)
        gl.attachShader(p, s)
        shaders.push(s)
      }
      gl.linkProgram(p)
      return { p, shaders }
    })
    // 第二階段：全部送完後再統一檢查狀態；任一支失敗即拋錯，照原規則退回平面版
    for (const { p, shaders } of built) {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
        for (const s of shaders) {
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
        }
        throw new Error(gl.getProgramInfoLog(p) ?? 'link')
      }
      for (const s of shaders) gl.deleteShader(s)
    }
    return built.map((b) => b.p)
  }
  const program = (vs: string, fs: string): WebGLProgram => compilePrograms([[vs, fs]])[0]!
  let cells = 0
  const offs = things.map((t) => { const o = cells; cells = Math.min(MAX_CELLS, cells + t.cells.length); return o })
  const cols = cells > 160 ? 24 : 16, shrink = cells > 160 ? 170 / CELL_W : 1, cellW = Math.round(CELL_W * shrink), cellH = Math.round(CELL_H * shrink), rows = Math.max(1, Math.ceil(cells / cols))
  let main: WebGLProgram, stars: WebGLProgram | null = null, lines: WebGLProgram | null = null, wordProg: WebGLProgram | null = null
  let flow: TimeFlow | null = null
  try {
    const mainFs = fragment(kind === 'sea' ? 0 : kind === 'ridge' ? 1 : kind === 'body' ? 3 : kind === 'map' ? 4 : 2, cols, rows, cellW)
    if (useWaterWords) {
      // 時間之海：只編首幀需要的 5 支程式（main + word + spot/stream/ray），同一批平行編譯；
      // stars/lines（時間之海不畫星線）與 gather（聚焦才畫）延後到用到時才編。
      const [pMain, pWord, pSpot, pStream, pRay] = compilePrograms([
        [FULL_VS, mainFs],
        [WORD_VS, WORD_FS],
        [SPOT_VS, FLOW_FS],
        [STREAM_VS, FLOW_FS],
        [RAY_VS, FLOW_FS],
      ])
      main = pMain!; wordProg = pWord!
      flow = new TimeFlow(gl, program, { spot: pSpot!, stream: pStream!, ray: pRay! })
    } else if (kind === 'sky' || kind === 'sea') {
      const [pMain, pStars, pLines] = compilePrograms([
        [FULL_VS, mainFs],
        [STAR_VS, STAR_FS],
        [STAR_VS, LINE_FS],
      ])
      main = pMain!; stars = pStars!; lines = pLines!
    } else {
      main = program(FULL_VS, mainFs)
    }
  } catch (e) { drop(); throw e }
  const water = useWaterWords && wordProg ? new WaterWordRenderer(gl, Math.max(1, things.length), wordProg) : null
  /** 光粒聚成字走到哪：0＝剛散開、1＝字已經站好 */
  let gather = 1
  let lastWaterRects: WaterWordRect[] = []
  let wheelAcc = 0, wheelAt = 0, wheelHold = 0, wheelWas = 0
  /** 沒人碰的時候，小光點輪流自己浮出名字：[第幾個, 亮度] */
  let spot: [number, number] | null = null
  /** 換站時鏡頭微微拉高再落下，像沿著水流滑過去 */
  let hopSel: number | null = null, hopT = -9, hopH = 0
  ;(cv as unknown as { __waterWords?: () => WaterWordRect[] }).__waterWords = () => lastWaterRects
  ;(cv as unknown as { __shapeBoxes?: () => unknown[] }).__shapeBoxes = () => items.flatMap((it, i) => { const b = it.s < 0.05 ? null : shapeRect(i); return b ? [{ id: things[i]!.id, form: st.puts[i]!.form, main: st.puts[i]!.station === true, sel: i === st.sel, left: b[0], top: b[1], right: b[0] + b[2], bottom: b[1] + b[3] }] : [] })
  const locs = new Map<string, WebGLUniformLocation | null>()
  const U = (n: string, p = main) => { const k = `${p === main ? '' : p === stars ? 's' : 'l'}${n}`; if (!locs.has(k)) locs.set(k, gl.getUniformLocation(p, n)); return locs.get(k)! }

  // ── 剪影圖集（時間之海全由光粒＋水上字呈現，不需畫剪影圖集，綁 1x1 占位貼圖即可） ──
  const ink = gl.createTexture()!
  const paint = () => {
    if (useWaterWords) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ink); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1))
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
      return
    }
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
  const keepPose = kind === 'sea' && useWaterWords && !still && lastSeaPose && performance.now() - lastSeaPose.at < 2500 && lastSeaPose.alt !== (setup.altitude ?? 0)
  let cam: V3 = keepPose ? [...lastSeaPose!.cam] : [0, 3, 9], tar: V3 = keepPose ? [...lastSeaPose!.tar] : [0, 1, -6], fov = keepPose ? lastSeaPose!.fov : 0.4, rough = 0.4, beamA = 2.4, dx = RIDGE_X, yaw = 0, tilt = 0, first = !keepPose
  let atmo = { on: 0, time: 0.7, fog: 0, aura: 0.5, flip: 0, flow: 0.5, clarity: 0.6 }
  let ax = { X: [1, 0, 0] as V3, Y: [0, 1, 0] as V3, Z: [0, 0, 1] as V3 }
  let rip: Array<{ x: number; z: number; t: number; a: number }> = []
  let pull: { i: number; w: V3 | null } | null = null
  let hovered: number | null = null
  let sdUnit: V3 = unit([0.4, 0.1, -1])
  /** 鏡頭是有重量的：慢慢起步、帶著速度滑到下一站，連續往前時不會一站一停 */
  const vel = new Float64Array(7)
  let idle = 0
  const later = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 300) as unknown as number)
  /** 一次寫一張，寫完再排下一張，不佔住畫面 */
  const warmUp = () => {
    idle = 0
    if (dead || !water) return
    for (const c of st.soon ?? []) if (water.warm(c.title, c.state, c.now, narrow() || c.solo === true, narrow() && c.solo === true)) { idle = later(warmUp); return }
  }
  /** 日蝕最高能掛多高：上緣不被頂端選單切掉 */
  let sunCap = 1, sunY = 0.1
  let drag: { id: number; x: number; y: number; yaw: number; tilt: number; far: number; i: number | null; spin: number; step: number; t0: number; touch: boolean; paged?: boolean; lastY?: number } | null = null
  let avoid: DOMRect[] = []
  const narrow = () => W / H < 0.8
  const wake = () => { dirty = 3; if (!raf && !dead && !paused) raf = requestAnimationFrame(frame) }
  const fail = (why: 'slow' | 'lost') => { if (dead) return; destroy(); hooks.onFail(why) }
  const ripple = (x: number, z: number, a = 0.5) => { if (still || kind === 'ridge') return; rip = [{ x, z, t: now, a }, ...rip].slice(0, MAX_RIPPLES) }

  const makeItem = (t: Thing, i: number, off: number): Item => {
    const el = document.createElement('button'), b = document.createElement('b'), s = document.createElement('span')
    el.type = 'button'; el.className = 'ds-tag'; el.dataset['testid'] = 'ds-thing'; b.textContent = t.name; el.append(b, s); el.style.opacity = '0'
    el.onclick = () => hooks.onPick(st.sel === i ? null : i)
    if (useWaterWords) {
      el.onpointerenter = () => { if (hovered !== i) { hovered = i; wake() } }
      el.onpointerleave = () => { if (hovered === i) { hovered = null; wake() } }
      el.onfocus = () => { wake() }
      el.onblur = () => { wake() }
    }
    tags.append(el)
    return { el, b, sub: s, off, w: [0, 0, 0], seen: false, s: 0, lit: 0, ember: 0, fog: 0, tilt: 0, tall: 0, spin: 0, first: 0, hot: -99, scr: null }
  }
  const items: Item[] = things.map((t, i) => makeItem(t, i, offs[i] ?? 0))
  const notes: Array<{ el: HTMLButtonElement; n: SkyNote }> = []
  tags.append(...limbs)
  host.append(cv, tags)

  const size = () => {
    W = innerWidth; H = innerHeight
    const k = Math.min(devicePixelRatio || 1, 1.5) * q
    cv.width = Math.max(1, Math.round(W * k)); cv.height = Math.max(1, Math.round(H * k)); gl.viewport(0, 0, cv.width, cv.height)
    if (water) {
      water.updateDpr(devicePixelRatio || 1)
      water.resizeFbos(cv.width, cv.height)
      sizeBase()
    }
    wake()
  }

  // ── 海天另外畫在小一點的底圖再放大；字與光粒照螢幕原尺寸，才又順又清楚 ──
  let base: { f: WebGLFramebuffer; r: WebGLRenderbuffer; w: number; h: number } | null = null, soft = 1
  const sizeBase = () => {
    if (!water) return
    const full = cv.width * cv.height, k = Math.min(1, Math.sqrt(1.2e6 / full)) * soft
    const w = Math.max(2, Math.round(cv.width * k)), h = Math.max(2, Math.round(cv.height * k))
    if (base && base.w === w && base.h === h) return
    base ??= { f: gl.createFramebuffer()!, r: gl.createRenderbuffer()!, w: 0, h: 0 }
    base.w = w; base.h = h
    gl.bindRenderbuffer(gl.RENDERBUFFER, base.r); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGB8, w, h)
    gl.bindFramebuffer(gl.FRAMEBUFFER, base.f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, base.r)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }
  /** 這台螢幕最快幾毫秒換一格（取最近看過最快的那一成） */
  const beats: number[] = []
  let beat = 16.7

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
  const pxAt = (depth: number) => H / 2 / Math.max(0.3, depth) / fov
  const project = (p: V3): [number, number, number] | null => { const v = sub(p, cam), z = -dot(v, ax.Z); return z < 0.3 ? null : [W / 2 + dot(v, ax.X) / z / fov * H / 2, H / 2 - dot(v, ax.Y) / z / fov * H / 2, z] }
  const ray = (x: number, y: number): V3 => { const u = (x * 2 - W) / H * fov, v = (H - y * 2) / H * fov; return unit([0, 1, 2].map((k) => ax.X[k]! * u + ax.Y[k]! * v - ax.Z[k]!) as V3) }
  const sea = (x: number, y: number): [number, number] | null => { const d = ray(x, y); if (d[1] > -0.012) return null; const t = -cam[1] / d[1]; return [cam[0] + d[0] * t, cam[2] + d[2] * t] }
  /** 離手指最近的那顆星：點哪顆開哪顆，不是開那一群 */
  const starAt = (x: number, y: number): readonly [number, number] | null => {
    let best: readonly [number, number] | null = null, bd = STAR_REACH
    for (const s of st.sky?.stars ?? []) { const p = s.of && project([s.x, s.y, s.z]); if (!p) continue; const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = s.of! } }
    return best
  }
  const hit = (x: number, y: number): number | null => {
    if (water && st.sel === null) {
      for (const wr of lastWaterRects) {
        if (wr.kind !== 'overview' || wr.alpha < 0.25) continue
        const r = wr.rect
        if (x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 6 && y <= r.bottom + 6) {
          const idx = things.findIndex((th) => th.id === wr.id)
          if (idx >= 0) return idx
        }
      }
    }
    let best: number | null = null, bd = 1
    // 星星點得到的時候，一群星的中心是空的天空，不算東西
    const starry = st.sky?.stars.some((s) => s.of) === true
    items.forEach((it, i) => {
      const p = st.puts[i]
      if (starry && things[i]!.shape === 'star' && i !== st.sel) return
      if (!it.scr || !p || (st.sel !== null && i !== st.sel && !st.mates.some(([m]) => m === i))) return
      const own = p.form !== undefined // 只有時間軸的東西有 form
      if (own && p.y < -0.25 && p.form !== 19) return
      const wide = p.form === 14 || p.form === 20 || p.form === 32 ? 2.2 : p.form === 22 || p.form === 29 || p.form === 31 || p.form === 33 ? 1.55 : 1
      const rx = own ? Math.max(isEnvForm(p.form) ? 44 : 30, it.scr[2] * wide) : Math.max(24, it.scr[2])
      const ry = own ? Math.max(isEnvForm(p.form) ? 44 : 32, it.scr[2] * (p.form === 19 ? 1.75 : 1.35)) : Math.max(28, it.scr[2] * 1.4)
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
        const off = (e.target as HTMLElement).closest('button,a,input,summary,[data-ds-text]') !== null, h = off ? null : hit(e.clientX, e.clientY)
        stage.style.cursor = h !== null || (!off && starAt(e.clientX, e.clientY) !== null) ? 'pointer' : ''
        if (h !== hovered) { hovered = h; wake() }
      }
      return
    }
    const mx = e.clientX - drag.x, my = e.clientY - drag.y
    drag.far = Math.max(drag.far, Math.hypot(mx, my))
    if (drag.far < 7) return
    wake()
    // 頁面已經往下捲開：手指照樣捲頁
    if (hooks.onVoyage && drag.touch) { const box = document.getElementById('meridian-scroll'); if (box && (drag.paged || box.scrollTop > 4)) { drag.paged = true; box.scrollTop -= my - (drag.lastY ?? my); drag.lastY = my; return } }
    if (st.sel !== null && kind !== 'body') {
      if (hooks.onVoyage && drag.touch && Math.abs(my) > Math.abs(mx)) return
      if (hooks.onVoyage || st.turn === 'things' || things[st.sel]!.shape === 'star' || st.puts[st.sel]?.n === 1) { const n = Math.trunc(mx / -90); if (n !== drag.step) { const dir = n > drag.step ? 1 : -1; drag.step = n; if (hooks.onVoyage) hooks.onVoyage(dir); else if (st.turn === 'things') hooks.onStep(dir); else hooks.onTurn(st.at + dir) } return }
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
    if (useWaterWords && drag.touch) return
    // 水上字模式：拖曳沿航路前進，同時保留些微海面視角微晃
    if (useWaterWords && hooks.onSail && st.axis && st.sel === null && !pull) {
      if (Math.abs(my) > Math.abs(mx) || drag.touch) return
      const axisDelta = -mx
      const stepN = Math.trunc(axisDelta / (narrow() ? 68 : 88))
      if (stepN !== drag.step) {
        const dir = stepN > drag.step ? 1 : -1
        drag.step = stepN
        const nextPos = clamp(st.axis.cur + dir, 0, st.axis.end)
        if (nextPos !== st.axis.cur) hooks.onSail(nextPos)
      }
      yaw = clamp(drag.yaw - (mx / W) * 0.42, -0.32, 0.32)
      return
    }
    yaw = clamp(drag.yaw - (mx / W) * 1.1, -0.55, 0.55)
    if (e.pointerType === 'mouse') tilt = clamp(drag.tilt + (my / H) * 9, -1.4, 9)
  }
  // 滾一下就順著時間之流往前一站；走完了才放行捲頁，讓人讀原文
  const onWheel = (e: WheelEvent) => {
    if (!useWaterWords || !hooks.onVoyage || e.ctrlKey) return
    const scroller = document.getElementById('meridian-scroll')
    if (scroller && scroller.scrollTop > 4) return
    if ((e.target as HTMLElement | null)?.closest?.('.ds-body')) return
    const dy = e.deltaY * (e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? H : 1), now = performance.now()
    if (Math.abs(dy) < 0.5) return
    // 觸控板放手後還會滑一陣子、越滑越小：同一口氣的餘勢不算；滑鼠滾輪一格一格照算，連滾就連著往前滑
    const fresh = now - wheelAt > 160, notch = Math.abs(dy) >= 90, fading = !notch && !fresh && Math.abs(dy) < wheelWas * 0.97
    wheelAt = now; wheelWas = fresh ? Math.abs(dy) : Math.max(Math.abs(dy), wheelWas * 0.9)
    if (fresh) wheelAcc = 0
    if (now < wheelHold || fading) { e.preventDefault(); return }
    wheelAcc += dy
    if (Math.abs(wheelAcc) < (fresh || notch || wheelHold === 0 || now - wheelHold > 400 ? 40 : 220)) { e.preventDefault(); return }
    const dir = wheelAcc > 0 ? 1 : -1
    wheelAcc = 0
    if (hooks.onVoyage(dir)) { e.preventDefault(); wheelHold = now + 280 } else if (dir < 0) e.preventDefault()
  }
  /** 手指往上滑＝往前一站；走完了就往下捲到原文 */
  const swipe = (dir: -1 | 1) => {
    if (hooks.onVoyage?.(dir) === false && dir > 0) { const box = document.getElementById('meridian-scroll'); box?.scrollTo({ top: box.clientHeight * 0.8, behavior: still ? 'auto' : 'smooth' }) }
  }
  // 手指或滑鼠剛好落在海上的字（透明按鈕）時也一樣能走
  let tagDown: [number, number, number] | null = null
  const onTagDown = (e: PointerEvent) => { tagDown = e.pointerType === 'touch' ? [e.pointerId, e.clientX, e.clientY] : null }
  const onTagUp = (e: PointerEvent) => {
    const d = tagDown; tagDown = null
    if (!d || d[0] !== e.pointerId) return
    const mx = e.clientX - d[1], my = e.clientY - d[2]
    if (Math.abs(my) > 44 && Math.abs(my) > Math.abs(mx)) swipe(my < 0 ? 1 : -1)
  }
  if (useWaterWords && hooks.onVoyage) { tags.addEventListener('wheel', onWheel, { passive: false }); tags.addEventListener('pointerdown', onTagDown); tags.addEventListener('pointerup', onTagUp) }
  const onUp = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return
    if (e.type === 'pointerup' && drag.far < 7) tap = { x: e.clientX, y: e.clientY, i: drag.i }
    else if (e.type === 'pointerup' && drag.touch && hooks.onVoyage && !drag.paged && Math.abs(e.clientY - drag.y) > 44 && Math.abs(e.clientY - drag.y) > Math.abs(e.clientX - drag.x)) {
      swipe(e.clientY < drag.y ? 1 : -1)
    } else if (e.type === 'pointerup' && drag.touch && st.sel === null && !pull && hooks.onSwipeDay) {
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
    // 水上字由 hit() 認（它看得到字真正的位置），透明熱區不搶
    const word = useWaterWords ? null : wordAt(c.x, c.y), solid = c.i !== null && things[c.i]!.shape !== 'star', star = word || solid ? null : starAt(c.x, c.y)
    if (word) word.click()
    else if (star) { if (star[0] === st.sel) hooks.onTurn(star[1]); else hooks.onPick(star[0], star[1]) }
    else if (c.i !== null) hooks.onPick(st.sel === c.i ? null : c.i)
    else {
      if (useWaterWords && st.sel !== null) { hooks.onPick(null); wake(); return }
      const g = kind === 'ridge' ? null : sea(c.x, c.y); if (g) ripple(g[0], g[1], 0.7); if (st.pulled !== null) hooks.onPull(null)
    }
    wake()
  }
  // 手指壓在東西上＝要拖它，不讓頁面跟著捲；壓在空白處照樣上下捲頁
  const onTouch = (e: TouchEvent) => { const t = e.touches[0]; if (e.touches.length === 1 && t && !(e.target as HTMLElement).closest('button,a,input,summary,[data-ds-text]')) { const i = st.sel === null ? hit(t.clientX, t.clientY) : null; if (i !== null && st.pullable[i]) { held = true; e.preventDefault() } } }
  const onLeave = () => { if (hovered !== null) { hovered = null; wake() } }
  const onLost = (e: Event) => { e.preventDefault(); fail('lost') }

  /** 島不會讓路：靠近看一座時，擋在鏡頭跟它中間的先不畫 */
  /** 靠近看時擋在字後面、先沉下去的東西 */
  let sunk = new Set<number>()
  /** 總覽時每個字相對自己形體的位置 */
  const wordSpot: Array<[number, number] | undefined> = []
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
      if (water && real < 200) {
        // 跟不上這台螢幕的更新率：先把海天畫粗一點（字不動），不夠才降整張
        beats.push(real)
        if (beats.length >= 90) {
          const s = [...beats].sort((a, b) => a - b), mean = s.reduce((a, b) => a + b, 0) / s.length
          beat = Math.min(beat, Math.max(4, s[9]!)); beats.length = 0
          if (mean > Math.max(beat * 1.22, 6.2) && mean > 7.6 && soft > 0.6) { soft *= 0.86; sizeBase() }
        }
      }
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
    // 站到日蝕前就整顆浮出海面，不被海平線切到
    if (flow && st.sel !== null && st.puts[st.sel]?.form === 22) sdNow[1] = Math.max(sdNow[1], mix(0.032, 0.072, atmo.aura) * 1.3 + 0.012)
    if (flow) sdNow[1] = sunY = mix(sunY, Math.min(sdNow[1], sunCap), first || still ? 1 : ease(2))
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
      else if (!still && !st.playing && st.sel === null && st.pulled === null && !['carve', 'part', 'spot', 'isle'].includes(things[i]!.shape)) g = Math.floor(t / 5 + i * 0.37) % Math.max(1, Math.min(3, p.n))
      if (!(drag && i === st.sel && drag.far >= 7)) it.spin = mix(it.spin, p.first + Math.min(g, Math.max(0, p.n - 1)), ease(3.5))
      const w = targetOf(i, p, t), k = kind === 'body' ? 1 : ease(pull?.i === i ? 14 : 3.2)
      it.w = [mix(it.w[0], w[0], k), mix(it.w[1], w[1], k), mix(it.w[2], w[2], k)]
      const dim = st.sel !== null ? (i === st.sel || mate ? 1 : 0.3) : st.chipAt ? (st.chipAt[i]! >= 0 ? 1.15 : 0.1) : 1
      const lit = st.pulled === i ? 1 : i === st.sel && p.form ? Math.max(0.95, p.lit) : p.lit
      it.lit = mix(it.lit, Math.max(i === st.sel && shape !== 'star' ? 0.75 : 0, lit) * dim, ease(5)); it.ember = mix(it.ember, st.pulled === i ? 0 : p.ember ?? 0, ease(4)); it.fog = mix(it.fog, st.pulled === i ? 0 : i === st.sel ? 0 : p.fog ?? 0, ease(3))
      const altNow = st.altitude ?? curAltitude
      const baseS = i === st.sel && altNow > 0 ? Math.max(p.s, 0.85) : nw && M > 9 && st.sel === null && altNow === 0 ? p.s * 0.8 : p.s
      it.s = mix(it.s, (kind === 'ridge' && st.sel !== null && i !== st.sel) || inWay(i) || (st.sel !== null && sunk.has(i)) ? 0.001 : baseS, ease(4)); it.tall = mix(it.tall, p.tall ?? 0, ease(3)); it.tilt = mix(it.tilt, st.pulled === i ? 0 : p.tilt ?? 0, ease(3))
      const flick = still ? 1 : 1 + 0.05 * Math.sin(t * 5 + i * 9) * Math.sin(t * 2.3 + i)
      const weak = p.form ? 1 : shape === 'stone' ? 0.35 : shape === 'tower' ? 0.5 : 1
      L.set([...it.w, it.s], i * 4)
      K.set([1, mix(0.56, 0.24, it.ember), mix(0.25, 0.11, it.ember), (it.lit + Math.exp(-(t - it.hot) * 1.6) * 0.5) * flick * weak * (1 - it.fog * 0.75) * (flow && p.form && !isEnvForm(p.form) ? (i === st.sel ? 0.3 : p.station ? 0.34 : 0.05) : 1)], i * 4) // 光粒自己會亮，底下的水只留一點暖光
      if (p.form) {
        const isHot = (p.focus || i === hovered || i === st.sel || st.mates.some(([m]) => m === i) || i === st.pulled) ? 1 : 0
        const hotVal = i === st.sel && p.stepPart ? 1 + p.stepPart : isHot
        const bobs = (p.form >= 1 && p.form <= 16) || p.form === 18 || (p.form >= 25 && p.form <= 29) || p.form === 31 || p.form === 32 || p.form === 34
        J.set([p.aux ?? 0, hotVal, p.yaw ?? 0, flow && !isEnvForm(p.form) ? 5 : 10 + p.form], i * 4)
        HH.set([it.tilt + (bobs && !still ? Math.sin(t * 0.9 + i * 2.1) * (0.025 + rough * 0.11) : 0), it.tall, it.fog, p.form === 17 ? it.s * 1.48 : p.form === 19 ? 0 : p.form === 33 ? it.s * 0.74 : it.s * 0.55], i * 4)
      } else {
        J.set([it.off + p.first, Math.min(p.n, MAX_CELLS - it.off - p.first), it.spin - p.first, SHAPE[shape]], i * 4)
        HH.set([it.tilt + ((shape === 'boat' || shape === 'bottle') && !still ? Math.sin(t * 0.9 + i * 2.1) * (0.03 + rough * 0.13) : 0), it.tall, it.fog, shape === 'boat' ? -it.s * 0.7 : shape === 'stone' ? it.tall * 0.6 : shape === 'tower' ? it.tall : 0], i * 4)
        if (shape === 'isle') HH[i * 4] = things[i]!.land === 'mesa' ? 0.25 : 1
      }
    })

    // 畫成光粒的小東西，水面著色器不必逐點算它：只留主要的幾站、正在看的與日蝕
    let lamps = M
    if (flow) {
      lamps = 0
      for (let i = 0; i < M; i++) {
        const p = st.puts[i]
        if (p?.form && !isEnvForm(p.form) && i !== st.sel && !(p.station && st.sel === null)) continue
        if (lamps !== i) for (const a of [L, K, J, HH]) a.copyWithin(lamps * 4, i * 4, i * 4 + 4)
        lamps++
      }
    }

    // ── 小光點輪流報名字 ──
    spot = null
    if (useWaterWords && !still && st.sel === null && !st.playing && hovered === null && st.puts.some((p) => p?.station)) {
      const quiet = items.flatMap((it, i) => { const p = st.puts[i]; return p && !p.station && it.scr && !(p.y < -0.25 && p.form !== 19) && !isEnvForm(p.form) ? [i] : [] })
      if (quiet.length > 0) { const u = t / 3.8, f = u % 1; spot = [quiet[Math.floor(u) % quiet.length]!, Math.min(1, f * 5, (1 - f) * 5)] }
    }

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
    } else if (s && useWaterWords && st.puts[on!]!.form === 22) {
      // 水流的盡頭：站回水邊，日蝕在正前方，底下整片水面留給那一句話
      const az = Math.atan2(sdUnit[0], -sdUnit[2]), el = Math.asin(sdUnit[1])
      ff = nw ? 0.40 : 0.30
      cp = [0, 1.5, 6.5]
      const up = Math.tan(el - (nw ? 0.17 : 0.105)) * 14
      ct = [cp[0] + Math.sin(az) * 14, cp[1] + up, cp[2] - Math.cos(az) * 14]
    } else if (s) {
      if (useWaterWords) {
        if (nw) {
          // 形體在上半、字在下半：寬或高的東西退遠一點才放得下
          const p = st.puts[on!]!, [ew, eh] = p.form ? extentOf(p) : [0.7, 1.3], asp = W / Math.max(1, H)
          const dist = Math.max(z * 1.24, (ew * s.s) / (0.86 * ff * asp), (eh * s.s) / (0.62 * ff))
          cp = [s.w[0] + 0.08, s.w[1] + 1.15, s.w[2] + dist]
          ct = [s.w[0], s.w[1] - dist * ff * 0.42, s.w[2]]
        } else {
          // 形體留在左半邊、右半邊空出水面放字；寬的東西退遠一點
          const p = st.puts[on!]!, hw = (p.form ? extentOf(p)[0] : 0.7) * s.s, asp = W / Math.max(1, H)
          const zz = Math.max(z, hw / (0.45 * ff * asp) / 1.04)
          const shiftR = Math.max(zz * 0.24 * clamp(asp / 1.5, 0.85, 1.18), hw * 1.3)
          cp = [s.w[0] + shiftR * 0.32, s.w[1] + 0.88, s.w[2] + zz * 1.04]
          ct = [s.w[0] + shiftR, s.w[1] + 0.06, s.w[2]]
        }
      } else {
        cp = [s.w[0] + (nw ? 0.1 : 0.2), s.w[1] + (kind === 'ridge' ? 0.5 : 0.8), s.w[2] + z * (nw ? 1.12 : 1)]
        ct = nw ? [s.w[0] - 0.06, s.w[1] + z * 0.012, s.w[2]] : [s.w[0] + z * (st.puts[on!]!.aside ?? 0.115), s.w[1] + 0.1, s.w[2]]
      }
    } else if (kind === 'ridge') {
      // 站在那一天旁邊看：拖時間就是沿著山走
      const at = dx - (nw ? 1.7 : 4.3)
      cp = [at + Math.sin(yaw) * 13, 6.8 + tilt * 0.4, nw ? 13.5 : 12.2]; ct = [at + (nw ? 0 : 0.3), nw ? 4.7 : 3.75 - 0.9 * clamp((780 - H) / 180, 0, 1), -8]
    } else {
      // 同一片海，愈看愈遠：alt 0=日、1=週、2=月、3=季、4=年 鏡頭逐級升高拉遠；日報倒影貼近水線清楚對照上下形體
      const alt = clamp(st.altitude ?? curAltitude, 0, 4)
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
    if (flow && st.sel === null) {
      const top = Math.atan2(ct[1] - cp[1], Math.hypot(ct[0] - cp[0], ct[2] - cp[2])) + Math.atan(ff * (1 - 2 * 62 / H))
      { const r = mix(0.032, 0.072, atmo.aura); sunCap = Math.max(r * 1.04, Math.tan(top) - r * 1.35) }
    }
    if (flow && on !== null && st.puts[on]!.form === 22) sunCap = 1
    if (useWaterWords && !still) {
      if (st.sel !== hopSel) { hopSel = st.sel; hopT = t; hopH = Math.min(1.5, Math.hypot(cp[0] - cam[0], cp[2] - cam[2]) * 0.13) }
      const q = (t - hopT) / 1.1
      if (q < 1) cp = [cp[0], cp[1] + hopH * Math.sin(q * Math.PI), cp[2]]
    }
    if (useWaterWords && !still && !first) {
      const w = 4.1, ex = Math.exp(-w * dt)
      const glide = (x: number, to: number, n: number) => { const d = x - to, v = vel[n]!, m = (v + w * d) * dt; vel[n] = (v - w * m) * ex; return to + (d + m) * ex }
      cam = cam.map((v, i) => glide(v, cp[i]!, i)) as V3; tar = tar.map((v, i) => glide(v, ct[i]!, i + 3)) as V3; fov = glide(fov, ff, 6)
    } else {
      const k = ease(2.6)
      cam = cam.map((v, i) => mix(v, cp[i]!, k)) as V3; tar = tar.map((v, i) => mix(v, ct[i]!, k)) as V3; fov = mix(fov, ff, k)
    }
    if (kind === 'sea' && st.sel === null && atmo.on > 0.5) lastSeaPose = { cam: [...cam], tar: [...tar], fov, alt: st.altitude ?? curAltitude, at: performance.now() }
    const Z = unit(sub(cam, tar)), X = unit(cross([0, 1, 0], Z)), Y = cross(Z, X)
    ax = { X, Y, Z }

    // ── 視圖投影矩陣（供星線與水上發光字共用）──
    const asp = W / Math.max(1, H), fp = 1 / fov, zn = 0.1, zf = 400, pA = (zf + zn) / (zn - zf), pB = (2 * zf * zn) / (zn - zf)
    const vp = new Float32Array(16), eye: V3 = [-dot(X, cam), -dot(Y, cam), -dot(Z, cam)]
    for (let c = 0; c < 4; c++) { const x = c < 3 ? X[c]! : eye[0], y = c < 3 ? Y[c]! : eye[1], z = c < 3 ? Z[c]! : eye[2]; vp[c * 4] = (x * fp) / asp; vp[c * 4 + 1] = y * fp; vp[c * 4 + 2] = z * pA + (c === 3 ? pB : 0); vp[c * 4 + 3] = -z }

    // ── 水上字：先規劃每個字的世界座標與螢幕矩形，再把倒影畫進 fA、水下字畫進 fB ──
    const waterPlan = water ? planWaterWords(nw, t, X, Z) : null
    if (water && waterPlan) {
      gl.clearColor(0, 0, 0, 0)
      gl.bindFramebuffer(gl.FRAMEBUFFER, water.fA.f)
      gl.viewport(0, 0, water.bw, water.bh)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (waterPlan.ovUpRefCount > 0) water.drawBatch(waterPlan.ovUpRefData, waterPlan.ovUpRefCount, vp, X, 1, 1, false)
      if (waterPlan.focusRefData) water.drawBatch(waterPlan.focusRefData, 1, vp, X, 1, 1, true)
      if (flow) drawFlow(flow, vp, t, water.bh / 2 / fov, true)
      gl.activeTexture(gl.TEXTURE4)
      gl.bindTexture(gl.TEXTURE_2D, water.fA.t)
      gl.generateMipmap(gl.TEXTURE_2D)

      gl.bindFramebuffer(gl.FRAMEBUFFER, water.fB.f)
      gl.viewport(0, 0, water.bw, water.bh)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (waterPlan.ovDnCount > 0) water.drawBatch(waterPlan.ovDnData, waterPlan.ovDnCount, vp, X, 0, 1, false)
      gl.activeTexture(gl.TEXTURE5)
      gl.bindTexture(gl.TEXTURE_2D, water.fB.t)
      gl.generateMipmap(gl.TEXTURE_2D)

      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, cv.width, cv.height)
    }

    // ── 畫 ──
    gl.disable(gl.BLEND); gl.useProgram(main); gl.bindVertexArray(vao)
    const G = new Float32Array(MAX_RIPPLES * 4)
    rip = rip.filter((r) => t - r.t < 5); rip.forEach((r, i) => G.set([r.x, r.z, t - r.t, r.a], i * 4))
    if (base) { gl.bindFramebuffer(gl.FRAMEBUFFER, base.f); gl.viewport(0, 0, base.w, base.h) }
    gl.uniform2f(U('R'), base?.w ?? cv.width, base?.h ?? cv.height); gl.uniform1f(U('T'), t); gl.uniform1f(U('F'), fov)
    gl.uniform3fv(U('C'), cam); gl.uniform3fv(U('X'), X); gl.uniform3fv(U('Y'), Y); gl.uniform3fv(U('Z'), Z)
    gl.uniform3fv(U('SD'), sdUnit)
    gl.uniform4f(U('ATMO'), atmo.time, atmo.fog, atmo.aura, atmo.flip)
    gl.uniform3f(U('ATMO2'), atmo.on, atmo.flow, atmo.clarity)
    gl.uniform1f(U('W'), atmo.on > 0.5 ? mix(3.6, 0.18, clamp(rough, 0, 1)) : mix(2, 0.5, clamp(rough, 0, 1))); gl.uniform1f(U('SH'), kind === 'sky' || kind === 'body' || kind === 'map' || atmo.flip > 0.5 ? 99 : 2.15); gl.uniform1f(U('DX'), dx)
    const ZP = new Float32Array(32), ZQ = new Float32Array(32)
    const zones = st.sel !== null && st.puts[st.sel]?.form === 22 ? [] : (st.zones ?? []).slice(0, 8) // 站到日蝕前，各站的水面光圈退場
    zones.forEach((zn, i) => { ZP.set([zn.x, zn.z, zn.r, zn.q], i * 4); ZQ.set([zn.lit, zn.has, 0, 0], i * 4) })
    gl.uniform1i(U('M'), lamps); gl.uniform4fv(U('L'), L); gl.uniform4fv(U('K'), K); gl.uniform4fv(U('J'), J); gl.uniform4fv(U('H'), HH); gl.uniform4fv(U('G'), G)
    gl.uniform4fv(U('ZP'), ZP); gl.uniform4fv(U('ZQ'), ZQ); gl.uniform1i(U('ZN'), zones.length)
    gl.uniform1i(U('Q'), 0); gl.uniform1i(U('D'), 1); gl.uniform1i(U('E'), 2); gl.uniform1i(U('B'), 3)
    if (water) {
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, water.fA.t)
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, water.fB.t)
      gl.uniform1i(U('WA'), 4); gl.uniform1i(U('WB'), 5); gl.uniform1f(U('WW'), 1)
    } else {
      gl.uniform1f(U('WW'), 0)
    }
    if (kind === 'map') {
      const l = st.sel === null ? [] : (st.sky?.notes ?? []).slice(0, 24), a = new Float32Array(96)
      l.forEach((n, i) => a.set([n.x, n.y, n.z, (n.id === st.at ? 1.25 : 0.55) * (n.cold ? -1 : 1)], i * 4)); gl.uniform4fv(U('PL'), a); gl.uniform1i(U('PN'), l.length)
    }
    gl.uniform4f(U('GV'), GI.x, GI.z, GI.s, -GI.r)
    // 光束從正在看的那座塔出來；沒有在看就從最亮的那座
    const lamp = things.flatMap((x, i) => (x.shape === 'tower' && st.puts[i] ? [i] : [])), tw = flow || st.beam === null || lamp.length === 0 ? -1 : st.sel !== null && lamp.includes(st.sel) ? st.sel : lamp.reduce((a, b) => (st.puts[b]!.lit > st.puts[a]!.lit ? b : a)), tower = tw >= 0 && st.puts[tw] ? items[tw]! : null
    if (tower) {
      beamA += dt * (0.1 + (st.beam ?? 0) * 0.32) * (still ? 0 : 1)
      const tp = st.puts[tw]
      const boY = tp?.form === 17 ? tower.w[1] + tower.s * 1.48 : tower.w[1] + tower.tall + 0.22
      gl.uniform3f(U('BO'), tower.w[0], boY, tower.w[2]); gl.uniform3f(U('BD'), Math.cos(beamA), -0.015, Math.sin(beamA))
    }
    gl.uniform1f(U('BP'), tower ? 0.35 + tower.lit * 0.6 : 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (base) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, base.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null)
      gl.blitFramebuffer(0, 0, base.w, base.h, 0, 0, cv.width, cv.height, gl.COLOR_BUFFER_BIT, gl.LINEAR)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height)
    }
    if (st.sky && stars && lines && !flow) drawSky(st.sky, t, X, Y, Z)
    if (flow) drawFlow(flow, vp, t, cv.height / 2 / fov, false)
    if (water && waterPlan) {
      if (waterPlan.ovUpCount > 0) water.drawBatch(waterPlan.ovUpData, waterPlan.ovUpCount, vp, X, 0, 0, false)
      if (waterPlan.focusData && st.sel !== null) {
        gather = still ? 1 : Math.min(1, gather + dt / 1.15)
        waterPlan.focusData[7] = clamp((gather - 0.62) / 0.34, 0, 1)
        if (flow && !still) { const from = spotAt(st.sel); if (from) flow.drawGather(from, waterPlan.focusData, X, gather, vp, t, cv.height / 2 / fov) }
        water.drawBatch(waterPlan.focusData, 1, vp, X, 0, 0, true)
      }
    }
    labels(nw)
    first = false
    // 這一格裡面可能已經排過下一格（降畫質時）：不要排兩次，不然會越畫越多
    if (!raf && (!still || --dirty > 0)) raf = requestAnimationFrame(frame)
  }

  /** 第 i 件事的光漩 */
  function spotAt(i: number): FlowSpot | null {
    const p = st.puts[i], it = items[i]!
    if (!p?.form || isEnvForm(p.form) || it.s < 0.02 || (p.y < -0.25 && p.form !== 19)) return null
    const f = flowOf(p), sel = i === st.sel, main = p.station === true
    const mood: WordMood = p.wordMood ?? ((p.ember ?? 0) > 0.4 ? 'stuck' : 'normal')
    const hot = i === hovered || document.activeElement === it.el ? 1.3 : i === spot?.[0] ? 1 + 0.5 * spot[1] : 1
    return {
      x: it.w[0], y: Math.max(0, it.w[1] - 0.06), z: it.w[2], s: it.s, mode: f.mode, a: f.a, mask: f.mask, mood,
      lit: clamp(it.lit * hot * (sel ? 1 : main ? 0.95 : 0.9), 0, 1.3) * (1 - 0.7 * it.fog),
      count: Math.round((sel ? 4600 : main ? 2200 : 520) * (narrow() ? 0.7 : 1)), seed: i + 1, under: false,
    }
  }
  /** 時間的水流：依先後穿過每一站，從腳邊流向日蝕 */
  function drawFlow(f: TimeFlow, vp: Float32Array, t: number, px: number, mir: boolean) {
    const atSun = st.sel !== null && st.puts[st.sel]?.form === 22
    const spots = atSun ? [] : items.flatMap((_, i) => { const s = spotAt(i); return s ? [s] : [] })
    const bars = avoid.filter((r) => r.top > H * 0.52).map((r) => r.top)
    f.low = bars.length ? 1 - 2 * Math.min(...bars) / H : -1.2
    const mirror = st.puts.flatMap((p, i) => (p?.form === 19 ? [i] : []))
    const way = st.puts.flatMap((p, i) => (p && (p.station === true || p.flow !== undefined) && p.form !== 19 ? [{ i, p }] : [])).sort((a, b) => (a.p.flow ?? a.i) - (b.p.flow ?? b.i))
    if (atSun && way.length > 0) {
      // 走過的每一件都在這條水流裡：還是那幾站的明暗，只是從腳邊一路流到日蝕底下
      // 從右下角進來，繞過那一句話的旁邊，在海平線收進日蝕（[離多遠, 偏右幾弧度]）
      const az = Math.atan2(sdUnit[0], -sdUnit[2])
      const all = ([[4, 0.62], [5.5, 0.52], [7.5, 0.43], [10, 0.36], [14, 0.33], [20, 0.30], [28, 0.235], [38, 0.13], [52, 0.045], [80, 0]] as const).map(([d, off], j, a) => {
        const w = way[Math.min(way.length - 1, Math.floor((j / a.length) * way.length))]!.p, th = az + off
        return [cam[0] + Math.sin(th) * d, cam[2] - Math.cos(th) * d, clamp(w.wordMood === 'stuck' ? 0.1 : w.lit * 0.8, 0, 1)] as [number, number, number]
      })
      f.drawStream(all, all.length, 0.42, 0.8, 0.6, Math.round(30000 * (narrow() ? 0.65 : 1)), cam, vp, t, px, mir)
    } else if (way.length > 0) {
      const pts = way.map(({ i, p }) => [items[i]!.w[0], items[i]!.w[2], clamp(p.wordMood === 'stuck' ? 0.1 : p.lit * 0.8, 0, 1)] as [number, number, number])
      const first = pts[0]!, last = pts[pts.length - 1]!, k = sdUnit[0] / -sdUnit[2]
      const nearZ = Math.max(first[1] + 2.5, cam[2] - 3)
      const all = [[first[0] - 3.4, nearZ, first[2]], ...pts, [last[0] * 0.5 + (cam[0] + k * (cam[2] + 22)) * 0.5, Math.min(last[1] - 7, -20), last[2]], [cam[0] + k * (cam[2] + 60), -60, last[2]]] as Array<[number, number, number]>
      const reached = way.filter(({ p }) => (p.fog ?? 0) < 0.6 && p.y > -0.05).length
      f.drawStream(all, reached >= way.length ? all.length : reached, 0.42 + 0.26 * (st.altitude ?? curAltitude), 1 + 0.32 * (st.altitude ?? curAltitude), st.sel === null ? 1 : 0.6, Math.round((st.sel === null ? 46000 : 20000) * (narrow() ? 0.65 : 1)), cam, vp, t, px, mir)
    } else f.drawStream([], 0, 0, 1, 0, 0, cam, vp, t, px, mir)
    // 倒影那一面：水上是今天、水下是當年
    const twins = mirror.flatMap((i) => { const s = spots.find((x) => x.seed === i + 1); return s ? [{ ...s, y: 0, under: true, count: s.count, lit: s.lit * 0.9 }] : [] })
    f.drawSpots(mir ? spots : [...spots, ...twins], vp, t, px, mir)
    const sun = st.puts.findIndex((p) => p?.rays)
    if (sun >= 0) {
      const p = st.puts[sun]!, c: V3 = [cam[0] + sdUnit[0] * 32, cam[1] + sdUnit[1] * 32, cam[2] + sdUnit[2] * 32], near = sun === st.sel
      const X = unit(cross([0, 1, 0], sub(cam, c))), Y = cross(unit(sub(cam, c)), X)
      f.drawRays(c, 32 * Math.tan(mix(0.032, 0.072, atmo.aura)), p.rays!, X, Y, cam[1], Math.round((near ? 42000 : 9000) * (narrow() ? 0.7 : 1) * (sun === hovered ? 1.3 : 1)), vp, t, px, mir)
    }
  }
  /** 每處光漩在螢幕上真正佔到的框（用目標大小算，縮小沉下去的也算得到原本的位置） */
  function shapeRect(i: number): [number, number, number, number] | null {
    const p = st.puts[i], it = items[i]!
    if (!p?.form || isEnvForm(p.form) || (p.y < -0.25 && p.form !== 19)) return null
    const s = Math.max(p.s, i === st.sel ? it.s : 0), [hw, up] = extentOf(p)
    const mid = project([it.w[0], it.w[1] + s * up * 0.5, it.w[2]])
    if (!mid) return null
    const k = pxAt(mid[2]) * s, down = p.form === 19 ? up * 1.05 : 0.06
    const top = mid[1] - k * up * 0.5, bot = mid[1] + k * (up * 0.5 + down)
    return [mid[0] - k * hw, top, k * hw * 2, bot - top]
  }

  /** 計算所有立在水上的字的世界座標、倒影強度與精確投影螢幕矩形（保證不疊形體、不疊他字、不出界、不糊字） */
  function planWaterWords(nw: boolean, t: number, X: V3, Z: V3) {
    if (!water) return null
    type B = [number, number, number, number]
    const hits = (a: B, b: B) => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1]

    // 更新總覽圖集（只含實際有 put 的物件）
    const atlasEntries = things.map((th, i) => {
      const p = st.puts[i]
      return { title: p?.wordTitle ?? th.name, sub: nw ? '' : p?.sub ?? '' } // 手機只立標題，日期與分數靠近再看
    })
    water.syncAtlas(atlasEntries)

    // 先更新每個 3D 物件的投影位置
    items.forEach((it, i) => {
      const p = st.puts[i]
      it.scr = p ? project(aimOf(i)) : null
      if (it.scr) it.scr[2] = p?.form === 22 ? Math.max(48, Math.min(W, H) * 0.08) : (it.s / it.scr[2] / fov) * H / 2
    })

    const barCandidates = avoid.filter((r) => r.top > H * 0.52).map((r) => r.top)
    const barTop = Math.min(H - (nw ? 118 : 88), ...(barCandidates.length ? barCandidates : [H - (nw ? 124 : 94)]))
    const topAvoid = avoid.filter((r) => r.top < H * 0.36)
    const textAvoid: B[] = avoid.map((r) => [r.left - 8, r.top - 6, r.width + 16, r.height + 12])
    const hzPt = project([cam[0] - Z[0] * 250, 0, cam[2] - Z[2] * 250])
    const horizonY = hzPt ? hzPt[1] : H * 0.25

    const projectWordBox = (wx: number, wy: number, wz: number, worldW: number, worldH: number, lF: number, rF: number, tF: number, bF: number): { rect: WaterWordRect['rect']; quadPxH: number } | null => {
      const pts: Array<[number, number]> = []
      const us = [lF, rF], vs = [1 - tF, 1 - bF]
      for (const u of us) {
        for (const v of vs) {
          const lx = (u - 0.5) * worldW
          const ly = (v - 0.04) * worldH
          const pr = project([wx + X[0] * lx, wy + ly, wz + X[2] * lx])
          if (!pr) return null
          pts.push([pr[0], pr[1]])
        }
      }
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
      const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys)
      const pBot = project([wx, wy - 0.04 * worldH, wz])
      const pTop = project([wx, wy + 0.96 * worldH, wz])
      const quadPxH = pBot && pTop ? Math.abs(pBot[1] - pTop[1]) : (bottom - top) / Math.max(0.1, bF - tF)
      return { rect: { left, top, right, bottom, width: right - left, height: bottom - top }, quadPxH }
    }

    const unprojectToWater = (sx: number, sy: number, quadW: number, quadH: number, yLift: number, waveAmp: number, fallbackZ: number) => {
      const safeAy = Math.max(sy, horizonY + 18)
      const g = sea(sx, safeAy)
      let wx: number, wz: number, wy = yLift
      if (g) {
        wx = g[0]; wz = g[1]
      } else {
        const depth = Math.max(2.5, cam[2] - fallbackZ)
        const u = (sx * 2 - W) / H * fov, v = (H - safeAy * 2) / H * fov
        wx = cam[0] + (X[0] * u + ax.Y[0] * v - Z[0]) * depth
        wy = Math.max(0.06, cam[1] + (X[1] * u + ax.Y[1] * v - Z[1]) * depth)
        wz = cam[2] + (X[2] * u + ax.Y[2] * v - Z[2]) * depth
      }
      const depth = Math.max(1.2, -dot(sub([wx, wy, wz], cam), Z))
      const pitchCos = Math.max(0.55, ax.Y[1])
      const worldH = ((quadH / (H * 0.5)) * depth * fov) / pitchCos
      const worldW = (quadW / (H * 0.5)) * depth * fov
      const bob = still ? 0 : Math.sin(t * 0.8 + wx * 0.9 + wz * 0.5) * waveAmp * clamp(depth / 7, 0.4, 1.4)
      const tiltA = still ? 0 : Math.sin(t * 0.65 + wx * 1.1) * 0.014
      return { wx, wy: wy + bob, wz, worldW, worldH, depth, tiltA }
    }

    const rects: WaterWordRect[] = []

    // ── 模式 B：靠近單一物件（sel !== null）→ 標題＋小字＋一句話直接立在物件旁水上（高解析獨立貼圖）──
    if (st.sel !== null && st.focusCard && st.puts[st.sel]) {
      const i = st.sel
      const p = st.puts[i]!
      const fc = st.focusCard
      const mood: WordMood = p.wordMood ?? (p.late || (p.ember ?? 0) > 0.4 ? 'stuck' : 'normal')
      const mv = moodVisual(mood, p.wordDepth ?? (p.ember ?? 0), true)
      if (water.syncFocus(fc.title, fc.state, fc.now, nw || fc.solo === true, nw && fc.solo === true)) { gather = 0; flow?.sample(water.focusSource) }
      const fm = water.focusMetrics

      const objScr = items[i]?.scr
      const minFontTarget = nw ? 15.2 : 17.6
      let quadW: number, quadH: number, ax: number, ay: number
      if (fc.solo) {
        quadW = nw ? W - 20 : clamp(W * 0.46, 560, 820)
        quadH = quadW / FOCUS_WORD_ASPECT
        ax = W * 0.5
        const line = project([cam[0] + sdUnit[0] * 200, 0, cam[2] + sdUnit[2] * 200])?.[1] ?? H * 0.5
        ay = Math.min(barTop - 14, line + (nw ? 56 : Math.max(48, (barTop - 14 - line - quadH * (fm.bottomFrac - fm.topFrac)) * 0.72)) + quadH * (fm.bottomFrac - fm.topFrac) + quadH * (1 - fm.bottomFrac))
      } else if (nw) {
        quadW = clamp(W - 24, 290, 370)
        quadH = quadW / FOCUS_WORD_ASPECT
        if (quadH * fm.minFontFrac < minFontTarget) {
          quadH = Math.min(barTop - 160, minFontTarget / fm.minFontFrac)
          quadW = Math.min(W - 24, quadH * FOCUS_WORD_ASPECT)
        }
        ax = W * 0.5
        const own = shapeRect(i)
        const objBottom = own ? own[1] + own[3] : objScr ? objScr[1] + objScr[2] * 0.92 : H * 0.38
        const topLim = Math.max(76, objBottom + 32) + quadH * (1 - fm.topFrac)
        ay = clamp(topLim, 78 + quadH, barTop - 16)
      } else {
        const rightAvoidTop = topAvoid.filter((r) => r.right > W * 0.44).map((r) => r.bottom)
        const topSafe = Math.max(76, ...(rightAvoidTop.length ? rightAvoidTop.map((y) => y + 12) : [76]))
        const own = shapeRect(i)
        const objRight = own ? own[0] + own[2] : W * 0.42
        const leftStart = clamp(objRight + 26, W * 0.44, W * 0.6)
        const availW = Math.max(340, W - leftStart - 22)
        quadW = clamp(availW * 0.94, 380, Math.min(580, availW))
        quadH = quadW / FOCUS_WORD_ASPECT
        if (quadH * fm.minFontFrac < minFontTarget) {
          quadH = Math.min(barTop - topSafe - 24, minFontTarget / fm.minFontFrac)
          quadW = Math.min(availW, quadH * FOCUS_WORD_ASPECT)
        }
        const leftX = clamp(leftStart, 18, W - quadW - 18)
        ax = leftX + quadW * 0.5
        const waterLine = p.form === 22 ? null : project([items[i]!.w[0], 0, items[i]!.w[2]])
        const idealAy = waterLine ? Math.max(waterLine[1] + 24, topSafe + quadH + 14) : (topSafe + barTop) * 0.54 + quadH * 0.42
        ay = clamp(idealAy, topSafe + quadH + 8, barTop - 18)
      }

      const placed = unprojectToWater(ax, ay, quadW, quadH, Math.max(0.05, mv.yLift), 0.022, items[i]!.w[2])
      const fgData = new Float32Array([
        placed.wx, placed.wy, placed.wz, placed.worldW,
        mv.rgb[0] * 1.08, mv.rgb[1] * 1.08, mv.rgb[2] * 1.08, 1.0,
        0, placed.tiltA, placed.worldH, 0,
      ])
      // 靠近時把該字的倒影壓暗（0.24），避免倒影搶戲或與字疊糊
      const refData = new Float32Array([
        placed.wx, placed.wy, placed.wz, placed.worldW,
        mv.rgb[0] * 0.92, mv.rgb[1] * 0.92, mv.rgb[2] * 0.92, 0.24,
        0, placed.tiltA, placed.worldH, 0,
      ])
      const pb = projectWordBox(placed.wx, placed.wy, placed.wz, placed.worldW, placed.worldH, fm.leftFrac, fm.rightFrac, fm.topFrac, fm.bottomFrac)
      if (pb) {
        rects.push({
          id: things[i]!.id,
          kind: 'focus',
          title: fc.title,
          state: fc.state,
          now: fc.now,
          rect: pb.rect,
          minFontPx: pb.quadPxH * fm.minFontFrac,
          alpha: 1,
          mood,
          underwater: false,
        })
      }
      // 字後面的其他形體沉下去，字才讀得清楚
      const fr = pb?.rect
      sunk = new Set(fr ? items.flatMap((_, j) => {
        const b = j === i || st.mates.some(([m]) => m === j) ? null : shapeRect(j)
        return b && hits([fr.left - 14, fr.top - 10, fr.width + 28, fr.height + 20], b) ? [j] : []
      }) : [])
      lastWaterRects = rects
      return {
        ovUpData: new Float32Array(0), ovUpRefData: new Float32Array(0), ovUpCount: 0, ovUpRefCount: 0,
        ovDnData: new Float32Array(0), ovDnCount: 0,
        focusData: fgData, focusRefData: refData,
      }
    }

    // ── 模式 A：整片海總覽（sel === null）→ 每站短標題立在形體旁水上，次要物滑過或聚焦才出字 ──
    const upList: number[] = []
    const upRefList: number[] = []
    const dnList: number[] = []
    const usedBoxes: B[] = []

    const shapeBoxes = items.flatMap((_, i) => { const b = shapeRect(i); return b ? [{ i, b, main: st.puts[i]!.station === true }] : [] })

    // 決定哪些物件在總覽出字：主要站點 + 當前滑過／鍵盤聚焦（同時清楚可讀不超過該期站數，滑過次要物暫時出字）
    const order = items.map((it, i) => ({ it, i, p: st.puts[i] })).filter(({ p, it, i }) => {
      if (!p || !it.scr || (p.y < -0.25 && p.form !== 19)) return false
      return p.station === true || i === spot?.[0] || i === hovered || i === st.pulled || document.activeElement === it.el
    }).sort((a, b) => {
      const pri = (x: typeof a) => (x.i === hovered || document.activeElement === x.it.el ? 3 : x.p?.focus ? 2 : x.p?.station ? 1 : 0)
      const dp = pri(b) - pri(a)
      return dp !== 0 ? dp : b.it.w[2] - a.it.w[2]
    })

    for (const { it, i, p } of order) {
      if (!p || !it.scr) continue
      const m = water.metrics[i]!
      const isHot = i === hovered || document.activeElement === it.el || p.focus === true
      const mood: WordMood = p.wordMood ?? (p.late || (p.ember ?? 0) > 0.4 ? 'stuck' : 'normal')
      const mv = moodVisual(mood, p.wordDepth ?? (p.ember ?? 0), isHot)

      // 依遠近微調字高，同時嚴格守住最小投影字高（桌機 >= 16px、手機 >= 14px）
      const depthNorm = clamp((it.scr[1] - horizonY) / Math.max(120, barTop - horizonY), 0, 1)
      const persp = mix(0.95, 1.08, depthNorm)
      const minFontPxGoal = nw ? 17 : 16.8
      const baseQuadH = Math.ceil(minFontPxGoal / Math.max(0.14, m.minFontFrac))
      const quadH = clamp(baseQuadH * persp, baseQuadH, nw ? 92 : 112)
      const quadW = quadH * WATER_WORD_ASPECT
      const visW = quadW * m.usedWFrac
      const visH = quadH * m.usedHFrac

      const own = shapeBoxes.find((x) => x.i === i)?.b ?? [it.scr[0] - 24, it.scr[1] - 24, 48, 48] as B
      const cx = own[0] + own[2] / 2, ownBot = own[1] + own[3]
      const botOff = quadH * (1 - m.bottomFrac)
      const minTop = Math.max(56, horizonY + 18 - quadH + quadH * m.topFrac)
      const pad = 5, was = wordSpot[i]
      const overlap = (x: B, y: B) => Math.max(0, Math.min(x[0] + x[2], y[0] + y[2]) - Math.max(x[0], y[0])) * Math.max(0, Math.min(x[1] + x[3], y[1] + y[3]) - Math.max(x[1], y[1]))
      const gapOf = (x: B, y: B) => Math.hypot(Math.max(0, y[0] - x[0] - x[2], x[0] - y[0] - y[2]), Math.max(0, y[1] - x[1] - x[3], x[1] - y[1] - y[3]))
      const cost = (dx: number, dy: number): { c: number; box: B } | null => {
        const l = clamp(cx + dx - visW / 2, 8, W - visW - 8), top = Math.max(ownBot + dy, minTop)
        if (top + visH > barTop - 16) return null
        const box: B = [l - pad, top - pad, visW + pad * 2, visH + pad * 2]
        if (textAvoid.some((b) => hits(box, b)) || usedBoxes.some((b) => hits(box, b))) return null
        let c = Math.abs(l + visW / 2 - cx) * 0.9 + Math.abs(top - ownBot - 6) * (top < ownBot ? 0.7 : 1)
        c += Math.max(0, top + visH - (barTop - (nw ? 100 : 48))) * 2 // 太靠底列會暗掉，能往上就往上
        // 不壓到任何形體，也不能比自己的形體更靠近別站（不然會像在說別人）
        const mine = gapOf(box, own)
        for (const o of shapeBoxes) {
          const k = overlap(box, o.b)
          if (k > 0) c += o.main ? 260 + k * 0.5 : 80 + k * 0.1
          if (o.main && o.i !== i && gapOf(box, o.b) < mine + 8) c += 240
        }
        return { c, box }
      }
      let best: { c: number; box: B; dx: number; dy: number } | null = null
      const upTo = -own[3] - visH - 8
      for (const dx of WORD_DX) for (const dy of [6, 16, 30, 48, 70, 96, 124, upTo, upTo - 18, upTo - 40, -own[3] * 0.5 - visH / 2, -visH, -visH * 0.5]) {
        const X = dx === 0 ? 0 : Math.sign(dx) * (Math.abs(dx) >= 1 ? own[2] / 2 + visW / 2 + 10 + (Math.abs(dx) - 1) * 40 : Math.abs(dx) * visW)
        const got = cost(X, dy)
        if (got && (!best || got.c < best.c)) best = { ...got, dx: X, dy }
      }
      // 上一格的位置還可以就不動，浪晃時字才不會跳來跳去
      if (was && best) { const again = cost(was[0], was[1]); if (again && again.c < best.c + 60) best = { ...again, dx: was[0], dy: was[1] } }
      if (best) wordSpot[i] = [best.dx, best.dy]
      const chosenVisBox: B | null = best?.box ?? null
      const chosen: [number, number] | null = best ? [best.box[0] + best.box[2] / 2, best.box[1] + pad + visH + botOff] : null
      if (!chosen || !chosenVisBox) continue

      const [ax, ay] = chosen
      // 近處的字接近底列時淡出
      const nearBarFade = clamp((barTop - (ay - botOff)) / 36, 0, 1)
      const alpha = (isHot ? 1.0 : mix(0.86, 1.0, clamp(it.lit, 0, 1))) * nearBarFade * (i === spot?.[0] ? spot[1] * 0.8 : 1)
      if (alpha < 0.08) continue

      const placed = unprojectToWater(ax, ay, quadW, quadH, mv.yLift, mood === 'stuck' ? 0.030 : 0.022, it.w[2])
      const pb = projectWordBox(placed.wx, placed.wy, placed.wz, placed.worldW, placed.worldH, 0.5 - m.usedWFrac * 0.5, 0.5 + m.usedWFrac * 0.5, m.topFrac, m.bottomFrac)
      if (!pb) continue
      // 投影後僅確認沒出界也沒壓到底列（碰撞以穩定未晃動框 chosenVisBox 鎖定，避免浪晃造成閃爍）
      if (pb.rect.left < 1 || pb.rect.right > W - 1 || pb.rect.top < 48 || pb.rect.bottom > barTop - 1) continue

      usedBoxes.push(chosenVisBox)
      const boost = isHot ? 1.18 : 1.0
      const inst = [
        placed.wx, placed.wy, placed.wz, placed.worldW,
        mv.rgb[0] * boost, mv.rgb[1] * boost, mv.rgb[2] * boost, alpha,
        i, placed.tiltA, placed.worldH, 0,
      ]
      if (mv.underwater) {
        dnList.push(...inst)
      } else {
        upList.push(...inst)
        upRefList.push(
          placed.wx, placed.wy, placed.wz, placed.worldW,
          mv.rgb[0] * boost, mv.rgb[1] * boost, mv.rgb[2] * boost, alpha * 0.56,
          i, placed.tiltA, placed.worldH, 0,
        )
      }
      rects.push({
        id: things[i]!.id,
        kind: 'overview',
        title: p.wordTitle ?? things[i]!.name,
        state: nw ? '' : p.sub,
        now: '',
        rect: pb.rect,
        minFontPx: pb.quadPxH * m.minFontFrac,
        alpha,
        mood,
        underwater: mv.underwater,
      })
    }

    lastWaterRects = rects
    return {
      ovUpData: new Float32Array(upList),
      ovUpRefData: new Float32Array(upRefList),
      ovUpCount: upList.length / 12,
      ovUpRefCount: upRefList.length / 12,
      ovDnData: new Float32Array(dnList),
      ovDnCount: dnList.length / 12,
      focusData: null,
      focusRefData: null,
    }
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
    // 時間軸水上字模式：字已由 WebGL 立在水上，DOM .ds-tag 只保留透明可操作按鈕與螢幕閱讀器標籤
    if (water) {
      items.forEach((it, i) => {
        const p = st.puts[i], e = it.el
        const alive = !!p && !!it.scr && !(p.y < -0.25 && p.form !== 19) && (st.sel === null || st.mates.some(([m]) => m === i))
        const labelText = p?.wordTitle ?? things[i]!.name
        if (it.b.textContent !== labelText) it.b.textContent = labelText
        if (it.sub.textContent !== (p?.sub ?? '')) it.sub.textContent = p?.sub ?? ''
        const aria = p?.sub ? `${labelText}，${p.sub}` : labelText
        if (e.getAttribute('aria-label') !== aria) e.setAttribute('aria-label', aria)
        if (!alive || !it.scr) {
          e.style.opacity = '0'
          e.style.pointerEvents = 'none'
          e.tabIndex = -1
          return
        }
        const sz = clamp(Math.round(it.scr[2] * 1.4), 44, nw ? 66 : 82)
        const x = clamp(it.scr[0] - sz * 0.5, 4, W - sz - 4)
        const y = clamp(it.scr[1] - sz * 0.5, 48, H - sz - 4)
        e.style.width = `${sz}px`
        e.style.height = `${sz}px`
        e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
        // 透明熱區不蓋住按鈕與標題，也不替畫面外的東西收點擊；鍵盤仍走得到
        const off = it.scr[0] < 0 || it.scr[0] > W || it.scr[1] < 48 || it.scr[1] > H || avoid.some((r) => x < r.right && x + sz > r.left && y < r.bottom && y + sz > r.top)
        e.style.opacity = '1'
        e.style.pointerEvents = off ? 'none' : ''
        e.tabIndex = 0
      })
      return
    }
    type B = [number, number, number, number]
    const used: B[] = [], hits = (a: B, b: B) => a[0] < b[0] + b[2] && a[0] + a[2] > b[0] && a[1] < b[1] + b[3] && a[1] + a[3] > b[1]
    let names = nw && things[0]?.shape !== 'carve' ? (kind === 'sky' && things[0]?.shape === 'lantern' ? 5 : 9) : 99
    const text: B[] = avoid.map((r) => [r.left - 6, r.top - 4, r.width + 12, r.height + 8])
    const order = items.map((it, i) => ({ it, i })).sort((a, b) => {
      const pa = st.puts[a.i], pb = st.puts[b.i]
      const pri = (idx: number, p: Put | null | undefined) => (p?.form === undefined ? 0 : idx === hovered || document.activeElement === items[idx]!.el ? 3 : idx === st.pulled ? 2 : p?.focus ? 1 : 0)
      const dp = pri(b.i, pb) - pri(a.i, pa)
      if (dp !== 0) return dp
      return names < 99 ? b.it.lit - a.it.lit : b.it.w[2] - a.it.w[2]
    })
    // 山壁上的刻痕：名字寫在它右邊的岩面（右邊是還沒到的日子，不會壓到舊刻痕），放不下才換左邊或上面
    const carved: Array<{ i: number; b: B }> = !['carve', 'isle'].includes(things[0]?.shape ?? '') ? [] : items.flatMap((it, i) => { const isle = things[i]!.shape === 'isle', c = st.puts[i] && project([it.w[0], it.w[1] - it.s * (isle ? 0.13 : 0.75), it.w[2]]); if (!c) return []; const r = (it.s / c[2] / fov) * H / 2 * (isle ? 0.42 : 1); return [{ i, b: [c[0] - r * 0.72, c[1] - r * 0.72, r * 1.44, r * 1.44] as B }] })
    if (kind === 'body') { bodyLabels(nw, text); return }
    for (const { it, i } of order) {
      // form 只有時間軸的東西才有：讓位、沉在水下不出名字這些只管它們，別頁照原本的排法
      const p = st.puts[i], e = it.el, own = p?.form !== undefined, pad = own ? 4 : 0, edge = own ? 6 : 4, maxY = own ? H - (nw ? 80 : 12) : Infinity
      it.scr = p ? project(aimOf(i)) : null
      if (it.scr) it.scr[2] = p?.form === 22 ? Math.max(48, Math.min(W, H) * 0.08) : (it.s / it.scr[2] / fov) * H / 2
      const quietOk = !p?.quiet || i === hovered || i === st.pulled || p.focus === true || document.activeElement === e || (st.sel !== null && st.mates.some(([m]) => m === i))
      const shown = p && (st.sel === null || st.mates.some(([m]) => m === i)) && quietOk
      const top = p ? project(p.form === 22 ? [it.w[0], it.w[1] - 2.6, it.w[2]] : [it.w[0], it.w[1] + (p.top ?? it.s * 1.5), it.w[2]]) : null
      const none = () => { e.style.opacity = '0'; e.style.pointerEvents = 'none'; e.tabIndex = p && (st.sel === null || st.mates.some(([m]) => m === i)) ? 0 : -1 }
      if (!p || !it.scr || !top || top[0] < -40 || top[0] > W + 40 || (own && p.y < -0.25 && p.form !== 19)) { none(); continue }
      if (it.sub.textContent !== p.sub) it.sub.textContent = p.sub
      e.classList.toggle('is-late', p.late === true)
      // 手機上島一多，名字寫在島的外側、只留一行
      const pack = nw && things.length > 4 && things[i]!.shape === 'isle' && st.sel === null; e.classList.toggle('is-pack', pack)
      const w = e.offsetWidth || 60, h = e.offsetHeight || 44, x = clamp(top[0] - w / 2, edge, W - w - edge)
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
      for (let g = 0; g < 7; g++) { const o = used.find((b) => hits([x - pad, y - pad, w + pad * 2, h + pad * 2], b)); if (!o) break; lift += y - (o[1] - h - pad); y = o[1] - h - pad }
      if (text.some((b) => hits([x - pad, y - pad, w + pad * 2, h + pad * 2], b)) || (own && y < 58)) { y = it.scr[1] + (own ? Math.max(22, it.scr[2] * 1.15) : it.scr[2] * 1.25); lift = 0 }
      const box: B = [x - pad, y - pad, w + pad * 2, h + pad * 2]
      if (lift > (nw ? 74 : 96) || y < (own ? 58 : 56) || y + h > maxY || (own && (x < 4 || x + w > W - 4)) || text.some((b) => hits(box, b)) || used.some((b) => hits(box, b))) { none(); continue }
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
    if (water && !idle && next.soon?.length) idle = later(warmUp)
    if (kind === 'body' && (next.sel !== old.sel || next.face !== old.face)) { GI.drag = 0; if (drag) drag.spin = 0 }
    if (next.sel !== null && next.sel !== old.sel) { const it = items[next.sel]; if (it) ripple(it.w[0], it.w[2]) }
    // 離開島回到群島時，島上剪影立刻轉回第 0 面（趟名封面）
    if (next.sel === null && old.sel !== null && things[old.sel]?.shape === 'isle') {
      const it = items[old.sel]
      if (it) it.spin = next.puts[old.sel]?.first ?? 0
    }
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
  function resetSetup(nextThings: readonly Thing[], nextAltitude = 0) {
    if (dead) return
    const prevAlt = curAltitude
    curAltitude = nextAltitude
    things = nextThings.slice(0, MAX_THINGS)
    // 複用現有 DOM button 節點，僅增刪差額，避免整批重建
    while (items.length > things.length) items.pop()!.el.remove()
    for (let i = 0; i < things.length; i++) {
      const th = things[i]!
      if (i < items.length) {
        const it = items[i]!
        it.b.textContent = th.name
        it.sub.textContent = ''
        it.w = [0, 0, 0]; it.seen = false; it.s = 0; it.lit = 0; it.ember = 0; it.fog = 0
        it.tilt = 0; it.tall = 0; it.spin = 0; it.first = 0; it.hot = -99; it.scr = null
        it.el.style.opacity = '0'
        it.el.style.pointerEvents = 'none'
      } else {
        items.push(makeItem(th, i, 0))
      }
    }
    water?.resizeCount(Math.max(1, things.length))
    wordSpot.length = 0
    sunk.clear()
    hovered = null
    spot = null
    gather = 1
    hopSel = null
    vel.fill(0)
    // 跨層級（如日→週→月）保留平滑高度過渡；同層級換期別直接定位
    if (prevAlt === nextAltitude) first = true
    lastWaterRects = []
    wake()
  }

  function destroy() {
    if (dead) return
    dead = true; cancelAnimationFrame(raf); clearInterval(timer)
    removeEventListener('resize', size); stage.removeEventListener('pointerdown', onDown); stage.removeEventListener('pointermove', onMove); stage.removeEventListener('pointerup', onUp); stage.removeEventListener('pointercancel', onUp); stage.removeEventListener('pointerleave', onLeave); stage.removeEventListener('click', onClick); stage.removeEventListener('touchstart', onTouch); stage.removeEventListener('wheel', onWheel); cv.removeEventListener('webglcontextlost', onLost)
    water?.destroy(); flow?.destroy()
    stage.style.cursor = ''; cv.remove(); tags.remove(); drop()
  }
  addEventListener('resize', size); stage.addEventListener('pointerdown', onDown); stage.addEventListener('pointermove', onMove); stage.addEventListener('pointerup', onUp); stage.addEventListener('pointercancel', onUp); stage.addEventListener('pointerleave', onLeave); stage.addEventListener('click', onClick); stage.addEventListener('touchstart', onTouch, { passive: false }); stage.addEventListener('wheel', onWheel, { passive: false }); cv.addEventListener('webglcontextlost', onLost)
  const fontsLoadedAtStart = document.fonts?.status === 'loaded'
  paint(); size(); measure()
  if (!fontsLoadedAtStart) {
    document.fonts?.ready.then(() => { if (!dead) { paint(); if (water) { water.syncAtlas(things.map((th, i) => ({ title: st.puts[i]?.wordTitle ?? th.name, sub: narrow() ? '' : st.puts[i]?.sub ?? '' })), true); if (st.focusCard) water.syncFocus(st.focusCard.title, st.focusCard.state, st.focusCard.now, narrow() || st.focusCard.solo === true, narrow() && st.focusCard.solo === true, true); wake() } } }).catch(() => {})
  }
  return { set, resetSetup, destroy, focus: (i) => items[i]?.el.focus({ preventScroll: true }), at: (i) => { const s = items[i]?.scr; return s ? [s[0], s[1]] : null }, waterWords: () => lastWaterRects, setPaused: (on) => { if (paused === on) return; paused = on; last = 0; tags.style.visibility = on ? 'hidden' : ''; if (on) { cancelAnimationFrame(raf); raf = 0 } else wake() } }
}
