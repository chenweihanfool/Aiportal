// useDayScene.ts 的前後一天純函式測試（全虛構日期）
import { describe, expect, it } from 'vitest'
import { dayNeighbors } from './useDayScene'

const list = (...keys: string[]) => keys.map((periodKey) => ({ periodKey }))

describe('dayNeighbors（日報前後一天導覽）', () => {
  const recent = list('2026-12-24', '2026-12-22', '2026-12-20', '2026-09-16')

  it('比清單最舊那天還早時，前後一天照日曆加減，不再直接跳回清單最舊那天', () => {
    expect(dayNeighbors('2026-08-05', recent, '2026-12-25')).toEqual({
      prevDate: '2026-08-04',
      nextDate: '2026-08-06',
    })
  })

  it('隔天剛好到清單最舊那天時，隔天就是清單最舊日，下一頁自然接上清單', () => {
    expect(dayNeighbors('2026-09-15', recent, '2026-12-25')).toEqual({
      prevDate: '2026-09-14',
      nextDate: '2026-09-16',
    })
    // 走到 2026-09-16 後就在清單內，下一天沿清單往前
    expect(dayNeighbors('2026-09-16', recent, '2026-12-25')).toEqual({
      prevDate: '2026-09-15',
      nextDate: '2026-12-20',
    })
  })

  it('清單範圍內行為不變：清單內沿清單跳、缺日找左右最近的清單日', () => {
    expect(dayNeighbors('2026-12-24', recent, '2026-12-25')).toEqual({
      prevDate: '2026-12-22',
      nextDate: null,
    })
    expect(dayNeighbors('2026-12-22', recent, '2026-12-25')).toEqual({
      prevDate: '2026-12-20',
      nextDate: '2026-12-24',
    })
    expect(dayNeighbors('2026-12-21', recent, '2026-12-25')).toEqual({
      prevDate: '2026-12-20',
      nextDate: '2026-12-22',
    })
    expect(dayNeighbors('2026-12-25', recent, '2026-12-25')).toEqual({
      prevDate: '2026-12-24',
      nextDate: null,
    })
  })

  it('清單為空或未指定日期時不報錯', () => {
    expect(dayNeighbors(null, recent, '2026-12-25')).toEqual({ prevDate: null, nextDate: null })
    expect(dayNeighbors('2026-08-05', [], '2026-12-25')).toEqual({
      prevDate: '2026-08-04',
      nextDate: '2026-08-06',
    })
    expect(dayNeighbors('2026-12-25', [], '2026-12-25')).toEqual({
      prevDate: '2026-12-24',
      nextDate: null,
    })
  })
})
