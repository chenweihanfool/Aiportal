import { describe, expect, it } from 'vitest'
import { relationFormulaText, upcomingWishDays } from './hhiV4Api'
import { daysAgoText, outWarning, parseRelation } from './relationView'
import { parsePlay } from './playView'
import { signedText, todayItemsTotal } from './boardView'
import { hhiTrend } from './homeView'

describe('想玩清單', () => {
  it('30 天內上市才算期待', () => {
    expect(upcomingWishDays({ releaseDate: '2026-12-01' }, '2026-11-29')).toBe(2)
    expect(upcomingWishDays({ releaseDate: '2026-12-29' }, '2026-11-29')).toBe(30)
    expect(upcomingWishDays({ releaseDate: '2026-12-30' }, '2026-11-29')).toBeNull()
    expect(upcomingWishDays({ releaseDate: '2026-11-01' }, '2026-11-29')).toBeNull()
    expect(upcomingWishDays({ releaseDate: null }, '2026-11-29')).toBeNull()
  })
  it('parsePlay 帶出放假；舊後端沒有＝null', () => {
    expect(parsePlay({ play: { score: 1, events: [], rest: { today: '請假', todayPoints: 0.25, remain: 1.5 } } })!.rest).toEqual({ today: '請假', todayPoints: 0.25, remain: 1.5 })
    expect(parsePlay({ play: { score: 1, events: [], rest: { today: '週六', remain: 1.5 } } })!.rest).toEqual({ today: '週六', todayPoints: 0.5, remain: 1.5 })
    expect(parsePlay({ play: { score: 1, events: [] } })!.rest).toBeNull()
  })
  it('parsePlay 帶出 upcomingWishes，舊後端沒有＝空', () => {
    expect(parsePlay({ play: { score: 1, events: [], upcomingWishes: ['甲', 3] } })!.upcomingWishes).toEqual(['甲'])
    expect(parsePlay({ play: { score: 1, events: [] } })!.upcomingWishes).toEqual([])
  })
})

describe('核心圈', () => {
  it('掉出天數 >0 顯示 n 天後可能離開（60−outDays）；釘選或 0 不顯示', () => {
    expect(outWarning({ outDays: 20, pinned: false })).toBe('40 天後可能離開')
    expect(outWarning({ outDays: 0, pinned: false })).toBeNull()
    expect(outWarning({ outDays: 20, pinned: true })).toBeNull()
  })
  it('parseRelation：daily 狀態、日常沒有 daysSince 也收、others／retired／reconnected', () => {
    const r = parseRelation({ relation: { score: 60, retired: true, reconnected: ['丙'], others: ['丁'], joined: ['乙'], left: [], core: [
      { name: '甲', score: 3, lastDate: null, daysSince: null, gapDays: 3, care: null, state: 'daily', pinned: false, daily: true, outDays: 0 },
      { name: '乙', score: 3, lastDate: '2026-11-01', daysSince: 28, gapDays: 14, care: 0.2, state: 'overdue', pinned: true, daily: false, outDays: 12 },
      { name: '壞', state: 'x' },
    ] } })!
    expect(r.core.map((p) => [p.name, p.state, p.daily, p.pinned, p.outDays])).toEqual([['甲', 'daily', true, false, 0], ['乙', 'overdue', false, true, 12]])
    expect(r.retired).toBe(true)
    expect(r.others).toEqual(['丁'])
    expect(r.reconnected).toEqual(['丙'])
  })
})

describe('退休模式與說明', () => {
  it('公式說明依 retired 變', () => {
    expect(relationFormulaText(true)).toContain('0.45')
    expect(relationFormulaText(false)).toContain('0.6')
    expect(relationFormulaText(false)).toContain('公事')
  })
})

describe('今天明細與歷史公式', () => {
  it('signedText、加總', () => {
    expect(signedText(6.14)).toBe('+6.1')
    expect(signedText(-1.2)).toBe('−1.2')
    expect(todayItemsTotal([{ dim: 'travel', label: 'a', value: 6.1 }, { dim: null, label: 'b', value: -1.2 }])).toBe(4.9)
  })
  it('釘選的圈外人沒有任何互動紀錄也要顯示（daysSince＝null）',  () => {
    const r = parseRelation({ relation: { core: [{ name: '老友', score: 0, lastDate: null, daysSince: null, gapDays: 30, care: 0, state: 'overdue', pinned: true, daily: false, outDays: 0 }] } })!
    expect(r.core).toHaveLength(1)
    expect(r.core[0]).toMatchObject({ name: '老友', daysSince: null, pinned: true })
    expect(daysAgoText(null)).toBe('還沒有紀錄')
  })

  it('hhiTrend：昨天是舊公式不相減', () => {
    expect(hhiTrend([{ date: '2026-11-28', displayedScore: 50, formula: 'legacy' }], '2026-11-29', 70).delta).toBeNull()
    expect(hhiTrend([{ date: '2026-11-28', displayedScore: 50, formula: 'v4' }], '2026-11-29', 70).delta).toBe(20)
  })
})
