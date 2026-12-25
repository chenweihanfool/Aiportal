// 一片海要的資料：海圖、想法、遊記、六維先開海；時間列表、甘特圖、行程平行背景補入，單期內容點進才抓。
import { apiFetchCompanion, apiFetchPersonActions } from '../companion'
import type { PeriodChildInfo, PeriodLevel } from '../dimscene/period'
import { apiFetchFood } from '../foodApi'
import { apiFetchHermesRaw } from '../hermesDocApi'
import type { Wish } from '../hhiV4Api'
import { apiFetchTasksDone, type TasksDone } from '../milestones'
import { apiFetchHappinessHistory, type DashboardSummary, type HappinessHistoryPoint } from '../portalApi'
import { apiFetchCalendarToday } from '../pushTriggersApi'
import { apiFetchGantt } from '../taskGanttModel'
import { apiFetchTemplateFile, saveBlob } from '../templateApi'
import { apiFetchThought } from '../thoughtApi'
import type { TimelineDetail, TimelineItem } from '../timelineApi'
import { fetchTimelineDetailCached, fetchTimelineListCached } from '../timelineCache'
import { apiFetchTrips } from '../tripsApi'
import { dimsOf, ideasOf, parseSeaWorld, tripsOf, type SeaFile, type SeaLife, type SeaPeriodItem, type SeaPeriods, type SeaPlan, type SeaWorldData, type TimeLevel } from './seaData'
import { bodyOf, bondsOf, moneyOf, parseFeedWorks, parseManualWorks, taiwanOf, type RawFeedWork, type RawManualWork } from './seaLifeData'
import { buildDayStops, buildPeriodStops, buildSeaPlan, buildSeaPeriodsFromLists, cleanPeriodSummary, initialPeriodsFromSeaWorld, periodHeadline, taipeiToday } from './seaTimeData'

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
  const [sea, thought, tripsData, history, food, feedWorks, manualWorks, wishes, companion, personActions] = await Promise.all([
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
  ])
  if (!sea) return null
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
  const bonds = bondsOf(sea.life.people, companion, personActions ?? [], sea.life.now || taipeiToday())
  return {
    world: sea.world,
    life: {
      ...sea.life,
      periods,
      ...ideasOf(thought),
      trips,
      ...(taiwan ? { taiwan } : {}),
      ...(bonds.length > 0 ? { bonds } : {}),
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

/** 背景平行抓五層時間軸列表，不擋首屏 */
export async function loadSeaTimelineLists(
  pw: string,
  fallback?: SeaPeriods | null,
  history?: readonly HappinessHistoryPoint[] | null,
): Promise<{ periods: SeaPeriods; lists: Partial<Record<TimeLevel, TimelineItem[]>> }> {
  const levels: readonly TimeLevel[] = ['day', 'week', 'month', 'quarter', 'year']
  const results = await Promise.all(levels.map((lv) => fetchTimelineListCached(pw, lv).catch(() => [] as TimelineItem[])))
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
        hasReport: !c.missing,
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

/** 遊記照片：站內媒體要帶登入資訊，外部網址照一般方式抓 */
export async function loadPhoto(pw: string, url: string): Promise<ImageBitmap> {
  const own = url.startsWith('/api/media/')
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
