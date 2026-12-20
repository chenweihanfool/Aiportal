// 案件狀態覆寫（結案／還在跑）：GET 讀每案最後一筆、POST 新增一筆。後端 T3 上線前 GET 會 404，呼叫端要把失敗當成「功能未開」。
const API_BASE = import.meta.env.BASE_URL ?? '/'

export type CaseStatusValue = 'closed' | 'active'
export interface CaseStatusRow { id: number; caseName: string; status: CaseStatusValue; createdAt: string }

/** 每案最後一筆狀態；失敗（404、網路錯、格式不對）一律 throw */
export async function apiFetchCaseStatus(pw: string): Promise<CaseStatusRow[]> {
  const r = await fetch(`${API_BASE}api/case-status`, { headers: { 'x-admin-password': pw } })
  if (!r.ok) throw new Error('Failed to fetch case status')
  const raw = (await r.json()) as { latest?: unknown } | null
  if (!raw || !Array.isArray(raw.latest)) throw new Error('Bad case status payload')
  return raw.latest.filter((x): x is CaseStatusRow =>
    !!x && typeof (x as CaseStatusRow).caseName === 'string'
    && ((x as CaseStatusRow).status === 'closed' || (x as CaseStatusRow).status === 'active'))
}

export async function apiPostCaseStatus(pw: string, caseName: string, status: CaseStatusValue): Promise<CaseStatusRow> {
  const r = await fetch(`${API_BASE}api/case-status`, {
    method: 'POST',
    headers: { 'x-admin-password': pw, 'Content-Type': 'application/json' },
    body: JSON.stringify({ caseName, status }),
  })
  if (!r.ok) throw new Error('Failed to post case status')
  return r.json() as Promise<CaseStatusRow>
}
