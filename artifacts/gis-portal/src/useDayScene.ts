// 單日日報場景的資料載入（不改後端，沿用 timelineApi、omniSearchApi、tripsApi）。
import { useEffect, useMemo, useRef, useState } from 'react'
import { shiftDate } from './diaryDigest'
import { dayStory, type DayPhoto } from './dimscene/day'
import type { Story } from './dimscene/types'
import { apiSearchPreview } from './omniSearchApi'
import { apiFetchTimelineDetail, apiFetchTimelineList, type TimelineDetail, type TimelineItem } from './timelineApi'
import { apiFetchTrips, type Trip } from './tripsApi'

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
  const [list, setList] = useState<{ ready: boolean; items: TimelineItem[] }>({ ready: false, items: [] })
  const [trips, setTrips] = useState<Trip[] | null>(null)
  const [dayData, setDayData] = useState<{
    forDate: string | null
    detail: TimelineDetail | null
    diaryBody: string | null
    loading: boolean
    loadError: boolean
  }>({ forDate: null, detail: null, diaryBody: null, loading: false, loadError: false })
  const runRef = useRef(0)

  // 抓一次近期日期清單（決定沒指定日期時停在哪天，以及昨天／明天目標）與遊記相片
  useEffect(() => {
    if (!on) return
    let dead = false
    apiFetchTimelineList(pw, 'day', null, 100)
      .then((r) => { if (!dead) setList({ ready: true, items: r.items }) })
      .catch(() => { if (!dead) setList({ ready: true, items: [] }) })
    apiFetchTrips(pw)
      .then((r) => { if (!dead) setTrips(r.trips) })
      .catch(() => { if (!dead) setTrips(null) })
    return () => { dead = true }
  }, [on, pw])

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

  // 換一天時同時抓那一天的日報與日記備援
  useEffect(() => {
    if (!on || !activeDate) return
    const me = ++runRef.current
    const ctl = new AbortController()
    setDayData((was) => ({ ...was, loading: true, loadError: false }))
    const detailP = apiFetchTimelineDetail(pw, 'day', activeDate).then(
      (detail) => ({ detail, err: false }),
      (e: unknown) => {
        const msg = e instanceof Error ? e.message : ''
        // 404 代表那天沒有日報，不是連線失敗
        return { detail: null, err: !msg.includes('404') }
      },
    )
    const diaryP = apiSearchPreview(pw, 'diary', activeDate, ctl.signal).then(
      (p) => p?.bodyMd || p?.one || null,
      () => null,
    )
    void Promise.all([detailP, diaryP]).then(([d, diaryBody]) => {
      if (me !== runRef.current || ctl.signal.aborted) return
      const loadError = d.err && !diaryBody
      setDayData({ forDate: activeDate, detail: d.detail, diaryBody, loading: false, loadError })
    })
    return () => { ctl.abort() }
  }, [on, pw, activeDate])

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
