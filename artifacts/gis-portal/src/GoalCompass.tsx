// 目標航向羅盤元件（5.0.0 MERIDIAN）：對照 v2 迷你刻盤（88×88）與大型方位航向儀（240×210）。
// 指針只用 CSS transform: rotate(...) 動畫，尊重 prefers-reduced-motion。
import { compassTelemetry, type GoalAlignment } from './goalsModel'

/** 迷你方位刻盤（首頁與 #future 目標分頁用） */
export function GoalCompassMini({ alignment }: { alignment: GoalAlignment }) {
  const tel = compassTelemetry(alignment)
  return (
    <svg
      className="vector-mini-svg"
      width="88"
      height="88"
      viewBox="0 0 88 88"
      role="img"
      aria-label={`航向偏角 ${tel.signStr}（${tel.label}）`}
      data-testid="goal-compass-mini"
      data-angle={tel.needleDeg}
      data-band={tel.band}
    >
      <circle cx="44" cy="44" r="34" fill="none" stroke="rgba(190,218,226,0.16)" strokeWidth="1" />
      <path d="M 38 10.6 A 34 34 0 0 1 50 10.6" fill="none" stroke="rgba(79,209,139,0.55)" strokeWidth="2.5" />
      <line x1="44" y1="6" x2="44" y2="14" stroke="rgba(79,209,139,0.85)" strokeWidth="1.2" />
      <line x1="12" y1="44" x2="18" y2="44" stroke="rgba(190,218,226,0.22)" strokeWidth="1" />
      <line x1="70" y1="44" x2="76" y2="44" stroke="rgba(190,218,226,0.22)" strokeWidth="1" />
      <g className="azimuth-mini-needle" style={{ transform: `rotate(${tel.needleDeg}deg)` }}>
        <line x1="44" y1="44" x2="44" y2="14" stroke={tel.color} strokeWidth="2" strokeLinecap="round" />
        <polygon points="44,11 40.5,18 47.5,18" fill={tel.color} />
      </g>
      <circle cx="44" cy="44" r="3" fill={tel.color} />
    </svg>
  )
}

const LARGE_TICKS = (() => {
  const out: Array<{ a: number; x1: string; y1: string; x2: string; y2: string; stroke: string; sw: number }> = []
  for (let a = -60; a <= 60; a += 5) {
    const major = a % 15 === 0
    const rad = ((a - 90) * Math.PI) / 180
    const r1 = major ? 84 : 90
    const r2 = 98
    out.push({
      a,
      x1: (120 + r1 * Math.cos(rad)).toFixed(1),
      y1: (120 + r1 * Math.sin(rad)).toFixed(1),
      x2: (120 + r2 * Math.cos(rad)).toFixed(1),
      y2: (120 + r2 * Math.sin(rad)).toFixed(1),
      stroke: a === 0 ? '#4fd18b' : major ? 'rgba(190,218,226,0.42)' : 'rgba(190,218,226,0.16)',
      sw: a === 0 ? 2 : 1,
    })
  }
  return out
})()

/** 大型精密方位航向儀（#goal/<code> 聚焦室專用） */
export function GoalCompassLarge({ alignment }: { alignment: GoalAlignment }) {
  const tel = compassTelemetry(alignment)
  return (
    <svg
      width="240"
      height="210"
      viewBox="0 0 240 210"
      role="img"
      aria-label={`目標航向羅盤偏角 ${tel.signStr}（${tel.label}）`}
      data-testid="goal-compass-large"
      data-angle={tel.needleDeg}
      data-band={tel.band}
    >
      <circle cx="120" cy="120" r="98" fill="none" stroke="rgba(190,218,226,0.10)" strokeWidth="1" />
      <circle cx="120" cy="120" r="66" fill="none" stroke="rgba(190,218,226,0.08)" strokeDasharray="3 5" strokeWidth="1" />
      <path d="M 103 23.5 A 98 98 0 0 1 137 23.5" fill="none" stroke="rgba(79,209,139,0.52)" strokeWidth="3.5" />
      <line x1="20" y1="120" x2="220" y2="120" stroke="rgba(190,218,226,0.12)" strokeWidth="1" />
      <line x1="120" y1="20" x2="120" y2="195" stroke="rgba(190,218,226,0.09)" strokeDasharray="2 4" strokeWidth="1" />
      {LARGE_TICKS.map((t) => (
        <line key={t.a} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={t.stroke} strokeWidth={t.sw} />
      ))}
      <text x="120" y="14" textAnchor="middle" fill="#4fd18b" fontFamily="ui-monospace,monospace" fontSize="9" letterSpacing="1">
        0° TRUE
      </text>
      <text x="34" y="68" textAnchor="middle" fill="#83949c" fontFamily="ui-monospace,monospace" fontSize="8">
        -45°
      </text>
      <text x="206" y="68" textAnchor="middle" fill="#83949c" fontFamily="ui-monospace,monospace" fontSize="8">
        +45°
      </text>
      <g
        className="azimuth-needle"
        data-testid="goal-needle"
        data-angle={tel.needleDeg}
        style={{ transform: `rotate(${tel.needleDeg}deg)` }}
      >
        <line x1="120" y1="146" x2="120" y2="34" stroke={tel.color} strokeWidth="2.2" strokeLinecap="round" />
        <polygon points="120,26 114,40 126,40" fill={tel.color} />
        <circle cx="120" cy="120" r="14" fill="none" stroke={tel.color} strokeOpacity="0.35" strokeWidth="1" />
      </g>
      <circle cx="120" cy="120" r="4.5" fill={tel.color} />
    </svg>
  )
}
