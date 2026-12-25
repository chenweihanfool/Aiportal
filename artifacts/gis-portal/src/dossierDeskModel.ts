// 卷宗「案件桌」的純邏輯（F1 首頁、F2 案件頁；T2 知識頁共用 topicsForCase）。
// 不碰 React／DOM／網路／localStorage：今天日期、lastVisit、結案覆寫表一律由參數傳入。
import type { GraphIndex } from './graphInsights'
import { plainWikilinks, relatedRanked, type DossierKind } from './dossier'
import { sortNewestFirst, toTimelineRow, type TimelineRow } from './nodeTimeline'
import type { Topic } from './knowledgeViewModel'
import { isSelf } from './selfModel'

export type CaseDomain = 'work' | 'life' | 'system'
export type StatusOverrides = Map<string, 'closed' | 'active'>

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86400000
const MOVING_DAYS = 30
const COLD_DAYS = 60
const MOVING_MAX = 12
const COLD_MAX = 8
const SINCE_FALLBACK_DAYS = 14
const NOW_CLIP = 90

const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`)
/** YYYY-MM-DD 加減天數 */
export const addDays = (d: string, n: number): string => new Date(toMs(d) + n * DAY_MS).toISOString().slice(0, 10)
/** a − b 的天數（YYYY-MM-DD） */
export const diffDays = (a: string, b: string): number => Math.round((toMs(a) - toMs(b)) / DAY_MS)

/** 截斷成最多 n 字（含「…」） */
export function clipText(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s
}

const hubKeyOf = (kind: DossierKind, name: string) => `${kind === 'person' ? 'p' : kind === 'case' ? 'c' : 'o'}:${name}`

/** 案件事件（只含圖譜裡找得到的） */
function caseEventNodes(index: GraphIndex, caseName: string) {
  return Array.from(new Set(index.caseEvents.get(caseName) ?? []))
    .map(id => index.eventById.get(id))
    .filter((e): e is NonNullable<typeof e> => !!e)
}

/** 案件領域：事件 domain 多數決，平手 work > life > system；整案都沒有 domain＝null */
export function caseDomain(index: GraphIndex, caseName: string): CaseDomain | null {
  const n: Record<CaseDomain, number> = { work: 0, life: 0, system: 0 }
  for (const e of caseEventNodes(index, caseName)) {
    if (e.domain === 'work' || e.domain === 'life' || e.domain === 'system') n[e.domain] += 1
  }
  let best: CaseDomain | null = null
  for (const d of ['work', 'life', 'system'] as const) {
    if (n[d] > 0 && (best === null || n[d] > n[best])) best = d
  }
  return best
}

/** 現況一句（完整、不截斷）：L5 評價 → 最新敘事第一句 → 統計句 */
function nowSentenceOf(index: GraphIndex, kind: DossierKind, name: string): string {
  const key = hubKeyOf(kind, name)
  const a = index.currentAssessmentByHub.get(key)
  const aText = a ? plainWikilinks(a.text).trim() : ''
  if (aText) return aText
  const latest = [...(index.narrativesByHub.get(key) ?? [])].sort((x, y) => y.date.localeCompare(x.date))[0]
  const nText = latest ? plainWikilinks(latest.text).trim() : ''
  if (nText) {
    const i = nText.indexOf('。')
    return (i >= 0 ? nText.slice(0, i + 1) : nText).trim()
  }
  const ids = kind === 'person' ? [...(index.personEvents.get(name) ?? [])]
    : kind === 'case' ? (index.caseEvents.get(name) ?? [])
    : (index.objectEvents.get(name) ?? [])
  const evs = Array.from(new Set(ids)).filter(id => index.eventById.has(id))
  if (kind === 'case') return `共 ${evs.length} 件事件`
  const last = evs.map(id => index.eventById.get(id)!.date).filter(d => DATE_RE.test(d)).sort().pop()
  return `共 ${evs.length} 件事件${last ? `，最近 ${last}` : ''}`
}

export function caseNowSentence(index: GraphIndex, caseName: string): string {
  return nowSentenceOf(index, 'case', caseName)
}

/** 人物／物件的現況句（優先序同案件） */
export function entityNowSentence(index: GraphIndex, kind: DossierKind, name: string): string {
  return nowSentenceOf(index, kind, name)
}

/** 已結案：覆寫表優先；沒有覆寫時看 graph 的 status／任務系統標記 */
export function isClosed(index: GraphIndex, caseName: string, overrides: StatusOverrides): boolean {
  const o = overrides.get(caseName)
  if (o) return o === 'closed'
  return index.caseStatus.get(caseName) === 'closed' || index.caseTaskState.get(caseName) === '已結案'
}

/** 還標進行中（可列冷掉）：未結案，且（覆寫 active，或 graph status 是 active／缺值）。woven 等其他值不列。 */
export function isColdCandidate(index: GraphIndex, caseName: string, overrides: StatusOverrides): boolean {
  if (isClosed(index, caseName, overrides)) return false
  const o = overrides.get(caseName)
  if (o === 'active') return true
  const s = index.caseStatus.get(caseName)
  return s === undefined || s === null || s === 'active'
}

/** 每週事件數，由舊到新；最後一格＝含 today 的那 7 天（today 往回 0–6 天）。日期不明或未來的事件略過。 */
export function weeklyCounts(dates: string[], today: string, weeks: number): number[] {
  const out = new Array<number>(Math.max(0, weeks)).fill(0)
  for (const d of dates) {
    if (!DATE_RE.test(d)) continue
    const diff = diffDays(today, d)
    if (diff < 0) continue
    const idx = weeks - 1 - Math.floor(diff / 7)
    if (idx >= 0 && idx < weeks) out[idx] += 1
  }
  return out
}

/** 這案用得到的知識：topic.sources 中 case===案名 的筆數＝命中數（多到少，同數依 updated 新到舊、再名稱）；hits=0 不列。T2 共用，簽名勿改。 */
export function topicsForCase(topics: Topic[], caseName: string, max: number): Array<{ topic: Topic; hits: number }> {
  const out: Array<{ topic: Topic; hits: number }> = []
  for (const t of topics) {
    const hits = t.sources.filter(s => s.case === caseName).length
    if (hits > 0) out.push({ topic: t, hits })
  }
  return out
    .sort((a, b) => b.hits - a.hits || (b.topic.updated ?? '').localeCompare(a.topic.updated ?? '') || a.topic.name.localeCompare(b.topic.name))
    .slice(0, max)
}

/** 這人相關的知識：該人參與事件所屬案件的 topicsForCase 合併（命中數加總）去重 */
export function topicsForPerson(index: GraphIndex, topics: Topic[], personName: string, max: number): Array<{ topic: Topic; hits: number }> {
  const cases = relatedRanked(index, 'person', personName, Number.MAX_SAFE_INTEGER).filter(r => r.kind === 'case')
  const merged = new Map<string, { topic: Topic; hits: number }>()
  for (const c of cases) {
    for (const r of topicsForCase(topics, c.name, Number.MAX_SAFE_INTEGER)) {
      const cur = merged.get(r.topic.id)
      if (cur) cur.hits += r.hits
      else merged.set(r.topic.id, { topic: r.topic, hits: r.hits })
    }
  }
  return [...merged.values()]
    .sort((a, b) => b.hits - a.hits || (b.topic.updated ?? '').localeCompare(a.topic.updated ?? '') || a.topic.name.localeCompare(b.topic.name))
    .slice(0, max)
}

export interface DeskCard {
  name: string
  domain: CaseDomain | null
  /** 自 baseline 之後（date > baseline）的事件數 */
  newCount: number
  /** 現況句，已截 90 字 */
  now: string
  lastDate: string
  daysAgo: number
  total: number
  /** 近 10 週每週事件數，由舊到新 */
  weeks: number[]
  topics: Array<{ id: string; name: string }>
}

export interface Desk {
  since: { firstVisit: boolean; baseline: string; activeCases: number; newEvents: number; coldCount: number }
  moving: DeskCard[]
  system: DeskCard[]
  reopened: DeskCard[]
  cold: Array<{ name: string; lastDate: string; total: number }>
  /** 冷掉候選的完整筆數（cold 最多列 8 筆） */
  coldAll: number
  fallback: DeskCard[]
}

/** keptAt：案名 → 最近一次按「還在跑」的日期（YYYY-MM-DD）。冷掉以「最近事件日」與它較晚者起算 60 天，按過保留就不會馬上又冒出來。 */
export interface DeskOptions { today: string; lastVisit: string | null; overrides: StatusOverrides; keptAt?: ReadonlyMap<string, string> }

/** 組出卷宗首頁（案件桌）的全部資料 */
export function buildDesk(index: GraphIndex, topics: Topic[], opts: DeskOptions): Desk {
  const { today, lastVisit, overrides } = opts
  const firstVisit = !lastVisit || !DATE_RE.test(lastVisit)
  const baseline = firstVisit ? addDays(today, -SINCE_FALLBACK_DAYS) : (lastVisit as string)

  interface Row { name: string; dates: string[]; total: number; lastDate: string }
  const rows: Row[] = []
  let activeCases = 0
  let newEvents = 0
  for (const name of index.caseEvents.keys()) {
    const evs = caseEventNodes(index, name)
    const dates = evs.map(e => e.date).filter(d => DATE_RE.test(d))
    const fresh = dates.filter(d => d > baseline).length
    if (fresh > 0) { activeCases += 1; newEvents += fresh }
    if (dates.length === 0) continue
    rows.push({ name, dates, total: evs.length, lastDate: dates.reduce((m, d) => (d > m ? d : m), '') })
  }

  const card = (r: Row): DeskCard => ({
    name: r.name,
    domain: caseDomain(index, r.name),
    newCount: r.dates.filter(d => d > baseline).length,
    now: clipText(caseNowSentence(index, r.name), NOW_CLIP),
    lastDate: r.lastDate,
    daysAgo: Math.max(0, diffDays(today, r.lastDate)),
    total: r.total,
    weeks: weeklyCounts(r.dates, today, 10),
    topics: topicsForCase(topics, r.name, 2).map(x => ({ id: x.topic.id, name: x.topic.name })),
  })
  const byRecent = (a: Row, b: Row) => b.lastDate.localeCompare(a.lastDate) || b.total - a.total || a.name.localeCompare(b.name)

  const movingRows: Row[] = []
  const systemRows: Row[] = []
  const reopenedRows: Row[] = []
  for (const r of [...rows].sort(byRecent)) {
    if (isClosed(index, r.name, overrides)) {
      if (r.dates.some(d => d > baseline)) reopenedRows.push(r)
      continue
    }
    if (diffDays(today, r.lastDate) > MOVING_DAYS) continue
    if (caseDomain(index, r.name) === 'system') systemRows.push(r)
    else movingRows.push(r)
  }

  const coldRows = rows
    .filter(r => {
      const kept = opts.keptAt?.get(r.name) ?? ''
      const since = kept > r.lastDate ? kept : r.lastDate
      return isColdCandidate(index, r.name, overrides) && diffDays(today, since) > COLD_DAYS
    })
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name))
  const cold = coldRows.slice(0, COLD_MAX).map(r => ({ name: r.name, lastDate: r.lastDate, total: r.total }))

  const fallback = movingRows.length === 0 && systemRows.length === 0
    ? [...rows].sort(byRecent).slice(0, 5).map(card)
    : []

  return {
    since: { firstVisit, baseline, activeCases, newEvents, coldCount: cold.length },
    moving: movingRows.slice(0, MOVING_MAX).map(card),
    system: systemRows.map(card),
    reopened: reopenedRows.map(card),
    cold,
    coldAll: coldRows.length,
    fallback,
  }
}

/** 搜尋案名、人名（包含 q，不分大小寫、去頭尾空白）；案件在前，各依名稱，最多 20 筆 */
export function searchDesk(index: GraphIndex, q: string): Array<{ kind: 'case' | 'person'; name: string }> {
  const needle = q.trim().toLowerCase()
  if (!needle) return []
  const hit = (n: string) => n.toLowerCase().includes(needle)
  const cases = [...new Set([...index.caseEvents.keys(), ...index.caseStatus.keys()])].filter(hit).sort((a, b) => a.localeCompare(b))
  const people = [...index.personEvents.keys()].filter(hit).sort((a, b) => a.localeCompare(b))
  return [
    ...cases.map(name => ({ kind: 'case' as const, name })),
    ...people.map(name => ({ kind: 'person' as const, name })),
  ].slice(0, 20)
}

export interface DossierHero {
  closed: boolean
  daysAgo: number | null
  /** 現況句（不截） */
  now: string
  events: number
  people: number
  lastDate: string | null
  /** 最近 4 件，新到舊 */
  recent: TimelineRow[]
  /** 近 12 週每週事件數，由舊到新 */
  weeks: number[]
  /** 共同事件最多的人（前 6，不含本人） */
  collaborators: string[]
}

/** 案件頁／人物頁／物件頁 hero 所需資料 */
export function dossierHero(index: GraphIndex, kind: DossierKind, name: string, overrides: StatusOverrides, today: string): DossierHero {
  const ids = Array.from(new Set(
    kind === 'person' ? [...(index.personEvents.get(name) ?? [])]
      : kind === 'case' ? (index.caseEvents.get(name) ?? [])
      : (index.objectEvents.get(name) ?? []),
  )).filter(id => index.eventById.has(id))
  const rowsAll = ids.map(id => toTimelineRow(index.eventById.get(id)!))
  const dates = rowsAll.map(r => r.date).filter(d => DATE_RE.test(d))
  const lastDate = dates.length ? dates.reduce((m, d) => (d > m ? d : m), '') : null
  const rel = relatedRanked(index, kind, name, Number.MAX_SAFE_INTEGER).filter(r => r.kind === 'person')
  return {
    closed: kind === 'case' ? isClosed(index, name, overrides) : false,
    daysAgo: lastDate ? Math.max(0, diffDays(today, lastDate)) : null,
    now: nowSentenceOf(index, kind, name),
    events: ids.length,
    people: rel.length,
    lastDate,
    recent: sortNewestFirst(rowsAll).slice(0, 4),
    weeks: weeklyCounts(dates, today, 12),
    collaborators: rel.filter(r => !isSelf(r.name)).slice(0, 6).map(r => r.name),
  }
}

export const caseHero = (index: GraphIndex, caseName: string, overrides: StatusOverrides, today: string): DossierHero =>
  dossierHero(index, 'case', caseName, overrides, today)
