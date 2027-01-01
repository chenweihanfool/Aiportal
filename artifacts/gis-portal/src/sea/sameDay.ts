// 歷年今天：同一個月日，每一年各寫了什麼。純函式，只摘日記寫出來的字；時間也只認寫出來的，不推算。
import type { SeaPeriodItem, SeaPeriodStop } from './seaData'
import { pickBriefSentences } from './seaTimeData'

export interface SameDayRow { /** 那一行寫到的時間或時段；沒寫就空著 */ cap: string; t: string; /** 日報的時刻：小標底下的第一句 */ more?: string }
export interface SameDayText { /** own＝當時寫的日記、report＝日報、noted＝記下的事 */ kind: 'own' | 'report' | 'noted' | 'none'; rows: SameDayRow[]; /** 沒放上來的行數 */ left: number }

export const MAX_ROWS = 8
const MD = /^(\d\d)-(\d\d)$/
/** 月日合不合法；2/29 算 */
export function isMonthDay(md: string): boolean {
  const m = MD.exec(md); if (!m) return false
  const d = new Date(Date.UTC(2024, +m[1]! - 1, +m[2]!)); return d.toISOString().slice(5, 10) === md
}
export const stepMonthDay = (md: string, n: number): string => { const [m, d] = md.split('-').map(Number); return new Date(Date.UTC(2024, m! - 1, d! + n)).toISOString().slice(5, 10) }

/** 哪幾年的這一天有寫東西，舊的在前 */
export const sameDays = <T extends Pick<SeaPeriodItem, 'id' | 'missing'>>(days: readonly T[] | undefined, md: string): T[] =>
  (days ?? []).filter((d) => !d.missing && d.id.length === 10 && d.id.slice(5) === md).sort((a, b) => a.id.localeCompare(b.id))

/** 先放最新的一年和它的日報引到的那幾年，不夠再從近的補；回傳舊的在前 */
export function pickDays(ids: readonly string[], max: number, quoted: readonly string[] = []): string[] {
  const near = [...ids].sort().reverse(), order = [...near.slice(0, 1), ...near.filter((d) => quoted.includes(d)), ...near]
  return [...new Set(order)].slice(0, Math.max(1, max)).sort()
}
/** 這天的日報引到哪幾個舊日子 */
export const quotedDays = (stops: readonly SeaPeriodStop[] | undefined): string[] => (stops ?? []).flatMap((s) => (s.links ?? []).flatMap((l) => (l.day ? [l.day] : [])))

const PART = '凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|深夜'
const WITH_COLON = new RegExp(`(?:(${PART})\\s*)?(?<![\\d:/T-])([01]?\\d|2[0-3])[:：]([0-5]\\d)(?![\\d:：])(?:\\s*([AP]M))?`, 'i')
const HOUR = new RegExp(`(?:${PART})\\s*(?:\\d{1,2}|[一二兩三四五六七八九十]{1,3})\\s*點半?`)
// 0730 這種四位數字也可能是距離、年份、頁數：後面接單位、前面是「第」「$」的不算
const FOUR = /(?<![\d.:/$#第共約-])([01]\d|2[0-3])([0-5]\d)(?![\d.:/-])(?!\s*(?:年|月|公|[a-z%]|步|元|塊|頁|號|次|個|人|件|筆|坪|字|張|台|臺|卡|大|萬|千|平|多|分|顆|枚|支|本|片|箱|組|級|段|版|戶|棵|篇|集|則|題|點))/gi
/** 那個時段說得通的鐘點；下午不會是 1100，也不會是 2023 */
const SPAN: Record<string, [number, number]> = { 凌晨: [0, 6], 清晨: [3, 8], 早上: [4, 11], 上午: [5, 12], 中午: [11, 14], 下午: [12, 18], 傍晚: [16, 20], 晚上: [17, 23], 深夜: [0, 23] }
/** 晚上 2023 可能是年份：接著說到、出門這類字才當時間 */
const YEARISH = /^20[0-3]\d$/, DOING = /^\s*(?:到|準|就|才|出|回|開始|起|睡|集合|結束|下班|抵)/
const DATED = /\d{4}\s*[-/.年]\s*\d{1,2}\s*[-/.月]\s*\d{1,2}/
/** 一行裡寫到的時間。0730 這種四位數字可能是日期、編號，要前面說過是早上還是下午、鐘點也對得上才算 */
export function clockOf(line: string): string {
  const c = WITH_COLON.exec(line); if (c && DATED.test(line.slice(0, c.index))) return '' // 前面寫著日期的是排定、到期的時間，不是這一天的
  if (c) return `${c[1] ? `${c[1]} ` : ''}${c[2]!.padStart(2, '0')}:${c[3]}${c[4] ? ` ${c[4].toUpperCase()}` : ''}`
  const h = HOUR.exec(line); if (h) return h[0].replace(/\s+/g, '')
  for (const f of line.matchAll(FOUR)) {
    const part = [...line.slice(0, f.index).matchAll(new RegExp(PART, 'g'))].pop()?.[0], span = part && SPAN[part], n = +f[1]!
    if (span && n >= span[0] && n <= span[1] && !(YEARISH.test(f[0]) && !DOING.test(line.slice(f.index + 4)))) return `${f[1]}:${f[2]}`
  }
  return ''
}

const ONLY_CLOCK = new RegExp(`^(?:(?:${PART})\\s*)?\\d{1,2}[:：]\\d{2}(?:\\s*[AP]M)?$`, 'i')
const PROP = /^・?(?:頻率|狀態|到期日|下次執行日期)\s*[:：]\s*$/
const JUNK = /^(?:・\s*)?(?:〔OneNote 圖片.*〕|<iframe.*|（當時附了.*）|（這天寫得太長.*）)$/

/** 他當時寫的一行一行：單獨一行的時間標到下一行上面；流水欄位與看不到的圖不算一行 */
function ownRows(stops: readonly SeaPeriodStop[]): SameDayRow[] {
  const out: SameDayRow[] = []; let at = '', skip = false
  const flush = () => { if (at) out.push({ cap: '', t: at }); at = '' }
  for (const raw of stops.flatMap((s) => [s.title, ...s.say])) {
    const t = raw.trim()
    if (PROP.test(t)) { skip = true; continue }
    if (skip && t.startsWith('・')) continue
    skip = false
    if (!t || JUNK.test(t)) continue
    if (ONLY_CLOCK.test(t)) { if (at !== clockOf(t)) flush(); at = clockOf(t); continue }
    out.push({ cap: at || clockOf(t), t }); at = ''
  }
  flush(); return out
}

/** 一天 → 並排時看的幾行。AI 寫的不放；日報只放那天的時刻，不放評論 */
export function sameDayText(p: Pick<SeaPeriodItem, 'stops' | 'title' | 'summary'>, max = MAX_ROWS): SameDayText {
  const S = p.stops ?? [], of = (re: RegExp) => S.filter((s) => re.test(s.id))
  const cut = (kind: SameDayText['kind'], rows: SameDayRow[]): SameDayText => ({ kind, rows: rows.slice(0, max), left: Math.max(0, rows.length - max) })
  const own = S.filter((s) => s.own && s.chapter !== '當天 AI 寫的')
  if (own.length) return cut('own', ownRows(own))
  const slot = (s: string, text: string) => { const c = clockOf(text); return !c ? s : c.startsWith(s) ? c : `${s} ${c}` }
  const mo = of(/^mo-\d+$/)
  if (mo.length) return cut('report', mo.map((s) => { const more = pickBriefSentences(s.say, 1)[0] ?? ''; return { cap: slot(s.chapter, `${s.title} ${more}`), t: s.title, ...(more ? { more } : {}) } }))
  const old = of(/^slot-\d+$/)
  if (old.length) return cut('report', old.map((s) => { const t = pickBriefSentences(s.say, 1)[0] ?? s.title; return { cap: slot(s.title.split('・')[0]!, t), t } }))
  const noted = of(/^noted-\d+$/)
  if (noted.length) return cut('noted', noted.map((s) => { const t = s.say[0] ?? s.title; return { cap: clockOf(t), t } }))
  const t = pickBriefSentences([p.summary || p.title], 2)
  return t.length ? cut('report', t.map((x) => ({ cap: '', t: x }))) : { kind: 'none', rows: [], left: 0 }
}
