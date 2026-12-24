// 剪影：每筆紀錄的「做了什麼」畫成一個圖。100×100 的格子裡用白色畫，著色器拿來當墨（燈紙）或光（島上的招牌）。
// 認不出來就不畫圖、只寫字（iconFor 回 null），不硬套一個不相干的圖。
type G = CanvasRenderingContext2D
const off = (g: G, f: () => void) => { g.save(); g.globalCompositeOperation = 'destination-out'; f(); g.restore() }
const dot = (g: G, x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill() }
const ring = (g: G, x: number, y: number, r: number, a = 0, b = 7) => { g.beginPath(); g.arc(x, y, r, a, b); g.stroke() }
const poly = (g: G, ...p: number[]) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!); g.closePath() }
const line = (g: G, ...p: number[]) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!); g.stroke() }
const box = (g: G, x: number, y: number, w: number, h: number, r: number | number[]) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fill() }
const steam = (g: G, xs: number[], y: number) => { for (const x of xs) { g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x - 9, y - 11, x + 9, y - 19, x, y - 31); g.stroke() } }

const DRAW = {
  meal: (g: G) => { g.beginPath(); g.moveTo(10, 48); g.lineTo(90, 48); g.quadraticCurveTo(86, 84, 62, 88); g.lineTo(38, 88); g.quadraticCurveTo(14, 84, 10, 48); g.fill(); steam(g, [28, 44], 38); line(g, 56, 44, 88, 8); line(g, 66, 44, 96, 15) },
  pot: (g: G) => { box(g, 16, 46, 68, 40, [3, 3, 16, 16]); g.fillRect(3, 53, 94, 8); g.fillRect(12, 40, 76, 5); steam(g, [32, 50, 68], 33) },
  coffee: (g: G) => { box(g, 18, 42, 52, 42, [2, 2, 18, 18]); ring(g, 72, 58, 13, -1.4, 1.6); g.fillRect(10, 89, 70, 5); steam(g, [34, 52], 34) },
  ride: (g: G) => { g.lineWidth = 7; for (const x of [20, 80]) ring(g, x, 74, 15); line(g, 20, 74, 38, 52, 66, 52, 80, 74); line(g, 66, 52, 62, 36, 72, 34); poly(g, 28, 48, 64, 48, 58, 70, 38, 70); g.fill(); g.beginPath(); g.moveTo(34, 49); g.quadraticCurveTo(34, 24, 50, 22); g.lineTo(66, 36); g.lineTo(62, 41); g.lineTo(50, 34); g.lineTo(50, 49); g.fill(); dot(g, 53, 13, 9.5) },
  car: (g: G) => { box(g, 6, 46, 88, 26, 8); poly(g, 22, 48, 32, 28, 66, 28, 80, 48); g.fill(); off(g, () => { poly(g, 34, 45, 39, 34, 48, 34, 48, 45); g.fill(); poly(g, 53, 45, 53, 34, 63, 34, 70, 45); g.fill() }); for (const x of [28, 72]) { off(g, () => dot(g, x, 74, 14)); dot(g, x, 74, 10) } },
  phone: (g: G) => { g.save(); g.translate(50, 52); g.rotate(-0.7); g.beginPath(); g.moveTo(-40, -6); g.quadraticCurveTo(0, -34, 40, -6); g.lineTo(40, 14); g.lineTo(18, 14); g.lineTo(17, 0); g.quadraticCurveTo(0, -9, -17, 0); g.lineTo(-18, 14); g.lineTo(-40, 14); g.fill(); g.restore(); for (const r of [14, 26]) ring(g, 66, 66, r, -0.3, 1.8) },
  msg: (g: G) => { box(g, 8, 18, 84, 52, 16); poly(g, 24, 64, 22, 90, 48, 68); g.fill(); off(g, () => { for (const x of [30, 50, 70]) dot(g, x, 44, 6) }) },
  meet: (g: G) => { for (const x of [31, 69]) { dot(g, x, 28, 14); box(g, x - 20, 47, 40, 44, [20, 20, 3, 3]) } off(g, () => g.fillRect(48, 40, 4, 56)) },
  ball: (g: G) => { dot(g, 50, 50, 40); off(g, () => { g.lineWidth = 4; line(g, 50, 8, 50, 92); line(g, 8, 50, 92, 50); for (const x of [-6, 106]) ring(g, x, 50, 36) }) },
  tree: (g: G) => { g.fillRect(44, 56, 10, 36); dot(g, 49, 28, 23); dot(g, 30, 44, 18); dot(g, 68, 44, 18); g.fillRect(8, 90, 84, 4) },
  hill: (g: G) => { poly(g, 2, 88, 38, 20, 60, 60, 70, 46, 98, 88); g.fill(); off(g, () => { poly(g, 38, 20, 28, 40, 36, 37, 41, 43, 49, 40); g.fill() }); dot(g, 78, 22, 9) },
  wave: (g: G) => { g.lineWidth = 8; for (const y of [52, 72, 92]) { g.beginPath(); g.moveTo(4, y); for (const x of [27, 50, 73, 96]) g.quadraticCurveTo(x - 11.5, y - 17, x, y); g.stroke() } dot(g, 70, 20, 12) },
  shop: (g: G) => { poly(g, 16, 36, 84, 36, 90, 92, 10, 92); g.fill(); ring(g, 50, 36, 19, Math.PI, 0) },
  film: (g: G) => { g.save(); g.translate(12, 38); g.rotate(-0.28); g.fillRect(0, -14, 78, 13); off(g, () => { for (let i = 0; i < 4; i++) { poly(g, 8 + i * 20, -14, 16 + i * 20, -14, 9 + i * 20, -1, 1 + i * 20, -1); g.fill() } }); g.restore(); g.fillRect(12, 40, 78, 48); off(g, () => { poly(g, 42, 52, 64, 64, 42, 76); g.fill() }) },
  tv: (g: G) => { box(g, 6, 26, 88, 56, 8); off(g, () => box(g, 13, 33, 74, 42, 4)); poly(g, 42, 42, 62, 54, 42, 66); g.fill(); line(g, 34, 8, 50, 25, 66, 8); g.fillRect(26, 86, 48, 6) },
  pad: (g: G) => { g.beginPath(); g.moveTo(26, 30); g.lineTo(74, 30); g.bezierCurveTo(94, 30, 100, 78, 90, 82); g.bezierCurveTo(80, 86, 74, 66, 66, 66); g.lineTo(34, 66); g.bezierCurveTo(26, 66, 20, 86, 10, 82); g.bezierCurveTo(0, 78, 6, 30, 26, 30); g.fill(); off(g, () => { g.fillRect(27, 39, 6, 18); g.fillRect(21, 45, 18, 6); dot(g, 66, 53, 5); dot(g, 75, 43, 5) }) },
  book: (g: G) => { poly(g, 48, 28, 10, 18, 10, 78, 48, 88); g.fill(); poly(g, 52, 28, 90, 18, 90, 78, 52, 88); g.fill(); off(g, () => { g.lineWidth = 4; for (const y of [38, 51, 64]) { line(g, 18, y - 4, 40, y + 2); line(g, 60, y + 2, 82, y - 4) } }) },
  show: (g: G) => { g.beginPath(); g.moveTo(16, 16); g.quadraticCurveTo(50, 28, 84, 16); g.quadraticCurveTo(90, 72, 50, 92); g.quadraticCurveTo(10, 72, 16, 16); g.fill(); off(g, () => { for (const x of [34, 66]) { g.beginPath(); g.ellipse(x, 44, 9, 5, 0, 0, 7); g.fill() } g.beginPath(); g.moveTo(32, 62); g.quadraticCurveTo(50, 84, 68, 62); g.quadraticCurveTo(50, 70, 32, 62); g.fill() }) },
  home: (g: G) => { poly(g, 50, 8, 96, 50, 84, 50, 84, 92, 16, 92, 16, 50, 4, 50); g.fill(); off(g, () => { g.fillRect(28, 56, 16, 15); g.fillRect(56, 58, 16, 34) }) },
  fix: (g: G) => { g.save(); g.translate(50, 50); g.rotate(0.78); box(g, -8, -26, 16, 66, 8); dot(g, 0, -28, 21); off(g, () => g.fillRect(-7, -54, 14, 24)); g.restore() },
  care: (g: G) => { box(g, 10, 30, 80, 58, 10); g.beginPath(); g.roundRect(34, 16, 32, 20, 6); g.stroke(); off(g, () => { g.fillRect(43, 40, 14, 38); g.fillRect(31, 52, 38, 14) }) },
  paint: (g: G) => { g.beginPath(); g.ellipse(46, 56, 40, 33, -0.2, 0, 7); g.fill(); off(g, () => { dot(g, 26, 46, 6); dot(g, 42, 36, 6); dot(g, 60, 40, 6); dot(g, 30, 66, 6); dot(g, 62, 68, 9) }); g.lineWidth = 6; line(g, 60, 52, 94, 8) },
  cake: (g: G) => { box(g, 12, 54, 76, 36, 6); box(g, 24, 34, 52, 24, 5); off(g, () => { g.lineWidth = 4; line(g, 12, 68, 28, 74, 44, 68, 60, 74, 76, 68, 88, 72) }); g.fillRect(47, 18, 6, 16); dot(g, 50, 11, 6) },
  gift: (g: G) => { box(g, 12, 44, 76, 46, 4); box(g, 6, 30, 88, 16, 3); off(g, () => g.fillRect(45, 30, 10, 60)); g.lineWidth = 6; ring(g, 38, 19, 10); ring(g, 62, 19, 10) },
  talk: (g: G) => { box(g, 4, 12, 62, 40, 12); poly(g, 16, 48, 14, 66, 34, 50); g.fill(); off(g, () => box(g, 30, 38, 70, 46, 15)); box(g, 35, 43, 61, 36, 12); poly(g, 84, 74, 88, 94, 66, 77); g.fill() },
  moon: (g: G) => { dot(g, 46, 50, 38); off(g, () => dot(g, 63, 40, 33)); for (const [x, y, r] of [[72, 30, 10], [86, 58, 6]] as const) { g.beginPath(); for (let i = 0; i < 8; i++) { const q = i % 2 ? r * 0.38 : r, a = i * Math.PI / 4; g.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q) } g.fill() } },
  lift: (g: G) => { g.fillRect(4, 46, 92, 8); for (const [x, h] of [[12, 44], [24, 62], [68, 62], [80, 44]] as const) box(g, x, 50 - h / 2, 9, h, 3) },
  bell: (g: G) => { ring(g, 50, 30, 17); g.beginPath(); g.moveTo(34, 38); g.quadraticCurveTo(8, 88, 34, 90); g.lineTo(66, 90); g.quadraticCurveTo(92, 88, 66, 38); g.fill() },
  run: (g: G) => { g.lineWidth = 10; dot(g, 62, 14, 10); line(g, 56, 30, 44, 56, 62, 70, 56, 92); line(g, 44, 56, 34, 74, 12, 76); line(g, 30, 46, 38, 32, 56, 30, 68, 44, 84, 42) },
  plank: (g: G) => { g.lineWidth = 10; dot(g, 84, 38, 9); line(g, 72, 48, 12, 72); line(g, 70, 50, 72, 76, 88, 76); g.fillRect(4, 84, 92, 5) },
  squat: (g: G) => { g.lineWidth = 9; g.fillRect(6, 24, 88, 6); box(g, 4, 12, 9, 30, 3); box(g, 87, 12, 9, 30, 3); dot(g, 50, 16, 9); line(g, 50, 32, 42, 58, 68, 62, 60, 90); g.fillRect(46, 88, 28, 5) },
  pull: (g: G) => { g.lineWidth = 9; g.fillRect(6, 8, 88, 6); line(g, 26, 14, 36, 42, 64, 42, 74, 14); dot(g, 50, 27, 9); line(g, 50, 42, 50, 68, 42, 92); line(g, 50, 68, 60, 90) },
  bench: (g: G) => { g.fillRect(8, 62, 84, 8); g.fillRect(16, 70, 7, 20); g.fillRect(77, 70, 7, 20); g.lineWidth = 9; dot(g, 20, 50, 9); line(g, 32, 54, 78, 54); line(g, 42, 52, 42, 24); g.fillRect(10, 18, 64, 6); box(g, 6, 6, 9, 30, 3); box(g, 69, 6, 9, 30, 3) },
  bike: (g: G) => { g.lineWidth = 6; for (const x of [22, 78]) ring(g, x, 68, 18); line(g, 22, 68, 40, 42, 68, 42, 78, 68); line(g, 40, 42, 50, 68, 68, 42); line(g, 50, 68, 22, 68); line(g, 32, 34, 46, 34); line(g, 68, 42, 64, 28, 76, 26) },
  coin: (g: G) => { dot(g, 50, 50, 42); off(g, () => { g.lineWidth = 4; ring(g, 50, 50, 34); g.fillRect(41, 41, 18, 18) }) },
  up: (g: G) => { g.lineWidth = 9; line(g, 6, 80, 34, 52, 52, 66, 88, 24); line(g, 64, 20, 90, 20, 90, 46) },
  idea: (g: G) => { dot(g, 50, 38, 29); g.fillRect(38, 60, 24, 14); g.fillRect(38, 78, 24, 5); g.fillRect(42, 87, 16, 5); off(g, () => { g.lineWidth = 4; line(g, 41, 42, 47, 50, 47, 64); line(g, 59, 42, 53, 50, 53, 64) }) },
  doc: (g: G) => { poly(g, 18, 6, 62, 6, 84, 28, 84, 94, 18, 94); g.fill(); off(g, () => { g.lineWidth = 5; for (const y of [44, 58, 72]) line(g, 32, y, 70, y); line(g, 60, 8, 60, 30, 82, 30) }) },
  check: (g: G) => { box(g, 10, 12, 80, 80, 12); off(g, () => { g.lineWidth = 10; line(g, 28, 54, 44, 70, 74, 34) }) },
  star: (g: G) => { g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 18 : 44, a = i * Math.PI / 5; g.lineTo(50 + Math.sin(a) * r, 52 - Math.cos(a) * r) } g.fill() },
  survey: (g: G) => { box(g, 28, 16, 44, 24, 6); off(g, () => dot(g, 48, 28, 7)); dot(g, 48, 28, 3.5); g.fillRect(36, 40, 28, 6); g.lineWidth = 7; line(g, 50, 46, 20, 92); line(g, 50, 46, 50, 92); line(g, 50, 46, 80, 92); line(g, 84, 14, 84, 92); g.fillRect(79, 20, 10, 10) },
  code: (g: G) => { box(g, 8, 16, 84, 60, 8); g.fillRect(38, 76, 24, 10); g.fillRect(24, 84, 52, 6); off(g, () => { g.lineWidth = 7; line(g, 24, 36, 38, 46, 24, 56); line(g, 46, 56, 68, 56) }) },
  desk: (g: G) => { g.fillRect(10, 52, 80, 10); g.fillRect(18, 62, 8, 28); g.fillRect(74, 62, 8, 28); for (const x of [28, 50, 72]) { dot(g, x, 26, 9); box(g, x - 10, 37, 20, 13, [8, 8, 0, 0]) } },
  anchor: (g: G) => { g.lineWidth = 7; ring(g, 50, 20, 9); line(g, 50, 29, 50, 82); line(g, 32, 42, 68, 42); ring(g, 50, 58, 28, 0.35, Math.PI - 0.35); poly(g, 18, 64, 26, 58, 29, 68); g.fill(); poly(g, 82, 64, 74, 58, 71, 68); g.fill() },
  beacon: (g: G) => { poly(g, 38, 92, 44, 36, 56, 36, 62, 92); g.fill(); box(g, 38, 26, 24, 12, 3); poly(g, 34, 26, 50, 12, 66, 26); g.fill(); g.lineWidth = 5; line(g, 28, 32, 8, 22); line(g, 28, 36, 8, 40); line(g, 72, 32, 92, 22); line(g, 72, 36, 92, 40) },
  mirror: (g: G) => { g.fillRect(8, 48, 84, 5); g.beginPath(); g.arc(50, 46, 26, Math.PI, 0); g.fill(); g.lineWidth = 6; g.beginPath(); g.arc(50, 56, 26, 0, Math.PI); g.stroke(); line(g, 28, 68, 72, 68); line(g, 36, 78, 64, 78) },
  chain: (g: G) => { g.lineWidth = 7; for (const x of [16, 48, 80]) { g.beginPath(); g.roundRect(x - 11, 34, 22, 32, 10); g.stroke() } line(g, 27, 50, 37, 50); line(g, 59, 50, 69, 50) },
  spark: (g: G) => { dot(g, 50, 52, 36); off(g, () => { dot(g, 37, 44, 5); dot(g, 63, 44, 5); g.lineWidth = 6; ring(g, 50, 54, 18, 0.25, Math.PI - 0.25) }); dot(g, 82, 18, 7) },
  compass: (g: G) => { g.lineWidth = 7; line(g, 12, 50, 88, 50); poly(g, 10, 50, 26, 38, 26, 62); g.fill(); poly(g, 90, 50, 74, 38, 74, 62); g.fill(); dot(g, 50, 50, 12); off(g, () => dot(g, 50, 50, 5)) },
  plant: (g: G) => { poly(g, 30, 58, 70, 58, 64, 92, 36, 92); g.fill(); g.fillRect(26, 52, 48, 8); g.lineWidth = 6; line(g, 50, 52, 50, 24); g.beginPath(); g.ellipse(36, 34, 14, 8, -0.5, 0, 7); g.fill(); g.beginPath(); g.ellipse(64, 30, 14, 8, 0.5, 0, 7); g.fill() },
  weather: (g: G) => { dot(g, 50, 36, 22); off(g, () => dot(g, 54, 33, 16)); g.lineWidth = 7; for (const y of [70, 86]) { g.beginPath(); g.moveTo(10, y); for (const x of [30, 50, 70, 90]) g.quadraticCurveTo(x - 10, y - 12, x, y); g.stroke() } },
} as const
export type IconKey = keyof typeof DRAW
export const ICON_KEYS = Object.keys(DRAW) as IconKey[]

export function drawIcon(k: IconKey, size: number, color: string): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  if (!g) return c
  g.scale(size / 100, size / 100)
  g.fillStyle = g.strokeStyle = color
  g.lineWidth = 5; g.lineCap = g.lineJoin = 'round'
  DRAW[k](g)
  return c
}

/** [認什麼字, 剪影, 認到但抓不出短句時寫什麼]；前面的優先 */
const RULES: ReadonlyArray<[RegExp, IconKey, string]> = [
  [/生日|慶生|蛋糕/, 'cake', '慶生'],
  [/醫院|看診|回診|門診|掛號|拿藥|復健|住院|開刀|照顧|陪病/, 'care', '看醫生'],
  [/火鍋|熱炒|燒烤|烤肉|麻辣鍋|薑母鴨|羊肉爐|鍋物/, 'pot', '吃鍋'],
  [/咖啡|下午茶|奶茶|手搖/, 'coffee', '咖啡'],
  [/看電影|影城|電影/, 'film', '看電影'],
  [/追劇|影集|看劇|動畫/, 'tv', '追劇'],
  [/桌遊|打電動|玩遊戲|手遊|電玩|Switch|PS5/i, 'pad', '玩遊戲'],
  [/畫畫|著色|勞作|美勞|積木/, 'paint', '畫畫'],
  [/騎車|重機|機車|跑山/, 'ride', '騎車'],
  [/單車|腳踏車|自行車/, 'bike', '騎單車'],
  [/籃球|羽球|桌球|網球|棒球|排球|足球|打球|玩球|球賽/, 'ball', '打球'],
  [/爬山|登山|步道|露營|健行/, 'hill', '爬山'],
  [/海邊|海灘|游泳|玩水|溫泉|泡湯/, 'wave', '玩水'],
  [/健身|重訓|運動/, 'lift', '運動'],
  [/早餐|午餐|晚餐|宵夜|午飯|晚飯|早午餐|便當|聚餐|吃飯|水餃|拉麵|小吃|餐廳|請客|吃[^驚力虧藥苦醋]/, 'meal', '吃飯'],
  [/市場|逛街|購物|採買|賣場|超市|百貨|買/, 'shop', '買東西'],
  [/公園|散步|遛|走走|動物園|出遊|郊遊|旅行/, 'tree', '出去走走'],
  [/載|接送|開車|送去|接回/, 'car', '接送'],
  [/禮物|紅包|送/, 'gift', '送東西'],
  [/修|安裝|搬家|搬|幫忙|打掃|整理/, 'fix', '幫忙'],
  [/讀書|念書|功課|作業|繪本|說故事/, 'book', '讀書'],
  [/演唱會|展覽|表演|看展|畢業|典禮/, 'show', '看展'],
  [/電話|通話|視訊|打給/, 'phone', '電話'],
  [/訊息|LINE|傳了|貼圖|私訊/i, 'msg', '訊息'],
  [/回家|老家|娘家|家裡|過節|過年|新家|婆家/, 'home', '回家'],
  [/聊|談|討論|訴苦|吐苦水/, 'talk', '聊天'],
]
/** 句子裡能當短句的片段，例如「吃熱炒」「看電影」「去烏來」 */
const BITE = /(?:吃|喝|看|買|打|騎車去|去|逛|玩|修|搬|聊|陪|載|包|煮|過)[^\s，。、,.!！?？；;：:和跟與及了到在的一聊（(「『]{1,4}/u

/** 任務標題專用的幾條，先比對（「整理報告」是文件，不是修東西） */
const TASK_RULES: typeof RULES = [
  [/開會|會議|討論|訪談|會勘/, 'meet', '開會'],
  [/報告|文件|資料|表|簡報|計畫書|公文|草稿|紀錄|手冊|說明|企劃/, 'doc', '文件'],
  [/繳|付款|帳單|報稅|保險|匯款|貸款|費用/, 'coin', '繳費'],
  [/驗收|測試|檢查|確認|核對|審查/, 'check', '檢查'],
]

/** 一句話 → 剪影與燈紙上的短句（最多 5 個字）。認不出來 icon＝null、短句取原句開頭 */
export function iconFor(what: string, task = false): { icon: IconKey | null; text: string } {
  const hit = (task ? [...TASK_RULES, ...RULES] : RULES).find(([re]) => re.test(what))
  if (!hit) return { icon: null, text: [...what].slice(0, 12).join('') }
  const word = hit[0].exec(what)![0]
  const near = [...what.matchAll(new RegExp(BITE, 'gu'))].map((m) => m[0]).find((b) => b.includes(word) || word.startsWith(b) || hit[0].test(b))
  const text = near ?? (word.length > 1 ? word : hit[2])
  return { icon: hit[1], text: [...text].length <= 5 ? text : hit[2] }
}
