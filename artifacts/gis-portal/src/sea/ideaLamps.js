// 想法之海：一個想法是一盞寫了字的天燈。還沒實現的浮在水上，沿著一條水道往遠處排；擱著的熄了燈、沉在右下的水裡；做成的升上天，照月份散開。
// 最前面那盞是現在說的這一個，滾輪往前推一盞。位置、亮度、高低都來自想法庫，不另外編。
import { hashStr } from './chart.js';

const G = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const YAW = 38, C0 = [-168, 10], F = [-Math.sin(YAW * G), -Math.cos(YAW * G)], R = [Math.cos(YAW * G), -Math.sin(YAW * G)];
/** 總覽壓低看得到天；打開一個想法時抬高，水面才夠寬 */
const EYES = { sea: { v: 14, pitch: 9, dist: 34 }, tallSea: { v: 16, pitch: 8, dist: 40 }, open: { v: 14, pitch: 25, dist: 36 }, tallOpen: { v: 17, pitch: 31, dist: 52 } };
const tanF = () => Math.tan((typeof innerWidth === 'number' && innerWidth / innerHeight < .75 ? 25 : 21) * G), aspect = () => (typeof innerWidth === 'number' ? innerWidth / innerHeight : 1.6);
export const lampView = (k) => { const c = EYES[k]; return { yaw: YAW, pitch: c.pitch, dist: c.dist, target: [C0[0] + F[0] * c.v, 0, C0[1] + F[1] * c.v] }; };
const eyeOf = (c) => { const b = c.v - c.dist * Math.cos(c.pitch * G); return [C0[0] + F[0] * b, c.dist * Math.sin(c.pitch * G), C0[1] + F[1] * b]; };
/** 畫面上的 (sx, sy) → 水面座標與深度 */
const ground = (k, sx, sy) => {
  const c = EYES[k], T = tanF(), p = c.pitch * G, h = c.dist * Math.sin(p), g = h / Math.tan(Math.max(.012, p + Math.atan((sy - .5) * 2 * T))), deep = g * Math.cos(p) + h * Math.sin(p), u = (sx - .5) * 2 * T * aspect() * deep, v = c.v - c.dist * Math.cos(p) + g;
  return [C0[0] + R[0] * u + F[0] * v, C0[1] + R[1] * u + F[1] * v, deep];
};
export const onLampSea = (k, sx, sy) => ground(k, sx, sy).slice(0, 2);
/** 天上：沿著視線放在 D 遠的地方 */
const inSky = (k, sx, sy, D) => { const c = EYES[k], e = eyeOf(c), p = c.pitch * G, T = tanF(), a = (sx - .5) * 2 * T * aspect(), b = (.5 - sy) * 2 * T, f = Math.cos(p) + Math.sin(p) * b, y = -Math.sin(p) + Math.cos(p) * b; return [e[0] + (F[0] * f + R[0] * a) * D, e[1] + y * D, e[2] + (F[1] * f + R[1] * a) * D]; };
const horizon = (k) => .5 - Math.tan(EYES[k].pitch * G) / tanF() / 2;

const DOING = (s) => s === 'doing' || s === 'evaluating', NAME = [1, .95, .86], GOLD = [1, .86, .58], PALE = [.60, .68, .80];
const fit = (s, n) => { let w = 0, o = ''; for (const c of s) { w += c.charCodeAt(0) < 256 ? .56 : 1; if (w > n - .6) return `${o.trimEnd()}…`; o += c; } return s; };

export class IdeaLamps {
  /** things＝海上的想法；now＝今天 */
  constructor(things, now, tall) {
    this.tall = tall; this.V = tall ? 'tallSea' : 'sea'; this.now = now; this.things = []; this.said = null; this.foc = this.goal = 0; this.snapAt = 0; this.on = false; this.rects = new Map(); this.k = 0; this.guest = null; this.g = 0; this.skyDim = 0;
    const kind = (t) => (t.raw.st === 'shelved' ? 3 : t.raw.b !== 'open' ? 9 : DOING(t.raw.st) ? 0 : 1);
    const all = things.filter((t) => kind(t) < 9).sort((a, b) => kind(a) - kind(b) || (a.raw.e || 3) - (b.raw.e || 3) || (b.raw.v || 3) - (a.raw.v || 3) || b.d.localeCompare(a.d));
    this.seq = all.filter((t) => kind(t) < 3); this.shelf = all.filter((t) => kind(t) === 3); this.shelf.forEach((t, i) => { t.slot = i; });
    for (const t of all) {
      const o = kind(t); t.lampK = { shelf: o === 3 ? 1 : 0, doing: o === 0 };
      t.sign_ = { place: 'ideas', id: `row-${t.id}`, sign: true, bk: 'sea', of: t, text: fit(t.full, tall ? 19 : 30), full: t.full, x: 0, z: 0, y: 0, h: .9, left: true, px: 16, first: 2, col: NAME, lamp: 0, timeAlpha: 0 }; this.things.push(t.sign_);
    }
    this.bed = { place: 'ideas', id: 'bed-shelf', sign: true, bk: 'sea', bed: true, text: '先擱著的', full: '先擱著的', x: 0, z: 0, y: .05, h: .9, left: true, px: tall ? 13 : 14, first: 1, col: [.58, .66, .78], lamp: 0, timeAlpha: 0 }; this.things.push(this.bed);
    this._sky(things.filter((t) => t.raw.b === 'land'));
  }
  /** 做成的：左邊最早、右邊最近；做得多的月份佔得寬 */
  _sky(L) {
    const M = new Map(); for (const t of [...L].sort((a, b) => a.d.localeCompare(b.d))) { const m = t.d.slice(0, 7); M.set(m, [...(M.get(m) || []), t]); }
    const W = [...M.values()].map((x) => Math.pow(x.length, .62) + 1), all = W.reduce((a, b) => a + b, 0) || 1, hz = horizon(this.V); let u = 0, n = 0; this.sky = [];
    for (const [m, T] of M) {
      const w = W[n++] / all; this.last = [u, w];
      T.forEach((t, i) => this.sky.push(this._spot(t, u + w * (.10 + .80 * ((i * .618 + hashStr(m)) % 1)))));
      if (!this.tall) { const p = inSky(this.V, this._sx(u + w / 2), hz - .004, 118); this.things.push({ skyU: u + w / 2, place: 'ideas', id: `sky-${m}`, sign: true, bk: 'sea', month: true, text: `${+m.slice(5)} 月`, full: m, x: p[0], y: p[1], z: p[2], h: 1, px: 12.5, first: 1, col: [.58, .66, .78], lamp: 0, timeAlpha: 0 }); }
      u += w;
    }
  }
  /** 擱著的在水裡的位置：右下一片，錯開放，不排成格子 */
  _slot(t) {
    const i = t.slot || 0, h = hashStr(`${t.id}b`), n = Math.max(12, this.shelf.length); if (this.tall) { const c = Math.ceil(n / 2); return [.10 + .80 * ((i % c) + .5 + (i >= c ? .28 : -.12)) / c, .845 + (i >= c ? .052 : 0) + h * .012]; }
    const c = 3, r = Math.floor(i / c), R = Math.ceil(n / c); return [.632 + (i % c) * .122 + (r % 2 ? .020 : 0) + (h - .5) * .012, .768 + r * (.140 / Math.max(1, R - 1)) + (i % c) * .008];
  }
  /** 天上的左右範圍：矮的視窗讓開左上角的標題與搜尋 */
  _sx(f) { const w = typeof innerWidth === 'number' ? innerWidth : 1600, a0 = !this.tall && typeof innerHeight === 'number' && innerHeight < 820 ? Math.min(.4, 400 / w) : .03; return mix(a0, .975, f); }
  _spot(t, f) {
    const sx = this._sx(f), hz = horizon(this.V), r = hashStr(t.id), q = hashStr(`${t.id}y`), low = hz - (this.tall ? .012 : .055), W = typeof innerWidth === 'number' ? innerWidth : 1600, H = typeof innerHeight === 'number' ? innerHeight : 900, top = Math.min(low - .012, this.tall ? .262 : sx * W < 375 ? 216 / H : sx * W > W - 262 ? 146 / H : 84 / H), near = Math.pow(r, 2.2);
    const sy = mix(low, top, clamp(Math.pow(q, .8) * .82 + ((t.raw.v || 3) - 3) * .06, 0, 1)); return { t, sx: f, p: inSky(this.V, sx, sy, 100), h: (this.tall ? .62 : 1) * mix(1.5, 4.4, near), seed: r, near };
  }
  front() { return this.guest || this.seq[Math.round(clamp(this.goal, 0, this.seq.length - 1))] || null; }
  scroll(d) { this.guest = null; this.goal = clamp(this.goal + d, 0, Math.max(0, this.seq.length - 1)); this.snapAt = performance.now() + 170; }
  step(n) {
    const G = [...this.shelf], j = G.indexOf(this.guest), end = Math.round(this.goal) >= this.seq.length - 1; // 走到最後一盞再往前，就是水裡那些
    if (j >= 0 ? j + n >= 0 && j + n < G.length : end && n > 0 && G.length) { this.guest = G[j >= 0 ? j + n : 0]; return; } if (j >= 0) { this.guest = null; if (n < 0) return; }
    this.goal = clamp(Math.round(this.goal) + n, 0, Math.max(0, this.seq.length - 1)); this.snapAt = 0; }
  /** 點到後面的那盞：先請它到前面；已經在最前面（或在天上）就回 false，照常打開 */
  toFront(t) { if (this.shelf.includes(t)) { if (this.guest === t) return false; this.guest = t; return true; } const i = this.seq.indexOf(t); if (i < 0 || !this.guest && i === Math.round(this.goal)) return false; this.guest = null; this.goal = i; this.snapAt = 0; return true; }
  show(t) { if (this.shelf.includes(t)) { this.guest = t; this.g = 1; return; } const i = this.seq.indexOf(t); if (i >= 0) this.goal = this.foc = i; }
  /** 每幀：算每盞燈在哪。active＝現在看的就是這片海；sel＝打開的那個想法與它在水上的位置 */
  tick(s, active, sel) {
    const now = performance.now(), H = s.height, W = s.width, k0 = H * .5 / Math.tan(s.fov * .5), still = s.reducedMotion, V = this.V, tall = this.tall, L = this.list = []; let busy = false; this.rects.clear();
    const vp = `${W}x${H}`; if (this.vp !== vp) { // 視窗變了：天上重新排一次，大字重新量
      if (this.vp) { this.sky = this.sky.map((q) => ({ ...q, ...this._spot(q.t, q.sx) })); for (const q of this.things) { if (q.month) [q.x, q.y, q.z] = inSky(V, this._sx(q.skyU), horizon(V) - .004, 118); q.big = 0; } } this.vp = vp;
    }
    this.on = active && !sel; this.k += ((active ? 1 : 0) - this.k) * (still ? 1 : .09); if (this.k < .01 && !active) { this.k = 0; for (const q of this.things) q.timeAlpha = 0; return false; }
    for (const q of this.things) q.timeAlpha = q.month && !sel ? this.k : 0;
    if (sel) { if (sel.at) { const [x, z] = sel.at, e = s.eye, d = Math.hypot(x - e[0], e[1], z - e[2]); L.push({ t: sel.t, x, y: 0, z, h: (tall ? .085 : .13) * H * d / k0, lit: sel.t.raw.b === 'drop' || sel.t.lampK?.shelf ? 0 : 1, sink: 0, a: this.k, seed: hashStr(sel.t.id) }); } return true; }
    if (this.snapAt && now > this.snapAt) { this.goal = Math.round(this.goal); this.snapAt = 0; } if (this.foc !== this.goal) { this.foc += (this.goal - this.foc) * (still ? 1 : .11); if (Math.abs(this.goal - this.foc) < .002) this.foc = this.goal; busy = true; }
    const hz = horizon(V), N = tall ? 11 : 23, s0 = tall ? .735 : .855, s1 = tall ? .59 : .645, s2 = hz + (tall ? .026 : .026), gone = [], down = [];
    const g0 = this.g; this.g += ((this.guest ? 1 : 0) - this.g) * (still ? 1 : .10); if (Math.abs(g0 - this.g) > .001) busy = true; else this.g = this.guest ? 1 : 0; const sd = [...this.sky].some((q) => (q.t.hw || 0) > .3) ? 1 : 0; this.skyDim += (sd - this.skyDim) * .12;
    const bp = ground(V, tall ? .045 : .605, tall ? .815 : .728); this.bed.x = bp[0]; this.bed.z = bp[1]; this.bed.timeAlpha = this.shelf.length ? this.k : 0;
    this.seq.forEach((t, i) => {
      const k = i - this.foc + this.g, said = this.said?.get(t.id), K = t.lampK, up = said?.ok && said.k === 'done' ? (still ? 1 : (now - said.at) / 4600) : 0; if (up >= 1) { gone.push(t); return; }
      const wantShelf = said?.ok && said.k === 'archive' && now - said.at > 900 ? 1 : 0; K.shelf += (wantShelf - K.shelf) * (still ? 1 : .03); if (K.shelf > .985) { down.push(t); return; } if (wantShelf) busy = true; const doing = said?.ok ? said.k === 'focus' : K.doing;
      if (k < -1 || k > N + 1) return;
      const far = clamp((k - 1) / (N - 1), 0, 1), near = ease(1 - k), q = Math.pow(1 - far, tall ? 1.3 : 2), sgn = tall ? 1 : i % 2 ? 1 : -1;
      const bx = tall ? .085 + .02 * Math.sin(k * .8) : .475 + .045 * Math.sin(k * .42 + 1.2) + sgn * (.030 + .095 * Math.pow(1 - far, 1.7)), sy0 = k < 0 ? s0 - k * .4 : mix(mix(s2, s1, q), s0, near), sx0 = mix(bx, tall ? .16 : .115, near) - (k < 0 ? -k * .16 : 0), ks = ease(K.shelf), sl = ks > 0 ? this._slot(Object.assign(t, { slot: this.shelf.length })) : [0, 0], sx = mix(sx0, sl[0], ks), sy = mix(sy0, sl[1], ks);
      const [x, z, deep] = ground(V, sx, sy), hp = H * mix((tall ? .016 : .015) + (tall ? .032 : .062) * Math.pow(1 - far, 1.5), tall ? .15 : .245, near) * (1 - ks) + H * (tall ? .034 : .052) * ks, h = hp * deep / k0, a = this.k * clamp(1 + k * 1.3, 0, 1) * (1 - ease((far - .86) / .14)), bob = still ? 0 : Math.sin(now * .0009 + i * 1.7) * .018 * h;
      const v = t.raw.v || 3, lit = (1 - K.shelf) * clamp(.58 + (v - 3) * .16 + (doing ? .14 : 0) + near * .22, .3, 1), o = { t, x, y: bob, z, h, lit: Math.min(1.15, lit + (t.hw || 0) * .3), sink: K.shelf, a, seed: hashStr(t.id), k };
      if (up > 0) { const g = t._to ||= this._spot(t, this.last ? this.last[0] + this.last[1] * (.2 + .6 * hashStr(t.id)) : .8), e = ease(up), u = Math.pow(up, 1.6); o.x = mix(x, g.p[0], u * u); o.z = mix(z, g.p[2], u * u); o.y = mix(0, g.p[1], e * .3 + u * .7); o.h = mix(h, g.h, u); o.lit = 1.15; o.fly = up; busy = true; }
      L.push(o); const c = s.project(o.x, o.y, o.z), m = s.project(o.x, o.y + o.h, o.z); if (c && m && a > .3) { const hh = c.y - m.y; this.rects.set(t, { left: c.x - hh * .4, right: c.x + hh * .4, top: m.y, bottom: c.y + 4 }); }
      // 名字：水道左邊的往左寫、右邊的往右寫；走到最前面時換邊
      const S = t.sign_, right = tall || sgn > 0 || k < .5, side = right ? 1 : -1, cross = !tall && sgn < 0 ? clamp(Math.abs(k - .5) * 4 - .4, 0, 1) : 1, gap = hp * .40 + mix(7, 24, near), gx = sx + side * gap / W, [tx, tz, td] = ground(V, gx, sy);
      S.left = right; S.right = !right; S.x = tx; S.z = tz; S.px = mix(tall ? 14.5 : mix(20, 13.5, far), tall ? 18 : S.big ||= Math.min(33, Math.min(640, W * .385) / Math.max(8, [...S.text].reduce((w, c) => w + (c.charCodeAt(0) < 256 ? .56 : 1), 0))), near) * (1 - ks * .5); S.y = (tall ? .16 : mix(.22, .30, near)) * h * td / deep; S.col = doing || near > .6 ? GOLD : NAME;
      S.timeAlpha = a * cross * (tall ? 1 : 1 - ease((far - .66) / .14)) * (1 - clamp(up * 5, 0, 1)) * (tall ? 1 - near : 1); S.isFrontIdea = near > .5; S.first = near > .5 ? 4 : 2;
    });
    for (const t of down) { const i = this.seq.indexOf(t); this.seq.splice(i, 1); t.slot = this.shelf.length; t.lampK.shelf = 1; this.shelf.push(t); if (i < this.goal) this.goal--; if (i < this.foc) this.foc--; this.goal = clamp(this.goal, 0, Math.max(0, this.seq.length - 1)); }
    // 水裡的：點到的那盞浮到最前面，看完再沉回去
    for (const t of [...this.shelf]) {
      const K = t.lampK, said = this.said?.get(t.id), me = this.guest === t, up = said?.ok && (said.k === 'reopen' || said.k === 'focus'); let e = 0; t.gv = (t.gv || 0) + ((me ? 1 : 0) - (t.gv || 0)) * (still ? 1 : .10); if (t.gv < .002) t.gv = 0; if (up) { K.shelf += (0 - K.shelf) * (still ? 1 : .03); if (K.shelf > .01) busy = true; }
      if (up && K.shelf < .015 && me && t.gv > .99) { K.shelf = 0; const i = Math.round(this.goal); this.shelf.splice(this.shelf.indexOf(t), 1); this.seq.splice(i, 0, t); this.guest = null; this.g = 0; t.gv = 0; e = 1; this.goal = this.foc = i; }
      e ||= ease(t.gv); const [ax, ay] = this._slot(t), sx = mix(ax, tall ? .16 : .115, e), sy = mix(ay, s0, e), [x, z, deep] = ground(V, sx, sy), hp = H * mix(tall ? .034 : .052, tall ? .15 : .245, e), h = hp * deep / k0, bob = still ? 0 : Math.sin(now * .0006 + t.slot * 2.1) * .03 * h;
      L.push({ t, x, y: bob, z, h, lit: (1 - K.shelf) * .95 + (t.hw || 0) * .22 + .10 * e, sink: K.shelf * (1 - e * .45), a: this.k, seed: hashStr(t.id), k: 0 }); const c = s.project(x, 0, z), S = t.sign_;
      if (c) { const w = Math.max(hp * .45, tall ? 24 : 0), bx = !tall && e < .5 && t.sign_.box; this.rects.set(t, { left: c.x - w, right: bx ? Math.max(bx.right, c.x + w) : e > .5 ? c.x + hp * .4 : c.x + w, top: c.y - hp * (.62 + .3 * e) - (tall ? 8 : 0), bottom: c.y + 8 }); }
      const gx = sx + (hp * .40 + mix(4, 24, e)) / W, [tx, tz, td] = ground(V, gx, sy); S.left = true; S.right = false; S.x = tx; S.z = tz; S.y = mix(.05, tall ? .16 : .30, e) * h * td / deep; const short = fit(t.full, clamp((W * .122 - 46) / 13, 6, 9.6)), txt = e > .5 || tall ? fit(t.full, tall ? 19 : 30) : short; if (S.text !== txt) { S.text = txt; S.uv = null; }
      S.px = mix(13, tall ? 18 : S.big ||= Math.min(33, Math.min(640, W * .385) / Math.max(8, [...t.full].length)), e); S.col = K.shelf < .5 ? GOLD : e > .5 ? [.84, .90, .97] : PALE; S.timeAlpha = this.k * (tall ? 0 : 1) * clamp(Math.abs(e - .5) * 5 - .3, 0, 1); S.first = e > .5 ? 4 : 1;
    }
    for (const t of gone) { const i = this.seq.indexOf(t); this.seq.splice(i, 1); this.sky.push({ ...(t._to || this._spot(t, .9)), fresh: now }); if (i < this.goal) this.goal--; if (i < this.foc) this.foc--; this.goal = clamp(this.goal, 0, Math.max(0, this.seq.length - 1)); }
    for (const q of this.sky) {
      const w = still ? 0 : now * .00022 + q.seed * 40, hot = q.t.hw || 0, x = q.p[0] + Math.sin(w) * .9, y = q.p[1] + Math.sin(w * .7) * .7, z = q.p[2]; L.push({ t: q.t, x, y, z, h: q.h * (1 + hot * .5), lit: .62 + q.near * .3 + hot * .5, sink: 0, a: this.k * (1 - .82 * this.skyDim * (1 - hot)), seed: q.seed, sky: 1 });
      const c = s.project(x, y, z), m = s.project(x, y + q.h, z); if (c && m) { const g = Math.max(9, (c.y - m.y) * .55), cy = (c.y + m.y) / 2; this.rects.set(q.t, { left: c.x - g, right: c.x + g, top: cy - g, bottom: cy + g, sky: 1 }); }
    }
    return busy;
  }
  pick(x, y) { if (!this.on) return null; let best = null, bs = 1e9; for (const [t, r] of this.rects) if (x > r.left && x < r.right && y > r.top && y < r.bottom) { const d = Math.hypot(x - (r.left + r.right) / 2, y - (r.top + r.bottom) / 2); if (d < bs) { bs = d; best = t; } } return best; }
  /** 水道上順著流過來的碎光 */
  lights(pts, t, s) {
    if (!this.on || this.tall) return; for (let i = 0; i < 90; i++) { const e = hashStr(`fl${i}`), u = s.reducedMotion ? e : (e + t * .012) % 1, far = 1 - u, sy = mix(horizon(this.V) + .03, .70, u * u), [x, z] = ground(this.V, .475 + .045 * Math.sin(far * 25 * .42 + 1.2) + (hashStr(`fx${i}`) - .5) * (.03 + .10 * u), sy); pts.push(x, .05, z, 9 + 14 * hashStr(`fs${i}`), 1, .74, .42, this.k * .5 * Math.sin(Math.PI * u) * (.5 + .5 * Math.sin(t * 1.3 + i * 2.4))); }
  }
  build(gl) {
    const sh = (k, x) => { const o = gl.createShader(k); gl.shaderSource(o, x); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }, p = this.p = gl.createProgram(); this.gl = gl;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec4 a_p; layout(location=1) in vec4 a_k; layout(location=2) in vec2 a_m; // 位置＋高；亮、沉、透明、種子；第幾種畫法、飛
      uniform mat4 u_VP; uniform vec3 u_r, u_f; uniform float u_t; out vec2 v_p; out vec4 v_k; out vec2 v_m;
      void main(){ vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); v_k = a_k; v_m = a_m; vec3 w = a_p.xyz; float h = a_p.w;
        if (a_m.x < .5) { v_p = q * 2. - 1.; w += (u_r * v_p.x + u_f * v_p.y * 1.5) * h * 1.35; w.y = .03; }
        else { v_p = vec2(mix(-1.3, 1.3, q.x), mix(-.75, 1.75, q.y)); float sway = sin(u_t * .8 + a_k.w * 30.) * .035 * (1. + a_m.y); vec2 b = vec2(v_p.x + v_p.y * sway, v_p.y - a_k.y * .52); w += u_r * b.x * h; w.y = (a_m.x > 1.5 ? -1. : 1.) * (w.y + b.y * h); }
        gl_Position = u_VP * vec4(w, 1.); }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in vec2 v_p; in vec4 v_k; in vec2 v_m; uniform float u_t; out vec4 o;
      float hs(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + 1.), f.x), f.y); }
      void main(){ float lit = v_k.x, sink = v_k.y, al = v_k.z, sd = v_k.w; vec2 p = v_p; float fl = .93 + .07 * sin(u_t * 5.3 + sd * 60.) * sin(u_t * 2.1 + sd * 20.);
        if (v_m.x < .5) { float r = dot(p, p); o = vec4(vec3(1., .52, .20) * exp(-r * 4.2) * (1. - smoothstep(.6, 1., r)) * .34 * lit * fl * al, 0.); return; }
        bool mir = v_m.x > 1.5; if (mir) p.x += (sin(p.y * 26. + u_t * 1.7 + sd * 9.) * .034 + sin(p.y * 47. - u_t * 2.3) * .014) * (.3 + p.y); if (sink > .01) p.x += sin(p.y * 13. + u_t * 1.1 + sd * 9.) * .028 * sink;
        // 紙燈的外形：下窄上寬、頂是圓的
        float y = clamp(p.y, 0., 1.), w = mix(.245, .385, smoothstep(0., .72, y)) * sqrt(max(0., 1. - pow(max(0., (y - .60) / .40), 2.7))), aa = max(fwidth(p.x), .004) * 1.2 + (mir ? .02 + .05 * p.y : 0.) * step(0., p.y), body = smoothstep(-aa, aa, w - abs(p.x)) * smoothstep(-aa, aa, p.y) * smoothstep(-aa, aa, 1. - p.y);
        float nx = clamp(p.x / max(w, .02), -1., 1.), th = asin(nx), seam = 1. - .20 * exp(-pow(abs(fract(th * 1.273 + .5) - .5) / .035, 2.)), wr = ns(mat2(.80, .60, -.60, .80) * vec2(th * 2.6 + sd * 40., p.y * 4.2)) * .55 + ns(mat2(.60, -.80, .80, .60) * vec2(th * 6.1, p.y * 9.7 + sd * 17.)) * .30 + ns(vec2(th * 34. + p.y * 9., p.y * 16.)) * .15;
        float fd = length(vec2(p.x * 1.15, (p.y - .10) * .80)), L = exp(-fd * fd * 5.2) * 1.05 + .34 * exp(-p.y * .7); L *= (.86 + .26 * wr) * seam * (1. - .30 * pow(abs(nx), 3.)) * fl;
        vec3 warm = mix(vec3(.42, .085, .015), vec3(1., .46, .12), smoothstep(.08, .62, L)); warm = mix(warm, vec3(1., .86, .56), smoothstep(.55, 1.15, L)); warm *= .35 + L * .95;
        vec3 cold = mix(vec3(.035, .065, .115), vec3(.13, .20, .30), wr * .6 + .4 * p.y) * seam * (1. - .35 * abs(nx)) + vec3(.10, .15, .22) * smoothstep(.75, 1., abs(nx)) * .5;
        vec3 c = mix(cold, warm, clamp(lit * 1.6, 0., 1.)) * mix(1., .62 + .5 * lit, step(.01, lit)); float hoop = smoothstep(.040, .022, abs(p.y - .018)); c = mix(c, vec3(.16, .07, .03) * (.4 + lit), hoop * .8);
        float fm = exp(-pow(p.x / .045, 2.) - pow((p.y - .075) / .065, 2.)) * lit * fl; c += vec3(1., .88, .60) * fm * 1.1;
        float gr = length(vec2(p.x, (p.y - .42) * .82)), glow = (exp(-gr * gr * 5.5) * .30 + exp(-gr * gr * 1.9) * .10 * smoothstep(1.25, .7, gr)) * lit * fl; vec3 gc = vec3(1., .50, .18) * glow * (1. - body * .7);
        c = mix(c, vec3(.050, .105, .175) + c * 1.15 + vec3(.34, .13, .04) * exp(-fd * fd * 4.) * .35 + vec3(.16, .24, .33) * smoothstep(.035, .0, abs(w - abs(p.x))) * p.y, sink); float A = body * mix(1., .86 * smoothstep(.0, .75, p.y), sink);
        if (mir) { float f = .42 * exp(-max(p.y, 0.) * 1.5) * (1. - sink); A *= f; gc *= f * .8; }
        o = vec4(c * A + gc, A) * al; }`));
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const U = {}; this.u = (n) => (U[n] ??= gl.getUniformLocation(p, n));
    this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); [[4, 0], [4, 16], [2, 32]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, o); gl.vertexAttribDivisor(i, 1); }); gl.bindVertexArray(null);
  }
  draw(gl, s, t) {
    if (!this.list?.length || this.k < .01) return; if (!this.p) this.build(gl); const e = s.eye, L = this.list.map((q) => [q, (q.x - e[0]) ** 2 + (q.z - e[2]) ** 2]).sort((a, b) => b[1] - a[1]).map((x) => x[0]), D = [];
    const put = (q, m) => D.push(q.x, q.y, q.z, q.h, q.lit, q.sink, q.a, q.seed, m, q.fly || 0);
    for (const q of L) if (!q.sky && !(q.fly > .25)) put(q, 0); for (const q of L) if (!q.sky && !(q.fly > .5)) put(q, 2); for (const q of L) put(q, 1);
    gl.useProgram(this.p); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.DYNAMIC_DRAW); const r = s.basis[0], rl = Math.hypot(r[0], r[2]) || 1;
    gl.uniformMatrix4fv(this.u('u_VP'), false, s.VP); gl.uniform3f(this.u('u_r'), r[0] / rl, 0, r[2] / rl); gl.uniform3f(this.u('u_f'), -r[2] / rl, 0, r[0] / rl); gl.uniform1f(this.u('u_t'), s.reducedMotion ? 0 : t);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, D.length / 10); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  dispose() { if (!this.p) return; this.gl.deleteProgram(this.p); this.gl.deleteBuffer(this.buf); this.gl.deleteVertexArray(this.vao); }
}
