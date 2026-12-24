// 群山的幾何：著色器、引擎與 body.ts 共用同一份，燈才站得在稜線上。
import { clamp, mix } from './types'

export const RIDGES = 9
/** 山稜資料的 x 範圍：-RIDGE_X～RIDGE_X 是 90 天前到今天 */
export const RIDGE_X = 9
export const RIDGE_SPAN = 24
/** 山壁上一格刻痕多寬、幾格：三天一格 */
export const SLOT = 0.6
export const SLOTS = 30
/** 山稜 i 的底高：越後面越高 */
export const RIDGE_UP = 0.9
export const ridgeBase = (i: number): number => i * RIDGE_UP
export const ridgeZ = (i: number): number => -i * 2.1
export const dayX = (day: number): number => (day / 89) * RIDGE_X * 2 - RIDGE_X
/** 山形的起伏：幾層不同寬度的尖峰疊起來 */
function rock(x: number): number {
  let s = 0, a = 0.42, f = 0.55
  for (let k = 0; k < 6; k++) { s += a * (0.62 - Math.abs(Math.sin(x * f + k * 1.9))); a *= 0.5; f *= 1.93 }
  return s
}
/** 山稜線的高度（跟著色器讀同一份資料，燈才站得住） */
export function crestAt(height: readonly number[], i: number, x: number): number {
  const u = clamp(((x + RIDGE_X) / (RIDGE_X * 2)) * (height.length - 1), 0, height.length - 1.001), k = Math.floor(u)
  const h = mix(height[k] ?? 0, height[k + 1] ?? 0, u - k)
  const edge = clamp((RIDGE_X + 2.4 - Math.abs(x)) / 2.4, 0, 1)
  return ridgeBase(i) + h * edge * edge * (3 - 2 * edge) + rock(x + i * 7.3)
}
