// Shared /api/hermes-graph types + fetcher — used by the compact summary
// panel embedded in the HERMES 戰情室 section and by the dossier/search views.
// Pulled out of App.tsx into its own module so those consumers can import it
// without creating a circular import back into App.tsx.
import { withoutSelf } from './selfModel'

const API_BASE = import.meta.env.BASE_URL ?? '/'

// firstSeenAt：人物頁首次進入 vault 的時間（ISO）；舊版 API／pusher 沒帶時為 null 或缺漏，「最近新增」退回用關聯事件的最早日期
export interface HermesGraphPersonNode { name: string; eventCount: number; firstSeenAt?: string | null }
// date 為空字串＝日期不明；dateSource 標明日期來源（frontmatter＝檔頭寫的／diary＝補成寫進日記那天／extracted＝補成被萃取那天／none）；
// time 是 HH:mm（台北，與 date 同一天才有）、timeSource 是它的來源。舊版 API 沒帶這幾個欄位時都當缺漏處理。
export type EventDateSource = 'frontmatter' | 'diary' | 'extracted' | 'none'
export interface HermesGraphEventNode {
  id: string; date: string; title: string; status: string | null; tags: string[]; case: string | null
  dateSource?: EventDateSource; time?: string | null; timeSource?: 'diary' | 'extracted' | null
  /** 事件領域（公務／生活／系統）；舊版 graph 沒有這個欄位，案件領域由事件多數決 */
  domain?: 'work' | 'life' | 'system' | null
}
// taskState：kb-pipeline 依 Vikunja 專案封存狀態寫在案件頁的標記，入口網只顯示；舊版伺服端／沒有標記的案件沒有這個欄位
export type CaseTaskState = '進行中' | '已結案'
export interface HermesGraphCaseNode { name: string; eventCount: number; status: string | null; taskState?: CaseTaskState | null }
export interface HermesGraphObjectNode { name: string; objectType: string | null; eventCount: number }
export interface HermesGraphEdge { person: string; eventId: string; role: string }
export interface HermesGraphCaseEdge { eventId: string; case: string }
export interface HermesGraphObjectEdge { eventId: string; object: string }
// 2026-10 — 概念／方法（知識抽象層）。節點與邊都是後端從 events 反推的；
// promoted = 出現在 ≥2 個事件（跟管線的晉升門檻一致），只出現 1 次的是候選。
// 全部是可選欄位：舊版 API 不會回這些，前端一律當空陣列。
export interface HermesGraphAbstractionNode { name: string; eventCount: number; promoted: boolean }
export interface HermesGraphConceptEdge { eventId: string; concept: string; relation: string | null }
export interface HermesGraphMethodEdge { eventId: string; method: string; relation: string | null }
export interface HermesGraphPersonRelation { from: string; to: string; description: string }
// 2026-09-19 — L5 轉型「圖譜編織層」：People/Objects/Cases 樞紐檔的
// 「## 圖譜敘事」（weave，增補式編織）+「## 🧠 ...」（alert，時效警報）
// 合併成同一個陣列，用 type 分辨，見 hermesGraphSnapshot.ts 的欄位說明。
export interface HermesGraphHubNarrative {
  hub: string
  kind: 'person' | 'case' | 'object'
  date: string
  type: 'weave' | 'alert'
  text: string
}
// 2026-09-21 — L5 TASK D「樞紐觀察評價」：跟 hubNarratives 平行但語意相
// 反——敘事是累積時間軸，這是每輪整段覆寫的單一快照（第一人稱、≤300 字），
// 每個樞紐正常只有 0 或 1 筆，見 hermesGraphSnapshot.ts 的欄位說明。
export interface HermesGraphHubAssessment {
  hub: string
  kind: 'person' | 'case' | 'object'
  date: string
  text: string
}

export interface HermesGraphMetrics {
  peopleCount: number
  eventsCount: number
  casesCount: number
  objectsCount: number
  avgParticipantsPerEvent: number
  orphanEventRatioPct: number
  trueOrphanEventRatioPct: number
  newEventsThisWeek: number
  newPeopleThisWeek: number
  mostActivePerson: { name: string; eventCount: number } | null
  activeCasesCount: number
  personRelationsCount: number
  /** 已晉升（≥2 事件）的概念／方法數；候選（僅 1 事件）另計。舊版 API 沒有這些欄位。 */
  conceptsCount?: number
  methodsCount?: number
  candidateConceptsCount?: number
  candidateMethodsCount?: number
}

export interface HermesGraphData {
  available: boolean
  computedAt: string | null
  metrics?: HermesGraphMetrics
  graph?: {
    people: HermesGraphPersonNode[]
    events: HermesGraphEventNode[]
    cases: HermesGraphCaseNode[]
    objects: HermesGraphObjectNode[]
    edges: HermesGraphEdge[]
    caseEdges: HermesGraphCaseEdge[]
    objectEdges: HermesGraphObjectEdge[]
    concepts?: HermesGraphAbstractionNode[]
    methods?: HermesGraphAbstractionNode[]
    conceptEdges?: HermesGraphConceptEdge[]
    methodEdges?: HermesGraphMethodEdge[]
    personRelations: HermesGraphPersonRelation[]
    hubNarratives: HermesGraphHubNarrative[]
    hubAssessments: HermesGraphHubAssessment[]
    /** 本人參與的事件（withoutSelf 補的；本人的邊已拿掉） */
    selfEventIds?: string[]
  }
}

export async function apiFetchHermesGraph(adminPassword: string): Promise<HermesGraphData> {
  const r = await fetch(`${API_BASE}api/hermes-graph`, {
    headers: { 'x-admin-password': adminPassword },
  })
  if (!r.ok) throw new Error('Failed to fetch hermes graph')
  return withoutSelf(await r.json() as HermesGraphData)
}
