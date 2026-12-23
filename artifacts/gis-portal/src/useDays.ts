// 時間軸（#past/timeline）＝一條時間之河：每一天（週、月、季、年）一件，照日期往回流，可以就地讀那一期的報告。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Thing } from './memoryModel'
import { thingHash } from './timeRulerModel'
import { apiFetchTimelineDetail, apiFetchTimelineList, type TimelineDetail, type TimelineItem, type TimelineLevel } from './timelineApi'
import { oneLine, rowDateLabel } from './timelineLogic'

const NAME: Record<TimelineLevel, string> = { day: '一天一天', week: '一週一週', month: '一個月一個月', quarter: '一季一季', year: '一年一年' }
const PAGE = 100, FAR = 40
export const levelOf = (id: string): TimelineLevel => { const l = id.split('/')[0]; return l === 'week' || l === 'month' || l === 'quarter' || l === 'year' ? l : 'day' }
export const readPeriod = (pw: string, id: string): Promise<TimelineDetail> => { const k = id.indexOf('/'); return apiFetchTimelineDetail(pw, levelOf(id), id.slice(k + 1)) }

/** 清單 → 一條河；want＝從哪一期開始看（那一期沒有紀錄，就從它之前最近的一期開始） */
export function daysThing(level: TimelineLevel, items: readonly TimelineItem[], want: string | null): Thing | null {
  if (items.length === 0) return null
  // 比最早的紀錄還早：停在最早的那一期
  const near = want === null ? -1 : items.findIndex((it) => it.periodKey <= want), at = want !== null && near < 0 ? items.length - 1 : near
  return {
    title: `${NAME[level]}往回走`, from: '時間軸', say: at >= 0 && items[at]!.periodKey !== want ? `${want} 沒有紀錄，先停在最近的一${level === 'day' ? '天' : '期'}。` : '', date: null, kin: [], moves: [], full: null,
    steps: items.map((it, n) => ({
      date: it.startDate, title: (it.title && it.title !== it.periodKey ? it.title : oneLine(it)) || rowDateLabel(it), href: null, here: n === at,
      sub: [rowDateLabel(it), it.reportScore ? `那天 ${Math.round(it.reportScore.total * 5)} 分` : '', it.eventCount > 0 ? `${it.eventCount} 件事` : ''].filter(Boolean).join('・'),
      folk: it.events.slice(0, 4).map((e) => ({ label: e.title, sub: '那天的事', href: thingHash('event', e.id) })),
      ...(it.hasReport ? { read: { kind: 'period' as const, id: `${level}/${it.periodKey}` } } : level === 'day' ? { read: { kind: 'diary' as const, id: it.startDate } } : {}),
    })),
  }
}

/** 一次拿一百期；指定的那一期比較早，就一路拿到它為止。快走到底時叫 more 再往前拿 */
export function useDays(pw: string, level: TimelineLevel | null, id: string): { state: 'loading' | 'ok' | 'error'; thing: Thing | null; rest: boolean; more: () => void } {
  const [got, setGot] = useState<{ state: 'loading' | 'ok' | 'error'; items: TimelineItem[]; cursor: string | null }>({ state: 'loading', items: [], cursor: null })
  const want = id.includes('/') ? id.slice(id.indexOf('/') + 1) || null : null, run = useRef(0), busy = useRef(false)
  useEffect(() => {
    if (!level) return
    const me = ++run.current
    busy.current = true
    setGot({ state: 'loading', items: [], cursor: null })
    void (async () => {
      const all: TimelineItem[] = []
      let cursor: string | null = null, state: 'ok' | 'error' = 'ok'
      try {
        for (let n = 0; n < FAR; n++) {
          const r = await apiFetchTimelineList(pw, level, cursor, PAGE)
          all.push(...r.items); cursor = r.nextCursor
          if (me !== run.current || !cursor || want === null || all.some((it) => it.periodKey <= want)) break
        }
      // 指定的那一期還沒拿到就斷了：照實說讀不到，不要停在別天
      } catch { if (all.length === 0 || want !== null) state = 'error' }
      if (me === run.current) { busy.current = false; setGot({ state, items: state === 'ok' ? all : [], cursor }) }
    })()
    return () => { run.current++ }
  }, [pw, level, want])
  const { cursor } = got
  const more = useCallback(() => {
    if (!level || !cursor || busy.current) return
    const me = run.current
    busy.current = true
    apiFetchTimelineList(pw, level, cursor, PAGE)
      .then((r) => { if (me === run.current) setGot((g) => ({ ...g, items: [...g.items, ...r.items], cursor: r.nextCursor })) })
      .catch(() => {})
      .finally(() => { if (me === run.current) busy.current = false })
  }, [pw, level, cursor])
  const thing = useMemo(() => (level ? daysThing(level, got.items, want) : null), [got.items, level, want])
  return { state: got.state, thing, rest: cursor !== null, more }
}
