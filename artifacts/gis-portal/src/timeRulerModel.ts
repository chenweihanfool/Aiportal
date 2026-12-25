// 全站四個地方與路由判斷純邏輯（6.0.0 起；原本是時間刻度尺）：hash → 地方、[ / ] 平移、轉場方向、舊分頁解析、山海頁解析。
// 不碰 DOM；元件在 MeridianShell.tsx、MeridianHome.tsx 與 TensePage.tsx。內部代號沿用 5.x 的時態名稱，畫面上只出現中文名。
import { dimKeyFromHash } from './dimensionPageModel'

export type TenseZone = 'past' | 'home' | 'present' | 'future'
export type TransitionKind = 'glide-left' | 'glide-right' | 'glide-zoom' | 'glide-fade'

export const TENSE_ORDER: readonly TenseZone[] = ['home', 'present', 'past', 'future'] as const

export const TENSE_META: Record<TenseZone, { label: string; hash: string }> = {
  home: { label: '今天', hash: '' },
  present: { label: '過得怎樣', hash: '#present' },
  past: { label: '記得什麼', hash: '#past' },
  future: { label: '往哪裡走', hash: '#future' },
}

const stripQuery = (hash: string): string => {
  const h = hash.startsWith('#') ? hash : hash === '' ? '' : '#' + hash
  const qi = h.indexOf('?')
  return qi >= 0 ? h.slice(0, qi) : h
}

const under = (h: string, ...roots: string[]): boolean => roots.some((r) => h === r || h.startsWith(`${r}/`))

/** 任何站內 hash 屬於哪一個地方（包含既有深連結） */
export function zoneOfHash(hash: string): TenseZone {
  const h = stripQuery(hash)
  if (under(h, '#future', '#goal', '#ideas', '#view', '#past/views', '#past/principles', '#past/thought', '#thought')) return 'future'
  if (under(h, '#present', '#dim', '#trips', '#food', '#year')) return 'present'
  if (under(h, '#architecture', '#past', '#thing', '#insight', '#graph/timeline', '#dossier', '#crew', '#reports', '#knowledge', '#repos')) return 'past'
  return 'home'
}

// ── 山海頁（同一個場景，換頁不重建） ──
export type Stage =
  | { page: 'home' }
  /** dim 也可以是 rooms.ts 的房間（想法庫、人生觀、知識…）；want 是要靠近看的那一個，date 是要停在哪一天 */
  | { page: 'life'; dim: string | null; want?: string; date?: string }
  | { page: 'find'; kind?: 'idea' }
  | { page: 'way'; code: string | null }
  | { page: 'thing'; kind: string; id: string }

export const thingHash = (kind: string, id: string): string => `#thing/${kind}/${encodeURIComponent(id)}`

const dec = (s: string): string => { try { return decodeURIComponent(s) } catch { return s } }
/** 用場景呈現的完整內容頁（6.4.0）。舊網址全部照用 */
function roomOf(h: string): Stage | null {
  const life = (dim: string, want?: string): Stage => ({ page: 'life', dim, ...(want ? { want } : {}) }), rest = (root: string) => dec(h.slice(root.length + 1).split('/')[0] ?? '')
  if (h === '#ideas' || h === '#ideas/' || h === '#future/ideas') return life('ideas')
  if (h === '#ideas/all') return { page: 'find', kind: 'idea' }
  if (h === '#future/maybe' || h === '#ideas/maybe') return life('maybe')
  if (h.startsWith('#ideas/maybe/')) return life('maybe', h.slice(13))
  const week = /^#ideas\/w\/(\d{4}-\d{2}-\d{2})$/.exec(h)
  if (week) return { page: 'life', dim: 'ideas', date: week[1]! }
  if (/^#ideas\/(IDEA|X)-[\w-]+$/.test(h)) return life('ideas', h.slice(7))
  if (under(h, '#past/views') || h === '#view') return life('views')
  if (h.startsWith('#view/')) return life('views', rest('#view'))
  if (under(h, '#past/principles')) return life('rules', rest('#past/principles'))
  if (under(h, '#past/thought') || h === '#thought') return life('thought')
  if (under(h, '#past/islands') || h === '#insight') return life('hearts')
  if (h.startsWith('#insight/')) return life('hearts', rest('#insight'))
  if (under(h, '#past/reports') || h === '#reports') return life('reports')
  if (h === '#knowledge' || h === '#knowledge/') return life('handbook')
  if (h.startsWith('#knowledge/')) return life('topic', rest('#knowledge'))
  if (h === '#repos') return life('repos')
  if (under(h, '#dossier')) { const m = /^#dossier\/(case|person|object|event)\/(.+)$/.exec(h); return m ? { page: 'thing', kind: m[1]!, id: dec(m[2]!) } : life('desk') }
  if (under(h, '#past/dossier')) return life('desk')
  const crew = /^#crew\/(case|person|object)\/(.+)$/.exec(h)
  if (crew) return life('crew', `${crew[1]}/${dec(crew[2]!)}`)
  if (h === '#trips' || under(h, '#present/trips')) return life('travel')
  if (h.startsWith('#trips/')) return { page: 'thing', kind: 'trip', id: rest('#trips') }
  if (h === '#food/nearby') return life('around')
  const year = /^#year(?:\/(20\d{2}))?$/.exec(h)
  if (year) return life('year', year[1])
  if (under(h, '#architecture')) return life('route', rest('#architecture'))
  if (h === '#food' || under(h, '#present/food')) return life('travel', 'map')
  // 日／週／月／季／年全部進同一片海的互動場景（鏡頭逐級拉遠）；沒有 WebGL 退回文字版時 #time/… 也走同一支
  const tlMatch = /^#(?:(?:past|graph)\/timeline|time)\/(day|week|month|quarter|year)(?:\/([^/]+))?/.exec(h)
  if (tlMatch) {
    const lv = tlMatch[1]!
    const key = tlMatch[2] ? dec(tlMatch[2]) : undefined
    if (lv === 'day') return life('day', key && /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : undefined)
    const roomKey = lv === 'week' ? 'tlWeek' : lv === 'month' ? 'tlMonth' : lv === 'quarter' ? 'tlQuarter' : 'tlYear'
    return life(roomKey, key)
  }
  if (under(h, '#graph/timeline', '#past/timeline', '#time')) return life('day')
  if (h === '#sea/ahead' || h.startsWith('#sea/ahead/')) return life('calm')
  return null
}

/** 不是山海頁（各種完整內容頁）回 null */
export function parseStage(hash: string): Stage | null {
  const h = stripQuery(hash)
  if (h === '' || h === '#' || h === '#home') return { page: 'home' }
  const room = roomOf(h)
  if (room) return room
  if (h === '#present/play') return { page: 'life', dim: 'travel' }
  if (under(h, '#present') && !PRESENT_TABS.has(h.split('/')[1] ?? '')) return { page: 'life', dim: null }
  if (under(h, '#dim')) return { page: 'life', dim: dimKeyFromHash(h) }
  if (under(h, '#past') && !PAST_TABS.has(h.split('/')[1] ?? '')) return { page: 'find' }
  if (under(h, '#future') && !FUTURE_TABS.has(h.split('/')[1] ?? '')) return { page: 'way', code: null }
  if (under(h, '#goal')) return { page: 'way', code: parseGoalCode(h) }
  if (under(h, '#thing')) {
    const [, kind = '', ...rest] = h.split('/')
    const raw = rest.join('/')
    if (!kind || !raw) return { page: 'find' }
    try { return { page: 'thing', kind, id: decodeURIComponent(raw) } } catch { return { page: 'thing', kind, id: raw } }
  }
  // 認不得的網址一律回今天；認得的完整頁交給 App
  return zoneOfHash(h) === 'home' ? { page: 'home' } : null
}

export function zoneToHash(zone: TenseZone): string {
  return TENSE_META[zone].hash
}

/** 向左（-1）或向右（+1）移動一格；已在端點則維持不動 */
export function stepZone(current: TenseZone, dir: -1 | 1): TenseZone {
  const idx = TENSE_ORDER.indexOf(current)
  const next = Math.min(TENSE_ORDER.length - 1, Math.max(0, idx + dir))
  return TENSE_ORDER[next]!
}

/** 依起迄 hash 決定相機轉場方向（進入目標聚焦室用 zoom；往右未來滑入、往左過去滑入） */
export function transitionKind(fromHash: string, toHash: string): TransitionKind {
  const from = stripQuery(fromHash)
  const to = stripQuery(toHash)
  if (from === to) return 'glide-fade'
  if (to.startsWith('#goal/')) return 'glide-zoom'
  const a = TENSE_ORDER.indexOf(zoneOfHash(from))
  const b = TENSE_ORDER.indexOf(zoneOfHash(to))
  if (b > a) return 'glide-right'
  if (b < a) return 'glide-left'
  return 'glide-fade'
}

/** 解析 #goal/<code> → code（網址編碼還原） */
export function parseGoalCode(hash: string): string | null {
  const h = stripQuery(hash)
  if (!h.startsWith('#goal/')) return null
  const raw = h.slice('#goal/'.length).split('/')[0] ?? ''
  if (!raw) return null
  try { return decodeURIComponent(raw) } catch { return raw }
}

export type PastTab = 'islands' | 'timeline' | 'dossier' | 'reports'
export type PresentTab = 'trips' | 'food'
export type FutureTab = 'views' | 'principles' | 'thought' | 'ideas' | 'maybe'

export type TenseRoute =
  | { tense: 'past'; tab: PastTab }
  | { tense: 'present'; tab: PresentTab }
  | { tense: 'future'; tab: FutureTab }

/** 各分頁沿用 5.x 的網址（人生觀、判準、思想脈絡搬到「往哪裡走」，網址不變） */
export const TAB_LIST: { [T in TenseRoute['tense']]: ReadonlyArray<{ id: Extract<TenseRoute, { tense: T }>['tab']; label: string; hash: string }> } = {
  past: [
    { id: 'islands', label: '心得', hash: '#past/islands' }, { id: 'timeline', label: '時間軸', hash: '#past/timeline' },
    { id: 'dossier', label: '案件與人', hash: '#past/dossier' }, { id: 'reports', label: '報告', hash: '#past/reports' },
  ],
  present: [{ id: 'trips', label: '遊記', hash: '#present/trips' }, { id: 'food', label: '美食地圖', hash: '#present/food' }],
  future: [
    { id: 'views', label: '人生觀', hash: '#past/views' }, { id: 'principles', label: '判準', hash: '#past/principles' }, { id: 'thought', label: '思想脈絡', hash: '#past/thought' },
    { id: 'ideas', label: '想法庫', hash: '#future/ideas' }, { id: 'maybe', label: '可能的想法', hash: '#future/maybe' },
  ],
}
const PAST_TABS = new Set<string>(['views', 'principles', 'thought', ...TAB_LIST.past.map((t) => t.id)])
const PRESENT_TABS = new Set<string>(TAB_LIST.present.map((t) => t.id))
const FUTURE_TABS = new Set<string>(['ideas', 'maybe'])

/** 完整內容分頁：#past/<tab>、#present/<tab>、#future/<tab>，以及 #view/…、#insight/…、#reports；山海頁回 null */
export function parseTenseRoute(hash: string): TenseRoute | null {
  const h = stripQuery(hash)
  if (h.startsWith('#view/')) return { tense: 'future', tab: 'views' }
  if (h === '#reports') return { tense: 'past', tab: 'reports' }
  if (under(h, '#insight')) return { tense: 'past', tab: 'islands' }
  const want = h.split('/').slice(0, 2).join('/')
  for (const tense of ['past', 'present', 'future'] as const) {
    const t = TAB_LIST[tense].find((x) => x.hash === want)
    if (t) return { tense, tab: t.id } as TenseRoute
  }
  return null
}

/** 判斷鍵盤事件是否應觸發 [ / ] 平移（在輸入框內或按著修飾鍵時忽略） */
export function axisKeyDirection(
  ev: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean },
  tagName: string | null | undefined,
  isContentEditable: boolean,
): -1 | 1 | 0 {
  if (ev.metaKey || ev.ctrlKey || ev.altKey || isContentEditable) return 0
  const tag = (tagName ?? '').toUpperCase()
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return 0
  if (ev.key === '[') return -1
  if (ev.key === ']') return 1
  return 0
}
