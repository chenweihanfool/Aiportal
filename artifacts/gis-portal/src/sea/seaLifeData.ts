// 一片海第二批（7.3.0）的純資料轉換：台灣島（地點＋作品＋想看＋海外小島）、身體珊瑚園、財務山間水庫、人際水燈。
// 純函式，不碰 DOM、不發網路；方便單元測試。
import { epochDay, taipeiDateOf, type CompanionData, type PersonAction } from '../companion'
import { COUNTIES, TW_BOX } from '../dimscene/taiwan'
import { parseFitnessWeeklyReport } from '../fitnessWeeklyReport'
import { bearingDeg, distanceM, type FoodPlace } from '../foodMap'
import type { Wish } from '../hhiV4Api'
import type { DashboardSummary, HappinessHistoryPoint } from '../portalApi'
import { isSelf } from '../selfModel'
import type {
  SeaBody,
  SeaBodyPart,
  SeaBond,
  SeaLife,
  SeaMoney,
  SeaTaiwan,
  SeaTaiwanAbroad,
  SeaTaiwanPlace,
  SeaTaiwanWish,
  SeaTaiwanWork,
  SeaTrip,
} from './seaData'

type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const ISO = /^\d{4}-\d{2}-\d{2}$/

const TW_CENTER_GEO = { lat: 23.7, lng: 120.95 }
const TW_COUNTIES = new Set(Object.keys(COUNTIES))

/** 座標是否落在台灣島 3D 地形圖（TW_BOX）內；超出者（含金門、馬祖與海外）一律走 abroad 小島 */
export function inTaiwanTerrain(lng: number, lat: number): boolean {
  return (
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lng >= TW_BOX.w &&
    lng <= TW_BOX.e &&
    lat >= TW_BOX.s &&
    lat <= TW_BOX.n
  )
}

/** area 第一段正規化（臺→台、去市／縣）；只回認得的台灣縣市名 */
export function normalizeCounty(area: string | null | undefined): string | undefined {
  if (!area) return undefined
  const first = area.trim().split(/[\s・/／,，、-]+/)[0] ?? ''
  if (!first) return undefined
  const norm = first.replace(/臺/g, '台').replace(/[市縣]$/, '')
  return TW_COUNTIES.has(norm) ? norm : undefined
}

/** 國外／外島分組名稱：取 area 第一段，沒有就叫「海外」 */
export function abroadGroupName(area: string | null | undefined): string {
  const first = (area ?? '').trim().split(/[\s・/／,，、-]+/)[0] ?? ''
  return first ? first.replace(/臺/g, '台') : '海外'
}

/** 國外／外島小島代號（與 taiwanOf／tripsOf 共用，確保對得起來） */
export function abroadIdOf(area: string | null | undefined): string {
  return `ab-${abroadGroupName(area)}`
}

export interface RawFeedWork {
  date: string
  title: string
  kind: string
  stars?: number
  quote?: string
}

export interface RawManualWork {
  id?: number
  date: string
  title: string
  kind: string
  stars?: number
  note?: string | null
}

/** 解析 GET /api/feed/works 回傳的 payload.works */
export function parseFeedWorks(raw: unknown): RawFeedWork[] {
  if (!isRec(raw) || raw.available !== true || !isRec(raw.payload) || !Array.isArray(raw.payload.works)) return []
  const out: RawFeedWork[] = []
  for (const item of raw.payload.works) {
    if (!isRec(item)) continue
    const date = str(item.date)
    const title = str(item.title)
    if (!ISO.test(date) || !title) continue
    const stars = numOrNull(item.stars)
    const quote = str(item.quote)
    out.push({
      date,
      title,
      kind: str(item.kind) || 'other',
      ...(stars !== null ? { stars } : {}),
      ...(quote ? { quote } : {}),
    })
  }
  return out
}

/** 解析 GET /api/play/works 回傳的 works */
export function parseManualWorks(raw: unknown): RawManualWork[] {
  if (!isRec(raw) || !Array.isArray(raw.works)) return []
  const out: RawManualWork[] = []
  for (const item of raw.works) {
    if (!isRec(item)) continue
    const date = str(item.date)
    const title = str(item.title)
    if (!ISO.test(date) || !title) continue
    const id = numOrNull(item.id)
    const stars = numOrNull(item.stars)
    const note = str(item.note)
    out.push({
      ...(id !== null ? { id } : {}),
      date,
      title,
      kind: str(item.kind) || 'other',
      ...(stars !== null ? { stars } : {}),
      ...(note ? { note } : {}),
    })
  }
  return out
}

export interface TaiwanInput {
  places: readonly FoodPlace[]
  feedWorks: readonly RawFeedWork[]
  manualWorks: readonly RawManualWork[]
  wishes: readonly Wish[]
  trips?: readonly SeaTrip[]
}

/** 台灣島資料：地點（本島＋海外小島）、合併作品、想看想玩；全部都空（含沒旅途）才回 null */
export function taiwanOf(input: TaiwanInput): SeaTaiwan | null {
  const twPlaces: SeaTaiwanPlace[] = []
  const abroadBuckets = new Map<string, { name: string; lngSum: number; latSum: number; count: number; places: string[] }>()

  for (const p of input.places) {
    if (p.status === 'skip') continue
    if (typeof p.lng !== 'number' || typeof p.lat !== 'number' || !Number.isFinite(p.lng) || !Number.isFinite(p.lat)) continue

    if (!inTaiwanTerrain(p.lng, p.lat)) {
      const grp = abroadGroupName(p.area)
      let b = abroadBuckets.get(grp)
      if (!b) {
        b = { name: grp, lngSum: 0, latSum: 0, count: 0, places: [] }
        abroadBuckets.set(grp, b)
      }
      b.lngSum += p.lng
      b.latSum += p.lat
      b.count += 1
      if (!b.places.includes(p.name)) b.places.push(p.name)
      continue
    }

    const want = p.status === 'want'
    const visits = want ? 0 : Math.max(1, new Set(p.days.filter((d) => ISO.test(d))).size)
    const sortedDays = p.days.filter((d) => ISO.test(d)).sort()
    const lastDate = want ? undefined : (p.visitedAt || sortedDays[sortedDays.length - 1] || undefined)
    const county = normalizeCounty(p.area)
    twPlaces.push({
      id: p.id,
      name: p.name,
      lng: p.lng,
      lat: p.lat,
      kind: p.kind === 'food' ? 'food' : 'spot',
      ...(want ? { want: true, visits: 0 } : { visits }),
      ...(lastDate ? { lastDate } : {}),
      ...(county ? { county } : {}),
      ...(p.why ? { why: p.why } : {}),
      ...(p.mustTry.length > 0 ? { mustTry: [...p.mustTry] } : {}),
      ...(typeof p.rating === 'number' ? { rating: p.rating } : {}),
      ...(p.mapUrl ? { mapUrl: p.mapUrl } : {}),
    })
  }

  // 海外／外島小島：依台灣中心方位角與距離夾在 45～56
  const abroad: SeaTaiwanAbroad[] = []
  const usedDirs: number[] = []
  for (const b of abroadBuckets.values()) {
    const avg = { lat: b.latSum / b.count, lng: b.lngSum / b.count }
    let dir = Math.round(bearingDeg(TW_CENTER_GEO, avg))
    // 方位太接近時微調，避免小島重疊
    for (let tries = 0; tries < 12; tries++) {
      if (!usedDirs.some((d) => Math.abs(((d - dir + 540) % 360) - 180) < 12)) break
      dir = (dir + 14) % 360
    }
    usedDirs.push(dir)
    const km = distanceM(TW_CENTER_GEO, avg) / 1000
    const dist = Math.round((45 + Math.min(11, (km / 3000) * 11)) * 10) / 10
    abroad.push({ id: abroadIdOf(b.name), name: b.name, dir, dist, places: b.places })
  }

  // 若有海外旅程但沒有海外地點，也補上小島錨點讓照片有地方停
  for (const tr of input.trips ?? []) {
    if (tr.abroad && !abroad.some((a) => a.id === tr.abroad)) {
      const name = tr.abroad.startsWith('ab-') ? tr.abroad.slice(3) : tr.abroad
      let dir = 40
      for (let tries = 0; tries < 12; tries++) {
        if (!usedDirs.some((d) => Math.abs(((d - dir + 540) % 360) - 180) < 12)) break
        dir = (dir + 18) % 360
      }
      usedDirs.push(dir)
      abroad.push({ id: tr.abroad, name, dir, dist: 50 })
    }
  }

  // 作品合併：同日同名算一筆，手動優先但保留 feed 的 quote；新的在前
  const workMap = new Map<string, SeaTaiwanWork>()
  input.feedWorks.forEach((w, idx) => {
    const key = `${w.date}::${w.title.trim().toLowerCase()}`
    if (!workMap.has(key)) {
      workMap.set(key, {
        id: `fw-${w.date}-${idx}`,
        title: w.title.trim(),
        kind: w.kind || 'other',
        ...(typeof w.stars === 'number' ? { stars: w.stars } : {}),
        ...(w.quote ? { quote: w.quote } : {}),
        date: w.date,
      })
    }
  })
  input.manualWorks.forEach((w, idx) => {
    const key = `${w.date}::${w.title.trim().toLowerCase()}`
    const prev = workMap.get(key)
    const quote = prev?.quote || w.note || undefined
    workMap.set(key, {
      id: w.id !== undefined ? `mw-${w.id}` : `mw-${w.date}-${idx}`,
      title: w.title.trim(),
      kind: w.kind || prev?.kind || 'other',
      ...(typeof w.stars === 'number' ? { stars: w.stars } : prev?.stars !== undefined ? { stars: prev.stars } : {}),
      ...(quote ? { quote } : {}),
      date: w.date,
    })
  })
  const works = [...workMap.values()].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.id.localeCompare(b.id))

  // 想看想玩（後端 /api/play/wishes 已濾掉已關閉與已看過）
  const wishes: SeaTaiwanWish[] = input.wishes
    .filter((w) => typeof w.title === 'string' && w.title.trim().length > 0)
    .map((w, idx) => ({
      id: w.id !== null && w.id !== undefined ? `ws-${w.id}` : `ws-f-${idx}`,
      title: w.title.trim(),
      kind: w.kind || 'other',
      ...(w.releaseDate ? { releaseDate: w.releaseDate } : {}),
    }))

  const hasTrips = (input.trips?.length ?? 0) > 0
  if (twPlaces.length === 0 && abroad.length === 0 && works.length === 0 && wishes.length === 0 && !hasTrips) {
    return null
  }
  return {
    places: twPlaces,
    works,
    wishes,
    ...(abroad.length > 0 ? { abroad } : {}),
  }
}

// ── 身體珊瑚園 ──
const BODY_PARTS = ['胸', '背', '腿', '肩', '二頭肌', '三頭肌', '核心', '臀'] as const
const normMuscle = (s: string): string => s.trim().replace(/头/g, '頭')

/** 身體：優先用 muscleDays，沒有時用 muscleComposites 給活力（絕不編造天數）；有氧與週報來自 weeklyReport */
export function bodyOf(fitnessData: Rec | null | undefined, today = ''): SeaBody | null {
  if (!isRec(fitnessData)) return null
  const parts: SeaBodyPart[] = []

  // 1. 優先讀選用欄位 muscleDays: [{date, muscle, exercises: string[]}]
  const rawDays = Array.isArray(fitnessData.muscleDays) ? fitnessData.muscleDays : null
  const parsedDays: Array<{ date: string; muscle: string; exercises: string[] }> = []
  if (rawDays) {
    for (const item of rawDays) {
      if (!isRec(item)) continue
      const date = str(item.date)
      const muscle = normMuscle(str(item.muscle))
      if (!ISO.test(date) || !(BODY_PARTS as readonly string[]).includes(muscle)) continue
      const exercises = Array.isArray(item.exercises)
        ? item.exercises.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim())
        : []
      parsedDays.push({ date, muscle, exercises })
    }
  }

  if (parsedDays.length > 0) {
    const todayNum = ISO.test(today) ? epochDay(today) : null
    for (const name of BODY_PARTS) {
      const list = parsedDays.filter((x) => x.muscle === name).sort((a, b) => b.date.localeCompare(a.date))
      const lastDate = list[0]?.date
      const days = lastDate && todayNum !== null ? Math.max(0, todayNum - epochDay(lastDate)) : undefined
      const sessions28 =
        todayNum !== null
          ? new Set(list.filter((x) => todayNum - epochDay(x.date) >= 0 && todayNum - epochDay(x.date) <= 28).map((x) => x.date)).size
          : new Set(list.map((x) => x.date)).size
      const moves = list
        .filter((x) => x.exercises.length > 0)
        .slice(0, 6)
        .map((x) => ({ date: x.date, text: x.exercises.join('、') }))
      parts.push({
        name,
        ...(lastDate ? { lastDate } : {}),
        ...(days !== undefined ? { days } : { level: 0, over60: true, note: '超過 60 天沒練' }),
        sessions28,
        ...(moves.length > 0 ? { moves } : {}),
      })
    }
  } else if (Array.isArray(fitnessData.muscleComposites)) {
    const byName = new Map<string, number>()
    for (const item of fitnessData.muscleComposites) {
      if (!isRec(item)) continue
      const name = normMuscle(str(item.name))
      const comp = numOrNull(item.composite)
      if (comp !== null && (BODY_PARTS as readonly string[]).includes(name)) {
        byName.set(name, comp)
      }
    }
    if (byName.size > 0) {
      for (const name of BODY_PARTS) {
        const comp = byName.get(name)
        if (comp === undefined) { parts.push({ name, note: '本週沒有紀錄' }); continue }
        const level = Math.max(0, Math.min(1, comp / 100))
        parts.push({
          name,
          level,
          note: `本週練到維持量的 ${Math.round(comp)}%`,
        })
      }
    }
  }

  const wr = parseFitnessWeeklyReport(fitnessData.weeklyReport)
  const week: SeaBody['week'] = wr
    ? {
        score: wr.totalScore,
        trainingDays: wr.trainingDays,
        sets: wr.strengthSets,
        ...(wr.dailySteps !== null ? { steps: wr.dailySteps } : {}),
        weekStart: wr.weekStart,
        weekEnd: wr.weekEnd,
        note: wr.observations.map((o) => o.text).filter(Boolean),
      }
    : undefined

  // 沒有肌群資料就沒有珊瑚園（入口也不出現）
  if (parts.length === 0) return null
  return {
    parts,
    ...(wr ? { cardio7: wr.cardioMinutes } : {}),
    ...(week ? { week } : {}),
  }
}

// ── 財務山間水庫（絕不顯示金額） ──
export function moneyOf(
  summaries: readonly DashboardSummary[],
  history: readonly HappinessHistoryPoint[],
): SeaMoney | null {
  const of = (id: string): Rec | null => {
    const d = summaries.find((s) => s.subsystemId === id)?.data
    return isRec(d) ? d : null
  }
  const hhi = of('hhi')
  const score = numOrNull(hhi?.lifeFreedomScore)
  if (score === null) return null

  const pf = of('pf-cwh')
  const pacing = numOrNull(pf?.pacingIndex)
  const pace: SeaMoney['pace'] =
    pacing === null ? null : pacing < 0.85 ? '慢' : pacing <= 1.15 ? '剛好' : '偏快'

  const days = history.slice(-90) as Array<HappinessHistoryPoint & { components?: Record<string, number | null> }>
  const series = days.map((p): [string, number | null] => {
    const v = p.components?.lifeFreedom
    return [p.date, typeof v === 'number' && Number.isFinite(v) ? v : null]
  })

  return {
    level: Math.max(0.05, Math.min(1, score / 100)),
    pace,
    series,
  }
}

// ── 人際水燈 ──
function isActionSuppressed(action: PersonAction | undefined, lastDate: string, today: string): boolean {
  if (!action) return false
  if (action.action === 'never') return true
  if (action.action === 'snooze') return action.until !== null && action.until >= today
  // contacted：在那之後有新互動或已滿 30 天才恢復計算；否則當剛聯絡過不計入久沒聯絡
  const acted = taipeiDateOf(action.updatedAt)
  if (lastDate && lastDate > acted) return false
  if (ISO.test(today) && ISO.test(acted) && epochDay(today) - epochDay(acted) >= 30) return false
  return true
}

/** 人：以 life.people 為準，套用 companion.quietPeople 與 person-actions，並排除使用者本人 */
export function bondsOf(
  people: SeaLife['people'],
  companion: CompanionData | null,
  actions: readonly PersonAction[],
  today: string,
): SeaBond[] {
  const quietByName = new Map((companion?.quietPeople ?? []).map((q) => [q.name.trim(), q]))
  const actionByName = new Map(actions.map((a) => [a.name.trim(), a]))
  const todayNum = ISO.test(today) ? epochDay(today) : null

  const out: SeaBond[] = []
  for (const p of people) {
    if (isSelf(p.id) || isSelf(p.t)) continue
    const q = quietByName.get(p.t.trim()) ?? quietByName.get(p.id.trim())
    const lastDate = q?.lastDate || p.last || ''
    const days = q
      ? Math.max(0, q.daysQuiet)
      : ISO.test(lastDate) && todayNum !== null
        ? Math.max(0, todayNum - epochDay(lastDate))
        : 0
    const usual = q && typeof q.usualGapDays === 'number' && q.usualGapDays > 0 ? q.usualGapDays : null
    const recent = q?.lastEvent || p.ev[0]?.t || undefined
    const act = actionByName.get(p.t.trim()) ?? actionByName.get(p.id.trim())
    const muted = isActionSuppressed(act, lastDate, today)

    out.push({
      id: p.id,
      days,
      usual,
      ...(recent ? { recent } : {}),
      ...(lastDate ? { lastDate } : {}),
      ...(muted ? { muted: true } : {}),
    })
  }
  return out
}
