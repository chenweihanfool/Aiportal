// 週／月／季／年報場景（同一片海，愈看愈遠）：純函式（不碰網路、不碰 DOM）。
// 沿用 reportSections.ts、milestones.ts、day.ts 的解析與 sceneHints.ts 的「場景行」；舊格式、缺日報、缺里程碑皆成立不拋錯。
import { PARTS, type Milestones, type PartKey } from '../milestones'
import { eachDay } from '../periodStats'
import {
  parseCaseFlow, parseEcho, parseReportSections, parseTaskLines, parseViz, splitEntries,
  type FlowStep, type ReportSection, type TaskLine,
} from '../reportSections'
import type { TimelineDetail, TimelineLevel } from '../timelineApi'
import { buildBriefCard, cargoPartLocal, isPlaceholderOrNote, localToWorldOffset, pickOneSentence, shortTitle, splitStepSentences, stepSatelliteOffsets } from './brief'
import { balanceTitle3, dayFormFor, matchSummarySentences, parseDay, shortenPhrase, visualWidth } from './day'
import { isSelf } from '../selfModel'
import { DAY_FORM, matchAllSceneHints, matchSceneHint, parseSceneHints, stripSceneComments, type DayFormKey, type SceneHint } from './sceneHints'
import { chaptersOf, clamp, md, mix, periodCamPose, room, sayMd, type CardLink, type Ctx, type Put, type Say, type Star, type Story, type Thing } from './types'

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
  /** 該下級期間內的真實日報平均分（無日報分數即 null，絕不假造數字） */
  score?: number | null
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
  /** 該站水域品質 0..1（週用當日分數；月季年用下層平均分，無分則依推進／停滯或進步／退步多寡，不造假數字） */
  quality: number
  hasData: boolean
  dayTitle: string | null
  daySummary: string | null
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
  phaseIx: number | null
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
  hintTitle: string | null
  hintLine: string | null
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
  rawHead: string
  observe: string | null
  guide: string | null
  raw: string
  dayIx: number | null
  formId: number
  hintTitle: string | null
  hintLine: string | null
  observeHint: SceneHint | null
  guideHint: SceneHint | null
}

export interface PeriodCase {
  name: string
  meta: string
  rawHead: string
  flow: FlowStep[] | null
  progress: string | null
  blocker: string | null
  next: string | null
  raw: string
  dayIx: number | null
  formId: number
  hintTitle: string | null
  hintLine: string | null
  progressHint: SceneHint | null
  blockerHint: SceneHint | null
  nextHint: SceneHint | null
  rawHints: SceneHint[]
}

export interface PeriodTask {
  text: string
  kind: TaskLine['kind']
  date: string | null
  dayIx: number | null
  hintTitle: string | null
  hintLine: string | null
}

export interface PeriodSpectrum {
  left: string
  right: string
  values: number[]
  text: string
  matchedProse: string | null
  hintTitle: string | null
  hintLine: string | null
}

export interface PeriodTopic {
  title: string
  lead: string
  bullets: string[]
  rawBody: string
  phaseIx: number | null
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
  taskRawBody: string
  nextTitle: string
  nextLead: string
  nextBullets: string[]
  nextRawBody: string
  topics: PeriodTopic[]
  hints: SceneHint[]
  overviewHints: SceneHint[]
  milestones: PeriodMilestoneCluster[]
  milestoneTotal: number | null
  milestoneAvg: number | null
  tideRatio: number
  hasContent: boolean
}

const ALTITUDE: Record<PeriodLevel, number> = { week: 1, month: 2, quarter: 3, year: 4 }
const LEVEL_UNIT: Record<PeriodLevel, string> = { week: '一週', month: '一月', quarter: '一季', year: '一年' }
const OVERVIEW_LABEL: Record<PeriodLevel, string> = { week: '整週總覽', month: '整月總覽', quarter: '整季總覽', year: '全年總覽' }

/** 整句就是「7 月無月報資料」；句中提到「無資料欄位」的是正常句子 */
const NO_MONTH_RE = /^(?:\d{1,2}\s*月|本月|該月)?\s*[：:]?\s*[（(]?\s*(?:尚)?無(?:月報(?:資料)?|資料)\s*[）)]?[。.]?$/

function stripPlaceholderLines(s: string): string {
  return s
    .split('\n')
    .map((line) => stripNoise(line))
    .filter((line) => line && !isPlaceholderOrNote(line))
    .join('\n')
}

/** 白話期別按鈕文字（不寫 W51、09、Q2） */
export function plainPeriodLabel(level: TimelineLevel, key: string): string {
  if (level === 'day') return /^\d{4}-\d{2}-\d{2}$/.test(key) ? md(key) : key
  if (level === 'week') {
    const m = /W(\d{1,2})/i.exec(key)
    return m ? `第 ${Number(m[1])} 週` : key
  }
  if (level === 'month') {
    const m = /^\d{4}-(\d{1,2})$/.exec(key)
    return m ? `${Number(m[1])} 月` : key
  }
  if (level === 'quarter') {
    const m = /Q([1-4])/i.exec(key)
    return m ? `第 ${Number(m[1])} 季` : key
  }
  return /^\d{4}$/.test(key) ? `${key} 年` : key
}

function stripNoise(s: string): string {
  return s.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').replace(/\*\*/g, '').replace(/^>\s*/gm, '').replace(/\s+/g, ' ').trim()
}

function stripNoiseLines(s: string): string {
  return s
    .split('\n')
    .map((line) => stripNoise(line))
    .filter(Boolean)
    .join('\n')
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

/** 偵測文字歸屬哪一站（週＝日期、月＝第 N 週、季＝N 月、年＝Q1–Q4／月份） */
function detectPhaseIx(text: string, level: PeriodLevel, startDate: string, endDate: string, phases: readonly PeriodPhase[]): number | null {
  if (!text || phases.length === 0) return null
  if (level === 'week') return detectDayInSpan(text, startDate, endDate)
  if (level === 'month') {
    const wm = /(?:第\s*|W)(\d{1,2})\s*週?/i.exec(text)
    if (wm) {
      const wn = Number(wm[1])
      const ix = phases.findIndex((p) => {
        const pm = /(\d{1,2})/.exec(p.label)
        return pm ? Number(pm[1]) === wn : false
      })
      if (ix >= 0) return ix
    }
    const iso = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text)?.[1]
    if (iso) {
      const ix = phases.findIndex((p) => p.dateStart && p.dateEnd && iso >= p.dateStart && iso <= p.dateEnd)
      if (ix >= 0) return ix
    }
    return null
  }
  if (level === 'quarter') {
    const mm = /([1-9]|1[0-2])\s*月/.exec(text)
    if (mm) {
      const m = Number(mm[1])
      const ix = phases.findIndex((p) => p.label.replace(/\s+/g, '').includes(`${m}月`))
      if (ix >= 0) return ix
    }
    const mmdd = /\b(0?[1-9]|1[0-2])\/\d{1,2}\b/.exec(text)
    if (mmdd) {
      const m = Number(mmdd[1])
      const ix = phases.findIndex((p) => p.label.replace(/\s+/g, '').includes(`${m}月`))
      if (ix >= 0) return ix
    }
    return null
  }
  // year
  const qm = /Q([1-4])|第\s*([1-4])\s*季/i.exec(text)
  if (qm) return clamp(Number(qm[1] ?? qm[2]) - 1, 0, phases.length - 1)
  const mm = /([1-9]|1[0-2])\s*月|\b(0?[1-9]|1[0-2])\/\d{1,2}\b/.exec(text)
  if (mm) return clamp(Math.floor((Number(mm[1] ?? mm[2]) - 1) / 3), 0, phases.length - 1)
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
      if (cells.length >= 2 && !/^(?:週次|項目|維度|分類|季度|月份|目標|優先級|#|資產項目|編號|日期|階段)$/.test(cells[0]!)) {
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
    if (mo) {
      const val = mo[1]!.trim()
      if (!isPlaceholderOrNote(val)) observe = val
      continue
    }
    const mg = /^(?:業務指南|協作指南|互動建議|指南)[：:]\s*(.+)$/.exec(clean)
    if (mg) {
      const val = mg[1]!.trim()
      if (!isPlaceholderOrNote(val)) guide = val
      continue
    }
    if (!isPlaceholderOrNote(clean)) rest.push(clean)
  }
  return { observe, guide, raw: rest.join('\n') }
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

// ── 完整語意標題抽取：優先引號主題句、冒號前後完整短語、完整子句；絕不切斷受詞或動詞、絕不用「…」 ──
const DANGLING_TAIL = /(?:在|以|把|將|從|對|與|和|及|的|了|著|並|而|但|卻|是|為|讓|被|由|向|到|於|給|因|若|當|跟|照|依)$|^[^，。]{0,4}(?:關鍵詞|主題|主戲|焦點|觀察點)是?$/

function cleanClause(s: string): string {
  return stripNoise(s).replace(/^[，、；：—–\s]+/, '').replace(/[，、；：—–。！？!?\s]+$/, '').trim()
}

/** 抽取一段文字裡最完整、最貼題的主標題（不切斷動詞與受詞、絕不加「…」） */
export function extractPeriodTitle(rawText: string, keyword: string | null, fallback: string): string {
  if (keyword && cleanClause(keyword) && !isPlaceholderOrNote(keyword)) return cleanClause(keyword)
  const lines = rawText
    .split('\n')
    .map((l) => stripNoise(l))
    .filter((l) => l && !isPlaceholderOrNote(l))
  const text = lines.join('。')
  if (!text) return fallback

  // 1. 優先取引號內的主題句（主題／主戲／關鍵詞／定調／「X月是「…」」）
  const mTheme = /(?:主題|主戲|關鍵詞|核心|定調)[^。！？\n「]{0,16}「([^」]{3,22})」/.exec(text)
  if (mTheme?.[1]) return cleanClause(mTheme[1])

  const mIsQuote = /(?:是|是一場)\s*「([^」]{3,20})」(的[\u4e00-\u9fff]{2,4})?(?:的一|月|週|季|年|[，。；：—]|$)/.exec(text)
  if (mIsQuote?.[1]) {
    const q = cleanClause(mIsQuote[1])
    const suf = mIsQuote[2] && !/^的一/.test(mIsQuote[2]) ? mIsQuote[2] : ''
    if (suf && visualWidth(`「${q}」${suf}`) <= 18) return `「${q}」${suf}`
    return q
  }

  const sents = text.split(/[。！？!?\n]+/).map(cleanClause).filter(Boolean)

  // 2. 冒號後的完整短句（如「…的是自家那台筆電：G14 從換系統長成一套代理分工制度」「…那句話：知識庫缺的不是方法，是心得」）
  for (const s of sents) {
    const ci = s.indexOf('：')
    if (ci > 0) {
      const before = cleanClause(s.slice(0, ci))
      const after = cleanClause(s.slice(ci + 1))
      const afterHead = cleanClause(after.split(/[；—–]+/)[0] ?? after)
      if (
        /(?:是|那句話|一句話|筆電|核心|收穫|代價|答案|結論)$/.test(before) &&
        visualWidth(afterHead) >= 6 && visualWidth(afterHead) <= 24 && !DANGLING_TAIL.test(afterHead)
      ) {
        return afterHead
      }
    }
  }

  // 3. 完整短句（如「本週第一次把減法用在自己身上」「減法喊完之後，用更大的工程證明自己還在建造」）
  for (const s of sents) {
    const w = visualWidth(s)
    if (w >= 6 && w <= 24 && !DANGLING_TAIL.test(s) && !/：/.test(s) && !/——/.test(s)) return s
  }

  // 4. 冒號前完整總結短語（如「把散落的線一次收束的一週：…」）
  const first = sents[0] ?? text
  const ci0 = first.indexOf('：')
  if (ci0 > 0) {
    const before = cleanClause(first.slice(0, ci0))
    if (visualWidth(before) >= 6 && visualWidth(before) <= 24 && !DANGLING_TAIL.test(before)) return before
  }

  // 5. 破折號後完整總結子句（避開「下月宜…」等建議尾句；保留「不是…，而是…」完整結構）
  for (const s of sents) {
    const di = s.lastIndexOf('——')
    if (di >= 0) {
      const after = cleanClause(s.slice(di + 2))
      if (/^(?:下月|下週|下季|明年|唯|但|然而)/.test(after)) continue
      const seg = cleanClause(after.split(/[；]|，(?=但|卻|唯|不過|而(?!是))/)[0] ?? after)
      if (visualWidth(seg) >= 6 && visualWidth(seg) <= 27 && !DANGLING_TAIL.test(seg)) {
        return seg
      }
      const firstComma = cleanClause(after.split(/[，；]/)[0] ?? after)
      if (visualWidth(firstComma) >= 6 && visualWidth(firstComma) <= 24 && !DANGLING_TAIL.test(firstComma)) return firstComma
    }
  }

  // 6. 第一句依獨立子句切（分號、破折號、轉折連詞前，絕不在動詞／受詞中間切斷）
  const indep = cleanClause(first.split(/[；—–]|，(?=但|卻|唯|不過|而|最後)/)[0] ?? first)
  if (visualWidth(indep) >= 5 && visualWidth(indep) <= 28 && !DANGLING_TAIL.test(indep)) return indep

  // 7. 依逗號累積到第一個語意完整、<= 26 寬的片段
  const parts = first.split(/[，,]+/).map(cleanClause).filter(Boolean)
  let acc = ''
  for (const part of parts) {
    const next = acc ? `${acc}，${part}` : part
    if (!acc || visualWidth(next) <= 24) acc = next
    else break
  }
  if (acc && !DANGLING_TAIL.test(acc)) return acc
  return cleanClause(first) || fallback
}

/** 抽取完整說明副標（<= 36 字完整一句；放不下完整句就回空字串，絕不硬切也不用「…」） */
function extractPeriodSubtitle(overview: string, chosenTitle: string, fallbacks: readonly string[]): string {
  const fromOv = pickOneSentence(overview, { maxChars: 36, title: chosenTitle })
  if (fromOv) return fromOv
  for (const fb of fallbacks) {
    const got = pickOneSentence(fb, { maxChars: 36, title: chosenTitle })
    if (got) return got
  }
  return ''
}

/** 依質性報告內容估計該站水域狀態（僅在無日報分數時使用，只決定海況／霧／光，絕不偽造分數） */
const POS_WORDS = /落地|完成|收尾|通過|成長|齊揚|定版|結案|全開|放行|穩定|上線|連續|清掉|清空|推進|進步|整合|共識|投入|收束|新高|扎根|邁步/g
const NEG_WORDS = /見底|斷裂|退步|停滯|不動|老債|缺席|無資料|吃掉|空轉|取消|砍掉|反悔|暫停|喪事|驟逝|偏淡|未結|爭議|未動|掛零|欠|代價|拖延|未還|留白|變薄|無人認領/g

function textMomentum(text: string): number | null {
  if (!text) return null
  const pos = (text.match(POS_WORDS) ?? []).length
  const neg = (text.match(NEG_WORDS) ?? []).length
  if (pos === 0 && neg === 0) return null
  return clamp(0.5 + (pos - neg) * 0.16, 0.10, 0.94)
}

function childReportQuality(child: PeriodChildInfo | null): number | null {
  if (!child?.detail?.bodyMd) return null
  const body = stripSceneComments(child.detail.bodyMd)
  const parsed = parseReportSections(body)
  let pos = 0, neg = 0
  for (const s of parsed.sections) {
    const v = parseViz(s.body)
    for (const it of v.items) {
      if (it.kind === 'lane') {
        if (/延續|推進|進步|強化|新出現|新浮現|開始認同/.test(it.lane)) pos++
        else if (/斷裂|停滯|退步|鬆動|不再認同/.test(it.lane)) neg++
      } else if (it.kind === 'stuck') {
        neg++
      }
    }
    const rich = extractRichBullets(v.lead)
    pos += rich.checkDone.length
    neg += rich.checkOpen.length
  }
  if (pos + neg >= 2) return clamp(0.16 + (pos / (pos + neg)) * 0.74, 0.14, 0.92)
  return textMomentum(body.slice(0, 600))
}

function childOverviewOf(child: PeriodChildInfo | null): string {
  if (!child?.detail?.bodyMd) {
    const sum = child?.summary || ''
    return sum && !isPlaceholderOrNote(sum) ? sum : ''
  }
  const body = stripSceneComments(child.detail.bodyMd)
  const parsed = parseReportSections(body)
  for (const s of parsed.sections) {
    if ((s.kind === 'hero' || /一句話趨勢/.test(s.title)) && !/趨勢總覽|案件量/.test(s.title)) {
      const clean = stripPlaceholderLines(parseViz(s.body).lead)
      if (clean) return clean
    }
  }
  for (const s of parsed.sections) {
    if (/趨勢分析/.test(s.title)) {
      const clean = stripPlaceholderLines(parseViz(s.body).lead)
      if (clean) return clean
    }
  }
  const sum = child.summary || ''
  return sum && !isPlaceholderOrNote(sum) ? sum : ''
}

function childShortTitleOf(child: PeriodChildInfo | null): string | null {
  if (!child?.detail?.bodyMd) return null
  const body = stripSceneComments(child.detail.bodyMd)
  const parsed = parseReportSections(body)
  for (const s of parsed.sections) {
    if (/代表詞語/.test(s.title)) {
      const zh = s.body.split('\n').map(stripNoise).find((l) => /^中文[：:]/.test(l))
      const val = zh ? zh.replace(/^中文[：:]\s*/, '').trim() : ''
      if (val && !isPlaceholderOrNote(val)) return shortTitle(val, 12)
    }
  }
  const ov = childOverviewOf(child)
  if (!ov || isPlaceholderOrNote(ov)) return null
  const childHints = parseSceneHints(child.detail.bodyMd)
  const oh = matchSceneHint(childHints, ov)
  if (oh) return shortTitle(oh.title, 12)
  const t = extractPeriodTitle(ov, null, '')
  return t && !isPlaceholderOrNote(t) ? shortTitle(t, 12) : null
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
  fallbackQuality: number,
): PeriodPhase[] {
  if (level === 'week') {
    const days = startDate && endDate ? eachDay([startDate, endDate]).slice(0, 7) : []
    const list = days.length > 0 ? days : Array.from({ length: 7 }, (_, i) => `第${i + 1}天`)
    return list.map((d, idx) => {
      const child = children.find((c) => c.periodKey === d || c.startDate === d) ?? null
      let score: number | null = child?.score ?? null
      let formId: number | null = null
      let form: DayFormKey | null = null
      let text = ''
      let dayTitle: string | null = null
      let daySummary: string | null = null
      if (child?.detail?.bodyMd) {
        const parsedDay = parseDay({ date: d, today: endDate || d, detail: child.detail, diaryBody: null })
        if (parsedDay.score.total !== null) score = parsedDay.score.total
        const topSlot = parsedDay.slots[0]
        if (topSlot) {
          formId = topSlot.formId; form = topSlot.form; text = topSlot.text
        } else {
          text = parsedDay.summaryLead || parsedDay.title || child.summary
          if (text) { const fm = dayFormFor(text); formId = fm.formId; form = fm.form }
        }
        const leadSrc = parsedDay.summaryLead || parsedDay.slots.map((sl) => sl.text).join('。') || parsedDay.title
        const slotHintTitle = parsedDay.slots.find((sl) => sl.hintLine)?.short || parsedDay.slots[0]?.short
        dayTitle = slotHintTitle
          ? shortTitle(slotHintTitle, 12)
          : extractPeriodTitle(leadSrc || text, null, /^\d{4}-\d{2}-\d{2}$/.test(d) ? sayMd(d) : d)
        daySummary = extractPeriodSubtitle(leadSrc || text, dayTitle, parsedDay.slots.map((sl) => sl.text))
      } else if (child?.hasReport) {
        if (score === null && child.detail?.reportScore?.total != null) {
          const t = child.detail.reportScore.total
          score = t <= 20 ? Math.round(t * 5) : Math.round(t)
        }
        text = child.summary || child.title
        if (text) { const fm = dayFormFor(text); formId = fm.formId; form = fm.form }
        dayTitle = text ? extractPeriodTitle(text, null, sayMd(d)) : null
      }
      const pHint = reportPhases[idx]
      const rawFinal = text || pHint?.text || ''
      const finalText = isPlaceholderOrNote(rawFinal) ? '' : rawFinal
      const sh = finalText ? matchSceneHint(hints, finalText) : null
      const hasData = Boolean(formId !== null || score !== null || finalText)
      const quality = score !== null
        ? clamp((score - 50) / 40, 0.04, 1.0)
        : (textMomentum(finalText) ?? (hasData ? fallbackQuality : 0.45))
      return {
        label: /^\d{4}-\d{2}-\d{2}$/.test(d) ? sayMd(d) : d,
        shortLabel: /^\d{4}-\d{2}-\d{2}$/.test(d) ? sayMd(d) : `第 ${idx + 1} 天`,
        text: finalText,
        dateStart: d,
        dateEnd: d,
        child,
        score,
        quality,
        hasData,
        dayTitle: sh?.title ?? dayTitle,
        daySummary: sh?.oneLine ?? daySummary,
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
      // 優先用週次編號對齊 child（例如「第45週」對應「2026-W45」，不把 W45 誤配給 10 月的「第44週」）
      const rpWeekNum = rp?.label ? /第\s*(\d{1,2})\s*週/.exec(rp.label)?.[1] : null
      const child = rpWeekNum
        ? (sortedKids.find((k) => {
          const km = /W(\d{1,2})/i.exec(k.periodKey)
          return km ? Number(km[1]) === Number(rpWeekNum) : false
        }) ?? null)
        : (sortedKids[i] ?? null)
      const label = rp?.label || (child ? plainPeriodLabel('week', child.periodKey).replace(/\s+/g, '') : `第${i + 1}週`)
      const childOv = childOverviewOf(child)
      const rpText = rp?.text && !isPlaceholderOrNote(rp.text) ? rp.text : ''
      const childTitle = child?.title && !isPlaceholderOrNote(child.title) ? child.title : ''
      const text = rpText || childOv || childTitle
      const sh = text ? matchSceneHint(hints, text) : null
      const fm = text ? dayFormFor(text) : null
      const score = child?.score ?? null
      const hasData = Boolean(text || child?.hasReport)
      const tm = textMomentum(text)
      const cq = childReportQuality(child)
      const scoreQ = score !== null ? clamp((score - 60) / 22, 0.12, 0.96) : null
      const quality = scoreQ !== null
        ? (tm !== null ? clamp(mix(scoreQ, tm, 0.35), 0.10, 0.96) : scoreQ)
        : (tm !== null && cq !== null ? mix(tm, cq, 0.45) : (tm ?? cq ?? fallbackQuality))
      const stTitle = text ? extractPeriodTitle(sh?.title || text, null, label) : null
      const stSub = childOv ? extractPeriodSubtitle(childOv, stTitle ?? '', [text]) : (text && stTitle && text !== stTitle ? `${cleanClause(text)}。` : null)
      return {
        label,
        shortLabel: label,
        text,
        dateStart: child?.startDate ?? startDate,
        dateEnd: child?.endDate ?? endDate,
        child,
        score,
        quality,
        hasData,
        dayTitle: stTitle,
        daySummary: sh?.oneLine ?? stSub,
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
      const rp = reportPhases.find((p) => p.label.replace(/\s+/g, '').includes(`${m}月`)) ?? reportPhases[i]
      const childOv = childOverviewOf(child)
      const rpText = rp?.text && !isPlaceholderOrNote(rp.text) ? rp.text : ''
      const childSum = child?.summary && !isPlaceholderOrNote(child.summary) ? child.summary : ''
      const text = rpText || childOv || childSum
      const noMonthData = text !== '' && NO_MONTH_RE.test(stripNoise(text)) && !child?.hasReport
      const effectiveText = noMonthData ? '' : text
      const sh = effectiveText ? matchSceneHint(hints, effectiveText) : null
      const fm = effectiveText ? dayFormFor(effectiveText) : null
      const score = child?.score ?? null
      const hasData = Boolean(effectiveText || child?.hasReport)
      const cq = childReportQuality(child)
      const tm = textMomentum(effectiveText || childOv)
      const quality = score !== null
        ? clamp((score - 50) / 40, 0.04, 1.0)
        : (hasData ? (cq !== null && tm !== null ? mix(cq, tm, 0.5) : (cq ?? tm ?? fallbackQuality)) : 0.30)
      const stTitle = effectiveText ? extractPeriodTitle(sh?.title || effectiveText, null, `${m} 月`) : null
      const stSub = childOv ? extractPeriodSubtitle(childOv, stTitle ?? '', [effectiveText]) : (effectiveText ? extractPeriodSubtitle(effectiveText, stTitle ?? '', []) : null)
      return {
        label: `${m} 月`,
        shortLabel: `${m} 月`,
        text: effectiveText,
        dateStart: child?.startDate ?? `${key}-01`,
        dateEnd: child?.endDate ?? `${key}-28`,
        child,
        score,
        quality,
        hasData,
        dayTitle: stTitle,
        daySummary: sh?.oneLine ?? stSub,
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
    const childOv = childOverviewOf(child)
    const rpText = rp?.text && !isPlaceholderOrNote(rp.text) ? rp.text : ''
    const childSum = child?.summary && !isPlaceholderOrNote(child.summary) ? child.summary : ''
    const text = rpText || childOv || childSum
    const sh = text ? matchSceneHint(hints, text) : null
    const fm = text ? dayFormFor(text) : null
    const score = child?.hasReport ? (child.score ?? null) : null
    const hasData = Boolean(text || child?.hasReport)
    const cq = childReportQuality(child)
    const tm = textMomentum(text || childOv)
    const quality = score !== null
      ? clamp((score - 50) / 40, 0.04, 1.0)
      : (hasData ? (cq !== null && tm !== null ? mix(cq, tm, 0.5) : (cq ?? tm ?? fallbackQuality)) : 0.42)
    const stTitle = sh?.title ? shortTitle(sh.title, 12) : (childShortTitleOf(child) || (text ? extractPeriodTitle(text, null, `第 ${q} 季`) : null))
    const stSub = childOv ? extractPeriodSubtitle(childOv, stTitle ?? '', [text]) : (text ? extractPeriodSubtitle(text, stTitle ?? '', []) : null)
    return {
      label: `第 ${q} 季`,
      shortLabel: `第 ${q} 季`,
      text,
      dateStart: child?.startDate ?? `${yr}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`,
      dateEnd: child?.endDate ?? `${yr}-${String(q * 3).padStart(2, '0')}-28`,
      child,
      score,
      quality,
      hasData,
      dayTitle: stTitle,
      daySummary: sh?.oneLine ?? stSub,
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
  let trendFallbackProse = ''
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
  let taskRawBody = ''
  let nextTitle = ''
  let nextLead = ''
  const nextBullets: string[] = []
  let nextRawBody = ''
  const topics: PeriodTopic[] = []
  const overviewHints: SceneHint[] = []

  const addLane = (lane: string, text: string, sectionTitle: string, prose: string) => {
    const clean = stripNoise(text)
    if (!clean || isPlaceholderOrNote(clean)) return
    const sh = matchSceneHint(hints, clean, `${lane}｜${clean}`)
    lanes.push({
      lane,
      text: clean,
      sectionTitle,
      matchedProse: matchProse(prose, clean),
      phaseIx: detectDayInSpan(clean, startDate, endDate),
      formId: sh ? sh.formId : defaultLaneForm(lane),
      hintTitle: sh?.title ?? null,
      hintLine: sh?.oneLine ?? null,
    })
  }

  const addTopic = (title: string, lead: string, bullets: string[], rawBody = '') => {
    const cleanLead = stripPlaceholderLines(stripNoiseLines(lead))
    const cleanBullets = bullets.map(stripNoise).filter((b) => b && !isPlaceholderOrNote(b))
    const raw = rawBody || [lead, ...bullets].filter(Boolean).join('\n')
    const rawHints = matchAllSceneHints(hints, raw)
    if (!cleanLead && cleanBullets.length === 0 && rawHints.length === 0) return
    const probe = `${title} ${cleanLead.replace(/\n/g, ' ')} ${cleanBullets[0] ?? ''}`
    const fm = dayFormFor(probe, title)
    const firstHint = rawHints[0] ?? null
    topics.push({
      title,
      lead: cleanLead,
      bullets: cleanBullets,
      rawBody: raw,
      phaseIx: null,
      form: firstHint ? firstHint.form : fm.form,
      formId: firstHint ? firstHint.formId : fm.formId,
      hintTitle: null,
      hintLine: null,
    })
  }

  const pushSection = (s: ReportSection) => {
    const title = s.title.trim()
    // 1. 代表詞語（舊版月／季／年報）
    if (/代表詞語/.test(title)) {
      const zhLine = s.body.split('\n').map((l) => stripNoise(l)).find((l) => /^中文[：:]/.test(l))
      const kw = zhLine ? zhLine.replace(/^中文[：:]\s*/, '').trim() : stripNoise(s.body.split('\n')[0] ?? '')
      if (kw && !isPlaceholderOrNote(kw)) keyword = kw
      return
    }
    // 1.5 下週觀察／下月方向／下季策略／明年展望／給未來自己的一句話
    if (s.kind === 'next' || /展望|三大核心目標|給未來自己/.test(title)) {
      const rich = extractRichBullets(s.body)
      const cleanProse = stripPlaceholderLines(rich.prose)
      const cleanBullets = [
        ...rich.bullets.filter((b) => !isPlaceholderOrNote(b)),
        ...rich.tableRows.filter((r) => !isPlaceholderOrNote(r.text)).map((r) => `${r.label}：${r.text}`),
      ]
      const headOnly = !rich.prose.trim() && rich.bullets.length === 0 && rich.tableRows.length === 0
      if (!nextTitle && (headOnly || cleanProse || cleanBullets.length > 0)) nextTitle = title
      if (cleanProse || cleanBullets.length > 0) {
        if (cleanProse) nextLead = [nextLead, cleanProse].filter(Boolean).join('\n')
        nextBullets.push(...cleanBullets)
        nextRawBody = [nextRawBody, s.body].filter(Boolean).join('\n')
      }
      return
    }
    // 2. 概覽／主題／一句話（含舊版「一句話趨勢」「一句話趨勢分析」，排除「運動總結」免混進主概覽）
    if ((s.kind === 'hero' && !/趨勢分析|成長軌跡|案件量|運動總結/.test(title)) || /一句話趨勢/.test(title)) {
      const v = parseViz(s.body)
      const rich = extractRichBullets(v.lead)
      const txt = [stripPlaceholderLines(rich.prose), ...rich.bullets.filter((l) => l && !isPlaceholderOrNote(l))].filter(Boolean).join('\n')
      if (txt) overview = [overview, txt].filter(Boolean).join('\n')
      const cleanRows = rich.tableRows.filter((r) => !isPlaceholderOrNote(r.text))
      if (cleanRows.length > 0) {
        addTopic(title, '', cleanRows.map((r) => `${r.label}：${r.text}`), s.body)
      }
      for (const it of v.items) {
        if (it.kind === 'phase') {
          const clean = stripNoise(it.text)
          reportPhases.push({ label: it.label, text: isPlaceholderOrNote(clean) ? '' : clean })
        }
        else if (it.kind === 'lane') addLane(it.lane, it.text, title, rich.prose)
        else if (it.kind === 'thread') {
          const rawClean = stripNoise(it.text)
          const clean = isPlaceholderOrNote(rawClean) ? '' : rawClean
          const strip = it.cells.map((c) => (c ? '■' : '□')).join('')
          const sh = matchSceneHint(hints, `〔${it.name}〕${strip}`, `〔${it.name}〕${strip} ${clean}`)
          threads.push({ name: it.name, cells: it.cells, text: clean, sectionTitle: title, matchedProse: matchProse(stripPlaceholderLines(rich.prose), it.name), hintTitle: sh?.title ?? null, hintLine: sh?.oneLine ?? null })
        }
        else if (it.kind === 'day') {
          const clean = stripNoise(it.text)
          if (!clean || isPlaceholderOrNote(clean)) continue
          const sh = matchSceneHint(hints, clean, `${it.date} ${clean}`)
          turns.push({ date: it.date, dayIx: detectDayInSpan(it.date, startDate, endDate), text: clean, sectionTitle: title, matchedProse: matchProse(stripPlaceholderLines(rich.prose), clean), formId: sh ? sh.formId : DAY_FORM.beacon, hintTitle: sh?.title ?? null, hintLine: sh?.oneLine ?? null })
        }
      }
      for (const h of matchAllSceneHints(hints, v.lead)) {
        if (!overviewHints.some((x) => x.oneLine === h.oneLine)) overviewHints.push(h)
      }
      return
    }
    // 3. 任務進度
    if (s.kind === 'tasks') {
      const tl = parseTaskLines(s.body)
      const rich = extractRichBullets(s.body)
      taskRawBody = [taskRawBody, s.body].filter(Boolean).join('\n')
      if (tl) {
        for (const t of tl) {
          const clean = stripNoise(t.text)
          if (!clean || isPlaceholderOrNote(clean)) continue
          const sh = matchSceneHint(hints, clean, `${t.date ?? ''} ${clean}`)
          tasks.push({ text: clean, kind: t.kind, date: t.date, dayIx: detectDayInSpan(`${t.date ?? ''} ${clean}`, startDate, endDate), hintTitle: sh?.title ?? null, hintLine: sh?.oneLine ?? null })
        }
        const cleanProse = stripPlaceholderLines(rich.prose)
        if (cleanProse) taskLead = [taskLead, cleanProse].filter(Boolean).join('\n')
      } else {
        const clean = stripPlaceholderLines(s.body)
        if (clean && !isPlaceholderOrNote(clean)) {
          taskLead = [taskLead, clean].filter(Boolean).join('\n')
          const hasOverdue = /逾期\s*[1-9]/.test(clean)
          const bodyHints = matchAllSceneHints(hints, s.body)
          if (bodyHints.length > 0) {
            for (const bh of bodyHints) {
              tasks.push({ text: clean, kind: hasOverdue && /逾期/.test(bh.match) ? 'overdue' : 'due', date: null, dayIx: detectDayInSpan(clean, startDate, endDate), hintTitle: bh.title, hintLine: bh.oneLine })
            }
          } else {
            const sents = clean.split(/[。！？\n]+/).map((x) => x.trim()).filter((x) => x && !isPlaceholderOrNote(x))
            for (const st of sents.slice(0, 2)) {
              tasks.push({ text: st, kind: hasOverdue && /逾期/.test(st) ? 'overdue' : 'due', date: null, dayIx: detectDayInSpan(st, startDate, endDate), hintTitle: null, hintLine: null })
            }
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
          if (isSelf(name)) continue
          const pb = parsePersonBody(e.body)
          const headH = matchSceneHint(hints, e.head, `${e.head} ${e.body}`)
          const obsH = pb.observe ? matchSceneHint(hints, pb.observe, `${e.head} ${pb.observe}`) : null
          const rawGuideH = pb.guide ? matchSceneHint(hints, pb.guide) : null
          const guideH = rawGuideH && rawGuideH.oneLine !== (obsH ?? headH)?.oneLine ? rawGuideH : null
          const sh = obsH ?? headH
          if (!pb.observe && !pb.guide && !pb.raw && !sh && !guideH) continue
          people.push({
            name,
            meta,
            rawHead: e.head,
            observe: pb.observe,
            guide: pb.guide,
            raw: pb.raw,
            dayIx: detectDayInSpan(`${meta} ${e.body}`, startDate, endDate),
            formId: sh ? sh.formId : DAY_FORM.person,
            hintTitle: sh?.title ?? null,
            hintLine: sh?.oneLine ?? null,
            observeHint: obsH ?? headH,
            guideHint: guideH,
          })
        }
      } else {
        const rich = extractRichBullets(s.body)
        addTopic(title, rich.prose, rich.bullets, s.body)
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
          const cleanFlowVal = (rawVal: string | null | undefined): string | null => {
            if (!rawVal) return null
            const c = stripNoise(rawVal)
            return c && !isPlaceholderOrNote(c) ? c : null
          }
          const progress = cleanFlowVal(flow?.find((f) => f.label === '進展')?.text)
          const blocker = cleanFlowVal(flow?.find((f) => f.label === '卡關')?.text)
          const next = cleanFlowVal(flow?.find((f) => f.label === '下一步')?.text)
          const cleanRaw = e.body
            .split('\n')
            .map((l) => stripNoise(l.replace(/^\s*[-*•]\s+/, '')))
            .filter((l) => {
              if (!l || isPlaceholderOrNote(l)) return false
              const mf = /^(?:進展摘要|進展|卡關點|卡關|下一步)[：:]\s*(.+)$/.exec(l)
              if (mf && isPlaceholderOrNote(mf[1]!)) return false
              return true
            })
            .join('\n')
          const progressHint = progress ? matchSceneHint(hints, progress) : null
          const blockerHint = blocker ? matchSceneHint(hints, blocker) : null
          const nextHint = next ? matchSceneHint(hints, next) : null
          const rawHints = matchAllSceneHints(hints, `${e.head}\n${e.body}`)
          if (!progress && !blocker && !next && !cleanRaw && rawHints.length === 0) continue
          const firstHint = progressHint ?? rawHints[0] ?? null
          cases.push({
            name,
            meta,
            rawHead: e.head,
            flow,
            progress,
            blocker,
            next,
            raw: cleanRaw,
            dayIx: detectDayInSpan(`${meta} ${progress ?? ''} ${e.body}`, startDate, endDate),
            formId: firstHint ? firstHint.formId : DAY_FORM.cargo,
            hintTitle: firstHint?.title ?? null,
            hintLine: firstHint?.oneLine ?? null,
            progressHint,
            blockerHint,
            nextHint,
            rawHints,
          })
        }
      } else {
        const rich = extractRichBullets(s.body)
        if (rich.tableRows.length > 0 && level === 'month') {
          for (const r of rich.tableRows) {
            if (/第\s*\d+\s*週/.test(r.label)) {
              reportPhases.push({
                label: r.label.replace(/[（(][^）)]*[）)]/g, '').replace(/\s+/g, ''),
                text: isPlaceholderOrNote(r.text) ? '' : r.text,
              })
            }
          }
        }
        addTopic(title, rich.prose, [...rich.bullets, ...rich.tableRows.filter((r) => !isPlaceholderOrNote(r.text)).map((r) => `${r.label}：${r.text}`)], s.body)
      }
      return
    }
    // 6. 一般與視覺化段落
    const v = parseViz(s.body)
    const rich = extractRichBullets(v.lead)
    const cleanProse = stripPlaceholderLines(rich.prose)
    let consumed = false

    // 舊版季報（如 Q2）的獨立「趨勢分析」總結句可作為 overview 備援（同時保留在 topics 以維持全覆蓋）
    if (/趨勢分析/.test(title) && cleanProse) {
      trendFallbackProse = [trendFallbackProse, cleanProse].filter(Boolean).join('\n')
    }

    // 季報工作回顧／成長軌跡裡的「5月：…」「七月是…」「八月是…」「九月把…」抓出各月摘要作為 phase
    if (level === 'quarter' && /工作回顧|成長軌跡/.test(title)) {
      const zhMonth: Record<string, string> = { 一: '1', 二: '2', 三: '3', 四: '4', 五: '5', 六: '6', 七: '7', 八: '8', 九: '9', 十: '10', 十一: '11', 十二: '12' }
      for (const b of [...rich.bullets, ...rich.prose.split('\n')]) {
        const mm = /^([1-9]|1[0-2])\s*月[：:]\s*(.+)$/.exec(b)
        if (mm && !reportPhases.some((p) => p.label === `${mm[1]}月`)) {
          const val = mm[2]!.trim()
          if (!isPlaceholderOrNote(val)) reportPhases.push({ label: `${mm[1]}月`, text: val })
          continue
        }
        const zm = /^(一|二|三|四|五|六|七|八|九|十|十一|十二)月(.{8,})$/.exec(b)
        if (zm) {
          const num = zhMonth[zm[1]!]
          if (num && !reportPhases.some((p) => p.label === `${num}月`) && !isPlaceholderOrNote(b)) {
            reportPhases.push({ label: `${num}月`, text: b.trim() })
          }
        }
      }
    }

    for (const it of v.items) {
      consumed = true
      if (it.kind === 'phase') {
        const clean = stripNoise(it.text)
        reportPhases.push({ label: it.label, text: isPlaceholderOrNote(clean) ? '' : clean })
      } else if (it.kind === 'lane') {
        addLane(it.lane, it.text, title, cleanProse)
      } else if (it.kind === 'thread') {
        const rawClean = stripNoise(it.text)
        const clean = isPlaceholderOrNote(rawClean) ? '' : rawClean
        const strip = it.cells.map((c) => (c ? '■' : '□')).join('')
        const sh = matchSceneHint(hints, `〔${it.name}〕${strip}`, `〔${it.name}〕${strip} ${clean}`)
        threads.push({
          name: it.name,
          cells: it.cells,
          text: clean,
          sectionTitle: title,
          matchedProse: matchProse(cleanProse, `${it.name} ${clean}`),
          hintTitle: sh?.title ?? null,
          hintLine: sh?.oneLine ?? null,
        })
      } else if (it.kind === 'day') {
        const clean = stripNoise(it.text)
        if (!clean || isPlaceholderOrNote(clean)) continue
        const sh = matchSceneHint(hints, clean, `${it.date} ${clean}`)
        turns.push({
          date: it.date,
          dayIx: detectDayInSpan(it.date, startDate, endDate),
          text: clean,
          sectionTitle: title,
          matchedProse: matchProse(cleanProse, clean),
          formId: sh ? sh.formId : DAY_FORM.beacon,
          hintTitle: sh?.title ?? null,
          hintLine: sh?.oneLine ?? null,
        })
      } else if (it.kind === 'spectrum') {
        const rawClean = stripNoise(it.text)
        const clean = isPlaceholderOrNote(rawClean) ? '' : rawClean
        const sh = matchSceneHint(hints, clean, `${it.left}↔${it.right}｜${it.values.join('→')}｜${clean}`)
        spectrums.push({
          left: it.left,
          right: it.right,
          values: it.values,
          text: clean,
          matchedProse: matchProse(cleanProse, `${it.left} ${it.right} ${clean}`),
          hintTitle: sh?.title ?? null,
          hintLine: sh?.oneLine ?? null,
        })
      } else if (it.kind === 'stuck') {
        const clean = stripNoise(it.text)
        if (clean && !isPlaceholderOrNote(clean)) addLane('停滯', `${it.days} 天｜${clean}`, title, cleanProse)
      } else if (it.kind === 'slot') {
        const clean = stripNoise(it.text)
        if (clean && !isPlaceholderOrNote(clean)) addTopic(title, `${it.slot}：${clean}`, [], s.body)
      }
    }

    if (rich.checkDone.length > 0 || rich.checkOpen.length > 0) {
      consumed = true
      for (const d of rich.checkDone) addLane(level === 'quarter' ? '進步' : '推進', d, title, cleanProse)
      for (const o of rich.checkOpen) addLane(level === 'quarter' ? '退步' : '停滯', o, title, cleanProse)
    }

    if (rich.tableRows.length > 0 && level === 'month') {
      for (const r of rich.tableRows) {
        if (/第\s*\d+\s*週/.test(r.label)) {
          reportPhases.push({
            label: r.label.replace(/[（(][^）)]*[）)]/g, '').replace(/\s+/g, ''),
            text: isPlaceholderOrNote(r.text) ? '' : r.text,
          })
          consumed = true
        }
      }
    }

    if (!consumed && /轉折|十大事件/.test(title)) {
      const items = rich.bullets.length > 0
        ? rich.bullets
        : rich.tableRows.length > 0
          ? rich.tableRows.filter((r) => !isPlaceholderOrNote(r.text)).map((r) => `${r.label}：${r.text}`)
          : (cleanProse ? cleanProse.split(/\n+/) : [])
      for (const item of items) {
        const clean = stripNoise(item)
        if (!clean || isPlaceholderOrNote(clean)) continue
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

    if (!consumed) {
      const allBullets = [...rich.bullets, ...rich.tableRows.filter((r) => !isPlaceholderOrNote(r.text)).map((r) => `${r.label}：${r.text}`)]
      addTopic(title, cleanProse, allBullets, s.body)
    } else if (rich.bullets.length > 0) {
      addTopic(title, '', rich.bullets, s.body)
    } else if (cleanProse) {
      const proseHints = matchAllSceneHints(hints, v.lead)
      if (proseHints.length > 0) addTopic(title, cleanProse, [], v.lead)
    }
  }

  for (const s of parsed.sections) pushSection(s)

  if (!overview && trendFallbackProse) overview = trendFallbackProse
  if (parsed.sections.length === 0 && parsed.intro) {
    const rich = extractRichBullets(parsed.intro)
    overview = stripPlaceholderLines(rich.prose)
    if (rich.bullets.length > 0) addTopic(LEVEL_UNIT[level], '', rich.bullets)
  }

  if (turns.length === 0 && overview) {
    const e = parseEcho(overview)
    for (const it of e.items) {
      if (it.kind === 'day') {
        const clean = stripNoise(it.text)
        if (clean && !isPlaceholderOrNote(clean)) {
          turns.push({ date: it.date, dayIx: detectDayInSpan(it.date, startDate, endDate), text: clean, sectionTitle: '概覽', matchedProse: null, formId: DAY_FORM.beacon, hintTitle: null, hintLine: null })
        }
      }
    }
  }

  // 先算出整期的質性推進／摩擦基準（作為無日報分數站點的預設品質）
  const posCnt = lanes.filter((l) => /延續|推進|進步|強化|新出現|新浮現|開始認同/.test(l.lane)).length
  const negCnt = lanes.filter((l) => /斷裂|停滯|退步|鬆動|不再認同/.test(l.lane)).length +
    tasks.filter((t) => t.kind === 'overdue').length +
    cases.filter((c) => c.blocker && !isPlaceholderOrNote(c.blocker)).length
  const baseQuality = posCnt + negCnt > 0
    ? clamp(0.18 + (posCnt / (posCnt + negCnt)) * 0.72, 0.16, 0.90)
    : (textMomentum(overview) ?? 0.56)

  const phases = buildBasePhases(level, periodKey, startDate, endDate, children, reportPhases, hints, baseQuality)

  // 為 lanes / topics 補齊對應站點索引
  for (const l of lanes) {
    if (l.phaseIx === null) l.phaseIx = detectPhaseIx(l.text, level, startDate, endDate, phases)
  }
  for (const tp of topics) {
    tp.phaseIx = detectPhaseIx(`${tp.title} ${tp.lead} ${tp.bullets[0] ?? ''}`, level, startDate, endDate, phases)
  }

  const msInfo = buildMilestoneClusters(milestones)
  const rawDetailTitle = detail?.title && detail.title !== periodKey && !isPlaceholderOrNote(detail.title) ? stripNoise(detail.title) : ''
  const title = extractPeriodTitle(overview || rawDetailTitle, keyword, periodDisplayName(level, periodKey, startDate, endDate))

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
    taskRawBody,
    nextTitle,
    nextLead,
    nextBullets,
    nextRawBody,
    topics,
    hints,
    overviewHints,
    milestones: msInfo.clusters,
    milestoneTotal: msInfo.total,
    milestoneAvg: msInfo.avg,
    tideRatio: msInfo.tideRatio,
    hasContent,
  }
}

/** 由這一期真實內容算出海況與氣氛（不硬寫期號；W51/W52、10/11 月、Q2/Q3 靠真實資料明顯拉開） */
function periodWeather(p: ParsedPeriod) {
  const scores = p.phases.map((x) => x.score).filter((x): x is number => x !== null)
  const avgScore = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : null
  const avgQuality = p.phases.length > 0
    ? p.phases.reduce((a, b) => a + b.quality, 0) / p.phases.length
    : 0.5
  const scoreSpread = scores.length >= 2 ? (Math.max(...scores) - Math.min(...scores)) / 40 : 0
  const emptyCount = p.phases.filter((x) => !x.hasData).length

  const positiveCount = p.lanes.filter((l) => /延續|推進|進步|強化|新出現|新浮現|開始認同/.test(l.lane)).length
  const frictionCount =
    p.lanes.filter((l) => /斷裂|停滯|退步|鬆動|不再認同/.test(l.lane)).length +
    p.tasks.filter((t) => t.kind === 'overdue').length +
    p.cases.filter((c) => c.blocker && !isPlaceholderOrNote(c.blocker)).length
  const ratio = positiveCount + frictionCount > 0
    ? positiveCount / (positiveCount + frictionCount)
    : avgQuality

  // 真實強弱指數：高分/推進多的亮金清澈、停滯/退步/矛盾多的灰霧暮色
  const scoreNorm = avgScore !== null ? clamp((avgScore - 54) / 30, 0, 1) : null
  const strength = scoreNorm !== null
    ? clamp(scoreNorm * 0.62 + ratio * 0.28 + avgQuality * 0.10, 0.08, 0.96)
    : clamp(ratio * 0.52 + avgQuality * 0.48, 0.08, 0.96)

  // 真實結構特徵拉開天色時刻（清晨金亮 ↔ 午後暖金 ↔ 黃昏深暮）：
  // 轉折越多／矛盾存在／摩擦越高／分差小偏平淡 → 越偏暮色；高均分或高推進低摩擦 → 越偏澄金晨光
  const duskPush =
    clamp((1 - strength) * 0.58, 0, 0.46) +
    clamp(p.turns.length * 0.11, 0, 0.26) +
    (p.spectrums.length > 0 ? 0.18 : 0) +
    (frictionCount >= 3 ? 0.16 : 0) -
    clamp(scoreSpread * 0.22, 0, 0.18) -
    (emptyCount > 0 && strength > 0.48 ? 0.10 : 0)

  const timeShift = clamp(0.16 + duskPush, 0.14, 0.74)

  return {
    aura: clamp(0.18 + strength * 0.80 - (frictionCount >= 3 ? 0.10 : 0), 0.14, 0.98),
    fog: clamp(0.04 + (1 - strength) * 0.50 + (p.spectrums.length > 0 ? 0.12 : 0) + (frictionCount >= 3 ? 0.12 : 0) - (scoreSpread > 0.7 ? 0.08 : 0), 0.04, 0.66),
    flow: clamp(0.24 + p.tideRatio * 0.52 + strength * 0.22, 0.18, 0.96),
    clarity: clamp(0.20 + strength * 0.76, 0.16, 0.96),
    rough: clamp(0.08 + (1 - strength) * 0.58 + (p.spectrums.length > 0 ? 0.14 : 0), 0.08, 0.80),
    timeShift,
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
  | { kind: 'eclipse' }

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

function laneAux(lane: string): number {
  if (/進步|開始認同/.test(lane)) return 1
  if (/退步|不再認同/.test(lane)) return -1
  if (/推進/.test(lane)) return 0.85
  if (/停滯/.test(lane)) return -1
  if (/斷裂|鬆動/.test(lane)) return 1
  if (/新出現|新浮現/.test(lane)) return 2
  return 0
}

/** 畫面比例 (sx, sy) → 該高度鏡頭在海面 (y=0) 上的世界座標與等視角縮放基準（依實際視窗寬高比換算，1024～2000 寬不裁切） */
function seaPoint(alt: number, narrow: boolean, sxFrac: number, syFrac: number, aspect?: number): { x: number; z: number; depth: number; scaleUnit: number } {
  const pose = periodCamPose(alt, narrow)
  const camX = 0, camY = pose.baseY, camZ = -4 + pose.R0
  const dx0 = camX - 0, dy0 = camY - pose.tarY, dz0 = camZ - pose.tarZ
  const dl = Math.hypot(dx0, dy0, dz0) || 1
  const Zx = dx0 / dl, Zy = dy0 / dl, Zz = dz0 / dl
  const xl = Math.hypot(Zz, Zx) || 1
  const Xx = Zz / xl, Xy = 0, Xz = -Zx / xl
  const Yx = Zy * Xz - Zz * Xy, Yy = Zz * Xx - Zx * Xz, Yz = Zx * Xy - Zy * Xx

  const asp = aspect && Number.isFinite(aspect) && aspect > 0.25 ? aspect : (narrow ? 390 / 844 : 1440 / 900)
  const ux = (sxFrac * 2 - 1) * asp
  const uy = 1 - syFrac * 2
  const rx = Xx * ux * pose.fov + Yx * uy * pose.fov - Zx
  const ry = Xy * ux * pose.fov + Yy * uy * pose.fov - Zy
  const rz = Xz * ux * pose.fov + Yz * uy * pose.fov - Zz
  const rl = Math.hypot(rx, ry, rz) || 1
  const rdx = rx / rl, rdy = Math.min(-0.045, ry / rl), rdz = rz / rl
  const t = -camY / rdy
  const wx = camX + rdx * t
  const wz = camZ + rdz * t
  const vx = wx - camX, vy = -camY, vz = wz - camZ
  const depth = Math.max(4, -(vx * Zx + vy * Zy + vz * Zz))
  return { x: wx, z: wz, depth, scaleUnit: depth * pose.fov }
}

function phaseBounds(narrow: boolean, aspect?: number) {
  const asp = aspect && Number.isFinite(aspect) && aspect > 0.25 ? aspect : (narrow ? 390 / 844 : 1440 / 900)
  if (narrow) return { asp, xMin: 0.14, xMax: 0.86, yMin: 0.375, yMax: 0.705 }
  // 依視窗比例重算左右界：1024×768 (1.33) 預留足夠右緣不切掉最右一站，1440–2000 寬鋪滿右側 2/3 海面
  const xMin = clamp(0.355 + Math.max(0, (1.58 - asp) * 0.12) - Math.max(0, (asp - 1.75) * 0.06), 0.32, 0.39)
  const xMax = clamp(1 - 0.142 / asp, 0.85, 0.905)
  return { asp, xMin, xMax, yMin: 0.315, yMax: 0.715 }
}

/** 計算各站點在畫面上的 (sx, sy) 座標：填滿桌機右側 2/3 海面、手機標題到時間軸之間，航路隨分數與轉折彎曲並保證兩兩間距與 1024～2000 寬完整 */
function computePhaseLayout(p: ParsedPeriod, narrow: boolean, aspect?: number): Array<{ sx: number; sy: number }> {
  const n = Math.max(1, p.phases.length)
  const turnIx = p.turns.map((t) => t.dayIx).find((ix): ix is number => ix !== null && ix >= 0 && ix < n) ?? null
  const pts: Array<{ sx: number; sy: number }> = []
  const { asp, xMin, xMax, yMin, yMax } = phaseBounds(narrow, aspect)
  const xSpan = xMax - xMin

  if (p.level === 'year' && n === 4) {
    // 年報：Q1→Q4 四片海連成佔滿整片可用海面的傾斜航海橢圓環
    const baseRing = narrow
      ? [{ sx: 0.19, sy: 0.67 }, { sx: 0.25, sy: 0.40 }, { sx: 0.80, sy: 0.42 }, { sx: 0.76, sy: 0.69 }]
      : [
          { sx: xMin + xSpan * 0.05, sy: 0.65 },
          { sx: xMin + xSpan * 0.26, sy: 0.33 },
          { sx: xMin + xSpan * 0.95, sy: 0.38 },
          { sx: xMin + xSpan * 0.75, sy: 0.70 },
        ]
    for (let k = 0; k < 4; k++) {
      const q = p.phases[k]!.quality
      const b = baseRing[k]!
      pts.push({
        sx: clamp(b.sx + (q - 0.5) * (narrow ? 0.03 : 0.035), xMin, xMax),
        sy: clamp(b.sy - (q - 0.5) * (narrow ? 0.04 : 0.06), yMin, yMax),
      })
    }
  } else if (p.level === 'week') {
    const bendDir = turnIx !== null ? (turnIx % 2 === 0 ? -1 : 1) : (p.phases[n - 1]!.quality >= p.phases[0]!.quality ? -1 : 1)
    if (narrow) {
      const snake: Array<[number, number]> = [
        [0.18, 0.69], [0.50, 0.66], [0.83, 0.61],
        [0.64, 0.52], [0.22, 0.50], [0.47, 0.41], [0.82, 0.39],
      ]
      for (let k = 0; k < n; k++) {
        const b = snake[k] ?? [0.18 + (k / Math.max(1, n - 1)) * 0.64, 0.68 - (k / Math.max(1, n - 1)) * 0.28]
        const q = p.phases[k]!.quality
        const turnShift = turnIx !== null && k >= turnIx ? bendDir * 0.035 : 0
        pts.push({
          sx: clamp(b[0] + turnShift, xMin, xMax),
          sy: clamp(b[1] - (q - 0.5) * 0.055, yMin, yMax),
        })
      }
    } else {
      for (let k = 0; k < n; k++) {
        const u = n <= 1 ? 0.5 : k / (n - 1)
        const q = p.phases[k]!.quality
        const baseX = xMin + 0.01 + u * (xSpan - 0.02)
        const zig = (k % 2 === 0 ? 0.095 : -0.095)
        const sweepY = 0.64 - u * 0.24 + Math.sin(u * Math.PI * 1.35) * 0.06
        const scoreLift = -(q - 0.5) * 0.24
        const turnBend = turnIx !== null && k >= turnIx ? bendDir * (0.04 + (k - turnIx) * 0.025) : 0
        pts.push({
          sx: clamp(baseX + turnBend * 0.28, xMin, xMax),
          sy: clamp(sweepY + zig + scoreLift + turnBend * 0.55, yMin, yMax),
        })
      }
    }
  } else if (p.level === 'month') {
    const firstQ = p.phases[0]?.quality ?? 0.5
    const lastQ = p.phases[n - 1]?.quality ?? 0.5
    const arcSign = lastQ >= firstQ ? 1 : -1
    for (let k = 0; k < n; k++) {
      const u = n <= 1 ? 0.5 : k / (n - 1)
      const q = p.phases[k]!.quality
      if (narrow) {
        const sx = (k % 2 === 0 ? 0.20 : 0.78) + (u - 0.5) * 0.08 * arcSign
        const sy = 0.69 - u * 0.29 - (q - 0.5) * 0.05
        pts.push({ sx: clamp(sx, xMin, xMax), sy: clamp(sy, yMin, yMax) })
      } else {
        const sx = xMin + 0.015 + u * (xSpan - 0.03)
        const baseCurve = 0.69 - u * 0.33 + Math.sin(u * Math.PI) * 0.11 * arcSign
        const scoreLift = -(q - 0.5) * 0.24
        pts.push({ sx: clamp(sx, xMin, xMax), sy: clamp(baseCurve + scoreLift, yMin, yMax) })
      }
    }
  } else {
    const q0 = p.phases[0]?.quality ?? 0.5
    const q1 = p.phases[1]?.quality ?? 0.5
    const q2 = p.phases[2]?.quality ?? 0.5
    for (let k = 0; k < n; k++) {
      const u = n <= 1 ? 0.5 : k / (n - 1)
      const q = p.phases[k]!.quality
      if (narrow) {
        const xs = [0.19, 0.52, 0.83]
        const baseY = 0.68 - u * 0.26 + (k === 1 ? (q1 < Math.min(q0, q2) ? 0.09 : -0.08) : 0)
        pts.push({ sx: clamp(xs[k] ?? 0.5, xMin, xMax), sy: clamp(baseY - (q - 0.5) * 0.14, yMin, yMax) })
      } else {
        const xs = [xMin + xSpan * 0.05, xMin + xSpan * 0.50, xMin + xSpan * 0.95]
        const baseY = 0.69 - u * 0.31 + (k === 1 ? (q1 < (q0 + q2) * 0.5 ? 0.13 : -0.10) : 0)
        pts.push({ sx: clamp(xs[k] ?? xMin + xSpan * 0.5, xMin, xMax), sy: clamp(baseY - (q - 0.5) * 0.24, yMin, yMax) })
      }
    }
  }

  // 若各站分數平齊導致縱向跨度偏窄，溫和拉開海面縱深，確保主體群穩定佔滿可用海面
  const minSy = Math.min(...pts.map((pt) => pt.sy))
  const maxSy = Math.max(...pts.map((pt) => pt.sy))
  const wantSpanY = narrow ? 0.26 : 0.31
  if (pts.length >= 2 && maxSy - minSy < wantSpanY) {
    const midY = (minSy + maxSy) * 0.5
    const targetMid = narrow ? 0.54 : 0.52
    const span = maxSy - minSy
    if (span < 0.02) {
      pts.forEach((pt, idx) => {
        const u = idx / Math.max(1, pts.length - 1)
        pt.sy = clamp(0.68 - u * wantSpanY, yMin, yMax)
      })
    } else {
      const scale = wantSpanY / span
      pts.forEach((pt) => {
        pt.sy = clamp(targetMid + (pt.sy - midY) * scale, yMin, yMax)
      })
    }
  }

  // 最小像素間距放鬆（依實際視窗寬度估算，確保桌機兩兩 >= 115px、手機 >= 72px，且絕不超出 xMax）
  const H = narrow ? 844 : 860
  const W = narrow ? 390 : Math.round(H * asp)
  const minPx = narrow ? 74 : clamp(Math.round(126 * (W / 1440)), 114, 152)
  for (let iter = 0; iter < 8; iter++) {
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i]!, b = pts[j]!
        const dx = (b.sx - a.sx) * W
        const dy = (b.sy - a.sy) * H
        const d = Math.hypot(dx, dy) || 0.001
        if (d < minPx) {
          const push = (minPx - d) * 0.54
          const ux = dx / d, uy = dy / d
          a.sx = clamp(a.sx - (ux * push) / W, xMin, xMax)
          a.sy = clamp(a.sy - (uy * push) / H, yMin, yMax)
          b.sx = clamp(b.sx + (ux * push) / W, xMin, xMax)
          b.sy = clamp(b.sy + (uy * push) / H, yMin, yMax)
        }
      }
    }
  }
  return pts
}

/** 週／月／季／年報 → 3D 海面場景（Story） */
export function periodStory(input: PeriodInput): Story {
  const p = parsePeriod(input)
  const weather = periodWeather(p)
  const alt = ALTITUDE[p.level]
  const MAX = 28
  const entries: PeriodEntry[] = []

  // 1. 子期水域站點（週＝7 天、月＝4–5 週、季＝3 月、年＝Q1–Q4）
  p.phases.forEach((phase, ix) => {
    entries.push({ kind: 'phase', ix, phase })
  })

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
  const remain = () => Math.max(0, MAX - 1 - entries.length - reservedNext - reservedMs)

  // 若有概覽段落的場景行尚未被其他段落涵蓋，補進主題摘要，確保每筆場景行都能走到
  const coveredOutsideOverview = new Set<string>()
  for (const ph of p.phases) if (ph.hintLine) coveredOutsideOverview.add(ph.hintLine)
  for (const l of p.lanes) if (l.hintLine) coveredOutsideOverview.add(l.hintLine)
  for (const th of p.threads) if (th.hintLine) coveredOutsideOverview.add(th.hintLine)
  for (const tr of p.turns) if (tr.hintLine) coveredOutsideOverview.add(tr.hintLine)
  for (const sp of p.spectrums) if (sp.hintLine) coveredOutsideOverview.add(sp.hintLine)
  for (const pe of p.people) {
    if (pe.observeHint?.oneLine) coveredOutsideOverview.add(pe.observeHint.oneLine)
    if (pe.guideHint?.oneLine) coveredOutsideOverview.add(pe.guideHint.oneLine)
  }
  for (const ca of p.cases) {
    for (const rh of ca.rawHints) coveredOutsideOverview.add(rh.oneLine)
  }
  for (const tk of p.tasks) if (tk.hintLine) coveredOutsideOverview.add(tk.hintLine)
  for (const tp of p.topics) {
    for (const th of matchAllSceneHints(p.hints, tp.rawBody)) coveredOutsideOverview.add(th.oneLine)
  }
  for (const nh of matchAllSceneHints(p.hints, p.nextRawBody)) coveredOutsideOverview.add(nh.oneLine)
  const extraOverviewHints = p.overviewHints.filter((h) => !coveredOutsideOverview.has(h.oneLine))
  const topicsAll: PeriodTopic[] = extraOverviewHints.length > 0
    ? [
        ...p.topics,
        {
          title: `${LEVEL_UNIT[p.level]}主題`,
          lead: p.overview,
          bullets: [],
          rawBody: extraOverviewHints.map((h) => h.match).join('\n'),
          phaseIx: null,
          form: extraOverviewHints[0]!.form,
          formId: extraOverviewHints[0]!.formId,
          hintTitle: null,
          hintLine: null,
        },
      ]
    : p.topics

  // 2. 階段性轉折 / 關鍵轉折
  pushGrouped(p.turns, Math.min(3, remain()), (item, ix, extra) => ({ kind: 'turn', ix, item, ...(extra ? { extra } : {}) }))
  // 3. 出現格繩索（threads）
  for (let i = 0; i < Math.min(4, p.threads.length, remain()); i++) entries.push({ kind: 'thread', ix: i, item: p.threads[i]! })
  // 4. 矛盾光譜（季報核心矛盾）
  for (let i = 0; i < Math.min(2, p.spectrums.length, remain()); i++) entries.push({ kind: 'spectrum', ix: i, item: p.spectrums[i]! })
  // 5. 人（週報人事協同）
  pushGrouped(p.people, Math.min(4, remain()), (item, ix, extra) => ({ kind: 'person', ix, item, ...(extra ? { extra } : {}) }))
  // 6. 案件（週報專案船）
  pushGrouped(p.cases, Math.min(4, remain()), (item, ix, extra) => ({ kind: 'case', ix, item, ...(extra ? { extra } : {}) }))
  // 7. 分欄
  const laneCap = Math.min(p.level === 'month' || p.level === 'quarter' ? 7 : 4, remain())
  pushGrouped(p.lanes, laneCap, (item, ix, extra) => ({ kind: 'lane', ix, item, ...(extra ? { extra } : {}) }))
  // 8. 任務浮標
  pushGrouped(p.tasks, Math.min(2, remain()), (item, ix, extra) => ({ kind: 'task', ix, item, ...(extra ? { extra } : {}) }))
  // 9. 其他段落（舊格式與年報各主題）
  pushGrouped(topicsAll, Math.min(6, remain()), (item, ix, extra) => ({ kind: 'topic', ix, item, ...(extra ? { extra } : {}) }))
  // 10. 地平線遠光（下週／下月／下季／明年）
  if (hasNext && entries.length < MAX) {
    entries.push({ kind: 'next', title: p.nextTitle || '遠方觀察', lead: p.nextLead, bullets: p.nextBullets })
  }
  // 11. 里程碑海面浮物（0 不畫）
  for (let i = 0; i < Math.min(3, p.milestones.length) && entries.length < MAX - 1; i++) {
    entries.push({ kind: 'milestone', ix: i, item: p.milestones[i]! })
  }
  // 12. 日蝕：水流的終點，這一期的總結（一道光芒是一站）
  if (p.overview) entries.push({ kind: 'eclipse' })

  interface PeriodStep {
    title?: string
    label: string
    state?: string
    text: string
    hintLine?: string | null
    exactLine?: string
    part?: number
    link?: CardLink
    rawQuery: string
  }

  const periodName = periodDisplayName(p.level, p.periodKey, p.startDate, p.endDate)

  const entrySteps: PeriodStep[][] = entries.map((e): PeriodStep[] => {
    switch (e.kind) {
      case 'phase': {
        const ph = e.phase
        const href = childHash(ph.child)
        const drillWord = p.level === 'week' ? '降下去看這一天' : p.level === 'month' ? '降下去看這一週' : p.level === 'quarter' ? '降下去看這一個月' : '降下去看這一季'
        const link: CardLink | undefined = href ? { label: drillWord, hash: href } : undefined
        const mainText = ph.text || (p.level === 'week' ? '這天沒有日報。' : '這段時間沒有更細的報告。')
        const steps: PeriodStep[] = [{
          title: ph.hintTitle || ph.label,
          label: ph.shortLabel,
          text: mainText,
          hintLine: ph.hintLine,
          ...(!ph.text ? { exactLine: mainText } : {}),
          ...(link ? { link } : {}),
          rawQuery: ph.text || ph.label,
        }]
        if (!ph.hintLine && ph.daySummary && ph.daySummary !== ph.text) {
          const s1 = pickOneSentence(mainText, { title: ph.label })
          const s2 = pickOneSentence(ph.daySummary, { title: ph.label })
          if (s2 && s2 !== s1) steps.push({ title: ph.label, label: '當日重點', text: ph.daySummary, ...(link ? { link } : {}), rawQuery: ph.daySummary.slice(0, 24) })
        }
        return steps
      }
      case 'eclipse': {
        return [{ label: '總結', text: p.overview, hintLine: p.overviewHints[0]?.oneLine ?? null, rawQuery: p.overview.slice(0, 24) || periodName }]
      }
      case 'turn': {
        const list = [e.item, ...(e.extra ?? [])]
        return list.map((it) => ({
          title: it.hintTitle || (it.date ? `${sayMd(it.date)}轉折` : '航路轉折'),
          label: it.date ? md(it.date) : '轉折',
          text: it.text,
          hintLine: it.hintLine,
          ...(it.date ? { link: { label: `走進 ${sayMd(it.date)}`, hash: `#past/timeline/day/${it.date}` } } : {}),
          rawQuery: it.text,
        }))
      }
      case 'thread': {
        const strip = e.item.cells.map((v) => (v ? '■' : '□')).join('')
        const line = pickOneSentence(e.item.text || e.item.matchedProse || '', { hintLine: e.item.hintLine, title: e.item.name })
        return [{
          title: e.item.name,
          label: '脈絡',
          text: e.item.text || e.item.matchedProse || strip,
          hintLine: e.item.hintLine,
          ...(!line ? { exactLine: strip } : {}),
          rawQuery: e.item.name,
        }]
      }
      case 'lane': {
        const list = [e.item, ...(e.extra ?? [])]
        return list.map((it) => ({
          title: it.hintTitle || it.lane,
          label: it.lane,
          text: it.text,
          hintLine: it.hintLine,
          rawQuery: it.text,
        }))
      }
      case 'spectrum': {
        const steps: PeriodStep[] = [{
          label: '核心矛盾',
          text: e.item.text || e.item.matchedProse || '',
          hintLine: e.item.hintLine,
          rawQuery: e.item.text || e.item.left,
        }]
        if (e.item.matchedProse && e.item.matchedProse !== e.item.text) {
          const s1 = pickOneSentence(e.item.text, { hintLine: e.item.hintLine })
          const s2 = pickOneSentence(e.item.matchedProse)
          if (s2 && s2 !== s1) steps.push({ label: '觀察', text: e.item.matchedProse, rawQuery: e.item.matchedProse.slice(0, 24) })
        }
        return steps
      }
      case 'person': {
        const list = [e.item, ...(e.extra ?? [])]
        const steps: PeriodStep[] = []
        for (const it of list) {
          if (it.observe) steps.push({ title: it.name, label: '協同觀察', text: it.observe, hintLine: it.observeHint?.oneLine ?? null, rawQuery: it.observe })
          if (it.guide) steps.push({ title: it.name, label: '業務指南', text: it.guide, hintLine: it.guideHint?.oneLine ?? null, rawQuery: it.guide })
          if (!it.observe && !it.guide) steps.push({ title: it.name, label: '協同', text: it.raw, hintLine: it.observeHint?.oneLine ?? it.hintLine, rawQuery: it.raw || it.name })
        }
        return steps.length > 0 ? steps : [{ title: e.item.name, label: '協同', text: e.item.raw, hintLine: e.item.hintLine, rawQuery: e.item.name }]
      }
      case 'case': {
        const list = [e.item, ...(e.extra ?? [])]
        const steps: PeriodStep[] = []
        for (const it of list) {
          const usedLines = new Set<string>()
          if (it.progress) {
            if (it.progressHint) usedLines.add(it.progressHint.oneLine)
            steps.push({ title: it.name, label: '進展', text: it.progress, hintLine: it.progressHint?.oneLine ?? null, part: 1, rawQuery: it.progress })
          }
          if (it.blocker && !isPlaceholderOrNote(it.blocker)) {
            if (it.blockerHint) usedLines.add(it.blockerHint.oneLine)
            steps.push({ title: it.name, label: '卡關點', text: it.blocker, hintLine: it.blockerHint?.oneLine ?? null, part: 2, rawQuery: it.blocker })
          }
          if (it.next) {
            if (it.nextHint) usedLines.add(it.nextHint.oneLine)
            steps.push({ title: it.name, label: '下一步', text: it.next, hintLine: it.nextHint?.oneLine ?? null, part: 3, rawQuery: it.next })
          }
          if (!it.progress && !(it.blocker && !isPlaceholderOrNote(it.blocker)) && !it.next) {
            if (it.rawHints.length > 0) {
              for (const rh of it.rawHints) {
                usedLines.add(rh.oneLine)
                steps.push({ title: it.name, label: '進展', text: rh.match, hintLine: rh.oneLine, part: 1, rawQuery: rh.match })
              }
            } else {
              steps.push({ title: it.name, label: '進展', text: it.raw, part: 1, rawQuery: it.raw || it.name })
            }
          } else {
            // 若該案另有對到但不在三欄內的場景行，也各自補成一步，保持案名不變
            for (const rh of it.rawHints) {
              if (!usedLines.has(rh.oneLine)) {
                usedLines.add(rh.oneLine)
                steps.push({ title: it.name, label: '脈絡', text: rh.match, hintLine: rh.oneLine, part: 1, rawQuery: rh.match })
              }
            }
          }
        }
        return steps.length > 0 ? steps : [{ title: e.item.name, label: '進展', text: e.item.raw, part: 1, rawQuery: e.item.name }]
      }
      case 'task': {
        const list = [e.item, ...(e.extra ?? [])]
        const steps: PeriodStep[] = list.map((it) => ({
          title: it.hintTitle || (it.kind === 'overdue' ? '逾期浮標' : '近岸任務'),
          label: it.date ? `${it.kind === 'overdue' ? '逾期' : '到期'} ${md(it.date)}` : (it.kind === 'overdue' ? '逾期' : '任務'),
          text: it.text,
          hintLine: it.hintLine,
          rawQuery: it.text,
        }))
        if (e.ix === 0 && p.taskRawBody) {
          const used = new Set(p.tasks.map((t) => t.hintLine).filter(Boolean))
          for (const th of matchAllSceneHints(p.hints, p.taskRawBody)) {
            if (!used.has(th.oneLine)) {
              used.add(th.oneLine)
              steps.unshift({ title: th.title, label: '任務', text: th.match, hintLine: th.oneLine, rawQuery: th.match })
            }
          }
        }
        return steps
      }
      case 'topic': {
        const list = [e.item, ...(e.extra ?? [])]
        const steps: PeriodStep[] = []
        const usedHints = new Set<string>()
        for (const tp of list) {
          const catName = tp.title
          const beforeLen = steps.length
          const leadHints = tp.lead ? matchAllSceneHints(p.hints, tp.lead) : []
          if (leadHints.length > 0) {
            for (const lh of leadHints) {
              if (usedHints.has(lh.oneLine)) continue
              usedHints.add(lh.oneLine)
              steps.push({ title: lh.title, label: catName, text: lh.match, hintLine: lh.oneLine, rawQuery: lh.match })
            }
          } else if (tp.lead) {
            const leadSteps = splitStepSentences(tp.lead, { title: catName, maxSteps: 3 })
            for (const ls of leadSteps) {
              steps.push({ title: catName, label: '', text: ls.text, exactLine: ls.text, rawQuery: ls.rawQuery })
            }
          }
          for (const b of tp.bullets) {
            const bHints = matchAllSceneHints(p.hints, b).filter((h) => !usedHints.has(h.oneLine))
            if (bHints.length > 0) {
              for (const bh of bHints) {
                usedHints.add(bh.oneLine)
                steps.push({ title: bh.title, label: catName, text: b, hintLine: bh.oneLine, rawQuery: bh.match })
              }
            } else {
              const line = pickOneSentence(b, { title: catName })
              if (line) steps.push({ title: catName, label: '', text: b, exactLine: line, rawQuery: b.slice(0, 28) })
            }
          }
          // 確保此段落內對到的其餘場景行（例如表格列或引言句）每行各自成一步，標題與一句話出自同一行
          for (const rh of matchAllSceneHints(p.hints, tp.rawBody)) {
            if (!usedHints.has(rh.oneLine)) {
              usedHints.add(rh.oneLine)
              steps.push({ title: rh.title, label: catName, text: rh.match, hintLine: rh.oneLine, rawQuery: rh.match })
            }
          }
          // 這一段已經有對好的短句，就不再混進從原文硬抽的句子（原文仍讀得到）
          if (steps.slice(beforeLen).some((x) => x.hintLine)) steps.splice(beforeLen, steps.length, ...steps.slice(beforeLen).filter((x) => x.hintLine))
          if (steps.length === beforeLen) {
            steps.push({ title: catName, label: '', text: tp.lead || tp.bullets[0] || '', rawQuery: catName })
          }
        }
        return steps
      }
      case 'next': {
        const steps: PeriodStep[] = []
        const usedHints = new Set<string>()
        const rawHints = matchAllSceneHints(p.hints, p.nextRawBody)
        if (rawHints.length > 0) {
          for (const nh of rawHints) {
            if (usedHints.has(nh.oneLine)) continue
            usedHints.add(nh.oneLine)
            steps.push({ title: nh.title, label: '展望', text: nh.match, hintLine: nh.oneLine, rawQuery: nh.match })
          }
        }
        if (steps.length === 0) {
          const leadSteps = e.lead ? splitStepSentences(e.lead, { title: e.title, maxSteps: 3 }) : []
          for (const ls of leadSteps) {
            steps.push({ label: '觀察', text: ls.text, exactLine: ls.text, rawQuery: ls.rawQuery })
          }
          for (const b of e.bullets) {
            const line = pickOneSentence(b, { title: e.title })
            if (line) steps.push({ label: '方向', text: b, exactLine: line, rawQuery: b.slice(0, 28) })
          }
        }
        if (steps.length === 0) steps.push({ label: '觀察', text: e.lead || e.bullets[0] || '', rawQuery: e.title })
        return steps
      }
      case 'milestone': {
        const m = e.item
        const all = [{ label: m.label, count: m.count, unit: m.unit, titles: m.titles }, ...(m.extra ?? [])]
        return all.map((it) => {
          const title = `${it.label} ${it.count}${it.unit}`
          const line = it.titles.length > 0
            ? (pickOneSentence(it.titles[0]!, { title }) || shortTitle(it.titles[0]!, 34, ''))
            : `本期浮出 ${it.count} ${it.unit}${it.label}。`
          return {
            title,
            label: it.label,
            text: line,
            exactLine: line,
            rawQuery: it.titles[0] || it.label,
          }
        })
      }
    }
  })

  const makeCells = (steps: readonly PeriodStep[]) => steps.map((st) => ({ icon: null, text: shortTitle(st.label, 6, '步'), strong: true }))

  const things: Thing[] = entries.map((e, idx): Thing => {
    const cells = makeCells(entrySteps[idx]!)
    switch (e.kind) {
      case 'phase':
        return { id: `phase:${e.ix}`, name: e.phase.hintTitle ? shortTitle(e.phase.hintTitle, 10) : e.phase.label, shape: 'lantern', cells }
      case 'turn':
        return { id: `turn:${e.ix}`, name: shortTitle(e.item.hintTitle || e.item.text, 10), shape: 'tower', cells }
      case 'thread':
        return { id: `thread:${e.ix}`, name: shortTitle(e.item.name, 10), shape: 'stone', cells }
      case 'lane':
        return { id: `lane:${e.ix}`, name: shortTitle(e.item.hintTitle || `${e.item.lane}・${e.item.text}`, 10), shape: 'boat', cells }
      case 'spectrum':
        return { id: `spec:${e.ix}`, name: shortTitle(`${e.item.left}↔${e.item.right}`, 11), shape: 'boat', cells }
      case 'person':
        return { id: `person:${e.ix}`, name: shortTitle(e.item.name, 10), shape: 'lantern', cells }
      case 'case':
        return { id: `case:${e.ix}`, name: shortTitle(e.item.name, 10), shape: 'boat', cells }
      case 'task':
        return { id: `task:${e.ix}`, name: shortTitle(e.item.hintTitle || e.item.text, 10), shape: 'bottle', cells }
      case 'topic':
        return { id: `topic:${e.ix}`, name: shortTitle(e.item.title, 10), shape: 'lantern', cells }
      case 'next':
        return { id: 'next', name: shortTitle(e.title, 10), shape: 'tower', cells }
      case 'eclipse':
        return { id: 'eclipse', name: `這${LEVEL_UNIT[p.level]}總結`, shape: 'star', cells }
      case 'milestone':
        return { id: `ms:${e.item.key}`, name: `${e.item.label} ${e.item.count}${e.item.unit}`, shape: 'bottle', cells }
    }
  })

  /** 一站的短標題：海上的字與靠近後的標題用同一個 */
  const stationTitleOf = (ph: PeriodPhase): string => ph.hintTitle
    ? shortTitle(ph.hintTitle.replace(/^第?[一二三四五六七八九十\d]+週(?=.{4,})/, ''), 12)
    : ph.dayTitle ? shortTitle(ph.dayTitle, 12) : ph.label

  const phaseCount = p.phases.length
  /** 時間軸最後一格＝整期總覽；0..phaseCount-1＝逐站巡航；打開時先停在總覽 */
  const overviewStop = phaseCount
  const axisN = phaseCount + 1

  const layoutCache = new Map<string, Array<{ sx: number; sy: number }>>()
  const phaseLayoutOf = (narrow: boolean, aspect?: number) => {
    const asp = aspect && Number.isFinite(aspect) && aspect > 0.25 ? aspect : (narrow ? 390 / 844 : 1440 / 900)
    const key = `${narrow ? 'm' : 'd'}:${Math.round(asp * 50)}`
    let hit = layoutCache.get(key)
    if (!hit) {
      hit = computePhaseLayout(p, narrow, asp)
      layoutCache.set(key, hit)
    }
    return hit
  }

  // 計算每個次要物件歸屬哪一站（不屬任何一站的回 null，放外圍）
  const ownerOf = (e: PeriodEntry): number | null => {
    if (e.kind === 'phase') return e.ix
    if (e.kind === 'turn') return e.item.dayIx !== null && e.item.dayIx < phaseCount ? e.item.dayIx : null
    if (e.kind === 'person') return e.item.dayIx !== null && e.item.dayIx < phaseCount ? e.item.dayIx : null
    if (e.kind === 'case') return e.item.dayIx !== null && e.item.dayIx < phaseCount ? e.item.dayIx : null
    if (e.kind === 'task') return e.item.dayIx !== null && e.item.dayIx < phaseCount ? e.item.dayIx : null
    if (e.kind === 'lane') return e.item.phaseIx !== null && e.item.phaseIx < phaseCount ? e.item.phaseIx : null
    if (e.kind === 'topic') return e.item.phaseIx !== null && e.item.phaseIx < phaseCount ? e.item.phaseIx : null
    if (e.kind === 'thread') {
      const firstOn = e.item.cells.findIndex(Boolean)
      return p.level === 'week' && firstOn >= 0 && firstOn < phaseCount ? firstOn : null
    }
    return null
  }

  // 為同一站點底下的依附物件計算不重疊的衛星索引
  const attachSlot = new Map<number, number>()
  const attachCount = new Map<number, number>()
  entries.forEach((e, i) => {
    if (e.kind === 'phase') return
    const own = ownerOf(e)
    if (own !== null) {
      const slot = attachCount.get(own) ?? 0
      attachSlot.set(i, slot)
      attachCount.set(own, slot + 1)
    }
  })

  const byKind = <K extends PeriodEntry['kind']>(k: K) => entries.map((e, i) => ({ e, i })).filter((x): x is { e: Extract<PeriodEntry, { kind: K }>; i: number } => x.e.kind === k)
  const threadList = byKind('thread')
  const laneList = byKind('lane')
  const specList = byKind('spectrum')
  const taskList = byKind('task')
  const topicList = byKind('topic')
  const msList = byKind('milestone')
  const turnList = byKind('turn')
  const personList = byKind('person')
  const caseList = byKind('case')

  const spotOf = (i: number, c: Ctx): { x: number; y: number; z: number; s: number; scaleUnit: number } => {
    const e = entries[i]!
    const nw = c.narrow
    const { asp, xMin, xMax } = phaseBounds(nw, c.aspect)
    const pts = phaseLayoutOf(nw, asp)
    const xLo = nw ? 0.11 : Math.max(0.32, xMin - 0.025)
    const xHi = nw ? 0.89 : Math.min(0.915, xMax + 0.015)
    const yLo = nw ? 0.34 : 0.27
    const yHi = nw ? 0.725 : 0.755
    const xSpan = xHi - xLo

    const atScreen = (sx: number, sy: number, sizeFrac: number, y = 0.06) => {
      const pt = seaPoint(alt, nw, clamp(sx, xLo, xHi), clamp(sy, yLo, yHi), asp)
      // 保留適度遠近景深感（近大遠略小），但遠方仍清晰當主角
      const persp = mix(0.88, 1.14, clamp((sy - yLo) / Math.max(0.01, yHi - yLo), 0, 1))
      return { x: pt.x, y, z: pt.z, s: pt.scaleUnit * sizeFrac * persp, scaleUnit: pt.scaleUnit }
    }

    if (e.kind === 'phase') {
      const pt = pts[e.ix] ?? { sx: 0.6, sy: 0.5 }
      const mainFrac = p.level === 'week' ? (nw ? 0.095 : 0.122) : p.level === 'month' ? (nw ? 0.108 : 0.138) : (nw ? 0.122 : 0.154)
      return atScreen(pt.sx, pt.sy, mainFrac, 0.06)
    }

    if (e.kind === 'eclipse') return { x: 0, y: 4, z: -20, s: 1, scaleUnit: 1 } // 位置由 scene.ts 對齊日蝕方向

    // 屬於某一站的次要物件 → 依附在該站旁邊的衛星位置（靠近右緣時往左擺，不推到畫面外）
    const own = ownerOf(e)
    if (own !== null && pts[own]) {
      const base = pts[own]!
      const slot = attachSlot.get(i) ?? 0
      const nearRight = !nw && base.sx > xMax - 0.06
      const angles = nearRight ? [-2.45, 2.35, -1.75, 1.65, -2.85, 2.75] : [0.65, -2.45, 2.35, -0.75, 1.45, -1.65]
      const ang = angles[slot % angles.length]!
      const rx = nw ? 0.105 : 0.056
      const ry = nw ? 0.052 : 0.072
      const sx = base.sx + Math.cos(ang) * rx
      const sy = base.sy + Math.sin(ang) * ry
      const secFrac = e.kind === 'turn' ? (nw ? 0.088 : 0.102) : (nw ? 0.078 : 0.092)
      return atScreen(sx, sy, secFrac, 0.05)
    }

    // 不屬於任何一站的次要物件 → 放到外圍（隨 xLo..xHi 等比縮放，不超右界）
    if (e.kind === 'next') {
      return atScreen(nw ? 0.52 : xLo + xSpan * 0.58, nw ? 0.325 : 0.255, nw ? 0.095 : 0.115, 0.12)
    }
    if (e.kind === 'milestone') {
      const k = msList.findIndex((x) => x.i === i)
      const tideY = mix(-0.06, 0.18, p.tideRatio)
      return atScreen(nw ? 0.22 + k * 0.28 : xLo + xSpan * (0.16 + k * 0.32), nw ? 0.725 : 0.755, nw ? 0.062 : 0.074, tideY)
    }
    if (e.kind === 'task') {
      const k = taskList.findIndex((x) => x.i === i)
      return atScreen(nw ? 0.14 + k * 0.22 : xLo + xSpan * (0.06 + k * 0.16), nw ? 0.715 : 0.745, nw ? 0.066 : 0.078, 0.05)
    }
    if (e.kind === 'thread') {
      const k = threadList.findIndex((x) => x.i === i)
      return atScreen(nw ? 0.26 + k * 0.24 : xLo + xSpan * (0.18 + k * 0.30), nw ? 0.705 : 0.725, nw ? 0.048 : 0.062, 0.05)
    }
    if (e.kind === 'spectrum') {
      const k = specList.findIndex((x) => x.i === i)
      return atScreen(nw ? 0.50 : xLo + xSpan * 0.52, nw ? 0.55 + k * 0.08 : 0.56 + k * 0.09, nw ? 0.082 : 0.102, 0.06)
    }
    if (e.kind === 'lane') {
      const k = laneList.findIndex((x) => x.i === i)
      const isBad = /斷裂|停滯|退步|鬆動|不再認同/.test(e.item.lane)
      const sideX = isBad
        ? (nw ? 0.13 + (k % 2) * 0.14 : xLo + xSpan * (0.04 + (k % 2) * 0.15))
        : (nw ? 0.87 - (k % 2) * 0.14 : xHi - xSpan * (0.04 + (k % 2) * 0.15))
      const sideY = (nw ? 0.42 : 0.34) + Math.floor(k / 2) * (nw ? 0.11 : 0.14)
      const y = e.item.formId === DAY_FORM.reef ? (laneAux(e.item.lane) < 0 ? -0.14 : 0.14) : 0.06
      return atScreen(sideX, sideY, nw ? 0.082 : 0.10, y)
    }
    if (e.kind === 'turn') {
      const k = turnList.findIndex((x) => x.i === i)
      return atScreen(nw ? 0.50 + (k - 0.5) * 0.24 : xLo + xSpan * (0.50 + (k - 0.5) * 0.30), nw ? 0.36 : 0.295, nw ? 0.086 : 0.105, 0.08)
    }
    if (e.kind === 'person') {
      const k = personList.findIndex((x) => x.i === i)
      return atScreen(nw ? 0.15 + k * 0.22 : xLo + xSpan * (0.08 + k * 0.25), nw ? 0.68 : 0.72, nw ? 0.074 : 0.086, 0.04)
    }
    if (e.kind === 'case') {
      const k = caseList.findIndex((x) => x.i === i)
      return atScreen(nw ? 0.85 - k * 0.16 : xHi - xSpan * (0.04 + k * 0.20), nw ? 0.62 - k * 0.07 : 0.66 - k * 0.10, nw ? 0.082 : 0.096, 0.05)
    }
    // topic：放外圍上下緣
    const k = topicList.findIndex((x) => x.i === i), tn = Math.max(1, topicList.length)
    const u = tn <= 1 ? 0.5 : k / (tn - 1)
    const sx = nw ? 0.15 + u * 0.70 : xLo + 0.03 + u * (xSpan - 0.06)
    const sy = k % 2 === 0 ? (nw ? 0.36 : 0.29) : (nw ? 0.71 : 0.735)
    return atScreen(sx, sy, nw ? 0.076 : 0.092, 0.05)
  }

  const yawOf = (e: PeriodEntry): number => {
    if (e.kind === 'phase') return -0.24 + (e.ix % 2) * 0.44
    if (e.kind === 'turn') return 0.18
    if (e.kind === 'lane') return /斷裂|停滯|退步|鬆動|不再認同/.test(e.item.lane) ? 0.28 : -0.26
    if (e.kind === 'spectrum') return 0.05
    if (e.kind === 'person') return -0.18 + (e.ix % 2) * 0.36
    if (e.kind === 'case') return -0.32 + (e.ix % 2) * 0.2
    if (e.kind === 'task') return 0.15
    if (e.kind === 'topic') return -0.26 + (e.ix % 2) * 0.48
    if (e.kind === 'milestone') return -0.15 + e.ix * 0.2
    return 0
  }

  const stepFocusOf = (i: number, c: Ctx, s: number): { stepOffset?: readonly [number, number, number]; stepPart?: number } => {
    const steps = entrySteps[i]!
    if (c.sel !== i || steps.length <= 1) return {}
    const cur = steps[clamp(c.at, 0, steps.length - 1)]!
    const e = entries[i]!
    const effS = Math.max(s, 0.85)
    if (e.kind === 'case' && cur.part && e.item.formId === DAY_FORM.cargo) {
      const local = cargoPartLocal(cur.part)
      const world = localToWorldOffset(local, yawOf(e), effS)
      return {
        stepPart: cur.part,
        stepOffset: [world[0], world[1] - 0.55 * effS, world[2]],
      }
    }
    const orbs = stepSatelliteOffsets(steps.length, effS)
    const orb = orbs[clamp(c.at, 0, orbs.length - 1)]!
    return { stepOffset: [orb[0] * 0.46, (orb[1] - 0.55 * effS) * 0.42, orb[2] * 0.35] }
  }

  const put = (i: number, c: Ctx): Put | null => {
    const e = entries[i]!
    const sp = spotOf(i, c)
    const isOverview = c.day >= overviewStop
    const activePhaseIx = clamp(c.day, 0, Math.max(0, phaseCount - 1))
    const selected = c.sel === i
    const stepN = entrySteps[i]!.length
    const sf = stepFocusOf(i, c, sp.s)

    if (e.kind === 'eclipse') {
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: 0.8,
        form: DAY_FORM.envCorona, aux: weather.aura, quiet: true, focus: false,
        rays: p.phases.slice(0, 8).map((x) => (x.hasData ? clamp(x.quality, 0.06, 1) : -1)),
        station: false, wordMood: 'normal', wordDepth: 0.4,
        first: 0, n: stepN, sub: weather.avgScore !== null ? `平均 ${weather.avgScore} 分` : '', top: 0.45, zoom: 4.4,
      }
    }

    if (e.kind === 'phase') {
      const ph = e.phase
      const reached = isOverview || e.ix <= activePhaseIx
      const current = !isOverview && e.ix === activePhaseIx
      const hasData = ph.hasData && ph.formId !== null
      const qLit = mix(0.36, 1.24, ph.quality)
      const lit = current ? 1.30 : isOverview ? (hasData ? qLit : 0.52) : (reached ? (hasData ? qLit * 0.82 : 0.42) : 0.16)
      const form = ph.formId ?? DAY_FORM.waterspot
      const scaleMul = current ? 1.14 : (hasData ? 1.0 : 0.86)
      const s = sp.s * scaleMul
      const localFog = !reached ? 0.68 : (ph.hasData && ph.quality < 0.38 ? mix(0.45, 0.12, ph.quality / 0.38) : 0)
      const stationTitle = stationTitleOf(ph)
      const sameAsLabel = stationTitle.replace(/\s+/g, '') === ph.shortLabel.replace(/\s+/g, '')
      const subText = ph.score !== null
        ? (sameAsLabel ? `${ph.score} 分` : `${ph.shortLabel}・${ph.score} 分`)
        : hasData
          ? (sameAsLabel ? '有報告' : ph.shortLabel)
          : (sameAsLabel ? '沒有報告' : `${ph.shortLabel}・沒有報告`)
      return {
        x: sp.x, y: reached ? sp.y + (current ? 0.16 : 0) : -0.10, z: sp.z, s,
        lit, fog: localFog, form, yaw: yawOf(e),
        quiet: true, focus: current,
        station: true,
        wordTitle: stationTitle,
        wordMood: !hasData ? 'normal' : ph.quality >= 0.62 ? 'done' : ph.quality <= 0.38 ? 'stuck' : 'normal',
        wordDepth: !hasData ? 0.25 : ph.quality >= 0.62 ? ph.quality : 1 - ph.quality,
        first: 0, n: stepN,
        sub: subText,
        top: s * (hasData ? 1.48 : 0.72), zoom: Math.max(4.0, s * 4.2),
        ...sf,
      }
    }

    // 次要物件：總覽時先縮小變暗不搶主角；走到所屬那一站（或點擊選中）才放大亮起
    const own = ownerOf(e)
    const ownerActive = !isOverview && own !== null && own === activePhaseIx
    const ownerReached = isOverview || own === null || own <= activePhaseIx
    const secScale = selected ? 1.0 : ownerActive ? 0.96 : isOverview ? 0.64 : (own === null ? 0.62 : 0.50)
    const secLitMul = selected ? 1.15 : ownerActive ? 1.18 : isOverview ? 0.52 : (own === null ? 0.48 : ownerReached ? 0.34 : 0.18)
    const secFog = selected || ownerActive ? 0 : isOverview ? 0.16 : (ownerReached ? 0.25 : 0.58)
    const s = sp.s * secScale
    const zoomDist = Math.max(3.8, sp.s * 4.2)

    if (e.kind === 'turn') {
      return {
        x: sp.x, y: sp.y, z: sp.z, s, lit: 1.15 * secLitMul, fog: secFog,
        form: e.item.formId, yaw: yawOf(e), quiet: true, focus: false,
        first: 0, n: stepN, sub: e.item.date ? `轉折・${md(e.item.date)}` : '關鍵轉折', top: s * 1.82, zoom: zoomDist,
        ...sf,
      }
    }
    if (e.kind === 'thread') {
      const on = e.item.cells.filter(Boolean).length
      return {
        x: sp.x, y: sp.y, z: sp.z, s, lit: 0.96 * secLitMul, fog: secFog,
        form: DAY_FORM.chain12, aux: packThreadMask(e.item.cells), tall: e.item.cells.length, yaw: 0,
        quiet: true, focus: false, first: 0, n: stepN,
        sub: `脈絡・${on}／${e.item.cells.length} ${p.level === 'week' ? '天' : p.level === 'month' ? '月' : '期'}`,
        top: s * 0.85, zoom: Math.max(4.6, sp.s * 4.6),
        ...sf,
      }
    }
    if (e.kind === 'lane') {
      const aux = laneAux(e.item.lane)
      const isBad = /斷裂|停滯|退步|鬆動|不再認同/.test(e.item.lane)
      return {
        x: sp.x, y: sp.y, z: sp.z, s, lit: (isBad ? 0.78 : 1.05) * secLitMul, ember: isBad ? 0.78 : 0, fog: secFog,
        form: e.item.formId, aux, yaw: yawOf(e), quiet: true, focus: false,
        station: false, wordMood: isBad ? 'stuck' : 'done', wordDepth: isBad ? 0.76 : 0.8,
        first: 0, n: stepN, sub: e.item.lane, late: isBad, top: s * 1.42, zoom: zoomDist,
        ...sf,
      }
    }
    if (e.kind === 'spectrum') {
      const vIdx = isOverview
        ? Math.max(0, e.item.values.length - 1)
        : clamp(Math.floor((activePhaseIx / Math.max(1, phaseCount - 1)) * e.item.values.length), 0, Math.max(0, e.item.values.length - 1))
      const v = e.item.values[vIdx] ?? 3
      const bias = (v - 3) / 2
      const eff = c.pull === i ? -bias : bias
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s * (selected ? 1.0 : 0.82), lit: c.pull === i ? 1.2 : 0.88,
        form: DAY_FORM.tugboat, aux: eff, yaw: yawOf(e), tilt: eff * 0.14, quiet: true, focus: false,
        first: 0, n: stepN, sub: v <= 2 ? `偏${e.item.left}` : v >= 4 ? `偏${e.item.right}` : '拉扯之間', top: sp.s * 1.12, zoom: Math.max(4.8, sp.s * 4.8),
        ...sf,
      }
    }
    if (e.kind === 'person') {
      return {
        x: sp.x, y: sp.y, z: sp.z, s, lit: 1.0 * secLitMul, fog: secFog,
        form: e.item.formId, yaw: yawOf(e), quiet: true, focus: false,
        first: 0, n: stepN, sub: e.item.meta ? shortTitle(e.item.meta, 8) : '協同人物', top: s * 1.56, zoom: zoomDist,
        ...sf,
      }
    }
    if (e.kind === 'case') {
      const hasBlocker = Boolean(e.item.blocker && !isPlaceholderOrNote(e.item.blocker))
      const curPart = selected ? (entrySteps[i]![clamp(c.at, 0, stepN - 1)]?.part ?? 1) : 0
      const stuckStep = hasBlocker && (!selected || curPart === 2)
      return {
        x: sp.x, y: sp.y, z: sp.z, s, lit: (hasBlocker ? 0.86 : 1.06) * secLitMul, ember: stuckStep ? 0.48 : 0, fog: secFog,
        form: e.item.formId, aux: hasBlocker ? -1 : 0.85, yaw: yawOf(e), quiet: true, focus: false,
        station: false, wordMood: stuckStep ? 'stuck' : 'done', wordDepth: stuckStep ? 0.65 : 0.78,
        first: 0, n: stepN, sub: hasBlocker ? '案件・拖錨卡關' : '案件・推進中', late: hasBlocker, top: s * 1.38, zoom: zoomDist,
        ...sf,
      }
    }
    if (e.kind === 'task') {
      const over = e.item.kind === 'overdue'
      return {
        x: sp.x, y: sp.y, z: sp.z, s, lit: (over ? 1.08 : 0.86) * secLitMul, ember: over ? 0.95 : 0, fog: secFog,
        tilt: over ? 0.22 : 0.04, form: DAY_FORM.taskbuoy, aux: over ? 1 : 0, yaw: yawOf(e), quiet: true, focus: false,
        station: false, wordMood: over ? 'stuck' : 'normal', wordDepth: over ? 0.88 : 0.3,
        first: 0, n: stepN, sub: over ? '逾期浮標' : e.item.date ? `到期 ${md(e.item.date)}` : '近岸任務', late: over, top: s * 1.35, zoom: zoomDist,
        ...sf,
      }
    }
    if (e.kind === 'topic') {
      return {
        x: sp.x, y: sp.y, z: sp.z, s, lit: 0.94 * secLitMul, fog: secFog,
        form: e.item.formId, yaw: yawOf(e), quiet: true, focus: false,
        first: 0, n: stepN, sub: shortTitle(e.item.title, 7), top: s * 1.48, zoom: zoomDist,
        ...sf,
      }
    }
    if (e.kind === 'next') {
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s * (selected ? 1.0 : 0.78), lit: isOverview ? 0.82 : 0.45,
        form: DAY_FORM.horizonlight, yaw: 0, quiet: true, focus: false,
        first: 0, n: stepN, sub: '地平線遠光', top: sp.s * 1.50, zoom: Math.max(5.0, sp.s * 4.8),
        ...sf,
      }
    }
    // milestone cluster（成果件數只在碰到漂浮物時說）
    const visCnt = clamp(e.item.count, 1, 8)
    const tideNote = p.milestoneAvg !== null
      ? (p.milestoneTotal! > p.milestoneAvg ? '潮位高於平均' : p.milestoneTotal! < p.milestoneAvg ? '潮位低於平均' : '與平均持平')
      : '本期海面成果'
    return {
      x: sp.x, y: sp.y, z: sp.z, s: sp.s * (selected ? 1.0 : 0.68), lit: selected ? 1.08 : 0.56,
      form: DAY_FORM.tidebottle, aux: e.item.style * 10 + visCnt, yaw: yawOf(e), quiet: true, focus: false,
      first: 0, n: stepN, sub: tideNote, top: sp.s * 0.85, zoom: zoomDist,
      ...sf,
    }
  }

  /** 各站水域的局部海況（讓高分亮金平靜、低分灰暗起霧急浪在同一海面並排一眼分明） */
  const zones = (c: Ctx) => {
    const isOverview = c.day >= overviewStop
    const activeIx = clamp(c.day, 0, Math.max(0, phaseCount - 1))
    const pts = phaseLayoutOf(c.narrow, c.aspect)
    const radMul = p.level === 'week' ? (c.narrow ? 0.165 : 0.195) : p.level === 'month' ? (c.narrow ? 0.19 : 0.23) : (c.narrow ? 0.22 : 0.28)
    return p.phases.slice(0, 8).map((ph, k) => {
      const pt = pts[k] ?? { sx: 0.6, sy: 0.5 }
      const world = seaPoint(alt, c.narrow, pt.sx, pt.sy, c.aspect)
      const current = !isOverview && k === activeIx
      const reached = isOverview || k <= activeIx
      const lit = current ? 1.32 : isOverview ? 0.96 : (reached ? 0.72 : 0.22)
      return {
        x: world.x,
        z: world.z,
        r: world.scaleUnit * radMul,
        q: ph.quality,
        lit,
        has: ph.hasData ? 1 : 0,
      }
    })
  }

  /** 航路連線 ＋ 靠近多步物件時的船體亮點（船身→錨→船頭燈）或衛星小物光點 */
  const sky = (c: Ctx): { stars: Star[]; lines: Array<[number, number]>; notes: [] } => {
    const stars: Star[] = [], lines: Array<[number, number]> = []
    const isOverview = c.day >= overviewStop
    const activeIx = clamp(c.day, 0, Math.max(0, phaseCount - 1))
    const pts = phaseLayoutOf(c.narrow, c.aspect)
    const turnDayIx = p.turns.find((t) => t.dayIx !== null)?.dayIx ?? null
    const phaseStars: number[] = []

    for (let k = 0; k < phaseCount; k++) {
      const pt = pts[k] ?? { sx: 0.6, sy: 0.5 }
      const sp = seaPoint(alt, c.narrow, pt.sx, pt.sy, c.aspect)
      const ph = p.phases[k]!
      const lit = isOverview ? mix(0.45, 1.15, ph.quality) : (k <= activeIx ? (k === activeIx ? 1.32 : 0.82) : 0.16)
      const isTurn = turnDayIx !== null && k === turnDayIx
      phaseStars.push(stars.length)
      stars.push({
        x: sp.x, y: 0.24, z: sp.z,
        size: isTurn ? 52 : (!isOverview && k === activeIx) ? 42 : 24,
        lit,
        cool: ph.hasData ? (ph.quality < 0.4 ? 0.85 : 0.08) : 0.92,
      })
      if (k > 0) lines.push([phaseStars[k - 1]!, phaseStars[k]!])
    }
    if (p.level === 'year' && phaseStars.length === 4) {
      lines.push([phaseStars[3]!, phaseStars[0]!])
    }
    if (p.level === 'week' && phaseCount >= 2) {
      threadList.slice(0, 3).forEach(({ e }, tIdx) => {
        const yOff = 0.72 + tIdx * 0.28
        const cool = tIdx === 0 ? 0.15 : tIdx === 1 ? 0.72 : 0.95
        let prevStar = -1
        const n = Math.min(phaseCount, e.item.cells.length)
        for (let d = 0; d < n; d++) {
          if (e.item.cells[d]) {
            const pt = pts[d]!
            const sp = seaPoint(alt, c.narrow, pt.sx, pt.sy, c.aspect)
            const cur = stars.length
            stars.push({ x: sp.x, y: yOff, z: sp.z, size: 11, lit: isOverview ? 0.36 : (d <= activeIx ? 0.68 : 0.14), cool })
            if (prevStar >= 0) lines.push([prevStar, cur])
            prevStar = cur
          } else {
            prevStar = -1
          }
        }
      })
    }

    // 靠近多步物件時：案件船亮在船身→錨→船頭燈；其餘在物體旁依序亮起幾個小物
    if (c.sel !== null && c.sel >= 0 && c.sel < entries.length) {
      const steps = entrySteps[c.sel]!
      if (steps.length > 1) {
        const e = entries[c.sel]!
        const sp = spotOf(c.sel, c)
        const effS = Math.max(sp.s, 0.85)
        const curStep = clamp(c.at, 0, steps.length - 1)
        if (e.kind === 'case' && e.item.formId === DAY_FORM.cargo) {
          const yw = yawOf(e)
          const partIndices: number[] = []
          steps.forEach((st, idx) => {
            const off = localToWorldOffset(cargoPartLocal(st.part ?? 1), yw, effS)
            const on = idx === curStep
            const si = stars.length
            partIndices.push(si)
            stars.push({
              x: sp.x + off[0],
              y: sp.y + Math.max(0.06, off[1] + 0.12 * effS),
              z: sp.z + off[2],
              size: on ? 64 : 22,
              lit: on ? 1.45 : 0.42,
              cool: st.part === 2 ? (on ? 0.18 : 0.82) : (on ? 0 : 0.72),
            })
            if (idx > 0) lines.push([partIndices[idx - 1]!, si])
          })
        } else {
          const baseIdx = stars.length
          stars.push({ x: sp.x, y: sp.y + effS * 0.55, z: sp.z, size: 12, lit: 0.42, cool: 0.1 })
          const orbs = stepSatelliteOffsets(steps.length, effS)
          orbs.forEach((off, idx) => {
            const on = idx === curStep
            const si = stars.length
            stars.push({
              x: sp.x + off[0],
              y: sp.y + off[1],
              z: sp.z + off[2],
              size: on ? 56 : 20,
              lit: on ? 1.42 : 0.40,
              cool: on ? 0 : 0.78,
            })
            if (on) lines.push([baseIdx, si])
          })
        }
      }
    }
    return { stars, lines, notes: [] }
  }

  const overviewTitle = p.title && !isPlaceholderOrNote(p.title) ? p.title : periodName
  /** 前情裡已經有標題那句話，就不必再說一次 */
  const overviewSub = p.overviewHints[0]?.oneLine
    ? pickOneSentence(p.overview, { hintLine: p.overviewHints[0]!.oneLine, maxChars: 36, title: overviewTitle })
    : extractPeriodSubtitle(
        p.overview,
        overviewTitle,
        [p.turns[0]?.text ?? '', p.nextLead, p.lanes[0]?.text ?? ''],
      )

  /** 左側大標題保留期別與一句主題；走到某站時不再於左側重複那一站的字（站點字已立在海面上） */
  const say = (c: Ctx): Say => {
    const fmtH = (s: string) => balanceTitle3(s, c.narrow ? 10.6 : 11.4)

    if (c.pull !== null) {
      const e = entries[c.pull]
      if (e?.kind === 'spectrum') {
        const h = fmtH(`${e.item.left}與${e.item.right}`)
        return {
          h,
          p: pickOneSentence(e.item.text || e.item.matchedProse || '', { hintLine: e.item.hintLine, maxChars: 36, title: h }),
        }
      }
    }

    return { h: fmtH(overviewTitle), p: overviewSub }
  }

  const card = (i: number, at = 0): ReturnType<Story['card']> => {
    const e = entries[i]!
    const steps = entrySteps[i]!
    const idx = clamp(at, 0, steps.length - 1)
    const cur = steps[idx]!
    const stepMeta = {
      stepIndex: idx,
      stepTotal: steps.length,
      ...(steps.length > 1 ? { stepLabel: cur.label } : {}),
      rawQuery: cur.rawQuery,
    }

    switch (e.kind) {
      case 'phase': {
        const ph = e.phase
        const title = stationTitleOf(ph), same = title === ph.label
        const span = ph.dateStart && ph.dateEnd && ph.dateStart !== ph.dateEnd ? `${md(ph.dateStart)}–${md(ph.dateEnd)}` : ''
        const state = ph.score !== null ? (same ? `${ph.score} 分` : `${ph.label}・${ph.score} 分`) : !same ? ph.label : ph.child?.hasReport && span ? span : ph.hasData ? '' : '沒有報告'
        return buildBriefCard({
          title,
          fallbackTitle: ph.label,
          state,
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...(cur.exactLine ? { exactLine: cur.exactLine } : {}),
          ...(cur.link ? { link: cur.link } : {}),
          ...stepMeta,
        })
      }
      case 'turn':
        return buildBriefCard({
          title: cur.title || '航路轉折',
          fallbackTitle: '航路轉折',
          state: cur.label === '轉折' ? periodName : `${cur.label}・轉折`,
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...(cur.link ? { link: cur.link } : {}),
          ...stepMeta,
        })
      case 'thread': {
        const on = e.item.cells.filter(Boolean).length
        const missing = e.item.cells.map((v, k) => (v ? null : k + 1)).filter((x): x is number => x !== null)
        const unit = p.level === 'week' ? '天' : p.level === 'month' ? '月' : '期'
        return buildBriefCard({
          title: cur.title || e.item.name,
          fallbackTitle: '脈絡',
          state: `${on}/${e.item.cells.length} ${unit}${missing.length ? `・斷第${missing[0]}${unit}` : '・未中斷'}`,
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...(cur.exactLine ? { exactLine: cur.exactLine } : {}),
          ...stepMeta,
        })
      }
      case 'lane':
        return buildBriefCard({
          title: cur.title || e.item.lane,
          fallbackTitle: e.item.lane,
          state: e.item.sectionTitle || e.item.lane,
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...stepMeta,
        })
      case 'spectrum':
        return buildBriefCard({
          title: `${e.item.left}↔${e.item.right}`,
          fallbackTitle: '核心矛盾',
          state: `走向 ${e.item.values.join('→')}／5`,
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...stepMeta,
        })
      case 'person':
        return buildBriefCard({
          title: cur.title || e.item.name,
          fallbackTitle: e.item.name,
          state: cur.label,
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...stepMeta,
        })
      case 'case':
        return buildBriefCard({
          title: cur.title || e.item.name,
          fallbackTitle: e.item.name,
          state: cur.label,
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...stepMeta,
        })
      case 'task':
        return buildBriefCard({
          title: cur.title || '近岸任務',
          fallbackTitle: '近岸任務',
          state: cur.label,
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...stepMeta,
        })
      case 'topic':
        return buildBriefCard({
          title: cur.title || e.item.title,
          fallbackTitle: e.item.title,
          state: cur.label || periodName,
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...(cur.exactLine ? { exactLine: cur.exactLine } : {}),
          ...stepMeta,
        })
      case 'eclipse':
        return {
          title: `這${LEVEL_UNIT[p.level]}`, state: '', rows: [], turn: false, solo: true,
          now: overviewTitle, // 整段時間的標題就是要留下的那一句
          links: [{ label: '讀原文', rawQuery: cur.rawQuery }],
        }
      case 'next':
        return buildBriefCard({
          title: cur.title || e.title,
          fallbackTitle: '遠方觀察',
          state: periodName,
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...(cur.exactLine ? { exactLine: cur.exactLine } : {}),
          ...stepMeta,
        })
      case 'milestone': {
        const tideWord = p.milestoneAvg !== null
          ? (p.milestoneTotal! > p.milestoneAvg ? '潮位偏高' : p.milestoneTotal! < p.milestoneAvg ? '潮位偏低' : '與平均持平')
          : '本期成果'
        return buildBriefCard({
          title: cur.title || `${e.item.label} ${e.item.count}${e.item.unit}`,
          fallbackTitle: e.item.label,
          state: tideWord,
          rawLine: cur.text,
          ...(cur.exactLine ? { exactLine: cur.exactLine } : {}),
          ...stepMeta,
        })
      }
    }
  }

  return room({
    things,
    put,
    say,
    card,
    sky,
    zones,
    turn: 'cells',
    unit: periodName,
    wide: '看整片海',
    altitude: alt,
    waterWords: true,
    // 只有真的拿到日報分數時才回平均分；沒有就回 null（左上改放期別本身，不放大數字）
    count: () => weather.avgScore,
    canPull: (i) => entries[i]?.kind === 'spectrum',
    rough: () => weather.rough,
    beam: () => (turnList.length > 0 || hasNext ? 0.50 : 0),
    atmo: (c) => {
      const atSun = c.sel !== null && entries[c.sel]?.kind === 'eclipse'
      const isOverview = c.day >= overviewStop
      const frac = isOverview ? 0.5 : clamp(c.day, 0, Math.max(1, phaseCount - 1)) / Math.max(1, phaseCount - 1)
      return {
        time: clamp(mix(weather.timeShift - 0.10, weather.timeShift + 0.10, frac), 0.14, 0.72),
        // 走到日蝕，霧散開、光亮起來（強弱仍看得出來）
        fog: atSun ? weather.fog * 0.3 : weather.fog,
        aura: atSun ? mix(0.5, 1, weather.aura) : weather.aura,
        flip: 0,
        flow: weather.flow,
        clarity: weather.clarity,
      }
    },
    axis: {
      n: axisN,
      home: overviewStop,
      label: (i) => {
        if (i >= overviewStop) return OVERVIEW_LABEL[p.level]
        const ph = p.phases[clamp(i, 0, phaseCount - 1)]
        return ph ? ph.label : OVERVIEW_LABEL[p.level]
      },
      end: OVERVIEW_LABEL[p.level],
      back: '回到總覽',
      aria: `拖動時間，沿著這${LEVEL_UNIT[p.level]}的海面航行`,
    },
    note: (t) => {
      if (t >= overviewStop) {
        const unitW = p.level === 'week' ? '天' : p.level === 'month' ? '週' : p.level === 'quarter' ? '個月' : '季'
        return `共 ${phaseCount} ${unitW}`
      }
      const ix = clamp(t, 0, phaseCount - 1)
      const ph = p.phases[ix]
      if (!ph) return ''
      return `第 ${ix + 1}／${phaseCount} 站${ph.score !== null ? `・${ph.score} 分` : ''}`
    },
    hint: '',
    turnHint: '',
    chapters: chaptersOf(entries, [[{ week: '每一天', month: '每一週', quarter: '每個月', year: '每一季' }[p.level], ['phase']], ['轉折', ['turn']], ['脈絡', ['thread']], ['取捨', ['spectrum']], ['案件', ['case']], ['人', ['person']], ['起落', ['lane']], ['任務', ['task']], ['主題', ['topic']], ['里程碑', ['milestone']], ['接下來', ['next']], ['總結', ['eclipse']]]),
    empty: input.loadError ? `這${LEVEL_UNIT[p.level]}暫時讀不到，等一下再試。` : `這${LEVEL_UNIT[p.level]}沒寫到。`,
  })
}
