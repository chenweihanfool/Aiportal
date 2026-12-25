// 戰情室兩塊格子的補充指標（5.1.0，使用者 2026-12-14「照建議做，四格都加」）：
// 關係網路補「概念・方法」「待認領事件」，知識庫體檢補「人際關係」「最冷的進行中案件」。
// 全部從既有 /api/hermes-graph 反推，不碰 React／DOM／網路。
import type { HermesGraphData } from './hermesGraphApi'

type Graph = NonNullable<HermesGraphData['graph']>
type Metrics = NonNullable<HermesGraphData['metrics']>

export interface ExtraCell { label: string; value: string; sub: string | null; tone: 'warn' | 'dim' | null }

const DAY = 86_400_000
export const STALE_CASE_DAYS = 30

/** 台北日期 YYYY-MM-DD */
function taipeiDate(nowMs: number): string {
  return new Date(nowMs + 8 * 3600_000).toISOString().slice(0, 10)
}
const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY)
const isDate = (s: string | null | undefined): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.slice(0, 10)) && Number.isFinite(Date.parse(`${s.slice(0, 10)}T00:00:00Z`))

/** 概念・方法：已晉升（≥2 事件）的總數，候選另計；舊版接口沒有欄位時顯示 — */
export function abstractionCell(m: Metrics | null | undefined): ExtraCell {
  const c = m?.conceptsCount, me = m?.methodsCount
  if (typeof c !== 'number' || typeof me !== 'number') return { label: '概念・方法', value: '—', sub: '接口還沒有這兩個欄位', tone: 'dim' }
  const cand = (m?.candidateConceptsCount ?? 0) + (m?.candidateMethodsCount ?? 0)
  return { label: '概念・方法', value: String(c + me), sub: `概念 ${c}・方法 ${me}・候選 ${cand}`, tone: null }
}

export interface OrphanEvent { id: string; date: string; title: string }

/** 待認領事件＝沒有任何人物、也沒有案件（與後端 trueOrphanEventRatioPct 同一定義），新的在前 */
export function orphanEvents(g: Graph | null | undefined): OrphanEvent[] {
  if (!g) return []
  const withPerson = new Set([...g.edges.map(e => e.eventId), ...(g.selfEventIds ?? [])])
  const withCase = new Set(g.caseEdges.map(e => e.eventId))
  return g.events
    .filter(ev => !withPerson.has(ev.id) && !withCase.has(ev.id) && !(typeof ev.case === 'string' && ev.case.length > 0))
    .map(ev => ({ id: ev.id, date: ev.date ?? '', title: ev.title }))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.id.localeCompare(b.id))
}

export function orphanCell(list: OrphanEvent[], total: number): ExtraCell {
  if (total === 0) return { label: '待認領事件', value: '—', sub: null, tone: 'dim' }
  return { label: '待認領事件', value: String(list.length), sub: list.length === 0 ? '每件都有人或案件' : '沒人物也沒案件・點開清單', tone: null }
}

/** 人際關係：人對人的關係條數，加上牽涉幾個人 */
export function relationsCell(m: Metrics | null | undefined, g: Graph | null | undefined): ExtraCell {
  const n = typeof m?.personRelationsCount === 'number' ? m.personRelationsCount : g ? g.personRelations.length : null
  if (n === null) return { label: '人際關係', value: '—', sub: null, tone: 'dim' }
  const people = new Set<string>()
  for (const r of g?.personRelations ?? []) { people.add(r.from); people.add(r.to) }
  return { label: '人際關係', value: String(n), sub: people.size > 0 ? `牽涉 ${people.size} 人` : null, tone: null }
}

/** 與後端 isActiveCase 同規則：status 缺漏視為 active，taskState 標「已結案」的不算 */
export const isActiveCaseNode = (c: Graph['cases'][number]) => (c.status ?? 'active') === 'active' && c.taskState !== '已結案'

export interface StaleCase { name: string; lastDate: string; days: number }

/** 進行中案件依「最後一個有日期的事件」排序，最久沒動的在前；沒有任何有日期事件的案件不列入 */
export function staleActiveCases(g: Graph | null | undefined, nowMs: number): StaleCase[] {
  if (!g) return []
  const last = new Map<string, string>()
  const byId = new Map(g.events.map(ev => [ev.id, ev]))
  const bump = (name: string, d: string | undefined) => {
    if (!isDate(d)) return
    const day = d.slice(0, 10)
    if ((last.get(name) ?? '') < day) last.set(name, day)
  }
  for (const ev of g.events) if (typeof ev.case === 'string' && ev.case) bump(ev.case, ev.date)
  for (const e of g.caseEdges) bump(e.case, byId.get(e.eventId)?.date)
  const today = taipeiDate(nowMs)
  return g.cases
    .filter(isActiveCaseNode)
    .flatMap(c => { const d = last.get(c.name); return d ? [{ name: c.name, lastDate: d, days: Math.max(0, dayDiff(d, today)) }] : [] })
    .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name))
}

export function staleCaseCell(list: StaleCase[], hasGraph: boolean): ExtraCell {
  const top = list[0]
  if (!hasGraph || !top) return { label: '最冷的進行中案件', value: '—', sub: hasGraph ? '沒有進行中的案件' : null, tone: 'dim' }
  const cold = list.filter(c => c.days >= STALE_CASE_DAYS).length
  return {
    label: '最冷的進行中案件',
    value: `${top.days} 天`,
    sub: `${top.name}${cold > 1 ? `・≥${STALE_CASE_DAYS} 天沒動 ${cold} 件` : ''}`,
    tone: top.days >= STALE_CASE_DAYS ? 'warn' : null,
  }
}
