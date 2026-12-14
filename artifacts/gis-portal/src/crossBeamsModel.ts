// 首頁跨時態 SVG 關聯光束的純座標計算（5.0.0 MERIDIAN）：不碰 DOM，給 CrossBeams.tsx 與 vitest 用。

export const BEAMS_MIN_WIDTH = 1081

export interface AnchorRect {
  left: number
  right: number
  top: number
  height: number
}

export interface BeamPoint {
  x: number
  y: number
}

export interface BeamPath {
  id: string
  kind: 'past-now' | 'now-future' | 'past-future'
  d: string
  from: BeamPoint
  to: BeamPoint
}

export interface CrossBeamsInput {
  stageRect: Pick<AnchorRect, 'left' | 'top'>
  pastRects: readonly AnchorRect[]
  dimRects: readonly AnchorRect[]
  goalRect: AnchorRect | null
  viewportWidth: number
}

export interface CrossBeamsResult {
  paths: BeamPath[]
  goalPoint: BeamPoint | null
}

const fmt = (n: number): string => n.toFixed(1)

function cubicPath(x1: number, y1: number, x2: number, y2: number, k1 = 0.48, k2 = 0.48): string {
  const dx = x2 - x1
  const cx1 = x1 + dx * k1
  const cx2 = x2 - dx * k2
  return `M ${fmt(x1)} ${fmt(y1)} C ${fmt(cx1)} ${fmt(y1)}, ${fmt(cx2)} ${fmt(y2)}, ${fmt(x2)} ${fmt(y2)}`
}

/** 計算「過去根據 → 此刻面向 → 未來目標」的貝茲光束路徑；窄螢幕（≤1080）或無目標回空。 */
export function computeCrossBeams({ stageRect, pastRects, dimRects, goalRect, viewportWidth }: CrossBeamsInput): CrossBeamsResult {
  if (!goalRect || viewportWidth < BEAMS_MIN_WIDTH) {
    return { paths: [], goalPoint: null }
  }

  const gx = goalRect.left - stageRect.left
  const gy = goalRect.top - stageRect.top + Math.min(48, goalRect.height * 0.42)
  const goalPoint: BeamPoint = { x: gx, y: gy }
  const paths: BeamPath[] = []

  if (dimRects.length > 0) {
    pastRects.forEach((r1, idx) => {
      const r2 = dimRects[idx % dimRects.length]!
      const x1 = r1.right - stageRect.left
      const y1 = r1.top - stageRect.top + r1.height / 2
      const x2 = r2.left - stageRect.left
      const y2 = r2.top - stageRect.top + r2.height / 2
      paths.push({
        id: `pn-${idx}`,
        kind: 'past-now',
        d: cubicPath(x1, y1, x2, y2, 0.48, 0.48),
        from: { x: x1, y: y1 },
        to: { x: x2, y: y2 },
      })
    })

    dimRects.forEach((r1, idx) => {
      const x1 = r1.right - stageRect.left
      const y1 = r1.top - stageRect.top + r1.height / 2
      paths.push({
        id: `nf-${idx}`,
        kind: 'now-future',
        d: cubicPath(x1, y1, gx, gy, 0.5, 0.45),
        from: { x: x1, y: y1 },
        to: goalPoint,
      })
    })
  } else {
    // 若目標未勾選面向但有過去根據，直接從過去連到未來目標
    pastRects.forEach((r1, idx) => {
      const x1 = r1.right - stageRect.left
      const y1 = r1.top - stageRect.top + r1.height / 2
      paths.push({
        id: `pf-${idx}`,
        kind: 'past-future',
        d: cubicPath(x1, y1, gx, gy, 0.48, 0.45),
        from: { x: x1, y: y1 },
        to: goalPoint,
      })
    })
  }

  return { paths, goalPoint }
}
