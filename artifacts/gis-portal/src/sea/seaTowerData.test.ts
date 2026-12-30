import { describe, expect, it } from 'vitest'
import type { HermesPipelineData, HermesScheduledTaskInfo } from '../portalApi'
import type { PusherHealth } from '../pushHealthModel'
import { towerSay } from './tower.js'
import { clockTimes, logOf, NOT_YET, oilOf, reposOf, RUNNING, talkOf, towerOf, upText, whenText, type TowerInput } from './seaTowerData'

const NOW = Date.parse('2026-12-23T01:00:00Z') // 台灣週三 09:00
const NONE: TowerInput = { nowMs: NOW, status: null, history: [], pipeline: null, arch: null, usage: null, paid: null, gemini: null, repos: [], tree: null, weeks: null, topics: [], corrections: [], search: null, activity: [], versions: [], messages: [] }
const status = (o: object): TowerInput['status'] => ({ available: true, cpuPercent: null, memPercent: null, disks: [], containers: [], scheduledTasks: [], computedAt: '2026-12-23T00:58:00Z', stale: false, pushers: [], ...o }) as unknown as TowerInput['status']
const job = (name: string, schedule: string, lastRunTime: string | null, lastTaskResult: number | null): HermesScheduledTaskInfo => ({ name, schedule, lastRunTime, lastTaskResult }) as unknown as HermesScheduledTaskInfo

describe('班表', () => {
  it('看得懂每日、每週；沒有鐘點的回 null', () => {
    expect(clockTimes('每日 16:30、10:30', 3)).toEqual({ at: ['10:30', '16:30'], today: true })
    expect(clockTimes('每週一、四 05:30', 3)).toEqual({ at: ['05:30'], today: false })
    expect(clockTimes('每週三 05:30', 3)!.today).toBe(true)
    for (const s of ['每 10 分鐘', '', null, undefined, '開機時']) expect(clockTimes(s, 3)).toBeNull()
  })
  it('跑過的、還沒到的、今天沒有的、失敗的，分得清楚', () => {
    const T = towerOf({ ...NONE, status: status({ scheduledTasks: [
      job('早班', '每日 07:10', '2026-12-22T23:10:00Z', 0), job('晚班', '每日 21:30', '2026-12-22T13:30:00Z', 0), job('週一班', '每週一 05:30', '2026-12-20T21:30:00Z', 0),
      job('一直跑', '每 10 分鐘', '2026-12-23T00:55:00Z', RUNNING), job('新的', '每 5 分鐘', null, NOT_YET), job('壞掉的', '每 15 分鐘', '2026-12-23T00:45:00Z', 1),
    ] }) })
    expect(T.jobs.map((j) => [j.t, j.later, j.level])).toEqual([['早班', false, ''], ['晚班', true, ''], ['週一班', true, ''], ['壞掉的', false, 'warn']])
    expect(T.jobs[2]!.say).toContain('今天沒有這一班')
    expect(T.jobs[3]!.at).toEqual(['08:45'])
    expect(T.steady).toEqual(['一直跑', '新的', '壞掉的'])
  })
})

describe('讀不到就說讀不到', () => {
  it('主機沒有資料：不說全部好好的，也不說都在', () => {
    for (const s of [null, status({ available: false })]) {
      const T = towerOf({ ...NONE, status: s })
      expect(T.stale).toBe('主機的狀況暫時讀不到')
      for (const k of ['all', 'feeds', 'jobs', 'box'] as const) expect((towerSay(T, k) as string), k).toMatch(/讀不到/)
      expect(T.gauges).toEqual([]); expect(T.boxes).toEqual([])
    }
  })
  it('太久沒回報：說從什麼時候起，手上的還是給看', () => {
    const T = towerOf({ ...NONE, status: status({ stale: true, computedAt: '2026-12-21T19:00:00Z', memPercent: 40 }) })
    expect(T.stale).toContain('昨天 03:00'); expect(T.gauges.map((g) => g.id)).toEqual(['mem'])
  })
  it('付費服務：沒接上、讀不到、沒有百分比，寫的字不一樣', () => {
    const O = oilOf(null, { tavily: { status: 'no-key' }, deepseek: { status: 'ok', data: { available: true, balances: [{ currency: 'CNY', total: 12.5 }] } } } as never, null, NOW)
    expect(O.map((o) => [o.id, o.v, o.word])).toEqual([['ollama', null, '還沒有餘額紀錄'], ['tavily', null, '還沒接上'], ['deepseek', null, '餘額 ¥12.50'], ['gemini', null, '還沒有用量紀錄'], ['claude', null, '看帳務頁'], ['jev', null, '看帳務頁']])
    expect(oilOf(null, { tavily: { status: 'ok', data: { used: 950, limit: 1000, plan: null } }, deepseek: { status: 'error' } } as never, null, NOW)[1]).toMatchObject({ v: 5, level: 'crit' })
  })
  it('Gemini 付費：剩多少照自己記的帳算；換月歸零、沒用成要說', () => {
    const g = { month: '2026-12', usedUsd: 2, capUsd: 8, calls: 3, model: 'gemini-4-neon', last: { at: '2026-12-22T15:00:00Z', error: '' }, receivedAt: null }
    const at = (x: object, now = NOW) => oilOf(null, null, { ...g, ...x }, now).find((o) => o.id === 'gemini')!
    expect(at({})).toMatchObject({ v: 75, level: '', figs: [['本月用掉', '2.00 美元'], ['本月上限', '8.00 美元'], ['用了', '3 次']] })
    expect(at({}).say).toContain('上一次用是昨天 23:00')
    expect(at({}, Date.parse('2027-01-02T00:00:00Z'))).toMatchObject({ v: 100, figs: [['本月用掉', '0.00 美元'], ['本月上限', '8.00 美元'], ['用了', '0 次']] })
    expect(at({ usedUsd: 7.8 })).toMatchObject({ level: 'warn', reason: '這個月的上限快用完了' })
    expect(at({ last: { at: '', error: 'HTTP 402' } })).toMatchObject({ v: 75, level: 'warn' })
    expect(at({ last: { at: '', error: 'HTTP 402' } }).reason).toContain('額度不夠')
  })
})

it('出狀況的環節會浮上來，連去的地方都在海上', () => {
  const push = (feed: string, level: string): PusherHealth => ({ feed, label: feed, page: '海', path: '', lastOk: '2026-12-23T00:30:00Z', lastFail: null, lastError: null, ageMin: 30, expectedEveryMin: 10, level, reason: level === 'ok' ? null : '還有 3 則沒判讀' }) as unknown as PusherHealth
  const T = towerOf({ ...NONE, status: status({ pushers: [push('feed-topics', 'ok'), push('feed-repo-tree', 'warn')], containers: [{ name: 'a', status: 'Up 12 days (healthy)', health: 'healthy' }, { name: 'b', status: 'Exited (1) 2 hours ago', health: null }] }), pipeline: { available: true, layers: { L4: { health: 'crit', errorSummary: '有兩份打不開', lastRun: null, lastRunTs: null } } } as unknown as HermesPipelineData })
  expect(T.nodes.find((n) => n.id === 'L4')).toMatchObject({ level: 'crit', reason: '有兩份打不開' })
  expect(T.feeds.map((f) => [f.age, f.level, f.to])).toEqual([[30, '', '#isles'], [30, 'warn', '#sea/tower/~repos']])
  expect(T.boxes.map((b) => [b.up, b.level])).toEqual([['連續跑了 12 天', ''], ['停下來了', 'crit']])
  expect(towerSay(T, 'all')).toMatch(/3 處要看一下/)
})

it('時間與容器狀態講白話', () => {
  expect([whenText(Date.parse('2026-12-22T23:10:00Z'), NOW), whenText(Date.parse('2026-12-22T13:40:00Z'), NOW), whenText(Date.parse('2026-12-19T19:00:00Z'), NOW), whenText(null, NOW)]).toEqual(['今天 07:10', '昨天 21:40', '12/20 03:00', ''])
  expect([upText('Up About an hour'), upText('Up 3 weeks'), upText('running'), upText('Restarting')]).toEqual(['連續跑了 1 小時', '連續跑了 3 週', '正在跑', 'Restarting'])
})

it('倉庫：還沒有倉庫的分區也留著，搬家才搬得過去；週數補滿十二', () => {
  const repo = (name: string) => ({ name, description: '說明', url: 'https://example.test/r', homepage: 'javascript:alert(1)', pushedAt: '2026-12-20T00:00:00Z' })
  const tree = { tree: { domains: [{ id: 'a', name: '甲區', problem: '', subs: [{ id: 'a1', name: '細項', repos: ['one'] }] }, { id: 'z', name: '空區', problem: '', subs: [{ id: 'z1', name: '空' }] }], deps: [] }, overrides: [], ai: [] }
  const R = reposOf([repo('one')] as never, tree as never, { one: [1, 2] })
  expect(R.domains.map((d) => d.id)).toContain('z')
  expect(R.list[0]!.weeks).toHaveLength(12); expect(R.list[0]!.weeks.slice(-2)).toEqual([1, 2])
  expect(R.list[0]!.site).toBe('')
  expect(reposOf([], null, null)).toEqual({ domains: [], list: [], deps: [] })
})

it('航海日誌新的在前；對話第一行當標題', () => {
  const L = logOf({ nowMs: NOW, versions: [{ version: '1.0.0', date: '2026-12-01', summary: '上線', changes: ['一', '二'] }] as never, topics: [{ id: 't1', name: '甲做法', growth: [{ date: '2026-12-22', text: '多一條' }] }] as never, corrections: [{ id: 3, topicId: 't1', kind: 'wrong', text: null, createdAt: '2026-12-21T00:00:00Z' }], search: null, activity: [] })
  expect(L.map((x) => [x.kind, x.t])).toEqual([['這週學到', '1 份做法長大了'], ['更正', '你說這句不對：甲做法'], ['上線 1.0.0', '上線']])
  expect(talkOf([{ id: 1, role: 'user', content: '# 今天**好嗎**\n第二行', at: 1766450000 }, { id: 2, role: 'assistant', content: '  ', at: 0 }] as never)).toEqual([{ id: 'm1', who: 'me', t: '今天好嗎', say: '第二行', d: '2025-12-23' }])
})

it('版本歷程只有版本、全部都在、新的在前；其他資料都沒回來也有', () => {
  const versions = Array.from({ length: 90 }, (_, i) => ({ version: `2.${90 - i}.0`, date: '2026-12-01', summary: `第 ${90 - i} 版`, changes: ['一', '二'] }))
  const T = towerOf({ ...NONE, versions: versions as never, activity: [{ id: 1, message: '主機', occurredAt: '2026-12-22T00:00:00Z' }] as never })
  expect(T.ver).toHaveLength(90)
  expect(T.ver[0]).toEqual({ id: 'v2.90.0', d: '2026-12-01', kind: '2.90.0', t: '第 90 版', say: '一\n二' })
  expect(T.log.some((x) => x.id === 'a1')).toBe(true)
})

describe('送到海上出狀況', () => {
  const arch = { nodes: { pushers: { metrics: [{ label: '異常', value: 2, hint: '說明', tone: 'warn' }] } } } as unknown as TowerInput['arch']
  const say = (pushers: object[]) => towerOf({ ...NONE, arch, status: status({ pushers }) }).nodes.find((n) => n.id === 'pushers')!.reason
  const row = (feed: string, level: string, reason: string | null) => ({ feed, label: `${feed}名`, level, reason, lastOk: null, ageMin: null })
  it('說出是哪幾種、為什麼，失敗的排前面', () => {
    expect(say([row('a', 'ok', null), row('b', 'warn', '還沒推過'), row('c', 'crit', 'HTTP 500 /api')])).toBe('2 種要看一下：c名（入口網伺服器發生錯誤）、b名（還沒推過）')
  })
  it('超過三種只列三種；名單讀不到就照原本的數字說', () => {
    expect(say(['a', 'b', 'c', 'd'].map((f) => row(f, 'warn', '還沒推過')))).toBe('4 種要看一下：a名（還沒推過）、b名（還沒推過）、c名（還沒推過）…')
    expect(say([])).toBe('異常 2：說明')
  })
})
