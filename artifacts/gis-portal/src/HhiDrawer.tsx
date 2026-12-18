// 幸福指數抽屜（5.3.0 改版）：01 最近好不好 → 02 為什麼 → 03 什麼事讓你變好 → 04 更多（收合）。
// 邏輯在 hhiPageModel.ts；成長軌跡、里程碑、六面向卡片由 MeridianHome 以 slot 傳進來，沿用原元件。
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { HhiHistoryPoint } from './boardApi'
import { DIMENSIONS } from './dimensions'
import { digestDiary, md } from './diaryDigest'
import { hhiTone } from './format'
import {
  dayDetail, dimWeek, hhiSeries, nowSummary, pattern, recipeTable, weakestOften,
  type DayPoint, type DimWeek, type NowSummary,
} from './hhiPageModel'
import type { DailyLife } from './milestones'
import { themedColor } from './theme'
import { apiFetchDiary } from './yearAgo'
import './hhiDrawer.css'

const toneColor = (v: number) => themedColor(hhiTone(v).color)
const signed = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x)}`
const ACT_ICON: Record<string, string> = { 見人: '🤝', 新店: '☕', 旅行: '🧳', 運動: '🏃' }

// ── 走勢圖 ──
function Chart({ series, sel, onPick }: { series: readonly DayPoint[]; sel: string | null; onPick: (d: string) => void }) {
  const W = 640, H = 210, L = 30, R = 10, T = 12, B = 24
  if (series.length < 2) return <p className="hz-hint">有分數的日子還不到 2 天，走勢圖之後才畫得出來。</p>
  const vs = series.map((p) => p.v)
  const lo = Math.floor((Math.min(...vs) - 4) / 5) * 5, hi = Math.ceil((Math.max(...vs) + 4) / 5) * 5
  const t0 = Date.parse(`${series[0]!.date}T00:00:00Z`), t1 = Date.parse(`${series[series.length - 1]!.date}T00:00:00Z`)
  const x = (d: string) => L + ((Date.parse(`${d}T00:00:00Z`) - t0) / Math.max(1, t1 - t0)) * (W - L - R)
  const y = (v: number) => T + ((hi - v) / (hi - lo)) * (H - T - B)
  const ma = series.map((_, i) => { const w = series.slice(Math.max(0, i - 6), i + 1); return w.reduce((s, p) => s + p.v, 0) / w.length })
  const ticks: number[] = []
  for (let v = lo; v <= hi; v += hi - lo > 30 ? 10 : 5) ticks.push(v)
  const step = Math.max(1, Math.round(series.length / 5))
  const dense = series.length > 45
  return (
    <svg className="hz-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="每天的幸福指數走勢" data-testid="hz-chart">
      {ticks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="hz-grid" /><text x={2} y={y(v) + 3}>{v}</text></g>)}
      <polyline className="hz-ma" points={series.map((p, i) => `${x(p.date).toFixed(1)},${y(ma[i]!).toFixed(1)}`).join(' ')} />
      {series.slice(1).map((p, i) => {
        const a = series[i]!
        return <line key={p.date} x1={x(a.date)} y1={y(a.v)} x2={x(p.date)} y2={y(p.v)} className={p.v > a.v ? 'hz-ln hz-ln--up' : 'hz-ln'} />
      })}
      {series.map((p) => {
        const on = p.date === sel
        return (
          <circle key={p.date} cx={x(p.date)} cy={y(p.v)} r={on ? 6 : dense ? 2 : 3.2} className={`hz-pt${on ? ' hz-pt--on' : ''}`}
            style={on ? undefined : { fill: toneColor(p.v) }} tabIndex={0} role="button" aria-label={`${md(p.date)} ${Math.round(p.v)} 分，看那天`}
            onClick={() => onPick(p.date)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(p.date) } }}>
            <title>{`${md(p.date)}：${Math.round(p.v)}`}</title>
          </circle>
        )
      })}
      {series.map((p, i) => ((series.length - 1 - i) % step === 0
        ? <text key={`t${p.date}`} x={Math.min(x(p.date) - 12, W - R - 30)} y={H - 6}>{md(p.date)}</text> : null))}
      <text x={W - R - 70} y={T + 8}>--- 7 天平均</text>
    </svg>
  )
}

// ── 點選的那一天 ──
function DayCard({ pw, series, life, date, onOpenDay }: { pw: string; series: readonly DayPoint[]; life: DailyLife | null; date: string; onOpenDay: (d: string) => void }) {
  const d = useMemo(() => dayDetail(series, life, date), [series, life, date])
  const [diary, setDiary] = useState<string[] | null>(null)
  useEffect(() => {
    const ac = new AbortController()
    setDiary(null)
    apiFetchDiary(pw, date, ac.signal).then((b) => { if (!ac.signal.aborted) setDiary(digestDiary(b).items) }, () => { if (!ac.signal.aborted) setDiary([]) })
    return () => ac.abort()
  }, [pw, date])
  if (!d) return null
  return (
    <div className="hz-day" data-testid="hz-day">
      <h4>
        {md(d.date)}
        <span className="hz-num" style={{ color: toneColor(d.v) }}>{Math.round(d.v)}</span>
        {d.delta !== null && <span className={`hz-num ${d.delta >= 0 ? 'hz-up' : 'hz-down'}`}>{signed(d.delta)}</span>}
        <button type="button" className="hz-link" onClick={() => onOpenDay(d.date)}>看那天完整內容 →</button>
      </h4>
      <div className="hz-dims">
        面向變化：{d.dims.length > 0
          ? d.dims.map((x) => <span key={x.label}>{x.icon} {x.label} <b className={x.d > 0 ? 'hz-up' : 'hz-down'}>{signed(x.d)}</b></span>)
          : <span>{d.delta === null ? '前一天沒有分數，無法比較' : '都在 ±1 以內'}</span>}
      </div>
      {d.life.length > 0
        ? <ul className="hz-life">{d.life.map((x, i) => <li key={i}><span className="hz-tag">{x.tag}</span>{x.text}</li>)}</ul>
        : <p className="hz-hint">那天沒有記到見人、新店、旅行、運動、作品或心得。</p>}
      <details className="hz-diary">
        <summary>{diary === null ? '讀取當天日記…' : `當天日記紀錄 ${diary.length} 件`}</summary>
        {diary && diary.length > 0 && <ul>{diary.map((t, i) => <li key={i}>{t}</li>)}</ul>}
      </details>
    </div>
  )
}

function Verdict({ now, dims }: { now: NowSummary; dims: DimWeek[] }) {
  const ups = dims.filter((r) => r.delta !== null && r.delta >= 1).slice(0, 2)
  const downs = dims.filter((r) => r.delta !== null && r.delta <= -1).slice(-1)
  if (now.diff === null) return <p className="hz-verdict">這週或上週的分數不到 3 天，先不比較。</p>
  const flat = Math.abs(now.diff) < 1
  return (
    <p className="hz-verdict" data-testid="hz-verdict">
      這週比上週{flat ? <b>差不多</b> : <> <b className={now.diff > 0 ? 'hz-up' : 'hz-down'}>{now.diff > 0 ? '高' : '低'} {Math.abs(now.diff)} 分</b></>}
      {now.peak30 && <>，{md(now.peak30.date)} 衝到近 30 天最高 {Math.round(now.peak30.v)}</>}。
      {ups.length > 0 && <>往上主要是{ups.map((r, i) => <span key={r.key}>{i > 0 && '和'}<b>{r.label}</b></span>)}。</>}
      {downs.length > 0 && <>拉低的是<b className="hz-down">{downs[0]!.label}</b>。</>}
    </p>
  )
}

export function HhiDrawer({ pw, history, today, life, prevYm, summaryData, onOpenDay, onOpenMonth, onGotoDim, growth, gauges }: {
  pw: string
  history: readonly HhiHistoryPoint[]
  today: string
  /** null＝還在讀或讀不到 */
  life: DailyLife | null
  prevYm: string
  summaryData: Record<string, unknown> | undefined | null
  onOpenDay: (date: string) => void
  onOpenMonth: (ym: string) => void
  onGotoDim: (key: string) => void
  growth: ReactNode
  gauges: ReactNode
}) {
  const [range, setRange] = useState<30 | 90>(30)
  const s30 = useMemo(() => hhiSeries(history, today, 30), [history, today])
  const shown = useMemo(() => (range === 30 ? s30 : hhiSeries(history, today, 90)), [range, s30, history, today])
  const now = useMemo(() => nowSummary(s30, today), [s30, today])
  const dims = useMemo(() => dimWeek(s30, today), [s30, today])
  const weak = useMemo(() => weakestOften(s30), [s30])
  const recipe = useMemo(() => recipeTable(history, life, prevYm), [history, life, prevYm])
  const pat = useMemo(() => pattern(s30, today), [s30, today])
  const [sel, setSel] = useState<string | null>(null)
  const pickDefault = now.best7?.date ?? now.latest?.date ?? null
  const day = sel && shown.some((p) => p.date === sel) ? sel : pickDefault

  const live = typeof summaryData?.['displayedScore'] === 'number' ? summaryData['displayedScore'] as number : null
  const score = live ?? now.latest?.v ?? null
  // 即時分數讀不到時退回歷史最後一筆，那筆不是今天就標日期
  const scoreLabel = live !== null || now.latest?.date === today ? '今天' : now.latest ? md(now.latest.date) : ''
  const provisional = summaryData?.['isSnapshotFinal'] === false
  const weights = summaryData?.['weights'] as Record<string, number | undefined> | undefined
  const weightOf = (key: string) => {
    const d = DIMENSIONS.find((x) => x.key === key)
    return d ? Math.round((weights?.[d.weightKey] ?? d.defaultWeight) * 100) : null
  }
  const maxAbs = Math.max(4, ...dims.map((r) => Math.abs(r.delta ?? 0)))
  const prevM = Number(prevYm.slice(5, 7))

  return (
    <div className="hz-root" data-testid="hhi-drawer-content">
      {/* 01 最近好不好 */}
      <section className="hz-sec" data-testid="hz-now">
        <div className="hz-eyebrow">01 · 最近好不好</div>
        <div className="hz-now">
          <div>
            <div className="hz-score" style={score !== null ? { color: toneColor(score) } : undefined}>{score !== null ? Math.round(score) : '—'}</div>
            <div className="hz-meta">
              {scoreLabel}{now.avg7 !== null && <> · 近 7 天平均 <b className="hz-num">{now.avg7}</b></>}
            </div>
            {score !== null && <span className="hz-chip" style={{ color: toneColor(score) }}>{hhiTone(score).label}</span>}
            {provisional && <span className="hz-chip hz-chip--warn">今日暫定</span>}
            <Verdict now={now} dims={dims} />
          </div>
          <div>
            <div className="hz-box">
              <div className="hz-box-head">
                <span>每天的分數（點一下看那天）</span>
                <span className="hz-seg">
                  {([30, 90] as const).map((n) => (
                    <button key={n} type="button" className={range === n ? 'on' : ''} aria-pressed={range === n} onClick={() => setRange(n)}>{n} 天</button>
                  ))}
                </span>
              </div>
              <Chart series={shown} sel={day} onPick={setSel} />
            </div>
            {day && <DayCard pw={pw} series={shown} life={life} date={day} onOpenDay={onOpenDay} />}
          </div>
        </div>
      </section>

      {/* 02 為什麼 */}
      <section className="hz-sec" data-testid="hz-why">
        <div className="hz-eyebrow">02 · 為什麼：六個面向這週和上週比</div>
        <div className="hz-why">
          <div>
            <div className="hz-axis"><span>面向</span><span>現在</span><span className="hz-axis-mid"><em>← 拉低</em><em>拉高 →</em></span><span>變化</span></div>
            {dims.map((r) => {
              const w = r.delta === null ? 0 : (Math.abs(r.delta) / maxAbs) * 50
              return (
                <button type="button" key={r.key} className="hz-dim" onClick={() => onGotoDim(r.key)} data-testid={`hz-dim-${r.key}`}>
                  <span className="hz-dim-name">{r.icon} {r.label}<small>佔 {weightOf(r.key)}%</small></span>
                  <span className="hz-num">{r.current ?? '—'}</span>
                  <span className="hz-bar">
                    {r.delta !== null && <i className={r.delta >= 0 ? 'hz-bar-up' : 'hz-bar-down'}
                      style={{ [r.delta >= 0 ? 'left' : 'right']: '50%', width: `${w}%`, opacity: Math.abs(r.delta) < 1 ? 0.35 : 0.85 }} />}
                  </span>
                  <span className={`hz-num ${r.delta === null ? '' : r.delta >= 0 ? 'hz-up' : 'hz-down'}`}>{r.delta === null ? '—' : signed(r.delta)}</span>
                </button>
              )
            })}
            <p className="hz-foot">點一列進該面向的頁面。變化＝近 7 天平均減前 7 天平均（各至少 3 天才算）。</p>
          </div>
          <aside className="hz-side">
            {weak && <p className="hz-warn">最常拖後腿的是 <b>{weak.icon} {weak.label}</b>：近 30 天有 {weak.count}／{weak.total} 天是最低的一項。</p>}
            {(now.best7 || now.worst7) && (
              <>
                <h5>這週最好／最差</h5>
                <p>
                  {now.best7 && <button type="button" className="hz-link" onClick={() => setSel(now.best7!.date)}>最好 <b className="hz-up">{md(now.best7.date)} {Math.round(now.best7.v)}</b></button>}
                  {now.worst7 && now.worst7.date !== now.best7?.date && <button type="button" className="hz-link" onClick={() => setSel(now.worst7!.date)}>最差 <b className="hz-down">{md(now.worst7.date)} {Math.round(now.worst7.v)}</b></button>}
                </p>
              </>
            )}
          </aside>
        </div>
      </section>

      {/* 03 什麼事讓你變好 */}
      <section className="hz-sec" data-testid="hz-recipe">
        <div className="hz-eyebrow">03 · 什麼事讓你變好</div>
        {life === null ? <p className="hz-hint">讀取生活紀錄中…</p> : recipe.length === 0 ? <p className="hz-hint">還沒有生活紀錄。</p> : (
          <table className="hz-table">
            <thead><tr><th>做了這件事</th><th>天數</th><th>隔天分數，跟沒做的日子比</th><th>可信度</th><th>{prevM} 月</th></tr></thead>
            <tbody>
              {recipe.map((r) => {
                const n = Math.min(r.yes, r.no)
                return (
                  <tr key={r.label}>
                    <td>{ACT_ICON[r.label] ?? ''} {r.label}</td>
                    <td className="hz-num">{r.yes}</td>
                    {r.diff === null ? (
                      <td colSpan={2}><span className="hz-pend"><span className="hz-pb"><i style={{ width: `${Math.min(100, (n / 5) * 100)}%` }} /></span>累積中 {n}／5 天，先不下結論</span></td>
                    ) : (
                      <>
                        <td>
                          <span className="hz-effect">
                            <span className="hz-mini"><i className={Math.abs(r.diff) < 0.5 ? '' : r.diff > 0 ? 'hz-bar-up' : 'hz-bar-down'}
                              style={{ [r.diff >= 0 ? 'left' : 'right']: '50%', width: `${Math.min(50, (Math.abs(r.diff) / 3) * 50)}%` }} /></span>
                            <span className={Math.abs(r.diff) < 0.5 ? '' : r.diff > 0 ? 'hz-up' : 'hz-down'}>
                              {Math.abs(r.diff) < 0.5 ? '差不多' : `${r.diff > 0 ? '多' : '少'} ${Math.abs(r.diff)} 分`}
                            </span>
                          </span>
                        </td>
                        <td className="hz-conf" aria-label={`可信度 ${r.confidence}／3`}>{'●'.repeat(r.confidence)}<span>{'●'.repeat(3 - r.confidence)}</span></td>
                      </>
                    )}
                    <td className="hz-num">{r.lastMonth === null ? '—' : signed(r.lastMonth)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        <p className="hz-foot">
          只看「隔天」分數，避開當天本來就開心的偏差；兩邊都滿 5 天才下結論。最後一欄是上個月單月的同一算法。
          <button type="button" className="hz-link" data-testid="hhi-open-digest" onClick={() => onOpenMonth(prevYm)}>看 {prevM} 月精華 →</button>
        </p>
      </section>

      {/* 04 更多 */}
      <section className="hz-sec" data-testid="hz-more">
        <div className="hz-eyebrow">04 · 更多</div>
        <details className="hz-more">
          <summary>規律<span>星期幾最好、波動大不大</span></summary>
          <div className="hz-pattern">
            <div><span>最好的星期</span><b>{pat.bestWeekday?.name ?? '—'}</b><span>{pat.bestWeekday ? `平均 ${pat.bestWeekday.avg}` : '資料不足'}</span></div>
            <div><span>最差的星期</span><b>{pat.worstWeekday?.name ?? '—'}</b><span>{pat.worstWeekday ? `平均 ${pat.worstWeekday.avg}` : '資料不足'}</span></div>
            <div><span>近 30 天波動</span><b>{pat.stdDev !== null ? `±${pat.stdDev}` : '—'}</b><span>{pat.stability ?? '資料不足'}</span></div>
            <div><span>近 7 天往上的日子</span><b className="hz-up">{pat.upDays7} 天</b><span>前 7 天 {pat.upDaysPrev7} 天</span></div>
          </div>
        </details>
        <details className="hz-more">
          <summary>成長軌跡與里程碑<span>一整年每天的顏色</span></summary>
          <div className="hz-more-body">{growth}</div>
        </details>
        <details className="hz-more">
          <summary>六面向子系統<span>點卡片前往該系統</span></summary>
          <div className="hz-more-body">{gauges}</div>
        </details>
      </section>
    </div>
  )
}
