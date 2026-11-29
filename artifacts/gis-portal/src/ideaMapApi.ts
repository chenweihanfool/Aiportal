// 想法地圖的 fetcher 與資料 hook（4.1.0）：feed idea-map v1；✓／✕ 沿用心得編織的 verdicts 端點（項目 id R-…）。純邏輯在 ideaMap.ts。
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetchVerdicts, apiPostVerdict } from './insightWeaveApi'
import { foldLinkVerdicts, linkState, nextVerdict, parseIdeaMap, type IdeaMapData, type LinkStatus, type LinkVerdict } from './ideaMap'

const API_BASE = import.meta.env.BASE_URL ?? '/'

/** 404、available:false、沒有 payload 或格式壞掉都回 null（地圖照畫，只是沒有關聯）；其他失敗丟例外 */
export async function apiFetchIdeaMap(pw: string, signal?: AbortSignal): Promise<IdeaMapData | null> {
  const r = await fetch(`${API_BASE}api/feed/idea-map`, { headers: { 'x-admin-password': pw }, signal })
  if (r.status === 404) return null
  if (!r.ok) throw new Error('Failed to load idea-map')
  const j = (await r.json()) as { available?: unknown; payload?: unknown } | null
  if (!j || j.available === false || j.payload == null) return null
  return parseIdeaMap(j.payload)
}

export interface LinkRef { id: string; status: LinkStatus }
export interface IdeaMapState {
  map: IdeaMapData | null
  /** 關聯還在讀（第一次） */
  loading: boolean
  /** 關聯讀取失敗：想法照列，提示一句 */
  failed: boolean
  verdicts: ReadonlyMap<string, LinkVerdict>
  /** 沒送出的項目 → 當時要送的判斷（給「重試」用） */
  unsent: ReadonlyMap<string, LinkVerdict>
  vote: (l: LinkRef, clicked: 'ok' | 'no') => void
  retry: (id: string) => void
}

export function useIdeaMap(pw: string | null): IdeaMapState {
  const [map, setMap] = useState<IdeaMapData | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [verdicts, setVerdicts] = useState<ReadonlyMap<string, LinkVerdict>>(new Map())
  const [unsent, setUnsent] = useState<ReadonlyMap<string, LinkVerdict>>(new Map())
  const vref = useRef<Map<string, LinkVerdict>>(new Map())
  useEffect(() => {
    setMap(null); setFailed(false); setLoading(!!pw); setVerdicts(new Map()); setUnsent(new Map())
    vref.current = new Map()
    if (!pw) return
    const ctl = new AbortController()
    void (async () => {
      try {
        const [m, rows] = await Promise.all([
          apiFetchIdeaMap(pw, ctl.signal),
          apiFetchVerdicts(pw, ctl.signal).catch(() => []),   // 讀不到紀錄就照 feed 的狀態
        ])
        if (ctl.signal.aborted) return
        vref.current = foldLinkVerdicts(rows)
        setVerdicts(vref.current)
        setMap(m)
      } catch {
        if (!ctl.signal.aborted) setFailed(true)
      }
      if (!ctl.signal.aborted) setLoading(false)
    })()
    return () => ctl.abort()
  }, [pw])
  // 一個項目同時只算最後一次送出的結果，前一次失敗不能把後一次蓋回去
  const seq = useRef(new Map<string, number>())
  const send = useCallback((id: string, v: LinkVerdict) => {
    if (!pw) return
    const n = (seq.current.get(id) ?? 0) + 1
    seq.current.set(id, n)
    const prev = vref.current.get(id)
    const next = new Map(vref.current).set(id, v)
    vref.current = next
    setVerdicts(next)
    setUnsent((u) => { if (!u.has(id)) return u; const m = new Map(u); m.delete(id); return m })
    apiPostVerdict(pw, id, v).catch(() => {
      if (seq.current.get(id) !== n) return
      const back = new Map(vref.current)
      if (prev) back.set(id, prev); else back.delete(id)
      vref.current = back
      setVerdicts(back)
      setUnsent((u) => new Map(u).set(id, v))
    })
  }, [pw])
  const vote = useCallback<IdeaMapState['vote']>((l, clicked) => { send(l.id, nextVerdict(linkState(vref.current, l), clicked)) }, [send])
  const retry = useCallback((id: string) => { const v = unsent.get(id); if (v) send(id, v) }, [send, unsent])
  return { map, loading, failed, verdicts, unsent, vote, retry }
}
