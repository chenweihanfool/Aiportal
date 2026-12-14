// 主題模式（5.0.0 MERIDIAN）：只留暗色主題；保留純函式介面與 localStorage 清理相容，避免舊呼叫端爆掉。

export const THEME_KEY = 'hm-theme'
export type ThemeMode = 'dark'
export const THEME_MODES: readonly ThemeMode[] = ['dark'] as const
export const THEME_LABEL: Record<ThemeMode, string> = { dark: '深' }

export interface ThemeStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface ThemeRoot {
  dataset: Record<string, string | undefined>
}

export function isThemeMode(v: unknown): v is ThemeMode {
  return v === 'dark'
}

/** 5.0.0 只留暗色：無論 store 內容為何一律回 'dark' */
export function readThemeMode(_store: ThemeStore | null | undefined): ThemeMode {
  return 'dark'
}

/** 寫入暗色設定；壞掉的 store 不炸、回 false */
export function writeThemeMode(store: ThemeStore | null | undefined, _mode: ThemeMode = 'dark'): boolean {
  try {
    if (!store) return false
    store.setItem(THEME_KEY, 'dark')
    return true
  } catch {
    return false
  }
}

/** 套用到 <html>：固定暗色 data-theme="dark" */
export function applyThemeMode(root: ThemeRoot | null | undefined, _mode: ThemeMode = 'dark'): void {
  if (!root) return
  root.dataset.theme = 'dark'
}

/** 取瀏覽器的 localStorage；取用本身會丟例外時回 null */
export function browserThemeStore(): ThemeStore | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}
