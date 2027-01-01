// 時間軸資料記憶體快取（SWR 背景更新＋並發去重＋預抓＋登出清除）。
// 以解鎖密碼 pw 隔離；pw 改變或登出時立刻清空所有快取，不留給下一位使用者。
import { apiFetchIdeas, type IdeaItem } from './boardApi'
import { apiFetchDailyLife, apiFetchTasksDone, type DailyLife, type TasksDone } from './milestones'
import { apiSearchPreview } from './omniSearchApi'
import {
  apiFetchTimelineDetail,
  apiFetchTimelineList,
  type TimelineDetail,
  type TimelineItem,
  type TimelineLevel,
} from './timelineApi'
import { apiFetchTrips, type Trip } from './tripsApi'

export interface MilestonesSource {
  ideas: IdeaItem[]
  tasks: TasksDone | null
  life: DailyLife | null
}

interface CacheEntry<T> {
  value: T
  fetchedAt: number
}

/** 同一筆資料 3 秒內剛重驗過就不再重複打背景請求，避免連續點擊造成多餘流量 */
const REVALIDATE_MIN_MS = 3000

let ownerPw: string | null = null
const listCache = new Map<TimelineLevel, CacheEntry<TimelineItem[]>>()
const listInflight = new Map<TimelineLevel, Promise<TimelineItem[]>>()

const detailCache = new Map<string, CacheEntry<{ detail: TimelineDetail | null; err: boolean }>>()
const detailInflight = new Map<string, Promise<{ detail: TimelineDetail | null; err: boolean }>>()

const diaryCache = new Map<string, CacheEntry<string | null>>()
const diaryInflight = new Map<string, Promise<string | null>>()

let tripsCache: CacheEntry<Trip[] | null> | null = null
let tripsInflight: Promise<Trip[] | null> | null = null

let msCache: CacheEntry<MilestonesSource> | null = null
let msInflight: Promise<MilestonesSource> | null = null

let sceneChunkPromise: Promise<typeof import('./dimscene/scene')> | null = null

/** 清空全部時間軸快取（登出、密碼失效或換帳號時必須呼叫） */
export function clearTimelineCache(): void {
  ownerPw = null
  listCache.clear()
  listInflight.clear()
  detailCache.clear()
  detailInflight.clear()
  diaryCache.clear()
  diaryInflight.clear()
  tripsCache = null
  tripsInflight = null
  msCache = null
  msInflight = null
}

/** 確認目前快取屬於同一個 pw；若 pw 為空或不同，立即清空 */
export function ensureCacheOwner(pw: string | null): boolean {
  if (!pw) {
    if (ownerPw !== null) clearTimelineCache()
    return false
  }
  if (ownerPw !== null && ownerPw !== pw) {
    clearTimelineCache()
  }
  ownerPw = pw
  return true
}

const detailKey = (level: TimelineLevel, periodKey: string) => `${level}/${periodKey}`

export function peekTimelineList(pw: string, level: TimelineLevel): TimelineItem[] | null {
  if (!ensureCacheOwner(pw)) return null
  return listCache.get(level)?.value ?? null
}

/** 第一頁先交出去，剩下的一次拿多一點（日子有兩千多天），一路拿到最早那一期。舊後端一頁最多給 100，照樣拿得完 */
async function fetchWholeList(
  pw: string,
  level: TimelineLevel,
  alive: () => boolean,
  onFirst?: (items: TimelineItem[]) => void,
): Promise<{ items: TimelineItem[]; whole: boolean }> {
  const first = await apiFetchTimelineList(pw, level, null, 100)
  const items = [...first.items]
  const seen = new Set(items.map((x) => x.periodKey))
  let cursor = first.nextCursor ?? null, tries = 0
  if (cursor) onFirst?.([...items])
  while (cursor) {
    if (!alive()) return { items, whole: false }
    try {
      const page: Awaited<ReturnType<typeof apiFetchTimelineList>> = await apiFetchTimelineList(pw, level, cursor, 1000)
      const fresh = page.items.filter((x) => !seen.has(x.periodKey))
      for (const x of fresh) { seen.add(x.periodKey); items.push(x) }
      tries = 0
      cursor = fresh.length && page.nextCursor !== cursor ? page.nextCursor : null // 沒有往前就停，不要繞圈
    } catch {
      if (++tries > 2) return { items, whole: false } // 一時斷線先再試兩次
      await new Promise((ok) => setTimeout(ok, 400 * tries))
    }
  }
  return { items, whole: true }
}

export function fetchTimelineListCached(
  pw: string,
  level: TimelineLevel,
  opts?: { force?: boolean; onFirst?: (items: TimelineItem[]) => void },
): Promise<TimelineItem[]> {
  if (!ensureCacheOwner(pw)) return Promise.resolve([])
  const existing = listCache.get(level)
  const freshEnough = existing && !opts?.force && Date.now() - existing.fetchedAt < REVALIDATE_MIN_MS
  if (freshEnough) return Promise.resolve(existing.value)
  const inflight = listInflight.get(level)
  if (inflight) return inflight
  const capturedPw = pw
  const p = fetchWholeList(pw, level, () => ownerPw === capturedPw, opts?.onFirst)
    .then(({ items, whole }) => {
      // 中途斷掉的先用著，不存成最新的，下次會再抓
      if (whole && ownerPw === capturedPw) {
        listCache.set(level, { value: items, fetchedAt: Date.now() })
      }
      return items
    })
    .catch(() => existing?.value ?? [])
    .finally(() => {
      if (listInflight.get(level) === p) listInflight.delete(level)
    })
  listInflight.set(level, p)
  return p
}

export function peekTimelineDetail(
  pw: string,
  level: TimelineLevel,
  periodKey: string,
): { detail: TimelineDetail | null; err: boolean } | null {
  if (!ensureCacheOwner(pw)) return null
  return detailCache.get(detailKey(level, periodKey))?.value ?? null
}

export function fetchTimelineDetailCached(
  pw: string,
  level: TimelineLevel,
  periodKey: string,
  opts?: { force?: boolean },
): Promise<{ detail: TimelineDetail | null; err: boolean }> {
  if (!ensureCacheOwner(pw)) return Promise.resolve({ detail: null, err: false })
  const k = detailKey(level, periodKey)
  const existing = detailCache.get(k)
  const freshEnough = existing && !opts?.force && Date.now() - existing.fetchedAt < REVALIDATE_MIN_MS
  if (freshEnough) return Promise.resolve(existing.value)
  const inflight = detailInflight.get(k)
  if (inflight) return inflight
  const capturedPw = pw
  const p = apiFetchTimelineDetail(pw, level, periodKey)
    .then((detail) => {
      const val = { detail, err: false }
      if (ownerPw === capturedPw) {
        detailCache.set(k, { value: val, fetchedAt: Date.now() })
      }
      return val
    })
    .catch((e: unknown) => {
      const msg = e instanceof Error ? e.message : ''
      const is404 = msg.includes('404')
      const val = { detail: null, err: !is404 }
      // 404 可短暫快取（避免反覆重打已知無報告的日期）；網路錯誤不蓋掉既有快取
      if (ownerPw === capturedPw && is404) {
        detailCache.set(k, { value: val, fetchedAt: Date.now() })
      }
      return existing ? existing.value : val
    })
    .finally(() => {
      if (detailInflight.get(k) === p) detailInflight.delete(k)
    })
  detailInflight.set(k, p)
  return p
}

export function peekDiaryPreview(pw: string, date: string): string | null | undefined {
  if (!ensureCacheOwner(pw)) return undefined
  const hit = diaryCache.get(date)
  return hit ? hit.value : undefined
}

export function fetchDiaryPreviewCached(
  pw: string,
  date: string,
  opts?: { force?: boolean },
): Promise<string | null> {
  if (!ensureCacheOwner(pw)) return Promise.resolve(null)
  const existing = diaryCache.get(date)
  const freshEnough = existing && !opts?.force && Date.now() - existing.fetchedAt < REVALIDATE_MIN_MS
  if (freshEnough) return Promise.resolve(existing.value)
  const inflight = diaryInflight.get(date)
  if (inflight) return inflight
  const capturedPw = pw
  const p = apiSearchPreview(pw, 'diary', date)
    .then((res) => {
      const val = res?.bodyMd || res?.one || null
      if (ownerPw === capturedPw) {
        diaryCache.set(date, { value: val, fetchedAt: Date.now() })
      }
      return val
    })
    .catch(() => existing?.value ?? null)
    .finally(() => {
      if (diaryInflight.get(date) === p) diaryInflight.delete(date)
    })
  diaryInflight.set(date, p)
  return p
}

export function peekTrips(pw: string): Trip[] | null | undefined {
  if (!ensureCacheOwner(pw)) return undefined
  return tripsCache ? tripsCache.value : undefined
}

export function fetchTripsCached(pw: string): Promise<Trip[] | null> {
  if (!ensureCacheOwner(pw)) return Promise.resolve(null)
  if (tripsCache && Date.now() - tripsCache.fetchedAt < REVALIDATE_MIN_MS) {
    return Promise.resolve(tripsCache.value)
  }
  if (tripsInflight) return tripsInflight
  const capturedPw = pw
  const p = apiFetchTrips(pw)
    .then((r) => {
      if (ownerPw === capturedPw) {
        tripsCache = { value: r.trips, fetchedAt: Date.now() }
      }
      return r.trips
    })
    .catch(() => tripsCache?.value ?? null)
    .finally(() => {
      if (tripsInflight === p) tripsInflight = null
    })
  tripsInflight = p
  return p
}

export function peekMilestonesSource(pw: string): MilestonesSource | null {
  if (!ensureCacheOwner(pw)) return null
  return msCache?.value ?? null
}

export function fetchMilestonesSourceCached(pw: string): Promise<MilestonesSource> {
  if (!ensureCacheOwner(pw)) return Promise.resolve({ ideas: [], tasks: null, life: null })
  if (msCache && Date.now() - msCache.fetchedAt < REVALIDATE_MIN_MS) {
    return Promise.resolve(msCache.value)
  }
  if (msInflight) return msInflight
  const capturedPw = pw
  const prev = msCache?.value ?? null
  let failed = false
  const p = Promise.all([
    apiFetchIdeas(pw).then((r) => r.ideas, () => { failed = true; return prev?.ideas ?? [] }),
    apiFetchTasksDone(pw).catch(() => { failed = true; return prev?.tasks ?? null }),
    apiFetchDailyLife(pw).catch(() => { failed = true; return prev?.life ?? null }),
  ])
    .then(([ideas, tasks, life]) => {
      const val = { ideas, tasks, life }
      // 有一支沒抓到就不當成最新的存起來，下次再抓；沒抓到的那支先沿用上一份
      if (ownerPw === capturedPw && !failed) {
        msCache = { value: val, fetchedAt: Date.now() }
      }
      return val
    })
    .finally(() => {
      if (msInflight === p) msInflight = null
    })
  msInflight = p
  return p
}

/** 檢查兩份 TimelineDetail 的關鍵內容是否相同，避免 SWR 背景更新無變化時多餘重繪 */
export function sameDetail(a: TimelineDetail | null, b: TimelineDetail | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.periodKey === b.periodKey &&
    a.bodyMd === b.bodyMd &&
    a.summary === b.summary &&
    a.title === b.title &&
    a.eventCount === b.eventCount &&
    a.hasReport === b.hasReport &&
    (a.children?.length ?? 0) === (b.children?.length ?? 0)
  )
}

/** 檢查兩個清單是否實質相同 */
export function sameTimelineList(a: readonly TimelineItem[], b: readonly TimelineItem[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.periodKey !== b[i]!.periodKey || a[i]!.hasReport !== b[i]!.hasReport || a[i]!.summary !== b[i]!.summary) {
      return false
    }
  }
  return true
}

/** 預載 3D 場景模組 chunk，與 API 並行減少開啟延遲 */
export function preloadSceneChunk(): Promise<typeof import('./dimscene/scene')> {
  if (!sceneChunkPromise) {
    sceneChunkPromise = import('./dimscene/scene').catch((e) => {
      sceneChunkPromise = null
      throw e
    })
  }
  return sceneChunkPromise
}
