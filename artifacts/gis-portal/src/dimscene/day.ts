// 日報場景：一天就是一趟從天亮到天黑的海。純函式（不碰網路、不碰 DOM），沿用 reportSections.ts 與 diaryDigest.ts 的解析。
// 每件事都是自己的 3D 立體形體（無圖示木桶／貼紙瓶柱）：車、三腳架測量儀、會議桌與人影、書桌燈與螢幕、立著的鷹架、房子、碗、書、樹、醫療匣、手把、帆船與通用稜面浮標；
// 拉扯＝偏向一端的船＋兩岸＋繩；懸浮＝半沉浮木；行動＝航標燈；評分五項＝風帆、霧、光環、水流、水的清澈度；倒影＝水線上下相對的雙形體＋十二週斷口錨鏈。
import { digestDiary } from '../diaryDigest'
import { agoLabel, DAY_SLOTS, parseEcho, parseReportSections, parseScoreSection, parseViz, type ScorePart } from '../reportSections'
import { sortDayItems } from '../ReportViz'
import type { TimelineDetail, TimelineEventChip } from '../timelineApi'
import { thingHash } from '../timeRulerModel'
import { buildBriefCard, isPlaceholderOrNote, pickOneSentence, splitAsk, shortTitle, splitStepSentences, stepSatelliteOffsets, stripParens } from './brief'
import { iconFor, type IconKey } from './icons'
import { DAY_FORM, matchAllSceneHints, matchSceneHint, parseSceneHints, stripSceneComments, type DayFormKey, type SceneHint } from './sceneHints'
import { chaptersOf, clamp, md, mix, room, sayMd, seaX, spread, type CardLink, type Ctx, type Put, type Say, type Star, type Story, type Thing } from './types'

export { DAY_FORM, type DayFormKey } from './sceneHints'

export const TIME_SLOTS = ['清晨', '早上', '上午', '中午', '下午', '傍晚', '晚上', '深夜'] as const
export type TimeSlot = (typeof TIME_SLOTS)[number]
export const DEEP_NIGHT = TIME_SLOTS.length - 1
/** 打開某一天時預設停在晚上（白天的事都浮出來了，往右一步到深夜看最後那一句） */
const DEFAULT_STOP = DEEP_NIGHT
/** 整片海看過去時的天光 */
const EVENING = 6

export interface DayPhoto { url: string; caption?: string | null }
export interface DayInput {
  date: string
  today: string
  detail: TimelineDetail | null
  diaryBody: string | null
  photos?: readonly DayPhoto[]
  loadError?: boolean
}

export interface DaySlotItem {
  slot: string
  slotIx: number
  fullDay: boolean
  tag: string
  text: string
  matchedSummary: string | null
  icon: IconKey | null
  form: DayFormKey
  formId: number
  short: string
  hintLine?: string | null
  hintLink?: string | null
}
export interface DaySpectrumItem { left: string; right: string; values: number[]; text: string; hintTitle?: string | null; hintLine?: string | null }
export interface DayStuckItem { days: number | null; text: string; hintTitle?: string | null; hintLine?: string | null }
export interface DayActionItem { date: string | null; text: string; hintTitle?: string | null; hintLine?: string | null }
export interface DayEchoItem { date: string; thenText: string; todayText: string; rawText: string; ago: string; hintTitle?: string | null; hintLine?: string | null }
export interface DayThreadItem { name: string; cells: boolean[]; text: string; hintTitle?: string | null; hintLine?: string | null }
export interface ParsedDay {
  date: string
  title: string
  summaryLead: string
  slots: DaySlotItem[]
  spectrums: DaySpectrumItem[]
  decisionLead: string
  stucks: DayStuckItem[]
  blindLead: string
  actions: DayActionItem[]
  actionLead: string
  echoDays: DayEchoItem[]
  echoThreads: DayThreadItem[]
  echoLead: string
  question: string | null
  /** ✨ 靈光一閃（2026-12-25 起取代靈魂一問）：只取點子那句，「第一步」留在原文 */
  spark: string | null
  /** 💬 留下的一句：他當天的原話 */
  kept: string | null
  joke: string | null
  score: { total: number | null; parts: ScorePart[] }
  events: TimelineEventChip[]
  extraSections: Array<{ title: string; body: string }>
  hints: SceneHint[]
  fromDiaryOnly: boolean
  hasContent: boolean
}

/** 12 種具體立體形體規則（前面優先），認不出就用通用稜面浮標 buoy，絕不誤導 */
const FORM_RULES: ReadonlyArray<[RegExp, DayFormKey, IconKey | null, string]> = [
  [/保修|定保|保養|修車|汽車|開車|派車|煞車|輪胎|機油|車位|載老婆|載爸爸|載媽媽|代載|接送/, 'car', 'car', '車'],
  [/圖根|外業|測量|埋樁|選點|觀測|超限|導線|點位|標桿|儀器|校正|RTK|GNSS|坐標|座標|附合/i, 'survey', 'survey', '測量儀'],
  [/會議|開會|定版|會勘|協調|訪談|來訪|同場|討論|確認.*欄位|定\s*\d+/, 'meeting', 'desk', '會議'],
  [/改版|上線|部署|重做|重構|合併|留檔自動|自動留檔|施工|發布|發佈|架設|建置|PR#|hook/i, 'scaffold', 'code', '施工改版'],
  [/遊戲|Steam|立繪|玩法|Switch|PS5|手遊|電玩|戰場/i, 'gamepad', 'pad', '遊戲'],
  [/聚餐|石鍋|火鍋|牛排|餐廳|晚餐|午餐|早餐|吃飯|拉麵|牛肉麵|咖啡|吃[^驚力虧藥苦]/, 'bowl', 'meal', '吃飯'],
  [/旅行|旅遊|出差|訂房|機票|高鐵|打包|行李|住宿|旅程|退房/, 'luggage', 'wave', '行李出門'],
  [/散步|公園|森林|出遊|逛|市集|步道|爬山|陽台|澆花|羅勒|種下|盆栽/, 'tree', 'tree', '散步出遊'],
  [/牙醫|洗牙|醫療|病假|回診|看診|醫院|抽血|按摩|師傅|睡過頭|休息|復健/, 'care', 'care', '休養醫療'],
  [/洗廁所|家事|打掃|回家|老家|家裡|屋內|住家/, 'house', 'home', '家事'],
  [/寄信|來信|回信|信件|郵件|函文|通知函|發函|附件|Email|LINE|傳訊/i, 'letter', 'msg', '信函'],
  [/資產|投資|轉帳|請款|匯款|預算|報酬|股票|ETF|BTC|VWCE|保費|保險|費用|報帳|退費|帳面|財務|理財|工錢|含料/i, 'coin', 'coin', '財務'],
  [/抄經|公文|報告|值勤表|班表|差勤|報差|手簿|卷宗|草稿|簡報|清單|讀書|念書|圖資/, 'book', 'doc', '卷冊公文'],
  [/視窗|大螢幕|螢幕|同步|NAS|雲端|筆電|查詢頁|批次|分批|內業|檢討|模型|記憶|額度|誤報|熱點|腳本|系統|代理|3D/i, 'desk', 'code', '書桌系統'],
  [/航行|搭船|出海|遠行|渡輪|小船/, 'sail', 'wave', '航行'],
  [/爸媽|爸爸|媽媽|老婆|女兒|同事|廠商|承辦|師傅|朋友|夥伴|同窗|同學/, 'person', 'meet', '人'],
]

export function dayFormFor(text: string, tag = ''): { form: DayFormKey; formId: number; icon: IconKey | null; short: string } {
  const clean = stripNoise(text)
  for (const [re, form, icon, fallback] of FORM_RULES) {
    if (re.test(clean)) return { form, formId: DAY_FORM[form], icon, short: shortenPhrase(clean || fallback, 8) }
  }
  if (tag) {
    for (const [re, form, icon, fallback] of FORM_RULES) {
      if (re.test(tag)) return { form, formId: DAY_FORM[form], icon, short: shortenPhrase(clean || fallback, 8) }
    }
    if (/家庭/.test(tag)) return { form: 'house', formId: DAY_FORM.house, icon: 'home', short: shortenPhrase(clean || '家裡', 8) }
    if (/內業|行政|公務|交辦/.test(tag)) return { form: 'book', formId: DAY_FORM.book, icon: 'doc', short: shortenPhrase(clean || '公務', 8) }
  }
  const got = iconFor(clean, true)
  if (got.icon === 'car') return { form: 'car', formId: DAY_FORM.car, icon: 'car', short: shortenPhrase(clean, 8) }
  if (got.icon === 'meal' || got.icon === 'pot' || got.icon === 'coffee') return { form: 'bowl', formId: DAY_FORM.bowl, icon: got.icon, short: shortenPhrase(clean, 8) }
  if (got.icon === 'home') return { form: 'house', formId: DAY_FORM.house, icon: 'home', short: shortenPhrase(clean, 8) }
  if (got.icon === 'book' || got.icon === 'doc') return { form: 'book', formId: DAY_FORM.book, icon: got.icon, short: shortenPhrase(clean, 8) }
  if (got.icon === 'tree' || got.icon === 'hill') return { form: 'tree', formId: DAY_FORM.tree, icon: got.icon, short: shortenPhrase(clean, 8) }
  if (got.icon === 'care') return { form: 'care', formId: DAY_FORM.care, icon: 'care', short: shortenPhrase(clean, 8) }
  if (got.icon === 'pad') return { form: 'gamepad', formId: DAY_FORM.gamepad, icon: 'pad', short: shortenPhrase(clean, 8) }
  if (got.icon === 'coin') return { form: 'coin', formId: DAY_FORM.coin, icon: 'coin', short: shortenPhrase(clean, 8) }
  if (got.icon === 'msg') return { form: 'letter', formId: DAY_FORM.letter, icon: 'msg', short: shortenPhrase(clean, 8) }
  if (got.icon === 'meet') return { form: 'person', formId: DAY_FORM.person, icon: 'meet', short: shortenPhrase(clean, 8) }
  return { form: 'buoy', formId: DAY_FORM.buoy, icon: null, short: shortenPhrase(clean, 8) }
}

/** 保留相容介面：回傳對應圖示與短標題（場景本身全部用 3D 立體形體，不畫桶子圖示） */
export function dayIconFor(text: string, tag = ''): { icon: IconKey | null; short: string } {
  const f = dayFormFor(text, tag)
  return { icon: f.icon, short: f.short }
}

function stripNoise(s: string): string {
  return s.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()
}

// ── 依詞語平衡斷行：絕不在詞中間（「欄位不／一致」「保修／場」）或英數符號中間切開 ──
const NO_SPLIT_PAIRS = new Set([
  '一致', '欄位', '圖資', '圖層', '協調', '會議', '保修', '修場', '定保', '圖根', '外業', '內業', '系統', '改版', '上線',
  '自動', '留檔', '專案', '交付', '重做', '漏洞', '補測', '超限', '分級', '導線', '三條', '簡報', '立繪', '玩法', '收尾',
  '散步', '運動', '公園', '聚餐', '請款', '公文', '報差', '派車', '儀器', '校正', '批次', '分批', '腳本', '重構', '部署',
  '合併', '落差', '按摩', '出遊', '餐廳', '晚餐', '午餐', '早餐', '轉帳', '提醒', '班表', '值勤', '草稿', '附合', '問題',
  '清單', '資料', '確認', '檢討', '驗收', '完成', '成果', '通知', '功能', '目標', '同步', '雲端', '家庭', '生活', '公務',
  '醫療', '行政', '水庫', '代理', '入口', '幸福', '指數', '森林', '客家', '牙醫', '洗牙', '廁所', '視窗', '螢幕', '規劃',
  '誤報', '查修', '排程', '規則', '埋樁', '選點', '測量', '觀測', '案件', '卷宗', '地號', '熱點', '斷線', '手機', '筆電',
  '結論', '照片', '日曆', '病假', '時間', '自主', '進取', '減法', '倒影', '共鳴', '安靜', '爸媽', '老婆', '老媽', '媽媽',
  '爸爸', '陽台', '澆花', '羅勒', '點位', '備份', '還原', '演練', '範圍', '主線', '救火', '定案', '送件', '縣府', '關帳',
  '全站', '刻進', '勾完', '未測', '待補', '小時', '師傅', '管家', '連環', '回報', '預約', '過頭',
  '囑託', '抄經', '經本', '落地', '直掛', '額度', '分工', '檢核', '南郊', '煞車', '車皮', '對調', '輪胎',
  '一個', '個月', '全案', '兩條', '對外', '硬線', '減法', '讓渡', '建造', '運轉', '判斷', '斷權', '大規模', '收束',
  '分工', '制度', '穩健', '成長', '報酬', '達成', '同步', '走高', '三線', '齊揚', '證明', '自己', '還在', '工程',
  '更大', '數據', '否定', '位子', '回來', '出去', '徹底', '乾淨', '知識', '方法', '心得', '蛻變', '換檔', '加法',
  '散落', '定調', '一次', '第一', '自己', '身上', '里程', '步數', '體重', '日誌', '更大', '工程',
])
const STICK_TO_NEXT = new Set(['不', '未', '沒', '無', '已', '再', '最', '每', '第', '小', '大', '老', '新', '舊', '非', '全', '雙', '單', '半', '多', '少', '可', '待', '已', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'])
const STICK_TO_PREV = new Set(['的', '了', '著', '過', '中', '後', '前', '時', '日', '天', '點', '次', '元', '分', '頁', '版', '場', '表', '圖', '單', '件', '案', '線', '化', '致', '成', '完', '區', '所', '局', '室', '館', '店', '路', '段', '號', '筆', '條', '批', '組', '款', '項', '檔', '網', '站', '本'])
const GOOD_BREAK_BEFORE = new Set(['與', '跟', '並', '及', '把', '去', '到', '改', '補', '重', '換', '做', '建', '定', '開', '勾', '發', '收', '查', '送', '陪', '載', '看', '吃', '逛', '辦', '讓', '在', '為', '協', '整', '核', '清'])
const AFTER_PUNCT = new Set(['、', '，', '；', '：', '／', '—', '–', '＋', ' ', '）', '」', '』'])
const ASCII_TOK = /[A-Za-z0-9#._-]/

export function visualWidth(s: string): number {
  let w = 0
  for (const ch of s) w += /[\x00-\x7f]/.test(ch) ? 0.56 : 1
  return w
}

/** 依詞語與子句收尾縮短文字，絕不使用「…」截斷，也不斷在詞、時間或引號中間 */
const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh-Hant', { granularity: 'word' }) : null
/** 不超過 at 的最後一個詞邊界（以字計）；瀏覽器沒有斷詞就照原位置 */
function wordEdge(s: string, at: number): number {
  if (!segmenter) return at
  let n = 0
  for (const x of segmenter.segment(s)) { const k = n + [...x.segment].length; if (k > at) return n; n = k }
  return n
}

export function shortenPhrase(raw: string, maxW: number): string {
  const s = stripNoise(raw).replace(/[（(][^）)]*[）)]/g, (m) => (m.length > 8 ? '' : m)).replace(/\s+/g, ' ').trim()
  if (!s) return ''
  const cleanTail = (t: string) => t.replace(/[，、；：—–＋+/\s]+$/, '').replace(/(?:」|』)的$/, (m) => m[0]!).trim()
  const fixUnclosedQuote = (t: string, full: string): string => {
    for (const [open, close] of [['「', '」'], ['『', '』'], ['（', '）']] as const) {
      const oi = t.lastIndexOf(open)
      if (oi >= 0 && t.indexOf(close, oi) < 0) {
        // 如果原句緊接著不遠處就有收引號，就多留幾個字收完引號；否則收在開引號之前
        const ci = full.indexOf(close, oi)
        if (ci > oi && visualWidth(full.slice(0, ci + 1)) <= maxW + 4.5) return full.slice(0, ci + 1)
        const before = cleanTail(t.slice(0, oi))
        if (visualWidth(before) >= 3) return before
        return t.slice(0, oi) + t.slice(oi + 1)
      }
    }
    return t
  }

  if (visualWidth(s) <= maxW) return cleanTail(s)

  // 1. 先試著收在完整句標點前
  const clauses = s.split(/[。！？!?\n；;]+/).map((x) => x.trim()).filter(Boolean)
  const firstClause = clauses[0] ?? s
  if (visualWidth(firstClause) <= maxW) return cleanTail(firstClause)

  // 只在中文標點或「—」切分，絕不切在「17:10」這種半形冒號時間中間
  const subParts = firstClause.split(/(?:[，,、：—–]+|:\s+)/).map((x) => x.trim()).filter(Boolean)
  let acc = ''
  for (const part of subParts) {
    const next = acc ? `${acc}，${part}` : part
    if (visualWidth(next) <= maxW) acc = next
    else break
  }
  if (acc && visualWidth(acc) >= Math.min(4.2, maxW * 0.45)) {
    // 避開「兩個觀察點」這種冒號前導短頭
    if (!/^(?:兩個|兩點|三個|三點|一句|本週|本月|本季|今年).{0,4}$/.test(acc)) {
      return fixUnclosedQuote(cleanTail(acc), firstClause)
    }
  }

  // 2. 子句本身仍偏長：找不破詞、不破時間與英數 token 的最佳收尾點（絕不加「…」）
  const chars = [...firstClause]
  let limit = chars.length
  let w = 0
  for (let i = 0; i < chars.length; i++) {
    const cw = /[\x00-\x7f]/.test(chars[i]!) ? 0.56 : 1
    if (w + cw > maxW) { limit = i; break }
    w += cw
  }
  let best = limit
  for (let i = limit; i >= Math.max(2, limit - 5); i--) {
    const prev = chars[i - 1] ?? ''
    const next = chars[i] ?? ''
    if (ASCII_TOK.test(prev) && ASCII_TOK.test(next)) continue
    if (prev === ':' || next === ':') continue
    if (NO_SPLIT_PAIRS.has(prev + next)) continue
    if (STICK_TO_NEXT.has(prev)) continue
    if (STICK_TO_PREV.has(next)) continue
    if (next === ' ' || AFTER_PUNCT.has(prev) || GOOD_BREAK_BEFORE.has(next)) { best = i; break }
    best = i
    break
  }
  // 不切在詞中間（進度表、排程）：退到上一個詞的邊界
  const edge = wordEdge(firstClause, best)
  if (edge >= 3) best = edge
  while (best > 3 && NO_SPLIT_PAIRS.has((chars[best - 1] ?? '') + (chars[best] ?? ''))) best--
  while (best > 2 && (STICK_TO_NEXT.has(chars[best - 1]!) || /[，、；：:—–＋+/\s]/.test(chars[best - 1]!))) best--
  return fixUnclosedQuote(cleanTail(chars.slice(0, best).join('').replace(/(?:(?:單一|一個)|(?<![完形變做達構組促養現集合生])成(?:單一|一個)?)$/, (m, ix: number) => (ix >= 3 ? '' : m))), firstClause)
}

/** 副標完整句：只取第一兩句或自然子句，略過「兩個焦點：」這種空泛前綴，絕不加「…」 */
export function completeSentence(raw: string, maxW = 42): string {
  const s = stripNoise(raw).replace(/^(?:兩個觀察點|兩個焦點|兩個方向|兩個重點|兩個|兩點|三個方向|三大方向)[：:]\s*(?:一是|首先是)?/, '').trim()
  if (!s) return ''
  const sents = s.split(/[。！？!?\n]+/).map((x) => x.trim()).filter(Boolean)
  if (sents.length === 0) return ''
  let out = sents[0]!
  if (visualWidth(out) <= maxW) {
    if (sents[1] && visualWidth(`${out}。${sents[1]}`) <= maxW) out = `${out}。${sents[1]}`
    return `${out.replace(/[。！？!?]+$/, '')}。`
  }
  const short = shortenPhrase(out, maxW)
  return short ? `${short.replace(/[。！？!?]+$/, '')}。` : ''
}

/** 將主標題依詞語平衡切成最多兩行，不切詞、不切英數編號 */
export function balanceTitle(raw: string, maxOneLine = 9.5): string {
  const text = raw.replace(/\s+/g, ' ').trim()
  const chars = [...text]
  const totalW = visualWidth(text)
  if (totalW <= maxOneLine || chars.length <= 6) return text

  let bestIdx = -1
  let bestScore = -1e9
  const half = totalW / 2

  for (let i = 2; i <= chars.length - 2; i++) {
    const prev = chars[i - 1]!
    const next = chars[i]!
    // 絕不切在英數 token 中間，也不切在「V #123」編號中間
    if (ASCII_TOK.test(prev) && ASCII_TOK.test(next)) continue
    if ((prev === 'V' || prev === 'v') && next === ' ' && chars[i + 1] === '#') continue
    if (next === ' ' && chars[i + 1] === '#') continue
    if (AFTER_PUNCT.has(next) && next !== ' ') continue // 標點留在行尾，不落到第二行頭

    const left = chars.slice(0, i).join('').trim()
    const right = chars.slice(i).join('').trim()
    if (!left || !right) continue
    const lw = visualWidth(left), rw = visualWidth(right)
    if (lw < 2.2 || rw < 2.2) continue

    // 平衡分數（越接近一半越好；略偏好上行 >= 下行或接近對等）
    let score = -Math.abs(lw - half) * 4.2 - Math.abs(lw - rw) * 1.4
    if (lw > maxOneLine + 2.5 || rw > maxOneLine + 2.5) score -= 18

    // 標點與空格後切：最佳斷點
    if (AFTER_PUNCT.has(prev)) score += 26
    else if (GOOD_BREAK_BEFORE.has(next)) score += 9

    // 詞語保護：不拆雙字詞、不拆否定/前綴字、不留單字後綴在行首
    const pair = prev + next
    if (NO_SPLIT_PAIRS.has(pair)) score -= 42
    if (STICK_TO_NEXT.has(prev)) score -= 34
    if (STICK_TO_PREV.has(next)) score -= 28
    // 檢查 3 字詞如「不一致」「自動化」「保修場」：prev2+prev+next
    const triPrev = i >= 2 ? chars[i - 2]! + prev + next : ''
    const triNext = i + 1 < chars.length ? prev + next + chars[i + 1]! : ''
    if (/^(?:不一致|自動化|保修場|協調會|運動公|圖根外|非都二|高槓桿|歷史共|靈魂一|當日段|判斷權)$/.test(triPrev) || /^(?:不一致|自動化|保修場|協調會|判斷權)$/.test(triNext)) score -= 50

    if (score > bestScore) { bestScore = score; bestIdx = i }
  }

  if (bestIdx <= 0) return text
  const left = chars.slice(0, bestIdx).join('').trim()
  const right = chars.slice(bestIdx).join('').trim()
  return `${left}\n${right}`
}

/** 將較長完整標題依詞語平衡切成最多三行，不切詞、不切英數編號、不截斷語意 */
export function balanceTitle3(raw: string, maxOneLine = 9.8): string {
  const text = raw.replace(/\s+/g, ' ').trim()
  const totalW = visualWidth(text)
  if (totalW <= maxOneLine * 2.02) return balanceTitle(text, maxOneLine)
  // 先切成上段（約 1/3）與餘下（約 2/3），再把餘下切成兩行
  const chars = [...text]
  const target1 = totalW / 3
  let bestIdx = -1
  let bestScore = -1e9
  for (let i = 2; i <= chars.length - 4; i++) {
    const prev = chars[i - 1]!
    const next = chars[i]!
    if (ASCII_TOK.test(prev) && ASCII_TOK.test(next)) continue
    if (AFTER_PUNCT.has(next) && next !== ' ') continue
    const left = chars.slice(0, i).join('').trim()
    const right = chars.slice(i).join('').trim()
    if (!left || !right) continue
    const lw = visualWidth(left), rw = visualWidth(right)
    if (lw < 3 || rw < 5) continue
    let score = -Math.abs(lw - target1) * 4.5
    if (lw > maxOneLine + 1.5) score -= 24
    if (AFTER_PUNCT.has(prev)) score += 28
    else if (GOOD_BREAK_BEFORE.has(next)) score += 8
    if (NO_SPLIT_PAIRS.has(prev + next)) score -= 44
    if (STICK_TO_NEXT.has(prev)) score -= 34
    if (STICK_TO_PREV.has(next)) score -= 28
    if (score > bestScore) { bestScore = score; bestIdx = i }
  }
  if (bestIdx <= 0) return balanceTitle(text, maxOneLine)
  const first = chars.slice(0, bestIdx).join('').trim()
  const rest = balanceTitle(chars.slice(bestIdx).join('').trim(), maxOneLine)
  return `${first}\n${rest}`
}

const SLOT_INDEX: Record<string, number> = { 清晨: 0, 早上: 1, 上午: 2, 中午: 3, 下午: 4, 傍晚: 5, 晚上: 6, 深夜: 7, 全天: 1 }
const SLOT_SYNONYMS: Record<string, readonly string[]> = {
  清晨: ['清晨', '天亮', '一早'],
  早上: ['早上', '一早', '早起', '清晨'],
  上午: ['上午', '早上', '白天'],
  中午: ['中午', '午間', '午餐', '午飯', '午休', '午睡'],
  下午: ['下午', '午後', '日間', '白天'],
  傍晚: ['傍晚', '黃昏', '收尾', '下班'],
  晚上: ['晚上', '晚間', '夜晚', '晚餐', '今晚'],
  深夜: ['深夜', '半夜', '睡前', '夜裡'],
  全天: ['全天', '整天', '日間', '白天'],
}
const STOP_BIGRAMS = new Set(['今天', '這天', '一個', '一件', '時候', '一下', '完成', '進行', '處理', '相關', '可以', '因為', '所以', '已經', '繼續', '開始', '部分', '問題', '東西', '事情', '還有', '之後', '之前', '然後', '就是', '沒有', '但是', '不過', '其實', '主要'])

function keywordsOf(text: string): string[] {
  const clean = stripNoise(text)
  const out = new Set<string>()
  for (const m of clean.matchAll(/[A-Za-z0-9#._-]{2,}/g)) out.add(m[0].toLowerCase())
  for (const m of clean.matchAll(/[\u4e00-\u9fff]{2,}/g)) {
    const w = m[0]
    for (let i = 0; i <= w.length - 2; i++) {
      const bi = w.slice(i, i + 2)
      if (!STOP_BIGRAMS.has(bi)) out.add(bi)
    }
  }
  return [...out]
}

/** 從當日總結裡找出講到這個時段項的那一兩句；對不出來就回 null，絕不硬猜 */
export function matchSummarySentences(summaryLead: string, slot: { slot: string; tag: string; text: string }): string | null {
  const cleanLead = stripNoise(summaryLead)
  if (!cleanLead) return null
  const sents = cleanLead.split(/[。！？!?\n；;]+/).map((s) => s.trim()).filter((s) => s.length >= 3)
  if (sents.length === 0) return null
  const kws = keywordsOf(slot.text)
  const tagKw = stripNoise(slot.tag)
  const timeWords = SLOT_SYNONYMS[slot.slot] ?? [slot.slot]
  const scored = sents.map((sent, idx) => {
    const low = sent.toLowerCase()
    const contentHits = kws.filter((k) => low.includes(k)).length
    const tagHit = tagKw.length >= 2 && sent.includes(tagKw)
    const timeHit = timeWords.some((w) => sent.includes(w))
    const ok = contentHits >= 1 || (tagHit && timeHit)
    return { sent, idx, score: ok ? contentHits * 3 + (tagHit ? 2 : 0) + (timeHit ? 1 : 0) : 0 }
  }).filter((x) => x.score > 0)
  if (scored.length === 0) return null
  const picked = scored.sort((a, b) => b.score - a.score || a.idx - b.idx).slice(0, 2).sort((a, b) => a.idx - b.idx)
  return picked.map((x) => x.sent).join('。') + '。'
}

function detectSlotInText(s: string): { slot: string; slotIx: number; fullDay: boolean } {
  for (const name of TIME_SLOTS) {
    if ((SLOT_SYNONYMS[name] ?? [name]).some((w) => s.includes(w))) return { slot: name, slotIx: SLOT_INDEX[name]!, fullDay: false }
  }
  return { slot: '全天', slotIx: 1, fullDay: true }
}

function extractPlainBullets(text: string): { bullets: string[]; prose: string } {
  const bullets: string[] = [], prose: string[] = []
  for (const raw of text.split('\n')) {
    const m = /^\s*[-*•]\s+(.+?)\s*$/.exec(raw)
    if (m) bullets.push(stripNoise(m[1]!))
    else if (raw.trim()) prose.push(raw.trim())
  }
  return { bullets, prose: prose.join('\n').trim() }
}

/** 整行就是報頭：名稱＋日期（可帶星期、括號），後面沒有別的字；「日報 12 月起改成晚上寫」這種是內文 */
const MASTHEAD_RE = /^[^\p{L}\p{N}]*(?:每日精煉洞察|每日洞察|日報)[\s｜|：:·\-—（(]*(?:(?:\d{4}\s*[-/年.]\s*)?\d{1,2}\s*[-/月.]\s*\d{1,2}\s*日?)?[\s｜|·（()）]*(?:(?:星期|週|周)?[一二三四五六日天])?[\s）)。]*$/u

function stripPlaceholderLines(s: string): string {
  return s
    .split('\n')
    .map((line) => stripNoise(line))
    .filter((line) => line && !isPlaceholderOrNote(line))
    .join('\n')
}

function splitEchoPair(raw: string): { thenText: string; todayText: string } {
  const clean = stripNoise(raw)
  const parts = clean.split(/\s*(?:→|->)\s*/)
  if (parts.length >= 2) return { thenText: parts[0]!.trim(), todayText: parts.slice(1).join(' → ').trim() }
  return { thenText: clean, todayText: '' }
}

export function normalizeScoreTotal(total: number | null, parts: readonly ScorePart[]): number | null {
  if (typeof total === 'number' && Number.isFinite(total)) return total <= 20 ? Math.round(total * 5) : Math.round(total)
  if (parts.length >= 3) return Math.round(parts.reduce((s, p) => s + p.value, 0) * 5)
  return null
}

/** 12 週布林陣列 → 12-bit 整數遮罩（供著色器畫出斷口） */
function packWeekMask(cells: readonly boolean[]): number {
  let mask = 0
  const n = Math.min(12, cells.length)
  for (let i = 0; i < n; i++) if (cells[i]) mask |= (1 << i)
  return mask
}

/** 日報 Detail ＋ 日記 fallback → 結構化單日資料（保證不漏任何一段、任何子項，缺什麼就不編什麼） */
/** 結尾那句直接立在水面上：行首的條列、引言記號先拿掉，佔位與註記行一併濾掉 */
const plainLine = (body: string): string => stripNoise(
  body
    .split('\n')
    .map((l) => l.replace(/^\s*(?:(?:>|[-*•・](?=\s)|\d+[.、)](?=\s))\s*)+/, '').trim())
    .filter((l) => l && !isPlaceholderOrNote(l))
    .join('\n'),
)

export function parseDay(input: DayInput): ParsedDay {
  const { date, detail, diaryBody } = input
  const rawBodyMd = detail?.bodyMd?.trim() ?? ''
  const sceneHints: SceneHint[] = rawBodyMd ? parseSceneHints(rawBodyMd) : []
  const bodyMd = rawBodyMd ? stripSceneComments(rawBodyMd) : ''
  const parsed = bodyMd ? parseReportSections(bodyMd) : { title: null, intro: '', sections: [] }
  let summaryLead = ''
  const slots: DaySlotItem[] = []
  const spectrums: DaySpectrumItem[] = []
  let decisionLead = ''
  const stucks: DayStuckItem[] = []
  let blindLead = ''
  const actions: DayActionItem[] = []
  let actionLead = ''
  const echoDays: DayEchoItem[] = []
  const echoThreads: DayThreadItem[] = []
  let echoLead = ''
  let question: string | null = null
  let spark: string | null = null
  let kept: string | null = null
  let joke: string | null = null
  let scoreTotal: number | null = null
  let scoreParts: ScorePart[] = []
  const extraSections: Array<{ title: string; body: string }> = []

  const pushSlot = (slotName: string, tag: string, text: string, fullDay = slotName === '全天') => {
    const clean = stripNoise(text)
    if (!clean || isPlaceholderOrNote(clean)) return
    const slotIx = SLOT_INDEX[slotName] ?? 2
    const fm = dayFormFor(clean, tag)
    const hint = matchSceneHint(sceneHints, clean, `${slotName}｜${tag}｜${clean}`)
    slots.push({
      slot: slotName,
      slotIx,
      fullDay,
      tag: stripNoise(tag),
      text: clean,
      matchedSummary: null,
      icon: fm.icon,
      form: hint ? hint.form : fm.form,
      formId: hint ? hint.formId : fm.formId,
      short: hint ? hint.title : fm.short,
      hintLine: hint?.oneLine ?? null,
      hintLink: hint?.link ?? null,
    })
  }

  for (const s of parsed.sections) {
    if (s.kind === 'hero') {
      const v = parseViz(s.body)
      summaryLead = [summaryLead, stripPlaceholderLines(v.lead)].filter(Boolean).join('\n')
      for (const it of v.items) {
        if (it.kind === 'slot') pushSlot(it.slot, it.tag, it.text)
      }
    } else if (/狀態|決策/.test(s.title)) {
      const v = parseViz(s.body)
      decisionLead = [decisionLead, stripPlaceholderLines(v.lead)].filter(Boolean).join('\n')
      for (const it of v.items) {
        if (it.kind === 'spectrum') {
          const rawClean = stripNoise(it.text)
          const clean = isPlaceholderOrNote(rawClean) ? '' : rawClean
          const h = matchSceneHint(sceneHints, clean, `${it.left}↔${it.right}｜${it.values.join('→')}｜${clean}`)
          spectrums.push({ left: it.left, right: it.right, values: it.values, text: clean, hintTitle: h?.title ?? null, hintLine: h?.oneLine ?? null })
        }
      }
    } else if (s.kind === 'warn') {
      const v = parseViz(s.body)
      for (const it of v.items) {
        if (it.kind === 'stuck') {
          const clean = stripNoise(it.text)
          if (!clean || isPlaceholderOrNote(clean)) continue
          const h = matchSceneHint(sceneHints, clean, `${it.days}天｜${clean}`)
          stucks.push({ days: it.days, text: clean, hintTitle: h?.title ?? null, hintLine: h?.oneLine ?? null })
        }
      }
      const { bullets, prose } = extractPlainBullets(v.lead)
      for (const b of bullets) {
        if (!isPlaceholderOrNote(b)) {
          const h = matchSceneHint(sceneHints, b)
          stucks.push({ days: null, text: b, hintTitle: h?.title ?? null, hintLine: h?.oneLine ?? null })
        }
      }
      const p = stripPlaceholderLines(prose)
      if (p) blindLead = [blindLead, p].filter(Boolean).join('\n')
    } else if (s.kind === 'action') {
      const v = parseViz(s.body)
      for (const it of v.items) {
        if (it.kind === 'day') {
          const clean = stripNoise(it.text)
          if (!clean || isPlaceholderOrNote(clean)) continue
          const h = matchSceneHint(sceneHints, clean, `${it.date}｜${clean}`)
          actions.push({ date: it.date, text: clean, hintTitle: h?.title ?? null, hintLine: h?.oneLine ?? null })
        }
      }
      const { bullets, prose } = extractPlainBullets(v.lead)
      for (const b of bullets) {
        if (!isPlaceholderOrNote(b)) {
          const h = matchSceneHint(sceneHints, b)
          actions.push({ date: null, text: b, hintTitle: h?.title ?? null, hintLine: h?.oneLine ?? null })
        }
      }
      const p = stripPlaceholderLines(prose)
      if (p) actionLead = [actionLead, p].filter(Boolean).join('\n')
    } else if (s.kind === 'echo') {
      const e = parseEcho(s.body)
      for (const it of e.items) {
        if (it.kind === 'day') {
          const rawText = stripNoise(it.text)
          if (!rawText || isPlaceholderOrNote(rawText)) continue
          const pair = splitEchoPair(it.text)
          const h = matchSceneHint(sceneHints, rawText, `${it.date} ${pair.thenText} ${pair.todayText}`)
          echoDays.push({ date: it.date, ...pair, rawText, ago: agoLabel(it.date, date), hintTitle: h?.title ?? null, hintLine: h?.oneLine ?? null })
        } else if (it.kind === 'thread') {
          const rawClean = stripNoise(it.text)
          const clean = isPlaceholderOrNote(rawClean) ? '' : rawClean
          const strip = it.cells.map((c) => (c ? '■' : '□')).join('')
          const h = matchSceneHint(sceneHints, clean, `〔${it.name}〕${strip} ${clean}`)
          echoThreads.push({ name: it.name, cells: it.cells, text: clean, hintTitle: h?.title ?? null, hintLine: h?.oneLine ?? null })
        }
      }
      const leadClean = stripPlaceholderLines(e.lead)
      if (leadClean) {
        echoLead = [echoLead, leadClean].filter(Boolean).join('\n')
        if (echoDays.length === 0) {
          for (const m of e.lead.matchAll(/\[\[(\d{4}-\d{2}-\d{2})\]\]/g)) {
            const d = m[1]!
            if (!echoDays.some((x) => x.date === d)) {
              const pair = splitEchoPair(leadClean)
              const h = matchSceneHint(sceneHints, leadClean, `${d} ${pair.thenText} ${pair.todayText}`)
              echoDays.push({ date: d, ...pair, rawText: leadClean, ago: agoLabel(d, date), hintTitle: h?.title ?? null, hintLine: h?.oneLine ?? null })
            }
          }
        }
      }
    } else if (s.kind === 'question') {
      const q = plainLine(s.body)
      if (q && !isPlaceholderOrNote(q)) question = q
    } else if (/靈光一閃/.test(s.title)) {
      const idea = plainLine(s.body.split('\n').filter((l) => !/^第一步\s*[｜|：:]/.test(l.replace(/\*\*|__/g, '').replace(/^\s*(?:(?:>|[-*•・]|\d+[.、)])\s*)*/, ''))).join('\n'))
      if (idea && !isPlaceholderOrNote(idea)) spark = idea
    } else if (/留下的一句/.test(s.title)) {
      const w = plainLine(s.body)
      if (w && !isPlaceholderOrNote(w)) kept = w
    } else if (s.kind === 'joke') {
      const j = stripPlaceholderLines(s.body)
      if (j && !isPlaceholderOrNote(j)) joke = j
    } else if (s.kind === 'score') {
      const sc = parseScoreSection(s.body)
      if (sc) {
        scoreParts = sc.parts
        scoreTotal = normalizeScoreTotal(sc.total, sc.parts)
      } else {
        const m = /(\d{1,3})/.exec(s.body)
        if (m) scoreTotal = normalizeScoreTotal(Number(m[1]), [])
      }
    } else {
      const clean = stripPlaceholderLines(s.body)
      if (clean) extraSections.push({ title: s.title, body: s.body })
    }
  }

  if (detail?.reportScore) {
    if (scoreParts.length === 0 && detail.reportScore.parts.length > 0) {
      scoreParts = detail.reportScore.parts.map((p) => ({ label: p.label, value: p.value, note: p.note }))
    }
    if (scoreTotal === null) scoreTotal = normalizeScoreTotal(detail.reportScore.total, scoreParts)
  }

  let fromDiaryOnly = false
  // 報頭那行（「🌙 每日精煉洞察 2026-12-25」）不是內文
  const introBody = parsed.intro.split('\n').filter((l) => !MASTHEAD_RE.test(stripNoise(l))).join('\n').trim()
  if (slots.length === 0) {
    const rawProse = summaryLead || extraSections.map((x) => x.body).join('\n\n') || introBody
    if (rawProse) {
      const { bullets, prose } = extractPlainBullets(rawProse)
      const paras = prose.split(/\n+/).map((x) => stripNoise(x)).filter((x) => x.length >= 4 && !/^\*\*.*\*\*$/.test(x) && !isPlaceholderOrNote(x))
      const pieces = [...paras, ...bullets]
      if (!summaryLead && paras[0]) summaryLead = paras[0]
      pieces.slice(0, 6).forEach((piece, idx) => {
        const det = detectSlotInText(piece)
        const slotIx = det.fullDay ? Math.min(6, 1 + idx) : det.slotIx
        const slotName = det.fullDay ? TIME_SLOTS[slotIx]! : det.slot
        pushSlot(slotName, '', piece, det.fullDay)
      })
    } else if (diaryBody?.trim()) {
      fromDiaryOnly = true
      const dig = digestDiary(diaryBody)
      const items = dig.items.length > 0
        ? dig.items
        : diaryBody.split(/\n+/).map(stripNoise).filter((l) => l.length >= 4 && !/^#{1,4}\s/.test(l))
      if (dig.highlight) summaryLead = dig.highlight
      items.slice(0, 6).forEach((piece, idx) => {
        const det = detectSlotInText(piece)
        const slotIx = det.fullDay ? Math.min(6, 1 + idx) : det.slotIx
        pushSlot(det.fullDay ? TIME_SLOTS[slotIx]! : det.slot, '日記', piece, det.fullDay)
      })
    }
  }

  const slotOrder = (s: string) => (DAY_SLOTS as readonly string[]).indexOf(s)
  slots.sort((a, b) => {
    const oa = a.fullDay ? 1.5 : slotOrder(a.slot)
    const ob = b.fullDay ? 1.5 : slotOrder(b.slot)
    return oa - ob
  })
  for (const sl of slots) sl.matchedSummary = matchSummarySentences(summaryLead, sl)

  const datedActions = sortDayItems(actions.filter((a): a is DayActionItem & { date: string } => a.date !== null))
  const undatedActions = actions.filter((a) => a.date === null)
  const orderedActions: DayActionItem[] = [...datedActions, ...undatedActions]
  const events = (detail?.events ?? []).filter((e) => !slots.some((sl) => sl.text.includes(e.title)))

  const rawDetailTitle = detail?.title && detail.title !== date && !isPlaceholderOrNote(detail.title) ? detail.title : ''
  const title = stripNoise(rawDetailTitle || summaryLead.split(/[。！？]/)[0] || slots[0]?.text || '')
  const hasContent = slots.length > 0 || spectrums.length > 0 || Boolean(decisionLead) || stucks.length > 0 || Boolean(blindLead) || orderedActions.length > 0 || Boolean(actionLead) || echoDays.length > 0 || echoThreads.length > 0 || Boolean(echoLead) || Boolean(question) || Boolean(spark) || Boolean(kept) || Boolean(joke) || scoreTotal !== null || events.length > 0

  return {
    date, title, summaryLead, slots, spectrums, decisionLead, stucks, blindLead,
    actions: orderedActions, actionLead, echoDays, echoThreads, echoLead,
    question, spark, kept, joke, score: { total: scoreTotal, parts: scoreParts }, events, extraSections,
    hints: sceneHints, fromDiaryOnly, hasContent,
  }
}

/** 分數與五項 → 明顯拉開的海況與天氣參數（80 分澄金晴海 vs 60 分灰霧急浪一眼不同） */
function weatherOf(score: ParsedDay['score']) {
  const part = (name: string): number | null => {
    const hit = score.parts.find((p) => p.label.includes(name))
    return hit ? clamp(hit.value / 4, 0, 1) : null
  }
  const has = score.total !== null || score.parts.length > 0
  const norm = score.total !== null ? clamp((score.total - 50) / 38, 0, 1) : 0.5
  if (!has) return { aura: 0.52, fog: 0.16, flow: 0.5, clarity: 0.62, rough: 0.24, beam: 0.45 }
  const energy = part('能量') ?? norm
  const blocker = part('卡點') ?? norm
  const progress = part('推進') ?? norm
  const decision = part('決策') ?? norm
  const aware = part('覺察') ?? norm
  return {
    aura: clamp(norm * 0.72 + energy * 0.28, 0.08, 1.0),
    fog: clamp((1 - blocker) * 0.58 + (1 - norm) * 0.42, 0.02, 0.96),
    flow: clamp(progress * 0.55 + decision * 0.45, 0.12, 1.0),
    clarity: clamp(aware * 0.48 + norm * 0.52, 0.12, 1.0),
    rough: clamp(0.06 + (1 - blocker) * 0.42 + (1 - decision) * 0.30 + (1 - norm) * 0.22, 0.06, 0.96),
    beam: clamp(0.18 + decision * 0.75, 0.18, 0.95),
  }
}

type DayEntry =
  | { kind: 'slot'; item: DaySlotItem; photo?: string }
  | { kind: 'event'; item: TimelineEventChip; photo?: string }
  | { kind: 'spectrum'; item: DaySpectrumItem; lead: string }
  | { kind: 'stuck'; item: DayStuckItem; lead: string }
  | { kind: 'action'; item: DayActionItem; lead: string; order: number }
  | { kind: 'eclipse' }
  | { kind: 'joke'; text: string }

function buildMainStory(day: ParsedDay, input: DayInput): Story {
  const weather = weatherOf(day.score)
  const photos = input.photos ?? []
  const entries: DayEntry[] = []
  const push = (e: DayEntry) => { if (entries.length < 26) entries.push(e) }

  // 確保每個段落都完整放進海面（最多 26 個物件，12 天真實資料最多 18 個）
  const reserve =
    Math.min(3, day.spectrums.length || (day.decisionLead ? 1 : 0)) +
    Math.min(4, day.stucks.length || (day.blindLead ? 1 : 0)) +
    Math.min(4, day.actions.length || (day.actionLead ? 1 : 0)) +
    1 +
    (day.joke ? 1 : 0)
  const slotCap = Math.max(4, Math.min(8, 26 - reserve))
  day.slots.slice(0, slotCap).forEach((item, idx) => push({ kind: 'slot', item, ...(photos[idx]?.url ? { photo: photos[idx]!.url } : {}) }))

  // 2. 狀態與決策（偏向一端的船＋兩岸＋張力繩）
  if (day.spectrums.length > 0) {
    day.spectrums.slice(0, 3).forEach((item) => push({ kind: 'spectrum', item, lead: day.decisionLead }))
  } else if (day.decisionLead) {
    push({ kind: 'spectrum', item: { left: '', right: '', values: [3], text: day.decisionLead }, lead: day.decisionLead })
  }

  // 3. 盲點與懸浮（沒繫住的半沉浮木）
  if (day.stucks.length > 0) {
    day.stucks.slice(0, 4).forEach((item) => push({ kind: 'stuck', item, lead: day.blindLead }))
  } else if (day.blindLead) {
    const leadHints = matchAllSceneHints(day.hints, day.blindLead)
    if (leadHints.length > 0) {
      leadHints.slice(0, 4).forEach((h) => push({ kind: 'stuck', item: { days: null, text: h.match, hintTitle: h.title, hintLine: h.oneLine }, lead: day.blindLead }))
    } else {
      push({ kind: 'stuck', item: { days: null, text: day.blindLead }, lead: day.blindLead })
    }
  }

  // 4. 高槓桿行動（遠方航線的立體航標燈）
  if (day.actions.length > 0) {
    day.actions.slice(0, 4).forEach((item, order) => push({ kind: 'action', item, lead: day.actionLead, order }))
  } else if (day.actionLead) {
    const leadHints = matchAllSceneHints(day.hints, day.actionLead)
    if (leadHints.length > 0) {
      leadHints.slice(0, 4).forEach((h, order) => push({ kind: 'action', item: { date: null, text: h.match, hintTitle: h.title, hintLine: h.oneLine }, lead: day.actionLead, order }))
    } else {
      push({ kind: 'action', item: { date: null, text: day.actionLead }, lead: day.actionLead, order: 0 })
    }
  }

  // 6. 當天事件（尚未涵蓋的）
  const usedPhotos = day.slots.length
  day.events.slice(0, Math.max(0, 24 - entries.length)).forEach((item, idx) => {
    const p = photos[usedPhotos + idx]
    push({ kind: 'event', item, ...(p?.url ? { photo: p.url } : {}) })
  })

  // 7. 段子（水面經過的折紙小船，碰到才講）
  if (day.joke) push({ kind: 'joke', text: day.joke })

  // 8. 日蝕：水流的終點，只留一句。新日報留靈光一閃，沒有就留他自己說的那句；舊日報留靈魂一問
  const last = day.spark ? { name: '靈光一閃', text: day.spark } : day.question ? { name: '靈魂一問', text: day.question } : day.kept ? { name: '留下的一句', text: day.kept } : null
  if (day.score.total !== null || day.score.parts.length > 0 || last) push({ kind: 'eclipse' })

  interface DayStep { title?: string; label: string; text: string; hintLine?: string | null; exactLine?: string; rawQuery: string }

  const entrySteps: DayStep[][] = entries.map((e, entryIdx): DayStep[] => {
    switch (e.kind) {
      case 'slot': {
        const steps: DayStep[] = [{ title: e.item.short || undefined, label: e.item.slot, text: e.item.text, hintLine: e.item.hintLine, rawQuery: e.item.text }]
        if (!e.item.hintLine && e.item.matchedSummary && e.item.matchedSummary !== e.item.text) {
          const s1 = pickOneSentence(e.item.text, { title: e.item.short })
          const s2 = pickOneSentence(e.item.matchedSummary, { title: e.item.short })
          if (s2 && s2 !== s1) steps.push({ title: e.item.short || undefined, label: '當日總結', text: e.item.matchedSummary, rawQuery: e.item.matchedSummary.slice(0, 24) })
        }
        return steps
      }
      case 'event':
        return [{ label: '事件', text: e.item.title, rawQuery: e.item.title }]
      case 'spectrum': {
        const steps: DayStep[] = [{
          title: e.item.hintTitle || undefined,
          label: '依據',
          text: e.item.text || e.lead,
          hintLine: e.item.hintLine,
          rawQuery: e.item.text || e.item.left || e.lead,
        }]
        // 若決策導語含額外場景行且只掛在第一個拉扯物件上，各成一步
        const isFirstSpec = entries.findIndex((x) => x.kind === 'spectrum') === entryIdx
        if (isFirstSpec && e.lead) {
          const leadHints = matchAllSceneHints(day.hints, e.lead).filter((h) => h.oneLine !== e.item.hintLine && !day.spectrums.some((sp) => sp.hintLine === h.oneLine))
          for (const lh of leadHints) {
            steps.push({ title: lh.title, label: '狀態', text: lh.match, hintLine: lh.oneLine, rawQuery: lh.match })
          }
          if (leadHints.length === 0 && e.item.text && e.lead !== e.item.text) {
            const s1 = pickOneSentence(e.item.text, { hintLine: e.item.hintLine })
            const s2 = pickOneSentence(e.lead)
            if (s2 && s2 !== s1) steps.push({ label: '狀態', text: e.lead, rawQuery: e.lead.slice(0, 24) })
          }
        }
        return steps
      }
      case 'stuck': {
        const steps: DayStep[] = []
        if (e.item.hintLine) {
          steps.push({ title: e.item.hintTitle || undefined, label: '懸浮', text: e.item.text, hintLine: e.item.hintLine, rawQuery: e.item.text })
        } else {
          const split = splitStepSentences(e.item.text, { maxSteps: 5 })
          if (split.length > 1) {
            split.forEach((x) => steps.push({ label: '懸浮', text: x.text, exactLine: x.text, rawQuery: x.rawQuery }))
          } else {
            steps.push({ label: '懸浮', text: e.item.text, rawQuery: e.item.text })
          }
        }
        const isFirstStuck = entries.findIndex((x) => x.kind === 'stuck') === entryIdx
        if (isFirstStuck && e.lead) {
          const usedLines = new Set(day.stucks.map((st) => st.hintLine).filter(Boolean))
          if (e.item.hintLine) usedLines.add(e.item.hintLine)
          const extraHints = matchAllSceneHints(day.hints, e.lead).filter((h) => !usedLines.has(h.oneLine))
          for (const eh of extraHints) {
            steps.push({ title: eh.title, label: '懸浮', text: eh.match, hintLine: eh.oneLine, rawQuery: eh.match })
          }
        }
        return steps
      }
      case 'action': {
        const steps: DayStep[] = [{
          title: e.item.hintTitle || undefined,
          label: '行動',
          text: e.item.text,
          hintLine: e.item.hintLine,
          rawQuery: e.item.text,
        }]
        const isFirstAct = entries.findIndex((x) => x.kind === 'action') === entryIdx
        if (isFirstAct && e.lead) {
          const usedLines = new Set(day.actions.map((a) => a.hintLine).filter(Boolean))
          const extraHints = matchAllSceneHints(day.hints, e.lead).filter((h) => !usedLines.has(h.oneLine))
          for (const eh of extraHints) {
            steps.push({ title: eh.title, label: '行動', text: eh.match, hintLine: eh.oneLine, rawQuery: eh.match })
          }
        }
        return steps
      }
      case 'eclipse': {
        return [{ label: '總結', text: last?.text || day.summaryLead, rawQuery: (last?.text || day.summaryLead).slice(0, 24) || '評分' }]
      }
      case 'joke': {
        const jh = matchSceneHint(day.hints, e.text)
        if (jh) return [{ title: jh.title, label: '小意外', text: e.text, hintLine: jh.oneLine, rawQuery: e.text }]
        const split = splitStepSentences(e.text, { maxSteps: 3 })
        if (split.length > 1) return split.map((x) => ({ label: '小意外', text: x.text, exactLine: x.text, rawQuery: x.rawQuery }))
        return [{ label: '小意外', text: e.text, rawQuery: e.text }]
      }
    }
  })

  const makeCells = (steps: readonly DayStep[], strong: boolean) => steps.map((st) => ({ icon: null, text: st.label, strong }))

  const things: Thing[] = entries.map((e, idx): Thing => {
    const st = entrySteps[idx]!
    switch (e.kind) {
      case 'slot':
        return { id: `slot:${idx}`, name: shortTitle(e.item.short || e.item.text, 10), shape: 'lantern', cells: makeCells(st, true) }
      case 'event':
        return { id: `ev:${e.item.id}`, name: shortTitle(e.item.title, 10), shape: 'lantern', cells: makeCells(st, true) }
      case 'spectrum': {
        const hasPoles = Boolean(e.item.left && e.item.right)
        return { id: `spec:${idx}`, name: shortTitle(e.item.hintTitle || (hasPoles ? `${e.item.left}↔${e.item.right}` : e.item.text), 11), shape: 'boat', cells: makeCells(st, true) }
      }
      case 'stuck':
        return { id: `stuck:${idx}`, name: shortTitle(e.item.hintTitle || e.item.text, 10), shape: 'bottle', cells: makeCells(st, false) }
      case 'action':
        return { id: `act:${idx}`, name: shortTitle(e.item.hintTitle || e.item.text, 10), shape: 'tower', cells: makeCells(st, true) }
      case 'eclipse':
        return { id: 'eclipse', name: last?.name ?? '這天總結', shape: 'star', cells: makeCells(st, true) }
      case 'joke':
        return { id: 'joke', name: '小插曲', shape: 'boat', cells: makeCells(st, true) }
    }
  })

  const slotEntries = entries.map((e, i) => ({ e, i })).filter((x) => x.e.kind === 'slot' || x.e.kind === 'event')
  const specEntries = entries.map((e, i) => ({ e, i })).filter((x) => x.e.kind === 'spectrum')
  const stuckEntries = entries.map((e, i) => ({ e, i })).filter((x) => x.e.kind === 'stuck')
  const actEntries = entries.map((e, i) => ({ e, i })).filter((x) => x.e.kind === 'action')

  // 六個海域分區拉開深度與左右，依視窗寬高比微調避免 1024×768 右緣裁切
  const daySeaX = (a: number, D: number, c: Ctx) => {
    const raw = seaX(a, D, c.narrow)
    if (c.narrow) return raw
    const asp = c.aspect && Number.isFinite(c.aspect) ? c.aspect : 1.6
    return asp < 1.55 ? raw * clamp(asp / 1.58, 0.80, 1.0) : raw
  }
  const spotOf = (i: number, c: Ctx): { x: number; y: number; z: number; s: number } => {
    const e = entries[i]!
    if (e.kind === 'slot' || e.kind === 'event') {
      const k = slotEntries.findIndex((x) => x.i === i), n = slotEntries.length
      const a = n <= 1 ? 0.04 : (k / (n - 1)) * (c.narrow ? 1.7 : 1.14) - (c.narrow ? 0.85 : 0.48)
      const D = (c.narrow ? 7.8 : 6.8) + (k % 2) * (c.narrow ? 4.2 : 3.2)
      return { x: daySeaX(a, D, c), y: 0.06, z: 3 - D, s: c.narrow ? 0.62 : 0.78 }
    }
    if (e.kind === 'spectrum') {
      const k = specEntries.findIndex((x) => x.i === i)
      const D = (c.narrow ? 12.6 : 12.2) + k * 2.9
      const a = (c.narrow ? -0.05 : -0.10) + k * 0.32
      return { x: daySeaX(a, D, c), y: 0.06, z: 3 - D, s: c.narrow ? 0.56 : 0.72 }
    }
    if (e.kind === 'stuck') {
      const k = stuckEntries.findIndex((x) => x.i === i)
      const days = e.item.days ?? 3
      const depth = clamp(days / 21, 0, 1) // 懸越久沉越深、越暗
      const D = (c.narrow ? 5.9 : 5.6) + k * (c.narrow ? 2.4 : 2.2) + depth * 1.1
      const side = c.narrow ? (k % 2 === 0 ? -0.74 : -0.26) : -0.68 + k * 0.20
      return { x: daySeaX(side, D, c), y: mix(0.14, -0.16, depth), z: 3 - D, s: c.narrow ? 0.52 : 0.64 }
    }
    if (e.kind === 'action') {
      const k = actEntries.findIndex((x) => x.i === i)
      const D = (c.narrow ? 15.8 : 15.4) + k * 3.4
      const a = (c.narrow ? 0.56 : 0.52) - k * 0.28
      return { x: daySeaX(a, D, c), y: 0.04, z: 3 - D, s: c.narrow ? 0.80 : 1.02 }
    }
    if (e.kind === 'eclipse') return { x: 0, y: 4, z: -20, s: 1 } // 位置由 scene.ts 對齊日蝕方向
    // joke：前景右側漂過的折紙小船
    const D = c.narrow ? 5.1 : 7.4
    return { x: daySeaX(c.narrow ? 0.64 : 1.0, D, c), y: 0.08, z: 3 - D, s: c.narrow ? 0.46 : 0.56 }
  }

  const slotActiveAt = (e: DaySlotItem, t: number) => (e.fullDay ? t >= 1 : t >= e.slotIx)

  /** 決定「此刻這一件」要預設顯示標籤（全場平時只顯示這一張，其餘滑過／碰到才出字） */
  const focusIndexAt = (c: Ctx): number => {
    const exact = slotEntries.find((x) => x.e.kind === 'slot' && !x.e.item.fullDay && x.e.item.slotIx === c.day)
    if (exact) return exact.i
    const surfaced = slotEntries.filter((x) => x.e.kind === 'slot' && slotActiveAt(x.e.item, c.day))
    if (surfaced.length > 0) return surfaced[surfaced.length - 1]!.i
    return -1
  }

  const stepFocusOf = (i: number, c: Ctx, s: number): { stepOffset?: readonly [number, number, number] } => {
    const steps = entrySteps[i]!
    if (c.sel !== i || steps.length <= 1) return {}
    const orbs = stepSatelliteOffsets(steps.length, s)
    const orb = orbs[clamp(c.at, 0, orbs.length - 1)]!
    return { stepOffset: [orb[0] * 0.48, (orb[1] - 0.52 * s) * 0.42, orb[2] * 0.35] }
  }

  const put = (i: number, c: Ctx): Put | null => {
    const e = entries[i]!
    const sp = spotOf(i, c)
    const foc = focusIndexAt(c) === i
    const stepN = entrySteps[i]!.length
    const sf = stepFocusOf(i, c, sp.s)
    if (e.kind === 'slot') {
      const surfaced = slotActiveAt(e.item, c.day)
      const current = e.item.fullDay ? c.day >= 1 && c.day <= 5 : e.item.slotIx === c.day
      const y = surfaced ? sp.y + (current ? 0.14 : 0) : -1.85
      const lit = surfaced ? (current ? 1.2 : 0.78) : 0.04
      // 給每個形體略微不同的 3/4 轉角，立體輪廓最清楚
      const baseYaw = e.item.form === 'car' ? -0.34 : e.item.form === 'survey' ? 0.28 : e.item.form === 'house' ? -0.30 : (i % 2 === 0 ? -0.26 : 0.24)
      return {
        x: sp.x, y, z: sp.z, s: sp.s, lit, fog: surfaced ? 0 : 0.90,
        form: e.item.formId, yaw: baseYaw, quiet: true, focus: foc,
        station: surfaced,
        wordMood: surfaced ? 'done' : 'normal',
        wordDepth: current ? 0.92 : 0.52,
        wordTitle: shortTitle(e.item.short || e.item.text, 12),
        first: 0, n: stepN, sub: surfaced ? `${e.item.slot}${e.item.tag ? `・${e.item.tag}` : ''}` : '', top: sp.s * 1.48, zoom: 3.4,
        ...sf,
      }
    }
    if (e.kind === 'event') {
      const surfaced = c.day >= 2
      const fm = dayFormFor(e.item.title)
      return {
        x: sp.x, y: surfaced ? sp.y : -1.85, z: sp.z, s: sp.s, lit: surfaced ? 0.85 : 0.04, fog: surfaced ? 0 : 0.90,
        form: fm.formId, yaw: 0.26, quiet: true, focus: false,
        station: false, wordMood: 'normal', wordDepth: 0.4,
        first: 0, n: stepN, sub: surfaced ? '當天事件' : '', top: sp.s * 1.48, zoom: 3.4,
        ...sf,
      }
    }
    if (e.kind === 'spectrum') {
      const v = e.item.values[e.item.values.length - 1] ?? 3
      const bias = (v - 3) / 2 // -1 偏左甲，+1 偏右乙
      const pulled = c.pull === i
      const effBias = pulled ? -bias : bias
      const sub = e.item.left && e.item.right ? (v <= 2 ? `偏${e.item.left}` : v >= 4 ? `偏${e.item.right}` : '兩端拉扯') : '決策傾向'
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: pulled ? 1.2 : 0.92,
        form: DAY_FORM.tugboat, aux: effBias, yaw: 0.04, quiet: true, focus: false,
        station: false, wordMood: 'normal', wordDepth: 0.4,
        tilt: effBias * 0.14, first: 0, n: stepN, sub, top: sp.s * 1.15, zoom: 4.6,
        ...sf,
      }
    }
    if (e.kind === 'stuck') {
      const days = e.item.days
      const depth = days === null ? 0.35 : clamp(days / 21, 0.1, 1)
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: mix(0.72, 0.28, depth),
        ember: mix(0.45, 1.0, depth), fog: mix(0.14, 0.58, depth), tilt: mix(0.18, 0.42, depth) * (i % 2 ? 1 : -1),
        form: DAY_FORM.driftwood, aux: depth, yaw: -0.32 + i * 0.2, quiet: true, focus: false,
        station: false, wordMood: 'stuck', wordDepth: depth,
        first: 0, n: stepN, sub: days !== null ? `懸 ${days} 天` : '懸著', late: days !== null && days >= 7, top: sp.s * 0.92, zoom: 3.6,
        ...sf,
      }
    }
    if (e.kind === 'action') {
      const selEntry = c.sel !== null ? entries[c.sel] : null
      const unlocked = selEntry?.kind === 'action' && e.order === selEntry.order + 1
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s,
        lit: unlocked ? 1.25 : c.sel === i ? 1.2 : mix(0.96, 0.56, clamp(e.order / 3, 0, 1)),
        form: DAY_FORM.beacon, yaw: 0.15, quiet: true, focus: false,
        station: false, wordMood: 'done', wordDepth: 0.72,
        first: 0, n: stepN, sub: e.item.date ? agoLabel(e.item.date, day.date) || md(e.item.date) : '下一步', top: sp.s * 1.92, zoom: 4.8,
        ...sf,
      }
    }
    if (e.kind === 'eclipse') {
      return {
        x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: 0.8,
        form: DAY_FORM.envCorona, aux: weather.aura, quiet: true, focus: false,
        rays: day.score.parts.slice(0, 5).map((x) => clamp(x.value / 4, 0, 1)),
        station: false, wordMood: 'normal', wordDepth: 0.4,
        first: 0, n: stepN, sub: '', top: 0.45, zoom: 4.4,
      }
    }
    // joke（折紙小船）
    return {
      x: sp.x, y: sp.y, z: sp.z, s: sp.s, lit: 0.88, tilt: -0.10,
      form: DAY_FORM.paperboat, yaw: -0.45, quiet: true, focus: false,
      station: false, wordMood: 'normal', wordDepth: 0.4,
      first: 0, n: stepN, sub: '小意外', top: sp.s * 1.05, zoom: 3.4,
      ...sf,
    }
  }

  /** 碰第一盞高槓桿燈時，光沿航線照亮它解鎖的下一盞 */
  const mates = (i: number): Array<[number, number]> => {
    const e = entries[i]
    if (!e || e.kind !== 'action') return []
    const next = entries.findIndex((x) => x.kind === 'action' && x.order === e.order + 1)
    return next >= 0 ? [[next, 0]] : []
  }

  /** 航線光束（高槓桿航標燈）＋ 靠近多步物件時在物體旁依序亮起的小物 */
  const sky = (c: Ctx): { stars: Star[]; lines: Array<[number, number]>; notes: [] } => {
    const stars: Star[] = [], lines: Array<[number, number]> = []
    const actPts = actEntries.map(({ i }) => {
      const sp = spotOf(i, c)
      return { i, x: sp.x, y: sp.y + sp.s * 1.48, z: sp.z }
    })
    const actIdx: number[] = []
    for (let k = 0; k < actPts.length; k++) {
      const a = actPts[k]!
      const hot = c.sel === a.i || (c.sel !== null && k > 0 && actPts[k - 1]!.i === c.sel)
      actIdx.push(stars.length)
      stars.push({ x: a.x, y: a.y, z: a.z, size: hot ? 56 : 30, lit: hot ? 1.3 : 0.72, cool: 0 })
      if (k > 0) {
        const linkHot = c.sel === actPts[k - 1]!.i || c.sel === a.i
        if (linkHot || c.sel === null) lines.push([actIdx[k - 1]!, actIdx[k]!])
      }
    }
    if (c.sel !== null && c.sel >= 0 && c.sel < entries.length) {
      const steps = entrySteps[c.sel]!
      if (steps.length > 1) {
        const sp = spotOf(c.sel, c)
        const baseIdx = stars.length
        stars.push({ x: sp.x, y: sp.y + sp.s * 0.55, z: sp.z, size: 12, lit: 0.45, cool: 0.1 })
        const orbs = stepSatelliteOffsets(steps.length, sp.s)
        const curStep = clamp(c.at, 0, steps.length - 1)
        orbs.forEach((off, idx) => {
          const on = idx === curStep
          const si = stars.length
          stars.push({ x: sp.x + off[0], y: sp.y + off[1], z: sp.z + off[2], size: on ? 54 : 20, lit: on ? 1.4 : 0.42, cool: on ? 0 : 0.78 })
          if (on) lines.push([baseIdx, si])
        })
      }
    }
    return { stars, lines, notes: [] }
  }

  /** 左側大標題保留期別與一句主題；走到某時段時不再於左側重複那一站的字（站點字已立在海面上） */
  const say = (c: Ctx): Say => {
    const fmtH = (s: string) => balanceTitle(shortenPhrase(stripParens(s) || s, c.narrow ? 18 : 18.5), c.narrow ? 10 : 9.8)
    const briefP = (raw: string, h: string, hint?: string | null) => pickOneSentence(raw, { hintLine: hint, maxChars: 36, title: h })
    if (c.pull !== null) {
      const e = entries[c.pull]
      if (e?.kind === 'spectrum') {
        const v = e.item.values[e.item.values.length - 1] ?? 3
        const dir = e.item.left && e.item.right ? (v <= 2 ? `目前偏向${e.item.left}` : v >= 4 ? `目前偏向${e.item.right}` : `${e.item.left}與${e.item.right}之間`) : '這一天的傾向'
        const h = fmtH(dir)
        return { h, p: briefP(e.item.text || e.lead, h, e.item.hintLine) }
      }
    }
    const themeTitle = fmtH(day.title || sayMd(day.date))
    const themeSub = day.summaryLead
      ? briefP(day.summaryLead, themeTitle)
      : (day.fromDiaryOnly ? '這天沒有日報，這是日記裡的紀錄。' : '')
    return { h: themeTitle, p: themeSub }
  }

  const atSun = (c: Ctx) => c.sel !== null && entries[c.sel]?.kind === 'eclipse'
  const lightAt = (c: Ctx): number => {
    const e = c.sel === null ? null : entries[c.sel]
    return (e?.kind === 'slot' && !e.item.fullDay ? e.item.slotIx : EVENING) / DEEP_NIGHT
  }

  const card = (i: number, at = 0): ReturnType<Story['card']> => {
    const e = entries[i]!
    const steps = entrySteps[i]!
    const idx = clamp(at, 0, steps.length - 1)
    const cur = steps[idx]!
    const stepMeta = { stepIndex: idx, stepTotal: steps.length, ...(steps.length > 1 ? { stepLabel: cur.label } : {}), rawQuery: cur.rawQuery }

    switch (e.kind) {
      case 'slot':
        return buildBriefCard({
          title: e.item.short || e.item.text,
          fallbackTitle: e.item.slot,
          state: `${e.item.slot}${e.item.tag ? `・${shortTitle(e.item.tag, 6)}` : ''}`,
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...(e.photo ? { photo: e.photo } : {}),
          ...stepMeta,
        })
      case 'event':
        return buildBriefCard({
          title: e.item.title,
          fallbackTitle: '當天事件',
          state: sayMd(day.date),
          rawLine: cur.text,
          ...(e.photo ? { photo: e.photo } : {}),
          link: { label: '看來龍去脈', hash: thingHash('event', e.item.id) },
          ...stepMeta,
        })
      case 'spectrum': {
        const hasPoles = Boolean(e.item.left && e.item.right)
        return buildBriefCard({
          title: cur.title || (hasPoles ? `${e.item.left}↔${e.item.right}` : '今日取捨'),
          fallbackTitle: '今日取捨',
          state: hasPoles ? `${e.item.left}↔${e.item.right}・${e.item.values.join('→')}/5` : sayMd(day.date),
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...stepMeta,
        })
      }
      case 'stuck':
        return buildBriefCard({
          title: cur.title || (e.item.days !== null ? `懸浮 ${e.item.days} 天` : '還沒落地的卡點'),
          fallbackTitle: '懸浮卡點',
          state: e.item.days !== null ? `懸 ${e.item.days} 天` : sayMd(day.date),
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...(cur.exactLine ? { exactLine: cur.exactLine } : {}),
          ...stepMeta,
        })
      case 'action':
        return buildBriefCard({
          title: cur.title || (e.item.date ? `${sayMd(e.item.date)}航標` : '遠方航標'),
          fallbackTitle: '遠方航標',
          state: e.item.date ? agoLabel(e.item.date, day.date) || md(e.item.date) : '下一步',
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...stepMeta,
        })
      case 'eclipse': {
        // 一天的結尾只留一句：有點子（或舊日報的那一問、他的原話）就留那句，沒有才放當日總結
        const [before, ask] = last ? splitAsk(last.text) : ['', pickOneSentence(day.summaryLead, { maxChars: 36, title: day.title }) || day.title || '這一天沒有留下字']
        return {
          title: last?.name ?? '這一天', state: before, now: ask, rows: [], turn: false, solo: true,
          ...(day.score.parts.length > 0 ? { aside: day.score.parts.map((x) => `${x.label} ${x.value}`).join('　') } : {}),
          links: [{ label: '讀原文', rawQuery: cur.rawQuery }],
        }
      }
      case 'joke':
        return buildBriefCard({
          title: cur.title || '小插曲',
          fallbackTitle: '小意外',
          state: sayMd(day.date),
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...(cur.exactLine ? { exactLine: cur.exactLine } : {}),
          ...stepMeta,
        })
    }
  }

  return room({
    things,
    put,
    say,
    card,
    mates,
    sky,
    turn: 'cells',
    unit: day.score.total !== null ? `分・${sayMd(day.date)}` : sayMd(day.date),
    wide: '看整片海',
    count: () => day.score.total,
    canPull: (i) => entries[i]?.kind === 'spectrum',
    rough: () => weather.rough,
    beam: () => (actEntries.length > 0 ? weather.beam : 0),
    // 走到哪個時段，天光就是那個時段的天光
    atmo: (c) => ({
      time: lightAt(c),
      // 走到日蝕，霧散開、光亮起來（分數高低仍看得出來）
      fog: atSun(c) ? weather.fog * 0.3 : weather.fog,
      aura: atSun(c) ? mix(0.5, 1, weather.aura) : weather.aura,
      flip: 0,
      flow: weather.flow,
      clarity: weather.clarity,
    }),
    axis: {
      n: TIME_SLOTS.length,
      home: DEFAULT_STOP,
      label: (i) => TIME_SLOTS[i] ?? '深夜',
      end: '深夜',
      aria: '拖動時刻，從清晨走到深夜',
    },
    note: (t) => {
      const hit = day.slots.filter((s) => !s.fullDay && s.slotIx === t)
      const surfaced = day.slots.filter((s) => slotActiveAt(s, t)).length
      if (hit.length > 1) return `這個時段有 ${hit.length} 件事`
      if (hit.length === 1) return `已浮出 ${surfaced}／${day.slots.length} 件`
      return surfaced > 0 ? `已浮出 ${surfaced}／${day.slots.length} 件` : ''
    },
    altitude: 0,
    waterWords: true,
    hint: '',
    turnHint: '',
    chapters: chaptersOf(entries, [['這一天', ['slot', 'event']], ['取捨', ['spectrum']], ['懸著的事', ['stuck']], ['下一步', ['action']], ['小插曲', ['joke']], [last?.name ?? '總結', ['eclipse']]]),
    empty: input.loadError ? '這天暫時讀不到，等一下再試。' : '那天沒寫到。',
  })
}

/** 翻過水面：同一片水的上下兩面（上方是今天這件事的形體，水面下是當年那天的倒立形體，中間是水線）＋ 十二週斷口錨鏈 */
function buildMirrorStory(day: ParsedDay): Story {
  const weather = weatherOf(day.score)
  type MirrorEntry =
    | { kind: 'echo'; item: DayEchoItem; todayFormId: number; pastFormId: number }
    | { kind: 'thread'; item: DayThreadItem; mask: number }
    | { kind: 'lead'; text: string; formId: number }

  const fallbackTodayForm = day.slots[0]?.formId ?? DAY_FORM.buoy
  const entries: MirrorEntry[] = [
    ...day.echoDays.slice(0, 10).map((item): MirrorEntry => {
      const pastFormId = dayFormFor(item.thenText).formId
      const todayFormId = item.todayText ? dayFormFor(item.todayText).formId : fallbackTodayForm
      return { kind: 'echo', item, todayFormId, pastFormId }
    }),
    ...day.echoThreads.slice(0, 6).map((item): MirrorEntry => ({ kind: 'thread', item, mask: packWeekMask(item.cells) })),
  ]
  if (entries.length === 0 && day.echoLead) {
    entries.push({ kind: 'lead', text: day.echoLead, formId: fallbackTodayForm })
  }

  const mirrorSteps = entries.map((e) => {
    if (e.kind === 'echo') {
      const cleanToday = e.item.todayText.replace(/^今天[：:]?\s*/, '').trim()
      const steps: Array<{ title?: string; label: string; text: string; hintLine?: string | null; prefix?: string; rawQuery: string }> = [
        {
          title: e.item.hintTitle || undefined,
          label: '當年',
          text: e.item.thenText,
          hintLine: e.item.hintLine,
          ...(e.item.hintLine ? {} : { prefix: '當年：' }),
          rawQuery: e.item.thenText || e.item.date,
        },
      ]
      if (cleanToday) steps.push({ label: '今天', text: cleanToday, prefix: '今天：', rawQuery: cleanToday })
      return steps
    }
    if (e.kind === 'thread') {
      const strip = e.item.cells.map((v) => (v ? '■' : '□')).join('')
      return [{ title: e.item.hintTitle || undefined, label: '脈絡', text: e.item.text || strip, hintLine: e.item.hintLine, rawQuery: e.item.name }]
    }
    const leadHints = matchAllSceneHints(day.hints, e.text)
    if (leadHints.length > 0) {
      return leadHints.map((lh) => ({ title: lh.title, label: '倒影', text: lh.match, hintLine: lh.oneLine, rawQuery: lh.match }))
    }
    return [{ label: '倒影', text: e.text, rawQuery: e.text.slice(0, 24) }]
  })

  const things: Thing[] = entries.map((e, idx): Thing => {
    const cells = mirrorSteps[idx]!.map((st) => ({ icon: null, text: st.label, strong: true }))
    if (e.kind === 'echo') {
      return { id: `echo:${e.item.date}:${idx}`, name: `${sayMd(e.item.date)}`, shape: 'lantern', cells }
    }
    if (e.kind === 'thread') {
      return { id: `thread:${idx}`, name: `${shortTitle(e.item.name, 9)} 錨鏈`, shape: 'stone', cells }
    }
    return { id: 'echo-lead', name: '水面倒影', shape: 'lantern', cells }
  })

  const echoList = entries.map((e, i) => ({ e, i })).filter((x) => x.e.kind === 'echo' || x.e.kind === 'lead')
  const threadList = entries.map((e, i) => ({ e, i })).filter((x) => x.e.kind === 'thread')

  const spotOf = (i: number, c: Ctx): { x: number; y: number; z: number; s: number } => {
    const e = entries[i]!
    const asp = c.aspect && Number.isFinite(c.aspect) ? c.aspect : 1.6
    const scaleX = (x: number) => (!c.narrow && asp < 1.55 ? x * clamp(asp / 1.58, 0.80, 1.0) : x)
    if (e.kind === 'thread') {
      const k = threadList.findIndex((x) => x.i === i)
      const D = (c.narrow ? 3.55 : 3.95) + k * (c.narrow ? 0.95 : 1.05)
      return { x: scaleX(seaX(c.narrow ? 0.0 : -0.34, D, c.narrow)), y: 0.02, z: 3 - D, s: c.narrow ? 0.28 : 0.44 }
    }
    const k = echoList.findIndex((x) => x.i === i), n = echoList.length
    const D = (c.narrow ? 10.2 : 9.4) + (k % 2) * 1.4
    const a = n <= 1 ? (c.narrow ? 0.04 : 0.26) : spread(k, n) * (c.narrow ? 0.50 : 0.44) + (c.narrow ? 0 : 0.20)
    return { x: scaleX(seaX(a, D, c.narrow)), y: 0.0, z: 3 - D, s: c.narrow ? 0.84 : 1.12 }
  }

  return room({
    things,
    turn: 'cells',
    unit: `倒影・${sayMd(day.date)}`,
    wide: '看整片倒影',
    count: () => day.echoDays.length + day.echoThreads.length || null,
    rough: () => 0.04,
    atmo: () => ({
      time: EVENING / DEEP_NIGHT,
      fog: weather.fog * 0.22,
      aura: Math.max(0.55, weather.aura),
      flip: 1,
      flow: 0.15,
      clarity: 1.0,
    }),
    put: (i, c): Put => {
      const e = entries[i]!, sp = spotOf(i, c), stepN = mirrorSteps[i]!.length
      if (e.kind === 'thread') {
        const on = e.item.cells.filter(Boolean).length
        const missing = e.item.cells.map((v, idx) => (v ? null : idx + 1)).filter((x): x is number => x !== null)
        const gapNote = missing.length > 0 ? `第 ${missing.join('、')} 週斷開` : '12 週未斷'
        return {
          x: sp.x, y: sp.y, z: sp.z, s: sp.s,
          form: DAY_FORM.chain12, aux: e.mask, tall: e.item.cells.length, yaw: 0,
          lit: 0.95, quiet: true, focus: echoList.length === 0 && i === 0,
          station: echoList.length === 0, wordMood: 'echo', wordDepth: 0.4,
          first: 0, n: stepN, sub: `${on}／${e.item.cells.length} 週・${gapNote}`, top: sp.s * 0.78, zoom: 4.8,
        }
      }
      if (e.kind === 'echo') {
        const stepOffset = c.sel === i && stepN > 1
          ? ([0, c.at === 0 ? -0.42 * sp.s : 0.56 * sp.s, 0] as const)
          : undefined
        return {
          x: sp.x, y: 0.0, z: sp.z, s: sp.s,
          form: DAY_FORM.mirrorpair, aux: e.pastFormId, tall: e.todayFormId, yaw: -0.28 + (i % 2) * 0.5,
          lit: 1.02, quiet: true, focus: i === 0,
          station: true, wordMood: 'echo', wordDepth: 0.5,
          wordTitle: e.item.hintTitle ? shortTitle(e.item.hintTitle, 12) : sayMd(e.item.date),
          first: 0, n: stepN, sub: e.item.ago || e.item.date, top: sp.s * 1.56, zoom: 4.2,
          ...(stepOffset ? { stepOffset } : {}),
        }
      }
      return {
        x: sp.x, y: 0.0, z: sp.z, s: sp.s,
        form: DAY_FORM.mirrorpair, aux: e.formId, tall: e.formId, yaw: -0.25,
        lit: 0.95, quiet: true, focus: i === 0,
        station: true, wordMood: 'echo', wordDepth: 0.5,
        first: 0, n: stepN, sub: '共鳴', top: sp.s * 1.56, zoom: 4.2,
      }
    },
    sky: (c) => {
      const stars: Star[] = [], lines: Array<[number, number]> = []
      // 每個共鳴點：貫穿水面上下（今天形體 ↔ 水線 ↔ 當年倒影）的細光軸，靠近時亮處跟著步驟切換上下
      for (const { i } of echoList) {
        const sp = spotOf(i, c), a = stars.length
        const selOn = c.sel === i
        const topHot = selOn && c.at === 1
        const botHot = selOn && c.at === 0
        stars.push({ x: sp.x, y: sp.s * 1.32, z: sp.z, size: topHot ? 44 : 18, lit: topHot ? 1.35 : 0.85, cool: 0 })
        stars.push({ x: sp.x, y: 0.02, z: sp.z, size: botHot ? 44 : 14, lit: botHot ? 1.35 : 0.78, cool: 0.85 })
        lines.push([a, a + 1])
      }
      // 12 週錨鏈的相鄰連節微光（斷口處無連線，加強辨識斷在哪一週）
      threadList.forEach(({ e, i }) => {
        if (e.kind !== 'thread' || e.item.cells.length < 2) return
        const sp = spotOf(i, c), n = Math.min(12, e.item.cells.length), base = stars.length
        for (let w = 0; w < n; w++) {
          const on = e.item.cells[w]!
          const wx = sp.x + (w - 5.5) * 0.44 * sp.s
          const sag = (0.24 - 0.08 * (1 - ((w - 5.5) / 5.5) ** 2)) * sp.s
          stars.push({ x: wx, y: sp.y + sag, z: sp.z, size: on ? 14 : 5, lit: on ? 0.82 : 0.05, cool: on ? 0 : 1 })
          if (w > 0 && on && e.item.cells[w - 1]) lines.push([base + w - 1, base + w])
        }
      })
      return { stars, lines, notes: [] }
    },
    say: (c) => {
      const fmtH = (s: string) => balanceTitle(shortenPhrase(s, c.narrow ? 16 : 16), c.narrow ? 8.5 : 8.5)
      const first = day.echoDays[0]
      const cleanToday = (t: string) => t.replace(/^今天[：:]?\s*/, '')
      if (first) {
        const h = fmtH(`${first.ago ? `${first.ago}，` : ''}${first.thenText}`)
        const rawP = first.todayText ? `今天：${cleanToday(first.todayText)}` : day.echoLead
        return { h, p: pickOneSentence(rawP, { maxChars: 36, title: h }) }
      }
      const th = day.echoThreads[0]
      if (th) {
        const on = th.cells.filter(Boolean).length
        const h = fmtH(`${th.name}，${th.cells.length} 週裡亮了 ${on} 週`)
        return { h, p: pickOneSentence(th.text || day.echoLead, { maxChars: 36, title: h }) }
      }
      return { h: fmtH(day.echoLead || '水面之下很安靜'), p: '' }
    },
    card: (i, at = 0) => {
      const e = entries[i]!
      const steps = mirrorSteps[i]!
      const idx = clamp(at, 0, steps.length - 1)
      const cur = steps[idx]!
      if (e.kind === 'echo') {
        const link: CardLink = { label: `走進 ${sayMd(e.item.date)}`, hash: `#past/timeline/day/${e.item.date}` }
        const body = cur.hintLine ? '' : pickOneSentence(cur.text, { maxChars: 33 })
        return buildBriefCard({
          title: cur.title || e.item.date,
          fallbackTitle: '歷史倒影',
          state: e.item.ago || e.item.date,
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...(body && cur.prefix ? { exactLine: `${cur.prefix}${body}` } : {}),
          stepIndex: idx,
          stepTotal: steps.length,
          stepLabel: cur.label,
          link,
          rawQuery: cur.rawQuery,
        })
      }
      if (e.kind === 'thread') {
        const on = e.item.cells.filter(Boolean).length
        const missing = e.item.cells.map((v, k) => (v ? null : k + 1)).filter((x): x is number => x !== null)
        const strip = e.item.cells.map((v) => (v ? '■' : '□')).join('')
        const line = pickOneSentence(e.item.text, { hintLine: cur.hintLine, maxChars: 36, title: cur.title || e.item.name })
        return buildBriefCard({
          title: cur.title || e.item.name,
          fallbackTitle: '錨鏈脈絡',
          state: `${on}/${e.item.cells.length} 週${missing.length ? `・斷第${missing[0]}週` : '・未中斷'}`,
          rawLine: cur.text,
          hintLine: cur.hintLine,
          ...(!line ? { exactLine: strip } : {}),
          rawQuery: cur.rawQuery,
        })
      }
      return buildBriefCard({
        title: cur.title || '水面倒影',
        fallbackTitle: '水面倒影',
        state: sayMd(day.date),
        rawLine: cur.text,
        hintLine: cur.hintLine,
        stepIndex: idx,
        stepTotal: steps.length,
        rawQuery: cur.rawQuery,
      })
    },
    axis: {
      n: TIME_SLOTS.length,
      home: DEFAULT_STOP,
      label: (i) => TIME_SLOTS[i] ?? '深夜',
      end: '深夜',
      aria: '拖動時刻，看水面上下變化',
    },
    waterWords: true,
    hint: '',
    turnHint: '',
    chapters: chaptersOf(entries, [['當年', ['echo', 'lead']], ['脈絡', ['thread']]]),
    empty: '這天沒有寫到歷史共鳴。',
  })
}

export function dayStory(input: DayInput): Story {
  const day = parseDay(input)
  const main = buildMainStory(day, input)
  const hasMirror = day.echoDays.length > 0 || day.echoThreads.length > 0 || Boolean(day.echoLead)
  if (!hasMirror) return main
  const mirror = buildMirrorStory(day)
  return {
    ...main,
    views: [
      { key: 'above', label: '水面之上', story: main },
      { key: 'mirror', label: '水面倒影', story: mirror },
    ],
    viewAt: 0,
  }
}
