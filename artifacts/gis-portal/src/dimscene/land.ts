// 島的地形（6.4.0）：每座島一塊 64×64 的高度圖，開場算一次，著色器只查表。形狀跟著那件事走：旅行是山、吃的是有港口的矮島、作品是切平的崖。
import { hash } from './types'

export type Land = 'peaks' | 'harbour' | 'mesa'
export const LAND_N = 64
/** 高度圖涵蓋的範圍（以島的大小為單位）：左右前後各多遠、最高多高 */
export const LAND_R = 1.95
export const LAND_H = 2.15
const fr = (x: number) => x - Math.floor(x)
const h2 = (x: number, y: number) => fr(Math.sin(x * 127.1 + y * 311.7) * 43758.5453)
const n2 = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, f = u * u * (3 - 2 * u), g = v * v * (3 - 2 * v); return (h2(i, j) * (1 - f) + h2(i + 1, j) * f) * (1 - g) + (h2(i, j + 1) * (1 - f) + h2(i + 1, j + 1) * f) * g }
const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** 尖脊雜訊：0～1，稜線是尖的 */
const crag = (x: number, y: number) => { let s = 0, a = 0.55, f = 1; for (let k = 0; k < 5; k++) { const r = 1 - Math.abs(2 * n2(x * f + k * 7.3, y * f + k * 3.1) - 1); s += a * r * r; a *= 0.48; f *= 2.05 } return s }

/** 一座島的高度（單位＝島的大小）；負的在水面下 */
export function landAt(kind: Land, seed: number, x: number, z: number): number {
  // 快到高度圖邊緣就沉進水裡，免得島被切出一道直邊
  const rim = ss(LAND_R - 0.06, LAND_R - 0.5, Math.max(Math.abs(x), Math.abs(z)))
  return rim * (shape(kind, seed, x, z) + 0.09) - 0.09
}
function shape(kind: Land, seed: number, x: number, z: number): number {
  const w = seed * 97, wob = (n2(x * 1.3 + w, z * 1.3 - w) - 0.5) * 0.6 + (n2(x * 3.7 - w, z * 3.7 + w) - 0.5) * 0.2, lean = seed > 0.5 ? 1 : -1
  const c = crag(x * 0.95 + w, z * 0.95 + w * 0.7)
  if (kind === 'peaks') {
    const r = Math.hypot(x / 1.7, z / 1.15) + wob, side = Math.hypot((x - 0.92 * lean) / 0.62, (z + 0.1) / 0.8) + wob
    return Math.max(ss(1, 0.18, r) * (0.85 + 1.15 * c), ss(1, 0.1, side) * (0.35 + 0.75 * c)) - 0.07
  }
  if (kind === 'mesa') {
    // 一邊高一邊低的崖，腳下有崩下來的石頭
    const r = Math.hypot(x / 1.85, z / 1.05) + wob, top = 1.12 - 0.34 * lean * x + 0.42 * c
    return ss(0.84, 0.5, r) * Math.max(0.35, top) + ss(1, 0.7, r) * (0.12 + 0.3 * c) - 0.07
  }
  // 港口：後面一道山，前面一圈平地伸進水裡
  const back = ss(1, 0.1, Math.hypot((x + 0.25 * lean) / 1.6, (z + 0.3) / 0.8) + wob * 0.8) * (0.95 + 0.75 * c), quay = ss(1, 0.82, Math.hypot(x / 1.75, z / 1.12) + wob * 0.7) * 0.17
  return Math.max(back, quay) - 0.05
}
export function landMap(list: ReadonlyArray<{ kind: Land; id: string }>): Float32Array {
  const N = LAND_N, a = new Float32Array(N * N * list.length)
  list.forEach((it, i) => { const sd = hash(it.id); for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) a[j * N * list.length + i * N + k] = landAt(it.kind, sd, ((k + 0.5) / N * 2 - 1) * LAND_R, ((j + 0.5) / N * 2 - 1) * LAND_R) })
  return a
}
