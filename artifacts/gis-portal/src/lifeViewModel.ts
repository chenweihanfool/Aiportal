// 「我的人生觀」（4.6.0）的純邏輯：寬容解析 feed insight-views v1、面向之間共用的依據、時間軸位置。
// 不碰 DOM、不發請求；畫面在 LifeViews.tsx，請求在 lifeViewApi.ts。契約見 docs/insight-views-api.md。

export interface ViewRound { date: string; act: string; text: string; why: string; ev: string[]; by: string }
export interface ViewTension { title: string; text: string; ev: string[] }
export interface ViewPrinciple { id: string; name: string; text: string }
export interface ViewProposal extends ViewRound { id: string; tension: ViewTension | null }
export interface LifeFace {
  id: string; name: string; sub: string; state: string; claim: string
  rounds: ViewRound[]; tension: ViewTension; principles: ViewPrinciple[]; ev: string[]; proposal: ViewProposal | null
}
export interface LifeViewsPayload {
  generatedAt: string
  insights: number
  used: number
  faces: LifeFace[]
  thin: { name: string; note: string; ev: string[] }[]
  notView: string[]
  unassigned: ViewPrinciple[]
  lastRun: { at: string; notes: string[] } | null
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const s = (v: unknown): string => (typeof v === 'string' ? v : '')
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x !== '') : [])
const objs = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isObj) : [])
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const round = (r: Record<string, unknown>): ViewRound => ({ date: s(r.date), act: s(r.act), text: s(r.text), why: s(r.why), ev: strs(r.ev), by: s(r.by) })
const tension = (v: unknown): ViewTension => (isObj(v) ? { title: s(v.title), text: s(v.text), ev: strs(v.ev) } : { title: '', text: '', ev: [] })
const principle = (p: Record<string, unknown>): ViewPrinciple => ({ id: s(p.id), name: s(p.name), text: s(p.text) })

/** 寬容解析：壞掉的單一面向丟掉；不是物件、或一個合格的面向都沒有回 null（畫面照舊顯示「我的心得」）。 */
export function parseLifeViews(raw: unknown): LifeViewsPayload | null {
  if (!isObj(raw)) return null
  const faces: LifeFace[] = []
  for (const o of objs(raw.faces)) {
    const id = s(o.id)
    const claim = s(o.claim)
    const rounds = objs(o.rounds).map(round).filter((r) => r.date !== '')
    if (!id || !claim || rounds.length === 0 || faces.some((f) => f.id === id)) continue
    const pr = isObj(o.proposal) && s(o.proposal.id) && s(o.proposal.text) && s(o.proposal.date)
      ? { ...round(o.proposal), id: s(o.proposal.id), tension: isObj(o.proposal.tension) ? tension(o.proposal.tension) : null }
      : null
    faces.push({
      id, name: s(o.name) || id, sub: s(o.sub), state: s(o.state), claim, rounds, tension: tension(o.tension),
      principles: objs(o.principles).map(principle).filter((p) => p.id && p.text), ev: strs(o.ev), proposal: pr,
    })
  }
  if (faces.length === 0) return null
  const basis = isObj(raw.basis) ? raw.basis : {}
  return {
    generatedAt: s(raw.generatedAt), insights: num(basis.insights), used: num(basis.used), faces,
    thin: objs(raw.thin).map((t) => ({ name: s(t.name), note: s(t.note), ev: strs(t.ev) })).filter((t) => t.name),
    notView: strs(raw.notView),
    unassigned: objs(raw.unassigned).map(principle).filter((p) => p.id && p.text),
    lastRun: isObj(raw.lastRun) && s(raw.lastRun.at) ? { at: s(raw.lastRun.at), notes: strs(raw.lastRun.notes) } : null,
  }
}

/** 每則心得撐住哪些面向。 */
export function facesByEvidence(faces: readonly LifeFace[]): Map<string, string[]> {
  const m = new Map<string, string[]>()
  for (const f of faces) for (const e of new Set(f.ev)) m.set(e, [...(m.get(e) ?? []), f.id])
  return m
}

/** 跟這個面向共用依據的其他面向，多的在前（同數照原順序）。 */
export function sharedWith(face: LifeFace, by: ReadonlyMap<string, readonly string[]>, faces: readonly LifeFace[]): { id: string; name: string; n: number }[] {
  const c = new Map<string, number>()
  for (const e of new Set(face.ev)) for (const o of by.get(e) ?? []) if (o !== face.id) c.set(o, (c.get(o) ?? 0) + 1)
  return faces.filter((f) => c.has(f.id)).map((f) => ({ id: f.id, name: f.name, n: c.get(f.id)! })).sort((a, b) => b.n - a.n)
}

/** 改過幾版（立的那輪不算）。 */
export const revisions = (f: LifeFace): number => Math.max(0, f.rounds.filter((r) => r.text).length - 1)

/** 依據裡最近的日期（沒有就用輪次最後一天）。 */
export function lastDate(f: LifeFace, dateOf: (id: string) => string | undefined): string {
  const ds = f.ev.map(dateOf).filter((d): d is string => !!d)
  return ds.length > 0 ? ds.reduce((a, b) => (a > b ? a : b)) : f.rounds[f.rounds.length - 1]!.date
}

/** 時間軸的比例位置（0～1）：起點取所有日期最早那年的 1 月 1 日，終點取最晚那年的年底。 */
export function timeScale(dates: readonly string[]): { pos: (d: string) => number; from: string; to: string } {
  const ys = dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).map((d) => Number(d.slice(0, 4)))
  const y0 = ys.length ? Math.min(...ys) : 2026
  const y1 = ys.length ? Math.max(...ys) : 2026
  const t0 = Date.parse(`${y0}-01-01T00:00:00Z`)
  const t1 = Date.parse(`${y1}-12-31T00:00:00Z`)
  return { pos: (d) => Math.min(1, Math.max(0, (Date.parse(`${d}T00:00:00Z`) - t0) / (t1 - t0))), from: String(y0), to: String(y1) }
}

// ── 4.7.0 人生觀標註：想法、可能的想法標出相關的人生面向 ──
export interface FaceRef { id: string; name: string }

/** 這些心得撐住了哪些面向（依面向原本順序、不重複）。 */
export function facesOfInsights(insightIds: readonly string[], faces: readonly LifeFace[]): FaceRef[] {
  const want = new Set(insightIds.filter(Boolean))
  if (want.size === 0) return []
  return faces.filter((f) => f.ev.some((e) => want.has(e))).map((f) => ({ id: f.id, name: f.name }))
}

/** 想法相關的面向：經由「這個想法撞出、或收下後變成這個想法」的可能的想法卡，取卡上的心得。 */
export function facesOfIdea(
  ideaId: string,
  collisions: ReadonlyArray<{ source: string; ideaId: string | null; insight: { id: string } }>,
  faces: readonly LifeFace[],
): FaceRef[] {
  const ids = collisions.filter((c) => c.source === ideaId || c.ideaId === ideaId).map((c) => c.insight.id)
  return facesOfInsights(ids, faces)
}

/** #view/V3：開首頁人生觀的那個面向抽屜 */
export const viewHash = (faceId: string): string => `#view/${faceId}`
export function viewIdFromHash(hash: string): string | null {
  const m = /^#view\/(V[0-9]{1,3})$/.exec(hash)
  return m ? m[1]! : null
}
