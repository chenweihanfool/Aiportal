// 六個面向的「內容 → 場景」：每筆紀錄的內容都要看得到，算法跟後端一致，沒資料也不編造。
import { describe, expect, it } from 'vitest'
import { careOf as serverCare } from '../../../api-server/src/lib/relationScore'
import type { IdeaItem } from '../boardApi'
import type { Insight } from '../insightModel'
import type { DailyLife } from '../milestones'
import type { RelationData } from '../relationView'
import type { GanttData, GanttTask } from '../taskGanttModel'
import { bodyStory, moveIcon, muscleOf } from './body'
import { calmStory } from './calm'
import { financeStory } from './finance'
import { iconFor } from './icons'
import { ideasStory } from './ideas'
import { mindStory } from './mind'
import { mapStory } from './atlasmap'
import { playStory } from './play'
import { inTaiwan, toScene, twAt } from './taiwan'
import { careOf, meetOf, parseRelationDays, relationStory } from './relation'
import { dayIx, isoAt, LAST, type Ctx, type Story } from './types'

const T = '2026-12-22', at = (n: number) => isoAt(LAST - n, T)
const C = (o: Partial<Ctx> = {}): Ctx => ({ day: LAST, narrow: false, chip: null, sel: null, at: 0, pull: null, ...o })
const plain = (s: string) => s.replace(/\u2060/g, '')
/** 不管拖到哪天、選哪個、哪種螢幕，位置都要是正常的數字 */
const sound = (s: Story) => {
  for (const day of [0, 30, 60, LAST]) for (const narrow of [false, true]) for (const sel of [null, ...s.things.map((_, i) => i)]) for (let i = 0; i < s.things.length; i++) {
    const c = C({ day, narrow, sel }), p = s.put(i, c)
    if (!p) continue
    for (const v of [p.x, p.y, p.z, p.s, p.lit, p.n, p.first, p.top ?? 0, p.zoom ?? 1]) expect(Number.isFinite(v)).toBe(true)
    expect(p.n).toBeGreaterThanOrEqual(0)
    if (s.things[i]!.cells.length > 0) expect(p.first + p.n).toBeLessThanOrEqual(s.things[i]!.cells.length)
    if (sel === i) { const k = s.card(i, 0, day); expect(k.title).toBeTruthy(); expect(JSON.stringify(k)).not.toMatch(/undefined|NaN|null/) }
    expect(`${p.sub}${JSON.stringify(s.say(c))}${s.note(day)}`).not.toMatch(/undefined|NaN/)
  }
}

describe('剪影', () => {
  it('認得出來的畫圖，認不出來只留字、不硬套', () => {
    expect(iconFor('一起吃熱炒聊到半夜')).toEqual({ icon: 'pot', text: '吃熱炒' })
    expect(iconFor('陪他去醫院拿藥').icon).toBe('care')
    expect(iconFor('騎車去北海岸').icon).toBe('ride')
    expect(iconFor('交換了一本舊相簿')).toEqual({ icon: null, text: '交換了一本舊相簿' })
    expect(iconFor('整理年度報告', true).icon).toBe('doc')
    expect(iconFor('')).toEqual({ icon: null, text: '' })
    for (const s of ['一起吃了一頓非常豐盛的跨年大餐', '看電影', '打電話給媽媽問候']) expect([...iconFor(s).text].length).toBeLessThanOrEqual(5)
  })
})

describe('關係', () => {
  const core = (name: string, o = {}) => ({ name, score: 5, lastDate: at(3), daysSince: 3, gapDays: 10, care: 1, state: 'ok' as const, pinned: false, daily: false, outDays: 0, ...o })
  const R = (c: RelationData['core']): RelationData => ({ score: 70, careScore: 50, goodTimeScore: 60, breadthScore: 40, core: c, joined: [], left: [], reconnected: [], others: [], retired: false })
  const day = (n: number, name: string, what?: string, o = {}) => ({ date: at(n), name, type: 'face_to_face' as const, quality: 'together', ...(what ? { what } : {}), ...o })
  it('照顧率跟後端同一條公式', () => { for (const g of [7, 14, 30]) for (const d of [0, 5, 10, 21, 40, 90]) expect(careOf(d, g)).toBe(Math.round(serverCare(d, g) * 100) / 100) })
  it('做了什麼看得到；同場的人找得到；親密只寫好時光', () => {
    const s = relationStory(T, R([core('老婆', { daily: true, state: 'daily' }), core('爸爸'), core('媽媽')]), [day(3, '爸爸', '一起吃晚餐', { with: ['媽媽'] }), day(3, '媽媽', '一起吃晚餐', { with: ['爸爸'] }), day(2, '老婆', '不該出現的字', { quality: 'intimate' })], [])
    const dad = s.things.findIndex((x) => x.name === '爸爸'), wife = s.things.findIndex((x) => x.name === '老婆')
    expect(s.card(dad, 0, LAST).now).toBe('一起吃晚餐')
    expect(s.mates!(dad, 0, LAST)).toEqual([[s.things.findIndex((x) => x.name === '媽媽'), 0]])
    expect(s.card(wife, 0, LAST).now).toBe('好時光')
    expect(JSON.stringify(s.things) + JSON.stringify(s.card(wife, 0, LAST))).not.toContain('不該出現')
    expect(s.canPull!(wife, LAST)).toBe(false)
    sound(s)
  })
  it('拉回岸邊的試算是照顧率，圈外的人不算進去', () => {
    const s = relationStory(T, R([core('甲'), core('乙', { gapDays: 10, lastDate: at(40), daysSince: 40 })]), [day(3, '甲', '吃飯'), day(40, '乙', '看他新家')], [{ name: '丙', lastDate: at(80), daysQuiet: 80, events: 2, lastEvent: '一起吃拉麵', usualGapDays: 20 }])
    const i = (n: string) => s.things.findIndex((x) => x.name === n)
    expect(plain(s.say(C({ pull: i('乙') })).h)).toBe('跟乙見一面，照顧率 50 變 100')
    expect(plain(s.say(C({ pull: i('丙') })).h)).toBe('跟丙見一面')
    expect(s.card(i('丙'), 0, LAST).now).toBe('一起吃拉麵')
    expect(s.put(i('乙'), C())!.z).toBeLessThan(s.put(i('甲'), C())!.z)
  })
  it('核心圈以外碰過面的人也看得到；太多合成一盞；提醒設定擋掉的不出現；舊登記的日期也算', () => {
    const l = Array.from({ length: 9 }, (_, k) => day(k + 1, `路人${k}`, `喝茶${k}`))
    const s = relationStory(T, R([core('甲', { lastDate: at(1), daysSince: 1 })]), [day(50, '甲', '看展'), ...l, day(5, '不想看到', '吃飯')], [], new Set(['不想看到']))
    expect(s.things.map((x) => x.name)).toEqual(['甲', '路人0', '路人1', '路人2', '路人3', '路人4', '其他 4 人'])
    const all = JSON.stringify(s.things.map((_, i) => s.card(i, 0, LAST)))
    for (let k = 0; k < 9; k++) expect(all).toContain(`喝茶${k}`)
    expect(all).not.toContain('不想看到'); expect(s.put(0, C())!.sub).toBe('1 天前')
    expect(relationStory(T, R([core('甲')]), l, [], null).things.map((x) => x.name)).toEqual(['甲'])
    sound(s)
  })
  it('舊推送端沒有「做了什麼」也能看', () => {
    expect(meetOf(day(1, '甲'), T).cell).toMatchObject({ icon: 'meet', text: '見面' })
    expect(meetOf(day(1, '甲', undefined, { type: 'call' }), T).cell.icon).toBe('phone')
    expect(parseRelationDays(null)).toEqual([]); expect(parseRelationDays({ relationDays: [{ x: 1 }, day(1, '甲')] })).toHaveLength(1)
    expect(relationStory(T, null, [], []).things).toEqual([])
  })
})

describe('身體', () => {
  const life = (l: Array<[number, string[]]>): DailyLife => Object.fromEntries(l.map(([n, w]) => [at(n), { date: at(n), socialPeople: 0, socialNames: [], newPlaces: [], trip: null, workouts: w, works: [], insights: [], coreNames: [], reconnected: [] }]))
  it('動作歸到對的肌群', () => {
    for (const [n, m] of [['槓鈴臥推', '胸'], ['窄握臥推', '三頭肌'], ['臀推', '臀'], ['保加利亞分腿蹲', '腿'], ['腿彎舉', '腿'], ['啞鈴彎舉', '二頭肌'], ['引體向上', '背'], ['划船機', '有氧'], ['俯身划船', '背'], ['側平舉', '肩'], ['平板支撐', '核心'], ['伏地挺身', '胸'], ['冥想', null]] as const) expect([n, muscleOf(n)]).toEqual([n, m])
    expect(moveIcon('冥想')).toBeNull()
  })
  it('剛練過的亮、久沒練的冷；對不到肌群的不畫、那天仍寫得出來', () => {
    const s = bodyStory(T, life([[0, ['深蹲']], [3, ['深蹲', '腿推']], [30, ['槓鈴臥推']], [2, ['冥想']]]), [{ label: '腿', value: 60 }])
    expect(s.put(0, C())!.lit).toBeGreaterThan(s.put(3, C())!.lit); expect(s.put(3, C())!.late).toBe(true)
    expect(s.things).toHaveLength(9); expect(s.note(LAST - 2)).toContain('冥想')
    expect(s.card(0, 0, LAST).rows.map((r) => r.ix)).toEqual([LAST, LAST - 3])
    expect(s.card(0, 1, LAST)).toMatchObject({ now: '深蹲、腿推', title: '腿' })
    expect(s.note(LAST - 3)).toContain('深蹲')
    sound(s)
  })
  it('沒有紀錄不編造', () => { const s = bodyStory(T, null, []); expect(s.things).toHaveLength(9); expect(s.say(C()).h).toBe('石頭還是冷的'); sound(s) })
})

describe('從容', () => {
  const t = (id: number, title: string, due: number | null, o: Partial<GanttTask> = {}): GanttTask => ({ id, title, projectId: 1, start: null, end: null, due: due === null ? null : at(-due), done: false, doneAt: null, priority: 0, percentDone: 0, ...o })
  const g = (tasks: GanttTask[]): GanttData => ({ computedAt: '', baseUrl: 'https://x.test', doneDays: 30, projects: [{ id: 1, title: '家裡', color: null }], tasks, undatedOpen: 0, truncated: 0 })
  it('逾期的在最近、沒期限的在霧裡；做完一件就少一件，海也平一點', () => {
    const s = calmStory(T, g([t(1, '繳牌照稅', -3), t(2, '年度報告', 20), t(3, '看牙醫', null), t(4, '寄包裹', -1)])), i = (id: string) => s.things.findIndex((x) => x.id === id)
    expect(s.put(i('1'), C())!.z).toBeGreaterThan(s.put(i('2'), C())!.z)
    expect(s.put(i('3'), C())!.fog).toBeGreaterThan(0)
    expect(plain(s.say(C({ pull: i('1') })).h)).toBe('逾期 2 件變 1 件'); expect(s.say(C({ pull: i('1') })).p).toMatch(/^做完「繳牌照稅」之後，/)
    expect(s.rough!(C({ pull: i('1') }))).toBeLessThan(s.rough!(C()))
    expect(s.card(i('1'), 0, LAST)).toMatchObject({ title: '繳牌照稅', now: '晚了 3 天', link: { href: 'https://x.test/tasks/1' } })
    sound(s)
  })
  it('往回拖：那天還沒做完的還在海上，做完一週後離開', () => {
    const s = calmStory(T, g([t(1, '交清單', -5, { done: true, doneAt: at(10) })]))
    expect(s.put(0, C({ day: LAST - 11 }))!.sub).toBe('還有 6 天'); expect(s.put(0, C({ day: LAST - 9 }))!.sub).toBe('做完了'); expect(s.put(0, C())).toBeNull()
    expect(calmStory(T, null).things).toEqual([])
  })
})

describe('心智', () => {
  const ins = (n: number, text: string, o: Partial<Insight> = {}): Insight => ({ id: `INS-${n}`, date: at(n), time: null, text, provenance: 'quote', cluster: 'c1', thread: '節奏', relation: 'new', parent: null, links: { people: [], ideas: [], topics: [] }, ...o })
  const idea = (id: string, n: number, o: Partial<IdeaItem> = {}): IdeaItem => ({ id, title: `想法${id}`, category: null, dimension: null, source: null, why: null, value: null, effort: null, status: 'new', bornAt: at(n), lastMentioned: at(n), mentions: 1, backfill: false, days: [], history: [], score: null, scoreWhy: [], weakBoost: false, ...o })
  it('一則心得一顆星，同脈絡連線；往回拖就少掉還沒想到的', () => {
    const s = mindStory(T, { total: 3, thisMonth: 2, clusters: [{ id: 'c1', name: '時間', count: 3 }], insights: [ins(1, '甲'), ins(20, '乙', { relation: 'refine' }), ins(50, '丙')] }, [idea('a', 2), idea('b', 30, { status: 'done', history: [{ status: 'done', at: at(5) }] }), idea('c', 3, { backfill: true })])
    expect(s.sky!(C()).stars).toHaveLength(5); expect(s.sky!(C()).lines).toHaveLength(2)
    expect(s.sky!(C({ day: LAST - 25 })).stars).toHaveLength(2)
    expect(s.card(0, 1, LAST)).toMatchObject({ now: '乙', link: { hash: '#thing/insight/INS-20' } })
    expect(s.inChip(0, 'refine', LAST)).toBe(1)
    expect(s.card(1, 0, LAST).state).toBe('2 個想法，做完 1 個。')
    expect(s.card(1, 1, LAST).link).toEqual({ label: '看它的來龍去脈', hash: '#thing/idea/b' })
  })
  it('每顆星、每句話都指到它說的那一則；拖時間、篩選後也是', () => {
    const list = [ins(1, '甲'), ins(20, '乙', { relation: 'refine' }), ins(50, '丙')]
    const s = mindStory(T, { total: 3, thisMonth: 2, clusters: [{ id: 'c1', name: '時間', count: 3 }], insights: list }, [idea('a', 2), idea('b', 30)])
    const now = (to: readonly [number, number] | null | undefined, day = LAST) => s.card(to![0], to![1], day).now
    expect(s.sky!(C()).stars.map((x) => now(x.of))).toEqual(['甲', '乙', '丙', '想法a', '想法b'])
    const old = LAST - 25; expect(s.sky!(C({ day: old })).stars.map((x) => now(x.of, old))).toEqual(['丙', '想法b'])
    expect(s.sky!(C({ chip: 'refine' })).stars.flatMap((x) => (x.of ? [now(x.of)] : []))).toEqual(['乙'])
    const said = s.say(C()); expect(said.links!.map((x) => now(x.to))).toEqual(['甲', '想法a']); expect(said.links!.map((x) => x.text).join('')).toBe(said.p); expect(said.hTo).toEqual([0, 0])
    expect(now(s.noteTo!(LAST - 20), LAST - 20)).toBe('乙'); expect(s.noteTo!(LAST - 3)).toBeNull()
    sound(s)
  })
  it('沒有心得也沒有想法', () => { expect(mindStory(T, null, []).things).toEqual([]) })
})

describe('玩樂', () => {
  const play = { score: 70, pool: 5, anticipation: 0, hasUpcomingTrip: false, upcomingWishes: [], events: [{ date: at(2), kind: 'work' as const, title: '星海旅人', workKind: 'game' as const, stars: 5, points: 4, halfLife: 10, remain: 3.5 }, { date: at(40), kind: 'work' as const, title: '舊電影', workKind: 'movie' as const, stars: 4, points: 2, halfLife: 5, remain: 0 }] }
  const trip = { id: 'T', name: '南投兩日', start: at(13), end: at(12), status: 'done' as const, area: '南投', summary: null, cover: null, placeIds: [], days: [{ date: at(13), title: '清境看羊', placeIds: [], entries: [] }, { date: at(12), title: null, placeIds: [], entries: [{ time: '08:00', text: '早上去爬山', photos: [], photosPending: 0 }] }] }
  it('餘味越多越亮；旅行一站一格、第一格是封面；想玩的在霧裡、有倒數', () => {
    const s = playStory(T, play, [trip], [], [{ id: null, title: '新作', kind: 'game', releaseDate: at(-14), since: null }]), i = (n: string) => s.things.findIndex((x) => x.name === n)
    expect(s.put(i('星海旅人'), C())!.lit).toBeGreaterThan(s.put(i('舊電影'), C())!.lit)
    expect(s.things[i('南投兩日')]!.cells.map((c) => c.icon)).toEqual([null, null, 'hill'])
    expect(s.card(i('南投兩日'), 2, LAST).now).toBe('早上去爬山')
    expect(s.put(i('新作'), C())).toMatchObject({ sub: '還有 14 天' }); expect(s.canPull!(i('新作'), LAST)).toBe(true)
    expect(s.put(i('星海旅人'), C({ day: LAST - 5 }))).toBeNull()
    // 島不會漂：拖到哪一天、試算哪一座，位置都不變；日子近了只是霧變薄
    const spot = (n: string, o: Partial<Ctx>) => { const p = s.put(i(n), C(o))!; return [p.x, p.y, p.z, p.s] }
    expect(spot('南投兩日', { day: LAST - 12 })).toEqual(spot('南投兩日', {})); expect(spot('新作', { day: 5 })).toEqual(spot('新作', { pull: i('新作') }))
    expect(s.put(i('新作'), C({ day: 5 }))!.fog).toBeGreaterThan(s.put(i('新作'), C())!.fog!)
    sound(s)
  })
  it('全空', () => { expect(playStory(T, null, [], [], []).things).toEqual([]) })
})

describe('財務自由', () => {
  const V = Array.from({ length: 90 }, (_, i) => (i < 5 ? null : 60 + (i % 30)))
  it('潮水漲，石頭就沉；最高、最低各有一根水位樁', () => {
    const s = financeStory(T, { totalAssetsTWD: 12345678, twrr: 0.18, mwrr: -0.02, pacingIndex: 0.92 }, V), i = (id: string) => s.things.findIndex((x) => x.id === id)
    const hiDay = V.indexOf(89), loDay = V.indexOf(60)
    expect(s.put(i('assets'), C({ day: hiDay }))!.y).toBeLessThan(s.put(i('assets'), C({ day: loDay }))!.y)
    expect(s.say(C({ day: hiDay })).h).toBe('潮水漲到九十天最高')
    expect(s.card(i('mwrr'), 0, LAST).now).toContain('2'); expect(s.beam!(LAST)).toBeCloseTo(0.92)
    sound(s)
  })
  it('缺的數字不畫、不補', () => { const s = financeStory(T, undefined, V); expect(s.things.map((x) => x.id)).toEqual(['hi', 'lo', 'weeks']); expect(s.beam).toBeUndefined(); expect(financeStory(T, undefined, V.map(() => null)).things).toEqual([]) })
})
it('日期換算', () => { expect(dayIx(T, T)).toBe(LAST); expect(dayIx(at(-3), T)).toBe(LAST + 3) })

describe('海上的台灣', () => {
  const food = (id: string, name: string, area: string | null, ll: [number, number] | null, status: string, o = {}) => ({ id, name, area, lng: ll?.[0] ?? null, lat: ll?.[1] ?? null, status, kind: 'food', why: null, mustTry: [], rating: null, source: null, addedAt: at(20), visitedAt: status === 'want' ? null : at(5), mapUrl: null, photos: [], days: [], ...o }) as never
  it('陸地在海面上、海在海面下、山比平地高', () => {
    expect(twAt(120.68, 24.16)).toBeGreaterThan(0); expect(twAt(119.6, 24.6)).toBeLessThan(0); expect(twAt(121.3, 24.2)).toBeGreaterThan(twAt(120.4, 23.6) + 0.2)
    expect(toScene(121.5, 25)[1]).toBeLessThan(toScene(121.5, 22)[1]); expect(inTaiwan(139.7, 35.6)).toBe(false)
  })
  it('地點歸到縣市；沒有坐標、在國外、不去的都不出錯', () => {
    const s = mapStory(T, [food('1', '甲店', '臺北 大安', [121.54, 25.03], 'visited'), food('2', '乙店', null, [120.2, 22.99], 'want'), food('3', '丙店', '東京', [139.7, 35.6], 'favorite'), food('4', '丁店', null, null, 'visited'), food('5', '不去', '台北', null, 'skip')], [])
    expect(s.things.map((t) => t.name).sort()).toEqual(['台北', '台南', '島外'].sort()); expect(s.things.flatMap((t) => t.cells.map((c) => c.text))).not.toContain('不去')
    const i = s.things.findIndex((t) => t.name === '台北')
    expect(s.find!('甲店')).toEqual([i, 0]); expect(s.card(i, 0, LAST).link!.href).toContain('25.03,121.54'); expect(s.put(i, C({ day: 10 }))).toBeNull()
    sound(s)
  })
  it('外部連結只收 https', () => { const s = mapStory(T, [food('1', '甲店', '台北', null, 'visited', { mapUrl: 'javascript:alert(1)' })], []); expect(s.card(0, 0, LAST).link).toBeUndefined() })
})

describe('想法庫：放天燈', () => {
  const it0 = (id: string, title: string, born: number, last: number, status: IdeaItem['status'], o: Partial<IdeaItem> = {}): IdeaItem => ({ id, title, category: '生活', dimension: null, source: null, why: '因為', value: 3, effort: 2, status, bornAt: isoAt(born, T), lastMentioned: isoAt(last, T), mentions: 2, backfill: false, days: [isoAt(born, T), isoAt(last, T)], history: status === 'done' ? [{ status: 'done', at: isoAt(last, T) }] : [], score: 1, scoreWhy: [], weakBoost: false, ...o })
  const L = [it0('IDEA-0001', '近的', 40, LAST - 1, 'new'), it0('IDEA-0002', '遠的', 20, 30, 'new'), it0('IDEA-0003', '在做的', 10, 60, 'doing'), it0('IDEA-0004', '做完的', 5, 70, 'done'), it0('IDEA-0005', '收起的', 5, 50, 'shelved')]
  const s = ideasStory(T, L, { threads: [], places: new Map(), links: [{ id: 'R-1', a: 'IDEA-0001', b: 'IDEA-0002', kind: 'grow', text: '延伸', src: 'ai', status: 'proposed' }] }, [], new Map(), new Map())
  const i = (n: string) => s.things.findIndex((x) => x.name === n)
  const far = (n: string, o: Partial<Ctx> = {}) => { const p = s.put(i(n), C(o))!; return Math.hypot(p.x, p.y - 1.7, p.z - 10) }
  it('每一天、每一盞位置都正常', () => sound(s))
  it('越久沒提飄得越遠越暗，再提起就回來；還沒想到的那天不在天上', () => {
    expect(far('遠的')).toBeGreaterThan(far('近的') + 5); expect(s.put(i('遠的'), C())!.lit).toBeLessThan(s.put(i('近的'), C())!.lit)
    expect(far('近的', { day: 80 })).toBeGreaterThan(far('近的')); expect(far('在做的')).toBeLessThan(12)
    expect(s.put(i('近的'), C({ day: 39 }))).toBeNull()
  })
  it('做完的變暖星、收起的變冷星，做完那天才亮', () => {
    const star = s.things.findIndex((x) => x.id === 'done'), lamp = s.things.findIndex((x) => x.id === 'IDEA-0004')
    expect(s.put(star, C({ day: 69 }))).toBeNull(); expect(s.put(lamp, C({ day: 69 }))).not.toBeNull(); expect(s.put(star, C({ day: 70 }))!.n).toBe(1); expect(s.put(lamp, C({ day: 70 }))).toBeNull(); expect(s.note(70)).toContain('變成星星')
    expect(s.sky!(C()).stars.some((x) => x.cool === 1)).toBe(true); expect(s.count!(LAST)).toBe(3); expect(s.count!(45)).toBe(5)
  })
  it('燈紙轉到連到的想法，那一盞就靠過來；指名的找得到', () => {
    expect(s.mates!(i('近的'), 2, LAST)).toEqual([[i('遠的'), 0]]); expect(s.card(i('近的'), 2, LAST).now).toContain('遠的')
    expect(far('遠的', { sel: i('近的'), at: 2 })).toBeLessThan(far('遠的')); expect(s.sky!(C()).lines.length).toBe(1)
    expect(s.find!('IDEA-0004')).toEqual([s.things.findIndex((x) => x.id === 'done'), 0]); expect(s.find!('IDEA-9999')).toBeNull()
  })
  it('很多想法也不超過引擎上限，指名的一定有一盞燈', () => {
    const many = Array.from({ length: 80 }, (_, n) => it0(`IDEA-1${String(n).padStart(3, '0')}`, `第${n}個`, n, n, 'new')), b = ideasStory(T, many, null, [], new Map(), new Map(), 'IDEA-1003')
    expect(b.things.length).toBeLessThanOrEqual(22); expect(b.find!('IDEA-1003')).toEqual([0, 0]); expect(ideasStory(T, [], null, [], new Map(), new Map()).things).toEqual([])
  })
})
