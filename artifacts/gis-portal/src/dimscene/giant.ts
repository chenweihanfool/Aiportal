// 身體的石像（6.4.0）：一個站在海裡的人。形狀開場算成一塊 3D 距離場，著色器查表；哪塊肌肉亮由 REGIONS 決定（左右對稱，x 取正的那邊）。
export const GIANT_N = [56, 128, 48] as const
/** 距離場涵蓋的範圍：左右、上下、前後 */
export const GIANT_BOX = { x: 1.08, y0: -0.12, y1: 4.12, z: 0.52 } as const
type E = readonly [cx: number, cy: number, cz: number, rx: number, ry: number, rz: number]
/** 每個部位的肌肉（順序同 body.ts 的 MUSCLES） */
export const REGIONS: ReadonlyArray<readonly E[]> = [
  [[0.23, 1.58, 0.07, 0.16, 0.42, 0.15], [0.22, 1.52, -0.09, 0.14, 0.38, 0.12], [0.25, 0.88, -0.07, 0.11, 0.26, 0.11]], // 腿
  [[0.165, 2.05, -0.13, 0.18, 0.2, 0.145]], // 臀
  [[0.09, 2.68, 0.17, 0.085, 0.085, 0.07], [0.09, 2.49, 0.165, 0.085, 0.085, 0.07], [0.085, 2.29, 0.16, 0.08, 0.1, 0.07], [0.28, 2.45, 0.08, 0.09, 0.25, 0.13]], // 核心
  [[0.2, 3.0, 0.17, 0.215, 0.15, 0.12]], // 胸
  [[0.245, 2.84, -0.11, 0.175, 0.34, 0.125], [0.13, 3.16, -0.13, 0.16, 0.18, 0.11]], // 背
  [[0.525, 3.15, 0, 0.145, 0.175, 0.15]], // 肩
  [[0.635, 2.8, 0.07, 0.1, 0.22, 0.09]], // 二頭肌
  [[0.655, 2.8, -0.075, 0.105, 0.25, 0.095]], // 三頭肌
  [[0.27, 0.42, 0.02, 0.13, 0.36, 0.14]], // 有氧：小腿到腳邊的水
]
/** 標籤指著哪裡、寫在左欄還是右欄、在正面還是背面 */
export const SPOTS: ReadonlyArray<{ at: readonly [number, number, number]; side: -1 | 1; back: boolean }> = [
  { at: [0.24, 1.55, 0.1], side: -1, back: false }, { at: [0.18, 2.03, -0.2], side: 1, back: true }, { at: [0.1, 2.45, 0.18], side: -1, back: false },
  { at: [0.2, 3.0, 0.2], side: -1, back: false }, { at: [0.26, 2.8, -0.18], side: 1, back: true }, { at: [0.56, 3.2, 0.03], side: 1, back: false },
  { at: [0.64, 2.8, 0.1], side: -1, back: false }, { at: [0.66, 2.8, -0.1], side: 1, back: true }, { at: [0.27, 0.62, 0.03], side: 1, back: false },
]
const hyp = Math.hypot
const ell = (x: number, y: number, z: number, e: E): number => { const a = (x - e[0]) / e[3], b = (y - e[1]) / e[4], c = (z - e[2]) / e[5], k = hyp(a, b, c), g = hyp(a / e[3], b / e[4], c / e[5]); return g < 1e-6 ? -Math.min(e[3], e[4], e[5]) : (k * (k - 1)) / g }
/** 兩端粗細不同的圓柱 */
const cap = (x: number, y: number, z: number, a: readonly number[], b: readonly number[]): number => {
  const vx = b[0]! - a[0]!, vy = b[1]! - a[1]!, vz = b[2]! - a[2]!, px = x - a[0]!, py = y - a[1]!, pz = z - a[2]!
  const h = Math.max(0, Math.min(1, (px * vx + py * vy + pz * vz) / (vx * vx + vy * vy + vz * vz)))
  return hyp(px - vx * h, py - vy * h, pz - vz * h) - (a[3]! + (b[3]! - a[3]!) * h)
}
const join = (a: number, b: number, k: number): number => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }

export function giantAt(x0: number, y: number, z: number): number {
  const x = Math.abs(x0)
  let d = ell(x, y, z, [0, 2.93, -0.01, 0.43, 0.42, 0.23])
  d = join(d, ell(x, y, z, [0, 2.45, 0, 0.32, 0.42, 0.19]), 0.16)
  d = join(d, ell(x, y, z, [0, 2.1, -0.01, 0.35, 0.24, 0.21]), 0.12)
  d = join(d, cap(x, y, z, [0, 3.25, -0.03, 0.13], [0, 3.52, 0.01, 0.115]), 0.1)
  d = join(d, cap(x, y, z, [0.04, 3.38, -0.07, 0.09], [0.42, 3.22, -0.03, 0.09]), 0.12)
  // 頭：下巴收窄
  d = join(d, Math.min(ell(x, y, z, [0, 3.8, -0.01, 0.185, 0.22, 0.215]), ell(x, y, z, [0, 3.67, 0.05, 0.13, 0.17, 0.15])), 0.05)
  // 手：微微張開
  let arm = cap(x, y, z, [0.55, 3.13, 0, 0.115], [0.69, 2.48, 0, 0.085])
  arm = join(arm, cap(x, y, z, [0.69, 2.48, 0, 0.098], [0.8, 1.94, 0.09, 0.055]), 0.05)
  arm = join(arm, ell(x, y, z, [0.835, 1.78, 0.12, 0.055, 0.14, 0.075]), 0.05)
  // 腿
  let leg = cap(x, y, z, [0.2, 1.98, 0, 0.18], [0.24, 1.14, 0.01, 0.115])
  leg = join(leg, cap(x, y, z, [0.24, 1.14, 0.01, 0.112], [0.27, 0.18, -0.02, 0.065]), 0.06)
  leg = join(leg, ell(x, y, z, [0.29, 0.05, 0.08, 0.085, 0.075, 0.2]), 0.06)
  REGIONS.forEach((r, i) => { if (i === 8) return; for (const e of r) { const m = ell(x, y, z, e); if (i >= 5) arm = join(arm, m, 0.035); else if (i === 0) leg = join(leg, m, 0.04); else d = join(d, m, 0.035) } })
  d = join(d, arm, 0.07)
  return join(d, leg, 0.06)
}
export function giantMap(): Float32Array {
  const [nx, ny, nz] = GIANT_N, b = GIANT_BOX, a = new Float32Array(nx * ny * nz)
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) a[(k * ny + j) * nx + i] = giantAt(((i + 0.5) / nx) * b.x, b.y0 + ((j + 0.5) / ny) * (b.y1 - b.y0), ((k + 0.5) / nz * 2 - 1) * b.z)
  return a
}
