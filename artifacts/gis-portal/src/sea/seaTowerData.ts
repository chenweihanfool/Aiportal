// 燈塔（7.6.0）：這片海怎麼運作的。把主機、班表、推送、用量、倉庫、紀錄整理成塔上的窗、水面的班次、浮標、燈油、蚵棚。
// 純函式，不發請求。手上沒有的就不畫，不補數字、不猜。
import { EDGES, NODES, type BandId } from '../architectureData'
import { formatValue, type ArchStats } from '../archStats'
import type { BoardStatus, GeminiUsage, UsageData } from '../boardApi'
import type { StoredMessage } from '../chatApi'
import { describeForecast, formatBytes } from '../diskView'
import type { Topic } from '../knowledgeViewModel'
import type { PaidServicesData } from '../paidServicesView'
import type { HermesActivityEntry, HermesPipelineData, HermesStatusData, HermesStatusHistoryPoint } from '../portalApi'
import { FEED_DEST, feedLabelOf, translateReason } from '../pushHealthModel'
import type { RepoItem } from '../repoApi'
import type { RepoTreeData } from '../repoTreeApi'
import { buildTree, UNSORTED, WEEKS } from '../repoTreeModel'
import type { SearchStats } from '../statusAsideModel'
import type { VersionEntry } from '../versionHistoryView'

type Level = '' | 'warn' | 'crit'
type Fig = [string, string]
export interface TowerNode { id: string; t: string; band: number; to: string[]; say: string; last: string; figs: Fig[]; level: Level; reason: string; days: null }
export interface TowerJob { id: string; t: string; at: string[]; later: boolean; last: string; say: string; level: Level; reason: string }
export interface TowerFeed { id: string; t: string; page: string; age: number; every: number; items: number | null; level: Level; reason: string; to?: string }
export interface TowerGauge { id: string; t: string; v: number; figs: Fig[]; say: string; series: number[] | null; span: string; parts: Fig[]; level: Level; reason: string }
export interface TowerBox { id: string; t: string; up: string; say: string; level: Level; reason: string }
export interface TowerOil { id: string; t: string; v: number | null; /** 沒有百分比時，燈上寫什麼 */ word: string; refresh: boolean; figs: Fig[]; say: string; series: number[] | null; href: string; level: Level; reason: string }
export interface TowerRepo { id: string; domain: string; sub: string; weeks: number[]; why: string; last: string; href: string; site: string }
export interface TowerLog { id: string; d: string; kind: string; t: string; say: string; links?: string[] }
export interface TowerTalk { id: string; who: 'me' | 'hermes'; t: string; d: string; say: string; links?: string[] }
export interface SeaTower {
  now: string; bands: string[]; nodes: TowerNode[]; jobs: TowerJob[]; /** 一直在跑、沒有固定鐘點的 */ steady: string[]
  feeds: TowerFeed[]; gauges: TowerGauge[]; boxes: TowerBox[]; oil: TowerOil[]
  repos: { domains: Array<{ id: string; t: string; subs: Array<{ id: string; t: string }>; loose: boolean }>; list: TowerRepo[]; deps: Array<[string, string, string]> }
  log: TowerLog[]; /** 版本歷程，新的在前 */ ver: TowerLog[]; talk: TowerTalk[]
  /** 只有版本歷程，其餘還在路上 */ partial?: boolean
  /** 主機太久沒回報時的那句話 */
  stale: string
}
export interface Correction { id: number; topicId: string; kind: string; text: string | null; createdAt: string }
export interface TowerInput {
  nowMs: number
  status: (BoardStatus & Pick<HermesStatusData, 'scheduledTasks'>) | null
  history: readonly HermesStatusHistoryPoint[]
  pipeline: HermesPipelineData | null
  arch: ArchStats | null
  usage: UsageData | null
  paid: PaidServicesData | null
  /** 知識庫記的 Gemini 付費用量 */
  gemini: GeminiUsage | null
  repos: readonly RepoItem[]
  tree: RepoTreeData | null
  weeks: Record<string, number[]> | null
  topics: readonly Topic[]
  corrections: readonly Correction[]
  search: SearchStats | null
  activity: readonly HermesActivityEntry[]
  versions: readonly VersionEntry[]
  messages: readonly StoredMessage[]
}

const BAND_AT: Record<BandId, number> = { source: 0, pipeline: 1, store: 2, derived: 3, portal: 4 }
const BANDS = ['送進來的原料', '整理成一件一件', '確認過的', '算出來的', '你看到的']
/** 塔上的窗用白話講；結構仍以 architectureData 為準，那邊多一個環節這裡就多一扇窗 */
const PLAIN: Record<string, [string, string]> = {
  diary: ['每天的日記', '你和 HERMES 每天寫的，最主要的來源。'],
  raw: ['文件原檔', 'PDF、名片、掃描件、試算表，放進來之後才開始讀。'],
  tasks: ['待辦', '任務底下的留言先收進日記，案件結了沒也看這裡。'],
  nas: ['家裡的舊檔', '家中主機的歷史檔與相片，定時拉過來。'],
  L1: ['拆成事件', '讀日記新寫的部分，抽出發生了什麼、跟誰。人名一定要真的寫在日記裡。'],
  L2: ['認人與合併', '認出同一個人、同一件事，把重複的合在一起。'],
  L3: ['寫進正式檔', '只有這一關能寫正式的事件、人、案件，並把彼此連起來。'],
  L4: ['讀文件', '把掃描件與文件認成字，再抽出事件。'],
  L5: ['串起關係', '沿著事件、人、案件的連結，寫下它們之間的故事。'],
  sidecar: ['抓想法與地點', '想法、遊記、地點、往來，用程式直接從日記抓。'],
  vault: ['筆記本', '確認過的都在這裡，這裡才算數。'],
  ledger: ['帳本', '記下誰連到誰、出自哪裡，跟筆記本對照著用。'],
  kbindex: ['找得到', '每晚重新排好位置，搜尋才找得到。'],
  pushers: ['送到海上', '看有沒有新的，有才送。'],
  portal: ['這片海', '最後變成你看到的光。'],
}

const TPE = { timeZone: 'Asia/Taipei' } as const
const dayOf = (ms: number): string => new Intl.DateTimeFormat('en-CA', { ...TPE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms)
const clockOf = (ms: number): string => new Intl.DateTimeFormat('en-GB', { ...TPE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms)
const ms = (s: string | null | undefined): number | null => { const t = s ? Date.parse(s) : NaN; return Number.isFinite(t) ? t : null }
const md = (d: string): string => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`
/** 「今天 07:10」「昨天 21:40」「12/20 03:00」 */
export function whenText(t: number | null, nowMs: number): string {
  if (t === null) return ''
  const d = dayOf(t), at = clockOf(t)
  return d === dayOf(nowMs) ? `今天 ${at}` : d === dayOf(nowMs - 864e5) ? `昨天 ${at}` : `${md(d)} ${at}`
}
const pct = (v: number): number => Math.max(0, Math.min(100, v))
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const cap1 = (s: string): [string, string] => { const L = s.trim().split(/\n+/), head = (L[0] ?? '').replace(/^#+\s*/, '').replace(/\*\*/g, '').trim(); return [head, L.slice(1).join('\n').replace(/\*\*/g, '').trim()] }

export const RUNNING = 267009, NOT_YET = 267011
const WEEKDAY = '日一二三四五六'
/** 「每日 10:30、16:30」「每週一、四 05:30」→ 今天的鐘點；「每 10 分鐘」這類回 null（沒有鐘點） */
export function clockTimes(schedule: string | null | undefined, weekday: number): { at: string[]; today: boolean } | null {
  if (!schedule) return null
  const week = /^每週([日一二三四五六、]+)\s/.exec(schedule)
  if (!week && !/^每日\s/.test(schedule)) return null
  const at = [...schedule.matchAll(/\b([01]\d|2[0-3]):([0-5]\d)\b/g)].map((m) => m[0])
  return at.length ? { at: [...new Set(at)].sort(), today: !week || week[1]!.includes(WEEKDAY[weekday]!) } : null
}

const PUSH_NAMED = 3
/** 「送到海上」出狀況時直接說是哪幾種、為什麼；失敗的排前面，其餘到「送來的資料」看 */
function pushReason(rows: NonNullable<BoardStatus['pushers']>): string {
  const bad = rows.filter((r) => r.level === 'warn' || r.level === 'crit').sort((a, b) => Number(b.level === 'crit') - Number(a.level === 'crit')), label = feedLabelOf(rows)
  if (!bad.length) return ''
  return `${bad.length} 種要看一下：${bad.slice(0, PUSH_NAMED).map((r) => `${label(r.feed)}（${translateReason(r.reason, r.lastError).text}）`).join('、')}${bad.length > PUSH_NAMED ? '…' : ''}`
}

function nodesOf(i: TowerInput): TowerNode[] {
  return NODES.map((n) => {
    const layer = n.layer ? i.pipeline?.layers?.[n.layer] : undefined, s = i.arch?.nodes[n.id], [t, say] = PLAIN[n.id] ?? [n.title, n.what]
    const hot = s?.metrics.find((m) => m.tone === 'crit') ?? s?.metrics.find((m) => m.tone === 'warn')
    const level: Level = layer?.health === 'crit' ? 'crit' : s?.error ? 'warn' : hot?.tone ?? ''
    const which = n.id === 'pushers' && hot ? pushReason(i.status?.pushers ?? []) : ''
    const reason = layer?.health === 'crit' ? layer.errorSummary?.trim() || '超過該跑的時間還沒跑完' : s?.error ? '這一段的數字暫時算不出來' : which ? which : hot ? `${hot.label} ${formatValue(hot.value)}${hot.hint ? `：${hot.hint}` : ''}` : ''
    return {
      id: n.id, t, band: BAND_AT[n.band], say, level, reason, days: null,
      to: [...new Set(EDGES.filter((e) => e.from === n.id && e.to !== n.id && !(n.id === 'vault' && e.to === 'L5')).map((e) => e.to))],
      last: whenText(ms(layer?.lastRun) ?? (num(layer?.lastRunTs) ? layer!.lastRunTs! * (layer!.lastRunTs! < 1e12 ? 1000 : 1) : null), i.nowMs),
      figs: (s?.metrics ?? []).slice(0, 4).map((m): Fig => [m.label, formatValue(m.value)]),
    }
  })
}

function jobsOf(i: TowerInput): { jobs: TowerJob[]; steady: string[] } {
  const jobs: TowerJob[] = [], steady: string[] = [], today = dayOf(i.nowMs), now = clockOf(i.nowMs), weekday = new Date(`${today}T00:00:00Z`).getUTCDay()
  for (const [n, j] of (i.status?.scheduledTasks ?? []).entries()) {
    const failed = j.lastTaskResult !== null && ![0, RUNNING, NOT_YET].includes(j.lastTaskResult), last = ms(j.lastRunTime), c = clockTimes(j.schedule, weekday)
    const level: Level = failed ? 'warn' : '', reason = failed ? '上一次沒有跑成功' : '', id = `j${n}`, lastT = whenText(last, i.nowMs)
    // 沒有固定鐘點的平常只數有幾件；出狀況才浮上來，放在它上次跑的那一點
    if (!c) { steady.push(j.name); if (failed) jobs.push({ id, t: j.name, at: [last === null ? now : clockOf(last)], later: false, last: lastT, say: j.schedule ?? '', level, reason }); continue }
    if (!c.today && !failed) { jobs.push({ id, t: j.name, at: c.at, later: true, last: lastT, say: `${j.schedule}，今天沒有這一班`, level, reason }); continue }
    jobs.push({ id, t: j.name, at: c.at, later: !failed && c.at[c.at.length - 1]! > now && !(last !== null && dayOf(last) === today), last: lastT, say: /^每週/.test(j.schedule ?? '') ? j.schedule! : '', level, reason })
  }
  return { jobs, steady }
}

function feedsOf(i: TowerInput): TowerFeed[] {
  const rows = i.status?.pushers ?? [], label = feedLabelOf(rows)
  return rows.map((r) => {
    const ok = ms(r.lastOk), age = ok !== null ? Math.max(0, (i.nowMs - ok) / 6e4) : r.ageMin ?? 0, bad = r.level === 'warn' || r.level === 'crit', to = FEED_DEST[r.feed]?.[1]
    return { id: r.feed, t: label(r.feed), page: r.page?.trim() || '其他', age, every: Math.max(1, r.expectedEveryMin ?? 1440), items: r.items ?? null, level: (bad ? r.level : '') as Level, reason: bad ? translateReason(r.reason, r.lastError).text : '', ...(to ? { to } : {}) }
  })
}

function gaugesOf(i: TowerInput): TowerGauge[] {
  const s = i.status, out: TowerGauge[] = [], H = [...i.history].sort((a, b) => a.date.localeCompare(b.date))
  if (!s?.available) return out
  const line = (f: (h: HermesStatusHistoryPoint) => number | null | undefined): number[] | null => { const L = H.map(f).filter(num); return L.length > 2 ? L : null }
  const disk = [...(s.disks ?? [])].sort((a, b) => b.percentUsed - a.percentUsed)[0]
  if (disk) {
    const f = s.diskForecast ? describeForecast(s.diskForecast) : null, alert = s.diskAlert === 'warn' || s.diskAlert === 'crit' ? s.diskAlert : ''
    out.push({ id: 'disk', t: '硬碟', v: pct(disk.percentUsed), figs: [['還有', `${Math.round(disk.freeGb)} GB`], ['全部', `${Math.round(disk.totalGb)} GB`]], say: f?.text ?? '', series: line((h) => h.worstDiskPercent), span: `近 ${H.length} 天`, parts: [...(s.storage ?? [])].sort((a, b) => b.bytes - a.bytes).slice(0, 6).map((x): Fig => [x.label, formatBytes(x.bytes)]), level: alert, reason: alert ? '快滿了' : '' })
  }
  if (num(s.memPercent)) out.push({ id: 'mem', t: '記憶體', v: pct(s.memPercent), figs: [], say: '', series: line((h) => h.memPercent), span: `近 ${H.length} 天`, parts: [], level: '', reason: '' })
  if (num(s.cpuPercent)) out.push({ id: 'cpu', t: '處理器', v: pct(s.cpuPercent), figs: [], say: '', series: line((h) => h.cpuPercent), span: `近 ${H.length} 天`, parts: [], level: '', reason: '' })
  return out
}

const UNIT: Record<string, string> = { second: '秒', minute: '分鐘', hour: '小時', day: '天', week: '週', month: '個月', year: '年' }
/** docker 的英文狀態 → 「連續跑了 12 天」；認不得就原樣給 */
export function upText(status: string): string {
  const m = /^Up\s+(?:About\s+)?(an?|less than a|\d+)\s+(second|minute|hour|day|week|month|year)s?/i.exec(status)
  if (!m) return /^running$/i.test(status) ? '正在跑' : /^Exited/i.test(status) ? '停下來了' : status
  return `連續跑了 ${/^\d+$/.test(m[1]!) ? m[1] : 1} ${UNIT[m[2]!.toLowerCase()]}`
}
const boxesOf = (i: TowerInput): TowerBox[] => (i.status?.available ? i.status.containers ?? [] : []).map((c) => {
  const down = !/^(up|running)/i.test(c.status), sick = c.health === 'unhealthy'
  return { id: c.name, t: c.name, up: upText(c.status), say: '', level: down ? 'crit' : sick ? 'warn' : '', reason: down ? upText(c.status) : sick ? '有在跑，但自我檢查沒過' : '' }
})

const usd = (v: number): string => `${v.toFixed(2)} 美元`
const GEMINI_BILL = 'https://aistudio.google.com/billing'
/** 上一次沒用成的原因，講白話 */
const geminiWhy = (e: string): string => (e === '本月額度用完' ? '這個月的上限用完了' : /^HTTP (402|429)$/.test(e) ? 'Google 說額度不夠或太頻繁' : /^HTTP (400|401|403)$/.test(e) ? 'Google 不收這把金鑰或這次的要求' : /Timeout|URLError/i.test(e) ? '連不上或等太久' : '回答不完整')
/** Gemini：Google 不給程式讀預付餘額，這裡是知識庫自己記的帳，油面＝這個月的上限還剩多少 */
function geminiOil(g: GeminiUsage | null, nowMs: number): Omit<TowerOil, 'series'> {
  const base = { id: 'gemini', t: 'Gemini 付費', refresh: true, href: GEMINI_BILL }, bill = '預付餘額和每月抵免 Google 不給程式讀，要到帳務頁看。'
  if (!g || !(g.capUsd > 0)) return { ...base, v: null, word: '還沒有用量紀錄', figs: [], say: bill, level: '', reason: '' }
  // 換月後到推送端送來新的一份之前，手上還是上個月的帳：新的一月從零算起（帳本用 UTC 月）
  const now = new Date(nowMs).toISOString().slice(0, 7), used = g.month === now ? g.usedUsd : 0, calls = g.month === now ? g.calls : 0
  const v = pct(100 - used / g.capUsd * 100), err = g.last?.error ?? '', at = whenText(ms(g.last?.at), nowMs)
  return {
    ...base, v, word: '', figs: [['本月用掉', usd(used)], ['本月上限', usd(g.capUsd)], ['用了', `${calls} 次`]],
    say: `給知識庫的判準與人生觀用，用完就換回原本的模型，下個月再開始。這是知識庫自己記的帳${at ? `，上一次用是${at}` : ''}；HERMES 自己用掉的不在裡面。${bill}`,
    level: err || v <= 5 ? 'warn' : '', reason: err ? `上一次沒用成，先換回原本的模型：${geminiWhy(err)}` : v <= 5 ? '這個月的上限快用完了' : '',
  }
}
/** 每一種付費服務剩多少；沒有額度可讀的只留帳務頁 */
export function oilOf(usage: UsageData | null, paid: PaidServicesData | null, gemini: GeminiUsage | null, nowMs: number): TowerOil[] {
  const base = { refresh: false, figs: [] as Fig[], say: '', series: null, level: '' as Level, reason: '', v: null }, out: TowerOil[] = [], b = usage?.balance
  if (b && b.capUsd > 0) {
    const f = usage!.forecast, L = [...usage!.entries].sort((x, y) => x.enteredAt.localeCompare(y.enteredAt)).slice(-14).map((e) => pct(e.balanceUsd / b.capUsd * 100)), bad = f.level === 'warn' || f.level === 'crit'
    out.push({ ...base, id: 'ollama', t: 'Ollama Cloud', v: pct(b.balanceUsd / b.capUsd * 100), word: '', refresh: true, figs: [['餘額', usd(b.balanceUsd)], ['上限', usd(b.capUsd)], ...(b.refillAt ? [['補滿', md(b.refillAt)] as Fig] : [])], say: [f.daysUntilEmpty !== null ? `照最近的用法，大約還能用 ${Math.round(f.daysUntilEmpty)} 天。` : '', `${whenText(ms(b.enteredAt), nowMs)}${b.note === 'auto' ? '自動讀到的' : '記下的'}。`].filter(Boolean).join('\n'), series: L.length > 2 ? L : null, href: 'https://ollama.com/settings', level: bad ? f.level as Level : '', reason: bad ? '快用完了' : '' })
  } else out.push({ ...base, id: 'ollama', t: 'Ollama Cloud', word: '還沒有餘額紀錄', refresh: true, href: 'https://ollama.com/settings' })
  const dead = (r: { status: string } | undefined): string => (!r ? '暫時讀不到' : r.status === 'no-key' ? '還沒接上' : '暫時讀不到')
  const t = paid?.tavily
  if (t?.status === 'ok' && t.data.limit) { const v = pct(100 - t.data.used / t.data.limit * 100); out.push({ ...base, id: 'tavily', t: 'Tavily', v, word: '', refresh: true, figs: [['用掉', t.data.used.toLocaleString('en-US')], ['上限', t.data.limit.toLocaleString('en-US')], ...(t.data.plan ? [['方案', t.data.plan] as Fig] : [])], href: 'https://app.tavily.com', level: v <= 5 ? 'crit' : v <= 20 ? 'warn' : '', reason: v <= 20 ? '快用完了' : '' }) }
  else out.push({ ...base, id: 'tavily', t: 'Tavily', word: t?.status === 'ok' ? `用掉 ${t.data.used.toLocaleString('en-US')}` : dead(t), refresh: true, href: 'https://app.tavily.com' })
  const d = paid?.deepseek
  if (d?.status === 'ok' && d.data.balances.length) {
    const L = d.data.balances.map((x) => `${{ CNY: '¥', USD: '$' }[x.currency] ?? `${x.currency} `}${x.total.toFixed(2)}`).join('、'), bad = !d.data.available || d.data.balances.every((x) => x.total <= 0)
    out.push({ ...base, id: 'deepseek', t: 'DeepSeek', word: `餘額 ${L}`, refresh: true, figs: [['餘額', L]], href: 'https://platform.deepseek.com/usage', level: bad ? 'crit' : '', reason: bad ? '沒有餘額可以用' : '' })
  } else out.push({ ...base, id: 'deepseek', t: 'DeepSeek', word: d?.status === 'ok' ? '沒有餘額資料' : dead(d), refresh: true, href: 'https://platform.deepseek.com/usage' })
  out.push({ ...base, ...geminiOil(gemini, nowMs) })
  out.push({ ...base, id: 'claude', t: 'Claude', word: '看帳務頁', say: '這一種沒有地方可以自動讀剩多少，要到它的頁面看。', href: 'https://claude.ai/settings/usage' })
  out.push({ ...base, id: 'jev', t: 'JEV', word: '看帳務頁', say: '這一種沒有地方可以自動讀剩多少，要到它的頁面看。', href: 'https://typesafe.ai' })
  return out
}

export function reposOf(repos: readonly RepoItem[], tree: RepoTreeData | null, weeks: Record<string, number[]> | null): SeaTower['repos'] {
  if (!repos.length) return { domains: [], list: [], deps: [] }
  const V = buildTree(repos, tree?.tree ?? null, tree?.overrides ?? [], tree?.ai ?? []), all = tree?.tree?.domains ?? []
  const http = (s: string | null): string => (s && /^https?:\/\//i.test(s) ? s : '')
  return {
    // 還沒有倉庫的區也要留著，搬家時才搬得過去
    domains: [...V.domains.map((d) => ({ id: d.id, t: d.name, subs: (all.find((x) => x.id === d.id)?.subs ?? []).map((s) => ({ id: s.id, t: s.name })), loose: d.id === UNSORTED })), ...all.filter((d) => !V.domains.some((x) => x.id === d.id)).map((d) => ({ id: d.id, t: d.name, subs: d.subs.map((s) => ({ id: s.id, t: s.name })), loose: false }))],
    list: V.domains.flatMap((d) => d.subs.flatMap((s) => s.repos.map((r): TowerRepo => { const w = weeks?.[r.repo.name] ?? []; return { id: r.repo.name, domain: d.id, sub: d.synthetic ? '' : s.name, weeks: [...new Array<number>(Math.max(0, WEEKS - w.length)).fill(0), ...w.slice(-WEEKS)], why: r.why || r.repo.description || '', last: r.repo.pushedAt?.slice(0, 10) ?? '', href: http(r.repo.url), site: http(r.repo.homepage) } }))),
    deps: V.deps.filter((d) => V.byName.has(d.from) && V.byName.has(d.to)).map((d) => [d.from, d.to, d.label]),
  }
}

const LOG_VERSIONS = 60, LOG_WEEKS = 8
/** 版本歷程：只有版本、全部都在，不跟主機紀錄混在一起（點頂欄的版本號就到這裡） */
export const versOf = (versions: readonly VersionEntry[]): TowerLog[] => versions.map((v) => ({ id: `v${v.version}`, d: v.date, kind: v.version, t: v.summary, say: v.changes.join('\n') }))
/** 航海日誌：上線了什麼、每週學到什麼、你更正過什麼、找過什麼、主機出過什麼事 */
export function logOf(i: Pick<TowerInput, 'nowMs' | 'versions' | 'topics' | 'corrections' | 'search' | 'activity'>): TowerLog[] {
  const out: TowerLog[] = [], today = dayOf(i.nowMs), name = new Map(i.topics.map((t) => [t.id, t.name]))
  for (const v of i.versions.slice(0, LOG_VERSIONS)) out.push({ id: `v${v.version}`, d: v.date, kind: `上線 ${v.version}`, t: v.summary, say: v.changes.join('\n') })
  for (let w = 0; w < LOG_WEEKS; w++) {
    const to = dayOf(i.nowMs - w * 7 * 864e5), from = dayOf(i.nowMs - (w * 7 + 6) * 864e5)
    const G = i.topics.flatMap((t) => t.growth.filter((g) => g.date >= from && g.date <= to).map((g) => ({ t, g }))), ids = [...new Set(G.map((x) => x.t.id))]
    if (ids.length) out.push({ id: `w${to}`, d: to, kind: w ? '那週學到' : '這週學到', t: `${ids.length} 份做法長大了`, say: G.slice(0, 5).map((x) => `${x.t.name}：${x.g.text}`).join('\n'), links: ids.slice(0, 5).map((id) => `stars/${id}`) })
  }
  const KIND: Record<string, string> = { wrong: '你說這句不對', fix: '你改寫了一句', add: '你補了一句', undo: '你收回了更正', unlink: '你拿掉一份對不上的範本' }
  for (const c of [...i.corrections].sort((a, b) => b.id - a.id).slice(0, 40)) { const at = ms(c.createdAt); if (at !== null) out.push({ id: `c${c.id}`, d: dayOf(at), kind: '更正', t: `${KIND[c.kind] ?? '你更正了一句'}：${name.get(c.topicId) ?? '一份做法'}`, say: c.text ?? '', ...(name.has(c.topicId) ? { links: [`stars/${c.topicId}`] } : {}) }) }
  if (i.search && i.search.searches > 0) { const z = i.search.topZero.slice(0, 5); out.push({ id: 'search', d: today, kind: `近 ${i.search.days} 天找過`, t: `你搜尋了 ${i.search.searches} 次${i.search.zero ? `，${i.search.zero} 次沒找到` : '，都有找到'}`, say: z.length ? `沒找到的：${z.map((x) => x.q).join('、')}。` : '' }) }
  for (const a of i.activity) { const at = ms(a.occurredAt), [t, say] = cap1(a.message); if (at !== null && t) out.push({ id: `a${a.id}`, d: dayOf(at), kind: `主機 ${clockOf(at)}`, t, say }) }
  return out.sort((a, b) => b.d.localeCompare(a.d))
}

/** 對話：第一行當標題，其餘接在下面；同一天照原本的先後 */
export const talkOf = (messages: readonly StoredMessage[]): TowerTalk[] => messages.filter((m) => m.content.trim()).slice(-60).map((m) => { const [t, say] = cap1(m.content); return { id: `m${m.id}`, who: m.role === 'user' ? 'me' : 'hermes', t, say, d: m.at > 0 ? dayOf(m.at < 1e12 ? m.at * 1000 : m.at) : '' } })

export function towerOf(i: TowerInput): SeaTower {
  const at = ms(i.status?.computedAt)
  return {
    now: clockOf(i.nowMs), bands: BANDS, nodes: nodesOf(i), ...jobsOf(i), feeds: feedsOf(i), gauges: gaugesOf(i), boxes: boxesOf(i), oil: oilOf(i.usage, i.paid, i.gemini, i.nowMs),
    repos: reposOf(i.repos, i.tree, i.weeks), log: logOf(i), ver: versOf(i.versions), talk: talkOf(i.messages),
    stale: !i.status?.available ? '主機的狀況暫時讀不到' : i.status.stale ? `主機${at === null ? '一直' : `從${whenText(at, i.nowMs)}起就`}沒有回報，下面是當時的樣子` : '',
  }
}
