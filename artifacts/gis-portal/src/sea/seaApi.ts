// 一片海要的資料一次抓齊：海圖是必要的，想法、遊記、六維各自抓不到就先沒有那一塊。
import { apiFetchHermesRaw } from '../hermesDocApi'
import { apiFetchHappinessHistory, type DashboardSummary } from '../portalApi'
import { apiFetchTemplateFile, saveBlob } from '../templateApi'
import { apiFetchThought } from '../thoughtApi'
import { apiFetchTrips } from '../tripsApi'
import { dimsOf, ideasOf, parseSeaWorld, tripsOf, type SeaFile, type SeaLife, type SeaWorldData } from './seaData'

const API_BASE = import.meta.env.BASE_URL ?? '/'

export interface SeaBase { world: SeaWorldData; life: Omit<SeaLife, 'dims'>; history: Awaited<ReturnType<typeof apiFetchHappinessHistory>> }

/** 還沒有海圖（舊後端、管線還沒推過）回 null。whole：有一塊抓不到就整個失敗，不要拿缺一塊的去換掉手上完整的 */
export async function loadSea(pw: string, signal: AbortSignal, whole = false): Promise<SeaBase | null> {
  const soft = <T,>(p: Promise<T>): Promise<T | null> => whole ? p : p.catch(() => null)
  const chart = async () => {
    const r = await fetch(`${API_BASE}api/feed/sea-world`, { headers: { 'x-admin-password': pw }, signal })
    if (r.status === 404) return null
    if (!r.ok) throw new Error('海圖讀取失敗')
    const j = (await r.json()) as { available?: unknown; payload?: unknown } | null
    return !j || j.available === false ? null : parseSeaWorld(j.payload)
  }
  const [sea, thought, trips, history] = await Promise.all([chart(), soft(apiFetchThought(pw, signal)), soft(apiFetchTrips(pw)), soft(apiFetchHappinessHistory(pw, 90))])
  if (!sea) return null
  return { world: sea.world, life: { ...sea.life, ...ideasOf(thought), trips: tripsOf(trips?.trips ?? []) }, history: history ?? [] }
}

export const seaLife = (b: SeaBase, dashboard: readonly DashboardSummary[]): SeaLife => ({ ...b.life, dims: dimsOf(dashboard, b.history) })

/** 遊記照片：站內媒體要帶登入資訊，外部網址照一般方式抓 */
export async function loadPhoto(pw: string, url: string): Promise<ImageBitmap> {
  const own = url.startsWith('/api/media/')
  const r = await fetch(own ? `${API_BASE}${url.slice(1)}` : url, { headers: own ? { 'x-admin-password': pw } : {} })
  if (!r.ok) throw new Error(String(r.status))
  return createImageBitmap(await r.blob())
}

/** 開檔：範本與原檔帶登入資訊取回後存檔 */
export async function openSeaFile(pw: string, f: SeaFile): Promise<string | null> {
  const name = /\.[a-z0-9]{2,5}$/i.test(f.name) || !f.ext ? f.name : `${f.name}.${f.ext.toLowerCase()}`
  if (f.tpl) {
    const r = await apiFetchTemplateFile(pw, f.tpl)
    if (!r.ok) return r.message
    saveBlob(r.blob, r.filename ?? name)
    return null
  }
  if (f.raw) {
    const r = await apiFetchHermesRaw(pw, f.raw)
    if (!r.ok) return r.message
    saveBlob(r.blob, name)
    return null
  }
  return '這份檔案入口網拿不到。'
}
