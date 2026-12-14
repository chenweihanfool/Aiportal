import { describe, expect, it } from 'vitest'
import { axisKeyDirection, parseGoalCode, parseTenseRoute, stepZone, transitionKind, zoneOfHash, zoneToHash } from './timeRulerModel'

describe('zoneOfHash（刻度尺時態判斷）', () => {
  it('首頁與空 hash 對應 home', () => {
    expect(zoneOfHash('')).toBe('home')
    expect(zoneOfHash('#')).toBe('home')
    expect(zoneOfHash('#home')).toBe('home')
  })
  it('過去時態與既有深連結對應 past', () => {
    for (const h of ['#past', '#past/islands', '#view/V2', '#insight/INS-2026-12-01-a1b2c3d4', '#graph/timeline', '#graph/timeline/day/2026-12-10', '#dossier', '#dossier/case/a', '#thought', '#knowledge', '#knowledge/t1', '#year/2026']) {
      expect(zoneOfHash(h), h).toBe('past')
    }
  })
  it('此刻時態與既有深連結對應 present', () => {
    for (const h of ['#present', '#present/food', '#dim/fitness', '#trips', '#trips/t1', '#food', '#food/nearby']) {
      expect(zoneOfHash(h), h).toBe('present')
    }
  })
  it('未來時態與目標／想法深連結對應 future', () => {
    for (const h of ['#future', '#future/maybe', '#goal/G-01', '#ideas', '#ideas/IDEA-0001', '#ideas/maybe']) {
      expect(zoneOfHash(h), h).toBe('future')
    }
  })
  it('忽略 query string', () => {
    expect(zoneOfHash('#goal/G-02?from=home')).toBe('future')
  })
})

describe('stepZone 與 transitionKind 與 axisKeyDirection', () => {
  it('左右平移在端點停住', () => {
    expect(stepZone('home', -1)).toBe('past')
    expect(stepZone('past', -1)).toBe('past')
    expect(stepZone('home', 1)).toBe('present')
    expect(stepZone('present', 1)).toBe('future')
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
  it('解析時態與子分頁，非法分頁退回預設', () => {
    expect(parseTenseRoute('#past')).toEqual({ tense: 'past', tab: 'views' })
    expect(parseTenseRoute('#past/thought')).toEqual({ tense: 'past', tab: 'thought' })
    expect(parseTenseRoute('#past/reports')).toEqual({ tense: 'past', tab: 'reports' })
    expect(parseTenseRoute('#reports')).toEqual({ tense: 'past', tab: 'reports' })
    expect(zoneOfHash('#reports')).toBe('past')
    expect(parseTenseRoute('#past/unknown')).toEqual({ tense: 'past', tab: 'views' })
    expect(parseTenseRoute('#view/V3')).toEqual({ tense: 'past', tab: 'views' })
    expect(parseTenseRoute('#insight/i1')).toEqual({ tense: 'past', tab: 'islands' })
    expect(parseTenseRoute('#present/trips')).toEqual({ tense: 'present', tab: 'trips' })
    expect(parseTenseRoute('#future/maybe')).toEqual({ tense: 'future', tab: 'maybe' })
    expect(parseTenseRoute('#dossier')).toBeNull()
  })
  it('parseGoalCode', () => {
    expect(parseGoalCode('#goal/G-01')).toBe('G-01')
    expect(parseGoalCode('#goal/G-02?x=1')).toBe('G-02')
    expect(parseGoalCode('#goal/')).toBeNull()
    expect(parseGoalCode('#future')).toBeNull()
  })
})
