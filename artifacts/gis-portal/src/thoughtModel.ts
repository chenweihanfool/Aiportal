// 「思想脈絡」（#thought，4.12.0）的純邏輯：寬容解析 feed thought-context v1、候選句判決、月份長條、各段文字。
// 不碰 DOM、不發請求；畫面在 ThoughtPage.tsx，請求在 thoughtApi.ts。契約見 docs/thought-context-api.md。
// 統計（kpi／byOrigin／byEffort／months）全由 payload 提供，這裡不重算；④ 的「看得出來的事」只用 repos 計數組句。

export type OriginKey = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | '?'
export type Outcome = 'land' | 'drop' | 'open'
export type Audience = '同行' | '同事' | '任何人' | '自己'

export interface ThoughtSource { k: OriginKey; name: string; d: string }
export interface ThoughtStat { total: number; land: number; drop: number; open: number; rate: number }
export interface ThoughtIdea { id: string; t: string; w: string; o: OriginKey; b: Outcome; born: string; e: number | null; /** 想法庫的原狀態；舊資料沒有就是空字串 */ s: string; /** 接著哪個想法 */ f: string[] }
export interface ThoughtReturn { name: string; note: string; chain: string[] }
export interface ThoughtMove { k: string; d: string; q: { date: string; text: string }[] }
export interface ThoughtRepo { name: string; date: string; d: string; to: Audience }
export interface ThoughtClaim { id: string; text: string; ev: string; link: 's1' | 's2' | 's3' | 's4' }
export interface ThoughtPayload {
  generatedAt: string
  updatedAt: string
  trackSince: string
  sources: ThoughtSource[]
  kpi: { ideas: number; land: number; medianDays: number; sameDay: number; within5Pct: number }
  byOrigin: (ThoughtStat & { k: OriginKey })[]
  byEffort: (ThoughtStat & { e: number })[]
  months: { m: string; counts: Partial<Record<OriginKey, number>> }[]
  ideas: ThoughtIdea[]
  returns: ThoughtReturn[]
  moves: ThoughtMove[]
  repos: ThoughtRepo[]
  claims: ThoughtClaim[]
}

export const ORIGIN_KEYS: readonly OriginKey[] = ['A', 'B', 'C', 'D', 'E', 'F', '?']
export const OUTCOME_LABEL: Record<Outcome, string> = { land: '落地', drop: '放下', open: '進行／候選' }
export const AUDIENCES: readonly Audience[] = ['同行', '同事', '任何人', '自己']
export const AUDIENCE_LABEL: Record<Audience, string> = { 同行: '地政／測量同行', 同事: '同事', 任何人: '任何人', 自己: '自己' }
export const THOUGHT_HASH = '#thought'
/** 月份長條最多畫幾個月（最近的），免得手機上擠成一團 */
export const MONTHS_SHOWN = 12

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const s = (v: unknown): string => (typeof v === 'string' ? v : '')
const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const objs = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : [])
const origin = (v: unknown): OriginKey => (ORIGIN_KEYS as readonly unknown[]).includes(v) ? (v as OriginKey) : '?'
const stat = (o: Record<string, unknown>): ThoughtStat => ({ total: n(o.total), land: n(o.land), drop: n(o.drop), open: n(o.open), rate: n(o.rate) })

/** 寬容解析：壞掉的單筆丟掉；不是物件、或一則想法與一個來源都沒有回 null（頁面顯示「還沒有資料」）。 */
export function parseThought(raw: unknown): ThoughtPayload | null {
  if (!isObj(raw)) return null
  const sources = objs(raw.sources).map((o): ThoughtSource => ({ k: origin(o.k), name: s(o.name), d: s(o.d) })).filter((x) => x.name !== '')
  const ideas = objs(raw.ideas).map((o): ThoughtIdea => ({
    id: s(o.id), t: s(o.t), w: s(o.w), o: origin(o.o), b: o.b === 'land' || o.b === 'drop' ? o.b : 'open', born: s(o.born),
    e: typeof o.e === 'number' && o.e >= 1 && o.e <= 5 ? o.e : null, s: s(o.s), f: Array.isArray(o.f) ? o.f.filter((x): x is string => typeof x === 'string') : [],
  })).filter((x) => x.id !== '' && x.t !== '')
  if (sources.length === 0 && ideas.length === 0) return null
  const kpi = isObj(raw.kpi) ? raw.kpi : {}
  return {
    generatedAt: s(raw.generatedAt), updatedAt: s(raw.updatedAt), trackSince: s(raw.trackSince),
    sources,
    kpi: { ideas: n(kpi.ideas), land: n(kpi.land), medianDays: n(kpi.medianDays), sameDay: n(kpi.sameDay), within5Pct: n(kpi.within5Pct) },
    byOrigin: objs(raw.byOrigin).map((o) => ({ k: origin(o.k), ...stat(o) })),
    byEffort: objs(raw.byEffort).map((o) => ({ e: n(o.e), ...stat(o) })).filter((x) => x.e >= 1 && x.e <= 5),
    months: objs(raw.months).map((o) => {
      const counts: Partial<Record<OriginKey, number>> = {}
      if (isObj(o.counts)) for (const k of ORIGIN_KEYS) { const c = n(o.counts[k]); if (c > 0) counts[k] = c }
      return { m: s(o.m), counts }
    }).filter((x) => /^\d{4}-\d{2}$/.test(x.m)),
    ideas,
    returns: objs(raw.returns).map((o): ThoughtReturn => ({ name: s(o.name), note: s(o.note), chain: Array.isArray(o.chain) ? o.chain.filter((x): x is string => typeof x === 'string') : [] })).filter((x) => x.name !== ''),
    moves: objs(raw.moves).map((o): ThoughtMove => ({
      k: s(o.k), d: s(o.d), q: objs(o.q).map((q) => ({ date: s(q.date), text: s(q.text) })).filter((q) => q.text !== ''),
    })).filter((x) => x.k !== ''),
    repos: objs(raw.repos).map((o): ThoughtRepo => ({ name: s(o.name), date: s(o.date), d: s(o.d), to: (AUDIENCES as readonly unknown[]).includes(o.to) ? (o.to as Audience) : '自己' })).filter((x) => x.name !== ''),
    claims: objs(raw.claims).map((o): ThoughtClaim => ({
      id: s(o.id), text: s(o.text), ev: s(o.ev), link: o.link === 's1' || o.link === 's2' || o.link === 's3' ? o.link : 's4',
    })).filter((x) => /^c[0-9a-f]{8}$/.test(x.id) && x.text !== ''),
  }
}

export type ClaimVerdict = 'yes' | 'no'
export interface VerdictRow { id: number; claimId: string; verdict: ClaimVerdict }

/** 同一個 claimId 以 id 最大的那筆為準 */
export function claimStates(rows: readonly VerdictRow[]): Map<string, ClaimVerdict> {
  const last = new Map<string, VerdictRow>()
  for (const r of rows) { const p = last.get(r.claimId); if (!p || r.id > p.id) last.set(r.claimId, r) }
  return new Map([...last].map(([k, r]) => [k, r.verdict]))
}

/** 寬容解析判決清單：壞掉的單筆丟掉 */
export function parseVerdicts(raw: unknown): VerdictRow[] {
  if (!isObj(raw) || !Array.isArray(raw.verdicts)) return []
  const out: VerdictRow[] = []
  for (const o of raw.verdicts) {
    if (!isObj(o)) continue
    if (typeof o.id !== 'number' || typeof o.claimId !== 'string' || (o.verdict !== 'yes' && o.verdict !== 'no')) continue
    out.push({ id: o.id, claimId: o.claimId, verdict: o.verdict })
  }
  return out
}

export interface MonthBar { m: string; label: string; total: number; segs: { k: OriginKey; n: number }[] }
/** 最近 MONTHS_SHOWN 個月的長條；max 是最高那根的總數（算高度比例用） */
export function monthBars(months: ThoughtPayload['months']): { bars: MonthBar[]; max: number } {
  const bars = [...months].sort((a, b) => (a.m < b.m ? -1 : 1)).slice(-MONTHS_SHOWN).map((x): MonthBar => {
    const segs = ORIGIN_KEYS.map((k) => ({ k, n: x.counts[k] ?? 0 })).filter((g) => g.n > 0)
    return { m: x.m, label: `${Number(x.m.slice(5))}月`, total: segs.reduce((a, g) => a + g.n, 0), segs }
  })
  return { bars, max: Math.max(1, ...bars.map((b) => b.total)) }
}

/** 某一類來源的想法，新到舊 */
export function ideasOfOrigin(ideas: readonly ThoughtIdea[], k: OriginKey): ThoughtIdea[] {
  return ideas.filter((i) => i.o === k).sort((a, b) => (a.born === b.born ? (a.id < b.id ? 1 : -1) : a.born < b.born ? 1 : -1))
}

/** 長條三段的百分比（落地／進行／放下），分母 0 時全 0 */
export function barWidths(st: Pick<ThoughtStat, 'total' | 'land' | 'drop' | 'open'>): { land: number; open: number; drop: number } {
  const t = st.total || st.land + st.drop + st.open
  if (t <= 0) return { land: 0, open: 0, drop: 0 }
  return { land: (st.land * 100) / t, open: (st.open * 100) / t, drop: (st.drop * 100) / t }
}

const nameOf = (sources: readonly ThoughtSource[], k: OriginKey): string => (k === '?' ? '未歸類' : sources.find((x) => x.k === k)?.name ?? k)

/** ② 兩張圖下方的一句話：直接引用 payload 的比率，不另外推論 */
export function originFinding(p: ThoughtPayload): string | null {
  const rows = p.byOrigin.filter((r) => r.k !== '?' && r.land + r.drop >= 3)
  if (rows.length < 2) return null
  const sorted = [...rows].sort((a, b) => b.rate - a.rate)
  const hi = sorted[0]!, lo = sorted[sorted.length - 1]!
  return `落地率最高的是「${nameOf(p.sources, hi.k)}」${hi.rate}%，最低的是「${nameOf(p.sources, lo.k)}」${lo.rate}%。`
}
export function effortFinding(p: ThoughtPayload): string | null {
  const sum = (xs: readonly (ThoughtStat & { e: number })[]) => xs.reduce((a, x) => ({ land: a.land + x.land, drop: a.drop + x.drop }), { land: 0, drop: 0 })
  const light = sum(p.byEffort.filter((x) => x.e <= 3)), heavy = sum(p.byEffort.filter((x) => x.e === 5))
  if (light.land + light.drop === 0 || heavy.land + heavy.drop === 0) return null
  const pct = (x: { land: number; drop: number }) => Math.round((x.land * 100) / (x.land + x.drop))
  return `費力 1～3 的想法落地率 ${pct(light)}%；費力 5 的 ${heavy.land + heavy.drop} 則裡落地 ${heavy.land} 則（${pct(heavy)}%）。`
}

/** ④「看得出來的事」：只用 repos 的計數組句 */
export function repoFindings(repos: readonly ThoughtRepo[]): string[] {
  if (repos.length === 0) return []
  const pub = repos.filter((r) => r.to !== '自己')
  const peers = pub.filter((r) => r.to === '同行').length
  const single = pub.filter((r) => /單一|單檔|免安裝|離線|Pages/.test(r.d)).length
  const out = [`公開 ${repos.length} 個專案，${pub.length} 個是給別人用的，其中 ${peers} 個是地政／測量同行的工具。`]
  if (single > 0) out.push(`給別人的工具裡，有 ${single} 個在說明寫明單一檔案、免安裝或離線：對方不用裝任何東西就能用。`)
  return out
}
