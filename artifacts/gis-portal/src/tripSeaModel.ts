// 遊記之海的純計算模組：每一站在蜿蜒航線上的位置、封面全景展開、相片排序、換日日期標記、時刻天光、鏡頭目標與自動對齊站點。
// 不碰 DOM 與 WebGL；資料來自 tripStopsModel.ts 的 TripStop[]，由 dimscene/tripSea.ts 與 TripStage.tsx 共用。
import { clamp, mix, sayMd } from './dimscene/types'
import type { TripStop } from './tripStopsModel'
import { weekdayZh } from './tripsViewModel'

export type Vec3 = [number, number, number]

/** 單一站點在 3D 海面上的幾何與文字資訊 */
export interface TripSeaStop {
  index: number
  stop: TripStop
  /** 航線中心位置（z 越負越靠近海平線） */
  x: number
  z: number
  /** 寬螢幕時字相對於主相片的方向：+1＝相片在左、字在右；-1＝相片在右、字在左 */
  side: 1 | -1
  /** 這一站估算的時刻（0～24 小時），用於平滑過渡天光 */
  hour: number
  /** 場景裡要立在海上的主文字（原話加「」，無原話用標題） */
  text: string
  /** 場景裡的時間小字（例「第 1 天 09:30」） */
  when: string
  /** 是否有相片 */
  hasPhotos: boolean
}

/** 換日（及第一天開場）立在水面上的日期字標記 */
export interface TripDayMark {
  day: number
  date: string
  /** 例「11 月 27 日 週五」 */
  label: string
  /** 這一天第一站的索引 */
  stopIndex: number
  x: number
  z: number
}

/** 整趟遊記之海的佈局資料 */
export interface TripSeaData {
  stops: readonly TripSeaStop[]
  days: readonly TripDayMark[]
  /** 航線最遠處的 z（負數） */
  depth: number
  /** 總相片張數 */
  photoCount: number
}

/** 天光調色盤（線性 RGB，維持網站黑金、低彩的調性） */
export interface SkyPalette {
  horizon: Vec3
  mid: Vec3
  zenith: Vec3
  glow: Vec3
  fog: Vec3
  /** 星星強度 0～1（夜晚最高） */
  stars: number
  /** 日蝕仰角分量 */
  sunY: number
}

/** 鏡頭目標（位置、注視點、垂直半視角正切值） */
export interface CamGoal {
  cam: Vec3
  aim: Vec3
  fov: number
}

/** 單張相片在站點內的相對擺放 */
export interface PhotoSlot {
  x: number
  y: number
  z: number
  /** 寬度倍率（主相片 1，後方錯開的較小） */
  scale: number
  /** 繞 Y 軸微轉（弧度），讓後方相片微微朝向鏡頭 */
  yaw: number
  /** 是否為主相片 */
  isMain: boolean
}

const GAP_SAME_DAY = 6.2
const GAP_NEW_DAY = 11.0
const FIRST_Z = -5.2

/** 單據／截圖／菜單等工具型相片關鍵字（檔名解碼後比對） */
const UTILITY_PHOTO_RE = /結帳單|收據|發票|明細|截圖|訂單|菜單/

/** 安全解碼網址並取出檔名，判斷是否為單據／截圖／菜單等工具型相片 */
export function isUtilityPhoto(url: string): boolean {
  const clean = url.split(/[?#]/, 1)[0] ?? url
  const rawName = clean.slice(clean.lastIndexOf('/') + 1)
  let decoded = rawName
  try {
    decoded = decodeURIComponent(rawName)
  } catch {
    decoded = rawName
  }
  return UTILITY_PHOTO_RE.test(decoded)
}

/**
 * 站內相片排序：檔名含結帳單、收據、發票、明細、截圖、訂單、菜單者往後排，
 * 優先用一般相片當主相片；整站皆為單據類時維持原順序。不修改原陣列。
 */
export function sortStopPhotos<T extends { url: string }>(photos: readonly T[]): T[] {
  if (photos.length <= 1) return [...photos]
  const normal: T[] = []
  const utility: T[] = []
  for (const p of photos) {
    if (isUtilityPhoto(p.url)) utility.push(p)
    else normal.push(p)
  }
  return normal.length > 0 ? [...normal, ...utility] : [...utility]
}

/** 解析 "HH:MM" 為 0～24 小時數；解析失敗回傳 null */
export function parseHour(time: string): number | null {
  const m = /^\s*(\d{1,2}):(\d{2})/.exec(time)
  if (!m) return null
  const h = Number(m[1]), min = Number(m[2])
  if (h < 0 || h > 24 || min < 0 || min > 59) return null
  return clamp(h + min / 60, 0, 24)
}

/** 補齊缺時刻的站點：優先沿用前一站，沒有就往後找，全無則用午後 14:00 */
export function resolveHours(stops: readonly TripStop[]): number[] {
  const raw = stops.map((s) => parseHour(s.time))
  const out = [...raw]
  let last: number | null = null
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== null) last = out[i]!
    else if (last !== null) out[i] = last
  }
  let next: number | null = null
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i] !== null) next = out[i]!
    else if (next !== null) out[i] = next
  }
  return out.map((h) => h ?? 14)
}

/** 蜿蜒航線的水平座標：平滑彎折延伸到海平線 */
export function routeX(index: number, dayOffset: number): number {
  return Math.sin(index * 0.65 + dayOffset * 0.85) * 2.55 + Math.cos(index * 0.31 - 0.4) * 0.95
}

/** 把 TripStop[] 排成往海平線去的蜿蜒航線（每站相片自動將單據類往後排） */
export function buildTripSea(rawStops: readonly TripStop[]): TripSeaData {
  const hours = resolveHours(rawStops)
  const stops: TripSeaStop[] = []
  const days: TripDayMark[] = []
  let z = FIRST_Z
  let dayOrder = 0
  let photoCount = 0

  for (let i = 0; i < rawStops.length; i++) {
    const raw = rawStops[i]!
    const sortedPhotos = sortStopPhotos(raw.photos)
    const s: TripStop = sortedPhotos === raw.photos ? raw : { ...raw, photos: sortedPhotos }
    const prev = i > 0 ? rawStops[i - 1]! : null
    const isNewDay = !prev || prev.date !== s.date
    if (i > 0) z -= isNewDay ? GAP_NEW_DAY : GAP_SAME_DAY
    if (isNewDay) {
      dayOrder++
      const xHere = routeX(i, dayOrder)
      const label = `${sayMd(s.date)} 週${weekdayZh(s.date)}`
      // 第一天日期立在第一站前方一點；換日日期立在兩天之間的空檔偏新一天處
      const markZ = i === 0 ? z + 2.6 : z + GAP_NEW_DAY * 0.46
      const prevX = i > 0 ? stops[i - 1]!.x : xHere * 0.5
      const markX = i === 0 ? xHere * 0.45 : mix(prevX, xHere, 0.54)
      days.push({ day: s.day, date: s.date, label, stopIndex: i, x: markX, z: markZ })
    }
    const x = routeX(i, dayOrder)
    // 寬螢幕交替左右擺放，讓整條航線更有層次
    const side: 1 | -1 = i % 2 === 0 ? 1 : -1
    const text = s.quote ? `「${s.quote}」` : s.title
    const when = `第 ${s.day} 天${s.time ? ` ${s.time}` : ''}`
    photoCount += s.photos.length
    stops.push({ index: i, stop: s, x, z, side, hour: hours[i]!, text, when, hasPhotos: s.photos.length > 0 })
  }

  return {
    stops,
    days,
    depth: stops.length > 0 ? stops[stops.length - 1]!.z : FIRST_Z,
    photoCount,
  }
}

/** 沿航線以 z 座標查詢航線中心的水平位置（平滑 Hermite 內插） */
export function routeXAtZ(sea: TripSeaData, z: number): number {
  const { stops } = sea
  if (stops.length === 0) return 0
  if (stops.length === 1 || z >= stops[0]!.z) return stops[0]!.x * clamp(1 - (z - stops[0]!.z) / 8, 0, 1)
  const last = stops[stops.length - 1]!
  if (z <= last.z) return last.x
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i]!, b = stops[i + 1]!
    if (z <= a.z && z >= b.z) {
      const u = clamp((a.z - z) / Math.max(0.001, a.z - b.z), 0, 1)
      const e = u * u * (3 - 2 * u)
      return mix(a.x, b.x, e)
    }
  }
  return last.x
}

/** 找出離指定 z 座標最近的一站索引 */
export function nearestStop(sea: TripSeaData, z: number): number {
  if (sea.stops.length === 0) return -1
  let best = 0, dist = Infinity
  for (let i = 0; i < sea.stops.length; i++) {
    const d = Math.abs(sea.stops[i]!.z - z)
    if (d < dist) { dist = d; best = i }
  }
  return best
}

/**
 * 滾輪或拖曳停手後自動對齊到哪一站：
 * dir > 0（往前滑進旅途、z 變小）偏向前一站的下一站；
 * dir < 0（往回退、z 變大）偏向前一站；dir === 0 取最近站。
 */
export function snapStop(sea: TripSeaData, z: number, dir: -1 | 0 | 1): number {
  const { stops } = sea
  if (stops.length === 0) return -1
  if (stops.length === 1) return 0
  if (z >= stops[0]!.z) return 0
  const last = stops.length - 1
  if (z <= stops[last]!.z) return last
  for (let i = 0; i < last; i++) {
    const a = stops[i]!, b = stops[i + 1]!
    if (z <= a.z && z >= b.z) {
      const u = clamp((a.z - z) / Math.max(0.001, a.z - b.z), 0, 1)
      const threshold = dir > 0 ? 0.22 : dir < 0 ? 0.78 : 0.5
      return u >= threshold ? i + 1 : i
    }
  }
  return nearestStop(sea, z)
}

// ── 封面全景展開：左右大幅蜿蜒、鋪滿海面寬度、避開左上標題與左下操作列、重疊低 ──
const COVER_Z_NEAR = -4.6
const COVER_Z_FAR = -33.5

/** 封面模式下，沿進度 u ∈ [0, 1] 的蜿蜒航線位置（隨視窗長寬比縮放左右幅度） */
export function coverPoint(u: number, aspect: number): { x: number; z: number } {
  const t = clamp(u, 0, 1)
  const narrow = aspect < 0.8
  const fov = narrow ? 0.6 : 0.42
  const camZ = narrow ? 6.2 : 5.8
  const zNear = narrow ? -6.2 : COVER_Z_NEAR
  const z = mix(zNear, COVER_Z_FAR, Math.pow(t, 0.96))
  const d = camZ - z
  const halfSpan = d * fov * clamp(aspect, 0.42, 2.5)
  // 前景從右半出發（完全避開左下操作列），接著大幅左右蜿蜒鋪滿海面，遠處收斂一點避開左上標題
  const wave = Math.cos(t * Math.PI * 2.85)
  const env = narrow ? 0.64 : mix(0.76, 0.70, t)
  // 左前角保護：t < 0.16 時壓在右半，避免壓到左下操作列
  const xFrac = t < 0.16 ? mix(0.54, wave * env, t / 0.16) : wave * env
  return { x: xFrac * halfSpan, z }
}

/** 封面模式下把原本的 z 座標映射到壓縮後的封面航線進度 u ∈ [0, 1] */
export function coverProgressAtZ(sea: TripSeaData, z: number): number {
  if (sea.stops.length <= 1) return 0
  const z0 = sea.stops[0]!.z
  const span = Math.max(0.001, z0 - sea.depth)
  return clamp((z0 - z) / span, 0, 1)
}

/** 封面模式下所有相片的展開槽位：依序沿大幅蜿蜒航線均勻展開、近大遠小且重疊不超過約兩成 */
export function coverPhotoSlots(
  sea: TripSeaData,
  aspect: number,
): { x: number; y: number; z: number; scale: number; yaw: number }[] {
  const total = sea.photoCount
  if (total === 0) return []
  const narrow = aspect < 0.8
  const fov = narrow ? 0.6 : 0.42
  const camZ = narrow ? 6.2 : 5.8
  const out: { x: number; y: number; z: number; scale: number; yaw: number }[] = []
  let idx = 0
  for (const s of sea.stops) {
    const n = s.stop.photos.length
    const stopU = sea.stops.length > 1 ? s.index / (sea.stops.length - 1) : 0
    for (let pi = 0; pi < n; pi++) {
      // 以均勻序列為主，讓 25 張相片均勻鋪滿整個蜿蜒航線、不會局部堆疊
      const globalU = total > 1 ? idx / (total - 1) : 0
      const u = mix(globalU, stopU, 0.12)
      const pt = coverPoint(u, aspect)
      const d = camZ - pt.z
      const halfSpan = d * fov * clamp(aspect, 0.42, 2.5)
      // 輕微左右交錯讓前後相片錯開，降低重疊
      const stagger = ((idx % 2 === 0 ? 1 : -1) * (narrow ? 0.13 : 0.105) * halfSpan) * (0.45 + 0.55 * u)
      const x = clamp(pt.x + stagger, -halfSpan * 0.84, halfSpan * 0.84)
      // 近處較大、遠處較小但略提倍率確保遠方仍認得出內容
      const scale = narrow ? mix(0.76, 1.24, u) : mix(0.88, 1.56, u)
      const yaw = clamp(-x / Math.max(4, halfSpan) * 0.16, -0.2, 0.2)
      out.push({ x, y: -0.08, z: pt.z, scale, yaw })
      idx++
    }
  }
  return out
}

// ── 時刻 → 天光（四種時段一眼分明，維持黑金、低彩調性） ──
interface SkyKey { h: number; p: SkyPalette }
const SKY_KEYS: readonly SkyKey[] = [
  // 深夜：最暗深藍黑、星星最多
  { h: 0, p: { horizon: [0.012, 0.011, 0.022], mid: [0.0025, 0.005, 0.013], zenith: [0.0008, 0.0016, 0.0045], glow: [0.036, 0.020, 0.015], fog: [0.011, 0.010, 0.018], stars: 1.0, sunY: 0.125 } },
  // 黎明前：冷深藍微紫
  { h: 4.5, p: { horizon: [0.022, 0.018, 0.038], mid: [0.006, 0.012, 0.028], zenith: [0.0015, 0.004, 0.011], glow: [0.068, 0.034, 0.052], fog: [0.019, 0.016, 0.030], stars: 0.68, sunY: 0.135 } },
  // 清晨：冷藍上空帶粉紅海平線
  { h: 6.8, p: { horizon: [0.064, 0.034, 0.062], mid: [0.012, 0.026, 0.058], zenith: [0.003, 0.010, 0.026], glow: [0.165, 0.072, 0.105], fog: [0.038, 0.026, 0.048], stars: 0.22, sunY: 0.155 } },
  // 早餐時段仍保冷藍粉調
  { h: 8.6, p: { horizon: [0.056, 0.034, 0.054], mid: [0.011, 0.023, 0.048], zenith: [0.003, 0.009, 0.022], glow: [0.145, 0.076, 0.092], fog: [0.032, 0.025, 0.040], stars: 0.14, sunY: 0.168 } },
  // 白天（黑金味）：上空深藍黑、海平線一道淡金光、水面帶暖反光，比夜晚亮一點就好，不用水泥灰
  { h: 12.5, p: { horizon: [0.056, 0.042, 0.024], mid: [0.007, 0.014, 0.029], zenith: [0.002, 0.005, 0.014], glow: [0.175, 0.128, 0.054], fog: [0.024, 0.020, 0.017], stars: 0.05, sunY: 0.185 } },
  // 午後轉濃金暖
  { h: 15.8, p: { horizon: [0.072, 0.042, 0.020], mid: [0.010, 0.013, 0.024], zenith: [0.0022, 0.0045, 0.012], glow: [0.195, 0.102, 0.036], fog: [0.034, 0.022, 0.015], stars: 0.14, sunY: 0.16 } },
  // 傍晚：更濃的橘紅黑金餘暉（封面亦採用此調性）
  { h: 18.0, p: { horizon: [0.122, 0.032, 0.011], mid: [0.015, 0.009, 0.017], zenith: [0.002, 0.0035, 0.0095], glow: [0.265, 0.072, 0.016], fog: [0.058, 0.019, 0.011], stars: 0.34, sunY: 0.132 } },
  // 入夜：餘紅退進深藍黑
  { h: 20.5, p: { horizon: [0.028, 0.014, 0.020], mid: [0.0045, 0.0075, 0.016], zenith: [0.0012, 0.0026, 0.007], glow: [0.068, 0.028, 0.016], fog: [0.020, 0.012, 0.018], stars: 0.78, sunY: 0.125 } },
]

const mix3 = (a: Vec3, b: Vec3, k: number): Vec3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)]

/** 根據小時數（0～24）平滑混合天光調色盤 */
export function skyAt(hour: number): SkyPalette {
  const h = ((hour % 24) + 24) % 24
  let i = 0
  for (; i < SKY_KEYS.length - 1; i++) if (h < SKY_KEYS[i + 1]!.h) break
  const a = SKY_KEYS[i]!
  const b = SKY_KEYS[(i + 1) % SKY_KEYS.length]!
  const span = b.h > a.h ? b.h - a.h : 24 - a.h + b.h
  const u = clamp((h >= a.h ? h - a.h : 24 - a.h + h) / Math.max(0.001, span), 0, 1)
  const k = u * u * (3 - 2 * u)
  return {
    horizon: mix3(a.p.horizon, b.p.horizon, k),
    mid: mix3(a.p.mid, b.p.mid, k),
    zenith: mix3(a.p.zenith, b.p.zenith, k),
    glow: mix3(a.p.glow, b.p.glow, k),
    fog: mix3(a.p.fog, b.p.fog, k),
    stars: mix(a.p.stars, b.p.stars, k),
    sunY: mix(a.p.sunY, b.p.sunY, k),
  }
}

/** 封面專用的傍晚黑金餘暉天光 */
export function coverSky(): SkyPalette {
  return skyAt(18.0)
}

/** 混合兩個天光調色盤 */
export function mixSky(a: SkyPalette, b: SkyPalette, k: number): SkyPalette {
  return {
    horizon: mix3(a.horizon, b.horizon, k),
    mid: mix3(a.mid, b.mid, k),
    zenith: mix3(a.zenith, b.zenith, k),
    glow: mix3(a.glow, b.glow, k),
    fog: mix3(a.fog, b.fog, k),
    stars: mix(a.stars, b.stars, k),
    sunY: mix(a.sunY, b.sunY, k),
  }
}

/**
 * 計算一站內各張相片的位置：
 * 寬螢幕：主相片在 -side 一側（底邊微沒入水面），同站其他相片一律排在主相片的外側或後上方，絕不進入字的那一側。
 * 窄螢幕：主相片在上，其他相片在後方左右錯開且高於下方文字。
 */
export function photoSlots(
  stop: TripSeaStop,
  count: number,
  activeIndex: number,
  narrow: boolean,
): PhotoSlot[] {
  const out: PhotoSlot[] = []
  const mainX = narrow ? stop.x : stop.x - stop.side * 1.28
  // 桌機讓相片底邊真的沒入水面（y < 0）；窄螢幕抬高以讓出下方文字與操作列空間
  const mainY = narrow ? 0.92 : -0.09
  const outer = -stop.side
  let rank = 0
  for (let i = 0; i < count; i++) {
    if (i === activeIndex) {
      out.push({ x: mainX, y: mainY, z: stop.z, scale: 1, yaw: 0, isMain: true })
    } else if (narrow) {
      const dir = rank % 2 === 0 ? -1 : 1
      const layer = Math.floor(rank / 2) + 1
      out.push({
        x: mainX + dir * (1.15 + layer * 0.38),
        y: mainY + 0.08 * layer,
        z: stop.z - 1.25 - layer * 0.75,
        scale: Math.max(0.56, 0.78 - layer * 0.06),
        yaw: -dir * 0.16,
        isMain: false,
      })
      rank++
    } else {
      // 寬螢幕：一律往主相片的外側（outer）或後上方展開，永不跨越主相片進入字的那一側
      const high = rank % 2 === 1
      const step = Math.floor(rank / 2)
      const xOff = high ? outer * (1.25 + step * 1.15) : outer * (1.68 + step * 1.15)
      out.push({
        x: mainX + xOff,
        y: high ? 1.15 + step * 0.22 : -0.08,
        z: stop.z - (high ? 1.85 : 1.15) - step * 0.9,
        scale: Math.max(0.54, (high ? 0.66 : 0.76) - step * 0.06),
        yaw: -outer * 0.18,
        isMain: false,
      })
      rank++
    }
  }
  return out
}

/** 計算一站的文字 3D 位置與寬度：絕不壓在相片上 */
export function wordSpot(stop: TripSeaStop, narrow: boolean): { p: Vec3; size: number } {
  if (!stop.hasPhotos) {
    // 沒有相片的站：字放大立在海上
    return { p: [stop.x, narrow ? 0.55 : 0.36, stop.z], size: narrow ? 3.2 : 4.15 }
  }
  if (narrow) {
    // 窄螢幕：相片在上、字在相片下方水面上（高於底部操作列）
    return { p: [stop.x, 0.14, stop.z + 1.0], size: 2.45 }
  }
  // 寬螢幕：主相片在一側，字在另一側
  return { p: [stop.x + stop.side * 1.6, 0.42, stop.z + 0.12], size: 2.95 }
}

/** 計算鏡頭目標：開場高處封面 / 自由航行 / 停靠某一站 */
export function cameraTarget(
  sea: TripSeaData,
  mode: 'cover' | 'sail' | 'stop',
  at: number,
  sailZ: number,
  narrow: boolean,
): CamGoal {
  const fov = narrow ? 0.6 : 0.42
  if (mode === 'cover' || sea.stops.length === 0) {
    return {
      cam: [0, narrow ? 6.2 : 5.4, narrow ? 6.2 : 5.8],
      aim: [0, 0.72, -18],
      fov,
    }
  }
  if (mode === 'sail') {
    const cx = routeXAtZ(sea, sailZ)
    const lx = routeXAtZ(sea, sailZ - 8)
    return {
      cam: [cx * 0.85, narrow ? 3.1 : 2.5, sailZ + (narrow ? 6.4 : 5.8)],
      aim: [lx, 0.7, sailZ - 5.5],
      fov,
    }
  }
  const stop = sea.stops[clamp(at, 0, sea.stops.length - 1)]!
  if (narrow) {
    // 窄螢幕：上方看完整主相片、中下方看水面的字，底部預留天數與操作列空間
    const dist = stop.hasPhotos ? 5.9 : 5.0
    return {
      cam: [stop.x, stop.hasPhotos ? 2.15 : 1.75, stop.z + dist],
      aim: [stop.x, stop.hasPhotos ? 0.85 : 0.55, stop.z],
      fov,
    }
  }
  // 寬螢幕：正對站點中心，整體稍微上抬避開底部小字操作列
  const dist = stop.hasPhotos ? 5.65 : 4.95
  return {
    cam: [stop.x, stop.hasPhotos ? 1.62 : 1.58, stop.z + dist],
    aim: [stop.x, stop.hasPhotos ? 0.90 : 0.78, stop.z],
    fov,
  }
}

/** 判斷哪些站需要載入大圖貼圖（目前站前後 radius 站） */
export function hiResRange(centerStop: number, totalStops: number, radius = 6): [number, number] {
  if (totalStops <= 0) return [0, -1]
  const c = clamp(centerStop, 0, totalStops - 1)
  return [Math.max(0, c - radius), Math.min(totalStops - 1, c + radius)]
}
