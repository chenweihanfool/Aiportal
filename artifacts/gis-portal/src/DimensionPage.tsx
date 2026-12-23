// 面向頁（#dim/<key>）第一屏以下的內容（6.3.0 重做，跟首頁同一種版面）：DimBody＝這一面現在怎樣＋一路走來；DimTail＝分數怎麼來。
// 第一屏（分數、切換面向、沿稜線走）與中間的「發生的事」在 HorizonPages 的 LifePage。
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { buildHhiBreakdown } from './boardView'
import { DimStory, Figs } from './DimStories'
import { factsOf, type Fact } from './dimFacts'
import { DIMENSION_FALLBACK_COLOR, dimensionOf } from './dimensions'
import { SCORE_NOTE, dimOverview, rangeStats, recentDigest, type RangeStats, type RecentDigest } from './dimensionPageModel'
import { formatMinutesAgo } from './format'
import { fetchHhiHistoryStrict } from './homeApi'
import { useAsync, useNow } from './homeHooks'
import { EXPECTED_EVERY_MIN, blockState, buildDimensionHeatmap, dimensionSeries, historyUpdatedAtMs, taipeiDate, type DimSeries, type Heatmap } from './homeView'
import type { DashboardSummary, SiteData } from './portalApi'
import { Skeleton, StateFrame } from './StateFrame'
import './dimPage.css'

// 365 天：走勢只取近 30／90 天，年度方格用整整一年
const fetchHistory365 = (pw: string) => fetchHhiHistoryStrict(pw, 365)
const summaryOf = (dimKey: string, dashboard: readonly DashboardSummary[]) => dashboard.find((d) => d.subsystemId === dimensionOf(dimKey)?.subsystemId)
const hhiOf = (dashboard: readonly DashboardSummary[]) => dashboard.find((d) => d.subsystemId === 'hhi')

export function DimBody({ dimKey, dashboard, pw, onRequestUnlock }: { dimKey: string; dashboard: readonly DashboardSummary[]; pw: string; onRequestUnlock: () => void }) {
  const dim = dimensionOf(dimKey)
  const color = dim?.color ?? DIMENSION_FALLBACK_COLOR
  const now = useNow()
  const todayIso = taipeiDate(now)
  const [range, setRange] = useState<30 | 90>(90)
  const history = useAsync(pw, fetchHistory365)
  const series = useMemo(() => (history.data ? dimensionSeries(history.data, dimKey, todayIso, range) : null), [history.data, dimKey, todayIso, range])
  const stats = useMemo(() => rangeStats(series), [series])
  const heat = useMemo(() => (history.data ? buildDimensionHeatmap(history.data, dimKey, todayIso, 365) : null), [history.data, dimKey, todayIso])
  const digest = useMemo(() => (history.data ? recentDigest(history.data, dimKey, todayIso) : null), [history.data, dimKey, todayIso])
  const st = blockState({
    unlocked: true, loading: history.loading, error: history.error, hasData: history.data !== null, nowMs: now.getTime(),
    updatedAtMs: history.data ? historyUpdatedAtMs(history.data) : null, expectedEveryMin: EXPECTED_EVERY_MIN.hhiHistory,
  })
  if (!dim) return null
  const summary = summaryOf(dimKey, dashboard)
  return (
    <div className="dimp" data-testid="dim-page" data-dim={dimKey} style={{ ['--dim' as string]: color } as CSSProperties}>
      {summary?.data?.['stale'] === true && <p className="hsk-src">來源資料已經超過 36 小時沒有更新。</p>}
      <DimStory dimKey={dimKey} data={summary?.data ?? undefined} hhi={hhiOf(dashboard)?.data ?? undefined} history={history.data} pw={pw} now={now} color={color} onRequestUnlock={onRequestUnlock} />

      <section aria-label={`${dim.label}走勢`} data-testid="dim-trend">
        <div className="dimp-head">
          <h2>一路走來</h2>
          <div className="hsk-chips" role="group" aria-label="看多久">
            {([30, 90] as const).map((n) => <button key={n} type="button" aria-pressed={range === n} data-testid={`dp-range-${n}`} onClick={() => setRange(n)}>近 {n} 天</button>)}
          </div>
        </div>
        <StateFrame status={st} source="幸福指數歷史" onRequestUnlock={onRequestUnlock} onRetry={history.reload} skeleton={<Skeleton lines={5} />}>
          {series && stats && stats.count >= 2 ? <Ridge key={range} series={series} stats={stats} label={dim.label} /> : <p className="hsk-src" data-testid="dp-trend-pending">有分數的日子還不到 2 天，過幾天才畫得出來。</p>}
          {digest && <Figs items={digestFigs(digest)} />}
          {heat && heat.withData >= 2 && <Year heat={heat} label={dim.label} />}
        </StateFrame>
      </section>
    </div>
  )
}

function digestFigs(d: RecentDigest): Fact[] {
  const up = d.streak.side === 'above'
  return [
    { label: '近 7 天平均', value: d.last7 === null ? '—' : String(d.last7), ...(d.weekChange !== null ? { tier: d.weekChange === 0 ? '跟前一週持平' : `比前一週${d.weekChange > 0 ? '高' : '低'} ${Math.abs(d.weekChange)}`, ...(d.weekChange === 0 ? {} : { tone: d.weekChange > 0 ? 'good' as const : 'bad' as const }) } : {}) },
    { label: '九十天平均', value: String(d.avg90), tier: `連續 ${d.streak.days} 天${up ? '高' : '低'}於平均` },
    { label: '最新一天的名次', value: `第 ${d.rank.pos}`, tier: `${d.rank.of} 天裡` },
    ...(d.weekday ? [{ label: '通常最好的一天', value: `週${d.weekday.best.day}`, tier: `平均 ${d.weekday.best.avg}，週${d.weekday.worst.day}最低 ${d.weekday.worst.avg}` }] : []),
  ]
}

const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`
const TOP = 46, BOTTOM = 30

/** 走勢畫成一道稜線：最高、最低直接標在線上；移到線上看那天。沒有紀錄的日子斷開，不補數字 */
function Ridge({ series, stats, label }: { series: DimSeries; stats: RangeStats; label: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(900)
  const [at, setAt] = useState<number | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => { const w = Math.round(e!.contentRect.width); if (w > 0) setW(w) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const days = series.days, n = days.length, H = W < 560 ? 230 : 320
  const mid = (stats.max.value + stats.min.value) / 2, half = Math.max(10, (stats.max.value - stats.min.value) / 2)
  const x = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * W)
  const y = (v: number) => TOP + (1 - (v - (mid - half)) / (half * 2)) * (H - TOP - BOTTOM - 24)
  const runs: Array<Array<{ i: number; v: number }>> = []
  days.forEach((d, i) => {
    if (d.value === null) return
    const last = runs[runs.length - 1]
    if (last && last[last.length - 1]!.i === i - 1) last.push({ i, v: d.value })
    else runs.push([{ i, v: d.value }])
  })
  const line = (r: ReadonlyArray<{ i: number; v: number }>) => r.map((q, j) => `${j ? 'L' : 'M'}${x(q.i).toFixed(1)},${y(q.v).toFixed(1)}`).join('')
  const idx = (date: string) => days.findIndex((d) => d.date === date)
  const anchor = (i: number) => (x(i) < 60 ? 'start' : x(i) > W - 60 ? 'end' : 'middle')
  const pick = (clientX: number) => {
    const r = box.current!.getBoundingClientRect()
    const want = Math.round(((clientX - r.left) / r.width) * (n - 1))
    const near = days.reduce<number | null>((b, d, i) => (d.value !== null && (b === null || Math.abs(i - want) < Math.abs(b - want)) ? i : b), null)
    setAt(near)
  }
  const hot = at === null ? null : days[at]!
  const peaks = [{ ...stats.max, up: true }, ...(stats.max.value !== stats.min.value ? [{ ...stats.min, up: false }] : [])]
  return (
    <div className="dimp-ridge" ref={box} data-testid="dp-chart" onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={() => setAt(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={`${label}近 ${n} 天：平均 ${stats.avg}，最高 ${stats.max.value}（${md(stats.max.date)}），最低 ${stats.min.value}（${md(stats.min.date)}），最新 ${Math.round(series.last.value)}`}>
        <defs><linearGradient id="dimp-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--dim)" stopOpacity=".5" /><stop offset="1" stopColor="var(--dim)" stopOpacity="0" /></linearGradient></defs>
        <line className="avg" x1="0" x2={W} y1={y(stats.avg)} y2={y(stats.avg)} />
        {runs.map((r) => (
          <g key={r[0]!.i}>
            {r.length > 1 && <path d={`${line(r)}L${x(r[r.length - 1]!.i).toFixed(1)},${H - BOTTOM}L${x(r[0]!.i).toFixed(1)},${H - BOTTOM}Z`} fill="url(#dimp-fill)" />}
            {r.length > 1 ? <path className="ln" d={line(r)} /> : <circle className="pt" cx={x(r[0]!.i)} cy={y(r[0]!.v)} r="2.5" />}
          </g>
        ))}
        {hot === null && peaks.map((q) => {
          const i = idx(q.date)
          return <g key={q.date}><circle className="pk" cx={x(i)} cy={y(q.value)} r="4" /><text className="num" x={x(i)} y={y(q.value) + (q.up ? -13 : 28)} textAnchor={anchor(i)}>{q.value}<tspan className="day" dx="6">{md(q.date)}</tspan></text></g>
        })}
        {hot && at !== null && <g><line className="rule" x1={x(at)} x2={x(at)} y1={TOP - 14} y2={H - BOTTOM} /><circle className="pk" cx={x(at)} cy={y(hot.value!)} r="5" /><text className="num" x={x(at)} y={TOP - 22} textAnchor={anchor(at)}>{Math.round(hot.value!)}<tspan className="day" dx="6">{md(hot.date)}</tspan></text></g>}
        <line className="base" x1="0" x2={W} y1={H - BOTTOM} y2={H - BOTTOM} />
        <text className="day" x="0" y={H - 8}>{md(days[0]!.date)}</text>
        <text className="day" x={W} y={H - 8} textAnchor="end">今天</text>
      </svg>
    </div>
  )
}

/** 一年的每一天：同一個顏色，越亮分數越高（在這一年自己的高低之間） */
function Year({ heat, label }: { heat: Heatmap; label: string }) {
  const have = heat.cells.flatMap((c) => (c.value === null ? [] : [c.value]))
  const lo = Math.min(...have), hi = Math.max(...have)
  const lit = (v: number) => Math.round(14 + 86 * ((v - lo) / Math.max(1, hi - lo)))
  const cols = { gridTemplateColumns: `repeat(${heat.cols}, minmax(0, 1fr))` }
  return (
    <div className="dimp-year" data-testid="dp-heat">
      <p className="hsk-src">這一年的每一天，越亮分數越高（{Math.round(lo)} 到 {Math.round(hi)}），暗的沒有紀錄</p>
      <div className="mo" style={cols} aria-hidden>{heat.months.map((m) => <span key={`${m.col}-${m.label}`} style={{ gridColumn: `${m.col + 1} / span 4` }}>{m.label}</span>)}</div>
      <div className="gr" style={cols} role="img" aria-label={`${label}近一年：${have.length} 天有紀錄，最低 ${Math.round(lo)}、最高 ${Math.round(hi)}`}>
        {heat.cells.map((c) => <i key={c.date} title={c.value === null ? `${md(c.date)} 沒有紀錄` : `${md(c.date)}：${Math.round(c.value)}`} style={{ gridColumn: c.col + 1, gridRow: c.row + 1, ...(c.value === null ? {} : { background: `color-mix(in srgb, var(--dim) ${lit(c.value)}%, #0b151b)` }) }} />)}
      </div>
    </div>
  )
}

const OPEN_KEY = 'dp-detail-open'
const readOpen = (): boolean => { try { return localStorage.getItem(OPEN_KEY) === '1' } catch { return false } }

/** 分數怎麼來：預設收起，展開狀態記在這台瀏覽器（使用者 2026-10-25：不常看） */
export function DimTail({ dimKey, dashboard }: { dimKey: string; dashboard: readonly DashboardSummary[] }) {
  const dim = dimensionOf(dimKey), summary = summaryOf(dimKey, dashboard), hhi = hhiOf(dashboard)
  const [open, setOpen] = useState(readOpen)
  useEffect(() => { try { localStorage.setItem(OPEN_KEY, open ? '1' : '0') } catch { /* 無痕或封鎖儲存：只是不記得 */ } }, [open])
  const breakdown = useMemo(() => buildHhiBreakdown(hhi?.data ?? undefined), [hhi])
  const row = breakdown?.rows.find((r) => r.key === dimKey)
  const gain = breakdown ? dimOverview(breakdown.rows, dimKey).gain10 : null
  const facts = factsOf(dimKey, summary?.data, hhi?.data)
  if (!dim) return null
  return (
    <details className="hsk-fold dimp-how" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-testid="dp-detail">
      <summary data-testid="dp-detail-toggle">分數怎麼來</summary>
      <p>{dim.about.measures.replace(/。$/, '')}。{row && `在幸福指數裡佔 ${row.weightPct}%${row.points !== null ? `，現在貢獻 ${row.points} 分` : ''}。`}{gain !== null && `這一面再高 10 分，總分大約多 ${gain} 分。`}</p>
      {facts ? <dl>{facts.rules.map((r) => r.formula && <div key={r.label}><dt>{r.label}</dt><dd>{r.formula}</dd></div>)}</dl> : <p className="hsk-src">來源系統還沒有送出資料。</p>}
      <p className="hsk-src">{SCORE_NOTE}</p>
      <p className="hsk-src">資料來源：{dim.about.source}。{formatMinutesAgo((dimKey === 'mind' ? hhi : summary)?.fetchedAt ?? null)}</p>
    </details>
  )
}

export interface DimLink { label: string; sub?: string; hash?: string; onClick?: () => void }

/** 這一面接下去可以看的頁 */
export function dimensionLinks(dimKey: string, sites: readonly SiteData[], open: (s: SiteData) => void): DimLink[] {
  const def = dimensionOf(dimKey), out: DimLink[] = []
  const site = def?.detail === 'subsystem' ? sites.find((s) => s.subsystemId === def.subsystemId) : undefined
  if (site?.links[0]?.url) out.push({ label: site.name, sub: '開啟來源系統', onClick: () => open(site) })
  if (dimKey === 'travel') out.push({ label: '遊記', hash: '#present/trips' }, { label: '美食地圖', hash: '#present/food' })
  if (dimKey === 'mind') out.push({ label: '思想脈絡', sub: '想法從哪來、哪些會落地', hash: '#thought' }, { label: '時間軸', sub: '每天的日報分數', hash: '#graph/timeline' })
  if (dimKey === 'social') out.push({ label: '卷宗', sub: '每個人的來往', hash: '#dossier' })
  return out
}
