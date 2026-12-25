// sea.js（引擎）的形狀
import type { SeaFile, SeaLife, SeaPeriodItem, SeaPeriodStop, SeaPlan, SeaPeriods, SeaWorldData, TimeLevel } from './seaData'
export type { SeaPeriodItem, SeaPeriodStop, SeaPlan, SeaPeriods, TimeLevel }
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
  aheadKind?: 'task' | 'event' | 'done'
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
  onError(e: unknown): void
  /** 畫布失效（顯示卡重置），要整個重掛 */
  onLost(): void
}
export interface SeaApi { pause(): void; resume(): void; destroy(): void; focusSearch(): void }
export function mountSea(root: HTMLElement, env: SeaEnv): SeaApi
