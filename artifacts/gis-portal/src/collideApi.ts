// 可能的想法的 fetcher 與資料 hook（4.2.0）：feed idea-collisions v1；收下沿用心得編織的 verdicts 端點（項目 id X-…，只送 ok／undo）。
import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetchVerdicts, apiPostVerdict } from './insightWeaveApi'
import { foldAccepts, isAccepted, parseCollisions, type Collision } from './collide'

const API_BASE = import.meta.env.BASE_URL ?? '/'

/** 404、available:false、沒有 payload 或格式壞掉都回 null（畫面就不出現）；其他失敗丟例外 */
export async function apiFetchCollisions(pw: string, signal?: AbortSignal): Promise<Collision[] | null> {
  const r = await fetch(`${API_BASE}api/feed/idea-collisions`, { headers: { 'x-admin-password': pw }, signal })
  if (r.status === 404) return null
  if (!r.ok) throw new Error('Failed to load idea-collisions')
  const j = (await r.json()) as { available?: unknown; payload?: unknown } | null
  if (!j || j.available === false || j.payload == null) return null
  return parseCollisions(j.payload)
}

export interface CollisionState {
  cards: readonly Collision[]
  loaded: boolean
  accepts: ReadonlyMap<string, boolean>
  /** 沒送出的卡片 → 當時要的狀態 */
  unsent: ReadonlyMap<string, boolean>
  accept: (c: Collision, on: boolean) => void
}

export function useCollisions(pw: string | null): CollisionState {
  const [cards, setCards] = useState<readonly Collision[]>([])
  const [loaded, setLoaded] = useState(false)
  const [accepts, setAccepts] = useState<ReadonlyMap<string, boolean>>(new Map())
  const [unsent, setUnsent] = useState<ReadonlyMap<string, boolean>>(new Map())
  const ref = useRef<Map<string, boolean>>(new Map())
  const seq = useRef(new Map<string, number>())
  useEffect(() => {
    setCards([]); setLoaded(false); setAccepts(new Map()); setUnsent(new Map())
    ref.current = new Map(); seq.current = new Map()
    if (!pw) return
    const ctl = new AbortController()
    void (async () => {
      try {
        const c = await apiFetchCollisions(pw, ctl.signal)
        // 沒有卡片就不必讀判斷紀錄（首頁的心得島也會讀同一支）；讀不到紀錄就照 feed 的 accepted
        const rows = c && c.length > 0 ? await apiFetchVerdicts(pw, ctl.signal).catch(() => []) : []
        if (ctl.signal.aborted) return
        ref.current = foldAccepts(rows)
        setAccepts(ref.current)
        setCards(c ?? [])
      } catch { /* 讀不到就不出現；想法地圖其他部分照常 */ }
      if (!ctl.signal.aborted) setLoaded(true)
    })()
    return () => ctl.abort()
  }, [pw])
  const accept = useCallback((c: Collision, on: boolean) => {
    if (!pw) return
    // 一張卡同時只算最後一次送出的結果
    const n = (seq.current.get(c.id) ?? 0) + 1
    seq.current.set(c.id, n)
    const prev = isAccepted(ref.current, c)
    ref.current = new Map(ref.current).set(c.id, on)
    setAccepts(ref.current)
    setUnsent((u) => { if (!u.has(c.id)) return u; const m = new Map(u); m.delete(c.id); return m })
    apiPostVerdict(pw, c.id, on ? 'ok' : 'undo').catch(() => {
      if (seq.current.get(c.id) !== n) return
      ref.current = new Map(ref.current).set(c.id, prev)
      setAccepts(ref.current)
      setUnsent((u) => new Map(u).set(c.id, on))
    })
  }, [pw])
  return { cards, loaded, accepts, unsent, accept }
}
