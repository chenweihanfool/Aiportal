// sea.js（引擎）的形狀
import type { SeaActKind } from './seaApi'
import type { ClaimHow, GoalHow, TalkState, Talking } from './seaActs'
import type { SeaFound, SeaHitDoc } from './seaFindData'
import type { SeaReportFile, SeaThings } from './seaThingData'
import type { SeaTower, TowerOil } from './seaTowerData'
import type { SeaBody, SeaBond, SeaFile, SeaHeart, SeaIdea, SeaLife, SeaMaybe, SeaMoney, SeaMove, SeaNudge, SeaPeriodItem, SeaPeriodStop, SeaPlan, SeaPeriods, SeaReport, SeaReturn, SeaTaiwan, SeaWorldData, TimeLevel } from './seaData'
export type { SeaBody, SeaBond, SeaHeart, SeaIdea, SeaMaybe, SeaMoney, SeaMove, SeaNudge, SeaPeriodItem, SeaPeriodStop, SeaPlan, SeaPeriods, SeaReport, SeaReturn, SeaTaiwan, TimeLevel }
export interface SeaThing {
  place: string
  id: string
  d?: string
  star?: boolean
  reef?: boolean
  bird?: boolean
  trip?: { id: string }
  periodLevel?: TimeLevel
  periodId?: string
  stopIdx?: number
  aheadKind?: 'task' | 'event' | 'done' | 'report'
  raw: { id: string }
}
export interface SeaEnv {
  world: SeaWorldData
  life: SeaLife
  /** 東西與地方；重掛時手上已有就直接帶進去 */
  things?: SeaThings | null
  /** 一件事當時怎麼寫的（點到才抓） */
  loadSay?(eventId: string): Promise<string>
  /** 這個網址是不是還在海上 */
  owns(hash: string): boolean
  /** 引擎自己換了網址（pushState 不會觸發 hashchange） */
  onRoute(hash: string): void
  /** 取一張遊記照片 */
  loadPhoto(url: string): Promise<ImageBitmap>
  /** 下載或開啟檔案；失敗回中文原因，成功回 null */
  openFile(f: SeaFile): Promise<string | null>
  /** 來源的全文；有原檔的話一起說在哪 */
  loadSource?(id: string): Promise<{ text: string; raw?: string; name?: string }>
  /** 搜尋到的那一件的全文 */
  loadHit(x: SeaHitDoc): Promise<string>
  loadReport(r: SeaReportFile): Promise<{ html: string }>
  search(q: string): Promise<SeaFound>
  // 以下寫入類：null＝存好了，字串＝沒存成的原因
  claimAct?(topicId: string, claimId: string | undefined, how: ClaimHow, text?: string): Promise<string | null>
  goalAct?(code: string, how: GoalHow, arg?: string): Promise<{ err: string | null; code?: string }>
  setRepoDomain?(repo: string, domain: string): Promise<string | null>
  backup?(): Promise<string | null>
  refreshOil?(id: string): Promise<TowerOil | null>
  /** 說一句；回話一有變就叫 on */
  hermes(text: string, on: (s: TalkState) => void): Promise<Talking>
  talk: { say: string; fresh(): Promise<string | null>; restart(): Promise<string | null> }
  /** 點進單期時才抓報告詳情；force=true 表示按「再試一次」重抓 */
  loadPeriodDetail?(level: TimeLevel, periodId: string, force?: boolean): void
  /** 念頭相關操作（人生觀提案 ✓／✕、可能的想法收下／不要、編織確認／否決）；成功回 null，失敗回白話原因 */
  /** 判過的紀錄：引擎重掛時還在，不會變回沒判 */
  mindActed?: Map<string, unknown>
  mindAct?(kind: SeaActKind, id: string, yes: boolean | null): Promise<string | null>
  onError(e: unknown): void
  /** 畫布失效（顯示卡重置），要整個重掛 */
  onLost(): void
}
export interface SeaApi {
  pause(): void
  resume(): void
  destroy(): void
  focusSearch(): void
  /** 背景抓到列表或甘特圖時增補進場景，不重建、不閃、不彈鏡頭 */
  patchTimeData(patch: { periods?: SeaPeriods; plan?: SeaPlan | null; listsReady?: boolean }): void
  /** 背景抓到案件、做法內容、往來、報告、年輪、目標時補進場景 */
  patchThings(things: SeaThings): void
  /** 燈塔的資料到了，或過一會兒更新 */
  patchTower(tower: SeaTower): void
  /** 點進單期抓到（或失敗）時增補支流各站或更新錯誤狀態 */
  patchPeriodDetail(level: TimeLevel, periodId: string, item: SeaPeriodItem): void
}
export function mountSea(root: HTMLElement, env: SeaEnv): SeaApi
