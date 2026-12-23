// 海上的台灣（6.4.0）：海岸線與主要山脈的簡化走向，開場算成一張高度圖。示意用，不是測量成果。
export const TW_N = [224, 384] as const
/** 高度圖涵蓋的經緯度 */
export const TW_BOX = { w: 119.3, e: 122.3, s: 21.7, n: 25.5 } as const
/** 一度緯度在場景裡多長 */
export const TW_K = 3.5
const LAT0 = 23.7, Z0 = -4.6, KX = Math.cos((LAT0 * Math.PI) / 180)
export const toScene = (lng: number, lat: number): [number, number] => [(lng - 120.95) * TW_K * KX, Z0 - (lat - LAT0) * TW_K]
export const inTaiwan = (lng: number, lat: number): boolean => lng > TW_BOX.w && lng < TW_BOX.e && lat > TW_BOX.s && lat < TW_BOX.n
const COAST = [121.54, 25.3, 121.69, 25.21, 121.75, 25.15, 121.83, 25.13, 121.92, 25.13, 122.0, 25.01, 121.94, 25.02, 121.83, 24.86, 121.84, 24.72, 121.87, 24.6, 121.81, 24.45, 121.77, 24.31, 121.69, 24.2, 121.65, 24.13, 121.63, 23.98, 121.6, 23.85, 121.57, 23.77, 121.53, 23.6, 121.51, 23.49, 121.46, 23.32, 121.39, 23.1, 121.31, 22.97, 121.23, 22.88, 121.16, 22.75, 121.07, 22.69, 121.01, 22.61, 120.9, 22.34, 120.89, 22.2, 120.86, 22.1, 120.87, 21.98, 120.86, 21.9, 120.76, 21.95, 120.74, 21.92, 120.7, 22.02, 120.7, 22.08, 120.69, 22.2, 120.59, 22.36, 120.44, 22.46, 120.38, 22.49, 120.27, 22.6, 120.25, 22.69, 120.21, 22.82, 120.16, 23.0, 120.06, 23.11, 120.11, 23.27, 120.13, 23.38, 120.14, 23.46, 120.13, 23.57, 120.17, 23.71, 120.18, 23.82, 120.28, 23.86, 120.31, 23.95, 120.4, 24.08, 120.46, 24.18, 120.51, 24.26, 120.58, 24.36, 120.63, 24.46, 120.67, 24.49, 120.75, 24.62, 120.85, 24.71, 120.92, 24.85, 120.97, 24.92, 121.07, 25.04, 121.17, 25.1, 121.24, 25.12, 121.34, 25.15, 121.39, 25.16, 121.42, 25.18, 121.47, 25.26]
/** 山脈：經、緯、高度（公里），與山體半寬（度） */
const RANGES: ReadonlyArray<{ w: number; p: readonly number[] }> = [
  { w: 0.2, p: [121.78, 24.52, 1.2, 121.6, 24.45, 2.6, 121.44, 24.36, 3.6, 121.32, 24.12, 3.5, 121.24, 23.85, 3.3, 121.1, 23.5, 3.3, 120.95, 23.23, 3.5, 120.86, 22.95, 2.6, 120.76, 22.63, 3.0, 120.76, 22.4, 1.3, 120.83, 22.12, 0.5] },
  { w: 0.17, p: [121.75, 24.85, 0.7, 121.5, 24.7, 1.8, 121.23, 24.38, 3.8, 121.1, 24.2, 2.2] }, { w: 0.15, p: [120.96, 23.47, 3.9, 120.95, 23.65, 2.9, 120.75, 23.5, 2.2] },
  { w: 0.055, p: [121.56, 23.86, 0.7, 121.47, 23.5, 1.2, 121.33, 23.18, 1.4, 121.22, 22.93, 0.8] }, { w: 0.07, p: [121.52, 25.17, 1.1, 121.58, 25.2, 0.9] },
]
const ISLETS = [119.58, 23.57, 0.09, 0.1, 121.49, 22.66, 0.035, 0.3, 121.55, 22.05, 0.05, 0.5, 120.37, 22.34, 0.025, 0.1]
const fr = (x: number) => x - Math.floor(x), h2 = (x: number, y: number) => fr(Math.sin(x * 127.1 + y * 311.7) * 43758.5453)
const n2 = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, f = u * u * (3 - 2 * u), g = v * v * (3 - 2 * v); return (h2(i, j) * (1 - f) + h2(i + 1, j) * f) * (1 - g) + (h2(i, j + 1) * (1 - f) + h2(i + 1, j + 1) * f) * g }
const crag = (x: number, y: number) => { let s = 0, a = 0.55, f = 1; for (let k = 0; k < 4; k++) { const r = 1 - Math.abs(2 * n2(x * f + k * 7.3, y * f + k * 3.1) - 1); s += a * r * r; a *= 0.5; f *= 2.1 } return s }
/** 點到海岸多遠（度），島內為正 */
const shore = (x: number, y: number): number => {
  let best = 9, inside = false
  const n = COAST.length / 2
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const ax = COAST[i * 2]!, ay = COAST[i * 2 + 1]!, bx = COAST[j * 2]!, by = COAST[j * 2 + 1]!
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
    const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)))
    best = Math.min(best, Math.hypot((x - ax - vx * t) * KX, y - ay - vy * t))
  }
  return inside ? best : -best
}
/** 場景裡的高度（負的在水下） */
export function twAt(lng: number, lat: number): number {
  const s = shore(lng, lat) + (n2(lng * 22, lat * 22) - 0.5) * 0.025
  let h = 0
  for (const r of RANGES) for (let i = 0; i + 5 < r.p.length; i += 3) {
    const [ax, ay, ah, bx, by, bh] = r.p.slice(i, i + 6) as [number, number, number, number, number, number], vx = bx - ax, vy = by - ay
    const t = Math.max(0, Math.min(1, ((lng - ax) * vx + (lat - ay) * vy) / (vx * vx + vy * vy))), d = Math.hypot((lng - ax - vx * t) * KX, lat - ay - vy * t) / r.w
    h = Math.max(h, (ah + (bh - ah) * t) * Math.exp(-d * d * 1.1))
  }
  let y = s > 0 ? Math.min(1, s / 0.035) * 0.035 + h * 0.2 * (0.45 + 0.85 * crag(lng * 9, lat * 9)) * Math.min(1, s / 0.09) : Math.max(-0.12, s * 1.2)
  for (let i = 0; i < ISLETS.length; i += 4) { const d = Math.hypot((lng - ISLETS[i]!) * KX, lat - ISLETS[i + 1]!) / ISLETS[i + 2]!; if (d < 1.6) y = Math.max(y, (1 - d * d) * 0.05 + (d < 1 ? ISLETS[i + 3]! * 0.2 * (1 - d) : 0)) }
  return y
}
export function twMap(): Float32Array {
  const [nx, ny] = TW_N, b = TW_BOX, a = new Float32Array(nx * ny)
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) a[j * nx + i] = twAt(b.w + ((i + 0.5) / nx) * (b.e - b.w), b.n - ((j + 0.5) / ny) * (b.n - b.s))
  return a
}
/** 縣市大概在哪：沒有坐標的地點先放這裡 */
export const COUNTIES: Readonly<Record<string, readonly [number, number]>> = {
  台北: [121.55, 25.05], 新北: [121.46, 24.98], 基隆: [121.74, 25.12], 桃園: [121.25, 24.95], 新竹: [121.0, 24.78], 苗栗: [120.85, 24.5], 台中: [120.68, 24.16], 彰化: [120.48, 24.0], 南投: [120.95, 23.92], 雲林: [120.4, 23.7], 嘉義: [120.45, 23.48], 台南: [120.23, 23.05],
  高雄: [120.33, 22.66], 屏東: [120.6, 22.5], 宜蘭: [121.73, 24.72], 花蓮: [121.58, 23.95], 台東: [121.12, 22.78], 澎湖: [119.58, 23.57],
}
