import { describe, expect, it } from 'vitest'
import { parsePlay, playEventIcon, remainText, starsText, validateWorkForm } from './playView'
import { coreChangeLines, coreStateIcon, daysAgoText, gapText, parseRelation } from './relationView'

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
  it('事件圖示：旅行、美食、各作品類型、未知類型', () => {
    expect(playEventIcon('trip')).toBe('🧳')
    expect(playEventIcon('food')).toBe('🍜')
    expect(['game', 'movie', 'series', 'book', 'show', 'other'].map((k) => playEventIcon('work', k as never)).join('')).toBe('🎮🎬📺📖🎭✨')
    expect(playEventIcon('work')).toBe('✨')
  })
  it('星數與剩餘點數文字', () => {
    expect(starsText(3)).toBe('★★★☆☆')
    expect(starsText(5)).toBe('★★★★★')
    expect(starsText(undefined)).toBe('')
    expect(remainText(9.84)).toBe('9.8')
    expect(remainText(12)).toBe('12')
  })
  it('登記表單檢查：標題、星數、日期不能未來', () => {
    const ok = { title: '電影', kind: 'movie' as const, stars: 4, date: '2026-11-28' }
    expect(validateWorkForm(ok, '2026-11-28')).toBeNull()
    expect(validateWorkForm({ ...ok, title: '  ' }, '2026-11-28')).toBe('請填作品名稱')
    expect(validateWorkForm({ ...ok, stars: 0 }, '2026-11-28')).toBe('星數要 1 到 5')
    expect(validateWorkForm({ ...ok, stars: 6 }, '2026-11-28')).toBe('星數要 1 到 5')
    expect(validateWorkForm({ ...ok, date: '2026-11-29' }, '2026-11-28')).toBe('日期不能選未來')
    expect(validateWorkForm({ ...ok, date: '' }, '2026-11-28')).toBe('請選日期')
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
  it('狀態圖示、天數、節奏文字', () => {
    expect(['ok', 'due', 'overdue'].map((s) => coreStateIcon(s as never)).join('')).toBe('✅🟡🔴')
    expect(daysAgoText(0)).toBe('今天')
    expect(daysAgoText(12)).toBe('12 天前')
    expect(gapText(14)).toBe('約每 14 天')
  })
  it('核心圈進出文字：都空回空陣列', () => {
    expect(coreChangeLines({ joined: [], left: [] })).toEqual([])
    expect(coreChangeLines({ joined: ['A', 'B'], left: ['C'] })).toEqual(['新進核心圈：A、B', '離開核心圈：C'])
  })
})
