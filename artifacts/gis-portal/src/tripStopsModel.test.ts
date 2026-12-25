import { describe, expect, it } from 'vitest'
import type { Trip } from './tripsApi'
import { cleanTitle, tripStops } from './tripStopsModel'

const photo = { url: '/api/media/trips/T/a.webp', thumb: null, w: null, h: null, takenAt: null, caption: null }
const e = (time: string, text: string, n = 0) => ({ time, text, photos: Array.from({ length: n }, () => photo), photosPending: 0 })
const trip = (entries: ReturnType<typeof e>[]): Trip => ({ id: 'T', name: '南投旅遊', start: '2026-05-01', end: '2026-05-02', status: 'done', area: '南投', summary: null, cover: null, placeIds: [], days: [{ date: '2026-05-02', title: null, placeIds: [], entries }] })

describe('遊記的一站一站', () => {
  it('標題去掉日期、趟名、第幾天與括號', () => {
    const t = trip([])
    expect(cleanTitle('2026-05-01 南投旅遊第一站 — 山腳服務區（附照片）', t)).toBe('山腳服務區')
    expect(cleanTitle('南投三天兩夜第2天—走很久才到麵館（牆上（舊）招牌）', t)).toBe('走很久才到麵館')
    expect(cleanTitle('南投三天兩夜第２天—回飯店途中', t)).toBe('回飯店途中')
    expect(cleanTitle('老麵館—牛肉麵與小菜', t)).toBe('老麵館，牛肉麵與小菜')
    expect(cleanTitle('路口小吃店（二十四小時）— 用餐紀錄（附 2 張照片）', t)).toBe('路口小吃店')
    expect(cleanTitle('早上去爬山', t)).toBe('早上去爬山')
  })
  it('公事、系統紀錄、密碼不算一站；沒相片也沒地名的長條目不收', () => {
    const got = tripStops(trip([e('08:00', '南投旅遊 — 飯店早餐\n\n餐點', 1), e('09:00', '清理 Gmail（工作日記）\n\n南投'), e('10:00', '南投第2天—保險箱（密碼 0000）', 1), e('11:00', '某件雜事\n\n沒有關聯的長文'), e('18:00', '晚上逛夜市\n\n人很多')]))
    expect(got.map((x) => x.title)).toEqual(['飯店早餐', '晚上逛夜市']); expect(got[0]!.day).toBe(2)
  })
  it('原話夠長才用；帶網址的不用', () => {
    const q = (s: string) => tripStops(trip([e('12:00', `麵館\n\n使用者原話：「${s}」`, 1)]))[0]!.quote
    expect(q('走了好久 結果來這家麵館')).toBe('走了好久 結果來這家麵館'); expect(q('吃這家')).toBeUndefined(); expect(q('看這裡 https://example.com/x')).toBeUndefined()
  })
  it('內文的原話提到密碼、帳號就不展示，那一站留標題', () => {
    for (const s of ['大門密碼是0000不要忘了', '無線網路帳號是 guest 要記得', '房卡 PIN 是 0000 記一下']) { const got = tripStops(trip([e('15:00', `民宿入住\n\n使用者原話：「${s}」`, 1)])); expect(got[0]!.quote).toBeUndefined(); expect(got[0]!.title).toBe('民宿入住'); expect(JSON.stringify(got)).not.toContain('0000') }
  })
})
