// 舊頁改成的場景（6.4.0）：內容都要看得到、位置正常、沒有資料不編造。
import { describe, expect, it } from 'vitest'
import { parseTopics } from '../knowledgeViewModel'
import type { FoodPlace } from '../foodMap'
import { aroundKey, aroundStory, guessOrigin } from './around'
import { isoAt, LAST, type Ctx, type Story } from './types'

const T = '2026-12-22', at = (n: number) => isoAt(LAST - n, T)
const C = (o: Partial<Ctx> = {}): Ctx => ({ day: LAST, narrow: false, chip: null, sel: null, at: 0, pull: null, ...o })
const sound = (s: Story) => {
  for (const day of s.axis ? [0, s.axis.n >> 1, s.axis.home, s.axis.n - 1] : [0, 45, LAST]) for (const narrow of [false, true]) for (const sel of [null, ...s.things.map((_, i) => i)]) {
    const c = C({ day, narrow, sel }), sky = s.sky?.(c), said = JSON.stringify(s.say(c)) + s.note(day)
    expect((sky?.stars ?? []).filter((q) => ![q.x, q.y, q.z, q.size, q.lit].every(Number.isFinite))).toEqual([])
    expect((sky?.lines ?? []).filter(([a, b]) => !sky!.stars[a] || !sky!.stars[b])).toEqual([])
    if (s.things.some((_, i) => s.put(i, c))) expect(said).not.toMatch(/undefined|NaN/)
    s.things.forEach((t, i) => {
      const p = s.put(i, c)
      if (!p) return
      expect([p.x, p.y, p.z, p.s, p.lit, p.n, p.first, p.top ?? 0, p.zoom ?? 1].every(Number.isFinite), t.name).toBe(true)
      expect(p.n).toBeGreaterThan(0); expect(p.first).toBeGreaterThanOrEqual(0); expect(p.first + p.n).toBeLessThanOrEqual(t.cells.length)
      for (let k = 0; k < p.n; k++) { const v = s.card(i, k, day); expect(v.title).toBeTruthy(); expect(JSON.stringify(v)).not.toMatch(/undefined|NaN/) }
      expect(p.sub).not.toMatch(/undefined|NaN/)
    })
  }
}
const topics = (l: object[]) => parseTopics({ available: true, payload: { computedAt: T, topics: l } })!

const shop = (id: string, lat: number | null, lng: number | null, o: Partial<FoodPlace> = {}): FoodPlace => ({ id, name: `店${id}`, area: '台北 大安', address: null, lat, lng, cuisine: null, tags: [], status: 'want', priceLevel: null, why: null, source: null, mustTry: [], rating: null, addedAt: at(9), visitedAt: null, days: [], mapUrl: null, kind: 'food', photos: [], ...o } as FoodPlace)

describe('附近美食', () => {
  const me = { lat: 25, lng: 121.5, accuracyM: 20, guess: null }
  const list = [shop('東', 25, 121.505), shop('北', 25.02, 121.5, { status: 'favorite', visitedAt: at(3) }), shop('遠', 22.6, 120.3), shop('沒座標', null, null), shop('不去', 25, 121.501, { status: 'skip' })]
  const s = aroundStory(list, me)
  it('方位對、近的先、走得到的才出現', () => {
    const p = (i: number, day = 8) => s.put(i, C({ day }))
    expect(s.things.map((t) => t.name).slice(0, 4)).toEqual(['你在這裡', '店東', '店北', '店遠']); expect(s.things.some((t) => t.name === '店沒座標' && t.shape === 'bottle')).toBe(true)
    expect(p(1)!.x).toBeGreaterThan(p(0)!.x); expect(p(2)!.z).toBeLessThan(p(0)!.z)
    expect(p(1, 1)).toBeNull(); expect(p(1, 2)).not.toBeNull(); expect(s.count!(3)).toBe(1); expect(s.count!(4)).toBe(2); expect(p(3, 4)).toBeNull()
    expect(JSON.stringify(s.card(1, 0, 4))).toContain('destination=25,121.505'); sound(s)
  })
  it('拿不到位置就站在記最多店的一區，並且說清楚', () => {
    const g = guessOrigin(list)!; expect(g.guess).toBe('台北 大安'); const q = aroundStory(list, g); expect(q.say(C({ day: 4 })).p).toContain('拿不到你的位置'); sound(q)
    expect(guessOrigin([])).toBeNull(); expect(aroundStory([], null).things).toHaveLength(0); expect(aroundStory(null, null).empty).toContain('讀不到')
  })
  it('二十家擠在同一條街也不疊在一起', () => {
    const q = aroundStory(Array.from({ length: 24 }, (_, i) => shop(`s${i}`, 25.001 + i * 0.00002, 121.5)), me), at2 = q.things.map((_, i) => q.put(i, C({ day: 8 }))!)
    for (let i = 0; i < at2.length; i++) for (let j = i + 1; j < at2.length; j++) expect(Math.hypot(at2[i]!.x - at2[j]!.x, at2[i]!.z - at2[j]!.z)).toBeGreaterThan(0.6)
    expect(q.say(C({ day: 8 })).p).toContain('更遠還有 8 個')
  })
  it('找得到二十家以外的、不再去的、沒座標的；別的地區可以站過去', () => {
    const many = [...Array.from({ length: 30 }, (_, i) => shop(`近${i}`, 25.001 + i * 0.0001, 121.5)), shop('遠湯', 24.49, 120.678, { area: '苗栗 通霄', cuisine: '牛肉湯' }), shop('瓶湯', null, null, { cuisine: '牛肉湯' }), shop('壞湯', 24.491, 120.679, { area: '苗栗 通霄', cuisine: '牛肉湯', status: 'skip' })]
    expect(aroundStory(many, me).things.map((t) => t.name)).not.toContain('店遠湯')
    const q = aroundStory(many, me, '牛肉湯'), c = C({ day: q.search!.reach('牛肉湯')!, look: '牛肉湯' }), names = q.things.map((t) => t.name)
    expect(names).toEqual(expect.arrayContaining(['店遠湯', '店瓶湯', '店壞湯'])); expect(q.things.length).toBeLessThanOrEqual(22)
    q.things.forEach((t, i) => { if (/湯/.test(t.name)) { expect(q.put(i, c), t.name).not.toBeNull(); expect(q.search!.hit(i, '牛肉湯')).toBe(true) } })
    expect(q.say(c).h).toContain('有 3 個'); expect(q.count!(8, '牛肉湯')).toBe(3); expect(q.search!.words).toContain('牛肉湯'); expect(JSON.stringify(q.card(names.indexOf('店壞湯'), 0, 8))).toContain('不再去')
    expect(aroundKey(many, me, '')).toBe(aroundKey(many, me, '近')); expect(aroundKey(many, me, '')).not.toBe(aroundKey(many, me, '牛肉湯'))
    const o = q.stand!('苗栗 通霄')!; expect(o.stand).toBe(true); const there = aroundStory(many, o); expect(there.say(C({ day: 4 })).h.replace(/\u2060/g, '')).toContain('店遠湯'); sound(q); sound(there); expect(there.say(C({ day: 4 })).p).not.toContain('拿不到')
    expect(q.say(C({ day: 8, look: '沒這種' })).h).toContain('沒有記過')
  })
  it('找到幾個、哪一類、最近是誰，說的是同一批；遠方的燈跟著算', () => {
    const l = [shop('近去過', 25, 121.501, { status: 'visited' }), shop('想去', 25, 121.505), shop('遠湯', 24.49, 120.678, { area: '苗栗 通霄', cuisine: '牛肉湯' })], q = aroundStory(l, me), a = q.things.findIndex((t) => t.id === 'area:苗栗 通霄')
    expect(aroundKey(l, me, '')).toBe(aroundKey(l, me, '牛肉湯')); expect(q.put(a, C({ day: 8, look: '牛肉湯' }))!.sub).toContain('找到 1'); expect(q.search!.hit(a, '牛肉湯')).toBe(true)
    const c = C({ day: 8, look: '大安', chip: 'want' }), y = q.say(c); expect(y.h).toContain('有 1 個'); expect(y.p).toContain('店想去'); expect(q.count!(8, '大安', 'want')).toBe(1); expect(q.say(C({ day: 8, look: '大安', chip: 'love' })).h).toContain('裡沒有愛店')
  })
  it('全都沒座標、又拿不到位置：裝在瓶子裡，照樣找得到', () => {
    const l = Array.from({ length: 5 }, (_, i) => shop(`瓶${i}`, null, null, i === 4 ? { cuisine: '牛肉湯' } : {})), o = guessOrigin(l)!; expect(o.nowhere).toBe(true)
    const q = aroundStory(l, o); expect(q.things.filter((t) => t.shape === 'bottle')).toHaveLength(5); expect(q.say(C({ day: 4 })).h).toContain('5 個地方都不知道在哪'); expect(q.say(C({ day: 4, look: '牛肉湯' })).h).toContain('有 1 個'); expect(q.count!(4)).toBe(5); sound(q)
  })
  it('瓶子放不下全部時，說實際放了幾個', () => {
    const l = Array.from({ length: 30 }, (_, i) => shop(`瓶${i}`, null, null)), q = aroundStory(l, guessOrigin(l), '大安'); expect(q.say(C({ day: 4, look: '大安' })).p).toContain('30 個沒有座標，先放 8 個裝在瓶子裡'); expect(q.say(C({ day: 4 })).p).toContain('先放 8 個裝在瓶子裡')
    const m = [shop('近', 25, 121.501), ...l]; expect(aroundStory(m, me, '大安').say(C({ day: 4, look: '大安' })).p).toContain('先放 2 個')
  })
  it('只剩「不再去」的有座標：站在那一區，不拿零經緯度算', () => { expect(guessOrigin([shop('壞', 24.49, 120.6, { status: 'skip' }), shop('瓶', null, null)])!.lat).toBeCloseTo(24.49) })
})
