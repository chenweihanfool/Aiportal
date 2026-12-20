// 知識頁「工作手冊」的純邏輯（F3 首頁、F4 題目頁）。不碰 React／DOM／網路：今天日期、閱讀紀錄一律由參數傳入。
import type { GraphIndex } from './graphInsights'
import { buildDesk, diffDays, topicsForCase, type StatusOverrides } from './dossierDeskModel'
import type { CheckStore, Topic } from './knowledgeViewModel'

const DATE_RE = /^\d{4}-\d{2}-\d{2}/
const COVER_DAYS = 14
const STALE_MIN_DOCS = 10
const MATURITY_FULL_DOCS = 20
const CASES_USING_MAX = 6
const CASES_PER_CASE = 3

/** newSources／claimsAdded 取自 growth 最新一筆（實機寫法「第 1 版：新增 11 個來源（…）；條目 +22 ／改 0 ／退 0」）；
 *  decisions／pitfalls 為舊寫法相容，實機頁面的判斷點與坑數由畫面直接數 parsed。 */
export interface CoverGrowth { decisions?: number; pitfalls?: number; newSources?: number; claimsAdded?: number; sources: number }
export interface Cover { topic: Topic; mode: 'grown' | 'stale'; growth: CoverGrowth }

const day = (s: string | null | undefined): string => (s && DATE_RE.test(s) ? s.slice(0, 10) : '')

/** 成長紀錄文字抓數字：「判斷點 4」「新增 4 個判斷點」「判斷點+4」「4 個坑」「坑 +3」。抓不到回 undefined。 */
export function pickGrowthCount(text: string, label: '判斷點' | '坑'): number | undefined {
  const lab = label === '坑' ? '(?:踩過的)?坑' : '判斷點'
  const before = new RegExp(`(?:(\\d+)\\s*(?:個|條|則|項)\\s*|新增\\s*(\\d+)\\s*)${lab}`)
  const after = new RegExp(`${lab}\\s*(?:[+＋:：×x*]\\s*)?(\\d+)`)
  const m = before.exec(text) ?? after.exec(text)
  return m ? Number(m[1] ?? m[2]) : undefined
}

function growthOf(t: Topic): CoverGrowth {
  const latest = [...t.growth].sort((a, b) => b.date.localeCompare(a.date))[0]
  const out: CoverGrowth = { sources: t.docs }
  if (latest) {
    const d = pickGrowthCount(latest.text, '判斷點')
    const p = pickGrowthCount(latest.text, '坑')
    if (d !== undefined) out.decisions = d
    if (p !== undefined) out.pitfalls = p
    const ns = /新增\s*(\d+)\s*個?來源/.exec(latest.text)
    if (ns) out.newSources = Number(ns[1])
    const ca = /條目\s*[+＋]\s*(\d+)/.exec(latest.text)
    if (ca) out.claimsAdded = Number(ca[1])
  }
  return out
}

/** 閱讀紀錄：id → 最後閱讀日（YYYY-MM-DD） */
export type ReadMap = ReadonlyMap<string, string>

/** 封面：最近 14 天長出新頁的題目；沒有就退到最久沒看的高熟度題目；都沒有回 null */
export function coverTopic(topics: Topic[], today: string, readMap: ReadMap): Cover | null {
  const grown = topics
    .filter((t) => {
      const u = day(t.updated)
      if (!u || t.newDocs <= 0) return false
      const d = diffDays(today, u)
      return d >= 0 && d <= COVER_DAYS
    })
    .sort((a, b) => day(b.updated).localeCompare(day(a.updated)) || b.newDocs - a.newDocs || a.name.localeCompare(b.name))[0]
  if (grown) return { topic: grown, mode: 'grown', growth: growthOf(grown) }
  const stale = topics
    .filter((t) => t.docs >= STALE_MIN_DOCS)
    .sort((a, b) => (readMap.get(a.id) ?? '').localeCompare(readMap.get(b.id) ?? '') || b.docs - a.docs || a.name.localeCompare(b.name))[0]
  return stale ? { topic: stale, mode: 'stale', growth: { sources: stale.docs } } : null
}

export type Badge = 'updated' | 'unread' | null

/** 沒讀過＝沒看過；讀過但題目更新日晚於讀過日＝有更新 */
export function badgeOf(topic: Topic, readMap: ReadMap): Badge {
  const r = readMap.get(topic.id)
  if (r === undefined) return 'unread'
  const u = day(topic.updated)
  return u && u > r ? 'updated' : null
}

export interface Book { topic: Topic; maturity: number; badge: Badge }
export interface Shelf { name: string; books: Book[] }

/** 書架：依 path[0] 分組（沒有＝未分類），題數多的在前；組內 updated 新到舊 */
export function handbookShelves(topics: Topic[], readMap: ReadMap = new Map()): Shelf[] {
  const by = new Map<string, Topic[]>()
  for (const t of topics) {
    const k = t.path[0] || '未分類'
    const arr = by.get(k)
    if (arr) arr.push(t)
    else by.set(k, [t])
  }
  return [...by.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([name, list]) => ({
      name,
      books: [...list]
        .sort((a, b) => day(b.updated).localeCompare(day(a.updated)) || a.name.localeCompare(b.name))
        .map((topic) => ({ topic, maturity: Math.min(1, topic.docs / MATURITY_FULL_DOCS), badge: badgeOf(topic, readMap) })),
    }))
}

/** 手上的案子用得到的知識：在動案件（不含系統類）→ 每案前 3 題 → 依案件順序攤平、題目去重，最多 6 */
export function casesUsing(index: GraphIndex, topics: Topic[], today: string, overrides: StatusOverrides = new Map()): Array<{ topic: Topic; caseName: string }> {
  const desk = buildDesk(index, topics, { today, lastVisit: null, overrides })
  const seen = new Set<string>()
  const out: Array<{ topic: Topic; caseName: string }> = []
  for (const c of desk.moving) {
    for (const r of topicsForCase(topics, c.name, CASES_PER_CASE)) {
      if (seen.has(r.topic.id)) continue
      seen.add(r.topic.id)
      out.push({ topic: r.topic, caseName: c.name })
      if (out.length >= CASES_USING_MAX) return out
    }
  }
  return out
}

const stripIf = (s: string): string => s.trim().replace(/^(?:如果|若)\s*/, '').trim()

/** 決策句拆成「如果 q → 就 then」：先以第一個 → 或 ->，再以第一個 ：或 :，都沒有 q＝全文 */
export function splitDecision(text: string): { q: string; then: string } {
  const t = text.trim()
  const arrow = /→|->/.exec(t)
  if (arrow) return { q: stripIf(t.slice(0, arrow.index)), then: t.slice(arrow.index + arrow[0].length).trim().replace(/^就\s*/, '') }
  const colon = /[：:]/.exec(t)
  if (colon) return { q: stripIf(t.slice(0, colon.index)), then: t.slice(colon.index + 1).trim().replace(/^就\s*/, '') }
  return { q: stripIf(t), then: '' }
}

/** 常見誤解拆成「以為 wrong → 其實 right」 */
export function splitMyth(text: string): { wrong: string; right: string } {
  const t = text.trim()
  const m = /→|其實/.exec(t)
  const stripThink = (s: string) => s.trim().replace(/^以為\s*/, '').replace(/[，,；;。\s]+$/, '').trim()
  if (!m) return { wrong: stripThink(t), right: '' }
  return { wrong: stripThink(t.slice(0, m.index)), right: t.slice(m.index + m[0].length).trim().replace(/^[，,：:]\s*/, '') }
}

export const readKey = (id: string): string => `kn.read.${id}`

/** 讀每題的最後閱讀日；store 為 null／壞值／丟例外都略過 */
export function loadReadMap(storage: CheckStore | null | undefined, ids: readonly string[]): Map<string, string> {
  const m = new Map<string, string>()
  if (!storage) return m
  for (const id of ids) {
    try {
      const v = storage.getItem(readKey(id))
      if (v && DATE_RE.test(v)) m.set(id, v.slice(0, 10))
    } catch { /* 讀不到就當沒看過 */ }
  }
  return m
}

export function markRead(storage: CheckStore | null | undefined, id: string, today: string): void {
  if (!storage) return
  try { storage.setItem(readKey(id), today) } catch { /* 寫不進去就算了 */ }
}
