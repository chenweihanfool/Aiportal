import { describe, expect, it } from 'vitest'
import type { SeaPeriodStop } from './seaData'
import { clockOf, isMonthDay, pickDays, quotedDays, sameDays, sameDayText, stepMonthDay } from './sameDay'

const own = (title: string, say: string[] = [], chapter = '當時寫的'): SeaPeriodStop => ({ id: 'own-0', chapter, title, say, own: true })

describe('歷年今天', () => {
  it('月日：2/29 算，壞的不算；前後一天跨得過年', () => {
    expect([isMonthDay('02-29'), isMonthDay('02-30'), isMonthDay('1-1'), isMonthDay('13-01'), isMonthDay('')]).toEqual([true, false, false, false, false])
    expect([stepMonthDay('01-01', -1), stepMonthDay('12-31', 1), stepMonthDay('02-28', 1)]).toEqual(['12-31', '01-01', '02-29'])
  })
  it('只收同月同日、有寫東西的，舊的在前', () => {
    const D = ['2027-01-01', '2026-01-01', '2026-01-02', '2025-01-01', '2024-01-01'].map((id) => ({ id, missing: id === '2025-01-01' }))
    expect(sameDays(D, '01-01').map((d) => d.id)).toEqual(['2024-01-01', '2026-01-01', '2027-01-01']); expect(sameDays(undefined, '01-01')).toEqual([])
  })
  it('先放最新的一年與日報引到的年份，不夠再從近的補', () => {
    const Y = [2021, 2022, 2023, 2024, 2025, 2026, 2027].map((y) => `${y}-01-01`)
    expect(pickDays(Y, 3, ['2024-01-01', '2026-01-01', '2020-05-05'])).toEqual(['2024-01-01', '2026-01-01', '2027-01-01'])
    expect(pickDays(Y, 3)).toEqual(['2025-01-01', '2026-01-01', '2027-01-01']); expect(pickDays(Y, 2, ['2021-01-01'])).toEqual(['2021-01-01', '2027-01-01']); expect(pickDays([], 3)).toEqual([])
    expect(quotedDays([{ id: 'verdict-0', chapter: '史家評', title: '', say: [], links: [{ t: 'a', day: '2024-01-01' }, { t: 'b', href: 'https://x' }] }])).toEqual(['2024-01-01'])
  })
  it('時間只認寫出來的；集數、日期、編號、電話不算', () => {
    expect(['早上參加虛構典禮 0730準時到', '早上完成0645到虛構地點', '預定中午1330吃飯', '上午 10:14', '7:29 AM', '清晨五點起床', '下午2點整理'].map(clockOf)).toEqual(['07:30', '06:45', '13:30', '上午 10:14', '07:29 AM', '清晨五點', '下午2點'])
    expect(['早上跑步1500公尺', '下午整理2023年帳目', '下午整理2023帳目', '晚上讀了1200頁', '晚上整理2023帳目', '早上跑了1100 公尺', '早上第1030號', '早上爬到1000m'].map(clockOf)).toEqual(Array(8).fill(''))
    expect(['晚上2030到家', '早上看2023帳目 中午1230吃飯', '晚上2145睡'].map(clockOf)).toEqual(['20:30', '12:30', '21:45'])
    expect(['・2025-01-06T09:00', '（到期日：2025-01-06, 15:00）', '2025年1月6日 下午 3:00 開會'].map(clockOf)).toEqual(['', '', ''])
    expect(['1044 #虛構節目', '0415 開會', '早上打 0912345678', '早上交 1150008995 號', '2024-01-01', '早上講三點建議', '早上比數 1:2:30'].map(clockOf)).toEqual(['', '', '', '', '', '', ''])
  })
  it('舊日記：單獨一行的時間標到下一行，流水欄位與看不到的圖拿掉，AI 寫的不放', () => {
    const r = sameDayText({ title: '', summary: '', stops: [own('新的一年', ['上午 10:14', '上午 10:16', '開新筆記本', '〔OneNote 圖片，原檔未匯出〕', '頻率:', '・每月', '散步']), own('虛構續寫', [], '當天 AI 寫的')] })
    expect(r).toEqual({ kind: 'own', left: 0, rows: [{ cap: '', t: '新的一年' }, { cap: '', t: '上午 10:14' }, { cap: '上午 10:16', t: '開新筆記本' }, { cap: '', t: '散步' }] })
    expect(sameDayText({ title: '', summary: '', stops: [own('一', Array.from({ length: 11 }, (_, i) => `第${i}行`))] })).toMatchObject({ left: 4, rows: { length: 8 } })
  })
  it('日報：放時刻、不放評論；時段與寫出來的時間不重複', () => {
    const mo = (i: number, chapter: string, title: string, say: string): SeaPeriodStop => ({ id: `mo-${i}`, chapter, title, say: [say] })
    const r = sameDayText({ title: '', summary: '', stops: [{ id: 'verdict-0', chapter: '史家評', title: '評', say: ['評論'] }, mo(0, '清晨', '起床出門', '清晨五點起床，出門。後面還有一句。'), mo(1, '早上', '散步', '走到一半折返。')] })
    expect(r.rows).toEqual([{ cap: '清晨五點', t: '起床出門', more: '清晨五點起床，出門。' }, { cap: '早上', t: '散步', more: '走到一半折返。' }])
  })
  it('只有記下的事、只有題名、什麼都沒有', () => {
    expect(sameDayText({ title: '', summary: '', stops: [{ id: 'noted-0', chapter: '記下的事', title: '短', say: ['整句的虛構往事'] }] })).toMatchObject({ kind: 'noted', rows: [{ t: '整句的虛構往事' }] })
    expect(sameDayText({ title: '去散步', summary: '', stops: [] }).rows).toEqual([{ cap: '', t: '去散步' }]); expect(sameDayText({ title: '', summary: '', stops: [] }).kind).toBe('none')
  })
})
