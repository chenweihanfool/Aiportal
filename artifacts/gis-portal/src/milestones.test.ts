import { describe, expect, it } from 'vitest'
import type { IdeaItem } from './boardApi'
import {
  dayNames, verdict, averageOthers, badges, bucketLabel, buckets, buildMilestones, dailyIndex, itemsRange, longestStreak, parseDailyLife, parseTasksDone, partTip, roads, streakEndingAt, sumRange,
  type TasksDone,
} from './milestones'

const idea = (id: string, bornAt: string, history: Array<{ status: string; at: string }> = []): IdeaItem => ({
  id, title: id, category: null, dimension: null, source: null, why: null, value: null, effort: null, status: 'new', bornAt,
  lastMentioned: bornAt, mentions: 1, backfill: false, days: [], history, score: null, scoreWhy: [], weakBoost: false,
})
const tasks = (byDate: Record<string, number>, since: string | null = Object.keys(byDate).sort()[0] ?? null): TasksDone =>
  ({ since, byDate, computedAt: '2026-10-25T10:00:00+08:00' })

const TODAY = '2026-10-25'

describe('parseTasksDone', () => {
  it('取 payload 的 days；壞列與 0 筆丟掉；沒資料回 null', () => {
    const raw = { available: true, payload: { computedAt: 'x', since: '2026-10-01', days: [{ date: '2026-10-01', count: 2 }, { date: '10/2', count: 1 }, { date: '2026-10-03', count: 0 }] } }
    expect(parseTasksDone(raw)).toEqual({ since: '2026-10-01', byDate: { '2026-10-01': 2 }, computedAt: 'x' })
    expect(parseTasksDone({ available: false, payload: null })).toBeNull()
    expect(parseTasksDone(null)).toBeNull()
  })
})

describe('任務與想法的標題（提示窗）', () => {
  it('parseTasksDone 收 titles；沒帶的日子沒有 titlesByDate', () => {
    const raw = { available: true, payload: { computedAt: 'x', since: '2026-10-01', days: [{ date: '2026-10-01', count: 2, titles: ['甲', 3, '乙'] }, { date: '2026-10-02', count: 1 }] } }
    expect(parseTasksDone(raw)?.titlesByDate).toEqual({ '2026-10-01': ['甲', '乙'] })
    expect(parseTasksDone({ available: true, payload: { computedAt: 'x', since: null, days: [{ date: '2026-10-02', count: 1 }] } })?.titlesByDate).toBeUndefined()
  })
  it('items 依日期列出任務、新想法、實行的標題；itemsRange 合併區間', () => {
    const ix = dailyIndex([idea('想法A', '2026-10-20'), idea('想法B', '2026-10-01', [{ status: 'done', at: '2026-10-21' }])],
      { ...tasks({ '2026-10-20': 2 }), titlesByDate: { '2026-10-20': ['報差', '外業'] } })
    expect(ix.items('2026-10-20')).toMatchObject({ tasks: ['報差', '外業'], ideasNew: ['想法A'], ideasDone: [] })
    expect(itemsRange(ix, ['2026-10-20', '2026-10-31'], '2026-10-21')).toMatchObject({ tasks: ['報差', '外業'], ideasNew: ['想法A'], ideasDone: ['想法B'] })
    expect(buckets(ix, 'day', ['2026-10-21', '2026-10-21'], '2026-10-21', 1)[0].items.ideasDone).toEqual(['想法B'])
  })
  it('partTip：逐條、超過 8 項寫另 N 項、標題比數量少時補一句、沒資料寫還沒有資料', () => {
    expect(partTip('tasks', 2, ['報差', '外業'])).toBe('✅ 完成任務 2\n• 報差\n• 外業')
    expect(partTip('ideasNew', 0, [])).toBe('💡 新想法 0')
    expect(partTip('tasks', 3, [])).toBe('✅ 完成任務 3（這段時間沒有標題紀錄）')
    expect(partTip('tasks', 3, ['甲'])).toBe('✅ 完成任務 3\n• 甲\n（另 2 項沒有標題紀錄）')
    expect(partTip('tasks', 0, [], true)).toBe('✅ 完成任務 —（還沒有資料）')
    expect(partTip('ideasDone', 10, Array.from({ length: 10 }, (_, i) => `x${i}`)).split('\n').at(-1)).toBe('…另 2 項')
  })
})

describe('生活項目', () => {
  const life = parseDailyLife({ days: [
    { date: '2026-10-20', socialPeople: 3, socialNames: ['阿明', '小美', '老王'], coreNames: ['阿明', '小美'], reconnected: ['老王'], works: [{ title: '神作A', stars: 5 }, { title: '好片B', stars: 4 }], insights: [{ text: '心得甲', relation: 'new' }, { text: '心得乙', relation: 'overturn' }], newPlaces: ['甲店', '乙店'], trip: '花蓮', workouts: ['深蹲', '臥推'] },
    { date: '2026-10-21', socialPeople: 0, newPlaces: [], trip: '花蓮', workouts: [] },
    { date: 'x', socialPeople: 1, newPlaces: [], trip: null, workouts: [] },
  ] })
  const ix = dailyIndex([], tasks({ '2026-10-20': 1 }), life)
  it('parseDailyLife：丟壞列；格式不對回 null；缺 socialNames 的舊資料補空陣列', () => {
    expect(Object.keys(life!)).toEqual(['2026-10-20', '2026-10-21'])
    expect(life!['2026-10-21'].socialNames).toEqual([])
    expect(parseDailyLife({ days: [{ date: '2026-10-22', socialPeople: 2, newPlaces: [], trip: null, workouts: [] }] })?.['2026-10-22'].socialNames).toEqual([])
    expect(parseDailyLife({ days: 'x' })).toBeNull()
  })
  it('核心圈算人數（一般見人 0 點）、運動算項數、旅行一天算一次，新店每間算一次', () => {
    expect(ix.at('2026-10-20')).toEqual({ tasks: 1, ideasNew: 0, ideasDone: 0, social: 2, reconnect: 1, work4: 1, work5: 1, insight: 1, insightDeep: 1, newPlaces: 2, tripDay: 1, workout: 2 })
    expect(ix.at('2026-10-22')).toMatchObject({ social: 0, newPlaces: 0, tripDay: 0, workout: 0 })
  })
  it('提示窗列出具體項目；區間合計與合計數都含生活項目', () => {
    expect(ix.items('2026-10-20')).toMatchObject({ social: ['10/20 阿明、小美'], reconnect: ['10/20 老王'], work4: ['好片B'], work5: ['神作A'], insight: ['心得甲'], insightDeep: ['心得乙'], newPlaces: ['甲店', '乙店'], tripDay: ['10/20 花蓮'], workout: ['10/20 深蹲、臥推'] })
    expect(itemsRange(ix, ['2026-10-20', '2026-10-21'], TODAY).tripDay).toEqual(['10/20 花蓮', '10/21 花蓮'])
    expect(partTip('tripDay', 2, ['10/20 花蓮', '10/21 花蓮'])).toBe('🧳 旅行 2\n• 10/20 花蓮\n• 10/21 花蓮')
    expect(buckets(ix, 'day', ['2026-10-21', '2026-10-21'], TODAY, 1)[0].total).toBe(1)
  })
  it('舊後端沒有核心圈欄位當空；dayNames 取出名字', () => {
    const old = dailyIndex([], null, parseDailyLife({ days: [{ date: '2026-10-22', socialPeople: 2, newPlaces: [], trip: null, workouts: [] }] }))
    expect(old.items('2026-10-22').social).toEqual([])
    expect(old.at('2026-10-22')).toMatchObject({ social: 0, reconnect: 0, work4: 0, insight: 0 })
    expect(dayNames(ix.items('2026-10-20').social)).toEqual(['阿明', '小美'])
    expect(dayNames(ix.items('2026-10-20').workout)).toEqual(['深蹲', '臥推'])
    expect(dayNames([])).toEqual([])
  })
  it('partTip：核心圈、運動數量多於標題行數時不補「另 N 項沒有標題紀錄」', () => {
    expect(partTip('social', 3, ['10/20 阿明、小美、老王'])).toBe('🫶 核心圈相處 3\n• 10/20 阿明、小美、老王')
    expect(partTip('workout', 2, ['10/20 深蹲、臥推'])).toBe('🏋️ 運動 2\n• 10/20 深蹲、臥推')
  })
  it('只有生活項目的日子也算連續有成果', () => {
    expect(streakEndingAt(ix, '2026-10-21', TODAY)).toBe(2)
  })
  it('沒有生活資料時維持舊算法', () => {
    expect(dailyIndex([], tasks({ '2026-10-20': 1 })).at('2026-10-20')).toEqual({ tasks: 1, ideasNew: 0, ideasDone: 0, social: 0, reconnect: 0, work4: 0, work5: 0, insight: 0, insightDeep: 0, newPlaces: 0, tripDay: 0, workout: 0 })
  })
})

describe('dailyIndex', () => {
  it('新想法看 bornAt、實行看第一次 done（重開再完成不重算）、任務看 feed', () => {
    const ix = dailyIndex([
      idea('a', '2026-10-20'),
      idea('b', '2026-10-01', [{ status: 'done', at: '2026-10-20T09:00:00+08:00' }, { status: 'doing', at: '2026-10-21' }, { status: 'done', at: '2026-10-22' }]),
    ], tasks({ '2026-10-20': 3 }))
    expect(ix.at('2026-10-20')).toMatchObject({ tasks: 3, ideasNew: 1, ideasDone: 1 })
    expect(ix.at('2026-10-22')).toMatchObject({ tasks: 0, ideasNew: 0, ideasDone: 0 })
  })
})

describe('sumRange／buckets', () => {
  const ix = dailyIndex([idea('a', '2026-10-24'), idea('b', '2026-10-26')], tasks({ '2026-10-20': 2, '2026-10-25': 1 }))
  it('未來的日子不算', () => {
    expect(sumRange(ix, ['2026-10-19', '2026-10-31'], TODAY)).toMatchObject({ tasks: 3, ideasNew: 1, ideasDone: 0 })
    expect(sumRange(ix, ['2026-11-01', '2026-11-30'], TODAY)).toMatchObject({ tasks: 0, ideasNew: 0, ideasDone: 0 })
  })
  it('日報 14 根、由舊到新、最後一根是本期', () => {
    const bs = buckets(ix, 'day', ['2026-10-25', '2026-10-25'], TODAY)
    expect(bs).toHaveLength(14)
    expect(bs[0].range).toEqual(['2026-10-12', '2026-10-12'])
    expect(bs[13]).toMatchObject({ current: true, partial: false, total: 1, label: '25' })
    expect(bs.find((b) => b.range[0] === '2026-10-24')?.total).toBe(1)
  })
  it('月報往前是日曆月；季報往前是日曆季；還沒結束標 partial', () => {
    const m = buckets(ix, 'month', ['2026-10-01', '2026-10-31'], TODAY)
    expect(m).toHaveLength(12)
    expect(m[10].range).toEqual(['2026-09-01', '2026-09-30'])
    expect(m[11]).toMatchObject({ partial: true, tasks: 3 })
    const q = buckets(ix, 'quarter', ['2026-10-01', '2026-12-31'], TODAY)
    expect(q[6].range).toEqual(['2026-07-01', '2026-09-30'])
  })
  it('任務資料開始之前的期標 noTasks', () => {
    const w = buckets(ix, 'week', ['2026-10-19', '2026-10-25'], TODAY, 3)
    expect(w.map((b) => b.noTasks)).toEqual([true, true, false])
  })
  it('標籤', () => {
    expect(bucketLabel('week', ['2026-10-05', '2026-10-11'])).toBe('10/5')
    expect(bucketLabel('month', ['2026-01-01', '2026-01-31'])).toBe('26/1')
    expect(bucketLabel('month', ['2026-09-01', '2026-09-30'])).toBe('9月')
    expect(bucketLabel('quarter', ['2026-07-01', '2026-09-30'])).toBe('26Q3')
    expect(bucketLabel('year', ['2025-01-01', '2025-12-31'])).toBe('2025')
  })
})

describe('連續天數', () => {
  const ix = dailyIndex([], tasks({ '2026-10-21': 1, '2026-10-22': 1, '2026-10-23': 2, '2026-10-24': 1 }))
  it('今天還沒做不算斷，從昨天往回算', () => {
    expect(streakEndingAt(ix, TODAY, TODAY)).toBe(4)
  })
  it('過去某天：那天本身要有成果', () => {
    expect(streakEndingAt(ix, '2026-10-23', TODAY)).toBe(3)
    expect(streakEndingAt(ix, '2026-10-20', TODAY)).toBe(0)
  })
  it('區間內最長連續', () => {
    expect(longestStreak(ix, ['2026-10-19', '2026-10-25'], TODAY)).toBe(4)
  })
})

describe('年度關卡', () => {
  it('從 1/1 累計；本期跨過的關卡列在 crossed', () => {
    const byDate: Record<string, number> = { '2026-03-01': 95, '2026-10-20': 7 }
    const ix = dailyIndex([], tasks(byDate))
    const r = roads(ix, ['2026-10-19', '2026-10-25'], TODAY)
    const t = r.rows.find((x) => x.key === 'tasks')!
    expect(r.year).toBe('2026')
    expect(t).toMatchObject({ ytd: 102, prevTier: 100, next: 150, crossed: [100] })
    expect(t.pct).toBe(4)
  })
  it('去年的資料不算進今年', () => {
    const ix = dailyIndex([], tasks({ '2025-12-31': 50, '2026-01-02': 1 }))
    expect(roads(ix, ['2026-01-01', '2026-01-31'], TODAY).rows[0]).toMatchObject({ ytd: 1, crossed: [1] })
  })
})

describe('徽章與平均', () => {
  const ix = dailyIndex([idea('a', '2026-10-25')], tasks({ '2026-10-23': 1, '2026-10-24': 1, '2026-10-25': 5 }))
  it('連續、新高、關卡', () => {
    const bs = buckets(ix, 'day', ['2026-10-25', '2026-10-25'], TODAY)
    const b = badges('day', bs, streakEndingAt(ix, TODAY, TODAY), 0, roads(ix, ['2026-10-25', '2026-10-25'], TODAY))
    expect(b.map((x) => x.text)).toEqual(['連續 3 天有成果', '近 14 天最多', '2026 年完成任務達 5', '2026 年新想法達 1'])
  })
  it('沒有跨關卡時提示最近的下一關', () => {
    const ix2 = dailyIndex([], tasks({ '2026-10-01': 8, '2026-10-24': 1 }))
    const bs = buckets(ix2, 'day', ['2026-10-24', '2026-10-24'], TODAY)
    const b = badges('day', bs, 0, 0, roads(ix2, ['2026-10-24', '2026-10-24'], TODAY))
    expect(b.at(-1)).toEqual({ icon: '⛳', text: '完成任務再 1 到 10', kind: 'next' })
  })
  it('平均不含本期與空白期', () => {
    const bs = buckets(ix, 'day', ['2026-10-25', '2026-10-25'], TODAY)
    expect(averageOthers(bs)).toBe(1)
  })
})

describe('buildMilestones', () => {
  it('壞區間回 null；沒有任務資料照樣算想法', () => {
    expect(buildMilestones([], null, 'day', ['2026-10-25', '2026-10-24'], TODAY)).toBeNull()
    const m = buildMilestones([idea('a', '2026-10-25')], null, 'week', ['2026-10-19', '2026-10-25'], TODAY)!
    expect(m.current).toMatchObject({ total: 1, ideasNew: 1, noTasks: true })
    expect(m.trend).toHaveLength(12)
    expect(m.tasksSince).toBeNull()
  })
})

describe('verdict（成果評語）', () => {
  const prior = (n: number, since = '2026-10-12') => Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`2026-10-${String(12 + i).padStart(2, '0')}`, n]).filter(([d]) => d >= since)) as Record<string, number>
  const day = (ideas: IdeaItem[], t: TasksDone | null, today = TODAY) => buildMilestones(ideas, t, 'day', ['2026-10-25', '2026-10-25'], today)!
  it('偏高：列出差最多的前 2 項', () => {
    const v = verdict(day([idea('a', '2026-10-25')], tasks({ ...prior(2), '2026-10-25': 5 })))
    expect(v).toEqual({ tone: 'high', text: '偏高：比近 13 天平均多 4，主要是完成任務多 3、新想法多 1' })
  })
  it('偏低：本期為 0 寫「沒有…」，不為 0 寫「少 X」', () => {
    expect(verdict(day([], tasks(prior(4))))).toEqual({ tone: 'low', text: '偏低：比近 13 天平均少 4，主要是沒有完成任務' })
    expect(verdict(day([], tasks({ ...prior(4), '2026-10-25': 1 })))).toEqual({ tone: 'low', text: '偏低：比近 13 天平均少 3，主要是完成任務少 3' })
  })
  it('正常：差不多，差都不到 0.5 不寫理由', () => {
    expect(verdict(day([], tasks({ ...prior(2), '2026-10-25': 2 })))).toEqual({ tone: 'normal', text: '正常：和近 13 天平均差不多' })
  })
  it('正常但有小差：接最大的一項', () => {
    expect(verdict(day([], tasks({ ...prior(10), '2026-10-25': 9 })))?.text).toBe('正常：和近 13 天平均差不多，完成任務少 1')
  })
  it('avg 為 null 回 null', () => {
    expect(verdict(day([], tasks({ '2026-10-25': 3 })))).toBeNull()
  })
  it('本期整段在任務資料之前（noTasks）：跳過任務，只看想法', () => {
    const ideas = Array.from({ length: 13 }, (_, i) => idea(`i${i}`, `2026-10-${String(12 + i).padStart(2, '0')}`))
    const v = verdict(day(ideas, tasks({ '2026-10-30': 1 }, '2026-10-30')))
    expect(v).toEqual({ tone: 'low', text: '偏低：比近 13 天平均少 1，主要是沒有新想法' })
  })
  it('本期還沒結束加註', () => {
    const v = verdict(day([], tasks(prior(3, '2026-10-12')), '2026-10-24'))
    expect(v?.text).toMatch(/^偏低：.*（還沒結束）$/)
  })
})
