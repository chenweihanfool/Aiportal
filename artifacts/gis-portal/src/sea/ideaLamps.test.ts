import { describe, expect, it } from 'vitest'
import { IdeaLamps } from './ideaLamps.js'

const idea = (id: string, st: string, b: string, e = 3) => ({ id, key: `ideas/${id}`, place: 'ideas', d: '2026-11-02', full: id, raw: { id, st, b, v: 3, e } })
const S = { width: 1600, height: 900, fov: 0.73, reducedMotion: true, eye: [0, 5, 0], project: () => ({ x: 1, y: 1 }) }
const make = () => new IdeaLamps([idea('a', 'new', 'open', 2), idea('b', 'doing', 'open'), idea('s', 'shelved', 'drop'), idea('s2', 'shelved', 'drop'), idea('d', 'done', 'land'), idea('x', 'dropped', 'drop')], '2026-12-30', false)
const ids = (L: { id: string }[]) => L.map((t) => t.id)

describe('想法之海', () => {
  it('正在做的在最前面；擱著的在水裡、做成的在天上、放下的不放', () => {
    const B = make()
    expect(ids(B.seq)).toEqual(['b', 'a']); expect(ids(B.shelf)).toEqual(['s', 's2']); expect(B.sky.map((q: any) => q.t.id)).toEqual(['d'])
  })
  it('走到最後一盞再往前是水裡那些，往回走會回到水面', () => {
    const B = make(), walk = [B.front().id]
    for (const n of [1, 1, 1, 1, -1, -1, -1]) { B.step(n); walk.push(B.front().id) }
    expect(walk.slice(0, 4)).toEqual(['b', 'a', 's', 's2']); expect(B.front().id).toBe('b')
  })
  it('點一盞先請到前面，再點才打開', () => {
    const B = make(), a = B.seq[1], s = B.shelf[0]
    expect(B.toFront(a)).toBe(true); expect(B.toFront(a)).toBe(false); expect(B.toFront(s)).toBe(true); expect(B.front()).toBe(s); expect(B.toFront(s)).toBe(false); expect(B.toFront(B.sky[0].t)).toBe(false)
  })
  it('說做完了升上天、說先擱著沉下去、重新拿出來回到水面；複製失敗的不動', () => {
    const B = make(), said = new Map<string, any>(); B.said = said as any; const at = performance.now() - 5000
    said.set('b', { k: 'done', ok: false, at }); B.tick(S, true, null); expect(ids(B.seq)).toContain('b')
    said.set('b', { k: 'done', ok: true, at }); said.set('a', { k: 'archive', ok: true, at }); B.tick(S, true, null)
    expect(ids(B.seq)).toEqual([]); expect(ids(B.shelf)).toEqual(['s', 's2', 'a']); expect(B.sky.map((q: any) => q.t.id)).toEqual(['d', 'b'])
    said.set('s', { k: 'reopen', ok: true, at }); B.toFront(B.shelf[0]); B.tick(S, true, null); B.tick(S, true, null); expect(ids(B.seq)).toEqual(['s'])
  })
})
