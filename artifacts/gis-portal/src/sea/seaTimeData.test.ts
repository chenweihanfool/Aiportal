import { describe, expect, it } from 'vitest'
import type { TasksDone } from '../milestones'
import { filterCommands } from '../omniSearchModel'
import type { HappinessHistoryPoint } from '../portalApi'
import { FEED_DEST } from '../pushHealthModel'
import type { CalendarFeed } from '../pushTriggers'
import type { GanttData } from '../taskGanttModel'
import type { TimelineDetail, TimelineItem } from '../timelineApi'
import { aheadSummary, buildAheadThings } from './ahead.js'
import { assembleSeaPeriodDetail } from './seaApi'
import type { SeaPeriodItem, SeaPeriods, SeaVoyage, SeaWorldData } from './seaData'
import { canonicalSeaTimeHash, isLegacyTimelineHash, isSeaHash, normalizePeriodKey } from './seaRoute'
import {
  applyHappinessScores,
  buildDayStops,
  buildPeriodStops,
  buildRawSectionStops,
  buildNotedStops,
  buildOwnStops,
  OWN_SAY,
  buildSeaPeriodsFromLists,
  buildSeaPlan,
  cleanPeriodSummary,
  groupAheadForText,
  hasSubstantiveText,
  initialPeriodsFromSeaWorld,
  isoWeekRange,
  periodHeadline,
  pickBriefSentences,
  shortSeaHeadline,
  stripHtmlComments,
  stripLeadingTime,
  stripTableSerial,
  taipeiToday,
} from './seaTimeData'
import { formatPeriodSeaText, scoreVisual, timeRiverSummary } from './timeRiver.js'

const VOYAGES: SeaVoyage[] = [
  {
    name: '北岸圖層更新案',
    harbour: 'map',
    also: [],
    legs: [{ stop: 'map/do', items: [{ d: '2026-12-25', t: '核對圖層邊界' }] }],
    events: 1,
    ref: 0,
    undated: 0,
    from: '2026-12-20',
    to: '2026-12-25',
    at: 'map/do',
  },
]

describe('舊網址對照與別名正規化', () => {
  it('涵蓋 #past/timeline、#graph/timeline、#sea/days、#time 所有層級與別名', () => {
    const cases: Array<[string, string | null]> = [
      ['#past/timeline', '#time/day'],
      ['#past/timeline/', '#time/day'],
      ['#graph/timeline', '#time/day'],
      ['#graph/timeline/', '#time/day'],
      ['#past/timeline/day', '#time/day'],
      ['#graph/timeline/day/2026-12-25', '#time/day/2026-12-25'],
      ['#graph/timeline/day/2026-12-25?from=insight%2FI-1', '#time/day/2026-12-25'],
      ['#past/timeline/week', '#time/week'],
      ['#past/timeline/week/2026-W52', '#time/week/2026-W52'],
      ['#graph/timeline/week/2026-w5', '#time/week/2026-W05'],
      ['#past/timeline/week/2026-第5週', '#time/week/2026-W05'],
      ['#past/timeline/month', '#time/month'],
      ['#past/timeline/month/2026-12', '#time/month/2026-12'],
      ['#graph/timeline/month/2026-3', '#time/month/2026-03'],
      ['#past/timeline/quarter', '#time/quarter'],
      ['#past/timeline/quarter/2026-Q4', '#time/quarter/2026-Q4'],
      ['#graph/timeline/quarter/2026-q2', '#time/quarter/2026-Q2'],
      ['#past/timeline/year', '#time/year'],
      ['#past/timeline/year/2026', '#time/year/2026'],
      ['#graph/timeline/year/2026', '#time/year/2026'],
      ['#past/timeline/2026-12-25', '#time/day/2026-12-25'],
      ['#graph/timeline/2026-W52', '#time/week/2026-W52'],
      ['#sea/days', '#time/day'],
      ['#sea/days/2026-12-25', '#time/day/2026-12-25'],
      ['#sea/days/2026-第02週', '#time/week/2026-W02'],
      ['#sea/days/2026-12', '#time/month/2026-12'],
      ['#sea/days/2026-Q4', '#time/quarter/2026-Q4'],
      ['#sea/days/2026', '#time/year/2026'],
      ['#time/day', '#time/day'],
      ['#time/week/2026-第52週', '#time/week/2026-W52'],
      ['#ideas', null],
      ['#dossier/case/x', null],
      ['#sea/ahead', null],
      ['#isles', null],
    ]
    for (const [input, expected] of cases) {
      expect(canonicalSeaTimeHash(input)).toBe(expected)
    }
  })

  it('帶錨點或 ?stop= 參數時保留目標站別', () => {
    expect(canonicalSeaTimeHash('#past/timeline/day/2026-12-25#done')).toBe('#time/day/2026-12-25/done')
    expect(canonicalSeaTimeHash('#past/timeline/day/2026-12-25/trade')).toBe('#time/day/2026-12-25/trade')
    expect(canonicalSeaTimeHash('#graph/timeline/day/2026-12-25?stop=%E8%AE%80%E5%8E%9F%E6%96%87')).toBe('#time/day/2026-12-25/%E8%AE%80%E5%8E%9F%E6%96%87')
    expect(canonicalSeaTimeHash('#time/day/2026-12-25/2')).toBe('#time/day/2026-12-25/2')
  })

  it('舊時間軸網址視為海上路由', () => {
    expect(isLegacyTimelineHash('#past/timeline')).toBe(true)
    expect(isLegacyTimelineHash('#graph/timeline/day/2026-12-25?from=')).toBe(true)
    expect(isSeaHash('#past/timeline/week/2026-W52')).toBe(true)
    expect(isSeaHash('#graph/timeline')).toBe(true)
    expect(normalizePeriodKey('week', '2026-第9週')).toBe('2026-W09')
  })
})

describe('日期邊界（Asia/Taipei 與跨年 ISO 週）', () => {
  it('taipeiToday 依台北時區跨日（UTC+8）', () => {
    expect(taipeiToday(Date.parse('2026-12-25T15:59:59Z'))).toBe('2026-12-25')
    expect(taipeiToday(Date.parse('2026-12-25T16:00:00Z'))).toBe('2026-12-26')
    expect(taipeiToday(Date.parse('2026-12-31T16:30:00Z'))).toBe('2027-01-01')
  })

  it('isoWeekRange 正確處理跨年 ISO 週', () => {
    expect(isoWeekRange('2025-W01')).toEqual(['2024-12-30', '2025-01-05'])
    expect(isoWeekRange('2026-W53')).toEqual(['2026-12-28', '2027-01-03'])
    expect(isoWeekRange('2020-W53')).toEqual(['2020-12-28', '2021-01-03'])
    expect(isoWeekRange('2026-W00')).toBeNull()
    expect(isoWeekRange('2026-W54')).toBeNull()
  })
})

describe('時間光河資料組裝（不造假、無段落不造站、排除本人）', () => {
  it('initialPeriodsFromSeaWorld 立即組出初始 periods 且正規化週鍵', () => {
    const p = initialPeriodsFromSeaWorld({
      now: '2026-12-25',
      days: [{ id: '2026-12-25', t: '測試日報', full: '測試摘要', ph: ['測試'] }],
      weeks: [{ id: '2026-第52週', end: '2026-12-27', t: '年底週報', full: '週摘要' }],
      months: [{ id: '2026-12', end: '2026-12-25', t: '十二月', full: '月摘要' }],
    })
    expect(p.day?.[0]).toMatchObject({ id: '2026-12-25', label: '12-25', title: '測試日報' })
    expect(p.week?.[0]).toMatchObject({ id: '2026-W52', label: '第 52 週', start: '2026-12-21', end: '2026-12-27' })
    expect(p.month?.[0]).toMatchObject({ id: '2026-12', label: '12 月' })
  })

  it('buildSeaPeriodsFromLists 一律使用幸福指數（忽略 reportScore），有分數沒報告仍點燈、沒分數不點燈', () => {
    const dayItems: TimelineItem[] = [
      { level: 'day', periodKey: '2026-12-25', startDate: '2026-12-25', endDate: '2026-12-25', title: '有報告日', summary: '順利推進', hasReport: true, rangeInferred: false, periodNote: null, generation: 1, eventCount: 1, events: [], reportScore: { total: 14, parts: [] } },
      { level: 'day', periodKey: '2026-12-24', startDate: '2026-12-24', endDate: '2026-12-24', title: '', summary: '', hasReport: false, rangeInferred: false, periodNote: null, generation: null, eventCount: 0, events: [], reportScore: null },
      { level: 'day', periodKey: '2026-12-23', startDate: '2026-12-23', endDate: '2026-12-23', title: '另一天', summary: '穩定', hasReport: true, rangeInferred: false, periodNote: null, generation: 1, eventCount: 0, events: [], reportScore: { total: 12, parts: [] } },
      { level: 'day', periodKey: '2026-12-22', startDate: '2026-12-22', endDate: '2026-12-22', title: '', summary: '', hasReport: false, rangeInferred: false, periodNote: null, generation: null, eventCount: 0, events: [], reportScore: null },
    ]
    const weekItems: TimelineItem[] = [
      { level: 'week', periodKey: '2026-W52', startDate: '2026-12-21', endDate: '2026-12-27', title: '年底週', summary: '收束', hasReport: true, rangeInferred: false, periodNote: null, generation: 1, eventCount: 0, events: [], reportScore: null },
    ]
    const history: HappinessHistoryPoint[] = [
      { date: '2026-12-25', finalScore: 84, displayedScore: 84, weakestComponent: null },
      { date: '2026-12-24', finalScore: 72, displayedScore: 72, weakestComponent: null },
      { date: '2026-12-23', finalScore: 76, displayedScore: 76, weakestComponent: null },
      // 2026-12-22 故意沒有幸福分數
    ]
    const res = buildSeaPeriodsFromLists({ day: dayItems, week: weekItems }, null, history, '2026-12-25')
    // 絕不拿 reportScore (14/12)，改用 displayedScore (84/72/76)
    expect(res.day?.[0]?.score).toBe(84)
    expect(res.day?.[1]).toMatchObject({ id: '2026-12-24', missing: true, title: '', score: 72 })
    expect(res.day?.[2]?.score).toBe(76)
    expect(res.day?.[3]).toMatchObject({ id: '2026-12-22', missing: true, score: null })
    // 有分數但沒報告照樣有燈，河上不放「沒有報告」字；沒分數不點燈
    expect(scoreVisual(res.day![1]!).lamp).toBeGreaterThan(0)
    expect(formatPeriodSeaText(res.day![1]!)).toBe('')
    expect(scoreVisual(res.day![3]!).lamp).toBe(0)
    // 週均分 = round((84 + 72 + 76) / 3) = 77
    expect(res.week?.[0]?.score).toBe(77)
    // 副標寫「幸福指數平均」，且 12-22 在最早有報告日 (12-23) 之前不計入「沒有報告」
    const daySub = timeRiverSummary(res, 'day')
    expect(daySub).toContain('幸福指數平均 77')
    expect(daySub).toContain('1 天沒有報告')
    expect(daySub).not.toContain('2 天沒有報告')
  })

  it('沒有日報但有日記原文：列得出來，照原文一段一站，AI 寫的另外標明', () => {
    const item = { level: 'day' as const, periodKey: '2019-09-02', startDate: '2019-09-02', endDate: '2019-09-02', title: '2019-09-02', summary: '', hasReport: false, rangeInferred: false, periodNote: null, generation: null, eventCount: 0, events: [], reportScore: null, diaryTitle: '第一篇日記' }
    const res = buildSeaPeriodsFromLists({ day: [item, { ...item, periodKey: '2026-12-24', startDate: '2026-12-24', endDate: '2026-12-24' }] }, null, null, '2026-12-24')
    expect(res.day?.find((d) => d.id === '2019-09-02')).toMatchObject({ noted: true, missing: false, title: '第一篇日記', summary: OWN_SAY, label: '2019-09-02' })
    expect(res.day?.find((d) => d.id === '2026-12-24')?.noted).toBeUndefined()
    const stops = buildOwnStops({ ...item, bodyMd: '', children: [], diary: { truncated: true, parts: [{ t: '第一篇日記', say: ['同一句', '同一句'], pics: ['附件/logseq/a.jpg'], links: [{ t: '醫院', href: 'https://example.com/' }, { t: '壞', href: 'javascript:1' }] }, { t: '當天 AI 寫的', say: ['很棒'], pics: [], links: [], ai: true }] } })
    expect(stops).toEqual([
      { id: 'own-0', chapter: '當時寫的', title: '第一篇日記', d: '2019-09-02', own: true, say: ['同一句', '同一句'], pics: ['附件/logseq/a.jpg'], links: [{ t: '醫院 ↗', href: 'https://example.com/' }] },
      { id: 'own-1', chapter: '當天 AI 寫的', title: '當天 AI 寫的', d: '2019-09-02', own: true, say: ['很棒', '（這天寫得太長，後面的沒有收進來）'] },
    ])
  })

  it('沒有日報但有記事的日子讀得到那幾件；今天還沒寫日報不算', () => {
    const ev = (id: string, title: string) => ({ id, title, createdAt: null })
    const day = (d: string, o: Partial<TimelineItem> = {}): TimelineItem => ({ level: 'day', periodKey: d, startDate: d, endDate: d, title: d, summary: '', hasReport: false, rangeInferred: false, periodNote: null, generation: null, eventCount: o.events?.length ?? 0, events: [], reportScore: null, ...o })
    const old = day('2011-12-15', { events: [ev('b', '領到證書'), ev('a', '**報名**考試')], eventCount: 2 })
    const res = buildSeaPeriodsFromLists({ day: [day('2026-12-25', { events: [ev('c', '開會')] }), day('2026-12-24', { hasReport: true, title: '有報告日' }), old] }, null, [], '2026-12-25')
    expect(res.day?.[0]).toMatchObject({ missing: true })
    expect(res.day?.[2]).toMatchObject({ id: '2011-12-15', label: '2011-12-15', missing: false, noted: true, title: '領到證書 等 2 件', summary: '這天沒有日報，記下了 2 件事。' })
    expect(timeRiverSummary(res, 'day')).toContain('走得到 2011 年 12 月，1 天有日報')
    const jan = buildSeaPeriodsFromLists({ day: [day('2027-01-02', { events: [ev('d', '記事')] }), day('2027-01-01', { events: [ev('e', '記事')] })] }, null, [], '2027-01-03')
    expect(JSON.stringify(jan.month?.[0])).not.toContain('天日報紀錄') // 只有記事的日子不算日報
    const stops = buildNotedStops({ ...old, bodyMd: '', children: [] })
    expect(stops.map((x) => [x.title, x.say[0], x.links?.[0]?.to])).toEqual([['報名考試', '報名考試', `#sea/find/${encodeURIComponent('**報名**考試')}/~event/event-a`], ['領到證書', '領到證書', `#sea/find/${encodeURIComponent('領到證書')}/~event/event-b`]])
  })

  it('缺目前月份與第 4 季時自動用現有日子合成，並於副標誠實說明', () => {
    const dayItems: TimelineItem[] = [
      { level: 'day', periodKey: '2026-12-25', startDate: '2026-12-25', endDate: '2026-12-25', title: '核對圖層', summary: '完成核對。', hasReport: true, rangeInferred: false, periodNote: null, generation: 1, eventCount: 0, events: [], reportScore: null },
    ]
    const monthItems: TimelineItem[] = [
      { level: 'month', periodKey: '2026-11', startDate: '2026-11-01', endDate: '2026-11-30', title: '十一月節奏穩定', summary: '穩定推進。', hasReport: true, rangeInferred: false, periodNote: null, generation: 1, eventCount: 0, events: [], reportScore: null },
    ]
    const quarterItems: TimelineItem[] = [
      { level: 'quarter', periodKey: '2026-Q3', startDate: '2026-07-01', endDate: '2026-09-30', title: '第三季打底', summary: '打底完成。', hasReport: true, rangeInferred: false, periodNote: null, generation: 1, eventCount: 0, events: [], reportScore: null },
    ]
    const history: HappinessHistoryPoint[] = [
      { date: '2026-12-25', finalScore: 82, displayedScore: 82, weakestComponent: null },
      { date: '2026-11-15', finalScore: 76, displayedScore: 76, weakestComponent: null },
      { date: '2026-11-10', finalScore: 74, displayedScore: 74, weakestComponent: null },
    ]
    const res = buildSeaPeriodsFromLists({ day: dayItems, month: monthItems, quarter: quarterItems }, null, history, '2026-12-25')
    expect(res.month?.[0]).toMatchObject({ id: '2026-12', label: '12 月', noReportYet: true, score: 82 })
    expect(res.month?.[0]?.stops?.length).toBe(1)
    expect(res.quarter?.[0]).toMatchObject({ id: '2026-Q4', label: '第 4 季', noReportYet: true })
    expect(timeRiverSummary(res, 'month')).toContain('12 月還沒有月報')
    expect(timeRiverSummary(res, 'quarter')).toContain('第 4 季還沒有季報')
    // applyHappinessScores 套用 365 天背景資料
    const updated = applyHappinessScores(res, [...history, { date: '2026-08-01', finalScore: 80, displayedScore: 80, weakestComponent: null }], '2026-12-25')
    expect(updated.dailyScores?.length).toBe(4)
  })

  it('buildDayStops 逐字取自報告、沒有的段落不造站、只在真有對應案件時畫連結', () => {
    const detail: TimelineDetail = {
      level: 'day',
      periodKey: '2026-12-25',
      startDate: '2026-12-25',
      endDate: '2026-12-25',
      title: '核對圖層的一天',
      summary: '核對完成',
      hasReport: true,
      rangeInferred: false,
      periodNote: null,
      generation: 1,
      eventCount: 0,
      events: [],
      reportScore: { total: 85, parts: [] },
      children: [],
      bodyMd: [
        '## ⏱️ 當日事件',
        '- 上午｜工作：處理北岸圖層更新案的邊界比對。',
        '- 晚上｜生活：去河堤慢跑五公里。',
        '## ✨ 靈光一閃',
        '同一道水流把過去和未來連在一起。',
      ].join('\n'),
    }
    const tasksDone: TasksDone = {
      computedAt: '2026-12-25T10:00:00Z',
      since: '2026-01-01',
      byDate: { '2026-12-25': 2 },
      titlesByDate: { '2026-12-25': ['核對圖層座標', '寄出協調信'] },
    }
    const stops = buildDayStops(detail, { today: '2026-12-25', tasksDone, voyages: VOYAGES })
    // 沒有取捨、懸著的事、段子 → 不造站
    expect(stops.some((s) => s.chapter === '取捨')).toBe(false)
    expect(stops.some((s) => s.chapter === '懸著的事')).toBe(false)
    expect(stops.some((s) => s.chapter === '小插曲')).toBe(false)
    // 第一個時段提到北岸圖層更新案 → 有真案件連結；慢跑沒有 → 不造連結
    const dayStops = stops.filter((s) => s.chapter === '這一天')
    expect(dayStops).toHaveLength(2)
    expect(dayStops[0]!.say[0]).toContain('北岸圖層更新案')
    expect(dayStops[0]!.links?.[0]?.to).toBe(`#case/${encodeURIComponent('北岸圖層更新案')}/0`)
    expect(dayStops[1]!.links).toBeUndefined()
    // 做完的事存在；兩段原文都已各自成站，不再於「讀原文」重複
    expect(stops.find((s) => s.chapter === '做完的事')?.say).toEqual(['核對圖層座標', '寄出協調信'])
    expect(stops.some((s) => s.chapter === '讀原文')).toBe(false)
    expect(stops.filter((s) => s.title === '當日事件')).toHaveLength(1)
    expect(stops.filter((s) => s.title === '靈光一閃')).toHaveLength(1)
  })

  it('併段不漏備註與 ⚠️ 行；標題帶括號、同名兩段、占位段都只成一站；舊站 id 仍留別名', () => {
    const day = (bodyMd: string) => buildDayStops({
      level: 'day', periodKey: '2026-12-25', startDate: '2026-12-25', endDate: '2026-12-25', title: '', summary: '',
      hasReport: true, rangeInferred: false, periodNote: null, generation: 3, eventCount: 0, events: [], reportScore: null, children: [], bodyMd,
    }, { today: '2026-12-25' })
    const a = day([
      '### ✨ 靈光一閃（實驗）', '把工具箱分層擺放。', '- 第一步｜ ⚠️ 明天先戴手套', '- 備註：記得貼上尺寸',
      '### 💭 靈魂一問（自省）', '為什麼總是最後才收？', '### 😄 每日段子', '螺絲說它很鬆。',
    ].join('\n'))
    expect(a.map((s) => s.id).filter((id) => /^(?:spark|question|joke|raw)/.test(id))).toEqual(['spark', 'question', 'joke'])
    const spark = a.find((s) => s.id === 'spark')!
    expect(spark.say.join('\n')).toMatch(/分層擺放[\s\S]*先戴手套[\s\S]*記得貼上尺寸/)
    expect(spark.aliases).toEqual(['raw-0'])

    const b = day('### ✨ 靈光一閃\n（無）\n### ✨ 靈光一閃\n把陽台拍成影片。\n- 第一步｜貼一個記號\n### 其他\n別的事情。')
    const sparks = b.filter((s) => s.title.includes('靈光一閃'))
    expect(sparks).toHaveLength(1)
    expect(sparks[0]!.say.join('\n')).toContain('貼一個記號')

    const c = day('### 💭 靈魂一問\n為什麼總是最後才收？\n### 其他\n別的事情。')
    expect(c.find((s) => s.id === 'question')?.aliases).toEqual(['spark', 'raw-0'])

    // 少見寫法也一行都不能漏：同名段只剩備註、標題同時提到兩段、內文引用「日報｜」
    for (const [md, keep] of [
      ['### ✨ 靈光一閃\n分層擺放。\n### ✨ 靈光一閃\n- 備註：用防水貼紙\n- 第一步｜ ⚠️ 先戴手套', ['分層擺放', '用防水貼紙', '先戴手套']],
      ['### ✨ 靈光一閃\n- 備註：尚未定案\n### ✨ 靈光一閃\n改用標籤。', ['尚未定案', '改用標籤']],
      ['### 💬 留下的一句\n先求對，再求快。\n### ✨ 靈光一閃（含留下的一句）\n分層擺放。', ['先求對，再求快', '分層擺放']],
      ['### ✨ 靈光一閃：留下的一句\n分層擺放。\n### 💬 留下的一句\n先求對。', ['先求對', '分層擺放']],
      ['### 📝 靈光一閃總結\n今天很順。\n### ✨ 靈光一閃\n分層擺放。\n- 第一步｜參考日報｜2026-12-20 的清單', ['今天很順', '分層擺放', '2026-12-20 的清單']],
    ] as Array<[string, string[]]>) {
      const text = day(md).flatMap((s) => s.say).join('\n')
      for (const k of keep) expect(text).toContain(k)
    }
  })

  it('同時段同類別有兩件事：站名改用各自的內容，不出現兩個一樣的名字', () => {
    const stops = buildDayStops({
      level: 'day', periodKey: '2026-12-08', startDate: '2026-12-08', endDate: '2026-12-08', title: '', summary: '',
      hasReport: true, rangeInferred: false, periodNote: null, generation: 3, eventCount: 0, events: [], reportScore: null, children: [],
      bodyMd: '- 📝 當日總結：忙了一天。\n  - 下午｜內業｜整理虛構清冊\n  - 下午｜內業｜核對虛構圖層\n  - 晚上｜生活｜散步\n\n- ⚡ 狀態與決策：先收尾再開新的。\n\n- 😄 當日段子：虛構段子一則。',
    }, { today: '2026-12-25' })
    expect(stops.filter((s) => s.chapter === '這一天').map((s) => s.title)).toEqual(['下午・整理虛構清冊', '下午・核對虛構圖層', '晚上・生活'])
  })

  it('日報同一段只成一站：同名段落併入前面的站並顯示全文，其餘段落留在讀原文', () => {
    const stops = buildDayStops({
      level: 'day', periodKey: '2026-12-25', startDate: '2026-12-25', endDate: '2026-12-25', title: '', summary: '',
      hasReport: true, rangeInferred: false, periodNote: null, generation: 3, eventCount: 0, events: [], reportScore: null, children: [],
      bodyMd: [
        '- 📝 當日總結：他把虛構圖層核對完。',
        '  - 早上｜內業｜核對虛構圖層',
        '',
        '- 💬 留下的一句：「花盆不要排成一排」',
        '',
        '- ✨ 靈光一閃：把陽台每週同一角度拍一張。',
        '  - 第一步｜今晚在欄杆貼一個拍照記號',
        '',
        '- 😄 當日段子：花盆說「我不是賣場的」。',
      ].join('\n'),
    }, { today: '2026-12-25' })
    const titles = stops.map((s) => s.title)
    expect(new Set(titles).size).toBe(titles.length)
    const spark = stops.find((s) => s.title === '靈光一閃')!
    expect(spark).toMatchObject({ id: 'spark', chapter: '靈光', full: true })
    expect(spark.say.join('\n')).toContain('把陽台每週同一角度拍一張。')
    expect(spark.say.join('\n')).toContain('今晚在欄杆貼一個拍照記號')
    expect(spark.say.join('\n')).not.toContain('花盆')
    expect(stops.find((s) => s.title === '留下的一句')?.say).toEqual(['「花盆不要排成一排」'])
    expect(stops.find((s) => s.title === '當日段子')?.chapter).toBe('小插曲')
    expect(stops.filter((s) => s.chapter === '讀原文').map((s) => s.title)).toEqual(['當日總結'])
  })

  it('buildPeriodStops 排除使用者本人，不列為人物', () => {
    const detail: TimelineDetail = {
      level: 'week',
      periodKey: '2026-W52',
      startDate: '2026-12-21',
      endDate: '2026-12-27',
      title: '收斂的一週',
      summary: '把專案收尾',
      hasReport: true,
      rangeInferred: false,
      periodNote: null,
      generation: 1,
      eventCount: 0,
      events: [],
      reportScore: null,
      children: [],
      bodyMd: [
        '## 🤝 人事協同',
        '- **我**',
        '  - 協同觀察：本人全程參與。',
        '- **虛構同事甲**',
        '  - 協同觀察：協助確認北岸圖層更新案進度。',
      ].join('\n'),
    }
    const stops = buildPeriodStops('week', detail, {
      today: '2026-12-25',
      people: [{ id: '虛構同事甲' }],
      voyages: VOYAGES,
    })
    const personStops = stops.filter((s) => s.chapter === '人')
    expect(personStops.map((s) => s.title)).toEqual(['虛構同事甲'])
    expect(personStops[0]!.links?.[0]?.to).toBe(`#sea/people/${encodeURIComponent('虛構同事甲')}`)
  })

  it('buildRawSectionStops 同一段落併成一站多句，絕不另立「續 2」「續 3」站', () => {
    const md = '## 🧭 第一節\n甲句\n乙句\n丙句\n丁句\n戊句\n## 第二節\n己句'
    const stops = buildRawSectionStops(md, '2026-12-25')
    expect(stops).toHaveLength(2)
    expect(stops[0]!.title).toBe('第一節')
    expect(stops[0]!.say).toHaveLength(5)
    expect(stops[1]!.title).toBe('第二節')
    expect(stops.some((s) => /（續/.test(s.title))).toBe(false)
  })

  it('buildPeriodStops 週裡每天有內容短標、不留純時間與 emoji 檔頭、轉折站名取自內容', () => {
    const detail: TimelineDetail = {
      level: 'week',
      periodKey: '2026-W51',
      startDate: '2026-12-14',
      endDate: '2026-12-20',
      title: '收斂節奏的一週',
      summary: '整理主線。',
      hasReport: true,
      rangeInferred: false,
      periodNote: null,
      generation: 1,
      eventCount: 0,
      events: [],
      reportScore: null,
      children: [],
      bodyMd: [
        '## 本週逐日',
        '- 12/15：早上 08:03 核對圖層清單。',
        '- 12/17：完成外業點位複查。',
        '## 關鍵轉折',
        '- 決定把支線工項延後到下個月處理。',
        '- 改用自動化腳本取代手動彙整。',
        '- 確認跨單位資料格式統一。',
      ].join('\n'),
    }
    const stops = buildPeriodStops('week', detail, {
      today: '2026-12-25',
      children: [
        { level: 'day', periodKey: '2026-12-15', startDate: '2026-12-15', endDate: '2026-12-15', title: '早上 08:03 核對圖層清單', summary: '核對完成', hasReport: true },
        { level: 'day', periodKey: '2026-12-17', startDate: '2026-12-17', endDate: '2026-12-17', title: '', summary: '完成外業點位複查', hasReport: true },
      ],
    })
    const phases = stops.filter((s) => s.chapter === '每一天')
    for (const ph of phases) {
      expect(ph.title).not.toMatch(/早上|08:03|🗓/)
      expect(ph.title).not.toMatch(/^\d{1,2}\s*月\s*\d{1,2}\s*日$/)
    }
    const turns = stops.filter((s) => s.chapter === '轉折')
    if (turns.length >= 2) {
      expect(new Set(turns.map((t) => t.title)).size).toBe(turns.length)
      expect(turns.every((t) => t.title !== '轉折')).toBe(true)
    }
  })
})

describe('標題清理 periodHeadline、shortSeaHeadline、pickBriefSentences（虛構資料涵蓋所有壞例子）', () => {
  it('去掉開頭 >、#、emoji、markdown，略過檔頭與資料範圍警語，優先找重點段落第一句', () => {
    // 去掉開頭 > 與 markdown
    expect(periodHeadline('year', {
      periodKey: '2026',
      title: '> **在系統化整理中建立穩定節奏**，把重心收斂回主線。',
    })).toBe('在系統化整理中建立穩定節奏，把重心收斂回主線。')

    // 去掉開頭 # 與 emoji
    expect(periodHeadline('month', {
      periodKey: '2026-09',
      title: '# 📌 九月是減法落地的起點',
    })).toBe('九月是減法落地的起點')

    // 檔頭（「季報｜2026 年 Q3（…）」）不能當標題，往後找「季度主題」第一句（逐字取自原文）
    expect(periodHeadline('quarter', {
      periodKey: '2026-Q3',
      title: '🗓️ 季報｜2026 年 Q3（7 月 — 9 月）',
      bodyMd: [
        '# 🗓️ 季報｜2026 年 Q3（7 月 — 9 月）',
        '> ⚠️ 資料範圍：本季部分週次缺紀錄',
        '## 季度主題',
        '從多線並進轉為單點收斂。其餘支線暫緩。',
      ].join('\n'),
    })).toBe('從多線並進轉為單點收斂。')

    // 優先「終極濃縮一句話」段落
    expect(periodHeadline('week', {
      periodKey: '2026-W40',
      title: '週報｜2026-W40',
      bodyMd: [
        '## 其他雜記',
        '這週天氣不錯。',
        '## 終極濃縮一句話',
        '把零散流程收攏成同一條主幹。',
      ].join('\n'),
    })).toBe('把零散流程收攏成同一條主幹。')

    // 「月報 2026-06」與「⚠️ 資料範圍」警語不能當標題；真的找不到只寫「第 2 季」不加字
    expect(periodHeadline('quarter', {
      periodKey: '2026-Q2',
      title: '⚠️ 資料範圍：僅含五六兩月',
      summary: '資料範圍：僅含五六兩月',
    })).toBe('第 2 季')
    expect(periodHeadline('month', {
      periodKey: '2026-06',
      title: '月報 2026-06',
      summary: '⚠️ 資料範圍：缺前兩週',
    })).toBe('6 月')

    // 日報開頭純時間字樣剝除，取時間後面的事
    expect(periodHeadline('day', {
      periodKey: '2026-12-22',
      title: '早上 08:03 整理專案進度表',
    })).toBe('整理專案進度表')
    expect(stripLeadingTime('早上 08:03')).toBe('')
    expect(stripLeadingTime('早上')).toBe('')
  })

  it('shortSeaHeadline 取到第一個標點、上限 16 字、超過才加「…」、不停在半句或未關閉引號', () => {
    // 16 字內有標點：取到第一個標點，不加「…」
    expect(shortSeaHeadline('九月是減法落地，十月開始收尾。', 16)).toBe('九月是減法落地')
    // 超過 16 字：加「…」且不超過 16 字
    const longRes = shortSeaHeadline('這是超過十六個字而且沒有任何標點符號的虛構長句子測試', 16)
    expect(longRes.endsWith('…')).toBe(true)
    expect([...longRes].length).toBeLessThanOrEqual(16)
    // 不可停在「在」「是」「把」這種半句
    const half1 = shortSeaHeadline('北岸圖層更新案與南區專案同時在年底前完成驗收', 16)
    expect(half1).not.toMatch(/[在是把將被讓的]…$/)
    const half2 = shortSeaHeadline('十一月把所有外業與內業的流程全部重新整理', 16)
    expect(half2).not.toMatch(/[在是把將被讓的]…$/)
    // 不可停在未關閉的引號
    const quoted = shortSeaHeadline('十一月是「判斷權大規模讓渡與重新分工」的一個月', 16)
    const openCount = (quoted.match(/「/g) ?? []).length
    const closeCount = (quoted.match(/」/g) ?? []).length
    expect(openCount).toBe(closeCount)
  })

  it('pickBriefSentences 只取 1 到 2 句完整句子，絕不在句中腰斬', () => {
    const res = pickBriefSentences([
      '第一句交代核心進度。第二句補充後續安排。第三句應留到讀原文再看。',
    ], 2, 100)
    expect(res).toEqual(['第一句交代核心進度。', '第二句補充後續安排。'])
    // 第一句很長時仍保留完整第一句（不在句中斷），不再加第二句
    const longOne = pickBriefSentences([
      '這是一段特別長但是必須完整保留到句號為止的虛構測試句子，用來確認不會在句中切斷。第二句不應出現。',
    ], 2, 30)
    expect(longOne).toHaveLength(1)
    expect(longOne[0]!.endsWith('。')).toBe(true)
  })
})

describe('往前航道組裝、計數與邊界', () => {
  const baseGantt: GanttData = {
    computedAt: '2026-12-25T09:00:00+08:00',
    baseUrl: 'https://tasks.example.test',
    doneDays: 30,
    undatedOpen: 4,
    truncated: 2,
    projects: [{ id: 1, title: '圖台專案', color: '#6ec3f0' }],
    tasks: [
      { id: 10, title: '逾期項目', projectId: 1, start: '2026-12-18', end: null, due: '2026-12-22', done: false, doneAt: null, priority: 2, percentDone: 50 },
      // 起訖顛倒
      { id: 11, title: '北岸圖層更新案核章', projectId: 1, start: '2026-12-30', end: null, due: '2026-12-27', done: false, doneAt: null, priority: 1, percentDone: 20 },
      // 無期限
      { id: 12, title: '沒有日期的項目', projectId: 1, start: null, end: null, due: null, done: false, doneAt: null, priority: 0, percentDone: 0 },
      // 超過 7 天
      { id: 13, title: '遠期項目超長標題測試一二三四五六七八九十甲乙丙丁戊己庚辛', projectId: 1, start: '2027-01-05', end: null, due: '2027-01-10', done: false, doneAt: null, priority: 0, percentDone: 0 },
    ],
  }

  it('起訖顛倒自動對調、無期限不畫、只在有對應案件時畫 case、誠實帶出 undatedOpen 與 truncated', () => {
    const calToday: CalendarFeed = {
      computedAt: '2026-12-25T08:00:00+08:00',
      date: '2026-12-25',
      events: [
        { start: '2026-12-25T09:30:00+08:00', end: '2026-12-25T10:30:00+08:00', allDay: false, title: '虛構晨會', location: '會議室' },
        { start: '2026-12-25', end: '', allDay: true, title: '全天里程碑', location: '' },
      ],
    }
    const plan = buildSeaPlan({ gantt: baseGantt, calendar: calToday, tasksDone: null, today: '2026-12-25', voyages: VOYAGES })!
    expect(plan.tasks).toHaveLength(3)
    const swapped = plan.tasks.find((t) => t.id === 't-11')!
    expect(swapped.start).toBe('2026-12-27')
    expect(swapped.due).toBe('2026-12-30')
    expect(swapped.case).toBe('北岸圖層更新案')
    expect(plan.tasks.find((t) => t.id === 't-10')!.case).toBeUndefined()
    expect(plan.todayEvents).toEqual([
      { id: 'cal-0', time: '09:30', title: '虛構晨會', place: '會議室' },
      { id: 'cal-1', time: '全天', title: '全天里程碑' },
    ])
    expect(plan.calendarNote).toBeUndefined()
    expect(plan.unscheduled).toBe(4)
    expect(plan.truncated).toBe(2)

    const summary = aheadSummary(plan, '2026-12-25')
    expect(summary).toContain('3 件排著')
    expect(summary).toContain('1 件晚了')
    expect(summary).toContain('7 天內到期 1 件')
    expect(summary).not.toContain('這週到期')
    expect(summary).toContain('還有 4 件沒排日期')
    expect(summary).toContain('另有 2 件超出上限未顯示')
  })

  it('行程資料日期不是今天就不畫，並在副標說明', () => {
    const staleCal: CalendarFeed = {
      computedAt: '2026-12-24T22:00:00+08:00',
      date: '2026-12-24',
      events: [{ start: '2026-12-24T10:00:00+08:00', end: '', allDay: false, title: '昨天的會', location: '' }],
    }
    const plan = buildSeaPlan({ gantt: null, calendar: staleCal, tasksDone: null, today: '2026-12-25' })!
    expect(plan.todayEvents).toEqual([])
    expect(plan.calendarNote).toContain('2026-12-24')
    const summary = aheadSummary(plan, '2026-12-25')
    expect(summary).toContain('目前沒有排定日期的任務')
    expect(summary).toContain('2026-12-24')
  })

  it('零任務與上百任務皆不拋錯且產生有效座標', () => {
    const emptyPlan = buildSeaPlan({
      gantt: { computedAt: '2026-12-25T09:00:00Z', baseUrl: '', doneDays: 30, projects: [], tasks: [], undatedOpen: 0, truncated: 0 },
      calendar: null,
      tasksDone: null,
      today: '2026-12-25',
    })!
    expect(aheadSummary(emptyPlan, '2026-12-25')).toBe('目前沒有排定日期的任務')
    const emptyBuilt = buildAheadThings({ now: '2026-12-25', plan: emptyPlan }, [-34, 84], (s: number) => [-40, 97 + s])
    expect(emptyBuilt.meta).not.toBeNull()

    const manyTasks = Array.from({ length: 120 }, (_, i) => ({
      id: i + 1,
      title: `壓力測試項目第 ${i + 1} 號附帶非常長的說明文字確認不會壞掉`,
      projectId: (i % 5) + 1,
      start: '2026-12-24',
      end: null,
      due: `2027-01-${String((i % 28) + 1).padStart(2, '0')}`,
      done: false,
      doneAt: null,
      priority: 1,
      percentDone: i % 100,
    }))
    const bigPlan = buildSeaPlan({
      gantt: {
        computedAt: '2026-12-25T09:00:00Z',
        baseUrl: 'https://tasks.example.test',
        doneDays: 30,
        projects: [1, 2, 3, 4, 5].map((id) => ({ id, title: `專案 ${id}`, color: null })),
        tasks: manyTasks,
        undatedOpen: 0,
        truncated: 0,
      },
      calendar: null,
      tasksDone: null,
      today: '2026-12-25',
    })!
    const built = buildAheadThings({ now: '2026-12-25', plan: bigPlan }, [-34, 84], (s: number) => [-40, 97 + s])
    expect(built.meta).not.toBeNull()
    expect(built.meta!.buoys).toHaveLength(120)
    expect(built.meta!.buoys.every((b: { x: number; z: number }) => Number.isFinite(b.x) && Number.isFinite(b.z))).toBe(true)
  })
})

describe('FEED_DEST 指向一片海新位置', () => {
  it('四種時間相關資料都指到海上新網址', () => {
    expect(FEED_DEST['hermes-timeline']).toEqual(['日子', '#time/day'])
    expect(FEED_DEST['feed-tasks-done']).toEqual(['日子', '#time/week'])
    expect(FEED_DEST['feed-vikunja-gantt']).toEqual(['往前', '#sea/ahead'])
    expect(FEED_DEST['feed-calendar-today']).toEqual(['往前', '#sea/ahead'])
  })
})

describe('擋上線與小問題回歸測試（皆以虛構資料驗證）', () => {
  it('擋上線 1：原始詳情在五層列表補齊後重組，站清單與直接用完整列表組裝完全相同，且 phase 站用穩定 id', () => {
    const world: SeaWorldData = { today: '2026-12-25', harbours: [], links: [], voyages: VOYAGES, visits: {} }
    const weekDetail: TimelineDetail = {
      level: 'week',
      periodKey: '2026-W52',
      startDate: '2026-12-21',
      endDate: '2026-12-27',
      hasReport: true,
      title: '核對北岸圖層並收尾',
      summary: '這週把圖層邊界補齊。',
      bodyMd: [
        '## 本週概覽',
        '這週把圖層邊界補齊。',
        '## 關鍵轉折',
        '- 2026-12-23 完成東側水線核對並確認座標一致。',
      ].join('\n'),
      events: [],
      reportScore: null,
    }
    const baseItem: SeaPeriodItem = {
      id: '2026-W52',
      level: 'week',
      label: '第 52 週',
      start: '2026-12-21',
      end: '2026-12-27',
      title: '核對北岸圖層並收尾',
      summary: '這週把圖層邊界補齊。',
      score: 78,
      missing: false,
      detailLoaded: false,
    }
    const partialPeriods: SeaPeriods = {
      day: [
        { id: '2026-12-21', level: 'day', label: '12-21', start: '2026-12-21', end: '2026-12-21', title: '整理草圖清單', summary: '上午完成草圖盤點。', score: 75, missing: false },
      ],
      week: [baseItem],
      month: [],
      quarter: [],
      year: [],
      dailyScores: [],
    }
    const fullPeriods: SeaPeriods = {
      day: [
        ...partialPeriods.day!,
        { id: '2026-12-22', level: 'day', label: '12-22', start: '2026-12-22', end: '2026-12-22', title: '實測水線誤差', summary: '實測東側水線誤差低於預期。', score: 82, missing: false },
      ],
      week: [baseItem],
      month: [],
      quarter: [],
      year: [],
      dailyScores: [],
    }

    const builtEarly = assembleSeaPeriodDetail('week', weekDetail, baseItem, { world, people: [], periods: partialPeriods, tasksDone: null })
    const rebuiltAfterLists = assembleSeaPeriodDetail('week', weekDetail, builtEarly, { world, people: [], periods: fullPeriods, tasksDone: null })
    const builtDirectWithFull = assembleSeaPeriodDetail('week', weekDetail, baseItem, { world, people: [], periods: fullPeriods, tasksDone: null })

    expect(builtEarly.stops!.length).toBeLessThan(builtDirectWithFull.stops!.length)
    expect(rebuiltAfterLists.stops).toEqual(builtDirectWithFull.stops)
    // phase 站使用穩定 id（含子期別日期，而非單純序號）
    const phaseIds = rebuiltAfterLists.stops!.filter((s) => s.chapter === '每一天').map((s) => s.id)
    expect(phaseIds).toContain('phase-2026-12-21')
    expect(phaseIds).toContain('phase-2026-12-22')
  })

  it('擋上線 3：無 WebGL 往前文字版正確分出逾期、今天行程、7 天內、之後、沒排日期', () => {
    const gantt: GanttData = {
      computedAt: '2026-12-25T09:00:00Z',
      baseUrl: 'https://tasks.example.test',
      doneDays: 30,
      undatedOpen: 3,
      truncated: 0,
      projects: [{ id: 1, title: '北岸整備', color: null }],
      tasks: [
        { id: 11, title: '補送過期勘查表', projectId: 1, start: null, end: null, due: '2026-12-22', done: false, doneAt: null, priority: 2, percentDone: 0 },
        { id: 26, title: '確認七日內圖層核章', projectId: 1, start: '2026-12-24', end: null, due: '2026-12-28', done: false, doneAt: null, priority: 1, percentDone: 40 },
        { id: 33, title: '下月年度檢核', projectId: 1, start: null, end: null, due: '2027-01-20', done: false, doneAt: null, priority: 1, percentDone: 0 },
      ],
    }
    const cal: CalendarFeed = {
      computedAt: '2026-12-25T08:00:00+08:00',
      date: '2026-12-25',
      events: [{ start: '2026-12-25T10:30:00+08:00', end: '', allDay: false, title: '北岸圖層審查會', location: '第三會議室' }],
    }
    const g = groupAheadForText({ gantt, calendar: cal, today: '2026-12-25' })
    expect(g.overdue.map((x) => x.id)).toEqual(['t-11'])
    expect(g.todayEvents.map((x) => x.title)).toEqual(['北岸圖層審查會'])
    expect(g.within7.map((x) => x.id)).toEqual(['t-26'])
    expect(g.later.map((x) => x.id)).toEqual(['t-33'])
    expect(g.undatedCount).toBe(3)
    expect(g.loadError).toBeNull()
  })

  it('擋上線 4：清掉垃圾站名／表格序號／檔頭內文／「第 4 季・目前有 10 月」，沒有實質內容就不造站', () => {
    expect(stripTableSerial('3：核對南岸界線')).toBe('核對南岸界線')
    expect(stripTableSerial('08:03 核對界線')).toBe('08:03 核對界線')
    expect(hasSubstantiveText('10')).toBe(false)
    expect(hasSubstantiveText('季報｜2026 年 Q3（資料範圍：7–9 月）')).toBe(false)

    const yearDetail: TimelineDetail = {
      level: 'year',
      periodKey: '2026',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      hasReport: true,
      title: '完成全區圖層整備',
      summary: '今年重心在建立穩定流程。',
      bodyMd: [
        '## 年度節奏',
        '- 10：',
        '- Q3：季報｜2026 年 Q3（資料範圍：7–9 月）',
        '## 關鍵轉折',
        '- 3：正式啟用新版邊界核對表。',
        '- 季報｜2026 年 Q3（資料範圍：7–9 月）',
      ].join('\n'),
      events: [],
      reportScore: null,
    }
    const stops = buildPeriodStops('year', yearDetail, {
      today: '2026-10-15',
      children: [
        {
          level: 'quarter',
          periodKey: '2026-Q4',
          startDate: '2026-10-01',
          endDate: '2026-10-15',
          title: '第 4 季還沒有季報',
          summary: '目前有 10 月 的紀錄，可先看現有月份。',
          hasReport: true,
          score: 80,
        },
      ],
    })
    // 標題只有「10」且無實質內文的站不可造
    expect(stops.some((s) => s.title === '10' || s.title.startsWith('10・'))).toBe(false)
    // 檔頭不可當非原文站的內文
    const nonRaw = stops.filter((s) => s.chapter !== '讀原文')
    expect(nonRaw.some((s) => s.say.some((line) => line.includes('季報｜2026 年 Q3')))).toBe(false)
    // 表格序號「3：」應去掉
    const turn = stops.find((s) => s.chapter === '轉折')
    expect(turn?.say[0]).toBe('正式啟用新版邊界核對表。')
    expect(turn?.title).not.toContain('3：')
    // 「第 4 季・目前有 10 月」不可出現
    expect(stops.some((s) => s.title.includes('目前有'))).toBe(false)
  })

  it('年報沒摘到句子的季，只要有季報可看就留站，四季不跳號', () => {
    const q = (n: number, title: string) => ({
      level: 'quarter' as const, periodKey: `2026-Q${n}`, startDate: `2026-${String(n * 3 - 2).padStart(2, '0')}-01`, endDate: `2026-${String(n * 3).padStart(2, '0')}-28`,
      title, summary: title, hasReport: true, score: 70,
    })
    const stops = buildPeriodStops('year', {
      level: 'year', periodKey: '2026', startDate: '2026-01-01', endDate: '2026-12-31', hasReport: true,
      title: '整備圖層的一年', summary: '整備圖層的一年。', bodyMd: '## 總結\n整備圖層的一年。', events: [], reportScore: null,
    }, {
      today: '2026-12-31',
      children: [q(1, '年初先盤點舊圖層。'), q(2, '⚠️ 資料範圍：缺四月'), q(3, '🗓️ 季報｜2026 年 Q3（7 月 — 9 月）'), q(4, '年底完成交付。')],
      knownPeriods: new Set([1, 2, 3, 4].map((n) => `quarter/2026-Q${n}`)),
    })
    const seasons = stops.filter((s) => s.id.startsWith('phase-'))
    expect(seasons.map((s) => s.links?.[0]?.to)).toEqual([1, 2, 3, 4].map((n) => `#time/quarter/2026-Q${n}`))
    expect(seasons[1]!.title).toBe('第 2 季')
  })

  it('擋上線 5：HTML 註解（含跨行）在組站前全部濾掉', () => {
    const md = [
      '<!-- 單行內部註解 -->',
      '## 本日摘要',
      '<!--',
      '跨行 scene v1 註解',
      '不該出現在海面上',
      '-->',
      '上午完成北岸圖層核對。',
    ].join('\n')
    expect(stripHtmlComments(md)).not.toContain('<!--')
    expect(stripHtmlComments(md)).not.toContain('scene v1')

    const rawStops = buildRawSectionStops(md, '2026-12-25')
    const allRawText = rawStops.flatMap((s) => [s.title, ...s.say]).join('\n')
    expect(allRawText).not.toContain('<!--')
    expect(allRawText).not.toContain('scene v1')
    expect(allRawText).toContain('上午完成北岸圖層核對。')

    const dayDetail: TimelineDetail = {
      level: 'day',
      periodKey: '2026-12-25',
      startDate: '2026-12-25',
      endDate: '2026-12-25',
      hasReport: true,
      title: '<!-- 註解 -->北岸圖層核對完成',
      summary: '<!-- 跨行\n註解 -->上午完成核對。',
      bodyMd: md,
      events: [],
      reportScore: null,
    }
    const dayStops = buildDayStops(dayDetail, { today: '2026-12-25' })
    const allDayText = dayStops.flatMap((s) => [s.title, ...s.say]).join('\n')
    expect(allDayText).not.toContain('<!--')
    expect(allDayText).not.toContain('scene v1')
    expect(periodHeadline('day', dayDetail)).toBe('北岸圖層核對完成')
  })

  it('小問題：甘特圖讀取失敗說「任務清單暫時讀不到」、裸 #time 落到 #time/day、表格轉欄名：值、人物案件限兩句、>時間軸指令', () => {
    // 1. 甘特圖失敗不可說「沒有任務」
    const failedPlan = buildSeaPlan({ gantt: null, calendar: null, tasksDone: null, today: '2026-12-25', ganttError: true })!
    expect(failedPlan).not.toBeNull()
    expect(aheadSummary(failedPlan, '2026-12-25')).toBe('任務清單暫時讀不到')
    expect(aheadSummary(failedPlan, '2026-12-25')).not.toContain('沒有')

    const failedFlat = groupAheadForText({ gantt: null, calendar: null, today: '2026-12-25', ganttError: true })
    expect(failedFlat.loadError).toBe('任務清單暫時讀不到')

    // 2. 裸 #time 視為海上路由並正規化到 #time/day
    expect(isSeaHash('#time')).toBe(true)
    expect(canonicalSeaTimeHash('#time')).toBe('#time/day')

    // 3. 讀原文 markdown 表格轉為逐列「欄名：值」短句，不顯示 |---|
    const tblMd = [
      '## 案件進度表',
      '| 序號 | 案名 | 狀態 |',
      '| --- | --- | --- |',
      '| 1 | 北岸圖層更新案 | 已完成初審 |',
      '| 2 | 南岸碼頭整修案 | 待補測量圖 |',
    ].join('\n')
    const tblStops = buildRawSectionStops(tblMd, '2026-12-25')
    expect(tblStops).toHaveLength(1)
    expect(tblStops[0]!.say.join('\n')).not.toContain('|---|')
    expect(tblStops[0]!.say[0]).toBe('案名：北岸圖層更新案；狀態：已完成初審')
    expect(tblStops[0]!.say[1]).toBe('案名：南岸碼頭整修案；狀態：待補測量圖')

    // 4. 人物與案件站內文限一到兩句
    const periodWithLongCards: TimelineDetail = {
      level: 'week',
      periodKey: '2026-W52',
      startDate: '2026-12-21',
      endDate: '2026-12-27',
      hasReport: true,
      title: '北岸推進週',
      summary: '推進重點案。',
      bodyMd: [
        '## 案件進度',
        '- **北岸圖層更新案**',
        '  - 進展：第一句完成初版圖層核對。第二句已送交承辦確認。第三句預計下週上線。第四句同步更新說明檔。',
        '  - 卡關：第五句等待外部回傳座標。',
        '## 人事協同',
        '- **林小海**',
        '  - 觀察：第一句回應速度明顯加快。第二句主動提出邊界修正建議。第三句協助整理會議紀錄。第四句確認下週排程。',
      ].join('\n'),
      events: [],
      reportScore: null,
    }
    const stops = buildPeriodStops('week', periodWithLongCards, { today: '2026-12-25', voyages: VOYAGES })
    const caseStop = stops.find((s) => s.chapter === '案件')
    const personStop = stops.find((s) => s.chapter === '人')
    expect(caseStop).toBeDefined()
    expect(caseStop!.say.length).toBeLessThanOrEqual(2)
    expect(personStop).toBeDefined()
    expect(personStop!.say.length).toBeLessThanOrEqual(2)

    // 5. >時間軸 指令直接對應 #time/day
    const cmds = filterCommands('時間軸')
    expect(cmds[0]?.action).toEqual({ type: 'hash', hash: 'time/day' })
  })

  it('摘要去掉檔頭與表格列、標題不用表格表頭、短標不留孤立斜線', () => {
    expect(cleanPeriodSummary('🗓️ 季報｜2026 年 Q3（7 月 — 9 月）\n| 項目 | 本季 | 變動 |\n先把外業流程收乾淨。')).toBe('先把外業流程收乾淨。')
    expect(periodHeadline('quarter', { periodKey: '2026-Q2', title: '| 項目 | 本季 | 近4季平均 | 變動 |', hasReport: true })).toBe('第 2 季')
    expect(shortSeaHeadline('demo-tool / 另一個很長很長的虛構工具名稱', 13)).not.toMatch(/\/\s*…$/)
  })

  it('海圖有、列表還沒有的最新一天不會在列表補齊時消失', () => {
    const fallback = initialPeriodsFromSeaWorld({ now: '2026-12-24', days: [{ id: '2026-12-24', t: '虛構的最新一天', full: '虛構內容一句。' }], weeks: [], months: [] } as never, [])
    const listed: TimelineItem = { level: 'day', periodKey: '2026-12-23', startDate: '2026-12-23', endDate: '2026-12-23', title: '虛構前一天', summary: '', hasReport: true } as TimelineItem
    const res = buildSeaPeriodsFromLists({ day: [listed] }, fallback, [], '2026-12-24')
    expect(res.day?.map((d) => d.id)).toEqual(['2026-12-24', '2026-12-23'])
  })
})
