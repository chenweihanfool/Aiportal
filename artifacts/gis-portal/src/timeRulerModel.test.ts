import { describe, expect, it } from 'vitest'
import { axisKeyDirection, parseGoalCode, parseStage, parseTenseRoute, stepZone, transitionKind, zoneOfHash, zoneToHash } from './timeRulerModel'

describe('zoneOfHash（刻度尺時態判斷）', () => {
  it('首頁與空 hash 對應 home', () => {
    expect(zoneOfHash('')).toBe('home')
    expect(zoneOfHash('#')).toBe('home')
    expect(zoneOfHash('#home')).toBe('home')
  })
  it('過去時態與既有深連結對應 past', () => {
    for (const h of ['#past', '#past/islands', '#past/unknown', '#thing/case/a', '#repos', '#reports', '#insight/INS-2026-12-01-a1b2c3d4', '#graph/timeline', '#graph/timeline/day/2026-12-10', '#dossier', '#dossier/case/a', '#knowledge', '#knowledge/t1']) {
      expect(zoneOfHash(h), h).toBe('past')
    }
  })
  it('此刻時態與既有深連結對應 present', () => {
    for (const h of ['#present', '#present/food', '#dim/fitness', '#trips', '#trips/t1', '#food', '#food/nearby', '#year', '#year/2026']) {
      expect(zoneOfHash(h), h).toBe('present')
    }
  })
  it('未來時態與目標／想法深連結對應 future', () => {
    for (const h of ['#future', '#future/maybe', '#goal/G-01', '#ideas', '#ideas/IDEA-0001', '#ideas/maybe', '#view/V2', '#past/views', '#past/principles', '#past/thought', '#thought']) {
      expect(zoneOfHash(h), h).toBe('future')
    }
  })
  it('忽略 query string', () => {
    expect(zoneOfHash('#goal/G-02?from=home')).toBe('future')
  })
})

describe('stepZone 與 transitionKind 與 axisKeyDirection', () => {
  it('左右平移在端點停住', () => {
    expect(stepZone('home', -1)).toBe('home')
    expect(stepZone('home', 1)).toBe('present')
    expect(stepZone('present', 1)).toBe('past')
    expect(stepZone('past', 1)).toBe('future')
    expect(stepZone('future', 1)).toBe('future')
    expect(zoneToHash('home')).toBe('')
    expect(zoneToHash('future')).toBe('#future')
  })
  it('轉場方向感知', () => {
    expect(transitionKind('', '#future')).toBe('glide-right')
    expect(transitionKind('#future', '#past')).toBe('glide-left')
    expect(transitionKind('', '#goal/G-01')).toBe('glide-zoom')
    expect(transitionKind('#past', '#past/dossier')).toBe('glide-fade')
  })
  it('鍵盤 [ / ] 只在非輸入框且無修飾鍵時生效', () => {
    expect(axisKeyDirection({ key: '[', metaKey: false, ctrlKey: false, altKey: false }, 'BODY', false)).toBe(-1)
    expect(axisKeyDirection({ key: ']', metaKey: false, ctrlKey: false, altKey: false }, 'BUTTON', false)).toBe(1)
    expect(axisKeyDirection({ key: '[', metaKey: false, ctrlKey: false, altKey: false }, 'INPUT', false)).toBe(0)
    expect(axisKeyDirection({ key: ']', metaKey: false, ctrlKey: false, altKey: false }, 'TEXTAREA', false)).toBe(0)
    expect(axisKeyDirection({ key: ']', metaKey: true, ctrlKey: false, altKey: false }, 'BODY', false)).toBe(0)
    expect(axisKeyDirection({ key: '[', metaKey: false, ctrlKey: false, altKey: false }, 'DIV', true)).toBe(0)
  })
})

describe('parseTenseRoute 與 parseGoalCode', () => {
  it('完整內容分頁照舊網址，山海頁回 null', () => {
    for (const h of ['', '#past', '#past/unknown', '#present', '#present/dims', '#future', '#future/goals', '#goal/G-01', '#dim/calm']) expect(parseTenseRoute(h), h).toBeNull()
    expect(parseTenseRoute('#past/views')).toEqual({ tense: 'future', tab: 'views' })
    expect(parseTenseRoute('#past/thought')).toEqual({ tense: 'future', tab: 'thought' })
    expect(parseTenseRoute('#past/reports')).toEqual({ tense: 'past', tab: 'reports' })
    expect(parseTenseRoute('#reports')).toEqual({ tense: 'past', tab: 'reports' })
    expect(zoneOfHash('#reports')).toBe('past')
    expect(parseTenseRoute('#view/V3')).toEqual({ tense: 'future', tab: 'views' })
    expect(parseTenseRoute('#insight/i1')).toEqual({ tense: 'past', tab: 'islands' })
    expect(parseTenseRoute('#present/trips')).toEqual({ tense: 'present', tab: 'trips' })
    expect(parseTenseRoute('#future/maybe')).toEqual({ tense: 'future', tab: 'maybe' })
    expect(parseTenseRoute('#dossier')).toBeNull()
  })
  it('山海頁', () => {
    for (const h of ['', '#', '#home', '#亂打的']) expect(parseStage(h), h).toEqual({ page: 'home' })
    for (const h of ['#present', '#present/dims']) expect(parseStage(h), h).toEqual({ page: 'life', dim: null })
    expect(parseStage('#present/play')).toEqual({ page: 'life', dim: 'travel' })
    for (const h of ['#ideas', '#future/ideas']) expect(parseStage(h), h).toEqual({ page: 'life', dim: 'ideas' })
    expect(parseStage('#ideas/IDEA-0012')).toEqual({ page: 'life', dim: 'ideas', want: 'IDEA-0012' })
    expect(parseStage('#dim/calm')).toEqual({ page: 'life', dim: 'calm' })
    for (const h of ['#past', '#past/unknown', '#thing/', '#thing/case']) expect(parseStage(h), h).toEqual({ page: 'find' })
    for (const h of ['#future', '#future/goals']) expect(parseStage(h), h).toEqual({ page: 'way', code: null })
    expect(parseStage('#goal/G-02')).toEqual({ page: 'way', code: 'G-02' })
    expect(parseStage('#thing/case/' + encodeURIComponent('甲/乙 案'))).toEqual({ page: 'thing', kind: 'case', id: '甲/乙 案' })
    expect(parseStage('#thing/case/%E0%A4%A')).toEqual({ page: 'thing', kind: 'case', id: '%E0%A4%A' })
  })
  it('舊網址都還在：各自進到自己的場景', () => {
    const life = (dim: string, want?: string) => ({ page: 'life', dim, ...(want ? { want } : {}) })
    const map: Array<[string, unknown]> = [
      ['#past/views', life('views')], ['#view/V1', life('views', 'V1')], ['#past/principles', life('rules')], ['#past/principles/P2', life('rules', 'P2')], ['#past/thought', life('thought')], ['#thought', life('thought')],
      ['#future/maybe', life('maybe')], ['#ideas/maybe', life('maybe')], ['#ideas/maybe/X-0a1b2c3d', life('maybe', 'X-0a1b2c3d')], ['#past/islands', life('hearts')], ['#insight/i', life('hearts', 'i')],
      ['#past/reports', life('reports')], ['#reports', life('reports')], ['#knowledge', life('handbook')], ['#knowledge/t', life('topic', 't')], ['#knowledge/t/s/how', life('topic', 't')], ['#repos', life('repos')],
      ['#dossier', life('desk')], ['#past/dossier', life('desk')], ['#dossier/case/' + encodeURIComponent('甲/乙'), { page: 'thing', kind: 'case', id: '甲/乙' }],
      ['#trips', life('travel')], ['#trips/t', { page: 'thing', kind: 'trip', id: 't' }], ['#food', life('travel', 'map')], ['#present/food', life('travel', 'map')],
      ['#ideas/all', { page: 'find', kind: 'idea' }], ['#ideas/w/2026-11-16', { page: 'life', dim: 'ideas', date: '2026-11-16' }],
      ['#graph/timeline', life('day')], ['#past/timeline', life('day')], ['#past/timeline/day', life('day')], ['#past/timeline/week', life('tlWeek')], ['#past/timeline/week/2026-W52', life('tlWeek', '2026-W52')], ['#past/timeline/month/2026-11', life('tlMonth', '2026-11')], ['#past/timeline/quarter/2026-Q3', life('tlQuarter', '2026-Q3')], ['#past/timeline/year/2026', life('tlYear', '2026')], ['#graph/timeline/day/2026-12-01', life('day', '2026-12-01')], ['#past/timeline/day/2026-12-01', life('day', '2026-12-01')],
    ]
    for (const [h, want] of map) expect(parseStage(h), h).toEqual(want)
    for (const [h, want] of [['#year', life('year')], ['#year/2025', life('year', '2025')], ['#architecture', life('route')], ['#architecture/L2', life('route', 'L2')], ['#food/nearby', life('around')]] as const) expect(parseStage(h), h).toEqual(want)
    expect(parseStage('#year/1999')).toBeNull()
  })
  it('parseGoalCode', () => {
    expect(parseGoalCode('#goal/G-01')).toBe('G-01')
    expect(parseGoalCode('#goal/G-02?x=1')).toBe('G-02')
    expect(parseGoalCode('#goal/')).toBeNull()
    expect(parseGoalCode('#future')).toBeNull()
  })
})
