import { describe, expect, it } from 'vitest'
import type { IdeaItem, IdeaStatus } from './boardApi'
import {
  AXIS, NO_THREAD, STEP_LIMIT, arcPath, axisLayout, buildGraph, foldLinkVerdicts, ideaHash, ideaStage, linkState, mondayOf, nextVerdict, parseIdeaMap, parseIdeasHash,
  pickWeek, reach, skipLinks, threadColor, weekHash, weekStage, type IdeaMapData, type MapLink,
} from './ideaMap'

const idea = (n: number, day: string, status: IdeaStatus = 'done'): IdeaItem => ({
  id: `IDEA-${String(n).padStart(4, '0')}`, title: `想法${n}`, category: null, dimension: null, source: null, why: null, value: 3, effort: 2, status,
  bornAt: `${day}T10:00:00+08:00`, lastMentioned: `${day}T10:00:00+08:00`, mentions: 1, backfill: false, days: [day], history: [], score: null, scoreWhy: [], weakBoost: false,
})
const I = (n: number) => `IDEA-${String(n).padStart(4, '0')}`
const link = (a: number, b: number, over: Partial<MapLink> = {}): MapLink => ({
  id: `R-${String(a).padStart(4, '0')}${String(b).padStart(4, '0')}`, a: I(a), b: I(b), kind: 'grow', text: `${a}到${b}`, src: 'ai', status: 'proposed', ...over,
})
const map = (links: MapLink[], places: Record<number, string> = {}): IdeaMapData => ({
  threads: [{ id: 'kb', name: '知識庫' }, { id: 'fit', name: '運動' }], places: new Map(Object.entries(places).map(([k, v]) => [I(Number(k)), v])), links,
})
// 11/2、11/9、11/16 是週一
const FIVE = [idea(1, '2026-11-02'), idea(2, '2026-11-03'), idea(3, '2026-11-10'), idea(4, '2026-11-11'), idea(5, '2026-11-17', 'new')]

describe('網址', () => {
  it('認得三種，壞的尾巴當最近一週，不是想法頁回 null', () => {
    expect(parseIdeasHash('#ideas')).toEqual({ kind: 'latest' })
    expect(parseIdeasHash('ideas/')).toEqual({ kind: 'latest' })
    expect(parseIdeasHash(weekHash('2026-11-02'))).toEqual({ kind: 'week', week: '2026-11-02' })
    expect(parseIdeasHash('#ideas/w/2026-11-05')).toEqual({ kind: 'week', week: '2026-11-02' })   // 任一天都對到週一
    expect(parseIdeasHash(ideaHash('IDEA-0122'))).toEqual({ kind: 'idea', id: 'IDEA-0122' })
    expect(parseIdeasHash('#ideas/%E0%A4%A')).toEqual({ kind: 'latest' })
    expect(parseIdeasHash('#ideas/IDEA-1')).toEqual({ kind: 'latest' })
    expect(parseIdeasHash('#ideas/maybe')).toEqual({ kind: 'maybe', card: null })
    expect(parseIdeasHash('#ideas/maybe/X-0a1b2c3d')).toEqual({ kind: 'maybe', card: 'X-0a1b2c3d' })
    expect(parseIdeasHash('#ideas/maybe/X-bad')).toEqual({ kind: 'latest' })
    expect(parseIdeasHash('#ideasx')).toBeNull()
    expect(parseIdeasHash('')).toBeNull()
  })
  it('週一計算：週日算前一個週一、跨年', () => {
    expect(mondayOf('2026-11-08')).toBe('2026-11-02')
    expect(mondayOf('2026-01-01')).toBe('2025-12-29')
  })
})

describe('feed 解析與判斷', () => {
  it('壞的單筆略過，不是物件回 null', () => {
    expect(parseIdeaMap(null)).toBeNull()
    expect(parseIdeaMap([])).toBeNull()
    const m = parseIdeaMap({ threads: [{ id: 'kb', name: 'x' }, { id: 1 }, { id: 'kb', name: '重複' }], places: [{ idea: I(1), thread: 'kb' }, 3], links: [link(1, 2), { ...link(1, 3), kind: 'love' }, null] })!
    expect(m.threads).toHaveLength(1)
    expect(m.places.get(I(1))).toBe('kb')
    expect(m.links.map((l) => l.id)).toEqual([link(1, 2).id])
    expect(parseIdeaMap({})).toEqual({ threads: [], places: new Map(), links: [] })
  })
  it('判斷紀錄蓋過 feed 狀態；undo 要蓋過 rejected；只收 R-', () => {
    const v = foldLinkVerdicts([{ itemId: 'R-1', verdict: 'no' }, { itemId: 'R-1', verdict: 'undo' }, { itemId: 'L-1', verdict: 'ok' }, { itemId: 'R-2', verdict: 'ok' }])
    expect([...v.keys()]).toEqual(['R-1', 'R-2'])
    expect(linkState(v, { id: 'R-1', status: 'rejected' })).toBeNull()
    expect(linkState(v, { id: 'R-2', status: 'rejected' })).toBe('ok')
    expect(linkState(new Map(), { id: 'R-9', status: 'confirmed' })).toBe('ok')
    expect(linkState(new Map(), { id: 'R-9', status: 'rejected' })).toBe('no')
    expect(nextVerdict(null, 'ok')).toBe('ok')
    expect(nextVerdict('no', 'no')).toBe('undo')
    expect(nextVerdict('ok', 'no')).toBe('no')
  })
})

describe('建圖', () => {
  it('方向一律由早到晚、同一對只留一條、對不到與自己連自己略過', () => {
    const g = buildGraph(FIVE, map([link(3, 1), link(1, 3, { id: 'R-dup' }), link(2, 2), link(1, 99), link(2, 5, { kind: 'echo' })]))
    expect(g.byId.get(I(1))!.out.map((l) => [l.a, l.b])).toEqual([[I(1), I(3)]])
    expect(g.linkCount).toBe(2)
    expect(g.byId.get(I(5))!.echo).toHaveLength(1)
  })
  it('沒有 feed 也有節點與週，全部歸「還沒歸脈絡」', () => {
    const g = buildGraph(FIVE, null)
    expect(g.weeks).toEqual(['2026-11-02', '2026-11-09', '2026-11-16'])
    expect(g.threads).toEqual([{ id: NO_THREAD, name: '還沒歸脈絡', color: threadColor(NO_THREAD), count: 5 }])
    expect(g.linkCount).toBe(0)
  })
  it('否決的不進圖、列在 rejected；撤回又回來', () => {
    const m = map([link(1, 2, { status: 'rejected' }), link(2, 3)])
    const g = buildGraph(FIVE, m)
    expect(g.byId.get(I(1))!.out).toHaveLength(0)
    expect(g.rejected.map((l) => l.b)).toEqual([I(2)])
    expect(buildGraph(FIVE, m, new Map([[m.links[0]!.id, 'undo']])).rejected).toHaveLength(0)
    expect(buildGraph(FIVE, m, new Map([[m.links[1]!.id, 'no']])).linkCount).toBe(0)
  })
  it('places 指到不存在的脈絡當還沒歸；台北日期（UTC 半夜不會掉到前一天）', () => {
    const late = { ...idea(9, '2026-11-02'), bornAt: '2026-11-01T17:00:00Z' }
    const g = buildGraph([late], map([], { 9: 'nope' }))
    expect(g.nodes[0]!.thread).toBe(NO_THREAD)
    expect(g.nodes[0]!.day).toBe('2026-11-02')
  })
})

describe('往前往後', () => {
  it('取最長步數', () => {
    const g = buildGraph(FIVE, map([link(1, 2), link(2, 3), link(1, 3), link(3, 4)]))
    expect([...reach(g, I(4), 'in')].sort()).toEqual([[I(1), 3], [I(2), 2], [I(3), 1]])
    expect(reach(g, I(1), 'out').get(I(3))).toBe(2)
    expect(reach(g, 'IDEA-7777', 'in').size).toBe(0)
  })
  it('密集的圖不會指數爆炸', () => {
    const N = 60
    const ideas = Array.from({ length: N }, (_, i) => idea(i + 1, `2026-10-${String(1 + (i % 28)).padStart(2, '0')}`))
    const links: MapLink[] = []
    for (let a = 1; a <= N; a++) for (let b = a + 1; b <= N; b++) links.push(link(a, b))
    const t = Date.now()
    const g = buildGraph(ideas, map(links))
    expect(reach(g, g.nodes[0]!.id, 'out').size).toBe(N - 1)
    expect(Date.now() - t).toBeLessThan(2000)
  })
})

describe('週檢視', () => {
  const g = buildGraph(FIVE, map([link(1, 3), link(3, 4), link(4, 5)], { 1: 'kb', 3: 'kb', 4: 'kb', 5: 'fit', 2: 'fit' }))
  it('左＝更早、中＝這週依先後分欄、右＝後來', () => {
    const s = weekStage(g, '2026-11-09', null)
    expect(s.comps).toHaveLength(1)
    expect(s.comps[0]).toMatchObject({ left: [I(1)], mid: [[I(3)], [I(4)]], right: [I(5)] })
    expect([s.born, s.connected, s.midCols, s.prev, s.next]).toEqual([2, 1, 2, '2026-11-02', '2026-11-16'])
  })
  it('單獨的列在 lone；第一週沒有前一週', () => {
    const s = weekStage(g, '2026-11-02', null)
    expect(s.lone).toEqual([I(2)])
    expect(s.prev).toBeNull()
  })
  it('脈絡篩選跳過沒內容的週', () => {
    const s = weekStage(g, '2026-11-02', 'fit')
    expect([s.born, s.next]).toEqual([1, '2026-11-16'])
  })
  it('pickWeek：預設最近、指定沒內容就往前找、都沒有回 null', () => {
    expect(pickWeek(g, null, null)).toBe('2026-11-16')
    expect(pickWeek(g, null, 'kb')).toBe('2026-11-09')
    expect(pickWeek(g, '2026-11-16', 'kb')).toBe('2026-11-09')
    expect(pickWeek(g, '2020-01-06', null)).toBe('2026-11-02')
    expect(pickWeek(g, null, 'nope')).toBeNull()
  })
})

describe('想法檢視', () => {
  const g = buildGraph(FIVE, map([link(1, 2), link(2, 3), link(3, 4), link(4, 5), link(1, 5, { kind: 'echo' }), link(1, 4)]))
  it('預設前後兩步，其餘算在 hidden；展開整支', () => {
    const s = ideaStage(g, I(4), false)!
    expect(s.cols.map((c) => c.k)).toEqual([-2, -1, 0, 1])
    expect([s.hiddenUp, s.hiddenDown, s.total, s.done]).toEqual([1, 0, 5, 4])
    expect(STEP_LIMIT).toBe(2)
    const f = ideaStage(g, I(4), true)!
    expect(f.cols.map((c) => c.k)).toEqual([-3, -2, -1, 0, 1])
    expect([f.prev, f.next]).toEqual([I(3), I(5)])
    // 1→4 跨過 -2、-1 兩欄，要留路
    const col = new Map(f.cols.flatMap((c) => c.ids.map((x) => [x, c.k] as const)))
    expect(skipLinks(f.links, (x) => col.get(x)!, -2).map((l) => [l.a, l.b])).toEqual([[I(1), I(4)]])
    expect(skipLinks(f.links, (x) => col.get(x)!, 0)).toHaveLength(0)
  })
  it('呼應不算進主線；孤立的只有自己；不存在回 null', () => {
    expect(ideaStage(buildGraph(FIVE, map([link(1, 5, { kind: 'echo' })])), I(1), false)).toMatchObject({ total: 1, cols: [{ k: 0, ids: [I(1)] }], prev: null, next: null })
    expect(ideaStage(g, 'IDEA-7777', false)).toBeNull()
  })
})

describe('時間軸版面', () => {
  it('圓點互不重疊、落在自己那一欄、月份用該週第一則的日期、長空白壓縮', () => {
    const ideas = [idea(1, '2026-01-01'), ...Array.from({ length: 23 }, (_, i) => idea(i + 2, '2026-10-05'))]
    const g = buildGraph(ideas, null)
    const a = axisLayout(g, 1200)
    expect(a.breaks).toHaveLength(1)
    expect(a.cols[0]!.month).toBe('1 月')       // 那週的週一是 2025-12-29
    const pts = [...a.pos.values()]
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) expect(Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y)).toBeGreaterThanOrEqual(AXIS.r)
    for (const nd of g.nodes) {
      const c = a.cols.find((x) => x.week === nd.week)!, p = a.pos.get(nd.id)!
      expect(p.x).toBeGreaterThanOrEqual(c.x); expect(p.x).toBeLessThanOrEqual(c.x + c.w); expect(p.y).toBeGreaterThanOrEqual(AXIS.arc)
    }
  })
  it('窄螢幕欄寬有下限、整張比框寬；空資料不壞', () => {
    const g = buildGraph(Array.from({ length: 20 }, (_, i) => idea(i + 1, new Date(Date.UTC(2026, 0, 5 + i * 7)).toISOString().slice(0, 10))), null)
    const a = axisLayout(g, 360)
    expect(a.cols[0]!.w).toBe(AXIS.minCol)
    expect(a.width).toBeGreaterThan(360)
    expect(axisLayout(buildGraph([], null), 800)).toMatchObject({ cols: [], breaks: [] })
  })
  it('弧線不超出軸頂', () => {
    expect(arcPath({ x: 0, y: 20 }, { x: 900, y: 20 })).toBe('M0,20C0,6 900,6 900,20')
  })
})
