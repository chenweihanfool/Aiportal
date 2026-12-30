// 桌面首頁儀表板自己用的 API 讀寫（型別只列這裡用到的欄位，不依賴 App.tsx，避免 App ↔ DesktopBoard 循環匯入）。
import type { PaidServicesData } from './paidServicesView'
import type { DiskAlertLevel, DiskForecastInfo, StorageItem } from './diskView'

const API_BASE = import.meta.env.BASE_URL ?? '/'

const authHeaders = (pw: string) => ({ 'x-admin-password': pw })

export interface UsageForecast {
  callsPerDay: number | null
  callsBasedOnDays: number
  usdPerDay: number | null
  source: 'observed' | 'estimated' | 'none'
  usdPerCall: number
  balanceUsd: number | null
  daysUntilEmpty: number | null
  emptyDate: string | null
  daysToRefill: number | null
  shortfallUsd: number | null
  level: 'ok' | 'warn' | 'crit'
}

export interface UsageData {
  available: boolean
  today: string
  days: Array<{ date: string; calls: number }>
  last7Days: Record<string, number>
  balance: { enteredAt: string; balanceUsd: number; capUsd: number; refillAt: string | null; monthUsedUsd: number | null; note: string | null } | null
  entries: Array<{ enteredAt: string; balanceUsd: number }>
  forecast: UsageForecast
  scope: string
}

export async function apiFetchUsage(pw: string): Promise<UsageData> {
  const r = await fetch(`${API_BASE}api/hermes-usage`, { headers: authHeaders(pw) })
  if (!r.ok) throw new Error('Failed to fetch usage')
  return r.json() as Promise<UsageData>
}

export async function apiFetchPaidServices(pw: string): Promise<PaidServicesData> {
  const r = await fetch(`${API_BASE}api/paid-services`, { headers: authHeaders(pw) })
  if (!r.ok) throw new Error('Failed to fetch paid services')
  return r.json() as Promise<PaidServicesData>
}

/** 知識庫自己記的 Gemini 付費用量（feed gemini-usage）；還沒用過是 null */
export interface GeminiUsage { month: string; usedUsd: number; capUsd: number; calls: number; model: string; last: { at: string; error: string } | null; receivedAt: string | null }
export async function apiFetchGeminiUsage(pw: string): Promise<GeminiUsage | null> {
  const r = await fetch(`${API_BASE}api/feed/gemini-usage`, { headers: authHeaders(pw) })
  if (!r.ok) throw new Error('Failed to fetch gemini usage')
  const d = await r.json() as { payload?: Omit<GeminiUsage, 'receivedAt'> | null; receivedAt?: string | null }
  return d.payload ? { ...d.payload, receivedAt: d.receivedAt ?? null } : null
}

export interface BalanceInput { balanceUsd: number; capUsd?: number; refillAt?: string; monthUsedUsd?: number }

/** 成功回 null；失敗回人話錯誤訊息（後端驗證訊息原樣帶出）。 */
export async function apiPostBalance(pw: string, body: BalanceInput): Promise<string | null> {
  try {
    const r = await fetch(`${API_BASE}api/admin/ollama-balance`, {
      method: 'POST',
      headers: { ...authHeaders(pw), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (r.ok) return null
    const j = (await r.json().catch(() => null)) as { message?: string } | null
    return j?.message ?? `儲存失敗（${r.status}）`
  } catch {
    return '連不上伺服器，稍後再試'
  }
}

export interface BoardStatus {
  available: boolean
  cpuPercent: number | null
  memPercent: number | null
  disks: Array<{ drive: string; percentUsed: number; freeGb: number; totalGb: number }>
  containers: Array<{ name: string; status: string; health: string | null }>
  diskForecast?: DiskForecastInfo
  diskAlert?: DiskAlertLevel
  storage?: StorageItem[]
  /** 入口網推送健康（kb-pipeline 的 kbcore/portal_push）；舊 pusher 沒送就是 null */
  pushers?: PusherHealth[] | null
  stale: boolean
  computedAt: string | null
}
export interface PusherHealth {
  feed: string
  path: string | null
  lastOk: string | null
  lastFail: string | null
  lastError: string | null
  ageMin: number | null
  expectedEveryMin: number | null
  /** 資料自己多久沒更新才算舊（分）；null＝有變動才送；undefined＝舊版推送端沒帶，用內建預設 */
  dataEveryMin?: number | null
  bytes: number | null
  okCount: number
  failCount: number
  level: 'ok' | 'warn' | 'crit'
  /** 內容最後一次真的不同（7.1.0 起，舊版推送端沒帶） */
  lastChange?: string | null
  /** 最後一次真的送出整份（7.1.0 起，舊版推送端沒帶） */
  lastSent?: string | null
  /** 主要清單的筆數（7.1.0 起，舊版推送端沒帶） */
  items?: number | null
  /** 為什麼要看一下（level 不是 ok 時；7.1.0 起） */
  reason?: string | null
  /** 顯示用中文名（後端 GET /api/hermes-status 依登記表補上） */
  label?: string
  /** 所屬頁面分組（後端 GET /api/hermes-status 依登記表補上） */
  page?: string
}

export async function apiFetchBoardStatus(pw: string): Promise<BoardStatus> {
  const r = await fetch(`${API_BASE}api/hermes-status`, { headers: authHeaders(pw) })
  if (!r.ok) throw new Error('Failed to fetch status')
  return r.json() as Promise<BoardStatus>
}

export interface BoardPipelineLayer { status: string | null; lastRunTs: number | null; schedule?: string[]; health: 'ok' | 'crit' | 'unknown'; errorSummary: string | null }
export interface BoardPipeline { available: boolean; layers: Record<'L1' | 'L2' | 'L3' | 'L4' | 'L5', BoardPipelineLayer> }

export async function apiFetchBoardPipeline(pw: string): Promise<BoardPipeline> {
  const r = await fetch(`${API_BASE}api/hermes-pipeline`, { headers: authHeaders(pw) })
  if (!r.ok) throw new Error('Failed to fetch pipeline')
  return r.json() as Promise<BoardPipeline>
}

export interface BoardDiskPoint { date: string; diskUsedGb: number | null }

/** 每日快照的「已用 GB」，硬碟曲線用；讀不到就回空陣列，不擋住卡片。 */
export async function apiFetchBoardDiskHistory(pw: string, days = 30): Promise<BoardDiskPoint[]> {
  const r = await fetch(`${API_BASE}api/hermes-status/history?days=${days}`, { headers: authHeaders(pw) })
  if (!r.ok) return []
  const d = (await r.json()) as { history?: Array<{ date: string; diskUsedGb?: number | null }> }
  return (d.history ?? []).map(h => ({ date: h.date, diskUsedGb: h.diskUsedGb ?? null }))
}

export interface HhiHistoryPoint {
  date: string
  displayedScore: number
  /** 各面向當天的分數（0-100；沒資料＝null）。key 同 /api/dashboard hhi 的面向 id（lifeFreedom／fitness／calm／mind／social／travel）。舊 API 沒有這欄。 */
  components?: Record<string, number | null>
  /** 這一天用哪個公式算的：v4＝當天快照、v4-recomputed＝用新公式往回重算、legacy＝舊公式（不同公式的分數不要直接比較）。舊 API 沒有這欄＝當 v4。 */
  formula?: HhiFormula
  /** 重算前保留的原分數（只有 v4-recomputed 才有） */
  legacyScore?: number | null
}

export type HhiFormula = 'v4' | 'v4-recomputed' | 'legacy'

/** 舊公式的點：legacy 與 v4 系列不混算，比較、平均、相減的地方都要先排除 */
export const isLegacyPoint = (h: { formula?: string }): boolean => h.formula === 'legacy'

export function parseHhiFormula(raw: unknown): HhiFormula | undefined {
  return raw === 'v4' || raw === 'v4-recomputed' || raw === 'legacy' ? raw : undefined
}

/** 防呆解析 components：不是一般物件就當沒有；值只收有限數字與 null，其他的丟掉；一個有效的都沒有也當沒有。 */
export function parseHhiComponents(raw: unknown): Record<string, number | null> | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
  const out: Record<string, number | null> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v === null) out[k] = null
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/** /api/happiness/history 回應 → 資料點（沿用原本的過濾：displayedScore 不是數字的丟掉；components 有才帶）。 */
export function parseHhiHistory(d: unknown): HhiHistoryPoint[] {
  const list = (d as { history?: unknown } | null)?.history
  if (!Array.isArray(list)) return []
  const out: HhiHistoryPoint[] = []
  for (const h of list as Array<Record<string, unknown> | null>) {
    if (!h || typeof h['displayedScore'] !== 'number') continue
    const point: HhiHistoryPoint = { date: h['date'] as string, displayedScore: h['displayedScore'] }
    const components = parseHhiComponents(h['components'])
    if (components) point.components = components
    const formula = parseHhiFormula(h['formula'])
    if (formula) point.formula = formula
    if (typeof h['legacyScore'] === 'number') point.legacyScore = h['legacyScore']
    out.push(point)
  }
  return out
}

/** 幸福指數近 N 天每日顯示值（儀表板卡片的小趨勢線用）；讀不到回空陣列。 */
export async function apiFetchHhiHistory(pw: string, days = 30): Promise<HhiHistoryPoint[]> {
  const r = await fetch(`${API_BASE}api/happiness/history?days=${days}`, { headers: authHeaders(pw) })
  if (!r.ok) return []
  return parseHhiHistory(await r.json())
}

// 💡 想法庫（kb-pipeline 的 ideas-pusher 推上來，入口網只顯示）
export type IdeaStatus = 'new' | 'evaluating' | 'doing' | 'done' | 'shelved' | 'dropped' | 'absorbed' // absorbed＝🔀 併入別的想法
export interface IdeaItem {
  id: string
  title: string
  category: string | null
  dimension: string | null
  source: string | null
  why: string | null
  value: number | null
  effort: number | null
  status: IdeaStatus
  bornAt: string
  lastMentioned: string
  mentions: number
  backfill: boolean
  days: string[]
  history: Array<{ status: string; at: string }>
  score: number | null
  scoreWhy: string[]
  weakBoost: boolean
  /** 被併入者：併到哪個想法（舊 API 沒有這欄） */
  mergedInto?: string | null
  /** 承接者：吸收了哪些想法（舊 API 沒有這欄） */
  absorbed?: string[]
}
export interface IdeasData {
  available: boolean
  generatedAt: string | null
  receivedAt: string | null
  weakest: string | null
  ideas: IdeaItem[]
  top: string[]
  weeks: Array<{ weekStart: string; born: number; done: number }>
  /** 想法分數（心智分數的 80%）：今天現算的組成 */
  mind: IdeasMind | null
  /** 心智分數（幸福指數的心智維度）：0.8×想法分數＋0.2×最新一份日報分數（今天或昨天）；舊 API 沒有這欄 */
  mindCombined?: MindCombined | null
  /** 近 30 天每晚 23:55 存下的想法分數與心智分數（合成版，2026-10-10 起才有），附當天日報分數 */
  mindShadow: Array<{ date: string; ideas: number | null; report?: number | null; combined?: number | null }>
}
export interface MindCombined {
  score: number | null
  ideas: number | null
  report: { date: string; total: number; parts: Array<{ key: string; label: string; value: number; note: string }> } | null
}
export interface IdeasMind {
  score: number
  birth: { score: number; born7: number; half: number; weekly: number[] }
  action: { score: number; done28: number; half: number }
  formula: string
}

export async function apiFetchIdeas(pw: string): Promise<IdeasData> {
  const r = await fetch(`${API_BASE}api/hermes-ideas`, { headers: authHeaders(pw) })
  if (!r.ok) throw new Error(`Failed to fetch ideas (${r.status})`)
  return r.json() as Promise<IdeasData>
}
