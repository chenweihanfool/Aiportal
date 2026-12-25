// 面向場景（6.3.0）的共同型別。每個面向是一個 Story：有哪些東西、那一天各自在哪、點了要說什麼；引擎（scene.ts）只管畫與手勢。
import type { IconKey } from './icons'
import type { Land } from './land'
import type { Origin } from './around'
import type { TripStop } from '../tripStopsModel'

/** 場景的時間軸跟首頁同一條：0＝89 天前、89＝今天 */
export const LAST = 89
/** body＝站在海裡的石像、map＝海上的台灣 */
export type SceneKind = 'sea' | 'ridge' | 'sky' | 'body' | 'map'
/** 燈籠、船、島、石柱、燈塔；star＝只有標籤，星點另外畫；carve＝刻在山壁上的光；part＝石像的一塊肌肉；spot＝島上的一盞燈；bottle＝瓶中信 */
export type Shape = 'lantern' | 'boat' | 'isle' | 'stone' | 'tower' | 'star' | 'carve' | 'part' | 'spot' | 'bottle'

/** 燈紙、船帆、島上或石柱上的一格畫面：一件真的發生過的事 */
export interface Cell { icon: IconKey | null; text: string; foot?: string; strong: boolean }
export interface Thing { id: string; name: string; shape: Shape; cells: readonly Cell[]; /** 島的地形 */ land?: Land }

/** 某一天某個東西的樣子 */
export interface Put {
  x: number; y: number; z: number; s: number
  /** 亮度 0～1.2；ember 0＝暖黃、1＝暗紅（太久了、過期了）；fog 0～1＝還沒發生，在霧裡 */
  lit: number; ember?: number; fog?: number; tilt?: number; tall?: number
  /** 從第幾格開始看得到（之前的還沒發生）與看得到幾格 */
  first: number; n: number
  sub: string; late?: boolean
  /** 標籤離中心多高、靠近看時鏡頭多遠 */
  top?: number; zoom?: number
  /** 靠近看時讓到畫面左邊多少（預設 0.115），右邊留給相片 */
  aside?: number
}
export interface Ctx { day: number; narrow: boolean; chip: string | null; sel: number | null; at: number; pull: number | null; /** 正在找的字 */ look?: string }
/** hTo、links＝那句話說的是哪個東西的第幾格，點了就靠過去看它；links 接起來就是 p */
export interface Say { h: string; p: string; hTo?: Spot; links?: ReadonlyArray<{ text: string; to: Spot }> }
/** [東西, 從看得到的第一格算起第幾格] */
export type Spot = readonly [number, number]
export interface CardRow { text: string; foot?: string; dim?: boolean; /** 第幾天（0～89）。整排都有的時候畫成時間軸上的光點，不列清單 */ ix?: number }
export interface CardView { /** 遊記：整趟的每一站與現在走到第幾站（0＝封面，1 起算是第一站） */ trip?: { stops: readonly TripStop[]; at: number }; title: string; state: string; now?: string; nowSub?: string; /** 這一件的一句話與細節 */ say?: string; facts?: readonly CardRow[]; /** 那個地方的相片 */ photo?: string; rows: readonly CardRow[]; /** 往前、往後翻的按鈕字 */ turn?: readonly [string, string] | false; link?: CardLink; /** 其他去處 */ links?: readonly CardLink[] }
/** ask＝打開跟 HERMES 的對話，這句先寫好 */
export interface CardLink { label: string; hash?: string; href?: string; ask?: string; /** 場景自己的動作：重新定位、站到別的地方看、下載範本（arg＝地區或範本編號、name＝存檔名） */ act?: 'locate' | 'stand' | 'download'; arg?: string; name?: string }
export interface Star { x: number; y: number; z: number; size: number; lit: number; cool: number; /** 這顆星是誰：點到它就打開它；沒有＝點不到（被篩掉的） */ of?: Spot }
export interface SkyNote { id: number; text: string; x: number; y: number; z: number; /** 還沒去：冷光 */ cold?: boolean }

export interface Story {
  scene: SceneKind
  things: readonly Thing[]
  chips: ReadonlyArray<{ key: string; label: string; icon: IconKey | null }>
  put: (i: number, c: Ctx) => Put | null
  /** 這個分類在第幾格（從看得到的第一格算起）；-1＝沒有 */
  inChip: (i: number, chip: string, day: number) => number
  say: (c: Ctx) => Say
  card: (i: number, at: number, day: number) => CardView
  /** 那天發生什麼；空字串＝沒有 */
  note: (day: number) => string
  /** 那句話說的是誰 */
  noteTo?: (day: number) => Spot | null
  hint: string
  turnHint: string
  /** cells＝翻同一個東西的每一格；things＝換下一個東西 */
  turn: 'cells' | 'things'
  /** 翻完這個東西的最後一格，就走到下一個東西（航線圖） */
  flow?: boolean
  /** 同一件事裡還有誰：[東西, 第幾格] */
  mates?: (i: number, at: number, day: number) => ReadonlyArray<[number, number]>
  canPull?: (i: number, day: number) => boolean
  /** 海有多不平靜 0～1 */
  rough?: (c: Ctx) => number
  /** 燈塔的光轉多快 0～1；沒有＝沒有光束 */
  beam?: (day: number) => number
  /** ridge：每道山稜的高度與那天有沒有練（90 天） */
  ridges?: ReadonlyArray<{ height: readonly number[]; ember: readonly number[]; /** 刻在山壁上的每一次：第幾天、哪個東西的第幾格 */ marks?: ReadonlyArray<{ day: number; thing: number; cell: number }> }>
  /** sky：星點、連線、浮在星旁的字 */
  sky?: (c: Ctx) => { stars: readonly Star[]; lines: ReadonlyArray<[number, number]>; notes: readonly SkyNote[] }
  /** body：石像要轉到哪個角度（弧度，0＝正面） */
  face?: (c: Ctx) => number
  /** 同一批東西的另一種看法（玩樂：在哪裡） */
  map?: Story
  /** 同一頁的幾種看法，第一個就是自己 */
  views?: ReadonlyArray<{ key: string; label: string; story: Story }>
  /** 一開始看哪一種看法 */
  viewAt?: number
  /** 底下那條線不是近九十天時：有幾格、一開始停在哪格、每格叫什麼（年度回顧走一年、架構走八站、附近看走多遠） */
  axis?: { n: number; home: number; label: (i: number) => string; end: string; /** 回到一開始那格的按鈕字 */ back: string; play: string; aria: string }
  /** 站到某一區時的位置 */
  stand?: (area: string) => Origin | null
  /** 找東西：words＝點了就找的字；hit＝符不符合；reach＝要走到第幾格才看得到全部符合的 */
  search?: { placeholder: string; words: readonly string[]; hit: (i: number, look: string) => boolean; reach: (look: string) => number | null }
  /** 大數字後面的字、退回全景的按鈕字 */
  unit?: string
  wide?: string
  find?: (name: string) => [number, number] | null
  /** 左上角的大數字：不是面向分數的場景（想法庫）自己給 */
  count?: (day: number, look?: string, chip?: string | null) => number | null
  /** 編號 → 標題，給返回鈕用 */
  nameOf?: (id: string) => string | undefined
  /** 沒有東西可畫時說的話 */
  empty: string
}

/** 一個場景頁最少要給的；其餘用預設 */
export const room = (s: Partial<Story> & Pick<Story, 'things' | 'put' | 'say' | 'card' | 'hint' | 'empty'>): Story => ({ scene: 'sea', chips: [], inChip: () => -1, note: () => '', turnHint: '左右拖動，換下一面', turn: 'cells', rough: () => 0.18, ...s })
/** 編號裡帶的日期（INS-2026-11-02-…） */
export const idDay = (id: string, today: string): number | null => { const m = /\d{4}-\d{2}-\d{2}/.exec(id); return m ? dayIx(m[0], today) : null }

export const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x))
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k
/** 0～1 的固定亂數：同一個東西每次都在同一個地方 */
export const hash = (s: string): number => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
const DAY_MS = 86_400_000
/** 日期 → 時間軸第幾格（89 天以前是負的、未來大於 89） */
export const dayIx = (date: string, today: string): number => LAST - Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date.slice(0, 10)}T00:00:00Z`)) / DAY_MS)
export const isoAt = (ix: number, today: string): string => new Date(Date.parse(`${today}T00:00:00Z`) + (ix - LAST) * DAY_MS).toISOString().slice(0, 10)
export const md = (iso: string): string => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`
export const sayMd = (iso: string): string => `${Number(iso.slice(5, 7))} 月 ${Number(iso.slice(8, 10))} 日`
/** 不是今年的就把年份寫出來 */
export const sayYmd = (iso: string, today: string): string => (iso.slice(0, 4) === today.slice(0, 4) ? sayMd(iso) : `${iso.slice(0, 4)} 年 ${sayMd(iso)}`)
export const ymd = (iso: string, today: string): string => (iso.slice(0, 4) === today.slice(0, 4) ? md(iso) : `${iso.slice(0, 4)}/${md(iso)}`)
export const ago = (d: number): string => (d < 1 ? '今天' : `${Math.round(d)} 天前`)
export const cut = (s: string, n: number): string => { const a = [...s.trim()]; return a.length <= n ? a.join('') : `${a.slice(0, n - 1).join('')}…` }
/** 名字不要被斷成兩行（中間夾不可斷的零寬字元） */
export const keep = (s: string): string => ([...s].length <= 12 ? [...s].join('\u2060') : s)
/** 海上的左右位置：a＝-1～1。寬螢幕整體偏右，左上角留給標題 */
export const seaX = (a: number, D: number, narrow: boolean): number => (narrow ? a * 0.185 : 0.165 + a * 0.375) * (D + 6.2)
/** 第 j 個（共 n 個）平均攤開在 -1～1，相鄰名次不排在一起 */
export const spread = (j: number, n: number): number => {
  if (n <= 1) return 0
  let step = Math.max(1, Math.round(n * 0.382)); const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
  while (gcd(step, n) !== 1) step++
  return (((j * step + (n >> 1)) % n) / (n - 1)) * 2 - 1
}
/** 擠在一起的互相讓開；第 0 個（中間那個）不動 */
export function settle(all: Array<[number, number]>, gap: number): void {
  for (let k = 0; k < 60; k++) for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const dx = all[j]![0] - all[i]![0] || 0.01 * (j - i), dz = (all[j]![1] - all[i]![1] || 0.01) * 0.8, d = Math.hypot(dx, dz), push = gap - d
    if (push <= 0) continue
    const w = i === 0 ? 0 : 0.5, ux = (dx / d) * push, uz = (dz / d) * push
    all[i]![0] -= ux * w; all[i]![1] -= uz * w; all[j]![0] += ux * (1 - w); all[j]![1] += uz * (1 - w)
  }
}
