// 判斷的航線：一個判斷是一道海流。最遠是它從哪來，中間是一次一次被用，流到腳邊的虛線是接下來會碰到的事。
// 案件是停在流邊的船；規則改過，水道就轉彎，被放下的舊做法變成一條淡掉的岔流。每一盞燈都對應一筆紀錄，對不到就不畫。
const G = Math.PI / 180;
const GOLD = [1, .86, .58], WHITE = [1, .95, .86], CYAN = [.60, .88, 1], EMBER = [1, .60, .42], PALE = [.62, .72, .86];
const YAW = -14, C0 = [14, 118], y0 = YAW * G, F = [-Math.sin(y0), -Math.cos(y0)], R = [Math.cos(y0), -Math.sin(y0)];
const at = (u, v) => [C0[0] + R[0] * u + F[0] * v, C0[1] + R[1] * u + F[1] * v];
const cam = (u, v, y, o) => { const [x, z] = at(u, v); return { yaw: YAW, target: [x, y, z], ...o }; };
/** 鏡頭看著這片水；字要排在畫面的哪裡，就反推水面上的哪裡 */
const EYES = { lamps: { u: 0, v: 14, y: 0, pitch: 11.5, dist: 34 }, tallLamps: { u: 0, v: 16, y: 0, pitch: 21, dist: 44 }, board: { u: 0, v: 14, y: 0, pitch: 60, dist: 42 }, tallBoard: { u: 0, v: 14, y: 0, pitch: 62, dist: 46 }, list: { u: 0, v: 14, y: 0, pitch: 24, dist: 40 }, tallList: { u: 0, v: 17, y: 0, pitch: 30, dist: 56 }, open: { u: 0, v: 14, y: 0, pitch: 25, dist: 36 }, tallOpen: { u: 0, v: 17, y: 0, pitch: 31, dist: 52 } };
const viewOf = (k) => { const c = EYES[k]; return cam(c.u, c.v, c.y, { pitch: c.pitch, dist: c.dist }); };
/** 畫面上的 (sx, sy)（0～1）→ 水面座標 */
const spot = (k, sx, sy) => {
  const c = EYES[k], asp = typeof innerWidth === 'number' ? innerWidth / innerHeight : 1.6, T = Math.tan((asp < .75 ? 25 : 21) * G), p = c.pitch * G, ang = p + Math.atan((sy - .5) * 2 * T), h = c.dist * Math.sin(p), g = h / Math.tan(Math.max(.05, ang)), deep = g * Math.cos(p) + h * Math.sin(p);
  return [c.u + (sx - .5) * 2 * T * asp * deep, c.v - c.dist * Math.cos(p) + g];
};
/** 眼睛在水面上的位置、往前、往右（天上的東西照這個排） */
export const waterEye = (k) => { const c = EYES[k], p = at(c.u, c.v - c.dist * Math.cos(c.pitch * G)); return [...p, ...F, ...R]; };
/** 借這片空的水攤開流程圖 */
export const onWater = (k, sx, sy) => at(...spot(k, sx, sy)), waterView = viewOf;
export const USE_PLACE = { name: '判斷', sub: '一道海流是一個判斷：從哪件事來、用在哪些案件、接下來哪裡會用到', cam: viewOf('list'), tall: viewOf('tallList') };
export const USE_ROLE = { born: '從這裡來', used: '又用了一次', changed: '規則改了', kept: '再驗一次，還是成立', other: '反過來的情況', unknown: '結論讀不到', doubt: '有疑慮', next: '接下來', owe: '還欠著' };
const md = (d, now) => (!d ? '' : d.slice(0, 4) === now.slice(0, 4) ? `${+d.slice(5, 7)}/${+d.slice(8)}` : `${d.slice(0, 4)}/${+d.slice(5, 7)}/${+d.slice(8)}`);
export const useDate = md;
/** 全部攤在一片水上時最多幾道，再多字會疊在一起；其餘從步驟島進去 */
const LIST = 8, RINGS = 4;
const colOf = (q) => ({ born: GOLD, changed: EMBER, next: CYAN, owe: CYAN, unknown: PALE, doubt: EMBER }[q.raw.role] || GOLD);

/** 用過幾次、幾件案子；只有來處的那次不算「用過」 */
export function useCount(u) { const L = u.steps.filter((s) => s.role !== 'unknown' && s.role !== 'doubt'); return { n: L.length, cases: [...new Set(L.map((s) => s.case))] }; }
export function useSummary(u) { const { n, cases } = useCount(u), k = u.next.length; return n < 2 ? '只遇過一次' : [`${n} 次`, `${cases.length} 件案子`, k ? `接下來 ${k} 處` : ''].filter(Boolean).join('・'); }

/** inner＝點開才放到海上；add＝一直在 */
export function buildUses(life, { add, inner, tall }) {
  const out = []; if (!life.uses?.length) return out;
  const L = [...life.uses].sort((a, b) => useCount(b).n - useCount(a).n);
  const all0 = L.filter((u) => useCount(u).n > 1), many = all0.slice(0, LIST), few = Math.min(2, L.length - all0.length), V = tall ? 'tallList' : 'list', O = tall ? 'tallOpen' : 'open';
  L.forEach((u, n) => {
    const one = useCount(u).n < 2, all = [...u.steps, ...u.next], N = all.length, m = n - all0.length;
    // 用過越多次的越近；只遇過一次的在最前面一小排，還沒成流
    const y0 = tall ? .33 : .27, y1 = few ? (tall ? .70 : .70) : .8, sy = one ? (tall ? .84 + Math.min(m, 1) * .06 : .87) : many.length < 2 ? .5 : y1 - (y1 - y0) * Math.min(n, LIST - 1) / (many.length - 1), x0 = one ? (tall ? .10 : .12 + m * .40) : tall ? .11 : .12, x1 = tall ? .90 : .74;
    const t = add({ place: 'uses', id: u.id, wk: 'use', text: u.s && (tall || one) ? u.s : u.t, full: u.rule, x: 0, z: 0, y: .05, h: one ? .9 : 1.45, left: true, first: 2, col: one ? [.74, .80, .88] : WHITE, lamp: 0, raw: u, ev: [], one, rank: one ? (m < few ? 0 : LIST) : n }); [t.x, t.z] = at(...spot(V, x0 + (one ? .02 : 0), sy - (one ? -.008 : .032)));
    if (!one) { t.note = add({ place: 'uses', id: `${u.id}/sum`, sign: true, wk: 'usum', of: t, text: useSummary(u), x: 0, z: 0, y: .02, h: .85, left: true, first: 1, col: [.70, .82, .94], lamp: 0 }); [t.note.x, t.note.z] = at(...spot(V, x0, sy + .056)); }
    // 打開：上面是來處、下面是接下來；水道只在規則改了的地方換到另一邊
    const Y0 = tall ? .275 : .285, Y1 = tall ? .725 : .86; let side = 0;
    all.forEach((s, i) => {
      const k = N < 2 ? 0 : i / (N - 1), next = i >= u.steps.length; if (s.role === 'changed') side = 1;
      const sx = (tall ? .17 : .235) + side * (tall ? .05 : .055) + Math.sin(i * 1.9 + n) * (tall ? .012 : .014), y = N < 2 ? .45 : Y0 + (Y1 - Y0) * k, gap = N < 2 ? .1 : (Y1 - Y0) / (N - 1);
      const q = inner({ place: 'uses', id: `${u.id}/${s.id}`, wk: 'ustep', owner: t, i, next, text: [md(s.d, life.now), s.t].filter(Boolean).join('　'), full: s.t, x: 0, z: 0, y: .05, h: tall && s.t.length + s.d.length > 22 ? 1.02 : 1.25, left: true, first: 2, col: next ? CYAN : s.role === 'unknown' ? PALE : WHITE, lamp: 0, d: s.d, raw: s });
      q.home = at(...spot(V, one ? x0 : x0 + (x1 - x0) * k, sy + Math.sin(i * 1.3 + n) * .005)); q.open = at(...spot(O, sx, y)); q.nameAt = at(...spot(O, sx + (tall ? .035 : .018), y + .012)); q.subAt = at(...spot(O, sx + (tall ? .035 : .018), y + .012 + Math.min(tall ? .036 : .048, gap * .5))); [q.x, q.z] = q.home; q.scr = [sx, y]; t.ev.push(q);
      if (s.got) q.sub = inner({ place: 'uses', id: `${u.id}/${s.id}/got`, sign: true, wk: 'ugot', owner: t, of: q, text: s.gotS || s.got, x: 0, z: 0, y: .05, h: .8, left: true, first: 1, col: next ? [.62, .80, .92] : s.role === 'unknown' ? [.55, .62, .72] : [1, .84, .56], lamp: 0, raw: {} });
      if (s.off) { const e = spot(O, sx - (tall ? .10 : .10), y + gap * .62); q.off = inner({ place: 'uses', id: `${u.id}/${s.id}/off`, sign: true, wk: 'uoff', owner: t, of: q, text: s.off, x: 0, z: 0, y: .05, h: .8, col: [.62, .66, .74], lamp: 0, raw: {} }); [q.off.x, q.off.z] = at(...spot(O, sx - (tall ? .10 : .115), y + gap * .62 + .03)); q.offAt = at(...e); }
    });
    // 換到業務的另一步，就在流的左邊寫出是哪一步
    let was = ''; const boats = t.ev.filter((q, i) => !q.next && all.findIndex((x) => x.case === all[i].case) === i).map((q) => q.scr[1] + .006); if (!tall) all.forEach((s, i) => { const nm = life.stopName?.(s.stop, useHome(u)); if (!nm || s.stop === was) return; was = s.stop; const q = t.ev[i], ship = i === 0, low = !s.next && !t.ev[i].next && all.findIndex((x) => x.case === s.case) === i, y = q.scr[1] + (ship ? .046 : low ? .058 : .012); if (boats.some((b) => Math.abs(b - y) < .036)) return; const g = inner({ place: 'uses', id: `${u.id}/${s.id}/at`, sign: true, wk: 'usec', owner: t, text: nm, x: 0, z: 0, y: .05, h: .72, first: 1, col: [.66, .84, .96], lamp: 0, raw: {} }); [g.x, g.z] = at(...spot(O, ship ? .065 : q.scr[0] - .075, y)); }); // 會被船蓋住的不寫，點開那一次看得到
    // 三段的名字寫在流的左邊；船停在每件案子第一次用到它的地方
    const mark = (q, id, text) => { const g = inner({ place: 'uses', id: `${u.id}/${id}`, sign: true, wk: 'usec', owner: t, text, x: 0, z: 0, y: .05, h: .8, first: 1, col: GOLD, lamp: 0, raw: {} }); [g.x, g.z] = at(...spot(O, tall ? .075 : .065, q.scr[1] + .012)); g.of = q; return g; };
    if (t.ev[0]) mark(t.ev[0], 'from', '從哪來'); const later = t.ev.filter((q) => q.i && !q.next), u1 = later.find((q) => q.scr[1] - t.ev[0].scr[1] > .055) || later[0], n1 = t.ev.find((q) => q.next); if (u1) mark(u1, 'use', '用在哪'); if (n1) mark(n1, 'next', '接下來');
    t.ships = []; const seen = new Set(); for (const q of t.ev) { if (!q.raw.case || seen.has(q.raw.case) || q.next) continue; seen.add(q.raw.case); const s = { q, open: at(...spot(O, q.scr[0] - (tall ? .07 : .075), q.scr[1] + (tall ? .042 : .006))), home: q.i ? [q.home[0] + F[0] * 1.5, q.home[1] + F[1] * 1.5] : at(...spot(V, x0 - (tall ? .035 : .038), sy)) }; t.ships.push(s); }
    if (t.ships.length === 1 && !tall) { const q = t.ships[0].q, g = inner({ place: 'uses', id: `${u.id}/ship`, sign: true, wk: 'usec', owner: t, text: q.raw.case.length > 9 ? q.raw.case.slice(0, 8) + '…' : q.raw.case, x: 0, z: 0, y: .05, h: .72, first: 1, col: [.74, .82, .90], lamp: 0, raw: {} }); [g.x, g.z] = at(...spot(O, q.scr[0] - .075, q.scr[1] + .045)); }
    out.push(t);
  });
  return out;
}
/** 眼前出不出現 */
export function usesShow(t, w) {
  const sel = w.sel, own = sel?.owner || sel; if (own?.wk !== 'use') return t.owner || (t.of || t).rank >= LIST ? 0 : 1;
  if (!t.owner) return 0; // 打開之後，名字在旁邊的說明裡
  if (t.owner !== own) return 0;
  return sel.wk === 'ustep' && t !== sel && t.of !== sel && t.wk !== 'usec' ? .55 : 1;
}
export function usesCamera(t, wide) { void t; return viewOf(wide ? 'open' : 'tallOpen'); }

/** 這一步靠哪些判斷：從這裡開始的在前，流過來的在後 */
export function judgesAt(uses, key) {
  const out = []; if (!key) return out; for (const u of uses || []) { const all = [...u.steps, ...u.next], n = u.steps.filter((s) => s.stop === key).length, nx = u.next.filter((s) => s.stop === key).length; if (n || nx) out.push({ u, n, nx, from: all[0].stop, home: all[0].stop === key }); }
  return out.sort((a, b) => b.home - a.home || b.n - a.n);
}
export const useHome = (u) => u.steps[0]?.stop || '';
/** 判斷走過哪幾座島：同一座連著的只算一次 */
export const useRoute = (u) => [...u.steps, ...u.next].map((s) => s.stop).filter((k, i, L) => k && k !== L[i - 1]);

export class Uses {
  constructor(list) { this.L = list; this.k = new Map(); }
  tick(w, still) {
    let busy = false; const own = w.place === 'uses' ? w.sel?.owner || w.sel : null;
    for (const t of this.L) {
      const go = own === t ? 1 : 0; let k = this.k.get(t) || 0; if (k !== go) { k += (go - k) * (still ? 1 : .08); if (Math.abs(go - k) < .004) k = go; else busy = true; this.k.set(t, k); }
      const e = k * k * (3 - 2 * k); if (!go && !k) continue;
      for (const q of t.ev) { const X = q.home[0] + (q.open[0] - q.home[0]) * e, Z = q.home[1] + (q.open[1] - q.home[1]) * e; q.p = [X, Z]; [q.x, q.z] = q.nameAt; if (q.sub) [q.sub.x, q.sub.z] = q.subAt; }
    }
    return busy;
  }
  /** 業務群島上：每個判斷是一圈繞著島的水流，用到別的步驟就流過去；還沒發生的是虛線 */
  _isles(arch) {
    if (this._arch === arch) return this.isl; this._arch = arch; this.isl = []; const cnt = new Map();
    for (const t of this.L) {
      const u = t.raw, home = arch.islandByKey.get(useHome(u)); if (!home) continue;
      const n = cnt.get(home) || 0; cnt.set(home, n + 1); const r = home.coastR * 1.18 + .34 + n * .3, ring = []; if (n < RINGS) for (let i = 0; i <= 40; i++) { const g = n * 1.7 + i / 40 * 5.5; ring.push([home.wx + Math.cos(g) * r, .06, home.wz + Math.sin(g) * r]); }
      const ways = [], seen = new Set(), all = [...u.steps.map((s) => [s, 0]), ...u.next.map((s) => [s, 1])];
      for (let i = 1; i < all.length; i++) { const a = arch.islandByKey.get(all[i - 1][0].stop), b = arch.islandByKey.get(all[i][0].stop); if (!a || !b || a === b) continue; const k = [a.key, b.key].sort().join(); if (seen.has(k)) continue; seen.add(k);
        const dx = b.wx - a.wx, dz = b.wz - a.wz, l = Math.hypot(dx, dz) || 1, P = [], s0 = (a.coastR + .4) / l, s1 = 1 - (b.coastR + .4) / l, bow = Math.min(5, l * .2) * (n % 2 ? -1 : 1); for (let j = 0; j <= 30; j++) { const f = s0 + (s1 - s0) * j / 30, h = Math.sin(j / 30 * Math.PI) * bow; P.push([a.wx + dx * f - dz / l * h, .06, a.wz + dz * f + dx / l * h]); }
        ways.push({ P, next: !!all[i][1], ends: [a.key, b.key] }); }
      this.isl.push({ t, u, home, ring, ways });
    }
    return this.isl;
  }
  isles(seg, w) {
    const at = w.judgeAt; for (const o of this._isles(w.s.arch)) {
      const mine = at?.L.find((j) => j.u === o.u), a = !at ? .5 : mine ? .55 : .12, hot = at?.hot === o.u ? 1.25 : 1;
      for (let i = 1; i < o.ring.length; i++) seg(o.ring[i - 1], o.ring[i], CYAN, a * hot * (.25 + .75 * i / o.ring.length), 2);
      for (const y of o.ways) for (let i = 1; i < y.P.length; i++) { seg(y.P[i - 1], y.P[i], CYAN, a * hot * .9, 2.2, y.next ? 1 : 0); if (!y.next) seg(y.P[i - 1], y.P[i], CYAN, a * .13, 11); }
      if (mine) { // 一條水從島邊流出來，順著左側串起每一個判斷，不穿過字
        const i = at.L.indexOf(mine), p = mine.p, isl = w.s.arch.islandByKey.get(at.key), v = i ? at.L[i - 1].p : (() => { const dx = p[0] - isl.wx, dz = p[1] - isl.wz, l = Math.hypot(dx, dz) || 1; return [isl.wx + dx / l * isl.coastR, isl.wz + dz / l * isl.coastR]; })(); seg([v[0], .06, v[1]], [p[0], .06, p[1]], CYAN, .55 * hot, 2.2); seg([v[0], .06, v[1]], [p[0], .06, p[1]], CYAN, .10, 12);
      }
    }
  }
  isleLights(pts, t, s, w) {
    const at = w.judgeAt, still = s.reducedMotion; for (const [n, o] of this._isles(s.arch).entries()) {
      const mine = at?.L.find((j) => j.u === o.u), a = !at ? .9 : mine ? 1 : .15, run = (P, k, sp, z) => { if (P.length > 1) for (let i = 0; i < k; i++) { const f = ((i / k + (still ? 0 : t * sp) + n * .13) % 1) * (P.length - 1), j = Math.floor(f), p = P[j], q = P[Math.min(j + 1, P.length - 1)], e = f - j; pts.push(p[0] + (q[0] - p[0]) * e, .1, p[2] + (q[2] - p[2]) * e, z, ...CYAN, a * .9); } };
      run(o.ring, 5, .05, 17); for (const y of o.ways) run(y.P, y.next ? 3 : 7, .06, 16);
      if (mine) pts.push(mine.p[0], .14, mine.p[1], 34, ...GOLD, 1, mine.p[0], .14, mine.p[1], 84, ...CYAN, .25);
    }
  }
  /** 一段一段的水流，轉彎是圓的 */
  _path(t, k) { const P = t.ev.map((q) => q.p && k ? q.p : q.home), O = []; for (let i = 0; i + 1 < P.length; i++) { const a = P[i - 1] || P[i], b = P[i], c = P[i + 1], d = P[i + 2] || c; for (let j = 0; j < 14; j++) { const u = j / 14, f = (n) => .5 * (2 * b[n] + (c[n] - a[n]) * u + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * u * u + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * u * u * u); O.push([f(0), .06, f(1), i + u]); } } const e = P[P.length - 1]; if (e) O.push([e[0], .06, e[1], P.length - 1]); return O; }
  draw(seg, s, w) {
    const own = w.sel?.owner || w.sel;
    for (const t of this.L) {
      const k = this.k.get(t) || 0, on = own === t, hot = w.hot === t, m = (own || t.rank >= LIST) && !on ? 0 : 1, last = t.raw.steps.length - 1, P = this._path(t, k); t.path = P;
      for (let i = 1; i < P.length; i++) { const nx = P[i][3] > last + .01, a = (nx ? .62 : t.one ? .3 : .72) * m * (hot || on ? 1.15 : .8), c = nx ? CYAN : GOLD; seg(P[i - 1], P[i], c, a, (on ? 4 : 3.4) * (nx ? .7 : 1), nx ? 1 : 0); if (!nx) seg(P[i - 1], P[i], c, a * .16, on ? 18 : 14); }
      if (on && k > .3) for (const q of t.ev) if (q.offAt && q.p) { const B = q.offAt; let l = null; for (let i = 0; i <= 16; i++) { const u = i / 16, n = [q.p[0] + (B[0] - q.p[0]) * u * u, .06, q.p[1] + (B[1] - q.p[1]) * u]; if (l) seg(l, n, PALE, .75 * k * (1 - u * .7), 2.4, 1); l = n; } }
      if (on) for (const h of t.ships) { const q = h.q; if (q.p) seg([h.open[0], .1, h.open[1]], [q.p[0], .1, q.p[1]], [1, .74, .46], .4 * k, 1.3); }
    }
  }
  ships(B, w, t, still) {
    const yaw = Math.atan2(R[0] * .93 + F[0] * .36, R[1] * .93 + F[1] * .36), own = w.sel?.owner || w.sel;
    for (const o of this.L) { const k = this.k.get(o) || 0; const m = (own || o.rank >= LIST) && own !== o ? 0 : 1; if (m && (!o.one || k > .05)) o.ships.forEach((h, i) => { const e = k * k * (3 - 2 * k), x = h.home[0] + (h.open[0] - h.home[0]) * e, z = h.home[1] + (h.open[1] - h.home[1]) * e; B.push(x, .03 + (still ? 0 : Math.sin(t * 1.7 + i) * .03), z, yaw, still ? 0 : Math.sin(t * 1.2 + i) * .04, still ? 0 : Math.cos(t * 1.4 + i * 2) * .04, (1.25 + k * .1) * (o.one ? k : 1), 1, w.sel === h.q ? 1 : 0, 0); }); }
  }
  lights(pts, t, s, w) {
    const own = w.sel?.owner || w.sel, still = s.reducedMotion;
    for (const o of this.L) {
      const on = own === o, m = (own || o.rank >= LIST) && !on ? 0 : 1; if (!m) continue;
      for (const q of o.ev) { const p = q.p && (this.k.get(o) || 0) ? q.p : q.home, c = colOf(q), up = (q.hw || 0) + (w.sel === q ? 1 : 0), z = (on ? 40 : o.one ? 20 : 30) * (q.raw.role === 'born' ? 1.35 : 1) + up * 18, dim = q.raw.role === 'unknown' ? .45 : 1, br = q.next && !still ? .7 + .3 * Math.sin(t * 1.8 + q.i) : 1; pts.push(p[0], .16, p[1], z, c[0], c[1], c[2], .95 * m * dim * br, p[0], .16, p[1], z * 2.4, c[0], c[1] * .8, c[2] * .7, .22 * m * dim * br); }
      const P = o.path; if (P?.length > 2 && !still) for (let i = 0; i < (on ? 26 : 9); i++) { const f = ((i * .618 + t * (on ? .035 : .05)) % 1) * (P.length - 1), j = Math.floor(f), a = P[j], b = P[Math.min(j + 1, P.length - 1)], u = f - j, nx = a[3] > o.raw.steps.length - 1, c = nx ? CYAN : GOLD; pts.push(a[0] + (b[0] - a[0]) * u, .08, a[2] + (b[2] - a[2]) * u, on ? 15 : 10, c[0], c[1], c[2], (o.one ? .3 : .7) * m); }
    }
  }
  /** 點得到水流與每一盞燈 */
  hit(q, w) {
    const own = w.sel?.owner || w.sel, box = (p, r) => { const a = w.s.project(p[0], .15, p[1]); return a ? { left: a.x - r, right: a.x + r, top: a.y - r, bottom: a.y + r } : null; };
    if (q.wk === 'ustep' && q.owner === own && q.p) return box(q.p, 16);
    if (q.wk === 'use' && !own && q.rank < LIST) { const a = w.s.project(q.ev[0].home[0], .1, q.ev[0].home[1]), b = w.s.project(q.ev[q.ev.length - 1].home[0], .1, q.ev[q.ev.length - 1].home[1]); return a && b ? { left: Math.min(a.x, b.x) - 14, right: Math.max(a.x, b.x) + 14, top: Math.min(a.y, b.y) - 16, bottom: Math.max(a.y, b.y) + 18 } : null; }
    return null;
  }
}

// ── 說明與網址 ──
/** 旁邊那一塊：一次只講一件 */
export function useNote(t, { esc, longDate }) {
  const r = t.raw, p = (x, c = '') => (x ? `<p class="${c}">${esc(x)}</p>` : ''), cap = (x) => (x ? `<div class="tn-cap">${esc(x)}</div>` : '');
  if (t.wk === 'use') return `<div class="tn-when">${esc(useSummary(r))}</div><h2 class="tn-rule">${esc(r.rule)}</h2>${p(r.why)}${cap(useCount(r).n < 2 ? '只在一件事上用過，還不能當成慣例。' : '')}`;
  const row = (k, x) => (x ? `<p><span class="tn-d">${k}</span>${esc(x)}</p>` : '');
  return `<div class="tn-when">${esc([USE_ROLE[r.role], r.d && longDate(r.d)].filter(Boolean).join('・'))}</div><h2>${esc(t.full)}</h2>${row('遇到', r.met)}${row('怎麼選', r.chose)}${row(t.next ? '會用到' : '結果', r.got)}${r.quote ? `<p class="tn-old">「${esc(r.quote)}」</p>${cap(r.from)}` : ''}${cap(r.guess ? '這一筆是照紀錄推的，還沒發生。' : '')}${cap(r.hand && !t.next ? '這次沒有事件檔，歸在哪一步是看紀錄判讀的。' : '')}`;
}
/** 案件裡哪一件事用到哪個判斷、接下來會碰到哪個 */
export function usesOfCase(life, name) {
  const by = new Map(), next = []; for (const u of life.uses || []) { for (const s of u.steps) if (s.case === name && s.ev) by.set(s.ev, [...(by.get(s.ev) || []), { u, s }]); for (const s of u.next) if (s.case === name) next.push({ u, s }); }
  return { by, next, list: (life.uses || []).filter((u) => u.steps.some((s) => s.case === name)) };
}
export function useFlow(o, frame, now) {
  const all = [...o.raw.steps, ...o.raw.next.map((s) => ({ ...s, next: true }))];
  return { ...frame, look: 'wake', key: `${o.key}/~walk`, items: all.map((s) => ({ id: s.id, d: s.d, cap: [md(s.d, now), s.case, USE_ROLE[s.role]].filter(Boolean).join('　'), t: s.t, lamp: s.next ? CYAN : s.role === 'changed' ? EMBER : undefined, use: s, say: [s.met && `遇到：${s.met}`, s.chose && `怎麼選：${s.chose}`, s.got && { t: `${s.next ? '會用到' : '結果'}：${s.got}`, tone: 'gold' }, s.quote && { t: `「${s.quote}」`, tone: 'cyan' }, s.from && { t: s.from, tone: 'soft' }].filter(Boolean) })) };
}
