// 今日活動量（舊名每日評分；2026-11-29 起不再當另一個「分數」放在首頁，只留在時間軸與日報）：80% 當天成果＋20% AI 自評（日報 📊 段）。純函式；資料來自 milestones.ts 的 dailyIndex 與日報的 reportScore。
// 使用者 2026-10-30：「每日評分目前只讓AI自己打分數 應該改成 當天的成果 (完成任務 +新想法 +想法實行) * 80% + AI自己打分數 * 20%
// 這樣自己的努力才會反應比較多在分數上」；換算方式選「遞減曲線」。
//   成果點數＝完成任務＋新想法＋想法實行×2（把想法做出來比完成一般任務少見）＋見人×2（人數再多也只算一次）＋新店＋旅行×2＋運動每項×1（上限 4 點）
//   後四項是生活面向：見人、旅行一天算一次，新店每間算一次；旅行或陪家人的日子才不會偏低
//   使用者 2026-11-14 選定：見人卡片改算人數、列出見了誰，但評分不變（有見人那天仍 2 點）；運動改每項 1 點、上限 4（2 項＝2 點，與舊制同）
//   成果分＝100×(1−0.5^(點數÷3))：1 點 21、3 點 50、6 點 75、9 點 88，做越多越高但不會一下就滿分
// 2026-11-29（規格 §E1）：4★ 作品 2 點、5★ 3 點；心得 1、修正／推翻 2，一天最多 4；核心圈好好相處 2、久違重聯 2；一般見人 0（取代見人 2）。
// 日分修正已退場；後端 api-server lib/dailyScore.ts 有同一份公式（兩邊常數由 dailyScore.test.ts 比對）。
import type { Counts } from './milestones'

export const ACHIEVEMENT_WEIGHT = 0.8
export const AI_WEIGHT = 0.2
export const IDEA_DONE_POINTS = 2
export const SOCIAL_POINTS = 2
export const NEW_PLACE_POINTS = 1
export const TRIP_DAY_POINTS = 2
export const WORKOUT_POINTS = 1
/** 運動一天最多算幾點（使用者 2026-11-14 選 4） */
export const WORKOUT_CAP = 4
/** 幾點成果拿 50 分 */
export const HALF_POINTS = 3
export const WORK4_POINTS = 2
export const WORK5_POINTS = 3
export const INSIGHT_DEEP_POINTS = 2
/** 心得一天最多算幾點 */
export const INSIGHT_CAP = 4
export const RECONNECT_POINTS = 2

export function achievementPoints(c: Counts): number {
  return c.tasks + c.ideasNew + IDEA_DONE_POINTS * c.ideasDone
    + SOCIAL_POINTS * Math.min(1, c.social) + NEW_PLACE_POINTS * c.newPlaces + TRIP_DAY_POINTS * c.tripDay + WORKOUT_POINTS * Math.min(WORKOUT_CAP, c.workout)
    + RECONNECT_POINTS * Math.min(1, c.reconnect) + WORK4_POINTS * c.work4 + WORK5_POINTS * c.work5
    + Math.min(INSIGHT_CAP, c.insight + INSIGHT_DEEP_POINTS * c.insightDeep)
}

export function achievementScore(points: number): number {
  return Math.round(100 * (1 - 0.5 ** (Math.max(0, points) / HALF_POINTS)))
}

export interface DailyScore {
  total: number
  /** 成果分（0–100）；成果資料還沒載入＝null，總分只用 AI 自評 */
  achievement: number | null
  points: number | null
  counts: Counts | null
  /** AI 自評（日報 📊 段，0–100）；那天沒有日報分數＝null，總分只用成果分 */
  ai: number | null
}

/** 兩邊都有：0.8×成果＋0.2×AI；只有一邊就用那一邊；都沒有＝null */
export function dailyScore(ai: number | null | undefined, counts: Counts | null): DailyScore | null {
  const aiOk = typeof ai === 'number' && Number.isFinite(ai) ? ai : null
  const points = counts ? achievementPoints(counts) : null
  const achievement = points === null ? null : achievementScore(points)
  if (achievement === null && aiOk === null) return null
  const total = achievement === null ? aiOk! : aiOk === null ? achievement : ACHIEVEMENT_WEIGHT * achievement + AI_WEIGHT * aiOk
  return { total: Math.round(total), achievement, points, counts, ai: aiOk }
}

/** 生活項目裡有發生的部分：「核心圈相處 3 位・運動 2 項」；都沒有＝空字串 */
export function lifeDetail(c: Counts): string {
  return [['核心圈相處', c.social, '位'], ['久違重聯', c.reconnect, '位'], ['好作品', c.work4 + c.work5, '部'], ['心得', c.insight + c.insightDeep, '則'], ['新店', c.newPlaces, '間'], ['旅行', c.tripDay, '天'], ['運動', c.workout, '項']]
    .filter(([, n]) => Number(n) > 0).map(([label, n, unit]) => `${label} ${n} ${unit}`).join('・')
}

/** 一行說明（今日活動量）：「72＝成果 75×80%＋AI 60×20%（任務 3・新想法 1・實行 1・見人 1）」 */
export function dailyScoreLine(s: DailyScore): string {
  const c = s.counts
  const life = c ? lifeDetail(c) : ''
  const detail = c ? `（任務 ${c.tasks}・新想法 ${c.ideasNew}・實行 ${c.ideasDone}${life ? `・${life}` : ''}）` : ''
  if (s.achievement !== null && s.ai !== null) return `${s.total}＝成果 ${s.achievement}×80%＋AI ${Math.round(s.ai)}×20%${detail}`
  if (s.achievement !== null) return `${s.total}＝成果 ${s.achievement}（這天沒有 AI 自評）${detail}`
  return `${s.total}＝AI 自評（成果資料讀不到）`
}
