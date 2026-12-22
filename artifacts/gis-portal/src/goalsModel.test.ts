import { describe, expect, it } from 'vitest'
import {
  activeDaysSince, bandFromAngle, compassTelemetry, evidenceForGoal, evidenceId, filterLinkCandidates,
  isValidLinkRef, parseGoal, parseGoalAiFeed, parseGoalsResponse, parseGoalVerdicts, pendingProposalsForGoal, sortGoals,
 withoutWrong,
} from './goalsModel'

describe('bandFromAngle 與 compassTelemetry', () => {
  it('±10° 內為 aligned、±25° 內為 drift、超過為 off', () => {
    expect(bandFromAngle(0)).toBe('aligned')
    expect(bandFromAngle(10)).toBe('aligned')
    expect(bandFromAngle(-10)).toBe('aligned')
    expect(bandFromAngle(11)).toBe('drift')
    expect(bandFromAngle(-25)).toBe('drift')
    expect(bandFromAngle(26)).toBe('off')
    expect(bandFromAngle(-45)).toBe('off')
    expect(bandFromAngle(5, false)).toBe('unknown')
  })
  it('compassTelemetry 產出指針角度與字樣（不分左右），角度超出範圍會 clamp', () => {
    const a = compassTelemetry({ angle: 6, band: 'aligned', parts: { dims: 0.5, ideas: null, checkpoints: 0.8, evidence: 0.4 }, note: '' })
    expect(a.needleDeg).toBe(6)
    expect(a.signStr).toBe('06°')
    expect(a.tagClass).toBe('tag-ok')

    const d = compassTelemetry({ angle: -19, band: 'drift', parts: { dims: -0.3, ideas: null, checkpoints: 0, evidence: -0.2 }, note: '' })
    expect(d.needleDeg).toBe(-19)
    expect(d.signStr).toBe('19°')
    expect(d.tagClass).toBe('tag-warn')

    const o = compassTelemetry({ angle: 99, band: 'off', parts: { dims: -1, ideas: -1, checkpoints: -1, evidence: -1 }, note: '' })
    expect(o.needleDeg).toBe(45)
    expect(o.signStr).toBe('45°')
    expect(o.tagClass).toBe('tag-crit')

    const u = compassTelemetry({ angle: 12, band: 'unknown', parts: { dims: null, ideas: null, checkpoints: null, evidence: null }, note: '' })
    expect(u.needleDeg).toBe(0)
    expect(u.signStr).toBe('—')
  })
})

describe('parseGoalsResponse（寬容解析，缺欄位不崩）', () => {
  it('解析正常結構與缺欄位結構', () => {
    const res = parseGoalsResponse({
      goals: [
        {
          id: 1,
          code: 'G-01',
          title: '把時間自主權拉回自己手上',
          status: 'active',
          dims: ['lifeFreedom', 'calm', 'bogus'],
          checkpoints: [
            { id: 2, text: '第二項', sort: 2, doneAt: null },
            { id: 1, text: '第一項', sort: 1, due: '2026-12-31', doneAt: '2026-12-10T00:00:00Z' },
          ],
          links: [{ id: 10, kind: 'view', ref: 'V2', source: 'ai' }, { id: 11, kind: 'invalid', ref: 'X' }],
          alignment: { angle: -14, band: 'drift', parts: { dims: -0.2 } },
        },
        { code: 'G-02', title: '缺省所有選填欄位' },
        { code: 'G-03' }, // 缺 title 丟棄
        null,
      ],
    })
    expect(res).toHaveLength(2)
    expect(res[0]!.dims).toEqual(['lifeFreedom', 'calm'])
    expect(res[0]!.checkpoints.map((c) => c.id)).toEqual([1, 2])
    expect(res[0]!.links).toHaveLength(1)
    expect(res[0]!.links[0]!.source).toBe('ai')
    expect(res[0]!.alignment.angle).toBe(-14)
    expect(res[0]!.alignment.parts.ideas).toBeNull()

    expect(res[1]!.status).toBe('active')
    expect(res[1]!.alignment.band).toBe('unknown')
    expect(res[1]!.checkpoints).toEqual([])
    expect(res[1]!.titleHistory).toEqual([])
  })
  it('壞資料不拋例外', () => {
    expect(parseGoalsResponse(null)).toEqual([])
    expect(parseGoalsResponse('bad')).toEqual([])
    expect(parseGoal(123)).toBeNull()
  })
})

describe('parseGoalAiFeed 與提案／證據篩選', () => {
  it('寬容解析 goal-ai feed，過濾已判過的 proposalId', () => {
    const feed = parseGoalAiFeed({
      generatedAt: '2026-12-14T00:00:00Z',
      goals: [
        {
          code: 'G-01',
          proposals: [
            { id: 'aaaa1111', type: 'root', kind: 'view', ref: 'V2', why: '方向一致' },
            { id: 'bbbb2222', type: 'retitle', text: '把每天最清醒的兩小時留給自己的作品', why: '更具體' },
            { id: 'bad', type: 'root', kind: 'nope', ref: 'V1', why: '' },
          ],
          evidence: [
            { date: '2026-12-10', stance: 'drift', dim: 'calm', text: '連續加班三天', source: 'diary' },
            { date: '2026-12-13', stance: 'aligned', dim: 'mind', text: '完成原型', source: 'idea' },
          ],
        },
      ],
    })
    expect(feed).not.toBeNull()
    expect(feed!.goals[0]!.proposals).toHaveLength(2)
    expect(pendingProposalsForGoal('G-01', feed, new Set(['aaaa1111'])).map((p) => p.id)).toEqual(['bbbb2222'])
    expect(evidenceForGoal('G-01', feed).map((e) => e.date)).toEqual(['2026-12-13', '2026-12-10'])
  })
  it('parseGoalVerdicts 寬容處理', () => {
    const vs = parseGoalVerdicts({ verdicts: [{ id: 1, proposalId: 'abc123', goalCode: 'G-01', verdict: 'yes' }, { proposalId: 'bad' }] })
    expect(vs).toHaveLength(1)
    expect(vs[0]!.verdict).toBe('yes')
  })
})

describe('輔助函式', () => {
  it('isValidLinkRef 依 kind 驗證格式', () => {
    expect(isValidLinkRef('view', 'V2')).toBe(true)
    expect(isValidLinkRef('view', 'P2')).toBe(false)
    expect(isValidLinkRef('principle', 'P12')).toBe(true)
    expect(isValidLinkRef('insight', 'INS-2026-12-14-a1b2c3d4')).toBe(true)
    expect(isValidLinkRef('idea', 'IDEA-0042')).toBe(true)
    expect(isValidLinkRef('idea', 'IDEA-1')).toBe(false)
  })
  it('activeDaysSince 與 sortGoals', () => {
    expect(activeDaysSince('2026-12-01T08:00:00Z', '2026-12-14')).toBe(13)
    expect(activeDaysSince('bad', '2026-12-14')).toBeNull()
    const g1 = parseGoal({ code: 'G-02', title: 'B', status: 'paused' })!
    const g2 = parseGoal({ code: 'G-01', title: 'A', status: 'active' })!
    expect(sortGoals([g1, g2]).map((g) => g.code)).toEqual(['G-01', 'G-02'])
  })

  it('filterLinkCandidates 依關鍵字篩選並將未連結者排前', () => {
    const items = [
      { kind: 'view' as const, ref: 'V1', label: '時間觀', sub: '自主節奏', alreadyLinked: true },
      { kind: 'view' as const, ref: 'V2', label: '身體觀', sub: '穩定訓練支撐專注', alreadyLinked: false },
      { kind: 'principle' as const, ref: 'P1', label: '先小後大', sub: '最小可用版本', alreadyLinked: false },
    ]
    expect(filterLinkCandidates(items, '').map((x) => x.ref)).toEqual(['V2', 'P1', 'V1'])
    expect(filterLinkCandidates(items, '身體 訓練').map((x) => x.ref)).toEqual(['V2'])
    expect(filterLinkCandidates(items, 'p1').map((x) => x.ref)).toEqual(['P1'])
    expect(filterLinkCandidates(items, '不存在')).toEqual([])
  })
})

describe('出處的「不對」', () => {
  it('編號跟後端同一組答案，且符合後端收的格式', () => {
    expect(evidenceId('G-01', { date: '2026-12-20', text: '週末把報告做完' })).toBe('evce8c32226c40b9')
    expect(evidenceId('G-02', { date: '2026-12-20', text: '週末把報告做完' })).toBe('evaf3fa5154ad7e8')
    expect(evidenceId('G-01', { date: '', text: '' })).toMatch(/^[a-z0-9]{16}$/)
  })
  it('conclusion／ref 是選填；拿掉說不對的，其他不動', () => {
    const ev = (text: string, more = {}) => ({ date: '2026-12-20', stance: 'aligned', dim: null, text, source: 'diary', ...more })
    const feed = parseGoalAiFeed({ generatedAt: '', goals: [{ code: 'G-01', proposals: [], evidence: [ev('a', { ref: 'i1' }), ev('b')], conclusion: { text: '有在走', date: '2026-12-21' } }, { code: 'G-02', proposals: [], evidence: [ev('a')] }] })!
    expect(feed.goals[0]!.conclusion).toEqual({ text: '有在走', date: '2026-12-21' })
    expect(feed.goals[1]!.conclusion).toBeNull()
    expect(feed.goals[0]!.evidence.map((e) => e.ref)).toEqual(['i1', null])
    const left = withoutWrong(feed, new Set([evidenceId('G-01', { date: '2026-12-20', text: 'a' })]))!
    expect(left.goals.map((g) => g.evidence.map((e) => e.text))).toEqual([['b'], ['a']])
    expect(withoutWrong(null, new Set(['x']))).toBeNull()
  })
})
