import { describe, expect, it } from 'vitest'
import { parseUses } from './seaUseData'
// @ts-expect-error 引擎是純 JS
import { judgesAt, useCount, useHome, useRoute, useSummary, usesOfCase } from './uses.js'

const step = (id: string, o: Record<string, unknown> = {}) => ({ id, t: `第 ${id} 次`, d: '2026-11-01', case: '甲案', quote: '原文', ...o })
const U = { id: 'u', t: '超過就不用', steps: [step('a', { role: 'born', ev: 'E1' }), step('b', { ev: 'E2' })], next: [{ id: 'n', t: '下一份報告', case: '甲案' }] }

describe('判斷的航線', () => {
  it('用過的那一次沒有原文就不收，也不補字', () => {
    const [u] = parseUses({ uses: [{ ...U, steps: [...U.steps, step('c', { quote: '' })] }] })
    expect(u!.steps.map((s) => s.id)).toEqual(['a', 'b'])
    expect(u!.steps[0]!.met).toBe('')
  })
  it('一次有原文的都沒有，整個判斷不收', () => {
    expect(parseUses({ uses: [{ ...U, steps: [step('a', { quote: ' ' })] }] })).toEqual([])
    for (const x of [null, undefined, 1, {}, { uses: 'x' }, { uses: [null, 3] }]) expect(parseUses(x)).toEqual([])
  })
  it('不認得的種類與日期退回安全值', () => {
    const [u] = parseUses({ uses: [{ ...U, steps: [step('a', { role: '亂寫', d: '去年' })] }] })
    expect(u!.steps[0]).toMatchObject({ role: 'used', d: '' })
    expect(u!.next[0]!.role).toBe('next')
  })
  it('結論讀不到、有疑慮的不算用過', () => {
    const [u] = parseUses({ uses: [{ ...U, steps: [step('a'), step('b', { role: 'unknown', case: '乙案' }), step('c', { role: 'doubt' })] }] })
    expect(useCount(u)).toEqual({ n: 1, cases: ['甲案'] })
    expect(useSummary(u)).toBe('只遇過一次')
  })
  it('從案件找得到哪一件事用了哪個判斷、接下來會碰到哪個', () => {
    const uses = parseUses({ uses: [U] }), r = usesOfCase({ uses }, '甲案')
    expect([...r.by.keys()]).toEqual(['E1', 'E2'])
    expect(r.next.map((x: { s: { id: string } }) => x.s.id)).toEqual(['n'])
    expect(usesOfCase({ uses }, '乙案').list).toEqual([])
    expect(usesOfCase({}, '甲案').list).toEqual([])
  })
})

describe('判斷併在業務的步驟上', () => {
  const V = parseUses({ uses: [
    { id: 'a', t: '甲', steps: [step('1', { stop: 'x/1' }), step('2', { stop: 'x/1' }), step('3', { stop: 'x/2', hand: true })], next: [{ id: 'n', t: '下一次', stop: 'y/1' }] },
    { id: 'b', t: '乙', steps: [step('1', { stop: 'x/2' })] },
    { id: 'c', t: '丙', steps: [step('1')] },
  ] })
  it('放在最早出現的那一步，流過來的排後面', () => {
    expect(useHome(V[0])).toBe('x/1')
    expect(judgesAt(V, 'x/2').map((j: { u: { id: string }; home: boolean }) => [j.u.id, j.home])).toEqual([['b', true], ['a', false]])
  })
  it('還沒發生的只算接下來，沒有步驟的不會冒出來', () => {
    expect(judgesAt(V, 'y/1')).toMatchObject([{ n: 0, nx: 1, home: false, from: 'x/1' }])
    expect(judgesAt(V, '')).toEqual([])
    expect(judgesAt(undefined, 'x/1')).toEqual([])
  })
  it('走過的步驟照順序，連著的只算一次；人工判讀的留著記號', () => {
    expect(useRoute(V[0])).toEqual(['x/1', 'x/2', 'y/1'])
    expect(V[0]!.steps.map((s) => s.hand)).toEqual([false, false, true])
  })
})
