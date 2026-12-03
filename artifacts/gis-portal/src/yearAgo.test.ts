import { describe, expect, it } from 'vitest'
import type { CompanionData } from './companion'
import { buildCards, visibleCards } from './nowCards'
import { comparableScore, findYearAgo, yearAgoCard } from './yearAgo'

const note = (s: string) => `- ${s}Wed, 3 Dec 2025, 08:00:00 #note`
const comp = (over: Partial<CompanionData> = {}): CompanionData => ({ computedAt: 'x', date: '2026-12-03', onThisDay: [], quietPeople: [], socialDays: [], ...over })

describe('findYearAgo', () => {
  it('同一天有日記就用同一天', async () => {
    const asked: string[] = []
    const hit = await findYearAgo('2026-12-03', async (d) => { asked.push(d); return d === '2025-12-03' ? note('那天的事') : null })
    expect(hit).toMatchObject({ date: '2025-12-03', offset: 0 })
    expect(asked).toEqual(['2025-12-03'])
  })
  it('同一天沒有 → 照 -1、+1、-2… 找；日記裡看不出事情也跳過', async () => {
    const asked: string[] = []
    const hit = await findYearAgo('2026-12-03', async (d) => {
      asked.push(d)
      if (d === '2025-12-02') return '### 10:30 **L1 快掃完成**'
      return d === '2025-12-05' ? note('兩天後') : null
    })
    expect(asked).toEqual(['2025-12-03', '2025-12-02', '2025-12-04', '2025-12-01', '2025-12-05'])
    expect(hit).toMatchObject({ date: '2025-12-05', offset: 2 })
  })
  it('前後 3 天都沒有回 null', async () => {
    expect(await findYearAgo('2026-12-03', async () => null)).toBeNull()
  })
})

describe('yearAgoCard', () => {
  const hit = { date: '2025-12-03', offset: 0, digest: { items: ['短', '下午去吃拉麵'], highlight: null } }
  it('標題是最長的一則、why 寫一年前的今天、帶 dayDate；事件與人從 companion 同一天拿', () => {
    const c = yearAgoCard({ hit, today: '2026-12-03', history: [], companion: comp({
      onThisDay: [{ date: '2025-12-03', kind: 'event', title: 'A' }, { date: '2024-12-03', kind: 'event', title: 'B' }],
      socialDays: [{ date: '2025-12-03', people: 3, names: ['甲', '乙', '丙'] }],
    }) })!
    expect(c).toMatchObject({ kind: 'onthisday', title: '下午去吃拉麵', why: '一年前的今天・2025-12-03', dayDate: '2025-12-03' })
    expect(c.lines).toEqual(['那天：事件 1 件・見了 甲、乙 等 3 人・日記 2 則'])
  })
  it('不是同一天寫「這幾天」；沒有 hit 或沒有摘錄回 null', () => {
    expect(yearAgoCard({ hit: { ...hit, offset: -2, date: '2025-12-01' }, today: '2026-12-03', history: [], companion: null })!.why).toBe('一年前的這幾天・2025-12-01')
    expect(yearAgoCard({ hit: null, today: '2026-12-03', history: [], companion: null })).toBeNull()
    expect(yearAgoCard({ hit: { ...hit, digest: { items: [], highlight: null } }, today: '2026-12-03', history: [], companion: null })).toBeNull()
  })
  it('兩邊都有同一把尺的分數才加「當時 → 今天」', () => {
    const h = [{ date: '2027-11-01', displayedScore: 61.4 }, { date: '2028-11-01', displayedScore: 70.6 }]
    const c = yearAgoCard({ hit: { ...hit, date: '2027-11-01' }, today: '2028-11-01', history: h, companion: null })!
    expect(c.lines[1]).toBe('當時幸福指數 61 → 今天 71（+10）')
    expect(comparableScore([{ date: '2025-12-03', displayedScore: 50 }], '2025-12-03')).toBeNull()
    expect(comparableScore([{ date: '2026-11-03', displayedScore: 50, formula: 'legacy' }], '2026-11-03')).toBeNull()
  })
  it('有一年前今天卡時，NowSection 會把舊版歷年今天卡濾掉；只留 1 張 onthisday', () => {
    const base = buildCards({ nudges: null, companion: comp({ onThisDay: [{ date: '2024-12-03', kind: 'event', title: '兩年前' }] }), personActions: [], brief: null, day: 'today', todayIso: '2026-12-03' })
    const ya = yearAgoCard({ hit, today: '2026-12-03', history: [], companion: null })!
    const merged = [...base.filter((c) => c.kind !== 'onthisday'), ya]
    const vis = visibleCards(merged, null, Date.parse('2026-12-03T02:00:00Z'))
    expect(vis.filter((c) => c.kind === 'onthisday')).toEqual([ya])
  })
})
