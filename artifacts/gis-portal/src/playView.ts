// 玩樂面向（v4）的純函式：體驗事件解析、同一趟旅行收成一列、星數。無 React、可單元測試。
export type PlayEventKind = 'trip' | 'food' | 'work'
export type WorkKind = 'game' | 'movie' | 'series' | 'book' | 'show' | 'other'

export interface PlayEvent {
  date: string
  kind: PlayEventKind
  title: string
  workKind?: WorkKind
  stars?: number
  points: number
  halfLife: number
  remain: number
}

export interface PlayData {
  score: number | null
  pool: number
  anticipation: number
  hasUpcomingTrip: boolean
  /** 30 天內上市、算期待加分的想玩作品名稱（舊後端沒有＝空） */
  upcomingWishes: string[]
  /** 放假：今天放什麼假（上班日 null）、放假留下的點數；舊後端沒有＝null */
  rest: { today: string | null; todayPoints: number; remain: number } | null
  events: PlayEvent[]
}

export const WORK_KINDS: ReadonlyArray<{ value: WorkKind; label: string }> = [
  { value: 'game', label: '遊戲' },
  { value: 'movie', label: '電影' },
  { value: 'series', label: '影集' },
  { value: 'book', label: '書' },
  { value: 'show', label: '展演' },
  { value: 'other', label: '其他' },
]

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const isWorkKind = (v: unknown): v is WorkKind => WORK_KINDS.some((k) => k.value === v)

/** 讀 travel 子系統 data.play；沒有（舊後端）或型別不對＝null；壞掉的事件略過 */
export function parsePlay(data: Record<string, unknown> | null | undefined): PlayData | null {
  const p = data?.['play'] as Record<string, unknown> | null | undefined
  if (!p || typeof p !== 'object') return null
  const events: PlayEvent[] = []
  if (Array.isArray(p['events'])) {
    for (const raw of p['events'] as unknown[]) {
      const e = raw as Record<string, unknown> | null
      if (!e || typeof e !== 'object') continue
      const kind = e['kind']
      const points = num(e['points'])
      const remain = num(e['remain'])
      if (typeof e['date'] !== 'string' || typeof e['title'] !== 'string') continue
      if (kind !== 'trip' && kind !== 'food' && kind !== 'work') continue
      if (points === null || remain === null) continue
      const stars = num(e['stars'])
      const wk = e['workKind']
      events.push({
        date: e['date'], kind, title: e['title'], points, remain, halfLife: num(e['halfLife']) ?? 0,
        ...(isWorkKind(wk) ? { workKind: wk } : {}),
        ...(stars !== null ? { stars } : {}),
      })
    }
  }
  const r = p['rest'] as Record<string, unknown> | null | undefined, restRemain = r && typeof r === 'object' ? num(r['remain']) : null
  const rest = r && restRemain !== null ? { today: typeof r['today'] === 'string' ? r['today'] : null, todayPoints: num(r['todayPoints']) ?? 0.5, remain: restRemain } : null
  return { score: num(p['score']), pool: num(p['pool']) ?? 0, anticipation: num(p['anticipation']) ?? 0, hasUpcomingTrip: p['hasUpcomingTrip'] === true, upcomingWishes: Array.isArray(p['upcomingWishes']) ? (p['upcomingWishes'] as unknown[]).filter((x): x is string => typeof x === 'string') : [], rest, events }
}

/** 星數文字：3 → 「★★★☆☆」；沒有星數＝空字串 */
export function starsText(stars: number | undefined | null): string {
  if (stars === undefined || stars === null) return ''
  const n = Math.max(0, Math.min(5, Math.round(stars)))
  return '★'.repeat(n) + '☆'.repeat(5 - n)
}

export interface PlayGroup extends PlayEvent { days: number }

/** 同一趟旅行一天一筆，收成一列：日期取最近一天，點數相加 */
export function groupEvents(events: readonly PlayEvent[]): PlayGroup[] {
  const out: PlayGroup[] = []
  for (const e of [...events].sort((a, b) => b.date.localeCompare(a.date))) {
    const same = e.kind === 'trip' ? out.find((g) => g.kind === 'trip' && g.title === e.title) : undefined
    if (same) { same.points += e.points; same.remain += e.remain; same.days += 1 } else out.push({ ...e, days: 1 })
  }
  return out
}
