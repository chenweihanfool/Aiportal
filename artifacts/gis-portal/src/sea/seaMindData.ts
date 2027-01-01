// 念頭資料整理（純函式）：把心得、判準、人生觀、編織、想法碰撞、主動推播、明日報告、思想脈絡與想法庫
// 整理成引擎讀的形狀。不碰 DOM、不發請求；不把每輪會變的時間戳（computedAt／generatedAt／receivedAt 等）帶進 life。
import type { IdeaItem, IdeasData, IdeaStatus } from '../boardApi'
import { pickBrief, type Report } from '../briefView'
import { foldAccepts, isAccepted, isRetired, type Collision } from '../collide'
import type { Insight, InsightData, InsightRelation } from '../insightModel'
import { foldVerdicts, verdictOf, type VerdictRow, type WeavePayload } from '../insightWeaveModel'
import type { ViewVerdictRow } from '../lifeViewApi'
import type { LifeViewsPayload } from '../lifeViewModel'
import type { Principle, PrinciplePayload } from '../principleModel'
import { foldLinkVerdicts, KIND_LABEL, linkState, type IdeaMapData } from '../ideaMap'
import { AUDIENCE_LABEL, claimStates, effortFinding, originFinding, repoFindings, type ThoughtPayload, type VerdictRow as ClaimRow } from '../thoughtModel'
import type { NudgeMatch, TopicNudges } from '../topicNudges'
import type {
  SeaHeart,
  SeaHeartBridge,
  SeaHeartFace,
  SeaHeartInsight,
  SeaHeartPull,
  SeaHeartRound,
  SeaHeartRule,
  SeaIdea,
  SeaInsightRel,
  SeaMaybe,
  SeaMove,
  SeaMovePage,
  SeaNudge,
  SeaReport,
  SeaReturn,
} from './seaData'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const IDEA_ID_RE = /^IDEA-\d{4,}$/
const DAY_MS = 86_400_000
const ACCEPTED_KEEP_DAYS = 30

const REL_MAP: Record<InsightRelation, SeaInsightRel> = {
  new: '新想法',
  reinforce: '強化',
  refine: '修正',
  overturn: '推翻',
}

const STAGE_ZH: Record<IdeaStatus, string> = {
  new: '候選',
  evaluating: '候選',
  doing: '聚焦',
  done: '已完成',
  shelved: '封存',
  dropped: '放棄',
  absorbed: '併入別的想法',
}

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`)
  const b = Date.parse(`${toIso}T00:00:00Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN
  return Math.round((b - a) / DAY_MS)
}

function sortRounds(rounds: ReadonlyArray<{ date: string; act: string; text: string; why: string }>): SeaHeartRound[] {
  const sorted = rounds
    .filter((r) => typeof r.date === 'string' && r.date !== '')
    .map((r, i) => ({ r, i }))
    .sort((a, b) => a.r.date.localeCompare(b.r.date) || a.i - b.i)
    .map(({ r }): SeaHeartRound => ({ date: r.date, act: r.act, text: r.text, why: r.why }))
  const worded = sorted.filter((r) => r.text !== '')
  return worded.length > 0 ? worded : sorted
}

/**
 * 每則心得歸哪條判準：
 * 1. 先看各條判準的 rounds[].ev（新的輪次日期優先；同日則依原順序）
 * 2. 再看 bridge.ev
 * 3. 再看 tension.ev
 * 一則只歸一條；都沒有就不給。
 */
function assignInsightRules(items: readonly Principle[]): Map<string, string> {
  // tier: 2 = rounds, 1 = bridge, 0 = tension
  const best = new Map<string, { ruleId: string; tier: number; date: string; order: number }>()
  const consider = (insId: string, ruleId: string, tier: number, date: string, order: number) => {
    if (!insId) return
    const cur = best.get(insId)
    if (!cur) {
      best.set(insId, { ruleId, tier, date, order })
      return
    }
    if (tier > cur.tier) {
      best.set(insId, { ruleId, tier, date, order })
      return
    }
    if (tier === cur.tier) {
      if (date > cur.date || (date === cur.date && order < cur.order)) {
        best.set(insId, { ruleId, tier, date, order })
      }
    }
  }
  items.forEach((p, order) => {
    for (const r of p.rounds) {
      for (const id of r.ev) consider(id, p.id, 2, r.date, order)
    }
    for (const id of p.bridge.ev) consider(id, p.id, 1, '', order)
    for (const id of p.tension.ev) consider(id, p.id, 0, '', order)
  })
  return new Map([...best.entries()].map(([insId, v]) => [insId, v.ruleId]))
}

function insightIdeaId(ins: Insight): string | undefined {
  const list = ins.links?.ideas ?? []
  const mentioned = list.find((x) => x.mentioned && IDEA_ID_RE.test(x.id))
  if (mentioned) return mentioned.id
  const any = list.find((x) => IDEA_ID_RE.test(x.id))
  return any?.id
}

export interface HeartInput {
  insights: InsightData | null
  principles: PrinciplePayload | null
  views: LifeViewsPayload | null
  weave: WeavePayload | null
  verdicts?: readonly VerdictRow[] | null
  viewVotes?: readonly ViewVerdictRow[] | null
}

/** 心得星空（人生觀、判準、心得、橋、拉扯）；全空時回 null */
export function heartOf({ insights, principles, views, weave, verdicts, viewVotes }: HeartInput): SeaHeart | null {
  const rawRules = principles?.items ?? []
  const rawFaces = views?.faces ?? []
  const rawInsights = insights?.insights ?? []
  if (rawRules.length === 0 && rawFaces.length === 0 && rawInsights.length === 0) return null

  const rules: SeaHeartRule[] = rawRules.map((p): SeaHeartRule => ({
    id: p.id,
    name: p.name,
    text: p.text,
    use: p.use,
    bridge: p.bridge.text,
    tension: p.tension.text,
    rounds: sortRounds(p.rounds),
  }))
  const ruleIds = new Set(rules.map((r) => r.id))

  const voted = new Map((viewVotes ?? []).map((v) => [`${v.faceId}/${v.proposalId}`, v.verdict]))
  const faces: SeaHeartFace[] = rawFaces.map((f): SeaHeartFace => ({
    id: f.id,
    name: f.name,
    sub: f.sub,
    claim: f.claim,
    principles: f.principles.map((p) => p.id).filter((id) => ruleIds.has(id)),
    tension: f.tension.text
      ? { ...(f.tension.title ? { title: f.tension.title } : {}), text: f.tension.text }
      : null,
    rounds: sortRounds(f.rounds),
    proposal: f.proposal
      ? {
          id: f.proposal.id, text: f.proposal.text, why: f.proposal.why,
          ...(f.proposal.tension?.text ? { tension: f.proposal.tension.text } : {}),
          ...(voted.has(`${f.id}/${f.proposal.id}`) ? { v: voted.get(`${f.id}/${f.proposal.id}`)! } : {}),
        }
      : null,
  }))

  const ruleOf = assignInsightRules(rawRules)
  const seaInsights: SeaHeartInsight[] = rawInsights
    .filter((ins) => ins.id !== '' && ISO_DATE.test(ins.date) && ins.text !== '')
    .map((ins): SeaHeartInsight => {
      const rule = ruleOf.get(ins.id)
      const idea = insightIdeaId(ins)
      const w = ins.evidence ?? ''
      return {
        id: ins.id,
        d: ins.date,
        t: ins.text,
        w,
        rel: REL_MAP[ins.relation] ?? '新想法',
        ...(rule ? { rule } : {}),
        ...(idea ? { idea } : {}),
        ...(ins.parent ? { after: ins.parent } : {}),
        ...(ins.time ? { tm: ins.time } : {}),
        ...(ins.links.people.length > 0 ? { who: ins.links.people.flatMap((p) => [...new Set([p.id, p.dossier ?? p.name])]) } : {}),
      }
    })
  const insIds = new Set(seaInsights.map((i) => i.id))
  const verdictMap = foldVerdicts(verdicts ?? [])

  const bridges: SeaHeartBridge[] = []
  for (const b of weave?.bridges ?? []) {
    const v = verdictOf(verdictMap, b)
    if (v === 'no') continue
    const seen = new Set<string>()
    const ends: string[] = []
    for (const end of b.ends) {
      const first = end.evidence.find((x) => insIds.has(x) && !seen.has(x))
      if (first) {
        seen.add(first)
        ends.push(first)
      }
    }
    if (ends.length < 2) continue
    bridges.push({ id: b.id, title: b.title, text: b.text, ends, since: b.since, ...(v === 'ok' ? { ok: true } : {}) })
  }

  const pulls: SeaHeartPull[] = []
  for (const t of weave?.tensions ?? []) {
    const v = verdictOf(verdictMap, t)
    if (v === 'no') continue
    const seen = new Set<string>()
    const ends: string[] = []
    for (const m of t.members) {
      if (insIds.has(m) && !seen.has(m)) {
        seen.add(m)
        ends.push(m)
      }
    }
    if (ends.length < 2) continue
    pulls.push({ id: t.id, text: t.text, ends, since: t.since, ...(v === 'ok' ? { ok: true } : {}) })
  }

  return { faces, rules, insights: seaInsights, bridges, pulls }
}

/** 可能的想法：濾掉已下架與被否決的；已收下的保留最近 30 天 */
export function maybesOf(
  collisions: readonly Collision[] | null,
  verdicts: readonly VerdictRow[] | null,
  today: string,
): SeaMaybe[] {
  if (!collisions || collisions.length === 0) return []
  const accepts = foldAccepts(verdicts ?? [])
  const folded = foldVerdicts(verdicts ?? [])
  const out: SeaMaybe[] = []
  for (const c of collisions) {
    if (folded.get(c.id) === 'no') continue
    const accepted = isAccepted(accepts, c)
    if (accepted) {
      const refDate = c.resurfaced?.at && c.resurfaced.at > c.since ? c.resurfaced.at : c.since
      const age = daysBetween(refDate, today)
      if (Number.isFinite(age) && age > ACCEPTED_KEEP_DAYS) continue
    } else if (isRetired(c, today)) {
      continue
    }
    const ideaId = c.ideaId ?? (IDEA_ID_RE.test(c.source) ? c.source : undefined)
    const kb = c.kb.name
      ? {
          name: c.kb.name,
          ...(c.kb.quote ? { quote: c.kb.quote } : {}),
          ...(c.kb.excerpt ? { excerpt: c.kb.excerpt } : {}),
          ...(c.kb.topic ? { topicId: c.kb.topic } : {}),
        }
      : undefined
    out.push({
      id: c.id,
      title: c.title,
      why: c.why,
      idea: c.idea,
      step: c.step,
      risk: c.risk,
      since: c.since,
      accepted,
      ...(ideaId ? { ideaId } : {}),
      ...(c.insight.id ? { ins: c.insight.id } : {}),
      ...(kb ? { kb } : {}),
      ...(c.resurfaced ? { again: { at: c.resurfaced.at, reason: c.resurfaced.reason } } : {}),
    })
  }
  return out
}

function matchWhy(m: NudgeMatch, today: string): string {
  if (typeof m.why === 'string' && m.why.trim() !== '') return m.why.trim()
  const first = (m.triggers ?? []).find((t) => typeof t?.title === 'string' && t.title.trim() !== '')
  if (first) {
    const title = first.title.trim()
    if (first.kind === 'diary') return `最近日記提到「${title}」`
    return first.due === today ? `今天的任務「${title}」會用到` : `任務「${title}」會用到`
  }
  return '和你近期的事有關'
}

/** 現在用得上：先今天的 matches（高分在前），再今天的 resumes、再 recall，最多 2 則 */
export function nudgesOf(
  nudges: TopicNudges | null,
  starIds: ReadonlySet<string>,
  today: string,
): SeaNudge[] {
  if (!nudges) return []
  const out: SeaNudge[] = []

  const todayMatches = (nudges.matches ?? [])
    .filter((m) => m && m.forDate === today && typeof m.name === 'string' && m.name.trim() !== '')
    .map((m, i) => ({ m, i }))
    .sort((a, b) => (b.m.score ?? 0) - (a.m.score ?? 0) || a.i - b.i)

  for (const { m } of todayMatches) {
    if (out.length >= 2) return out
    out.push({
      id: `m-${m.topicId}`,
      name: m.name,
      point: m.point ?? '',
      why: matchWhy(m, today),
      ...(starIds.has(m.topicId) ? { star: m.topicId } : {}),
      ...(m.at ? { at: m.at } : {}),
    })
  }

  for (const r of nudges.resumes ?? []) {
    if (out.length >= 2) return out
    if (!r || r.forDate !== today || typeof r.caseName !== 'string' || r.caseName.trim() === '') continue
    const evText = (r.events ?? [])
      .filter((e) => e && typeof e.title === 'string' && e.title.trim() !== '')
      .slice(0, 2)
      .map((e) => `${e.date ? `${e.date.slice(5)} ` : ''}${e.title.trim()}`)
      .join('；')
    out.push({
      id: `r-${r.caseName}`,
      name: r.caseName,
      point: evText || `停了 ${r.quietDays} 天，今天要回頭處理`,
      why: r.why?.trim() || `已停擺 ${r.quietDays} 天`,
      ...(r.at ? { at: r.at } : {}),
    })
  }

  for (const c of nudges.recall ?? []) {
    if (out.length >= 2) return out
    if (!c || typeof c.name !== 'string' || c.name.trim() === '') continue
    out.push({
      id: `c-${c.topicId}`,
      name: c.name,
      point: c.point ?? '',
      why: c.reason?.trim() || '往年這時候用過',
      ...(starIds.has(c.topicId) ? { star: c.topicId } : {}),
    })
  }

  return out
}

function stripMarkdown(raw: string): string {
  return raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim()
}

/** 明日報告：pickBrief 選到的那份；日期已過就不顯示；bodyMd 依標題切段並去 markdown 記號 */
export function reportOf(reports: readonly Report[] | null, today: string): SeaReport | null {
  if (!reports || reports.length === 0) return null
  const brief = pickBrief(reports, today)
  if (!brief || !brief.bodyMd.trim()) return null

  const matched = reports.find((r) => r.key === 'tomorrow' && r.date === brief.date && r.bodyMd === brief.bodyMd)
  const title = matched?.title?.trim() || brief.label || '明日報告'

  const lines = brief.bodyMd.replace(/\r\n?/g, '\n').split('\n')
  const secs: Array<{ t: string; say: string[] }> = []
  let hasHeading = false
  let cur: { t: string; say: string[] } | null = null

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) continue
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) continue

    if (/^#*\s*🌙/u.test(trimmed)) continue // 報告自己的大標，畫面上已經有了
    // 實際的報告不用 #，段名是「📋 明日優先處理（最多 3 項）」這種
    const heading = /^#{1,6}\s+(.+)$/.exec(trimmed) ?? /^\**((?:📋|📊|⚠️?)\s*.+)$/u.exec(trimmed)
    if (heading) {
      hasHeading = true
      const headingText = stripMarkdown(heading[1] ?? '').replace(/#+\s*$/, '').replace(/^[\p{Extended_Pictographic}\uFE0F\s]+/u, '').replace(/（[^）]*）$/, '').replace(/\*\*/g, '').trim()
      cur = { t: headingText || '內容', say: [] }
      secs.push(cur)
      continue
    }

    const noQuote = trimmed.replace(/^>\s*/, '')
    const listItem = /^(?:[-*+•]|(?:\d+[.、．)]))\s+(.+)$/.exec(noQuote)
    const cleanText = stripMarkdown(listItem ? (listItem[1] ?? '') : noQuote)
    if (!cleanText) continue

    if (!cur) {
      cur = { t: '內容', say: [] }
      secs.push(cur)
    }
    cur.say.push(cleanText)
  }

  const nonEmpty = secs.filter((s) => s.say.length > 0)
  if (nonEmpty.length === 0) return null
  if (!hasHeading) {
    return { title, date: brief.date, secs: [{ t: '內容', say: nonEmpty.flatMap((s) => s.say) }] }
  }
  return { title, date: brief.date, secs: nonEmpty }
}

/** 反覆回來的想法：對不到現有想法的濾掉，至少留兩站 */
export function returnsOf(thought: ThoughtPayload | null, validIdeaIds?: ReadonlySet<string>): SeaReturn[] {
  if (!thought?.returns?.length) return []
  const out: SeaReturn[] = []
  for (const r of thought.returns) {
    if (!r.name.trim()) continue
    const seen = new Set<string>()
    const chain: string[] = []
    for (const id of r.chain) {
      if (!id || seen.has(id)) continue
      if (validIdeaIds && !validIdeaIds.has(id)) continue
      seen.add(id)
      chain.push(id)
    }
    if (chain.length < 2) continue
    out.push({ name: r.name, note: r.note, chain })
  }
  return out
}

/** 思考動作 */
export function movesOf(thought: ThoughtPayload | null): SeaMove[] {
  if (!thought?.moves?.length) return []
  const out: SeaMove[] = []
  for (const m of thought.moves) {
    if (!m.k.trim()) continue
    const q = (m.q ?? [])
      .filter((x) => typeof x.text === 'string' && x.text.trim() !== '')
      .map((x) => ({ date: x.date, text: x.text }))
    out.push({ k: m.k, d: m.d, q })
  }
  return out
}

function statusToOutcome(status: IdeaStatus): 'land' | 'open' | 'drop' {
  if (status === 'done') return 'land'
  if (status === 'shelved' || status === 'dropped' || status === 'absorbed') return 'drop'
  return 'open'
}

function stageOfStatus(status: string): string {
  return (STAGE_ZH as Record<string, string>)[status] ?? status
}

function extrasFromBoardItem(b: IdeaItem): Pick<SeaIdea, 'stage' | 'log' | 'why' | 'score' | 'learned' | 'merged' | 'absorbed' | 'mentions' | 'last' | 'scoreWhy' | 'st' | 'v' | 'e'> {
  const stage = stageOfStatus(b.status)
  const log = (b.history ?? [])
    .map((h, i) => ({ d: typeof h.at === 'string' ? h.at.slice(0, 10) : '', s: stageOfStatus(h.status), i }))
    .filter((h) => ISO_DATE.test(h.d) && h.s !== '')
    .sort((a, b2) => a.d.localeCompare(b2.d) || a.i - b2.i)
    .map(({ d, s }) => ({ d, s }))
  const why = typeof b.why === 'string' && b.why.trim() !== '' ? b.why.trim() : undefined
  const score = typeof b.score === 'number' && Number.isFinite(b.score) ? b.score : undefined
  const rawLearned = (b as IdeaItem & { learned?: unknown }).learned
  const learned = typeof rawLearned === 'string' && rawLearned.trim() !== '' ? rawLearned.trim() : undefined
  return {
    stage, st: b.status,
    ...(b.value ? { v: b.value } : {}), ...(b.effort ? { e: b.effort } : {}),
    ...(log.length > 0 ? { log } : {}),
    ...(why !== undefined ? { why } : {}),
    ...(score !== undefined ? { score } : {}),
    ...(learned !== undefined ? { learned } : {}),
    ...(b.mergedInto ? { merged: b.mergedInto } : {}),
    ...(b.absorbed && b.absorbed.length > 0 ? { absorbed: b.absorbed } : {}),
    ...(b.mentions > 1 ? { mentions: b.mentions, last: (b.lastMentioned ?? '').slice(0, 10) } : {}),
    ...(b.scoreWhy && b.scoreWhy.length > 0 ? { scoreWhy: b.scoreWhy } : {}),
  }
}

/** 想法地圖的關係（接續、分岔、併入…）掛到兩端的想法上；否決過的不放 */
export function ideaRelsOf(ideas: readonly SeaIdea[], map: IdeaMapData | null, verdicts: readonly VerdictRow[] | null = null): SeaIdea[] {
  if (!map || map.links.length === 0) return [...ideas]
  const known = new Set(ideas.map((i) => i.id))
  const votes = foldLinkVerdicts(verdicts ?? [])
  const rel = new Map<string, NonNullable<SeaIdea['rel']>>()
  const put = (at: string, x: NonNullable<SeaIdea['rel']>[number]) => { rel.set(at, [...(rel.get(at) ?? []), x]) }
  for (const l of map.links) {
    const v = linkState(votes, l)
    if (v === 'no' || !known.has(l.a) || !known.has(l.b)) continue
    const x = { link: l.id, k: KIND_LABEL[l.kind], text: l.text, ai: l.src === 'ai', ...(v === 'ok' ? { ok: true } : {}) }
    put(l.a, { ...x, id: l.b })
    // 另一端反著說：a 接續到 b，對 b 來說 a 是源頭
    put(l.b, { ...x, k: l.kind === 'echo' ? x.k : l.kind === 'merge' ? '吸收了' : '來自', id: l.a })
  }
  return ideas.map((i) => { const r = rel.get(i.id); return r ? { ...i, rel: r } : i })
}

/** 思想脈絡裡不是原話的三塊：哪些會做成、留給別人的、想傳遞的。數字全照 feed，不重算 */
export function thoughtMovesOf(p: ThoughtPayload | null, votes: readonly ClaimRow[] | null): SeaMove[] {
  if (!p) return []
  const out: SeaMove[] = []
  const nameOf = (k: string) => p.sources.find((s) => s.k === k)?.name ?? '還沒歸類'
  if (p.kpi.ideas > 0) {
    const k = p.kpi, f1 = originFinding(p), f2 = effortFinding(p)
    const pages: SeaMovePage[] = [{ t: '總的來說', say: [`${p.trackSince} 之後冒出 ${k.ideas} 個新想法，做成 ${k.land} 個。`, `從冒出到做成，中位數 ${k.medianDays} 天；當天就做完的有 ${k.sameDay} 個，5 天內做完的佔 ${k.within5Pct}%。`] }]
    if (p.byOrigin.length > 0) pages.push({ t: '看來源', say: [...(f1 ? [f1] : []), ...[...p.byOrigin].sort((a, b) => b.rate - a.rate).map((r) => `${nameOf(r.k)}：${r.total} 個，做成 ${r.land}、放下 ${r.drop}`)] })
    if (p.byEffort.length > 0) pages.push({ t: '看費力度', say: [...(f2 ? [f2] : []), ...[...p.byEffort].sort((a, b) => a.e - b.e).map((r) => `費力 ${r.e}：做成 ${r.land}、放下 ${r.drop}`)] })
    out.push({ k: '哪些會做成', d: '', q: [], pages })
  }
  if (p.repos.length > 0) {
    out.push({ k: '留給別人的', d: '', q: [], pages: [
      { t: '看得出來的事', say: repoFindings(p.repos) },
      { t: `作品 ${p.repos.length} 個`, say: [...p.repos].sort((a, b) => b.date.localeCompare(a.date)).map((r) => `${r.date} ${r.name}：${r.d}（${AUDIENCE_LABEL[r.to]}）`) },
    ] })
  }
  if (p.claims.length > 0) {
    const st = claimStates(votes ?? [])
    const all = p.claims.map((c) => ({ id: c.id, text: c.text, ev: c.ev, v: st.get(c.id) ?? null }))
    const pages = ([['等你看', null], ['收下的', 'yes'], ['退回的', 'no']] as const)
      .map(([t, v]): SeaMovePage => ({ t, say: [], claims: all.filter((c) => c.v === v) }))
      .filter((g) => (g.claims?.length ?? 0) > 0)
    out.push({ k: '想傳遞的', d: '', q: [], pages })
  }
  return out
}

/**
 * 把想法庫（boardApi）的狀態、歷程、原因、優先分、驗證心得接到同 id 的想法；
 * thought-context 沒有、但想法庫有的想法也補進來（o 用 'Z'）。
 */
export function ideaExtrasOf(baseIdeas: readonly SeaIdea[], board: IdeasData | null): SeaIdea[] {
  if (!board || !Array.isArray(board.ideas) || board.ideas.length === 0) return [...baseIdeas]
  const byId = new Map<string, IdeaItem>()
  for (const item of board.ideas) {
    if (item && typeof item.id === 'string' && item.id !== '') byId.set(item.id, item)
  }
  const seen = new Set<string>()
  const merged: SeaIdea[] = baseIdeas.map((idea): SeaIdea => {
    seen.add(idea.id)
    const b = byId.get(idea.id)
    if (!b) return idea
    return { ...idea, ...extrasFromBoardItem(b) }
  })
  for (const b of board.ideas) {
    if (!b || !b.id || seen.has(b.id) || !b.title) continue
    const d = typeof b.bornAt === 'string' ? b.bornAt.slice(0, 10) : ''
    if (!ISO_DATE.test(d)) continue
    seen.add(b.id)
    merged.push({
      id: b.id,
      t: b.title,
      w: typeof b.why === 'string' ? b.why.trim() : '',
      o: 'Z',
      b: statusToOutcome(b.status),
      d,
      ...extrasFromBoardItem(b),
    })
  }
  return merged
}
