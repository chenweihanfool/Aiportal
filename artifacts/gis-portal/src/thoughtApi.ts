// 「思想脈絡」的 fetcher（4.12.0）：feed thought-context v1、候選句 ✓／✕。純邏輯在 thoughtModel.ts。
import { parseThought, parseVerdicts, type ClaimVerdict, type ThoughtPayload, type VerdictRow } from './thoughtModel'

const API_BASE = import.meta.env.BASE_URL ?? '/'
const PAGE = 500

/** 404、available:false、格式壞掉都回 null（頁面顯示「還沒有資料」）；其他失敗丟例外 */
export async function apiFetchThought(pw: string, signal?: AbortSignal): Promise<ThoughtPayload | null> {
  const r = await fetch(`${API_BASE}api/feed/thought-context`, { headers: { 'x-admin-password': pw }, signal })
  if (r.status === 404) return null
  if (!r.ok) throw new Error('Failed to load thought-context')
  const j: unknown = await r.json()
  if (typeof j !== 'object' || j === null) return null
  const o = j as { available?: unknown; payload?: unknown }
  return o.available === false || o.payload == null ? null : parseThought(o.payload)
}

/** 全部判決（依 id 遞增分頁拉完）；失敗丟例外 */
export async function apiFetchClaimVerdicts(pw: string): Promise<VerdictRow[]> {
  const all: VerdictRow[] = []
  let after = 0
  for (let guard = 0; guard < 40; guard++) {
    const r = await fetch(`${API_BASE}api/thought/claims/verdicts?after=${after}`, { headers: { 'x-admin-password': pw } })
    if (!r.ok) throw new Error(`Failed to load claim verdicts (${r.status})`)
    const rows = parseVerdicts(await r.json())
    all.push(...rows)
    if (rows.length < PAGE) break
    after = Math.max(after, ...rows.map((x) => x.id))
  }
  return all
}

/** 成功是 201；其他狀態丟例外 */
export async function apiPostClaimVerdict(pw: string, claimId: string, verdict: ClaimVerdict): Promise<void> {
  const r = await fetch(`${API_BASE}api/thought/claims/verdicts`, {
    method: 'POST', headers: { 'x-admin-password': pw, 'content-type': 'application/json' }, body: JSON.stringify({ claimId, verdict }),
  })
  if (r.status !== 201) throw new Error(`Failed to save claim verdict (${r.status})`)
}
