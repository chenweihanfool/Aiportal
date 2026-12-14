// 目標（5.0.0 MERIDIAN）API 與 goal-ai feed fetcher。契約見 spec A2／A4；純邏輯在 goalsModel.ts。
import {
  parseGoal, parseGoalAiFeed, parseGoalsResponse, parseGoalVerdicts,
  type Goal, type GoalAiFeed, type GoalDimKey, type GoalLinkKind, type GoalStatus, type GoalVerdict,
} from './goalsModel'

const API_BASE = import.meta.env.BASE_URL ?? '/'

export class GoalApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function jsonOrThrow(r: Response, fallbackMsg: string): Promise<unknown> {
  if (!r.ok) {
    let msg = fallbackMsg
    try {
      const body = (await r.json()) as { error?: unknown; message?: unknown }
      if (typeof body.error === 'string' && body.error) msg = body.error
      else if (typeof body.message === 'string' && body.message) msg = body.message
    } catch { /* ignore */ }
    throw new GoalApiError(msg, r.status)
  }
  if (r.status === 204) return null
  try { return await r.json() } catch { return null }
}

/** GET /api/goals → Goal[] */
export async function apiFetchGoals(pw: string, signal?: AbortSignal): Promise<Goal[]> {
  const r = await fetch(`${API_BASE}api/goals`, { headers: { 'x-admin-password': pw }, signal })
  const j = await jsonOrThrow(r, '無法載入目標清單')
  return parseGoalsResponse(j)
}

/** POST /api/goals → 新建目標（超過 3 個 active 會 409） */
export async function apiCreateGoal(
  pw: string,
  body: { title: string; detail?: string; dims?: GoalDimKey[] },
): Promise<Goal> {
  const r = await fetch(`${API_BASE}api/goals`, {
    method: 'POST',
    headers: { 'x-admin-password': pw, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const j = await jsonOrThrow(r, r.status === 409 ? '同時進行中的目標上限為 3 個' : '建立目標失敗')
  const g = parseGoal(j)
  if (!g) throw new GoalApiError('伺服器回傳格式異常', r.status)
  return g
}

/** PATCH /api/goals/:code → 更新方向句／說明／狀態／面向 */
export async function apiUpdateGoal(
  pw: string,
  code: string,
  body: { title?: string; detail?: string; status?: GoalStatus; dims?: GoalDimKey[] },
): Promise<Goal> {
  const r = await fetch(`${API_BASE}api/goals/${encodeURIComponent(code)}`, {
    method: 'PATCH',
    headers: { 'x-admin-password': pw, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const j = await jsonOrThrow(r, r.status === 409 ? '同時進行中的目標上限為 3 個' : '更新目標失敗')
  const g = parseGoal(j)
  if (!g) throw new GoalApiError('伺服器回傳格式異常', r.status)
  return g
}

/** POST /api/goals/:code/checkpoints */
export async function apiAddCheckpoint(pw: string, code: string, body: { text: string; due?: string | null }): Promise<void> {
  const r = await fetch(`${API_BASE}api/goals/${encodeURIComponent(code)}/checkpoints`, {
    method: 'POST',
    headers: { 'x-admin-password': pw, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  await jsonOrThrow(r, '新增檢查點失敗')
}

/** PATCH /api/goals/:code/checkpoints/:id */
export async function apiUpdateCheckpoint(
  pw: string,
  code: string,
  id: number,
  body: { text?: string; due?: string | null; done?: boolean },
): Promise<void> {
  const r = await fetch(`${API_BASE}api/goals/${encodeURIComponent(code)}/checkpoints/${id}`, {
    method: 'PATCH',
    headers: { 'x-admin-password': pw, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  await jsonOrThrow(r, '更新檢查點失敗')
}

/** DELETE /api/goals/:code/checkpoints/:id */
export async function apiDeleteCheckpoint(pw: string, code: string, id: number): Promise<void> {
  const r = await fetch(`${API_BASE}api/goals/${encodeURIComponent(code)}/checkpoints/${id}`, {
    method: 'DELETE',
    headers: { 'x-admin-password': pw },
  })
  await jsonOrThrow(r, '刪除檢查點失敗')
}

/** POST /api/goals/:code/links */
export async function apiAddGoalLink(pw: string, code: string, body: { kind: GoalLinkKind; ref: string }): Promise<void> {
  const r = await fetch(`${API_BASE}api/goals/${encodeURIComponent(code)}/links`, {
    method: 'POST',
    headers: { 'x-admin-password': pw, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  await jsonOrThrow(r, r.status === 409 ? '這個連結已經存在' : '新增關聯失敗')
}

/** DELETE /api/goals/:code/links/:id */
export async function apiDeleteGoalLink(pw: string, code: string, id: number): Promise<void> {
  const r = await fetch(`${API_BASE}api/goals/${encodeURIComponent(code)}/links/${id}`, {
    method: 'DELETE',
    headers: { 'x-admin-password': pw },
  })
  await jsonOrThrow(r, '移除關聯失敗')
}

/** POST /api/goals/verdicts（yes 會在後端交易裡直接套用提案） */
export async function apiPostGoalVerdict(
  pw: string,
  body: { proposalId: string; goalCode: string; verdict: 'yes' | 'no' },
): Promise<void> {
  const r = await fetch(`${API_BASE}api/goals/verdicts`, {
    method: 'POST',
    headers: { 'x-admin-password': pw, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  await jsonOrThrow(r, r.status === 409 ? '這則提案已經判過' : '送出判決失敗')
}

/** GET /api/goals/verdicts → 已判過的提案清單（404 視為空） */
export async function apiFetchGoalVerdicts(pw: string, signal?: AbortSignal): Promise<GoalVerdict[]> {
  const r = await fetch(`${API_BASE}api/goals/verdicts`, { headers: { 'x-admin-password': pw }, signal })
  if (r.status === 404) return []
  const j = await jsonOrThrow(r, '無法載入提案判決紀錄')
  return parseGoalVerdicts(j)
}

/** GET /api/feed/goal-ai → 404／available:false／格式壞掉都回 null */
export async function apiFetchGoalAi(pw: string, signal?: AbortSignal): Promise<GoalAiFeed | null> {
  const r = await fetch(`${API_BASE}api/feed/goal-ai`, { headers: { 'x-admin-password': pw }, signal })
  if (r.status === 404) return null
  if (!r.ok) throw new GoalApiError('無法載入 AI 目標提案與證據', r.status)
  const j: unknown = await r.json()
  if (typeof j !== 'object' || j === null) return null
  const o = j as { available?: unknown; payload?: unknown }
  return o.available === false || o.payload == null ? null : parseGoalAiFeed(o.payload)
}
