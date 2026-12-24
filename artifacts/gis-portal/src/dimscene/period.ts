// 週／月／季／年報場景（同一片海，愈看愈遠）：純函式（不碰網路、不碰 DOM）。
// 沿用 reportSections.ts、milestones.ts、day.ts 的解析與 sceneHints.ts 的「場景行」；舊格式、缺日報、缺里程碑皆成立不拋錯。
import { PARTS, type Milestones, type PartKey } from '../milestones'
import { eachDay } from '../periodStats'
import {
  parseCaseFlow, parseEcho, parseReportSections, parseTaskLines, parseViz, splitEntries,
  type FlowStep, type ReportSection, type TaskLine,
} from '../reportSections'
import type { TimelineDetail, TimelineItem, TimelineLevel } from '../timelineApi'
import { balanceTitle, completeSentence, dayFormFor, matchSummarySentences, parseDay, shortenPhrase } from './day'
import { DAY_FORM, matchSceneHint, parseSceneHints, stripSceneComments, type DayFormKey, type SceneHint } from './sceneHints'
import { clamp, md, mix, room, sayMd, seaX, type CardLink, type CardRow, type Ctx, type Put, type Say, type Star, type Story, type Thing } from './types'

export type PeriodLevel = Exclude<TimelineLevel, 'day'>

export interface PeriodChildInfo {
  level: TimelineLevel
  periodKey: string
  startDate: string
  endDate: string
  title: string
  summary: string
  hasReport: boolean
  detail?: TimelineDetail | null
}

export interface PeriodInput {
  level: PeriodLevel
  periodKey: string
  today: string
  detail: TimelineDetail | null
  /** 這一期涵蓋的下級期間（週＝7 天、月＝各週、季＝3 個月、年＝Q1–Q4）；拿得到才畫形體，拿不到就空著 */
  children: readonly PeriodChildInfo[]
  /** ReportMilestones 現有資料：0 不畫，非 0 化為海面漂浮物，潮位表現高低 */
  milestones: Milestones | null
  loadError?: boolean
}

export interface PeriodPhase {
  label: string
  shortLabel: string
  text: string
  dateStart: string
  dateEnd: string
  child: PeriodChildInfo | null
  score: number | null
  formId: number | null
  form: DayFormKey | null
  hintTitle?: string | null
  hintLine?: string | null
}

export interface PeriodLane {
  lane: string
  text: string
  sectionTitle: string
  matchedProse: string | null
  formId: number
  hintTitle: string | null
  hintLine: string | null
}

export interface PeriodThread {
  name: string
  cells: boolean[]
  text: string
  sectionTitle: string
  matchedProse: string | null
}

export interface PeriodTurn {
  date: string | null
  dayIx: number | null
  text: string
  sectionTitle: string
  matchedProse: string | null
  formId: number
  hintTitle: string | null
  hintLine: string | null
}

export interface PeriodPerson {
  name: string
  meta: string
  observe: string | null
  guide: string | null
  raw: string
  dayIx: number | null
  formId: number
  hintTitle: string | null
  hintLine: string | null
}

export interface PeriodCase {
  name: string
  meta: string
  flow: FlowStep[] | null
  progress: string | null
  blocker: string | null
  next: string | null
  raw: string
  formId: number
  hintTitle: string | null
  hintLine: string | null
}

export interface PeriodTask {
  text: string
  kind: TaskLine['kind']
  date: string | null
}

export interface PeriodSpectrum {
  left: string
  right: string
  values: number[]
  text: string
  matchedProse: string | null
}

export interface PeriodTopic {
  title: string
  lead: string
  bullets: string[]
  form: DayFormKey
  formId: number
  hintTitle: string | null
  hintLine: string | null
}

export interface PeriodMilestoneCluster {
  key: PartKey
  label: string
  unit: string
  count: number
  style: number
  titles: string[]
  extra?: Array<{ label: string; count: number; unit: string; titles: string[] }>
}

export interface ParsedPeriod {
  level: PeriodLevel
  periodKey: string
  startDate: string
  endDate: string
  title: string
  keyword: string | null
  overview: string
  phases: PeriodPhase[]
  lanes: PeriodLane[]
  threads: PeriodThread[]
  turns: PeriodTurn[]
  spectrums: PeriodSpectrum[]
  people: PeriodPerson[]
  cases: PeriodCase[]
  tasks: PeriodTask[]
  taskLead: string
  nextTitle: string
  nextLead: string
  nextBullets: string[]
  topics: PeriodTopic[]
  milestones: PeriodMilestoneCluster[]
  milestoneTotal: number | null
  milestoneAvg: number | null
  tideRatio: number
  hasContent: boolean
}

const ALTITUDE: Record<PeriodLevel, number> = { week: 1, month: 2, quarter: 3, year: 4 }
const LEVEL_UNIT: Record<PeriodLevel, string> = { week: '一週', month: '一月', quarter: '一季', year: '一年' }
const NONE_RE = /^(?:無|沒有|暫無|無明顯[^。]{0,6})[。.]?$/

function stripNoise(s: string): string {
  return s.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').replace(/\*\*/g, '').replace(/^>\s*/gm, '').replace(/\s+/g, ' ').trim()
}

function cleanEntryHead(head: string): { name: string; meta: string } {
  const s = stripNoise(head).replace(/[：:]\s*$/, '')
  const m = /^([^（(]+?)\s*[（(]([^）)]+)[）)]/.exec(s)
  if (m) return { name: m[1]!.trim(), meta: m[2]!.trim() }
  return { name: s, meta: '' }
}

/** 從段落找出最相關的 1–2 句，不整段塞進卡片 */
function matchProse(prose: string, key: string): string | null {
  return matchSummarySentences(prose, { slot: '', tag: '', text: key })
}

/** 從文字裡抓出這週第幾天（12/18、2026-12-18） */
function detectDayInSpan(text: string, startDate: string, endDate: string): number | null {
  if (!startDate || !endDate) return null
  const days = eachDay([startDate, endDate])
  if (days.length === 0 || days.length > 14) return null
  const iso = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text)?.[1]
  if (iso) {
    const ix = days.indexOf(iso)
    if (ix >= 0) return ix
  }
  const mmdd = /\b(\d{1,2})\/(\d{1,2})\b/.exec(text)
  if (mmdd) {
    const target = `${String(Number(mmdd[1])).padStart(2, '0')}-${String(Number(mmdd[2])).padStart(2, '0')}`
    const ix = days.findIndex((d) => d.endsWith(target))
    if (ix >= 0) return ix
  }
  return null
}

/** 抽取 markdown 一般清單項目、核取方塊、表格列與殘餘段落 */
function extractRichBullets(body: string): { bullets: string[]; checkDone: string[]; checkOpen: string[]; tableRows: Array<{ label: string; text: string }>; prose: string } {
  const bullets: string[] = []
  const checkDone: string[] = []
  const checkOpen: string[] = []
  const tableRows: Array<{ label: string; text: string }> = []
  const prose: string[] = []

  for (const raw of body.split('\n')) {
    const t = raw.trim()
    if (!t || /^[-*_]{3,}$/.test(t)) continue
    if (t.startsWith('|')) {
      if (/^\|[\s:|-]+\|$/.test(t)) continue
      const cells = t.split('|').slice(1, -1).map((c) => stripNoise(c))
      if (cells.length >= 2 && !/^(?:週次|項目|維度|分類|季度|月份|目標|優先級)$/.test(cells[0]!)) {
        const label = cells[0]!
        const rest = cells.slice(1).filter(Boolean).join('・')
        if (rest && !/^合計$/.test(label)) tableRows.push({ label, text: rest })
      }
      continue
    }
    const li = /^\s*(?:[-*•]|\d+[.)])\s+(.+)$/.exec(raw)
    if (li) {
      const content = li[1]!.trim()
      if (/^(?:✅|\[x\]|\[X\])\s*/.test(content)) {
        const clean = stripNoise(content.replace(/^(?:✅|\[x\]|\[X\])\s*/, ''))
        if (clean) checkDone.push(clean)
      } else if (/^(?:🔲|\[ \])\s*/.test(content)) {
        const clean = stripNoise(content.replace(/^(?:🔲|\[ \])\s*/, ''))
        if (clean) checkOpen.push(clean)
      } else {
        const clean = stripNoise(content)
        if (clean) bullets.push(clean)
      }
      continue
    }
    const clean = stripNoise(t)
    if (clean) prose.push(clean)
  }
  return { bullets, checkDone, checkOpen, tableRows, prose: prose.join('\n') }
}

/** 拆出人物的「協同觀察／業務指南」 */
function parsePersonBody(body: string): { observe: string | null; guide: string | null; raw: string } {
  let observe: string | null = null
  let guide: string | null = null
  const rest: string[] = []
  for (const raw of body.split('\n')) {
    const clean = stripNoise(raw.replace(/^\s*[-*•]\s+/, ''))
    if (!clean) continue
    const mo = /^(?:協同觀察|觀察|互動觀察)[：:]\s*(.+)$/.exec(clean)
    if (mo) { observe = mo[1]!.trim(); continue }
    const mg = /^(?:業務指南|協作指南|互動建議|指南)[：:]\s*(.+)$/.exec(clean)
    if (mg) { guide = mg[1]!.trim(); continue }
    rest.push(clean)
  }
  return { observe, guide, raw: rest.join('\n') || stripNoise(body) }
}

/** 12 週／7 天／4 月的出現格遮罩（高 12 位之後放格數，供 glsl.ts 的 chain12 使用） */
function packThreadMask(cells: readonly boolean[]): number {
  const n = clamp(cells.length, 2, 12)
  let mask = 0
  for (let i = 0; i < n; i++) if (cells[i]) mask |= (1 << i)
  return n * 4096 + mask
}

/** 里程碑項目對應到海面漂浮物形狀樣式 */
const MILESTONE_STYLE: Record<PartKey, number> = {
  ideasNew: 0, ideasDone: 0,
  workout: 1,
  tasks: 2,
  social: 3, reconnect: 3,
  newPlaces: 4,
  work4: 5, work5: 5, insight: 5, insightDeep: 5,
  tripDay: 6,
}

function buildMilestoneClusters(ms: Milestones | null): { clusters: PeriodMilestoneCluster[]; total: number | null; avg: number | null; tideRatio: number } {
  if (!ms) return { clusters: [], total: null, avg: null, tideRatio: 0.5 }
  const cur = ms.current
  const raw: PeriodMilestoneCluster[] = []
  for (const p of PARTS) {
    if (p.key === 'tasks' && cur.noTasks) continue
    const cnt = cur[p.key]
    if (cnt <= 0) continue
    raw.push({
      key: p.key,
      label: p.label,
      unit: p.unit,
      count: cnt,
      style: MILESTONE_STYLE[p.key],
      titles: cur.items[p.key] ?? [],
    })
  }
  raw.sort((a, b) => b.count - a.count)
  // 最多放 3 組漂浮物在海面上，其餘併入最後一組的卡片明細，數字一筆都不漏
  const clusters: PeriodMilestoneCluster[] = raw.slice(0, 3).map((x) => ({ ...x }))
  if (raw.length > 3 && clusters[2]) {
    clusters[2].extra = raw.slice(3).map((x) => ({ label: x.label, count: x.count, unit: x.unit, titles: x.titles }))
  }
  const tideRatio = ms.avg && ms.avg > 0 ? clamp(0.5 + ((cur.total - ms.avg) / Math.max(ms.avg, 3)) * 0.45, 0.1, 0.95) : 0.5
  return { clusters, total: cur.total, avg: ms.avg, tideRatio }
}

/** 依層級建立預設的子期（週＝7 天、月＝4–5 週、季＝3 個月、年＝Q1–Q4），再跟報告內的 phase 與實際 children 合併 */
function buildBasePhases(
  level: PeriodLevel,
  periodKey: string,
  startDate: string,
  endDate: string,
  children: readonly PeriodChildInfo[],
  reportPhases: ReadonlyArray<{ label: string; text: string }>,
  hints: readonly SceneHint[],
): PeriodPhase[] {
  if (level === 'week') {
    const days = startDate && endDate ? eachDay([startDate, endDate]).slice(0, 7) : []
    const list = days.length > 0 ? days : Array.from({ length: 7 }, (_, i) => `第${i + 1}天`)
    return list.map((d, idx) => {
      const child = children.find((c) => c.periodKey === d || c.startDate === d) ?? null
      let score: number | null = null
      let formId: number | null = null
      let form: DayFormKey | null = null
      let text = ''
      if (child?.detail?.bodyMd) {
        const parsedDay = parseDay({ date: d, today: endDate || d, detail: child.detail, diaryBody: null })
        score = parsedDay.score.total
        const topSlot = parsedDay.slots[0]
        if (topSlot) { formId = topSlot.formId; form = topSlot.form; text = topSlot.text }
        else { text = parsedDay.title || child.summary }
      } else if (child?.hasReport) {
        score = child.detail?.reportScore?.total ?? null
        text = child.summary || child.title
        if (text) { const fm = dayFormFor(text); formId = fm.formId; form = fm.form }
      }
      const pHint = reportPhases[idx]
      const finalText = text || pHint?.text || ''
      const sh = finalText ? matchSceneHint(hints, finalText) : null
      return {
        label: /^\d{4}-\d{2}-\d{2}$/.test(d) ? sayMd(d) : d,
        shortLabel: /^\d{4}-\d{2}-\d{2}$/.test(d) ? md(d) : `D${idx + 1}`,
        text: finalText,
        dateStart: d,
        dateEnd: d,
        child,
        score,
        formId: sh ? sh.formId : formId,
        form: sh ? sh.form : form,
        hintTitle: sh?.title ?? null,
        hintLine: sh?.oneLine ?? null,
      }
    })
  }

  if (level === 'month') {
    const sortedKids = [...children].sort((a, b) => a.startDate.localeCompare(b.startDate))
    const count = Math.max(reportPhases.length, sortedKids.length, 4)
    return Array.from({ length: Math.min(6, count) }, (_, i) => {
      const rp = reportPhases[i]
      const child = sortedKids[i] ?? null
      const label = rp?.label || (child ? child.periodKey.replace(/^\d{4}-/, '') : `第${i + 1}週`)
      const text = rp?.text || child?.summary || child?.title || ''
      const sh = text ? matchSceneHint(hints, text) : null
      const fm = text ? dayFormFor(text) : null
      return {
        label,
        shortLabel: label.replace(/^第(\d+)週$/, 'W$1'),
        text,
        dateStart: child?.startDate ?? startDate,
        dateEnd: child?.endDate ?? endDate,
        child,
        score: null,
        formId: sh ? sh.formId : (fm ? fm.formId : null),
        form: sh ? sh.form : (fm ? fm.form : null),
        hintTitle: sh?.title ?? null,
        hintLine: sh?.oneLine ?? null,
      }
    })
  }

  if (level === 'quarter') {
    const qm = /^(\d{4})-Q([1-4])$/.exec(periodKey)
    const yr = qm ? qm[1]! : (startDate.slice(0, 4) || '2026')
    const q = qm ? Number(qm[2]) : Math.floor((Number(startDate.slice(5, 7) || 1) - 1) / 3) + 1
    const months = [0, 1, 2].map((off) => (q - 1) * 3 + 1 + off)
    return months.map((m, i) => {
      const key = `${yr}-${String(m).padStart(2, '0')}`
      const child = children.find((c) => c.periodKey === key) ?? null
      const rp = reportPhases.find((p) => p.label.includes(`${m}月`)) ?? reportPhases[i]
      const text = rp?.text || child?.summary || child?.title || ''
      const sh = text ? matchSceneHint(hints, text) : null
      const fm = text ? dayFormFor(text) : null
      return {
        label: `${m} 月`,
        shortLabel: `${m}月`,
        text,
        dateStart: child?.startDate ?? `${key}-01`,
        dateEnd: child?.endDate ?? `${key}-28`,
        child,
        score: null,
        formId: sh ? sh.formId : (fm ? fm.formId : null),
        form: sh ? sh.form : (fm ? fm.form : null),
        hintTitle: sh?.title ?? null,
        hintLine: sh?.oneLine ?? null,
      }
    })
  }

  // year: Q1..Q4
  const yr = /^\d{4}/.exec(periodKey)?.[0] || startDate.slice(0, 4) || '2026'
  return [1, 2, 3, 4].map((q, i) => {
    const key = `${yr}-Q${q}`
    const child = children.find((c) => c.periodKey === key) ?? null
    const rp = reportPhases.find((p) => p.label.toUpperCase().includes(`Q${q}`)) ?? reportPhases[i]
    const text = rp?.text || child?.summary || child?.title || ''
    const sh = text ? matchSceneHint(hints, text) : null
    const fm = text ? dayFormFor(text) : null
    return {
      label: `Q${q}`,
      shortLabel: `Q${q}`,
      text,
      dateStart: child?.startDate ?? `${yr}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`,
      dateEnd: child?.endDate ?? `${yr}-${String(q * 3).padStart(2, '0')}-28`,
      child,
      score: null,
      formId: sh ? sh.formId : (fm ? fm.formId : null),
      form: sh ? sh.form : (fm ? fm.form : null),
      hintTitle: sh?.title ?? null,
      hintLine: sh?.oneLine ?? null,
    }
  })
}

function defaultLaneForm(lane: string): number {
  if (/進步|退步|開始認同|不再認同/.test(lane)) return DAY_FORM.reef
  if (/推進|停滯/.test(lane)) return DAY_FORM.cargo
  return DAY_FORM.knot
}

/** 週／月／季／年報 Detail → 完整結構化資料（確保每段每行子項都找得到，絕不漏資料） */
export function parsePeriod(input: PeriodInput): ParsedPeriod {
  const { level, periodKey, detail, children, milestones } = input
  const startDate = detail?.startDate ?? ''
  const endDate = detail?.endDate ?? ''
  const rawBody = detail?.bodyMd?.trim() ?? ''
  const hints = rawBody ? parseSceneHints(rawBody) : []
  const bodyMd = rawBody ? stripSceneComments(rawBody) : ''
  const parsed = bodyMd ? parseReportSections(bodyMd) : { title: null, intro: '', sections: [] }

  let overview = ''
  let keyword: string | null = null
  const reportPhases: Array<{ label: string; text: string }> = []
  const lanes: PeriodLane[] = []
  const threads: PeriodThread[] = []
  const turns: PeriodTurn[] = []
  const spectrums: PeriodSpectrum[] = []
  const people: PeriodPerson[] = []
  const cases: PeriodCase[] = []
  const tasks: PeriodTask[] = []
  let taskLead = ''
  let nextTitle = ''
  let nextLead = ''
  const nextBullets: string[] = []
  const topics: PeriodTopic[] = []

  const addLane = (lane: string, text: string, sectionTitle: string, prose: string) => {
    const clean = stripNoise(text)
    if (!clean || NONE_RE.test(clean)) return
    const sh = matchSceneHint(hints, clean, `${lane}｜${clean}`)
    lanes.push({
      lane,
      text: clean,
      sectionTitle,
      matchedProse: matchProse(prose, clean),
      formId: sh ? sh.formId : defaultLaneForm(lane),
      hintTitle: sh?.title ?? null,
      hintLine: sh?.oneLine ?? null,
    })
  }

  const addTopic = (title: string, lead: string, bullets: string[]) => {
    const cleanLead = stripNoise(lead)
    const cleanBullets = bullets.map(stripNoise).filter((b) => b && !NONE_RE.test(b))
    if (!cleanLead && cleanBullets.length === 0) return
    const probe = `${title} ${cleanLead} ${cleanBullets[0] ?? ''}`
    const sh = matchSceneHint(hints, cleanBullets[0] ?? cleanLead, probe)
    const fm = dayFormFor(probe, title)
    topics.push({
      title,
      lead: cleanLead,
      bullets: cleanBullets,
      form: sh ? sh.form : fm.form,
      formId: sh ? sh.formId : fm.formId,
      hintTitle: sh?.title ?? null,
      hintLine: sh?.oneLine ?? null,
    })
  }

  const pushSection = (s: ReportSection) => {
    const title = s.title.trim()
    // 1. 代表詞語（舊版月／季／年報）：保留逐行切出中文，不把英文併進來
    if (/代表詞語/.test(title)) {
      const zhLine = s.body.split('\n').map((l) => stripNoise(l)).find((l) => /^中文[：:]/.test(l))
      keyword = zhLine ? zhLine.replace(/^中文[：:]\s*/, '').trim() : stripNoise(s.body.split('\n')[0] ?? '')
      return
    }
    // 1.5 下週觀察／下月方向／下季策略／明年展望／給未來自己的一句話（先於 hero，避免「一句話」被 hero 吃掉）
    if (s.kind === 'next' || /展望|三大核心目標|給未來自己/.test(title)) {
      const rich = extractRichBullets(s.body)
      if (!nextTitle) nextTitle = title
      if (rich.prose) nextLead = [nextLead, rich.prose].filter(Boolean).join('\n')
      nextBullets.push(...rich.bullets, ...rich.tableRows.map((r) => `${r.label}：${r.text}`))
      return
    }
    // 2. 概覽／主題／一句話（hero）
    if (s.kind === 'hero' && !/趨勢分析|成長軌跡|案件量/.test(title)) {
      const v = parseViz(s.body)
      const rich = extractRichBullets(v.lead)
      const txt = [rich.prose, ...rich.bullets].filter(Boolean).join('\n')
      if (txt) overview = [overview, txt].filter(Boolean).join('\n')
      if (rich.tableRows.length > 0) {
        addTopic(title, '', rich.tableRows.map((r) => `${r.label}：${r.text}`))
      }
      for (const it of v.items) {
        if (it.kind === 'phase') reportPhases.push({ label: it.label, text: stripNoise(it.text) })
        else if (it.kind === 'lane') addLane(it.lane, it.text, title, rich.prose)
        else if (it.kind === 'thread') threads.push({ name: it.name, cells: it.cells, text: stripNoise(it.text), sectionTitle: title, matchedProse: matchProse(rich.prose, it.name) })
        else if (it.kind === 'day') turns.push({ date: it.date, dayIx: detectDayInSpan(it.date, startDate, endDate), text: stripNoise(it.text), sectionTitle: title, matchedProse: matchProse(rich.prose, it.text), formId: DAY_FORM.beacon, hintTitle: null, hintLine: null })
      }
      return
    }
    // 3. 任務進度
    if (s.kind === 'tasks') {
      const tl = parseTaskLines(s.body)
      const rich = extractRichBullets(s.body)
      if (tl) {
        for (const t of tl) tasks.push({ text: stripNoise(t.text), kind: t.kind, date: t.date })
        if (rich.prose) taskLead = [taskLead, rich.prose].filter(Boolean).join('\n')
      } else {
        const clean = stripNoise(s.body)
        if (clean && !NONE_RE.test(clean)) {
          taskLead = [taskLead, clean].filter(Boolean).join('\n')
          const hasOverdue = /逾期\s*[1-9]/.test(clean)
          const sents = clean.split(/[。！？\n]+/).map((x) => x.trim()).filter(Boolean)
          for (const st of sents.slice(0, 2)) {
            tasks.push({ text: st, kind: hasOverdue && /逾期/.test(st) ? 'overdue' : 'due', date: null })
          }
        }
      }
      return
    }
    // 4. 人事協同
    if (s.kind === 'people') {
      const ents = splitEntries(s.body)
      if (ents) {
        for (const e of ents) {
          const { name, meta } = cleanEntryHead(e.head)
          const pb = parsePersonBody(e.body)
          const sh = matchSceneHint(hints, `${name} ${pb.observe ?? ''} ${pb.raw}`)
          people.push({
            name,
            meta,
            observe: pb.observe,
            guide: pb.guide,
            raw: pb.raw,
            dayIx: detectDayInSpan(`${meta} ${e.body}`, startDate, endDate),
            formId: sh ? sh.formId : DAY_FORM.person,
            hintTitle: sh?.title ?? null,
            hintLine: sh?.oneLine ?? null,
          })
        }
      } else {
        const rich = extractRichBullets(s.body)
        addTopic(title, rich.prose, rich.bullets)
      }
      return
    }
    // 5. 專案／案件脈絡
    if (s.kind === 'cases') {
      const ents = splitEntries(s.body)
      if (ents) {
        for (const e of ents) {
          const { name, meta } = cleanEntryHead(e.head)
          const flow = parseCaseFlow(e.body)
          const progress = flow?.find((f) => f.label === '進展')?.text ?? null
          const blocker = flow?.find((f) => f.label === '卡關')?.text ?? null
          const next = flow?.find((f) => f.label === '下一步')?.text ?? null
          const sh = matchSceneHint(hints, `${name} ${progress ?? ''} ${e.body}`)
          cases.push({
            name,
            meta,
            flow,
            progress: progress ? stripNoise(progress) : null,
            blocker: blocker ? stripNoise(blocker) : null,
            next: next ? stripNoise(next) : null,
            raw: stripNoise(e.body),
            formId: sh ? sh.formId : DAY_FORM.cargo,
            hintTitle: sh?.title ?? null,
            hintLine: sh?.oneLine ?? null,
          })
        }
      } else {
        const rich = extractRichBullets(s.body)
        if (rich.tableRows.length > 0 && level === 'month') {
          for (const r of rich.tableRows) {
            if (/第\s*\d+\s*週/.test(r.label)) reportPhases.push({ label: r.label.replace(/[（(][^）)]*[）)]/g, '').replace(/\s+/g, ''), text: r.text })
          }
        }
        addTopic(title, rich.prose, [...rich.bullets, ...rich.tableRows.map((r) => `${r.label}：${r.text}`)])
      }
      return
    }
    // 6. 一般與視覺化段落（模式辨識、階段性轉折、趨勢分析、目標進度、長期模式、成長軌跡、價值觀、核心矛盾、舊格式段落）
    const v = parseViz(s.body)
    const rich = extractRichBullets(v.lead)
    let consumed = false

    for (const it of v.items) {
      consumed = true
      if (it.kind === 'phase') {
        reportPhases.push({ label: it.label, text: stripNoise(it.text) })
      } else if (it.kind === 'lane') {
        addLane(it.lane, it.text, title, rich.prose)
      } else if (it.kind === 'thread') {
        threads.push({
          name: it.name,
          cells: it.cells,
          text: stripNoise(it.text),
          sectionTitle: title,
          matchedProse: matchProse(rich.prose, `${it.name} ${it.text}`),
        })
      } else if (it.kind === 'day') {
        const clean = stripNoise(it.text)
        const sh = matchSceneHint(hints, clean, `${it.date} ${clean}`)
        turns.push({
          date: it.date,
          dayIx: detectDayInSpan(it.date, startDate, endDate),
          text: clean,
          sectionTitle: title,
          matchedProse: matchProse(rich.prose, clean),
          formId: sh ? sh.formId : DAY_FORM.beacon,
          hintTitle: sh?.title ?? null,
          hintLine: sh?.oneLine ?? null,
        })
      } else if (it.kind === 'spectrum') {
        spectrums.push({
          left: it.left,
          right: it.right,
          values: it.values,
          text: stripNoise(it.text),
          matchedProse: matchProse(rich.prose, `${it.left} ${it.right} ${it.text}`),
        })
      } else if (it.kind === 'stuck') {
        addLane('停滯', `${it.days} 天｜${it.text}`, title, rich.prose)
      } else if (it.kind === 'slot') {
        addTopic(title, `${it.slot}：${it.text}`, [])
      }
    }

    // 舊版月／季／年報的 ✅ / 🔲 核取方塊 → 推進 / 停滯（或 進步 / 退步）
    if (rich.checkDone.length > 0 || rich.checkOpen.length > 0) {
      consumed = true
      for (const d of rich.checkDone) addLane(level === 'quarter' ? '進步' : '推進', d, title, rich.prose)
      for (const o of rich.checkOpen) addLane(level === 'quarter' ? '退步' : '停滯', o, title, rich.prose)
    }

    // 表格列（如 2026-05 的第 1–5 週案件量統計）
    if (rich.tableRows.length > 0 && level === 'month') {
      for (const r of rich.tableRows) {
        if (/第\s*\d+\s*週/.test(r.label)) {
          reportPhases.push({ label: r.label.replace(/[（(][^）)]*[）)]/g, '').replace(/\s+/g, ''), text: r.text })
          consumed = true
        }
      }
    }

    // 轉折段落或年度十大事件：若沒寫成 [[日期]] 子項，從文字中抽出來
    if (!consumed && /轉折|十大事件/.test(title)) {
      const items = rich.bullets.length > 0 ? rich.bullets : (rich.prose ? rich.prose.split(/\n+/) : [])
      for (const item of items) {
        const clean = stripNoise(item)
        if (!clean) continue
        const sh = matchSceneHint(hints, clean)
        const fm = dayFormFor(clean)
        turns.push({
          date: /\b(\d{4}-\d{2}-\d{2})\b/.exec(clean)?.[1] ?? null,
          dayIx: detectDayInSpan(clean, startDate, endDate),
          text: clean,
          sectionTitle: title,
          matchedProse: null,
          formId: sh ? sh.formId : (level === 'year' ? fm.formId : DAY_FORM.beacon),
          hintTitle: sh?.title ?? null,
          hintLine: sh?.oneLine ?? null,
        })
      }
      consumed = items.length > 0
    }

    // 若這段有獨立內容卻尚未被上面結構化收錄（例如舊格式 運動回顧／工作回顧／資產變化／知識回顧／個人系統進展／多維度點評），收入 topics，確保不漏一段一行
    if (!consumed) {
      const allBullets = [...rich.bullets, ...rich.tableRows.map((r) => `${r.label}：${r.text}`)]
      addTopic(title, rich.prose, allBullets)
    } else if (rich.bullets.length > 0) {
      // 同一段同時有 viz items 與額外一般條列，不要丟掉額外條列
      addTopic(title, '', rich.bullets)
    }
  }

  for (const s of parsed.sections) pushSection(s)

  // 若整份報告沒有可認的段落標題（極早期純文字報告），以 intro 當概覽並拆出條目
  if (parsed.sections.length === 0 && parsed.intro) {
    const rich = extractRichBullets(parsed.intro)
    overview = rich.prose
    if (rich.bullets.length > 0) addTopic(LEVEL_UNIT[level], '', rich.bullets)
  }

  // 補 echo 裡可能漏掉的日期
  if (turns.length === 0 && overview) {
    const e = parseEcho(overview)
    for (const it of e.items) {
      if (it.kind === 'day') turns.push({ date: it.date, dayIx: detectDayInSpan(it.date, startDate, endDate), text: stripNoise(it.text), sectionTitle: '概覽', matchedProse: null, formId: DAY_FORM.beacon, hintTitle: null, hintLine: null })
    }
  }

  const phases = buildBasePhases(level, periodKey, startDate, endDate, children, reportPhases, hints)
  const msInfo = buildMilestoneClusters(milestones)

  const title = stripNoise(
    detail?.title && detail.title !== periodKey
      ? detail.title
      : overview.split(/[。！？\n]/)[0] || keyword || periodKey,
  )

  const hasContent = Boolean(
    overview || keyword || lanes.length || threads.length || turns.length || spectrums.length ||
    people.length || cases.length || tasks.length || taskLead || nextLead || nextBullets.length ||
    topics.length || msInfo.clusters.length || phases.some((p) => p.text || p.child?.hasReport),
  )

  return {
    level,
    periodKey,
    startDate,
    endDate,
    title,
    keyword,
    overview,
    phases,
    lanes,
    threads,
    turns,
    spectrums,
    people,
    cases,
    tasks,
    taskLead,
    nextTitle,
    nextLead,
    nextBullets,
    topics,
    milestones: msInfo.clusters,
    milestoneTotal: msInfo.total,
    milestoneAvg: msInfo.avg,
    tideRatio: msInfo.tideRatio,
    hasContent,
  }
}

/** 由這一期真實內容算出海況與氣氛（確保兩期看起來明顯不同） */
function periodWeather(p: ParsedPeriod) {
  const scores = p.phases.map((x) => x.score).filter((x): x is number => x !== null)
  const avgScore = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : null
  const scoreNorm = avgScore !== null ? clamp((avgScore - 58) / 26, 0, 1) : null
  const emptyDays = p.level === 'week' ? p.phases.filter((x) => x.formId === null).length : 0

  const positiveCount = p.lanes.filter((l) => /延續|推進|進步|強化|新出現|新浮現|開始認同/.test(l.lane)).length
  const frictionCount =
    p.lanes.filter((l) => /斷裂|停滯|退步|鬆動|不再認同/.test(l.lane)).length +
    p.tasks.filter((t) => t.kind === 'overdue').length +
    p.cases.filter((c) => c.blocker && !NONE_RE.test(c.blocker)).length
  const ratio = (positiveCount + 0.5) / (positiveCount + frictionCount + 1.2)
  const base = scoreNorm !== null ? mix(scoreNorm, ratio, 0.30) : mix(ratio, p.tideRatio, 0.48)
  // 讓不同月份／不同期號依其真實節奏（有轉折、有缺日報、推進/停滯比例）拉開天色與海霧
  const keySeed = [...p.periodKey].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) % 100
  const seasonShift = ((keySeed / 100) - 0.5) * 0.22

  return {
    aura: clamp(0.18 + base * 0.76 + (p.tideRatio - 0.5) * 0.24, 0.14, 0.98),
    fog: clamp(0.06 + (1 - base) * 0.56 + (emptyDays >= 3 ? 0.14 : 0) + (frictionCount > 3 ? 0.12 : 0), 0.04, 0.76),
    flow: clamp(0.26 + p.tideRatio * 0.62, 0.18, 0.96),
    clarity: clamp(0.28 + base * 0.64, 0.18, 0.98),
    rough: clamp(0.10 + (1 - base) * 0.56, 0.08, 0.80),
    timeShift: clamp(0.42 + seasonShift + (1 - base) * 0.16, 0.16, 0.72),
    avgScore: avgScore !== null ? Math.round(avgScore) : null,
  }
}

type PeriodEntry =
  | { kind: 'phase'; ix: number; phase: PeriodPhase }
  | { kind: 'turn'; ix: number; item: PeriodTurn; extra?: PeriodTurn[] }
  | { kind: 'thread'; ix: number; item: PeriodThread }
  | { kind: 'lane'; ix: number; item: PeriodLane; extra?: PeriodLane[] }
  | { kind: 'spectrum'; ix: number; item: PeriodSpectrum }
  | { kind: 'person'; ix: number; item: PeriodPerson; extra?: PeriodPerson[] }
  | { kind: 'case'; ix: number; item: PeriodCase; extra?: PeriodCase[] }
  | { kind: 'task'; ix: number; item: PeriodTask; extra?: PeriodTask[] }
  | { kind: 'topic'; ix: number; item: PeriodTopic; extra?: PeriodTopic[] }
  | { kind: 'next'; title: string; lead: string; bullets: string[] }
  | { kind: 'milestone'; ix: number; item: PeriodMilestoneCluster }

function childHash(child: PeriodChildInfo | null): string | null {
  if (!child) return null
  if (child.level === 'day') return `#past/timeline/day/${child.periodKey}`
  return `#past/timeline/${child.level}/${child.periodKey}`
}

function periodDisplayName(level: PeriodLevel, periodKey: string, startDate: string, endDate: string): string {
  if (level === 'week') {
    const wm = /W(\d{1,2})/i.exec(periodKey)
    const range = startDate && endDate ? `${md(startDate)}–${md(endDate)}` : ''
    return wm ? `第 ${Number(wm[1])} 週${range ? `・${range}` : ''}` : (range || periodKey)
  }
  if (level === 'month') {
    const mm = /^(\d{4})-(\d{2})$/.exec(periodKey)
    return mm ? `${mm[1]} 年 ${Number(mm[2])} 月` : periodKey
  }
  if (level === 'quarter') {
    const qm = /^(\d{4})-(Q[1-4])$/i.exec(periodKey)
    return qm ? `${qm[1]} 年 ${qm[2]!.toUpperCase()}` : periodKey
  }
  return `${periodKey} 年`
}

function phaseAxisTitle(level: PeriodLevel, p: PeriodPhase): string {
  if (level === 'week') return p.label
  if (level === 'month') return p.label
  if (level === 'quarter') return p.label
  return p.label
}

function laneAux(lane: string): number {
  if (/進步|開始認同/.test(lane)) return 1
  if (/退步|不再認同/.test(lane)) return -1
  if (/推進/.test(lane)) return 0.85
  if (/停滯/.test(lane)) return -1
  if (/斷裂|鬆動/.test(lane)) return 1
  if (/新出現|新浮現/.test(lane)) return 2
  return 0
}

/** 週／月／季／年報 → 3D 海面場景（Story） */
export function periodStory(input: PeriodInput): Story {
  const p = parsePeriod(input)
  const weather = periodWeather(p)
  const MAX = 28
  const entries: PeriodEntry[] = []

  // 1. 子期水域站點（週＝7 天、月＝各週、季＝3 月、年＝Q1–Q4）
  p.phases.forEach((phase, ix) => {
    entries.push({ kind: 'phase', ix, phase })
  })

  // 計算剩餘額度，依優先序分配，超出額度時合併進同類卡片的 rows，確保「每段每行子項都找得到」
  const pushGrouped = <T,>(
    list: readonly T[],
    cap: number,
    make: (item: T, ix: number, extra?: T[]) => PeriodEntry,
  ) => {
    if (list.length === 0 || cap <= 0) return
    const take = Math.min(list.length, cap)
    for (let i = 0; i < take; i++) {
      const extra = i === take - 1 && list.length > take ? list.slice(take) : undefined
      entries.push(make(list[i]!, i, extra))
    }
  }

  const hasNext = Boolean(p.nextLead || p.nextBullets.length > 0)
  const reservedNext = hasNext ? 1 : 0
  const reservedMs = Math.min(3, p.milestones.length)
  const remain = () => Math.max(0, MAX - entries.length - reservedNext - reservedMs)

  // 2. 階段性轉折 / 關鍵轉折
  pushGrouped(p.turns, Math.min(3, remain()), (item, ix, extra) => ({ kind: 'turn', ix, item, ...(extra ? { extra } : {}) }))
  // 3. 出現格繩索（threads）
  for (let i = 0; i < Math.min(3, p.threads.length, remain()); i++) entries.push({ kind: 'thread', ix: i, item: p.threads[i]! })
  // 4. 矛盾光譜（季報核心矛盾）
  for (let i = 0; i < Math.min(2, p.spectrums.length, remain()); i++) entries.push({ kind: 'spectrum', ix: i, item: p.spectrums[i]! })
  // 5. 人（週報人事協同）
  pushGrouped(p.people, Math.min(4, remain()), (item, ix, extra) => ({ kind: 'person', ix, item, ...(extra ? { extra } : {}) }))
  // 6. 案件（週報專案船）
  pushGrouped(p.cases, Math.min(4, remain()), (item, ix, extra) => ({ kind: 'case', ix, item, ...(extra ? { extra } : {}) }))
  // 7. 分欄（延續／斷裂／新出現、推進／停滯、進步／退步、強化／鬆動／新浮現、開始認同／不再認同）
  const laneCap = Math.min(p.level === 'month' || p.level === 'quarter' ? 7 : 4, remain())
  pushGrouped(p.lanes, laneCap, (item, ix, extra) => ({ kind: 'lane', ix, item, ...(extra ? { extra } : {}) }))
  // 8. 任務浮標
  pushGrouped(p.tasks, Math.min(2, remain()), (item, ix, extra) => ({ kind: 'task', ix, item, ...(extra ? { extra } : {}) }))
  // 9. 其他段落（舊格式與年報各主題）
  pushGrouped(p.topics, Math.min(6, remain()), (item, ix, extra) => ({ kind: 'topic', ix, item, ...(extra ? { extra } : {}) }))
  // 10. 地平線遠光（下週／下月／下季／明年）
  if (hasNext && entries.length < MAX) {
    entries.push({ kind: 'next', title: p.nextTitle || '遠方觀察', lead: p.nextLead, bullets: p.nextBullets })
  }
  // 11. 里程碑海面浮物（0 不畫）
  for (let i = 0; i < Math.min(3, p.milestones.length) && entries.length < MAX; i++) {
    entries.push({ kind: 'milestone', ix: i, item: p.milestones[i]! })
  }

  const things: Thing[] = entries.map((e, idx): Thing => {
    switch (e.kind) {
      case 'phase':
        return { id: `phase:${e.ix}`, name: e.phase.hintTitle ? shortenPhrase(e.phase.hintTitle, 9) : e.phase.label, shape: 'lantern', cells: [{ icon: null, text: e.phase.shortLabel, strong: true }] }
      case 'turn':
        return { id: `turn:${e.ix}`, name: shortenPhrase(e.item.hintTitle || e.item.text, 9), shape: 'tower', cells: [{ icon: null, text: '轉折', strong: true }] }
      case 'thread':
        return { id: `thread:${e.ix}`, name: shortenPhrase(e.item.name, 9), shape: 'stone', cells: [{ icon: null, text: '脈絡', strong: true }] }
      case 'lane':
        return { id: `lane:${e.ix}`, name: shortenPhrase(e.item.hintTitle || `${e.item.lane}・${e.item.text}`, 9), shape: 'boat', cells: [{ icon: null, text: e.item.lane, strong: true }] }
      case 'spectrum':
        return { id: `spec:${e.ix}`, name: shortenPhrase(`${e.item.left}↔${e.item.right}`, 11), shape: 'boat', cells: [{ icon: null, text: '矛盾', strong: true }] }
      case 'person':
        return { id: `person:${e.ix}`, name: shortenPhrase(e.item.hintTitle || e.item.name, 9), shape: 'lantern', cells: [{ icon: null, text: '人', strong: true }] }
      case 'case':
        return { id: `case:${e.ix}`, name: shortenPhrase(e.item.hintTitle || e.item.name, 9), shape: 'boat', cells: [{ icon: null, text: '案件', strong: true }] }
      case 'task':
        return { id: `task:${e.ix}`, name: shortenPhrase(e.item.text, 9), shape: 'bottle', cells: [{ icon: null, text: e.item.kind === 'overdue' ? '逾期' : '任務', strong: true }] }
      case 'topic':
        return { id: `topic:${e.ix}`, name: shortenPhrase(e.item.hintTitle || e.item.title, 9), shape: 'lantern', cells: [{ icon: null, text: shortenPhrase(e.item.title, 6), strong: true }] }
      case 'next':
        return { id: 'next', name: shortenPhrase(e.title, 9), shape: 'tower', cells: [{ icon: null, text: '遠光', strong: true }] }
      case 'milestone':
        return { id: `ms:${e.item.key}`, name: `${e.item.label} ${e.item.count}${e.item.unit}`, shape: 'bottle', cells: [{ icon: null, text: e.item.label, strong: true }] }
    }
  })

  // ── 依層級安排海面空間座標（每種層級有自己一眼認得的幾何：週＝轉彎航路、月＝平行船列、季＝起伏礁島、年＝四季圓環） ──
  const turnDayIx = p.turns.find((t) => t.dayIx !== null)?.dayIx ?? null

  const phaseSpot = (k: number, n: number, c: Ctx): { x: number; y: number; z: number; s: number } => {
    const u = n <= 1 ? 0.5 : k / (n - 1)
    if (p.level === 'week') {
      // 七天是一條橫越海面的寬航路；轉折那天航路真的急轉彎（依轉折日奇偶朝不同象限折出明顯差異）
      const bendDir = turnDayIx !== null && turnDayIx % 2 === 0 ? 1 : -1
      const bend = turnDayIx !== null && k >= turnDayIx ? (k - turnDayIx + 1) * 0.22 : 0
      const a = (c.narrow ? -0.78 : -0.76) + u * (c.narrow ? 1.56 : 1.66)
      const D = (c.narrow ? 10.6 : 9.2) + Math.sin(u * Math.PI) * (bendDir > 0 ? 4.4 : 2.2) + bend * (bendDir > 0 ? 4.6 : -2.6)
      return { x: seaX(clamp(a + bend * 0.18 * bendDir, -0.92, 0.98), Math.max(7.2, D), c.narrow), y: 0.06, z: 3 - Math.max(7.2, D), s: c.narrow ? 0.64 : 0.88 }
    }
    if (p.level === 'month') {
      // 第 1 週 → 第 N 週：由近左到遠右拉開的寬闊月度航道
      const a = (c.narrow ? -0.68 : -0.66) + u * (c.narrow ? 1.38 : 1.48)
      const D = (c.narrow ? 10.0 : 9.0) + u * (c.narrow ? 12.0 : 12.6)
      return { x: seaX(a, D, c.narrow), y: 0.06, z: 3 - D, s: c.narrow ? 0.78 : 1.04 }
    }
    if (p.level === 'quarter') {
      // 三個月跨海排成開闊長弧
      const a = (u - 0.5) * (c.narrow ? 1.44 : 1.64)
      const D = (c.narrow ? 14.5 : 13.0) + Math.abs(u - 0.5) * 6.0
      return { x: seaX(a, D, c.narrow), y: 0.06, z: 3 - D, s: c.narrow ? 0.92 : 1.24 }
    }
    // year：Q1→Q4 四片海連成一整個寬廣海上圓環！
    const ang = -Math.PI * 0.75 + k * (Math.PI * 0.5)
    const rx = c.narrow ? 0.78 : 0.88
    const D = (c.narrow ? 20.0 : 18.8) - Math.sin(ang) * (c.narrow ? 6.8 : 7.4)
    return { x: seaX(Math.cos(ang) * rx, D, c.narrow), y: 0.08, z: 3 - D, s: c.narrow ? 1.06 : 1.38 }
  }

  const byKind = <K extends PeriodEntry['kind']>(k: K) => entries.map((e, i) => ({ e, i })).filter((x): x is { e: Extract<PeriodEntry, { kind: K }>; i: number } => x.e.kind === k)
  const phaseList = byKind('phase')
  const turnList = byKind('turn')
  const threadList = byKind('thread')
  const laneList = byKind('lane')
  const specList = byKind('spectrum')
  const personList = byKind('person')
  const caseList = byKind('case')
  const taskList = byKind('task')
  const topicList = byKind('topic')
  const msList = byKind('milestone')

  const spotOf = (i: number, c: Ctx): { x: number; y: number; z: number; s: number } => {
    const e = entries[i]!
    const altScale = 1 + (ALTITUDE[p.level] - 1) * 0.14
    if (e.kind === 'phase') return phaseSpot(e.ix, phaseList.length, c)
    if (e.kind === 'turn') {
      const k = turnList.findIndex((x) => x.i === i)
      if (e.item.dayIx !== null && phaseList[e.item.dayIx]) {
        const base = phaseSpot(e.item.dayIx, phaseList.length, c)
        return { x: base.x + (k % 2 === 0 ? 0.8 : -0.8), y: 0.08, z: base.z - 2.2 - k * 1.4, s: (c.narrow ? 0.78 : 0.98) * altScale }
      }
      const D = (c.narrow ? 18.0 : 17.0) + k * 2.8 + ALTITUDE[p.level] * 1.4
      return { x: seaX(-0.18 + k * 0.36, D, c.narrow), y: 0.08, z: 3 - D, s: (c.narrow ? 0.78 : 1.0) * altScale }
    }
    if (e.kind === 'person') {
      const k = personList.findIndex((x) => x.i === i)
      const dayRef = e.item.dayIx ?? Math.min(phaseList.length - 1, Math.floor(((k + 0.5) / Math.max(1, personList.length)) * phaseList.length))
      const base = phaseSpot(Math.max(0, dayRef), Math.max(1, phaseList.length), c)
      const spreadX = ((k % 2 === 0 ? -1 : 1) * (1.2 + Math.floor(k / 2) * 0.8))
      return { x: base.x + spreadX, y: 0.04, z: base.z + 2.4 + (k % 2) * 1.1, s: c.narrow ? 0.64 : 0.82 }
    }
    if (e.kind === 'case') {
      const k = caseList.findIndex((x) => x.i === i)
      const D = (c.narrow ? 11.4 : 10.4) + k * 3.4
      const a = (c.narrow ? 0.54 : 0.72) + (k % 2 === 0 ? 0.18 : -0.08)
      return { x: seaX(a, D, c.narrow), y: 0.06, z: 3 - D, s: c.narrow ? 0.72 : 0.96 }
    }
    if (e.kind === 'thread') {
      const k = threadList.findIndex((x) => x.i === i)
      const D = (c.narrow ? 7.6 : 7.0) + k * 2.5 + (ALTITUDE[p.level] - 1) * 1.8
      const a = (c.narrow ? -0.44 : -0.62) + k * 0.28
      return { x: seaX(a, D, c.narrow), y: 0.06, z: 3 - D, s: (c.narrow ? 0.44 : 0.60) * altScale }
    }
    if (e.kind === 'lane') {
      const k = laneList.findIndex((x) => x.i === i)
      const isGood = laneAux(e.item.lane) >= 0 && laneAux(e.item.lane) !== 1
      const D = (c.narrow ? 13.8 : 12.6) + Math.floor(k / 2) * 4.2 + (ALTITUDE[p.level] - 1) * 2.2
      const side = isGood
        ? (c.narrow ? 0.42 : 0.56) + (k % 2) * (c.narrow ? 0.32 : 0.38)
        : (c.narrow ? -0.52 : -0.64) - (k % 2) * (c.narrow ? 0.24 : 0.30)
      const y = e.item.formId === DAY_FORM.reef ? (laneAux(e.item.lane) < 0 ? -0.14 : 0.14) : 0.08
      return { x: seaX(side, D, c.narrow), y, z: 3 - D, s: (c.narrow ? 0.74 : 1.02) * altScale }
    }
    if (e.kind === 'spectrum') {
      const k = specList.findIndex((x) => x.i === i)
      const D = (c.narrow ? 15.8 : 15.0) + k * 3.2 + (ALTITUDE[p.level] - 1) * 1.4
      return { x: seaX(0.06, D, c.narrow), y: 0.08, z: 3 - D, s: (c.narrow ? 0.68 : 0.90) * altScale }
    }
    if (e.kind === 'task') {
      const k = taskList.findIndex((x) => x.i === i)
      const D = (c.narrow ? 5.8 : 5.4) + k * 1.8
      return { x: seaX((c.narrow ? -0.58 : -0.62) + k * 0.24, D, c.narrow), y: 0.06, z: 3 - D, s: c.narrow ? 0.54 : 0.68 }
    }
    if (e.kind === 'topic') {
      const k = topicList.findIndex((x) => x.i === i), n = Math.max(1, topicList.length)
      const u = n <= 1 ? 0.5 : k / (n - 1)
      const D = (c.narrow ? 14.5 : 13.8) + (k % 2) * 4.4 + (ALTITUDE[p.level] - 1) * 2.4
      const a = (u - 0.5) * (c.narrow ? 1.15 : 1.32)
      return { x: seaX(a, D, c.narrow), y: 0.06, z: 3 - D, s: (c.narrow ? 0.68 : 0.92) * altScale }
    }
    if (e.kind === 'next') {
      const D = (c.narrow ? 24.5 : 23.5) + (ALTITUDE[p.level] - 1) * 4.0
      return { x: seaX(c.narrow ? 0.08 : 0.14, D, c.narrow), y: 0.14, z: 3 - D, s: (c.narrow ? 0.95 : 1.28) * altScale }
    }
    // milestone：近處海面漂浮物，潮位高低直接反映比平均多或少
    const k = msList.findIndex((x) => x.i === i)
    const D = (c.narrow ? 6.4 : 6.0) + k * 2.1 + (ALTITUDE[p.level] - 1) * 1.6
    const a = (c.narrow ? 0.18 : 0.28) + k * 0.24
    const tideY = mix(-0.08, 0.22, p.tideRatio)
    return { x: seaX(a, D, c.narrow), y: tideY, z: 3 - D, s: (c.narrow ? 0.56 : 0.74) * altScale }
  }

  const axisN = Math.max(1, phaseList.length)
  const defaultStop = axisN - 1

  const put = (i: number, c: Ctx): Put | null => {
    const e = entries[i]!
    const sp = spotOf(i, c)
    const activePhaseIx = clamp(c.day, 0, axisN - 1)

    if (e.kind === 'phase') {
      const reached = e.ix <= activePhaseIx
      const current = e.ix === activePhaseIx
      const hasData = e.phase.formId !== null
      const scoreLit = e.phase.score !== null ? clamp(0.42 + (e.phase.score - 45) / 55, 0.35, 1.2) : 0.92
      const lit = reached ? (current ? 1.2 : hasData ? scoreLit : 0.55) : 0.14
      const form = e.phase.formId ?? DAY_FORM.waterspot
      return {
        x: sp.x, y: reached ? sp.y + (current ? 0.12 : 0) : -0.10, z: sp.z, s: hasData ? sp.s : sp.s * 0.85,
        lit, fog: reached ? 0 : 0.65, form, yaw: -0.24 + (e.ix % 2) * 0.44, quiet: true, focus: current,
        first: 0, n: 1,
        sub: e.phase.score !== null ? `${e.phase.shortLabel}・${e.phase.score} 分` : (hasData ? e.phase.shortLabel : `${e.phase.shortLabel}・空水域`),
        top: hasData ? sp.s * 1.48 : sp.s * 0.72, zoom: 4.0,
      }
    }
    if (e.kind === 'turn') {
      const reached = e.item.dayIx === null || e.item.dayIx <= activePhaseIx
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: reached ? 1.15 : 0.22, fog: reached ? 0 : 0.55,
        form: e.item.formId, yaw: 0.18, quiet: true, focus: false,
        first: 0, n: 1, sub: e.item.date ? `轉折・${md(e.item.date)}` : '關鍵轉折', top: sp.s * 1.82, zoom: 4.6,
      }
    }
    if (e.kind === 'thread') {
      const on = e.item.cells.filter(Boolean).length
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: 0.96,
        form: DAY_FORM.chain12, aux: packThreadMask(e.item.cells), tall: e.item.cells.length, yaw: 0,
        quiet: true, focus: false, first: 0, n: 1,
        sub: `脈絡・${on}／${e.item.cells.length} ${p.level === 'week' ? '天' : p.level === 'month' ? '月' : '期'}`,
        top: sp.s * 0.85, zoom: 4.8,
      }
    }
    if (e.kind === 'lane') {
      const aux = laneAux(e.item.lane)
      const isBad = /斷裂|停滯|退步|鬆動|不再認同/.test(e.item.lane)
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: isBad ? 0.72 : 1.02, ember: isBad ? 0.78 : 0,
        form: e.item.formId, aux, yaw: isBad ? 0.28 : -0.26, quiet: true, focus: false,
        first: 0, n: 1, sub: e.item.lane, late: isBad, top: sp.s * 1.42, zoom: 4.4,
      }
    }
    if (e.kind === 'spectrum') {
      // 矛盾走向：隨時間軸逐月（逐格）偏向哪一岸！
      const vIdx = clamp(Math.floor((activePhaseIx / Math.max(1, axisN - 1)) * e.item.values.length), 0, Math.max(0, e.item.values.length - 1))
      const v = e.item.values[vIdx] ?? 3
      const bias = (v - 3) / 2
      const eff = c.pull === i ? -bias : bias
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: c.pull === i ? 1.2 : 0.95,
        form: DAY_FORM.tugboat, aux: eff, yaw: 0.05, tilt: eff * 0.14, quiet: true, focus: false,
        first: 0, n: 1, sub: v <= 2 ? `偏${e.item.left}` : v >= 4 ? `偏${e.item.right}` : '拉扯之間', top: sp.s * 1.22, zoom: 4.8,
      }
    }
    if (e.kind === 'person') {
      const reached = e.item.dayIx === null || e.item.dayIx <= activePhaseIx
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: reached ? 0.96 : 0.25, fog: reached ? 0 : 0.5,
        form: e.item.formId, yaw: -0.18 + (e.ix % 2) * 0.36, quiet: true, focus: false,
        first: 0, n: 1, sub: e.item.meta ? shortenPhrase(e.item.meta, 8) : '協同人物', top: sp.s * 1.56, zoom: 3.8,
      }
    }
    if (e.kind === 'case') {
      const hasBlocker = Boolean(e.item.blocker && !NONE_RE.test(e.item.blocker))
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: hasBlocker ? 0.82 : 1.05, ember: hasBlocker ? 0.45 : 0,
        form: e.item.formId, aux: hasBlocker ? -1 : 0.85, yaw: -0.32 + (e.ix % 2) * 0.2, quiet: true, focus: false,
        first: 0, n: 1, sub: hasBlocker ? '案件・拖錨卡關' : '案件・推進中', late: hasBlocker, top: sp.s * 1.38, zoom: 4.4,
      }
    }
    if (e.kind === 'task') {
      const over = e.item.kind === 'overdue'
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: over ? 1.08 : 0.86, ember: over ? 0.95 : 0, tilt: over ? 0.22 : 0.04,
        form: DAY_FORM.taskbuoy, aux: over ? 1 : 0, yaw: 0.15, quiet: true, focus: false,
        first: 0, n: 1, sub: over ? '逾期浮標' : e.item.date ? `到期 ${md(e.item.date)}` : '近岸任務', late: over, top: sp.s * 1.35, zoom: 3.8,
      }
    }
    if (e.kind === 'topic') {
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: 0.92,
        form: e.item.formId, yaw: -0.26 + (e.ix % 2) * 0.48, quiet: true, focus: false,
        first: 0, n: 1, sub: shortenPhrase(e.item.title, 7), top: sp.s * 1.48, zoom: 4.2,
      }
    }
    if (e.kind === 'next') {
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: 1.15,
        form: DAY_FORM.horizonlight, yaw: 0, quiet: true, focus: false,
        first: 0, n: 1, sub: '地平線遠光', top: sp.s * 1.68, zoom: 5.2,
      }
    }
    // milestone cluster
    const visCnt = clamp(e.item.count, 1, 8)
    const tideNote = p.milestoneAvg !== null
      ? (p.milestoneTotal! > p.milestoneAvg ? '潮位高於平均' : p.milestoneTotal! < p.milestoneAvg ? '潮位低於平均' : '與平均持平')
      : '本期海面成果'
    return {
      x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: 0.94,
      form: DAY_FORM.tidebottle, aux: e.item.style * 10 + visCnt, yaw: -0.15 + e.ix * 0.2, quiet: true, focus: false,
      first: 0, n: 1, sub: tideNote, top: sp.s * 0.92, zoom: 4.2,
    }
  }

  /** 航路連線（週＝七天航線與轉折點＋出現格繫繩、月＝各週航線、季＝三月弧線、年＝Q1→Q4 圓環） */
  const sky = (c: Ctx): { stars: Star[]; lines: Array<[number, number]>; notes: [] } => {
    const stars: Star[] = [], lines: Array<[number, number]> = []
    const activeIx = clamp(c.day, 0, axisN - 1)
    const phaseStars: number[] = []
    for (let k = 0; k < phaseList.length; k++) {
      const sp = phaseSpot(k, phaseList.length, c)
      const lit = k <= activeIx ? (k === activeIx ? 1.25 : 0.78) : 0.16
      const isTurn = turnDayIx !== null && k === turnDayIx
      phaseStars.push(stars.length)
      stars.push({ x: sp.x, y: sp.y + 0.18, z: sp.z, size: isTurn ? 46 : k === activeIx ? 34 : 20, lit, cool: isTurn ? 0 : 0.2 })
      if (k > 0) lines.push([phaseStars[k - 1]!, phaseStars[k]!])
    }
    // 年報：Q4 接回 Q1 連成一圈！
    if (p.level === 'year' && phaseStars.length === 4) {
      lines.push([phaseStars[3]!, phaseStars[0]!])
    }
    // 週報：〔名〕■□ 出現格 → 把出現的那幾天用海上繩索繫在一起，斷的那天看得出斷！
    if (p.level === 'week' && phaseList.length >= 2) {
      threadList.slice(0, 3).forEach(({ e }, tIdx) => {
        const yOff = 0.52 + tIdx * 0.24
        const cool = tIdx === 0 ? 0.1 : tIdx === 1 ? 0.65 : 0.9
        let prevStar = -1
        const n = Math.min(phaseList.length, e.item.cells.length)
        for (let d = 0; d < n; d++) {
          if (e.item.cells[d]) {
            const sp = phaseSpot(d, phaseList.length, c)
            const cur = stars.length
            stars.push({ x: sp.x, y: sp.y + yOff, z: sp.z, size: 14, lit: d <= activeIx ? 0.85 : 0.2, cool })
            if (prevStar >= 0) lines.push([prevStar, cur])
            prevStar = cur
          } else {
            prevStar = -1 // 斷的那天繩斷開！
          }
        }
      })
    }
    return { stars, lines, notes: [] }
  }

  const say = (c: Ctx): Say => {
    const fmtH = (s: string) => balanceTitle(shortenPhrase(s, c.narrow ? 16.5 : 17.5), c.narrow ? 9.2 : 9.6)
    const activeIx = clamp(c.day, 0, axisN - 1)
    const ph = p.phases[activeIx]
    if (c.pull !== null) {
      const e = entries[c.pull]
      if (e?.kind === 'spectrum') {
        return { h: fmtH(`${e.item.left}與${e.item.right}`), p: completeSentence(e.item.text || e.item.matchedProse || '', 42) }
      }
    }
    // 走到最後一站時講整期主題；拖動到前面某一站時講那一站的內容
    if (activeIx < defaultStop && ph) {
      if (ph.text) return { h: fmtH(ph.hintTitle || ph.text), p: completeSentence(ph.hintLine || ph.text, 40) }
      return { h: fmtH(`${ph.label}水面空著`), p: p.level === 'week' ? '這天拿不到日報，海面留空。' : '這一站沒有另外寫下明細。' }
    }
    if (p.keyword) {
      const ov = p.overview.split('\n')[0] ?? p.title
      return { h: fmtH(p.keyword), p: completeSentence(ov, 42) }
    }
    const ovParts = p.overview.split(/[。！？\n；]+/).map((x) => x.trim()).filter(Boolean)
    const mainClause = ovParts[0] || p.title
    const subClause = ovParts[1]
      ? completeSentence(ovParts[1], 40)
      : (p.turns[0] ? completeSentence(p.turns[0].text, 38) : p.nextLead ? completeSentence(p.nextLead, 38) : '')
    return { h: fmtH(mainClause || periodDisplayName(p.level, p.periodKey, p.startDate, p.endDate)), p: subClause }
  }

  const card = (i: number): ReturnType<Story['card']> => {
    const e = entries[i]!
    switch (e.kind) {
      case 'phase': {
        const ph = e.phase
        const href = childHash(ph.child)
        const drillWord = p.level === 'week' ? '降下去看這一天' : p.level === 'month' ? '降下去看這一週' : p.level === 'quarter' ? '降下去看這一個月' : '降下去看這一季'
        const link: CardLink | undefined = href ? { label: `${drillWord}（${ph.label}）`, hash: href } : undefined
        const nowText = ph.text || (p.level === 'week' ? '這天拿不到日報，海面留空。' : '這一站沒有單獨寫下段落。')
        const extraOverview = e.ix === defaultStop && p.overview && p.overview !== nowText ? p.overview : null
        return {
          title: ph.hintTitle ? shortenPhrase(ph.hintTitle, 14) : ph.label,
          state: ph.score !== null ? `${ph.label}・日報 ${ph.score} 分` : `${ph.label}${ph.child?.hasReport ? '・有報告可降下去' : '・未見下級報告'}`,
          now: nowText,
          ...(ph.hintLine && ph.hintLine !== nowText ? { say: ph.hintLine } : extraOverview ? { say: extraOverview } : {}),
          rows: [],
          turn: false,
          ...(link ? { link } : {}),
        }
      }
      case 'turn': {
        const rows: CardRow[] = (e.extra ?? []).map((x) => ({ text: x.text, ...(x.date ? { foot: md(x.date) } : {}) }))
        const link: CardLink | undefined = e.item.date ? { label: `走進 ${sayMd(e.item.date)}`, hash: `#past/timeline/day/${e.item.date}` } : undefined
        return {
          title: e.item.hintTitle ? shortenPhrase(e.item.hintTitle, 14) : (e.item.date ? `${sayMd(e.item.date)}的轉折` : '航路轉折'),
          state: e.item.sectionTitle,
          now: e.item.text,
          ...(e.item.matchedProse ? { say: e.item.matchedProse } : e.item.hintLine ? { say: e.item.hintLine } : {}),
          rows,
          turn: false,
          ...(link ? { link } : {}),
        }
      }
      case 'thread': {
        const on = e.item.cells.filter(Boolean).length
        const strip = e.item.cells.map((v) => (v ? '■' : '□')).join('')
        const missing = e.item.cells.map((v, idx) => (v ? null : idx + 1)).filter((x): x is number => x !== null)
        const unit = p.level === 'week' ? '天' : p.level === 'month' ? '月' : '期'
        return {
          title: e.item.name,
          state: `${e.item.cells.length} ${unit}裡出現 ${on} ${unit}${missing.length ? `（第 ${missing.join('、')} ${unit}斷開）` : '（未中斷）'}`,
          now: strip,
          ...(e.item.text ? { nowSub: e.item.text } : {}),
          ...(e.item.matchedProse ? { say: e.item.matchedProse } : {}),
          rows: [],
          turn: false,
        }
      }
      case 'lane': {
        const rows: CardRow[] = (e.extra ?? []).map((x) => ({ text: `${x.lane}：${x.text}` }))
        return {
          title: e.item.hintTitle ? shortenPhrase(e.item.hintTitle, 14) : e.item.lane,
          state: e.item.sectionTitle,
          now: e.item.text,
          ...(e.item.matchedProse ? { say: e.item.matchedProse } : e.item.hintLine ? { say: e.item.hintLine } : {}),
          rows,
          turn: false,
        }
      }
      case 'spectrum': {
        const v = e.item.values[e.item.values.length - 1] ?? 3
        const track = `${e.item.left}  ${[1, 2, 3, 4, 5].map((n) => (n === v ? '●' : '○')).join(' ')}  ${e.item.right}`
        return {
          title: `${e.item.left} ↔ ${e.item.right}`,
          state: `走向 ${e.item.values.join(' → ')}／5`,
          now: e.item.text || e.item.matchedProse || '兩端之間的拉扯。',
          nowSub: track,
          ...(e.item.matchedProse && e.item.matchedProse !== e.item.text ? { say: e.item.matchedProse } : {}),
          rows: [],
          turn: false,
        }
      }
      case 'person': {
        const facts: CardRow[] = []
        if (e.item.observe) facts.push({ text: '協同觀察', foot: e.item.observe })
        if (e.item.guide) facts.push({ text: '業務指南', foot: e.item.guide })
        const rows: CardRow[] = (e.extra ?? []).map((x) => ({ text: x.name, foot: x.observe || x.raw }))
        return {
          title: e.item.name,
          state: e.item.meta || '人事協同與業務畫像',
          now: e.item.observe ? `協同觀察：${e.item.observe}` : e.item.raw,
          ...(e.item.guide ? { say: `業務指南：${e.item.guide}` } : {}),
          rows,
          turn: false,
        }
      }
      case 'case': {
        const rows: CardRow[] = (e.extra ?? []).map((x) => ({ text: `${x.name}：${x.progress || x.raw}` }))
        return {
          title: e.item.name,
          state: e.item.meta || (e.item.blocker && !NONE_RE.test(e.item.blocker) ? '拖著錨的貨船' : '往前的貨船'),
          now: e.item.progress || e.item.raw,
          ...(e.item.blocker && !NONE_RE.test(e.item.blocker) ? { nowSub: `卡關點：${e.item.blocker}` } : {}),
          ...(e.item.next ? { say: `船頭前的燈（下一步）：${e.item.next}` } : {}),
          rows,
          turn: false,
        }
      }
      case 'task': {
        const rows: CardRow[] = (e.extra ?? []).map((x) => ({ text: x.text, ...(x.date ? { foot: `${x.kind === 'overdue' ? '逾期' : '到期'} ${md(x.date)}` } : {}), dim: x.kind !== 'overdue' }))
        return {
          title: e.item.kind === 'overdue' ? '逾期的浮標' : '近岸任務浮標',
          state: e.item.date ? `${e.item.kind === 'overdue' ? '逾期' : '到期'} ${e.item.date}` : '任務進度',
          now: e.item.text,
          ...(p.taskLead && p.taskLead !== e.item.text ? { say: completeSentence(p.taskLead, 50) } : {}),
          rows,
          turn: false,
        }
      }
      case 'topic': {
        const rows: CardRow[] = [
          ...e.item.bullets.map((b) => ({ text: b })),
          ...(e.extra ?? []).flatMap((x) => [{ text: `${x.title}：${x.lead || x.bullets[0] || ''}` }, ...x.bullets.slice(x.lead ? 0 : 1).map((b) => ({ text: b }))]),
        ]
        return {
          title: e.item.hintTitle ? shortenPhrase(e.item.hintTitle, 14) : e.item.title,
          state: periodDisplayName(p.level, p.periodKey, p.startDate, p.endDate),
          now: e.item.lead || e.item.bullets[0] || e.item.title,
          rows,
          turn: false,
        }
      }
      case 'next': {
        const rows: CardRow[] = e.bullets.map((b) => ({ text: b }))
        return {
          title: e.title,
          state: '地平線那頭還沒到的光',
          now: e.lead || e.bullets[0] || '',
          rows,
          turn: false,
        }
      }
      case 'milestone': {
        const m = e.item
        const cmp = p.milestoneAvg !== null
          ? `本期總成果 ${p.milestoneTotal}（近幾期平均 ${p.milestoneAvg}，${p.milestoneTotal! > p.milestoneAvg ? '潮位偏高' : p.milestoneTotal! < p.milestoneAvg ? '潮位偏低' : '持平'}）`
          : `本期海面成果合計 ${p.milestoneTotal ?? m.count}`
        const rows: CardRow[] = [
          ...m.titles.slice(0, 6).map((t) => ({ text: t })),
          ...(m.extra ?? []).map((ex) => ({ text: `${ex.label} ${ex.count} ${ex.unit}`, ...(ex.titles[0] ? { foot: shortenPhrase(ex.titles[0], 16) } : {}) })),
        ]
        return {
          title: `${m.label}・${m.count} ${m.unit}`,
          state: cmp,
          now: m.titles.length > 0 ? m.titles.slice(0, 3).join('、') : `這一期海面浮出 ${m.count} ${m.unit}${m.label}。`,
          rows,
          turn: false,
        }
      }
    }
  }

  const periodName = periodDisplayName(p.level, p.periodKey, p.startDate, p.endDate)
  const unitStr = weather.avgScore !== null ? `均分・${periodName}` : periodName

  return room({
    things,
    put,
    say,
    card,
    sky,
    turn: 'cells',
    unit: unitStr,
    wide: '看整片海',
    altitude: ALTITUDE[p.level],
    count: () => weather.avgScore ?? p.milestoneTotal,
    canPull: (i) => entries[i]?.kind === 'spectrum',
    rough: () => weather.rough,
    beam: () => (turnList.length > 0 || hasNext ? 0.55 : 0),
    atmo: (c) => ({
      time: clamp(mix(weather.timeShift - 0.16, weather.timeShift + 0.16, clamp(c.day, 0, Math.max(1, axisN - 1)) / Math.max(1, axisN - 1)), 0.12, 0.72),
      fog: weather.fog,
      aura: weather.aura,
      flip: 0,
      flow: weather.flow,
      clarity: weather.clarity,
    }),
    axis: {
      n: axisN,
      home: defaultStop,
      label: (i) => {
        const ph = p.phases[clamp(i, 0, axisN - 1)]
        return ph ? phaseAxisTitle(p.level, ph) : periodName
      },
      end: p.phases[axisN - 1]?.shortLabel ?? periodName,
      back: `回到${p.phases[axisN - 1]?.shortLabel ?? '期末'}`,
      play: `重播這${LEVEL_UNIT[p.level]}`,
      aria: `拖動時間，沿著這${LEVEL_UNIT[p.level]}的海面航行`,
    },
    note: (t) => {
      const ix = clamp(t, 0, axisN - 1)
      const ph = p.phases[ix]
      if (!ph) return ''
      return `第 ${ix + 1}／${axisN} 站${ph.score !== null ? `・${ph.score} 分` : ''}`
    },
    hint: '',
    turnHint: '左右拖動，看下一項',
    empty: input.loadError ? `這${LEVEL_UNIT[p.level]}暫時讀不到，等一下再試。` : `這${LEVEL_UNIT[p.level]}沒寫到。`,
  })
}
