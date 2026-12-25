// 時間軸卡片與海面左側說明的「一句話」精煉模組（純函式，日／週／月／季／年共用）。
// 規則：標題 <= 14 字；一句話 <= 36 字；整張不含按鈕 <= 60 字；
// 去掉括號補充、來源說明、「說明：」「惟」等但書、統計口徑；找不到完整短句就回空字串，絕不硬切、絕不用「…」。
import { shortenPhrase } from './day'
import type { CardLink, CardView } from './types'

export const MAX_TITLE_CHARS = 14
export const MAX_STATE_CHARS = 14
export const MAX_LINE_CHARS = 36
export const MAX_CARD_CHARS = 60

export function countChars(s: string): number {
  return [...s.trim()].length
}

function stripMarkdownNoise(s: string): string {
  return s
    .replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
    .replace(/\*\*/g, '')
    .replace(/__/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^>\s*/gm, '')
    .replace(/^\s*(?:[-*•・]|\d+[.、)])\s+/gm, '')
    .replace(/^>\s*/gm, '')
    .replace(/\r/g, '')
    .trim()
}

/** 去掉全形／半形括號補充（含巢狀），避免殘留多餘空白與孤立標點 */
export function stripParens(s: string): string {
  let cur = s
  for (let i = 0; i < 3; i++) {
    const next = cur
      .replace(/（[^（）]*）/g, '')
      .replace(/\([^()]*\)/g, '')
    if (next === cur) break
    cur = next
  }
  return cur
    .replace(/\s+([，、。；：！？!?])/g, '$1')
    .replace(/([，、；：])\s*([，、。；：！？!?])/g, '$2')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

const NOTE_LINE_RE = /^(?:資料範圍|說明|註|備註|口徑說明|統計口徑|計算口徑|資料說明|局部月\/週數據|資料來源|來源說明)\s*[：:|｜]/
const DISCLAIMER_LINE_RE = /^僅供參考/
const PLACEHOLDER_VAL_RE = /^(?:無|沒有|暫無(?:資料|紀錄)?|無明顯[^。！？\n]{0,6}|未提及|無資料|資料不足(?:[，,、；;]\s*(?:無法判斷|無從判斷|尚難判斷))?|不適用|N\/A)$/i
const STANDALONE_HEAD_RE = /^[^。！？\n]{1,14}[：:]\s*$/
/** 挑句時優先避開的但書；只影響先挑哪一句，全都是這種句子時由 buildBriefCard 後備原句照放 */
const META_CLAUSE_RE = /計算口徑|粗略加總|僅供參考|正式案件量|正式統計|待正式結算|結算校正|空白佔位|無日記資料|無法還原|遠不足以代表|未留下具體金額|資料不足|資料中尚無|尚無排定紀錄|暫代年末|兩者計算基準不同|請以機關業務統計表為準|待驗證口徑/
const PROVISO_SPLIT_RE = /(?:[，、；;]\s*)?(?:惟仍?|唯仍?|故僅|故以此|但仍非|仍非正式|仍需以|僅供參考|計算口徑|正式案件量請以|正式統計)/
const LEADING_LABEL_RE = /^(?:兩個觀察點|兩個焦點|兩個方向|兩個重點|三個方向|三大方向|協同觀察|互動觀察|業務指南|協作指南|互動建議|進展摘要|進展|卡關點|卡關|下一步|依據|可辨識的運動軌跡|重點業務|年度案件總量|各季分佈|最長連續|年度運動天數)[：:]\s*(?:一是|首先是)?/

const DANGLING_START_RE = /^(?:惟|唯|故|且|並|以及|或|否則|但仍|然而仍|而(?!非))/
// 前面的字和它本來就是一個詞（方向、核對、目的…）不算沒講完
const DANGLING_END_RE = /(?:(?<![目別])的|了|著|在|以|把|將|從|(?<![核校面針比查答不絕配相])對|(?<![參給])與|和|及|並|而|但|卻|是|(?<![行認作成])為|讓|被|由|(?<![方走意取面轉導傾志動])向|(?<![報遲收看找])到|於|給|(?<![原起成主])因|若|當|跟|照|依|像|如|包括|包含|例如|比如|像是|等|等等|之|其|此|該|這|那|理由很直白|如下|如下所述|在於|如下列|差別是|原因很簡單|結果是|：|:|、|，|—|–|「|『|（|\(|…|\.\.\.)$/

const CONCRETE_VERB_RE = /完成|結案|落地|上線|通過|免賠|開發|整合|調往|收尾|定案|定版|砍|併|清掉|送出|寄出|安裝|投入|買進|確定|補測|交回|排|拉傷|過世|請假|對質|驗收|勾完|重做|改版|升級|修正|交付|核對|確認|移交|停掉|收斂|縮短|談定|達成|買|賣|去|看|跑|走|寫|做|換|補|清|交|開|定|收/
const CONCRETE_NUM_RE = /(?:\d+(?:[.,/–~-]\d+)?(?:%|元|萬|件|筆|點|次|天|週|月|年|G|GB|KM|km|小時|分鐘|分|條|支|套|期|版)|v\d|#[0-9]+|Q[1-4]|TWD97|SHP|VWCE|BTC)/

function hasUnclosedPair(s: string): boolean {
  const pairs: ReadonlyArray<[string, string]> = [['「', '」'], ['『', '』'], ['（', '）'], ['(', ')'], ['“', '”']]
  for (const [o, c] of pairs) {
    let depth = 0
    for (const ch of s) {
      if (ch === o) depth++
      else if (ch === c) {
        depth--
        if (depth < 0) return true
      }
    }
    if (depth !== 0) return true
  }
  return false
}

function cleanEdges(s: string): string {
  return s
    .replace(/^[，、；：:—–\s|｜]+/, '')
    .replace(/[，、；：:—–\s|｜]+$/, '')
    .trim()
}

function normalizeCompare(s: string): string {
  return s.replace(/[「」『』（）()\s，、。；：！？!?—–-]/g, '').toLowerCase()
}

function stripProviso(s: string): string {
  const idx = s.search(PROVISO_SPLIT_RE)
  if (idx === 0) return ''
  if (idx > 0) return cleanEdges(s.slice(0, idx))
  return s
}

function isPlaceholderOrNoteLine(rawLine: string): boolean {
  let s = stripMarkdownNoise(rawLine).replace(/^⚠️\s*/, '').trim()
  for (let i = 0; i < 3; i++) {
    const next = s.replace(/^(?:⚠️|〔[^〕]*〕|\[[^\]]*\]|【[^】]*】)\s*/, '').trim()
    if (next === s) break
    s = next
  }
  for (let i = 0; i < 2; i++) {
    const m = /^(?:（([^（）]*)）|\(([^()]*)\))$/.exec(s)
    if (!m) break
    s = (m[1] ?? m[2] ?? '').trim()
  }
  if (!s) return true
  if (NOTE_LINE_RE.test(s)) return true
  if (DISCLAIMER_LINE_RE.test(s)) return true
  const core = s.replace(/[。．.!！?？；;，,、]+$/, '').trim()
  if (!core) return true
  return PLACEHOLDER_VAL_RE.test(core)
}

/** 判斷「整行／整格」是否為佔位字或註記行（只在整段都是佔位／註記時回 true，不依句中關鍵詞誤擋） */
export function isPlaceholderOrNote(raw: string): boolean {
  if (!raw || !raw.trim()) return true
  const lines = raw.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean)
  if (lines.length === 0) return true
  return lines.every((l) => isPlaceholderOrNoteLine(l))
}

/** 去除說明行、統計口徑、佔位行與括號補充，保留實質句子 */
export function cleanSubstantiveLines(raw: string): string[] {
  const cleaned = stripMarkdownNoise(raw)
  if (!cleaned) return []
  const out: string[] = []
  for (const rawLine of cleaned.split('\n')) {
    const t = rawLine.trim()
    if (!t || isPlaceholderOrNoteLine(t) || STANDALONE_HEAD_RE.test(t)) continue
    const noParen = stripParens(t)
    if (!noParen || isPlaceholderOrNoteLine(noParen) || STANDALONE_HEAD_RE.test(noParen)) continue
    out.push(noParen)
  }
  return out
}

interface Candidate {
  text: string
  tier: number // 3=整句, 2=分號/破折號獨立子句, 1=雙逗號子句, 0=單逗號子句
  order: number
}

function addWithPunct(s: string, maxChars: number): string {
  const trimmed = cleanEdges(s)
  if (!trimmed) return ''
  if (/[。！？!?]$/.test(trimmed)) return countChars(trimmed) <= maxChars ? trimmed : ''
  if (countChars(trimmed) + 1 <= maxChars) return `${trimmed}。`
  return countChars(trimmed) <= maxChars ? trimmed : ''
}

function isValidClause(s: string, maxChars: number, titleNorm: string): boolean {
  const core = s.replace(/[。！？!?]+$/, '').trim()
  const len = countChars(core)
  if (len < 4 || countChars(s) > maxChars) return false
  if (core.includes('…') || core.includes('...')) return false
  if (hasUnclosedPair(core)) return false
  if (DANGLING_START_RE.test(core)) return false
  if (DANGLING_END_RE.test(core)) return false
  if (META_CLAUSE_RE.test(core) || isPlaceholderOrNoteLine(core)) return false
  const cn = normalizeCompare(core)
  if (!cn) return false
  if (titleNorm && (cn === titleNorm || (titleNorm.length >= 4 && cn.length <= titleNorm.length + 2 && titleNorm.includes(cn)))) return false
  return true
}

function scoreCandidate(c: Candidate): number {
  const core = c.text.replace(/[。！？!?]+$/, '')
  const len = countChars(core)
  let sc = c.tier * 9 - c.order * 1.1
  if (CONCRETE_NUM_RE.test(core)) sc += 8
  if (CONCRETE_VERB_RE.test(core)) sc += 6
  if (/[「」]/.test(core)) sc += 3
  if (len >= 12 && len <= 34) sc += 7
  else if (len >= 8) sc += 3
  else sc -= 4
  if (/^(?:整體|總體|大概|大致|某種|另外|此外|還有)/.test(core)) sc -= 5
  return sc
}

function collectCandidatesFromText(raw: string, maxChars: number, titleNorm: string): Candidate[] {
  const lines = cleanSubstantiveLines(raw)
  if (lines.length === 0) return []
  const cands: Candidate[] = []
  let order = 0

  const push = (s: string, tier: number) => {
    const cleaned = stripProviso(cleanEdges(s))
    if (!cleaned || isPlaceholderOrNoteLine(cleaned)) return
    const withP = addWithPunct(cleaned, maxChars)
    if (withP && isValidClause(withP, maxChars, titleNorm)) {
      cands.push({ text: withP, tier, order: order++ })
    }
    const strippedLabel = cleanEdges(cleaned.replace(LEADING_LABEL_RE, ''))
    if (strippedLabel && strippedLabel !== cleaned) {
      const withP2 = addWithPunct(strippedLabel, maxChars)
      if (withP2 && isValidClause(withP2, maxChars, titleNorm)) {
        cands.push({ text: withP2, tier, order: order++ })
      }
    }
  }

  for (const line of lines) {
    const sents = line.split(/[。！？!?]+/).map(cleanEdges).filter(Boolean)
    for (const rawSent of sents) {
      const sent = stripProviso(rawSent)
      if (!sent || META_CLAUSE_RE.test(sent) || isPlaceholderOrNoteLine(sent)) continue
      if (countChars(sent) <= maxChars) {
        push(sent, 3)
        continue
      }

      // 試去掉前導標籤再看整句是否放得下
      const noLab = cleanEdges(sent.replace(LEADING_LABEL_RE, ''))
      if (noLab && noLab !== sent && countChars(noLab) <= maxChars) {
        push(noLab, 3)
        continue
      }

      // 分號／破折號／豎線拆成獨立子句
      const semis = (noLab || sent).split(/[；;｜]|——|–/).map(cleanEdges).filter(Boolean)
      for (const seg of semis) {
        if (countChars(seg) <= maxChars) {
          push(seg, 2)
        } else {
          // 冒號後獨立子句（避開時間 14:00）
          const ci = seg.indexOf('：')
          if (ci > 0) {
            const before = cleanEdges(seg.slice(0, ci))
            const after = cleanEdges(seg.slice(ci + 1))
            if (after && countChars(after) <= maxChars) push(after, 2)
            if (before && countChars(before) <= maxChars) push(before, 1)
          }
          // 依逗號取完整子句或相鄰兩段子句，絕不硬切
          const commas = seg.split(/[，,]+/).map(cleanEdges).filter(Boolean)
          for (let i = 0; i < commas.length; i++) {
            const a = commas[i]!
            if (i + 1 < commas.length) {
              const pair = `${a}，${commas[i + 1]!}`
              if (countChars(pair) <= maxChars) push(pair, 1)
            }
            if (countChars(a) <= maxChars) push(a, 0)
          }
        }
      }
    }
  }
  return cands
}

export interface PickSentenceOpts {
  hintLine?: string | null
  maxChars?: number
  title?: string
}

/**
 * 選出一句完整且最具體的話（<= 36 字）：
 * 1. 有場景行「一句話」且完整合規就直接用
 * 2. 沒有就從原文挑一個完整且最具體的子句（去掉括號補充、來源說明、「說明：」「惟」等但書、統計口徑）
 * 3. 找不到完整短句就回空字串，絕不硬切、絕不用「…」
 */
export function pickOneSentence(raw: string, opts: PickSentenceOpts = {}): string {
  const maxChars = Math.min(MAX_LINE_CHARS, Math.max(6, opts.maxChars ?? MAX_LINE_CHARS))
  const titleNorm = opts.title ? normalizeCompare(opts.title) : ''

  if (opts.hintLine) {
    const cleanHint = cleanEdges(stripMarkdownNoise(opts.hintLine))
    if (cleanHint && !isPlaceholderOrNote(cleanHint) && !cleanHint.includes('…') && !cleanHint.includes('...')) {
      if (countChars(cleanHint) <= maxChars) {
        const out = addWithPunct(cleanHint, maxChars)
        if (out) return out
      }
      const fromHint = collectCandidatesFromText(cleanHint, maxChars, titleNorm)
      if (fromHint.length > 0) {
        fromHint.sort((a, b) => scoreCandidate(b) - scoreCandidate(a))
        return fromHint[0]!.text
      }
    }
  }

  if (!raw || !raw.trim()) return ''
  const cands = collectCandidatesFromText(raw, maxChars, titleNorm)
  if (cands.length === 0) return ''
  cands.sort((a, b) => scoreCandidate(b) - scoreCandidate(a))
  return cands[0]!.text
}

/** 把多句段落拆成可以一步步走的多句清單（每步仍是一句 <= 36 字，並附帶該句的原文定位字串） */
export function splitStepSentences(raw: string, opts: { maxChars?: number; title?: string; maxSteps?: number } = {}): Array<{ text: string; rawQuery: string }> {
  const maxChars = opts.maxChars ?? MAX_LINE_CHARS
  const maxSteps = opts.maxSteps ?? 8
  const lines = cleanSubstantiveLines(raw)
  const out: Array<{ text: string; rawQuery: string }> = []
  const seen = new Set<string>()

  for (const line of lines) {
    const sents = line.split(/[。！？!?]+/).map(cleanEdges).filter(Boolean)
    for (const s of sents) {
      if (out.length >= maxSteps) break
      if (META_CLAUSE_RE.test(s) || isPlaceholderOrNoteLine(s)) continue
      const picked = pickOneSentence(s, { maxChars, title: opts.title })
      if (!picked) continue
      const key = normalizeCompare(picked)
      if (!key || seen.has(key)) continue
      seen.add(key)
      out.push({ text: picked, rawQuery: s.slice(0, 28) })
    }
    if (out.length >= maxSteps) break
  }
  return out
}

/** 卡片標題（嚴格 <= 14 字、不切詞、絕不用「…」） */
export function shortTitle(raw: string, maxChars = MAX_TITLE_CHARS, fallback = '紀錄'): string {
  const base = cleanEdges(
    stripParens(stripMarkdownNoise(raw))
      .replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\u2600-\u27BF\uFE0F\s]+/gu, '')
      .replace(/^[#*\s]+/, ''),
  )
  const cap = Math.min(MAX_TITLE_CHARS, maxChars)
  if (!base) return shortTitle(fallback, cap, '紀錄')
  if (countChars(base) <= cap && !base.includes('…') && !DANGLING_END_RE.test(base)) return base

  // 1. 先試在自然分隔符前收尾（冒號、破折號、豎線、逗號、頓號）
  const chunks = base.split(/(?:[：—–｜，,、。！？!?]|:\s+)/).map(cleanEdges).filter(Boolean)
  for (const c of chunks) {
    if (countChars(c) >= 2 && countChars(c) <= cap && !c.includes('…') && !DANGLING_END_RE.test(c) && !hasUnclosedPair(c)) {
      return c
    }
  }

  // 2. 用詞語保護縮短（逐步壓低視覺寬度直到真實字數 <= cap）
  for (let w = cap; w >= 4; w -= 1) {
    const cand = cleanEdges(shortenPhrase(base, w))
    if (cand && countChars(cand) >= 2 && countChars(cand) <= cap && !cand.includes('…') && !DANGLING_END_RE.test(cand) && !hasUnclosedPair(cand)) {
      return cand
    }
  }

  // 3. 退回安全 fallback（同樣 <= cap 且不含「…」）
  const fb = cleanEdges(stripParens(fallback)).replace(/…/g, '')
  if (fb && countChars(fb) <= cap) return fb
  return '紀錄'
}

/** 狀態小字（單行、<= 14 字、無換行、無「…」） */
export function shortState(raw: string, maxChars = MAX_STATE_CHARS): string {
  const s = cleanEdges(stripMarkdownNoise(raw).replace(/\n+/g, ' '))
    .replace(/…/g, '')
  if (!s) return ''
  if (countChars(s) <= maxChars) return s
  const parts = s.split(/[・｜]/).map((x) => x.trim()).filter(Boolean)
  if (parts.length > 1 && countChars(parts[0]!) <= maxChars) return parts[0]!
  return shortTitle(s, maxChars, '')
}

export interface BriefCardOpts {
  title: string
  fallbackTitle?: string
  state: string
  /** 已經選好或待精煉的單句來源 */
  rawLine?: string
  hintLine?: string | null
  /** 若已是明確短句（例如「4／4 分」），直接做字數檢核不濾掉短文字 */
  exactLine?: string
  /** 總步數與目前步數（>1 時提供「下一句／上一句」與頁碼） */
  stepIndex?: number
  stepTotal?: number
  /** 該步標籤（例如「進展」「卡關點」「下一步」「協同觀察」「業務指南」） */
  stepLabel?: string
  photo?: string
  link?: CardLink
  links?: readonly CardLink[]
  /** 傳給「讀原文」的定位關鍵字 */
  rawQuery?: string
  noRaw?: boolean
}

/**
 * 統一建立時間軸卡片，強制保證：
 * - 標題 <= 14 字
 * - 一行小字 <= 14 字
 * - 一句話 <= 36 字（或留空只留標題）
 * - 整張不含按鈕 <= 60 字
 * - 沒有清單、沒有第二段、沒有「…」
 */
export function buildBriefCard(opts: BriefCardOpts): CardView {
  const title = shortTitle(opts.title, MAX_TITLE_CHARS, opts.fallbackTitle || '紀錄')
  const multi = (opts.stepTotal ?? 1) > 1
  const page = multi ? `${(opts.stepIndex ?? 0) + 1}/${opts.stepTotal}` : ''

  let state = ''
  if (multi) {
    const rawPrefix = opts.stepLabel ? shortTitle(opts.stepLabel, 10, '') : shortState(opts.state, 10)
    const prefix = rawPrefix && normalizeCompare(rawPrefix) !== normalizeCompare(title)
      ? rawPrefix
      : (opts.state && normalizeCompare(opts.state) !== normalizeCompare(title) ? shortState(opts.state, 8) : '')
    const joined = prefix ? `${prefix} ${page}` : page
    state = countChars(joined) <= MAX_STATE_CHARS ? joined : page
  } else {
    state = shortState(opts.state, MAX_STATE_CHARS)
  }

  const pickForBudget = (budget: number): string => {
    const cap = Math.min(MAX_LINE_CHARS, budget)
    if (cap < 4) return ''
    if (opts.exactLine) {
      const clean = cleanEdges(stripMarkdownNoise(opts.exactLine)).replace(/…/g, '')
      if (clean && !isPlaceholderOrNote(clean) && countChars(clean) <= cap && normalizeCompare(clean) !== normalizeCompare(title)) return clean
    }
    return pickOneSentence(opts.rawLine ?? '', { hintLine: opts.hintLine, maxChars: cap, title })
  }

  let budget = MAX_CARD_CHARS - countChars(title) - countChars(state)
  let now = pickForBudget(budget)
  // 挑句規則一句都不收時，先用 isPlaceholderOrNote 濾掉說明行、口徑註記與佔位，還有實質原句才照放
  if (!now) {
    const cap = Math.min(MAX_LINE_CHARS, budget)
    const fallbackLines = cleanSubstantiveLines(opts.rawLine ?? '')
      .filter((l) => !isPlaceholderOrNote(l))
    const whole = cleanEdges(fallbackLines.join(' ').replace(/\s+/g, ' ')).replace(/…/g, '')
    if (whole && !isPlaceholderOrNote(whole) && cap >= 4) {
      let fit = whole
      for (let w = cap; w >= 4 && countChars(fit) > cap; w -= 1) fit = shortenPhrase(whole, w)
      if (fit && countChars(fit) <= cap && normalizeCompare(fit) !== normalizeCompare(title)) now = fit
    }
  }

  // 若加上狀態小字超出 60 字，優先縮短狀態小字（多步時只留頁碼 1/5）
  if (countChars(title) + countChars(state) + countChars(now) > MAX_CARD_CHARS) {
    state = multi ? page : shortState(state.split(/[・ ]/)[0] ?? '', 8)
    budget = MAX_CARD_CHARS - countChars(title) - countChars(state)
    now = pickForBudget(budget)
  }
  if (countChars(title) + countChars(state) + countChars(now) > MAX_CARD_CHARS) {
    now = ''
  }

  const allLinks: CardLink[] = []
  if (opts.link) allLinks.push(opts.link)
  if (opts.links) allLinks.push(...opts.links)
  if (!opts.noRaw) {
    allLinks.push({ label: '讀原文', rawQuery: (opts.rawQuery || opts.rawLine || opts.title || '').trim() })
  }

  return {
    title,
    state,
    ...(now ? { now } : {}),
    ...(opts.photo ? { photo: opts.photo } : {}),
    rows: [],
    turn: multi ? ['下一句', '上一句'] : false,
    ...(allLinks.length > 0 ? { links: allLinks } : {}),
  }
}

/** 案件貨船（fid=29）各步驟對應的船體局部座標：1 船身、2 錨、3 船頭燈 */
export function cargoPartLocal(part: number): readonly [number, number, number] {
  if (part === 2) return [0.38, -0.05, 0.44]
  if (part === 3) return [1.18, 0.48, 0.0]
  return [-0.26, 0.52, 0.0]
}

/** 形體本地座標（乘以 s，依 yaw 轉回世界偏移） */
export function localToWorldOffset(local: readonly [number, number, number], yaw: number, s: number): readonly [number, number, number] {
  const cy = Math.cos(yaw), sy = Math.sin(yaw)
  const lx = local[0] * s, ly = local[1] * s, lz = local[2] * s
  return [cy * lx + sy * lz, ly, -sy * lx + cy * lz]
}

/** 多步物件旁依序亮起的小物偏移（相對於物件底座標 w） */
export function stepSatelliteOffsets(total: number, s: number): Array<readonly [number, number, number]> {
  const n = Math.max(1, total)
  return Array.from({ length: n }, (_, k) => {
    const u = n <= 1 ? 0 : (k / (n - 1)) * 2 - 1
    return [
      u * Math.min(1.55, 0.85 + n * 0.14) * s,
      (0.38 + (1 - u * u) * 0.36) * s,
      (0.32 + Math.abs(u) * 0.22) * s,
    ] as const
  })
}

/** 問句拆成「前情」和「真正要問的那句」；不刪字、不改字。前情可能是空的 */
export function splitAsk(text: string, max = 36): readonly [string, string] {
  const all = text.replace(/\s+/g, ' ').trim()
  if (countChars(all) <= max) return ['', all]
  const cuts = [...all.matchAll(/(?:——|[。；，：])[」』）]*/g)].map((m) => ({ at: m.index! + m[0].length, strong: /[—。；]/.test(m[0]) }))
    .filter((c) => c.at < all.length && countChars(all.slice(c.at)) <= max)
  const cut = cuts.find((c) => c.strong && countChars(all.slice(c.at)) >= 14) ?? cuts[0]
  return cut ? [all.slice(0, cut.at).replace(/(?:——|，)$/, '').trim(), all.slice(cut.at).trim()] : ['', all]
}
