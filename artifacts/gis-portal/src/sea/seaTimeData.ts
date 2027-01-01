// 一片海第 1 批（時間）：把真實推送與時間軸 API（hermes-timeline、tasks-done、vikunja-gantt、calendar-today、happiness/history）
// 組裝成引擎要的 life.periods 與 life.plan。全部純函式，沿用 day.ts、period.ts、taskGanttModel.ts、pushTriggers.ts 解析。
import { parseDay } from '../dimscene/day'
import { parsePeriod, plainPeriodLabel, type PeriodChildInfo, type PeriodLevel } from '../dimscene/period'
import type { TasksDone } from '../milestones'
import { eachDay } from '../periodStats'
import type { HappinessHistoryPoint } from '../portalApi'
import { taipeiDate, taipeiHm, type CalendarFeed } from '../pushTriggers'
import { kindOf, parseReportSections } from '../reportSections'
import { isSelf } from '../selfModel'
import { normalizeTaskDates, taskUrl, type GanttData } from '../taskGanttModel'
import type { TimelineDetail, TimelineItem } from '../timelineApi'
import type { SeaDoneToday, SeaLife, SeaPeriodItem, SeaPeriodStop, SeaPeriods, SeaPlan, SeaPlanEvent, SeaPlanTask, SeaVoyage, TimeLevel } from './seaData'
import { normalizePeriodKey } from './seaRoute'
import { diaryStops, parseDiaryDay } from './diaryDay'

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000

const wordSegmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl
  ? new Intl.Segmenter('zh-Hant', { granularity: 'word' })
  : null

/** 台北時區今天（YYYY-MM-DD） */
export function taipeiToday(nowMs = Date.now()): string {
  return taipeiDate(nowMs)
}

/** ISO 8601 週鍵（YYYY-Www）→ [週一, 週日]（正確處理跨年 ISO 週） */
export function isoWeekRange(weekKey: string): [string, string] | null {
  const m = /^(\d{4})-W(\d{2})$/i.exec(weekKey)
  if (!m) return null
  const year = Number(m[1]), week = Number(m[2])
  if (week < 1 || week > 53) return null
  // ISO 週 1 必含 1 月 4 日
  const jan4 = new Date(Date.UTC(year, 0, 4))
  const jan4Dow = jan4.getUTCDay() || 7 // 1=Mon..7=Sun
  const mon1 = jan4.getTime() - (jan4Dow - 1) * DAY_MS
  const startMs = mon1 + (week - 1) * 7 * DAY_MS
  const endMs = startMs + 6 * DAY_MS
  const start = new Date(startMs).toISOString().slice(0, 10)
  const end = new Date(endMs).toISOString().slice(0, 10)
  return [start, end]
}

/** 移除所有 HTML 註解（含跨行），避免註解出現在標題、站點或讀原文中 */
export function stripHtmlComments(s: string): string {
  return String(s ?? '').replace(/<!--[\s\S]*?-->/g, '')
}

/** 去掉表格序號前綴（例如「3：某事」→「某事」），不誤傷時間（08:03） */
export function stripTableSerial(s: string): string {
  return String(s ?? '').replace(/^\s*(?:#\s*)?\d{1,3}\s*[：:]\s*(?!\d{2}\b)/, '').trim()
}

/** 去掉 markdown 語法、HTML 註解、開頭的 >、#、清單符號與 emoji，保留原文內容 */
export function stripMarkdownAndEmoji(s: string): string {
  let out = stripHtmlComments(s)
    .replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/__/g, '')
    .replace(/`/g, '')
    .replace(/\r/g, '')
    .trim()
  // 反覆剝除開頭的引用 >、標題 #、清單符號與 emoji
  let prev = ''
  while (out !== prev) {
    prev = out
    out = out
      .replace(/^>+\s*/, '')
      .replace(/^#{1,6}\s*/, '')
      .replace(/^[-*•▪▸►]\s+/, '')
      .replace(/^\d+\.\s+/, '')
      .replace(/^[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u200D\u20E3]+[\s｜|：:—–\-]*/u, '')
      .replace(/^[｜|—–]\s*/, '')
      .trim()
  }
  return out.replace(/\s+/g, ' ').trim()
}

/** 清理 markdown 語法，保留報告原句（不改寫） */
function cleanVerbatim(s: string): string {
  return stripMarkdownAndEmoji(s)
}

/** 摘要逐行清理：檔頭、警語、表格列整行拿掉，其餘逐字保留 */
export function cleanPeriodSummary(raw: string): string {
  return stripHtmlComments(raw).split('\n').filter((l) => !isNoiseHeadline(l)).map(stripMarkdownAndEmoji).filter(Boolean).join(' ')
}

/** 判斷一段文字是否有實質內容（非空、非純數字、非純標點、非檔頭／警語） */
export function hasSubstantiveText(raw: string): boolean {
  const s = stripTableSerial(stripMarkdownAndEmoji(raw))
  if (!s) return false
  if (isNoiseHeadline(s)) return false
  // 去掉空白與標點後，不可是空的或純數字（例如「10」「3」）
  const core = s.replace(/[\s，。！？!?、；;：:「」『』（）()\[\]【】—–\-|｜/\\.#*•·]+/g, '')
  if (core.length < 2) return false
  if (/^\d+$/.test(core)) return false
  return true
}

/** 剝除開頭純時間字樣（「早上 08:03 勾報差」→「勾報差」；若整段只有時間則回空字串） */
export function stripLeadingTime(raw: string): string {
  let s = stripMarkdownAndEmoji(raw)
  if (!s) return ''
  // 整段只有時段或時間（如「早上」「早上 08:03」「08:03」）
  if (/^(?:清晨|早上|上午|中午|下午|傍晚|晚上|深夜|夜間|凌晨|全天)?\s*(?:\d{1,2}[:：]\d{2}(?:\s*[-–~～]\s*\d{1,2}[:：]\d{2})?)?$/.test(s)) {
    return ''
  }
  let prev = ''
  while (s !== prev) {
    prev = s
    const stripped = s
      .replace(/^(?:清晨|早上|上午|中午|下午|傍晚|晚上|深夜|夜間|凌晨|全天)\s*(?:\d{1,2}[:：]\d{2}(?:\s*[-–~～]\s*\d{1,2}[:：]\d{2})?)?(?:\s*[｜|:：—–\-・]\s*|\s+)/, '')
      .replace(/^\d{1,2}[:：]\d{2}(?:\s*[-–~～]\s*\d{1,2}[:：]\d{2})?(?:\s*[｜|:：—–\-・]\s*|\s+)/, '')
      .trim()
    if (stripped.length >= 2) s = stripped
    else break
  }
  return s
}

/** 判斷這句是不是不能當標題的檔頭、警語、元資料或純時間 */
function isNoiseHeadline(raw: string): boolean {
  const orig = String(raw ?? '').trim()
  if (!orig) return true
  if (/(?:^|\s)⚠️/.test(orig)) return true
  const s = stripMarkdownAndEmoji(orig)
  if (s.length < 2) return true
  if (/^[-=*_]{3,}$/.test(s)) return true
  // 表格列（含開頭 | 已被剝掉的「項目 | 本季 | 變動 |」）
  if (/^\|.*\|$/.test(orig) || /\|\s*$/.test(s) || (s.match(/ \| /g)?.length ?? 0) >= 2) return true
  // 資料範圍／警語／元資料
  if (/^(?:資料範圍|資料來源|涵蓋範圍|涵蓋順延|資料缺口|資料不足|統計區間|生成時間|報告版本|版本|注意|警語|備註|免責)(?:[：:｜|\s]|$)/.test(s)) return true
  if (/資料範圍[：:]/.test(s)) return true
  // 檔頭（「季報｜2026 年 Q3（…）」「月報 2026-06」「週報｜2026-W52」「2026 年 Q3 季報」）
  if (/^(?:日|週|周|月|季|年)報(?:\s*[｜|:：—–\-]|\s+\d{4}|\s*[（(]|\s*$)/.test(s)) return true
  if (/^\d{4}\s*年?(?:\s*Q[1-4]|\s*第\s*\d+\s*[週周季]|\s*\d{1,2}\s*月|\s*-\s*\d{1,2}(?:-\d{1,2})?)?\s*(?:日|週|周|月|季|年)報(?:\s*[｜|:：—–\-（(]|$)/.test(s)) return true
  // 純日期或期別代號
  if (/^(?:\d{4}[-/年]\d{1,2}(?:[-/月]\d{1,2}日?)?|\d{4}-?Q[1-4]|\d{4}-?W\d{1,2}|\d{4}\s*年(?:\s*Q[1-4])?|第\s*\d+\s*[週周季]|\d{1,2}\s*月(?:\s*\d{1,2}\s*日)?)(?:\s*[（(][^）)]*[）)])?$/i.test(s)) return true
  // 空白／無報告占位
  if (/^(?:尚?無(?:報告|月報|季報|週報|日報|年報|資料)|沒有報告|無紀錄|無內容)$/.test(s)) return true
  // 純時段或時間
  if (/^(?:清晨|早上|上午|中午|下午|傍晚|晚上|深夜|夜間|凌晨|全天)(?:\s*\d{1,2}[:：]\d{2})?$/.test(s)) return true
  return false
}

/** 從一段文字中取第一句真正的非雜訊內容（逐字取自原文） */
function firstRealSentence(block: string, level: TimeLevel): string {
  const lines = String(block ?? '').split('\n')
  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) continue
    if (/^#{1,6}\s/.test(trimmed)) continue // 略過標題列，找內容句
    if (isNoiseHeadline(trimmed)) continue
    let clean = stripMarkdownAndEmoji(trimmed)
    // 若開頭是「本週主軸：」「一句話：」這類欄位前綴，取冒號後面的正文
    const labelMatch = /^(?:終極濃縮一句話|一句話|本[日週周月季年]主軸|本[日週周月季年]概覽|[週周月季年]度?主題|核心主題|主題|摘要)[：:]\s*(.+)$/.exec(clean)
    if (labelMatch?.[1]) clean = labelMatch[1].trim()
    if (level === 'day') {
      const noTime = stripLeadingTime(clean)
      if (!noTime) continue
      clean = noTime
    }
    if (isNoiseHeadline(clean)) continue
    // 取到第一個句尾標點（保留原文，不改寫）
    const sentMatch = /^(.+?[。！？!?])/.exec(clean)
    return (sentMatch?.[1] ?? clean).trim()
  }
  return ''
}

const PRIORITY_SECTION_PATTERNS: readonly RegExp[] = [
  /終極濃縮|一句話|核心一句|總結一句/,
  /本[日週周月季年]概覽|整[週周月季年]總覽|概覽|總覽|核心摘要|摘要|本[日週周月季年]主軸/,
  /[週周月季年]度?主題|核心主題|關鍵詞|定調/,
]
const SKIP_SECTION_PATTERN = /資料範圍|資料來源|評分|分數|指標|附錄|目錄|元資料|統計/

export interface PeriodHeadlineInput {
  periodKey?: string
  id?: string
  title?: string | null
  summary?: string | null
  bodyMd?: string | null
  hasReport?: boolean
  missing?: boolean
}

/**
 * 純函式：清理並提取日／週／月／季／年報的乾淨標題（逐字取自原文）。
 * - 去掉開頭 >、#、emoji、markdown。
 * - 檔頭（「季報｜2026 年 Q3（…）」「月報 2026-06」）與「資料範圍／⚠️」警語絕不當標題。
 * - 優先往後找「終極濃縮一句話」「本週概覽」「季度主題」等段落第一句。
 * - 真的找不到就只回傳期別標籤（如「第 2 季」），不加多餘字。
 */
export function periodHeadline(level: TimeLevel, item: PeriodHeadlineInput): string {
  const key = item.periodKey || item.id || ''
  const fallback = key ? plainPeriodLabel(level, key) : ''
  if (item.hasReport === false || item.missing) return fallback

  // 1. 先檢視 title（若乾淨且非檔頭／警語，優先保留逐字原文）
  const rawTitle = stripHtmlComments(item.title ?? '').trim()
  if (rawTitle && !isNoiseHeadline(rawTitle)) {
    let clean = stripMarkdownAndEmoji(rawTitle)
    if (level === 'day') clean = stripLeadingTime(clean)
    if (clean && !isNoiseHeadline(clean)) return clean
  }

  // 2. title 是檔頭／警語／空的 → 從 bodyMd 依優先段落找第一句真正內容
  const bodyMd = stripHtmlComments(item.bodyMd ?? '').trim()
  if (bodyMd) {
    const { intro, sections } = parseReportSections(bodyMd)
    for (const pat of PRIORITY_SECTION_PATTERNS) {
      for (const sec of sections) {
        const secTitle = stripMarkdownAndEmoji(sec.title)
        if (!pat.test(secTitle)) continue
        const found = firstRealSentence(sec.body, level)
        if (found) return found
      }
    }
    for (const sec of sections) {
      const secTitle = stripMarkdownAndEmoji(sec.title)
      if (SKIP_SECTION_PATTERN.test(secTitle)) continue
      const found = firstRealSentence(sec.body, level)
      if (found) return found
    }
    if (intro) {
      const found = firstRealSentence(intro, level)
      if (found) return found
    }
  }

  // 3. 列表只有 summary 時，從 summary 找第一句乾淨內容
  const rawSummary = stripHtmlComments(item.summary ?? '').trim()
  if (rawSummary) {
    const found = firstRealSentence(rawSummary, level)
    if (found) return found
  }

  // 4. 真的找不到就只寫期別標籤（如「第 2 季」），不加字
  return fallback
}

const HANGING_END_CHARS = new Set([
  '在', '是', '把', '將', '被', '讓', '從', '對', '向', '跟', '與', '和', '及', '或', '而', '但', '卻',
  '也', '都', '就', '才', '的', '得', '了', '著', '過', '於', '為', '以', '之', '不', '沒', '未',
  '很', '最', '更', '正', '要', '會', '能', '可', '這', '那', '一', '個', '第', '並', '且', '又', '再',
  '仍', '還', '已', '剛', '只', '先', '往', '到', '給', '由', '因', '如', '若', '雖', '然', '其',
])
const QUOTE_PAIRS: ReadonlyArray<[string, string]> = [['「', '」'], ['『', '』'], ['（', '）'], ['(', ')']]
const CLAUSE_PUNCTS = new Set(['。', '！', '？', '!', '?', '；', ';', '，', ',', '、', '：', '—', '–', '\n'])
const ASCII_WORD = /[A-Za-z0-9._#\-/]/

function wordBoundaryAt(s: string, limitChars: number): number {
  if (!wordSegmenter) return limitChars
  let pos = 0
  let lastGood = 0
  for (const seg of wordSegmenter.segment(s)) {
    const next = pos + [...seg.segment].length
    if (next > limitChars) break
    lastGood = next
    pos = next
  }
  return lastGood >= 3 ? lastGood : limitChars
}

function fixUnclosedQuotes(piece: string, full: string, maxLen: number): string {
  let out = piece
  for (const [open, close] of QUOTE_PAIRS) {
    const oi = out.lastIndexOf(open)
    if (oi >= 0 && out.indexOf(close, oi) < 0) {
      // 如果完整句裡收引號就在上限內，直接收完整對引號
      const ci = full.indexOf(close, oi)
      if (ci > oi && [...full.slice(0, ci + 1)].length <= maxLen) {
        out = full.slice(0, ci + 1)
      } else {
        const before = out.slice(0, oi).replace(/[，、：；—–\s]+$/, '').trim()
        if ([...before].length >= 4 && !HANGING_END_CHARS.has([...before][before.length - 1] ?? '')) {
          out = before
        } else {
          // 引號開在很前面（如「這是「很長的...」），拿掉未關閉的開引號
          out = out.slice(0, oi) + out.slice(oi + 1)
        }
      }
    }
  }
  return out
}

function trimHangingTail(piece: string): string {
  let chars = [...piece.replace(/[，、：；—–\s]+$/, '').trim()]
  // 去掉結尾孤立數字（避免「日記也在 3」）與半句虛詞（「在」「是」「把」等）
  while (chars.length > 2) {
    const last = chars[chars.length - 1]!
    const prev = chars[chars.length - 2]!
    if (/[，、：；—–\s/|]/.test(last)) { chars.pop(); continue }
    if (/\d/.test(last) && (prev === ' ' || HANGING_END_CHARS.has(prev))) { chars.pop(); continue }
    if (HANGING_END_CHARS.has(last)) { chars.pop(); continue }
    break
  }
  return chars.join('').replace(/[，、：；—–\s]+$/, '').trim()
}

/**
 * 海上短標：取到第一個標點為止、上限 16 字，超過才加「…」；
 * 不可停在「在」「是」「把」這種半句或未關閉的引號。
 */
export function shortSeaHeadline(raw: string, maxLen = 16): string {
  const s = stripMarkdownAndEmoji(raw)
  if (!s) return ''
  const chars = [...s]

  // 1. 找第一個不在未閉合引號內的子句標點
  let depth = 0
  let firstPunc = -1
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!
    if (ch === '「' || ch === '『' || ch === '（' || ch === '(') { depth++; continue }
    if (ch === '」' || ch === '』' || ch === '）' || ch === ')') { depth = Math.max(0, depth - 1); continue }
    if (depth > 0) continue
    // 不把「08:03」的半形冒號當標點
    if (ch === ':' && i > 0 && /\d/.test(chars[i - 1]!) && /\d/.test(chars[i + 1] ?? '')) continue
    if (CLAUSE_PUNCTS.has(ch)) {
      firstPunc = i
      break
    }
  }

  if (firstPunc >= 2 && firstPunc <= maxLen) {
    const head = chars.slice(0, firstPunc).join('').trim()
    const fixed = fixUnclosedQuotes(head, s, maxLen)
    if (fixed.length >= 2) return fixed
  }

  // 整段就在上限內且沒有超出
  if (chars.length <= maxLen) {
    const noEndPunc = s.replace(/[。！？!?]+$/, '').trim()
    return fixUnclosedQuotes(noEndPunc, s, maxLen)
  }

  // 2. 超過上限：先切到 maxLen - 1（留位置給「…」），對齊詞邊界、收好引號、不留半句
  const cap = Math.max(4, maxLen - 1)
  let cutAt = wordBoundaryAt(s, cap)
  // 避免切在英數 token 或「3 月」中間
  while (cutAt > 3 && ASCII_WORD.test(chars[cutAt - 1] ?? '') && ASCII_WORD.test(chars[cutAt] ?? '')) {
    cutAt--
  }
  if (cutAt > 3 && /\d/.test(chars[cutAt - 1] ?? '') && /^[月日年週周季天次件個點分]$/.test(chars[cutAt] ?? '')) {
    cutAt--
  }
  let piece = chars.slice(0, cutAt).join('').trim()
  piece = fixUnclosedQuotes(piece, s, maxLen)
  piece = trimHangingTail(piece)
  if (!piece) piece = chars.slice(0, cap).join('').trim()
  // 如果修完剛好等於原文（極少數），不加「…」
  const plainOrig = s.replace(/[。！？!?]+$/, '').trim()
  if (piece === plainOrig) return piece
  return `${piece}…`
}

/**
 * 浮字內文精簡：只取 1 到 2 句完整句子（到句號／問號／驚嘆號為止，絕不在句中斷）。
 * 若第一句本身已超過 maxChars，仍保留完整第一句（不在句中腰斬），不再加第二句。
 */
export function pickBriefSentences(lines: readonly string[], maxSentences = 2, maxChars = 110): string[] {
  const sentences: string[] = []
  for (const line of lines) {
    const clean = stripMarkdownAndEmoji(line)
    if (!clean) continue
    const parts = clean.split(/(?<=[。！？!?])/).map((x) => x.trim()).filter(Boolean)
    for (const part of parts) {
      sentences.push(part)
    }
  }
  if (sentences.length === 0) return []
  const picked: string[] = [sentences[0]!]
  let total = [...sentences[0]!].length
  for (let i = 1; i < sentences.length && picked.length < maxSentences; i++) {
    const next = sentences[i]!
    const nextLen = [...next].length
    if (total + nextLen <= maxChars) {
      picked.push(next)
      total += nextLen
    } else {
      break
    }
  }
  return picked
}

/** 依句號或換行把長段拆成最多 maxLines 句原句（不截斷原意） */
function splitVerbatimLines(text: string, maxLines = 4): string[] {
  const out: string[] = []
  for (const raw of text.split('\n')) {
    const clean = cleanVerbatim(raw)
    if (!clean) continue
    out.push(clean)
    if (out.length >= maxLines) break
  }
  return out
}

const MD_TABLE_SEP_RE = /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/
const SERIAL_COL_RE = /^(?:#|序號|編號|項次|no\.?)$/i

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return trimmed.split('|').map((c) => cleanVerbatim(c))
}

/** 把讀原文段落轉成乾淨行：先濾掉 HTML 註解；markdown 表格轉成逐列「欄名：值」短句，絕不輸出 |---| */
function formatRawSectionLines(body: string): string[] {
  const rawLines = stripHtmlComments(body).replace(/\r/g, '').split('\n')
  const out: string[] = []
  let i = 0
  while (i < rawLines.length) {
    const line = rawLines[i]!.trim()
    if (!line) { i++; continue }
    // 偵測 markdown 表格（表頭列 + |---| 分隔列 + 資料列）
    if (line.includes('|') && i + 1 < rawLines.length && MD_TABLE_SEP_RE.test(rawLines[i + 1]!)) {
      const headers = splitTableRow(line)
      i += 2 // 跳過表頭與分隔列
      while (i < rawLines.length) {
        const rowLine = rawLines[i]!.trim()
        if (!rowLine || !rowLine.includes('|')) break
        if (MD_TABLE_SEP_RE.test(rowLine)) { i++; continue }
        const cells = splitTableRow(rowLine)
        const pairs: string[] = []
        for (let c = 0; c < cells.length; c++) {
          const val = cells[c] ?? ''
          if (!val || /^[-–—]+$/.test(val)) continue
          const head = headers[c] ?? ''
          if (head && SERIAL_COL_RE.test(head) && /^\d+$/.test(val)) continue
          pairs.push(head ? `${head}：${val}` : val)
        }
        if (pairs.length > 0) out.push(pairs.join('；'))
        i++
      }
      continue
    }
    // 散落的表格分隔列直接略過
    if (MD_TABLE_SEP_RE.test(line)) { i++; continue }
    const clean = cleanVerbatim(line)
    if (clean && !/^[-=*_]{3,}$/.test(clean)) out.push(clean)
    i++
  }
  return out
}

/** 把報告原文拆成「讀原文」各站：同一段落併成一站多句，不另立「（續 2）」「（續 3）」站 */
export function buildRawSectionStops(bodyMd: string, dateHint: string): SeaPeriodStop[] {
  const trimmed = stripHtmlComments(bodyMd || '').trim()
  if (!trimmed) return []
  const { sections } = parseReportSections(trimmed)
  const stops: SeaPeriodStop[] = []
  if (sections.length > 0) {
    sections.forEach((sec, idx) => {
      if (/今日評分/.test(sec.title)) return // 使用者 2026-12-29：「今日評分沒啥用 拿掉吧」
      const lines = formatRawSectionLines(sec.body)
      if (!lines.length) return
      const cleanTitle = stripMarkdownAndEmoji(sec.title) || '原文'
      stops.push({
        id: `raw-${idx}`,
        chapter: '讀原文',
        title: cleanTitle,
        d: dateHint,
        say: lines,
      })
    })
  }
  if (stops.length > 0) return stops
  const plain = formatRawSectionLines(trimmed)
  if (plain.length > 0) {
    stops.push({
      id: 'raw-0',
      chapter: '讀原文',
      title: '報告原文',
      d: dateHint,
      say: plain,
    })
  }
  return stops
}

/** 原文這一段是不是某一站的來源（標題可帶括號註記；其餘寫法不同就當成另一段，寧可多一站也不誤併） */
function isSourceSection(stop: SeaPeriodStop, title: string): boolean {
  const base = title.replace(/\s*[（(][^（）()]*[）)]\s*$/, '')
  switch (stop.id) {
    case 'spark': return base === '靈光一閃'
    case 'kept': return base === '留下的一句'
    case 'question': return kindOf(base) === 'question'
    case 'joke': return kindOf(base) === 'joke'
    // 其他站多半是從段落裡拆出來的一小塊，只有這幾種是整段成站
    default: return /^(?:next|extra-\d+|topic-\d+)$/.test(stop.id) && stop.title === title
  }
}

/** 週月季年報的檔頭（「Q3：季報｜2026 年 Q3…」）與只剩數字的列：不進有名字的站 */
const isPeriodHeaderLine = (line: string): boolean =>
  /^(?:[QW第\d週月季年\s-]+[：:]\s*)?(?:週報|月報|季報|年報)\s*[｜|]/.test(line) || /^[\d\s：:.、]+$/.test(line)

const PLACEHOLDER_SECTION_RE = /^[（(]?\s*(?:無|略|暫無|沒有)\s*[)）]?[。.]?$/

/**
 * 接上「讀原文」各站，同一段只留一站：前面已經有這一段時，把原文全文併進那一站（標 full，
 * 卡片整段顯示），不再於「讀原文」重複一次。其餘段落照舊放在「讀原文」。
 * 只有內容確定都在併入站裡的同名站才拿掉，不會因此漏字。
 */
function appendRawStops(stops: readonly SeaPeriodStop[], rawStops: readonly SeaPeriodStop[]): SeaPeriodStop[] {
  const named = [...stops]
  const rest: SeaPeriodStop[] = []
  for (const raw of rawStops) {
    const at = named.findIndex((s) => isSourceSection(s, raw.title))
    if (at < 0) {
      rest.push(raw)
      continue
    }
    const cur = named[at]!
    const say = /^(?:next|topic-)/.test(cur.id) ? raw.say.filter((x) => !isPeriodHeaderLine(x)) : raw.say
    const aliases = [...(cur.aliases ?? []), raw.id]
    if (!say.length || PLACEHOLDER_SECTION_RE.test(say.join(''))) { // 整段是「（無）」：不蓋掉有內容的那一份
      named[at] = { ...cur, aliases }
      continue
    }
    const all = cur.full ? [...cur.say, ...say] : say
    for (let i = named.length - 1; i > at; i--) {
      const s = named[i]!
      if (s.title !== cur.title || !s.say.every((x) => all.some((line) => line.includes(x)))) continue
      aliases.push(s.id)
      named.splice(i, 1)
    }
    named[at] = { ...cur, say: all, full: true, aliases }
  }
  return [...named, ...rest]
}

/** 把 /api/happiness/history 整理成 dailyScores 與 date→score 對照表（無分數留空，絕不算 0） */
function buildHappinessMap(history?: readonly HappinessHistoryPoint[] | null): {
  scoreByDate: Map<string, number>
  dailyScores: Array<{ d: string; score: number }>
} {
  const scoreByDate = new Map<string, number>()
  if (Array.isArray(history)) {
    for (const pt of history) {
      if (!pt || !ISO_DAY.test(pt.date)) continue
      if (typeof pt.displayedScore === 'number' && Number.isFinite(pt.displayedScore)) {
        scoreByDate.set(pt.date, pt.displayedScore)
      }
    }
  }
  const dailyScores = [...scoreByDate.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([d, score]) => ({ d, score }))
  return { scoreByDate, dailyScores }
}

/** 算出某段期間 [start, end] 的真實幸福指數平均分；沒有足夠分數就回 null，絕不造假、不算 0 */
function avgDailyScore(
  dailyScores: ReadonlyArray<{ d: string; score: number | null }>,
  start: string,
  end: string,
  minDays: number,
): number | null {
  if (!start || !end) return null
  let sum = 0, cnt = 0
  for (const item of dailyScores) {
    if (typeof item.score !== 'number' || !Number.isFinite(item.score)) continue
    if (item.d >= start && item.d <= end) {
      sum += item.score
      cnt++
    }
  }
  return cnt >= minDays ? Math.round(sum / cnt) : null
}

/** 首屏立即用 sea-world 的既有欄位與 90 天幸福指數組出初始 periods，不擋首屏；詳情待點進再抓 */
export function initialPeriodsFromSeaWorld(
  life: Pick<SeaLife, 'now' | 'days' | 'weeks' | 'months'>,
  history?: readonly HappinessHistoryPoint[] | null,
): SeaPeriods {
  const { scoreByDate, dailyScores } = buildHappinessMap(history)
  const day: SeaPeriodItem[] = life.days.map((d) => ({
    id: d.id,
    level: 'day',
    label: ISO_DAY.test(d.id) ? d.id.slice(5) : d.id,
    start: d.id,
    end: d.id,
    title: periodHeadline('day', { id: d.id, title: d.t, summary: d.full }),
    ...(d.mo?.length ? { moments: d.mo } : {}),
    summary: cleanVerbatim(d.full || ''),
    score: scoreByDate.get(d.id) ?? null,
    missing: false,
    detailLoaded: false,
  }))
  const week: SeaPeriodItem[] = life.weeks.map((w) => {
    const id = normalizePeriodKey('week', w.id)
    const range = isoWeekRange(id)
    const start = range?.[0] ?? w.end
    const end = range?.[1] ?? w.end
    return {
      id,
      level: 'week',
      label: plainPeriodLabel('week', id),
      start,
      end,
      title: periodHeadline('week', { id, title: w.t, summary: w.full }),
      summary: cleanVerbatim(w.full || ''),
      score: avgDailyScore(dailyScores, start, end, 1),
      missing: false,
      detailLoaded: false,
    }
  })
  const month: SeaPeriodItem[] = life.months.map((m) => {
    const id = normalizePeriodKey('month', m.id)
    const start = /^\d{4}-\d{2}$/.test(id) ? `${id}-01` : m.end
    const end = m.end || start
    return {
      id,
      level: 'month',
      label: plainPeriodLabel('month', id),
      start,
      end,
      title: periodHeadline('month', { id, title: m.t, summary: m.full }),
      summary: cleanVerbatim(m.full || ''),
      score: avgDailyScore(dailyScores, start, end, 2),
      missing: false,
      detailLoaded: false,
    }
  })
  return {
    day,
    week,
    month,
    quarter: [],
    year: [],
    dailyScores,
  }
}

/** 當目前月份或目前季度還沒有月報／季報時，用現有的日子／週／月合成可瀏覽的該期項目 */
function ensureCurrentPeriods(
  periods: SeaPeriods,
  today: string,
  dailyScores: ReadonlyArray<{ d: string; score: number | null }>,
): SeaPeriods {
  if (!ISO_DAY.test(today)) return periods
  const yr = today.slice(0, 4)
  const curMonthId = today.slice(0, 7)
  const curMonthNum = Number(today.slice(5, 7))
  const curQNum = Math.floor((curMonthNum - 1) / 3) + 1
  const curQuarterId = `${yr}-Q${curQNum}`
  const qStartMonth = String((curQNum - 1) * 3 + 1).padStart(2, '0')
  const qStart = `${yr}-${qStartMonth}-01`

  const days = periods.day ?? []
  const weeks = periods.week ?? []
  let months = [...(periods.month ?? [])]
  let quarters = [...(periods.quarter ?? [])]

  // 1. 缺目前月份時，只要這個月有現有日子或分數就補上
  const hasCurMonth = months.some((m) => m.id === curMonthId && !m.missing)
  const monthDays = days.filter((d) => d.id.startsWith(curMonthId))
  const monthScores = dailyScores.filter((s) => s.d.startsWith(curMonthId) && typeof s.score === 'number')
  if (!hasCurMonth && (monthDays.length > 0 || monthScores.length > 0)) {
    const reportedDays = monthDays.filter((d) => !d.missing && !d.noted).sort((a, b) => a.start.localeCompare(b.start))
    const monthWeeks = weeks
      .filter((w) => !w.missing && w.end >= `${curMonthId}-01` && w.start <= today)
      .sort((a, b) => a.start.localeCompare(b.start))
    const stops: SeaPeriodStop[] = reportedDays.length > 0
      ? reportedDays.map((d, idx) => ({
          id: `cur-day-${idx}`,
          chapter: '現有日子',
          title: d.title && d.title !== d.label ? `${plainPeriodLabel('day', d.id)}・${shortSeaHeadline(d.title, 10)}` : plainPeriodLabel('day', d.id),
          d: d.id,
          say: pickBriefSentences([d.summary || d.title].filter(Boolean), 2, 100),
          links: [{ t: `看 ${plainPeriodLabel('day', d.id)} ›`, to: `#time/day/${d.id}` }],
        }))
      : monthWeeks.map((w, idx) => ({
          id: `cur-wk-${idx}`,
          chapter: '現有週報',
          title: w.title && w.title !== w.label ? `${w.label}・${shortSeaHeadline(w.title, 10)}` : w.label,
          d: w.end,
          say: pickBriefSentences([w.summary || w.title].filter(Boolean), 2, 100),
          links: [{ t: `看 ${w.label} ›`, to: `#time/week/${w.id}` }],
        }))
    const score = avgDailyScore(dailyScores, `${curMonthId}-01`, today, 1)
    const curMonthItem: SeaPeriodItem = {
      id: curMonthId,
      level: 'month',
      label: `${curMonthNum} 月`,
      start: `${curMonthId}-01`,
      end: today,
      title: `${curMonthNum} 月還沒有月報`,
      summary: reportedDays.length > 0
        ? `目前累積 ${reportedDays.length} 天日報紀錄，可先看現有日子。`
        : `目前已有 ${monthScores.length} 天幸福指數紀錄，月報尚未產出。`,
      score,
      missing: false,
      noReportYet: true,
      detailLoaded: true,
      stops,
    }
    months = [curMonthItem, ...months.filter((m) => m.id !== curMonthId)]
  }

  // 2. 缺目前季度（如第 4 季）時，只要本季有現有月份／日子／分數就補上
  const hasCurQuarter = quarters.some((q) => q.id === curQuarterId && !q.missing)
  const qMonths = months
    .filter((m) => m.start >= qStart && m.start <= today)
    .sort((a, b) => a.start.localeCompare(b.start))
  const qScores = dailyScores.filter((s) => s.d >= qStart && s.d <= today && typeof s.score === 'number')
  if (!hasCurQuarter && (qMonths.length > 0 || qScores.length > 0)) {
    const stops: SeaPeriodStop[] = qMonths.map((m, idx) => ({
      id: `cur-m-${idx}`,
      chapter: '現有月份',
      title: m.noReportYet
        ? `${m.label}（尚無月報）`
        : (m.title && m.title !== m.label ? `${m.label}・${shortSeaHeadline(m.title, 10)}` : m.label),
      d: m.end,
      say: pickBriefSentences([m.summary || m.title].filter(Boolean), 2, 100),
      links: [{ t: `看 ${m.label} ›`, to: `#time/month/${m.id}` }],
    }))
    const score = avgDailyScore(dailyScores, qStart, today, 1)
    const curQuarterItem: SeaPeriodItem = {
      id: curQuarterId,
      level: 'quarter',
      label: `第 ${curQNum} 季`,
      start: qStart,
      end: today,
      title: `第 ${curQNum} 季還沒有季報`,
      summary: qMonths.length > 0
        ? `目前有 ${qMonths.map((m) => m.label).join('、')} 的紀錄，可先看現有月份。`
        : `目前已有 ${qScores.length} 天幸福指數紀錄，季報尚未產出。`,
      score,
      missing: false,
      noReportYet: true,
      detailLoaded: true,
      stops,
    }
    quarters = [curQuarterItem, ...quarters.filter((q) => q.id !== curQuarterId)]
  }

  return { ...periods, month: months, quarter: quarters }
}

/** 背景 365 天幸福指數回來後，套用到既有 periods（保留已載入的單期 stops） */
export function applyHappinessScores(
  periods: SeaPeriods,
  history: readonly HappinessHistoryPoint[],
  today?: string,
): SeaPeriods {
  const { scoreByDate, dailyScores } = buildHappinessMap(history)
  if (dailyScores.length === 0) return periods
  const updateList = (lv: TimeLevel, list: readonly SeaPeriodItem[] | undefined): SeaPeriodItem[] => {
    if (!list) return []
    const minAvgDays = lv === 'week' ? 1 : lv === 'month' ? 2 : 4
    return list.map((item) => {
      const score = lv === 'day'
        ? (scoreByDate.get(item.id) ?? null)
        : avgDailyScore(dailyScores, item.start, item.end, item.noReportYet ? 1 : minAvgDays)
      return { ...item, score }
    })
  }
  const updated: SeaPeriods = {
    day: updateList('day', periods.day),
    week: updateList('week', periods.week),
    month: updateList('month', periods.month),
    quarter: updateList('quarter', periods.quarter),
    year: updateList('year', periods.year),
    dailyScores,
  }
  const refToday = today || periods.day?.[0]?.id || dailyScores[0]?.d || taipeiToday()
  return ensureCurrentPeriods(updated, refToday, dailyScores)
}

/** 把 /api/hermes-timeline 五層列表與幸福指數歷史組成引擎的 SeaPeriods（保留已載入的單期 stops） */
export function buildSeaPeriodsFromLists(
  lists: Partial<Record<TimeLevel, readonly TimelineItem[]>>,
  fallback?: SeaPeriods | null,
  history?: readonly HappinessHistoryPoint[] | null,
  today?: string,
): SeaPeriods {
  const prevByKey = new Map<string, SeaPeriodItem>()
  if (fallback) {
    for (const lv of ['day', 'week', 'month', 'quarter', 'year'] as const) {
      for (const item of fallback[lv] ?? []) {
        prevByKey.set(`${lv}/${item.id}`, item)
      }
    }
  }

  // 一律用 /api/happiness/history（displayedScore，0–100）；絕不用 reportScore
  const { scoreByDate, dailyScores } = buildHappinessMap(history)
  const scoresForAvg = dailyScores.length > 0 ? dailyScores : (fallback?.dailyScores ?? [])
  const effectiveScoreByDate = scoreByDate.size > 0
    ? scoreByDate
    : new Map(scoresForAvg.filter((x) => typeof x.score === 'number').map((x) => [x.d, x.score as number]))

  const mapLevel = (lv: TimeLevel, items: readonly TimelineItem[] | undefined): SeaPeriodItem[] => {
    if (!items || items.length === 0) return fallback?.[lv] ?? []
    const minAvgDays = lv === 'week' ? 1 : lv === 'month' ? 2 : 4
    const mapped = items.map((item): SeaPeriodItem => {
      const id = normalizePeriodKey(lv, item.periodKey)
      const prev = prevByKey.get(`${lv}/${id}`)
      const noted = lv === 'day' && !item.hasReport && (!!item.events?.length || !!item.diaryTitle) && id < (today || taipeiToday())
      const missing = !item.hasReport && !noted
      // 有分數但沒有報告的日子照樣保留幸福指數（點亮燈），沒有分數才為 null
      const score = lv === 'day'
        ? (effectiveScoreByDate.get(id) ?? null)
        : avgDailyScore(scoresForAvg, item.startDate, item.endDate, minAvgDays)
      const label = lv === 'day' ? (ISO_DAY.test(id) && id.slice(0, 4) === (today || taipeiToday()).slice(0, 4) ? id.slice(5) : id) : plainPeriodLabel(lv, id)
      const title = missing
        ? ''
        : noted ? item.diaryTitle || notedTitle(item)
        : (prev?.detailLoaded && prev.title ? prev.title : periodHeadline(lv, item))
      const summary = missing
        ? ''
        : noted ? item.diaryTitle ? OWN_SAY : `這天沒有日報，記下了 ${item.eventCount || item.events.length} 件事。`
        : (prev?.detailLoaded && prev.summary ? prev.summary : cleanPeriodSummary(item.summary || ''))
      return {
        id,
        level: lv,
        label,
        start: item.startDate,
        end: item.endDate,
        title,
        summary,
        score,
        missing,
        ...(noted ? { noted } : {}),
        detailLoaded: prev?.detailLoaded ?? false,
        loading: prev?.loading,
        loadError: prev?.loadError,
        stops: missing ? [] : prev?.stops,
        ...(prev?.moments?.length ? { moments: prev.moments, title: prev.title || title } : {}), // 題名與時刻跟著海圖來
      }
    })
    // 海圖有、列表還沒有的期別（例如剛寫好的最新一天）留著，不讓它在使用者眼前消失
    const known = new Set(mapped.map((p) => p.id))
    const extra = (fallback?.[lv] ?? []).filter((p) => !p.noReportYet && !known.has(p.id))
    return extra.length ? [...mapped, ...extra].sort((a, b) => b.start.localeCompare(a.start)) : mapped
  }

  const assembled: SeaPeriods = {
    day: mapLevel('day', lists.day),
    week: mapLevel('week', lists.week),
    month: mapLevel('month', lists.month),
    quarter: mapLevel('quarter', lists.quarter),
    year: mapLevel('year', lists.year),
    dailyScores: scoresForAvg,
  }
  const refToday = today || assembled.day?.[0]?.id || scoresForAvg[0]?.d || taipeiToday()
  return ensureCurrentPeriods(assembled, refToday, scoresForAvg)
}

/** 找出與文字或日期真正對應的案件（只在真資料有對應時回傳，不編連結） */
function matchRealVoyages(
  text: string,
  voyages: readonly SeaVoyage[] | undefined,
  date?: string,
): Array<{ name: string; legIdx: number }> {
  if (!voyages || voyages.length === 0) return []
  const out: Array<{ name: string; legIdx: number }> = []
  const seen = new Set<string>()
  for (const v of voyages) {
    if (v.name.length >= 2 && text.includes(v.name) && !seen.has(v.name)) {
      const legIdx = date
        ? Math.max(0, (v.legs ?? []).findIndex((lg) => (lg.items ?? []).some((it) => it.d === date)))
        : 0
      out.push({ name: v.name, legIdx })
      seen.add(v.name)
    }
  }
  return out
}

/** 說明這天讀到的是原文，不是日報 */
export const OWN_SAY = '這天沒有日報，下面是你當時寫的日記。'
/** 沒有日報、但那天有寫日記：照原文一段一站，AI 寫的另外標明 */
export function buildOwnStops(detail: TimelineDetail): SeaPeriodStop[] {
  const P = detail.diary?.parts ?? []
  return P.map((p, i): SeaPeriodStop => ({
    id: `own-${i}`, chapter: p.ai ? '當天 AI 寫的' : '當時寫的', title: p.t, d: detail.periodKey, own: true,
    say: [...p.say, ...(i === P.length - 1 && detail.diary?.truncated ? ['（這天寫得太長，後面的沒有收進來）'] : [])],
    ...(p.pics.length ? { pics: p.pics } : {}), ...(p.links.length ? { links: p.links.filter((x) => /^https?:\/\//.test(x.href)).map((x) => ({ t: `${shortSeaHeadline(x.t, 18) || x.t} ↗`, href: x.href })) } : {}),
  }))
}

/** 沒有日報的日子：用當天記下的第一件事當題名 */
export function notedTitle(item: Pick<TimelineItem, 'events' | 'eventCount'>): string {
  const first = stripMarkdownAndEmoji(item.events[0]?.title ?? '').trim(), n = Math.max(item.eventCount || 0, item.events.length)
  return n > 1 ? `${first} 等 ${n} 件` : first
}
/** 沒有日報的日子：一件事一站，依記下的先後 */
export function buildNotedStops(detail: TimelineDetail, voyages?: readonly SeaVoyage[]): SeaPeriodStop[] {
  return [...detail.events].reverse().map((e, i) => {
    const say = stripMarkdownAndEmoji(e.title).trim()
    const links = (voyages ?? []).flatMap((v) => {
      const leg = (v.legs ?? []).findIndex((lg) => (lg.items ?? []).some((it) => it.d === detail.periodKey && it.t === e.title))
      return leg >= 0 ? [{ t: `看 ${v.name} ›`, to: `#case/${encodeURIComponent(v.name)}/${leg}` }] : []
    }).slice(0, 2)
    return { id: `noted-${i}`, chapter: '記下的事', title: shortSeaHeadline(say, 14) || '記下的事', d: detail.periodKey, say: [say], links: [{ t: '看當時寫的 ›', to: `#sea/find/${encodeURIComponent([...e.title].slice(0, 40).join(''))}/~event/event-${encodeURIComponent(e.id)}` }, ...links] }
  }).filter((x) => x.say[0])
}

/** 單日報告 → 支流站點（逐字取自報告，無段落不造站） */
export function buildDayStops(
  detail: TimelineDetail,
  opts: {
    today: string
    tasksDone?: TasksDone | null
    voyages?: readonly SeaVoyage[]
    knownDays?: ReadonlySet<string>
  },
): SeaPeriodStop[] {
  if (!detail.hasReport) return []
  const cleanDetail: TimelineDetail = {
    ...detail,
    title: stripHtmlComments(detail.title),
    summary: stripHtmlComments(detail.summary),
    bodyMd: stripHtmlComments(detail.bodyMd),
  }
  const date = cleanDetail.periodKey
  const diary = parseDiaryDay(cleanDetail.bodyMd)
  if (diary) return diaryStops(diary, date, (t) => matchRealVoyages(t, opts.voyages, date).slice(0, 2).map((v) => ({ t: `看 ${v.name} ›`, to: `#case/${encodeURIComponent(v.name)}/${v.legIdx}` })), opts.knownDays)
  const parsed = parseDay({ date, today: opts.today, detail: cleanDetail, diaryBody: null })
  const stops: SeaPeriodStop[] = []

  // 1. 這一天（各時段；同時段同類別有兩件事時，改用各自的內容取名）
  const slotName = (x: { slot: string; tag?: string | null }) => `${x.slot}・${stripMarkdownAndEmoji(x.tag ?? '')}`
  parsed.slots.forEach((slot, idx) => {
    const say = [stripTableSerial(cleanVerbatim(slot.text))].filter(hasSubstantiveText)
    if (!say.length) return
    const vLinks = matchRealVoyages(slot.text, opts.voyages, date)
      .slice(0, 2)
      .map((v) => ({ t: `看 ${v.name} ›`, to: `#case/${encodeURIComponent(v.name)}/${v.legIdx}` }))
    const contentShort = shortSeaHeadline(stripLeadingTime(slot.short || say[0]!), 10)
    const sameName = parsed.slots.filter((x) => slotName(x) === slotName(slot)).length > 1
    const title = slot.tag && !(sameName && contentShort)
      ? slotName(slot)
      : (contentShort ? `${slot.slot}・${contentShort}` : slot.slot)
    stops.push({
      id: `slot-${idx}`,
      chapter: '這一天',
      title,
      d: date,
      say,
      ...(vLinks.length ? { links: vLinks } : {}),
    })
  })

  // 2. 取捨（光譜）
  parsed.spectrums.forEach((sp, idx) => {
    const say = [stripTableSerial(cleanVerbatim(sp.text))].filter(hasSubstantiveText)
    if (!say.length) return
    stops.push({
      id: `trade-${idx}`,
      chapter: '取捨',
      title: `${stripMarkdownAndEmoji(sp.left)} ↔ ${stripMarkdownAndEmoji(sp.right)}`,
      d: date,
      say,
    })
  })

  // 3. 懸著的事（盲點／卡點）— 用該站自己的內容取名，不全部重複叫「懸著的事」
  parsed.stucks.forEach((st, idx) => {
    const say = [stripTableSerial(cleanVerbatim(st.text))].filter(hasSubstantiveText)
    if (!say.length) return
    const contentShort = shortSeaHeadline(stripLeadingTime(say[0]!), 12)
    const title = st.days
      ? (contentShort ? `懸 ${st.days} 天・${shortSeaHeadline(contentShort, 9)}` : `懸著 ${st.days} 天`)
      : (contentShort || '懸著的事')
    stops.push({
      id: `hang-${idx}`,
      chapter: '懸著的事',
      title,
      d: date,
      say,
    })
  })

  // 4. 做完的事（tasks-done）
  const doneCount = opts.tasksDone?.byDate[date] ?? 0
  if (doneCount > 0) {
    const titles = opts.tasksDone?.titlesByDate?.[date] ?? []
    const say = titles.length > 0
      ? titles.slice(0, 4)
      : [`這天完成 ${doneCount} 件任務。`]
    if (titles.length > 4) say.push(`另有 ${titles.length - 4} 件已完成任務。`)
    stops.push({
      id: 'done',
      chapter: '做完的事',
      title: `做完 ${doneCount} 件任務`,
      d: date,
      say,
    })
  }

  // 5. 下一步
  if (parsed.actions.length > 0) {
    const say = parsed.actions.map((a) => cleanVerbatim(a.text)).filter(Boolean).slice(0, 4)
    if (say.length) {
      stops.push({
        id: 'next',
        chapter: '下一步',
        title: shortSeaHeadline(say[0]!, 12) || '下一步',
        d: date,
        say,
      })
    }
  }

  // 6. 歷史共鳴（若有）
  if (parsed.echoDays.length > 0) {
    parsed.echoDays.slice(0, 3).forEach((echo, idx) => {
      const say = [cleanVerbatim(echo.rawText)].filter(Boolean)
      if (!say.length) return
      const links = opts.knownDays?.has(echo.date)
        ? [{ t: `看 ${echo.date.slice(5)} 那天 ›`, to: `#time/day/${echo.date}` }]
        : undefined
      stops.push({
        id: `echo-${idx}`,
        chapter: '倒影',
        title: `${echo.ago || echo.date.slice(5)}`,
        d: echo.date,
        say,
        ...(links ? { links } : {}),
      })
    })
  }

  // 7. 靈光一閃／靈魂一問／留下的一句：各自成站，不把別段的話混在同一個標題底下
  const insights: Array<[string, string, string | null]> = [
    ['spark', '靈光一閃', parsed.spark],
    ['question', '靈魂一問', parsed.question],
    ['kept', '留下的一句', parsed.kept],
  ]
  insights.forEach(([id, title, text]) => {
    const line = cleanVerbatim(text ?? '')
    // 7.3.2 以前這三種共用 spark 這個站 id，舊網址仍要停得到
    const first = !stops.some((s) => s.chapter === '靈光')
    if (line) stops.push({ id, chapter: '靈光', title, d: date, say: [line], ...(first && id !== 'spark' ? { aliases: ['spark'] } : {}) })
  })

  // 8. 小插曲（段子）
  if (parsed.joke) {
    stops.push({
      id: 'joke',
      chapter: '小插曲',
      title: '當日段子',
      d: date,
      say: [cleanVerbatim(parsed.joke)],
    })
  }

  // 9. 其他未分類段落
  parsed.extraSections.forEach((sec, idx) => {
    const lines = splitVerbatimLines(sec.body, 4)
      .map(stripTableSerial)
      .filter(hasSubstantiveText)
    if (!lines.length) return
    stops.push({
      id: `extra-${idx}`,
      chapter: stripMarkdownAndEmoji(sec.title) || '更多',
      title: stripMarkdownAndEmoji(sec.title) || '其他段落',
      d: date,
      say: lines,
    })
  })

  // 10. 讀原文（同一段落併成一站，不另立「續」站；前面已有的同名段落不重複）
  return appendRawStops(stops, buildRawSectionStops(cleanDetail.bodyMd, date))
}

const PHASE_CHAPTER: Record<PeriodLevel, string> = {
  week: '每一天',
  month: '每一週',
  quarter: '每個月',
  year: '每一季',
}

/** 判斷這句是不是合成占位描述（例如「目前有 10 月的紀錄…」「12 月還沒有月報」），不可當作階段短標 */
function isSyntheticStatusLine(s: string): boolean {
  return /^(?:目前(?:有|累積|已有)|.*還沒有(?:日報|週報|月報|季報|年報))/.test(s)
}

/** 從 phase 的各欄位挑出乾淨、非純時間、非檔頭、非 emoji、非合成占位句的內容短標 */
function phaseContentShort(
  level: PeriodLevel,
  ph: {
    label: string
    dayTitle: string | null
    text: string
    daySummary: string | null
    child: PeriodChildInfo | null
  },
): string {
  const childLv: TimeLevel = level === 'week' ? 'day' : level === 'month' ? 'week' : level === 'quarter' ? 'month' : 'quarter'
  const candidates: string[] = []
  if (ph.dayTitle) candidates.push(ph.dayTitle)
  if (ph.child?.hasReport && ph.child.title && !isSyntheticStatusLine(ph.child.title)) {
    candidates.push(periodHeadline(childLv, {
      periodKey: ph.child.periodKey,
      title: ph.child.title,
      summary: ph.child.summary,
      hasReport: ph.child.hasReport,
    }))
  }
  if (ph.text) candidates.push(ph.text)
  if (ph.daySummary) candidates.push(ph.daySummary)
  if (ph.child?.summary && !isSyntheticStatusLine(ph.child.summary)) candidates.push(ph.child.summary)

  for (const raw of candidates) {
    if (!raw || isNoiseHeadline(raw)) continue
    let clean = stripTableSerial(stripMarkdownAndEmoji(raw))
    if (level === 'week') clean = stripLeadingTime(clean)
    if (!clean || isNoiseHeadline(clean) || isSyntheticStatusLine(clean) || !hasSubstantiveText(clean)) continue
    if (clean === ph.label) continue
    // 去掉與 label 重複的開頭（例如 label=「7 月」而句子開頭是「7 月：...」）
    const escLbl = ph.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    clean = clean.replace(new RegExp(`^${escLbl}\\s*[：:・—–\\-]\\s*`), '').trim()
    if (!clean || isNoiseHeadline(clean) || isSyntheticStatusLine(clean) || !hasSubstantiveText(clean)) continue
    const maxPart = level === 'week' ? 9 : 11
    const short = shortSeaHeadline(clean, maxPart)
    if (short && short !== ph.label && !isSyntheticStatusLine(short)) return short
  }
  return ''
}

/** 週／月／季／年報 → 支流站點（逐字取自報告，無段落不造站，排除使用者本人） */
export function buildPeriodStops(
  level: PeriodLevel,
  detail: TimelineDetail,
  opts: {
    today: string
    children?: readonly PeriodChildInfo[]
    tasksDone?: TasksDone | null
    voyages?: readonly SeaVoyage[]
    people?: ReadonlyArray<{ id: string }>
    knownDays?: ReadonlySet<string>
    knownPeriods?: ReadonlySet<string>
  },
): SeaPeriodStop[] {
  if (!detail.hasReport) return []
  const cleanDetail: TimelineDetail = {
    ...detail,
    title: stripHtmlComments(detail.title),
    summary: stripHtmlComments(detail.summary),
    bodyMd: stripHtmlComments(detail.bodyMd),
  }
  const parsed = parsePeriod({
    level,
    periodKey: cleanDetail.periodKey,
    today: opts.today,
    detail: cleanDetail,
    children: opts.children ?? [],
    milestones: null,
  })
  const stops: SeaPeriodStop[] = []
  const endDate = cleanDetail.endDate || cleanDetail.startDate

  // 1. 每一天／週／月／季（每站必有實質內容；標題純數字且無內文不造；檔頭與表格序號去掉）
  const phaseChapter = PHASE_CHAPTER[level]
  const usedPhaseIds = new Set<string>()
  parsed.phases.forEach((ph, idx) => {
    const cleanLabel = stripTableSerial(stripMarkdownAndEmoji(ph.label))
    const rawSay = [
      ph.text,
      ph.daySummary && ph.daySummary !== ph.text ? ph.daySummary : '',
      ph.child?.summary && ph.child.summary !== ph.text && ph.child.summary !== ph.daySummary ? ph.child.summary : '',
    ]
      .map((x) => stripTableSerial(cleanVerbatim(x || '')))
      .filter((x) => hasSubstantiveText(x) && !isNoiseHeadline(x))
    const contentShort = phaseContentShort(level, ph)
    // 通則：沒有實質內容就不造站（標題純數字如「10」且內文空白更不可造）
    const isDigitOnlyLabel = /^\d+$/.test(cleanLabel)
    if (isDigitOnlyLabel && !rawSay.length) return
    const links: Array<{ t: string; to: string }> = []
    if (ph.child) {
      const ck = normalizePeriodKey(ph.child.level as TimeLevel, ph.child.periodKey)
      if (!opts.knownPeriods || opts.knownPeriods.has(`${ph.child.level}/${ck}`)) {
        links.push({ t: `看 ${cleanLabel || ph.label} ›`, to: `#time/${ph.child.level}/${encodeURIComponent(ck)}` })
      }
    }
    const say = rawSay.length ? rawSay : contentShort ? [contentShort] : []
    // 有下一層報告可看的（例如第 2 季）就算自己沒摘到句子也要留站，否則會從第 1 季直接跳到第 4 季
    if (!say.some(hasSubstantiveText) && (!links.length || isDigitOnlyLabel)) return
    const baseLabel = isDigitOnlyLabel ? '' : (cleanLabel || ph.label)
    const title = baseLabel
      ? (contentShort ? `${baseLabel}・${contentShort}` : baseLabel)
      : contentShort
    if (!title || /^\d+$/.test(title)) return
    const rawKey = ph.child?.periodKey || ph.dateStart || ph.dateEnd || String(idx)
    const safeKey = String(rawKey).replace(/[^A-Za-z0-9_-]/g, '') || String(idx)
    let id = `phase-${safeKey}`
    if (usedPhaseIds.has(id)) id = `phase-${safeKey}-${idx}`
    usedPhaseIds.add(id)
    stops.push({
      id,
      chapter: phaseChapter,
      title,
      d: ph.dateEnd || ph.dateStart || endDate,
      say,
      ...(links.length ? { links } : {}),
    })
  })

  // 2. 轉折（去掉表格序號與檔頭；無實質內容不造站；用該站自己的內容取名）
  parsed.turns.forEach((tr, idx) => {
    const clean = stripTableSerial(cleanVerbatim(tr.text))
    if (!hasSubstantiveText(clean)) return
    const say = [clean]
    const links = tr.date && opts.knownDays?.has(tr.date)
      ? [{ t: `看 ${tr.date.slice(5)} 那天 ›`, to: `#time/day/${tr.date}` }]
      : undefined
    const contentShort = shortSeaHeadline(stripLeadingTime(clean), tr.date ? 9 : 13)
    const title = tr.date
      ? (contentShort ? `${tr.date.slice(5)}・${contentShort}` : `${tr.date.slice(5)} 轉折`)
      : (contentShort || '轉折')
    stops.push({
      id: `turn-${idx}`,
      chapter: '轉折',
      title,
      d: tr.date || endDate,
      say,
      ...(links ? { links } : {}),
    })
  })

  // 3. 取捨
  parsed.spectrums.forEach((sp, idx) => {
    const say = [stripTableSerial(cleanVerbatim(sp.text))].filter(hasSubstantiveText)
    if (!say.length) return
    stops.push({
      id: `trade-${idx}`,
      chapter: '取捨',
      title: `${stripMarkdownAndEmoji(sp.left)} ↔ ${stripMarkdownAndEmoji(sp.right)}`,
      d: endDate,
      say,
    })
  })

  // 4. 案件（內文限一到兩句，其餘留給讀原文；只在真的對到群島案件時給連結）
  parsed.cases.forEach((c, idx) => {
    const rawSay = [c.progress, c.blocker, c.next, c.raw]
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .map((x) => stripTableSerial(cleanVerbatim(x)))
      .filter(hasSubstantiveText)
    const say = pickBriefSentences(rawSay, 2, 110)
    if (!say.length) return
    const cleanName = stripMarkdownAndEmoji(c.name) || c.name
    const matched = opts.voyages?.find((v) => v.name === cleanName || cleanName.includes(v.name) || v.name.includes(cleanName))
    const links = matched ? [{ t: `看 ${matched.name} ›`, to: `#case/${encodeURIComponent(matched.name)}/0` }] : undefined
    stops.push({
      id: `case-${idx}`,
      chapter: '案件',
      title: cleanName,
      d: endDate,
      say,
      ...(links ? { links } : {}),
    })
  })

  // 5. 人（排除使用者本人；內文限一到兩句，其餘留給讀原文；只在真的對到人物時給連結）
  const peopleIds = new Set((opts.people ?? []).map((p) => p.id))
  parsed.people
    .filter((p) => !isSelf(p.name))
    .forEach((p, idx) => {
      const rawSay = [p.observe, p.guide, p.raw]
        .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        .map((x) => stripTableSerial(cleanVerbatim(x)))
        .filter(hasSubstantiveText)
      const say = pickBriefSentences(rawSay, 2, 110)
      if (!say.length) return
      const cleanName = stripMarkdownAndEmoji(p.name) || p.name
      const links = peopleIds.has(cleanName)
        ? [{ t: `看 ${cleanName} 的往來 ›`, to: `#sea/people/${encodeURIComponent(cleanName)}` }]
        : undefined
      stops.push({
        id: `person-${idx}`,
        chapter: '人',
        title: cleanName,
        d: endDate,
        say,
        ...(links ? { links } : {}),
      })
    })

  // 6. 起落／脈絡
  if (parsed.lanes.length > 0) {
    const say = parsed.lanes.map((l) => `${stripMarkdownAndEmoji(l.lane)}：${cleanVerbatim(l.text)}`).slice(0, 4)
    stops.push({ id: 'lanes', chapter: '起落', title: '各面起落', d: endDate, say })
  }
  if (parsed.threads.length > 0) {
    const say = parsed.threads.map((th) => `${stripMarkdownAndEmoji(th.name)}：${cleanVerbatim(th.text)}`).slice(0, 4)
    stops.push({ id: 'threads', chapter: '脈絡', title: '延續脈絡', d: endDate, say })
  }

  // 7. 做完的事（tasks-done 區間合計）
  if (opts.tasksDone && ISO_DAY.test(detail.startDate) && ISO_DAY.test(detail.endDate) && detail.startDate <= detail.endDate) {
    let total = 0
    const titles: string[] = []
    for (const d of eachDay([detail.startDate, detail.endDate])) {
      const c = opts.tasksDone.byDate[d] ?? 0
      total += c
      const t = opts.tasksDone.titlesByDate?.[d]
      if (t?.length) titles.push(...t)
    }
    if (total > 0) {
      const say = titles.length > 0
        ? [...titles.slice(0, 3), ...(total > 3 ? [`這段期間共完成 ${total} 件任務。`] : [])]
        : [`這段期間共完成 ${total} 件任務。`]
      stops.push({
        id: 'done',
        chapter: '做完的事',
        title: `做完 ${total} 件任務`,
        d: endDate,
        say,
      })
    }
  }

  // 8. 任務／主題
  if (parsed.tasks.length > 0) {
    const say = parsed.tasks.map((t) => stripTableSerial(cleanVerbatim(t.text))).filter(hasSubstantiveText).slice(0, 4)
    if (say.length > 0) {
      stops.push({
        id: 'tasks',
        chapter: '任務',
        title: '報告中的任務',
        d: endDate,
        say,
      })
    }
  }
  parsed.topics.forEach((tp, idx) => {
    const say = [tp.lead, ...tp.bullets]
      .flatMap((x) => String(x || '').split('\n'))
      .map((x) => stripTableSerial(cleanVerbatim(x)))
      .filter(hasSubstantiveText)
      .slice(0, 4)
    if (!say.length) return
    const cleanTitle = stripMarkdownAndEmoji(tp.title) || shortSeaHeadline(say[0]!, 12) || '主題'
    stops.push({
      id: `topic-${idx}`,
      chapter: '主題',
      title: cleanTitle,
      d: endDate,
      say,
    })
  })

  // 9. 接下來
  const nextLines = [parsed.nextLead, ...parsed.nextBullets]
    .flatMap((x) => String(x || '').split('\n'))
    .map((x) => stripTableSerial(cleanVerbatim(x)))
    .filter(hasSubstantiveText)
    .slice(0, 4)
  if (nextLines.length > 0) {
    stops.push({
      id: 'next',
      chapter: '接下來',
      title: stripMarkdownAndEmoji(parsed.nextTitle) || '接下來',
      d: endDate,
      say: nextLines,
    })
  }

  // 10. 總結
  const overviewLines = splitVerbatimLines(parsed.overview, 4)
    .map(stripTableSerial)
    .filter(hasSubstantiveText)
  if (overviewLines.length > 0) {
    stops.push({
      id: 'sum',
      chapter: '總結',
      title: `${plainPeriodLabel(level, detail.periodKey)}總結`,
      d: endDate,
      say: overviewLines,
    })
  }

  // 11. 讀原文（同一段落併成一站，不另立「續」站；前面已有的同名段落不重複）
  return appendRawStops(stops, buildRawSectionStops(cleanDetail.bodyMd, endDate))
}

/** 找出與任務標題或專案名真正對應的案件（最長比對，至少 2 字，對不到回 undefined） */
function matchTaskCase(taskTitle: string, projectTitle: string, voyages: readonly SeaVoyage[] | undefined): string | undefined {
  if (!voyages || voyages.length === 0) return undefined
  const sorted = [...voyages].filter((v) => v.name.length >= 2).sort((a, b) => b.name.length - a.name.length)
  for (const v of sorted) {
    if (taskTitle.includes(v.name) || projectTitle.includes(v.name)) return v.name
  }
  return undefined
}

/** 格式化行程開始時間（台北 HH:MM 或「全天」） */
function formatEventTime(start: string, allDay: boolean): string {
  if (allDay) return '全天'
  if (/^\d{2}:\d{2}$/.test(start.trim())) return start.trim()
  const ms = Date.parse(start)
  if (Number.isFinite(ms)) return taipeiHm(ms)
  return start.slice(0, 5) || '今日'
}

/**
 * 把 vikunja-gantt、calendar-today、tasks-done 組裝成引擎的 SeaPlan。
 * - 行程只畫今天的；資料日期不是今天就不畫，並在 calendarNote 誠實說明。
 * - 甘特圖起訖顛倒自動對調、無日期不畫（由 undatedOpen 誠實計數）、truncated 誠實帶出。
 * - 任務↔案件連結只在真資料對得到時才給。
 */
export function buildSeaPlan(input: {
  gantt: GanttData | null
  calendar: CalendarFeed | null
  tasksDone: TasksDone | null
  today: string
  voyages?: readonly SeaVoyage[]
  ganttError?: boolean
  calendarError?: boolean
}): SeaPlan | null {
  const { gantt, calendar, tasksDone, today, voyages, ganttError, calendarError } = input
  if (!gantt && !calendar && !tasksDone && !ganttError && !calendarError) return null

  const projById = new Map<number, string>()
  for (const p of gantt?.projects ?? []) projById.set(p.id, p.title)

  const tasks: SeaPlanTask[] = []
  let extraUndated = 0
  for (const t of gantt?.tasks ?? []) {
    if (t.done) continue
    const norm = normalizeTaskDates(t)
    if (norm.kind === 'none' || !norm.end) {
      extraUndated++
      continue
    }
    const project = projById.get(t.projectId) ?? '其他'
    const href = gantt ? (taskUrl(gantt, t.id) ?? undefined) : undefined
    const matchedCase = matchTaskCase(t.title, project, voyages)
    tasks.push({
      id: `t-${t.id}`,
      title: t.title,
      project,
      ...(norm.kind === 'bar' && norm.start && norm.start < norm.end ? { start: norm.start } : {}),
      due: norm.end,
      pct: t.percentDone,
      ...(matchedCase ? { case: matchedCase } : {}),
      ...(href ? { href } : {}),
    })
  }

  // 行程只畫今天的；資料日期不是今天就不畫，並在副標說明
  let todayEvents: SeaPlanEvent[] = []
  let calendarNote: string | undefined
  if (calendar) {
    if (calendar.date === today) {
      todayEvents = calendar.events.map((ev, idx) => ({
        id: `cal-${idx}`,
        time: formatEventTime(ev.start, ev.allDay),
        title: ev.title,
        ...(ev.location ? { place: ev.location } : {}),
      }))
    } else if (calendar.date) {
      calendarNote = `行程資料日期為 ${calendar.date}（非今天），暫不顯示`
    }
  } else if (calendarError) {
    calendarNote = '行程暫時讀不到'
  }

  // 今天做完的事：優先取 tasks-done 的 titlesByDate[today]，無標題則回退 gantt 今日完成任務
  const doneToday: SeaDoneToday[] = []
  const doneTitles = tasksDone?.titlesByDate?.[today] ?? []
  if (doneTitles.length > 0) {
    doneTitles.slice(0, 12).forEach((title, idx) => {
      doneToday.push({ id: `dn-${idx}`, title, stopId: 'done' })
    })
  } else if (gantt) {
    gantt.tasks
      .filter((t) => t.done && t.doneAt === today)
      .slice(0, 12)
      .forEach((t) => {
        doneToday.push({
          id: `dn-g-${t.id}`,
          title: t.title,
          taskId: `t-${t.id}`,
          project: projById.get(t.projectId),
          stopId: 'done',
        })
      })
  }

  const unscheduled = (gantt?.undatedOpen ?? 0) + (gantt?.undatedOpen ? 0 : extraUndated)
  const truncated = gantt?.truncated ?? 0
  const loadError = ganttError || (calendarError && !gantt) ? '任務清單暫時讀不到' : undefined

  return {
    tasks,
    todayEvents,
    doneToday,
    unscheduled,
    ...(truncated > 0 ? { truncated } : {}),
    ...(calendarNote ? { calendarNote } : {}),
    ...(loadError ? { loadError } : {}),
  }
}

export interface AheadFlatTask {
  id: string
  taskId: number
  title: string
  project: string
  start: string | null
  due: string
  dueDelta: number
  pct: number
  href: string | null
}

export interface AheadFlatGroups {
  overdue: AheadFlatTask[]
  todayEvents: SeaPlanEvent[]
  within7: AheadFlatTask[]
  later: AheadFlatTask[]
  undatedCount: number
  truncated: number
  calendarNote: string | null
  loadError: string | null
}

/** 往前的文字版（無 WebGL 時使用）分組：逾期、今天行程、7 天內、之後、沒排日期 */
export function groupAheadForText(input: {
  gantt: GanttData | null
  calendar: CalendarFeed | null
  today: string
  ganttError?: boolean
  calendarError?: boolean
}): AheadFlatGroups {
  const { gantt, calendar, today, ganttError, calendarError } = input
  const nowD = Date.parse(`${today}T00:00:00Z`) / DAY_MS
  const projById = new Map<number, string>()
  for (const p of gantt?.projects ?? []) projById.set(p.id, p.title)

  const overdue: AheadFlatTask[] = []
  const within7: AheadFlatTask[] = []
  const later: AheadFlatTask[] = []
  let extraUndated = 0

  for (const t of gantt?.tasks ?? []) {
    if (t.done) continue
    const norm = normalizeTaskDates(t)
    if (norm.kind === 'none' || !norm.end) {
      extraUndated++
      continue
    }
    const dueD = Date.parse(`${norm.end}T00:00:00Z`) / DAY_MS
    const dueDelta = Number.isFinite(dueD) ? Math.round(dueD - nowD) : 0
    const row: AheadFlatTask = {
      id: `t-${t.id}`,
      taskId: t.id,
      title: t.title,
      project: projById.get(t.projectId) ?? '其他',
      start: norm.kind === 'bar' && norm.start && norm.start < norm.end ? norm.start : null,
      due: norm.end,
      dueDelta,
      pct: t.percentDone,
      href: gantt ? taskUrl(gantt, t.id) : null,
    }
    if (dueDelta < 0) overdue.push(row)
    else if (dueDelta <= 7) within7.push(row)
    else later.push(row)
  }

  const byDue = (a: AheadFlatTask, b: AheadFlatTask) => a.due.localeCompare(b.due) || a.taskId - b.taskId
  overdue.sort(byDue)
  within7.sort(byDue)
  later.sort(byDue)

  let todayEvents: SeaPlanEvent[] = []
  let calendarNote: string | null = null
  if (calendar) {
    if (calendar.date === today) {
      todayEvents = calendar.events.map((ev, idx) => ({
        id: `ev-cal-${idx}`,
        time: formatEventTime(ev.start, ev.allDay),
        title: ev.title,
        ...(ev.location ? { place: ev.location } : {}),
      }))
    } else if (calendar.date) {
      calendarNote = `行程資料日期為 ${calendar.date}（非今天），暫不顯示`
    }
  } else if (calendarError) {
    calendarNote = '行程暫時讀不到'
  }

  const undatedCount = (gantt?.undatedOpen ?? 0) + (gantt?.undatedOpen ? 0 : extraUndated)
  const truncated = gantt?.truncated ?? 0
  const loadError = ganttError || (calendarError && !gantt) ? '任務清單暫時讀不到' : null

  return { overdue, todayEvents, within7, later, undatedCount, truncated, calendarNote, loadError }
}
