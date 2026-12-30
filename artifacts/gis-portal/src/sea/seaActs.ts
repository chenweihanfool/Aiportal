// 海上做得到的事（7.6.0）：改一句、改目標、搬倉庫、看燈油、跟 HERMES 說話。
// 寫入類一律回 Promise<string | null>：null＝存好了，字串＝沒存成的原因，由海上說出來並還原。
import { apiFetchGeminiUsage, apiFetchPaidServices, apiFetchUsage } from '../boardApi'
import { answerApproval, fetchChatStatus, fetchMessages, fetchRun, newChat, readEvents, requestRestart, sendMessage, stopRun } from '../chatApi'
import { applyEvent, applyStatus, emptyRun, parseSse, restartText, type Approval, type RunView } from '../chatView'
import { apiAddGoalLink, apiCreateGoal, apiDeleteGoalLink, apiFetchGoals, apiUpdateGoal } from '../goalsApi'
import { isValidLinkRef, type GoalLinkKind } from '../goalsModel'
import { apiFetchHermesDoc } from '../hermesDocApi'
import { loadPending, MAX_CORRECTION_CHARS, postCorrection, savePending } from '../knowledgeCorrections'
import { apiSearch, apiSearchLog, apiSearchPreview } from '../omniSearchApi'
import { MAX_QUERY_LEN } from '../omniSearchModel'
import { apiExportData, apiFetchSites } from '../portalApi'
import { apiSaveRepoOverride } from '../repoTreeApi'
import { saveBlob } from '../templateApi'
import { findOf, type SeaFound, type SeaHitDoc } from './seaFindData'
import { seaSay, type SeaCase } from './seaThingData'
import { oilOf, type SeaTower, type TowerOil } from './seaTowerData'

export type Saved = Promise<string | null>
const store = (): Storage | null => { try { return window.localStorage } catch { return null } }
const why = (e: unknown): string => (e instanceof Error && /[\u4e00-\u9fff]/.test(e.message) ? e.message : e instanceof Error && /\b40[13]\b/.test(e.message) ? '需要重新登入才能儲存' : '沒有連上，等一下再試')
const saved = async (f: () => Promise<unknown>): Saved => { try { await f(); return null } catch (e) { return why(e) } }

// ── 做法的句子 ──
export type ClaimHow = 'edit' | 'add' | 'wrong' | 'undo'
export const claimAct = (pw: string, topicId: string, claimId: string | undefined, how: ClaimHow, text?: string): Saved => {
  if (!claimId) return Promise.resolve('這一句還沒有編號，暫時改不了')
  if (text && text.length > MAX_CORRECTION_CHARS) return Promise.resolve(`最多 ${MAX_CORRECTION_CHARS} 字，現在 ${text.length} 字`)
  return saved(async () => {
    const r = await postCorrection(pw, { topicId, claimId, kind: how === 'edit' ? 'fix' : how, ...(text ? { text } : {}) }), s = store()
    savePending(s, [...loadPending(s), { id: r.id, topicId, claimId, kind: r.kind, section: r.section, text: r.text, at: Date.now() }])
  })
}

// ── 目標 ──
export type GoalHow = 'write' | 'done' | 'paused' | 'dropped' | 'active' | 'tie' | 'untie'
/** 海上的「heart/P3」「ideas/IDEA-0001」→ 後端的種類與編號；接不了的回 null */
export function linkRefOf(key: string): { kind: GoalLinkKind; ref: string } | null {
  const i = key.indexOf('/'), place = key.slice(0, i), ref = key.slice(i + 1)
  const kinds: GoalLinkKind[] = place === 'ideas' ? ['idea'] : place === 'heart' ? ['view', 'principle', 'insight'] : []
  const kind = kinds.find((k) => isValidLinkRef(k, ref))
  return kind ? { kind, ref } : null
}
/** 成功時 code 帶回新目標的編號 */
export async function goalAct(pw: string, code: string, how: GoalHow, arg?: string): Promise<{ err: string | null; code?: string }> {
  try {
    if (how === 'write') return code === 'new' ? { err: null, code: (await apiCreateGoal(pw, { title: arg ?? '' })).code } : (await apiUpdateGoal(pw, code, { title: arg ?? '' }), { err: null })
    if (how === 'tie') { const l = linkRefOf(arg ?? ''); if (!l) return { err: '這一個不能接到目標上' }; await apiAddGoalLink(pw, code, l); return { err: null } }
    if (how === 'untie') {
      const want = linkRefOf(arg ?? ''), g = (await apiFetchGoals(pw)).find((x) => x.code === code), l = want && g?.links.find((x) => x.kind === want.kind && x.ref === want.ref)
      if (l) await apiDeleteGoalLink(pw, code, l.id)
      return { err: g ? null : '找不到這個目標' }
    }
    await apiUpdateGoal(pw, code, { status: how }); return { err: null }
  } catch (e) { return { err: why(e) } }
}

// ── 倉庫、燈油、備份 ──
export const setRepoDomain = (pw: string, tower: SeaTower | null, repo: string, domain: string): Saved => {
  const sub = tower?.repos.domains.find((d) => d.id === domain)?.subs[0]?.id
  return sub ? saved(() => apiSaveRepoOverride(pw, repo, { domain, sub, confirmed: true })) : Promise.resolve('這一區還沒有細項，搬不過去')
}
export async function refreshOil(pw: string, id: string): Promise<TowerOil | null> {
  const own = id === 'ollama' || id === 'gemini'
  const [usage, paid, gemini] = await Promise.all([id === 'ollama' ? apiFetchUsage(pw) : null, own ? null : apiFetchPaidServices(pw), id === 'gemini' ? apiFetchGeminiUsage(pw) : null])
  return oilOf(usage, paid, gemini, Date.now()).find((o) => o.id === id) ?? null
}
export const backup = (pw: string, today: string): Saved => saved(async () => saveBlob(await apiExportData(pw), `aiportal-backup-${today}.json`))

// ── 讀全文 ──
export async function loadSource(pw: string, id: string): Promise<{ text: string; raw?: string; name?: string }> {
  const d = await apiFetchHermesDoc(pw, 'source', id)
  if (!d) return { text: '' }
  return { text: seaSay(d.bodyMd ?? ''), ...(d.meta.rawPath ? { raw: d.meta.rawPath, name: d.meta.originName ?? d.meta.rawPath.split('/').pop()! } : {}) }
}
export async function loadHit(pw: string, x: SeaHitDoc): Promise<string> {
  if (x.kind === 'source') return (await loadSource(pw, x.id)).text
  if (x.kind === 'event' || x.kind === 'concept' || x.kind === 'method') return seaSay((await apiFetchHermesDoc(pw, x.kind as 'event', x.id))?.bodyMd ?? '')
  const p = await apiSearchPreview(pw, x.kind, x.id)
  return p ? [p.one, ...p.points].filter(Boolean).join('\n') : ''
}
/** 報告的原始 HTML；只收站內的報告網址 */
export async function loadReport(pw: string, href: string): Promise<{ html: string }> {
  const r = await fetch(href, { headers: { 'x-admin-password': pw } })
  if (!r.ok) throw new Error(`報告讀取失敗（${r.status}）`)
  return { html: await r.text() }
}

// ── 找東西 ──
let sites: Promise<ReadonlyMap<string, { t: string; href: string }>> | null = null
const toolsOf = (pw: string) => (sites ??= apiFetchSites(pw).then((L) => new Map(L.flatMap((s) => { const l = s.links.find((x) => /^https?:\/\//i.test(x.url)); return l ? [[String(s.id), { t: s.name, href: l.url }] as const] : [] })), () => { sites = null; return new Map() }))
export async function searchSea(pw: string, raw: string, cases: readonly SeaCase[]): Promise<SeaFound> {
  const q = raw.trim().slice(0, MAX_QUERY_LEN), [resp, tools] = await Promise.all([apiSearch(pw, q, null, undefined, { limit: 20 }), toolsOf(pw)])
  if (!resp) throw new Error('找不成') // 連不上不等於沒有，要分清楚
  const best = resp.best ? await apiSearchPreview(pw, resp.best.kind, resp.best.id).catch(() => null) : null
  void apiSearchLog(pw, { q, kind: null, total: resp.total, clickedKind: null, clickedId: null })
  return findOf(resp, best, { cases, tools })
}

// ── 跟 HERMES 說話 ──
export interface TalkState { t: string; say: string; /** 正在做的事，做完就沒有 */ doing: string; approval: Approval | null; done: boolean; failed: boolean }
const POLL_MS = 2000, POLL_MAX = 900
const split = (text: string): [string, string] => { const L = text.trim().split(/\n+/); return [(L[0] ?? '').replace(/^#+\s*/, '').replace(/\*\*/g, '').trim(), L.slice(1).join('\n').replace(/\*\*/g, '').trim()] }
export function talkState(r: RunView): TalkState {
  const [t, say] = split(r.text), doing = r.done ? '' : r.approval ? '' : (r.tools[r.tools.length - 1] ?? '').replace(/^🔧\s*/, '')
  if (r.error) return { t: t || r.error, say: t ? [say, r.error].filter(Boolean).join('\n') : '', doing: '', approval: null, done: true, failed: true }
  return { t: t || (r.approval ? '要你點頭才會做' : r.done ? '（沒有回話）' : '收到，正在想…'), say, doing, approval: r.approval, done: r.done, failed: false }
}
export interface Talking { answer(ok: boolean): Saved; stop(): Saved; end: Promise<void> }
/** 送出一句，回話一有變就叫 on。送不出去時丟例外 */
export async function talk(pw: string, text: string, on: (s: TalkState) => void, alive: () => boolean = () => true): Promise<Talking> {
  const { runId } = await sendMessage(pw, text)
  let cur = emptyRun()
  const say = (next: RunView) => { cur = next; if (alive()) on(talkState(cur)) }
  const end = (async () => {
    let buf = ''
    try { await readEvents(pw, runId, (chunk) => { const { events, rest } = parseSse(buf, chunk); buf = rest; if (events.length) say(events.reduce(applyEvent, cur)) }) } catch { /* 事件流只能讀一次：斷線就改查狀態 */ }
    for (let i = 0; !cur.done && i < POLL_MAX && alive(); i++) { await new Promise((r) => setTimeout(r, POLL_MS)); const st = await fetchRun(pw, runId).catch(() => null); if (st) say(applyStatus(cur, st)) }
    if (!cur.done) say({ ...cur, done: true, error: '等太久沒有結果，可以到對話裡再問一次' })
  })()
  return { end, stop: () => saved(() => stopRun(pw, runId)), answer: (ok) => saved(async () => { await answerApproval(pw, runId, ok ? 'once' : 'deny', cur.approval); say({ ...cur, approval: null }) }) }
}
export const talkNew = (pw: string): Saved => saved(() => newChat(pw))
export const talkRestart = (pw: string, force: boolean): Saved => saved(() => requestRestart(pw, force ? 'force' : 'graceful'))
export async function talkStatus(pw: string): Promise<{ on: boolean; say: string }> {
  const s = await fetchChatStatus(pw), r = restartText(s.restart, Date.now())
  return { on: s.configured && s.gateway, say: r ?? (!s.configured ? 'HERMES 還沒接上' : !s.gateway ? 'HERMES 現在沒有回應，可以重新啟動它' : '') }
}
export const talkHistory = fetchMessages
