import { describe, expect, it } from 'vitest'
import { claimStates, monthBars, parseThought, parseVerdicts, repoFindings, barWidths } from './thoughtModel'

describe('parseThought', () => {
  it('不是物件、或來源與想法都沒有回 null', () => {
    expect(parseThought(null)).toBeNull()
    expect(parseThought([])).toBeNull()
    expect(parseThought({ hello: 1 })).toBeNull()
  })
  it('寬容解析：壞掉的單筆丟掉、未知來源當 ?、claim id 不合格丟掉', () => {
    const p = parseThought({
      sources: [{ k: 'A', name: '虛構甲', d: 'x' }, { k: 'B', name: '' }],
      ideas: [{ id: 'IDEA-0001', t: '虛構想法', w: '', o: 'Z', b: 'weird', born: '2026-11-01', e: 9 }, { id: '', t: 'x' }],
      claims: [{ id: 'c0a1b2c3d', text: '虛構句', ev: '', link: 'zz' }, { id: 'bad', text: 'x' }],
      months: [{ m: '2026-11', counts: { A: 2, Z: 5, B: 0 } }, { m: 'x', counts: {} }],
    })!
    expect(p.sources).toHaveLength(1)
    expect(p.ideas).toEqual([{ id: 'IDEA-0001', t: '虛構想法', w: '', o: '?', b: 'open', born: '2026-11-01', e: null, s: '', f: [] }])
    expect(p.claims).toEqual([{ id: 'c0a1b2c3d', text: '虛構句', ev: '', link: 's4' }])
    expect(p.months).toEqual([{ m: '2026-11', counts: { A: 2 } }])
  })
})

describe('claimStates／parseVerdicts', () => {
  it('同一個 claimId 以 id 最大的那筆為準，與到達順序無關', () => {
    const rows = parseVerdicts({ verdicts: [{ id: 3, claimId: 'c0a1b2c3d', verdict: 'yes' }, { id: 1, claimId: 'c0a1b2c3d', verdict: 'no' }, { id: 2, claimId: 'cffffffff', verdict: 'no' }, { id: 'x' }, null] })
    expect(rows).toHaveLength(3)
    expect([...claimStates(rows)]).toEqual([['c0a1b2c3d', 'yes'], ['cffffffff', 'no']])
    expect(parseVerdicts({})).toEqual([])
  })
})

describe('monthBars／barWidths／repoFindings', () => {
  it('只取最近 12 個月、依月份排序、高度基準是最高那根', () => {
    const months = Array.from({ length: 14 }, (_, i) => ({ m: `2025-${String(i < 12 ? i + 1 : 12).padStart(2, '0')}`, counts: { A: i + 1 } }))
    months[13] = { m: '2026-01', counts: { A: 20, B: 1 } }
    const { bars, max } = monthBars(months)
    expect(bars).toHaveLength(12)
    expect(bars[bars.length - 1]).toMatchObject({ m: '2026-01', label: '1月', total: 21 })
    expect(max).toBe(21)
    expect(monthBars([])).toEqual({ bars: [], max: 1 })
  })
  it('長條百分比；分母 0 全 0', () => {
    expect(barWidths({ total: 4, land: 2, drop: 1, open: 1 })).toEqual({ land: 50, open: 25, drop: 25 })
    expect(barWidths({ total: 0, land: 0, drop: 0, open: 0 })).toEqual({ land: 0, open: 0, drop: 0 })
  })
  it('看得出來的事：只用 repos 計數；沒有 repo 回空', () => {
    expect(repoFindings([])).toEqual([])
    const f = repoFindings([
      { name: 'a', date: '2026-05-01', d: '虛構單檔離線工具', to: '同行' }, { name: 'b', date: '2026-05-02', d: '虛構', to: '自己' },
    ])
    expect(f[0]).toBe('公開 2 個專案，1 個是給別人用的，其中 1 個是地政／測量同行的工具。')
    expect(f).toHaveLength(2)
  })
})
