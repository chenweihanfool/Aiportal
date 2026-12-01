import { describe, expect, it } from 'vitest'
import { EMPTY_MARKS, EMPTY_SEEN, HOME_TIMES, NEW_DAYS, foldAccepts, freshOf, groupOf, isAccepted, isRetired, listOrder, markOpened, markSeen, maybeHash, nextCard, parseCollisions, parseMarks, parseSeen, queue, todayCard, withBase, type Collision } from './collide'

const X = (n: number) => `X-${n.toString(16).padStart(8, '0')}`
const raw = (n: number, over: Record<string, unknown> = {}) => ({
  id: X(n), title: `虛構卡片 ${n}`, why: '原因', idea: '做法', step: '一步', risk: '問題', since: '2026-11-29', accepted: false, source: 'IDEA-0001',
  insight: { id: 'INS-2026-11-01-0a1b2c3d', date: '2026-11-01', quote: '虛構心得', verbatim: true }, kb: { name: '虛構題目', quote: '虛構條目', gap: true, topic: 'T20261105-22' }, ...over,
})
const cards = (...xs: Array<Record<string, unknown>>): Collision[] => parseCollisions({ cards: xs })!
const NONE = new Map<string, boolean>()

describe('解析', () => {
  it('壞掉的單筆略過、重複略過、整份不對回 null', () => {
    const c = cards(raw(1), raw(1), raw(2, { id: 'R-00000002' }), raw(3, { source: 'x' }), raw(4, { insight: null }), raw(5, { title: '' }), raw(6, { kb: { name: '頁', quote: 'q', excerpt: '摘錄' }, ideaId: 'IDEA-0136', resurfaced: { at: '2026-12-01', reason: '又被想起' } }))
    expect(c.map((x) => x.id)).toEqual([X(1), X(6)])
    expect(c[0]!.kb.topic).toBe('T20261105-22')
    expect(c[1]).toMatchObject({ ideaId: 'IDEA-0136', kb: { topic: null, excerpt: '摘錄', gap: false }, resurfaced: { at: '2026-12-01' } })
    for (const bad of [null, [], 'x', {}, { cards: 1 }]) expect(parseCollisions(bad)).toBeNull()
  })
  it('收下折疊：留最後一筆、只認 X- 的 ok／undo（no 不算）', () => {
    const m = foldAccepts([{ itemId: X(1), verdict: 'ok' }, { itemId: X(1), verdict: 'undo' }, { itemId: X(2), verdict: 'ok' }, { itemId: X(2), verdict: 'no' }, { itemId: 'R-00000001', verdict: 'ok' }])
    expect([...m]).toEqual([[X(1), false], [X(2), true]])
    expect(isAccepted(m, { id: X(1), accepted: true })).toBe(false)
    expect(isAccepted(m, { id: X(3), accepted: true })).toBe(true)
  })
})

describe('下架', () => {
  it('滿 30 天沒收下就下架；再浮現給 14 天；日期壞掉不下架', () => {
    const at = (c: Record<string, unknown>, d: string) => isRetired(cards(raw(1, c))[0]!, d)
    expect([at({}, '2026-12-28'), at({}, '2026-12-29')]).toEqual([false, true])
    const re = { resurfaced: { at: '2027-02-01', reason: 'x' } }
    expect([at(re, '2027-02-01'), at(re, '2027-02-14'), at(re, '2027-02-15')]).toEqual([false, false, true])
    expect(at({ resurfaced: { at: '2026-12-01', reason: 'x' } }, '2026-12-20')).toBe(false)   // 還在原本的 30 天內
    expect(at({ since: 'x' }, '2027-02-01')).toBe(false)
  })
})

describe('首頁輪播', () => {
  const T = '2026-12-10'
  const S = (seen: Record<string, string>, times: Record<string, number> = {}) => ({ seen, times })
  it('沒看過的先（新的在前），看過又浮現的算沒看過，其餘最久沒看的先；下架的不出現', () => {
    const c = cards(raw(1), raw(2, { since: '2026-12-01' }), raw(3, { resurfaced: { at: '2026-12-05', reason: 'x' } }), raw(5), raw(6, { resurfaced: { at: '2026-12-02', reason: 'x' } }), raw(7, { since: '2026-11-10' }))
    const seen = { [X(1)]: '2026-12-09', [X(3)]: '2026-12-04', [X(5)]: '2026-12-08', [X(6)]: '2026-12-02' }
    expect(queue(c, NONE, S(seen), T).map((x) => x.id)).toEqual([X(3), X(2), X(6), X(5), X(1)])
  })
  it('同一張看滿 3 個不同的日子就不再推，同一天看多次只算一次；輪完就沒有', () => {
    const c = cards(raw(1), raw(2))
    let s = EMPTY_SEEN
    const got: string[] = []
    for (let d = 1; d <= 8; d++) {
      const day = `2026-12-0${d}`
      const t = todayCard(c, NONE, s, day)
      if (!t) break
      got.push(t.id); s = markSeen(markSeen(s, t, day), t, day)
    }
    expect(got).toHaveLength(2 * HOME_TIMES)
    expect(got.filter((x) => x === X(1))).toHaveLength(HOME_TIMES)
    expect(todayCard(c, NONE, s, '2026-12-09')).toBeNull()
  })
  it('看滿之後來源有新動靜，會再推並從頭數', () => {
    const s = { seen: { [X(1)]: '2026-12-05' }, times: { [X(1)]: 3 }, cur: null }
    expect(queue(cards(raw(1)), NONE, s, T)).toHaveLength(0)
    const c = cards(raw(1, { resurfaced: { at: '2026-12-08', reason: 'x' } }))
    expect(queue(c, NONE, s, T)).toHaveLength(1)
    expect(markSeen(s, c[0]!, T).times[X(1)]).toBe(1)
  })
  it('同一天停同一張（剛收下、或剛看滿也停住），換一張往下，隔天自動換', () => {
    const c = cards(raw(1), raw(2))
    const s = markSeen(EMPTY_SEEN, c[0]!, T)
    expect(todayCard(c, new Map([[X(1), true]]), s, T)!.id).toBe(X(1))
    expect(nextCard(c, NONE, s, T, X(1))!.id).toBe(X(2))
    expect(todayCard(c, NONE, s, '2026-12-11')!.id).toBe(X(2))
    expect(nextCard(cards(raw(1)), NONE, s, T, X(1))).toBeNull()
    expect(todayCard(c, new Map([[X(1), true], [X(2), true]]), EMPTY_SEEN, T)).toBeNull()
    expect(todayCard([], NONE, s, T)).toBeNull()
    const full = markSeen({ seen: { [X(1)]: '2026-12-09' }, times: { [X(1)]: 2 }, cur: null }, c[0]!, T)
    expect([full.times[X(1)], todayCard(c, NONE, full, T)!.id]).toEqual([3, X(1)])
  })
  it('同一天一直換，會輪完全部再回頭，不會在兩張之間來回；未來日期的浮現不會一直擋在前面', () => {
    const c = cards(raw(1), raw(2), raw(3), raw(4, { resurfaced: { at: '2026-12-11', reason: 'x' } }))
    let card = todayCard(c, NONE, EMPTY_SEEN, T)!
    let s = markSeen(EMPTY_SEEN, card, T)
    const path = [card.id]
    for (let i = 0; i < 7; i++) { card = nextCard(c, NONE, s, T, card.id)!; s = markSeen(s, card, T); path.push(card.id) }
    expect(path.slice(0, 4).sort()).toEqual([X(1), X(2), X(3), X(4)])
    expect(path.slice(4)).toEqual(path.slice(0, 4))
  })
  it('本機紀錄壞掉當沒看過；4.2.0 的舊紀錄沒有 times 當看過 1 天', () => {
    for (const bad of [null, '', '{', '[]', '{"seen":{"a":"b"},"cur":{"id":"x"}}']) expect(parseSeen(bad)).toEqual(EMPTY_SEEN)
    const s = markSeen(EMPTY_SEEN, cards(raw(1))[0]!, T)
    expect(parseSeen(JSON.stringify(s))).toEqual(s)
    expect(parseSeen(JSON.stringify({ seen: s.seen, cur: s.cur }))).toEqual(s)
    expect(parseSeen(JSON.stringify({ ...s, times: { [X(1)]: -2 } })).times[X(1)]).toBe(1)
  })
})

it('清單順序與網址', () => {
  expect(listOrder(cards(raw(1), raw(2, { since: '2026-12-01' }), raw(3, { resurfaced: { at: '2026-12-05', reason: 'x' } }))).map((x) => x.id)).toEqual([X(3), X(2), X(1)])
  expect(maybeHash()).toBe('#ideas/maybe')
  expect(maybeHash(X(1))).toBe(`#ideas/maybe/${X(1)}`)
})

describe('新卡標記', () => {
  const T = '2026-12-02'
  const c = cards(raw(1), raw(2, { since: '2026-12-01' }), raw(3, { since: '2026-12-01', accepted: true }), raw(4, { since: '2026-10-01' }))
  const ids = (m: Parameters<typeof freshOf>[1], list = c, day = T) => list.filter((x) => freshOf(x, m, NONE, day) === 'new').map((x) => x.id)
  it('第一次用：只有最新一班算新，收下的不算；之後起點固定', () => {
    const m = withBase(EMPTY_MARKS, c, T)
    expect(m.base).toBe('2026-12-01')
    expect(ids(m)).toEqual([X(2)])
    expect(withBase(m, cards(raw(9, { since: '2026-12-03' })), T)).toBe(m)
    expect(withBase(EMPTY_MARKS, [], T)).toBe(EMPTY_MARKS)
    expect(ids(EMPTY_MARKS)).toEqual([])
    // 壞日期、未來日期不當起點；存檔裡已經是壞的也會改回來
    const odd = [...c, ...cards(raw(8, { since: '2026-13-45' }), raw(9, { since: '2099-01-01' }))]
    for (const base of [null, '2026-13-45', '2099-01-01']) expect(withBase({ base, opened: {} }, odd, T).base).toBe('2026-12-01')
  })
  it('隔幾班沒來，中間每一班沒點開的都算新；點開就不算', () => {
    const list = cards(raw(2, { since: '2026-12-01' }), raw(5, { since: '2026-12-03' }), raw(6, { since: '2026-12-05' }))
    const m = { base: '2026-12-01', opened: {} }
    expect(ids(m, list, '2026-12-06')).toEqual([X(2), X(5), X(6)])
    expect(ids(markOpened(m, [X(5)], '2026-12-06'), list, '2026-12-06')).toEqual([X(2), X(6)])
  })
  it('滿 14 天不再算新；收下立刻不算', () => {
    const m = { base: '2026-12-01', opened: {} }
    expect([ids(m, c, '2026-12-14'), ids(m, c, '2026-12-15')]).toEqual([[X(2)], []])
    expect(NEW_DAYS).toBe(14)
    expect(freshOf(c[1]!, m, new Map([[X(2), true]]), T)).toBeNull()
    expect(freshOf(c[1]!, m, new Map([[X(2), false]]), T)).toBe('new')
  })
  it('又想起：浮現後沒再點開、14 天內；點開日早於浮現日才算', () => {
    const r = cards(raw(1, { since: '2026-11-20', resurfaced: { at: '2026-12-01', reason: 'x' } }))[0]!
    const at = (opened: Record<string, string>, day = T) => freshOf(r, { base: '2026-12-01', opened }, NONE, day)
    expect([at({}), at({ [X(1)]: '2026-11-25' }), at({ [X(1)]: '2026-12-01' }), at({}, '2026-12-15')]).toEqual(['again', 'again', null, null])
  })
  it('分組：收下、下架、新、又想起、其餘', () => {
    const list = [...c, ...cards(raw(7, { resurfaced: { at: '2026-12-01', reason: 'x' } }))]
    expect(list.map((x) => groupOf(x, { base: '2026-12-01', opened: {} }, NONE, T))).toEqual(['rest', 'new', 'acc', 'off', 'again'])
  })
  it('存檔寬容解析；太久以前的點開紀錄會清掉', () => {
    for (const bad of [null, 'x', '[]', '{"base":1,"opened":[]}']) expect(parseMarks(bad)).toEqual({ base: null, opened: {} })
    expect(parseMarks(JSON.stringify({ base: '2026-12-01', opened: { [X(1)]: '2026-12-01', bad: '2026-12-01', [X(2)]: 1 } }))).toEqual({ base: '2026-12-01', opened: { [X(1)]: '2026-12-01' } })
    expect(markOpened({ base: null, opened: { [X(1)]: '2026-09-01' } }, [X(2)], T).opened).toEqual({ [X(2)]: T })
  })
})
