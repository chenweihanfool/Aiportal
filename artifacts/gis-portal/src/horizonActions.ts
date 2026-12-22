// 山海舞台與各頁共用的小動作（只發事件或跳頁，不抓資料）。
import type { MemItem } from './memoryModel'
import { goto } from './navBack'
import type { SearchHit, SearchResponse } from './omniSearchModel'
import { reportFileHref } from './statusAsideModel'

/** 頂欄的搜尋／⌘K 先問這裡（cancelable）；有人接手就不開浮層 */
export const SEA_OPEN = 'horizon-sea-open'
/** 要求外殼打開完整搜尋；detail＝帶過去的搜尋詞 */
export const OMNI_OPEN = 'omni-open'
export const openOmni = (q: string): void => { window.dispatchEvent(new CustomEvent(OMNI_OPEN, { detail: q })) }

export type Find = { state: 'idle' | 'loading' | 'error' } | { state: 'ok'; resp: SearchResponse; hits: SearchHit[] }

/** 報告是定稿的檔案，另開分頁；其他都進事情頁 */
export function openMemory(x: MemItem): void {
  if (x.file) window.open(reportFileHref(import.meta.env.BASE_URL ?? '/', x.file), '_blank', 'noopener,noreferrer')
  else if (x.href) goto(x.href)
}
