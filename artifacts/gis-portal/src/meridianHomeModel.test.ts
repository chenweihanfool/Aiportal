import { describe, expect, it } from 'vitest'
import { parseGoal, parseGoalAiFeed } from './goalsModel'
import {
  activeBeamGoalCode, enterBeamHover, goalAnchorSets, INITIAL_BEAM_FOCUS, leaveBeamHover, MAX_TODAY_SIGNALS,
  pickTodaySignals, toggleBeamLock,
} from './meridianHomeModel'
import type { LifeViewsPayload } from './lifeViewModel'

const mkGoal = (code: string, angle: number, band: 'aligned' | 'drift' | 'off', status = 'active') =>
  parseGoal({
    code,
    title: `目標 ${code}`,
    status,
    dims: ['fitness', 'calm'],
    links: [{ id: 1, kind: 'view', ref: 'V1', source: 'user' }, { id: 2, kind: 'principle', ref: 'P3', source: 'ai' }],
    alignment: { angle, band, parts: { dims: -0.4, ideas: null, checkpoints: 0, evidence: -0.2 }, note: `${code} 說明` },
  })!

const lvPayload: LifeViewsPayload = {
  generatedAt: '2026-12-14',
  insights: 10,
  used: 10,
  faces: [{
    id: 'V2', name: '時間觀', sub: '', state: '成熟', claim: '原本的主張',
    rounds: [{ date: '2026-12-01', act: '立', text: '原本的主張', why: '', ev: [], by: '' }],
    tension: { title: '', text: '', ev: [] },
    principles: [],
    ev: [],
    proposal: { id: 'lvp1', date: '2026-12-14', act: '改寫', text: '新版時間觀', why: '近 3 則心得支持', ev: [], by: 'ai', tension: null },
  }],
  thin: [],
  notView: [],
  unassigned: [],
  lastRun: null,
}

describe('pickTodaySignals（今天該看的最多 3 則）', () => {
  it('三種來源都有時各取 1 則，嚴格不超過 3 則', () => {
    const goals = [mkGoal('G-01', -30, 'off'), mkGoal('G-02', -15, 'drift')]
    const goalAi = parseGoalAiFeed({
      generatedAt: '2026-12-14',
      goals: [{ code: 'G-01', proposals: [{ id: 'gp1', type: 'retitle', text: '更聚焦', why: '理由' }], evidence: [] }],
    })
    const res = pickTodaySignals({
      goals,
      goalAi,
      judgedGoalProposals: new Set(),
      lifeViews: lvPayload,
      judgedViewProposals: new Set(),
      nowPushes: [
        { id: 'n1', tag: '推播', title: '最弱面向', body: '說明 1', href: '#dim/calm', ctaLabel: '前往' },
        { id: 'n2', tag: '推播', title: '想吃名單', body: '說明 2', href: '#food', ctaLabel: '前往' },
      ],
    })
    expect(res).toHaveLength(MAX_TODAY_SIGNALS)
    expect(res.map((x) => x.kind)).toEqual(['drift', 'proposal', 'now'])
    expect(res[0]!.id).toBe('drift:G-01') // 偏離角度更大的排前
  })

  it('已判過的提案不會被挑中，空缺由其他來源補滿', () => {
    const goals = [mkGoal('G-01', 4, 'aligned')]
    const res = pickTodaySignals({
      goals,
      goalAi: null,
      judgedGoalProposals: new Set(),
      lifeViews: lvPayload,
      judgedViewProposals: new Set(['lvp1']),
      nowPushes: [
        { id: 'n1', tag: 'A', title: 'T1', body: 'B1', href: '#food', ctaLabel: '看' },
        { id: 'n2', tag: 'B', title: 'T2', body: 'B2', href: '#trips', ctaLabel: '看' },
        { id: 'n3', tag: 'C', title: 'T3', body: 'B3', href: '#ideas', ctaLabel: '看' },
        { id: 'n4', tag: 'D', title: 'T4', body: 'B4', href: '#past', ctaLabel: '看' },
      ],
    })
    expect(res).toHaveLength(3)
    expect(res.every((x) => x.kind === 'now')).toBe(true)
  })

  it('全部沒資料時回空陣列', () => {
    const res = pickTodaySignals({
      goals: [],
      goalAi: null,
      judgedGoalProposals: new Set(),
      lifeViews: null,
      judgedViewProposals: new Set(),
      nowPushes: [],
    })
    expect(res).toEqual([])
  })
})

describe('goalAnchorSets', () => {
  it('抽出 view／principle／dims 集合', () => {
    const g = mkGoal('G-01', 5, 'aligned')
    const sets = goalAnchorSets(g)
    expect([...sets.views]).toEqual(['V1'])
    expect([...sets.principles]).toEqual(['P3'])
    expect([...sets.dims]).toEqual(['fitness', 'calm'])
  })
})

describe('跨時態光束狀態機（解除抑止 hover、離開後恢復、觸控不依賴 hover）', () => {
  it('滑鼠在卡上鎖定再解除後，立刻不畫光束，直到滑鼠離開再進入才恢復 hover', () => {
    let s = enterBeamHover(INITIAL_BEAM_FOCUS, 'G-01', true)
    expect(activeBeamGoalCode(s)).toBe('G-01')

    s = toggleBeamLock(s, 'G-01')
    expect(s.locked).toBe('G-01')
    expect(activeBeamGoalCode(s)).toBe('G-01')

    // 滑鼠仍在卡上按下「✕ 解除關聯光束」→ 立刻不畫
    s = toggleBeamLock(s, 'G-01')
    expect(s.locked).toBeNull()
    expect(activeBeamGoalCode(s)).toBeNull()

    // 滑鼠未離開前再次觸發 enter 仍不畫
    s = enterBeamHover(s, 'G-01', true)
    expect(activeBeamGoalCode(s)).toBeNull()

    // 滑鼠離開後再進入 → 恢復 hover 預覽
    s = leaveBeamHover(s, 'G-01')
    expect(s.suppressedHover).toBeNull()
    s = enterBeamHover(s, 'G-01', true)
    expect(activeBeamGoalCode(s)).toBe('G-01')
  })

  it('觸控裝置（canHover=false）不依賴 hover，只靠點擊鎖定／解除', () => {
    let s = enterBeamHover(INITIAL_BEAM_FOCUS, 'G-01', false)
    expect(activeBeamGoalCode(s)).toBeNull()

    s = toggleBeamLock(s, 'G-01')
    expect(activeBeamGoalCode(s)).toBe('G-01')

    s = toggleBeamLock(s, 'G-01')
    expect(activeBeamGoalCode(s)).toBeNull()
  })
})
