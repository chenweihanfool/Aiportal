import { describe, expect, it } from 'vitest'
import { EMPTY_SEEN, foldAccepts, isAccepted, listOrder, markSeen, maybeHash, nextCard, parseCollisions, parseSeen, queue, todayCard, type Collision } from './collide'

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

describe('首頁輪播', () => {
  const T = '2026-12-10'
  it('沒看過的先（新的在前），看過又浮現的算沒看過，滿 60 天再輪到，其餘最久沒看的先', () => {
    const c = cards(raw(1), raw(2, { since: '2026-12-01' }), raw(3, { resurfaced: { at: '2026-12-05', reason: 'x' } }), raw(4), raw(5), raw(6, { resurfaced: { at: '2026-12-02', reason: 'x' } }))
    const seen = { [X(1)]: '2026-12-09', [X(3)]: '2026-12-04', [X(4)]: '2026-10-01', [X(5)]: '2026-12-08', [X(6)]: '2026-12-02' }
    expect(queue(c, NONE, seen, T).map((x) => x.id)).toEqual([X(3), X(2), X(4), X(6), X(5), X(1)])
  })
  it('沒收下的永遠留在輪播裡，不會消失', () => {
    const c = cards(raw(1), raw(2), raw(3))
    let s = EMPTY_SEEN
    const got = new Set<string>()
    for (let d = 1; d <= 9; d++) {
      const day = `2026-12-0${d}`
      const t = todayCard(c, NONE, s, day)!
      got.add(t.id); s = markSeen(s, t.id, day)
      expect(queue(c, NONE, s.seen, day)).toHaveLength(3)
    }
    expect(got.size).toBe(3)
  })
  it('同一天停同一張（剛收下也停住），換一張往下，隔天自動換', () => {
    const c = cards(raw(1), raw(2))
    const s = markSeen(EMPTY_SEEN, X(1), T)
    expect(todayCard(c, new Map([[X(1), true]]), s, T)!.id).toBe(X(1))
    expect(nextCard(c, NONE, s, T, X(1))!.id).toBe(X(2))
    expect(todayCard(c, NONE, s, '2026-12-11')!.id).toBe(X(2))
    expect(nextCard(cards(raw(1)), NONE, s, T, X(1))).toBeNull()
    expect(todayCard(c, new Map([[X(1), true], [X(2), true]]), EMPTY_SEEN, T)).toBeNull()
    expect(todayCard([], NONE, s, T)).toBeNull()
  })
  it('同一天一直換，會輪完全部再回頭，不會在兩張之間來回；未來日期的浮現不會一直擋在前面', () => {
    const c = cards(raw(1), raw(2), raw(3), raw(4, { resurfaced: { at: '2026-12-11', reason: 'x' } }))
    let s = EMPTY_SEEN, id = todayCard(c, NONE, s, T)!.id
    const path = [id]
    s = markSeen(s, id, T)
    for (let i = 0; i < 7; i++) { id = nextCard(c, NONE, s, T, id)!.id; s = markSeen(s, id, T); path.push(id) }
    expect(path.slice(0, 4).sort()).toEqual([X(1), X(2), X(3), X(4)])
    expect(path.slice(4)).toEqual(path.slice(0, 4))
  })
  it('本機紀錄壞掉當沒看過', () => {
    for (const bad of [null, '', '{', '[]', '{"seen":{"a":"b"},"cur":{"id":"x"}}']) expect(parseSeen(bad)).toEqual(EMPTY_SEEN)
    expect(parseSeen(JSON.stringify(markSeen(EMPTY_SEEN, X(1), T)))).toEqual(markSeen(EMPTY_SEEN, X(1), T))
  })
})

it('清單順序與網址', () => {
  expect(listOrder(cards(raw(1), raw(2, { since: '2026-12-01' }), raw(3, { resurfaced: { at: '2026-12-05', reason: 'x' } }))).map((x) => x.id)).toEqual([X(3), X(2), X(1)])
  expect(maybeHash()).toBe('#ideas/maybe')
  expect(maybeHash(X(1))).toBe(`#ideas/maybe/${X(1)}`)
})
