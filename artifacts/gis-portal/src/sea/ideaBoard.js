// 想法：一個沒實現的想法是一盞浮在海上的水燈。越好做的離你越近、價值越高的越亮、正在做的在最前面；做成了就升上天。
// 點開一個：最上面是它從哪件事冒出來，往下流到會用在業務的哪一步、跟哪句心得有關、跟哪些想法相近。對不到紀錄的就不畫。
import { hashStr } from './chart.js';
import { onWater, waterEye, waterView } from './uses.js';
const GOLD = [1, .86, .58], WHITE = [1, .95, .86], CYAN = [.60, .88, 1], VIOLET = [.80, .76, 1], PALE = [.62, .70, .82];
const DAY = 864e5, cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s), md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
export const ideaAge = (i, now) => Math.max(0, Math.round((Date.parse(now) - Date.parse(i.d)) / DAY));
/** 照字寬截：中日文一格、英數半格多 */
const fitW = (s, n) => { let w = 0, o = ''; for (const c of s) { w += c.charCodeAt(0) < 256 ? .56 : 1; if (w > n - .6) return `${o.trimEnd()}…`; o += c; } return s; };
/** 還沒實現的、先擱著的；做成與放下的不在這裡 */
export const ideaKind = (i) => (i.st === 'shelved' ? 'shelf' : i.b === 'open' ? 'todo' : '');
export const isDoing = (i) => i.st === 'doing' || i.st === 'evaluating';
export const boardCam = (tall) => waterView(tall ? 'tallLamps' : 'lamps');
const FAR_ZH = { 1: '順手就好', 2: '好做', 3: '要花工夫', 4: '大工程' }; // 照想法庫的難度，不是要花多久
/** 天上的位置：u 由左到右 0～1，h 決定高低 */
const skyAt = (u, h, tall) => { const [x, z, fx, fz, rx, rz] = waterEye(tall ? 'tallLamps' : 'lamps'), D = 150, w = (u - .5) * (tall ? 52 : 200); return [x + fx * D + rx * w, (tall ? 6 : 5) + h * (tall ? 24 : u < .3 ? 5 : 19), z + fz * D + rz * w]; };
export const ideaOpenCam = (tall) => waterView(tall ? 'tallOpen' : 'open');
export const boardSum = (life) => { const n = (f) => life.ideas.filter(f).length, t = n((i) => ideaKind(i) === 'todo'), d = n((i) => ideaKind(i) === 'todo' && isDoing(i)); return { t, d, shelf: n((i) => ideaKind(i) === 'shelf'), done: n((i) => i.b === 'land') }; };

/** things＝已經放在海上的想法；add 進來的是兩邊的名字與點開後的分支 */
export function buildBoard(life, things, arch, tall) {
  const T = [], put = (o) => { T.push(o); return o; }, B = { things: T, lists: {}, open: new Map(), was: '', tall, said: null, sky: [] };
  const main = (t) => { const s = t.raw.tie?.to?.[0]?.stop; return s && arch?.islandByKey.has(s) ? s.split('/')[0] : ''; };
  void main;
  // 一個想法一盞水燈：越好做的離你越近，價值越高的越亮；正在做的在最前面
  for (const kind of ['todo', 'shelf']) {
    const V = tall ? 'tallLamps' : 'lamps', rank = (t) => (isDoing(t.raw) ? 0 : Math.min(4, t.raw.e || 3)), rows = things.filter((t) => ideaKind(t.raw) === kind).sort((a, b) => rank(a) - rank(b) || (b.raw.v || 3) - (a.raw.v || 3) || b.d.localeCompare(a.d));
    B.lists[kind] = { rows };
    // 一排放幾盞：同一種難度排在一起，排不下就往後一排；再多就每排多放一盞
    const max = tall ? 11 : 6; let per = tall ? 2 : 4, bands = [];
    for (; ; per++) { bands = []; for (const t of rows) { const k = rank(t), l = bands[bands.length - 1]; if (l && l.k === k && l.L.length < per) l.L.push(t); else bands.push({ k, L: [t] }); } if (bands.length <= max || per >= 7) break; }
    const y0 = tall ? .80 : .845, y1 = tall ? .30 : .385, n = bands.length, seen = new Set();
    bands.forEach((b, r) => {
      const u = n < 2 ? 0 : r / (n - 1), W = typeof innerWidth === 'number' ? innerWidth : 1600, px = tall ? 15 : Math.round(20 - 3.5 * u), sy = y0 + (y1 - y0) * Math.pow(u, tall ? .92 : .80), a = tall ? .07 : .135, w = (tall ? .97 : .985) - a, step = w / Math.max(per, b.L.length);
      b.L.forEach((t, c) => {
        const i = t.raw, doing = isDoing(i), v = i.v || 3, old = ideaAge(i, life.now) > 60 && !doing, sx = a + step * c + (r % 2 ? 0 : b.L.length < per ? step * .34 : 0), jy = (hashStr(i.id) - .5) * (tall ? .008 : .02) * (1 - u * .6), [x, z] = onWater(V, sx, sy + jy), [tx, tz] = onWater(V, sx + (tall ? .035 : .014), sy + jy + .004);
        t.board = { kind, x, z, lamp: [x, .42, z], v, doing, old, sy };
        t.board.sign = put({ place: 'ideas', id: `row-${i.id}`, sign: true, bk: kind, of: t, lampAt: [x, z], text: fitW(t.full, (step * W - (tall ? 26 : 62)) / px), px, x: tx, z: tz, y: .12, h: doing ? 1.0 : .86, left: true, first: 2, col: kind === 'shelf' ? PALE : doing ? GOLD : old ? [.74, .80, .88] : WHITE, lamp: 0 });
      });
      if (!tall && !seen.has(b.k)) { seen.add(b.k); const [x, z] = onWater(V, .018, sy + .004); put({ place: 'ideas', id: `far-${kind}-${b.k}`, sign: true, bk: kind, text: b.k === 0 ? '正在做' : FAR_ZH[b.k] || '', x, z, y: .12, px: Math.round(16 - 1.5 * u), h: .8, left: true, first: 1, col: [.70, .82, .94], lamp: 0 }); }
    });
  }
  // 做成的：升上天的燈，左邊最早、右邊最近
  const done = things.filter((t) => t.raw.b === 'land').sort((a, b) => a.d.localeCompare(b.d));
  B.sky = done.map((t, n) => skyAt((n + .5) / done.length, hashStr(t.id), tall));
  // 點開：由上往下，來處 → 這個想法 → 三種關係
  const by = new Map(things.map((t) => [t.id, t])), O = tall ? 'tallOpen' : 'open', X = tall ? .19 : .235;
  for (const t of things) {
    const i = t.raw, tie = i.tie || {}, N = [], row = (o) => N.push(o); const src = i.o === 'Z' ? '' : life.src[i.o] || '';
    row({ sec: '從哪來', text: `${md(i.d)}　${cut((tie.from || '').replace(/^\d+\/\d+\s*/, '') || src || '那天記下來的', tall ? 15 : 26)}`, col: GOLD, k: 'from' });
    row({ sec: '想法', text: cut(t.full, tall ? 17 : 22), col: WHITE, k: 'self', big: true });
    (tie.to || []).filter((x) => arch?.islandByKey.has(x.stop)).forEach((x, n) => { const s = arch.islandByKey.get(x.stop); row({ sec: n ? '' : '會用在', text: `${s.harbourName.split('、')[0]}・${s.name}`, sub: x.why, col: CYAN, k: 'to', isle: x.stop }); });
    (tie.ins || []).forEach((x, n) => row({ sec: n ? '' : '有關的心得', text: cut(x.t, tall ? 17 : 22), sub: x.why, col: VIOLET, k: 'ins', go: `heart/${x.id}` }));
    (i.rel || []).filter((x) => by.has(x.id)).slice(0, N.length > 5 ? 1 : 2).forEach((x, n) => row({ sec: n ? '' : '相近的想法', text: cut(by.get(x.id).full, tall ? 17 : 22), sub: `${x.k}${x.text ? `：${x.text}` : ''}`, col: by.get(x.id).raw.b === 'land' ? GOLD : [.78, .86, .94], k: 'rel', go: `ideas/${x.id}` }));
    const tight = tall && N.length > 4, y0 = tall ? .275 : .285, y1 = Math.min(tall ? (tight ? .5 : .59) : .87, y0 + (N.length - 1) * (tall ? .078 : .115)); const L = [];
    N.forEach((o, n) => {
      const sy = y0 + (y1 - y0) * n / Math.max(1, N.length - 1), sx = X + (n > 1 ? .045 : 0), z1 = tall ? 1 : 1.06 - .36 * (sy - .285) / .585, [x, z] = onWater(O, sx, sy), d = onWater(O, sx - (tall ? .035 : .018), sy + .008);
      const q = { place: 'ideas', id: `${t.id}~${n}`, branch: t, hub: !!(o.isle || o.go), isle: o.isle || null, go: o.go || null, sign: !(o.isle || o.go), text: o.text, full: o.text, x, z, y: .05, h: (o.big ? 1.35 : 1.1) * z1, left: true, first: 2, col: o.col, lamp: 0, raw: { o: 'hub' }, dot: [d[0], .08, d[1]], k: o.k };
      L.push(q); if (o.sub && !tight) { const [a, b] = onWater(O, sx, sy + (tall ? .031 : .036)); L.push({ place: 'ideas', id: `${t.id}~${n}s`, branch: t, sign: true, sub: true, text: cut(o.sub, tall ? 20 : 28), x: a, z: b, y: .05, h: (tall ? .68 : .82) * z1, left: true, first: 1, col: [.74, .82, .90], lamp: 0 }); }
      if (o.sec) { const [a, b] = onWater(O, tall ? .035 : .065, sy + .012); if (!tall) L.push({ place: 'ideas', id: `${t.id}~${n}c`, branch: t, sign: true, text: o.sec, x: a, z: b, y: .05, h: .85 * z1, left: true, first: 1, col: GOLD, lamp: 0 }); }
    });
    B.open.set(t, L);
  }
  return B;
}
/** 現在是哪一種看法：todo／shelf＝三邊的水圖，''＝以前的整片想法 */
export const boardMode = (f) => ({ all: 'todo', shelf: 'shelf' }[f || 'all'] || '');
export function boardShows(t, w) {
  const k = boardMode(w.ideaFilter), sel = w.sel?.place === 'ideas' && w.sel.raw && !w.sel.maybe && !w.sel.back && !w.sel.how ? w.sel : null;
  if (t.branch) return t.branch === sel ? 1 : 0;
  if (sel && w.board?.open.has(sel)) return 0;
  if (t.bk) return t.bk === k && !w.sel ? 1 : 0;
  if (!t.sign && t.board && k) return 0; // 字由 row 那一份寫
  return null;
}
const curve = (a, b, n = 16) => Array.from({ length: n + 1 }, (_, i) => { const u = i / n, e = u * u * (3 - 2 * u); return [a[0] + (b[0] - a[0]) * u, .06, a[2] + (b[2] - a[2]) * e]; });
export function drawBoard(B, seg, w, t, still) {
  const sel = w.sel?.place === 'ideas' ? w.sel : null, k = boardMode(w.ideaFilter); void t; void still;
  if (sel) {
    const L = B.open.get(sel)?.filter((q) => q.dot); if (!L) return; const self = L[1]; if (!self) return;
    const line = (a, b, c, wd) => { const P = curve(a, b); for (let i = 1; i < P.length; i++) { seg(P[i - 1], P[i], c, .8, wd); seg(P[i - 1], P[i], c, .12, wd * 5); } };
    line(L[0].dot, self.dot, GOLD, 3); for (const q of L.slice(2)) { const a = self.dot, b = q.dot, P = Array.from({ length: 17 }, (_, i) => { const u = i / 16; return [a[0] + (b[0] - a[0]) * u * u, .06, a[2] + (b[2] - a[2]) * u]; }); for (let i = 1; i < P.length; i++) seg(P[i - 1], P[i], q.col, w.hot === q ? 1 : .7, w.hot === q ? 3.4 : 2.4); }
    return;
  }
}
export function boardLights(B, pts, w, t, still) {
  const sel = w.sel?.place === 'ideas' ? w.sel : null, k = boardMode(w.ideaFilter);
  if (sel) { for (const q of B.open.get(sel) || []) if (q.dot) pts.push(...q.dot, q.k === 'self' ? 46 : 30, q.col[0], q.col[1], q.col[2], .95); return; }
  if (!k) return;
  for (const [n, q] of B.sky.entries()) { const f = still ? .8 : .62 + .38 * Math.sin(t * .7 + n * 2.1); pts.push(...q, 96, 1, .80, .50, .62 * f); }
  const now = performance.now();
  for (const r of B.lists[k]?.rows || []) {
    const b = r.board, s = B.said?.get(r.id), up = s?.k === 'done' && s.at ? Math.min(1, (now - s.at) / 4200) : 0, hot = r.hw || b.sign.hw || 0, [x0, y0, z0] = b.lamp;
    let x = x0, y = y0 + (still ? 0 : Math.sin(t * .9 + x0 * 2) * .05), z = z0;
    if (up) { const e = up * up * (3 - 2 * up), g = r._sky ||= skyAt(.94 + hashStr(r.id) * .05, .3 + hashStr(r.id) * .6, B.tall); x += (g[0] - x) * e * e; z += (g[2] - z) * e * e; y += (g[1] - y) * e; }
    const lit = k === 'shelf' ? .20 : b.old ? .42 : .45 + (b.v - 2) * .17, fl = still ? 1 : .9 + .1 * Math.sin(t * 3.1 + x0 * 5), a = Math.min(1, lit * fl + hot * .5), c = k === 'shelf' ? [.62, .74, .92] : [1, .76 + (b.v - 3) * .03, .42];
    pts.push(x, y, z, (30 + b.v * 3) * (1 + hot * .3), 1, .93, .74, a); pts.push(x, y, z, 78 + b.v * 12 + hot * 30, c[0], c[1] * .82, c[2] * .7, a * .42);
    if (!up) { pts.push(x, .03, z, 46 + b.v * 5, c[0], c[1] * .8, c[2] * .6, a * .30); if (b.doing) pts.push(x, y, z, 150, 1, .62, .28, .22 * fl); }
  }
}
