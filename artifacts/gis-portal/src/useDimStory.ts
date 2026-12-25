// 面向場景要的真資料：每一面只抓自己用得到的，讀不到的來源當作沒有，場景照樣開（6.3.0）。
import { useMemo, useRef } from 'react'
import { apiFetchIdeas } from './boardApi'
import { apiFetchCaseStatus } from './caseStatusApi'
import { aroundKey, aroundStory, guessOrigin, type Origin } from './dimscene/around'
import { reportsStory } from './dimscene/bottles'
import { topicStory } from './dimscene/chart'
import { crewStory } from './dimscene/crew'
import { deskStory } from './dimscene/fleet'
import { rulesStory, viewsStory } from './dimscene/guides'
import { handbookStory, reposStory } from './dimscene/isles'
import { maybeStory } from './dimscene/maybe'
import { routeStory } from './dimscene/route'
import { yearStory, type YearBag } from './dimscene/year'
import { thoughtStory } from './dimscene/thought'
import { apiFetchArchStats } from './archStats'
import { fetchHhiHistoryStrict } from './homeApi'
import { apiFetchHermesPipeline } from './portalApi'
import { buildIndex, type GraphIndex } from './graphInsights'
import { apiFetchHermesGraph } from './hermesGraphApi'
import { apiFetchLifeViews } from './lifeViewApi'
import { apiFetchPrinciples } from './principleApi'
import { apiFetchRepoActivity, apiFetchRepoTree } from './repoTreeApi'
import { apiFetchRepos } from './repoApi'
import { apiFetchReportCatalog, apiFetchTopicsData } from './statsApi'
import { apiFetchClaimVerdicts, apiFetchThought } from './thoughtApi'
import { claimStates } from './thoughtModel'
import { apiFetchCompanion, apiFetchPersonActions, visibleQuietPeople } from './companion'
import { DIMENSIONS } from './dimensions'
import { muscleAxes } from './dimFacts'
import { bodyStory } from './dimscene/body'
import { calmStory } from './dimscene/calm'
import { financeStory } from './dimscene/finance'
import { ideasStory } from './dimscene/ideas'
import { mindStory } from './dimscene/mind'
import { playStory } from './dimscene/play'
import { parseRelationDays, relationStory } from './dimscene/relation'
import type { Story } from './dimscene/types'
import { apiFetchFood } from './foodApi'
import { apiFetchCollisions } from './collideApi'
import { foldAccepts } from './collide'
import { foldLinkVerdicts } from './ideaMap'
import { apiFetchIdeaMap } from './ideaMapApi'
import { apiFetchVerdicts } from './insightWeaveApi'
import { apiFetchMarks, apiFetchWishes } from './hhiV4Api'
import { useAsync } from './homeHooks'
import type { Terrain } from './horizonModel'
import { apiFetchInsights } from './insightApi'
import { apiFetchDailyLife } from './milestones'
import { parsePlay } from './playView'
import { isRoom, ROOMS } from './rooms'
import type { DashboardSummary } from './portalApi'
import { parseRelation } from './relationView'
import { apiFetchGantt } from './taskGanttModel'
import { apiFetchTrips } from './tripsApi'

const soft = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null)
/** 「還沒有資料」跟「讀不到」要分得出來：前者是 { v: null }，後者是 null */
const box = <T,>(p: Promise<T>): Promise<{ v: T } | null> => p.then((v) => ({ v })).catch(() => null)
const indexOf = (g: Awaited<ReturnType<typeof apiFetchHermesGraph>> | null): GraphIndex | null => { try { return g?.available && g.graph ? buildIndex(g.graph) : null } catch { return null } }
/** 每個面向要抓的東西一次抓齊，場景只蓋一次 */
const LOAD: Record<string, (pw: string) => Promise<unknown[]>> = {
  social: (pw) => Promise.all([soft(apiFetchCompanion(pw)), soft(apiFetchPersonActions(pw)), soft(apiFetchMarks(pw))]),
  fitness: (pw) => Promise.all([soft(apiFetchDailyLife(pw))]),
  calm: (pw) => Promise.all([soft(apiFetchGantt(pw))]),
  mind: (pw) => Promise.all([soft(apiFetchInsights(pw)), soft(apiFetchIdeas(pw))]),
  travel: (pw) => Promise.all([soft(apiFetchTrips(pw)), soft(apiFetchFood(pw)), soft(apiFetchWishes(pw))]),
  ideas: (pw) => Promise.all([soft(apiFetchIdeas(pw)), soft(apiFetchIdeaMap(pw)), soft(apiFetchCollisions(pw)), soft(apiFetchVerdicts(pw))]),
  lifeFreedom: async () => [],
  views: (pw) => Promise.all([box(apiFetchLifeViews(pw))]),
  rules: (pw) => Promise.all([box(apiFetchPrinciples(pw))]),
  thought: (pw) => Promise.all([box(apiFetchThought(pw)), soft(apiFetchClaimVerdicts(pw))]),
  maybe: (pw) => Promise.all([soft(apiFetchCollisions(pw)), soft(apiFetchVerdicts(pw)), soft(apiFetchIdeas(pw))]),
  hearts: (pw) => Promise.all([soft(apiFetchInsights(pw))]),
  handbook: (pw) => Promise.all([soft(apiFetchTopicsData(pw)), soft(apiFetchHermesGraph(pw))]),
  topic: (pw) => Promise.all([soft(apiFetchTopicsData(pw))]),
  desk: (pw) => Promise.all([soft(apiFetchHermesGraph(pw)), soft(apiFetchTopicsData(pw)), soft(apiFetchCaseStatus(pw))]),
  crew: (pw) => Promise.all([soft(apiFetchHermesGraph(pw)), soft(apiFetchTopicsData(pw))]),
  reports: (pw) => Promise.all([soft(apiFetchReportCatalog(pw))]),
  repos: (pw) => Promise.all([soft(apiFetchRepos(pw)), soft(apiFetchRepoTree(pw)), soft(apiFetchRepoActivity(pw))]),
  year: (pw) => Promise.all([soft(fetchHhiHistoryStrict(pw, 365)), soft(apiFetchTrips(pw)), soft(apiFetchFood(pw))]),
  // 架構本身寫在程式裡，讀不到的只是即時狀態
  route: (pw) => Promise.all([box(Promise.resolve(true)), soft(apiFetchHermesPipeline(pw)), soft(apiFetchArchStats(pw))]),
  around: (pw) => Promise.all([box(Promise.resolve(true)), soft(apiFetchFood(pw))]),
  day: async () => [],
  tlWeek: async () => [],
  tlMonth: async () => [],
  tlQuarter: async () => [],
  tlYear: async () => [],
}
const TIMELINE_KEYS = new Set(['day', 'tlWeek', 'tlMonth', 'tlQuarter', 'tlYear'])
type Of<F extends (...a: never[]) => Promise<unknown>> = Awaited<ReturnType<F>> | null

export function useDimStory(key: string, pw: string, todayIso: string, terrain: Terrain, dashboard: readonly DashboardSummary[], want: string | null = null, origin: Origin | 'guess' | null = null, look = ''): Story | null {
  const res = useAsync(TIMELINE_KEYS.has(key) ? null : pw, LOAD[key]!), k = DIMENSIONS.findIndex((d) => d.key === key)
  // 儀表板定時重抓會換物件：內容沒變就不重蓋場景
  const dataKey = JSON.stringify(dashboard.find((d) => d.subsystemId === DIMENSIONS[k]?.subsystemId)?.data ?? null), rowKey = JSON.stringify(terrain.V[k] ?? [])
  // 找東西時只有「放上海面的是哪幾個」變了才重蓋
  const at = useMemo(() => { if (key !== 'around' || !res.data) return { p: null, o: null }; const p = (res.data[1] as Of<typeof apiFetchFood>)?.places ?? null; return { p, o: origin === 'guess' ? guessOrigin(p ?? []) : origin } }, [key, res.data, origin])
  const spots = useMemo(() => (key === 'around' ? aroundKey(at.p, at.o, look) : ''), [key, at, look]), lookRef = useRef(look); lookRef.current = look
  return useMemo(() => {
    const got = res.data
    if (!got) return null
    const story = make(got)
    if (key === 'fitness' && got[0] === null && story) return { ...story, things: [], empty: '訓練紀錄暫時讀不到，晚點再來看。' }
    if (isRoom(key) && key !== 'year' && got[0] === null && story) return { things: [], scene: story.scene, chips: [], put: () => null, inChip: () => -1, say: story.say, card: story.card, note: () => '', hint: '', turnHint: '', turn: 'cells', empty: `${ROOMS[key].label}暫時讀不到，晚點再來看。` }
    // 來源全讀不到時照實說，別說成「沒有」
    return story && story.things.length === 0 && got.length > 0 && got.every((x) => x === null) ? { ...story, empty: '資料暫時讀不到，晚點再來看。' } : story
    function make(got: unknown[]): Story | null {
    const data = (JSON.parse(dataKey) as Record<string, unknown> | null) ?? undefined
    switch (key) {
      case 'social': {
        const c = got[0] as Of<typeof apiFetchCompanion>, actions = got[1] as Of<typeof apiFetchPersonActions>, marks = got[2] as Of<typeof apiFetchMarks>
        const gone = new Set((marks ?? []).filter((m) => m.removed).map((m) => m.name))
        // 讀不到「不再提醒」的設定就不列久未聯絡的人，免得把已故或不想看到的人點出來
        const quiet = c && actions && marks ? visibleQuietPeople(c.quietPeople, actions, todayIso).filter((q) => !gone.has(q.name)) : []
        // 核心圈以外的人：設過不提醒、暫緩、移出的都不放；設定讀不到就分不出來，整批不放
        const hide = actions && marks ? new Set([...actions.filter((a) => a.action === 'never' || (a.action === 'snooze' && a.until !== null && a.until >= todayIso)).map((a) => a.name), ...gone]) : null
        return relationStory(todayIso, parseRelation(data), parseRelationDays(c), quiet, hide)
      }
      case 'fitness': return bodyStory(todayIso, got[0] as Of<typeof apiFetchDailyLife>, muscleAxes(data))
      case 'calm': return calmStory(todayIso, got[0] as Of<typeof apiFetchGantt>)
      case 'mind': return mindStory(todayIso, got[0] as Of<typeof apiFetchInsights>, (got[1] as Of<typeof apiFetchIdeas>)?.ideas ?? [])
      case 'travel': return playStory(todayIso, parsePlay(data), (got[0] as Of<typeof apiFetchTrips>)?.trips ?? [], (got[1] as Of<typeof apiFetchFood>)?.places ?? [], (got[2] as Of<typeof apiFetchWishes>) ?? [])
      case 'ideas': { const v = (got[3] as Of<typeof apiFetchVerdicts>) ?? []; return ideasStory(todayIso, (got[0] as Of<typeof apiFetchIdeas>)?.ideas ?? [], got[1] as Of<typeof apiFetchIdeaMap>, (got[2] as Of<typeof apiFetchCollisions>) ?? [], foldLinkVerdicts(v), foldAccepts(v), want) }
      case 'lifeFreedom': return financeStory(todayIso, data, JSON.parse(rowKey) as Array<number | null>)
      case 'views': return viewsStory(todayIso, (got[0] as Of<() => ReturnType<typeof box<Awaited<ReturnType<typeof apiFetchLifeViews>>>>>)?.v ?? null)
      case 'rules': return rulesStory(todayIso, (got[0] as Of<() => ReturnType<typeof box<Awaited<ReturnType<typeof apiFetchPrinciples>>>>>)?.v ?? null)
      case 'thought': return thoughtStory(todayIso, (got[0] as Of<() => ReturnType<typeof box<Awaited<ReturnType<typeof apiFetchThought>>>>>)?.v ?? null, claimStates((got[1] as Of<typeof apiFetchClaimVerdicts>) ?? []))
      case 'maybe': return maybeStory(todayIso, (got[0] as Of<typeof apiFetchCollisions>) ?? [], foldAccepts((got[1] as Of<typeof apiFetchVerdicts>) ?? []), (got[2] as Of<typeof apiFetchIdeas>)?.ideas ?? [], want)
      case 'hearts': return mindStory(todayIso, got[0] as Of<typeof apiFetchInsights>, [], want)
      case 'handbook': return handbookStory(todayIso, (got[0] as Of<typeof apiFetchTopicsData>)?.value ?? null, indexOf(got[1] as Of<typeof apiFetchHermesGraph>))
      case 'topic': return topicStory(todayIso, (got[0] as Of<typeof apiFetchTopicsData>)?.value?.topics.find((t) => t.id === want) ?? null)
      case 'desk': return deskStory(todayIso, indexOf(got[0] as Of<typeof apiFetchHermesGraph>), (got[1] as Of<typeof apiFetchTopicsData>)?.value?.topics ?? [], new Map(((got[2] as Of<typeof apiFetchCaseStatus>) ?? []).map((r) => [r.caseName, r.status])))
      case 'reports': return reportsStory(todayIso, (got[0] as Of<typeof apiFetchReportCatalog>)?.value ?? null, import.meta.env.BASE_URL ?? '/')
      case 'repos': {
        const r = got[0] as Of<typeof apiFetchRepos>, t = got[1] as Of<typeof apiFetchRepoTree>, a = got[2] as Of<typeof apiFetchRepoActivity>
        return reposStory(todayIso, r ? { repos: r.repos, feed: t?.tree ?? null, overrides: t?.overrides ?? [], ai: t?.ai ?? [], weeks: a?.status === 'ok' ? a.weeks : null } : null)
      }
      case 'year': return yearStory(todayIso, { history: got[0] as YearBag['history'], trips: (got[1] as Of<typeof apiFetchTrips>)?.trips ?? null, places: (got[2] as Of<typeof apiFetchFood>)?.places ?? null }, want ? Number(want) : null)
      case 'route': return routeStory(got[1] as Of<typeof apiFetchHermesPipeline>, got[2] as Of<typeof apiFetchArchStats>, new Date())
      // 還在問位置就先等；拿不到才站到記最多店的那一區
      case 'around': return origin === null ? null : aroundStory(at.p, at.o, lookRef.current, new Date(`${todayIso}T12:00:00+08:00`))
      case 'crew': return crewStory(todayIso, indexOf(got[0] as Of<typeof apiFetchHermesGraph>), (got[1] as Of<typeof apiFetchTopicsData>)?.value?.topics ?? null, want)
      default: return null
    }
    }
  }, [res.data, key, todayIso, dataKey, rowKey, want, origin, at, spots])
}
