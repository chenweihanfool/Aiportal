import { describe, expect, it } from 'vitest'
import { groupEvents, parsePlay, starsText } from './playView'
import { careTrack, coreChangeLines, daysAgoText, gapText, parseRelation } from './relationView'

describe('playView', () => {
  it('parsePlay：沒有 play 回 null；壞事件略過、好事件保留', () => {
    expect(parsePlay(undefined)).toBeNull()
    expect(parsePlay({})).toBeNull()
    const p = parsePlay({
      play: {
        score: 61, pool: 40.5, anticipation: 5, hasUpcomingTrip: true,
        events: [
          { date: '2026-11-20', kind: 'work', title: '艾爾登法環', workKind: 'game', stars: 5, points: 12, halfLife: 30, remain: 9.8 },
          { date: '2026-11-18', kind: 'trip', title: '台南', points: 20, halfLife: 60, remain: 18 },
          { date: '2026-11-17', kind: 'nope', title: 'x', points: 1, remain: 1 },
          { kind: 'food', title: '缺日期', points: 1, remain: 1 },
        ],
      },
    })!
    expect(p.score).toBe(61)
    expect(p.hasUpcomingTrip).toBe(true)
    expect(p.events.map((e) => e.title)).toEqual(['艾爾登法環', '台南'])
    expect(p.events[0]).toMatchObject({ workKind: 'game', stars: 5 })
    expect(p.events[1]).not.toHaveProperty('stars')
  })
  it('星數文字', () => {
    expect(starsText(3)).toBe('★★★☆☆')
    expect(starsText(5)).toBe('★★★★★')
    expect(starsText(undefined)).toBe('')
  })
  it('groupEvents：同一趟旅行收成一列、點數相加，其他各自一列，新的在前', () => {
    const e = (date: string, kind: 'trip' | 'food', title: string) => ({ date, kind, title, points: 4, halfLife: 10, remain: 1.5 })
    const g = groupEvents([e('2026-11-10', 'trip', '南投'), e('2026-11-11', 'trip', '南投'), e('2026-11-12', 'food', '麵店'), e('2026-11-01', 'food', '麵店')])
    expect(g.map((x) => [x.title, x.date, x.days, x.points, x.remain])).toEqual([['麵店', '2026-11-12', 1, 4, 1.5], ['南投', '2026-11-11', 2, 8, 3], ['麵店', '2026-11-01', 1, 4, 1.5]])
  })
})

describe('relationView', () => {
  const person = (name: string, state: string, daysSince = 5) => ({ name, score: 80, lastDate: '2026-11-23', daysSince, gapDays: 14, care: 0.9, state })
  it('parseRelation：沒有 relation 回 null；壞的人略過', () => {
    expect(parseRelation(undefined)).toBeNull()
    expect(parseRelation({})).toBeNull()
    const r = parseRelation({
      relation: { score: 70, careScore: 65, goodTimeScore: 80, breadthScore: 50, core: [person('媽媽', 'ok'), person('壞', 'zzz'), { name: '缺欄位' }], joined: ['小明'], left: [] },
    })!
    expect(r.careScore).toBe(65)
    expect(r.goodTimeScore).toBe(80)
    expect(r.core.map((p) => p.name)).toEqual(['媽媽'])
    expect(r.joined).toEqual(['小明'])
  })
  it('天數、節奏文字；離拖太久多遠（平常間隔的兩倍走到底）', () => {
    expect([0, 7, 14, 60].map((d) => careTrack({ daysSince: d, gapDays: 7 }))).toEqual([0, 50, 100, 100])
    expect(careTrack({ daysSince: null, gapDays: 7 })).toBe(100)
    expect(daysAgoText(0)).toBe('今天')
    expect(daysAgoText(12)).toBe('12 天前')
    expect(gapText(14)).toBe('約每 14 天')
  })
  it('核心圈進出文字：都空回空陣列', () => {
    expect(coreChangeLines({ joined: [], left: [] })).toEqual([])
    expect(coreChangeLines({ joined: ['A', 'B'], left: ['C'] })).toEqual(['新進核心圈：A、B', '離開核心圈：C'])
  })
})
