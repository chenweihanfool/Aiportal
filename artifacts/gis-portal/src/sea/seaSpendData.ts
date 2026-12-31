// 大宗花費：一年一艘貨船。買了什麼由知識庫推來；門檻與上限由後端年初用總資產算好鎖住（GET /api/spend-rule，總資產本身不送過來）；這裡只算載了多少。
export interface SpendItem {
  id: string
  /** 下單或付款那天 */
  d: string
  t: string
  /** 定價；日記沒寫金額＝null，不猜 */
  price: number | null
  /** 扣掉別人分擔之後，自己出的 */
  own: number | null
  share?: string
  /** 分幾期；沒寫就是一次付清 */
  parts?: number
  /** 日記原話 */
  q: string
  /** 不得不花的（保養、修理）；其他都算為了把日子過好 */
  keep?: boolean
  /** 哪天開始用得到（入住、出發、到貨）；沒寫就從買的那天算 */
  use?: string
  /** 買了以後，日記哪幾天又寫到它：一天一句原話，好的壞的都算 */
  joy: Array<{ d: string; q: string }>
}
/** 花下去換到什麼：不得不花、日記有寫到、還太早、日記沒再提 */
export type SpendLife = 'keep' | 'lit' | 'wait' | 'quiet'
/** 夢想清單：想買、還沒買的貴東西。每次提到都記一句，看得出是一時想要還是一直想要 */
export interface SeaWish {
  id: string
  t: string
  /** 日記沒寫價格＝null */
  price: number | null
  said: Array<{ d: string; q: string }>
}
/** 後端鎖住的兩條線。redo＝哪天照使用者說的重算過，was＝年初原本的上限 */
export interface SpendRule {
  year: number
  min: number
  cap: number
  at: string
  redo?: string
  was?: number
}
export interface SeaSpend {
  year: number
  now: string
  min: number
  cap: number
  rule: SpendRule
  /** 去年那艘船；再早的只留一句 */
  prev?: SeaSpend
  past: Array<{ year: number; load: number; used: number; cap: number }>
  items: SpendItem[]
  /** 日記寫了買，但沒寫多少錢 */
  unknown: SpendItem[]
  wish: SeaWish[]
  used: number
  /** 為了把日子過好花的、不得不花的 */
  up: number
  keep: number
  load: number
  left: number
}
type Rec = Record<string, unknown>
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v)
const recs = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isRec) : [])
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const pos = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)
const DAY = /^\d{4}-\d{2}-\d{2}$/

const rulesOf = (raw: unknown): SpendRule[] => recs(isRec(raw) ? raw.years : null).flatMap((o) => {
  const year = pos(o.year), min = pos(o.min), cap = pos(o.cap), was = pos(o.was)
  return year && min !== null && cap ? [{ year, min, cap, at: str(o.at), ...(DAY.test(str(o.redo)) ? { redo: str(o.redo) } : {}), ...(was ? { was } : {}) }] : []
}).sort((a, b) => a.year - b.year)

/** 同一天寫了好幾句只算一天，留第一句 */
const joyOf = (v: unknown): SpendItem['joy'] => {
  const seen = new Set<string>()
  return recs(v).map((o) => ({ d: str(o.d), q: str(o.q) })).filter((x) => DAY.test(x.d) && x.q && !seen.has(x.d) && !!seen.add(x.d)).sort((a, b) => a.d.localeCompare(b.d))
}
/** 開始用不到 30 天又還沒寫到，就說還看不出來，不說沒換到 */
export function spendLife(x: SpendItem, now: string): SpendLife {
  if (x.keep) return 'keep'
  if (x.joy.length > 0) return 'lit'
  return Date.parse(now) - Date.parse(x.use ?? x.d) < 30 * 864e5 ? 'wait' : 'quiet'
}

/** 還沒推過、或兩條線還沒算好就當沒有這一處 */
export function parseSpend(raw: unknown, rawRules: unknown): SeaSpend | null {
  const rules = rulesOf(rawRules)
  if (!isRec(raw) || !DAY.test(str(raw.now)) || rules.length === 0) return null
  const now = str(raw.now), year = Number(now.slice(0, 4))
  // 元旦剛過、今年的線還沒算好的那幾分鐘，先用最近一年的
  const ship = (y: number): SeaSpend => shipOf(raw, y, now, rules.filter((r) => r.year <= y).at(-1) ?? rules[0]!)
  const S = ship(year), years = [...new Set(recs(raw.items).map((o) => Number(str(o.d).slice(0, 4))))].filter((y) => y > 0 && y < year).sort((a, b) => b - a)
  const old = years.map(ship).filter((s) => s.items.length + s.unknown.length > 0)
  return { ...S, ...(old[0]?.year === year - 1 ? { prev: { ...old[0], wish: [] } } : {}), past: old.map((s) => ({ year: s.year, load: s.load, used: s.used, cap: s.cap })) }
}

function shipOf(raw: Rec, year: number, now: string, rule: SpendRule): SeaSpend {
  const { min, cap } = rule
  const all = recs(raw.items).map((o): SpendItem => {
    const price = pos(o.price)
    return {
      id: str(o.id), d: str(o.d), t: str(o.t), price, own: price === null ? null : Math.min(price, pos(o.own) ?? price), q: str(o.q), joy: joyOf(o.joy),
      ...(o.keep === true ? { keep: true } : {}), ...(DAY.test(str(o.use)) ? { use: str(o.use) } : {}),
      ...(str(o.share) ? { share: str(o.share) } : {}), ...((pos(o.parts) ?? 0) > 1 ? { parts: Math.round(pos(o.parts)!) } : {}),
    }
  }).filter((x) => x.id && x.t && DAY.test(x.d) && x.d.startsWith(`${year}-`)).sort((a, b) => a.d.localeCompare(b.d))
  // 門檻看定價（那個決定有多大），水位看自己出的（真的花掉多少）
  const items = all.filter((x) => x.price !== null && x.price >= min)
  const sum = (L: SpendItem[]) => L.reduce((n, x) => n + (x.own ?? 0), 0), used = sum(items), keep = sum(items.filter((x) => x.keep))
  return {
    year, now, min, cap, rule, past: [], items, unknown: all.filter((x) => x.price === null), used, up: used - keep, keep, load: used / cap, left: cap - used,
    // 提過越多天的越前面，一樣多就看誰先想到
    wish: recs(raw.wish).map((o): SeaWish => ({ id: str(o.id), t: str(o.t), price: pos(o.price), said: joyOf(o.said) })).filter((x) => x.id && x.t && x.said.length > 0)
      .sort((a, b) => b.said.length - a.said.length || a.said[0]!.d.localeCompare(b.said[0]!.d)),
  }
}

/** 現在買下去，今年的水位會到幾成；沒寫價格就不知道 */
export const loadWith = (S: SeaSpend, w: SeaWish): number | null => (w.price === null ? null : (S.used + w.price) / S.cap)

/** 到今天大約繳了幾期：從下單的下個月算起，只是推算 */
export function paidParts(x: SpendItem, now: string): number {
  if (!x.parts || !DAY.test(now)) return x.parts ? 0 : 1
  const m = (Number(now.slice(0, 4)) - Number(x.d.slice(0, 4))) * 12 + Number(now.slice(5, 7)) - Number(x.d.slice(5, 7))
  return Math.max(0, Math.min(x.parts, m))
}

/** 最後一期落在哪個月（下單的下個月起繳，跟 paidParts 同一個算法）："2028-01" */
export function lastPart(x: { d: string; parts?: number }): string {
  const m = +x.d.slice(0, 4) * 12 + +x.d.slice(5, 7) - 1 + (x.parts ?? 0)
  return `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`
}
