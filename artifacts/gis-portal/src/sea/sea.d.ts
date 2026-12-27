// sea.js（引擎）的形狀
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
  /** 這個網址是不是還在海上 */
  owns(hash: string): boolean
  /** 引擎自己換了網址（pushState 不會觸發 hashchange） */
  onRoute(hash: string): void
  /** 取一張遊記照片 */
  loadPhoto(url: string): Promise<ImageBitmap>
  /** 下載或開啟檔案；失敗回中文原因，成功回 null */
  openFile(f: SeaFile): Promise<string | null>
  /** 這一件有完整內容頁的話，給連結文字與網址 */
  fullPage(t: SeaThing): { text: string; hash: string } | null
  go(hash: string): void
  searchAll(q: string): void
  /** 點進單期時才抓報告詳情；force=true 表示按「再試一次」重抓 */
  loadPeriodDetail?(level: TimeLevel, periodId: string, force?: boolean): void
  /** 念頭相關操作（人生觀提案 ✓／✕、可能的想法收下／不要、編織確認／否決）；成功回 null，失敗回白話原因 */
  /** 判過的紀錄：引擎重掛時還在，不會變回沒判 */
  mindActed?: Map<string, unknown>
  mindAct?(kind: 'proposal' | 'maybe' | 'weave' | 'claim', id: string, yes: boolean | null): Promise<string | null>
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
  /** 點進單期抓到（或失敗）時增補支流各站或更新錯誤狀態 */
  patchPeriodDetail(level: TimeLevel, periodId: string, item: SeaPeriodItem): void
}
export function mountSea(root: HTMLElement, env: SeaEnv): SeaApi
