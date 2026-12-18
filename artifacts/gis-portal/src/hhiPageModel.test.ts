import { describe, expect, it } from 'vitest'
import type { HhiHistoryPoint } from './boardApi'
import { shiftDate } from './diaryDigest'
import { dayDetail, dimWeek, hhiSeries, lifeItems, nowSummary, pattern, recipeTable, weakestOften } from './hhiPageModel'
import type { DailyLife, LifeDay } from './milestones'

const TODAY = '2026-12-18'
const comps = (o: Partial<Record<string, number | null>>) => ({ lifeFreedom: 60, fitness: 50, calm: 70, mind: 70, social: 70, travel: 65, ...o })
/** 從 today 往回 n 天的序列；f(i) 給第 i 天（0＝最舊）的分數與面向 */
function hist(n: number, f: (i: number) => { v: number; c?: Partial<Record<string, number | null>> }): HhiHistoryPoint[] {
  return Array.from({ length: n }, (_, i) => {
    const r = f(i)
    return { date: shiftDate(TODAY, -(n - 1 - i)), displayedScore: r.v, components: comps(r.c ?? {}), formula: 'v4' as const }
  })
}
const lifeDay = (date: string, o: Partial<LifeDay>): LifeDay => ({
  date, socialPeople: 0, socialNames: [], newPlaces: [], trip: null, workouts: [], works: [], insights: [], coreNames: [], reconnected: [], ...o,
})

describe('hhiSeries', () => {
  it('只取近 n 天、排除 legacy 與非數字、日期遞增', () => {
    const h: HhiHistoryPoint[] = [
      { date: TODAY, displayedScore: 70 },
      { date: shiftDate(TODAY, -1), displayedScore: 60, formula: 'legacy' },
      { date: shiftDate(TODAY, -2), displayedScore: Number.NaN },
      { date: shiftDate(TODAY, -3), displayedScore: 65 },
      { date: shiftDate(TODAY, -40), displayedScore: 50 },
      { date: shiftDate(TODAY, 1), displayedScore: 99 },
    ]
    expect(hhiSeries(h, TODAY, 30).map((p) => [p.date, p.v])).toEqual([[shiftDate(TODAY, -3), 65], [TODAY, 70]])
  })
})

describe('nowSummary', () => {
  it('這週與上週平均、差、本週最好最差、本週出現 30 天最高', () => {
    const s = hhiSeries(hist(30, (i) => ({ v: i >= 23 ? (i === 27 ? 80 : 70) : 60 })), TODAY, 30)
    const r = nowSummary(s, TODAY)
    expect(r.latest?.v).toBe(70)
    expect(r.avg7).toBe(71.4)
    expect(r.prev7).toBe(60)
    expect(r.diff).toBe(11.4)
    expect(r.best7?.v).toBe(80)
    expect(r.worst7?.v).toBe(70)
    expect(r.peak30?.date).toBe(shiftDate(TODAY, -2))
  })
  it('一邊不到 3 天就不算平均與差', () => {
    const s = hhiSeries(hist(9, () => ({ v: 60 })), TODAY, 30)
    const r = nowSummary(s, TODAY)
    expect(r.avg7).toBe(60)
    expect(r.prev7).toBeNull()
    expect(r.diff).toBeNull()
    expect(r.peak30).toBeNull()
  })
  it('沒資料不會壞', () => {
    expect(nowSummary([], TODAY)).toMatchObject({ latest: null, avg7: null, diff: null, best7: null })
  })
})

describe('dimWeek', () => {
  it('依這週 − 上週排序，算不出來的排最後', () => {
    const s = hhiSeries(hist(14, (i) => ({ v: 65, c: i >= 7 ? { social: 80, fitness: 45, travel: null } : { social: 70, fitness: 50 } })), TODAY, 30)
    const rows = dimWeek(s, TODAY)
    expect(rows[0]).toMatchObject({ key: 'social', current: 80, delta: 10 })
    expect(rows.find((r) => r.key === 'fitness')).toMatchObject({ delta: -5 })
    expect(rows[rows.length - 1]).toMatchObject({ key: 'travel', current: null, delta: null })
    expect(rows[rows.length - 2]).toMatchObject({ key: 'fitness' })
  })
})

describe('weakestOften', () => {
  it('數最低面向出現幾天', () => {
    const s = hhiSeries(hist(10, (i) => ({ v: 60, c: i < 3 ? { calm: 10 } : {} })), TODAY, 30)
    expect(weakestOften(s)).toMatchObject({ label: '身體', count: 7, total: 10 })
  })
  it('面向不到 4 個的日子不算', () => {
    const s = hhiSeries([{ date: TODAY, displayedScore: 60, components: { social: 10, calm: 20 } }], TODAY, 30)
    expect(weakestOften(s)).toBeNull()
  })
})

describe('dayDetail / lifeItems', () => {
  it('跟前一天比分數與面向，生活項目照順序', () => {
    const s = hhiSeries(hist(3, (i) => ({ v: i === 2 ? 76 : 64, c: i === 2 ? { social: 78, calm: 74 } : {} })), TODAY, 30)
    const life: DailyLife = { [TODAY]: lifeDay(TODAY, { socialPeople: 2, socialNames: ['阿明', '小華'], newPlaces: ['咖哩屋'], workouts: ['跑步'], works: [{ title: '某部電影', stars: 4 }] }) }
    const d = dayDetail(s, life, TODAY)!
    expect(d).toMatchObject({ v: 76, delta: 12 })
    expect(d.dims.map((x) => [x.label, x.d])).toEqual([['關係', 8], ['從容', 4]])
    expect(d.life).toEqual([
      { tag: '見人', text: '阿明、小華' }, { tag: '新店', text: '咖哩屋' }, { tag: '運動', text: '跑步' }, { tag: '作品', text: '某部電影（★★★★）' },
    ])
  })
  it('前一天沒分數就不比；沒有的日期回 null', () => {
    const s = hhiSeries([{ date: TODAY, displayedScore: 70 }, { date: shiftDate(TODAY, -3), displayedScore: 60 }], TODAY, 30)
    expect(dayDetail(s, null, TODAY)).toMatchObject({ delta: null, dims: [], life: [] })
    expect(dayDetail(s, null, shiftDate(TODAY, -1))).toBeNull()
    expect(lifeItems(null, TODAY)).toEqual([])
  })
})

describe('recipeTable', () => {
  it('隔天分數差、可信度、累積不足時 diff＝null', () => {
    // 2026-11-01 起 40 天；偶數天見人，見人隔天 +2、其他隔天 −1
    const start = '2026-11-01'
    const h: HhiHistoryPoint[] = []
    const life: DailyLife = {}
    let v = 60
    for (let i = 0; i < 40; i++) {
      const date = shiftDate(start, i)
      h.push({ date, displayedScore: v, formula: 'v4' })
      const met = i % 2 === 0
      if (met) life[date] = lifeDay(date, { socialPeople: 1 })
      v += met ? 2 : -1
    }
    life[shiftDate(start, 3)] = lifeDay(shiftDate(start, 3), { newPlaces: ['A'] })
    const rows = recipeTable(h, life, '2026-11')
    const social = rows.find((r) => r.label === '見人')!
    expect(social.diff).toBe(3)
    expect(social.yes).toBe(20)
    expect(social.confidence).toBe(2)
    expect(social.lastMonth).toBe(3)
    const shop = rows.find((r) => r.label === '新店')!
    expect(shop).toMatchObject({ yes: 1, diff: null, confidence: 1 })
  })
  it('沒有生活資料回空', () => {
    expect(recipeTable([], null, '2026-11')).toEqual([])
  })
})

describe('pattern', () => {
  it('星期幾最好最差、波動、近 7 天往上的天數', () => {
    // 週六（UTC getDay 6）高 10 分
    const s = hhiSeries(hist(28, (i) => {
      const d = new Date(`${shiftDate(TODAY, -(27 - i))}T00:00:00Z`).getUTCDay()
      return { v: d === 6 ? 70 : d === 1 ? 55 : 60 }
    }), TODAY, 30)
    const p = pattern(s, TODAY)
    expect(p.bestWeekday).toEqual({ name: '週六', avg: 70 })
    expect(p.worstWeekday).toEqual({ name: '週一', avg: 55 })
    expect(p.stability).toBe('正常起伏')
    expect(p.upDays7).toBe(2)
  })
  it('資料太少不下結論', () => {
    const p = pattern(hhiSeries(hist(5, () => ({ v: 60 })), TODAY, 30), TODAY)
    expect(p.bestWeekday).toBeNull()
    expect(p.stdDev).toBeNull()
  })
})
