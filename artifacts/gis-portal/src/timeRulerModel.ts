// MERIDIAN 時間刻度尺與路由時態判斷純邏輯（5.0.0）：hash → 時態、[ / ] 平移、轉場方向、時態子分頁解析。
// 不碰 DOM；元件在 MeridianShell.tsx 與 TensePage.tsx。

export type TenseZone = 'past' | 'home' | 'present' | 'future'
export type TransitionKind = 'glide-left' | 'glide-right' | 'glide-zoom' | 'glide-fade'

export const TENSE_ORDER: readonly TenseZone[] = ['past', 'home', 'present', 'future'] as const

export const TENSE_META: Record<TenseZone, { label: string; hash: string; colorVar: string }> = {
  past: { label: '過去', hash: '#past', colorVar: 'var(--past)' },
  home: { label: '全景', hash: '', colorVar: 'var(--now)' },
  present: { label: '此刻', hash: '#present', colorVar: 'var(--now)' },
  future: { label: '未來', hash: '#future', colorVar: 'var(--future)' },
}

const stripQuery = (hash: string): string => {
  const h = hash.startsWith('#') ? hash : hash === '' ? '' : '#' + hash
  const qi = h.indexOf('?')
  return qi >= 0 ? h.slice(0, qi) : h
}

/** 任何站內 hash 對應到刻度尺上的哪一個時態（包含既有深連結） */
export function zoneOfHash(hash: string): TenseZone {
  const h = stripQuery(hash)
  if (h === '' || h === '#' || h === '#home') return 'home'
  if (
    h === '#past' || h.startsWith('#past/') ||
    h.startsWith('#view/') ||
    h === '#insight' || h.startsWith('#insight/') ||
    h === '#graph/timeline' || h.startsWith('#graph/timeline/') ||
    h === '#dossier' || h.startsWith('#dossier/') ||
    h === '#thought' || h === '#reports' ||
    h === '#knowledge' || h.startsWith('#knowledge/') ||
    h === '#year' || h.startsWith('#year/')
  ) return 'past'
  if (
    h === '#present' || h.startsWith('#present/') ||
    h.startsWith('#dim/') ||
    h === '#trips' || h.startsWith('#trips/') ||
    h === '#food' || h.startsWith('#food/')
  ) return 'present'
  if (
    h === '#future' || h.startsWith('#future/') ||
    h.startsWith('#goal/') ||
    h === '#ideas' || h.startsWith('#ideas/')
  ) return 'future'
  return 'home'
}

export function zoneToHash(zone: TenseZone): string {
  return TENSE_META[zone].hash
}

/** 沿時間軸向左（-1）或向右（+1）移動一格；已在端點則維持不動 */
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

export type PastTab = 'views' | 'islands' | 'principles' | 'timeline' | 'dossier' | 'thought' | 'reports'
export type PresentTab = 'dims' | 'trips' | 'food' | 'play'
export type FutureTab = 'goals' | 'ideas' | 'maybe'

export type TenseRoute =
  | { tense: 'past'; tab: PastTab }
  | { tense: 'present'; tab: PresentTab }
  | { tense: 'future'; tab: FutureTab }

const PAST_TABS = new Set<string>(['views', 'islands', 'principles', 'timeline', 'dossier', 'thought', 'reports'])
const PRESENT_TABS = new Set<string>(['dims', 'trips', 'food', 'play'])
const FUTURE_TABS = new Set<string>(['goals', 'ideas', 'maybe'])

/** 解析 #past[/tab]、#present[/tab]、#future[/tab]（以及需要落到 #past 的 #view/…、#insight/…） */
export function parseTenseRoute(hash: string): TenseRoute | null {
  const h = stripQuery(hash)
  if (h === '#past' || h.startsWith('#past/')) {
    const seg = h.slice('#past'.length).replace(/^\//, '').split('/')[0] ?? ''
    const tab: PastTab = PAST_TABS.has(seg) ? (seg as PastTab) : 'views'
    return { tense: 'past', tab }
  }
  if (h.startsWith('#view/')) return { tense: 'past', tab: 'views' }
  if (h === '#reports') return { tense: 'past', tab: 'reports' } // 5.2.0：報告庫捷徑
  if (h === '#insight' || h.startsWith('#insight/')) return { tense: 'past', tab: 'islands' }
  if (h === '#present' || h.startsWith('#present/')) {
    const seg = h.slice('#present'.length).replace(/^\//, '').split('/')[0] ?? ''
    const tab: PresentTab = PRESENT_TABS.has(seg) ? (seg as PresentTab) : 'dims'
    return { tense: 'present', tab }
  }
  if (h === '#future' || h.startsWith('#future/')) {
    const seg = h.slice('#future'.length).replace(/^\//, '').split('/')[0] ?? ''
    const tab: FutureTab = FUTURE_TABS.has(seg) ? (seg as FutureTab) : 'goals'
    return { tense: 'future', tab }
  }
  return null
}

/** 判斷鍵盤事件是否應觸發 [ / ] 時間軸平移（在輸入框內或按著修飾鍵時忽略） */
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
