import { describe, expect, it } from 'vitest'
import type { IdeasData } from '../boardApi'
import type { Report } from '../briefView'
import type { Collision } from '../collide'
import type { InsightData } from '../insightModel'
import type { VerdictRow, WeavePayload } from '../insightWeaveModel'
import type { LifeViewsPayload } from '../lifeViewModel'
import type { PrinciplePayload } from '../principleModel'
import type { ThoughtPayload } from '../thoughtModel'
import type { TopicNudges } from '../topicNudges'
import type { SeaIdea } from './seaData'
import { heartOf, ideaExtrasOf, ideaRelsOf, maybesOf, movesOf, nudgesOf, reportOf, returnsOf, thoughtMovesOf } from './seaMindData'

const TODAY = '2026-12-20'

const sampleInsights: InsightData = {
  total: 4,
  thisMonth: 2,
  clusters: [{ id: 'K01', name: '節奏', count: 4 }],
  insights: [
    {
      id: 'INS-2026-10-01-aaaaaaaa',
      date: '2026-10-01',
      time: '09:00',
      text: '先看現場再下判斷',
      provenance: 'quote',
      cluster: 'K01',
      thread: 'TH-11111111',
      relation: 'new',
      parent: null,
      links: { people: [], ideas: [{ id: 'IDEA-0010', title: '現場備忘', mentioned: true }], topics: [] },
    },
    {
      id: 'INS-2026-11-05-bbbbbbbb',
      date: '2026-11-05',
      time: '14:30',
      text: '一次只動一個地方比較好查',
      provenance: 'quote',
      cluster: 'K01',
      thread: 'TH-11111111',
      relation: 'reinforce',
      parent: 'INS-2026-10-01-aaaaaaaa',
      links: { people: [], ideas: [{ id: 'NOT-AN-IDEA', title: '壞編號', mentioned: true }], topics: [] },
    },
    {
      id: 'INS-2026-12-02-cccccccc',
      date: '2026-12-02',
      time: null,
      text: '行程留兩成給意外',
      provenance: 'relay',
      cluster: 'K01',
      thread: 'TH-22222222',
      relation: 'refine',
      parent: 'INS-2026-11-05-bbbbbbbb',
      links: { people: [], ideas: [], topics: [] },
    },
    {
      id: 'INS-2026-12-10-dddddddd',
      date: '2026-12-10',
      time: '20:15',
      text: '以前以為越快越好，其實先睡飽更快',
      provenance: 'tag',
      cluster: 'K01',
      thread: 'TH-22222222',
      relation: 'overturn',
      parent: 'INS-2026-12-02-cccccccc',
      links: { people: [], ideas: [], topics: [] },
    },
  ],
}

const samplePrinciples: PrinciplePayload = {
  generatedAt: '2026-12-20T01:02:03Z',
  insights: 4,
  used: 3,
  items: [
    {
      id: 'P1',
      name: '先看現場',
      state: '穩',
      text: '沒看過現場前不下結論',
      use: '接到新案子時先排勘查',
      bridge: { text: '外業跟修東西都成立', ev: ['INS-2026-12-02-cccccccc'] },
      tension: { text: '當天非決定不可的時候', ev: ['INS-2026-12-10-dddddddd'] },
      rounds: [
        { date: '2026-11-10', act: '改寫', text: '沒看過現場前不下結論', why: '補上例外', ev: ['INS-2026-10-01-aaaaaaaa'], by: '' },
        { date: '2026-10-05', act: '新增', text: '先去現場看看', why: '', ev: ['INS-2026-11-05-bbbbbbbb'], by: '' },
      ],
    },
    {
      id: 'P2',
      name: '小步先做',
      state: '穩',
      text: '先做一天做得完的那塊',
      use: '題目太大不知從何開始時',
      bridge: { text: '寫工具與整理家裡都成立', ev: ['INS-2026-12-10-dddddddd'] },
      tension: { text: '地基沒打好會重來的事', ev: [] },
      rounds: [
        { date: '2026-12-01', act: '改寫', text: '先做一天做得完的那塊', why: '更具體', ev: ['INS-2026-11-05-bbbbbbbb'], by: '' },
      ],
    },
  ],
  changed: [],
  pending: [],
  dormant: [],
  lastRun: { at: '2026-12-20 06:00', notes: ['跑完'] },
}

const sampleViews: LifeViewsPayload = {
  generatedAt: '2026-12-20',
  insights: 4,
  used: 3,
  faces: [
    {
      id: 'V1',
      name: '做事',
      sub: '怎麼把事情做成',
      state: '穩',
      claim: '看清楚再動手，動手就先做最小塊',
      rounds: [
        { date: '2026-12-01', act: '改寫', text: '看清楚再動手，動手就先做最小塊', why: '收短', ev: [], by: '你點頭' },
        { date: '2026-10-10', act: '新增', text: '看清楚再做', why: '', ev: [], by: '' },
      ],
      tension: { title: '快慢之間', text: '看清楚要時間，小步又要快', ev: [] },
      principles: [
        { id: 'P1', name: '先看現場', text: '沒看過現場前不下結論' },
        { id: 'P2', name: '小步先做', text: '先做一天做得完的那塊' },
        { id: 'P99', name: '不存在的判準', text: 'x' },
      ],
      ev: ['INS-2026-10-01-aaaaaaaa'],
      proposal: {
        id: 'prop0001',
        date: '2026-12-18',
        act: '建議',
        text: '看清楚再動手，先做一天內能驗證的版本',
        why: '最近兩次都是驗證後才改方向',
        ev: [],
        by: '',
        tension: null,
      },
    },
  ],
  thin: [],
  notView: [],
  unassigned: [],
  lastRun: { at: '2026-12-20 06:00', notes: [] },
}

const sampleWeave: WeavePayload = {
  generatedAt: '2026-12-20T03:00:00Z',
  lighthouses: [],
  insufficient: [],
  bridges: [
    {
      id: 'B-11111111',
      confidence: 'high',
      status: 'proposed',
      since: '2026-12-01',
      title: '慢就是快',
      text: '先看現場跟小步先做都在減少重工',
      note: '',
      ends: [
        { cluster: 'K01', evidence: ['INS-2026-10-01-aaaaaaaa', 'INS-2026-12-02-cccccccc'] },
        { cluster: 'K02', evidence: ['INS-2026-11-05-bbbbbbbb'] },
      ],
    },
    {
      id: 'B-22222222',
      confidence: 'mid',
      status: 'proposed',
      since: '2026-12-02',
      title: '被否決的橋',
      text: '不該出現',
      note: '',
      ends: [
        { cluster: 'K01', evidence: ['INS-2026-10-01-aaaaaaaa'] },
        { cluster: 'K02', evidence: ['INS-2026-12-02-cccccccc'] },
      ],
    },
    {
      id: 'B-33333333',
      confidence: 'low',
      status: 'proposed',
      since: '2026-12-03',
      title: '缺一端的橋',
      text: '有一端對不到心得',
      note: '',
      ends: [
        { cluster: 'K01', evidence: ['INS-2026-10-01-aaaaaaaa'] },
        { cluster: 'K02', evidence: ['INS-2099-01-01-ffffffff'] },
      ],
    },
  ],
  tensions: [
    {
      id: 'T-11111111',
      confidence: 'high',
      status: 'proposed',
      since: '2026-12-05',
      text: '快一點與留白會拉扯',
      members: ['INS-2026-11-05-bbbbbbbb', 'INS-2026-12-02-cccccccc', 'INS-2099-01-01-00000000'],
      clusters: ['K01'],
    },
    {
      id: 'T-22222222',
      confidence: 'mid',
      status: 'proposed',
      since: '2026-12-06',
      text: '被否決的拉扯',
      members: ['INS-2026-10-01-aaaaaaaa', 'INS-2026-12-02-cccccccc'],
      clusters: ['K01'],
    },
    {
      id: 'T-33333333',
      confidence: 'low',
      status: 'proposed',
      since: '2026-12-07',
      text: '只剩一端的拉扯',
      members: ['INS-2026-10-01-aaaaaaaa', 'INS-2099-01-01-00000000'],
      clusters: ['K01'],
    },
  ],
  kbLinks: [],
  kbSteps: [],
  stepBridges: [],
}

describe('heartOf', () => {
  it('空資料回 null', () => {
    expect(heartOf({ insights: null, principles: null, views: null, weave: null })).toBeNull()
    expect(heartOf({ insights: { total: 0, thisMonth: 0, clusters: [], insights: [] }, principles: null, views: null, weave: null })).toBeNull()
  })

  it('正常整理、rounds 舊到新、心得同時被兩條判準引用時照優先序歸屬、不存在的 ends 與否決項濾掉', () => {
    const verdicts: VerdictRow[] = [
      { id: 1, itemId: 'B-22222222', verdict: 'no' },
      { id: 2, itemId: 'T-22222222', verdict: 'no' },
    ]
    const evMap = new Map([['INS-2026-10-01-aaaaaaaa', '電話裡講半小時，不如到場看五分鐘。']])
    const h = heartOf({
      insights: { ...sampleInsights, insights: sampleInsights.insights.map((i) => ({ ...i, ...(evMap.has(i.id) ? { evidence: evMap.get(i.id)! } : {}) })) },
      principles: samplePrinciples,
      views: sampleViews,
      weave: sampleWeave,
      verdicts,
    })!

    // faces: rounds 舊→新、不存在的判準 P99 濾掉、proposal 與 tension 正確
    expect(h.faces).toHaveLength(1)
    expect(h.faces[0]!.principles).toEqual(['P1', 'P2'])
    expect(h.faces[0]!.rounds.map((r) => r.date)).toEqual(['2026-10-10', '2026-12-01'])
    expect(h.faces[0]!.tension).toEqual({ title: '快慢之間', text: '看清楚要時間，小步又要快' })
    expect(h.faces[0]!.proposal).toEqual({ id: 'prop0001', text: '看清楚再動手，先做一天內能驗證的版本', why: '最近兩次都是驗證後才改方向' })

    // rules: bridge/tension 轉字串、rounds 舊→新
    expect(h.rules[0]!.bridge).toBe('外業跟修東西都成立')
    expect(h.rules[0]!.tension).toBe('當天非決定不可的時候')
    expect(h.rules[0]!.rounds.map((r) => r.date)).toEqual(['2026-10-05', '2026-11-10'])

    // insights:
    // - INS-a: P1 round 2026-11-10 -> P1；有合法 IDEA-0010；w 逐字原話
    // - INS-b: P1 round 2026-10-05 vs P2 round 2026-12-01 -> 較新的 P2 勝出；壞編號 NOT-AN-IDEA 不給 idea
    // - INS-c: P1 bridge.ev -> P1
    // - INS-d: P1 tension.ev vs P2 bridge.ev -> bridge 優先於 tension，所以歸 P2
    const byId = new Map(h.insights.map((i) => [i.id, i]))
    expect(byId.get('INS-2026-10-01-aaaaaaaa')).toMatchObject({ rule: 'P1', idea: 'IDEA-0010', rel: '新想法', w: '電話裡講半小時，不如到場看五分鐘。' })
    expect(byId.get('INS-2026-11-05-bbbbbbbb')).toMatchObject({ rule: 'P2', rel: '強化', w: '' })
    expect(byId.get('INS-2026-11-05-bbbbbbbb')?.idea).toBeUndefined()
    expect(byId.get('INS-2026-12-02-cccccccc')).toMatchObject({ rule: 'P1', rel: '修正' })
    expect(byId.get('INS-2026-12-10-dddddddd')).toMatchObject({ rule: 'P2', rel: '推翻' })

    // bridges / pulls: 濾掉否決與剩不到兩端的
    expect(h.bridges).toEqual([
      { id: 'B-11111111', title: '慢就是快', text: '先看現場跟小步先做都在減少重工', ends: ['INS-2026-10-01-aaaaaaaa', 'INS-2026-11-05-bbbbbbbb'], since: '2026-12-01' },
    ])
    expect(h.pulls).toEqual([
      { id: 'T-11111111', text: '快一點與留白會拉扯', ends: ['INS-2026-11-05-bbbbbbbb', 'INS-2026-12-02-cccccccc'], since: '2026-12-05' },
    ])

    // 時間戳不進 life.heart
    const json = JSON.stringify(h)
    expect(json).not.toContain('generatedAt')
    expect(json).not.toContain('lastRun')
    expect(json).not.toContain('01:02:03')
  })
})

describe('maybesOf', () => {
  const mk = (over: Partial<Collision>): Collision => ({
    id: 'X-11111111',
    title: '一頁檢查表',
    why: '兩件事常一起發生',
    idea: '合成一頁清單',
    step: '這週末先試做',
    risk: '可能懶得開',
    since: '2026-12-10',
    accepted: false,
    source: 'IDEA-0001',
    insight: { id: 'INS-2026-10-01-aaaaaaaa', date: '2026-10-01', quote: '原話', verbatim: true },
    kb: { name: '外業準備', quote: '摘要', gap: false, topic: 'T20260101-01', excerpt: '出門前看三項' },
    ideaId: null,
    resurfaced: null,
    ...over,
  })

  it('已下架與否決的不放；已收下的只留近 30 天', () => {
    const cards: Collision[] = [
      mk({ id: 'X-11111111', since: '2026-12-10', accepted: false }), // 架上
      mk({ id: 'X-22222222', since: '2026-10-01', accepted: false }), // 超過 30 天下架
      mk({ id: 'X-33333333', since: '2026-10-01', accepted: false, resurfaced: { at: '2026-12-15', reason: '昨天又提到' } }), // 再浮現 14 天內
      mk({ id: 'X-44444444', since: '2026-12-01', accepted: true, ideaId: 'IDEA-0099' }), // 已收下 19 天 -> 留
      mk({ id: 'X-55555555', since: '2026-11-01', accepted: true }), // 已收下 49 天 -> 丟
      mk({ id: 'X-66666666', since: '2026-12-18', accepted: false }), // 被否決 -> 丟
    ]
    const verdicts: VerdictRow[] = [{ id: 1, itemId: 'X-66666666', verdict: 'no' }]
    const out = maybesOf(cards, verdicts, TODAY)
    expect(out.map((m) => m.id)).toEqual(['X-11111111', 'X-33333333', 'X-44444444'])
    expect(out[0]).toMatchObject({ ideaId: 'IDEA-0001', ins: 'INS-2026-10-01-aaaaaaaa', kb: { name: '外業準備', excerpt: '出門前看三項', topicId: 'T20260101-01' } })
    expect(out[1]!.again).toEqual({ at: '2026-12-15', reason: '昨天又提到' })
    expect(out[2]!.ideaId).toBe('IDEA-0099')
    expect(maybesOf(null, null, TODAY)).toEqual([])
  })
})

describe('nudgesOf', () => {
  it('先今天的 matches（高分優先）、再 resumes、再 recall，最多 2 則；star 對得到才給；不含 computedAt', () => {
    const raw: TopicNudges = {
      computedAt: '2026-12-20T08:00:00Z',
      date: TODAY,
      matches: [
        { forDate: '2026-12-19', topicId: 'T-old', name: '昨天的', path: [], published: true, point: 'x', triggers: [], score: 99 },
        { forDate: TODAY, topicId: 'T-low', name: '低分主題', path: [], published: true, point: '先確認圖層', triggers: [{ kind: 'task', title: '核對清單', due: TODAY }], score: 3 },
        { forDate: TODAY, topicId: 'T-hi', name: '高分主題', path: [], published: true, point: '帶備用電池', triggers: [], score: 9, why: '明天有現場會勘', at: '09:30' },
      ],
      resumes: [
        { forDate: TODAY, at: '14:00', caseName: '北段案件', quietDays: 12, why: '停了兩週', events: [{ date: '2026-12-08', title: '補件' }] },
      ],
      recall: [
        { topicId: 'T-rec', name: '年底盤點', path: [], published: true, point: '檢查存檔', reason: '去年這週記過', lastMonth: '2025-12', years: [2025] },
      ],
    }
    const out = nudgesOf(raw, new Set(['T-hi']), TODAY)
    expect(out).toHaveLength(2)
    expect(out[0]).toEqual({ id: 'm-T-hi', name: '高分主題', point: '帶備用電池', why: '明天有現場會勘', star: 'T-hi', at: '09:30' })
    expect(out[1]).toEqual({ id: 'm-T-low', name: '低分主題', point: '先確認圖層', why: '今天的任務「核對清單」會用到' })
    expect(out[1]!.star).toBeUndefined()
    expect(JSON.stringify(out)).not.toContain('computedAt')

    // 沒有 matches 時依序補 resumes 與 recall
    const fallback = nudgesOf({ ...raw, matches: [] }, new Set(['T-rec']), TODAY)
    expect(fallback.map((n) => n.name)).toEqual(['北段案件', '年底盤點'])
    expect(fallback[1]!.star).toBe('T-rec')
    expect(nudgesOf(null, new Set(), TODAY)).toEqual([])
  })
})

describe('reportOf', () => {
  it('依標題切段並去 markdown；過期不顯示；無標題單段「內容」；不含 createdAt', () => {
    const reports: Report[] = [
      { key: 'tomorrow', title: '舊報告', date: '2026-12-19', bodyMd: '## 舊的\n- 不該出現', createdAt: '2026-12-18T21:00:00Z' },
      {
        key: 'tomorrow',
        title: '明日報告',
        date: '2026-12-21',
        bodyMd: '## **明天的重點**\n- 上午十點 `會勘`\n1. 下午送出 [結算表](https://example.com)\n\n### 天氣\n> 下午會下雨',
        createdAt: '2026-12-20T21:00:00Z',
      },
    ]
    const r = reportOf(reports, TODAY)!
    expect(r).toEqual({
      title: '明日報告',
      date: '2026-12-21',
      secs: [
        { t: '明天的重點', say: ['上午十點 會勘', '下午送出 結算表'] },
        { t: '天氣', say: ['下午會下雨'] },
      ],
    })
    expect(JSON.stringify(r)).not.toContain('createdAt')

    // 沒有標題時單一段「內容」
    const plain = reportOf([{ key: 'tomorrow', title: '', date: TODAY, bodyMd: '- 第一件\n- 第二件', createdAt: '2026-12-20T00:00:00Z' }], TODAY)!
    expect(plain.secs).toEqual([{ t: '內容', say: ['第一件', '第二件'] }])

    // 過期報告不顯示
    expect(reportOf([reports[0]!], TODAY)).toBeNull()
    expect(reportOf(null, TODAY)).toBeNull()
  })
})

describe('returnsOf / movesOf / ideaExtrasOf', () => {
  it('returnsOf 濾掉不存在的想法、剩不到兩站不放；movesOf 濾空引言', () => {
    const thought = {
      returns: [
        { name: '接成水流', note: '每次變大', chain: ['IDEA-0001', 'IDEA-0002', 'IDEA-9999'] },
        { name: '只剩一站', note: '不放', chain: ['IDEA-0001', 'IDEA-9999'] },
      ],
      moves: [
        { k: '先拿掉', d: '減到最少', q: [{ date: '2026-12-01', text: '拿掉按鈕有差嗎' }, { date: '2026-12-02', text: '' }] },
      ],
    } as unknown as ThoughtPayload
    expect(returnsOf(thought, new Set(['IDEA-0001', 'IDEA-0002']))).toEqual([
      { name: '接成水流', note: '每次變大', chain: ['IDEA-0001', 'IDEA-0002'] },
    ])
    expect(movesOf(thought)).toEqual([
      { k: '先拿掉', d: '減到最少', q: [{ date: '2026-12-01', text: '拿掉按鈕有差嗎' }] },
    ])
    expect(returnsOf(null)).toEqual([])
    expect(movesOf(null)).toEqual([])
  })

  it('ideaExtrasOf 接上想法庫欄位並補入 thought-context 沒有的想法（o 用 Z），不帶時間戳', () => {
    const base: SeaIdea[] = [
      { id: 'IDEA-0001', t: '樣品一頁', w: '先做小塊', o: 'A', b: 'open', d: '2026-11-01', f: ['IDEA-0000'] },
    ]
    const board: IdeasData = {
      available: true,
      generatedAt: '2026-12-20T05:00:00Z',
      receivedAt: '2026-12-20T05:01:00Z',
      weakest: null,
      top: ['IDEA-0001'],
      weeks: [],
      mind: null,
      mindShadow: [],
      ideas: [
        {
          id: 'IDEA-0001',
          title: '樣品一頁',
          category: '工具',
          dimension: null,
          source: null,
          why: '先驗證再擴大',
          value: 4,
          effort: 2,
          status: 'doing',
          bornAt: '2026-11-01',
          lastMentioned: '2026-12-10',
          mentions: 3,
          backfill: false,
          days: ['2026-11-01'],
          history: [
            { status: 'doing', at: '2026-12-01T10:00:00Z' },
            { status: 'new', at: '2026-11-01' },
          ],
          score: 82.5,
          scoreWhy: [],
          weakBoost: false,
          ...({ learned: '做完一頁就夠討論了' } as { learned: string }),
        },
        {
          id: 'IDEA-0002',
          title: '只有想法庫有的點子',
          category: null,
          dimension: null,
          source: null,
          why: '補齊來源',
          value: 3,
          effort: 1,
          status: 'done',
          bornAt: '2026-12-05',
          lastMentioned: '2026-12-12',
          mentions: 1,
          backfill: false,
          days: [],
          history: [{ status: 'done', at: '2026-12-12' }],
          score: null,
          scoreWhy: [],
          weakBoost: false,
        },
        {
          id: 'IDEA-0003',
          title: '壞出生日不補進來',
          category: null,
          dimension: null,
          source: null,
          why: null,
          value: null,
          effort: null,
          status: 'new',
          bornAt: 'not-a-date',
          lastMentioned: '2026-12-12',
          mentions: 1,
          backfill: false,
          days: [],
          history: [],
          score: null,
          scoreWhy: [],
          weakBoost: false,
        },
      ],
    }
    const out = ideaExtrasOf(base, board)
    expect(out).toHaveLength(2)
    expect(out[0]).toEqual({
      id: 'IDEA-0001',
      t: '樣品一頁',
      v: 4,
      e: 2,
      w: '先做小塊',
      o: 'A',
      b: 'open',
      d: '2026-11-01',
      f: ['IDEA-0000'],
      stage: '聚焦',
      st: 'doing',
      log: [{ d: '2026-11-01', s: '候選' }, { d: '2026-12-01', s: '聚焦' }],
      why: '先驗證再擴大',
      score: 82.5,
      learned: '做完一頁就夠討論了',
      mentions: 3,
      last: '2026-12-10',
    })
    expect(out[1]).toMatchObject({
      id: 'IDEA-0002',
      t: '只有想法庫有的點子',
      o: 'Z',
      b: 'land',
      d: '2026-12-05',
      stage: '已完成',
      log: [{ d: '2026-12-12', s: '已完成' }],
    })
    const json = JSON.stringify(out)
    expect(json).not.toContain('generatedAt')
    expect(json).not.toContain('receivedAt')
  })
})

describe('舊頁搬過來的內容', () => {
  const idea = (id: string) => ({ id, t: id, w: '', o: 'Z', b: 'open' as const, d: '2026-12-01' })
  it('想法關係：兩端都掛、否決過的不放、對不到的不放', () => {
    const link = (id: string, a: string, b: string) => ({ id, a, b, kind: 'grow' as const, text: '接著做', src: 'ai' as const, status: 'proposed' as const })
    const map = { threads: [], places: new Map<string, string>(), links: [link('R-1', 'A', 'B'), link('R-2', 'A', 'C'), link('R-3', 'A', 'X')] }
    const [a, b, c] = ideaRelsOf([idea('A'), idea('B'), idea('C')], map, [{ id: 1, itemId: 'R-2', verdict: 'no' }])
    expect(a!.rel).toEqual([{ link: 'R-1', k: '接續', id: 'B', text: '接著做', ai: true }])
    expect(b!.rel?.[0]).toMatchObject({ id: 'A', k: '來自' })
    expect(c!.rel).toBeUndefined()
  })
  it('落地統計、公開作品、想傳遞的話；空資料什麼都不出現', () => {
    expect(thoughtMovesOf(null, null)).toEqual([])
    const p: ThoughtPayload = {
      generatedAt: 'g', updatedAt: 'u', trackSince: '2026-10-01', sources: [{ k: 'A', name: '自己用得不順', d: '' }],
      kpi: { ideas: 10, land: 4, medianDays: 3, sameDay: 2, within5Pct: 60 }, byOrigin: [{ k: 'A', total: 10, land: 4, drop: 1, open: 5, rate: 40 }], byEffort: [], months: [], ideas: [], returns: [], moves: [],
      repos: [{ name: 'fake-tool', date: '2026-11-01', d: '單檔小工具', to: '同行' }],
      claims: [{ id: 'c1', text: '一', ev: 'e', link: 's1' }, { id: 'c2', text: '二', ev: 'e', link: 's1' }],
    }
    const m = thoughtMovesOf(p, [{ id: 1, claimId: 'c1', verdict: 'yes' }])
    expect(m.map((x) => x.k)).toEqual(['哪些會做成', '留給別人的', '想傳遞的'])
    expect(m[2]!.pages!.map((g) => [g.t, g.claims!.map((c) => c.id)])).toEqual([['等你看', ['c2']], ['收下的', ['c1']]])
    expect(JSON.stringify(m)).not.toContain('"g"')
  })
})

it('明日報告：實際格式（表情符號當段名、第一行是大標）也要分段', () => {
  const bodyMd = '🌙 明日報告 2026-12-21（週一）\n\n📋 明日優先處理（最多 3 項）\n1. 訂房｜旅遊｜到期 12/25\n為什麼優先：前置。\n\n📊 專案鬆緊程度分析\n**都還好**。\n\n⚠️ 系統狀態\n所有排程正常。'
  const r = reportOf([{ key: 'tomorrow', title: '明日報告', date: '2026-12-21', bodyMd, createdAt: 't' }], TODAY)!
  expect(r.secs).toEqual([
    { t: '明日優先處理', say: ['訂房｜旅遊｜到期 12/25', '為什麼優先：前置。'] },
    { t: '專案鬆緊程度分析', say: ['都還好。'] },
    { t: '系統狀態', say: ['所有排程正常。'] },
  ])
})

it('判過的提案帶著結果；別面的同號提案不算', () => {
  const f = (votes: Array<{ id: number; faceId: string; proposalId: string; verdict: 'yes' | 'no' }>) => heartOf({ insights: sampleInsights, principles: samplePrinciples, views: sampleViews, weave: null, viewVotes: votes })!.faces[0]!.proposal
  expect(f([{ id: 1, faceId: 'V1', proposalId: 'prop0001', verdict: 'no' }])).toMatchObject({ v: 'no' })
  expect(f([{ id: 1, faceId: 'V9', proposalId: 'prop0001', verdict: 'no' }])).not.toHaveProperty('v')
})
