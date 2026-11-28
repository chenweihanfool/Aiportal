// 關係面向（v4）的純函式：核心圈解析與文字。無 React、可單元測試。
export type CoreState = 'ok' | 'due' | 'overdue'

export interface CorePerson {
  name: string
  score: number
  lastDate: string
  daysSince: number
  gapDays: number
  care: number
  state: CoreState
}

export interface RelationData {
  score: number | null
  careScore: number | null
  goodTimeScore: number | null
  breadthScore: number | null
  core: CorePerson[]
  joined: string[]
  left: string[]
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** 讀 social-index 子系統 data.relation；沒有（舊後端）＝null；壞掉的人略過 */
export function parseRelation(data: Record<string, unknown> | null | undefined): RelationData | null {
  const r = data?.['relation'] as Record<string, unknown> | null | undefined
  if (!r || typeof r !== 'object') return null
  const core: CorePerson[] = []
  if (Array.isArray(r['core'])) {
    for (const raw of r['core'] as unknown[]) {
      const p = raw as Record<string, unknown> | null
      if (!p || typeof p !== 'object' || typeof p['name'] !== 'string') continue
      const state = p['state']
      if (state !== 'ok' && state !== 'due' && state !== 'overdue') continue
      const daysSince = num(p['daysSince'])
      const gapDays = num(p['gapDays'])
      if (daysSince === null || gapDays === null) continue
      core.push({ name: p['name'], score: num(p['score']) ?? 0, lastDate: typeof p['lastDate'] === 'string' ? p['lastDate'] : '', daysSince, gapDays, care: num(p['care']) ?? 0, state })
    }
  }
  return {
    score: num(r['score']), careScore: num(r['careScore']), goodTimeScore: num(r['goodTimeScore']), breadthScore: num(r['breadthScore']),
    core, joined: strings(r['joined']), left: strings(r['left']),
  }
}

const STATE_ICON: Record<CoreState, string> = { ok: '✅', due: '🟡', overdue: '🔴' }
const STATE_LABEL: Record<CoreState, string> = { ok: '正常', due: '快到了', overdue: '拖太久' }

export const coreStateIcon = (s: CoreState): string => STATE_ICON[s]
export const coreStateLabel = (s: CoreState): string => STATE_LABEL[s]

/** 上次聯絡：0 天前＝今天，否則「n 天前」 */
export function daysAgoText(days: number): string {
  return days <= 0 ? '今天' : `${Math.round(days)} 天前`
}

/** 節奏：「約每 g 天」 */
export function gapText(gapDays: number): string {
  return `約每 ${Math.round(gapDays)} 天`
}

/** 核心圈進出：「新進核心圈：A、B」「離開核心圈：C」；都空回空陣列 */
export function coreChangeLines(r: Pick<RelationData, 'joined' | 'left'>): string[] {
  const out: string[] = []
  if (r.joined.length > 0) out.push(`新進核心圈：${r.joined.join('、')}`)
  if (r.left.length > 0) out.push(`離開核心圈：${r.left.join('、')}`)
  return out
}
