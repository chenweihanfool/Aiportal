// 面向場景要的真資料：每一面只抓自己用得到的，讀不到的來源當作沒有，場景照樣開（6.3.0）。
import { useMemo } from 'react'
import { apiFetchIdeas } from './boardApi'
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
import type { DashboardSummary } from './portalApi'
import { parseRelation } from './relationView'
import { apiFetchGantt } from './taskGanttModel'
import { apiFetchTrips } from './tripsApi'

const soft = <T,>(p: Promise<T>): Promise<T | null> => p.catch(() => null)
/** 每個面向要抓的東西一次抓齊，場景只蓋一次 */
const LOAD: Record<string, (pw: string) => Promise<unknown[]>> = {
  social: (pw) => Promise.all([soft(apiFetchCompanion(pw)), soft(apiFetchPersonActions(pw)), soft(apiFetchMarks(pw))]),
  fitness: (pw) => Promise.all([soft(apiFetchDailyLife(pw))]),
  calm: (pw) => Promise.all([soft(apiFetchGantt(pw))]),
  mind: (pw) => Promise.all([soft(apiFetchInsights(pw)), soft(apiFetchIdeas(pw))]),
  travel: (pw) => Promise.all([soft(apiFetchTrips(pw)), soft(apiFetchFood(pw)), soft(apiFetchWishes(pw))]),
  ideas: (pw) => Promise.all([soft(apiFetchIdeas(pw)), soft(apiFetchIdeaMap(pw)), soft(apiFetchCollisions(pw)), soft(apiFetchVerdicts(pw))]),
  lifeFreedom: async () => [],
}
type Of<F extends (...a: never[]) => Promise<unknown>> = Awaited<ReturnType<F>> | null

export function useDimStory(key: string, pw: string, todayIso: string, terrain: Terrain, dashboard: readonly DashboardSummary[], want: string | null = null): Story | null {
  const res = useAsync(pw, LOAD[key]!), k = DIMENSIONS.findIndex((d) => d.key === key)
  // 儀表板定時重抓會換物件：內容沒變就不重蓋場景
  const dataKey = JSON.stringify(dashboard.find((d) => d.subsystemId === DIMENSIONS[k]?.subsystemId)?.data ?? null), rowKey = JSON.stringify(terrain.V[k] ?? [])
  return useMemo(() => {
    const got = res.data
    if (!got) return null
    const story = make(got)
    if (key === 'fitness' && got[0] === null && story) return { ...story, things: [], empty: '訓練紀錄暫時讀不到，晚點再來看。' }
    if (key === 'ideas' && got[0] === null && story) return { ...story, things: [], empty: '想法暫時讀不到，晚點再來看。' }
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
      default: return null
    }
    }
  }, [res.data, key, todayIso, dataKey, rowKey, want])
}
