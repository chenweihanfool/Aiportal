// MERIDIAN 首頁（5.0.0，對應 spec C3）：
// 三欄連續時間骨架（左過去：人生觀＋判準／中此刻：幸福指數＋走勢＋六面向／右未來：目標羅盤＋聚焦想法）
// ＋動態 SVG 跨時態光束（CrossBeams）＋底部「今天該看的」最多 3 則＋折疊快速登記與知識庫統計。
// 所有缺資料狀態嚴格沿用 StateFrame，絕不放示範值。
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CrossBeams } from './CrossBeams'
import { Drawer } from './DesktopBoard'
import { DimensionGauge, MindIndexCard, SUMMARY_BODIES, SocialIndexCard } from './DimensionCards'
import { GoalCompassMini } from './GoalCompass'
import { HhiDrawer } from './HhiDrawer'
import { HorizonStage } from './HorizonStage'
import { DimensionDetail, DimensionPanel, dimensionLinks } from './DimensionDetail'
import { DimensionPage } from './DimensionPage'
import { PresentExtras } from './PresentExtras'
import { buildMemory, buildThing } from './memoryModel'
import { apiFetchTopicsData, fetchReportCatalog } from './statsApi'
import type { Stage } from './timeRulerModel'
import { buildNotes, buildTerrain, eclipseOf, readHomeStyle, saveHomeStyle, sayDate, type HomeStyle } from './horizonModel'
import { BriefSection, YearHeat } from './HomeSections'
import { DayPanel, MonthDigestPanel, type DigestSources } from './MemoryPanels'
import { QuickLog } from './QuickLog'
import { StateFrame } from './StateFrame'
import { prefillHermesChat } from './chatView'
import { apiFetchIdeas } from './boardApi'
import { buildHhiBreakdown } from './boardView'
import { apiFetchCompanion, apiFetchPersonActions, prevMonth } from './companion'
import { gaugeEntries } from './dimensionGauges'
import { DIMENSIONS, dimensionBySubsystem, dimensionOf } from './dimensions'
import { dimHash } from './dimensionPageModel'
import { apiFetchFood } from './foodApi'
import { hhiTone } from './format'
import { apiFetchGoalAi, apiFetchGoals, apiFetchGoalVerdicts, apiFetchThingDims } from './goalsApi'
import { activeDaysSince, compassTelemetry, goalHash, sortGoals, withoutWrong } from './goalsModel'
import { apiFetchHermesGraph } from './hermesGraphApi'
import { boostCard } from './hhiBoost'
import { fetchHhiHistoryStrict } from './homeApi'
import { useAsync, useNow } from './homeHooks'
import {
  blockState, buildHeatmap, dimensionSeries, EXPECTED_EVERY_MIN, hhiRecordedDays, hhiTrend, historyUpdatedAtMs,
  knowledgeStats, milestones, placesBeenCount, taipeiDate, todaySentence, yearProgress, type BlockStatus,
} from './homeView'
import { stageCounts } from './ideasView'
import { apiFetchInsights } from './insightApi'
import { apiFetchLifeViews } from './lifeViewApi'
import { revisions, viewHash } from './lifeViewModel'
import {
  activeBeamGoalCode, enterBeamHover, goalAnchorSets, INITIAL_BEAM_FOCUS, leaveBeamHover, pickTodaySignals,
  toggleBeamLock, type NowPushSummary,
} from './meridianHomeModel'
import { apiFetchDailyLife } from './milestones'
import { buildDigest, digestCard } from './monthlyDigest'
import { goto, setNavNames, useRestorable } from './navBack'
import { buildCards, sortCards, type NowCard } from './nowCards'
import { circleChangeNowCard, ideaAgeCard, travelFreshCard } from './nowPushesC'
import type { DashboardSummary, SiteData } from './portalApi'
import { apiFetchPrinciples } from './principleApi'
import { parseRelation } from './relationView'
import { apiFetchGantt } from './taskGanttModel'
import { apiFetchTopicNudges, knowledgeHref } from './topicNudges'
import { apiFetchTrips } from './tripsApi'
import { yearAgoCard, yearAgoFetcher } from './yearAgo'
import { apiFetchReports, crowdOf, parseBrief, pickBrief } from './briefView'

type HomeDrawer = 'hhi' | 'brief' | 'day' | 'month'
type MemoryArg = { date?: string; ym?: string; back?: string }

function supportsFineHover(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches
}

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

/** 立體首頁丟例外就換回原本的首頁，不讓整頁空白 */
/** 首頁出錯＝換回原本的首頁；其他山海頁沒有舊版可換，錯誤往外丟給 PageBoundary 顯示 */
class HorizonBoundary extends Component<{ home: boolean; onFail: () => void; children: ReactNode }, { failed: { error: unknown } | null }> {
  state: { failed: { error: unknown } | null } = { failed: null }
  static getDerivedStateFromError(error: unknown) { return { failed: { error } } }
  componentDidCatch() { this.props.onFail() }
  render() {
    if (!this.state.failed) return this.props.children
    if (!this.props.home) throw this.state.failed.error
    return null
  }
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
  stage,
  unlocked,
  unlockedPassword,
  sites,
  dashboard,
  onSiteSelect,
  onRequestUnlock,
}: {
  stage: Stage
  unlocked: boolean
  unlockedPassword: string | null
  sites: SiteData[]
  dashboard: DashboardSummary[]
  onSiteSelect: (site: SiteData) => void
  onRequestUnlock: () => void
}) {
  const pw = unlocked && unlockedPassword ? unlockedPassword : null
  const on = !!pw
  const now = useNow()
  const nowMs = now.getTime()
  const todayIso = taipeiDate(now)
  const stageRef = useRef<HTMLDivElement>(null)

  // 捲動位置與抽屜狀態還原（3.27.0 慣例）
  const [drawer, setDrawer] = useRestorable<HomeDrawer | null>('meridian.home.drawer', null)
  const [memArg, setMemArg] = useRestorable<MemoryArg>('meridian.home.memArg', {})
  const closeDrawer = useCallback(() => setDrawer(null), [setDrawer])
  const openHhi = useCallback(() => {
    if (!on) { onRequestUnlock(); return }
    setDrawer('hhi')
  }, [on, onRequestUnlock, setDrawer])
  const openBrief = useCallback(() => {
    if (!on) { onRequestUnlock(); return }
    setDrawer('brief')
  }, [on, onRequestUnlock, setDrawer])
  const openDay = useCallback((date: string, back?: string) => {
    setMemArg({ date, back })
    setDrawer('day')
  }, [setMemArg, setDrawer])
  const openMonth = useCallback((ym: string) => {
    setMemArg({ ym })
    setDrawer('month')
  }, [setMemArg, setDrawer])

  // 跨時態光束目標：hover 即時預覽、點「⟡ 檢視跨時態關聯」鎖定／解除（解除後抑止同卡 hover 直到滑鼠離開）
  const [beamFocus, setBeamFocus] = useState(INITIAL_BEAM_FOCUS)

  // ── 三時態真實資料 ──
  const lifeViews = useAsync(pw, apiFetchLifeViews)
  const principles = useAsync(pw, apiFetchPrinciples)
  const history = useAsync(pw, fetchHistory365)
  const history30 = useAsync(pw, fetchHistory30)
  const goalsRes = useAsync(pw, apiFetchGoals)
  const goalAiRaw = useAsync(pw, apiFetchGoalAi)
  const verdictsRes = useAsync(pw, apiFetchGoalVerdicts)
  // 使用者說「不對」的出處整站都不再用
  const goalAi = useMemo(() => withoutWrong(goalAiRaw.data, new Set((verdictsRes.data ?? []).filter((v) => v.verdict === 'no').map((v) => v.proposalId))), [goalAiRaw.data, verdictsRes.data])
  const ideasRes = useAsync(pw, apiFetchIdeas)
  const graphRes = useAsync(pw, apiFetchHermesGraph)
  const thingDimsRes = useAsync(pw, apiFetchThingDims)
  const thingDims = thingDimsRes.data ?? undefined

  // ── NowSection 推播來源（用於底部「今天該看的」） ──
  const nudges = useAsync(pw, apiFetchTopicNudges)
  const companion = useAsync(pw, apiFetchCompanion)
  const personActions = useAsync(pw, apiFetchPersonActions)
  const food = useAsync(pw, apiFetchFood)
  const insightsRes = useAsync(pw, apiFetchInsights)
  const reports = useAsync(pw, apiFetchReports)
  const fetchYearAgo = useMemo(() => yearAgoFetcher(todayIso), [todayIso])
  const yearAgoHit = useAsync(pw, fetchYearAgo)
  // 首頁樣式（5.6.0）：立體／原本，記在這台裝置；立體起不來只換這一次，不改使用者的選擇
  const [style, setStyle] = useState<HomeStyle>(() => readHomeStyle())
  const [horizonBroken, setHorizonBroken] = useState(false)
  const pickStyle = useCallback((v: HomeStyle) => { saveHomeStyle(v); setStyle(v); setHorizonBroken(false); document.getElementById('meridian-scroll')?.scrollTo({ top: 0 }) }, [])
  const failHorizon = useCallback(() => setHorizonBroken(true), [])
  const isHome = stage.page === 'home'
  const wantScene = on && style === 'horizon' && !horizonBroken
  // 除了選用原本首頁的「今天」，各頁都在舞台上（場景起不來就用文字版面）
  const onStage = on && (wantScene || !isHome)
  const [deep, setDeep] = useState(!isHome)
  useEffect(() => { if (!isHome) setDeep(true) }, [isHome])
  // 換頁就收起抽屜
  const pageKey = JSON.stringify(stage), firstPage = useRef(pageKey)
  useEffect(() => { if (firstPage.current !== pageKey) { firstPage.current = pageKey; setDrawer(null) } }, [pageKey, setDrawer])

  // 原本的首頁：展開抽屜才抓；舞台要拿來放山上的光點
  const dailyLife = useAsync(onStage || drawer === 'hhi' ? pw : null, apiFetchDailyLife)
  const trips = useAsync(onStage || drawer === 'hhi' ? pw : null, apiFetchTrips)
  const topicsRes = useAsync(deep ? pw : null, apiFetchTopicsData)
  const catalogRes = useAsync(deep ? pw : null, fetchReportCatalog)
  const gantt = useAsync(drawer === 'brief' ? pw : null, apiFetchGantt)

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
  const activeGoalCode = activeBeamGoalCode(beamFocus)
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
    goalAi: goalAi,
    judgedGoalProposals,
    lifeViews: lifeViews.data,
    judgedViewProposals,
    nowPushes,
  }), [activeGoals, goalAi, judgedGoalProposals, lifeViews.data, judgedViewProposals, nowPushes])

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

  const brief = useMemo(() => pickBrief(reports.data, todayIso), [reports.data, todayIso])
  const briefParsed = useMemo(() => (brief ? parseBrief(brief.bodyMd, brief.date) : null), [brief])
  const briefCrowd = useMemo(() => (brief ? crowdOf(gantt.data, brief.date) : null), [gantt.data, brief])
  const briefSt = blockState({ unlocked: on, loading: reports.loading, error: reports.error, hasData: reports.data !== null, empty: !brief, nowMs })

  const digestSources: DigestSources = useMemo(() => ({
    history: histData,
    ideas: ideasRes.data?.ideas ?? [],
    places: food.data?.places ?? [],
    principles: principles.data?.items ?? [],
    companion: companion.data,
  }), [histData, ideasRes.data, food.data, principles.data, companion.data])

  const prevYm = prevMonth(todayIso)
  const heat = useMemo(() => buildHeatmap(histData, todayIso, 365), [histData, todayIso])
  const places = food.data?.places ?? []
  const miles = useMemo(() => milestones({
    events: kb.events,
    people: kb.people,
    concepts: kb.concepts,
    methods: kb.methods,
    ideasDone: ideasRes.data ? stageCounts(ideasRes.data.ideas).done : null,
    placesBeen: food.data ? placesBeenCount(places) : null,
    trips: trips.data ? trips.data.trips.filter((t) => t.status !== 'planned').length : null,
    hhiDays: history.data ? hhiRecordedDays(history.data) : null,
  }), [kb, ideasRes.data, food.data, places, trips.data, history.data])

  const privateSites = useMemo(() => sites.filter((s) => s.isPrivate), [sites])
  const gauges = useMemo(() => gaugeEntries(privateSites, dashboard, Object.keys(SUMMARY_BODIES)), [privateSites, dashboard])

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
  const heatSt: BlockStatus = histSt.state === 'fresh' || histSt.state === 'empty'
    ? (heat.withData < 2 ? { ...histSt, state: 'pending' } : { ...histSt, state: 'fresh' })
    : histSt

  // ── 立體首頁 ──
  const terrain = useMemo(() => buildTerrain(histData, todayIso, breakdown ? {
    displayed: breakdown.displayed, dims: Object.fromEntries(breakdown.rows.map((r) => [r.key, r.value])),
  } : null), [histData, todayIso, breakdown])
  const notes = useMemo(() => (onStage ? buildNotes({
    todayIso, goalAi: goalAi, insights: insightsRes.data?.insights ?? [], trips: trips.data && !trips.data.sample ? trips.data.trips : [], life: dailyLife.data, graph: graphRes.data, things: thingDims,
  }) : []), [onStage, todayIso, goalAi, insightsRes.data, trips.data, dailyLife.data, graphRes.data, thingDims])
  const wayCode = stage.page === 'way' ? stage.code : null
  const eclipse = useMemo(() => eclipseOf(allGoals, goalAi, todayIso, wayCode), [allGoals, goalAi, todayIso, wayCode])
  const face = visibleFaces[0]
  const faceDate = face ? [...face.rounds].reverse().find((r) => r.text)?.date ?? face.rounds[face.rounds.length - 1]?.date : undefined
  const creed = useMemo(() => (face && faceDate ? { claim: face.claim, name: face.name, date: sayDate(faceDate, todayIso), href: viewHash(face.id) } : null), [face, faceDate, todayIso])
  // 等第一輪資料到齊再蓋場景，免得山建好又重建；等太久就先蓋
  const [waited, setWaited] = useState(false)
  useEffect(() => { const id = setTimeout(() => setWaited(true), 6000); return () => clearTimeout(id) }, [])
  // 用 loadedAt 判斷有沒有回來過：有的來源「還沒有資料」就是回 null，loading 會一直是 true
  const settled = waited || (!!hhiSummary && [history, goalsRes, goalAiRaw, verdictsRes, insightsRes, trips, dailyLife, graphRes, thingDimsRes].every((r) => r.loadedAt !== null || r.error))
  // 歷史讀不到、或一天紀錄都沒有：沒有山可畫，用原本的首頁
  // （讀不到時今天的即時分數仍有一天，不能只看天數，否則會把「讀不到」說成「沒有紀錄」）
  const noTerrain = !history.loading && (history.data === null || terrain.recorded === 0)
  const scenic = wantScene && !noTerrain
  const memory = useMemo(() => (deep ? buildMemory({
    todayIso, graph: graphRes.data, insights: insightsRes.data?.insights ?? [], topics: topicsRes.data?.value?.topics ?? [],
    trips: trips.data && !trips.data.sample ? trips.data.trips : [], places: food.data && !food.data.sample ? food.data.places : [],
    reports: catalogRes.data?.value?.available ? catalogRes.data.value.latest : [], notes,
  }) : []), [deep, todayIso, graphRes.data, insightsRes.data, topicsRes.data, trips.data, food.data, catalogRes.data, notes])
  const faces = useMemo(() => lifeViews.data?.faces ?? [], [lifeViews.data])
  const rules = useMemo(() => principles.data?.items ?? [], [principles.data])
  const insights = useMemo(() => insightsRes.data?.insights ?? [], [insightsRes.data])
  const ideas = useMemo(() => ideasRes.data?.ideas ?? [], [ideasRes.data])
  const thingOf = useCallback((kind: string, id: string) => buildThing(kind, id, { todayIso, graph: graphRes.data, insights, ideas, notes, goals: allGoals, faces, principles: rules, things: thingDims }),
    [todayIso, graphRes.data, insights, ideas, notes, allGoals, faces, rules, thingDims])
  const { reload: reloadGoals } = goalsRes, { reload: reloadVerdicts } = verdictsRes
  const goalsChanged = useCallback(() => { reloadGoals(); reloadVerdicts() }, [reloadGoals, reloadVerdicts])
  // 登記名稱給「‹ 回到 目標：<標題>」
  useEffect(() => { setNavNames(() => ({ goal: (c) => allGoals.find((g) => g.code === c)?.title })); return () => setNavNames(() => ({})) }, [allGoals])
  const briefLine = brief
    ? `${brief.label}${briefParsed?.tip ? `，${briefParsed.tip}` : briefParsed && briefParsed.tasks.length > 0 ? `，${briefParsed.tasks.length} 件要注意的事` : ''}`
    : reports.loading ? '載入中…' : '每晚 21:00 整理'

  const drawers = (
    <>
      {/* ── 幸福指數抽屜（5.3.0 改版，內容見 HhiDrawer.tsx；成長軌跡與六面向卡片收在「更多」） ── */}
      {drawer === 'hhi' && (
        <Drawer
          title="幸福指數：最近好不好・為什麼・什麼事讓你變好"
          onClose={closeDrawer}
        >
          {!pw && (
            <p className="hm-muted">
              幸福指數明細需要解鎖。<button type="button" className="od-link" onClick={onRequestUnlock}>解鎖 →</button>
            </p>
          )}
          {pw && (
            <HhiDrawer
              pw={pw}
              history={histData}
              today={todayIso}
              life={dailyLife.data}
              prevYm={prevYm}
              summaryData={hhiSummary?.data}
              onOpenDay={(d) => openDay(d, 'hhi')}
              onOpenMonth={openMonth}
              onGotoDim={(key) => { closeDrawer(); goto(dimHash(key)) }}
              growth={(
                <div data-testid="st-hhi-growth">
              <StateFrame
                status={heatSt}
                source="幸福指數歷史"
                onRequestUnlock={onRequestUnlock}
                onRetry={history.reload}
                pendingText={`資料累積中：有紀錄的日子還不到 2 天（目前 ${heat.withData} 天）`}
              >
                <YearHeat heat={heat} toneOf={hhiTone} onOpenDay={pw ? (d) => openDay(d, 'hhi') : undefined} />
              </StateFrame>
              <div className="hm-sub">里程碑</div>
              <ul className="hm-miles" aria-label="里程碑">
                {miles.badges.length === 0
                  ? <li className="hm-muted">{miles.next ? '還沒有達成的里程碑' : '資料累積到門檻才會出現（只列算得出來的）'}</li>
                  : miles.badges.map((m) => <li key={m.id} className="hm-mile" title={m.detail}><span aria-hidden>{m.icon}</span>{m.title}</li>)}
              </ul>
              {miles.next && (
                <p className="hm-note">
                  <span aria-hidden>{miles.next.icon}</span> {miles.next.text}（{Math.round(miles.next.ratio * 100)}%）
                </p>
              )}
                </div>
              )}
              gauges={(
                <>
              <div className="ip-dim-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '1rem' }}>
                {gauges.map(({ site, summary, virtual }) => {
                  const dim = dimensionBySubsystem(summary.subsystemId)
                  const onSelect = virtual
                    ? () => { if (!unlocked) onRequestUnlock(); else if (dim) { closeDrawer(); goto(dimHash(dim.key)) } }
                    : onSiteSelect
                  return (
                    <DimensionGauge
                      key={site.id}
                      site={site}
                      summary={summary}
                      hhiSummary={hhiSummary}
                      unlocked={unlocked}
                      onSelect={onSelect}
                    />
                  )
                })}
                <MindIndexCard
                  summary={dashboard.find((d) => d.subsystemId === 'mind-index')}
                  hhiSummary={hhiSummary}
                  unlocked={unlocked}
                  onSelect={onRequestUnlock}
                />
                <SocialIndexCard
                  summary={dashboard.find((d) => d.subsystemId === 'social-index')}
                  hhiSummary={hhiSummary}
                  unlocked={unlocked}
                  pw={pw}
                  onSelect={onRequestUnlock}
                />
              </div>
                  <button type="button" className="hair-btn sm accent" style={{ marginTop: 12 }} onClick={() => { closeDrawer(); goto('#present') }}>
                    看過得怎樣 →
                  </button>
                </>
              )}
            />
          )}
        </Drawer>
      )}

      {/* ── 明日報告抽屜 ── */}
      {drawer === 'brief' && pw && (
        <Drawer title="明日報告" onClose={closeDrawer}>
          <BriefSection
            st={briefSt}
            brief={brief}
            parsed={briefParsed}
            crowd={briefCrowd}
            onRequestUnlock={onRequestUnlock}
            onRetry={reports.reload}
          />
        </Drawer>
      )}

      {/* ── 那天回顧抽屜（DayPanel） ── */}
      {drawer === 'day' && pw && memArg.date && (
        <Drawer title={`那天：${memArg.date}`} onClose={closeDrawer}>
          <DayPanel
            pw={pw}
            date={memArg.date}
            today={todayIso}
            companion={companion.data}
            history={histData}
            onGo={(d) => setMemArg({ ...memArg, date: d })}
            onBack={memArg.back === 'hhi' ? () => setDrawer('hhi') : memArg.back ? () => openMonth(memArg.back!) : undefined}
            backLabel={memArg.back === 'hhi' ? '← 回幸福指數' : '← 回精華'}
          />
        </Drawer>
      )}

      {/* ── 月度精華抽屜（MonthDigestPanel） ── */}
      {drawer === 'month' && pw && memArg.ym && (
        <Drawer title={`${Number(memArg.ym.slice(5, 7))} 月精華`} onClose={closeDrawer}>
          <MonthDigestPanel
            pw={pw}
            ym={memArg.ym}
            today={todayIso}
            sources={digestSources}
            onOpenDay={(d) => openDay(d, memArg.ym)}
            onGo={openMonth}
          />
        </Drawer>
      )}
    </>
  )

  if (!on && !isHome) {
    return <div className="hsk-oops" data-testid="stage-locked"><h1>登入後才看得到</h1><p>這裡都是你自己的紀錄。</p><button type="button" className="hair-btn" onClick={onRequestUnlock}>登入</button></div>
  }
  if (onStage && (scenic || !isHome)) {
    const waiting = !settled || history.loading
    return (
      <HorizonBoundary home={isHome} onFail={failHorizon}>
        {waiting && (isHome || stage.page === 'life') ? (
          <div className="hsk" data-testid="horizon-loading"><p className="hsk-in hsk-src" style={{ paddingTop: '30vh' }}>正在把山搬過來…</p></div>
        ) : (
          <HorizonStage
            stage={stage}
            pw={pw!}
            todayIso={todayIso}
            terrain={terrain}
            notes={notes}
            eclipse={eclipse}
            signals={todaySignals}
            sentence={sentence}
            creed={creed}
            brief={briefLine}
            memory={memory}
            way={{
              goals: allGoals, goalsState: { loading: goalsRes.loading, error: goalsRes.error, loadedAt: goalsRes.loadedAt }, goalAi, judged: judgedGoalProposals,
              faces, principles: rules, insights, ideas, onChanged: goalsChanged, onRequestUnlock,
            }}
            thingOf={thingOf}
            scenic={scenic}
            settled={!waiting}
            covered={drawer !== null}
            quickLog={<QuickLog pw={pw} names={relationNames.core} others={relationNames.others} onLocked={onRequestUnlock} />}
            dimBody={(key) => (
              <DimensionPage
                dimKey={key}
                hhiData={hhiSummary?.data ?? undefined}
                hhiFetchedAt={hhiSummary?.fetchedAt ?? null}
                hhiError={hhiSummary?.status === 'error'}
                unlocked={unlocked}
                unlockedPassword={unlockedPassword}
                toneOf={hhiTone}
                onRequestUnlock={onRequestUnlock}
                panel={<DimensionPanel dimKey={key} dashboard={dashboard} pw={pw} />}
                detail={<DimensionDetail dimKey={key} dashboard={dashboard} pw={pw} />}
                links={dimensionLinks(key, sites, onSiteSelect)}
              />
            )}
            extras={(key) => (key === null || key === 'travel' || key === 'social' ? <PresentExtras pw={pw!} show={key === null ? 'all' : key === 'travel' ? 'fun' : 'people'} onRequestUnlock={onRequestUnlock} /> : null)}
            onOpenHhi={openHhi}
            onOpenBrief={openBrief}
            onOpenDay={openDay}
            onAsk={prefillHermesChat}
            onClassic={() => pickStyle('classic')}
            onFail={failHorizon}
          />
        )}
        {drawers}
      </HorizonBoundary>
    )
  }

  return (
    <div className="horizon-stage" ref={stageRef} data-testid="meridian-home">
      {horizonBroken && <p className="m-muted" role="status" data-testid="horizon-broken" style={{ margin: '0 0 12px', fontSize: '0.82rem' }}>這台裝置現在跑不動立體首頁，先用原本的畫面。</p>}
      <CrossBeams stageRef={stageRef} activeGoal={activeGoal} measureKey={measureKey} />

      <section className="continuum-plane" aria-label="過去、此刻與未來連續時間軸">
        {/* ── 左：過去（人生觀＋判準） ── */}
        <div className="zone-past" data-testid="zone-past">
          <div className="zone-head">
            <span className="m-kicker m-kicker-past">我怎麼走過來的</span>
            <button type="button" className="zone-enter" onClick={() => goto('#past')}>記得什麼 ▸</button>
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
            <button type="button" className="zone-enter" data-testid="zone-now-hhi-btn" aria-haspopup="dialog" onClick={openHhi}>
              六面向遙測 ▸
            </button>
          </div>

          <StateFrame status={hhiSt} source="幸福指數" onRequestUnlock={onRequestUnlock}>
            <div className="meridian-readout">
              <div className="meridian-date">{dateLabel}</div>
              <button
                type="button"
                className="hhi-monument hhi-monument-btn"
                data-testid="home-hhi-open"
                aria-haspopup="dialog"
                aria-label={`今日幸福指數 ${breakdown ? Math.round(breakdown.displayed) : '無資料'}，點開看幸福指數明細`}
                onClick={openHhi}
              >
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
                  <span className="m-dim" style={{ fontSize: '0.64rem' }}>點數字看明細 ▸</span>
                </div>
              </button>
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
            <span className="m-kicker m-kicker-future">我要去哪</span>
            <button type="button" className="zone-enter" onClick={() => goto('#future')}>往哪裡走 ▸</button>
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
                const days = activeDaysSince(g.createdAt, todayIso)
                const isLocked = beamFocus.locked === g.code
                const lit = hasBeam && activeGoal?.code === g.code
                const dim = hasBeam && !lit
                return (
                  <article
                    key={g.code}
                    className={`vector-item${isLocked ? ' is-active-vector' : ''}${lit ? ' is-lit-future' : ''}${dim ? ' is-dimmed' : ''}`}
                    data-anchor-goal={g.code}
                    data-testid={`home-goal-${g.code}`}
                    onPointerEnter={(e) => {
                      if (e.pointerType !== 'mouse') return
                      setBeamFocus((s) => enterBeamHover(s, g.code, supportsFineHover()))
                    }}
                    onPointerLeave={(e) => {
                      if (e.pointerType !== 'mouse') return
                      setBeamFocus((s) => leaveBeamHover(s, g.code))
                    }}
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
                        onClick={() => setBeamFocus((s) => toggleBeamLock(s, g.code))}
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

      {/* ── 下層：明日報告入口 ＋ 今天該看的（嚴格上限 3 則） ── */}
      <section className="signals-band" aria-label="今天該看的三則訊號" data-testid="today-signals">
        <div className="brief-entry-bar" data-testid="home-brief-bar">
          <div className="brief-entry-info">
            <span className="m-kicker m-kicker-now">🌙 TOMORROW BRIEF // 明日報告</span>
            <span className="brief-entry-summary">
              {!on
                ? '解鎖後查看明日優先任務與未來 21 天擠壓條'
                : brief
                  ? `${brief.label}${briefParsed?.tip ? ` · ${briefParsed.tip}` : briefParsed && briefParsed.tasks.length > 0 ? ` · ${briefParsed.tasks.length} 件要注意的事` : ''}`
                  : reports.loading
                    ? '載入明日報告中…'
                    : '每晚 21:00 整理，點開查看最新狀態'}
            </span>
          </div>
          <button
            type="button"
            className="hair-btn sm accent"
            data-testid="home-brief-open"
            aria-haspopup="dialog"
            onClick={openBrief}
          >
            {brief ? '開啟明日報告 →' : '查看明日報告 →'}
          </button>
        </div>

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

      {on && (
        <button type="button" className="hair-btn sm" data-testid="home-to-horizon" style={{ marginTop: 16 }} onClick={() => pickStyle('horizon')}>換成立體首頁</button>
      )}
      {drawers}
    </div>
  )
}
