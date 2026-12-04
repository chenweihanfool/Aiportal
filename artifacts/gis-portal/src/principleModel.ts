// 「你的判準」（4.3.0）的純邏輯：寬容解析 feed insight-principles v1、版本與依據索引、轉成全景編織用的索引。
// 不碰 DOM、不發請求；畫面在 InsightPrinciples.tsx，請求在 principleApi.ts。契約見 docs/insight-principles-api.md。
import { weaveIndex, type Bridge, type Lighthouse, type WeaveIndex } from './insightWeaveModel'

export interface PrincipleRound { date: string; act: string; text: string; why: string; ev: string[]; by: string }
export interface PrincipleFace { text: string; ev: string[] }
export interface Principle { id: string; name: string; state: string; text: string; rounds: PrincipleRound[]; bridge: PrincipleFace; tension: PrincipleFace; use: string }
export interface PrinciplePayload {
  generatedAt: string
  insights: number
  used: number
  items: Principle[]
  changed: string[]
  pending: { principleId: string; text: string }[]
  dormant: { id: string; name: string; text: string }[]
  lastRun: { at: string; notes: string[] } | null
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const s = (v: unknown): string => (typeof v === 'string' ? v : '')
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : [])
const objs = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : [])
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const face = (v: unknown): PrincipleFace => (isObj(v) ? { text: s(v.text), ev: strs(v.ev) } : { text: '', ev: [] })

/** 寬容解析：壞掉的單條丟掉；不是物件、或一條合格的都沒有回 null（畫面就照舊顯示編織層）。 */
export function parsePrinciples(raw: unknown): PrinciplePayload | null {
  if (!isObj(raw)) return null
  const items: Principle[] = []
  for (const o of objs(raw.items)) {
    const rounds = objs(o.rounds).map((r) => ({ date: s(r.date), act: s(r.act), text: s(r.text), why: s(r.why), ev: strs(r.ev), by: s(r.by) })).filter((r) => r.date !== '')
    const id = s(o.id)
    const text = s(o.text)
    if (!id || !text || !rounds.some((r) => r.text) || items.some((x) => x.id === id)) continue
    items.push({ id, name: s(o.name) || id, state: s(o.state), text, rounds, bridge: face(o.bridge), tension: face(o.tension), use: s(o.use) })
  }
  if (items.length === 0) return null
  const basis = isObj(raw.basis) ? raw.basis : {}
  return {
    generatedAt: s(raw.generatedAt), insights: num(basis.insights), used: num(basis.used), items,
    changed: strs(raw.changed).filter((c) => items.some((x) => x.id === c)),
    pending: objs(raw.pending).map((p) => ({ principleId: s(p.principleId), text: s(p.text) })).filter((p) => p.principleId && p.text),
    dormant: objs(raw.dormant).map((d) => ({ id: s(d.id), name: s(d.name), text: s(d.text) })).filter((d) => d.id && d.text),
    lastRun: isObj(raw.lastRun) && s(raw.lastRun.at) ? { at: s(raw.lastRun.at), notes: strs(raw.lastRun.notes) } : null,
  }
}

/** 第 k 輪時的主句（那輪沒改字就往前找；前面都沒有就往後找第一句，免得空白）。 */
export function textAt(p: Principle, k: number): string {
  for (let i = Math.min(k, p.rounds.length - 1); i >= 0; i--) if (p.rounds[i]!.text) return p.rounds[i]!.text
  return p.rounds.find((r) => r.text)?.text ?? p.text
}

/** 這條判準碰過的心得（輪次＋兩個面的依據），依出現順序去重。 */
export function evidenceOf(p: Principle): string[] {
  return [...new Set([...p.rounds.flatMap((r) => r.ev), ...p.bridge.ev, ...p.tension.ev])]
}

export interface Touch { p: Principle; round: number }
/** 某則心得動過哪幾條判準，各在哪一輪（只算輪次的依據；同一條取最後一次）。 */
export function touchesOf(items: readonly Principle[], insightId: string): Touch[] {
  const out: Touch[] = []
  for (const p of items) {
    let round = -1
    p.rounds.forEach((r, i) => { if (r.ev.includes(insightId)) round = i })
    if (round >= 0) out.push({ p, round })
  }
  return out
}

/** 依據（輪次）落在這座島的判準。 */
export function principlesOfCluster(items: readonly Principle[], clusterOf: ReadonlyMap<string, string>, cid: string): Principle[] {
  return items.filter((p) => p.rounds.some((r) => r.ev.some((e) => clusterOf.get(e) === cid)))
}

/** 全景滑過島的圖層沿用編織的畫法：一條判準落在每座島算一個章，橫跨兩座以上的島算一座橋。 */
export function principleWeave(items: readonly Principle[], insights: readonly { id: string; cluster: string }[]): WeaveIndex {
  const clusterOf = new Map(insights.map((i) => [i.id, i.cluster]))
  const lighthouses: Lighthouse[] = []
  const bridges: Bridge[] = []
  for (const p of items) {
    const by = new Map<string, string[]>()
    for (const e of new Set(p.rounds.flatMap((r) => r.ev))) {
      const c = clusterOf.get(e)
      if (c) by.set(c, [...(by.get(c) ?? []), e])
    }
    const base = { confidence: 'mid' as const, status: 'proposed' as const, since: '' }
    for (const [cluster, evidence] of by) lighthouses.push({ ...base, id: `${p.id}@${cluster}`, cluster, text: p.text, evidence })
    if (by.size >= 2) bridges.push({ ...base, id: p.id, title: p.name, text: p.text, note: '', ends: [...by].map(([cluster, evidence]) => ({ cluster, evidence })) })
  }
  return weaveIndex({ generatedAt: '', lighthouses, insufficient: [], bridges, tensions: [], kbLinks: [] }, insights)
}
