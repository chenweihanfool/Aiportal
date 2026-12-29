// 找東西（7.6.0）：後端的搜尋結果 → 水面上的一件件。純函式；引用的字照後端給的，不改寫。
import { cleanSnippet, isDiaryDate, kindLabel, type SearchHit, type SearchKind, type SearchPreview, type SearchResponse } from '../omniSearchModel'
import type { SeaCase } from './seaThingData'

/** 內文還沒抓的那幾種：讀到的時候才去拿全文 */
export interface SeaHitDoc { kind: SearchKind; id: string }
export interface SeaHit { id: string; kind: string; kindT: string; d: string; t: string; say: string; links: string[]; doc?: SeaHitDoc; file?: string; tpl?: string; href?: string }
export interface SeaFound { answer: { t: string; say: string; links: string[] } | null; hits: SeaHit[]; kinds: Array<[string, string]>; months: string[]; /** 海上只排得下前面這些時，說清楚還有多少 */ total: number }
export interface FindCtx { cases: readonly SeaCase[]; tools?: ReadonlyMap<string, { t: string; href: string }> }

/** 事件 → 在哪一趟船上 */
const caseOfEvent = (cases: readonly SeaCase[]): Map<string, string> => { const m = new Map<string, string>(); for (const c of cases) for (const e of c.ev) if (!m.has(e.id)) m.set(e.id, c.id); return m }

export function linksOf(kind: SearchKind, id: string, date: string | null, byEvent: ReadonlyMap<string, string>): string[] {
  const day = date && isDiaryDate(date) ? [`days/${date}`] : []
  switch (kind) {
    case 'topic': return [`stars/${id}`]
    case 'case': return [`cases/${id}`]
    case 'person': return [`people/${id}`]
    case 'idea': return [`ideas/${id}`]
    case 'insight': return [`heart/${id}`]
    case 'trip': return [`trips/trip-${id}`]
    case 'place': return [`trips/${id}`]
    case 'repo': return [`tower/r-${id}`]
    case 'diary': return isDiaryDate(id) ? [`days/${id}`] : day
    case 'event': { const c = byEvent.get(id); return [...(c ? [`cases/${c}`] : []), ...day] }
    default: return day
  }
}
const FULL: ReadonlySet<SearchKind> = new Set(['event', 'concept', 'method', 'source', 'object'])

export function findOf(resp: SearchResponse, best: SearchPreview | null, ctx: FindCtx): SeaFound {
  const byEvent = caseOfEvent(ctx.cases), seen = new Set<string>(), hits: SeaHit[] = []
  const put = (h: SearchHit) => {
    const id = `${h.kind}-${h.id}`; if (seen.has(id)) return
    const tool = h.kind === 'tool' ? ctx.tools?.get(h.id) : undefined
    if (h.kind === 'tool' && !tool) return // 清單裡已經沒有的工具，點了也去不了
    seen.add(id)
    const m = h.kind === 'template' ? (h.meta as { templateId?: string; family?: string } | undefined) : undefined
    hits.push({
      id, kind: h.kind, kindT: kindLabel(h.kind), d: h.date?.slice(0, 10) ?? '', t: tool?.t ?? h.title, say: cleanSnippet(h.snippet), links: linksOf(h.kind, h.id, h.date, byEvent),
      ...(FULL.has(h.kind) ? { doc: { kind: h.kind, id: h.id } } : {}), ...(m?.templateId ? { file: m.family || h.title, tpl: m.templateId } : {}), ...(tool ? { href: tool.href } : {}),
    })
  }
  if (resp.best) put(resp.best)
  // 每一類先各給前幾件，再把剩下的接在後面：不會整條水流都是同一類
  for (const g of resp.groups) g.items.slice(0, 3).forEach(put)
  for (const g of resp.groups) g.items.slice(3).forEach(put)
  const said = best && (best.one || best.points.length) ? { t: best.one || best.title, say: best.points.join('\n'), links: linksOf(best.kind, best.id, null, byEvent) } : null
  const groups = resp.groups.filter((g) => hits.some((h) => h.kind === g.kind))
  return { answer: said, hits, kinds: groups.map((g) => [g.kind, `${kindLabel(g.kind)} ${g.count}`]), months: resp.facets.months.map((m) => m.ym).sort((a, b) => b.localeCompare(a)), total: resp.total }
}
