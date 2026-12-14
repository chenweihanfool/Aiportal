import { describe, expect, it } from 'vitest'
import { THEME_KEY, THEME_MODES, applyThemeMode, isThemeMode, readThemeMode, writeThemeMode, type ThemeStore } from './themeMode'

const memStore = (init: Record<string, string> = {}): ThemeStore & { data: Record<string, string> } => {
  const data = { ...init }
  return { data, getItem: (k) => (k in data ? data[k]! : null), setItem: (k, v) => { data[k] = v } }
}
const boom: ThemeStore = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }

describe('themeMode（只留暗色）', () => {
  it('僅支援 dark 模式', () => {
    expect(THEME_MODES).toEqual(['dark'])
    expect(isThemeMode('dark')).toBe(true)
    expect(isThemeMode('light')).toBe(false)
    expect(isThemeMode('system')).toBe(false)
    expect(isThemeMode(undefined)).toBe(false)
  })
  it('任何 store 狀態一律回 dark', () => {
    expect(readThemeMode(memStore())).toBe('dark')
    expect(readThemeMode(memStore({ [THEME_KEY]: 'light' }))).toBe('dark')
    expect(readThemeMode(memStore({ [THEME_KEY]: 'system' }))).toBe('dark')
    expect(readThemeMode(boom)).toBe('dark')
    expect(readThemeMode(null)).toBe('dark')
  })
  it('寫入一律存 dark；壞掉的 store 不炸、回 false', () => {
    const s = memStore()
    expect(writeThemeMode(s, 'dark')).toBe(true)
    expect(s.data['hm-theme']).toBe('dark')
    expect(writeThemeMode(boom, 'dark')).toBe(false)
    expect(writeThemeMode(null, 'dark')).toBe(false)
  })
  it('applyThemeMode 一律設 data-theme="dark"', () => {
    const root = { dataset: {} as Record<string, string | undefined> }
    applyThemeMode(root, 'dark')
    expect(root.dataset.theme).toBe('dark')
    expect(() => applyThemeMode(null, 'dark')).not.toThrow()
  })
})
