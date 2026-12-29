// 一片海管的網址：今天（空的 hash）、#sea/<地方>/<哪一件>、#time/<層級>/<期別>/<站>、#isles、#isle/<業務>/<步驟>、#case/<案件>/<第幾段>，
// 以及舊時間軸網址（#past/timeline…、#graph/timeline…）收進海上。
import type { TimeLevel } from './seaData'

const LEVELS = new Set<string>(['day', 'week', 'month', 'quarter', 'year'])
const DIM_KEYS = new Set<string>(['lifeFreedom', 'fitness', 'calm', 'mind', 'social', 'travel'])
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const ISO_WEEK = /^(\d{4})-W(\d{1,2})$/i
const ZH_WEEK = /^(\d{4})-第(\d{1,2})週$/
const ISO_MONTH = /^(\d{4})-(\d{1,2})$/
const ISO_QUARTER = /^(\d{4})-Q([1-4])$/i
const ISO_YEAR = /^(\d{4})$/

const safeDecode = (s: string): string => {
  try { return decodeURIComponent(s) } catch { return s }
}

/** 週別／月別／季別正規化（例如 2026-第5週 → 2026-W05、2026-q4 → 2026-Q4） */
export function normalizePeriodKey(level: TimeLevel, rawKey: string): string {
  const k = safeDecode(rawKey).trim()
  if (level === 'week') {
    const zh = ZH_WEEK.exec(k)
    if (zh) return `${zh[1]}-W${zh[2]!.padStart(2, '0')}`
    const w = ISO_WEEK.exec(k)
    if (w) return `${w[1]}-W${w[2]!.padStart(2, '0')}`
  }
  if (level === 'month') {
    const m = ISO_MONTH.exec(k)
    if (m) return `${m[1]}-${m[2]!.padStart(2, '0')}`
  }
  if (level === 'quarter') {
    const q = ISO_QUARTER.exec(k)
    if (q) return `${q[1]}-Q${q[2]}`
  }
  return k
}

/** 依單期代號推斷層級（給 #sea/days/<id> 等無層級別名用） */
export function inferTimeLevel(rawId: string): { level: TimeLevel; key: string } | null {
  const id = safeDecode(rawId).trim()
  if (!id) return null
  if (ISO_DAY.test(id)) return { level: 'day', key: id }
  if (ISO_WEEK.test(id) || ZH_WEEK.test(id)) return { level: 'week', key: normalizePeriodKey('week', id) }
  if (ISO_QUARTER.test(id)) return { level: 'quarter', key: normalizePeriodKey('quarter', id) }
  if (ISO_MONTH.test(id)) return { level: 'month', key: normalizePeriodKey('month', id) }
  if (ISO_YEAR.test(id)) return { level: 'year', key: id }
  return null
}

/** 是否為舊時間軸網址（#past/timeline…、#graph/timeline…） */
export function isLegacyTimelineHash(hash: string): boolean {
  const h = hash.replace(/^#/, '').split('?')[0]!.split('#')[0]!
  return h === 'past/timeline' || h.startsWith('past/timeline/') || h === 'graph/timeline' || h.startsWith('graph/timeline/')
}

/**
 * 把舊時間軸網址（#past/timeline…、#graph/timeline…）、#sea/days… 與 #time/… 正規化成標準的 #time/<層級>(/<期別>(/<站>))。
 * 支援查詢參數 ?stop=<站> 或第二段錨點 #<站>；不屬於時間軸的網址回 null。
 */
export function canonicalSeaTimeHash(hash: string): string | null {
  const stripped = hash.replace(/^#/, '').trim()
  if (!stripped) return null

  // 拆出可能附帶的第二段錨點（例：#past/timeline/day/2026-12-25#done）與 query（例：?stop=done&from=...）
  let pathAndQuery = stripped
  let anchor = ''
  const hashIdx = stripped.indexOf('#')
  if (hashIdx >= 0) {
    pathAndQuery = stripped.slice(0, hashIdx)
    anchor = safeDecode(stripped.slice(hashIdx + 1)).trim()
  }
  const qIdx = pathAndQuery.indexOf('?')
  const path = (qIdx >= 0 ? pathAndQuery.slice(0, qIdx) : pathAndQuery).replace(/\/+$/, '')
  const query = qIdx >= 0 ? pathAndQuery.slice(qIdx + 1) : ''
  let queryStop = ''
  let queryPhrase = ''
  if (query) {
    try {
      const sp = new URLSearchParams(query)
      queryStop = (sp.get('stop') || sp.get('section') || '').trim()
      queryPhrase = (sp.get('ph') || '').trim()
    } catch { /* ignore */ }
  }

  const fmt = (level: TimeLevel, key?: string, stop?: string): string => {
    let out = `#time/${level}`
    if (key) {
      out += `/${encodeURIComponent(normalizePeriodKey(level, key))}`
      const st = (stop || queryStop || anchor).trim()
      if (st) out += `/${encodeURIComponent(st)}`
      if (queryPhrase) out += `?ph=${encodeURIComponent(queryPhrase)}`
    }
    return out
  }

  // 1. 舊網址：#past/timeline…、#graph/timeline…
  if (path === 'past/timeline' || path === 'graph/timeline') return '#time/day'
  const legacy = /^(?:past|graph)\/timeline\/(.+)$/.exec(path)
  if (legacy) {
    const segs = legacy[1]!.split('/').filter(Boolean)
    const head = (segs[0] ?? '').toLowerCase()
    if (LEVELS.has(head)) {
      const lv = head as TimeLevel
      const key = segs[1] ? safeDecode(segs[1]) : undefined
      const stop = segs[2] ? safeDecode(segs.slice(2).join('/')) : undefined
      return fmt(lv, key, stop)
    }
    // 別名如 #past/timeline/2026-12-25 或 #graph/timeline/2026-W52
    const inferred = inferTimeLevel(segs[0] ?? '')
    if (inferred) {
      const stop = segs[1] ? safeDecode(segs.slice(1).join('/')) : undefined
      return fmt(inferred.level, inferred.key, stop)
    }
    return '#time/day'
  }

  // 2. #sea/days 或 #sea/days/<id>
  if (path === 'sea/days') return '#time/day'
  if (path.startsWith('sea/days/')) {
    const segs = path.slice('sea/days/'.length).split('/').filter(Boolean)
    const inferred = inferTimeLevel(segs[0] ?? '')
    if (inferred) {
      const stop = segs[1] ? safeDecode(segs.slice(1).join('/')) : undefined
      return fmt(inferred.level, inferred.key, stop)
    }
    return '#time/day'
  }

  // 3. #time/…
  if (path === 'time') return '#time/day'
  if (path.startsWith('time/')) {
    const segs = path.slice('time/'.length).split('/').filter(Boolean)
    const head = (segs[0] ?? '').toLowerCase()
    if (LEVELS.has(head)) {
      const lv = head as TimeLevel
      const key = segs[1] ? safeDecode(segs[1]) : undefined
      const stop = segs[2] ? safeDecode(segs.slice(2).join('/')) : undefined
      return fmt(lv, key, stop)
    }
    const inferred = inferTimeLevel(segs[0] ?? '')
    if (inferred) {
      const stop = segs[1] ? safeDecode(segs.slice(1).join('/')) : undefined
      return fmt(inferred.level, inferred.key, stop)
    }
    return '#time/day'
  }

  return null
}

/** 指向海上單日的標準網址 */
export function seaTimeDayHash(date: string): string {
  return ISO_DAY.test(date) ? `#time/day/${date}` : '#time/day'
}

/**
 * 把舊頁網址（#food、#trips、#dim/…、#present/food、#present/trips、#isle/<h>/pier、
 * 以及念頭相關的 #ideas…、#future/ideas、#future/maybe、#thought、#past/thought、
 * #past/views、#past/islands、#past/principles、#view/…、#insight/…）正規化成海上的標準位置；
 * 不屬於這些舊網址的回 null。
 */
export function canonicalSeaPlaceHash(hash: string): string | null {
  const stripped = hash.replace(/^#/, '').trim()
  if (!stripped) return null
  const withoutAnchor = stripped.split('#')[0]!
  const qIdx = withoutAnchor.indexOf('?')
  const path = (qIdx >= 0 ? withoutAnchor.slice(0, qIdx) : withoutAnchor).replace(/\/+$/, '')
  const query = qIdx >= 0 ? withoutAnchor.slice(qIdx + 1) : ''

  // 一件東西：認得的種類到它在海上的位置，其餘（物件、概念、原文）用名字在海上找
  const thing = /^(?:dossier|past\/dossier|crew|thing)\/([a-z]+)\/(.+)$/.exec(path)
  if (thing) { const id = encodeURIComponent(safeDecode(thing[2]!).trim()); return KIND_PLACE[thing[1]!]?.(id) ?? `#sea/find/${id}` }
  if (path === 'crew' || path === 'relations' || path.startsWith('relations/') || path === 'graph') return '#sea/cases'
  // 這片海怎麼運作的
  if (path === 'architecture' || path.startsWith('architecture/')) return '#sea/tower/~flow'
  if (path === 'repos' || path.startsWith('repos/')) return '#sea/tower/~repos'
  // 以前的四個地方
  if (path === 'home' || path === 'legacy') return '#'
  if (path === 'present' || path === 'dim') return '#sea/dims'
  if (path === 'present/play') return '#sea/trips'
  if (path === 'past' || path === 'thing') return '#time/day'
  if (path === 'dossier' || path === 'past/dossier' || path.startsWith('past/dossier/')) return '#sea/cases'
  if (path === 'knowledge') return '#sea/stars'
  if (path.startsWith('knowledge/')) return `#sea/stars/${encodeURIComponent(safeDecode(path.slice('knowledge/'.length).split('/')[0]!).trim())}`
  if (path === 'reports' || path === 'past/reports' || path.startsWith('past/reports/')) return '#sea/reports'
  const ring = /^year(?:\/(20\d{2}))?$/.exec(path)
  if (ring) return ring[1] ? `#sea/year/${ring[1]}` : '#sea/year'
  if (path === 'goal' || path === 'future') return '#sea/sun'
  if (path.startsWith('goal/')) return `#sea/sun/${encodeURIComponent(safeDecode(path.slice('goal/'.length).split('/')[0]!).trim())}`

  if (path === 'food/nearby') return '#sea/trips/nearby'
  if (path === 'food' || path.startsWith('food/') || path === 'present/food' || path.startsWith('present/food/')) {
    return '#sea/trips'
  }
  if (path === 'trips' || path === 'present/trips' || path.startsWith('present/trips/')) {
    return '#sea/trips'
  }
  if (path.startsWith('trips/')) {
    const id = safeDecode(path.slice('trips/'.length)).trim()
    return id ? `#sea/trips/trip-${encodeURIComponent(id)}` : '#sea/trips'
  }
  if (path.startsWith('dim/')) {
    const key = safeDecode(path.slice('dim/'.length).split('/')[0] ?? '').trim()
    if (!DIM_KEYS.has(key)) return '#sea/dims'
    if (key === 'travel' && query) {
      try {
        const q = new URLSearchParams(query)
        if (q.get('chip') === 'want') return '#sea/trips/want'
        if (q.has('map')) return '#sea/trips'
      } catch { /* ignore */ }
    }
    return `#sea/dims/${key}`
  }
  const pier = /^isle\/([^/]+)\/pier$/.exec(path)
  if (pier) return `#isle/${pier[1]}`

  // 念頭：想法、可能的想法、怎麼想的
  if (path === 'ideas' || path === 'future/ideas' || path === 'ideas/all' || path === 'ideas/w' || path.startsWith('ideas/w/')) {
    return '#sea/ideas'
  }
  if (path === 'future/maybe' || path === 'ideas/maybe') {
    return '#sea/ideas/maybe'
  }
  if (path.startsWith('ideas/maybe/')) {
    const id = safeDecode(path.slice('ideas/maybe/'.length).split('/')[0] ?? '').trim()
    return /^X-[\w-]+$/.test(id) ? `#sea/ideas/${encodeURIComponent(id)}` : '#sea/ideas/maybe'
  }
  if (path.startsWith('ideas/')) {
    const id = safeDecode(path.slice('ideas/'.length).split('/')[0] ?? '').trim()
    if (/^(?:IDEA|X)-[\w-]+$/.test(id)) return `#sea/ideas/${encodeURIComponent(id)}`
    return '#sea/ideas'
  }
  if (path === 'thought' || path === 'past/thought' || path.startsWith('past/thought/')) {
    return '#sea/ideas/how'
  }

  // 念頭：心得、人生觀、判準
  if (
    path === 'past/views' || path.startsWith('past/views/') ||
    path === 'past/islands' || path.startsWith('past/islands/') ||
    path === 'view' || path === 'insight' || path === 'past/principles'
  ) {
    return '#sea/heart'
  }
  if (path.startsWith('view/')) {
    const id = safeDecode(path.slice('view/'.length).split('/')[0] ?? '').trim()
    return id ? `#sea/heart/${encodeURIComponent(id)}` : '#sea/heart'
  }
  if (path.startsWith('past/principles/')) {
    const id = safeDecode(path.slice('past/principles/'.length).split('/')[0] ?? '').trim()
    return id ? `#sea/heart/${encodeURIComponent(id)}` : '#sea/heart'
  }
  if (path.startsWith('insight/')) {
    const id = safeDecode(path.slice('insight/'.length).split('/')[0] ?? '').trim()
    return id ? `#sea/heart/${encodeURIComponent(id)}` : '#sea/heart'
  }
  // 舊頁裡沒有單獨收過來的分頁：到那一塊
  if (path.startsWith('present/')) return '#sea/dims'
  if (path.startsWith('past/')) return '#time/day'
  if (path.startsWith('future/')) return '#sea/sun'
  return null
}

/** 舊頁網址裡的「這是什麼」→ 海上的地方 */
const KIND_PLACE: Record<string, (id: string) => string> = {
  case: (id) => `#sea/cases/${id}`, person: (id) => `#sea/people/${id}`, idea: (id) => `#sea/ideas/${id}`, topic: (id) => `#sea/stars/${id}`,
  insight: (id) => `#sea/heart/${id}`, view: (id) => `#sea/heart/${id}`, principle: (id) => `#sea/heart/${id}`, trip: (id) => `#sea/trips/trip-${id}`, place: (id) => `#sea/trips/${id}`,
  event: (id) => `#sea/event/${id}`, diary: (id) => (ISO_DAY.test(safeDecode(id)) ? `#time/day/${id}` : '#time/day'), goal: (id) => `#sea/sun/${id}`, repo: (id) => `#sea/tower/r-${id}`,
}

export function isSeaHash(hash: string): boolean {
  const h = hash.replace(/^#/, '').split('?')[0]!.split('#')[0]!
  return h === '' || h === 'isles' || h === 'time' || h === 'time/' || /^(sea|isle|case|time)\/./.test(h) || isLegacyTimelineHash(hash) || canonicalSeaPlaceHash(hash) !== null
}
