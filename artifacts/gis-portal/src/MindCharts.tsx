import { Fragment, useMemo, useState } from 'react'
import { apiFetchIdeas } from './boardApi'
import { useAsync } from './homeHooks'
import { addDays, blockState, taipeiDate } from './homeView'
import { apiFetchInsights } from './insightApi'
import { MAP_COLD_WEEKS, MAP_WEEKS, buildFunnel, buildThinkingMap, type MapInput } from './mindChartsModel'
import { Skeleton, StateFrame } from './StateFrame'
import { alpha } from './theme'

// 心智面向頁（#dim/mind）的兩張主圖：想法漏斗（近 90 天）、思考版圖（近 12 週想法與心得落在哪些領域的熱度格）。純函式在 mindChartsModel.ts。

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

const fetchMap = async (pw: string): Promise<MapInput> => {
  const [ideas, insights] = await Promise.allSettled([apiFetchIdeas(pw), apiFetchInsights(pw)])
  if (ideas.status === 'rejected' && insights.status === 'rejected') throw new Error('thinking map: all sources failed')
  const ins = insights.status === 'fulfilled' ? insights.value : null
  return {
    ideas: ideas.status === 'fulfilled' && ideas.value.available ? ideas.value.ideas : null,
    insights: ins ? ins.insights.map((i) => ({ date: i.date, cluster: i.cluster, text: i.text })) : null,
    clusterNames: Object.fromEntries((ins?.clusters ?? []).map((c) => [c.id, c.name])),
  }
}

const md = (iso: string): string => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`
/** 第 col 欄（0＝最舊）那週的起訖日 */
const weekRange = (today: string, col: number): [string, string] => {
  const k = MAP_WEEKS - 1 - col
  return [addDays(today, -7 * k - 6), addDays(today, -7 * k)]
}

type MapSel = { row: string; col: number | null } | null

function ThinkingMap({ pw, now, color, onRequestUnlock }: { pw: string | null; now: Date; color: string; onRequestUnlock: () => void }) {
  const res = useAsync(pw, fetchMap)
  const [sel, setSel] = useState<MapSel>(null)
  const today = taipeiDate(now)
  const data = res.data
  const view = useMemo(() => (data ? buildThinkingMap(data, today) : null), [data, today])
  const st = blockState({ unlocked: !!pw, loading: res.loading, error: res.error, hasData: !!data, nowMs: now.getTime() })
  const pick = (row: string, col: number | null) => setSel(sel && sel.row === row && sel.col === col ? null : { row, col })
  const fill = (v: number, max: number) => (v === 0 ? 'transparent' : alpha(color, Math.round(22 + 78 * Math.sqrt(v / Math.max(1, max)))))
  const selRow = view && sel ? view.rows.find((r) => r.key === sel.row) ?? null : null
  const selItems = selRow ? (sel!.col === null ? [...selRow.items].reverse().flat() : selRow.items[sel!.col]!) : []
  const selTitle = selRow ? (sel!.col === null ? `${selRow.label}・近 ${MAP_WEEKS} 週` : `${selRow.label}・${weekRange(today, sel!.col).map(md).join('–')}`) : ''
  return (
    <section className="hm-card dp-gantt mc-card" aria-label="思考版圖" data-testid="mc-map">
      <h2 className="hm-h">思考版圖・近 {MAP_WEEKS} 週</h2>
      <StateFrame status={st} source="想法庫、心得" onRequestUnlock={onRequestUnlock} onRetry={res.reload} skeleton={<Skeleton lines={5} />} className="mc-frame">
        {view && (!view.hasAny ? (
          <p className="hm-note">近 {MAP_WEEKS} 週還沒有想法或心得。</p>
        ) : (
          <>
            <p className="mc-map-sum" data-testid="mc-map-sum">
              {view.hot.length > 0 && <span>近 4 週最常想：<b>{view.hot.join('、')}</b></span>}
              {view.cold.length > 0 && <span>冷掉：{view.rows.filter((r) => r.cold).map((r, i) => <Fragment key={r.key}>{i > 0 && '、'}<b className="mc-map-coldtxt">{r.label}（{r.lastWeek} 週沒想）</b></Fragment>)}</span>}
              {view.missing.length > 0 && <span className="mc-map-miss">{view.missing.map((m) => (m === 'ideas' ? '想法' : '心得')).join('、')}讀不到，只畫其餘的，也先不判冷掉</span>}
            </p>
            <div className="mc-map" role="group" aria-label={`思考版圖：各領域近 ${MAP_WEEKS} 週的想法與心得`}>
              <div className="mc-map-row mc-map-head">
                <span />
                <div className="mc-map-cells">
                  {Array.from({ length: MAP_WEEKS }, (_, c) => <span key={c} className="mc-map-wk">{c === 0 || c === 6 ? md(weekRange(today, c)[0]) : c === MAP_WEEKS - 1 ? '本週' : ''}</span>)}
                </div>
                <span className="mc-map-tot">合計</span>
              </div>
              {view.rows.map((r) => (
                <div key={r.key} className={`mc-map-row${r.cold ? ' is-cold' : ''}${r.total === 0 ? ' is-empty' : ''}`} data-testid={`mc-map-${r.key}`}>
                  <button type="button" className="mc-map-l" aria-pressed={sel?.row === r.key && sel.col === null} disabled={r.total === 0} onClick={() => pick(r.key, null)}>
                    {r.label}{r.cold && <em>冷</em>}
                  </button>
                  <div className="mc-map-cells">
                    {r.weeks.map((v, c) => {
                      const [from, to] = weekRange(today, c)
                      return (
                        <button key={c} type="button" className="mc-map-c" disabled={v === 0}
                          aria-pressed={sel?.row === r.key && sel.col === c}
                          aria-label={`${r.label} ${md(from)}–${md(to)}：${v}`} title={`${md(from)}–${md(to)}：${v}`}
                          style={{ background: fill(v, view.max) }} onClick={() => pick(r.key, c)} />
                      )
                    })}
                  </div>
                  <span className="mc-map-tot">{r.total}</span>
                </div>
              ))}
            </div>
            {selRow && (
              <div className="mc-map-detail" data-testid="mc-map-detail">
                <h3>{selTitle}・{selItems.length} 筆</h3>
                <ul className="mc-list">
                  {selItems.slice(0, LIST_MAX).map((x, i) => <li key={i}><span className="mc-map-k">{x.kind === 'idea' ? '想法' : '心得'}</span>{md(x.date)}　{x.text}</li>)}
                  {selItems.length > LIST_MAX && <li className="mc-more">還有 {selItems.length - LIST_MAX} 筆</li>}
                </ul>
              </div>
            )}
            <p className="dp-note">每格一週（今天往回滾動 7 天），顏色越深越常想：想法被日記提起的每一天算一次，一則心得算一次。想法依類別、心得依心得群歸到領域；最後一次出現在 {MAP_COLD_WEEKS} 週以前標「冷」。點格子看那週明細，點領域名稱看整列。</p>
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
      <ThinkingMap pw={pw} now={now} color={color} onRequestUnlock={onRequestUnlock} />
      <p className="dp-note"><a className="th-entry" href="#thought" data-testid="mc-thought-link">思想脈絡 →</a>　想法從哪來、哪些會落地、怎麼思考，一頁看完</p>
    </>
  )
}
