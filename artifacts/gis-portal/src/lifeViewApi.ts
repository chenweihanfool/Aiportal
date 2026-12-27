// 「我的人生觀」的 fetcher（4.6.0）：feed insight-views v1、✓／✕。純邏輯在 lifeViewModel.ts。
import { parseLifeViews, type LifeViewsPayload } from './lifeViewModel'

const API_BASE = import.meta.env.BASE_URL ?? '/'

/** 404、available:false、格式壞掉都回 null（畫面照舊顯示「我的心得」）；其他失敗丟例外 */
export async function apiFetchLifeViews(pw: string, signal?: AbortSignal): Promise<LifeViewsPayload | null> {
  const r = await fetch(`${API_BASE}api/feed/insight-views`, { headers: { 'x-admin-password': pw }, signal })
  if (r.status === 404) return null
  if (!r.ok) throw new Error('Failed to load insight-views')
  const j: unknown = await r.json()
  if (typeof j !== 'object' || j === null) return null
  const o = j as { available?: unknown; payload?: unknown }
  return o.available === false || o.payload == null ? null : parseLifeViews(o.payload)
}

// 標註用的共用快取：想法庫頁、首頁碰撞卡各自要面向名稱，同一個密碼只抓一次（10 分鐘內）；失敗不快取
const SHARED_TTL_MS = 10 * 60 * 1000
const shared = new Map<string, { at: number; p: Promise<LifeViewsPayload | null> }>()
export function fetchLifeViewsShared(pw: string): Promise<LifeViewsPayload | null> {
  const hit = shared.get(pw)
  if (hit && Date.now() - hit.at < SHARED_TTL_MS) return hit.p
  const p = apiFetchLifeViews(pw).catch((e: unknown) => { shared.delete(pw); throw e })
  shared.set(pw, { at: Date.now(), p })
  return p
}

export interface ViewVerdictRow { id: number; faceId: string; proposalId: string; verdict: 'yes' | 'no' }
/** 人生觀提案判過的紀錄（依 id 遞增分頁拉完）；404 當沒有，其他失敗丟例外 */
export async function apiFetchViewVerdicts(pw: string, signal?: AbortSignal): Promise<ViewVerdictRow[]> {
  const all: ViewVerdictRow[] = []
  let after = 0
  for (let guard = 0; guard < 40; guard++) {
    const r = await fetch(`${API_BASE}api/insights/views/verdicts?after=${after}`, { headers: { 'x-admin-password': pw }, signal })
    if (r.status === 404) return all
    if (!r.ok) throw new Error('Failed to load view verdicts')
    const j = (await r.json()) as { verdicts?: unknown } | null
    const raw = Array.isArray(j?.verdicts) ? (j.verdicts as unknown[]) : []
    const rows = raw.filter((x): x is ViewVerdictRow => {
      const o = x as Partial<ViewVerdictRow> | null
      return !!o && typeof o.id === 'number' && typeof o.proposalId === 'string' && typeof o.faceId === 'string' && (o.verdict === 'yes' || o.verdict === 'no')
    })
    all.push(...rows)
    const last = Math.max(after, ...rows.map((x) => x.id))
    if (raw.length < 500 || last === after) break
    after = last
  }
  return all
}

/** 成功是 201；其他狀態丟例外 */
export async function apiPostViewVerdict(pw: string, faceId: string, proposalId: string, verdict: 'yes' | 'no'): Promise<void> {
  const r = await fetch(`${API_BASE}api/insights/views/verdicts`, {
    method: 'POST', headers: { 'x-admin-password': pw, 'content-type': 'application/json' }, body: JSON.stringify({ faceId, proposalId, verdict }),
  })
  if (r.status !== 201) throw new Error(`Failed to save view verdict (${r.status})`)
}
