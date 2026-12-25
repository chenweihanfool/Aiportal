import { useMemo } from 'react'
import { CV } from './theme'
import type { PeriodReport } from './periodStats'
import type { ReportScore } from './timelineApi'
import { HALF_POINTS, IDEA_DONE_POINTS, INSIGHT_CAP, INSIGHT_DEEP_POINTS, NEW_PLACE_POINTS, RECONNECT_POINTS, SOCIAL_POINTS, TRIP_DAY_POINTS, WORK4_POINTS, WORK5_POINTS, WORKOUT_CAP, WORKOUT_POINTS, lifeDetail, type DailyScore } from './dailyScore'
import {
  FUNNEL_STEPS, SERIES_ROWS, cellLevel, delta, funnelRows, ganttBars, isEmptyReport, levelOf, pinPositions, rhythmCells, topCounts,
  type Delta, type RhythmLevel,
} from './reportsView'

// 週報／月報的圖表帶（時間軸報告對話框的上半部）。圖全是 SVG／CSS，不引入圖表套件。
// 資料由 periodStats.ts 依報告期間現算；旅遊只算有趟次檔的旅程（使用者 2026-10-22 裁定）。

const PIN_COLOR = { visited: CV.ok, favorite: CV.amber, want: CV.steel } as const
const PIN_LABEL = { visited: '吃過', favorite: '愛店', want: '想吃' } as const

function Stat({ icon, title, value, unit, d, sub }: { icon: string; title: string; value: number; unit: string; d: Delta; sub?: string }) {
  return (
    <div className="rp-stat" data-tone={d.tone}>
      <span className="rp-stat-t"><span aria-hidden>{icon}</span>{title}</span>
      <b className="rp-stat-v">{value}<small>{unit}</small></b>
      <span className="rp-stat-d">{d.text}</span>
      {sub && <span className="rp-stat-s">{sub}</span>}
    </div>
  )
}

function Bars({ rows, label }: { rows: Array<{ label: string; value: number; pct: number }>; label: string }) {
  if (rows.length === 0) return <p className="hm-note">這期沒有資料。</p>
  return (
    <ul className="rp-bars" aria-label={label}>
      {rows.map((r) => (
        <li key={r.label}><span className="rp-bar-l">{r.label}</span><span className="rp-bar-track" aria-hidden><i style={{ width: `${r.pct}%` }} /></span><b>{r.value}</b></li>
      ))}
    </ul>
  )
}

function Rhythm({ r, level }: { r: PeriodReport; level: RhythmLevel }) {
  const { cells, aggregated } = useMemo(() => rhythmCells(r.series, level), [r.series, level])
  if (cells.length === 0) return null
  const dense = !aggregated && cells.length > 10
  const hint = level === 'quarter' ? '每格一週，越深越多' : level === 'year' ? '每格一個月，越深越多' : '每格一天，越深越多'
  return (
    <section className="hm-card rp-rhythm" aria-label="活動節奏" data-testid="rp-rhythm">
      <h2 className="hm-h">活動節奏<span className="hm-h-right rp-hint">{hint}；滑過格子看是哪些</span></h2>
      {SERIES_ROWS.map((row) => {
        const max = Math.max(0, ...cells.map((c) => c[row.key]))
        return (
          <div key={row.key} className="rp-row" role="img" aria-label={`${row.label}：${cells.filter((c) => c[row.key] > 0).length} 格有紀錄`}>
            <span className="rp-row-l">{row.label}</span>
            <div className="rp-cells" data-dense={dense ? 'true' : undefined} style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}>
              {cells.map((c, i) => (
                <i key={i} className="rp-cell" tabIndex={c[row.key] > 0 ? 0 : -1} data-lv={aggregated ? levelOf(c[row.key], max) : cellLevel(c[row.key])} data-k={row.key}
                  title={c.tips[row.key]} aria-label={c.tips[row.key].replace(/\n/g, '；')}>{dense ? '' : c.label}</i>
              ))}
            </div>
          </div>
        )
      })}
    </section>
  )
}

function IdeasCard({ r }: { r: PeriodReport }) {
  const funnel = funnelRows(r.ideas.funnel)
  return (
    <section className="hm-card" aria-label="想法" data-testid="rp-ideas">
      <h2 className="hm-h">💡 想法</h2>
      <h3 className="rp-sub">本期新想法的現況（{FUNNEL_STEPS.map((s) => s.label.replace(/^\S+\s+/, '')).join('→')}）</h3>
      <ul className="rp-bars" aria-label="想法漏斗">
        {funnel.map((f) => (
          <li key={f.key}><span className="rp-bar-l">{f.label}</span><span className="rp-bar-track" aria-hidden><i style={{ width: `${f.pct}%` }} /></span><b>{f.value}</b></li>
        ))}
      </ul>
      <p className="rp-line">
        本期實行 <b>{r.ideas.done}</b>、開始做 <b>{r.ideas.started}</b>；期末還開著 <b>{r.ideas.openAtEnd}</b> 個
        {r.ideas.doneRate !== null && <>，實行率 <b>{Math.round(r.ideas.doneRate * 100)}%</b></>}。
      </p>
      <h3 className="rp-sub">類別</h3>
      <Bars rows={topCounts(r.ideas.byCategory)} label="想法類別" />
      {r.ideas.top3.length > 0 && (
        <>
          <h3 className="rp-sub">現在最值得先做的前三名</h3>
          <ol className="rp-top3">
            {r.ideas.top3.map((t) => <li key={t.id}><span>{t.title}</span>{t.why.length > 0 && <small>{t.why.join('；')}</small>}</li>)}
          </ol>
        </>
      )}
      {r.ideas.oldestOpen && <p className="rp-line">放最久的：{r.ideas.oldestOpen.title}（{r.ideas.oldestOpen.days} 天）</p>}
    </section>
  )
}

function FoodCard({ r }: { r: PeriodReport }) {
  const W = 320, H = 180
  const pins = useMemo(() => pinPositions(r.food.pins, W, H), [r.food.pins])
  const total = r.food.added + r.food.visited
  return (
    <section className="hm-card" aria-label="美食" data-testid="rp-food">
      <h2 className="hm-h">🍜 美食<span className="hm-h-right"><a href="#sea/trips" className="hm-link">到台灣島 →</a></span></h2>
      <p className="rp-line">
        新增想吃 <b>{r.food.added}</b>、吃過 <b>{r.food.visited}</b>
        {r.food.avgRating !== null && <>，平均 <b>{r.food.avgRating}</b> 分</>}；想吃清單累積 <b>{r.food.wantBacklog}</b> 間。
      </p>
      {r.food.oldestWant && <p className="rp-line">想吃最久：{r.food.oldestWant.name}（{r.food.oldestWant.days} 天）</p>}
      <h3 className="rp-sub">菜系</h3>
      <Bars rows={topCounts(r.food.byCuisine)} label="菜系" />
      <h3 className="rp-sub">地區</h3>
      <Bars rows={topCounts(r.food.byArea)} label="地區" />
      <h3 className="rp-sub">這期的地點（北在上，相對位置）</h3>
      {pins.length === 0 ? <p className="hm-note">{total === 0 ? '這期沒有美食紀錄。' : '這期的美食沒有座標。'}</p> : (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="rp-map" role="img" aria-label={`本期 ${pins.length} 個地點的相對位置`}>
            <rect x="0.5" y="0.5" width={W - 1} height={H - 1} rx="8" fill="none" stroke="var(--c-line)" />
            {pins.map((p, i) => (
              <circle key={`${p.name}-${i}`} cx={p.x} cy={p.y} r="6" fill={PIN_COLOR[p.status]} fillOpacity="0.85" stroke="var(--c-bg)" strokeWidth="1.5">
                <title>{`${p.name}（${PIN_LABEL[p.status]}）`}</title>
              </circle>
            ))}
          </svg>
          <p className="rp-legend">
            {(['visited', 'favorite', 'want'] as const).map((k) => (
              <span key={k}><i style={{ background: PIN_COLOR[k] }} />{PIN_LABEL[k]}</span>
            ))}
          </p>
        </>
      )}
    </section>
  )
}

function TravelCard({ r }: { r: PeriodReport }) {
  const bars = useMemo(() => ganttBars(r.travel.trips, r.range), [r.travel.trips, r.range])
  return (
    <section className="hm-card" aria-label="旅遊" data-testid="rp-travel">
      <h2 className="hm-h">🧭 旅遊<span className="hm-h-right"><a href="#sea/trips" className="hm-link">到台灣島 →</a></span></h2>
      {bars.length === 0 ? <p className="hm-note">這期沒有旅程。</p> : (
        <>
          <p className="rp-line">出門 <b>{r.travel.tripDays}</b> 天、相片 <b>{r.travel.photos}</b> 張{r.travel.areas.length > 0 && <>，去了 {r.travel.areas.join('、')}</>}。</p>
          <div className="rp-gantt" role="img" aria-label="旅程在本期的位置">
            {bars.map((b) => (
              <a key={b.id} className="rp-trip" href={`#sea/trips/trip-${encodeURIComponent(b.id)}`} style={{ marginLeft: `${b.leftPct}%`, width: `${b.widthPct}%` }}
                title={`${b.title}：${b.start}～${b.end}`}>{b.title}</a>
            ))}
            <div className="rp-axis" aria-hidden><span>{r.range[0].slice(5)}</span><span>{r.range[1].slice(5)}</span></div>
          </div>
        </>
      )}
      <p className="hm-note">只算有趟次檔的旅程。</p>
    </section>
  )
}

const STATUS_TAG: Record<'visited' | 'favorite' | 'want', string> = { visited: '吃過', favorite: '愛店', want: '想吃' }

/** 日報的今日活動量：80% 成果＋20% AI 自評，兩條（見 dailyScore.ts） */
export function DailyScoreCard({ s }: { s: DailyScore }) {
  const c = s.counts
  const rows = [
    { key: 'ach', label: '成果 ×80%', value: s.achievement },
    { key: 'ai', label: 'AI 自評 ×20%', value: s.ai === null ? null : Math.round(s.ai) },
  ]
  return (
    <section className="hm-card" aria-label="今日活動量" data-testid="rp-daily-score">
      <h2 className="hm-h">⭐ 今日活動量<span className="hm-h-right"><b>{s.total}</b> / 100</span></h2>
      <ul className="rp-bars rp-score-bars">
        {rows.map((r) => (
          <li key={r.key} data-testid={`rp-daily-${r.key}`}>
            <span className="rp-bar-l">{r.label}</span>
            <span className="rp-bar-track" aria-hidden><i style={{ width: `${r.value ?? 0}%` }} /></span>
            <b>{r.value ?? '—'}</b>
          </li>
        ))}
      </ul>
      <p className="hm-note">
        {c ? `成果 ${s.points} 點＝任務 ${c.tasks}＋新想法 ${c.ideasNew}＋實行 ${c.ideasDone}×${IDEA_DONE_POINTS}${lifeDetail(c) ? `＋${lifeDetail(c)}（核心圈好好相處 ${SOCIAL_POINTS} 點、久違重聯 ${RECONNECT_POINTS} 點、4★ 作品 ${WORK4_POINTS} 點、5★ ${WORK5_POINTS} 點、心得 1 點（修正／推翻 ${INSIGHT_DEEP_POINTS} 點）一天最多 ${INSIGHT_CAP} 點、新店每間 ${NEW_PLACE_POINTS} 點、旅行 ${TRIP_DAY_POINTS} 點、運動每項 ${WORKOUT_POINTS} 點最多 ${WORKOUT_CAP} 點）` : ''}；${HALF_POINTS} 點 50 分、${HALF_POINTS * 2} 點 75 分，越多越高。`
          : '成果資料讀不到，這天只算 AI 自評。'}
        {s.ai === null && c ? '這天沒有 AI 自評，只算成果。' : ''}
      </p>
    </section>
  )
}

/** 日報的 AI 自評：五項各 0–4（總分×5＝0–100），一項一條 */
export function ScoreBars({ score }: { score: ReportScore }) {
  return (
    <section className="hm-card" aria-label="AI 自評" data-testid="rp-score">
      <h2 className="hm-h">📊 AI 自評<span className="hm-h-right"><b>{Math.round(score.total)}</b> / 100</span></h2>
      <ul className="rp-bars rp-score-bars">
        {score.parts.map((p) => (
          <li key={p.key} title={p.note || undefined}>
            <span className="rp-bar-l">{p.label}</span>
            <span className="rp-bar-track" aria-hidden><i style={{ width: `${Math.round((p.value / 4) * 100)}%` }} /></span>
            <b>{p.value}</b>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** 日報：這一天的想法、美食、旅程（清單，不畫漏斗與長條） */
function DayBand({ r }: { r: PeriodReport }) {
  const trips = r.travel.trips
  return (
    <div className="rp-grid" data-testid="rp-day">
      <section className="hm-card" aria-label="想法" data-testid="rp-ideas">
        <h2 className="hm-h">💡 想法</h2>
        {r.ideas.bornList.length + r.ideas.doneList.length === 0 ? <p className="hm-note">這天沒有新想法。</p> : (
          <ul className="rp-day-list">
            {r.ideas.bornList.map((i) => <li key={`b${i.id}`}><span>{i.title}</span>{i.category && <small>{i.category}</small>}</li>)}
            {r.ideas.doneList.map((i) => <li key={`d${i.id}`}><span>✅ {i.title}</span><small>實行</small></li>)}
          </ul>
        )}
      </section>
      <section className="hm-card" aria-label="美食" data-testid="rp-food">
        <h2 className="hm-h">🍜 美食<span className="hm-h-right"><a href="#sea/trips" className="hm-link">到台灣島 →</a></span></h2>
        {r.food.touched.length === 0 ? <p className="hm-note">這天沒有美食紀錄。</p> : (
          <ul className="rp-day-list">
            {r.food.touched.map((p, i) => <li key={i}><span>{p.name}</span><small>{STATUS_TAG[p.status]}</small></li>)}
          </ul>
        )}
      </section>
      <section className="hm-card" aria-label="旅遊" data-testid="rp-travel">
        <h2 className="hm-h">🧭 旅遊<span className="hm-h-right"><a href="#sea/trips" className="hm-link">到台灣島 →</a></span></h2>
        {trips.length === 0 ? <p className="hm-note">這天沒有旅程。</p> : (
          <ul className="rp-day-list">
            {trips.map((t) => <li key={t.id}><a href={`#sea/trips/trip-${encodeURIComponent(t.id)}`} className="hm-link">{t.title}</a><small>{t.photos > 0 ? `相片 ${t.photos}` : t.area ?? ''}</small></li>)}
          </ul>
        )}
      </section>
    </div>
  )
}

const UNIT: Record<RhythmLevel, { word: string; period: string }> = {
  day: { word: '日', period: '這一天' }, week: { word: '週', period: '這週' }, month: { word: '月', period: '這個月' },
  quarter: { word: '季', period: '這一季' }, year: { word: '年', period: '這一年' },
}
const PREV_WORD: Record<RhythmLevel, string> = { day: '前一天', week: '上週', month: '上個月', quarter: '上一季', year: '去年' }

/** 圖表帶：三個數字卡（附與上期的差）、活動節奏、想法／美食／旅遊。整期沒有紀錄就直接說沒有。 */
export function ReportCharts({ r, level, missing }: { r: PeriodReport; level: RhythmLevel; missing: string[] }) {
  const u = UNIT[level]
  return (
    <div className="rp-band" data-testid="rp-band" data-level={level}>
      {r.partial && <p className="hm-note" data-testid="rp-partial">{u.period}還沒結束，數字會繼續變。</p>}
      {missing.length > 0 && <p className="hm-note" role="status" data-testid="rp-missing">圖表資料暫時讀不到：{missing.join('、')}（該主題以沒有資料計）。</p>}
      {isEmptyReport(r) ? (
        <section className="hm-card" data-testid="rp-none"><p className="hm-note">{u.period}沒有想法、美食或旅程的紀錄。</p></section>
      ) : (
        <>
          <section className="rp-stats" aria-label="三個主題的數字">
            <Stat icon="💡" title="新想法" value={r.ideas.new} unit="個" d={delta(r.ideas.new, r.prev.ideas.new)} sub={`實行 ${r.ideas.done}`} />
            <Stat icon="🍜" title="新增想吃" value={r.food.added} unit="間" d={delta(r.food.added, r.prev.food.added)} sub={`吃過 ${r.food.visited}`} />
            <Stat icon="🧭" title="出門天數" value={r.travel.tripDays} unit="天" d={delta(r.travel.tripDays, r.prev.travel.tripDays)} sub={`${r.travel.trips.length} 趟`} />
          </section>
          {level === 'day' ? <DayBand r={r} /> : (
            <>
              <Rhythm r={r} level={level} />
              <div className="rp-grid">
                <IdeasCard r={r} />
                <FoodCard r={r} />
                <TravelCard r={r} />
              </div>
            </>
          )}
        </>
      )}
      <p className="hm-note rp-foot">與{PREV_WORD[level]}（{r.prev.range[0].slice(5)}～{r.prev.range[1].slice(5)}）比較；圖表依想法庫、地點、遊記資料現算。</p>
    </div>
  )
}
