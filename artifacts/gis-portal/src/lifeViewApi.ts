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

/** 成功是 201；其他狀態丟例外 */
export async function apiPostViewVerdict(pw: string, faceId: string, proposalId: string, verdict: 'yes' | 'no'): Promise<void> {
  const r = await fetch(`${API_BASE}api/insights/views/verdicts`, {
    method: 'POST', headers: { 'x-admin-password': pw, 'content-type': 'application/json' }, body: JSON.stringify({ faceId, proposalId, verdict }),
  })
  if (r.status !== 201) throw new Error(`Failed to save view verdict (${r.status})`)
}
