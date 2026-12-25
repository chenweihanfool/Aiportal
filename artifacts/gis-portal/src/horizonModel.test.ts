import { describe, expect, it } from 'vitest'
import { DIMENSIONS } from './dimensions'
import { evidenceId, type Goal, type GoalAiFeed } from './goalsModel'
import {
  buildHeights, buildNotes, buildTerrain, campsOf, change, dateAt, dayIndex, DAYS, depthOf, eclipseOf, headline, LABEL_H, MAX_CAMPS, nearestBox, notesNear, parseThingDims, placeLabels, riverLayout, rowLabels, readHomeStyle, readPower,
  sayDate, seaHits, seaWords, shortTitle, TODAY, waveOf, type Box, type Note,
} from './horizonModel'
import type { SearchHit, SearchResponse } from './omniSearchModel'

const T = '2026-12-22'
const evid = (date: string, text: string) => `ev:G-01:${evidenceId('G-01', { date, text })}`
const empty = { todayIso: T, goalAi: null, insights: [], trips: [], life: null, graph: null }
const goal = (o: Partial<Goal> = {}, angle = 0, band: Goal['alignment']['band'] = 'aligned'): Goal => ({
  id: 1, code: 'G-01', title: '目標', detail: '', status: 'active', dims: [], createdAt: '', updatedAt: '', checkpoints: [], links: [], titleHistory: [],
  alignment: { angle, band, parts: { dims: null, ideas: null, checkpoints: null, evidence: null }, note: '' }, ...o,
})

describe('日期軸', () => {
  it('今天是 89，跨年與格式錯誤', () => {
    expect(dayIndex(T, T)).toBe(TODAY)
    expect(dayIndex('2026-09-24T03:00:00Z', T)).toBe(0)
    expect(dayIndex('2025-12-22', T)).toBe(TODAY - 365)
    for (const x of [null, '', '亂寫', '2026-13-40']) expect(dayIndex(x, T)).toBeNull()
    for (const i of [0, 41, TODAY]) expect(dayIndex(dateAt(i, T), T)).toBe(i)
    expect(sayDate('2025-03-04', T)).toBe('2025 年 3 月 4 日')
  })
})

describe('地形', () => {
  it('沒有紀錄就是 null，不補值；舊公式總分不混入；今天用即時值', () => {
    const t = buildTerrain([
      { date: '2026-12-20', displayedScore: 70, components: { calm: 60, mind: null } },
      { date: '2026-12-19', displayedScore: 99, formula: 'legacy', components: { calm: 50 } },
      { date: '2026-01-01', displayedScore: 10, components: { calm: 10 } },
    ], T, { displayed: 78, dims: { calm: 68 } })
    const calm = DIMENSIONS.findIndex((d) => d.key === 'calm')
    expect(t.V[calm].slice(-4)).toEqual([50, 60, null, 68])
    expect(t.total.slice(-4)).toEqual([null, 70, null, 78])
    expect(t.recorded).toBe(3)
    expect(t.V.every((a) => a.length === DAYS)).toBe(true)
  })
  it('高度不出 NaN：全空是平的、同分也可以；高分比低分高', () => {
    const none = buildTerrain([], T, null)
    expect(buildHeights(none.V).flat().every((h) => h === 0)).toBe(true)
    const V = DIMENSIONS.map((_, k) => Array<number | null>(DAYS).fill(k === 0 ? 90 : k === 1 ? 30 : k === 2 ? null : 60))
    const H = buildHeights(V)
    expect(H.flat().every((h) => Number.isFinite(h) && h >= 0 && h <= 3.0001)).toBe(true)
    expect(H[0][40]).toBeGreaterThan(H[3][40]); expect(H[3][40]).toBeGreaterThan(H[1][40]); expect(H[2][40]).toBe(0)
  })
  it('標題只講有紀錄的差值', () => {
    const V = DIMENSIONS.map(() => Array<number | null>(DAYS).fill(60))
    expect(headline(V, TODAY)[0]).toBe('六座山都很穩，')
    V[3][TODAY] = 70; V[2][TODAY] = 50
    expect(headline(V, TODAY)).toEqual(['心智在長高，', '從容往下掉。'])
    expect(headline(V, 5)[0]).toBe('這時候的紀錄還不夠，')
    expect(change([1, null, 3], 2, 1)).toBeNull()
  })
  it('浪：越不從容越大，沒紀錄給中間值', () => {
    expect(waveOf(90)).toBeLessThan(waveOf(60)); expect(waveOf(null)).toBe(1)
    expect(seaWords(null)).toContain('沒有紀錄')
  })
})

describe('事情', () => {
  const life = (date: string, o: object) => ({ [date]: { date, socialPeople: 0, socialNames: [], newPlaces: [], trip: null, workouts: [], works: [], insights: [], coreNames: [], reconnected: [], ...o } })
  it('只有知識庫寫明面向的才掛上山；心得與事件只在海面；系統事件與未來不收', () => {
    const notes = buildNotes({
      ...empty,
      goalAi: { generatedAt: '', goals: [{ code: 'G-01', proposals: [], evidence: [{ date: '2026-12-20', stance: 'aligned', dim: 'calm', text: '例會改隔週', source: 'diary' }, { date: '2026-12-19', stance: 'drift', dim: null, text: '沒標面向', source: 'diary' }] }] },
      insights: [{ id: 'I1', date: '2026-12-18', time: null, text: '慢下來才看得到路。後面省略', provenance: 'quote', cluster: 'c', thread: 't', relation: 'new', parent: null, links: { people: [], ideas: [], topics: [{ id: 'a/b', name: '節奏' }] } }],
      trips: [{ id: 'T1', name: '看海', start: '2026-12-01', end: '2026-12-02', status: 'done', area: null, summary: null, cover: null, placeIds: [], days: [] }, { id: 'T2', name: '計畫中', start: '2026-12-10', end: '2026-12-11', status: 'planned', area: null, summary: null, cover: null, placeIds: [], days: [] }],
      life: life('2026-12-15', { workouts: ['慢跑'] }) as never,
      graph: { available: true, computedAt: null, graph: { events: [{ id: 'E1', date: '2026-12-14', title: '同步失敗', status: null, tags: [], case: null, domain: 'system' }, { id: 'E2', date: '2026-12-13', title: '走山', status: null, tags: [], case: null }, { id: 'E3', date: '', title: '無日期', status: null, tags: [], case: null }] } } as never,
    })
    const dim = (id: string) => notes.find((n) => n.id === id)?.dim
    expect(dim(evid('2026-12-20', '例會改隔週'))).toBe(2); expect(dim(evid('2026-12-19', '沒標面向'))).toBeNull(); expect(dim('in:I1')).toBeNull(); expect(dim('tr:T1')).toBe(5); expect(dim('wk:2026-12-15')).toBe(1); expect(dim('ge:E2')).toBeNull()
    expect(notes.map((n) => n.id)).not.toEqual(expect.arrayContaining(['ge:E1']))
    expect(notes.some((n) => ['ge:E3', 'tr:T2'].includes(n.id))).toBe(false)
    expect(notes.find((n) => n.id === 'in:I1')).toMatchObject({ title: '慢下來才看得到路', kin: [{ label: '知識：節奏', href: '#knowledge/a%2Fb' }] })
    expect(campsOf(notes).every((n) => n.dim !== null)).toBe(true)
  })
  it('知識庫標了面向的心得與事件掛上山；認不得的面向、壞掉的列略過', () => {
    const things = parseThingDims({ things: [
      { kind: 'insight', id: 'I1', dims: ['calm', 'mind'], why: ' 說的是步調 ' }, { kind: 'event', id: 'E2', dims: ['fitness'] },
      { kind: 'event', id: 'E9', dims: ['money'] }, { kind: 'person', id: 'P', dims: ['calm'] }, null, { kind: 'event', id: 3, dims: ['calm'] },
    ] })
    expect([...things]).toEqual([['insight:I1', { dims: [2, 3], why: '說的是步調' }], ['event:E2', { dims: [1], why: '' }]])
    for (const bad of [null, undefined, {}, { things: 'x' }]) expect(parseThingDims(bad).size).toBe(0)
    const notes = buildNotes({
      ...empty, things,
      insights: [{ id: 'I1', date: '2026-12-18', time: null, text: '慢下來', provenance: 'quote', cluster: 'c', thread: 't', relation: 'new', parent: null, links: { people: [], ideas: [], topics: [] } }],
      graph: { available: true, computedAt: null, graph: { events: [{ id: 'E2', date: '2026-12-13', title: '走山', status: null, tags: [], case: null }, { id: 'E4', date: '2026-12-12', title: '沒標', status: null, tags: [], case: null }] } } as never,
    })
    expect(notes.map((n) => [n.id, n.dim])).toEqual([['in:I1', 2], ['ge:E2', 1], ['ge:E4', null]])
  })
  const note = (id: string, i: number, dim: number | null = 0, title = id): Note => ({ id, i, dim, title, meta: '', body: '', href: null, kin: [] })
  it('光點有上限、同一天一個；附近的事最多 3 則照時間排', () => {
    const many = Array.from({ length: 20 }, (_, i) => note(`ev:${i}`, 60 + i))
    expect(campsOf([...many, note('ev:x', 79)])).toHaveLength(MAX_CAMPS)
    expect(notesNear([note('ge:a', 50), note('in:b', 50), note('ev:c', 52), note('ev:d', 49), note('ev:e', 90)], 50).map((n) => n.id)).toEqual(['ev:d', 'in:b', 'ge:a'])
    expect(notesNear([note('ev:a', 50, 0, '同名'), note('ge:b', 51, 0, '同名')], 50)).toHaveLength(1)
  })
  it('短標題', () => {
    expect(shortTitle('一二三四五六七八九十一二三四五六七八')).toHaveLength(16)
    expect(shortTitle('好。但是後面才是重點')).toBe('好。但是後面才是重點')
  })
})

describe('日蝕', () => {
  const ai: GoalAiFeed = { generatedAt: '', goals: [{ code: 'G-01', proposals: [], evidence: [{ date: '2026-12-20', stance: 'aligned', dim: 'calm', text: 'a', source: 'diary' }, { date: '2026-01-01', stance: 'aligned', dim: 'calm', text: '太早', source: 'diary' }, { date: '2026-12-10', stance: 'aligned', dim: null, text: '沒面向', source: 'diary' }] }] }
  it('越準露越多；正負偏角一樣；沒目標／看不出來', () => {
    expect(eclipseOf([goal({}, 0)], ai, T)).toMatchObject({ near: 1, code: 'G-01' })
    expect(eclipseOf([goal({}, -30, 'off')], ai, T).near).toBe(eclipseOf([goal({}, 30, 'off')], ai, T).near)
    expect(eclipseOf([goal({}, 0, 'unknown')], ai, T)).toMatchObject({ near: null, word: '還看不出來' })
    expect(eclipseOf([goal({ status: 'done' })], ai, T).code).toBeNull()
    expect(eclipseOf([goal()], ai, T).evidence).toEqual([{ id: `ev:G-01:${evidenceId('G-01', { date: '2026-12-20', text: 'a' })}`, i: 87, k: 2, stance: 'aligned', text: 'a', date: '2026-12-20' }])
    // 光束標籤點得到同一則筆記
    expect(buildNotes({ ...empty, goalAi: ai }).map((n) => n.id)).toContain(eclipseOf([goal()], ai, T).evidence[0].id)
    expect(eclipseOf([goal(), goal({ code: 'G-02', title: '另一個' })], ai, T, 'G-02')).toMatchObject({ code: 'G-02', evidence: [] })
  })
})

describe('搜尋', () => {
  const h = (kind: SearchHit['kind'], id: string, date: string | null = null): SearchHit => ({ kind, id, title: id, snippet: '', date })
  const resp = (groups: SearchHit[][], best: SearchHit | null): SearchResponse => ({ q: 'x', total: 99, tookMs: 1, best, facets: { months: [] }, groups: groups.map((items) => ({ kind: items[0].kind, count: items.length, items })) })
  it('最多 6 則、含最佳命中、各類都有、不重複、新的在前', () => {
    const cases = Array.from({ length: 9 }, (_, i) => h('case', `c${i}`, `2026-01-0${i + 1}`))
    const out = seaHits(resp([cases, [h('insight', 'i1', '2026-12-01')]], cases[8]))
    expect(out).toHaveLength(6); expect(out[0].id).toBe('i1'); expect(out.filter((x) => x.id === 'c8')).toHaveLength(1)
    expect(seaHits(resp([], null))).toEqual([])
  })
  it('越舊越深', () => {
    expect(depthOf(T, T)).toBe(0); expect(depthOf('2026-12-01', T)).toBeLessThan(depthOf('2025-01-01', T)); expect(depthOf(null, T)).toBe(0.4); expect(depthOf('2010-01-01', T)).toBe(0.82)
  })
})

describe('這台裝置的選擇', () => {
  it('預設立體、全開；存壞了照預設', () => {
    const s = (v: string | null) => ({ getItem: () => v, setItem: () => {} })
    expect(readHomeStyle(s(null))).toBe('horizon'); expect(readHomeStyle(s('classic'))).toBe('classic'); expect(readPower(s('???'))).toBe('full')
    expect(readHomeStyle({ getItem: () => { throw new Error('x') }, setItem: () => {} })).toBe('horizon')
  })
})

describe('placeLabels 面向標籤', () => {
  const hit = (a: readonly number[], b: readonly number[]) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]
  it('讓開文字也讓開彼此', () => {
    const text: Box[] = [[0, 300, 200, 360]], want = [0, 1, 2].map(() => ({ x: 100, y: 310, w: 80 }))
    const out = placeLabels(want, text, 84)
    const boxes: Box[] = [...text, ...out.flatMap((a) => (a ? [[a.x, a.y, a.x + 80, a.y + LABEL_H] as const] : []))]
    expect(boxes.length).toBeGreaterThan(2)
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(hit(a, b)).toBe(false)))
  })
  it('排成一列：沒紀錄的跳過、互不重疊', () => {
    expect(rowLabels([80, null, 60], 50, 500)).toEqual([{ x: 50, y: 500 }, null, { x: 138, y: 500 }])
  })
  it('離山頂太遠或頂到頂欄就不畫；沒有位置的維持 null', () => {
    expect(placeLabels([{ x: 0, y: 310, w: 80 }], [[0, 100, 200, 400]], 84)).toEqual([null])
    expect(placeLabels([{ x: 0, y: 90, w: 80 }], [[0, 85, 200, 100]], 84)).toEqual([null])
    expect(placeLabels([null, { x: 5, y: 200, w: 80 }], [], 84)).toEqual([null, { x: 5, y: 200 }])
  })
})

describe('時間之河在手機上', () => {
  it('連到的字在按鈕上面、不跑出螢幕、不互相疊；眼前那件在它們上面', () => {
    for (const [W, H, oarTop] of [[412, 682, 554], [360, 560, 432], [390, 844, 716], [820, 1180, 1050]] as const) for (const folk of [0, 1, 2, 3, 4]) {
      const l = riverLayout({ W, H, folk, oarTop }), hh = (fs: number) => (fs * 208) / 84 / 2, boxes = l.folk.map(([x, y, fs]) => [x * W - fs * 6, y * H - hh(fs), x * W + fs * 6, y * H + hh(fs)] as const)
      expect(boxes).toHaveLength(folk)
      for (const b of boxes) { expect(b[0]).toBeGreaterThan(0); expect(b[2]).toBeLessThan(W); expect(b[3]).toBeLessThanOrEqual(oarTop) }
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a[2] < b[0] || b[2] < a[0] || a[3] <= b[1] || b[3] <= a[1]).toBe(true)))
      expect(l.stoneY * H + hh(W < 600 ? 21 : 30)).toBeLessThanOrEqual(Math.min(oarTop, ...boxes.map((b) => b[1])) + 1)
    }
  })
  it('小字點旁邊一點也算；靠在一起時選最近的；離太遠不算', () => {
    const a: Box = [100, 100, 160, 120], b: Box = [100, 130, 160, 150]
    expect(nearestBox([a, b], 130, 92)).toBe(0); expect(nearestBox([a, b], 130, 122)).toBe(0); expect(nearestBox([a, b], 130, 129)).toBe(1); expect(nearestBox([a, b], 130, 60)).toBeNull(); expect(nearestBox([], 1, 1)).toBeNull()
  })
})
