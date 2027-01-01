import { describe, expect, it } from 'vitest'
// @ts-expect-error 場景檔是純 JS
import { Rise, agoText, tiesOf, wrapText } from './insightRise.js'
import { parseInsightTies } from './seaTies'

describe('心得從新到舊', () => {
  it('多久以前講人話', () => {
    expect(['2027-01-01', '2026-12-30', '2026-12-23', '2026-07-30', '2025-02-02'].map((d) => agoText(d, '2027-01-01'))).toEqual(['今天', '前天', '9 天前', '5 個月前', '1 年多前'])
  })
  it('斷行不漏字、標點不在行首、最後一行不落單', () => {
    const s = '以前說盡量不要有太多意見，現在發現對長輩不是盡量，而是完全不要。', L: string[] = wrapText(s, 15)
    expect(L.join('')).toBe(s)
    expect(L.every((x) => !/^[，。]/.test(x))).toBe(true)
    expect(L[L.length - 1]!.length).toBeGreaterThan(3)
  })
  it('有判好的關聯就用它，沒有才用萃取時記的那一則', () => {
    expect(tiesOf({ rel: '修正', after: 'A' })).toEqual([{ id: 'A', k: '更進一步', how: '', why: '' }])
    expect(tiesOf({ rel: '修正', after: 'A', ties: [{ id: 'B', k: '又一次', how: 'x', why: 'y' }] })[0].id).toBe('B')
    expect(tiesOf({ rel: '新想法' })).toEqual([])
  })
  it('不管怎麼接，線都不壓到字、字不互疊', () => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let round = 0; round < 40; round++) {
      const stars = Array.from({ length: 40 }, (_, i) => ({ id: `n${i}`, d: new Date(Date.UTC(2026, 11, 30) - Math.floor(i * i * .2) * 864e5).toISOString().slice(0, 10), full: '把事情寫下來是為了讓自己敢忘記，'.repeat(1 + Math.floor(rnd() * 3)), mind: 'ins', x: 0, y: 0, z: 0, raw: {} as Record<string, unknown> }))
      stars.forEach((t, i) => { const older = stars.slice(i + 1).filter((o) => o.d < t.d); t.raw = { ties: [0, 1].flatMap(() => (older.length && rnd() < .7 ? [{ id: older[Math.floor(rnd() * (rnd() < .5 ? Math.min(5, older.length) : older.length))]!.id, k: '又一次', how: '從想怎麼談，到只要聽', why: 'x' }] : [])).filter((x, n, L) => L.findIndex((y) => y.id === x.id) === n) } })
      for (const [width, height] of [[2000, 912], [1536, 730], [1280, 720], [390, 844]] as const) {
        const R = new Rise(stars, '2027-01-01', width < 700)
        for (const sel of [null, stars[0], stars[7], stars[20]]) {
          R.tick({ width, height, fov: .75, basis: [[1, 0, 0], [0, 1, 0]], reducedMotion: true }, { sel, mindFilter: 'all', place: 'heart' })
          expect(R.lines.reduce((n: number, r: { low: unknown }) => n + R._hits(r, r.low), 0)).toBe(0)
          const B = R.boxes.filter((b: { of?: unknown }) => b.of) as number[][]
          expect(B.some((a, i) => B.some((b, j) => i < j && a[0]! < b[2]! && b[0]! < a[2]! && a[1]! < b[3]! && b[1]! < a[3]!))).toBe(false)
        }
      }
    }
  })
  it('搜尋到的那則一定整句看得到；手機點開，以前的不會被後來的擠掉', () => {
    const stars = Array.from({ length: 50 }, (_, i) => ({ id: `n${i}`, key: `heart/n${i}`, d: new Date(Date.UTC(2026, 11, 30) - i * 9 * 864e5).toISOString().slice(0, 10), full: '把事情寫下來是為了讓自己敢忘記，'.repeat(1 + (i % 3)), mind: 'ins', x: 0, y: 0, z: 0, raw: { ties: i < 49 ? [{ id: `n${i + 1}`, k: '又一次', how: '又一次', why: 'x' }] : [] } }))
    for (const [width, height] of [[2000, 912], [1536, 730], [1280, 720], [390, 844], [390, 700]] as const) {
      const R = new Rise(stars, '2027-01-01', width < 700), s = { width, height, fov: .75, basis: [[1, 0, 0], [0, 1, 0]], reducedMotion: true }
      for (const t of stars) {
        R.tick(s, { sel: null, match: new Set([t.key]), mindFilter: 'all', place: 'heart' })
        const x = t as unknown as { say: { rows: Array<{ on: boolean }> }; prev: Array<{ b: { shown: boolean } }> }
        expect(x.say.rows.every((r) => r.on)).toBe(true)
        R.tick(s, { sel: t, mindFilter: 'all', place: 'heart' })
        if (x.prev.length && (height > 700 || (x.prev[0]!.b as unknown as typeof x).say.rows.length < 3)) expect(x.prev[0]!.b.shown, `${width}x${height} ${t.id}`).toBe(true)
      }
    }
  })
  it('手機：兩則以前的，新的長、舊的短，也不會被後來的擠掉', () => {
    const mk = (id: string, d: string, full: string, to: string[]) => ({ id, d, full, mind: 'ins', x: 0, y: 0, z: 0, raw: { ties: to.map((x) => ({ id: x, k: '又一次', how: '又一次', why: 'x' })) } })
    const L = [mk('late', '2026-12-20', '後來的這一則大約有二十七個字要排成兩行才放得下喔', ['me']), mk('me', '2026-11-20', '自己', ['near', 'far']), mk('near', '2026-10-20', '比較近的這一則特別長，'.repeat(5), []), mk('far', '2026-08-20', '很短的舊句', [])]
    const R = new Rise(L, '2027-01-01', true)
    R.tick({ width: 390, height: 844, fov: .87, basis: [[1, 0, 0], [0, 1, 0]], reducedMotion: true }, { sel: L[1], mindFilter: 'all', place: 'heart' })
    expect((L[2] as unknown as { shown: boolean }).shown).toBe(true)
  })
  it('不認得的關係、自己接自己的不收', () => {
    const m = parseInsightTies({ ties: [{ id: 'A', to: [{ id: 'A', k: '又一次' }, { id: 'B', k: '亂寫' }, { id: 'C', k: '改變了', how: 'h', why: 'w' }] }, { id: 'D', to: [] }] })
    expect([...m]).toEqual([['A', [{ id: 'C', k: '改變了', how: 'h', why: 'w' }]]])
    expect(parseInsightTies(null).size).toBe(0)
  })
})
