// 舊頁改成的場景（6.4.0）：內容都要看得到、位置正常、沒有資料不編造。
import { describe, expect, it } from 'vitest'
import { parseCollisions } from '../collide'
import { buildIndex } from '../graphInsights'
import { parseTopics } from '../knowledgeViewModel'
import { parseLifeViews } from '../lifeViewModel'
import { parsePrinciples } from '../principleModel'
import type { RepoItem } from '../repoApi'
import { parseReportCatalog } from '../statusAsideModel'
import { parseThought } from '../thoughtModel'
import { daysThing } from '../useDays'
import type { ArchStats } from '../archStats'
import { NODES } from '../architectureData'
import type { FoodPlace } from '../foodMap'
import type { HermesPipelineData } from '../portalApi'
import type { Trip } from '../tripsApi'
import { aroundKey, aroundStory, guessOrigin } from './around'
import { reportsStory } from './bottles'
import { docNames } from './papers'
import { routeStory } from './route'
import { yearStory } from './year'
import { topicStory } from './chart'
import { crewStory } from './crew'
import { deskStory } from './fleet'
import { rulesStory, viewsStory } from './guides'
import { handbookStory, reposStory } from './isles'
import { maybeStory } from './maybe'
import { thoughtStory } from './thought'
import { isoAt, LAST, type Ctx, type Story } from './types'

const T = '2026-12-22', at = (n: number) => isoAt(LAST - n, T)
const C = (o: Partial<Ctx> = {}): Ctx => ({ day: LAST, narrow: false, chip: null, sel: null, at: 0, pull: null, ...o })
const sound = (s: Story) => {
  for (const day of s.axis ? [0, s.axis.n >> 1, s.axis.home, s.axis.n - 1] : [0, 45, LAST]) for (const narrow of [false, true]) for (const sel of [null, ...s.things.map((_, i) => i)]) {
    const c = C({ day, narrow, sel }), sky = s.sky?.(c), said = JSON.stringify(s.say(c)) + s.note(day)
    expect((sky?.stars ?? []).filter((q) => ![q.x, q.y, q.z, q.size, q.lit].every(Number.isFinite))).toEqual([])
    expect((sky?.lines ?? []).filter(([a, b]) => !sky!.stars[a] || !sky!.stars[b])).toEqual([])
    if (s.things.some((_, i) => s.put(i, c))) expect(said).not.toMatch(/undefined|NaN/)
    s.things.forEach((t, i) => {
      const p = s.put(i, c)
      if (!p) return
      expect([p.x, p.y, p.z, p.s, p.lit, p.n, p.first, p.top ?? 0, p.zoom ?? 1].every(Number.isFinite), t.name).toBe(true)
      expect(p.n).toBeGreaterThan(0); expect(p.first).toBeGreaterThanOrEqual(0); expect(p.first + p.n).toBeLessThanOrEqual(t.cells.length)
      for (let k = 0; k < p.n; k++) { const v = s.card(i, k, day); expect(v.title).toBeTruthy(); expect(JSON.stringify(v)).not.toMatch(/undefined|NaN/) }
      expect(p.sub).not.toMatch(/undefined|NaN/)
    })
  }
}
const texts = (s: Story, i: number) => { const p = s.put(i, C())!; return Array.from({ length: p.n }, (_, k) => { const v = s.card(i, k, LAST); return `${v.now}|${v.nowSub}|${v.say}` }).join('\n') }
const round = (n: number, text: string, ev: string[]) => ({ date: at(n), act: 'edit', text, why: '', ev, by: 'ai' })
const INS = [`INS-${at(50)}-aa`, `INS-${at(10)}-bb`]

describe('人生觀與判準', () => {
  const views = viewsStory(T, parseLifeViews({ generatedAt: T, faces: [
    { id: 'V1', name: '時間', claim: '新說法', rounds: [round(60, '舊說法', [INS[0]!]), round(5, '新說法', INS)], ev: INS, tension: { title: '拉扯', text: '兩難', ev: [] }, principles: [{ id: 'P', name: '早上', text: '早上先做' }] },
    { id: 'V2', name: '錢', claim: '夠用就好', rounds: [round(30, '夠用就好', [INS[1]!])], ev: [INS[1]!], tension: { title: '', text: '', ev: [] }, principles: [] }], thin: [{ name: '信仰', note: '太少', ev: [] }] }))
  it('心得越多越高；主張、拉扯、判準、舊說法都翻得到；共用心得牽線', () => {
    expect(views.put(0, C())!.y).toBeGreaterThan(views.put(1, C())!.y)
    for (const w of ['新說法', '兩難', '早上先做', '舊說法']) expect(texts(views, 0)).toContain(w)
    expect(views.sky!(C()).lines).toHaveLength(1)
    expect(views.put(0, C({ day: LAST - 40 }))!.y).toBeLessThan(views.put(0, C())!.y)
    expect(views.put(0, C({ day: LAST - 70 }))).toBeNull(); expect(views.find!('V2')).toEqual([1, 0])
    sound(views)
  })
  it('判準：用法與舊版都在', () => {
    const s = rulesStory(T, parsePrinciples({ generatedAt: T, items: [{ id: 'P1', name: '先保住早上', state: 'ok', text: '會議排下午', use: '先問能不能改', rounds: [round(40, '早上不看信', []), round(4, '會議排下午', [INS[1]!])], bridge: { text: '運動也是', ev: [] }, tension: { text: '', ev: [] } }], dormant: [{ id: 'P9', name: '老的', text: '沒在用' }] }))
    for (const w of ['會議排下午', '先問能不能改', '運動也是', '早上不看信']) expect(texts(s, 0)).toContain(w)
    expect(s.count!(LAST)).toBe(1); sound(s)
  })
})

describe('思想脈絡', () => {
  const idea = (id: string, o: string, b: string, n: number) => ({ id, t: `想法${id}`, w: '因為', o, b, born: at(n), e: 2 })
  const s = thoughtStory(T, parseThought({ sources: [{ k: 'A', name: '工作', d: '' }, { k: 'B', name: '家裡', d: '' }], ideas: [idea('1', 'A', 'land', 5), idea('2', 'A', 'land', 9), idea('3', 'B', 'drop', 4), idea('4', 'B', 'land', 8), idea('5', 'B', 'drop', 60)], moves: [{ k: '先問', d: '', q: [{ date: at(3), text: '誰要用' }] }], repos: [{ name: 'r', date: at(3), d: '說明', to: '同事' }], claims: [{ id: 'c00000001', text: '慢慢來', ev: '看出來的', link: 's1' }, { id: 'c00000002', text: '不要這句', ev: '', link: 's1' }] }), new Map([['c00000002', 'no' as const]]))
  it('落地越多越靠岸；四種看法都有內容；說過不對的不再出現', () => {
    expect(s.put(0, C())!.z).toBeGreaterThan(s.put(1, C())!.z)
    expect(s.views!.map((v) => v.key)).toEqual(['from', 'habit', 'left', 'claim'])
    expect(s.views![3]!.story.things).toHaveLength(1)
    for (const v of s.views!) sound(v.story)
  })
})

describe('可能的想法', () => {
  const card = (id: string, n: number, accepted = false) => ({ id, title: `卡${id}`, why: '為什麼', idea: '做法', step: '第一步', risk: '風險', since: at(n), accepted, source: 'IDEA-0001', insight: { id: INS[1], date: at(10), quote: '說過的', verbatim: true }, kb: { name: '知識', quote: '內容', gap: false, topic: null }, ideaId: null })
  const s = maybeStory(T, parseCollisions({ cards: [card('X-00000001', 3), card('X-00000002', 60), card('X-00000003', 20, true)] }) ?? [], new Map(), [])
  it('等著的、收下的、放很久的分得出來；六面內容都在', () => {
    expect(s.things).toHaveLength(3); expect(s.count!(LAST)).toBe(1)
    const put = (id: string) => s.put(s.find!(id)![0], C())!
    expect(put('X-00000003').lit).toBeGreaterThan(put('X-00000001').lit); expect(put('X-00000002').fog).toBeGreaterThan(0)
    for (const w of ['做法', '為什麼', '第一步', '風險', '說過的', '內容']) expect(texts(s, 0)).toContain(w)
    sound(s)
  })
})

const topic = (id: string, o: object = {}) => ({ id, name: `題${id}`, kind: 'method', why: '用途', firstSeen: at(30), lastSeen: at(3), updated: at(3), revision: 1, docs: 3, newDocs: 0, monthsSpan: 1, body: null, growth: [], sources: [{ id: 'd', title: '來源一', month: '2026-12' }], related: [], branch: null, path: [], monthCounts: [], ...o })
const topics = (l: object[]) => parseTopics({ available: true, payload: { computedAt: T, topics: l } })!

describe('知識', () => {
  it('群島：每題一盞燈，最近長大的比較亮；還沒出現的拖回去就不在', () => {
    const s = handbookStory(T, topics([topic('a'), topic('b', { firstSeen: at(80), lastSeen: at(70), updated: at(70) })]), null)
    const [a, b] = ['a', 'b'].map((id) => s.find!(id)![1]), stars = s.sky!(C()).stars
    expect(s.count!(LAST)).toBe(2); expect(stars[a!]!.lit).toBeGreaterThan(stars[b!]!.lit); expect(s.count!(LAST - 50)).toBe(1); sound(s)
  })
  it('航線圖：步驟、判斷點、坑、誤解、實例、不知道、出處一條都不少', () => {
    const body = ['## 一句話', '- 總結', '## 開工前準備', '- 帶電池', '## 步驟', ...Array.from({ length: 12 }, (_, i) => `- 動作${i + 1}號`), '## 判斷點', '- 如果：下雨 → 就：改天', '## 踩過的坑', ...Array.from({ length: 6 }, (_, i) => `- 坑${i + 1}：避${i + 1}`), '## 常見誤解', '- 以為：很快 → 其實：很慢', '## 實例', '- 老街', '## 還不知道什麼', '- 巷子裡'].join('\n')
    const s = topicStory(T, topics([topic('a', { body })]).topics[0]!), all = s.things.map((_, i) => texts(s, i)).join('\n')
    for (const w of ['總結', '帶電池', '動作1號', '動作12號', '下雨', '改天', '坑6', '避6', '很快', '很慢', '老街', '巷子裡', '來源一']) expect(all).toContain(w)
    expect(s.things.length).toBeLessThanOrEqual(22); sound(s)
  })
  it('沒寫成頁面、找不到', () => { expect(topicStory(T, null).empty).toContain('找不到'); expect(topicStory(T, topics([topic('a', { sources: [] })]).topics[0]!).things).toEqual([]) })
})

describe('案件、報告、倉庫、日子', () => {
  it('越久沒動越遠，結案的靠岸；人另一種看法', () => {
    const ev = [['e1', 2, '甲'], ['e2', 70, '乙'], ['e3', 40, '丙']] as const
    const g = buildIndex({ people: [{ name: '阿明', eventCount: 1 }], cases: ['甲', '乙', '丙'].map((name) => ({ name, eventCount: 1, status: null })), objects: [], events: ev.map(([id, n, c]) => ({ id, date: at(n), title: `事${id}`, status: null, tags: [], case: c, domain: 'work' })), edges: [{ person: '阿明', eventId: 'e1', role: '' }], caseEdges: ev.map(([eventId, , c]) => ({ eventId, case: c })), objectEdges: [], personRelations: [], hubNarratives: [], hubAssessments: [] } as unknown as Parameters<typeof buildIndex>[0])
    const s = deskStory(T, g, [], new Map([['丙', 'closed' as const]])), put = (n: string) => s.put(s.find!(`case:${n}`)![0], C())!
    expect(put('甲').z).toBeGreaterThan(put('乙').z); expect(put('丙').z).toBeGreaterThan(put('甲').z); expect(put('丙').sub).toContain('結案')
    expect(s.views!.map((v) => v.key)).toEqual(['case', 'person']); s.views!.forEach((v) => sound(v.story))
  })
  it('瓶中信：越新越近；總數照實', () => {
    const s = reportsStory(T, parseReportCatalog({ available: true, count: 40, latest: [{ path: 'a.html', title: '新', date: at(1) }, { path: 'b.html', title: '舊', date: at(80) }] }), '/')
    expect(s.count!(LAST)).toBe(40); expect(s.put(0, C())!.z).toBeGreaterThan(s.put(1, C())!.z); expect(s.card(0, 0, LAST).link!.href).toContain('a.html'); sound(s)
    expect(reportsStory(T, { available: false, reason: '還沒建立' }, '/').empty).toBe('還沒建立')
  })
  it('倉庫：那幾週提交多的比較亮', () => {
    const repo = (name: string): RepoItem => ({ name, fullName: name, description: null, url: 'https://x.test', homepage: null, private: false, fork: false, archived: false, language: null, topics: [], pushedAt: `${at(2)}T00:00:00Z`, stars: 0, openIssues: 0, defaultBranch: null })
    const s = reposStory(T, { repos: [repo('hot'), repo('cold')], feed: null, overrides: [], ai: [], weeks: { hot: Array(12).fill(9), cold: Array(12).fill(0) } }), stars = s.sky!(C()).stars, lit = (n: string) => stars[s.find!(n)![1]]!.lit
    expect(lit('hot')).toBeGreaterThan(lit('cold')); sound(s); expect(reposStory(T, null).things).toEqual([])
  })
  it('時間之河：每期一件，讀得到那一期', () => {
    const it0 = { level: 'week' as const, periodKey: '2026-W50', startDate: at(9), endDate: at(3), title: '', summary: '慢的一週', hasReport: true, rangeInferred: false, periodNote: null, generation: 1, eventCount: 0, events: [], reportScore: null }
    expect(daysThing('week', [it0], '2026-W50')!.steps[0]).toMatchObject({ title: '慢的一週', here: true, read: { kind: 'period', id: 'week/2026-W50' } }); expect(daysThing('day', [], null)).toBeNull()
    // 指定的那一期沒有紀錄：從它之前最近的一期開始，不是最新的
    expect(daysThing('week', [{ ...it0, periodKey: '2026-W51' }, { ...it0, periodKey: '2026-W48' }, { ...it0, periodKey: '2026-W40' }], '2026-W49')!.steps.map((s) => s.here)).toEqual([false, true, false])
  })
})

const shop = (id: string, lat: number | null, lng: number | null, o: Partial<FoodPlace> = {}): FoodPlace => ({ id, name: `店${id}`, area: '台北 大安', address: null, lat, lng, cuisine: null, tags: [], status: 'want', priceLevel: null, why: null, source: null, mustTry: [], rating: null, addedAt: at(9), visitedAt: null, days: [], mapUrl: null, kind: 'food', photos: [], ...o } as FoodPlace)

describe('年度回顧', () => {
  const day = (date: string, v: number, mind: number, formula = 'v4') => ({ date, displayedScore: v, components: { mind }, formula })
  const trip = (id: string, name: string, start: string, end: string, status = 'done') => ({ id, name, start, end, status, area: '南投', summary: null, cover: null, placeIds: [], days: [] }) as Trip
  const bag = { history: [day('2025-12-30', 50, 40), day('2026-03-02', 60, 90), day('2026-05-05', 80, 30), day('2026-05-06', 70, 30), day('2026-06-01', 99, 99, 'legacy')], trips: [trip('A', '山上兩日', '2026-05-09', '2026-05-10'), trip('B', '還沒去', '2026-12-30', '2026-12-31', 'planned'), trip('C', '跨年', '2025-12-31', '2026-01-02')], places: [shop('1', 25, 121, { status: 'favorite', visitedAt: '2026-03-08' })] }
  const s = yearStory(T, bag, null), end = s.axis!.n - 1, month = (m: number) => s.things.findIndex((t) => t.id === `m${m}`)
  it('只有過完的月份；分數高的島比較大；沒分數的在霧裡、不補 0', () => {
    expect(s.things).toHaveLength(12); expect(s.axis!.label(end)).toBe('今天'); expect(s.count!(end)).toBe(70)
    const p = (m: number, chip: string | null = null) => s.put(month(m), C({ day: end, chip }))!
    expect(p(5).s).toBeGreaterThan(p(3).s); expect(p(3, 'mind').s).toBeGreaterThan(p(5, 'mind').s)
    expect(p(6).sub).toBe('沒有分數'); expect(p(6).fog).toBeGreaterThan(0)
    expect(s.say(C({ day: end })).p).toContain('舊的算法'); expect(s.say(C({ day: end })).h).toContain('5 月')
  })
  it('拖回三月，五月還沒浮出來；規劃中的不算；跨年的從元旦算', () => {
    expect(s.put(month(5), C({ day: 70 }))).toBeNull(); expect(s.put(month(3), C({ day: 70 }))).not.toBeNull()
    const all = s.things.flatMap((_, i) => { const p = s.put(i, C({ day: end })); return Array.from({ length: p!.n }, (_, k) => JSON.stringify(s.card(i, k, end))) }).join()
    expect(all).toContain('山上兩日'); expect(all).not.toContain('還沒去'); expect(all).toContain('跨年'); expect(all).toContain('出門 2 天')
    sound(s)
  })
  it('指名去年就先看去年，並說明只讀得到哪天以後', () => {
    const y = yearStory(T, bag, 2025); expect(y.views![y.viewAt!]!.key).toBe('2025'); expect(y.views![y.viewAt!]!.story.say(C({ day: 364 })).p).toContain('只讀得到 12 月 30 日'); sound(y.views![y.viewAt!]!.story)
    const none = yearStory(T, { history: null, trips: null, places: null }, null); sound(none); expect(none.say(C({ day: end })).p).toContain('讀不到'); expect(none.count!(end)).toBeNull()
  })
})

describe('知識庫架構', () => {
  const layer = (health: string, errorSummary: string | null = null) => ({ status: null, lastRun: `${T}T00:00:00Z`, lastRunTs: null, processed: 1, committed: 1, failed: 0, backlog: 0, errorSummary, durationSeconds: 1, schedule: ['每日 10:30'], health })
  const live = { available: true, computedAt: T, layers: { L1: layer('ok'), L2: layer('ok'), L3: layer('crit', '寫不進去'), L4: layer('ok'), L5: layer('ok') } } as HermesPipelineData
  const stats: ArchStats = { computedAt: `${T}T00:00:00Z`, nodes: { vault: { metrics: [{ label: '事件', value: 2318 }], error: null } } }
  const s = routeStory(live, stats, new Date(`${T}T00:05:00Z`)), end = s.axis!.n - 1, ix = (id: string) => s.find!(id)![0]
  it('每個節點都在；出錯的轉紅；上下游走得過去', () => {
    for (const n of NODES) expect(s.find!(n.id), n.id).not.toBeNull()
    expect(s.put(ix('L3'), C({ day: end }))!.ember).toBe(1); expect(s.say(C({ day: end })).h).toContain('L3'); expect(s.count!(end)).toBe(4)
    expect(JSON.stringify(s.card(ix('vault'), 0, end))).toMatch(/2,318.*#architecture\/L3/); sound(s)
  })
  it('一站一站亮；讀不到狀態時照實說', () => {
    expect(s.put(ix('portal'), C({ day: 0 }))!.lit).toBeLessThan(0.2); expect(s.put(ix('diary'), C({ day: 0 }))!.lit).toBeGreaterThan(1)
    const off = routeStory(null, null, new Date(T)); sound(off); expect(off.count!(end)).toBeNull(); expect(JSON.stringify(off.card(off.find!('L1')![0], 0, end))).toContain('讀不到')
  })
})

describe('附近美食', () => {
  const me = { lat: 25, lng: 121.5, accuracyM: 20, guess: null }
  const list = [shop('東', 25, 121.505), shop('北', 25.02, 121.5, { status: 'favorite', visitedAt: at(3) }), shop('遠', 22.6, 120.3), shop('沒座標', null, null), shop('不去', 25, 121.501, { status: 'skip' })]
  const s = aroundStory(list, me)
  it('方位對、近的先、走得到的才出現', () => {
    const p = (i: number, day = 8) => s.put(i, C({ day }))
    expect(s.things.map((t) => t.name).slice(0, 4)).toEqual(['你在這裡', '店東', '店北', '店遠']); expect(s.things.some((t) => t.name === '店沒座標' && t.shape === 'bottle')).toBe(true)
    expect(p(1)!.x).toBeGreaterThan(p(0)!.x); expect(p(2)!.z).toBeLessThan(p(0)!.z)
    expect(p(1, 1)).toBeNull(); expect(p(1, 2)).not.toBeNull(); expect(s.count!(3)).toBe(1); expect(s.count!(4)).toBe(2); expect(p(3, 4)).toBeNull()
    expect(JSON.stringify(s.card(1, 0, 4))).toContain('destination=25,121.505'); sound(s)
  })
  it('拿不到位置就站在記最多店的一區，並且說清楚', () => {
    const g = guessOrigin(list)!; expect(g.guess).toBe('台北 大安'); const q = aroundStory(list, g); expect(q.say(C({ day: 4 })).p).toContain('拿不到你的位置'); sound(q)
    expect(guessOrigin([])).toBeNull(); expect(aroundStory([], null).things).toHaveLength(0); expect(aroundStory(null, null).empty).toContain('讀不到')
  })
  it('二十家擠在同一條街也不疊在一起', () => {
    const q = aroundStory(Array.from({ length: 24 }, (_, i) => shop(`s${i}`, 25.001 + i * 0.00002, 121.5)), me), at2 = q.things.map((_, i) => q.put(i, C({ day: 8 }))!)
    for (let i = 0; i < at2.length; i++) for (let j = i + 1; j < at2.length; j++) expect(Math.hypot(at2[i]!.x - at2[j]!.x, at2[i]!.z - at2[j]!.z)).toBeGreaterThan(0.6)
    expect(q.say(C({ day: 8 })).p).toContain('更遠還有 8 個')
  })
  it('找得到二十家以外的、不再去的、沒座標的；別的地區可以站過去', () => {
    const many = [...Array.from({ length: 30 }, (_, i) => shop(`近${i}`, 25.001 + i * 0.0001, 121.5)), shop('遠湯', 24.49, 120.678, { area: '苗栗 通霄', cuisine: '牛肉湯' }), shop('瓶湯', null, null, { cuisine: '牛肉湯' }), shop('壞湯', 24.491, 120.679, { area: '苗栗 通霄', cuisine: '牛肉湯', status: 'skip' })]
    expect(aroundStory(many, me).things.map((t) => t.name)).not.toContain('店遠湯')
    const q = aroundStory(many, me, '牛肉湯'), c = C({ day: q.search!.reach('牛肉湯')!, look: '牛肉湯' }), names = q.things.map((t) => t.name)
    expect(names).toEqual(expect.arrayContaining(['店遠湯', '店瓶湯', '店壞湯'])); expect(q.things.length).toBeLessThanOrEqual(22)
    q.things.forEach((t, i) => { if (/湯/.test(t.name)) { expect(q.put(i, c), t.name).not.toBeNull(); expect(q.search!.hit(i, '牛肉湯')).toBe(true) } })
    expect(q.say(c).h).toContain('有 3 個'); expect(q.count!(8, '牛肉湯')).toBe(3); expect(q.search!.words).toContain('牛肉湯'); expect(JSON.stringify(q.card(names.indexOf('店壞湯'), 0, 8))).toContain('不再去')
    expect(aroundKey(many, me, '')).toBe(aroundKey(many, me, '近')); expect(aroundKey(many, me, '')).not.toBe(aroundKey(many, me, '牛肉湯'))
    const o = q.stand!('苗栗 通霄')!; expect(o.stand).toBe(true); const there = aroundStory(many, o); expect(there.say(C({ day: 4 })).h.replace(/\u2060/g, '')).toContain('店遠湯'); sound(q); sound(there); expect(there.say(C({ day: 4 })).p).not.toContain('拿不到')
    expect(q.say(C({ day: 8, look: '沒這種' })).h).toContain('沒有記過')
  })
  it('找到幾個、哪一類、最近是誰，說的是同一批；遠方的燈跟著算', () => {
    const l = [shop('近去過', 25, 121.501, { status: 'visited' }), shop('想去', 25, 121.505), shop('遠湯', 24.49, 120.678, { area: '苗栗 通霄', cuisine: '牛肉湯' })], q = aroundStory(l, me), a = q.things.findIndex((t) => t.id === 'area:苗栗 通霄')
    expect(aroundKey(l, me, '')).toBe(aroundKey(l, me, '牛肉湯')); expect(q.put(a, C({ day: 8, look: '牛肉湯' }))!.sub).toContain('找到 1'); expect(q.search!.hit(a, '牛肉湯')).toBe(true)
    const c = C({ day: 8, look: '大安', chip: 'want' }), y = q.say(c); expect(y.h).toContain('有 1 個'); expect(y.p).toContain('店想去'); expect(q.count!(8, '大安', 'want')).toBe(1); expect(q.say(C({ day: 8, look: '大安', chip: 'love' })).h).toContain('裡沒有愛店')
  })
  it('全都沒座標、又拿不到位置：裝在瓶子裡，照樣找得到', () => {
    const l = Array.from({ length: 5 }, (_, i) => shop(`瓶${i}`, null, null, i === 4 ? { cuisine: '牛肉湯' } : {})), o = guessOrigin(l)!; expect(o.nowhere).toBe(true)
    const q = aroundStory(l, o); expect(q.things.filter((t) => t.shape === 'bottle')).toHaveLength(5); expect(q.say(C({ day: 4 })).h).toContain('5 個地方都不知道在哪'); expect(q.say(C({ day: 4, look: '牛肉湯' })).h).toContain('有 1 個'); expect(q.count!(4)).toBe(5); sound(q)
  })
  it('瓶子放不下全部時，說實際放了幾個', () => {
    const l = Array.from({ length: 30 }, (_, i) => shop(`瓶${i}`, null, null)), q = aroundStory(l, guessOrigin(l), '大安'); expect(q.say(C({ day: 4, look: '大安' })).p).toContain('30 個沒有座標，先放 8 個裝在瓶子裡'); expect(q.say(C({ day: 4 })).p).toContain('先放 8 個裝在瓶子裡')
    const m = [shop('近', 25, 121.501), ...l]; expect(aroundStory(m, me, '大安').say(C({ day: 4, look: '大安' })).p).toContain('先放 2 個')
  })
  it('只剩「不再去」的有座標：站在那一區，不拿零經緯度算', () => { expect(guessOrigin([shop('壞', 24.49, 120.6, { status: 'skip' }), shop('瓶', null, null)])!.lat).toBeCloseTo(24.49) })
})

describe('知識圖解與範本', () => {
  const src = ['a', 'b', 'c'].map((id, i) => ({ id, title: `紀錄${id}`, month: '2026-11', date: at(30 + i * 60) })), nd = (id: string, label: string, o = {}) => ({ id, label, src: [1, 2], ...o })
  const flow = { type: 'flow', version: 1, lanes: ['甲', '乙'], phases: ['先', '中', '後'], nodes: [nd('n1', '開始', { lane: 0, phase: 0, shape: 'step' }), nd('n2', '選邊', { lane: 1, phase: 1, shape: 'decision', src: [1] }), nd('n3', '收尾', { lane: 0, phase: 2, shape: 'step', pitfall: true })], edges: [{ from: 'n1', to: 'n2' }, { from: 'n2', to: 'n3', label: '好' }, { from: 'n2', to: 'n1', label: '不好', back: true }] }
  const steps = [{ id: 's1', title: '開始', claim: 'c001', node: 'n1', docs: [{ templateId: 'tpl_00000000a1', family: '同意書', docType: '表單', role: '表單', score: 1, others: 2, evidence: [] }], why: {}, cases: [] }]
  const make = (o: object) => topicStory(T, topics([topic('a', { sources: src, ...o })]).topics[0]!)
  it('流程：誰做、接著去哪、範本拿得走；拖到哪一段就亮哪一段', () => {
    const s = make({ body: '## 步驟\n- 開始⟦1⟧\n- 收尾⟦2⟧\n', steps, business: '測量', diagram: flow }), v = s.views![1]!.story, end = v.axis!.home
    expect(s.things.some((x) => x.id === 'd-s1' && x.shape === 'bottle')).toBe(true); expect(JSON.stringify(s.card(s.find!('s1')![0], 0, LAST))).toMatch(/另有 2 個舊版.*download/)
    const c1 = JSON.stringify(v.card(0, 0, end)); expect(c1).toContain('接著'); expect(c1).toContain('選邊'); expect(c1).toContain('tpl_00000000a1'); expect(c1).toContain('#thing/source/a')
    expect(v.put(2, C({ day: end }))!.ember).toBe(1); expect(v.put(2, C({ day: 0 }))!.lit).toBeLessThan(v.put(0, C({ day: 0 }))!.lit); expect(v.say(C({ day: 1 })).p).toContain('乙：選邊'); expect(v.say(C({ day: end, chip: 'l0' })).h).toContain('2 件'); sound(s); sound(v)
  })
  it('年表：八十件也放得下，推估的下一次說清楚是推的', () => {
    const items = Array.from({ length: 80 }, (_, i) => ({ track: i % 2 ? 'x' : 'y', date: at(i * 6), label: `第${i}次`, src: [1] })), s = make({ body: null, diagram: { type: 'timeline', version: 1, tracks: [{ id: 'x', label: '洗' }, { id: 'y', label: '修' }], items, metrics: [{ label: '電費', unit: '元', points: [{ date: at(90), value: 5, src: [1] }, { date: at(10), value: 9, src: [1] }] }] } }), h = s.axis!.home
    expect(s.things.length).toBeLessThanOrEqual(22); expect(s.count!(h)).toBe(80); expect(s.put(0, C({ day: h }))!.n).toBe(40); expect(s.count!(0)).toBeLessThan(5)
    const next = s.things.findIndex((x) => x.id.startsWith('n:')); expect(JSON.stringify(s.card(next, 0, h))).toContain('不是真的排定'); expect(s.put(next, C({ day: 0 }))).toBeNull(); expect(s.say(C({ day: h })).p).toContain('電費'); sound(s)
  })
  it('想法圖：三層最多的時候也不超過場景上限，每個都找得到', () => {
    const g = (k: string, n: number) => Array.from({ length: n }, (_, i) => nd(`${k}${i}`, `${k}字${i}`)), s = make({ body: null, diagram: { type: 'map', version: 1, core: '核心', observations: g('o', 10), frameworks: g('f', 6), judgments: g('j', 10), links: [{ from: 'o9', to: 'f0' }, { from: 'f0', to: 'j9' }] } }), all = JSON.stringify(s.things.map((x, i) => Array.from({ length: Math.max(1, x.cells.length) }, (_, k) => s.card(i, k, 2))))
    expect(s.things.length).toBeLessThanOrEqual(22); for (const k of ['o9', 'f5', 'j9']) expect(s.find!(k), k).not.toBeNull()
    for (const w of ['o字9', 'f字5', 'j字9']) expect(all).toContain(w); expect(s.put(s.find!('j0')![0], C({ day: 0 }))).toBeNull(); sound(s)
  })
  it('同開頭的範本分得出來', () => {
    const d = (family: string, docType = '表單') => ({ templateId: family + docType, family, docType, role: '', score: 1, others: 0, evidence: [] }), n = docNames(['甲', '乙', '丙'].map((x) => d(`控制點選點現場紀錄表${x}式`)))
    expect(new Set(n).size).toBe(3); expect(n[0]).toContain('甲式'); expect(new Set(docNames([d('控制點', '函'), d('控制點', '表')])).size).toBe(2); expect(new Set(docNames([d('同'), d('同')])).size).toBe(2)
  })
})

describe('誰在一起', () => {
  const ev = Array.from({ length: 60 }, (_, i) => ({ id: `E${i}`, date: at(i * 5), title: `事${i}`, status: null, tags: [], case: '大案', domain: 'work' }))
  const g = buildIndex({ people: [{ name: '小芳', eventCount: 30 }, { name: '陳韋翰', eventCount: 60 }, { name: '阿明', eventCount: 2 }], events: ev, cases: [{ name: '大案', eventCount: 60, status: null, taskState: null }], objects: [], edges: ev.flatMap((e, i) => [{ person: '陳韋翰', eventId: e.id, role: '' }, ...(i % 2 ? [{ person: '小芳', eventId: e.id, role: '' }] : []), ...(i > 57 ? [{ person: '阿明', eventId: e.id, role: '' }] : [])]), caseEdges: ev.map((e) => ({ eventId: e.id, case: '大案' })), objectEdges: [], personRelations: [], hubNarratives: [], hubAssessments: [] } as unknown as Parameters<typeof buildIndex>[0])
  const know = topics([topic('k', { sources: [{ id: 'x', title: 'x', month: null, case: '大案' }] })]).topics, s = crewStory(T, g, know, 'case/大案'), h = s.axis!.home
  it('越常一起的越近；自己不算；知識走得進去', () => {
    expect(s.things.map((x) => x.name)).toEqual(['大案', '小芳', '阿明', know[0]!.name]); const p = (i: number) => s.put(i, C({ day: h }))!, d = (i: number) => Math.hypot(p(i).x - p(0).x, p(i).z - p(0).z); expect(d(1)).toBeLessThan(d(2))
    expect(s.say(C({ day: h })).h).toContain('小芳'); expect(JSON.stringify(s.card(3, 0, h))).toContain('#knowledge/k'); sound(s)
  })
  it('拖到哪一週都對：燈紙跟卡片說同一件事，還沒出現的人不在', () => {
    for (let w = 0; w <= h; w++) for (let i = 0; i < 3; i++) { const q = s.put(i, C({ day: w })); if (!q) continue; const c = s.card(i, 0, w); expect(c.now, `${w} ${i}`).toBeTruthy(); expect(s.things[i]!.cells[q.first]!.text).toContain(c.now!); expect(c.rows.length).toBe(q.n) }
    expect(s.put(2, C({ day: h }))).not.toBeNull(); expect(s.say(C({ day: h - 1 })).h).toMatch(/件事|沒有動靜/)
  })
  it('一年以上沒動靜的不編最忙的一週；件數前後一致；日期帶年份', () => {
    const e2 = [500, 480, -5].map((n, i) => ({ id: `O${i}`, date: at(n), title: `舊事${i}`, status: null, tags: [], case: '舊案', domain: 'work' })), g2 = buildIndex({ people: [{ name: '阿明', eventCount: 3 }], events: e2, cases: [{ name: '舊案', eventCount: 3, status: null, taskState: null }], objects: [], edges: e2.map((e) => ({ person: '阿明', eventId: e.id, role: '' })), caseEdges: e2.map((e) => ({ eventId: e.id, case: '舊案' })), objectEdges: [], personRelations: [], hubNarratives: [], hubAssessments: [] } as unknown as Parameters<typeof buildIndex>[0])
    const o = crewStory(T, g2, null, 'case/舊案'), end = o.axis!.home, p = o.say(C({ day: end })).p; sound(o)
    expect(p).toContain('最近一年沒有動靜，上一次是 2025 年'); expect(p).not.toContain('最忙'); expect(p).toContain('一起 2 件'); expect(p).toContain('知識暫時讀不到')
    expect(o.put(1, C({ day: end }))!.sub).toBe('一起 2 件'); expect(o.card(1, 0, end).state).toContain('一起 2 件'); expect(o.count!(end)).toBe(2); expect(o.card(1, 0, end).nowSub).toContain('2025 年')
  })
  it('找不到、讀不到照實說', () => { expect(crewStory(T, g, [], 'case/沒有').empty).toContain('找不到'); expect(crewStory(T, null, [], 'case/大案').empty).toContain('讀不到') })
})
