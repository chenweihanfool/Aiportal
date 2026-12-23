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
import { reportsStory } from './bottles'
import { topicStory } from './chart'
import { deskStory } from './fleet'
import { rulesStory, viewsStory } from './guides'
import { handbookStory, reposStory } from './isles'
import { maybeStory } from './maybe'
import { thoughtStory } from './thought'
import { isoAt, LAST, type Ctx, type Story } from './types'

const T = '2026-12-22', at = (n: number) => isoAt(LAST - n, T)
const C = (o: Partial<Ctx> = {}): Ctx => ({ day: LAST, narrow: false, chip: null, sel: null, at: 0, pull: null, ...o })
const sound = (s: Story) => {
  for (const day of [0, 45, LAST]) for (const narrow of [false, true]) for (const sel of [null, ...s.things.map((_, i) => i)]) {
    const c = C({ day, narrow, sel }), sky = s.sky?.(c)
    for (const q of sky?.stars ?? []) for (const v of [q.x, q.y, q.z, q.size, q.lit]) expect(Number.isFinite(v)).toBe(true)
    for (const [a, b] of sky?.lines ?? []) { expect(sky!.stars[a]).toBeDefined(); expect(sky!.stars[b]).toBeDefined() }
    s.things.forEach((t, i) => {
      const p = s.put(i, c)
      if (!p) return
      for (const v of [p.x, p.y, p.z, p.s, p.lit, p.n, p.first, p.top ?? 0, p.zoom ?? 1]) expect(Number.isFinite(v)).toBe(true)
      expect(p.n).toBeGreaterThan(0); expect(p.first).toBeGreaterThanOrEqual(0); expect(p.first + p.n).toBeLessThanOrEqual(t.cells.length)
      for (let k = 0; k < p.n; k++) { const v = s.card(i, k, day); expect(v.title).toBeTruthy(); expect(JSON.stringify(v)).not.toMatch(/undefined|NaN/) }
      expect(`${p.sub}${JSON.stringify(s.say(c))}${s.note(day)}`).not.toMatch(/undefined|NaN/)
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
  })
})
