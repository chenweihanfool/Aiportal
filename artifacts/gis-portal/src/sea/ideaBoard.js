// 想法：總覽是一片燈海（ideaLamps.js）；這裡管點開一個想法之後的水圖。
// 點開一個：最上面是它從哪件事冒出來，往下流到會用在業務的哪一步、跟哪句心得有關、跟哪些想法相近。對不到紀錄的就不畫。
import { IdeaLamps, lampView, onLampSea as onWater } from './ideaLamps.js';
const GOLD = [1, .86, .58], WHITE = [1, .95, .86], CYAN = [.60, .88, 1], VIOLET = [.80, .76, 1], PALE = [.62, .70, .82];
const DAY = 864e5, cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s), md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
export const ideaAge = (i, now) => Math.max(0, Math.round((Date.parse(now) - Date.parse(i.d)) / DAY));
/** 還沒實現的、先擱著的；做成與放下的不在這裡 */
export const ideaKind = (i) => (i.st === 'shelved' ? 'shelf' : i.b === 'open' ? 'todo' : '');
export const isDoing = (i) => i.st === 'doing' || i.st === 'evaluating';
export const boardCam = (tall) => lampView(tall ? 'tallSea' : 'sea');
export const ideaOpenCam = (tall) => lampView(tall ? 'tallOpen' : 'open');
export const boardSum = (life) => { const n = (f) => life.ideas.filter(f).length, t = n((i) => ideaKind(i) === 'todo'), d = n((i) => ideaKind(i) === 'todo' && isDoing(i)); return { t, d, shelf: n((i) => ideaKind(i) === 'shelf'), done: n((i) => i.b === 'land') }; };

/** things＝已經放在海上的想法；add 進來的是兩邊的名字與點開後的分支 */
export function buildBoard(life, things, arch, tall) {
  const T = [], put = (o) => { T.push(o); return o; }, B = { things: T, open: new Map(), tall, lamps: null, selfAt: (t) => { const d = B.open.get(t)?.find((q) => q.k === 'self')?.dot; return d ? [d[0], d[2]] : null; } };
  const lamps = B.lamps = new IdeaLamps(things, life.now, tall); T.push(...lamps.things);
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
/** 全部想法都在同一片海；可能的、反覆回來、怎麼想的另外看 */
export const boardMode = (f) => (!f || f === 'all' ? 'sea' : '');
export function boardShows(t, w) {
  const k = boardMode(w.ideaFilter), sel = w.sel?.place === 'ideas' && w.sel.raw && !w.sel.maybe && !w.sel.back && !w.sel.how ? w.sel : null;
  if (t.branch) return t.branch === sel ? 1 : 0;
  if (sel && w.board?.open.has(sel)) return 0;
  if (t.bk) return t.bk === k && !w.sel ? 1 : 0;
  if (k) return 0; // 字由燈旁邊那一份寫
  return null;
}
const curve = (a, b, n = 16) => Array.from({ length: n + 1 }, (_, i) => { const u = i / n, e = u * u * (3 - 2 * u); return [a[0] + (b[0] - a[0]) * u, .06, a[2] + (b[2] - a[2]) * e]; });
export function drawBoard(B, seg, w, t, still) {
  const sel = w.sel?.place === 'ideas' ? w.sel : null; void t; void still;
  if (sel) {
    const L = B.open.get(sel)?.filter((q) => q.dot); if (!L) return; const self = L[1]; if (!self) return;
    const line = (a, b, c, wd) => { const P = curve(a, b); for (let i = 1; i < P.length; i++) { seg(P[i - 1], P[i], c, .8, wd); seg(P[i - 1], P[i], c, .12, wd * 5); } };
    line(L[0].dot, self.dot, GOLD, 3); for (const q of L.slice(2)) { const a = self.dot, b = q.dot, P = Array.from({ length: 17 }, (_, i) => { const u = i / 16; return [a[0] + (b[0] - a[0]) * u * u, .06, a[2] + (b[2] - a[2]) * u]; }); for (let i = 1; i < P.length; i++) seg(P[i - 1], P[i], q.col, w.hot === q ? 1 : .7, w.hot === q ? 3.4 : 2.4); }
    return;
  }
}
export function boardLights(B, pts, w, t, still) {
  const sel = w.sel?.place === 'ideas' ? w.sel : null, k = boardMode(w.ideaFilter);
  if (sel) { for (const q of B.open.get(sel) || []) if (q.dot && q.k !== 'self') pts.push(...q.dot, 30, q.col[0], q.col[1], q.col[2], .95); return; }
  if (k) B.lamps.lights(pts, t, w.s);
}
