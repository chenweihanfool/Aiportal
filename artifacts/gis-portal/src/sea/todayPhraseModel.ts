// 「今天」海面短句 → 當天日報對應站點與段落的純比對邏輯（不碰 DOM、不發網路）。
// 優先使用資料提供的明確對應（explicitStopId），沒有時才以通用中英數特徵做文字比對；比對不到誠實回報 unmatched。
import type { SeaPeriodStop } from './seaData'

export interface TodayPhraseMatch {
  /** 是否真的找到對應站點；false 表示比對不到，應停在當天總覽並告知使用者 */
  matched: boolean
  /** 命中來源：explicit（明確對應）、text（文字比對）、none（比對不到） */
  reason: 'explicit' | 'text' | 'none'
  /** 對應的站點索引（未命中時為 0，即當天總覽） */
  stopIndex: number
  /** 對應的站點 id（未命中時為 null） */
  stopId: string | null
  /** 站內命中的 say 陣列索引（命中標題或未命中為 -1） */
  sayIndex: number
  /** 站內命中的具體那一句（用於站內多件事時標示） */
  matchedSentence: string | null
  /** 該站是否包含多件事（true 時畫面應標示出是哪一件） */
  multiItem: boolean
  /** 比對分數（0 以上，供除錯與排序） */
  score: number
}

export interface StopSentenceUnit {
  sayIndex: number
  text: string
}

const STOP_WORDS = new Set([
  '的', '了', '著', '過', '在', '把', '將', '被', '給', '和', '與', '跟', '及', '或',
  '到', '至', '於', '為', '以', '之', '這', '那', '個', '很', '都', '也', '就', '已',
  '還', '再', '又', '是', '有', '讓', '從', '向', '對', '而', '但', '卻', '並', '且',
])

const ALPHA_NUM_RE = /[a-z]+(?:\d+)?|\d+(?:[./-]\d+)+|\d+/gi
const VERSION_RE = /^\d+(?:\.\d+)+$/
const COMPOSITE_NUM_RE = /^\d+(?:[/-]\d+)+$/
const DATE_NUM_RE = /^(?:(?:19|20)\d{2}[/-])?(?:0?[1-9]|1[0-2])[/-](?:0?[1-9]|[12]\d|3[01])$/
const CJK_RE = /[\u4e00-\u9fff]/g

/** 依句尾標點與換行把一段文字拆成獨立句子（保留原句尾標點以便精準標亮） */
export function splitStopSentences(text: string): string[] {
  const s = String(text ?? '').trim()
  if (!s) return []
  const parts: string[] = []
  for (const line of s.split(/\n+/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const sents = trimmed.split(/(?<=[。！？!?；;])/).map((x) => x.trim()).filter(Boolean)
    if (sents.length > 0) parts.push(...sents)
    else parts.push(trimmed)
  }
  return parts
}

/** 拆出某站內所有的「事件單元」（各條 say 拆句後的結果） */
export function extractStopUnits(stop: SeaPeriodStop): StopSentenceUnit[] {
  const units: StopSentenceUnit[] = []
  const say = Array.isArray(stop.say) ? stop.say : []
  for (let i = 0; i < say.length; i++) {
    const sents = splitStopSentences(say[i] ?? '')
    for (const text of sents) {
      units.push({ sayIndex: i, text })
    }
  }
  return units
}

interface AlphaToken {
  raw: string
  strong: boolean
  isVersion: boolean
  weight: number
}

function extractAlphaTokens(s: string): AlphaToken[] {
  const seen = new Set<string>()
  const out: AlphaToken[] = []
  const pushToken = (tok: AlphaToken) => {
    if (seen.has(tok.raw)) return
    seen.add(tok.raw)
    out.push(tok)
  }
  const matches = String(s ?? '').match(ALPHA_NUM_RE) ?? []
  for (const m of matches) {
    const raw = m.toLowerCase()
    const isVersion = VERSION_RE.test(raw)
    const isCompositeNum = !isVersion && COMPOSITE_NUM_RE.test(raw)
    const isLongAlpha = /^[a-z]{4,}$/.test(raw) || /^[a-z]{3,}\d+$/.test(raw) || /^[a-z]{2}\d{3,}$/.test(raw)
    const isShortAlpha = !isLongAlpha && /^[a-z]+(?:\d+)?$/.test(raw) && raw.length >= 2
    const isLongNum = /^\d{3,}$/.test(raw)
    const strong = isVersion || isLongAlpha || isLongNum
    const weight = isVersion
      ? 7.5
      : (isLongAlpha || isLongNum)
        ? 6.5
        : isShortAlpha
          ? 2.4
          : isCompositeNum
            ? 2.5
            : 1.2
    pushToken({ raw, strong, isVersion, weight })

    // 複合數字（如 188/195）同時拆出 ≥2 位的各段以便比對；版本號（7.0.0）不拆，日期（12/25、2026-12-25）的段不當強證據
    if (isCompositeNum) {
      const isDate = DATE_NUM_RE.test(raw)
      for (const seg of raw.split(/[/-]/)) {
        if (seg.length < 2) continue
        const segStrong = !isDate && /^\d{3,}$/.test(seg)
        pushToken({ raw: seg, strong: segStrong, isVersion: false, weight: segStrong ? 6.5 : 1.2 })
      }
    }
  }
  return out
}

function extractCjkChars(s: string): string[] {
  return String(s ?? '').match(CJK_RE) ?? []
}

function extractContentChars(s: string): string[] {
  return extractCjkChars(s).filter((ch) => !STOP_WORDS.has(ch))
}

function extractBigrams(chars: readonly string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (let i = 0; i < chars.length - 1; i++) {
    const bg = chars[i]! + chars[i + 1]!
    if (!seen.has(bg)) {
      seen.add(bg)
      out.push(bg)
    }
  }
  return out
}

/** 最長共同子序列長度（只針對短句實義漢字，複雜度 O(m*n) 極小） */
function lcsLength(a: readonly string[], b: readonly string[]): number {
  const m = a.length
  const n = b.length
  if (m === 0 || n === 0) return 0
  let prev = new Array<number>(n + 1).fill(0)
  let curr = new Array<number>(n + 1).fill(0)
  for (let i = 1; i <= m; i++) {
    const ai = a[i - 1]
    for (let j = 1; j <= n; j++) {
      curr[j] = ai === b[j - 1] ? prev[j - 1]! + 1 : Math.max(prev[j]!, curr[j - 1]!)
    }
    const tmp = prev
    prev = curr
    curr = tmp
  }
  return prev[n]!
}

interface PhraseFeatures {
  alphaTokens: AlphaToken[]
  versionTokens: AlphaToken[]
  strongAlphas: AlphaToken[]
  allCjk: string[]
  contentChars: string[]
  uniqueContentChars: string[]
  bigrams: string[]
}

function buildPhraseFeatures(phrase: string): PhraseFeatures {
  const alphaTokens = extractAlphaTokens(phrase)
  const versionTokens = alphaTokens.filter((t) => t.isVersion)
  const strongAlphas = alphaTokens.filter((t) => t.strong)
  const allCjk = extractCjkChars(phrase)
  const contentChars = extractContentChars(phrase)
  const uniqueContentChars = [...new Set(contentChars)]
  const bigrams = extractBigrams(allCjk)
  return { alphaTokens, versionTokens, strongAlphas, allCjk, contentChars, uniqueContentChars, bigrams }
}

interface CorpusDf {
  totalDocs: number
  alphaDf: Map<string, number>
  charDf: Map<string, number>
  bigramDf: Map<string, number>
}

function buildCorpusDf(stops: readonly SeaPeriodStop[]): CorpusDf {
  const alphaDf = new Map<string, number>()
  const charDf = new Map<string, number>()
  const bigramDf = new Map<string, number>()
  for (const stop of stops) {
    const combined = `${stop.title ?? ''} ${(stop.say ?? []).join(' ')}`
    const alphas = new Set(extractAlphaTokens(combined).map((t) => t.raw))
    const chars = new Set(extractContentChars(combined))
    const bgs = new Set(extractBigrams(extractCjkChars(combined)))
    for (const t of alphas) alphaDf.set(t, (alphaDf.get(t) ?? 0) + 1)
    for (const c of chars) charDf.set(c, (charDf.get(c) ?? 0) + 1)
    for (const b of bgs) bigramDf.set(b, (bigramDf.get(b) ?? 0) + 1)
  }
  return { totalDocs: Math.max(1, stops.length), alphaDf, charDf, bigramDf }
}

function idfOf(dfMap: Map<string, number>, key: string, totalDocs: number): number {
  const df = dfMap.get(key) ?? 0
  return Math.log((totalDocs + 1) / (df + 0.5)) + 0.5
}

/** 計算短語對單一候選文字的匹配分數（0 表示不合格） */
function scoreCandidateText(pf: PhraseFeatures, candidateText: string, corpus: CorpusDf): number {
  const candAlphas = new Set(extractAlphaTokens(candidateText).map((t) => t.raw))
  const candAllCjk = extractCjkChars(candidateText)
  const candContentChars = extractContentChars(candidateText)
  const candContentSet = new Set(candContentChars)
  const candBigrams = new Set(extractBigrams(candAllCjk))

  let alphaTotal = 0
  let alphaHit = 0
  let versionHit = false
  let strongAlphaTotal = 0
  let strongAlphaHitCount = 0

  for (const tok of pf.alphaTokens) {
    const df = corpus.alphaDf.get(tok.raw) ?? 0
    const isUbiquitous = !tok.isVersion && df >= 3 && (df / corpus.totalDocs) >= 0.35
    const effectiveStrong = tok.strong && !isUbiquitous
    if (effectiveStrong) strongAlphaTotal++
    const baseW = isUbiquitous ? Math.min(tok.weight, 2.0) : tok.weight
    const w = baseW * idfOf(corpus.alphaDf, tok.raw, corpus.totalDocs)
    alphaTotal += w
    if (candAlphas.has(tok.raw)) {
      alphaHit += w
      if (tok.isVersion) versionHit = true
      if (effectiveStrong) strongAlphaHitCount++
    }
  }

  let charTotal = 0
  let charHit = 0
  let charHitCount = 0
  for (const ch of pf.uniqueContentChars) {
    const w = idfOf(corpus.charDf, ch, corpus.totalDocs)
    charTotal += w
    if (candContentSet.has(ch)) {
      charHit += w
      charHitCount++
    }
  }

  let bigramTotal = 0
  let bigramHit = 0
  let bigramHitCount = 0
  for (const bg of pf.bigrams) {
    const w = idfOf(corpus.bigramDf, bg, corpus.totalDocs) * 1.4
    bigramTotal += w
    if (candBigrams.has(bg)) {
      bigramHit += w
      bigramHitCount++
    }
  }

  const totalW = alphaTotal + charTotal + bigramTotal
  if (totalW <= 0) return 0

  const charRecall = pf.uniqueContentChars.length > 0 ? charHitCount / pf.uniqueContentChars.length : 0
  const lcs = pf.contentChars.length > 0 ? lcsLength(pf.contentChars, candContentChars) / pf.contentChars.length : 0

  // 最小證據門檻：沒有強英數／版本號命中時，不可靠單字巧合假裝對到
  if (!versionHit && strongAlphaHitCount === 0) {
    const minChars = pf.uniqueContentChars.length >= 2 ? 2 : 1
    if (charHitCount < minChars) return 0
    if (bigramHitCount === 0 && charRecall < 0.45 && lcs < 0.45) return 0
  }

  let score = (alphaHit + charHit + bigramHit) / totalW + lcs * 0.18

  // 版本號或高特異英數詞在單日內高度唯一，就算其他字濃縮改寫也能穩穩命中
  if (versionHit) {
    score = Math.max(score + 0.25, 0.58)
  } else if (strongAlphaHitCount > 0) {
    score += 0.14
  }

  // 短語帶有版本號但候選沒有任何版本號命中 → 強力降權避免誤配（即使其他詞命中也不應張冠李戴）
  if (pf.versionTokens.length > 0 && !versionHit) {
    score *= 0.35
  } else if (strongAlphaTotal > 0 && strongAlphaHitCount === 0) {
    // 短語帶有強英數詞（如專有長詞、三位以上數字），但候選完全沒出現任何一個 → 大幅降權避免誤配
    score *= 0.45
  }

  return score
}

const MATCH_THRESHOLD = 0.34
const STRUCTURED_MATCH_THRESHOLD = 0.42

/**
 * 將「今天」海面短句對應到當天日報的某一站與具體句子。
 * - 若有 explicitStopId 且在 stops 中存在，優先使用明確對應。
 * - 否則以通用文字比對找最相關的站與句子；結構化站（非「讀原文」）與原文站同等級時優先選結構化站。
 * - 比對不到時誠實回傳 matched: false、stopIndex: 0（停在當天總覽），絕不硬編或假裝對到。
 */
export function matchTodayPhraseToStops(
  phrase: string,
  stops: readonly SeaPeriodStop[] | null | undefined,
  explicitStopId?: string | null,
): TodayPhraseMatch {
  const cleanPhrase = String(phrase ?? '').trim()
  const list = Array.isArray(stops) ? stops : []
  if (!cleanPhrase || list.length === 0) {
    return { matched: false, reason: 'none', stopIndex: 0, stopId: null, sayIndex: -1, matchedSentence: null, multiItem: false, score: 0 }
  }

  const pf = buildPhraseFeatures(cleanPhrase)
  const corpus = buildCorpusDf(list)

  const pickBestUnitInStop = (stop: SeaPeriodStop): { sayIndex: number; matchedSentence: string | null; unitScore: number; multiItem: boolean } => {
    const units = extractStopUnits(stop)
    const multiItem = units.length > 1
    if (units.length === 0) {
      const titleScore = scoreCandidateText(pf, stop.title ?? '', corpus)
      return { sayIndex: -1, matchedSentence: null, unitScore: titleScore, multiItem: false }
    }
    if (!multiItem) {
      // 單件事站點：標題與內文講同一件事，合併評分（例如 trade-0 標題有專有名詞、內文有引文）
      const combined = `${stop.title ?? ''} ${units[0]!.text}`
      const sc = Math.max(
        scoreCandidateText(pf, units[0]!.text, corpus),
        scoreCandidateText(pf, combined, corpus),
      )
      return { sayIndex: units[0]!.sayIndex, matchedSentence: units[0]!.text, unitScore: sc, multiItem: false }
    }
    // 多件事站點：逐句評分，絕不跨句東拼西湊
    let bestScore = 0
    let bestUnit: StopSentenceUnit | null = null
    for (const u of units) {
      const sc = scoreCandidateText(pf, u.text, corpus)
      if (sc > bestScore) {
        bestScore = sc
        bestUnit = u
      }
    }
    // 只有當站標題不是泛稱（例如「靈光一閃」「當日總結」）且標題本身就能獨立加分時才參考標題
    const titleScore = scoreCandidateText(pf, stop.title ?? '', corpus)
    if (titleScore > bestScore && !bestUnit) {
      return { sayIndex: -1, matchedSentence: null, unitScore: titleScore, multiItem: true }
    }
    return {
      sayIndex: bestUnit ? bestUnit.sayIndex : -1,
      matchedSentence: bestUnit ? bestUnit.text : null,
      unitScore: bestScore,
      multiItem: true,
    }
  }

  // 1. 明確對應優先
  const expId = String(explicitStopId ?? '').trim().toLowerCase()
  if (expId) {
    const byId = list.findIndex((s) => String(s.id ?? '').toLowerCase() === expId)
    const idx = byId >= 0 ? byId : list.findIndex((s) => s.aliases?.includes(expId))
    if (idx >= 0) {
      const stop = list[idx]!
      const best = pickBestUnitInStop(stop)
      return {
        matched: true,
        reason: 'explicit',
        stopIndex: idx,
        stopId: stop.id,
        sayIndex: best.unitScore >= MATCH_THRESHOLD * 0.6 ? best.sayIndex : -1,
        matchedSentence: best.unitScore >= MATCH_THRESHOLD * 0.6 ? best.matchedSentence : null,
        multiItem: best.multiItem,
        score: Math.max(1, best.unitScore),
      }
    }
  }

  // 2. 通用文字比對：結構化站點（非「讀原文」）本身已明確命中時優先，否則才落到「讀原文」段落
  type Candidate = {
    idx: number
    score: number
    sayIndex: number
    matchedSentence: string | null
    multiItem: boolean
  }
  let bestStructured: Candidate | null = null
  let bestAny: Candidate | null = null

  for (let i = 0; i < list.length; i++) {
    const stop = list[i]!
    const res = pickBestUnitInStop(stop)
    if (res.unitScore < MATCH_THRESHOLD) continue
    const cand: Candidate = {
      idx: i,
      score: res.unitScore,
      sayIndex: res.sayIndex,
      matchedSentence: res.matchedSentence,
      multiItem: res.multiItem,
    }
    if (!bestAny || cand.score > bestAny.score) {
      bestAny = cand
    }
    const isRaw = stop.chapter === '讀原文'
    if (!isRaw && cand.score >= STRUCTURED_MATCH_THRESHOLD) {
      if (!bestStructured || cand.score > bestStructured.score) {
        bestStructured = cand
      }
    }
  }

  const chosen = (bestStructured && bestAny && bestStructured.score >= bestAny.score * 0.52)
    ? bestStructured
    : bestAny
  if (!chosen) {
    return { matched: false, reason: 'none', stopIndex: 0, stopId: null, sayIndex: -1, matchedSentence: null, multiItem: false, score: 0 }
  }

  return {
    matched: true,
    reason: 'text',
    stopIndex: chosen.idx,
    stopId: list[chosen.idx]!.id,
    sayIndex: chosen.sayIndex,
    matchedSentence: chosen.matchedSentence,
    multiItem: chosen.multiItem,
    score: chosen.score,
  }
}
