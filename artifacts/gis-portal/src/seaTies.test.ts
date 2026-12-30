import { describe, expect, it } from 'vitest'
import { parseIdeaTies, parseWaySteps, withWaySteps } from './sea/seaTies'
import { knowOf } from './sea/seaThingData'
// @ts-expect-error 海面引擎是純 JS
import { waysAt, wayStops } from './sea/ways.js'
import type { Topic } from './knowledgeViewModel'

const star = (id: string, h: string | null) => ({ id, t: id, n: 3, u: '', w: '', one: '', judge: [], h })
const WAYS = parseWaySteps({ ways: [{ id: 'T1', h: 'aa', on: { c1: 'in', c2: 'out', c3: 7 } }, { id: 'T2', h: 'zz', on: { c1: 'in' } }, { h: 'aa' }, 'x'] })

describe('做法落在業務的步驟', () => {
  it('沒資料、壞資料都當沒有', () => {
    for (const x of [null, undefined, [], 'x', { ways: 'x' }]) expect(parseWaySteps(x).size).toBe(0)
    expect(WAYS.get('T1')).toEqual({ h: 'aa', on: { c1: 'in', c2: 'out' } })
  })
  it('登記簿沒寫的用判的；寫了別群業務、或業務不在海上就不套', () => {
    const at = (h: string | null, id = 'T1') => withWaySteps([star(id, h)], WAYS, new Set(['aa', 'bb']))[0]!
    expect(at(null)).toMatchObject({ h: 'aa', on: { c1: 'in' } }); expect(at('aa').on).toBeDefined()
    expect(at('bb')).toEqual(star('T1', 'bb')); expect(at(null, 'T2')).toEqual(star('T2', null)); expect(at(null, 'T9')).toEqual(star('T9', null))
  })
  it('句子照步驟分段，規定跟著它那一句走，對不到的算整個業務都適用；一句都不少', () => {
    const body = '## 步驟\n- 先收件\n- 交出去\n\n## 踩過的坑\n- 漏了章'
    const c = (id: string, section: string, text: string) => ({ id, section, status: 'active', origin: 'model', pinned: false, firstSeen: '', lastChanged: '', text })
    const topic = { id: 'T1', name: 'T1', body, growth: [], sources: [], claims: [c('c1', '步驟', '- 先收件'), c('c2', '步驟', '- 交出去'), c('c9', '踩過的坑', '- 漏了章')], steps: [{ id: 's1', title: '交', claim: 'c2', node: null, docs: [], why: { rules: [{ article: '第 1 條', text: '要蓋章' }], insights: [], pitfalls: [] }, cases: [] }] } as unknown as Topic
    const s = { ...withWaySteps([star('T1', null)], WAYS, new Set(['aa']))[0]!, know: knowOf(topic) }
    const arch = { harbourById: new Map([['aa', { route: { stops: [{ id: 'in', name: '收件' }, { id: 'mid', name: '中間' }, { id: 'out', name: '結案' }] } }]]) }
    const G = wayStops(s, arch) as Array<{ stop: string; parts: Array<{ t: string }> }>
    expect(G.map((g) => [g.stop, g.parts.map((p) => p.t)])).toEqual([['in', ['先收件']], ['out', ['交出去', '第 1 條　要蓋章']], ['', ['漏了章']]])
    // 海圖上被截短的同一句不重複列；真的不同的照列
    expect(waysAt({ stars: [{ ...s, know: { parts: [{ k: 'step', t: '每月月底（逢假日提前）填進度表寄給承辦人', id: 'c1' }] } }] }, 'aa', { id: 'in', how: [{ t: '每月月底（逢假日提前）填進…', from: 'T1' }, { t: '每月月底', from: 'T1' }, { t: '每月', from: 'T1' }, { t: '每月月初先開會討論', from: 'T1' }] }).step.map((x: { t: string }) => x.t)).toEqual(['每月月底（逢假日提前）填進度表寄給承辦人', '每月', '每月月初先開會討論'])
    expect(waysAt({ stars: [s] }, 'aa', { id: 'out' })).toMatchObject({ step: [{ t: '交出去' }], law: [{ t: '第 1 條　要蓋章' }] })
  })
})

it('想法的關聯：缺欄位補空，沒有編號的不收', () => {
  const T = parseIdeaTies({ ideas: [{ id: 'IDEA-0001', from: '整理時', to: [{ stop: 'aa/in', why: '快' }, { why: 'x' }], ins: [{ id: 'I1', t: '一句', d: '2026-12-01', why: '同' }, { id: 'I2' }] }, { from: 'x' }] })
  expect([...T]).toEqual([['IDEA-0001', { from: '整理時', quote: '', said: '', at: '', to: [{ stop: 'aa/in', why: '快' }], ins: [{ id: 'I1', t: '一句', d: '2026-12-01', why: '同' }] }]])
  expect(parseIdeaTies(null).size).toBe(0)
})
