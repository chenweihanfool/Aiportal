// 單日日報場景的資料載入（沿用 timelineCache：快取瞬間呈現＋SWR 背景更新＋前後一天預抓）。
import { useEffect, useMemo, useRef, useState } from 'react'
import { shiftDate } from './diaryDigest'
import { dayStory, type DayPhoto } from './dimscene/day'
import type { Story } from './dimscene/types'
import type { TimelineDetail, TimelineItem } from './timelineApi'
import {
  fetchDiaryPreviewCached,
  fetchTimelineDetailCached,
  fetchTimelineListCached,
  fetchTripsCached,
  peekDiaryPreview,
  peekTimelineDetail,
  peekTimelineList,
  peekTrips,
  sameDetail,
  sameTimelineList,
} from './timelineCache'
import type { Trip } from './tripsApi'

export interface DaySceneState {
  story: Story | null
  date: string | null
  prevDate: string | null
  nextDate: string | null
  detail: TimelineDetail | null
  diaryBody: string | null
  loading: boolean
  loadError: boolean
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

function photosForDate(trips: readonly Trip[] | null, date: string): DayPhoto[] {
  if (!trips) return []
  const out: DayPhoto[] = []
  for (const t of trips) {
    if (t.start.slice(0, 10) > date || t.end.slice(0, 10) < date) continue
    for (const d of t.days) {
      if (d.date.slice(0, 10) !== date) continue
      for (const e of d.entries) {
        for (const p of e.photos) out.push({ url: p.url, caption: p.caption ?? e.text })
      }
    }
  }
  return out
}

/** 算出目前日期的前一天／隔天目標；超出近 100 天清單的更早日子照日曆走，隔天碰到清單最舊日即自然接上 */
export function dayNeighbors(
  activeDate: string | null,
  items: readonly Pick<TimelineItem, 'periodKey'>[],
  todayIso: string,
): { prevDate: string | null; nextDate: string | null } {
  if (!activeDate) return { prevDate: null, nextDate: null }
  const idx = items.findIndex((x) => x.periodKey === activeDate)
  if (idx >= 0) {
    const prev = items[idx + 1]?.periodKey ?? shiftDate(activeDate, -1)
    const next = idx > 0 ? items[idx - 1]!.periodKey : null
    return { prevDate: prev, nextDate: next }
  }
  const oldest = items.length > 0 ? items[items.length - 1]!.periodKey : null
  if (oldest !== null && activeDate < oldest) {
    return { prevDate: shiftDate(activeDate, -1), nextDate: shiftDate(activeDate, 1) }
  }
  const older = items.find((x) => x.periodKey < activeDate)?.periodKey ?? shiftDate(activeDate, -1)
  const newer = [...items].reverse().find((x) => x.periodKey > activeDate)?.periodKey ?? (activeDate < todayIso ? shiftDate(activeDate, 1) : null)
  return { prevDate: older, nextDate: newer }
}

export function useDayScene(on: boolean, pw: string, want: string | null, todayIso: string): DaySceneState {
  const [list, setList] = useState<{ ready: boolean; items: TimelineItem[] }>(() => {
    const cached = on && pw ? peekTimelineList(pw, 'day') : null
    return cached ? { ready: true, items: cached } : { ready: false, items: [] }
  })
  const [trips, setTrips] = useState<Trip[] | null>(() => (on && pw ? (peekTrips(pw) ?? null) : null))
  const [dayData, setDayData] = useState<{
    forDate: string | null
    detail: TimelineDetail | null
    diaryBody: string | null
    loading: boolean
    loadError: boolean
  }>({ forDate: null, detail: null, diaryBody: null, loading: false, loadError: false })
  const runRef = useRef(0)

  // 抓一次近期日期清單（有快取先用，背景 SWR 更新）；遊記相片非首幀必要，等日報拿到後再補抓不搶連線
  useEffect(() => {
    if (!on) return
    let dead = false
    const cachedList = peekTimelineList(pw, 'day')
    if (cachedList) setList((was) => (was.ready && sameTimelineList(was.items, cachedList) ? was : { ready: true, items: cachedList }))
    void fetchTimelineListCached(pw, 'day').then((items) => {
      if (dead) return
      setList((was) => (was.ready && sameTimelineList(was.items, items) ? was : { ready: true, items }))
    })
    return () => { dead = true }
  }, [on, pw])

  useEffect(() => {
    if (!on) return
    let dead = false
    const cachedTrips = peekTrips(pw)
    if (cachedTrips !== undefined) setTrips(cachedTrips)
    if (dayData.loading || !dayData.forDate) return
    void fetchTripsCached(pw).then((t) => {
      if (!dead) setTrips((was) => (JSON.stringify(was) === JSON.stringify(t) ? was : t))
    })
    return () => { dead = true }
  }, [on, pw, dayData.loading, dayData.forDate])

  const activeDate = useMemo(() => {
    if (!on) return null
    if (want && ISO_DAY.test(want)) return want
    if (!list.ready) return null
    return list.items[0]?.periodKey ?? todayIso
  }, [on, want, list.ready, list.items, todayIso])

  const { prevDate, nextDate } = useMemo(
    () => dayNeighbors(activeDate, list.items, todayIso),
    [activeDate, list.items, todayIso],
  )

  // 換一天時同時抓那一天的日報與日記備援（快取命中立刻顯示，並背景 SWR 更新）
  useEffect(() => {
    if (!on || !activeDate) return
    const me = ++runRef.current
    const cachedDetail = peekTimelineDetail(pw, 'day', activeDate)
    const cachedDiary = peekDiaryPreview(pw, activeDate)
    if (cachedDetail && cachedDiary !== undefined) {
      setDayData({
        forDate: activeDate,
        detail: cachedDetail.detail,
        diaryBody: cachedDiary,
        loading: false,
        loadError: cachedDetail.err && !cachedDiary,
      })
    } else {
      setDayData((was) => ({ ...was, loading: true, loadError: false }))
    }

    void Promise.all([
      fetchTimelineDetailCached(pw, 'day', activeDate),
      fetchDiaryPreviewCached(pw, activeDate),
    ]).then(([d, diaryBody]) => {
      if (me !== runRef.current) return
      const loadError = d.err && !diaryBody
      setDayData((was) => {
        if (was.forDate === activeDate && sameDetail(was.detail, d.detail) && was.diaryBody === diaryBody && was.loadError === loadError && !was.loading) {
          return was
        }
        return { forDate: activeDate, detail: d.detail, diaryBody, loading: false, loadError }
      })
    })
  }, [on, pw, activeDate])

  // 空檔背景預抓前一天／隔天與週報清單，讓切換瞬間命中快取
  useEffect(() => {
    if (!on || !activeDate || dayData.forDate !== activeDate || dayData.loading) return
    const timer = window.setTimeout(() => {
      for (const d of [prevDate, nextDate]) {
        if (!d) continue
        void fetchTimelineDetailCached(pw, 'day', d)
        void fetchDiaryPreviewCached(pw, d)
      }
      void fetchTimelineListCached(pw, 'week')
      void fetchTimelineListCached(pw, 'month')
    }, 120)
    return () => window.clearTimeout(timer)
  }, [on, pw, activeDate, dayData.forDate, dayData.loading, prevDate, nextDate])

  const story = useMemo(() => {
    if (!on || !activeDate || dayData.forDate !== activeDate) return null
    return dayStory({
      date: activeDate,
      today: todayIso,
      detail: dayData.detail,
      diaryBody: dayData.diaryBody,
      photos: photosForDate(trips, activeDate),
      loadError: dayData.loadError,
    })
  }, [on, activeDate, todayIso, dayData, trips])

  return {
    story,
    date: activeDate,
    prevDate,
    nextDate,
    detail: dayData.forDate === activeDate ? dayData.detail : null,
    diaryBody: dayData.forDate === activeDate ? dayData.diaryBody : null,
    loading: !activeDate || dayData.loading || dayData.forDate !== activeDate,
    loadError: dayData.loadError,
  }
}
