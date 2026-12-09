import { describe, expect, it } from 'vitest'
import type { IdeaItem } from './boardApi'
import { RHYTHM_WEEKS, buildFunnel, buildRhythm, funnelPopulation, median, rhythmWeekIndex } from './mindChartsModel'

const TODAY = '2026-11-22'
const idea = (o: Partial<IdeaItem> & { id: string }): IdeaItem => ({
  title: o.id, category: null, dimension: null, source: null, why: null, value: null, effort: null, status: 'new',
  bornAt: '2026-11-01T00:00:00Z', lastMentioned: '2026-11-01', mentions: 1, backfill: false, days: [], history: [],
  score: null, scoreWhy: [], weakBoost: false, ...o,
})

describe('想法漏斗', () => {
  const ideas: IdeaItem[] = [
    idea({ id: 'a', bornAt: '2026-11-01T00:00:00Z', status: 'done', history: [{ status: 'doing', at: '2026-11-03T00:00:00Z' }, { status: 'done', at: '2026-11-07T00:00:00Z' }] }),
    idea({ id: 'b', bornAt: '2026-11-02T00:00:00Z', status: 'doing', history: [{ status: 'doing', at: '2026-11-06T00:00:00Z' }] }),
    idea({ id: 'c', bornAt: '2026-11-05T00:00:00Z', status: 'shelved', history: [{ status: 'doing', at: '2026-11-06T00:00:00Z' }, { status: 'shelved', at: '2026-11-09T00:00:00Z' }] }),
    idea({ id: 'd', status: 'new' }),
    idea({ id: 'e', status: 'dropped' }),
    idea({ id: 'old', bornAt: '2026-05-01T00:00:00Z', status: 'done' }),
    idea({ id: 'bf', backfill: true }),
    idea({ id: 'ab', status: 'absorbed' }),
  ]
  it('母體：近 90 天、非回填、非 absorbed', () => {
    expect(funnelPopulation(ideas, TODAY).map((i) => i.id)).toEqual(['a', 'b', 'c', 'd', 'e'])
  })
  it('三段計數與封存', () => {
    const f = buildFunnel(ideas, TODAY)
    expect(f.stages.map((s) => s.count)).toEqual([5, 3, 1])
    expect(f.archived).toBe(2)
  })
  it('轉換率與停留天數中位數', () => {
    const f = buildFunnel(ideas, TODAY)
    expect(f.steps[0]).toEqual({ rate: 60, medianDays: 2 })
    expect(f.steps[1]).toEqual({ rate: 33, medianDays: 4 })
  })
  it('資料不足顯示 null', () => {
    const f = buildFunnel([idea({ id: 'x', status: 'doing' })], TODAY)
    expect(f.steps[0]).toEqual({ rate: 100, medianDays: null })
    expect(f.steps[1]).toEqual({ rate: 0, medianDays: null })
    const empty = buildFunnel([], TODAY)
    expect(empty.steps).toEqual([{ rate: null, medianDays: null }, { rate: null, medianDays: null }])
  })
  it('median', () => {
    expect(median([])).toBeNull()
    expect(median([1, 3])).toBe(2)
  })
})

describe('心智節奏', () => {
  // TODAY＝2026-11-22：本週＝11-16～11-22，上週＝11-09～11-15，前 4 週＝10-19～11-15
  const ideas: IdeaItem[] = [
    idea({ id: 'n1', bornAt: '2026-11-21T20:00:00Z' }), // 台北 11-22 → 本週
    idea({ id: 'n2', bornAt: '2026-11-15T15:59:00Z' }), // 台北 11-15 23:59 → 上週
    idea({ id: 'n3', bornAt: '2026-11-10T00:00:00Z', status: 'done', history: [{ status: 'doing', at: '2026-11-11T00:00:00Z' }, { status: 'done', at: '2026-11-17T00:00:00Z' }] }),
    idea({ id: 'bf', bornAt: '2026-11-20T00:00:00Z', backfill: true }),
    idea({ id: 'ab', bornAt: '2026-11-20T00:00:00Z', status: 'absorbed' }),
    idea({ id: 'far', bornAt: '2026-06-01T00:00:00Z' }),
  ]
  const insights = [
    { date: '2026-11-20', relation: 'new', text: 'a' },
    { date: '2026-11-19', relation: 'overturn', text: 'b' },
    { date: '2026-11-01', relation: 'refine', text: 'c' },
    { date: '2026-11-18', relation: 'weird', text: 'x' },
  ]
  const diaryDates = ['2026-11-22', '2026-11-21', '2026-11-21', '2026-11-12']
  const v = buildRhythm({ ideas, insights, diaryDates }, TODAY)
  const by = (k: string) => v.series.find((s) => s.key === k)!

  it('週索引：今天往回滾動 7 天', () => {
    expect(rhythmWeekIndex('2026-11-22', TODAY)).toBe(0)
    expect(rhythmWeekIndex('2026-11-16', TODAY)).toBe(0)
    expect(rhythmWeekIndex('2026-11-15', TODAY)).toBe(1)
    expect(rhythmWeekIndex('2026-11-23', TODAY)).toBeNull()
    expect(rhythmWeekIndex('2026-08-31', TODAY)).toBe(11)
    expect(rhythmWeekIndex('2026-08-30', TODAY)).toBeNull()
  })
  it('新想法：台北時間分週、排除回填與被併入', () => {
    const s = by('ideas')
    expect(s.weeks).toHaveLength(RHYTHM_WEEKS)
    expect(s.thisWeek).toBe(1)
    expect(s.items).toEqual(['n1'])
    expect(s.weeks![RHYTHM_WEEKS - 2]).toBe(2) // n2、n3
    expect(s.baseAvg).toBe(0.5)
    expect(s.delta).toBe('flat')
  })
  it('實行：第一次 done 落在哪週', () => {
    expect(by('done').thisWeek).toBe(1)
    expect(by('done').items).toEqual(['n3'])
  })
  it('心得點數：新生 1、推翻 2，不認得的不算；note 寫修正／推翻則數', () => {
    const s = by('insights')
    expect(s.thisWeek).toBe(3)
    expect(s.note).toBe('2 則，修正／推翻 1')
    expect(s.items).toEqual(['a', 'b'])
    expect(s.delta).toBe('up')
  })
  it('有日報：同日去重', () => {
    expect(by('diary').thisWeek).toBe(2)
    expect(by('diary').baseAvg).toBe(0.3)
    expect(by('diary').delta).toBe('up')
  })
  it('讀不到的來源＝null，不當成 0', () => {
    const w = buildRhythm({ ideas: null, insights: null, diaryDates: ['2026-11-22'] }, TODAY)
    expect(w.series[0]!.weeks).toBeNull()
    expect(w.series[0]!.delta).toBeNull()
    expect(w.hasAny).toBe(true)
    expect(buildRhythm({ ideas: [], insights: [], diaryDates: [] }, TODAY).hasAny).toBe(false)
  })
})
