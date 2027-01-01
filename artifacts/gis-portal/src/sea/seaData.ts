// 一片海的資料：把 feed sea-world、想法（feed thought-context）、遊記、六維整理成引擎要的形狀。純邏輯，抓資料在 seaApi.ts。
import type { SeaSpend } from './seaSpendData'
import type { SeaTower } from './seaTowerData'
import type { SeaThings } from './seaThingData'
import { DIMENSIONS } from '../dimensions'
import { factsOf, mindItems } from '../dimFacts'
import type { FoodPlace } from '../foodMap'
import type { DashboardSummary, HappinessHistoryPoint } from '../portalApi'
import { isSelf } from '../selfModel'
import type { ThoughtPayload } from '../thoughtModel'
import type { Trip } from '../tripsApi'
import { abroadIdOf, inTaiwanTerrain, normalizeCounty } from './seaLifeData'

type Rec = Record<string, unknown>
export interface SeaNote { t: string; from: string }
export interface SeaFile { id: string; name: string; kind: string; ext: string; note: string; cat?: string; ver?: string; alias?: string[]; tpl?: string; raw?: string; href?: string; where?: string }
export interface SeaStop { id: string; name: string; kind: string; x?: number; y?: number; how: SeaNote[]; watch: SeaNote[]; law: SeaNote[]; files: SeaFile[]; heads: string[]; cases: never[] }
export interface SeaHarbour {
  id: string; name: string; area: string; x: number; y: number; last: string; cases: string[]; shelf: SeaFile[]
  topics: Array<{ id: string; name: string; why: string; updated: string; docs: number }>
  route: { stops: SeaStop[]; edges: string[][] }
}
export interface SeaVoyage { name: string; harbour: string; also: string[]; legs: Array<{ stop: string | null; items: Array<{ d: string; t: string }> }>; events: number; ref: number; undated: number; from: string | null; to: string | null; at: string | null }
export interface SeaWorldData { today: string; harbours: SeaHarbour[]; links: string[][]; voyages: SeaVoyage[]; visits: Record<string, number> }
interface Period { id: string; end: string; t: string; full: string }
export type TimeLevel = 'day' | 'week' | 'month' | 'quarter' | 'year'
export interface SeaPeriodStop {
  id: string
  chapter: string
  title: string
  d?: string
  say: string[]
  /** to＝海上的地方；href＝站外的出處，另開分頁；day＝那天在海上才放這個連結 */
  links?: Array<{ t: string; to?: string; href?: string; day?: string }>
  /** say 就是該段原文全文：卡片要整段顯示，不可只摘兩句 */
  full?: boolean
  /** 日記原文：一行都不併、不省略 */
  own?: boolean
  /** 這一段附的圖（附件/…） */
  pics?: string[]
  /** 標題上面那一小行（時段・類別）；沒有就用 chapter */
  cap?: string
  /** 併進這一站的舊站 id，讓舊網址仍停得到 */
  aliases?: string[]
}
/** 一天裡的一個時刻：時段、份量 1–5、小標。海上的浪從這裡長出來 */
export interface SeaDayMoment { s: string; w: number; t: string }
export interface SeaPeriodItem {
  moments?: SeaDayMoment[]
  id: string
  level: TimeLevel
  label: string
  start: string
  end: string
  title: string
  summary?: string
  score?: number | null
  missing?: boolean
  /** 沒有日報，但當天有記下事情：走得到、讀得到那幾件 */
  noted?: boolean
  noReportYet?: boolean
  loading?: boolean
  loadError?: string | null
  detailLoaded?: boolean
  stops?: SeaPeriodStop[]
}
export interface SeaPeriods {
  day?: SeaPeriodItem[]
  week?: SeaPeriodItem[]
  month?: SeaPeriodItem[]
  quarter?: SeaPeriodItem[]
  year?: SeaPeriodItem[]
  dailyScores?: Array<{ d: string; score: number | null }>
}
export interface SeaPlanTask {
  id: string
  title: string
  project: string
  start?: string | null
  due?: string | null
  pct?: number
  case?: string
  href?: string
}
export interface SeaPlanEvent {
  id: string
  time: string
  title: string
  place?: string
  project?: string
  note?: string
}
export interface SeaDoneToday {
  id: string
  title: string
  taskId?: string
  project?: string
  stopId?: string
}
export interface SeaPlan {
  tasks: SeaPlanTask[]
  todayEvents?: SeaPlanEvent[]
  doneToday?: SeaDoneToday[]
  unscheduled?: number
  truncated?: number
  calendarNote?: string
  loadError?: string
}
export interface SeaDim { id: string; t: string; color: string; score: number; figs: Array<[string, string]>; series: Array<[string, number | null]>; /** 今天是哪幾件：[種類, 內容]（只有心智有） */ items?: Array<[string, string]> }
export interface SeaTaiwanPlace {
  id: string
  name: string
  lng: number
  lat: number
  kind: 'food' | 'spot'
  visits?: number
  lastDate?: string
  want?: boolean
  county?: string
  why?: string
  mustTry?: string[]
  rating?: number
  mapUrl?: string
}
export interface SeaTaiwanWork {
  id: string
  title: string
  kind: 'game' | 'movie' | 'series' | 'book' | 'show' | 'other' | 'exhibit' | string
  stars?: number
  quote?: string
  date?: string
}
export interface SeaTaiwanWish {
  id: string
  title: string
  kind: 'game' | 'movie' | 'series' | 'book' | 'show' | 'other' | 'exhibit' | string
  releaseDate?: string
  note?: string
}
export interface SeaTaiwanAbroad {
  id: string
  name: string
  dir: number
  dist: number
  places?: string[]
}
export interface SeaTaiwan {
  places: SeaTaiwanPlace[]
  works: SeaTaiwanWork[]
  wishes: SeaTaiwanWish[]
  abroad?: SeaTaiwanAbroad[]
}
export interface SeaBodyPart {
  name: string
  lastDate?: string
  days?: number
  level?: number
  /** 有逐日紀錄，但最近 60 天都沒練到 */
  over60?: boolean
  note?: string
  sessions28?: number
  moves?: Array<{ date: string; text: string }>
}
export interface SeaBody {
  parts: SeaBodyPart[]
  /** 上週有氧分鐘；沒有週報就沒有這欄 */
  cardio7?: number
  week?: {
    score?: number
    trainingDays?: number
    sets?: number
    steps?: number
    weekStart?: string
    weekEnd?: string
    note?: string[]
  }
}
export interface SeaMoney {
  level: number
  pace?: 'slow' | 'steady' | 'fast' | '慢' | '剛好' | '偏快' | null
  paceNote?: string
  series: Array<[string, number | null]>
}
export interface SeaBond {
  id: string
  days: number
  usual?: number | null
  recent?: string
  lastDate?: string
  muted?: boolean
}
export interface SeaTripStop {
  id: string
  d: string
  tm: string
  t: string
  q: string
  img: string
  lng?: number
  lat?: number
}
export interface SeaTrip {
  id: string
  name: string
  start: string
  end: string
  county?: string
  abroad?: string
  stops: SeaTripStop[]
}
export interface SeaIdeaTie { from: string; quote: string; said: string; at: string; to: Array<{ stop: string; why: string }>; ins: Array<{ id: string; t: string; d: string; why: string }> }
export interface SeaIdea {
  id: string
  t: string
  w: string
  o: string
  b: 'land' | 'open' | 'drop'
  d: string
  f?: string[]
  stage?: string
  /** 價值、難度（1～5） */
  v?: number
  e?: number
  log?: Array<{ d: string; s: string }>
  why?: string
  score?: number
  learned?: string
  /** 併到哪個想法、吸收了哪些想法 */
  merged?: string
  absorbed?: string[]
  mentions?: number
  last?: string
  scoreWhy?: string[]
  /** 想法庫的原始狀態 */
  st?: string
  /** 怎麼來的、會用在業務哪一步、跟哪句心得有關 */
  tie?: SeaIdeaTie
  /** 跟別的想法的關係；ai＝推測的，不是日記寫明 */
  rel?: Array<{ link: string; k: string; id: string; text: string; ai: boolean; ok?: boolean }>
}
export interface SeaHeartRound {
  date: string
  act: string
  text: string
  why: string
}
export interface SeaHeartFace {
  id: string
  name: string
  sub: string
  claim: string
  principles: string[]
  tension: { title?: string; text: string } | null
  rounds: SeaHeartRound[]
  proposal: { id: string; text: string; why: string; tension?: string; v?: 'yes' | 'no' } | null
}
export interface SeaHeartRule {
  id: string
  name: string
  text: string
  use: string
  bridge: string
  tension: string
  rounds: SeaHeartRound[]
}
export type SeaInsightRel = '新想法' | '強化' | '修正' | '推翻'
export interface SeaInsightTie { id: string; k: string; how: string; why: string }
export interface SeaHeartInsight {
  /** 接著以前哪幾則：關係、線上的短句、說明（feed insight-ties；沒有就只看 after） */
  ties?: SeaInsightTie[]
  /** 那天幾點 */
  tm?: string
  /** 接著哪一則想通的、跟誰有關 */
  after?: string
  who?: string[]
  id: string
  d: string
  t: string
  w: string
  rel: SeaInsightRel
  rule?: string
  idea?: string
}
export interface SeaHeartBridge {
  id: string
  /** 使用者判過「說得對」 */
  ok?: boolean
  title: string
  text: string
  ends: string[]
  since: string
}
export interface SeaHeartPull {
  id: string
  /** 使用者判過「說得對」 */
  ok?: boolean
  title?: string
  text: string
  ends: string[]
  since: string
}
export interface SeaHeart {
  faces: SeaHeartFace[]
  rules: SeaHeartRule[]
  insights: SeaHeartInsight[]
  bridges: SeaHeartBridge[]
  pulls: SeaHeartPull[]
}
export interface SeaMaybe {
  id: string
  title: string
  why: string
  idea: string
  step: string
  risk: string
  since: string
  accepted: boolean
  ideaId?: string
  ins?: string
  kb?: { name: string; quote?: string; excerpt?: string; topicId?: string }
  again?: { at: string; reason: string }
}
export interface SeaReturn {
  name: string
  note: string
  chain: string[]
}
export interface SeaMove {
  k: string
  d: string
  q: Array<{ date: string; text: string }>
  /** 不是原話的幾頁（統計、作品、想傳遞的話） */
  pages?: SeaMovePage[]
}
export interface SeaMovePage {
  t: string
  say: string[]
  claims?: Array<{ id: string; text: string; ev: string; v: 'yes' | 'no' | null }>
}
export interface SeaNudge {
  id: string
  name: string
  point: string
  why: string
  star?: string
  at?: string
}
export interface SeaReport {
  title: string
  date: string
  secs: Array<{ t: string; say: string[] }>
}
export interface SeaLife {
  /** 燈塔：這片海怎麼運作的；背景到了才補進來 */
  tower?: SeaTower
  now: string
  src: Record<string, string>
  ideas: SeaIdea[]
  days: Array<{ id: string; t: string; full: string; ph: string[]; mo?: SeaDayMoment[] }>
  weeks: Period[]
  months: Period[]
  periods?: SeaPeriods
  plan?: SeaPlan
  trips: SeaTrip[]
  people: Array<{ id: string; t: string; n: number; last: string; ev: Array<{ d: string; t: string }> }>
  goal: Array<{ d: string; g: string; t: string }>
  stars: Array<{ id: string; t: string; n: number; u: string; w: string; one: string; judge: string[]; h: string | null; /** 每一句落在哪個步驟：句子編號 → 步驟 */ on?: Record<string, string> }>
  reefs: Array<{ id: string; t: string; h: string; pits: string[] }>
  birds: Array<{ id: string; t: string; src: string }>
  dims: { total: number; list: SeaDim[] } | null
  taiwan?: SeaTaiwan
  body?: SeaBody
  money?: SeaMoney
  spend?: SeaSpend
  bonds?: SeaBond[]
  heart?: SeaHeart
  maybes?: SeaMaybe[]
  returns?: SeaReturn[]
  moves?: SeaMove[]
  nudges?: SeaNudge[]
  report?: SeaReport
  /** 第四批（東西與地方）：背景補進來，沒拿到就沒有這一處 */
  cases?: SeaThings['cases']
  reports?: SeaThings['reports']
  years?: SeaThings['years']
  way?: SeaThings['way']
}

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const recs = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRec) : [])
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

const file = (o: Rec): SeaFile => ({ ...(o as unknown as SeaFile), id: str(o.tpl) || str(o.raw) || str(o.href) || str(o.where) || str(o.name), name: str(o.name), kind: str(o.kind), ext: str(o.ext), note: str(o.note) })
const notes = (v: unknown): SeaNote[] => recs(v).map((o) => ({ t: str(o.t), from: str(o.from) }))
const periods = (v: unknown): Period[] => recs(v).map((o) => ({ id: str(o.id), end: str(o.end), t: str(o.t), full: str(o.full) }))
/** 沒整理出短標題的日子，用當天第一句切短句頂著，海面不會空著 */
const words = (ph: string[], first: string): string[] => (ph.length ? ph : first.split(/[，、；：]/).map((x) => x.trim()).filter((x) => x.length >= 2 && x.length <= 14).slice(0, 5))

const fileKey = (f: SeaFile): string => f.id || f.tpl || f.raw || f.href || f.where || f.name

/** feed 的 payload → 海圖與生活兩份；沒有業務就當作還沒有這片海 */
export function parseSeaWorld(raw: unknown): { world: SeaWorldData; life: Omit<SeaLife, 'ideas' | 'src' | 'trips' | 'dims'> } | null {
  if (!isRec(raw) || recs(raw.harbours).length === 0) return null
  const harbours = recs(raw.harbours).map((h): SeaHarbour => {
    const route = isRec(h.route) ? h.route : {}
    const rawStops = recs(route.stops).map((s) => ({
      id: str(s.id), name: str(s.name), kind: str(s.kind), ...(typeof s.x === 'number' ? { x: s.x } : {}), ...(typeof s.y === 'number' ? { y: s.y } : {}),
      how: notes(s.how), watch: notes(s.watch), law: notes(s.law), files: recs(s.files).map(file), heads: strs(s.heads), cases: [],
    }))
    // 拿掉範本碼頭：濾掉 kind==='pier' 的站與碰到它的 edges；pier 上的檔案併進 shelf（去重），再扣掉已在步驟上的
    const pierIds = new Set(rawStops.filter((s) => s.kind === 'pier').map((s) => s.id))
    const pierFiles = rawStops.filter((s) => s.kind === 'pier').flatMap((s) => s.files)
    const stops = rawStops.filter((s) => s.kind !== 'pier')
    const stepFileKeys = new Set<string>()
    for (const s of stops) for (const f of s.files) stepFileKeys.add(fileKey(f))
    const seenShelf = new Set<string>()
    const shelf: SeaFile[] = []
    for (const f of [...recs(h.shelf).map(file), ...pierFiles]) {
      const k = fileKey(f)
      if (!k || seenShelf.has(k) || stepFileKeys.has(k)) continue
      seenShelf.add(k)
      shelf.push(f)
    }
    const edges = (Array.isArray(route.edges) ? route.edges : [])
      .map(strs)
      .filter((e) => e.length >= 2 && !pierIds.has(e[0]!) && !pierIds.has(e[1]!))
      .map((e) => [e[0]!, e[1]!, e[2] ?? ''])
    return {
      id: str(h.id), name: str(h.name), area: str(h.area), x: num(h.x), y: num(h.y), last: str(h.last), cases: strs(h.cases), shelf,
      topics: recs(h.topics).map((t) => ({ id: str(t.id), name: str(t.name), why: str(t.why), updated: str(t.updated), docs: num(t.docs) })),
      route: { stops, edges },
    }
  })
  const ids = new Set(harbours.map((h) => h.id))
  const voyages = recs(raw.voyages).filter((v) => ids.has(str(v.harbour))).map((v): SeaVoyage => ({
    name: str(v.name), harbour: str(v.harbour), also: strs(v.also).filter((x) => ids.has(x)), events: num(v.events), ref: num(v.ref), undated: num(v.undated),
    legs: recs(v.legs).map((g) => ({ stop: str(g.stop) || null, items: recs(g.items).map((i) => ({ d: str(i.d), t: str(i.t) })) })),
    from: str(v.from) || null, to: str(v.to) || null, at: str(v.at) || null,
  }))
  const visits: Record<string, number> = {}
  for (const [k, v] of Object.entries(isRec(raw.visits) ? raw.visits : {})) visits[k] = num(v)
  const today = str(raw.today)
  return {
    world: { today, harbours, links: (Array.isArray(raw.links) ? raw.links : []).map(strs).filter((l) => ids.has(l[0] ?? '') && ids.has(l[1] ?? '')), voyages, visits },
    life: {
      now: today,
      days: recs(raw.days).map((d) => ({ id: str(d.id), t: str(d.t), full: str(d.full), ph: words(strs(d.ph), str(d.t)), ...(Array.isArray(d.mo) && d.mo.length ? { mo: recs(d.mo).map((m) => ({ s: str(m.s), w: Math.max(1, Math.min(5, num(m.w))), t: str(m.t) })).filter((m) => m.t) } : {}) })),
      weeks: periods(raw.weeks), months: periods(raw.months),
      people: recs(raw.people)
        .map((p) => ({ id: str(p.id), t: str(p.t), n: num(p.n), last: str(p.last), ev: recs(p.ev).map((e) => ({ d: str(e.d), t: str(e.t) })) }))
        .filter((p) => !isSelf(p.id) && !isSelf(p.t)),
      goal: recs(raw.goals).map((g) => ({ d: str(g.d), g: str(g.g), t: str(g.t) })),
      stars: recs(raw.stars).map((s) => ({ id: str(s.id), t: str(s.t), n: num(s.n), u: str(s.u), w: str(s.w), one: str(s.one), judge: strs(s.judge), h: ids.has(str(s.h)) ? str(s.h) : null })),
      reefs: recs(raw.reefs).filter((r) => ids.has(str(r.h)) && strs(r.pits).length > 0).map((r) => ({ id: str(r.id), t: str(r.t), h: str(r.h), pits: strs(r.pits) })),
      birds: recs(raw.birds).map((b) => ({ id: str(b.id), t: str(b.t), src: str(b.src) })),
    },
  }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/
/** 想法：有出生日的才站得上海面；歸不了類的另放一格 */
export function ideasOf(p: ThoughtPayload | null): Pick<SeaLife, 'ideas' | 'src'> {
  const src: Record<string, string> = Object.fromEntries((p?.sources ?? []).map((x) => [x.k, x.name]))
  const ideas = (p?.ideas ?? []).filter((i) => ISO.test(i.born)).map((i): SeaIdea => {
    const f = Array.isArray(i.f) ? i.f.filter((x): x is string => typeof x === 'string' && x !== '') : []
    return {
      id: i.id,
      t: i.t,
      w: i.w,
      o: i.o in src ? i.o : 'Z',
      b: i.b === 'land' || i.b === 'drop' ? i.b : 'open',
      d: i.born,
      ...(f.length > 0 ? { f } : {}),
    }
  })
  return { ideas, src: { ...src, Z: '還沒歸類' } }
}

const quote = (s: string): string => /(?:使用者原話|使用者訊息原文|使用者訊息)[^「\n]{0,8}「([^」]+)」/.exec(s)?.[1]?.trim() ?? ''
/** 照片合成一張貼圖，再多顯示卡放不下；最近的旅途優先 */
const MAX_PHOTOS = 90
/** 遊記：每一筆有照片的紀錄立一張在水上；同一張照片只立一次。有 places 時補上座標與縣市／離島歸屬 */
export function tripsOf(trips: readonly Trip[], places: readonly FoodPlace[] = []): SeaLife['trips'] {
  const byId = new Map(places.map((p) => [p.id, p]))
  let left = MAX_PHOTOS
  return trips.filter((t) => t.status !== 'planned').sort((a, b) => b.start.localeCompare(a.start)).map((t) => {
    const seen = new Set<string>(), stops: SeaLife['trips'][number]['stops'] = []
    let county: string | undefined = normalizeCounty(t.area)
    let abroad: string | undefined
    const allTripPlaces: FoodPlace[] = []
    for (const pid of t.placeIds) { const p = byId.get(pid); if (p) allTripPlaces.push(p) }
    for (const day of t.days) {
      const dayTwPlaces: Array<{ lng: number; lat: number; p: FoodPlace }> = []
      for (const pid of day.placeIds) {
        const p = byId.get(pid)
        if (!p) continue
        allTripPlaces.push(p)
        if (typeof p.lng === 'number' && typeof p.lat === 'number' && Number.isFinite(p.lng) && Number.isFinite(p.lat)) {
          if (inTaiwanTerrain(p.lng, p.lat)) dayTwPlaces.push({ lng: p.lng, lat: p.lat, p })
          else if (!abroad) abroad = abroadIdOf(p.area || t.area)
        }
      }
      const dayEntries: Array<{ e: Trip['days'][number]['entries'][number]; url: string }> = []
      for (const e of day.entries) {
        const url = e.photos.find((p) => !seen.has(p.url))?.url
        if (!url || left <= 0 || /保險箱|密碼/.test(e.text)) continue
        seen.add(url)
        left--
        dayEntries.push({ e, url })
      }
      const m = dayEntries.length
      const k = dayTwPlaces.length
      for (let idx = 0; idx < m; idx++) {
        const { e, url } = dayEntries[idx]!
        const first = e.text.split('\n')[0] ?? ''
        const head = first.replace(/^\d{4}-\d{2}-\d{2}\s*/, '').replace(/（[^）]*）/g, '').replace(/[*_`#]/g, ''), cut = head.split(/\s*[—–]\s*/)
        const coord = k > 0 ? dayTwPlaces[Math.min(k - 1, Math.floor((idx * k) / Math.max(1, m)))] : undefined
        stops.push({
          id: `${t.id}-${stops.length}`,
          d: day.date,
          tm: e.time,
          t: (cut.length > 1 ? cut.slice(1).join(' ') : head).trim().slice(0, 26) || day.title || t.name,
          q: quote(e.text),
          img: url,
          ...(coord ? { lng: coord.lng, lat: coord.lat } : {}),
        })
      }
    }
    if (!county) {
      for (const p of allTripPlaces) {
        const c = normalizeCounty(p.area)
        if (c) { county = c; break }
      }
    }
    if (!abroad && !county && t.area) {
      // 沒對應到台灣縣市但有寫地區時，視為外島／海外
      const hasTwCoord = allTripPlaces.some((p) => typeof p.lng === 'number' && typeof p.lat === 'number' && inTaiwanTerrain(p.lng, p.lat))
      if (!hasTwCoord) abroad = abroadIdOf(t.area)
    }
    return { id: t.id, name: t.name, start: t.start, end: t.end, ...(county ? { county } : {}), ...(abroad ? { abroad } : {}), stops }
  }).filter((t) => t.stops.length > 0)
}

/** 六維：分數、關鍵數字（心智是今天幾件與四項）、90 天走勢；任何一個面向缺分數或走勢太短就不立那座山 */
export function dimsOf(summaries: readonly DashboardSummary[], history: readonly HappinessHistoryPoint[]): SeaLife['dims'] {
  const of = (id: string): Rec | null => { const d = summaries.find((s) => s.subsystemId === id)?.data; return isRec(d) ? d : null }
  const hhi = of('hhi')
  if (!hhi) return null
  const days = history.slice(-90) as Array<HappinessHistoryPoint & { components?: Record<string, number | null> }>
  const list = DIMENSIONS.flatMap((d): SeaDim[] => {
    const score = hhi[d.scoreKey]
    const series = days.map((p): [string, number | null] => { const v = p.components?.[d.key]; return [p.date, typeof v === 'number' ? v : null] })
    if (typeof score !== 'number' || series.filter((x) => x[1] !== null).length < 8) return []
    const figs = (factsOf(d.key, d.subsystemId ? of(d.subsystemId) : null, hhi)?.figs ?? []).filter((f) => f.value !== '—').slice(0, d.key === 'mind' ? 5 : d.key === 'travel' ? 4 : 3).map((f): [string, string] => [f.label, f.value])
    const items = d.key === 'mind' ? mindItems(hhi) : []
    return [{ id: d.key, t: d.label, color: d.color, score, figs, series, ...(items.length ? { items } : {}) }]
  })
  const total = hhi.displayedScore
  return list.length ? { total: Math.round(num(total)), list } : null
}

