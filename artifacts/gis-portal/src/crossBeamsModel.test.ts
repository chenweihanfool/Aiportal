import { describe, expect, it } from 'vitest'
import { BEAMS_MIN_WIDTH, computeCrossBeams } from './crossBeamsModel'

describe('computeCrossBeams（跨時態光束座標計算）', () => {
  const stage = { left: 100, top: 80 }
  const past = [
    { left: 100, right: 360, top: 140, height: 40 },
    { left: 100, right: 360, top: 200, height: 40 },
  ]
  const dims = [
    { left: 420, right: 720, top: 180, height: 30 },
    { left: 420, right: 720, top: 220, height: 30 },
  ]
  const goal = { left: 780, right: 1120, top: 150, height: 120 }

  it('桌機寬度計算 過去→此刻 與 此刻→未來 貝茲曲線與端點', () => {
    const res = computeCrossBeams({ stageRect: stage, pastRects: past, dimRects: dims, goalRect: goal, viewportWidth: 1440 })
    expect(res.goalPoint).toEqual({ x: 680, y: 118 }) // 150-80 + min(48, 50.4) = 118
    expect(res.paths).toHaveLength(4)
    expect(res.paths.filter((p) => p.kind === 'past-now')).toHaveLength(2)
    expect(res.paths.filter((p) => p.kind === 'now-future')).toHaveLength(2)
    expect(res.paths[0]!.from).toEqual({ x: 260, y: 80 })
    expect(res.paths[0]!.to).toEqual({ x: 320, y: 115 })
    expect(res.paths[0]!.d).toMatch(/^M 260\.0 80\.0 C /)
  })

  it('窄螢幕（手機／平板 ≤1080）不畫線', () => {
    const res = computeCrossBeams({ stageRect: stage, pastRects: past, dimRects: dims, goalRect: goal, viewportWidth: BEAMS_MIN_WIDTH - 1 })
    expect(res.paths).toEqual([])
    expect(res.goalPoint).toBeNull()
  })

  it('沒有 goalRect 回空', () => {
    const res = computeCrossBeams({ stageRect: stage, pastRects: past, dimRects: dims, goalRect: null, viewportWidth: 1440 })
    expect(res.paths).toEqual([])
    expect(res.goalPoint).toBeNull()
  })

  it('目標沒有面向但有過去根據時，直接從過去連到目標', () => {
    const res = computeCrossBeams({ stageRect: stage, pastRects: past, dimRects: [], goalRect: goal, viewportWidth: 1440 })
    expect(res.paths).toHaveLength(2)
    expect(res.paths[0]!.kind).toBe('past-future')
    expect(res.paths[0]!.to).toEqual(res.goalPoint)
  })
})
