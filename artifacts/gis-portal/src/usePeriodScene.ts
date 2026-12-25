// 週／月／季／年報場景的資料載入（沿用 timelineCache：快取瞬間呈現＋打破請求瀑布＋SWR 背景更新＋前後期預抓）。
import { useEffect, useMemo, useRef, useState } from 'react'
import { periodStory, type PeriodChildInfo, type PeriodLevel } from './dimscene/period'
import type { Story } from './dimscene/types'
import { buildMilestones, type Milestones } from './milestones'
import { eachDay } from './periodStats'
import type { TimelineDetail, TimelineItem, TimelineLevel } from './timelineApi'
import {
  fetchMilestonesSourceCached,
  fetchTimelineDetailCached,
  fetchTimelineListCached,
  peekMilestonesSource,
  peekTimelineDetail,
  peekTimelineList,
  sameDetail,
  sameTimelineList,
  type MilestonesSource,
} from './timelineCache'

export interface PeriodSceneState {
  level: PeriodLevel | null
  story: Story | null
  periodKey: string | null
  prevKey: string | null
  nextKey: string | null
  detail: TimelineDetail | null
  children: PeriodChildInfo[]
  milestones: Milestones | null
  loading: boolean
  loadError: boolean
}

const CHILD_LEVEL: Record<PeriodLevel, TimelineLevel> = {
  week: 'day',
  month: 'week',
  quarter: 'month',
  year: 'quarter',
}

function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  if (!aStart || !aEnd || !bStart || !bEnd) return false
  return aStart <= bEnd && aEnd >= bStart
}

function normScore(total: number | null | undefined): number | null {
  if (typeof total !== 'number' || !Number.isFinite(total)) return null
  return total <= 20 ? Math.round(total * 5) : Math.round(total)
}

/** 依區間與下級清單算出需要抓哪些下級詳情 key（純函式，方便與主 detail 並行發送） */
export function resolveChildKeysToFetch(
  level: PeriodLevel,
  startDate: string,
  endDate: string,
  childItems: readonly TimelineItem[],
): string[] {
  if (!startDate || !endDate) return []
  if (level === 'week') {
    const days = eachDay([startDate, endDate]).slice(0, 7)
    const knownDays = childItems.length > 0
      ? new Set(childItems.filter((x) => x.hasReport).map((x) => x.periodKey))
      : null
    const oldest = childItems.reduce((a, x) => (x.periodKey < a ? x.periodKey : a), '9999')
    return knownDays ? days.filter((d) => knownDays.has(d) || d < oldest) : days
  }
  return childItems
    .filter((x) => x.hasReport && overlaps(x.startDate, x.endDate, startDate, endDate))
    .slice(0, 6)
    .map((x) => x.periodKey)
}

/** 下級清單的識別：層級對得上才算到貨；哪幾期、有沒有報告變了就不同 */
export function childSignature(level: PeriodLevel | null, childList: { forLevel: TimelineLevel | null; items: readonly TimelineItem[] }): string {
  if (!level || childList.forLevel !== CHILD_LEVEL[level]) return ''
  return childList.items.map((x) => `${x.periodKey}${x.hasReport ? '+' : '-'}`).join('|')
}

function sameChildDetails(
  a: Record<string, TimelineDetail | null>,
  b: Record<string, TimelineDetail | null>,
): boolean {
  const ka = Object.keys(a), kb = Object.keys(b)
  if (ka.length !== kb.length) return false
  for (const k of ka) {
    if (!sameDetail(a[k] ?? null, b[k] ?? null)) return false
  }
  return true
}

export function usePeriodScene(level: PeriodLevel | null, pw: string, want: string | null, todayIso: string): PeriodSceneState {
  const [list, setList] = useState<{ forLevel: PeriodLevel | null; ready: boolean; items: TimelineItem[] }>(() => {
    const cached = level && pw ? peekTimelineList(pw, level) : null
    return cached && level ? { forLevel: level, ready: true, items: cached } : { forLevel: null, ready: false, items: [] }
  })
  const [childList, setChildList] = useState<{ forLevel: TimelineLevel | null; items: TimelineItem[] }>(() => {
    const clv = level ? CHILD_LEVEL[level] : null
    const cached = clv && pw ? peekTimelineList(pw, clv) : null
    return cached && clv ? { forLevel: clv, items: cached } : { forLevel: null, items: [] }
  })
  const [dayList, setDayList] = useState<{ ready: boolean; items: TimelineItem[] }>(() => {
    const cached = level && pw ? peekTimelineList(pw, 'day') : null
    return cached ? { ready: true, items: cached } : { ready: false, items: [] }
  })
  const [msSrc, setMsSrc] = useState<{ src: MilestonesSource; ready: boolean }>(() => {
    const cached = level && pw ? peekMilestonesSource(pw) : null
    return cached ? { src: cached, ready: true } : { src: { ideas: [], tasks: null, life: null }, ready: false }
  })
  const [fetched, setFetched] = useState<{
    forId: string | null
    detail: TimelineDetail | null
    childDetails: Record<string, TimelineDetail | null>
    loading: boolean
    loadError: boolean
  }>({ forId: null, detail: null, childDetails: {}, loading: false, loadError: false })
  const runRef = useRef(0)

  // 抓本期清單與下級清單（有快取先用，背景 SWR 更新；week 的下級就是 day，快取層會自動去重只發一次）
  useEffect(() => {
    if (!level) return
    let dead = false
    const cached = peekTimelineList(pw, level)
    if (cached) {
      setList((was) => (was.forLevel === level && was.ready && sameTimelineList(was.items, cached) ? was : { forLevel: level, ready: true, items: cached }))
    } else {
      setList({ forLevel: level, ready: false, items: [] })
    }
    void fetchTimelineListCached(pw, level).then((items) => {
      if (dead) return
      setList((was) => (was.forLevel === level && was.ready && sameTimelineList(was.items, items) ? was : { forLevel: level, ready: true, items }))
    })

    const clv = CHILD_LEVEL[level]
    const cachedChild = peekTimelineList(pw, clv)
    if (cachedChild) {
      setChildList((was) => (was.forLevel === clv && sameTimelineList(was.items, cachedChild) ? was : { forLevel: clv, items: cachedChild }))
    } else {
      setChildList({ forLevel: clv, items: [] })
    }
    void fetchTimelineListCached(pw, clv).then((items) => {
      if (dead) return
      setChildList((was) => (was.forLevel === clv && sameTimelineList(was.items, items) ? was : { forLevel: clv, items }))
    })
    return () => { dead = true }
  }, [level, pw])

  // 日報清單（輕量一次抓取，用來幫月／季／年各站計算真實日報分數平均）
  useEffect(() => {
    if (!level) return
    let dead = false
    const cached = peekTimelineList(pw, 'day')
    if (cached) setDayList((was) => (was.ready && sameTimelineList(was.items, cached) ? was : { ready: true, items: cached }))
    void fetchTimelineListCached(pw, 'day').then((items) => {
      if (dead) return
      setDayList((was) => (was.ready && sameTimelineList(was.items, items) ? was : { ready: true, items }))
    })
    return () => { dead = true }
  }, [level, pw])

  // 里程碑來源（非首幀必要：有快取立刻用，沒有則等主報告回來後再補抓，避免冷開時搶佔瀏覽器 6 條連線）
  useEffect(() => {
    if (!level) return
    let dead = false
    const cached = peekMilestonesSource(pw)
    if (cached) setMsSrc((was) => (was.ready && was.src === cached ? was : { src: cached, ready: true }))
    if (fetched.loading || !fetched.detail) return
    void fetchMilestonesSourceCached(pw).then((src) => {
      // 內容沒變就不動，免得場景白白重排
      if (!dead) setMsSrc((was) => (was.ready && JSON.stringify(was.src) === JSON.stringify(src) ? was : { src, ready: true }))
    })
    return () => { dead = true }
  }, [level, pw, fetched.loading, fetched.detail])

  const activeKey = useMemo(() => {
    if (!level) return null
    if (want) return want
    if (list.forLevel !== level || !list.ready) return null
    return list.items.find((x) => x.hasReport)?.periodKey ?? list.items[0]?.periodKey ?? null
  }, [level, want, list])

  const { prevKey, nextKey } = useMemo(() => {
    if (!level || !activeKey || list.forLevel !== level) return { prevKey: null, nextKey: null }
    const items = list.items
    const idx = items.findIndex((x) => x.periodKey === activeKey)
    if (idx >= 0) {
      return {
        prevKey: items[idx + 1]?.periodKey ?? null,
        nextKey: idx > 0 ? items[idx - 1]!.periodKey : null,
      }
    }
    const older = items.find((x) => x.periodKey < activeKey)?.periodKey ?? null
    const newer = [...items].reverse().find((x) => x.periodKey > activeKey)?.periodKey ?? null
    return { prevKey: older, nextKey: newer }
  }, [level, activeKey, list])

  const targetId = level && activeKey ? `${level}/${activeKey}` : null
  const activeListItem = useMemo(
    () => (level && activeKey && list.forLevel === level ? list.items.find((x) => x.periodKey === activeKey) ?? null : null),
    [level, activeKey, list],
  )
  // 下級清單可能比主報告晚到：到貨（或內容變了）就要再補抓下級詳情，否則各站的說明會缺一段
  const childSig = useMemo(() => childSignature(level, childList), [level, childList])
  const childListRef = useRef(childList)
  childListRef.current = childList

  // 抓該期報告詳情，並用 list 已知的 startDate/endDate 與下級清單同步並行抓下級詳情（消除多波瀑布！）
  useEffect(() => {
    if (!level || !activeKey || !targetId) return
    const me = ++runRef.current
    const clv = CHILD_LEVEL[level]
    const curChildItems = childListRef.current.forLevel === clv ? childListRef.current.items : (peekTimelineList(pw, clv) ?? [])
    const knownKeys = activeListItem
      ? resolveChildKeysToFetch(level, activeListItem.startDate, activeListItem.endDate, curChildItems)
      : []

    // 檢查快取：若主詳情已在快取中，立刻呈現（0ms！），同時在背景 SWR 更新
    const cachedMain = peekTimelineDetail(pw, level, activeKey)
    if (cachedMain) {
      const cachedKids: Record<string, TimelineDetail | null> = {}
      for (const k of knownKeys) {
        const ck = peekTimelineDetail(pw, clv, k)
        if (ck) cachedKids[k] = ck.detail
      }
      setFetched((was) => (
        was.forId === targetId && !was.loading && was.loadError === cachedMain.err && sameDetail(was.detail, cachedMain.detail) && sameChildDetails(was.childDetails, cachedKids)
          ? was
          : { forId: targetId, detail: cachedMain.detail, childDetails: cachedKids, loading: false, loadError: cachedMain.err }
      ))
    } else {
      setFetched((was) => ({ ...was, loading: true, loadError: false }))
    }

    // 主詳情與已知區間的下級詳情同一波並行發送！
    const mainP = fetchTimelineDetailCached(pw, level, activeKey)
    const eagerKidsMap = new Map<string, Promise<{ detail: TimelineDetail | null; err: boolean }>>()
    for (const k of knownKeys) {
      eagerKidsMap.set(k, fetchTimelineDetailCached(pw, clv, k))
    }

    void mainP.then(async (mainRes) => {
      if (me !== runRef.current) return
      if (!mainRes.detail) {
        setFetched({ forId: targetId, detail: null, childDetails: {}, loading: false, loadError: mainRes.err })
        return
      }
      const detail = mainRes.detail
      const latestChildItems = childListRef.current.forLevel === clv ? childListRef.current.items : (peekTimelineList(pw, clv) ?? [])
      const finalKeys = resolveChildKeysToFetch(level, detail.startDate, detail.endDate, latestChildItems)

      // 若當初 list 還沒就緒導致有遺漏的下級，先用主詳情立刻呈現畫面，再補齊下級
      const missingKeys = finalKeys.filter((k) => !eagerKidsMap.has(k))
      if (missingKeys.length > 0 && !cachedMain) {
        setFetched({ forId: targetId, detail, childDetails: {}, loading: false, loadError: false })
      }
      for (const k of missingKeys) {
        eagerKidsMap.set(k, fetchTimelineDetailCached(pw, clv, k))
      }

      const childDetails: Record<string, TimelineDetail | null> = {}
      await Promise.all(
        finalKeys.map(async (k) => {
          const r = await eagerKidsMap.get(k)!
          childDetails[k] = r.detail
        }),
      )
      if (me !== runRef.current) return
      setFetched((was) => {
        if (was.forId === targetId && sameDetail(was.detail, detail) && sameChildDetails(was.childDetails, childDetails) && !was.loading && !was.loadError) {
          return was
        }
        return { forId: targetId, detail, childDetails, loading: false, loadError: false }
      })
    })
  }, [level, activeKey, targetId, pw, activeListItem?.startDate, activeListItem?.endDate, childSig])

  // 空檔背景預抓上一期／下一期（含下級詳情）與其他層級清單，讓切換瞬間完成
  useEffect(() => {
    if (!level || !targetId || fetched.forId !== targetId || fetched.loading) return
    const timer = window.setTimeout(() => {
      const clv = CHILD_LEVEL[level]
      const cItems = childListRef.current.forLevel === clv ? childListRef.current.items : (peekTimelineList(pw, clv) ?? [])
      for (const key of [prevKey, nextKey]) {
        if (!key) continue
        void fetchTimelineDetailCached(pw, level, key)
        const item = list.forLevel === level ? list.items.find((x) => x.periodKey === key) : null
        if (item) {
          for (const ck of resolveChildKeysToFetch(level, item.startDate, item.endDate, cItems)) {
            void fetchTimelineDetailCached(pw, clv, ck)
          }
        }
      }
      // 順便預抓其餘層級清單與最新一筆詳情，切日／週／月／季／年瞬間命中快取
      for (const lv of ['day', 'week', 'month', 'quarter', 'year'] as const) {
        if (lv === level) continue
        void fetchTimelineListCached(pw, lv).then((items) => {
          const top = items.find((x) => x.hasReport)?.periodKey ?? items[0]?.periodKey
          if (top) void fetchTimelineDetailCached(pw, lv, top)
        })
      }
    }, 120)
    return () => window.clearTimeout(timer)
  }, [level, targetId, fetched.forId, fetched.loading, prevKey, nextKey, pw, list])

  const detail = targetId && fetched.forId === targetId ? fetched.detail : null

  // 依區間計算該下級期間內的真實日報平均分（無日報分數即回 null，不假造數字）
  const dayScoresInRange = useMemo(() => {
    const scored = dayList.items
      .map((x) => ({ date: x.periodKey, score: normScore(x.reportScore?.total) }))
      .filter((x): x is { date: string; score: number } => x.score !== null)
    return (start: string, end: string, minDays = 1): number | null => {
      if (!start || !end || scored.length === 0) return null
      const hit = scored.filter((x) => x.date >= start && x.date <= end)
      if (hit.length < minDays) return null
      return Math.round(hit.reduce((a, b) => a + b.score, 0) / hit.length)
    }
  }, [dayList.items])

  const children = useMemo<PeriodChildInfo[]>(() => {
    if (!level || !detail) return []
    const clv = CHILD_LEVEL[level]
    const listKids = childList.forLevel === clv
      ? childList.items.filter((x) => overlaps(x.startDate, x.endDate, detail.startDate, detail.endDate))
      : []
    const byKey = new Map<string, PeriodChildInfo>()
    const scoreFor = (cLevel: TimelineLevel, start: string, end: string, itemScore: number | null | undefined): number | null => {
      if (cLevel === 'day') return normScore(itemScore)
      if (cLevel === 'week') return dayScoresInRange(start, end, 2)
      if (cLevel === 'month') return dayScoresInRange(start, end, 4)
      return dayScoresInRange(start, end, 10)
    }
    for (const c of detail.children ?? []) {
      byKey.set(c.periodKey, {
        level: c.level, periodKey: c.periodKey, startDate: c.startDate, endDate: c.startDate,
        title: c.title, summary: c.summary, hasReport: true,
        detail: fetched.childDetails[c.periodKey] ?? null,
        score: scoreFor(c.level, c.startDate, c.startDate, null),
      })
    }
    for (const it of listKids) {
      byKey.set(it.periodKey, {
        level: it.level, periodKey: it.periodKey, startDate: it.startDate, endDate: it.endDate,
        title: it.title, summary: it.summary, hasReport: it.hasReport,
        detail: fetched.childDetails[it.periodKey] ?? null,
        score: scoreFor(it.level, it.startDate, it.endDate, it.reportScore?.total),
      })
    }
    if (level === 'week') {
      for (const [d, dd] of Object.entries(fetched.childDetails)) {
        if (dd && !byKey.has(d)) {
          byKey.set(d, {
            level: 'day', periodKey: d, startDate: dd.startDate, endDate: dd.endDate,
            title: dd.title, summary: dd.summary, hasReport: dd.hasReport, detail: dd,
            score: normScore(dd.reportScore?.total),
          })
        }
      }
    }
    return [...byKey.values()].sort((a, b) => a.startDate.localeCompare(b.startDate))
  }, [level, detail, childList, fetched.childDetails, dayScoresInRange])

  const milestones = useMemo<Milestones | null>(() => {
    if (!level || !detail || !msSrc.ready || !detail.startDate || !detail.endDate) return null
    return buildMilestones(msSrc.src.ideas, msSrc.src.tasks, level, [detail.startDate, detail.endDate], todayIso, msSrc.src.life)
  }, [level, detail, msSrc, todayIso])

  const story = useMemo<Story | null>(() => {
    if (!level || !activeKey || !targetId || fetched.forId !== targetId) return null
    return periodStory({
      level,
      periodKey: activeKey,
      today: todayIso,
      detail,
      children,
      milestones,
      loadError: fetched.loadError,
    })
  }, [level, activeKey, targetId, fetched.forId, fetched.loadError, todayIso, detail, children, milestones])

  return {
    level,
    story,
    periodKey: activeKey,
    prevKey,
    nextKey,
    detail,
    children,
    milestones,
    loading: !activeKey || fetched.loading || fetched.forId !== targetId,
    loadError: fetched.loadError,
  }
}
