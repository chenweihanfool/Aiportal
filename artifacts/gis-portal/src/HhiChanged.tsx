// 寫入成功（登記作品、互動、想玩清單、核心圈標記、退休模式）後，要讓首頁幸福值當次更新：
// App 層提供「重抓 /api/dashboard」的函式，下層元件用 useHhiChanged() 取得；沒有 Provider 時是空函式（測試與獨立使用）。
import { createContext, useContext } from 'react'

export const HhiChangedContext = createContext<() => void>(() => { /* 沒有 Provider：什麼都不做 */ })

export const useHhiChanged = (): (() => void) => useContext(HhiChangedContext)
