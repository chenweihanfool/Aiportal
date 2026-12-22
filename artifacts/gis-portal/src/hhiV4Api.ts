// 幸福指數 v4 補齊版的前端 API 與純函式：想玩清單、核心圈標記、互動登記、退休模式。
// 呼叫方式與登入標頭比照 playView.ts（x-admin-password）。
import { WORK_KINDS, type WorkKind } from './playView'

const API_BASE = import.meta.env.BASE_URL ?? '/'

async function errorMessage(r: Response, fallback: string): Promise<string> {
  try {
    const j = (await r.json()) as { message?: unknown }
    if (typeof j.message === 'string' && j.message) return j.message
  } catch { /* 沒有 JSON 本文就用預設訊息 */ }
  return fallback
}

async function call<T>(pw: string, path: string, init: { method?: string; body?: unknown } = {}, fallback = '操作失敗'): Promise<T> {
  const r = await fetch(`${API_BASE}api/${path}`, {
    method: init.method ?? 'GET',
    headers: { 'x-admin-password': pw, ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}) },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  })
  if (!r.ok && r.status !== 204) throw new Error(await errorMessage(r, fallback))
  if (r.status === 204) return undefined as T
  try { return (await r.json()) as T } catch { return undefined as T }
}

// ── 想玩清單 ──
export interface Wish { id: number; title: string; kind: WorkKind; releaseDate: string | null; createdAt: string }

export async function apiFetchWishes(pw: string): Promise<Wish[]> {
  const j = await call<{ wishes?: Wish[] }>(pw, 'play/wishes', {}, '讀取想玩清單失敗')
  return Array.isArray(j?.wishes) ? j.wishes : []
}
export const apiAddWish = (pw: string, body: { title: string; kind: WorkKind; releaseDate?: string }) => call<unknown>(pw, 'play/wishes', { method: 'POST', body }, '新增失敗')
export const apiDeleteWish = (pw: string, id: number) => call<void>(pw, `play/wishes/${encodeURIComponent(String(id))}`, { method: 'DELETE' }, '刪除失敗')
export const apiDoneWish = (pw: string, id: number, body: { date: string; stars: number; note?: string }) => call<unknown>(pw, `play/wishes/${encodeURIComponent(String(id))}/done`, { method: 'POST', body }, '轉成登記失敗')

/** 30 天內上市（今天到 30 天後）的想玩作品：期待加分的來源；回剩幾天上市 */
export function upcomingWishDays(w: Pick<Wish, 'releaseDate'>, today: string): number | null {
  if (!w.releaseDate || !/^\d{4}-\d{2}-\d{2}$/.test(w.releaseDate)) return null
  const d = Math.round((Date.parse(`${w.releaseDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
  return d > 0 && d <= 30 ? d : null
}

export function validateWishForm(f: { title: string; kind: string; releaseDate: string }): string | null {
  if (f.title.trim().length === 0) return '請填名稱'
  if (!WORK_KINDS.some((k) => k.value === f.kind)) return '請選類型'
  if (f.releaseDate !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(f.releaseDate)) return '上市日格式不對'
  return null
}

// ── 核心圈標記 ──
export interface Mark { name: string; pinned: boolean; daily: boolean; removed: boolean }

export async function apiFetchMarks(pw: string): Promise<Mark[]> {
  const j = await call<{ marks?: Mark[] }>(pw, 'relation/marks', {}, '讀取核心圈標記失敗')
  return Array.isArray(j?.marks) ? j.marks : []
}
export const apiPutMark = (pw: string, name: string, m: { pinned: boolean; daily: boolean; removed: boolean }) =>
  call<unknown>(pw, `relation/marks/${encodeURIComponent(name)}`, { method: 'PUT', body: m }, '更新失敗')

export type MarkAction = 'pin' | 'unpin' | 'daily' | 'undaily' | 'remove' | 'restore'
/** 三個動作互斥規則：釘選與移出互斥；日常可與釘選並存；移出會清掉釘選。沒帶的布林後端當 false，所以一律送滿三個 */
export function nextMark(cur: { pinned: boolean; daily: boolean; removed: boolean }, action: MarkAction): { pinned: boolean; daily: boolean; removed: boolean } {
  switch (action) {
    case 'pin': return { pinned: true, daily: cur.daily, removed: false }
    case 'unpin': return { pinned: false, daily: cur.daily, removed: cur.removed }
    case 'daily': return { pinned: cur.pinned, daily: true, removed: false }
    case 'undaily': return { pinned: cur.pinned, daily: false, removed: cur.removed }
    case 'remove': return { pinned: false, daily: false, removed: true }
    case 'restore': return { pinned: cur.pinned, daily: cur.daily, removed: false }
  }
}

// ── 互動登記（跟誰聊得不錯） ──
export type ContactType = 'face_to_face' | 'call' | 'text'
export type ContactQuality = 'deep' | 'together' | 'help' | 'none'
export const CONTACT_TYPES: ReadonlyArray<{ value: ContactType; label: string }> = [
  { value: 'face_to_face', label: '見面' }, { value: 'call', label: '通話' }, { value: 'text', label: '訊息' },
]
export const CONTACT_QUALITIES: ReadonlyArray<{ value: ContactQuality; label: string }> = [
  { value: 'deep', label: '深聊' }, { value: 'together', label: '吃飯出遊' }, { value: 'help', label: '互相幫忙' }, { value: 'none', label: '一般' },
]
export interface ContactInput { date: string; name: string; type: ContactType; quality: ContactQuality }

export const apiPostContact = (pw: string, body: ContactInput) => call<unknown>(pw, 'relation/contacts', { method: 'POST', body }, '登記失敗')

export function validateContact(f: ContactInput, today: string): string | null {
  if (f.name.trim().length === 0) return '請選或打人名'
  if (!CONTACT_TYPES.some((t) => t.value === f.type)) return '請選方式'
  if (!CONTACT_QUALITIES.some((q) => q.value === f.quality)) return '請選品質'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return '請選日期'
  if (f.date > today) return '日期不能選未來'
  return null
}

// ── 親近登記（只存日期，後端一天最多一筆） ──
export interface NearDay { id: number; date: string }

export async function apiFetchNear(pw: string): Promise<NearDay[]> {
  const j = await call<{ days?: NearDay[] }>(pw, 'relation/near', {}, '讀取登記失敗')
  return Array.isArray(j?.days) ? j.days : []
}
export const apiPostNear = (pw: string, date: string) => call<unknown>(pw, 'relation/near', { method: 'POST', body: { date } }, '登記失敗')
export const apiDeleteNear = (pw: string, id: number) => call<void>(pw, `relation/near/${encodeURIComponent(String(id))}`, { method: 'DELETE' }, '刪除失敗')

/** YYYY-MM-DD 的前一天 */
export const dayBefore = (date: string): string => new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)

/** 人名候選：核心圈＋核心圈之外有互動的人，去重、去空白，維持先核心圈後其他 */
export function nameChoices(core: readonly string[], others: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const n of [...core, ...others]) {
    const t = n.trim()
    if (t && !seen.has(t)) { seen.add(t); out.push(t) }
  }
  return out
}

// ── 退休模式 ──
export interface RetiredState { on: boolean; since: string | null; log: Array<{ on?: boolean; at?: string; date?: string }> }

export async function apiFetchRetired(pw: string): Promise<RetiredState> {
  const j = await call<Partial<RetiredState>>(pw, 'settings/retired', {}, '讀取退休模式失敗')
  return { on: j?.on === true, since: typeof j?.since === 'string' ? j.since : null, log: Array.isArray(j?.log) ? j.log : [] }
}
export async function apiPutRetired(pw: string, on: boolean): Promise<RetiredState> {
  const j = await call<Partial<RetiredState>>(pw, 'settings/retired', { method: 'PUT', body: { on } }, '切換失敗')
  return { on: j?.on === true, since: typeof j?.since === 'string' ? j.since : null, log: Array.isArray(j?.log) ? j.log : [] }
}

/** 退休模式紀錄一列的文字：「2026-11-29 開啟」；格式不明的列回空字串 */
export function retiredLogLine(e: { on?: boolean; at?: string; date?: string }): string {
  const d = (e.date ?? e.at ?? '').slice(0, 10)
  if (!d || typeof e.on !== 'boolean') return ''
  return `${d} ${e.on ? '開啟' : '關閉'}`
}

/** 關係公式說明：依是否退休模式切換權重 */
export function relationFormulaText(retired: boolean): string {
  return retired
    ? '關係分（退休模式）＝ 0.45 × 照顧率 ＋ 0.25 × 好時光 ＋ 0.3 × 廣度。同事看互動性質：社交算、難判半分、公事不算；核心圈由系統依互動自動長出來。'
    : '關係分 ＝ 0.6 × 照顧率 ＋ 0.4 × 好時光（含廣度加成）。好時光＝Σ 人的權重×互動性質×品質×0.5^(天數÷90)×規律性，再加認識多久（最多 +1）。同事看互動性質：社交算全額、難判半分、公事（服務民眾、廠商業務）不算。'
}
