// MERIDIAN 首頁（5.0.0，對應 spec C3）：
// 三欄連續時間骨架（左過去：人生觀＋判準／中此刻：幸福指數＋走勢＋六面向／右未來：目標羅盤＋聚焦想法）
// ＋動態 SVG 跨時態光束（CrossBeams）＋底部「今天該看的」最多 3 則＋折疊快速登記與知識庫統計。
// 所有缺資料狀態嚴格沿用 StateFrame，絕不放示範值。
import { useMemo, useRef, useState } from 'react'
import { CrossBeams } from './CrossBeams'
import { GoalCompassMini } from './GoalCompass'
import { QuickLog } from './QuickLog'
import { StateFrame } from './StateFrame'
import { prefillHermesChat } from './chatView'
import { apiFetchIdeas } from './boardApi'
import { buildHhiBreakdown } from './boardView'
import { apiFetchCompanion, apiFetchPersonActions, prevMonth } from './companion'
import { DIMENSIONS, dimensionOf } from './dimensions'
import { dimHash } from './dimensionPageModel'
import { apiFetchFood } from './foodApi'
import { apiFetchGoalAi, apiFetchGoals, apiFetchGoalVerdicts } from './goalsApi'
import { activeDaysSince, checkpointStats, compassTelemetry, goalHash, sortGoals } from './goalsModel'
import { apiFetchHermesGraph } from './hermesGraphApi'
import { boostCard } from './hhiBoost'
import { fetchHhiHistoryStrict } from './homeApi'
import { useAsync, useNow } from './homeHooks'
import {
  blockState, dimensionSeries, EXPECTED_EVERY_MIN, hhiTrend, historyUpdatedAtMs, knowledgeStats,
  taipeiDate, todaySentence, yearProgress,
} from './homeView'
import { apiFetchInsights } from './insightApi'
import { apiFetchLifeViews } from './lifeViewApi'
import { revisions, viewHash } from './lifeViewModel'
import { goalAnchorSets, pickTodaySignals, type NowPushSummary } from './meridianHomeModel'
import { buildDigest, digestCard } from './monthlyDigest'
import { goto, useScrollRestore } from './navBack'
import { buildCards, sortCards, type NowCard } from './nowCards'
import { circleChangeNowCard, ideaAgeCard, travelFreshCard } from './nowPushesC'
import type { DashboardSummary } from './portalApi'
import { apiFetchPrinciples } from './principleApi'
import { parseRelation } from './relationView'
import { apiFetchTopicNudges, knowledgeHref } from './topicNudges'
import { yearAgoCard, yearAgoFetcher } from './yearAgo'
import { apiFetchReports, parseBrief, pickBrief } from './briefView'

const fetchHistory365 = (pw: string) => fetchHhiHistoryStrict(pw, 365)
const fetchHistory30 = (pw: string) => fetchHhiHistoryStrict(pw, 30)

const LV_SENT_PREFIX = 'lv-sent:'
function readJudgedViewProposals(ids: readonly string[]): Set<string> {
  const out = new Set<string>()
  for (const id of ids) {
    try {
      const v = window.localStorage.getItem(LV_SENT_PREFIX + id)
      if (v === 'yes' || v === 'no') out.add(id)
    } catch { /* ignore */ }
  }
  return out
}

function Sparkline30({ values }: { values: readonly number[] }) {
  if (values.length < 2) return null
  const w = 290, h = 34
  const min = Math.min(...values) - 2
  const max = Math.max(...values) + 2
  const span = max - min || 1
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (w - 4) + 2
    const y = h - 3 - ((v - min) / span) * (h - 6)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  const last = pts[pts.length - 1]!.split(',')
  return (
    <svg className="meridian-wave" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline fill="none" stroke="#3ce8c6" strokeWidth="1.4" points={pts.join(' ')} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="2.2" fill="#3ce8c6" />
    </svg>
  )
}

function nowCardToPushSummary(c: NowCard): NowPushSummary {
  const href = c.href ?? (c.topicId ? knowledgeHref(c.topicId) : '#present')
  return {
    id: c.key,
    tag: c.why || '此刻',
    title: c.title,
    body: c.lines[0] || c.point || c.why,
    href,
    ctaLabel: '前往查看 →',
  }
}

export function MeridianHome({
  unlocked,
  unlockedPassword,
  dashboard,
  onRequestUnlock,
}: {
  unlocked: boolean
  unlockedPassword: string | null
  dashboard: DashboardSummary[]
  onRequestUnlock: () => void
}) {
  const pw = unlocked && unlockedPassword ? unlockedPassword : null
  const on = !!pw
  const now = useNow()
  const nowMs = now.getTime()
  const todayIso = taipeiDate(now)
  const stageRef = useRef<HTMLDivElement>(null)

  // 捲動位置還原（3.27.0 慣例）
  useScrollRestore('meridian-home', () => document.getElementById('meridian-scroll'))

  // 跨時態光束目標：hover 即時預覽、點「⟡ 檢視跨時態關聯」鎖定／解除
  const [hoveredGoalCode, setHoveredGoalCode] = useState<string | null>(null)
  const [lockedGoalCode, setLockedGoalCode] = useState<string | null>(null)

  // ── 三時態真實資料 ──
  const lifeViews = useAsync(pw, apiFetchLifeViews)
  const principles = useAsync(pw, apiFetchPrinciples)
  const history = useAsync(pw, fetchHistory365)
  const history30 = useAsync(pw, fetchHistory30)
  const goalsRes = useAsync(pw, apiFetchGoals)
  const goalAiRes = useAsync(pw, apiFetchGoalAi)
  const verdictsRes = useAsync(pw, apiFetchGoalVerdicts)
  const ideasRes = useAsync(pw, apiFetchIdeas)
  const graphRes = useAsync(pw, apiFetchHermesGraph)

  // ── NowSection 推播來源（用於底部「今天該看的」） ──
  const nudges = useAsync(pw, apiFetchTopicNudges)
  const companion = useAsync(pw, apiFetchCompanion)
  const personActions = useAsync(pw, apiFetchPersonActions)
  const food = useAsync(pw, apiFetchFood)
  const insightsRes = useAsync(pw, apiFetchInsights)
  const reports = useAsync(pw, apiFetchReports)
  const fetchYearAgo = useMemo(() => yearAgoFetcher(todayIso), [todayIso])
  const yearAgoHit = useAsync(pw, fetchYearAgo)

  const hhiSummary = useMemo(() => dashboard.find((d) => d.subsystemId === 'hhi'), [dashboard])
  const breakdown = useMemo(() => buildHhiBreakdown(hhiSummary?.data ?? undefined), [hhiSummary])
  const histData = history.data ?? []
  const trend = useMemo(() => hhiTrend(histData, todayIso, breakdown?.displayed ?? null), [histData, todayIso, breakdown])
  const spark30Values = useMemo(() => {
    const src = (history30.data ?? histData).filter((h) => h.date <= todayIso && Number.isFinite(h.displayedScore) && h.formula !== 'legacy')
    return src.slice(-30).map((h) => h.displayedScore)
  }, [history30.data, histData, todayIso])

  const dimDeltaMap = useMemo(() => {
    const m: Record<string, number | null> = {}
    const h = history30.data ?? histData
    for (const d of DIMENSIONS) {
      const ser = dimensionSeries(h, d.key, todayIso)
      m[d.key] = ser?.delta ?? null
    }
    return m
  }, [history30.data, histData, todayIso])

  const allGoals = useMemo(() => sortGoals(goalsRes.data ?? []), [goalsRes.data])
  const activeGoals = useMemo(() => allGoals.filter((g) => g.status === 'active').slice(0, 3), [allGoals])
  const activeGoalCode = lockedGoalCode ?? hoveredGoalCode
  const activeGoal = useMemo(
    () => (activeGoalCode ? activeGoals.find((g) => g.code === activeGoalCode) ?? null : null),
    [activeGoalCode, activeGoals],
  )
  const anchorSets = useMemo(() => goalAnchorSets(activeGoal), [activeGoal])

  // ── 狀態機（StateFrame） ──
  const hhiSt = blockState({
    unlocked: on,
    loading: !hhiSummary?.data && hhiSummary?.status !== 'error',
    error: hhiSummary?.status === 'error',
    hasData: !!breakdown,
    nowMs,
    updatedAtMs: hhiSummary?.fetchedAt ? Date.parse(hhiSummary.fetchedAt) : null,
    expectedEveryMin: EXPECTED_EVERY_MIN.hhi,
  })
  const lvSt = blockState({
    unlocked: on,
    loading: lifeViews.loading,
    error: lifeViews.error,
    hasData: !!lifeViews.data,
    empty: !lifeViews.loading && !lifeViews.error && !lifeViews.data,
    nowMs,
  })
  const goalsSt = blockState({
    unlocked: on,
    loading: goalsRes.loading,
    error: goalsRes.error,
    hasData: goalsRes.data !== null,
    empty: goalsRes.data !== null && activeGoals.length === 0,
    nowMs,
  })

  // ── 底部「今天該看的」最多 3 則 ──
  const nowPushes = useMemo<NowPushSummary[]>(() => {
    if (!on) return []
    const brief = pickBrief(reports.data, todayIso)
    const briefParsed = brief ? parseBrief(brief.bodyMd, brief.date) : null
    const briefInfo = brief
      ? { date: brief.date, summary: briefParsed?.tip ?? (briefParsed && briefParsed.tasks.length > 0 ? `${briefParsed.tasks.length} 件要注意的事` : brief.label) }
      : null
    const boost = boostCard({
      rows: breakdown?.rows ?? [],
      history: histData,
      insights: insightsRes.data?.insights ?? null,
      companion: companion.data,
      personActions: personActions.data,
      today: todayIso,
    })
    const ym = prevMonth(todayIso)
    const recipe = digestCard(todayIso, buildDigest({
      ym,
      history: histData,
      ideas: ideasRes.data?.ideas ?? [],
      places: food.data?.places ?? [],
      principles: principles.data?.items ?? [],
      socialDays: companion.data?.socialDays ?? [],
    }))
    const yearAgo = yearAgoCard({ hit: yearAgoHit.data, today: todayIso, history: histData, companion: companion.data })
    const ideaAge = ideaAgeCard({ ideas: ideasRes.data?.ideas ?? null, today: todayIso })
    const travelData = dashboard.find((s) => s.subsystemId === 'travel')?.data
    const numF = (k: string): number | null => (travelData && typeof travelData[k] === 'number' ? (travelData[k] as number) : null)
    const travelSummary = travelData ? {
      daysSinceLastTrip: numF('daysSinceLastTrip'),
      hasUpcomingTrip: travelData['hasUpcomingTrip'] === true,
      travelScore: numF('travelScore'),
      recencyScore: numF('recencyScore'),
      frequencyScore: numF('frequencyScore'),
      foodScore: numF('foodScore'),
    } : null
    const travelFresh = travelFreshCard({ travel: travelSummary, places: food.data?.places ?? null, today: todayIso })
    const socialData = dashboard.find((s) => s.subsystemId === 'social-index')?.data ?? null
    const circleChange = circleChangeNowCard({ relation: parseRelation(socialData), today: todayIso })

    const baseCards = buildCards({
      day: 'today',
      todayIso,
      nudges: nudges.data,
      companion: companion.data,
      personActions: personActions.data,
      brief: briefInfo,
    })
    const extras = [boost, recipe, yearAgo, ideaAge, travelFresh, circleChange].filter((x): x is NowCard => !!x)
    return sortCards([...baseCards, ...extras]).slice(0, 4).map(nowCardToPushSummary)
  }, [on, reports.data, todayIso, breakdown, histData, insightsRes.data, companion.data, personActions.data, ideasRes.data, food.data, principles.data, yearAgoHit.data, dashboard, nudges.data])

  const judgedGoalProposals = useMemo(() => new Set((verdictsRes.data ?? []).map((v) => v.proposalId)), [verdictsRes.data])
  const judgedViewProposals = useMemo(
    () => readJudgedViewProposals((lifeViews.data?.faces ?? []).map((f) => f.proposal?.id ?? '').filter(Boolean)),
    [lifeViews.data],
  )

  const todaySignals = useMemo(() => pickTodaySignals({
    goals: activeGoals,
    goalAi: goalAiRes.data,
    judgedGoalProposals,
    lifeViews: lifeViews.data,
    judgedViewProposals,
    nowPushes,
  }), [activeGoals, goalAiRes.data, judgedGoalProposals, lifeViews.data, judgedViewProposals, nowPushes])

  const relationNames = useMemo(() => {
    const r = parseRelation(dashboard.find((s) => s.subsystemId === 'social-index')?.data ?? null)
    return { core: r?.core.map((p) => p.name) ?? [], others: r?.others ?? [] }
  }, [dashboard])

  const kb = useMemo(() => knowledgeStats(graphRes.data?.metrics), [graphRes.data])
  const focusIdeas = useMemo(
    () => (ideasRes.data?.ideas ?? []).filter((i) => i.status === 'doing' || i.status === 'evaluating').slice(0, 4),
    [ideasRes.data],
  )
  const yr = yearProgress(now)
  const sentence = todaySentence({ trend, rows: breakdown?.rows ?? [], trendKnown: !history.loading && !history.error })
  const dateLabel = `${todayIso.replace(/-/g, '.')} · ${yr.pct}% OF YEAR`

  const visibleFaces = (lifeViews.data?.faces ?? []).slice(0, 5)
  const visiblePrinciples = (principles.data?.items ?? []).slice(0, 8)
  const measureKey = `${visibleFaces.length}-${visiblePrinciples.length}-${activeGoals.length}-${breakdown?.displayed ?? ''}`

  const hasBeam = !!activeGoal
  const histSt = blockState({
    unlocked: on,
    loading: history.loading,
    error: history.error,
    hasData: history.data !== null,
    nowMs,
    updatedAtMs: history.data ? historyUpdatedAtMs(history.data) : null,
    expectedEveryMin: EXPECTED_EVERY_MIN.hhiHistory,
  })

  return (
    <div className="horizon-stage" ref={stageRef} data-testid="meridian-home">
      <CrossBeams stageRef={stageRef} activeGoal={activeGoal} measureKey={measureKey} />

      <section className="continuum-plane" aria-label="過去、此刻與未來連續時間軸">
        {/* ── 左：過去（人生觀＋判準） ── */}
        <div className="zone-past" data-testid="zone-past">
          <div className="zone-head">
            <span className="m-kicker m-kicker-past">01 // PAST · 我怎麼走過來的</span>
            <button type="button" className="zone-enter" onClick={() => goto('#past')}>進入過去 ◂</button>
          </div>

          <StateFrame
            status={lvSt}
            source="我的人生觀"
            onRequestUnlock={onRequestUnlock}
            onRetry={lifeViews.reload}
            empty={<p className="m-muted" style={{ margin: 0, fontSize: '0.82rem' }}>還沒有整理出人生觀面向；可進入過去區看心得島與判準。</p>}
          >
            <div className="past-ledger">
              {visibleFaces.map((lv) => {
                const lit = hasBeam && anchorSets.views.has(lv.id)
                const dim = hasBeam && !lit
                const revs = revisions(lv)
                return (
                  <button
                    key={lv.id}
                    type="button"
                    className={`m-lv-row${lit ? ' is-lit-past' : ''}${dim ? ' is-dimmed' : ''}`}
                    data-anchor-lv={lv.id}
                    onClick={() => goto(viewHash(lv.id))}
                  >
                    <span className="m-lv-name">{lv.name}</span>
                    <span className="m-lv-claim">{lv.claim}</span>
                    <span className="m-lv-ticks" title={`依據 ${lv.ev.length} 則・改過 ${revs} 版`}>
                      {lv.rounds.slice(-6).map((r, i) => (
                        <span key={i} className={`m-lv-tick${r.text ? ' rev' : ''}`} />
                      ))}
                    </span>
                    <span className="m-lv-anchor-dot" aria-hidden="true" />
                  </button>
                )
              })}
            </div>
          </StateFrame>

          {visiblePrinciples.length > 0 && (
            <div className="past-prin-strip" aria-label="判準清單">
              {visiblePrinciples.map((p) => {
                const lit = hasBeam && anchorSets.principles.has(p.id)
                const dim = hasBeam && !lit
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`prin-pill${lit ? ' is-lit-past' : ''}${dim ? ' is-dimmed' : ''}`}
                    data-anchor-prin={p.id}
                    onClick={() => goto('#past/principles')}
                  >
                    {p.id} {p.name}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* ── 中：此刻準星（今日幸福指數＋走勢＋六面向） ── */}
        <div className="zone-now" data-testid="zone-now">
          <div className="zone-head">
            <span className="m-kicker m-kicker-now">00 // NOW MERIDIAN · 此刻狀態</span>
            <button type="button" className="zone-enter" onClick={() => goto('#present')}>六面向遙測 ▸</button>
          </div>

          <StateFrame status={hhiSt} source="幸福指數" onRequestUnlock={onRequestUnlock}>
            <div className="meridian-readout">
              <div className="meridian-date">{dateLabel}</div>
              <div className="hhi-monument">
                <span className="hhi-huge m-tnum" data-testid="home-hhi-score">
                  {breakdown ? Math.round(breakdown.displayed) : '—'}
                </span>
                <div className="hhi-meta-col">
                  {trend.delta !== null && (
                    <span className={trend.delta >= 0 ? 'hhi-delta-up' : 'hhi-delta-dn'}>
                      {trend.delta >= 0 ? `▲${trend.delta}` : `▼${Math.abs(trend.delta)}`} 今日
                    </span>
                  )}
                  {trend.streak && trend.streak.days >= 2 && (
                    <span className="m-muted">連 {trend.streak.days} 天{trend.streak.direction === 'up' ? '上升' : '下降'}</span>
                  )}
                  {histSt.state === 'pending' && <span className="m-dim">走勢資料累積中</span>}
                </div>
              </div>
              <Sparkline30 values={spark30Values} />
              <p className="meridian-insight">{sentence}</p>
            </div>

            <div className="dim-spectrum" aria-label="六面向光譜">
              {(breakdown?.rows ?? []).map((row) => {
                const def = dimensionOf(row.key)
                const color = def?.color ?? '#83949c'
                const val = row.value !== null ? Math.round(row.value) : null
                const delta = dimDeltaMap[row.key]
                const lit = hasBeam && anchorSets.dims.has(row.key)
                const dim = hasBeam && !lit
                return (
                  <button
                    key={row.key}
                    type="button"
                    className={`dim-line-row${lit ? ' is-lit-now' : ''}${dim ? ' is-dimmed' : ''}`}
                    data-anchor-dim={row.key}
                    onClick={() => goto(dimHash(row.key))}
                  >
                    <span className="dim-swatch" style={{ background: color }} />
                    <span className="dim-name">{def?.label ?? row.label}</span>
                    <span className="dim-val m-tnum">{val ?? '—'}</span>
                    <span className="dim-bar-track">
                      <span
                        className="dim-bar-fill"
                        style={{
                          width: '100%',
                          transform: `scaleX(${val !== null ? Math.max(0, Math.min(1, val / 100)) : 0})`,
                          background: color,
                        }}
                      />
                    </span>
                    <span className={`dim-delta ${delta === null ? 'm-dim' : delta >= 0 ? 'hhi-delta-up' : 'hhi-delta-dn'}`}>
                      {delta === null ? '—' : `${delta >= 0 ? '▲' : '▼'}${Math.abs(delta)}`}
                    </span>
                  </button>
                )
              })}
            </div>
          </StateFrame>
        </div>

        {/* ── 右：未來向量（目標＋偏航羅盤＋聚焦想法） ── */}
        <div className="zone-future" data-testid="zone-future">
          <div className="zone-head">
            <span className="m-kicker m-kicker-future">02 // FUTURE VECTOR · 我要去哪</span>
            <button type="button" className="zone-enter" onClick={() => goto('#future')}>目標與想法 ▸</button>
          </div>

          <StateFrame
            status={goalsSt}
            source="目標"
            onRequestUnlock={onRequestUnlock}
            onRetry={goalsRes.reload}
            empty={
              <div style={{ padding: '12px 0' }}>
                <p className="m-muted" style={{ margin: '0 0 10px', fontSize: '0.82rem' }}>還沒有設定進行中的目標（上限 3 個）。</p>
                <button type="button" className="hair-btn sm gold" onClick={() => goto('#future')}>＋ 建立第一個目標</button>
              </div>
            }
          >
            <div className="vector-list">
              {activeGoals.map((g) => {
                const tel = compassTelemetry(g.alignment)
                const cps = checkpointStats(g.checkpoints)
                const days = activeDaysSince(g.createdAt, todayIso)
                const isLocked = lockedGoalCode === g.code
                const lit = hasBeam && activeGoal?.code === g.code
                const dim = hasBeam && !lit
                return (
                  <article
                    key={g.code}
                    className={`vector-item${isLocked ? ' is-active-vector' : ''}${lit ? ' is-lit-future' : ''}${dim ? ' is-dimmed' : ''}`}
                    data-anchor-goal={g.code}
                    data-testid={`home-goal-${g.code}`}
                    onMouseEnter={() => setHoveredGoalCode(g.code)}
                    onMouseLeave={() => setHoveredGoalCode((c) => (c === g.code ? null : c))}
                  >
                    <div className="vector-top">
                      <div>
                        <div className="vector-code-row">
                          <span className="m-kicker m-kicker-future">{g.code}</span>
                          <span className="vector-deg" style={{ color: tel.color }}>{tel.signStr}</span>
                          <span className={`tag-line ${tel.tagClass}`}>{tel.label}</span>
                        </div>
                        <h3 className="vector-title">{g.title}</h3>
                        <div className="vector-sub-bar">
                          <span>檢查點 {cps.done}/{cps.total}</span>
                          {g.checkpoints.length > 0 && (
                            <span className="cp-ticks" aria-hidden="true">
                              {g.checkpoints.slice(0, 6).map((c) => (
                                <span key={c.id} className={`cp-tick${c.doneAt ? ' done' : ''}`} />
                              ))}
                            </span>
                          )}
                          {days !== null && <span>D+{days}</span>}
                        </div>
                      </div>
                      <GoalCompassMini alignment={g.alignment} />
                    </div>
                    <div className="vector-actions">
                      <button type="button" className="hair-btn sm gold" onClick={() => goto(goalHash(g.code))}>
                        鎖定目標導航 ▸
                      </button>
                      <button
                        type="button"
                        className={`hair-btn sm${isLocked ? ' accent' : ''}`}
                        data-testid={`beam-toggle-${g.code}`}
                        aria-pressed={isLocked}
                        onClick={() => setLockedGoalCode((c) => (c === g.code ? null : g.code))}
                      >
                        {isLocked ? '✕ 解除關聯光束' : '⟡ 檢視跨時態關聯'}
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          </StateFrame>

          {focusIdeas.length > 0 && (
            <div className="future-ideas-strip">
              <div className="m-kicker" style={{ marginBottom: 2 }}>聚焦中想法（{focusIdeas.length}）</div>
              {focusIdeas.map((idea) => (
                <button
                  key={idea.id}
                  type="button"
                  className="mini-idea-row"
                  onClick={() => goto(`#ideas/${encodeURIComponent(idea.id)}`)}
                >
                  <span>{idea.title}</span>
                  <span className="m-mono" style={{ color: 'var(--future)', flexShrink: 0 }}>{idea.id}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── 下層：今天該看的（嚴格上限 3 則） ── */}
      <section className="signals-band" aria-label="今天該看的三則訊號" data-testid="today-signals">
        <div className="signals-head">
          <span className="m-kicker">TODAY // 今天該看的（上限 3 則）</span>
          <span className="m-mono m-dim" style={{ fontSize: '0.7rem' }}>
            滑過或鎖定右側目標，即時連起過去根據與此刻遙測
          </span>
        </div>

        {!on ? (
          <p className="m-muted" style={{ margin: '0 0 12px', fontSize: '0.82rem' }}>解鎖後顯示今日推播、目標偏航提醒與待審提案。</p>
        ) : todaySignals.length === 0 ? (
          <p className="m-muted" style={{ margin: '0 0 12px', fontSize: '0.82rem' }}>今天沒有需要立即處理的偏航提醒或待審提案。</p>
        ) : (
          <div className="signals-strip">
            {todaySignals.map((sig, idx) => (
              <div key={sig.id} className="signal-col" data-testid="today-signal-item">
                <div className="signal-idx">
                  <span>0{idx + 1} / {sig.kicker}</span>
                  <span className={`tag-line ${sig.tagClass}`}>{sig.tag}</span>
                </div>
                <h4 className="signal-title">{sig.title}</h4>
                <p className="signal-body">{sig.body}</p>
                <div className="signal-foot">
                  <button
                    type="button"
                    className={`hair-btn sm ${sig.kind === 'drift' ? 'gold' : sig.kind === 'proposal' ? 'violet' : 'accent'}`}
                    onClick={() => goto(sig.href)}
                  >
                    {sig.ctaLabel}
                  </button>
                  {sig.hermesPrompt && (
                    <button
                      type="button"
                      className="hair-btn sm ghost"
                      onClick={() => prefillHermesChat(sig.hermesPrompt!)}
                    >
                      ◈ 問 HERMES
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 預設折疊：快速登記與知識庫累積軌跡 */}
        <details className="fold-strip" data-testid="home-quicklog-fold">
          <summary className="fold-summary">
            <span>＋ 展開快速登記（工／玩／吃／人／想法）與知識庫累積軌跡</span>
            <span className="m-mono m-dim">
              {kb.events !== null ? `${kb.events.toLocaleString()} 事件` : '— 事件'}
              {' · '}
              {kb.people !== null ? `${kb.people.toLocaleString()} 人物` : '— 人物'}
              {' · '}
              {ideasRes.data ? `${ideasRes.data.ideas.length} 想法` : '— 想法'}
            </span>
          </summary>
          <div className="fold-body">
            <div>
              <QuickLog pw={pw} names={relationNames.core} others={relationNames.others} onLocked={onRequestUnlock} />
            </div>
            <div className="kb-counters">
              <div className="kb-stat">
                <div className="kb-stat-num">{kb.events !== null ? kb.events.toLocaleString() : '—'}</div>
                <div className="kb-stat-lbl">EVENTS</div>
              </div>
              <div className="kb-stat">
                <div className="kb-stat-num">{kb.people !== null ? kb.people.toLocaleString() : '—'}</div>
                <div className="kb-stat-lbl">PEOPLE</div>
              </div>
              <div className="kb-stat">
                <div className="kb-stat-num">{ideasRes.data ? ideasRes.data.ideas.length : '—'}</div>
                <div className="kb-stat-lbl">IDEAS</div>
              </div>
            </div>
          </div>
        </details>
      </section>
    </div>
  )
}
