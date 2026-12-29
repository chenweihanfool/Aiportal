import { describe, expect, it } from 'vitest'
import { parseUses } from './seaUseData'
// @ts-expect-error 引擎是純 JS
import { useCount, useSummary, usesOfCase } from './uses.js'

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
