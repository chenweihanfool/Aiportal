// 首頁跨時態 SVG 關聯光束元件（5.0.0 MERIDIAN）：
// 只在 hover 或鎖定「⟡ 檢視跨時態關聯」時繪製；用 useEffect（非 useLayoutEffect）＋ ResizeObserver 量測 DOM，
// 透過 crossBeamsModel.ts 純函式計算貝茲路徑；手機／窄螢幕（≤1080px）不畫線只保留高亮。
import { useEffect, useState, type RefObject } from 'react'
import { computeCrossBeams, type AnchorRect, type CrossBeamsResult } from './crossBeamsModel'
import type { Goal } from './goalsModel'
import { goalAnchorSets } from './meridianHomeModel'

const EMPTY: CrossBeamsResult = { paths: [], goalPoint: null }

function toRect(el: Element): AnchorRect {
  const r = el.getBoundingClientRect()
  return { left: r.left, right: r.right, top: r.top, height: r.height }
}

export function CrossBeams({
  stageRef,
  activeGoal,
  measureKey,
}: {
  stageRef: RefObject<HTMLDivElement | null>
  activeGoal: Goal | null
  measureKey: string
}) {
  const [result, setResult] = useState<CrossBeamsResult>(EMPTY)

  useEffect(() => {
    const stage = stageRef.current
    if (!stage || !activeGoal) {
      setResult(EMPTY)
      return
    }

    let rafId = 0
    const measure = () => {
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => {
        const el = stageRef.current
        if (!el) return
        const sets = goalAnchorSets(activeGoal)
        const sRect = el.getBoundingClientRect()

        const pastRects: AnchorRect[] = []
        el.querySelectorAll('[data-anchor-lv]').forEach((node) => {
          const id = node.getAttribute('data-anchor-lv')
          if (id && sets.views.has(id)) pastRects.push(toRect(node))
        })
        el.querySelectorAll('[data-anchor-prin]').forEach((node) => {
          const id = node.getAttribute('data-anchor-prin')
          if (id && sets.principles.has(id)) pastRects.push(toRect(node))
        })

        const dimRects: AnchorRect[] = []
        el.querySelectorAll('[data-anchor-dim]').forEach((node) => {
          const id = node.getAttribute('data-anchor-dim')
          if (id && sets.dims.has(id)) dimRects.push(toRect(node))
        })

        const goalEl = el.querySelector(`[data-anchor-goal="${CSS.escape(activeGoal.code)}"]`)
        const goalRect = goalEl ? toRect(goalEl) : null

        setResult(
          computeCrossBeams({
            stageRect: { left: sRect.left, top: sRect.top },
            pastRects,
            dimRects,
            goalRect,
            viewportWidth: window.innerWidth,
          }),
        )
      })
    }

    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(stage)
    window.addEventListener('resize', measure, { passive: true })
    return () => {
      cancelAnimationFrame(rafId)
      ro?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [stageRef, activeGoal, measureKey])

  return (
    <svg
      className="thread-layer"
      data-testid="cross-beams"
      data-active={activeGoal ? activeGoal.code : ''}
      aria-hidden="true"
    >
      {result.paths.length > 0 && (
        <>
          <defs>
            <linearGradient id="m-grad-pn" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#a896ff" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#3ce8c6" stopOpacity="0.85" />
            </linearGradient>
            <linearGradient id="m-grad-nf" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#3ce8c6" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#f5b84d" stopOpacity="0.95" />
            </linearGradient>
            <linearGradient id="m-grad-pf" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#a896ff" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#f5b84d" stopOpacity="0.95" />
            </linearGradient>
          </defs>
          {result.paths.map((p) => {
            const stroke = p.kind === 'past-now' ? 'url(#m-grad-pn)' : p.kind === 'now-future' ? 'url(#m-grad-nf)' : 'url(#m-grad-pf)'
            const dotColor = p.kind === 'now-future' ? '#3ce8c6' : '#a896ff'
            return (
              <g key={p.id}>
                <path className="thread-path" data-testid="cross-beam-path" stroke={stroke} d={p.d} />
                <circle cx={p.from.x} cy={p.from.y} r="3" fill={dotColor} />
              </g>
            )
          })}
          {result.goalPoint && <circle cx={result.goalPoint.x} cy={result.goalPoint.y} r="4.2" fill="#f5b84d" />}
        </>
      )}
    </svg>
  )
}
