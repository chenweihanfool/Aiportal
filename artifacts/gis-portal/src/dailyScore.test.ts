import { readFileSync } from 'node:fs'
import type { Counts } from './milestones'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ACHIEVEMENT_WEIGHT, AI_WEIGHT, HALF_POINTS, IDEA_DONE_POINTS, INSIGHT_CAP, INSIGHT_DEEP_POINTS, NEW_PLACE_POINTS, RECONNECT_POINTS, SOCIAL_POINTS, TRIP_DAY_POINTS, WORK4_POINTS, WORK5_POINTS, WORKOUT_CAP, WORKOUT_POINTS, achievementPoints, achievementScore, dailyScore, dailyScoreLine } from './dailyScore'

const c = (tasks: number, ideasNew: number, ideasDone: number, life: Partial<Counts> = {}): Counts =>
  ({ tasks, ideasNew, ideasDone, social: 0, reconnect: 0, work4: 0, work5: 0, insight: 0, insightDeep: 0, newPlaces: 0, tripDay: 0, workout: 0, ...life })

describe('前後端公式一致', () => {
  it('常數與 api-server lib/dailyScore.ts 相同', () => {
    const src = readFileSync(resolve(__dirname, '../../api-server/src/lib/dailyScore.ts'), 'utf8')
    for (const [name, v] of Object.entries({ ACHIEVEMENT_WEIGHT, AI_WEIGHT, IDEA_DONE_POINTS, HALF_POINTS, SOCIAL_POINTS, NEW_PLACE_POINTS, TRIP_DAY_POINTS, WORKOUT_POINTS, WORKOUT_CAP, WORK4_POINTS, WORK5_POINTS, INSIGHT_DEEP_POINTS, INSIGHT_CAP, RECONNECT_POINTS })) {
      expect(src, name).toContain(`export const ${name} = ${v};`)
    }
  })
})

describe('成果分（遞減曲線）', () => {
  it('想法實行算 2 點；3 點 50、6 點 75、0 點 0', () => {
    expect(achievementPoints(c(4, 1, 1))).toBe(7)
    expect([0, 1, 3, 6, 9].map(achievementScore)).toEqual([0, 21, 50, 75, 88])
  })
  it('生活面向：核心圈相處 2（人數再多仍 2）、新店每間 1、旅行 2、運動每項 1 上限 4', () => {
    expect(achievementPoints(c(0, 0, 0, { social: 1 }))).toBe(2)
    expect(achievementPoints(c(0, 0, 0, { social: 3 }))).toBe(2)
    expect(achievementPoints(c(0, 0, 0, { newPlaces: 2 }))).toBe(2)
    expect(achievementPoints(c(0, 0, 0, { tripDay: 1 }))).toBe(2)
    expect([1, 2, 5].map((n) => achievementPoints(c(0, 0, 0, { workout: n })))).toEqual([1, 2, 4])
    // 旅行日陪家人吃新店：5 點 → 成果 69，不再是 0
    expect(achievementScore(achievementPoints(c(0, 0, 0, { social: 1, tripDay: 1, newPlaces: 1 })))).toBe(69)
  })
  it('E1：4★ 作品 2、5★ 3；心得 1、修正／推翻 2 一天最多 4；久違重聯 2（一天一次）', () => {
    expect(achievementPoints(c(0, 0, 0, { work4: 1 }))).toBe(2)
    expect(achievementPoints(c(0, 0, 0, { work5: 1 }))).toBe(3)
    expect(achievementPoints(c(0, 0, 0, { work4: 1, work5: 1 }))).toBe(5)
    expect([1, 3, 6].map((n) => achievementPoints(c(0, 0, 0, { insight: n })))).toEqual([1, 3, 4])
    expect(achievementPoints(c(0, 0, 0, { insightDeep: 1 }))).toBe(2)
    expect(achievementPoints(c(0, 0, 0, { insight: 1, insightDeep: 2 }))).toBe(4)
    expect(achievementPoints(c(0, 0, 0, { reconnect: 1 }))).toBe(2)
    expect(achievementPoints(c(0, 0, 0, { reconnect: 3 }))).toBe(2)
  })
  it('說明文字含核心圈相處、久違重聯、好作品、心得', () => {
    expect(dailyScoreLine(dailyScore(null, c(0, 0, 0, { social: 2, reconnect: 1, work4: 1, work5: 1, insight: 1, insightDeep: 1 }))!)).toContain('核心圈相處 2 位・久違重聯 1 位・好作品 2 部・心得 2 則')
  })
  it('做越多越高、不會超過 100', () => {
    expect(achievementScore(30)).toBeLessThanOrEqual(100)
    expect(achievementScore(12)).toBeGreaterThan(achievementScore(9))
  })
})

describe('dailyScore', () => {
  it('兩邊都有：0.8×成果＋0.2×AI', () => {
    // 4 任務＋1 新想法＝5 點 → 成果 69；0.8×69＋0.2×60＝67.2
    expect(dailyScore(60, c(4, 1, 0))).toMatchObject({ total: 67, achievement: 69, points: 5, ai: 60 })
  })
  it('只有一邊就用那一邊；都沒有＝null', () => {
    expect(dailyScore(null, c(3, 0, 0))?.total).toBe(50)
    expect(dailyScore(70, null)?.total).toBe(70)
    expect(dailyScore(undefined, null)).toBeNull()
    expect(dailyScore(Number.NaN, null)).toBeNull()
  })
  it('沒成果的日子 AI 再高也只有 20 分', () => {
    expect(dailyScore(100, c(0, 0, 0))?.total).toBe(20)
  })
  it('說明文字', () => {
    expect(dailyScoreLine(dailyScore(60, c(4, 1, 0))!)).toBe('67＝成果 69×80%＋AI 60×20%（任務 4・新想法 1・實行 0）')
    expect(dailyScoreLine(dailyScore(null, c(3, 0, 0))!)).toContain('沒有 AI 自評')
    expect(dailyScoreLine(dailyScore(70, null)!)).toBe('70＝AI 自評（成果資料讀不到）')
    expect(dailyScoreLine(dailyScore(null, c(0, 0, 0, { social: 1, workout: 1 }))!)).toContain('（任務 0・新想法 0・實行 0・核心圈相處 1 位・運動 1 項）')
  })
})
