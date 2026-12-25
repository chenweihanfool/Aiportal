// 一片海的資料：把 feed sea-world、想法（feed thought-context）、遊記、六維整理成引擎要的形狀。純邏輯，抓資料在 seaApi.ts。
import { DIMENSIONS } from '../dimensions'
import { factsOf } from '../dimFacts'
import type { DashboardSummary, HappinessHistoryPoint } from '../portalApi'
import type { ThoughtPayload } from '../thoughtModel'
import type { Trip } from '../tripsApi'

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
  links?: Array<{ t: string; to: string }>
}
export interface SeaPeriodItem {
  id: string
  level: TimeLevel
  label: string
  start: string
  end: string
  title: string
  summary?: string
  score?: number | null
  missing?: boolean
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
export interface SeaDim { id: string; t: string; color: string; score: number; figs: Array<[string, string]>; series: Array<[string, number | null]> }
export interface SeaLife {
  now: string
  src: Record<string, string>
  ideas: Array<{ id: string; t: string; w: string; o: string; b: 'land' | 'open' | 'drop'; d: string }>
  days: Array<{ id: string; t: string; full: string; ph: string[] }>
  weeks: Period[]
  months: Period[]
  periods?: SeaPeriods
  plan?: SeaPlan
  trips: Array<{ id: string; name: string; start: string; end: string; stops: Array<{ id: string; d: string; tm: string; t: string; q: string; img: string }> }>
  people: Array<{ id: string; t: string; n: number; last: string; ev: Array<{ d: string; t: string }> }>
  goal: Array<{ d: string; g: string; t: string }>
  stars: Array<{ id: string; t: string; n: number; u: string; w: string; one: string; judge: string[]; h: string | null }>
  reefs: Array<{ id: string; t: string; h: string; pits: string[] }>
  birds: Array<{ id: string; t: string; src: string }>
  dims: { total: number; list: SeaDim[] } | null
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

/** feed 的 payload → 海圖與生活兩份；沒有業務就當作還沒有這片海 */
export function parseSeaWorld(raw: unknown): { world: SeaWorldData; life: Omit<SeaLife, 'ideas' | 'src' | 'trips' | 'dims'> } | null {
  if (!isRec(raw) || recs(raw.harbours).length === 0) return null
  const harbours = recs(raw.harbours).map((h): SeaHarbour => {
    const route = isRec(h.route) ? h.route : {}
    return {
      id: str(h.id), name: str(h.name), area: str(h.area), x: num(h.x), y: num(h.y), last: str(h.last), cases: strs(h.cases), shelf: recs(h.shelf).map(file),
      topics: recs(h.topics).map((t) => ({ id: str(t.id), name: str(t.name), why: str(t.why), updated: str(t.updated), docs: num(t.docs) })),
      route: {
        stops: recs(route.stops).map((s) => ({
          id: str(s.id), name: str(s.name), kind: str(s.kind), ...(typeof s.x === 'number' ? { x: s.x } : {}), ...(typeof s.y === 'number' ? { y: s.y } : {}),
          how: notes(s.how), watch: notes(s.watch), law: notes(s.law), files: recs(s.files).map(file), heads: strs(s.heads), cases: [],
        })),
        edges: (Array.isArray(route.edges) ? route.edges : []).map(strs).filter((e) => e.length >= 2).map((e) => [e[0]!, e[1]!, e[2] ?? '']),
      },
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
      days: recs(raw.days).map((d) => ({ id: str(d.id), t: str(d.t), full: str(d.full), ph: words(strs(d.ph), str(d.t)) })),
      weeks: periods(raw.weeks), months: periods(raw.months),
      people: recs(raw.people).map((p) => ({ id: str(p.id), t: str(p.t), n: num(p.n), last: str(p.last), ev: recs(p.ev).map((e) => ({ d: str(e.d), t: str(e.t) })) })),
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
  const ideas = (p?.ideas ?? []).filter((i) => ISO.test(i.born)).map((i) => ({ id: i.id, t: i.t, w: i.w, o: i.o in src ? i.o : 'Z', b: i.b === 'land' || i.b === 'drop' ? i.b : 'open' as const, d: i.born }))
  return { ideas, src: { ...src, Z: '還沒歸類' } }
}

const quote = (s: string): string => /(?:使用者原話|使用者訊息原文|使用者訊息)[^「\n]{0,8}「([^」]+)」/.exec(s)?.[1]?.trim() ?? ''
/** 照片合成一張貼圖，再多顯示卡放不下；最近的旅途優先 */
const MAX_PHOTOS = 90
/** 遊記：每一筆有照片的紀錄立一張在水上；同一張照片只立一次 */
export function tripsOf(trips: readonly Trip[]): SeaLife['trips'] {
  let left = MAX_PHOTOS
  return trips.filter((t) => t.status !== 'planned').sort((a, b) => (a.start < b.start ? 1 : -1)).map((t) => {
    const seen = new Set<string>(), stops: SeaLife['trips'][number]['stops'] = []
    for (const day of t.days) for (const e of day.entries) {
      const first = e.text.split('\n')[0] ?? '', url = e.photos.find((p) => !seen.has(p.url))?.url
      if (!url || left <= 0 || /保險箱|密碼/.test(e.text)) continue
      seen.add(url)
      left--
      const head = first.replace(/^\d{4}-\d{2}-\d{2}\s*/, '').replace(/（[^）]*）/g, '').replace(/[*_`#]/g, ''), cut = head.split(/\s*[—–]\s*/)
      stops.push({ id: `${t.id}-${stops.length}`, d: day.date, tm: e.time, t: (cut.length > 1 ? cut.slice(1).join(' ') : head).trim().slice(0, 26) || day.title || t.name, q: quote(e.text), img: url })
    }
    return { id: t.id, name: t.name, start: t.start, end: t.end, stops }
  }).filter((t) => t.stops.length > 0)
}

/** 六維：分數、三個關鍵數字、90 天走勢；任何一個面向缺分數或走勢太短就不立那座山 */
export function dimsOf(summaries: readonly DashboardSummary[], history: readonly HappinessHistoryPoint[]): SeaLife['dims'] {
  const of = (id: string): Rec | null => { const d = summaries.find((s) => s.subsystemId === id)?.data; return isRec(d) ? d : null }
  const hhi = of('hhi')
  if (!hhi) return null
  const days = history.slice(-90) as Array<HappinessHistoryPoint & { components?: Record<string, number | null> }>
  const list = DIMENSIONS.flatMap((d): SeaDim[] => {
    const score = hhi[d.scoreKey]
    const series = days.map((p): [string, number | null] => { const v = p.components?.[d.key]; return [p.date, typeof v === 'number' ? v : null] })
    if (typeof score !== 'number' || series.filter((x) => x[1] !== null).length < 8) return []
    const figs = (factsOf(d.key, d.subsystemId ? of(d.subsystemId) : null, hhi)?.figs ?? []).filter((f) => f.value !== '—').slice(0, 3).map((f): [string, string] => [f.label, f.value])
    return [{ id: d.key, t: d.label, color: d.color, score, figs, series }]
  })
  const total = hhi.displayedScore
  return list.length ? { total: Math.round(num(total)), list } : null
}

/** 這一件的完整內容頁 */
export function fullPageOf(t: { place: string; id: string; star?: boolean; reef?: boolean; bird?: boolean; trip?: { id: string }; raw: { id: string } }): { text: string; hash: string } | null {
  const id = encodeURIComponent(t.raw.id)
  if (t.star || t.reef) return { text: '看完整知識頁 ›', hash: `#knowledge/${id}` }
  if (t.bird) return null
  if (t.place === 'ideas') return { text: '到想法庫看 ›', hash: `#ideas/${id}` }
  // 週的代號：知識庫檔名是「2026-第52週」，報告頁用「2026-W52」
  const week = /^(\d{4})-第(\d+)週$/.exec(t.raw.id)
  if (t.place === 'days' && week) return { text: '看這週的週報 ›', hash: `#time/week/${week[1]}-W${week[2]!.padStart(2, '0')}` }
  if (t.place === 'days') return { text: ISO.test(t.raw.id) ? '看這天的日報 ›' : '看這個月的月報 ›', hash: `#time/${ISO.test(t.raw.id) ? 'day' : 'month'}/${id}` }
  if (t.place === 'trips' && t.trip) return { text: '看整趟遊記 ›', hash: `#trips/${encodeURIComponent(t.trip.id)}` }
  if (t.place === 'people') return { text: '看往來的每件事 ›', hash: `#dossier/person/${id}` }
  if (t.place === 'dims') return { text: '看這個面向的全部 ›', hash: `#dim/${id}` }
  return null
}
