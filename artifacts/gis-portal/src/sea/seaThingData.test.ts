import { describe, expect, it } from 'vitest'
import { buildIndex } from '../graphInsights'
import type { HermesGraphData } from '../hermesGraphApi'
import { evidenceId, type Goal, type GoalAiFeed } from '../goalsModel'
import type { Topic } from '../knowledgeViewModel'
import { parseTopics } from '../knowledgeViewModel'
// @ts-expect-error 引擎是純 JS
import { tellApart } from './wake.js'
import { chartOf, pastGoalsOf, casesOf, knowOf, meetOf, reportsOf, seaSay, wayOf, yearsOf } from './seaThingData'

const TODAY = '2026-12-20'
const ev = (id: string, date: string, title: string, c: string | null) => ({ id, date, title, status: null, tags: [], case: c })
const graph = {
  people: [], objects: [], objectEdges: [], personRelations: [], hubAssessments: [],
  hubNarratives: [{ hub: '甲案', kind: 'case', date: '2026-12-10', type: 'weave', text: '等對方回函。後面還有別的。' }],
  events: [
    ev('E1', '2026-12-15', '寄出第一版', '甲案'), ev('E2', '2026-12-01', '開會', '甲案'), ev('E3', 'null', '沒寫日期', '甲案'), ev('E9', '2027-01-05', '還沒到', '甲案'),
    ev('E4', '2026-08-01', '停住了', '乙案'), ev('E5', '2026-12-18', '結案後又來電', '丙案'), ev('E6', '2026-05-01', '收尾', '丁案'), ev('E7', '2026-07-01', '很久了', '戊案'), ev('E8', 'null', '只有這件', '己案'),
  ],
  cases: ['甲案', '乙案', '丙案', '丁案', '戊案', '己案'].map((name) => ({ name, eventCount: 1, status: name === '丙案' || name === '丁案' ? 'closed' : 'active' })),
  edges: [{ person: '阿明', eventId: 'E1', role: '' }, { person: '小美', eventId: 'E1', role: '' }, { person: '阿明', eventId: 'E1', role: '主辦' }, { person: '阿明', eventId: 'E2', role: '' }],
  caseEdges: [['E1', '甲案'], ['E2', '甲案'], ['E3', '甲案'], ['E9', '甲案'], ['E4', '乙案'], ['E5', '丙案'], ['E6', '丁案'], ['E7', '戊案'], ['E8', '己案']].map(([eventId, c]) => ({ eventId, case: c })),
} as unknown as NonNullable<HermesGraphData['graph']>
const index = buildIndex(graph)
const BODY = `## 一句話
- 先看現場 ⟦1⟧
## 開工前準備
- 帶圖
## 步驟
- 繞一圈看地面 ⟦1⟧
- 記下遮蔽
## 判斷點
- 如果：天空被擋住 → 就：換一個點
## 踩過的坑
- 只看地圖：到現場才發現有樹
## 還不知道什麼
- 雨天會不會影響
`
const rawTopic = {
  id: 't1', name: '怎麼挑點', kind: 'method', why: '', firstSeen: '2026-10-01', lastSeen: null, updated: '2026-12-01', revision: 2, docs: 3, newDocs: 0, monthsSpan: 1, firstMonth: null, lastMonth: null,
  body: BODY, growth: [], sources: [{ id: 's1', title: '甲', month: null, case: '甲案' }, { id: 's2', title: '乙', month: null, case: '甲案' }], related: [], branch: null, path: [], monthCounts: [],
  claims: [{ id: 'c1', section: '步驟', status: 'active', origin: 'model', pinned: false, firstSeen: '2026-10-01', lastChanged: '2026-10-01', text: '- 繞一圈看地面 ⟦1⟧' }],
}
const topic = parseTopics({ available: true, payload: { computedAt: `${TODAY}T00:00:00Z`, total: 1, published: 1, topics: [rawTopic] } })?.topics[0] as Topic

describe('案件', () => {
  const at = (iso: string) => `${iso}T00:00:00Z`
  const L = casesOf(index, [topic], [{ id: 1, caseName: '戊案', status: 'active', createdAt: at('2026-12-05') }], new Map([['event:E1', { dims: [0, 99], why: '' }]]), TODAY)
  const by = (n: string) => L.find((c) => c.name === n)!
  it('由新到舊；整件都沒日期的不畫', () => expect(L.map((c) => c.name)).toEqual(['丙案', '甲案', '乙案', '戊案', '丁案']))
  it('狀態：在動、停很久、結案、結案後又動；說過還在跑的 60 天內不算停', () => {
    expect([by('甲案').state, by('乙案').state, by('丁案').state, by('丙案').state, by('戊案').state]).toEqual(['moving', 'cold', 'closed', 'again', 'moving'])
  })
  it('沒日期、還沒到的不放上航跡，但件數照講；同一個人不重複', () => {
    const c = by('甲案')
    expect(c.ev.map((e) => e.id)).toEqual(['E1', 'E2'])
    expect(c.undated).toBe(2)
    expect(c.ev[0]!.who).toEqual(['阿明', '小美'])
    expect(c.who[0]).toEqual({ id: '阿明', n: 2 })
    expect(c.now).toBe('等對方回函。')
    expect(c.stars).toEqual(['t1'])
    expect(c.ev[0]!.dims).toEqual(['lifeFreedom'])
  })
  it('覆寫成結案就是結案', () => expect(casesOf(index, [], [{ id: 1, caseName: '甲案', status: 'closed', createdAt: at(TODAY) }], null, TODAY).find((c) => c.name === '甲案')!.state).toBe('again'))
})

it('往來：一次一筆，附那次還有誰、哪個案', () => {
  const m = meetOf(index, ['阿明', '沒這個人'], TODAY)
  expect(Object.keys(m)).toEqual(['阿明'])
  expect(m['阿明']).toEqual([{ id: 'E1', d: '2026-12-15', t: '寄出第一版', case: '甲案', with: ['小美'] }, { id: 'E2', d: '2026-12-01', t: '開會', case: '甲案', with: [] }])
})

describe('做法的內容', () => {
  it('分節對到步驟、判斷、坑、還不知道；有帳本的句子才有編號', () => {
    const k = knowOf(topic)!
    expect(k.parts.filter((p) => p.k === 'step')).toEqual([{ k: 'step', t: '繞一圈看地面', id: 'c1', src: [1] }, { k: 'step', t: '記下遮蔽' }])
    expect(k.parts.find((p) => p.k === 'judge')!.t).toBe('如果天空被擋住，就換一個點')
    expect(k.parts.find((p) => p.k === 'pit')!.t).toBe('只看地圖：到現場才發現有樹')
    expect(k.parts.find((p) => p.k === 'ask')!.t).toBe('雨天會不會影響')
    expect(k.more).toEqual([{ t: '先準備', say: ['帶圖'] }])
    expect(k.cases).toEqual(['甲案'])
  })
  it('剛說過不對、還沒生效的也標起來；收回就恢復', () => {
    const p = (kind: 'wrong' | 'undo', id: number) => ({ id, topicId: 't1', claimId: 'c1', kind, section: null, text: null, at: 0 })
    expect(knowOf(topic, [p('wrong', 1)])!.parts[0]!.wrong).toBe(true)
    expect(knowOf(topic, [p('wrong', 1), p('undo', 2)])!.parts[0]!.wrong).toBeUndefined()
  })
  it('還沒寫成頁的沒有內容', () => expect(knowOf({ ...topic, body: null })).toBeNull())
})

it('報告：日期不明的不放，網址逐段編碼', () => {
  const r = (path: string, date: string) => ({ path, title: path, date, project: 'P', tags: [], status: '', summary: '' })
  const L = reportsOf([r('2026/a b.html', '2026-11-01'), r('x.html', ''), r('2026/c.html', '2026-12-01')], '/')
  expect(L.map((x) => x.id)).toEqual(['2026/c.html', '2026/a b.html'])
  expect(L[1]!.href).toBe('/api/reports/file/2026/a%20b.html')
})

it('年輪：一年一圈，有新公式就不混舊公式；沒有紀錄的日子是空的', () => {
  const h = (date: string, v: number, formula = 'v4') => ({ date, displayedScore: v, formula, components: { calm: v } })
  const [a, b] = yearsOf([h('2025-06-01', 60, 'legacy'), h('2026-01-01', 70), h('2026-01-03', 80), h('2026-02-01', 10, 'legacy')], [], [])
  expect([a!.y, a!.n, a!.avg, a!.daily.length]).toEqual([2026, 2, 75, 365])
  expect(a!.daily.slice(0, 3)).toEqual([70, null, 80])
  expect(a!.months[1]).toBeNull()
  expect(a!.hi).toEqual(['2026-01-03', 80])
  expect(b!.y).toBe(2025)
  expect(yearsOf([h('2028-12-31', 50)], [], [])[0]!.daily).toHaveLength(366)
})

it('目標：只畫進行中的；往別的方向拉的是缺口；說過不是這樣的不再出現', () => {
  const g = (code: string, status: string) => ({ id: 1, code, title: `目標${code}`, detail: '', status, dims: [], createdAt: '', checkpoints: [], links: [], titleHistory: [] }) as unknown as Goal
  const e = (date: string, stance: 'aligned' | 'drift', text: string, source = 'diary', ref: string | null = null) => ({ date, stance, dim: 'calm', text, source, ref })
  const feed = { generatedAt: '', goals: [{ code: 'G-01', conclusion: { text: '大致往前', date: TODAY }, proposals: [{ id: 'p1', type: 'root', kind: 'principle', ref: 'P2', why: '常一起出現' }, { id: 'p2', type: 'retitle', text: '新寫法', why: '' }], evidence: [e('2026-12-01', 'aligned', '往前'), e('2026-12-10', 'drift', '岔開', 'idea', 'IDEA-0001'), e('2026-12-11', 'aligned', '錯的')] }] } as unknown as GoalAiFeed
  const no = evidenceId('G-01', { date: '2026-12-11', text: '錯的' })
  const W = wayOf([g('G-02', 'paused'), g('G-01', 'active')], feed, [{ id: 1, proposalId: no, goalCode: 'G-01', verdict: 'no', createdAt: '' }, { id: 2, proposalId: 'p2', goalCode: 'G-01', verdict: 'yes', createdAt: '' }], TODAY)
  expect(W).toHaveLength(1)
  expect(W[0]!.ev.map((x) => [x.t, x.way, x.from])).toEqual([['岔開', 'away', 'ideas/IDEA-0001'], ['往前', 'to', undefined]])
  expect(W[0]!.ask).toEqual([{ id: 'p1', t: '這也是它的根據', why: '常一起出現', ref: 'heart/P2' }])
  expect(W[0]!.say).toBe('大致往前')
})

it('事件原文：去掉標題、欄位與出處，留下看得懂的句子', () => {
  expect(seaSay('---\nid: 1\n---\n# 標題\n- 跟[[阿明|明哥]]談了**兩件**事\n\n## 相關物件\n- 圖\n## 更新紀錄\n- 改過')).toBe('跟明哥談了兩件事')
})

it('相鄰幾件開頭都一樣時，從不一樣的地方寫起；短的、相同的照原樣', () => {
  expect(tellApart('甲乙丙丁戊己庚辛成果表', '甲乙丙丁戊己庚辛展點圖')).toBe('…成果表')
  expect(tellApart('寄出第一版', '寄出第二版')).toBe('寄出第一版')
  expect(tellApart('甲乙丙丁戊己庚辛', '甲乙丙丁戊己庚辛', undefined)).toBe('甲乙丙丁戊己庚辛')
})

describe('圖解搬上海', () => {
  it('流程照原本的人與階段；時間線切成幾段、同一條線前後相連；沒有圖就是沒有', () => {
    expect(chartOf(null)).toBeNull()
    const f = chartOf({ type: 'flow', version: 1, lanes: ['甲'], phases: ['一', '二'], nodes: [{ id: 'n1', label: '問', lane: 0, phase: 0, shape: 'decision', src: [] }, { id: 'n2', label: '做', lane: 0, phase: 1, shape: 'step', src: [2], unknown: true }], edges: [{ from: 'n1', to: 'n2', label: '否' }] } as never)!
    expect(f.nodes.map((n) => [n.id, n.shape, n.unknown])).toEqual([['n1', 'decision', false], ['n2', 'step', true]])
    expect(f.edges).toEqual([{ from: 'n1', to: 'n2', label: '否', back: false }])
    const t = chartOf({ type: 'timeline', version: 1, tracks: [{ id: 'a', label: '甲' }, { id: 'b', label: '乙' }], items: [{ track: 'a', date: '2026-03-01', label: '後', src: [] }, { track: 'a', date: '2026-01-01', label: '先', src: [] }, { track: 'b', date: '2026-02-01', label: '別條', src: [] }], metrics: [] } as never)!
    expect(t.nodes.map((n) => [n.label, n.phase, n.lane])).toEqual([['先', 0, 0], ['別條', 1, 1], ['後', 2, 0]])
    expect(t.edges).toHaveLength(1); expect(t.phases).toEqual(['2026-01-01', '2026-02-01', '2026-03-01'])
  })
})
it('以前的目標：進行中的不算，走了幾天頭尾都算', () => {
  const g = (code: string, status: string, updatedAt: string) => ({ id: 1, code, title: code, detail: '', status, dims: [], createdAt: '2026-01-01T00:00:00Z', updatedAt, checkpoints: [], links: [], titleHistory: [] }) as unknown as Goal
  const L = pastGoalsOf([g('G-01', 'active', '2026-02-01T00:00:00Z'), g('G-02', 'done', '2026-02-10T00:00:00Z')])
  expect(L.map((x) => [x.t, x.status, x.d, x.days])).toEqual([['G-02', 'done', '2026-02-10', 41]])
})
