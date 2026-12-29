// 六個面向的「內容 → 場景」：每筆紀錄的內容都要看得到，算法跟後端一致，沒資料也不編造。
import { describe, expect, it } from 'vitest'
import { iconFor } from './icons'
import { inTaiwan, toScene, twAt } from './taiwan'
import { dayIx, isoAt, LAST } from './types'

const T = '2026-12-22', at = (n: number) => isoAt(LAST - n, T)

describe('剪影', () => {
  it('認得出來的畫圖，認不出來只留字、不硬套', () => {
    expect(iconFor('一起吃熱炒聊到半夜')).toEqual({ icon: 'pot', text: '吃熱炒' })
    expect(iconFor('陪他去醫院拿藥').icon).toBe('care')
    expect(iconFor('騎車去北海岸').icon).toBe('ride')
    expect(iconFor('交換了一本舊相簿')).toEqual({ icon: null, text: '交換了一本舊相簿' })
    expect(iconFor('整理年度報告', true).icon).toBe('doc')
    expect(iconFor('')).toEqual({ icon: null, text: '' })
    for (const s of ['一起吃了一頓非常豐盛的跨年大餐', '看電影', '打電話給媽媽問候']) expect([...iconFor(s).text].length).toBeLessThanOrEqual(5)
  })
})
it('日期換算', () => { expect(dayIx(T, T)).toBe(LAST); expect(dayIx(at(-3), T)).toBe(LAST + 3) })

describe('海上的台灣', () => {
  it('陸地在海面上、海在海面下、山比平地高', () => {
    expect(twAt(120.68, 24.16)).toBeGreaterThan(0); expect(twAt(119.6, 24.6)).toBeLessThan(0); expect(twAt(121.3, 24.2)).toBeGreaterThan(twAt(120.4, 23.6) + 0.2)
    expect(toScene(121.5, 25)[1]).toBeLessThan(toScene(121.5, 22)[1]); expect(inTaiwan(139.7, 35.6)).toBe(false)
  })
})
