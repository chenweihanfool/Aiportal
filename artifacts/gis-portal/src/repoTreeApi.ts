// 倉庫問題樹的 API（4.8.0）：分類樹＋覆寫、熱度、存覆寫。全部要解鎖（倉庫名稱屬個資）。契約見 docs/github-repo-tree.md。
import type { TreeAiPick, TreeFeed, TreeOverride } from './repoTreeModel'

const API_BASE = import.meta.env.BASE_URL ?? '/'

export interface RepoTreeData {
  available: boolean
  tree: TreeFeed | null
  generatedAt: string | null
  receivedAt: string | null
  overrides: TreeOverride[]
  /** 4.9.0 起；舊伺服器沒有這三欄 */
  ai?: TreeAiPick[]
  aiEnabled?: boolean
  aiModel?: string | null
}
export type AiRunResult =
  | { status: 'ok'; asked: number; classified: number; unplaced: number; remaining: number }
  | { status: 'skipped'; reason: string }
export interface RepoActivity {
  status: 'ok' | 'unavailable'
  message?: string
  weeks: Record<string, number[]>
  pending: string[]
  fetchedAt: string
}

export async function apiFetchRepoTree(pw: string): Promise<RepoTreeData> {
  const r = await fetch(`${API_BASE}api/github/repo-tree`, { headers: { 'x-admin-password': pw } })
  if (!r.ok) throw new Error('Failed to fetch repo tree')
  return r.json() as Promise<RepoTreeData>
}

export async function apiFetchRepoActivity(pw: string): Promise<RepoActivity> {
  const r = await fetch(`${API_BASE}api/github/repos/activity`, { headers: { 'x-admin-password': pw } })
  if (!r.ok) throw new Error('Failed to fetch repo activity')
  return r.json() as Promise<RepoActivity>
}

export async function apiSaveRepoOverride(pw: string, name: string, body: { domain: string; sub: string; confirmed: boolean }): Promise<TreeOverride> {
  const r = await fetch(`${API_BASE}api/github/repo-tree/overrides/${encodeURIComponent(name)}`, {
    method: 'PUT',
    headers: { 'x-admin-password': pw, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!r.ok) {
    let msg = `HTTP ${r.status}`
    try { msg = ((await r.json()) as { message?: string }).message ?? msg } catch { /* 保留 HTTP 狀態 */ }
    throw new Error(msg)
  }
  return r.json() as Promise<TreeOverride>
}

/** 立刻請 AI 分類待分類的新倉庫（每次最多 15 個） */
export async function apiRunRepoTreeAi(pw: string): Promise<AiRunResult> {
  const r = await fetch(`${API_BASE}api/github/repo-tree/ai-run`, { method: 'POST', headers: { 'x-admin-password': pw } })
  if (!r.ok) {
    let msg = `HTTP ${r.status}`
    try { msg = ((await r.json()) as { message?: string }).message ?? msg } catch { /* 保留 HTTP 狀態 */ }
    throw new Error(msg)
  }
  return r.json() as Promise<AiRunResult>
}
