import { describe, expect, it } from 'vitest'
import type { TasksDone } from '../milestones'
import { FEED_DEST } from '../pushHealthModel'
import type { CalendarFeed } from '../pushTriggers'
import type { GanttData } from '../taskGanttModel'
import type { TimelineDetail, TimelineItem } from '../timelineApi'
import { aheadSummary, buildAheadThings } from './ahead.js'
import type { SeaVoyage } from './seaData'
import { canonicalSeaTimeHash, isLegacyTimelineHash, isSeaHash, normalizePeriodKey } from './seaRoute'
import {
  buildDayStops,
  buildPeriodStops,
  buildRawSectionStops,
  buildSeaPeriodsFromLists,
  buildSeaPlan,
  initialPeriodsFromSeaWorld,
  isoWeekRange,
  taipeiToday,
} from './seaTimeData'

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

  it('buildSeaPeriodsFromLists 保留無報告日子留空並依真實日報算週均分', () => {
    const dayItems: TimelineItem[] = [
      { level: 'day', periodKey: '2026-12-25', startDate: '2026-12-25', endDate: '2026-12-25', title: '有報告日', summary: '順利推進', hasReport: true, rangeInferred: false, periodNote: null, generation: 1, eventCount: 1, events: [], reportScore: { total: 84, parts: [] } },
      { level: 'day', periodKey: '2026-12-24', startDate: '2026-12-24', endDate: '2026-12-24', title: '', summary: '', hasReport: false, rangeInferred: false, periodNote: null, generation: null, eventCount: 0, events: [], reportScore: null },
      { level: 'day', periodKey: '2026-12-23', startDate: '2026-12-23', endDate: '2026-12-23', title: '另一天', summary: '穩定', hasReport: true, rangeInferred: false, periodNote: null, generation: 1, eventCount: 0, events: [], reportScore: { total: 76, parts: [] } },
    ]
    const weekItems: TimelineItem[] = [
      { level: 'week', periodKey: '2026-W52', startDate: '2026-12-21', endDate: '2026-12-27', title: '年底週', summary: '收束', hasReport: true, rangeInferred: false, periodNote: null, generation: 1, eventCount: 0, events: [], reportScore: null },
    ]
    const res = buildSeaPeriodsFromLists({ day: dayItems, week: weekItems })
    expect(res.day?.[1]).toMatchObject({ id: '2026-12-24', missing: true, title: '沒有報告', score: null })
    expect(res.dailyScores).toEqual([
      { d: '2026-12-25', score: 84 },
      { d: '2026-12-24', score: null },
      { d: '2026-12-23', score: 76 },
    ])
    expect(res.week?.[0]?.score).toBe(80)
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
    // 做完的事與讀原文存在
    expect(stops.find((s) => s.chapter === '做完的事')?.say).toEqual(['核對圖層座標', '寄出協調信'])
    expect(stops.some((s) => s.chapter === '讀原文')).toBe(true)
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

  it('buildRawSectionStops 把長文拆成緊湊站點（每站最多 4 行）', () => {
    const md = '## 第一節\n甲句\n乙句\n丙句\n丁句\n戊句\n## 第二節\n己句'
    const stops = buildRawSectionStops(md, '2026-12-25')
    expect(stops).toHaveLength(3)
    expect(stops[0]!.say).toHaveLength(4)
    expect(stops[1]!.say).toHaveLength(1)
    expect(stops[2]!.title).toBe('第二節')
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
