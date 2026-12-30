// 東西與地方（第四批）：把關係圖、知識頁、報告庫、幸福指數歷史、目標轉成海上的樣子。純函式，不發請求。
// 對不到真資料的一律不給，由畫面決定不畫；不補字、不猜。
import type { CaseStatusRow } from '../caseStatusApi'
import { DIMENSIONS } from '../dimensions'
import { caseNowSentence, clipText, diffDays, isClosed, topicsForCase } from '../dossierDeskModel'
import { plainWikilinks } from '../dossier'
import type { FoodPlace } from '../foodMap'
import { evidenceId, pendingProposalsForGoal, sortGoals, withoutWrong, type Goal, type GoalAiFeed, type GoalVerdict } from '../goalsModel'
import type { GraphIndex } from '../graphInsights'
import type { ThingDims } from '../horizonModel'
import { overlay, isWrongNow, type PendingItem } from '../knowledgeCorrections'
import { bulletId, displayOf, matchClaims, parseBody, type Bullet, type BulletSection, type Topic, type TopicDiagram } from '../knowledgeViewModel'
import { isSelf } from '../selfModel'
import { reportFileHref, type ReportCatalogItem } from '../statusAsideModel'
import type { Trip } from '../tripsApi'
import { dimensionsYear, hhiYear, placesYear, type HistoryDay } from '../yearReviewModel'

export type SeaCaseState = 'moving' | 'again' | 'cold' | 'closed'
export interface SeaCaseEvent { id: string; d: string; t: string; who: string[]; dims: string[] }
export interface SeaCase { id: string; name: string; state: SeaCaseState; now: string; stars: string[]; ev: SeaCaseEvent[]; n: number; undated: number; first: string; last: string; who: Array<{ id: string; n: number }> }
export type SeaPartKind = 'step' | 'judge' | 'pit' | 'law' | 'ask'
/** id＝句子帳本的編號；沒有帳本的句子不能回報 */
export interface SeaPart { k: SeaPartKind; t: string; id?: string; wrong?: boolean; /** 憑哪幾份來源（從 1 起算） */ src?: number[]; /** 規定跟著哪一句走 */ by?: string; /** 剛改寫、還沒收進知識庫的字 */ now?: string; /** 自己剛補的一句 */ mine?: boolean; /** 這一步用到的範本 */ file?: string; tpl?: string }
export interface SeaSource { id: string; type: string; title: string; date?: string; month?: string; case?: string }
export interface SeaChartNode { id: string; label: string; phase: number; lane: number; shape: 'step' | 'decision'; pitfall: boolean; unknown: boolean; sub: string; src: number[] }
export interface SeaChart { name: string; lanes: string[]; phases: string[]; nodes: SeaChartNode[]; edges: Array<{ from: string; to: string; label: string; back: boolean }> }
export interface SeaKnow { parts: SeaPart[]; more: Array<{ t: string; say: string[] }>; cases: string[]; src: SeaSource[]; grow: Array<{ date: string; text: string }>; chart?: SeaChart }
export interface SeaMeet { id: string; d: string; t: string; case: string; with: string[] }
export interface SeaReportFile { id: string; d: string; t: string; say: string; proj: string; href: string }
export interface SeaYear {
  y: number; avg: number; n: number; daily: Array<number | null>; months: Array<number | null>
  hi: [string, number]; lo: [string, number]; dims: Array<{ t: string; v: number }>
  trips: Array<[string, string, number]>; food: number; spots: number
}
export interface SeaWayEvent { id: string; d: string; t: string; way: 'to' | 'away'; dim: string | null; from?: string }
export interface SeaWay { code: string; t: string; detail: string; say: string; sayD: string; ev: SeaWayEvent[]; ask: Array<{ id: string; t: string; why: string; ref?: string }>; since: string; past: Array<{ d: string; t: string }>; /** link＝後端的編號，拿掉時要用 */ ties: Array<{ ref: string; link: number }> }
export interface SeaPastGoal { code: string; t: string; status: 'done' | 'paused' | 'dropped'; d: string; days: number; detail: string }
/** 一個判斷用過的一次；quote 一定是原文 */
export interface SeaUseStep { id: string; d: string; case: string; ev: string; role: string; t: string; met: string; chose: string; got: string; gotS: string; off: string; quote: string; from: string; guess: boolean; stop: string; hand: boolean }
export interface SeaUse { id: string; t: string; s: string; rule: string; why: string; star: string; steps: SeaUseStep[]; next: SeaUseStep[] }
export interface SeaThings {
  /** 判斷：從哪來、用在哪、接下來 */
  uses?: SeaUse[]
  cases?: SeaCase[]
  /** 做法星的內容，照題目編號 */
  know?: Record<string, SeaKnow>
  /** 每個人的往來，照人名 */
  meet?: Record<string, SeaMeet[]>
  reports?: SeaReportFile[]
  years?: SeaYear[]
  way?: SeaWay[]
  goalsPast?: SeaPastGoal[]
}

const ISO = /^\d{4}-\d{2}-\d{2}$/
/** 跟卷宗同一把尺：結案後 14 天內又有動靜＝又動了；沒結案、超過 60 天沒動＝停很久 */
const AGAIN_DAYS = 14, COLD_DAYS = 60
const dimKeys = (dims: ThingDims | null, id: string): string[] =>
  (dims?.get(`event:${id}`)?.dims ?? []).map((i) => DIMENSIONS[i]?.key).filter((k): k is NonNullable<typeof k> => !!k)
const others = (index: GraphIndex, id: string): string[] =>
  [...new Set((index.eventParticipants.get(id) ?? []).map((p) => p.person))].filter((p) => p && !isSelf(p))
const newest = (a: { d: string; id: string }, b: { d: string; id: string }) => b.d.localeCompare(a.d) || b.id.localeCompare(a.id)

export function casesOf(index: GraphIndex, topics: readonly Topic[], status: readonly CaseStatusRow[], dims: ThingDims | null, today: string): SeaCase[] {
  const over = new Map(status.map((r) => [r.caseName, r.status]))
  const kept = new Map(status.filter((r) => r.status === 'active').map((r) => [r.caseName, (r.createdAt || '').slice(0, 10)]))
  const out: SeaCase[] = []
  for (const [name, ids] of index.caseEvents) {
    const all = [...new Set(ids)].map((id) => index.eventById.get(id)).filter((e): e is NonNullable<typeof e> => !!e)
    // 沒有日期、或日期還沒到的事放不上航跡：件數另外講
    const ev = all.filter((e) => ISO.test(e.date) && e.date <= today)
      .map((e): SeaCaseEvent => ({ id: e.id, d: e.date, t: e.title, who: others(index, e.id), dims: dimKeys(dims, e.id) })).sort(newest)
    if (!ev.length) continue
    const last = ev[0]!.d, closed = isClosed(index, name, over), age = diffDays(today, last), keep = kept.get(name) ?? ''
    const quiet = keep > last ? diffDays(today, keep) : age
    const who = new Map<string, number>()
    for (const e of ev) for (const p of e.who) who.set(p, (who.get(p) ?? 0) + 1)
    out.push({
      id: name, name, state: closed ? (age <= AGAIN_DAYS ? 'again' : 'closed') : quiet > COLD_DAYS ? 'cold' : 'moving',
      now: clipText(caseNowSentence(index, name), 160),
      stars: topicsForCase([...topics], name, 3).map((x) => x.topic.id),
      ev, n: ev.length, undated: all.length - ev.length, first: ev[ev.length - 1]!.d, last,
      who: [...who].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n || a.id.localeCompare(b.id)).slice(0, 6),
    })
  }
  return out.sort((a, b) => b.last.localeCompare(a.last) || a.name.localeCompare(b.name))
}

export function meetOf(index: GraphIndex, people: readonly string[], today: string): Record<string, SeaMeet[]> {
  const out: Record<string, SeaMeet[]> = {}
  for (const name of people) {
    const L = [...(index.personEvents.get(name) ?? [])].map((id) => index.eventById.get(id))
      .filter((e): e is NonNullable<typeof e> => !!e && ISO.test(e.date) && e.date <= today)
      .map((e): SeaMeet => ({ id: e.id, d: e.date, t: e.title, case: e.case ?? '', with: others(index, e.id).filter((p) => p !== name) })).sort(newest)
    if (L.length) out[name] = L
  }
  return out
}

export function knowOf(topic: Topic, pending: readonly PendingItem[] = []): SeaKnow | null {
  if (!topic.body) return null
  const p = parseBody(topic.body), claims = topic.claims ?? [], hit = matchClaims(p, claims)
  const soon = overlay(claims, pending.filter((x) => x.topicId === topic.id)).byClaim, parts: SeaPart[] = []
  const put = (k: SeaPartKind, sec: BulletSection, L: readonly Bullet[], say?: (b: Bullet) => string) => L.forEach((b, i) => {
    const c = hit.get(bulletId(sec, i)), entry = c ? soon.get(c.id) : undefined, wrong = !!c && isWrongNow(c, entry), t = (say?.(b) || displayOf(b, c).text).replace(/~~/g, '').trim()
    const now = entry?.kind === 'fix' ? entry.text : null, src = b.refs.filter((n) => n >= 1 && n <= topic.sources.length), doc = c ? topic.steps?.find((s) => s.claim === c.id)?.docs[0] : undefined
    if (t) parts.push({ k, t, ...(c ? { id: c.id } : {}), ...(wrong ? { wrong } : {}), ...(src.length ? { src } : {}), ...(now ? { now } : {}), ...(doc ? { file: doc.family, tpl: doc.templateId } : {}) })
  })
  put('step', 'steps', p.steps); if (!p.steps.length) put('step', 'how', p.how)
  put('judge', 'decisions', p.decisions, (b) => (b.when && b.then ? `如果${b.when}，就${b.then}` : ''))
  put('judge', 'myths', p.myths, (b) => (b.myth && b.truth ? `以為${b.myth}，其實${b.truth}` : ''))
  put('pit', 'pitfalls', p.pitfalls, (b) => (b.trap && b.avoid ? `${b.trap}：${b.avoid}` : '')); put('pit', 'caution', p.caution)
  put('ask', 'unknown', p.unknown)
  const laws = new Set<string>()
  for (const s of topic.steps ?? []) for (const r of s.why.rules) { const t = [r.article, r.text].filter(Boolean).join('　').trim(); if (t && !laws.has(t)) { laws.add(t); parts.push({ k: 'law', t, ...(s.claim ? { by: s.claim } : {}) }) } }
  const more = ([['為什麼', p.why], ['在做什麼', p.what], ['先準備', p.prep], ['實例', p.examples], ...(p.steps.length ? [['怎麼做的補充', p.how] as const] : [])] as ReadonlyArray<readonly [string, readonly Bullet[]]>)
    .filter(([, L]) => L.length).map(([t, L]) => ({ t, say: L.map((b) => b.text.replace(/~~/g, '')) }))
  if (!parts.length && !more.length) return null
  const chart = chartOf(topic.diagram)
  return {
    parts, more, cases: [...new Set(topic.sources.map((s) => s.case).filter((c): c is string => !!c))],
    src: topic.sources.map((s) => ({ id: s.id, type: s.type ?? 'other', title: s.title, ...(s.date ? { date: s.date } : {}), ...(s.month ? { month: s.month.replace('-', '/') } : {}), ...(s.case ? { case: s.case } : {}) })),
    grow: topic.growth.filter((g) => ISO.test(g.date)).map((g) => ({ date: g.date, text: g.text })).sort((a, b) => b.date.localeCompare(a.date)),
    ...(chart ? { chart } : {}),
  }
}

/** 三種圖解都排成同一種走法：左到右是先後，上下是誰做／哪一條線 */
export function chartOf(d: TopicDiagram | null | undefined): SeaChart | null {
  if (!d) return null
  const node = (n: { id: string; label: string; sub?: string; note?: string; src: number[]; unknown?: boolean }, phase: number, lane: number, o: Partial<SeaChartNode> = {}): SeaChartNode =>
    ({ id: n.id, label: n.label, phase, lane, shape: 'step', pitfall: false, unknown: !!n.unknown, sub: [n.sub, n.note].filter(Boolean).join('\n'), src: n.src, ...o })
  if (d.type === 'flow') {
    return d.nodes.length ? { name: '流程', lanes: d.lanes, phases: d.phases, nodes: d.nodes.map((n) => node(n, n.phase, n.lane, { shape: n.shape, pitfall: !!n.pitfall })), edges: d.edges.map((e) => ({ from: e.from, to: e.to, label: e.label ?? '', back: !!e.back })) } : null
  }
  if (d.type === 'map') {
    const cols = [d.observations, d.frameworks, d.judgments]
    return cols.some((c) => c.length) ? { name: '想法怎麼連起來', lanes: Array.from({ length: Math.max(...cols.map((c) => c.length)) }, () => ''), phases: ['看到的', '怎麼想', '所以'], nodes: cols.flatMap((c, p) => c.map((n, i) => node(n, p, i))), edges: d.links.map((l) => ({ from: l.from, to: l.to, label: '', back: false })) } : null
  }
  if (!d.items.length) return null
  // 時間線：照日期切成最多六段，每段的字是那一段從哪天開始
  const L = [...d.items].sort((a, b) => a.date.localeCompare(b.date)), n = Math.min(6, L.length), per = L.length / n, at = (i: number) => Math.min(n - 1, Math.floor(i / per)), lanes = d.tracks.map((t) => t.label), last = new Map<string, string>(), edges: SeaChart['edges'] = []
  const nodes = L.map((x, i) => {
    const id = `t${i}`, prev = last.get(x.track); if (prev) edges.push({ from: prev, to: id, label: '', back: false }); last.set(x.track, id)
    return node({ ...x, id, sub: [x.end ? `${x.date} 到 ${x.end}` : x.date, x.sub].filter(Boolean).join('　') }, at(i), Math.max(0, d.tracks.findIndex((t) => t.id === x.track)))
  })
  return { name: '一路走來', lanes, phases: Array.from({ length: n }, (_, p) => L[L.findIndex((_x, i) => at(i) === p)]!.date), nodes, edges }
}

export const reportsOf = (items: readonly ReportCatalogItem[], base: string): SeaReportFile[] =>
  items.filter((r) => ISO.test(r.date.slice(0, 10))).map((r) => ({ id: r.path, d: r.date.slice(0, 10), t: r.title, say: r.summary, proj: r.project, href: reportFileHref(base, r.path) })).sort(newest)

const daysIn = (y: number) => (new Date(Date.UTC(y, 1, 29)).getUTCMonth() === 1 ? 366 : 365)
/** 年輪：跟年度回顧同一套算法（同一年有新公式就不混舊公式） */
export function yearsOf(history: readonly HistoryDay[], trips: readonly Trip[], places: readonly FoodPlace[]): SeaYear[] {
  const out: SeaYear[] = []
  for (const y of [...new Set(history.map((h) => +h.date.slice(0, 4)).filter((v) => v > 2000))].sort((a, b) => b - a)) {
    const s = hhiYear(history, y)
    if (s.avg === null || !s.best || !s.worst) continue
    const daily = new Array<number | null>(daysIn(y)).fill(null), rows = history.filter((h) => h.date.startsWith(`${y}-`) && Number.isFinite(h.displayedScore))
    const same = rows.some((h) => h.formula !== 'legacy') ? rows.filter((h) => h.formula !== 'legacy') : rows
    for (const h of same) { const i = diffDays(h.date.slice(0, 10), `${y}-01-01`); if (i >= 0 && i < daily.length) daily[i] = h.displayedScore }
    const at = placesYear(places, y)
    out.push({
      y, avg: s.avg, n: s.count, daily, months: s.months.map((m) => m.avg), hi: [s.best.date, Math.round(s.best.value)], lo: [s.worst.date, Math.round(s.worst.value)],
      dims: dimensionsYear(same, y).filter((d) => d.avg !== null).map((d) => ({ t: d.label, v: Math.round(d.avg!) })),
      trips: trips.filter((t) => t.status !== 'planned' && t.start.startsWith(`${y}-`)).sort((a, b) => a.start.localeCompare(b.start)).map((t) => [t.name, t.start, Math.max(1, diffDays(t.end, t.start) + 1)]),
      food: at.food, spots: at.visited - at.food,
    })
  }
  return out
}

/** 目標：只畫進行中的；你說過「不是這樣」的依據不再出現 */
export function wayOf(goals: readonly Goal[], feed: GoalAiFeed | null, verdicts: readonly GoalVerdict[], today: string): SeaWay[] {
  const no = new Set(verdicts.filter((v) => v.verdict === 'no').map((v) => v.proposalId)), judged = new Set(verdicts.map((v) => v.proposalId)), ai = withoutWrong(feed, no)
  return sortGoals(goals).filter((g) => g.status === 'active').map((g) => {
    const e = ai?.goals.find((x) => x.code === g.code)
    return {
      code: g.code, t: g.title, detail: g.detail ?? '', say: e?.conclusion?.text ?? '', sayD: e?.conclusion?.date ?? '',
      ev: (e?.evidence ?? []).filter((x) => ISO.test(x.date) && x.date <= today).map((x): SeaWayEvent => ({
        id: evidenceId(g.code, x), d: x.date, t: x.text, way: x.stance === 'aligned' ? 'to' : 'away', dim: x.dim,
        ...(x.ref && (x.source === 'idea' || x.source === 'insight') ? { from: `${x.source === 'idea' ? 'ideas' : 'heart'}/${x.ref}` } : {}),
      })).sort(newest),
      since: ([...g.titleHistory].map((h) => h.createdAt).sort().pop() || g.createdAt).slice(0, 10),
      past: pastTitles(g),
      ties: g.links.map((l) => ({ ref: `${l.kind === 'idea' ? 'ideas' : 'heart'}/${l.ref}`, link: l.id })),
      ask: pendingProposalsForGoal(g.code, feed, judged).map((p) => (p.type === 'retitle' ? { id: p.id, t: `改寫成「${p.text}」`, why: p.why } : { id: p.id, t: '這也是它的根據', why: p.why, ref: `${p.kind === 'idea' ? 'ideas' : 'heart'}/${p.ref}` })),
    }
  })
}

/** 以前的說法：現在這句不算，新的在前 */
const pastTitles = (g: Goal): Array<{ d: string; t: string }> =>
  [...g.titleHistory].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).filter((h, i) => !(i === 0 && h.title === g.title)).map((h) => ({ d: h.createdAt.slice(0, 10), t: h.title }))

export const pastGoalsOf = (goals: readonly Goal[]): SeaPastGoal[] =>
  goals.filter((g) => g.status !== 'active').map((g) => ({ code: g.code, t: g.title, status: g.status as SeaPastGoal['status'], d: g.updatedAt.slice(0, 10), days: Math.max(1, diffDays(g.updatedAt.slice(0, 10), g.createdAt.slice(0, 10)) + 1), detail: g.detail ?? '' }))
    .sort((a, b) => b.d.localeCompare(a.d))

/** 事件頁的正文 → 看得懂的幾行：去掉標題、欄位、連結符號與出處那一節 */
export function seaSay(md: string): string {
  const out: string[] = []
  let skip = false
  for (const line of md.replace(/^---\n[\s\S]*?\n---\n/, '').split(/\r?\n/)) {
    const h = /^#{1,6}\s+(.*)$/.exec(line)
    if (h) { skip = /來源|出處|相關|關聯|參與|物件|概念|方法|備註|更新紀錄|see also/i.test(h[1]!); continue }
    if (skip) continue
    const t = plainWikilinks(line).replace(/^\s*(?:[-*+>]|\d+[.)])\s+/, '').replace(/\*\*|__|`|~~/g, '').trim()
    if (t && !/^[-=|\s]+$/.test(t)) out.push(t)
  }
  return clipText(out.join('\n'), 600)
}
