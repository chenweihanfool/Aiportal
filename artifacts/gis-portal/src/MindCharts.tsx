import { useMemo, useState } from 'react'
import { apiFetchIdeas } from './boardApi'
import { useAsync } from './homeHooks'
import { blockState, taipeiDate } from './homeView'
import { apiFetchInsights } from './insightApi'
import { RHYTHM_WEEKS, buildFunnel, buildRhythm, type RhythmInput, type RhythmKey, type RhythmSeries } from './mindChartsModel'
import { Skeleton, StateFrame } from './StateFrame'
import { CV, alpha } from './theme'
import { apiFetchTimelineList } from './timelineApi'

// 心智面向頁（#dim/mind）的兩張主圖：想法漏斗（近 90 天）、心智節奏（新想法／實行／心得點數／有日報天數，近 12 週）。純函式在 mindChartsModel.ts。

const LIST_MAX = 20

function IdeaFunnel({ pw, now, color, onRequestUnlock }: { pw: string | null; now: Date; color: string; onRequestUnlock: () => void }) {
  const res = useAsync(pw, apiFetchIdeas)
  const [open, setOpen] = useState<number | null>(null)
  const today = taipeiDate(now)
  const data = res.data
  const view = useMemo(() => (data ? buildFunnel(data.ideas, today) : null), [data, today])
  const st = blockState({ unlocked: !!pw, loading: res.loading, error: res.error, hasData: !!data, nowMs: now.getTime() })
  const top = Math.max(1, view?.stages[0]?.count ?? 1)
  return (
    <section className="hm-card dp-gantt mc-card" aria-label="想法漏斗" data-testid="mc-funnel">
      <h2 className="hm-h">想法漏斗・近 90 天</h2>
      <StateFrame status={st} source="想法庫" onRequestUnlock={onRequestUnlock} onRetry={res.reload} skeleton={<Skeleton lines={3} />} className="mc-frame">
        {view && (
          <>
            <ol className="mc-funnel">
              {view.stages.map((s, i) => {
                const step = i > 0 ? view.steps[i - 1]! : null
                const w = Math.max(14, Math.round((s.count / top) * 100))
                return (
                  <li key={s.key}>
                    {step && (
                      <div className="mc-step" aria-label={`${view.stages[i - 1]!.label}到${s.label}`}>
                        ↓ {step.rate === null ? '—' : `${step.rate}%`}・停留中位數 {step.medianDays === null ? '—' : `${step.medianDays} 天`}
                      </div>
                    )}
                    <button type="button" className="mc-bar" aria-expanded={open === i} style={{ width: `${w}%`, background: `color-mix(in srgb, ${color} ${70 - i * 18}%, transparent)` }}
                      onClick={() => setOpen(open === i ? null : i)}>
                      <span>{s.label}</span><b>{s.count}</b>
                    </button>
                    {open === i && (
                      s.ideas.length === 0 ? <p className="hm-note">這段沒有想法。</p> : (
                        <ul className="mc-list">
                          {s.ideas.slice(0, LIST_MAX).map((x) => <li key={x.id}>{x.title}</li>)}
                          {s.ideas.length > LIST_MAX && <li className="mc-more">還有 {s.ideas.length - LIST_MAX} 個</li>}
                        </ul>
                      )
                    )}
                  </li>
                )
              })}
            </ol>
            <p className="dp-note">封存 {view.archived}。母體：近 90 天產生、非回填、未被併入的想法；點一段看想法清單。</p>
          </>
        )}
      </StateFrame>
    </section>
  )
}

const fetchRhythm = async (pw: string): Promise<RhythmInput> => {
  const [ideas, insights, days] = await Promise.allSettled([
    apiFetchIdeas(pw),
    apiFetchInsights(pw),
    apiFetchTimelineList(pw, 'day', null, RHYTHM_WEEKS * 7 + 6),
  ])
  if (ideas.status === 'rejected' && insights.status === 'rejected' && days.status === 'rejected') throw new Error('mind rhythm: all sources failed')
  return {
    ideas: ideas.status === 'fulfilled' && ideas.value.available ? ideas.value.ideas : null,
    insights: insights.status === 'fulfilled' ? insights.value.insights.map((i) => ({ date: i.date, relation: i.relation, text: i.text })) : null,
    diaryDates: days.status === 'fulfilled' ? days.value.items.map((i) => i.startDate) : null,
  }
}

const DELTA_MARK = { up: '↑', down: '↓', flat: '→' } as const

function RhythmRow({ s, color, open, onToggle }: { s: RhythmSeries; color: string; open: boolean; onToggle: () => void }) {
  const W = 120, H = 28, n = RHYTHM_WEEKS, gap = 2
  const bw = (W - gap * (n - 1)) / n
  const top = Math.max(1, ...(s.weeks ?? [0]))
  const unavailable = s.weeks === null
  return (
    <li className="mc-rh">
      <button type="button" className="mc-rh-row" aria-expanded={open} disabled={unavailable} onClick={onToggle} data-testid={`mc-rh-${s.key}`}>
        <span className="mc-rh-l">{s.label}</span>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${s.label}近 ${RHYTHM_WEEKS} 週每週數量`}>
          {(s.weeks ?? []).map((v, i) => {
            const h = v === 0 ? 1 : Math.max(2, (v / top) * (H - 2))
            const last = i === n - 1
            return <rect key={i} x={i * (bw + gap)} y={H - h} width={bw} height={h} rx={1} fill={v === 0 ? CV.line : last ? color : alpha(color, 45)} />
          })}
        </svg>
        <span className="mc-rh-v">
          {unavailable ? '—' : s.thisWeek}
          {s.delta && <i className={`mc-rh-d mc-rh-${s.delta}`}>{DELTA_MARK[s.delta]}</i>}
          <small>{unavailable ? '讀不到' : `前 4 週均 ${s.baseAvg}`}</small>
        </span>
      </button>
      {open && (
        <div className="mc-rh-detail">
          {s.note && <p className="hm-note">{s.note}</p>}
          {s.items.length === 0 ? <p className="hm-note">本週沒有。</p> : (
            <ul className="mc-list">
              {s.items.slice(0, LIST_MAX).map((x, i) => <li key={i}>{x}</li>)}
              {s.items.length > LIST_MAX && <li className="mc-more">還有 {s.items.length - LIST_MAX} 則</li>}
            </ul>
          )}
        </div>
      )}
    </li>
  )
}

function Rhythm({ pw, now, color, onRequestUnlock }: { pw: string | null; now: Date; color: string; onRequestUnlock: () => void }) {
  const res = useAsync(pw, fetchRhythm)
  const [open, setOpen] = useState<RhythmKey | null>(null)
  const today = taipeiDate(now)
  const data = res.data
  const view = useMemo(() => (data ? buildRhythm(data, today) : null), [data, today])
  const st = blockState({ unlocked: !!pw, loading: res.loading, error: res.error, hasData: !!data, nowMs: now.getTime() })
  return (
    <section className="hm-card dp-gantt mc-card" aria-label="心智節奏" data-testid="mc-rhythm">
      <h2 className="hm-h">心智節奏・近 {RHYTHM_WEEKS} 週</h2>
      <StateFrame status={st} source="想法庫、心得、日報" onRequestUnlock={onRequestUnlock} onRetry={res.reload} skeleton={<Skeleton lines={4} />} className="mc-frame">
        {view && (!view.hasAny ? (
          <p className="hm-note">近 {RHYTHM_WEEKS} 週還沒有想法、心得或日報。</p>
        ) : (
          <>
            <ul className="mc-rhythm">
              {view.series.map((s) => <RhythmRow key={s.key} s={s} color={color} open={open === s.key} onToggle={() => setOpen(open === s.key ? null : s.key)} />)}
            </ul>
            <p className="dp-note">每格一週（今天往回滾動 7 天），最右是本週；右邊是本週數量與前 4 週週均，差超過 0.5 才標 ↑↓。心得點數：新生、印證 1 點，修正、推翻 2 點。點一列看本週明細。</p>
          </>
        ))}
      </StateFrame>
    </section>
  )
}

export function MindCharts({ pw, now, color, onRequestUnlock }: { pw: string | null; now: Date; color: string; onRequestUnlock: () => void }) {
  return (
    <>
      <IdeaFunnel pw={pw} now={now} color={color} onRequestUnlock={onRequestUnlock} />
      <Rhythm pw={pw} now={now} color={color} onRequestUnlock={onRequestUnlock} />
    </>
  )
}
