// 可能的想法（4.2.0）的純函式：feed idea-collisions 寬容解析、收下狀態折疊、首頁輪播順序。
// 設計原則：只有「收下」，沒有否決；沒收下的永遠留著、之後會再輪到。不碰 DOM、不發請求、不用 Math.random。

export interface Collision {
  id: string
  title: string
  why: string
  idea: string
  step: string
  risk: string
  /** 第一次出現的日期 */
  since: string
  accepted: boolean
  /** 來源想法 IDEA-xxxx */
  source: string
  insight: { id: string; date: string; quote: string; verbatim: boolean }
  kb: { name: string; quote: string; gap: boolean; topic: string | null; excerpt: string | null }
  /** 收下後在想法庫的編號；管線還沒處理就是 null */
  ideaId: string | null
  /** 來源有新動靜而再次浮現 */
  resurfaced: { at: string; reason: string } | null
}

const ID = /^X-[0-9a-f]{8}$/
const IDEA = /^IDEA-\d{4,}$/
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** 壞掉的單筆略過；整份不是物件回 null */
export function parseCollisions(raw: unknown): Collision[] | null {
  const o = obj(raw)
  if (!o || !Array.isArray(o.cards)) return null
  const out: Collision[] = []
  const seen = new Set<string>()
  for (const x of o.cards) {
    const c = obj(x), ins = obj(c?.insight), kb = obj(c?.kb), re = obj(c?.resurfaced)
    if (!c || !ins || !kb || !ID.test(str(c.id)) || seen.has(str(c.id)) || !str(c.title) || !str(c.idea) || !IDEA.test(str(c.source))) continue
    seen.add(str(c.id))
    out.push({
      id: str(c.id), title: str(c.title), why: str(c.why), idea: str(c.idea), step: str(c.step), risk: str(c.risk), since: str(c.since),
      accepted: c.accepted === true, source: str(c.source),
      insight: { id: str(ins.id), date: str(ins.date), quote: str(ins.quote), verbatim: ins.verbatim === true },
      kb: { name: str(kb.name), quote: str(kb.quote), gap: kb.gap === true, topic: str(kb.topic) || null, excerpt: str(kb.excerpt) || null },
      ideaId: IDEA.test(str(c.ideaId)) ? str(c.ideaId) : null,
      resurfaced: re && str(re.at) ? { at: str(re.at), reason: str(re.reason) } : null,
    })
  }
  return out
}

/** 判斷紀錄折疊：每張留最後一筆；只認 X- 的 ok／undo */
export function foldAccepts(rows: ReadonlyArray<{ itemId: string; verdict: string }>): Map<string, boolean> {
  const m = new Map<string, boolean>()
  for (const r of rows) if (ID.test(r.itemId) && (r.verdict === 'ok' || r.verdict === 'undo')) m.set(r.itemId, r.verdict === 'ok')
  return m
}
export const isAccepted = (accepts: ReadonlyMap<string, boolean>, c: Pick<Collision, 'id' | 'accepted'>): boolean => accepts.get(c.id) ?? c.accepted

// ── 首頁輪播 ──
/** 看過滿這麼多天就可以再輪到 */
export const AGAIN_DAYS = 60
/** seen：id → 最後看到的日期（鍵的順序＝看的先後，最近看的在最後）；cur：今天停在哪一張 */
export interface Seen { seen: Record<string, string>; cur: { id: string; day: string } | null }
export const EMPTY_SEEN: Seen = { seen: {}, cur: null }

const DAY = /^\d{4}-\d{2}-\d{2}$/
export function parseSeen(raw: string | null): Seen {
  try {
    const o = obj(JSON.parse(raw ?? 'null'))
    const seen: Record<string, string> = {}
    for (const [k, v] of Object.entries(obj(o?.seen) ?? {})) if (ID.test(k) && DAY.test(str(v))) seen[k] = str(v)
    const cur = obj(o?.cur)
    return { seen, cur: cur && ID.test(str(cur.id)) && DAY.test(str(cur.day)) ? { id: str(cur.id), day: str(cur.day) } : null }
  } catch { return EMPTY_SEEN }
}

const days = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)

/** 沒收下的卡片依該輪到的順序：沒看過或看過之後又浮現 → 看過滿 60 天 → 其餘（最久沒看的先） */
export function queue(cards: readonly Collision[], accepts: ReadonlyMap<string, boolean>, seen: Record<string, string>, today: string): Collision[] {
  const rank = (c: Collision): number => {
    const s = seen[c.id]
    // 浮現日期若晚於今天（時區差）就當今天，免得看過還一直算沒看過
    if (!s || (c.resurfaced && (c.resurfaced.at < today ? c.resurfaced.at : today) > s)) return 0
    return days(s, today) >= AGAIN_DAYS ? 1 : 2
  }
  const order = new Map(Object.keys(seen).map((id, i) => [id, i]))
  const fresh = (c: Collision): string => c.resurfaced?.at ?? c.since
  return cards.filter((c) => !isAccepted(accepts, c)).sort((a, b) => {
    const r = rank(a) - rank(b)
    if (r !== 0) return r
    // 同一天看過好幾張：先看的先輪回來，否則會在兩張之間來回
    const t = rank(a) === 0 ? fresh(b).localeCompare(fresh(a)) : seen[a.id]!.localeCompare(seen[b.id]!) || order.get(a.id)! - order.get(b.id)!
    return t !== 0 ? t : a.id.localeCompare(b.id)
  })
}

/** 今天該停在哪一張：今天已經停過就停同一張（即使剛收下），否則取下一張 */
export function todayCard(cards: readonly Collision[], accepts: ReadonlyMap<string, boolean>, s: Seen, today: string): Collision | null {
  const cur = s.cur && s.cur.day === today ? cards.find((c) => c.id === s.cur!.id) : undefined
  return cur ?? queue(cards, accepts, s.seen, today)[0] ?? null
}
/** 記下停在這一張 */
export function markSeen(s: Seen, id: string, today: string): Seen {
  const { [id]: _old, ...rest } = s.seen
  return { seen: { ...rest, [id]: today }, cur: { id, day: today } }
}
/** 換一張：排除目前這張；只剩這張就回 null */
export function nextCard(cards: readonly Collision[], accepts: ReadonlyMap<string, boolean>, s: Seen, today: string, id: string): Collision | null {
  return queue(cards, accepts, s.seen, today).find((c) => c.id !== id) ?? null
}

/** 清單順序：再浮現或新的在前 */
export const listOrder = (cards: readonly Collision[]): Collision[] =>
  [...cards].sort((a, b) => (b.resurfaced?.at ?? b.since).localeCompare(a.resurfaced?.at ?? a.since) || a.id.localeCompare(b.id))

export const maybeHash = (id?: string): string => (id ? `#ideas/maybe/${id}` : '#ideas/maybe')
