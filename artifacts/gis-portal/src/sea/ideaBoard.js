// 想法：一眼看懂還有哪些沒實現。左邊是怎麼來的、中間是一個個想法、右邊是跟哪個業務或心得有關，水流把三邊接起來。
// 點開一個：最上面是它從哪件事冒出來，往下流到會用在業務的哪一步、跟哪句心得有關、跟哪些想法相近。對不到紀錄的就不畫。
import { onWater, waterView } from './uses.js';
const GOLD = [1, .86, .58], WHITE = [1, .95, .86], CYAN = [.60, .88, 1], VIOLET = [.80, .76, 1], PALE = [.62, .70, .82];
const DAY = 864e5, cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s), md = (d) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;
export const ideaAge = (i, now) => Math.max(0, Math.round((Date.parse(now) - Date.parse(i.d)) / DAY));
const ageZh = (n) => (n < 1 ? '今天' : n < 60 ? `${n} 天` : `${Math.round(n / 30)} 個月`);
/** 還沒實現的、先擱著的；做成與放下的不在這裡 */
export const ideaKind = (i) => (i.st === 'shelved' ? 'shelf' : i.b === 'open' ? 'todo' : '');
export const isDoing = (i) => i.st === 'doing' || i.st === 'evaluating';
export const boardCam = (tall) => waterView(tall ? 'tallBoard' : 'board');
export const ideaOpenCam = (tall) => waterView(tall ? 'tallOpen' : 'open');
export const boardSum = (life) => { const n = (f) => life.ideas.filter(f).length, t = n((i) => ideaKind(i) === 'todo'), d = n((i) => ideaKind(i) === 'todo' && isDoing(i)); return { t, d, shelf: n((i) => ideaKind(i) === 'shelf'), done: n((i) => i.b === 'land') }; };

/** things＝已經放在海上的想法；add 進來的是兩邊的名字與點開後的分支 */
export function buildBoard(life, things, arch, tall) {
  const T = [], put = (o) => { T.push(o); return o; }, B = { things: T, lists: {}, open: new Map(), was: '', tall };
  const main = (t) => { const s = t.raw.tie?.to?.[0]?.stop; return s && arch?.islandByKey.has(s) ? s.split('/')[0] : ''; };
  for (const kind of ['todo', 'shelf']) {
    const L = things.filter((t) => ideaKind(t.raw) === kind), G = new Map(); for (const t of L) { const k = main(t); G.set(k, [...(G.get(k) || []), t]); }
    const keys = [...G.keys()].sort((a, b) => !a - !b || G.get(b).length - G.get(a).length), rows = keys.flatMap((k) => G.get(k).sort((a, b) => isDoing(b.raw) - isDoing(a.raw) || b.d.localeCompare(a.d)));
    const V = tall ? 'tallBoard' : 'board', y0 = tall ? .245 : .225, y1 = Math.min(tall ? .868 : .905, y0 + rows.length * .042), at = (n) => y0 + (y1 - y0) * (rows.length < 2 ? 0 : n / (rows.length - 1)), X = tall ? .075 : .295;
    const board = { rows, left: [], right: [], ins: null }; B.lists[kind] = board;
    rows.forEach((t, n) => {
      const sy = at(n), i = t.raw, doing = isDoing(i), age = ideaAge(i, life.now), old = age > 60 && !doing, [x, z] = onWater(V, X, sy), [dx, dz] = onWater(V, X - (tall ? .028 : .011), sy - .0155);
      t.wide = [t.x, t.z, t.h, t.col, t.y, t.text, t.lamp]; t.board = { kind, x, z, dot: [dx, .08, dz], end: null, sy }; void old;
      t.board.sign = put({ place: 'ideas', id: `row-${i.id}`, sign: true, bk: kind, of: t, text: `${doing ? '正在做　' : ''}${cut(t.full, tall ? 16 : 22)}　${ageZh(age)}`, x, z, y: .05, h: tall ? .92 : .86, left: true, first: 2, col: doing ? GOLD : old ? PALE : WHITE, lamp: 0 });
    });
    if (tall) continue;
    // 左：怎麼來的
    const O = {}; rows.forEach((t, n) => (O[t.raw.o] ||= []).push(n)); const mid = (a) => a.reduce((s, n) => s + n, 0) / a.length, src = Object.keys(O).sort((a, b) => mid(O[a]) - mid(O[b]));
    src.forEach((k, n) => { const sy = src.length < 2 ? (y0 + y1) / 2 : y0 + .02 + (y1 - y0 - .04) * n / (src.length - 1), [x, z] = onWater(V, .045, sy), p = onWater(V, .155, sy - .0155), s = put({ place: 'ideas', id: `from-${kind}-${k}`, hub: true, raw: { o: 'hub' }, full: life.src[k] || '還沒分類', bk: kind, text: `${k === 'Z' ? '還沒分類' : life.src[k] || '還沒分類'}　${O[k].length}`, x, z, y: .05, h: .95, left: true, first: 3, col: [1, .84, .60], lamp: 0 }); board.left.push({ s, p: [p[0], .08, p[1]], rows: O[k].map((q) => rows[q]) }); });
    // 右：跟哪個業務有關；最後一個是心得
    const R = keys.map((k) => ({ k, rows: G.get(k) })), I = rows.filter((t) => t.raw.tie?.ins?.length); if (I.length) R.push({ k: '~ins', rows: I });
    const want = R.map((r) => (r.k === '~ins' ? 1e3 : mid(r.rows.map((t) => rows.indexOf(t))))), gap = Math.min(.075, (y1 - y0) / Math.max(1, R.length - 1)); let last = -1;
    R.forEach((r, n) => {
      const sy = Math.max(last + gap * .8, Math.min(y1 - (R.length - 1 - n) * gap * .8, r.k === '~ins' ? y1 : at(want[n]))); last = sy; const [x, z] = onWater(V, .765, sy), p = onWater(V, .753, sy - .0165), ins = r.k === '~ins', m = r.k && !ins && arch.islandByKey.get(r.k);
      const s = put({ place: 'ideas', id: `to-${kind}-${r.k || 'none'}`, hub: true, bk: kind, isle: m ? r.k : null, goHeart: ins, text: ins ? `跟心得有關　${r.rows.length}` : `${m ? m.name : '還沒接到業務'}　${r.rows.length}`, full: m ? m.name : ins ? '心得' : '還沒接到業務', x, z, y: .05, h: 1.0, left: true, first: 3, col: ins ? VIOLET : m ? CYAN : PALE, lamp: 0, raw: { o: 'hub' } });
      board.right.push({ s, p: [p[0], .08, p[1]], rows: r.rows, col: s.col });
    });
  }
  // 點開：由上往下，來處 → 這個想法 → 三種關係
  const by = new Map(things.map((t) => [t.id, t])), O = tall ? 'tallOpen' : 'open', X = tall ? .19 : .235;
  for (const t of things) {
    const i = t.raw, tie = i.tie || {}, N = [], row = (o) => N.push(o); const src = i.o === 'Z' ? '' : life.src[i.o] || '';
    row({ sec: '從哪來', text: `${md(i.d)}　${cut((tie.from || '').replace(/^\d+\/\d+\s*/, '') || src || '那天記下來的', tall ? 15 : 26)}`, col: GOLD, k: 'from' });
    row({ sec: '想法', text: cut(t.full, tall ? 17 : 22), col: WHITE, k: 'self', big: true });
    (tie.to || []).filter((x) => arch?.islandByKey.has(x.stop)).forEach((x, n) => { const s = arch.islandByKey.get(x.stop); row({ sec: n ? '' : '會用在', text: `${s.harbourName.split('、')[0]}・${s.name}`, sub: x.why, col: CYAN, k: 'to', isle: x.stop }); });
    (tie.ins || []).forEach((x, n) => row({ sec: n ? '' : '有關的心得', text: cut(x.t, tall ? 17 : 22), sub: x.why, col: VIOLET, k: 'ins', go: `heart/${x.id}` }));
    (i.rel || []).filter((x) => by.has(x.id)).slice(0, N.length > 5 ? 1 : 2).forEach((x, n) => row({ sec: n ? '' : '相近的想法', text: cut(by.get(x.id).full, tall ? 17 : 22), sub: `${x.k}${x.text ? `：${x.text}` : ''}`, col: by.get(x.id).raw.b === 'land' ? GOLD : [.78, .86, .94], k: 'rel', go: `ideas/${x.id}` }));
    const tight = tall && N.length > 5, y0 = tall ? .275 : .285, y1 = Math.min(tall ? (tight ? .53 : .59) : .87, y0 + (N.length - 1) * (tall ? .078 : .115)); const L = [];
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
  const Q = B.lists[k]; if (!Q) return; const hot = w.hot?.place === 'ideas' ? w.hot : null;
  for (const side of [Q.left, Q.right]) for (const g of side) for (const r of g.rows) {
    const on = hot && (hot === r || hot === g.s), a = hot ? (on ? .95 : .05) : .34, c = side === Q.left ? [1, .80, .54] : g.col;
    const rowEnd = endOf(r, w.s.basis[0]); const P = side === Q.left ? curve(g.p, r.board.dot) : curve(rowEnd, g.p); for (let i = 1; i < P.length; i++) seg(P[i - 1], P[i], c, a, on ? 2.6 : 1.5);
  }
}
/** 右邊的水流從字的尾巴出發，不壓在字上 */
function endOf(r, R) { const s = r.board.sign, wd = (s.asp || 12) * (s.hs || s.h) + .75; return [r.board.dot[0] + R[0] * wd, .08, r.board.dot[2] + R[2] * wd]; }
export function boardLights(B, pts, w, t, still) {
  const sel = w.sel?.place === 'ideas' ? w.sel : null, k = boardMode(w.ideaFilter);
  if (sel) { for (const q of B.open.get(sel) || []) if (q.dot) pts.push(...q.dot, q.k === 'self' ? 46 : 30, q.col[0], q.col[1], q.col[2], .95); return; }
  for (const r of B.lists[k]?.rows || []) { const d = isDoing(r.raw), c = d ? GOLD : r.board.sign.col, b = d && !still ? .75 + .25 * Math.sin(t * 2) : .9; pts.push(...r.board.dot, d ? 30 : 17, c[0], c[1], c[2], b); }
}
