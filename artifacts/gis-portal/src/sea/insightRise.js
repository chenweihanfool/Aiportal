// 心得「從新到舊」：高低就是時間。剛想通的貼著海面、又大又暖；越久升得越高、越小越冷。
// 每一則用光線接到它延續的舊心得，線上寫著怎麼變的。點一則：以前的排在它上面、後來的排在它下面。對不到紀錄的不連。
import { hashStr } from './chart.js';
import { EYE, dirOf } from './sky.js';

const DAY = 864e5, FAR = 270, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, ease = (u) => u * u * (3 - 2 * u);
const WARM = [1, .84, .52], COLD = [.60, .74, 1], WHITE = [1, .96, .88], SOFT = [.82, .88, .96], MUTE = [.62, .70, .82];
export const TIE_COL = { 更進一步: [.62, .92, 1], 又一次: [1, .86, .58], 改變了: [1, .66, .50], 兩邊拉扯: [.84, .74, 1] };
const ageOf = (d, now) => Math.max(0, Math.round((Date.parse(now) - Date.parse(d)) / DAY));
/** 多久以前，講人話 */
export const agoText = (d, now) => { const n = ageOf(d, now); return n < 3 ? ['今天', '昨天', '前天'][n] : n < 31 ? `${n} 天前` : n < 365 ? `${Math.max(1, Math.round(n / 30.4))} 個月前` : n < 730 ? `${Math.floor(n / 365)} 年多前` : `${Math.floor(n / 365)} 年前`; };
export const dayText = (d, now) => `${d.slice(0, 4) === now.slice(0, 4) || ageOf(d, now) < 200 ? '' : `${d.slice(0, 4)} 年 `}${+d.slice(5, 7)} 月 ${+d.slice(8, 10)} 日`;
const whenText = (d, now) => (ageOf(d, now) < 31 ? `${agoText(d, now)}・${dayText(d, now)}` : `${dayText(d, now)}・${agoText(d, now)}`);
const wide1 = (c) => (c.charCodeAt(0) < 256 ? .56 : 1), wOf = (s) => [...s].reduce((a, c) => a + wide1(c), 0);
/** 斷行：英文數字不拆開，標點不站在行首 */
export function wrapText(s, n) { // 最後一行只剩一兩個字：整段縮窄一點重斷，行長比較平均
  let L = wrapLine(s, n); for (let m = n - 1; m >= n * .6 && L.length > 1 && wOf(L[L.length - 1]) < 4; m--) { const q = wrapLine(s, m); if (q.length > L.length) break; L = q; } return L;
}
function wrapLine(s, n) {
  const L = []; let o = '', w = 0;
  for (const k of s.match(/[A-Za-z0-9.:+\-/]+|\s+|./gu) || []) {
    const q = wOf(k); if (w + q > n && o && !/^[，。、；：！？」）—…]/.test(k)) { L.push(o.trim()); o = ''; w = 0; }
    if (!o && /^\s+$/.test(k)) continue; o += k; w += q;
  }
  if (o.trim()) L.push(o.trim()); return L;
}
/** 接著的那幾則：管線判好的；沒有就只用萃取時記下的那一則 */
export const tiesOf = (i) => (i.ties?.length ? i.ties : i.after ? [{ id: i.after, k: { 修正: '更進一步', 推翻: '改變了' }[i.rel] || '又一次', how: '', why: '' }] : []);

export class Rise {
  constructor(stars, now, tall) {
    this.now = now; this.tall = tall; this.things = []; this.key = ''; this.mode = { k: 'rise' }; this.lines = []; this.ticks = [];
    this.stars = [...stars].sort((a, b) => b.d.localeCompare(a.d) || (b.raw.tm || '').localeCompare(a.raw.tm || '')); this.by = new Map(stars.map((t) => [t.id, t]));
    const add = (id, text, of, px, col, x = {}) => { const t = { place: 'heart', id, rise: true, sign: true, bk: 'rise', of, text, full: text, x: 0, y: -900, z: 0, h: 4, px, left: true, first: 2, col, lamp: 0, at: [0, 0], on: false, ...x }; this.things.push(t); return t; };
    this.next = new Map(); this.ties = [];
    for (const t of this.stars) {
      t.home = [t.x, t.y, t.z]; t.age = ageOf(t.d, now); t.fr = Math.exp(-t.age / 30);
      t.say = { when: add(`w-${t.id}`, whenText(t.d, now), t, 14, MUTE), rows: wrapText(t.full, tall ? 18 : 15).map((s, n) => add(`l${n}-${t.id}`, s, t, 16, SOFT)) };
    }
    for (const t of this.stars) {
      t.prev = tiesOf(t.raw).filter((r) => this.by.has(r.id) && r.id !== t.id).map((r) => ({ ...r, how: r.how || (r.why ? r.k : ''), a: t, b: this.by.get(r.id), col: TIE_COL[r.k] || TIE_COL.更進一步 }));
      for (const r of t.prev) { this.ties.push(r); (this.next.get(r.b) || this.next.set(r.b, []).get(r.b)).push(r); if (r.how) r.tag = add(`h-${t.id}-${r.id}`, r.how, t, 14, r.col); }
    }
    this.marks = [[30, '一個月前'], [91, '三個月前'], [182, '半年前'], [365, '一年前']].map(([n, s]) => ({ n, t: add(`t-${n}`, s, null, 13, [.52, .62, .76], { left: false, right: true, first: 1 }) }));
  }
  modeOf(w) { if (!this.stars.length || (w.place && w.place !== 'heart')) return { k: 'home' }; const f = w.match && !w.sel?.mind && (w.mindFilter || 'all') === 'all' ? this.stars.filter((t) => w.match.has(t.key)) : []; if (f.length) return { k: 'find', hits: f }; return w.sel?.mind === 'ins' ? { k: 'ego', sel: w.sel } : !w.sel?.mind && (w.mindFilter || 'all') === 'all' ? { k: 'rise' } : { k: 'home' }; }
  get active() { return !!this.C && this.mode.k !== 'home'; }
  /** 畫面上的點 → 世界座標（心得鏡頭前 FAR 遠的那面） */
  _at(x, y) { const { F, R, U, T, W, H } = this.C, a = (x / W - .5) * 2 * T * W / H, b = (.5 - y / H) * 2 * T; return [0, 1, 2].map((i) => EYE[i] + (F[i] + R[i] * a + U[i] * b) * FAR); }
  _hud() {
    const { W, H } = this.C; return this.tall
      ? [[0, 0, W, 188], [0, H - 66, W, H]] : [[0, 0, W, 56], [0, 0, 446, 210], [W - 300, 0, W, 112], [0, H - 84, W, H]];
  }
  _size(t, px) { const R = [t.say.when, ...t.say.rows]; return { w: Math.max(wOf(R[0].text) * (px - 2), ...t.say.rows.map((r) => wOf(r.text) * px)) + (this.tall ? 34 : 18), h: px * 1.5 + t.say.rows.length * px * 1.42 }; }
  /** 一則的字：星在左，日期在星旁邊，全文往下排 */
  _put(t, x, y, px, hot, bare) {
    const S = this._size(t, px), X = this.tall ? 46 : x + 16, W = t.say.when; W.px = px - 2; W.col = hot ? WARM : MUTE; W.on = true; W.at = [X, y + px * .72]; if (bare) S.h = px * 1.5;
    t.say.rows.forEach((r, n) => { r.px = px; r.col = hot ? WHITE : SOFT; r.on = !bare; r.at = [X, y + px * .72 + (n + 1) * px * 1.42]; });
    t.to = [x, y]; t.shown = true; this.boxes.push(Object.assign([x - 8, y - px * .8, x + S.w, y - px * .8 + S.h], { of: t }));
  }
  _clash(b, g = 8) { return this.boxes.some((q) => b[0] < q[2] + g && b[2] + g > q[0] && b[1] < q[3] + g && b[3] + g > q[1]); }
  /** low：false＝順著彎；true＝先橫後直；數字＝先直到那裡再彎；{ hop }＝同一排的兩則，從字的上方跨過去 */
  _curve(a, b, n = 20, low = false) {
    if (low?.hop) return Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [mix(a[0], b[0], ease(ease(u))), mix(a[1], b[1], u) - low.hop * Math.sin(Math.PI * u) ** .3]; });
    return Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [mix(a[0], b[0], ease(low === true ? Math.min(1, u * 2.6) : low ? Math.max(0, (u - low) / (1 - low)) : u)), mix(a[1], b[1], u)]; }); }
  /** 線壓到幾個點的字 */
  _hits(r, low) { const T = this.stars.filter((t) => t.shown).map((t) => { const W = t.say.when, L = t.say.rows.filter((q) => q.on).pop() || W, S = this._size(t, W.px + 2); return [W.at[0] - 3, W.at[1] - W.px - 1, t.to[0] + S.w, L.at[1] + 5]; }); return this._curve(r.a.to, r.b.to, 60, low).filter((p) => T.some((q) => p[0] > q[0] && p[0] < q[2] && p[1] > q[1] && p[1] < q[3])).length; }
  /** 換個彎法；怎麼彎都會壓到字的，這條不畫，對方沒有別條線就收成星點（點開仍看得到） */
  _bend(keep) {
    this._turnLines(); for (let g = this.lines.length; g > 0; g--) {
      const bad = this.lines.map((r) => [this._hits(r, r.low), r]).filter((q) => q[0]).sort((p, q) => q[0] - p[0])[0]; if (!bad) return;
      const r = bad[1]; this.lines = this.lines.filter((q) => q !== r);
      for (const t of [r.a, r.b]) if (!keep.includes(t) && !this.lines.some((q) => q.a === t || q.b === t)) { t.shown = false; for (const q of [t.say.when, ...t.say.rows]) q.on = false; this.boxes = this.boxes.filter((q) => q.of !== t); }
      this._turnLines();
    }
  }
  _turnLines() { for (const r of this.lines) { if (r.low?.hop) continue; let best = this._hits(r, r.low); for (const c of [false, true, .3, .5, .7, .85]) { if (!best) break; const n = this._hits(r, c); if (n < best) { best = n; r.low = c; } } } }
  _cross(a, b) { let n = 0; for (const p of this._curve(a, b).slice(1, -1)) if (this.boxes.some((q) => p[0] > q[0] + 6 && p[0] < q[2] + 6 && p[1] > q[1] && p[1] < q[3])) n++; return n; }
  /** 找離想要的位置最近、不壓到別人、連線也不穿過字的地方；真的沒有就只留星點 */
  _seat(t, x, y, px, from, lim) {
    const S = this._size(t, px); let best = null, bs = 1e9;
    for (const dy of [0, -14, 14, -28, 28, -44, 44, -62, 62, -84, 84]) for (let cx = lim[0]; cx <= lim[1] - S.w; cx += this.tall ? 9 : 22) {
      const cy = y + dy, b = [cx - 8, cy - px * .8, cx + S.w, cy - px * .8 + S.h]; if (this._clash(b, this.tall ? 5 : 12)) continue;
      const k = Math.abs(cx - x) + Math.abs(dy) * 2.2 + from.reduce((s, f) => s + this._cross(f, [cx, cy]) * 400 + (this._through(f, [cx, cy], b) ? 400 : 0), 0); if (k < bs) { bs = k; best = [cx, cy]; }
    }
    if (best) this._put(t, best[0], best[1], px, false); return !!best;
  }
  _through(a, b, q) { return this._curve(a, b).slice(0, -2).some((p) => p[0] > q[0] + 10 && p[0] < q[2] && p[1] > q[1] && p[1] < q[3]); }
  _tag(r) {
    if (!r.tag) return;
    if (this.tall) { const g = r.low === true ? r.a : r.b, o = g.say.when; if (g.tagged) return; g.tagged = true; r.tag.px = 13; r.tag.on = true; r.tag.at = [o.at[0] + wOf(o.text) * o.px + 12, o.at[1]]; return; } // 手機：接在對方那則的日期後面
    const P = this._curve(r.a.to, r.b.to, 20, r.low), w = wOf(r.how) * 14 + 6, over = r.low === true || !!r.low?.hop;
    for (const n of r.low === true ? [6, 5, 4, 7, 3, 8, 2, 9, 10, 12] : [10, 8, 12, 6, 14, 5, 15, 4, 16]) for (const s of [1, -1]) {
      const x = P[n][0], l = s > 0 ? x + 9 : x - w - 9, on = over ? P.filter((p) => p[0] > l - 10 && p[0] < l + w + 10).map((p) => p[1]) : [], y = on.length ? Math.min(P[n][1], ...on) - 17 : P[n][1], b = [l, y - 12, l + w, y + 12]; if (l < 8 || l + w > this.C.W - 8 || this._clash(b, 3)) continue;
      if (this._curve(r.a.to, r.b.to, 90, r.low).some((p) => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3])) continue;
      if (this.lines.some((q) => q !== r && this._curve(q.a.to, q.b.to, 90, q.low).some((p) => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3]))) continue;
      r.tag.on = true; r.tag.at = [l, y + 10]; this.boxes.push(b); return;
    }
    const t = r.low === true ? r.a : r.b, o = t.say.when, l = o.at[0] + wOf(o.text) * o.px + 12, y = o.at[1], b = [l, y - 18, l + w, y]; // 線旁沒位置：接在那一則的日期後面
    if (l + w < this.C.W - 8 && !this.boxes.some((q) => !(q[0] === t.to[0] - 8 && Math.abs(q[1] - t.to[1]) < 20) && b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]) && !this.lines.some((q) => this._curve(q.a.to, q.b.to, 90, q.low).some((p) => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3]))) { r.tag.on = true; r.tag.at = [l, y]; this.boxes.push(b); return; }
    const d = t.say.rows.filter((q) => q.on).pop() || o, u = d.at[1] + 24, c = [d.at[0], u - 14, d.at[0] + w, u + 4]; // 再不行就接在那一則的最後一行下面
    if (!this._clash(c, 0) && !this.lines.some((q) => this._curve(q.a.to, q.b.to, 90, q.low).some((p) => p[0] > c[0] && p[0] < c[2] && p[1] > c[1] && p[1] < c[3]))) { r.tag.on = true; r.tag.at = [d.at[0], u]; this.boxes.push(c); }
  }
  _yOf(age, lo, hi) { const max = this.stars[this.stars.length - 1]?.age || 365, g = (n) => Math.log(1 + n / 12) / Math.log(1 + Math.max(365, max) / 12); return mix(lo, hi, clamp(g(age), 0, 1)); }
  _rise() {
    const { W, H } = this.C, tall = this.tall, n = tall ? 3 : W >= 1500 ? 5 : W >= 1150 ? 4 : 3, px = tall ? 15 : W >= 1700 ? 19 : W >= 1300 ? 17 : 16, lead = this.stars.slice(0, n), hs = lead.map((t) => this._size(t, px).h);
    let lo; const hi = tall ? 204 : 84, lim = [tall ? 16 : 34, W - (tall ? 8 : 96)];
    if (tall) { let y = H - 78; lead.forEach((t, i) => { y -= hs[i]; this._put(t, 16 + i * 7, y + px * .8, px, true); y -= 10; }); lo = y - 20; }
    else { lo = H - 98 - Math.max(0, ...hs); const ws = lead.map((t) => this._size(t, px).w), gap = Math.max(18, (W - 150 - ws.reduce((a, b) => a + b, 0)) / Math.max(1, n - 1)); let x = 44; lead.forEach((t, i) => { this._put(t, x, lo + px * .8, px, true); x += ws[i] + Math.min(gap, 130); }); }
    this.lo = lo; this.hi = hi;
    // 每一則接著的舊心得：日期近的先坐
    const want = new Map(), hops = []; lead.forEach((t) => t.prev.slice(0, 2).forEach((r, j) => { if (r.b.shown) { if (!tall) { r.low = { hop: 36 + hops.length % 3 * 26 }; hops.push(r); } return this.lines.push(r); } (want.get(r.b) || want.set(r.b, []).get(r.b)).push({ r, x: t.to[0] + (tall ? 8 : j * 130 - 10) }); }));
    if (tall) { this._stack([...want].map(([b, L]) => ({ b, x: L[0].r.a.to[0], L: L.map((q) => q.r) })), lo - 8, hi, px - 1); want.clear(); }
    const over = Math.max(0, ...hops.map((r) => r.low.hop)), strips = hops.map((r) => [Math.min(r.a.to[0], r.b.to[0]), lo - r.low.hop - 26, Math.max(r.a.to[0], r.b.to[0]), lo - r.low.hop + 12]); this.boxes.push(...strips);
    for (const [b, L] of [...want].sort((p, q) => p[0].age - q[0].age)) { const y = Math.min(lo - 84 - over, this._yOf(b.age, lo, hi)); b.to = [L[0].x, y]; this._seat(b, L[0].x, y, px - (tall ? 1 : 2), L.map((q) => q.r.a.to), lim); this.lines.push(...L.map((q) => q.r)); }
    this.boxes = this.boxes.filter((q) => !strips.includes(q)); this._bend(lead); this._rest(1); this.lines.forEach((r) => this._tag(r));
    for (const m of this.marks) { const y = this._yOf(m.n, lo, hi), b = [W - 84, y - 20, W - 8, y + 2]; m.y = y; if (!tall && y > 118) { m.t.on = true; m.t.at = [W - 18, y - 2]; this.boxes.push(b); } }
  }
  /** 手機：舊的一則一則往上疊，放不下的只留星點（說明欄裡仍列得到） */
  _stack(L, lo, hi, px, most = 46) {
    L.sort((p, q) => p.b.age - q.b.age); const hs = L.map((q) => this._size(q.b, px).h); let n = L.length, sum = hs.reduce((a, b) => a + b, 0) + n * 10; while (n && sum > lo - hi) sum -= hs[--n] + 10;
    const gap = n ? Math.min(most, (lo - hi - sum) / n) : 0; let y = lo; for (let i = 0; i < n; i++) { const q = L[i]; y -= hs[i] + gap; this._put(q.b, q.x, y + px * .8, px, false); y -= 10; this.lines.push(...q.L); }
    return y;
  }
  /** 其餘的星：高低照時間，左右散開，不站在字上 */
  _rest() {
    const { W } = this.C; for (const t of this.stars) { if (t.shown || this.lines.some((r) => r.b === t)) continue; const y = Math.min(this.lo - 26, this._yOf(t.age, this.lo, this.hi)); let x = 0; for (let k = 0; k < 24; k++) { x = 20 + ((hashStr(t.id) + k * .381966) % 1) * (W - 130 * (this.tall ? .3 : 1)); if (!this._clash([x - 8, y - 8, x + 8, y + 8], 4)) break; } t.to = [x, y]; }
  }
  /** 搜尋：找到的那幾則整句寫出來，高低仍照時間；放不下的由短標接手 */
  _find(hits) {
    const { W, H } = this.C, tall = this.tall, px = tall ? 14 : 17; this.lo = H - 96; this.hi = tall ? 204 : 84;
    if (tall) this._stack(hits.slice(0, 8).map((b) => ({ b, x: 16, L: [] })), this.lo, this.hi, px);
    else hits.slice(0, 8).forEach((b, i) => { const h = this._size(b, px).h; this._seat(b, 420 + (i * .382 % 1) * (W - 900), Math.min(H - 100 - h, this._yOf(b.age, this.lo, this.hi)), px, [], [400, W - 96]); });
    for (const t of hits) if (t.shown) { t.say.when.col = WARM; for (const r of t.say.rows) r.col = WHITE; }
    this._rest();
  }
  _ego(sel) {
    const { W, H } = this.C, tall = this.tall, old = sel.prev.slice(0, 3), seen = new Set([sel, ...old.map((r) => r.b)]);
    if (tall) { // 後來的排在下面（最多兩則；上面還有以前的就留一則），自己只寫日期（全文在說明裡）
      this.lo = H - 90; this.hi = 200; let y = H * .56 - 92; const N = (this.next.get(sel) || []).filter((q) => !seen.has(q.a)).sort((p, q) => q.a.d.localeCompare(p.a.d)).slice(0, old.length ? 1 : 2); const room = y + 10 - 200 - 46 - (old.length ? this._size(old.map((r) => r.b).sort((p, q) => p.age - q.age)[0], 14).h + 14 : 0); while (N.length && N.reduce((n, r) => n + this._size(r.a, 14).h + 18, 0) > room) N.pop(); for (const q of N) q.low = true; // 以前的優先，放得下才畫後來的
      if (N.length) y = this._stack(N.map((r) => ({ b: r.a, x: 20, L: [r] })), y + 10, 200, 14, 8) - 12; this._put(sel, 20, y, 15, true, true); this._stack(old.map((r) => ({ b: r.b, x: 20, L: [r] })), y - 20, 200, 14); this._rest(); this.lines.forEach((r) => this._tag(r)); return; }
    const O = old.sort((p, q) => q.b.d.localeCompare(p.b.d)), N = (this.next.get(sel) || []).filter((q) => !seen.has(q.a)).sort((p, q) => p.a.d.localeCompare(q.a.d)).slice(0, W < 1400 ? 2 : 3); for (const q of this.ties) q.low = false; for (const q of N) q.low = true; const px = 16, top = 118;
    this.lo = H - 90; this.hi = top; this._put(sel, W * (N.length > 1 ? .215 : .13), N.length ? Math.min(O.length ? H * .50 : H * .34, H - 170 - this._size(sel, 19).h - Math.max(...N.map((q) => this._size(q.a, px).h))) : H * .68, 19, true); const S = sel.to;
    // 以前的由近到遠往上排；光線先直直升過近的那則，再彎向遠的，不從字上穿過去
    let y = S[1], under = 0; O.forEach((r, i) => {
      const h = this._size(r.b, px).h, far = mix(S[1] - 150, top + 8, O.length < 2 ? .35 : i / (O.length - 1)); if (y - h - 12 < top) return; y = Math.max(top, Math.min(y - h - 26, far)); const x = Math.max(S[0] + 56 + i * 70, y < 228 ? 476 : 0);
      r.low = under ? clamp((S[1] - under) / (S[1] - y), .02, .85) : false; this._put(r.b, x, y, px, false); under = y - 18;
    });
    const b0 = S[1] + this._size(sel, 19).h; N.forEach((r, i) => { const y = Math.min(b0 + 70, H - 92 - this._size(r.a, px).h); this._put(r.a, W * (W < 1400 ? [.03, .3] : [.03, .24, .43])[i], y, px, false); });
    this.lines = [...O.filter((r) => r.b.shown && r.a.shown), ...N.filter((r) => r.a.shown)]; this._bend([sel]); this._rest(); this.lines.forEach((r) => this._tag(r));
  }
  _layout(s) {
    const W = s.width, H = s.height, tallCam = W <= 768, yaw = 172, el = 16.5 + (tallCam ? 3.5 : 0), F = dirOf(yaw, el), R = dirOf(yaw - 90, 0), U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
    this.C = { W, H, F, R, U, T: Math.tan(s.fov / 2) };
    for (const q of this.things) q.on = false; for (const t of this.stars) { t.shown = false; t.tagged = false; } this.boxes = this._hud(); this.lines = []; for (const q of this.ties) q.low = false;
    if (this.mode.k === 'ego') this._ego(this.mode.sel); else if (this.mode.k === 'find') this._find(this.mode.hits); else this._rise();
  }
  /** 每幀：星往該去的地方走，字跟著星 */
  tick(s, w) {
    const m = this.modeOf(w), key = `${m.k}/${m.sel?.id || ''}${m.hits?.map((t) => t.id).join() || ''}/${s.width}x${s.height}/${s.fov.toFixed(3)}`, first = !this.key;
    if (key !== this.key) { this.key = key; this.mode = m; if (m.k === 'home') { for (const q of this.things) q.on = false; this.lines = []; } else this._layout(s); for (const t of this.stars) t.goal = m.k === 'home' ? t.home : ((p) => [p[0], p[1] + 1.6, p[2]])(this._at(...t.to)); }
    const k = s.reducedMotion || first || w.place !== 'heart' ? 1 : .11; let busy = false;
    for (const t of this.stars) { const g = t.goal, d = Math.abs(g[0] - t.x) + Math.abs(g[1] - t.y) + Math.abs(g[2] - t.z); if (!d) continue; const e = d < .05 ? 1 : k; t.x += (g[0] - t.x) * e; t.y += (g[1] - t.y) * e; t.z += (g[2] - t.z) * e; busy = true; }
    if (!this.active) return busy;
    const u = FAR / (s.height * .5 / this.C.T), [R, U] = s.basis; // 轉動時字行照現在的鏡頭排，才不會歪
    for (const q of this.things) {
      if (!q.on) continue; if (!q.of || q.id.startsWith('h-')) { [q.x, q.y, q.z] = this._at(...q.at); continue; }
      const t = q.of, dx = (q.at[0] - t.to[0]) * u, dy = (q.at[1] - t.to[1]) * u; q.x = t.x + R[0] * dx - U[0] * dy; q.y = t.y - 1.6 + R[1] * dx - U[1] * dy; q.z = t.z + R[2] * dx - U[2] * dy;
    }
    return busy;
  }
  near(t) { const S = new Set([t]); for (const r of this.ties) { if (r.a === t) S.add(r.b); if (r.b === t) S.add(r.a); } return S; }
  draw(seg, w, k) {
    const hot = w.hot?.mind === 'ins' ? w.hot : null, L = new Set(this.lines), inv = (q) => this._px(q);
    for (const m of this.marks) if (m.t.on) { const W = this.C.W; for (let i = 0; i < 12; i++) seg(this._at(W * i / 12, m.y), this._at(W * (i + 1) / 12, m.y), [.45, .58, .80], .10 * k, 1); }
    for (const r of this.ties) {
      const on = hot && (r.a === hot || r.b === hot), main = L.has(r); if (!on && !main) continue; const al = (on ? .95 : hot ? .38 : .72) * k, P = this._curve(inv(r.a), inv(r.b), 20, main && r.low), n = P.length - 1;
      for (let i = 0; i < n; i++) { const c = r.col; seg(this._at(...P[i]), this._at(...P[i + 1]), c, al * (main ? mix(1, .55, i / n) : 1), on ? 2.4 : main ? 1.9 : 1.1, r.k === '兩邊拉扯' ? 1 : 0); if (main) seg(this._at(...P[i]), this._at(...P[i + 1]), c, al * .10, 9); }
    }
  }
  /** 世界座標（就在那面上）→ 畫面 px，移動中也對得準 */
  _px(t) { const { F, R, U, T, W, H } = this.C, d = [t.x - EYE[0], t.y - 1.6 - EYE[1], t.z - EYE[2]], dot = (v) => d[0] * v[0] + d[1] * v[1] + d[2] * v[2], f = dot(F); return [(dot(R) / f / (2 * T * W / H) + .5) * W, (.5 - dot(U) / f / (2 * T)) * H]; }
  lights(pts, t, s, w) {
    const still = s.reducedMotion, here = w.place === 'heart' ? 1 : .5;
    for (const q of this.stars) {
      const f = q.fr, big = q.shown, lead = big && (this.mode.k === 'rise' ? this.stars.indexOf(q) < 5 && f > .5 : this.mode.sel === q), tw = still ? 1 : 1 + (.05 + .1 * f) * Math.sin(t * (.8 + f) + q.x), up = (q.hw || 0) + (w.sel === q ? .6 : 0);
      const dim = (w.match && !w.match.has(q.key) ? .25 : 1) * (this.mode.k === 'ego' && !big ? .28 : 1), a = Math.min(1, (big ? .85 : .42) + f * .3) * here * dim, c = lead ? WARM : COLD.map((v, i) => mix(v, WARM[i], f));
      pts.push(q.x, q.y - 1.6, q.z, ((lead ? 230 : big ? 130 : 66) + f * 70 + up * 70) * tw, c[0], c[1], c[2], Math.min(1, a + up * .3));
      if (lead) pts.push(q.x, q.y - 1.6, q.z, 620 * tw, 1, .66, .30, .34 * here * dim);
    }
  }
}
