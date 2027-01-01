// 做法的每一句落在業務哪一步（way-steps）、想法怎麼來的與關聯（idea-ties）。知識庫每晚判好推來；還沒有就當沒有。
import type { SeaIdeaTie, SeaInsightTie, SeaLife } from './seaData'

const rec = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {})
const recs = (x: unknown): Array<Record<string, unknown>> => (Array.isArray(x) ? x.map(rec) : [])
const str = (x: unknown): string => (typeof x === 'string' ? x.trim() : '')

export interface SeaWaySteps { h: string; /** 句子編號 → 步驟 */ on: Record<string, string> }

export function parseWaySteps(payload: unknown): Map<string, SeaWaySteps> {
  const out = new Map<string, SeaWaySteps>()
  for (const w of recs(rec(payload)['ways'])) {
    const id = str(w['id']), h = str(w['h']); if (!id || !h) continue
    out.set(id, { h, on: Object.fromEntries(Object.entries(rec(w['on'])).flatMap(([k, v]) => (str(v) ? [[k, str(v)]] : []))) })
  }
  return out
}

/** 海圖登記簿寫的業務優先；沒寫的用知識庫判的。兩邊不是同一群業務時，步驟編號對不起來，不用 */
export function withWaySteps(stars: SeaLife['stars'], ways: ReadonlyMap<string, SeaWaySteps>, harbours: ReadonlySet<string>): SeaLife['stars'] {
  return stars.map((s) => {
    const w = ways.get(s.id); if (!w || !harbours.has(w.h) || (s.h && s.h !== w.h)) return s
    return { ...s, h: w.h, on: w.on }
  })
}

const TIE_KINDS = new Set(['更進一步', '又一次', '改變了', '兩邊拉扯'])
/** 心得接著以前哪幾則（insight-ties）；關係不認得的、自己接自己的不要 */
export function parseInsightTies(payload: unknown): Map<string, SeaInsightTie[]> {
  const out = new Map<string, SeaInsightTie[]>()
  for (const r of recs(rec(payload)['ties'])) {
    const id = str(r['id']); if (!id) continue
    const to = recs(r['to']).map((t) => ({ id: str(t['id']), k: str(t['k']), how: str(t['how']), why: str(t['why']) })).filter((t) => t.id && t.id !== id && TIE_KINDS.has(t.k))
    if (to.length > 0) out.set(id, to)
  }
  return out
}

export function parseIdeaTies(payload: unknown): Map<string, SeaIdeaTie> {
  const out = new Map<string, SeaIdeaTie>()
  for (const r of recs(rec(payload)['ideas'])) {
    const id = str(r['id']); if (!id) continue
    out.set(id, {
      from: str(r['from']), quote: str(r['quote']), said: str(r['said']), at: str(r['at']),
      to: recs(r['to']).map((t) => ({ stop: str(t['stop']), why: str(t['why']) })).filter((t) => t.stop),
      ins: recs(r['ins']).map((n) => ({ id: str(n['id']), t: str(n['t']), d: str(n['d']), why: str(n['why']) })).filter((n) => n.id && n.t),
    })
  }
  return out
}
