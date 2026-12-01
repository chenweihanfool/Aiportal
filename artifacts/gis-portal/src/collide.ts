// 可能的想法（4.2.0）的純函式：feed idea-collisions 寬容解析、收下狀態折疊、首頁輪播順序。
// 設計原則：只有「收下」，沒有否決。太久沒收下就自動下架（不再推、不是否定：資料都在，清單翻得到、仍可收下，來源有新動靜會再上架）。不碰 DOM、不發請求、不用 Math.random。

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

// ── 下架（使用者 2026-11-29：「太久沒收入就自動下架 不然一直看到同樣的卡也挺煩 不是否定系統推薦」）──
/** 出現滿這麼多天沒收下就下架 */
export const SHELF_DAYS = 30
/** 來源有新動靜而再上架，給這麼多天 */
export const AGAIN_DAYS = 14
/** 首頁：同一張在這麼多個不同日子看過就不再推 */
export const HOME_TIMES = 3

const days = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000)

/** 下架了沒（收下的不算）。日期壞掉當作沒下架 */
export function isRetired(c: Pick<Collision, 'since' | 'resurfaced'>, today: string): boolean {
  const left = (from: string, n: number): boolean => { const d = days(from, today); return !Number.isFinite(d) || d < n }
  return !(left(c.since, SHELF_DAYS) || (c.resurfaced !== null && left(c.resurfaced.at, AGAIN_DAYS)))
}

// ── 首頁輪播 ──
/** seen：id → 最後看到的日期（鍵的順序＝看的先後，最近看的在最後）；times：看過幾個不同的日子；cur：今天停在哪一張 */
export interface Seen { seen: Record<string, string>; times: Record<string, number>; cur: { id: string; day: string } | null }
export const EMPTY_SEEN: Seen = { seen: {}, times: {}, cur: null }

const DAY = /^\d{4}-\d{2}-\d{2}$/
export function parseSeen(raw: string | null): Seen {
  try {
    const o = obj(JSON.parse(raw ?? 'null'))
    const seen: Record<string, string> = {}
    const times: Record<string, number> = {}
    const t = obj(o?.times) ?? {}
    for (const [k, v] of Object.entries(obj(o?.seen) ?? {})) {
      if (!ID.test(k) || !DAY.test(str(v))) continue
      seen[k] = str(v)
      const n = t[k]
      times[k] = typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : 1
    }
    const cur = obj(o?.cur)
    return { seen, times, cur: cur && ID.test(str(cur.id)) && DAY.test(str(cur.day)) ? { id: str(cur.id), day: str(cur.day) } : null }
  } catch { return EMPTY_SEEN }
}

/** 看過之後又浮現（浮現日期若晚於今天——時區差——就當今天，免得看過還一直算沒看過） */
const isNews = (c: Collision, seen: string, today: string): boolean => c.resurfaced !== null && (c.resurfaced.at < today ? c.resurfaced.at : today) > seen

/** 還在架上、沒收下的卡片依該輪到的順序：沒看過或看過之後又浮現的先，其餘最久沒看的先；看滿 3 天的不再推 */
export function queue(cards: readonly Collision[], accepts: ReadonlyMap<string, boolean>, s: Pick<Seen, 'seen' | 'times'>, today: string): Collision[] {
  const rank = (c: Collision): number => { const d = s.seen[c.id]; return !d || isNews(c, d, today) ? 0 : 1 }
  const order = new Map(Object.keys(s.seen).map((id, i) => [id, i]))
  const fresh = (c: Collision): string => c.resurfaced?.at ?? c.since
  return cards.filter((c) => !isAccepted(accepts, c) && !isRetired(c, today) && (rank(c) === 0 || s.seen[c.id] === today || (s.times[c.id] ?? 1) < HOME_TIMES)).sort((a, b) => {
    const r = rank(a) - rank(b)
    if (r !== 0) return r
    // 同一天看過好幾張：先看的先輪回來，否則會在兩張之間來回
    const t = rank(a) === 0 ? fresh(b).localeCompare(fresh(a)) : s.seen[a.id]!.localeCompare(s.seen[b.id]!) || order.get(a.id)! - order.get(b.id)!
    return t !== 0 ? t : a.id.localeCompare(b.id)
  })
}

/** 今天該停在哪一張：今天已經停過就停同一張（即使剛收下），否則取下一張 */
export function todayCard(cards: readonly Collision[], accepts: ReadonlyMap<string, boolean>, s: Seen, today: string): Collision | null {
  const cur = s.cur && s.cur.day === today ? cards.find((c) => c.id === s.cur!.id) : undefined
  return cur ?? queue(cards, accepts, s, today)[0] ?? null
}
/** 記下停在這一張；又浮現的從頭數 */
export function markSeen(s: Seen, c: Collision, today: string): Seen {
  const { [c.id]: last, ...rest } = s.seen
  const n = !last || isNews(c, last, today) ? 1 : (s.times[c.id] ?? 1) + (last === today ? 0 : 1)
  return { seen: { ...rest, [c.id]: today }, times: { ...s.times, [c.id]: n }, cur: { id: c.id, day: today } }
}
/** 換一張：排除目前這張；只剩這張就回 null */
export function nextCard(cards: readonly Collision[], accepts: ReadonlyMap<string, boolean>, s: Seen, today: string, id: string): Collision | null {
  return queue(cards, accepts, s, today).find((c) => c.id !== id) ?? null
}

/** 清單順序：再浮現或新的在前 */
export const listOrder = (cards: readonly Collision[]): Collision[] =>
  [...cards].sort((a, b) => (b.resurfaced?.at ?? b.since).localeCompare(a.resurfaced?.at ?? a.since) || a.id.localeCompare(b.id))

export const maybeHash = (id?: string): string => (id ? `#ideas/maybe/${id}` : '#ideas/maybe')

// ── 新卡標記（4.4.0）──────────────────────────────────────
// feed 沒有班次欄，用 since（與 Vault 的 batch 同值）。各裝置分開記（localStorage），退標記不影響推播、配對與下架。
/** 新卡最多標這麼多天 */
export const NEW_DAYS = 14
/** base：這台裝置第一次看到時最新一班的日期，之前的班不算新；opened：id → 最後點開的日期 */
export interface NewMarks { base: string | null; opened: Record<string, string> }
export const EMPTY_MARKS: NewMarks = { base: null, opened: {} }

export function parseMarks(raw: string | null): NewMarks {
  try {
    const o = obj(JSON.parse(raw ?? 'null'))
    const opened: Record<string, string> = {}
    for (const [k, v] of Object.entries(obj(o?.opened) ?? {})) if (ID.test(k) && DAY.test(str(v))) opened[k] = str(v)
    return { base: DAY.test(str(o?.base)) ? str(o?.base) : null, opened }
  } catch { return EMPTY_MARKS }
}
/** 第一次使用：以目前最新一班當起點；已有起點或沒有卡片就原樣回傳。壞日期、未來日期不能當起點（否則之後的卡永遠不算新） */
export function withBase(m: NewMarks, cards: readonly Pick<Collision, 'since'>[], today: string): NewMarks {
  const ok = (d: string): boolean => DAY.test(d) && days(d, today) >= 0
  if (m.base !== null && ok(m.base)) return m
  const last = cards.map((c) => c.since).filter(ok).sort().at(-1)
  return last ? { ...m, base: last } : m
}
/** 記下點開過；順手清掉太久的（標記最多影響 14 天，留 60 天綽綽有餘） */
export function markOpened(m: NewMarks, ids: readonly string[], today: string): NewMarks {
  const opened: Record<string, string> = {}
  for (const [k, v] of Object.entries(m.opened)) if (!(days(v, today) > 60)) opened[k] = v
  for (const id of ids) opened[id] = today
  return { ...m, opened }
}
/** new＝新撞出來、這台裝置還沒點開；again＝來源有新動靜又想起、還沒再點開；其餘 null。收下、下架的都是 null */
export function freshOf(c: Pick<Collision, 'id' | 'accepted' | 'since' | 'resurfaced'>, marks: NewMarks, accepts: ReadonlyMap<string, boolean>, today: string): 'new' | 'again' | null {
  if (isAccepted(accepts, c) || isRetired(c, today)) return null
  const seen = marks.opened[c.id]
  const within = (d: string, n: number): boolean => { const x = days(d, today); return Number.isFinite(x) && x < n }
  if (!seen && marks.base !== null && c.since >= marks.base && within(c.since, NEW_DAYS)) return 'new'
  if (c.resurfaced && within(c.resurfaced.at, AGAIN_DAYS) && (!seen || seen < c.resurfaced.at)) return 'again'
  return null
}
export type CxGroup = 'new' | 'again' | 'rest' | 'acc' | 'off'
/** 清單分組：進頁時算一次，之後凍結（點開、收下不會跳位，下次進頁才歸位） */
export function groupOf(c: Collision, marks: NewMarks, accepts: ReadonlyMap<string, boolean>, today: string): CxGroup {
  if (isAccepted(accepts, c)) return 'acc'
  if (isRetired(c, today)) return 'off'
  return freshOf(c, marks, accepts, today) ?? 'rest'
}
