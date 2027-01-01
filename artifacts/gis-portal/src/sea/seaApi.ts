// 一片海要的資料：海圖、想法、遊記、六維先開海；時間列表、甘特圖、行程平行背景補入，單期內容點進才抓。
import { apiFetchBoardStatus, apiFetchIdeas, apiFetchGeminiUsage, apiFetchPaidServices, apiFetchUsage, type BoardStatus } from '../boardApi'
import { apiFetchArchStats } from '../archStats'
import { fetchMessages } from '../chatApi'
import { apiFetchReports } from '../briefView'
import { apiFetchCollisions } from '../collideApi'
import { apiFetchCompanion, apiFetchPersonActions } from '../companion'
import type { PeriodChildInfo, PeriodLevel } from '../dimscene/period'
import { apiFetchFood } from '../foodApi'
import type { Wish } from '../hhiV4Api'
import { apiFetchInsights } from '../insightApi'
import { apiFetchVerdicts, apiFetchWeave, apiPostVerdict } from '../insightWeaveApi'
import { apiFetchLifeViews, apiFetchViewVerdicts, apiPostViewVerdict } from '../lifeViewApi'
import { apiFetchTasksDone, type TasksDone } from '../milestones'
import { apiFetchHappinessHistory, apiFetchHermesActivity, apiFetchHermesPipeline, apiFetchHermesStatusHistory, type DashboardSummary, type HappinessHistoryPoint, type HermesStatusData } from '../portalApi'
import { apiFetchRepos } from '../repoApi'
import { apiFetchRepoActivity, apiFetchRepoTree } from '../repoTreeApi'
import { VERSION_HISTORY } from '../versionHistoryModel'
import { apiFetchPrinciples } from '../principleApi'
import { apiFetchCalendarToday } from '../pushTriggersApi'
import { apiFetchGantt } from '../taskGanttModel'
import { apiFetchTemplateFile, saveBlob } from '../templateApi'
import { apiFetchIdeaMap } from '../ideaMapApi'
import { apiFetchClaimVerdicts, apiFetchThought, apiPostClaimVerdict } from '../thoughtApi'
import type { TimelineDetail, TimelineItem } from '../timelineApi'
import { fetchTimelineDetailCached, fetchTimelineListCached } from '../timelineCache'
import { apiFetchHermesDoc, apiFetchHermesRaw } from '../hermesDocApi'
import { apiFetchHermesGraph } from '../hermesGraphApi'
import { buildIndex } from '../graphInsights'
import { apiFetchCaseStatus, apiPostCaseStatus } from '../caseStatusApi'
import { apiFetchGoalAi, apiFetchGoals, apiFetchGoalVerdicts, apiFetchThingDims, apiPostGoalVerdict, GoalApiError } from '../goalsApi'
import { loadPending, postCorrection, savePending } from '../knowledgeCorrections'
import { apiFetchTopicsData, fetchSearchStats14 } from '../statsApi'
import { apiFetchTopicNudges } from '../topicNudges'
import { apiFetchTrips } from '../tripsApi'
import { dimsOf, ideasOf, parseSeaWorld, tripsOf, type SeaFile, type SeaHeartFace, type SeaLife, type SeaPeriodItem, type SeaPeriods, type SeaPlan, type SeaWorldData, type TimeLevel } from './seaData'
import { bodyOf, bondsOf, moneyOf, parseFeedWorks, parseManualWorks, taiwanOf, type RawFeedWork, type RawManualWork } from './seaLifeData'
import { heartOf, ideaExtrasOf, ideaRelsOf, maybesOf, movesOf, nudgesOf, reportOf, returnsOf, thoughtMovesOf } from './seaMindData'
import { parseIdeaTies, parseInsightTies, parseWaySteps, withWaySteps } from './seaTies'
import { parseReportCatalog } from '../statusAsideModel'
import { parseSpend } from './seaSpendData'
import { parseUses } from './seaUseData'
import { casesOf, knowOf, meetOf, pastGoalsOf, reportsOf, seaSay, wayOf, yearsOf, type SeaThings } from './seaThingData'
import { towerOf, type Correction, type SeaTower } from './seaTowerData'
import { buildDayStops, buildNotedStops, buildOwnStops, OWN_SAY, buildPeriodStops, buildSeaPlan, buildSeaPeriodsFromLists, cleanPeriodSummary, initialPeriodsFromSeaWorld, periodHeadline, taipeiToday } from './seaTimeData'

const API_BASE = import.meta.env.BASE_URL ?? '/'

export interface SeaBase { world: SeaWorldData; life: Omit<SeaLife, 'dims' | 'body' | 'money'>; history: Awaited<ReturnType<typeof apiFetchHappinessHistory>> }

async function fetchFeedWorks(pw: string, signal: AbortSignal): Promise<RawFeedWork[]> {
  const r = await fetch(`${API_BASE}api/feed/works`, { headers: { 'x-admin-password': pw }, signal })
  if (r.status === 404) return []
  if (!r.ok) throw new Error(`Failed to fetch feed works (${r.status})`)
  return parseFeedWorks(await r.json())
}

async function fetchManualWorks(pw: string, signal: AbortSignal): Promise<RawManualWork[]> {
  const r = await fetch(`${API_BASE}api/play/works`, { headers: { 'x-admin-password': pw }, signal })
  if (r.status === 404) return []
  if (!r.ok) throw new Error(`Failed to fetch play works (${r.status})`)
  return parseManualWorks(await r.json())
}

async function fetchPlayWishes(pw: string, signal: AbortSignal): Promise<Wish[]> {
  const r = await fetch(`${API_BASE}api/play/wishes`, { headers: { 'x-admin-password': pw }, signal })
  if (r.status === 404) return []
  if (!r.ok) throw new Error(`Failed to fetch play wishes (${r.status})`)
  const j = (await r.json()) as { wishes?: Wish[] } | null
  return Array.isArray(j?.wishes) ? j.wishes : []
}

async function fetchFoodOrEmpty(pw: string) {
  try {
    return await apiFetchFood(pw)
  } catch (e) {
    if (e instanceof Error && /\(404\)/.test(e.message)) return { available: false, places: [], receivedAt: null }
    throw e
  }
}

/** 舊後端沒有這支（404）＝沒有資料，不能讓整片海的背景更新一直失敗 */
const none404 = <T,>(p: Promise<T>): Promise<T | null> => p.catch((e: unknown) => { if (e instanceof Error && /\(404\)/.test(e.message)) return null; throw e })

/** 泛用 feed 的內容；還沒有這份資料（舊後端 404、知識庫還沒推過）回 null */
/** 開銷的門檻與上限，後端年初算好鎖住；舊版後端沒有就當沒有 */
async function fetchSpendRules(pw: string, signal: AbortSignal): Promise<unknown> {
  const r = await fetch(`${API_BASE}api/spend-rule`, { headers: { 'x-admin-password': pw }, signal })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`Failed to fetch spend-rule (${r.status})`)
  return r.json()
}

async function fetchFeed(name: string, pw: string, signal: AbortSignal): Promise<unknown> {
  const r = await fetch(`${API_BASE}api/feed/${name}`, { headers: { 'x-admin-password': pw }, signal })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`Failed to fetch ${name} (${r.status})`)
  const j = (await r.json()) as { available?: unknown; payload?: unknown } | null
  return !j || j.available === false ? null : j.payload
}

/** 還沒有海圖（舊後端、管線還沒推過）回 null。whole：有一塊抓不到就整個失敗，不要拿缺一塊的去換掉手上完整的 */
export async function loadSea(pw: string, signal: AbortSignal, whole = false): Promise<SeaBase | null> {
  const soft = <T,>(p: Promise<T>): Promise<T | null> => whole ? p : p.catch(() => null)
  const chart = async () => {
    const r = await fetch(`${API_BASE}api/feed/sea-world`, { headers: { 'x-admin-password': pw }, signal })
    if (r.status === 404) return null
    if (!r.ok) throw new Error('海圖讀取失敗')
    const j = (await r.json()) as { available?: unknown; payload?: unknown } | null
    return !j || j.available === false ? null : parseSeaWorld(j.payload)
  }
  const [
    sea,
    thought,
    tripsData,
    history,
    food,
    feedWorks,
    manualWorks,
    wishes,
    companion,
    personActions,
    insights,
    principles,
    lifeViews,
    weave,
    verdicts,
    collisions,
    boardIdeas,
    topicNudges,
    reports,
    ideaMap,
    claimVotes,
    viewVotes,
    waySteps,
    ideaTies,
    insightTies,
    spendRaw,
    spendRules,
  ] = await Promise.all([
    chart(),
    soft(apiFetchThought(pw, signal)),
    soft(apiFetchTrips(pw)),
    soft(apiFetchHappinessHistory(pw, 90)),
    soft(fetchFoodOrEmpty(pw)),
    soft(fetchFeedWorks(pw, signal)),
    soft(fetchManualWorks(pw, signal)),
    soft(fetchPlayWishes(pw, signal)),
    soft(apiFetchCompanion(pw)),
    soft(apiFetchPersonActions(pw)),
    soft(apiFetchInsights(pw)),
    soft(apiFetchPrinciples(pw, signal)),
    soft(apiFetchLifeViews(pw, signal)),
    soft(apiFetchWeave(pw, signal)),
    soft(apiFetchVerdicts(pw, signal)),
    soft(apiFetchCollisions(pw, signal)),
    soft(none404(apiFetchIdeas(pw))),
    soft(apiFetchTopicNudges(pw)),
    soft(apiFetchReports(pw)),
    soft(apiFetchIdeaMap(pw, signal)),
    soft(none404(apiFetchClaimVerdicts(pw))),
    soft(apiFetchViewVerdicts(pw, signal)),
    soft(fetchFeed('way-steps', pw, signal)),
    soft(fetchFeed('idea-ties', pw, signal)),
    soft(fetchFeed('insight-ties', pw, signal)),
    soft(fetchFeed('big-spend', pw, signal)),
    soft(fetchSpendRules(pw, signal)),
  ])
  if (!sea) return null
  const today = sea.life.now || taipeiToday()
  const hist = history ?? []
  const periods = initialPeriodsFromSeaWorld(sea.life, hist)
  const places = food?.places ?? []
  const trips = tripsOf(tripsData?.trips ?? [], places)
  const taiwan = taiwanOf({
    places,
    feedWorks: feedWorks ?? [],
    manualWorks: manualWorks ?? [],
    wishes: wishes ?? [],
    trips,
  })
  const bonds = bondsOf(sea.life.people, companion, personActions ?? [], today)
  const baseIdeas = ideasOf(thought)
  const ideas = ideaRelsOf(ideaExtrasOf(baseIdeas.ideas, boardIdeas), ideaMap, verdicts)
  const ties = parseIdeaTies(ideaTies); for (const i of ideas) { const t = ties.get(i.id); if (t) i.tie = t }
  const stars = withWaySteps(sea.life.stars, parseWaySteps(waySteps), new Set(sea.world.harbours.map((h) => h.id)))
  const ideaIds = new Set(ideas.map((i) => i.id))
  const starIds = new Set(sea.life.stars.map((s) => s.id))
  const heart = heartOf({ insights, principles, views: lifeViews, weave, verdicts, viewVotes })
  const before = parseInsightTies(insightTies); const known = new Set((heart?.insights ?? []).map((i) => i.id)); for (const i of heart?.insights ?? []) { const t = before.get(i.id)?.filter((x) => known.has(x.id)); if (t?.length) i.ties = t }
  const maybes = maybesOf(collisions, verdicts, today)
  const returns = returnsOf(thought, ideaIds)
  const moves = [...movesOf(thought), ...thoughtMovesOf(thought, claimVotes)]
  const nudges = nudgesOf(topicNudges, starIds, today)
  const report = reportOf(reports, today)
  const spend = parseSpend(spendRaw, spendRules)
  return {
    world: sea.world,
    life: {
      ...sea.life,
      stars,
      periods,
      src: baseIdeas.src,
      ideas,
      trips,
      ...(taiwan ? { taiwan } : {}),
      ...(bonds.length > 0 ? { bonds } : {}),
      ...(heart ? { heart } : {}),
      ...(maybes.length > 0 ? { maybes } : {}),
      ...(returns.length > 0 ? { returns } : {}),
      ...(moves.length > 0 ? { moves } : {}),
      ...(nudges.length > 0 ? { nudges } : {}),
      ...(report ? { report } : {}),
      ...(spend ? { spend } : {}),
    },
    history: hist,
  }
}

export const seaLife = (b: SeaBase, dashboard: readonly DashboardSummary[]): SeaLife => {
  const fit = dashboard.find((s) => s.subsystemId === 'fitnessforge')?.data
  const body = bodyOf(fit && typeof fit === 'object' && !Array.isArray(fit) ? (fit as Record<string, unknown>) : null, b.life.now || taipeiToday())
  const money = moneyOf(dashboard, b.history)
  return {
    ...b.life,
    dims: dimsOf(dashboard, b.history),
    ...(body ? { body } : {}),
    ...(money ? { money } : {}),
  }
}

/** 背景平行抓甘特圖、今天行程、完成任務，不擋首屏 */
export async function loadSeaAhead(
  pw: string,
  world: SeaWorldData,
): Promise<{ plan: SeaPlan | null; tasksDone: TasksDone | null }> {
  const today = taipeiToday()
  let ganttError = false
  let calendarError = false
  const [gantt, calendar, tasksDone] = await Promise.all([
    apiFetchGantt(pw).catch(() => { ganttError = true; return null }),
    apiFetchCalendarToday(pw).catch(() => { calendarError = true; return null }),
    apiFetchTasksDone(pw).catch(() => null),
  ])
  return {
    plan: buildSeaPlan({ gantt, calendar, tasksDone, today, voyages: world.voyages, ganttError, calendarError }),
    tasksDone,
  }
}

/** 背景補抓 365 天幸福指數歷史，點滿月／季／年光河（不擋首屏 90 天） */
export async function loadSeaHappiness365(pw: string): Promise<HappinessHistoryPoint[] | null> {
  return apiFetchHappinessHistory(pw, 365).catch(() => null)
}

/** 全部歷史：後端每天一筆，十年也才三千多筆 */
const HISTORY_DAYS = 4000
const localStore = (): Storage | null => { try { return window.localStorage } catch { return null } }

/** 第四批（東西與地方）：案件、做法的內容、往來、報告、年輪、目標。全部背景平行抓；哪一塊讀不到就少那一塊 */
export async function loadSeaThings(pw: string, life: Pick<SeaLife, 'people' | 'now'>, signal: AbortSignal): Promise<SeaThings> {
  const soft = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null)
  const catalog = async () => {
    const r = await fetch(`${API_BASE}api/reports/catalog?all=1`, { headers: { 'x-admin-password': pw }, signal })
    return r.ok ? parseReportCatalog(await r.json()) : null
  }
  const judged = async () => {
    const r = await fetch(`${API_BASE}api/feed/case-judgments`, { headers: { 'x-admin-password': pw }, signal })
    return r.ok ? parseUses(((await r.json()) as { payload?: unknown } | null)?.payload) : null
  }
  const [graph, topicsData, status, dims, reports, history, trips, food, goals, goalAi, verdicts, uses] = await Promise.all([
    soft(apiFetchHermesGraph(pw)), soft(apiFetchTopicsData(pw)), soft(apiFetchCaseStatus(pw)), soft(apiFetchThingDims(pw, signal)), soft(catalog()),
    soft(apiFetchHappinessHistory(pw, HISTORY_DAYS)), soft(apiFetchTrips(pw)), soft(fetchFoodOrEmpty(pw)),
    soft(apiFetchGoals(pw, signal)), soft(apiFetchGoalAi(pw, signal)), soft(apiFetchGoalVerdicts(pw, signal)), soft(judged()),
  ])
  const today = life.now || taipeiToday(), topics = topicsData?.value?.topics ?? [], pending = loadPending(localStore())
  const index = graph?.available && graph.graph ? buildIndex(graph.graph) : null
  const cases = index ? casesOf(index, topics, status ?? [], dims, today) : [], years = history ? yearsOf(history, trips?.trips ?? [], food?.places ?? []) : []
  const files = reports?.available ? reportsOf(reports.latest, API_BASE) : []
  // 判過的紀錄讀不到時，依據照樣畫，但「不是這樣」的會暫時回來，所以整塊不畫。
  // 讀不到＝沒有 way；讀到了但沒有進行中的目標＝空陣列（那時才請人寫下一個）
  const way = goals && verdicts ? wayOf(goals, goalAi, verdicts, today) : null
  return {
    ...(uses?.length ? { uses } : {}),
    ...(cases.length ? { cases } : {}),
    ...(topics.length ? { know: Object.fromEntries(topics.flatMap((t) => { const k = knowOf(t, pending); return k ? [[t.id, k]] : [] })) } : {}),
    ...(index ? { meet: meetOf(index, life.people.map((p) => p.id), today) } : {}),
    ...(files.length ? { reports: files } : {}), ...(years.length ? { years } : {}), ...(way ? { way } : {}), ...(goals ? { goalsPast: pastGoalsOf(goals) } : {}),
  }
}

/** 更正由舊到新、一頁最多 500 筆，一路往後拿 */
async function fetchCorrections(pw: string, signal: AbortSignal): Promise<Correction[]> {
  const all: Correction[] = []
  for (let page = 0, after = 0; page < 40; page++) {
    const r = await fetch(`${API_BASE}api/knowledge/corrections?after=${after}`, { headers: { 'x-admin-password': pw }, signal })
    if (!r.ok) break
    const L = ((await r.json()) as { corrections?: Correction[] } | null)?.corrections ?? []
    all.push(...L)
    const last = L.reduce((m, c) => Math.max(m, c.id), after)
    if (L.length < 500 || last === after) break
    after = last
  }
  return all
}

/** 燈塔：主機、班表、推送、用量、倉庫、紀錄、對話。哪一塊讀不到就少那一塊；連主機狀況都沒有的舊後端不畫燈塔 */
export async function loadSeaTower(pw: string, signal: AbortSignal): Promise<SeaTower> {
  const soft = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null)
  const [status, history, pipeline, arch, usage, paid, gemini, repos, tree, weeks, topics, corrections, search, activity, messages] = await Promise.all([
    soft(apiFetchBoardStatus(pw) as Promise<BoardStatus & Pick<HermesStatusData, 'scheduledTasks'>>), soft(apiFetchHermesStatusHistory(pw, 30)), soft(apiFetchHermesPipeline(pw)), soft(apiFetchArchStats(pw)),
    soft(apiFetchUsage(pw)), soft(apiFetchPaidServices(pw)), soft(apiFetchGeminiUsage(pw)), soft(apiFetchRepos(pw)), soft(apiFetchRepoTree(pw)), soft(apiFetchRepoActivity(pw)),
    soft(apiFetchTopicsData(pw)), soft(fetchCorrections(pw, signal)), soft(fetchSearchStats14(pw)), soft(apiFetchHermesActivity(pw, 60)), soft(fetchMessages(pw)),
  ])
  return towerOf({
    nowMs: Date.now(), status, history: history ?? [], pipeline, arch, usage, paid, gemini, repos: repos?.repos ?? [], tree, weeks: weeks?.weeks ?? null,
    topics: topics?.value?.topics ?? [], corrections: corrections ?? [], search: search?.value ?? null, activity: activity ?? [], versions: VERSION_HISTORY, messages: messages ?? [],
  })
}

/** 只有版本歷程的燈塔：版本就在程式裡，點版本號不必等主機、倉庫那些資料回來 */
export const versionTower = (): SeaTower => ({ partial: true, ...towerOf({
  nowMs: Date.now(), status: null, history: [], pipeline: null, arch: null, usage: null, paid: null, gemini: null, repos: [], tree: null, weeks: null,
  topics: [], corrections: [], search: null, activity: [], versions: VERSION_HISTORY, messages: [],
}) })

/** 一件事當時怎麼寫的：點到才抓。沒有這份回空字串，讀不到丟例外 */
export async function loadSeaSay(pw: string, eventId: string): Promise<string> {
  return seaSay((await apiFetchHermesDoc(pw, 'event', eventId))?.bodyMd ?? '')
}

/** 背景平行抓五層時間軸列表，不擋首屏 */
export async function loadSeaTimelineLists(
  pw: string,
  fallback?: SeaPeriods | null,
  history?: readonly HappinessHistoryPoint[] | null,
  onRecent?: (periods: SeaPeriods) => void,
): Promise<{ periods: SeaPeriods; lists: Partial<Record<TimeLevel, TimelineItem[]>> }> {
  const levels: readonly TimeLevel[] = ['day', 'week', 'month', 'quarter', 'year']
  // 各層最近的一頁到齊就先給畫面，更早的在背後接著拿
  const recent: Partial<Record<TimeLevel, TimelineItem[]>> = {}
  let more = false, told = false
  const near = (lv: TimeLevel, items: TimelineItem[]) => {
    recent[lv] ??= items
    if (told || !more || !levels.every((x) => recent[x])) return
    told = true
    onRecent?.(buildSeaPeriodsFromLists(recent, fallback, history, taipeiToday()))
  }
  const results = await Promise.all(levels.map((lv) => fetchTimelineListCached(pw, lv, { onFirst: (items) => { more = true; near(lv, items) } })
    .catch(() => [] as TimelineItem[])
    .then((items) => { near(lv, items); return items })))
  const lists: Partial<Record<TimeLevel, TimelineItem[]>> = {}
  levels.forEach((lv, i) => { lists[lv] = results[i]! })
  return { periods: buildSeaPeriodsFromLists(lists, fallback, history, taipeiToday()), lists }
}

export interface SeaPeriodBuildCtx {
  world: SeaWorldData
  people: SeaLife['people']
  periods: SeaPeriods | null
  tasksDone: TasksDone | null
}

/** 用已抓到的原始詳情與目前完整的五層列表重組單期支流各站（純函式，供首次載入與列表到齊後重組共用） */
export function assembleSeaPeriodDetail(
  level: TimeLevel,
  detail: TimelineDetail | null,
  baseItem: SeaPeriodItem,
  ctx: SeaPeriodBuildCtx,
): SeaPeriodItem {
  if (level === 'day' && detail && !detail.hasReport && (detail.events?.length || detail.diary?.parts.length)) {
    return { ...baseItem, ...(detail.diaryTitle ? { title: detail.diaryTitle, summary: OWN_SAY } : {}), missing: false, noted: true, loading: false, loadError: null, detailLoaded: true, stops: [...buildOwnStops(detail), ...buildNotedStops(detail, ctx.world.voyages)] }
  }
  if (!detail || !detail.hasReport) {
    return { ...baseItem, missing: true, title: '', summary: '', loading: false, loadError: null, detailLoaded: true, stops: [] }
  }
  const today = taipeiToday()
  const knownDays = new Set((ctx.periods?.day ?? []).map((d) => d.id))
  const knownPeriods = new Set<string>()
  for (const lv of ['day', 'week', 'month', 'quarter', 'year'] as const) {
    for (const p of ctx.periods?.[lv] ?? []) knownPeriods.add(`${lv}/${p.id}`)
  }

  let stops
  if (level === 'day') {
    stops = buildDayStops(detail, {
      today,
      tasksDone: ctx.tasksDone,
      voyages: ctx.world.voyages,
      knownDays,
    })
  } else {
    const childLv: TimeLevel = level === 'week' ? 'day' : level === 'month' ? 'week' : level === 'quarter' ? 'month' : 'quarter'
    const childPool = ctx.periods?.[childLv] ?? []
    const children: PeriodChildInfo[] = childPool
      .filter((c) => c.start <= detail.endDate && c.end >= detail.startDate)
      .sort((a, b) => a.start.localeCompare(b.start))
      .map((c) => ({
        level: childLv,
        periodKey: c.id,
        startDate: c.start,
        endDate: c.end,
        title: c.title,
        summary: c.summary ?? '',
        hasReport: !c.missing && !c.noted,
        score: c.score ?? null,
      }))
    stops = buildPeriodStops(level as PeriodLevel, detail, {
      today,
      children,
      tasksDone: ctx.tasksDone,
      voyages: ctx.world.voyages,
      people: ctx.people,
      knownDays,
      knownPeriods,
    })
  }

  const cleanTitle = periodHeadline(level, detail) || baseItem.title
  const cleanSummary = cleanPeriodSummary(detail.summary || '') || baseItem.summary
  return {
    ...baseItem,
    title: cleanTitle,
    summary: cleanSummary,
    // 一律保留幸福指數分數，絕不拿 reportScore 蓋掉
    score: baseItem.score ?? null,
    missing: false,
    loading: false,
    loadError: null,
    detailLoaded: true,
    stops,
  }
}

/** 點進單期才抓報告詳情；失敗回帶 loadError 的物件，供畫面顯示說明與「再試一次」 */
export async function loadSeaPeriodDetail(
  pw: string,
  level: TimeLevel,
  periodId: string,
  baseItem: SeaPeriodItem,
  ctx: SeaPeriodBuildCtx,
  force = false,
): Promise<{ item: SeaPeriodItem; rawDetail: TimelineDetail | null }> {
  const { detail, err } = await fetchTimelineDetailCached(pw, level, periodId, { force })
  if (err) {
    return { item: { ...baseItem, loading: false, loadError: '這份報告暫時讀不到。' }, rawDetail: null }
  }
  return {
    item: assembleSeaPeriodDetail(level, detail, baseItem, ctx),
    rawDetail: detail ?? null,
  }
}

/** 遊記照片與日記附件：站內的要帶登入資訊，外部網址照一般方式抓 */
export async function loadPhoto(pw: string, src: string): Promise<ImageBitmap> {
  const url = src.startsWith('附件/') ? `/api/hermes-attachment?path=${encodeURIComponent(src)}` : src
  const own = url.startsWith('/api/media/') || url.startsWith('/api/hermes-attachment?')
  const r = await fetch(own ? `${API_BASE}${url.slice(1)}` : url, { headers: own ? { 'x-admin-password': pw } : {} })
  if (!r.ok) throw new Error(String(r.status))
  return createImageBitmap(await r.blob())
}

/** 開檔：範本與原檔帶登入資訊取回後存檔 */
export async function openSeaFile(pw: string, f: SeaFile): Promise<string | null> {
  const name = /\.[a-z0-9]{2,5}$/i.test(f.name) || !f.ext ? f.name : `${f.name}.${f.ext.toLowerCase()}`
  if (f.tpl) {
    const r = await apiFetchTemplateFile(pw, f.tpl)
    if (!r.ok) return r.message
    saveBlob(r.blob, r.filename ?? name)
    return null
  }
  if (f.raw) {
    const r = await apiFetchHermesRaw(pw, f.raw)
    if (!r.ok) return r.message
    saveBlob(r.blob, name)
    return null
  }
  return '這份檔案入口網拿不到。'
}

/** 念頭操作：人生觀提案 ✓／✕、可能的想法收下／不要、編織確認／否決；成功回 null，失敗回白話原因 */
export type SeaActKind = 'proposal' | 'maybe' | 'weave' | 'claim' | 'fact' | 'goalfact' | 'goalask' | 'case'
/** 第四批的編號是「題目或目標|哪一句」 */
const twoIds = (id: string): [string, string] => { const i = id.indexOf('|'); return i < 0 ? ['', ''] : [id.slice(0, i), id.slice(i + 1)] }

export async function actSeaMind(
  pw: string,
  kind: SeaActKind,
  id: string,
  /** null＝收回剛才的判斷（只有可能的想法、橋與拉扯能收回） */
  yes: boolean | null,
  faces?: readonly SeaHeartFace[],
): Promise<string | null> {
  try {
    if (kind === 'proposal') {
      let faceId = ''
      let proposalId = ''
      const byProp = faces?.find((f) => f.proposal?.id === id)
      if (byProp?.proposal) {
        faceId = byProp.id
        proposalId = byProp.proposal.id
      } else {
        const byFace = faces?.find((f) => f.id === id && f.proposal?.id)
        if (byFace?.proposal) {
          faceId = byFace.id
          proposalId = byFace.proposal.id
        } else if (id.includes('/')) {
          const [fId, pId] = id.split('/')
          faceId = fId ?? ''
          proposalId = pId ?? ''
        }
      }
      if (!faceId || !proposalId) return '找不到這筆說法，重新整理後再試。'
      await apiPostViewVerdict(pw, faceId, proposalId, yes ? 'yes' : 'no')
      return null
    }
    if (kind === 'maybe') {
      await apiPostVerdict(pw, id, yes ? 'ok' : 'undo')
      return null
    }
    if (kind === 'fact') { // 知識頁的句子：不對，或收回
      const [topicId, claimId] = twoIds(id)
      if (!topicId || !claimId) return '找不到這一句，重新整理後再試。'
      const r = await postCorrection(pw, { topicId, claimId, kind: yes === null ? 'undo' : 'wrong' }), store = localStore()
      savePending(store, [...loadPending(store), { id: r.id, topicId, claimId, kind: r.kind, section: r.section, text: r.text, at: Date.now() }])
      return null
    }
    if (kind === 'goalfact' || kind === 'goalask') { // 依據只收「不對」；提案收下或略過
      const [goalCode, proposalId] = twoIds(id)
      if (!goalCode || !proposalId) return '找不到這一筆，重新整理後再試。'
      await apiPostGoalVerdict(pw, { goalCode, proposalId, verdict: kind === 'goalask' && yes ? 'yes' : 'no' })
      return null
    }
    if (kind === 'case') {
      await apiPostCaseStatus(pw, id, yes ? 'closed' : 'active')
      return null
    }
    if (kind === 'claim') {
      await apiPostClaimVerdict(pw, id, yes ? 'yes' : 'no')
      return null
    }
    await apiPostVerdict(pw, id, yes === null ? 'undo' : yes ? 'ok' : 'no')
    return null
  } catch (e) {
    if (e instanceof GoalApiError && e.status === 409) return '這一筆之前已經判過了。'
    if (e instanceof Error && /\(40[13]\)/.test(e.message)) return '需要登入管理密碼才能儲存。'
    return '儲存失敗，稍後再試。'
  }
}
