// 立在水上的發光字圖集與聚焦高解析度貼圖（WebGL2，依裝置像素比縮放，絕不糊、不斷在詞中間、不加省略號）。
import { clamp, mix, type WordMood } from './types'

const FONT = '"Noto Sans TC","Noto Sans CJK TC","PingFang TC","Microsoft JhengHei",sans-serif'
const COLS = 4
const BASE_CW = 512
const BASE_CH = 216
const FOCUS_W = 1024
const FOCUS_H = 440

export interface WaterWordRect {
  id: string
  kind: 'overview' | 'focus'
  title: string
  state: string
  now: string
  rect: { left: number; top: number; right: number; bottom: number; width: number; height: number }
  minFontPx: number
  alpha: number
  mood: WordMood
  underwater: boolean
}

export interface CellMetrics {
  title: string
  sub: string
  /** 實際文字寬度佔單元格寬度比例（含左右小留白） */
  usedWFrac: number
  /** 實際文字高度佔單元格高度比例 */
  usedHFrac: number
  /** 實際文字頂端在單元格的 Y 比例（0=頂, 1=底） */
  topFrac: number
  /** 實際文字底端在單元格的 Y 比例 */
  bottomFrac: number
  /** 最小字級佔單元格高度比例（用來精準換算投影後的 CSS 像素字高） */
  minFontFrac: number
}

export interface FocusMetrics {
  key: string
  leftFrac: number
  rightFrac: number
  topFrac: number
  bottomFrac: number
  minFontFrac: number
  titleFontFrac: number
}

/** 依中文詞語與英數 token 斷行，並在不增加行數的前提下收窄寬度讓每行差不多長 */
function wrapTokens(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  // 優先保留標點後斷行與完整英數 token，不把標點放行首
  const toks = text.match(/[\x21-\x7e]+|[\s\S]/g) ?? [text]
  const lines = ['']
  const NO_START = /^[，、。；：！？!?,.)）】」』]/
  for (const tok of toks) {
    const cur = lines[lines.length - 1]!
    const next = cur + tok
    if (cur && g.measureText(next).width > maxW && !NO_START.test(tok)) {
      const trimmed = tok.trim()
      if (trimmed) lines.push(trimmed)
    } else {
      lines[lines.length - 1] = next
    }
  }
  return lines.map((l) => l.trim()).filter(Boolean)
}

/** 嘗試在自然標點（，、；：—）處斷成 2 或 3 行，避免切斷雙字詞 */
function tryPunctWrap(g: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] | null {
  const segs = text.split(/(?<=[，、；：—–。！？])/).map((s) => s.trim()).filter(Boolean)
  if (segs.length < 2) return null
  const out: string[] = []
  for (const seg of segs) {
    if (out.length === 0) {
      if (g.measureText(seg).width > maxW) return null
      out.push(seg)
    } else {
      const merged = out[out.length - 1]! + seg
      if (g.measureText(merged).width <= maxW) out[out.length - 1] = merged
      else if (g.measureText(seg).width <= maxW) out.push(seg)
      else return null
    }
  }
  return out.length <= maxLines ? out : null
}

/** 只立一句話：寧可字小一號，也要斷在標點上，不把詞切成兩半 */
function soloLayout(g: CanvasRenderingContext2D, text: string, sizes: readonly number[], maxW: number, maxLines: number) {
  for (const size of sizes) {
    g.font = `700 ${size}px ${FONT}`
    const lines = g.measureText(text).width <= maxW ? [text] : tryPunctWrap(g, text, maxW, maxLines)
    if (lines) return { lines, size, maxLineW: Math.max(...lines.map((l) => g.measureText(l).width)) }
  }
  return layoutBalanced(g, text, sizes, maxW, sizes[0]! * 1.32 * maxLines + 1, 700, 1.32)
}

function layoutBalanced(
  g: CanvasRenderingContext2D,
  text: string,
  sizes: readonly number[],
  maxW: number,
  maxH: number,
  weight: number,
  lineRatio = 1.24,
): { lines: string[]; size: number; maxLineW: number } {
  const clean = text.replace(/\u2060/g, '').replace(/\s+/g, ' ').trim()
  if (!clean) return { lines: [], size: sizes[sizes.length - 1]!, maxLineW: 0 }
  for (const z of sizes) {
    g.font = `${weight} ${z}px ${FONT}`
    const maxLines = Math.max(1, Math.floor(maxH / (z * lineRatio)))
    if (g.measureText(clean).width <= maxW) {
      return { lines: [clean], size: z, maxLineW: g.measureText(clean).width }
    }
    const punct = tryPunctWrap(g, clean, maxW, maxLines)
    if (punct && punct.length <= maxLines) {
      const maxLineW = Math.max(...punct.map((l) => g.measureText(l).width), 0)
      return { lines: punct, size: z, maxLineW }
    }
    let lines = wrapTokens(g, clean, maxW)
    if (lines.length * z * lineRatio > maxH && z > sizes[sizes.length - 1]!) continue
    // 在行數不變前提下收窄每行寬度，讓多行長度均勻
    if (lines.length > 1) {
      for (let k = maxW - 14; k > maxW * 0.42; k -= 14) {
        const q = wrapTokens(g, clean, k)
        if (q.length > lines.length || q.some((x) => g.measureText(x).width > maxW)) break
        lines = q
      }
    }
    const maxLineW = Math.max(...lines.map((l) => g.measureText(l).width), 0)
    return { lines, size: z, maxLineW }
  }
  const z = sizes[sizes.length - 1]!
  g.font = `${weight} ${z}px ${FONT}`
  const lines = wrapTokens(g, clean, maxW)
  return { lines, size: z, maxLineW: Math.max(...lines.map((l) => g.measureText(l).width), 0) }
}

/** 語意色彩與水面沉浮偏移：做成／推進＝金亮浮起，懸著／停滯＝越久越紅越沉，過去的倒影＝冷色在水下 */
export function moodVisual(mood: WordMood, depth = 0, focused = false): { rgb: [number, number, number]; yLift: number; underwater: boolean } {
  const d = clamp(depth, 0, 1)
  if (mood === 'done') {
    return { rgb: [1.14, 0.88, 0.50], yLift: mix(0.06, 0.14, d), underwater: false }
  }
  if (mood === 'stuck') {
    return {
      rgb: [mix(1.06, 1.16, d), mix(0.60, 0.25, d), mix(0.32, 0.16, d)],
      yLift: focused ? mix(0.03, -0.02, d) : mix(0.02, -0.10, d),
      underwater: false,
    }
  }
  if (mood === 'echo') {
    return {
      rgb: [0.58, 0.90, 1.0],
      yLift: focused ? 0.05 : -0.14,
      underwater: !focused,
    }
  }
  return { rgb: [1.02, 0.92, 0.76], yLift: 0.04, underwater: false }
}

export class WaterWordRenderer {
  readonly gl: WebGL2RenderingContext
  readonly cols = COLS
  rows: number
  count: number
  readonly atlasTex: WebGLTexture
  readonly focusTex: WebGLTexture
  readonly fA: { f: WebGLFramebuffer; t: WebGLTexture }
  readonly fB: { f: WebGLFramebuffer; t: WebGLTexture }
  readonly vao: WebGLVertexArrayObject
  readonly buf: WebGLBuffer
  readonly prog: WebGLProgram
  private readonly uV: WebGLUniformLocation | null
  private readonly uX: WebGLUniformLocation | null
  private readonly uM: WebGLUniformLocation | null
  private readonly uL: WebGLUniformLocation | null
  private readonly uA: WebGLUniformLocation | null
  private readonly uG: WebGLUniformLocation | null
  private readonly uCS: WebGLUniformLocation | null
  private atlasCanvas: HTMLCanvasElement
  private focusCanvas: HTMLCanvasElement
  private dprScale = 0
  private cw = BASE_CW
  private ch = BASE_CH
  private fw = FOCUS_W
  private fh = FOCUS_H
  bw = 1
  bh = 1
  metrics: CellMetrics[]
  focusMetrics: FocusMetrics = { key: '', leftFrac: 0, rightFrac: 1, topFrac: 0, bottomFrac: 1, minFontFrac: 0.105, titleFontFrac: 0.17 }
  private anisoExt: EXT_texture_filter_anisotropic | null
  private anisoMax = 1

  constructor(gl: WebGL2RenderingContext, count: number, prog: WebGLProgram) {
    this.gl = gl
    this.count = Math.max(1, count)
    this.rows = Math.max(1, Math.ceil(this.count / COLS))
    this.prog = prog
    this.uV = gl.getUniformLocation(prog, 'V')
    this.uX = gl.getUniformLocation(prog, 'X')
    this.uM = gl.getUniformLocation(prog, 'M')
    this.uL = gl.getUniformLocation(prog, 'L')
    this.uA = gl.getUniformLocation(prog, 'A')
    this.uG = gl.getUniformLocation(prog, 'G')
    this.uCS = gl.getUniformLocation(prog, 'CS')

    this.anisoExt = gl.getExtension('EXT_texture_filter_anisotropic')
    if (this.anisoExt) {
      this.anisoMax = Math.min(8, gl.getParameter(this.anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1)
    }

    this.atlasCanvas = document.createElement('canvas')
    this.focusCanvas = document.createElement('canvas')
    this.atlasTex = gl.createTexture()!
    this.focusTex = gl.createTexture()!

    const mkFbo = () => ({ f: gl.createFramebuffer()!, t: gl.createTexture()! })
    this.fA = mkFbo()
    this.fB = mkFbo()

    this.vao = gl.createVertexArray()!
    this.buf = gl.createBuffer()!
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf)
    // stride = 12 floats = 48 bytes: loc0 vec4(px,py,pz,w), loc1 vec4(r,g,b,a), loc2 vec4(id,tilt,h,0)
    for (const [loc, off] of [[0, 0], [1, 16], [2, 32]] as const) {
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 48, off)
      gl.vertexAttribDivisor(loc, 1)
    }
    gl.bindVertexArray(null)

    this.metrics = Array.from({ length: this.count }, () => ({
      title: '',
      sub: '',
      usedWFrac: 0.7,
      usedHFrac: 0.7,
      topFrac: 0.15,
      bottomFrac: 0.9,
      minFontFrac: 40 / BASE_CH,
    }))
    this.updateDpr(window.devicePixelRatio || 1)
  }

  /** 切換期別／層級時原地調整站點數量，沿用同一份貼圖與 FBO，不重建 WebGL 物件 */
  resizeCount(nextCount: number) {
    const n = Math.max(1, nextCount)
    const needRows = Math.max(1, Math.ceil(n / COLS))
    this.count = n
    if (this.metrics.length < n) {
      while (this.metrics.length < n) {
        this.metrics.push({
          title: '',
          sub: '',
          usedWFrac: 0.7,
          usedHFrac: 0.7,
          topFrac: 0.15,
          bottomFrac: 0.9,
          minFontFrac: 40 / BASE_CH,
        })
      }
    } else if (this.metrics.length > n) {
      this.metrics.length = n
    }
    if (needRows > this.rows) {
      this.rows = needRows
      const prevScale = this.dprScale
      this.dprScale = 0
      this.updateDpr(prevScale || window.devicePixelRatio || 1)
    }
  }

  /** 寫好的字：灰階點陣與版面。前後兩站趁空檔先寫好，換站那一格就只剩上傳 */
  private readonly ready = new Map<string, { bytes: Uint8Array; metrics: WaterWordRenderer['focusMetrics'] }>()
  private inked: Uint8Array = new Uint8Array(0)
  /** 現在這張字（光粒從這裡取點） */
  get focusSource(): { bytes: Uint8Array; w: number; h: number } { return { bytes: this.inked, w: this.fw, h: this.fh } }
  /** 先寫好一張；已經有了就不做，回傳有沒有真的寫 */
  warm(title: string, state: string, now: string, centered: boolean, tight = false): boolean {
    const key = `${tight ? 't' : ''}${centered ? 'c' : 'l'}|${title}|${state}|${now}`
    if (this.ready.has(key)) return false
    this.compose(key, title, state, now, centered, tight)
    return true
  }

  updateDpr(dpr: number) {
    const maxTex = (this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number) || 4096
    const capByAtlas = Math.min(maxTex / (COLS * BASE_CW), maxTex / (this.rows * BASE_CH))
    // 即使在 1x 螢幕也至少 1.5x 超取樣，確保水上字邊緣銳利不糊
    const nextScale = clamp(Math.max(1.5, Math.min(dpr || 1, 2)), 1, Math.min(2, capByAtlas))
    if (this.dprScale > 0 && Math.abs(nextScale - this.dprScale) < 0.05) return
    this.dprScale = nextScale
    this.cw = Math.round(BASE_CW * nextScale)
    this.ch = Math.round(BASE_CH * nextScale)
    this.atlasCanvas.width = this.cols * this.cw
    this.atlasCanvas.height = this.rows * this.ch

    const focusScale = clamp(Math.max(1.5, Math.min(dpr || 1, 2)), 1.25, Math.min(2, maxTex / FOCUS_W))
    this.fw = Math.round(FOCUS_W * focusScale)
    this.fh = Math.round(FOCUS_H * focusScale)
    this.focusCanvas.width = this.fw
    this.focusCanvas.height = this.fh
    this.focusMetrics.key = ''
    this.ready.clear()
    for (const m of this.metrics) { m.title = ''; m.sub = '' }
  }

  resizeFbos(cvW: number, cvH: number) {
    const gl = this.gl
    this.bw = Math.max(2, cvW >> 1)
    this.bh = Math.max(2, cvH >> 1)
    for (const f of [this.fA, this.fB]) {
      gl.activeTexture(gl.TEXTURE4)
      gl.bindTexture(gl.TEXTURE_2D, f.t)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, this.bw, this.bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.f)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.t, 0)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  /** 更新總覽站點字圖集（僅在任何標題或小字變更時重繪並上傳） */
  syncAtlas(entries: ReadonlyArray<{ title: string; sub: string }>, force = false): boolean {
    let dirty = force
    for (let i = 0; i < this.count; i++) {
      const src = entries[i] ?? { title: '', sub: '' }
      const m = this.metrics[i]!
      if (m.title !== src.title || m.sub !== src.sub) { dirty = true; break }
    }
    if (!dirty) return false

    const g = this.atlasCanvas.getContext('2d')!
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.fillStyle = '#000'
    g.fillRect(0, 0, this.atlasCanvas.width, this.atlasCanvas.height)
    g.fillStyle = '#fff'
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'

    const sc = this.cw / BASE_CW
    for (let i = 0; i < this.count; i++) {
      const src = entries[i] ?? { title: '', sub: '' }
      const title = src.title.replace(/\u2060/g, '').trim()
      const sub = src.sub.replace(/\u2060/g, '').trim()
      const m = this.metrics[i]!
      m.title = src.title
      m.sub = src.sub
      const ox = (i % this.cols) * this.cw
      const oy = Math.floor(i / this.cols) * this.ch
      g.save()
      g.setTransform(sc, 0, 0, sc, ox, oy)

      const maxW = BASE_CW - 36
      const hasSub = sub.length > 0
      const titleAreaH = hasSub ? 140 : 84 // 只有標題時排成一行，不把詞拆開
      const lay = layoutBalanced(g, title, [68, 60, 54, 48, 44], maxW, titleAreaH, 900, 1.18)
      const lh = lay.size * 1.18
      const baseBottom = hasSub ? 148 : 176
      let topY = BASE_CH
      let bottomY = 0

      g.font = `900 ${lay.size}px ${FONT}`
      lay.lines.forEach((line, k) => {
        const y = baseBottom - (lay.lines.length - 1 - k) * lh - lay.size * 0.08
        g.fillText(line, BASE_CW * 0.5, y)
        topY = Math.min(topY, y - lay.size * 0.88)
        bottomY = Math.max(bottomY, y + lay.size * 0.16)
      })

      let maxWUsed = lay.maxLineW
      let minFont = lay.size
      if (hasSub) {
        const subLay = layoutBalanced(g, sub, [40, 38, 36], maxW, 50, 700, 1.1)
        g.font = `700 ${subLay.size}px ${FONT}`
        g.globalAlpha = 0.84
        const sy = 194
        g.fillText(subLay.lines[0] ?? sub, BASE_CW * 0.5, sy)
        g.globalAlpha = 1
        maxWUsed = Math.max(maxWUsed, subLay.maxLineW)
        minFont = Math.min(minFont, subLay.size)
        bottomY = Math.max(bottomY, sy + subLay.size * 0.18)
      }
      g.restore()

      m.usedWFrac = clamp((maxWUsed + 32) / BASE_CW, 0.28, 1.0)
      m.topFrac = clamp(topY / BASE_CH, 0.02, 0.8)
      m.bottomFrac = clamp(bottomY / BASE_CH, 0.2, 0.99)
      m.usedHFrac = clamp(m.bottomFrac - m.topFrac, 0.25, 0.98)
      m.minFontFrac = minFont / BASE_CH
    }

    const gl = this.gl
    gl.activeTexture(gl.TEXTURE6)
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, this.atlasCanvas)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    if (this.anisoExt) gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, this.anisoMax)
    return true
  }

  /** 更新聚焦（靠近單一物件）的高解析度水上字貼圖（標題＋小字＋一句話，依裝置像素比渲染） */
  syncFocus(title: string, state: string, now: string, centered: boolean, tight = false, force = false): boolean {
    const key = `${tight ? 't' : ''}${centered ? 'c' : 'l'}|${title}|${state}|${now}`
    if (!force && this.focusMetrics.key === key) return false
    if (force) this.ready.clear()
    const got = this.ready.get(key) ?? this.compose(key, title, state, now, centered, tight)
    this.focusMetrics = got.metrics
    this.inked = got.bytes

    const gl = this.gl
    gl.activeTexture(gl.TEXTURE7)
    gl.bindTexture(gl.TEXTURE_2D, this.focusTex)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, this.fw, this.fh, 0, gl.RED, gl.UNSIGNED_BYTE, got.bytes)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    if (this.anisoExt) gl.texParameterf(gl.TEXTURE_2D, this.anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, this.anisoMax)
    return true
  }

  private compose(key: string, title: string, state: string, now: string, centered: boolean, tight: boolean) {

    const g = this.focusCanvas.getContext('2d', { willReadFrequently: true })! // 光粒要讀回來取點：留在記憶體，不必等顯示卡
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.fillStyle = '#000'
    g.fillRect(0, 0, this.fw, this.fh)
    g.fillStyle = '#fff'
    g.textBaseline = 'alphabetic'

    const scX = this.fw / FOCUS_W
    const scY = this.fh / FOCUS_H
    g.save()
    g.setTransform(scX, 0, 0, scY, 0, 0)

    const padX = 28
    const maxW = FOCUS_W - padX * 2
    g.textAlign = centered ? 'center' : 'left'
    const anchorX = centered ? FOCUS_W * 0.5 : padX

    const cleanTitle = title.replace(/\u2060/g, '').trim()
    const cleanState = state.replace(/\u2060/g, '').trim()
    const cleanNow = now.replace(/\u2060/g, '').trim()

    // 沒有標題＝只立一句話：前情小、要留下的那句大
    const solo = !cleanTitle
    const tLay = solo ? { lines: [], size: 64, maxLineW: 0 } : layoutBalanced(g, cleanTitle, [78, 70, 62, 56], maxW, 148, 900, 1.18)
    const sLay = cleanState ? layoutBalanced(g, cleanState, solo ? (tight ? [48, 46] : [34]) : [46, 44, 42], maxW, solo ? (tight ? 116 : 84) : 56, solo ? 600 : 700, 1.12) : { lines: [], size: 46, maxLineW: 0 }
    const nLay = cleanNow ? solo ? soloLayout(g, cleanNow, tight ? [72, 68, 64, 60] : [54, 52, 50, 48, 46], maxW, tight ? 3 : 2) : layoutBalanced(g, cleanNow, [54, 50, 48, 46], maxW, 210, 700, 1.32) : { lines: [], size: 50, maxLineW: 0 }

    const tH = tLay.lines.length * tLay.size * 1.18
    const sH = sLay.lines.length > 0 ? sLay.lines.length * sLay.size * 1.18 + (solo ? 24 : 10) : 0
    const nH = nLay.lines.length > 0 ? nLay.lines.length * nLay.size * 1.32 + 16 : 0
    const totalH = tH + sH + nH
    // 底部對齊在水線上方（讓字「站在水上」，倒影從最底行往下倒映）
    let curY = Math.max(tLay.size * 0.95 + 10, FOCUS_H - 18 - totalH + tLay.size * 0.9)
    let topY = FOCUS_H
    let bottomY = 0
    let maxLineW = 0

    g.font = `900 ${tLay.size}px ${FONT}`
    g.globalAlpha = 1
    for (const line of tLay.lines) {
      g.fillText(line, anchorX, curY)
      topY = Math.min(topY, curY - tLay.size * 0.88)
      bottomY = Math.max(bottomY, curY + tLay.size * 0.16)
      curY += tLay.size * 1.18
    }
    maxLineW = Math.max(maxLineW, tLay.maxLineW)

    if (sLay.lines.length > 0) {
      curY += 4
      g.font = `700 ${sLay.size}px ${FONT}`
      g.globalAlpha = solo ? 0.94 : 0.82
      for (const line of sLay.lines) {
        g.fillText(line, anchorX, curY)
        topY = Math.min(topY, curY - sLay.size * 0.88)
        bottomY = Math.max(bottomY, curY + sLay.size * 0.16)
        curY += sLay.size * 1.18
      }
      maxLineW = Math.max(maxLineW, sLay.maxLineW)
    }

    if (nLay.lines.length > 0) {
      curY += solo && sLay.lines.length > 0 ? 34 : 16
      g.font = `700 ${nLay.size}px ${FONT}`
      g.globalAlpha = 0.96
      for (const line of nLay.lines) {
        g.fillText(line, anchorX, curY)
        topY = Math.min(topY, curY - nLay.size * 0.88)
        bottomY = Math.max(bottomY, curY + nLay.size * 0.16)
        curY += nLay.size * 1.32
      }
      maxLineW = Math.max(maxLineW, nLay.maxLineW)
    }
    g.globalAlpha = 1
    g.restore()

    const minFont = Math.min(
      tLay.size,
      sLay.lines.length > 0 ? sLay.size : tLay.size,
      nLay.lines.length > 0 ? nLay.size : tLay.size,
    )
    const usedW = clamp((maxLineW + 16) / FOCUS_W, 0.2, 1.0)
    const metrics = {
      key,
      leftFrac: centered ? clamp(0.5 - usedW * 0.5, 0, 0.5) : clamp((padX - 6) / FOCUS_W, 0, 0.5),
      rightFrac: centered ? clamp(0.5 + usedW * 0.5, 0.5, 1) : clamp((padX + maxLineW + 10) / FOCUS_W, 0.2, 1),
      topFrac: clamp(topY / FOCUS_H, 0.01, 0.9),
      bottomFrac: clamp(bottomY / FOCUS_H, 0.1, 0.99),
      minFontFrac: minFont / FOCUS_H,
      titleFontFrac: tLay.size / FOCUS_H,
    }
    const px = g.getImageData(0, 0, this.fw, this.fh).data, bytes = new Uint8Array(this.fw * this.fh)
    for (let i = 0; i < bytes.length; i++) bytes[i] = px[i * 4]!
    const made = { bytes, metrics }
    this.ready.set(key, made)
    if (this.ready.size > 8) this.ready.delete(this.ready.keys().next().value!)
    return made
  }

  /** 畫一批立在水上的字（atlas 或單一聚焦貼圖），支援正立前景（mir=0,L=0）與倒影／水下 FBO（L=1） */
  drawBatch(
    instances: Float32Array,
    count: number,
    vp: Float32Array,
    camX: readonly [number, number, number],
    mir: 0 | 1,
    lightOnly: 0 | 1,
    isFocus: boolean,
  ) {
    if (count <= 0) return
    const gl = this.gl
    gl.useProgram(this.prog)
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf)
    gl.bufferData(gl.ARRAY_BUFFER, instances, gl.DYNAMIC_DRAW)
    gl.uniformMatrix4fv(this.uV, false, vp)
    gl.uniform3fv(this.uX, camX)
    gl.uniform1f(this.uM, mir)
    gl.uniform1f(this.uL, lightOnly)
    gl.uniform2f(this.uG, isFocus ? 1 : this.cols, isFocus ? 1 : this.rows)
    gl.uniform2f(this.uCS, isFocus ? this.fw : this.cw, isFocus ? this.fh : this.ch)
    const unit = isFocus ? 7 : 6
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, isFocus ? this.focusTex : this.atlasTex)
    gl.uniform1i(this.uA, unit)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count)
    gl.bindVertexArray(null)
  }

  destroy() {
    const gl = this.gl
    gl.deleteTexture(this.atlasTex)
    gl.deleteTexture(this.focusTex)
    gl.deleteTexture(this.fA.t)
    gl.deleteTexture(this.fB.t)
    gl.deleteFramebuffer(this.fA.f)
    gl.deleteFramebuffer(this.fB.f)
    gl.deleteBuffer(this.buf)
    gl.deleteVertexArray(this.vao)
  }
}

export const WATER_WORD_ASPECT = BASE_CW / BASE_CH
export const FOCUS_WORD_ASPECT = FOCUS_W / FOCUS_H
