// 關係面向（v4）的純函式：核心圈解析與文字。無 React、可單元測試。
export type CoreState = 'ok' | 'due' | 'overdue' | 'daily'

export interface CorePerson {
  name: string
  score: number
  lastDate: string
  /** null＝沒有任何互動紀錄（釘選的圈外人、日常成員） */
  daysSince: number | null
  gapDays: number
  care: number
  state: CoreState
  /** 使用者釘選、日常（同住家人，不算照顧率）；掉出前 18 名的連續天數 */
  pinned: boolean
  daily: boolean
  outDays: number
}

export interface RelationData {
  score: number | null
  careScore: number | null
  goodTimeScore: number | null
  breadthScore: number | null
  core: CorePerson[]
  joined: string[]
  left: string[]
  /** 久違重聯的人、核心圈之外有互動的人、是否退休模式 */
  reconnected: string[]
  others: string[]
  retired: boolean
}

/** 連續掉出前 18 名滿 60 天才會移出 */
export const OUT_LIMIT_DAYS = 60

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
      if (state !== 'ok' && state !== 'due' && state !== 'overdue' && state !== 'daily') continue
      const daysSince = num(p['daysSince'])
      const gapDays = num(p['gapDays'])
      if (gapDays === null) continue
      core.push({
        name: p['name'], score: num(p['score']) ?? 0, lastDate: typeof p['lastDate'] === 'string' ? p['lastDate'] : '', daysSince, gapDays, care: num(p['care']) ?? 0, state,
        pinned: p['pinned'] === true, daily: p['daily'] === true || state === 'daily', outDays: num(p['outDays']) ?? 0,
      })
    }
  }
  return {
    score: num(r['score']), careScore: num(r['careScore']), goodTimeScore: num(r['goodTimeScore']), breadthScore: num(r['breadthScore']),
    core, joined: strings(r['joined']), left: strings(r['left']),
    reconnected: strings(r['reconnected']), others: strings(r['others']), retired: r['retired'] === true,
  }
}

/** 離「拖太久」還有多遠，0–100：到平常間隔的兩倍就走到底（跟後端照顧率 0.5 同一條線） */
export function careTrack(p: Pick<CorePerson, 'daysSince' | 'gapDays'>): number {
  return p.daysSince === null ? 100 : Math.round(Math.min(1, Math.max(0, p.daysSince) / Math.max(1, p.gapDays * 2)) * 100)
}

/** 上次聯絡：0 天前＝今天，否則「n 天前」 */
export function daysAgoText(days: number | null): string {
  if (days === null) return '還沒有紀錄'
  return days <= 0 ? '今天' : `${Math.round(days)} 天前`
}

/** 節奏：「約每 g 天」 */
export function gapText(gapDays: number): string {
  return `約每 ${Math.round(gapDays)} 天`
}

/** 掉出天數 >0：「n 天後可能離開」（60−outDays，至少 1）；0 或不適用回 null */
export function outWarning(p: Pick<CorePerson, 'outDays' | 'pinned'>): string | null {
  if (p.outDays <= 0 || p.pinned) return null
  return `${Math.max(1, OUT_LIMIT_DAYS - p.outDays)} 天後可能離開`
}

/** 進出圈推播的名單（新進、離開、久違重聯）；都空回 null。key 供「關掉後當天不再出現」用 */
export function circleChangeCard(r: Pick<RelationData, 'joined' | 'left' | 'reconnected'>): { lines: string[]; key: string } | null {
  const lines: string[] = []
  if (r.joined.length > 0) lines.push(`新進核心圈：${r.joined.join('、')}`)
  if (r.left.length > 0) lines.push(`離開核心圈：${r.left.join('、')}`)
  if (r.reconnected.length > 0) lines.push(`久違重聯：${r.reconnected.join('、')}`)
  if (lines.length === 0) return null
  return { lines, key: lines.join('|') }
}

/** 核心圈進出：「新進核心圈：A、B」「離開核心圈：C」；都空回空陣列 */
export function coreChangeLines(r: Pick<RelationData, 'joined' | 'left'>): string[] {
  const out: string[] = []
  if (r.joined.length > 0) out.push(`新進核心圈：${r.joined.join('、')}`)
  if (r.left.length > 0) out.push(`離開核心圈：${r.left.join('、')}`)
  return out
}
