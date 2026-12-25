import { describe, expect, it } from 'vitest'
import { relationFormulaText, upcomingWishDays } from './hhiV4Api'
import { circleChangeCard, daysAgoText, outWarning, parseRelation } from './relationView'
import { circleChangeNowCard } from './nowPushesC'
import { splitByFormula } from './panelUi'
import { parsePlay } from './playView'
import { signedText, todayItemsTotal } from './boardView'
import { hhiTrend } from './homeView'
import { computeHappinessInsights } from './happinessInsights'

describe('想玩清單', () => {
  it('30 天內上市才算期待', () => {
    expect(upcomingWishDays({ releaseDate: '2026-12-01' }, '2026-11-29')).toBe(2)
    expect(upcomingWishDays({ releaseDate: '2026-12-29' }, '2026-11-29')).toBe(30)
    expect(upcomingWishDays({ releaseDate: '2026-12-30' }, '2026-11-29')).toBeNull()
    expect(upcomingWishDays({ releaseDate: '2026-11-01' }, '2026-11-29')).toBeNull()
    expect(upcomingWishDays({ releaseDate: null }, '2026-11-29')).toBeNull()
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

describe('進出圈推播', () => {
  it('都空沒有卡；有就連到 #sea/dims/social，key 含當天日期與名單', () => {
    expect(circleChangeCard({ joined: [], left: [], reconnected: [] })).toBeNull()
    expect(circleChangeNowCard({ relation: null, today: '2026-11-29' })).toBeNull()
    const rel = { joined: ['乙'], left: [], reconnected: ['丙'] }
    const c = circleChangeNowCard({ relation: rel, today: '2026-11-29' })!
    expect(c.href).toBe('#sea/dims/social')
    expect(c.lines).toEqual(['新進核心圈：乙', '久違重聯：丙'])
    expect(circleChangeNowCard({ relation: rel, today: '2026-11-29' })!.key).toBe(c.key)
    expect(circleChangeNowCard({ relation: { ...rel, reconnected: [] }, today: '2026-11-29' })!.key).not.toBe(c.key)
    expect(circleChangeNowCard({ relation: rel, today: '2026-11-30' })!.key).not.toBe(c.key)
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
  it('splitByFormula：舊公式相鄰的段落整段算 legacy，接點共用', () => {
    expect(splitByFormula([{ formula: 'legacy' }, { formula: 'legacy' }, { formula: 'v4-recomputed' }, { formula: 'v4-recomputed' }, { formula: 'v4' }])).toEqual([
      { from: 0, to: 2, formula: 'legacy' }, { from: 2, to: 3, formula: 'v4-recomputed' }, { from: 3, to: 4, formula: 'v4' },
    ])
  })
  it('釘選的圈外人沒有任何互動紀錄也要顯示（daysSince＝null）',  () => {
    const r = parseRelation({ relation: { core: [{ name: '老友', score: 0, lastDate: null, daysSince: null, gapDays: 30, care: 0, state: 'overdue', pinned: true, daily: false, outDays: 0 }] } })!
    expect(r.core).toHaveLength(1)
    expect(r.core[0]).toMatchObject({ name: '老友', daysSince: null, pinned: true })
    expect(daysAgoText(null)).toBe('還沒有紀錄')
  })

  it('洞察：有新公式就不混算舊公式', () => {
    const p = (date: string, displayedScore: number, formula: string) => ({ date, displayedScore, finalScore: displayedScore, weakestComponent: '玩樂', formula }) as never
    const i = computeHappinessInsights([p('2026-11-01', 5, 'legacy'), p('2026-11-02', 60, 'v4'), p('2026-11-03', 70, 'v4')])
    expect(i.worstDay).toEqual({ date: '2026-11-02', score: 60 })
  })

  it('hhiTrend：昨天是舊公式不相減', () => {
    expect(hhiTrend([{ date: '2026-11-28', displayedScore: 50, formula: 'legacy' }], '2026-11-29', 70).delta).toBeNull()
    expect(hhiTrend([{ date: '2026-11-28', displayedScore: 50, formula: 'v4' }], '2026-11-29', 70).delta).toBe(20)
  })
})
