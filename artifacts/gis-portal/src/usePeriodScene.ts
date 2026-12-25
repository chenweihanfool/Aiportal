// 週／月／季／年報場景的資料載入（不改後端，沿用 timelineApi、boardApi、milestones）。
import { useEffect, useMemo, useRef, useState } from 'react'
import { apiFetchIdeas, type IdeaItem } from './boardApi'
import { periodStory, type PeriodChildInfo, type PeriodLevel } from './dimscene/period'
import type { Story } from './dimscene/types'
import { apiFetchDailyLife, apiFetchTasksDone, buildMilestones, type DailyLife, type Milestones, type TasksDone } from './milestones'
import { eachDay } from './periodStats'
import { apiFetchTimelineDetail, apiFetchTimelineList, type TimelineDetail, type TimelineItem, type TimelineLevel } from './timelineApi'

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

export function usePeriodScene(level: PeriodLevel | null, pw: string, want: string | null, todayIso: string): PeriodSceneState {
  const [list, setList] = useState<{ forLevel: PeriodLevel | null; ready: boolean; items: TimelineItem[] }>({ forLevel: null, ready: false, items: [] })
  const [childList, setChildList] = useState<{ forLevel: TimelineLevel | null; items: TimelineItem[] }>({ forLevel: null, items: [] })
  const [dayList, setDayList] = useState<{ ready: boolean; items: TimelineItem[] }>({ ready: false, items: [] })
  const [msSrc, setMsSrc] = useState<{ ideas: IdeaItem[]; tasks: TasksDone | null; life: DailyLife | null; ready: boolean }>({ ideas: [], tasks: null, life: null, ready: false })
  const [fetched, setFetched] = useState<{
    forId: string | null
    detail: TimelineDetail | null
    childDetails: Record<string, TimelineDetail | null>
    loading: boolean
    loadError: boolean
  }>({ forId: null, detail: null, childDetails: {}, loading: false, loadError: false })
  const runRef = useRef(0)

  // 抓一次本期清單與下級期間清單
  useEffect(() => {
    if (!level) return
    let dead = false
    setList({ forLevel: level, ready: false, items: [] })
    apiFetchTimelineList(pw, level, null, 100)
      .then((r) => { if (!dead) setList({ forLevel: level, ready: true, items: r.items }) })
      .catch(() => { if (!dead) setList({ forLevel: level, ready: true, items: [] }) })
    const clv = CHILD_LEVEL[level]
    apiFetchTimelineList(pw, clv, null, 100)
      .then((r) => { if (!dead) setChildList({ forLevel: clv, items: r.items }) })
      .catch(() => { if (!dead) setChildList({ forLevel: clv, items: [] }) })
    return () => { dead = true }
  }, [level, pw])

  // 日報清單（輕量一次抓取，用來幫月／季／年各站計算真實日報分數平均，不假造數字）
  useEffect(() => {
    if (!level || dayList.ready) return
    let dead = false
    apiFetchTimelineList(pw, 'day', null, 100)
      .then((r) => { if (!dead) setDayList({ ready: true, items: r.items }) })
      .catch(() => { if (!dead) setDayList({ ready: true, items: [] }) })
    return () => { dead = true }
  }, [level, pw, dayList.ready])

  // 里程碑來源（一次載入，失敗或 404 不影響場景）
  useEffect(() => {
    if (!level || msSrc.ready) return
    let dead = false
    void Promise.all([
      apiFetchIdeas(pw).then((r) => r.ideas, () => [] as IdeaItem[]),
      apiFetchTasksDone(pw).catch(() => null),
      apiFetchDailyLife(pw).catch(() => null),
    ]).then(([ideas, tasks, life]) => {
      if (!dead) setMsSrc({ ideas, tasks, life, ready: true })
    })
    return () => { dead = true }
  }, [level, pw, msSrc.ready])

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

  // 抓該期報告詳情，並同步抓涵蓋區間內下級報告詳情（週＝最多 7 天日報；月／季／年＝3–5 份下層報告）
  useEffect(() => {
    if (!level || !activeKey || !targetId) return
    const me = ++runRef.current
    setFetched((was) => ({ ...was, loading: true, loadError: false }))
    apiFetchTimelineDetail(pw, level, activeKey)
      .then(async (detail) => {
        if (me !== runRef.current) return
        const childDetails: Record<string, TimelineDetail | null> = {}
        const clv = CHILD_LEVEL[level]
        if (level === 'week' && detail.startDate && detail.endDate) {
          const days = eachDay([detail.startDate, detail.endDate]).slice(0, 7)
          const knownDays = childList.forLevel === 'day' && childList.items.length > 0
            ? new Set(childList.items.filter((x) => x.hasReport).map((x) => x.periodKey))
            : null
          // 清單只到最近 100 天：比它更早的日子不知道有沒有日報，照樣去問
          const oldest = childList.items.reduce((a, x) => (x.periodKey < a ? x.periodKey : a), '9999')
          const toFetch = knownDays ? days.filter((d) => knownDays.has(d) || d < oldest) : days
          await Promise.all(
            toFetch.map((d) =>
              apiFetchTimelineDetail(pw, 'day', d)
                .then((dd) => { childDetails[d] = dd })
                .catch(() => { childDetails[d] = null }),
            ),
          )
        } else if (detail.startDate && detail.endDate && childList.forLevel === clv) {
          const kids = childList.items
            .filter((x) => x.hasReport && overlaps(x.startDate, x.endDate, detail.startDate, detail.endDate))
            .slice(0, 6)
          await Promise.all(
            kids.map((k) =>
              apiFetchTimelineDetail(pw, clv, k.periodKey)
                .then((cd) => { childDetails[k.periodKey] = cd })
                .catch(() => { childDetails[k.periodKey] = null }),
            ),
          )
        }
        if (me !== runRef.current) return
        setFetched({ forId: targetId, detail, childDetails, loading: false, loadError: false })
      })
      .catch((e: unknown) => {
        if (me !== runRef.current) return
        const msg = e instanceof Error ? e.message : ''
        setFetched({ forId: targetId, detail: null, childDetails: {}, loading: false, loadError: !msg.includes('404') })
      })
  }, [level, activeKey, targetId, pw, childList])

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
    return buildMilestones(msSrc.ideas, msSrc.tasks, level, [detail.startDate, detail.endDate], todayIso, msSrc.life)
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
