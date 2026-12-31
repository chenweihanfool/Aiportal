import { describe, expect, it } from 'vitest'
import { lastPart, loadWith, paidParts, parseSpend, spendLife } from './seaSpendData'

const item = (o: object) => ({ id: 'a', d: '2026-08-07', t: '平板', price: 20000, q: '', ...o })
const feed = (items: object[], now = '2026-12-31') => ({ now, items, wish: [] })
const rule = (year: number, o: object = {}) => ({ year, min: 10000, cap: 100000, at: `${year}-01-01`, ...o })
const RULES = { years: [rule(2026)] }
const parse = (raw: unknown) => parseSpend(raw, RULES)

describe('大宗花費', () => {
  it('門檻看定價，水位看自己出的', () => {
    const s = parse(feed([item({ own: 9000 }), item({ id: 'b', price: 9999 })]))!
    expect(s.items.map((x) => x.id)).toEqual(['a'])
    expect([s.used, s.load, s.left]).toEqual([9000, 0.09, 91000])
  })
  it('沒寫金額的另外列，不算進水位；別年的不算', () => {
    const s = parse(feed([item({ price: null }), item({ id: 'c', d: '2025-08-07' })]))!
    expect([s.items.length, s.unknown.length, s.used]).toEqual([0, 1, 0])
  })
  it('超過上限時還能載是負的', () => { expect(parse(feed([item({ price: 120000 })]))!.left).toBe(-20000) })
  it('還沒推過、兩條線還沒算好就當沒有', () => { for (const [a, b] of [[null, RULES], [{}, RULES], [feed([item({})]), null], [feed([item({})]), { years: [{ year: 2026 }] }]]) expect(parseSpend(a, b)).toBeNull() })
  it('分期推算', () => {
    const x = parse(feed([item({ parts: 12 })]))!.items[0]!
    expect(paidParts(x, '2026-12-31')).toBe(4)
    expect(paidParts(x, '2026-08-20')).toBe(0)
    expect(paidParts(x, '2028-01-01')).toBe(12)
  })
  it('換到的日子：同一天只算一次，照日期排', () => {
    const x = parse(feed([item({ joy: [{ d: '2026-09-02', q: '乙' }, { d: '2026-09-01', q: '甲' }, { d: '2026-09-02', q: '丙' }, { d: '壞', q: '丁' }] })]))!.items[0]!
    expect(x.joy).toEqual([{ d: '2026-09-01', q: '甲' }, { d: '2026-09-02', q: '乙' }])
    expect(spendLife(x, '2026-12-31')).toBe('lit')
  })
  it('剛買或還沒開始用的不說沒換到；不得不花的另外算', () => {
    const s = parse(feed([item({}), item({ id: 'b', d: '2026-12-31' }), item({ id: 'c', d: '2026-08-08', use: '2027-02-06' }), item({ id: 'k', d: '2026-08-09', keep: true, own: 5000 })]))!
    expect(s.items.map((x) => spendLife(x, s.now))).toEqual(['quiet', 'wait', 'keep', 'wait'])
    expect([s.up, s.keep, s.used]).toEqual([60000, 5000, 65000])
  })
  it('夢想清單：提過越多天越前面；沒寫價格就不算買下去會到幾成', () => {
    const s = parse({ ...feed([item({})]), wish: [{ id: 'x', t: '虛構機', said: [{ d: '2026-12-25', q: '甲' }] }, { id: 'y', t: '虛構箱', price: 30000, said: [{ d: '2026-11-19', q: '乙' }, { d: '2026-12-26', q: '丙' }] }, { id: 'z', t: '沒有出處' }] })!
    expect(s.wish.map((w) => w.id)).toEqual(['y', 'x'])
    expect(s.wish.map((w) => loadWith(s, w))).toEqual([0.5, null])
  })
  it('跨年：今年從空船開始，去年那艘照去年的線算，再早的只留一句', () => {
    const raw = { ...feed([item({}), item({ id: 'n', d: '2027-01-02', price: 30000 }), item({ id: 'o', d: '2025-05-05' })], '2027-01-03'), wish: [{ id: 'x', t: '虛構機', said: [{ d: '2026-12-25', q: '甲' }] }] }
    const s = parseSpend(raw, { years: [rule(2027, { cap: 120000 }), rule(2026)] })!
    expect([s.year, s.used, s.cap, s.wish.length]).toEqual([2027, 30000, 120000, 1])
    expect([s.prev!.year, s.prev!.used, s.prev!.cap, s.prev!.wish.length]).toEqual([2026, 20000, 100000, 0])
    expect(s.past.map((x) => x.year)).toEqual([2026, 2025])
  })
  it('今年的線還沒算好，先用最近一年的；重算過的帶著日期與原本的上限', () => {
    expect(parseSpend(feed([], '2027-01-01'), RULES)!.cap).toBe(100000)
    expect(parseSpend(feed([]), { years: [rule(2026, { redo: '2026-08-01', was: 80000 })] })!.rule).toMatchObject({ redo: '2026-08-01', was: 80000 })
  })
})

describe('最後一期落在哪個月', () => {
  it('下單的下個月起繳，短期不會寫到明年、長期會寫到後年', () => {
    expect(lastPart({ d: '2027-01-10', parts: 3 })).toBe('2027-04')
    expect(lastPart({ d: '2027-01-08', parts: 12 })).toBe('2028-01')
    expect(lastPart({ d: '2027-02-10', parts: 24 })).toBe('2029-02')
    expect(lastPart({ d: '2027-11-30', parts: 1 })).toBe('2027-12')
  })
})
