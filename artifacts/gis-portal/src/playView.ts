// 玩樂面向（v4）的純函式與作品登記 API：體驗事件解析、圖示、星數、表單檢查。無 React、可單元測試。
const API_BASE = import.meta.env.BASE_URL ?? '/'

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
  events: PlayEvent[]
}

export interface PlayWork {
  id: number
  date: string
  title: string
  kind: WorkKind
  stars: number
  note: string | null
  createdAt: string
}

export const WORK_KINDS: ReadonlyArray<{ value: WorkKind; label: string; icon: string }> = [
  { value: 'game', label: '遊戲', icon: '🎮' },
  { value: 'movie', label: '電影', icon: '🎬' },
  { value: 'series', label: '影集', icon: '📺' },
  { value: 'book', label: '書', icon: '📖' },
  { value: 'show', label: '展演', icon: '🎭' },
  { value: 'other', label: '其他', icon: '✨' },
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
  return { score: num(p['score']), pool: num(p['pool']) ?? 0, anticipation: num(p['anticipation']) ?? 0, hasUpcomingTrip: p['hasUpcomingTrip'] === true, upcomingWishes: Array.isArray(p['upcomingWishes']) ? (p['upcomingWishes'] as unknown[]).filter((x): x is string => typeof x === 'string') : [], events }
}

/** 事件圖示：旅行🧳／美食🍜／作品依 workKind（🎮🎬📺📖🎭✨，沒有類型當其他） */
export function playEventIcon(kind: PlayEventKind, workKind?: WorkKind): string {
  if (kind === 'trip') return '🧳'
  if (kind === 'food') return '🍜'
  return WORK_KINDS.find((k) => k.value === workKind)?.icon ?? '✨'
}

/** 星數文字：3 → 「★★★☆☆」；沒有星數＝空字串 */
export function starsText(stars: number | undefined | null): string {
  if (stars === undefined || stars === null) return ''
  const n = Math.max(0, Math.min(5, Math.round(stars)))
  return '★'.repeat(n) + '☆'.repeat(5 - n)
}

/** 剩餘點數：一位小數，整數不帶小數點 */
export function remainText(n: number): string {
  return String(Math.round(n * 10) / 10)
}

export interface WorkFormInput { title: string; kind: WorkKind; stars: number; date: string }

/** 登記作品表單檢查：回錯誤訊息；通過回 null。today＝台北今天（YYYY-MM-DD），日期不能晚於今天 */
export function validateWorkForm(f: WorkFormInput, today: string): string | null {
  if (f.title.trim().length === 0) return '請填作品名稱'
  if (!isWorkKind(f.kind)) return '請選類型'
  if (!Number.isInteger(f.stars) || f.stars < 1 || f.stars > 5) return '星數要 1 到 5'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return '請選日期'
  if (f.date > today) return '日期不能選未來'
  return null
}

async function errorMessage(r: Response, fallback: string): Promise<string> {
  try {
    const j = (await r.json()) as { message?: unknown }
    if (typeof j.message === 'string' && j.message) return j.message
  } catch { /* 沒有 JSON 本文就用預設訊息 */ }
  return fallback
}

export async function apiFetchPlayWorks(pw: string): Promise<PlayWork[]> {
  const r = await fetch(`${API_BASE}api/play/works`, { headers: { 'x-admin-password': pw } })
  if (r.status === 404) return []
  if (!r.ok) throw new Error(await errorMessage(r, '讀取作品紀錄失敗'))
  const j = (await r.json()) as { works?: PlayWork[] }
  return Array.isArray(j.works) ? j.works : []
}

export async function apiPostPlayWork(pw: string, body: { date: string; title: string; kind: WorkKind; stars: number; note?: string }): Promise<void> {
  const r = await fetch(`${API_BASE}api/play/works`, {
    method: 'POST', headers: { 'x-admin-password': pw, 'content-type': 'application/json' }, body: JSON.stringify(body),
  })
  if (!r.ok) throw new Error(await errorMessage(r, '登記失敗'))
}

export async function apiDeletePlayWork(pw: string, id: number): Promise<void> {
  const r = await fetch(`${API_BASE}api/play/works/${encodeURIComponent(String(id))}`, { method: 'DELETE', headers: { 'x-admin-password': pw } })
  if (!r.ok && r.status !== 204) throw new Error(await errorMessage(r, '刪除失敗'))
}
