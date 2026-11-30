// 「你的判準」的 fetcher（4.3.0）：feed insight-principles v1、「說歪了」。純邏輯在 principleModel.ts。
import { parsePrinciples, type PrinciplePayload } from './principleModel'

const API_BASE = import.meta.env.BASE_URL ?? '/'

/** 404、available:false、格式壞掉都回 null（畫面照舊顯示編織層）；其他失敗丟例外 */
export async function apiFetchPrinciples(pw: string, signal?: AbortSignal): Promise<PrinciplePayload | null> {
  const r = await fetch(`${API_BASE}api/feed/insight-principles`, { headers: { 'x-admin-password': pw }, signal })
  if (r.status === 404) return null
  if (!r.ok) throw new Error('Failed to load insight-principles')
  const j: unknown = await r.json()
  if (typeof j !== 'object' || j === null) return null
  const o = j as { available?: unknown; payload?: unknown }
  return o.available === false || o.payload == null ? null : parsePrinciples(o.payload)
}

/** 成功是 201；其他狀態丟例外 */
export async function apiPostPrincipleNote(pw: string, principleId: string, text: string): Promise<void> {
  const r = await fetch(`${API_BASE}api/insights/principles/notes`, {
    method: 'POST', headers: { 'x-admin-password': pw, 'content-type': 'application/json' }, body: JSON.stringify({ principleId, text }),
  })
  if (r.status !== 201) throw new Error(`Failed to save principle note (${r.status})`)
}
