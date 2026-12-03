// 「我的人生觀」純邏輯測試。資料全是虛構的。
import { describe, expect, it } from 'vitest'
import { facesByEvidence, lastDate, parseLifeViews, revisions, sharedWith, timeScale } from './lifeViewModel'

const A = 'INS-2026-01-02-0000000a', B = 'INS-2026-03-04-0000000b', C = 'INS-2025-05-06-0000000c'
const face = (id: string, ev: string[], extra: Record<string, unknown> = {}) => ({
  id, name: `面向${id}`, sub: '副標', state: '成熟', claim: '先寫下來再做。',
  rounds: [{ date: '2026-01-02', act: '立', text: '先寫。', why: '', ev: [A], by: '' }, { date: '2026-03-04', act: '改寫', text: '先寫下來再做。', why: '更準', ev: [B], by: '你點頭' },
    { date: '2026-03-05', act: '不採用', text: '', why: '', ev: [], by: '你' }],
  tension: { title: '週末', text: '週末呢？', ev: [A] }, principles: [{ id: 'P1', name: '寫下', text: '先寫。' }], ev, proposal: null, ...extra,
})

describe('parseLifeViews', () => {
  it('合格的照收，壞掉的單一面向丟掉；一個都沒有回 null', () => {
    const p = parseLifeViews({ generatedAt: '2026-12-01', basis: { insights: 9, used: 3 },
      faces: [face('V1', [A, B]), { id: '', claim: 'x' }, { ...face('V2', []), claim: '' }, face('V1', [C]), face('V3', [C], { proposal: { id: 'abc123', date: '2026-12-01', act: '改寫', text: '新句。', why: '', ev: [], by: 'GLM', tension: null } })],
      thin: [{ name: '娛樂觀', note: '一則', ev: [C] }, { name: '' }], notView: [A, 3], unassigned: [{ id: 'P9', name: '新', text: '新句' }], lastRun: null })!
    expect(p.faces.map((f) => f.id)).toEqual(['V1', 'V3'])
    expect(p.faces[1]!.proposal?.text).toBe('新句。')
    expect(p.thin).toHaveLength(1)
    expect(p.notView).toEqual([A])
    expect(p.insights).toBe(9)
    expect(parseLifeViews({ faces: [] })).toBeNull()
    expect(parseLifeViews('x')).toBeNull()
    expect(parseLifeViews({ faces: [face('V1', [], { proposal: { id: '', text: 'x' } })] })!.faces[0]!.proposal).toBeNull()
  })
})

describe('面向的衍生值', () => {
  const faces = parseLifeViews({ faces: [face('V1', [A, B]), face('V2', [B, C]), face('V3', [A, B, C])] })!.faces
  it('共用依據：多的在前', () => {
    const by = facesByEvidence(faces)
    expect(by.get(B)).toEqual(['V1', 'V2', 'V3'])
    expect(sharedWith(faces[0]!, by, faces)).toEqual([{ id: 'V3', name: '面向V3', n: 2 }, { id: 'V2', name: '面向V2', n: 1 }])
  })
  it('改過幾版只算有字的輪次、立不算；最近日期取依據', () => {
    expect(revisions(faces[0]!)).toBe(1)
    const date = new Map([[A, '2026-01-02'], [B, '2026-03-04']])
    expect(lastDate(faces[0]!, (id) => date.get(id))).toBe('2026-03-04')
    expect(lastDate(faces[0]!, () => undefined)).toBe('2026-03-05')
  })
  it('時間軸從最早那年年初到最晚那年年底', () => {
    const t = timeScale(['2025-05-06', '2026-03-04', '', 'x'])
    expect([t.from, t.to]).toEqual(['2025', '2026'])
    expect(t.pos('2025-01-01')).toBe(0)
    expect(t.pos('2026-12-31')).toBe(1)
    expect(t.pos('2030-01-01')).toBe(1)
  })
})
