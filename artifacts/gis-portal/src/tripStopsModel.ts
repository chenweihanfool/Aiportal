// 遊記的一站一站（6.7.0）：把日記條目變成「幾點、在哪、當時說了什麼、哪些相片」。純文字處理，不碰畫面。
// 日記是 HERMES 整理的，字很多；真正耐看的是使用者當下那句原話與相片，其餘留在完整紀錄。
import type { FoodPhoto } from './foodMap'
import type { Trip } from './tripsApi'

export interface TripStop {
  date: string
  /** 出發日算起第幾天 */
  day: number
  time: string
  /** 清乾淨的標題 */
  title: string
  /** 使用者當時的原話；太短、只是重複地名的不算 */
  quote?: string
  photos: readonly FoodPhoto[]
}

/** 旅行那幾天日記裡的公事與系統紀錄，不是旅途的一站；密碼類的不拿出來展示 */
const NOT_TRIP = /工作日記|入口網|管線|圖譜|控制頻道|金鑰|密碼|保險箱|請假|取消|口袋名單|法律|座談|YouTube|Gmail|Tavily|\b(?:API|MCP|CLI|skill|workflow)\b/i
/** 原話常在內文，標題看不出來：提到這些就不拿出來展示，那一站改寫標題 */
const SECRET = /密碼|金鑰|保險箱|驗證碼|帳號|口令|password|passcode|\bPIN\b/i
/** 沒寫地名也看得出是出門的事 */
const OUT = /逛|吃|餐|夜市|飯店|入住|退房|車站|公車|高鐵|散步|景點|老街|海邊|步道/
const QUOTE = /使用者[^「\n]{0,24}「([^」\n]+)」/
const DAY_NO = '第\\s*[0-9０-９一二三四五六七八九十]+\\s*天'
const LONG_ENOUGH = 8

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function cleanTitle(first: string, trip: Pick<Trip, 'name' | 'area'>): string {
  let s = first.replace(/\*\*|`/g, '').replace(/^\d{4}-\d{2}-\d{2}\s*/, '')
  // 括號是補充說明（附照片、生活記錄、車位）；巢狀的從裡面往外拆
  for (let was = ''; was !== s;) { was = s; s = s.replace(/[（(][^（()）]*[）)]/g, '') }
  const names = [trip.name, trip.area].filter((x): x is string => !!x).map(esc).join('|')
  const parts = s.split(/\s*[—–]+\s*/).map((x) => x.trim()).filter(Boolean)
  const lead = new RegExp(`^(?:(?:${names || '(?!)'})\\s*)?(?:[一二兩三四五六七八九十]+天[一二兩三四五六七八九十]+夜\\s*)?(?:旅遊\\s*)?(?:${DAY_NO})?\\s*`)
  const told = parts.map((x, i) => (i === 0 ? x.replace(lead, '') : x))
  // 「台南旅遊第一站 — 西螺服務區」「生活記錄—…」：前半只是分類，留後半
  const label = /^(?:第[一二三四五六七八九十\d]+站|首日(?:上午|中午|下午|晚上|早餐|午餐|晚餐)?|住宿|生活[記紀]錄|早餐|午餐|晚餐)?$/
  const kept = told.filter((x, i) => !(i === 0 && told.length > 1 && label.test(x)) && !/^(?:用餐|停車)?[紀記]錄$/.test(x) && x !== '')
  return (kept.join('，') || s || first).trim()
}

export function tripStops(t: Trip): TripStop[] {
  const start = Date.parse(`${t.start}T00:00:00Z`), out: TripStop[] = []
  for (const d of t.days) {
    const day = Math.round((Date.parse(`${d.date}T00:00:00Z`) - start) / 86_400_000) + 1
    if (d.title && !SECRET.test(d.title)) out.push({ date: d.date, day, time: '', title: d.title, photos: [] })
    for (const e of d.entries) {
      const first = e.text.split('\n').find((l) => l.trim() !== '')?.trim() ?? ''
      if (NOT_TRIP.test(first) || SECRET.test(first)) continue
      const near = (!!t.area && e.text.includes(t.area)) || e.photos.length + e.photosPending > 0 || OUT.test(first)
      // 只有一句話的短條目是手寫的，不必過濾
      if (!near && e.text.trim().includes('\n')) continue
      const said = QUOTE.exec(e.text)?.[1]?.trim() ?? '', quote = [...said].length >= LONG_ENOUGH && !/https?:/.test(said) && !SECRET.test(said) ? said : null
      const title = cleanTitle(first, t)
      if (!title && !quote && e.photos.length === 0) continue
      out.push({ date: d.date, day, time: e.time, title, ...(quote ? { quote } : {}), photos: e.photos })
    }
  }
  return out
}
