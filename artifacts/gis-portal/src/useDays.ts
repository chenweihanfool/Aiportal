// 時間軸（#past/timeline）＝一條時間之河：每一天（週、月、季、年）一件，照日期往回流，可以就地讀那一期的報告。
import { useEffect, useMemo, useState } from 'react'
import type { Thing } from './memoryModel'
import { thingHash } from './timeRulerModel'
import { apiFetchTimelineDetail, apiFetchTimelineList, type TimelineItem, type TimelineLevel } from './timelineApi'
import { oneLine, rowDateLabel } from './timelineLogic'

const NAME: Record<TimelineLevel, string> = { day: '一天一天', week: '一週一週', month: '一個月一個月', quarter: '一季一季', year: '一年一年' }
const PAGES = 4
export const levelOf = (id: string): TimelineLevel => { const l = id.split('/')[0]; return l === 'week' || l === 'month' || l === 'quarter' || l === 'year' ? l : 'day' }
export const readPeriod = (pw: string, id: string): Promise<string> => { const k = id.indexOf('/'); return apiFetchTimelineDetail(pw, levelOf(id), id.slice(k + 1)).then((d) => d.bodyMd || d.summary || '') }

/** 清單 → 一條河；want＝從哪一期開始看 */
export function daysThing(level: TimelineLevel, items: readonly TimelineItem[], want: string | null): Thing | null {
  if (items.length === 0) return null
  return {
    title: `${NAME[level]}往回走`, from: '時間軸', say: '', date: null, kin: [], moves: [], full: null,
    steps: items.map((it) => ({
      date: it.startDate, title: (it.title && it.title !== it.periodKey ? it.title : oneLine(it)) || rowDateLabel(it), href: null, here: it.periodKey === want,
      sub: [rowDateLabel(it), it.reportScore ? `那天 ${Math.round(it.reportScore.total * 5)} 分` : '', it.eventCount > 0 ? `${it.eventCount} 件事` : ''].filter(Boolean).join('・'),
      folk: it.events.slice(0, 4).map((e) => ({ label: e.title, sub: '那天的事', href: thingHash('event', e.id) })),
      ...(it.hasReport ? { read: { kind: 'period' as const, id: `${level}/${it.periodKey}` } } : level === 'day' ? { read: { kind: 'diary' as const, id: it.startDate } } : {}),
    })),
  }
}

export function useDays(pw: string, level: TimelineLevel | null, id: string): { state: 'loading' | 'ok' | 'error'; thing: Thing | null } {
  const [got, setGot] = useState<{ state: 'loading' | 'ok' | 'error'; items: TimelineItem[] }>({ state: 'loading', items: [] })
  const want = id.includes('/') ? id.slice(id.indexOf('/') + 1) : null
  useEffect(() => {
    if (!level) return
    let dead = false
    setGot({ state: 'loading', items: [] })
    void (async () => {
      const all: TimelineItem[] = []
      try {
        let cursor: string | null = null
        for (let n = 0; n < PAGES; n++) {
          const r = await apiFetchTimelineList(pw, level, cursor)
          all.push(...r.items); cursor = r.nextCursor
          if (!cursor) break
        }
        if (!dead) setGot({ state: 'ok', items: all })
      } catch { if (!dead) setGot({ state: all.length > 0 ? 'ok' : 'error', items: all }) }
    })()
    return () => { dead = true }
  }, [pw, level])
  return useMemo(() => ({ state: got.state, thing: level ? daysThing(level, got.items, want) : null }), [got, level, want])
}
