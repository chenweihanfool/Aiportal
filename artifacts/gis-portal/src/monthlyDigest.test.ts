import { describe, expect, it } from 'vitest'
import type { HhiHistoryPoint, IdeaItem } from './boardApi'
import type { FoodPlace } from './foodMap'
import type { Principle } from './principleModel'
import { MIN_DIGEST_DAYS, buildDigest, diaryDatesFor, digestCard, betterDates, longestRise, pickDays, principleChanges, recentBetter, riseAndJumps, scoreMap, taipeiDay, topJumps } from './monthlyDigest'

const nov = (d: number) => `2026-11-${String(d).padStart(2, '0')}`
const hist = (scores: number[], month = nov, formula: HhiHistoryPoint['formula'] = 'v4'): HhiHistoryPoint[] =>
  scores.map((v, i) => ({ date: month(i + 1), displayedScore: v, formula }))
const days = (scores: number[]) => scores.map((v, i) => ({ date: nov(i + 1), v }))
const idea = (id: string, title: string, at: string | null, status: IdeaItem['status'] = 'done'): IdeaItem => ({
  id, title, category: null, dimension: null, source: null, why: null, value: null, effort: null, status, bornAt: '2026-10-01', lastMentioned: '2026-10-01',
  mentions: 1, backfill: false, days: [], history: at ? [{ status: 'doing', at: '2026-10-20T10:00:00+08:00' }, { status: 'done', at }] : [], score: null, scoreWhy: [], weakBoost: false,
})
const place = (name: string, addedAt: string, visitedAt: string | null = null): FoodPlace => ({
  id: name, name, area: '某市', address: null, lat: null, lng: null, cuisine: null, tags: [], status: visitedAt ? 'visited' : 'want',
  priceLevel: null, why: null, source: null, mustTry: [], rating: null, addedAt, visitedAt, days: [], mapUrl: null, photos: [],
} as unknown as FoodPlace)

describe('連續上升／跳升／精選', () => {
  it('最長連續上升至少 3 天；斷日不算連續；同長取早的', () => {
    expect(longestRise(days([60, 61, 62, 61, 62, 63, 64]))).toMatchObject({ from: nov(4), to: nov(7), gain: 3 })
    expect(longestRise(days([60, 61, 60, 61]))).toBeNull()
    const gap = [{ date: nov(1), v: 60 }, { date: nov(2), v: 61 }, { date: nov(4), v: 62 }]
    expect(longestRise(gap)).toBeNull()
    expect(longestRise(days([60, 61, 62, 50, 51, 52]))).toMatchObject({ from: nov(1), to: nov(3) })
  })
  it('跳升：比前一天漲最多的 3 天，前一天沒分數不算，同漲幅取早的', () => {
    const d = days([60, 65, 63, 66, 69, 60, 70])
    const m = scoreMap(hist([60, 65, 63, 66, 69, 60, 70]))
    expect(topJumps(d, m)).toEqual([
      { date: nov(7), v: 70, delta: 10 },
      { date: nov(2), v: 65, delta: 5 },
      { date: nov(4), v: 66, delta: 3 },
    ])
  })
  it('精選：最高 2 天＋最低 1 天；不足 10 天回空', () => {
    const s = [70, 80, 60, 80, 50, 65, 66, 67, 68, 69]
    expect(pickDays(days(s))).toEqual([
      { date: nov(2), v: 80, kind: 'high' }, { date: nov(4), v: 80, kind: 'high' }, { date: nov(5), v: 50, kind: 'low' },
    ])
    expect(pickDays(days(s.slice(0, MIN_DIGEST_DAYS - 1)))).toEqual([])
  })
})

describe('riseAndJumps', () => {
  it('連續上升裡的日子不再列成跳升', () => {
    const s = [60, 61, 70, 71, 65, 72]
    const r = riseAndJumps(days(s), scoreMap(hist(s)))
    expect(r.streak).toMatchObject({ from: nov(1), to: nov(4) })
    expect(r.jumps.map((j) => j.date)).toEqual([nov(6)])
  })
})

describe('scoreMap / taipeiDay', () => {
  it('legacy 與 10/30 之前的分數不算（另一把尺）', () => {
    const m = scoreMap([
      { date: '2026-10-29', displayedScore: 50 }, { date: '2026-10-30', displayedScore: 60 },
      { date: '2026-11-01T00:00:00Z', displayedScore: 70 }, { date: '2026-11-02', displayedScore: 80, formula: 'legacy' },
    ])
    expect([...m]).toEqual([['2026-10-30', 60], ['2026-11-01', 70]])
  })
  it('ISO 時間轉台北日期', () => {
    expect(taipeiDay('2026-11-30T17:00:00Z')).toBe('2026-12-01')
    expect(taipeiDay('2026-11-30')).toBe('2026-11-30')
    expect(taipeiDay('壞掉')).toBeNull()
  })
})

describe('principleChanges', () => {
  const p = (name: string, rounds: Array<[string, string, string]>): Principle => ({
    id: name, name, state: '成熟', text: '', bridge: { text: '', ev: [] }, tension: { text: '', ev: [] }, use: '',
    rounds: rounds.map(([date, act, text]) => ({ date, act, text, why: `why-${act}`, ev: [], by: '' })),
  })
  it('只列當月改字（印證不算）、取最後一次、before 跳過印證', () => {
    const out = principleChanges([
      p('A', [['2026-10-01', '立', '舊句'], ['2026-11-02', '印證', '舊句'], ['2026-11-05', '改寫', '中句'], ['2026-11-20', '收窄', '新句']]),
      p('B', [['2026-11-03', '印證', 'x']]),
      p('C', [['2026-11-10', '立', '新立']]),
    ], '2026-11')
    expect(out).toEqual([
      { name: 'C', act: '立', date: '2026-11-10', before: null, after: '新立', why: 'why-立' },
      { name: 'A', act: '收窄', date: '2026-11-20', before: '中句', after: '新句', why: 'why-收窄' },
    ])
  })
})

describe('buildDigest / digestCard / diaryDatesFor', () => {
  const scores = [60, 62, 64, 66, 63, 65, 70, 68, 67, 69, 71, 66]
  const input = {
    ym: '2026-11',
    history: [...hist(Array(12).fill(60), (d) => `2026-10-${String(d + 18).padStart(2, '0')}`), ...hist(scores)],
    ideas: [idea('I1', '做完的', '2026-11-03T09:00:00+08:00'), idea('I2', '十月做完', '2026-10-31T09:00:00+08:00'), idea('I3', '還在做', null, 'doing'),
      idea('I4', '月底跨日', '2026-11-30T17:30:00Z')],
    places: [place('新店', '2026-11-04'), place('舊店去過', '2026-08-01', '2026-11-20'), place('舊的', '2026-10-01')],
    principles: [],
    socialDays: [{ date: nov(1), people: 2, names: ['甲', '乙'] }, { date: nov(2), people: 1, names: ['甲'] }, { date: '2026-10-30', people: 1, names: ['X'] }],
  }
  it('組出月均、上月均、想法（台北日期）、新地方、常見面的人', () => {
    const d = buildDigest(input)!
    expect(d.avg).toBe(65.9)
    expect(d.prevAvg).toBeNull() // 10 月同一把尺只有 10/30、10/31 兩天
    expect(d.ideasDone.map((i) => i.id)).toEqual(['I1'])
    expect(d.newPlaces.map((p) => [p.name, p.visited])).toEqual([['新店', false], ['舊店去過', true]])
    expect(d.topPeople).toEqual([{ name: '甲', days: 2 }, { name: '乙', days: 1 }])
    expect(d.socialDays).toBe(2)
    expect(d.streak).toMatchObject({ from: nov(1), to: nov(4), gain: 6 })
    expect(d.picks.map((p) => p.date)).toEqual([nov(11), nov(7), nov(1)])
  })
  it('月底 17:30Z＝台北 12/1，算 12 月', () => {
    const d = buildDigest({ ...input, ym: '2026-11' })!
    expect(d.ideasDone.some((i) => i.id === 'I4')).toBe(false)
  })
  it('分數不足 10 天回 null；上個月不足時 prevAvg 是 null', () => {
    expect(buildDigest({ ...input, history: hist(scores.slice(0, 9)) })).toBeNull()
    expect(buildDigest({ ...input, history: hist(scores) })!.prevAvg).toBeNull()
  })
  it('卡片只在 1～7 日、而且是上個月的精華；key 不沿用舊配方卡', () => {
    const d = buildDigest(input)!
    const c = digestCard('2026-12-03', d)!
    expect(c).toMatchObject({ kind: 'recipe', title: '11 月精華', digestYm: '2026-11', key: 'recipe:digest:2026-11' })
    expect(c.lines[0]).toBe('幸福指數月均 65.9')
    // 上個月滿 10 天才比
    const dec = (n: number) => `2026-12-${String(n).padStart(2, '0')}`
    const d2 = buildDigest({ ...input, ym: '2026-12', history: [...hist(scores), ...hist(Array(10).fill(70), dec)] })!
    expect(digestCard('2027-01-02', d2)!.lines[0]).toBe('幸福指數月均 70，比上月 +4.1')
    expect(digestCard('2026-12-08', d)).toBeNull()
    expect(digestCard('2027-01-02', d)).toBeNull()
    expect(digestCard('2026-12-01', null)).toBeNull()
  })
  it('抽屜要讀的日記：連續上升、跳升與前一天、精選，去重排序', () => {
    const d = buildDigest(input)!
    const ds = diaryDatesFor(d)
    expect(ds).toEqual([...new Set(ds)].sort())
    for (const x of d.streak!.days) expect(ds).toContain(x.date)
    for (const p of d.picks) expect(ds).toContain(p.date)
  })
})

describe('recentBetter / betterDates（4.5.1 幸福指數抽屜近 30 天）', () => {
  const dec = (d: number) => `2026-12-${String(d).padStart(2, '0')}`
  it('只看 today 往前 30 天（含今天）；連續上升與跳升不重列', () => {
    // 11/1～11/3 在 30 天外（today＝12/3 → 範圍 11/4～12/3）
    const h = [...hist([90, 10, 95]), ...hist([60, 61, 62, 63, 55, 70, 60, 61], (i) => nov(i + 3))]
    const r = recentBetter(h, dec(3))!
    expect(r.days).toBe(8)
    expect(r.streak).toMatchObject({ from: nov(4), to: nov(7), gain: 3 })
    expect(r.jumps.map((j) => [j.date, j.delta])).toEqual([[nov(9), 15], [nov(11), 1]])
  })
  it('不到 7 天回 null；legacy 不算', () => {
    expect(recentBetter(hist([60, 61, 62, 63, 64, 65]), nov(30))).toBeNull()
    expect(recentBetter(hist([60, 61, 62, 63, 64, 65, 66], nov, 'legacy'), nov(30))).toBeNull()
  })
  it('要讀的日記：連續上升每天＋跳升當天與前一天，去重排序', () => {
    const r = { streak: longestRise(days([60, 61, 62])), jumps: [{ date: nov(6), v: 70, delta: 5 }, { date: nov(3), v: 62, delta: 1 }] }
    expect(betterDates(r)).toEqual([nov(1), nov(2), nov(3), nov(5), nov(6)])
  })
})
