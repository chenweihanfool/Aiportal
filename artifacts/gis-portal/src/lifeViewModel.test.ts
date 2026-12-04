// 「我的人生觀」純邏輯測試。資料全是虛構的。
import { describe, expect, it } from 'vitest'
import { facesByEvidence, facesOfIdea, facesOfInsights, lastDate, parseLifeViews, revisions, sharedWith, timeScale, viewHash, viewIdFromHash } from './lifeViewModel'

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

describe('4.7.0 人生觀標註', () => {
  const faces = parseLifeViews({ faces: [face('V1', [A]), face('V2', [B, C]), face('V3', [A, C])] })!.faces
  it('facesOfInsights：依面向原順序、不重複；空輸入與沒對到回空', () => {
    expect(facesOfInsights([C, A], faces)).toEqual([{ id: 'V1', name: '面向V1' }, { id: 'V2', name: '面向V2' }, { id: 'V3', name: '面向V3' }])
    expect(facesOfInsights([B], faces).map((f) => f.id)).toEqual(['V2'])
    expect(facesOfInsights([], faces)).toEqual([])
    expect(facesOfInsights([''], faces)).toEqual([])
    expect(facesOfInsights(['INS-2026-12-31-ffffffff'], faces)).toEqual([])
    expect(facesOfInsights([A], [])).toEqual([])
  })
  it('facesOfIdea：來源想法或收下後的想法編號都算；別的想法的卡不算', () => {
    const cards = [
      { source: 'IDEA-0001', ideaId: null, insight: { id: A } },
      { source: 'IDEA-0002', ideaId: 'IDEA-0009', insight: { id: B } },
      { source: 'IDEA-0003', ideaId: null, insight: { id: C } },
    ]
    expect(facesOfIdea('IDEA-0001', cards, faces).map((f) => f.id)).toEqual(['V1', 'V3'])
    expect(facesOfIdea('IDEA-0009', cards, faces).map((f) => f.id)).toEqual(['V2'])
    expect(facesOfIdea('IDEA-0002', cards, faces).map((f) => f.id)).toEqual(['V2'])
    expect(facesOfIdea('IDEA-0404', cards, faces)).toEqual([])
  })
  it('viewHash／viewIdFromHash 來回；格式不對回 null', () => {
    expect(viewHash('V3')).toBe('#view/V3')
    expect(viewIdFromHash('#view/V3')).toBe('V3')
    expect(viewIdFromHash('#view/V12')).toBe('V12')
    expect(viewIdFromHash('#view/')).toBeNull()
    expect(viewIdFromHash('#view/X3')).toBeNull()
    expect(viewIdFromHash('#view/V3/x')).toBeNull()
    expect(viewIdFromHash('#insight/V3')).toBeNull()
  })
})
