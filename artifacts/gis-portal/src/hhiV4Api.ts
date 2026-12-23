// 幸福指數 v4 的讀取 API 與純函式：想玩清單、核心圈標記、退休模式。6.3.0 起入口網只顯示；要改跟 HERMES 說，由他代為寫入。
// 呼叫方式與登入標頭比照 playView.ts（x-admin-password）。
import type { WorkKind } from './playView'

const API_BASE = import.meta.env.BASE_URL ?? '/'

async function errorMessage(r: Response, fallback: string): Promise<string> {
  try {
    const j = (await r.json()) as { message?: unknown }
    if (typeof j.message === 'string' && j.message) return j.message
  } catch { /* 沒有 JSON 本文就用預設訊息 */ }
  return fallback
}

async function call<T>(pw: string, path: string, fallback: string): Promise<T> {
  const r = await fetch(`${API_BASE}api/${path}`, { headers: { 'x-admin-password': pw } })
  if (!r.ok) throw new Error(await errorMessage(r, fallback))
  return (await r.json()) as T
}

// ── 想玩清單 ──
/** id＝null：HERMES 從日記抽出來的；有 id 的是以前手動登記的 */
export interface Wish { id: number | null; title: string; kind: WorkKind; releaseDate: string | null; since: string | null }

export async function apiFetchWishes(pw: string): Promise<Wish[]> {
  const j = await call<{ wishes?: Wish[] }>(pw, 'play/wishes', '讀取想玩清單失敗')
  return Array.isArray(j?.wishes) ? j.wishes : []
}

/** 30 天內上市（今天到 30 天後）的想玩作品：期待加分的來源；回剩幾天上市 */
export function upcomingWishDays(w: Pick<Wish, 'releaseDate'>, today: string): number | null {
  if (!w.releaseDate || !/^\d{4}-\d{2}-\d{2}$/.test(w.releaseDate)) return null
  const d = Math.round((Date.parse(`${w.releaseDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
  return d > 0 && d <= 30 ? d : null
}

// ── 核心圈標記 ──
export interface Mark { name: string; pinned: boolean; daily: boolean; removed: boolean }

export async function apiFetchMarks(pw: string): Promise<Mark[]> {
  const j = await call<{ marks?: Mark[] }>(pw, 'relation/marks', '讀取核心圈標記失敗')
  return Array.isArray(j?.marks) ? j.marks : []
}

// ── 退休模式 ──
export interface RetiredState { on: boolean; since: string | null }

export async function apiFetchRetired(pw: string): Promise<RetiredState> {
  const j = await call<Partial<RetiredState>>(pw, 'settings/retired', '讀取退休模式失敗')
  return { on: j?.on === true, since: typeof j?.since === 'string' ? j.since : null }
}

/** 關係公式說明：依是否退休模式切換權重 */
export function relationFormulaText(retired: boolean): string {
  return retired
    ? '關係分（退休模式）＝ 0.45 × 照顧率 ＋ 0.25 × 好時光 ＋ 0.3 × 廣度。同事看互動性質：社交算、難判半分、公事不算；核心圈由系統依互動自動長出來。'
    : '關係分 ＝ 0.6 × 照顧率 ＋ 0.4 × 好時光（含廣度加成）。好時光＝Σ 人的權重×互動性質×品質×0.5^(天數÷90)×規律性，再加認識多久（最多 +1）。同事看互動性質：社交算全額、難判半分、公事（服務民眾、廠商業務）不算。'
}
