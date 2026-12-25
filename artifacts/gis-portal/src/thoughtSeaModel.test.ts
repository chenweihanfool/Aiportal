import { describe, expect, it } from 'vitest'
import { parseThought, type ThoughtPayload } from './thoughtModel'
import { atlasOf } from './dimscene/thoughtSea'
import { buildSea, inMode, modeCount, SEA_MODES, seaSpots, seaTitle, threadsOf } from './thoughtSeaModel'

const T = '2026-12-24', id = (n: number) => `IDEA-${String(n).padStart(4, '0')}`
const at = (d: number) => new Date(Date.parse(`${T}T00:00:00Z`) - d * 864e5).toISOString().slice(0, 10)
const idea = (n: number, d: number, o: object = {}) => ({ id: id(n), t: `想法${n}`, w: '因為', o: 'A', b: 'land', s: 'done', born: at(d), e: 2, ...o })
const pack = (ideas: object[], returns: object[] = []): ThoughtPayload => parseThought({ sources: [{ k: 'A', name: '工作', d: '' }, { k: 'B', name: '家裡', d: '' }, { k: 'C', name: '沒人', d: '' }], ideas, returns })!

describe('同一個念頭', () => {
  it('人工整理的先算，「接著哪個想法」把它接長，也自己成一條', () => {
    const p = pack([idea(1, 90), idea(2, 60), idea(3, 30, { f: [id(2)] }), idea(4, 50), idea(5, 5, { f: [id(4)] })], [{ name: '套圖', note: '回來兩次', chain: [id(1), id(2)] }])
    expect(threadsOf(p)).toEqual([{ name: '套圖', note: '回來兩次', ids: [id(1), id(2), id(3)] }, { name: '', note: '', ids: [id(4), id(5)] }])
    const sea = buildSea(p, T)
    // 最近回來的排前面；每條都是舊到新；沒取名的用最後一次的標題
    expect(sea.threads.map((t) => [t.name, t.words.map((w) => sea.words[w]!.id)])).toEqual([['想法5', [id(4), id(5)]], ['套圖', [id(1), id(2), id(3)]]])
    expect(sea.words.find((w) => w.id === id(3))!.foot).toBe('想了 3 次，做成了')
  })
  it('兩條整理過的不會被接成一條；兩條沒整理過的會', () => {
    const l = [1, 2, 3, 4].map((n) => idea(n, 50 - n))
    const two = threadsOf(pack([...l.slice(0, 3), idea(4, 40, { f: [id(2)] })], [{ name: '甲', note: '', chain: [id(1), id(2)] }, { name: '乙', note: '', chain: [id(3), id(4)] }]))
    expect(two.map((t) => t.ids.length)).toEqual([2, 2])
    const one = threadsOf(pack([idea(1, 50), idea(2, 40, { f: [id(1)] }), idea(3, 30), idea(4, 20, { f: [id(3), id(2)] })]))
    expect(one).toHaveLength(1); expect(one[0]!.ids.sort()).toEqual([1, 2, 3, 4].map(id))
  })
  it('自己接自己、對不到的、只剩一個的都不算', () => {
    expect(threadsOf(pack([idea(1, 9, { f: [id(1), id(99)] }), idea(2, 3)], [{ name: '剩一個', note: '', chain: [id(1), id(98)] }]))).toEqual([])
  })
})

describe('海上的字', () => {
  it('新到舊；重複的編號、壞掉的日期不上海；沒有原狀態照結果說', () => {
    const sea = buildSea(pack([idea(1, 10), idea(1, 4), idea(2, 2, { b: 'open', s: '' }), idea(3, 0, { b: 'open', s: 'new' }), idea(4, 20, { b: 'open', s: 'doing', o: 'B' }), idea(5, 1, { born: '壞掉' }), idea(6, -1, { b: 'drop', s: 'shelved' })]), T)
    expect(sea.words.map((w) => w.id)).toEqual([id(6), id(3), id(2), id(1), id(4)])
    expect(sea.words.map((w) => w.foot)).toEqual(['12/25 先擱著', '今天才想到', '漂了 2 天', '12/14 做成了', '在做，20 天'])
    expect(sea.words[0]!.age).toBe(0)
    expect(sea.lanes.map((l) => l.name)).toEqual(['工作', '家裡'])
    expect(SEA_MODES.map((m) => modeCount(sea, m))).toEqual([5, 0, 3, 1])
    // 漂最久的只算還沒動手的，在做的不催
    expect(seaTitle(sea, 'open', null)).toBe('漂最久的放了 2 天')
    expect(seaTitle(sea, 'all', 'B')).toBe('從「家裡」來的，1 個')
  })
  it('越久以前越外海；每種看法、每種螢幕都不超出海面，字不會疊在同一點', () => {
    const many = Array.from({ length: 600 }, (_, i) => idea(i + 1, Math.floor(i / 5), { o: ['A', 'B', '?'][i % 3], b: ['land', 'open', 'drop'][i % 3], ...(i % 40 === 0 && i > 0 ? { f: [id(i)] } : {}) })), sea = buildSea(pack(many), T)
    for (const aspect of [0.46, 1.33, 2.2]) for (const m of SEA_MODES) {
      const s = seaSpots(sea, m, null, aspect), on = sea.words.flatMap((w, i) => (inMode(w, m, null) ? [s.at[i]!] : []))
      expect(on.every((p) => p !== null && Math.abs(p[0]) < 9 && p[1] <= 0)).toBe(true)
      expect(s.at.filter(Boolean)).toHaveLength(on.length)
      expect(s.depth).toBe(Math.min(...on.map((p) => p[1])))
      if (m !== 'back') for (let i = 1; i < on.length; i++) expect(on[i]![1]).toBeLessThan(on[i - 1]![1])
      expect(new Set(on.map((p) => p.map((x) => x.toFixed(2)).join())).size).toBe(on.length)
    }
  })
  it('字集放得下 600 個，貼圖不超過 4096', () => {
    for (const n of [1, 164, 169, 300, 600]) { const a = atlasOf(n, 4096); expect(a.cols * a.rows).toBeGreaterThanOrEqual(n); expect(a.cols * 512 * a.scale).toBeLessThanOrEqual(4096); expect(a.rows * 192 * a.scale).toBeLessThanOrEqual(4096) }
  })
})
