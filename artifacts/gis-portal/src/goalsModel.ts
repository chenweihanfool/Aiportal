// 目標（5.0.0 MERIDIAN）純邏輯：寬容解析 /api/goals 與 goal-ai feed v1、角度→band／指針角度／標籤、提案過濾、ref 格式驗證。
// 不碰 DOM、不發請求；網路在 goalsApi.ts，元件在 GoalsPanel.tsx／GoalPage.tsx／GoalCompass.tsx。

export const MAX_ACTIVE_GOALS = 3
export const VALID_DIMS = ['lifeFreedom', 'fitness', 'calm', 'mind', 'social', 'travel'] as const
export type GoalDimKey = (typeof VALID_DIMS)[number]

export type GoalStatus = 'active' | 'paused' | 'done' | 'dropped'
export type GoalLinkKind = 'view' | 'principle' | 'insight' | 'idea'
export type GoalSource = 'user' | 'ai'
export type AlignmentBand = 'aligned' | 'drift' | 'off' | 'unknown'

export const GOAL_STATUS_LABEL: Record<GoalStatus, string> = {
  active: '進行中',
  paused: '暫停',
  done: '已完成',
  dropped: '放下',
}

export const LINK_KIND_LABEL: Record<GoalLinkKind, string> = {
  view: '人生觀',
  principle: '判準',
  insight: '心得',
  idea: '想法',
}

export interface GoalCheckpoint {
  id: number
  goalId: number
  text: string
  due: string | null
  doneAt: string | null
  sort: number
  createdAt: string
}

export interface GoalLink {
  id: number
  goalId: number
  kind: GoalLinkKind
  ref: string
  source: GoalSource
  createdAt: string
}

export interface GoalTitleHistory {
  id: number
  goalId: number
  title: string
  source: GoalSource
  createdAt: string
}

export interface GoalAlignmentParts {
  dims: number | null
  ideas: number | null
  checkpoints: number | null
  evidence: number | null
}

export interface GoalAlignment {
  angle: number
  band: AlignmentBand
  parts: GoalAlignmentParts
  note: string
}

export interface Goal {
  id: number
  code: string
  title: string
  detail: string
  status: GoalStatus
  dims: GoalDimKey[]
  createdAt: string
  updatedAt: string
  checkpoints: GoalCheckpoint[]
  links: GoalLink[]
  titleHistory: GoalTitleHistory[]
  alignment: GoalAlignment
}

export interface GoalRootProposal {
  id: string
  type: 'root'
  kind: GoalLinkKind
  ref: string
  why: string
}

export interface GoalRetitleProposal {
  id: string
  type: 'retitle'
  text: string
  why: string
}

export type GoalProposal = GoalRootProposal | GoalRetitleProposal

export type GoalEvidenceStance = 'aligned' | 'drift'
export type GoalEvidenceSource = 'diary' | 'idea' | 'trip' | 'insight'

export interface GoalEvidence {
  date: string
  stance: GoalEvidenceStance
  dim: GoalDimKey | null
  text: string
  source: GoalEvidenceSource
  /** 出處本身的 id（想法、遊記、心得）；日記用日期就找得到 */
  ref: string | null
}

export interface GoalAiEntry {
  code: string
  proposals: GoalProposal[]
  evidence: GoalEvidence[]
  /** 知識庫寫的結論；管線還沒送＝null */
  conclusion: { text: string; date: string } | null
}

export interface GoalAiFeed {
  generatedAt: string
  goals: GoalAiEntry[]
}

export interface GoalVerdict {
  id: number
  proposalId: string
  goalCode: string
  verdict: 'yes' | 'no'
  createdAt: string
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const optStr = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null)
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const optNum = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

const DIM_SET = new Set<string>(VALID_DIMS)
const STATUS_SET = new Set<string>(['active', 'paused', 'done', 'dropped'])
const KIND_SET = new Set<string>(['view', 'principle', 'insight', 'idea'])
const BAND_SET = new Set<string>(['aligned', 'drift', 'off', 'unknown'])
const EV_SOURCE_SET = new Set<string>(['diary', 'idea', 'trip', 'insight'])

/** 角度 → 對準等級：|angle|≤10 aligned、≤25 drift、>25 off；沒資料回 unknown */
export function bandFromAngle(angle: number, hasData = true): AlignmentBand {
  if (!hasData || !Number.isFinite(angle)) return 'unknown'
  const a = Math.abs(Math.round(angle))
  if (a <= 10) return 'aligned'
  if (a <= 25) return 'drift'
  return 'off'
}

export interface CompassTelemetry {
  angle: number
  /** SVG 指針旋轉角度（-45°～+45°，0° 指正上方；unknown 為 0） */
  needleDeg: number
  band: AlignmentBand
  label: string
  color: string
  tagClass: string
  signStr: string
}

/** 對準度 → 羅盤顯示資訊（指針角度、字樣、色碼、標籤 class） */
export function compassTelemetry(alignment: GoalAlignment | null | undefined): CompassTelemetry {
  if (!alignment || alignment.band === 'unknown') {
    return { angle: 0, needleDeg: 0, band: 'unknown', label: '還看不出來', color: '#83949c', tagClass: '', signStr: '—' }
  }
  const clamped = clamp(Math.round(alignment.angle), -45, 45)
  const band = BAND_SET.has(alignment.band) ? alignment.band : bandFromAngle(clamped, true)
  // 6.0.0 起對準度不分左右：0＝正對，越大越偏
  const signStr = `${String(Math.abs(clamped)).padStart(2, '0')}°`
  if (band === 'aligned') {
    return { angle: clamped, needleDeg: clamped, band, label: '往這裡走', color: '#4fd18b', tagClass: 'tag-ok', signStr }
  }
  if (band === 'drift') {
    return { angle: clamped, needleDeg: clamped, band, label: '偏了一點', color: '#f5b84d', tagClass: 'tag-warn', signStr }
  }
  return { angle: clamped, needleDeg: clamped, band: 'off', label: '離得有點遠', color: '#ff776b', tagClass: 'tag-crit', signStr }
}

const DEFAULT_ALIGNMENT: GoalAlignment = {
  angle: 0,
  band: 'unknown',
  parts: { dims: null, ideas: null, checkpoints: null, evidence: null },
  note: '',
}

function parseAlignment(raw: unknown): GoalAlignment {
  if (!isObj(raw)) return { ...DEFAULT_ALIGNMENT, parts: { ...DEFAULT_ALIGNMENT.parts } }
  const angle = clamp(Math.round(num(raw.angle, 0)), -45, 45)
  const rawBand = str(raw.band)
  const partsObj = isObj(raw.parts) ? raw.parts : {}
  const parts: GoalAlignmentParts = {
    dims: optNum(partsObj.dims),
    ideas: optNum(partsObj.ideas),
    checkpoints: optNum(partsObj.checkpoints),
    evidence: optNum(partsObj.evidence),
  }
  const hasAnyPart = parts.dims !== null || parts.ideas !== null || parts.checkpoints !== null || parts.evidence !== null
  const band: AlignmentBand = BAND_SET.has(rawBand)
    ? (rawBand as AlignmentBand)
    : bandFromAngle(angle, hasAnyPart || typeof raw.angle === 'number')
  return { angle: band === 'unknown' ? 0 : angle, band, parts, note: str(raw.note) }
}

function parseCheckpoints(raw: unknown): GoalCheckpoint[] {
  if (!Array.isArray(raw)) return []
  const out: GoalCheckpoint[] = []
  for (const item of raw) {
    if (!isObj(item)) continue
    const id = num(item.id, -1)
    const text = str(item.text).trim()
    if (id < 0 || !text) continue
    out.push({
      id,
      goalId: num(item.goalId, 0),
      text,
      due: optStr(item.due),
      doneAt: optStr(item.doneAt),
      sort: num(item.sort, out.length),
      createdAt: str(item.createdAt),
    })
  }
  return out.sort((a, b) => a.sort - b.sort || a.id - b.id)
}

function parseLinks(raw: unknown): GoalLink[] {
  if (!Array.isArray(raw)) return []
  const out: GoalLink[] = []
  for (const item of raw) {
    if (!isObj(item)) continue
    const id = num(item.id, -1)
    const kind = str(item.kind)
    const ref = str(item.ref).trim()
    if (id < 0 || !KIND_SET.has(kind) || !ref) continue
    const source: GoalSource = item.source === 'ai' ? 'ai' : 'user'
    out.push({ id, goalId: num(item.goalId, 0), kind: kind as GoalLinkKind, ref, source, createdAt: str(item.createdAt) })
  }
  return out
}

function parseTitleHistory(raw: unknown): GoalTitleHistory[] {
  if (!Array.isArray(raw)) return []
  const out: GoalTitleHistory[] = []
  for (const item of raw) {
    if (!isObj(item)) continue
    const title = str(item.title).trim()
    if (!title) continue
    const source: GoalSource = item.source === 'ai' ? 'ai' : 'user'
    out.push({ id: num(item.id, out.length + 1), goalId: num(item.goalId, 0), title, source, createdAt: str(item.createdAt) })
  }
  return out
}

/** 寬容解析單一 Goal；缺 code 或 title 回 null，其餘缺欄位補安全預設值不崩 */
export function parseGoal(raw: unknown): Goal | null {
  if (!isObj(raw)) return null
  const code = str(raw.code).trim()
  const title = str(raw.title).trim()
  if (!code || !title) return null
  const statusRaw = str(raw.status)
  const status: GoalStatus = STATUS_SET.has(statusRaw) ? (statusRaw as GoalStatus) : 'active'
  const dims = Array.isArray(raw.dims)
    ? [...new Set(raw.dims.filter((d): d is GoalDimKey => typeof d === 'string' && DIM_SET.has(d)))]
    : []
  return {
    id: num(raw.id, 0),
    code,
    title,
    detail: str(raw.detail),
    status,
    dims,
    createdAt: str(raw.createdAt),
    updatedAt: str(raw.updatedAt) || str(raw.createdAt),
    checkpoints: parseCheckpoints(raw.checkpoints),
    links: parseLinks(raw.links),
    titleHistory: parseTitleHistory(raw.titleHistory),
    alignment: parseAlignment(raw.alignment),
  }
}

/** 寬容解析 GET /api/goals 回應（支援 { goals: [...] } 或直接陣列） */
export function parseGoalsResponse(raw: unknown): Goal[] {
  const list = Array.isArray(raw) ? raw : (isObj(raw) && Array.isArray(raw.goals) ? raw.goals : [])
  const out: Goal[] = []
  const seen = new Set<string>()
  for (const item of list) {
    const g = parseGoal(item)
    if (!g || seen.has(g.code)) continue
    seen.add(g.code)
    out.push(g)
  }
  return out
}

/** 寬容解析 goal-ai v1 feed payload */
export function parseGoalAiFeed(raw: unknown): GoalAiFeed | null {
  if (!isObj(raw)) return null
  const rawGoals = Array.isArray(raw.goals) ? raw.goals : null
  if (!rawGoals) return null
  const goals: GoalAiEntry[] = []
  for (const item of rawGoals) {
    if (!isObj(item)) continue
    const code = str(item.code).trim()
    if (!code) continue
    const proposals: GoalProposal[] = []
    if (Array.isArray(item.proposals)) {
      for (const p of item.proposals) {
        if (!isObj(p)) continue
        const id = str(p.id).trim()
        const type = str(p.type)
        const why = str(p.why)
        if (!id) continue
        if (type === 'root') {
          const kind = str(p.kind)
          const ref = str(p.ref).trim()
          if (KIND_SET.has(kind) && ref) {
            proposals.push({ id, type: 'root', kind: kind as GoalLinkKind, ref, why })
          }
        } else if (type === 'retitle') {
          const text = str(p.text).trim()
          if (text) proposals.push({ id, type: 'retitle', text, why })
        }
      }
    }
    const evidence: GoalEvidence[] = []
    if (Array.isArray(item.evidence)) {
      for (const ev of item.evidence) {
        if (!isObj(ev)) continue
        const date = str(ev.date).trim()
        const stance = ev.stance === 'drift' ? 'drift' : ev.stance === 'aligned' ? 'aligned' : null
        const text = str(ev.text).trim()
        if (!date || !stance || !text) continue
        const dimRaw = str(ev.dim)
        const dim: GoalDimKey | null = DIM_SET.has(dimRaw) ? (dimRaw as GoalDimKey) : null
        const srcRaw = str(ev.source)
        const source: GoalEvidenceSource = EV_SOURCE_SET.has(srcRaw) ? (srcRaw as GoalEvidenceSource) : 'diary'
        evidence.push({ date, stance, dim, text, source, ref: optStr(ev.ref) })
      }
    }
    const c = isObj(item.conclusion) ? { text: str(item.conclusion.text).trim(), date: str(item.conclusion.date).trim() } : null
    goals.push({ code, proposals, evidence, conclusion: c && c.text ? c : null })
  }
  return { generatedAt: str(raw.generatedAt), goals }
}

/** 寬容解析 GET /api/goals/verdicts */
export function parseGoalVerdicts(raw: unknown): GoalVerdict[] {
  const list = isObj(raw) && Array.isArray(raw.verdicts) ? raw.verdicts : []
  const out: GoalVerdict[] = []
  for (const item of list) {
    if (!isObj(item)) continue
    const proposalId = str(item.proposalId).trim()
    const goalCode = str(item.goalCode).trim()
    const verdict = item.verdict === 'yes' ? 'yes' : item.verdict === 'no' ? 'no' : null
    if (!proposalId || !goalCode || !verdict) continue
    out.push({ id: num(item.id, out.length + 1), proposalId, goalCode, verdict, createdAt: str(item.createdAt) })
  }
  return out
}

/** 篩出某個目標尚未判決的 AI 提案 */
export function pendingProposalsForGoal(
  goalCode: string,
  feed: GoalAiFeed | null | undefined,
  judgedIds: ReadonlySet<string>,
): GoalProposal[] {
  const entry = feed?.goals.find((g) => g.code === goalCode)
  if (!entry) return []
  return entry.proposals.filter((p) => !judgedIds.has(p.id))
}

/** 取某個目標的近期證據（依日期由新到舊） */
export function evidenceForGoal(goalCode: string, feed: GoalAiFeed | null | undefined): GoalEvidence[] {
  const entry = feed?.goals.find((g) => g.code === goalCode)
  if (!entry) return []
  return [...entry.evidence].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}

/** 計算目標已航行天數（D+N）；日期無效回 null */
export function activeDaysSince(createdAt: string, todayIso: string): number | null {
  const d = createdAt.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^\d{4}-\d{2}-\d{2}$/.test(todayIso)) return null
  const diff = Math.floor((Date.parse(`${todayIso}T00:00:00Z`) - Date.parse(`${d}T00:00:00Z`)) / 86_400_000)
  return Number.isFinite(diff) ? Math.max(0, diff) : null
}

/** 驗證 goal_links 的 ref 格式（對應規格 A1） */
export function isValidLinkRef(kind: GoalLinkKind, ref: string): boolean {
  const r = ref.trim()
  switch (kind) {
    case 'view': return /^V[0-9]{1,3}$/.test(r)
    case 'principle': return /^P[0-9]{1,4}$/.test(r)
    case 'insight': return /^INS-\d{4}-\d{2}-\d{2}-[0-9a-f]{8}$/.test(r)
    case 'idea': return /^IDEA-[0-9]{4,}$/.test(r)
  }
}

// ── 出處的「不對」：goal-ai 的依據沒有 id，用內容算（跟後端 lib/goals.ts 同一份，兩邊測試用同一組答案釘住） ──
const fnv = (t: string, seed: number): string => {
  let h = seed >>> 0
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0
  return h.toString(16).padStart(8, '0')
}
export function evidenceId(goalCode: string, e: Pick<GoalEvidence, 'date' | 'text'>): string {
  const t = `${goalCode}|${e.date.trim()}|${e.text.trim()}`
  return `ev${fnv(t, 0x811c9dc5)}${fnv(t, 0x9e3779b9).slice(0, 6)}`
}
/** 拿掉使用者說「不對」的出處 */
export function withoutWrong(feed: GoalAiFeed | null, wrong: ReadonlySet<string>): GoalAiFeed | null {
  if (!feed || wrong.size === 0) return feed
  return { ...feed, goals: feed.goals.map((g) => ({ ...g, evidence: g.evidence.filter((e) => !wrong.has(evidenceId(g.code, e))) })) }
}

/** 目標排序：進行中優先，同狀態依 code 升冪 */
export function sortGoals(goals: readonly Goal[]): Goal[] {
  const order: Record<GoalStatus, number> = { active: 0, paused: 1, done: 2, dropped: 3 }
  return [...goals].sort((a, b) => order[a.status] - order[b.status] || a.code.localeCompare(b.code))
}

export const goalHash = (code: string): string => `#goal/${encodeURIComponent(code)}`

// ── 目標「根據」可搜尋挑選器（純函式） ──
export interface LinkCandidate {
  kind: GoalLinkKind
  ref: string
  label: string
  sub: string
  alreadyLinked: boolean
}

/** 依關鍵字（可多詞空白分隔）篩選候選根據，比對名稱、摘要與編號；未連結者排前 */
export function filterLinkCandidates(
  candidates: readonly LinkCandidate[],
  query: string,
  limit = 30,
): LinkCandidate[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matched = terms.length === 0
    ? [...candidates]
    : candidates.filter((c) => {
      const hay = `${c.label} ${c.sub} ${c.ref}`.toLowerCase()
      return terms.every((t) => hay.includes(t))
    })
  matched.sort((a, b) => Number(a.alreadyLinked) - Number(b.alreadyLinked))
  return matched.slice(0, Math.max(1, limit))
}
