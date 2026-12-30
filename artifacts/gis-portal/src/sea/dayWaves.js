// 日子：一天一道浪。一天的浪長自日記的「時刻」——從早到晚，一個時刻一個峰，份量多重就多高；一週是七天、一月、一季、一年是每一天的分數。
// 最近的在眼前，越遠越久以前；滾輪把時間往前推，一道一道從身邊過去。
import { hashStr } from './chart.js';
import { shortSeaHeadline, taipeiToday } from './seaTimeData';

const DAY = 86400000, NU = 384, ROWS = 128, SHOW = 22, HMAX = 3.1;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, dnum = (d) => Date.parse(d + 'T00:00:00Z') / DAY, dstr = (n) => new Date(n * DAY).toISOString().slice(0, 10);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const WD = '日一二三四五六', GOLD = [1, .86, .52], INK = [.93, .92, .88], SOFT = [.60, .67, .76];
export const LEVELS = ['day', 'week', 'month', 'quarter', 'year'];
const GAP = { day: 5.4, week: 5.8, month: 6.2, quarter: 6.8, year: 8 };

/** 分數多高，浪就多高 */
export const waveTop = (v) => (typeof v === 'number' ? .08 + .92 * Math.pow(clamp((v - 42) / 52, 0, 1), 1.35) : 0);
/** 分數的顏色：低的像餘燼，高的像日光 */
export const scoreTint = (v) => (typeof v !== 'number' ? SOFT : v < 62 ? [.96, .58, .44] : v < 76 ? [.98, .80, .54] : [1, .92, .66]);

const SLOT = { 清晨: .10, 早上: .22, 上午: .32, 中午: .43, 下午: .57, 傍晚: .70, 晚上: .82, 深夜: .92, 全天: .5 }, TALL = [0, .15, .27, .44, .67, .96];
/** 時刻排在一天裡的位置：左邊是早上、右邊是晚上；同一時段有好幾件就照順序讓開 */
export function momentsAt(M) {
  const L = (M || []).map((m, i) => ({ ...m, i, u: SLOT[m.s] ?? .5 })), n = L.length, gap = n > 1 ? Math.min(.21, .77 / (n - 1)) : 0;
  for (let k = 0; k < 24; k++) { for (let i = 1; i < n; i++) { const d = gap - (L[i].u - L[i - 1].u); if (d > 0) { L[i].u += d / 2; L[i - 1].u -= d / 2; } } for (const m of L) m.u = clamp(m.u, .10, .87); }
  return L;
}
/** 幾個時刻 → 一道浪的稜線 */
export function dayProfile(L, out = new Float32Array(NU)) {
  for (let i = 0; i < NU; i++) { const u = i / (NU - 1); let h = 0; for (const m of L) { const x = (u - m.u) / (.040 + .009 * m.w); h += Math.pow(TALL[m.w] * Math.exp(-x * x * .5), 3); } out[i] = (Math.cbrt(h) + (L.length ? .035 : 0)) * smooth(0, .05, u) * smooth(0, .05, 1 - u); }
  return out;
}
/** 這一期由哪些分數組成（沒有紀錄的留 null，不補） */
export function valuesOf(p, level, daily) {
  if (level === 'day') return (p.moments || []).map((m) => m.w);
  const a = dnum(p.start), b = dnum(p.end), out = []; for (let n = a; n <= b; n++) out.push(daily.get(dstr(n)) ?? null); return out;
}
/** 一串分數 → 一道浪的稜線 */
export function profileOf(L, out = new Float32Array(NU)) {
  if (L.length > 120) L = L.map((v, i) => { if (v === null) return null; let s = 0, n = 0; for (let j = Math.max(0, i - 3); j <= Math.min(L.length - 1, i + 3); j++) if (L[j] !== null) { s += L[j]; n++; } return s / n; }); // 一年：看的是起伏的走勢，用前後三天平均
  const n = L.length; if (!n) return out.fill(0); const few = n <= 8, H = L.map(waveTop);
  for (let i = 0; i < NU; i++) {
    const u = i / (NU - 1), q = u * n - .5, j = Math.floor(q), t = q - j, a = H[j] ?? 0, b = H[j + 1] ?? 0, e = t * t * (3 - 2 * t);
    const dip = few && n > 1 ? 1 - .52 * Math.pow(Math.sin(Math.PI * clamp(t, 0, 1)), 2) : 1;
    out[i] = mix(a, b, e) * dip * smooth(0, few ? .05 : .02, u) * smooth(0, few ? .05 : .02, 1 - u);
  }
  return out;
}

const place = (p) => { p.x = 0; p.z = 0; return p; };
export function makeStopThings(pThing, rawStops) {
  return (Array.isArray(rawStops) ? rawStops : []).map((st, si) => place({ place: 'days', id: `${pThing.periodLevel}:${pThing.periodId}:${si}`, key: `days/${pThing.periodLevel}:${pThing.periodId}:${si}`, periodLevel: pThing.periodLevel, periodId: pThing.periodId, isStop: true, stopIdx: si, parentPeriod: pThing,
    text: '', full: st.title, y: .1, h: 1, col: INK, lamp: 0, timeAlpha: 0, d: st.d || pThing.raw.end || pThing.raw.start, raw: st, a: 0, hw: 0, lit: 1 }));
}
/** 浪前面那一行：什麼時候、一句話 */
export function rowText(p, level) {
  const when = level === 'day' && /^\d{4}-\d\d-\d\d$/.test(p.start || p.id) ? `${p.start.slice(0, 4) === taipeiToday().slice(0, 4) ? '' : `${p.start.slice(0, 4)}/`}${+p.start.slice(5, 7)}/${+p.start.slice(8)} ${WD[new Date(p.start + 'T00:00:00Z').getUTCDay()]}` : p.label;
  if (p.missing) return `${when}　沒有日報`; if (p.noReportYet) return when;
  const s = shortSeaHeadline(p.title, 14); return !s || s === p.label ? when : `${when}　${s}`;
}
/** 站在最前面時，底下那一行可以寫長一點 */
const headText = (p, level) => { const s = p.missing || p.noReportYet ? '' : shortSeaHeadline(p.title, 24), w = rowText({ ...p, title: '' }, level); return s && s !== p.label ? `${w}　${s}` : w; };
export function refreshPeriodThing(t, raw) {
  if (t.head) t.head.text = t.head.full = headText(raw, t.periodLevel);
  t.raw = raw; t.missing = !!raw.missing; t.text = rowText(raw, t.periodLevel); t.full = raw.missing ? `${raw.label} 沒有報告` : raw.title || raw.label; t.tint = raw.missing ? SOFT : INK; return t;
}

export function buildTimeRiverThings(life, riverAt) {
  const P = life.periods; if (!P) return null;
  const things = [], byLevel = {}, periodMap = new Map(), now = dnum(life.now), daily = new Map((P.dailyScores?.length ? P.dailyScores : (P.day || []).map((d) => ({ d: d.id, score: d.missing ? null : d.score }))).filter((x) => typeof x.score === 'number').map((x) => [x.d, x.score]));
  for (const lv of LEVELS) {
    byLevel[lv] = [...(P[lv] || [])].sort((a, b) => (b.end || b.start || '').localeCompare(a.end || a.start || '')).map((p, i) => {
      const [rx, rz] = riverAt(Math.max(0, now - dnum(p.end || p.start)) * 5.4), t = { place: 'days', id: `${lv}:${p.id}`, periodLevel: lv, periodId: p.id, isPeriod: true, row: i, home: [rx, rz], x: rx, z: rz, y: .1, h: 1, left: true, col: INK, lamp: 0, timeAlpha: 0, d: p.end || p.start, stops: [] };
      t.head = { place: 'days', id: `hd-${lv}-${p.id}`, sign: true, isMarker: true, isFront: true, left: true, text: '', x: rx, z: rz, y: .1, h: 1, col: GOLD, lamp: 0, timeAlpha: 0, raw: { id: `hd-${lv}-${p.id}` } }; things.push(t.head);
      refreshPeriodThing(t, p); t.vals = valuesOf(p, lv, daily); if (lv === 'day') t.mo = momentsAt(p.moments); things.push(t); periodMap.set(`${lv}/${p.id}`, t);
      if (typeof p.score === 'number') { t.mark = { place: 'days', id: `sc-${lv}-${p.id}`, sign: true, isMarker: true, right: true, text: String(Math.round(p.score)), full: String(Math.round(p.score)), x: rx, z: rz, y: .1, h: .9, col: scoreTint(p.score), lamp: 0, timeAlpha: 0, raw: { id: `sc-${lv}-${p.id}` } }; things.push(t.mark); }
      for (const s of makeStopThings(t, p.stops)) { things.push(s); t.stops.push(s); }
      return t;
    });
  }
  // 站在最前面那道浪上的名字：每一個峰是誰
  const names = new Map(), name = (s) => { let t = names.get(s); if (!t) { t = { place: 'days', id: `pk-${s}`, sign: true, isMarker: true, text: s, full: s, x: 0, z: 0, y: 0, h: .8, col: [.80, .87, .94], lamp: 0, timeAlpha: 0, raw: { id: `pk-${s}` } }; names.set(s, t); things.push(t); } return t; };
  const peaks = (t) => {
    const n = t.vals.length, p = t.raw; if (!n) return [];
    if (t.periodLevel === 'day') return t.mo.map((m) => [name(`mo${m.i}`), m.u, m.t, m.s]); // 五個名字輪流用，站到最前面才換字
    if (t.periodLevel === 'week') return [...'一二三四五六日'].map((c, i) => [name(`週${c}`), (i + .5) / 7]).filter((_, i) => typeof t.vals[i] === 'number');
    if (t.periodLevel === 'month') return [1, 8, 15, 22, 29].filter((d) => d <= n && typeof t.vals[d - 1] === 'number').map((d) => [name(`${d} 日`), (d - .5) / n]);
    const a = dnum(p.start), out = []; for (let k = 0, y = +p.start.slice(0, 4), m0 = +p.start.slice(5, 7) - 1; k < (t.periodLevel === 'quarter' ? 3 : 12); k++) { const s = Math.max(0, Date.UTC(y, m0 + k, 1) / DAY - a), e = Date.UTC(y, m0 + k + 1, 1) / DAY - a, m = (m0 + k) % 12 + 1; if (t.vals.slice(s, e).some((v) => typeof v === 'number')) out.push([name(`${m} 月`), (s + e) / 2 / n]); } return out;
  };
  for (const lv of LEVELS) for (const t of byLevel[lv]) t.peaks = peaks(t);
  return { things, byLevel, periodMap, names: [...names.values()] };
}

/** 日子的鏡頭：站在岸邊，看一道一道往遠處排 */
export function daysCamera(O, mobile) { return mobile ? { yaw: 180, pitch: 21, dist: 33, target: [O[0], .6, O[1] + 17.5] } : { yaw: 180, pitch: 16, dist: 31, target: [O[0], 1.1, O[1] + 17.4] }; }

export class TimeRiverController {
  constructor(gl, meta, O) {
    this.gl = gl; this.O = O; this.level = 'day'; this.foc = this.goal = 0; this.born = -1e9; this.activePeriod = null; this.activeStopIdx = 0; this.snapAt = 0; this._gl(gl); this._take(meta);
  }
  _take(meta) { this.meta = meta; this._bake(); }
  get list() { return this.meta.byLevel[this.level] || []; }
  _bake() {
    const L = this.list, D = new Float32Array(NU * ROWS), gl = this.gl; this.win = Math.max(0, Math.min(Math.max(0, L.length - ROWS), Math.round(this.goal) - 40));
    L.slice(this.win, this.win + ROWS).forEach((t, i) => { t.prof = (t.mo ? dayProfile : profileOf)(t.mo || t.vals, D.subarray(i * NU, (i + 1) * NU)); });
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NU, ROWS, gl.RED, gl.FLOAT, D); gl.activeTexture(gl.TEXTURE0);
  }
  /** 後補資料：層級、停在哪一道、打開哪一天都留著 */
  updateMeta(meta) {
    const here = this.list[Math.round(this.goal)]?.periodId, open = this.activePeriod && `${this.activePeriod.periodLevel}/${this.activePeriod.periodId}`, off = this.foc - this.goal;
    this.meta = meta; const i = this.list.findIndex((t) => t.periodId === here); if (i >= 0) { this.goal = i; this.foc = i + off; } this.activePeriod = open ? meta.periodMap.get(open) || null : null; this._bake();
  }
  setLevel(level, still, focus = null) {
    if (!LEVELS.includes(level)) return; const was = this.level, i = focus ? this.meta.byLevel[level].indexOf(focus) : -1; this.level = level;
    if (was !== level) { this.goal = this.foc = Math.max(0, i); this.born = still ? -1e9 : performance.now(); this._bake(); } else if (i >= 0) { this.goal = i; if (still) this.foc = i; }
  }
  setBranch(t, stop = 0) { this.activePeriod = t || null; this.activeStopIdx = stop || 0; if (t) this.setLevel(t.periodLevel, true, t); }
  /** 把時間往前推；停手後對齊最近的一道 */
  scroll(d) { this.goal = clamp(this.goal + d, 0, Math.max(0, this.list.length - 1)); this.snapAt = performance.now() + 170; }
  step(n) { this.over = null; this.goal = clamp(Math.round(this.goal) + n, 0, Math.max(0, this.list.length - 1)); this.snapAt = 0; }
  /** 這一層跨了哪幾年，近的在前 */
  years() { return [...new Set(this.list.map((t) => (t.raw.start || t.raw.id || '').slice(0, 4)).filter(Boolean))]; }
  /** 直接到那一年最近的一道：很遠就先跳到附近再滑過去 */
  toYear(y, still) { const i = this.list.findIndex((t) => (t.raw.start || t.raw.id || '').startsWith(y)); if (i < 0) return; this.over = null; this.goal = i; this.snapAt = 0; if (still) this.foc = i; else if (Math.abs(i - this.foc) > 9) this.foc = i - Math.sign(i - this.foc) * 9; }
  front() { return this.list[Math.round(this.goal)] || null; }
  findClosestPeriod() { return this.front(); }
  findContainingPeriod(level, d) { const L = this.meta.byLevel[level] || []; return (d && L.find((p) => (p.raw.start || p.raw.end) <= d && d <= (p.raw.end || p.raw.start))) || L[0] || null; }
  /** 第 k 道浪在哪、多寬 */
  at(k, wide) { const z = this.O[1] + 6.5 + k * GAP[this.level] + clamp(k, 0, 1) * (wide ? 3.6 : 1.8), D = Math.max(6, z - this.eyeZ), w = (wide ? 12.9 : 4.75) * Math.pow(D / 21, wide ? .74 : .80); return { z, w, D }; }
  tick(s, place, wide, reading) {
    const now = performance.now(), L = this.list; let busy = false; this.wide = wide; this.eyeZ = this.O[1] + 17.4 - 31 * Math.cos(16 * Math.PI / 180); if (!wide) this.eyeZ = this.O[1] + 17.5 - 33 * Math.cos(21 * Math.PI / 180);
    const on = place === 'days', hide = !on || reading; if (on !== this.on) { this.on = on; if (!on) for (const lv of LEVELS) for (const t of this.meta.byLevel[lv]) { [t.x, t.z] = t.home; } if (on && !s.reducedMotion) this.born = now; }
    for (const q of this.meta.names) q.timeAlpha = 0;
    for (const lv of LEVELS) for (const t of this.meta.byLevel[lv]) { t.timeAlpha = t.head.timeAlpha = 0; if (t.mark) t.mark.timeAlpha = 0; }
    if (!on) return false;
    if (this.snapAt && now > this.snapAt) { this.goal = Math.round(this.goal); this.snapAt = 0; } else if (this.snapAt) busy = true;
    if (this.foc !== this.goal) { this.foc += (this.goal - this.foc) * (s.reducedMotion ? 1 : .13); if (Math.abs(this.goal - this.foc) < .002) this.foc = this.goal; busy = true; }
    if (Math.round(this.goal) - 20 < this.win && this.win > 0 || Math.round(this.goal) + SHOW > this.win + ROWS && this.win + ROWS < L.length) this._bake();
    const age = s.reducedMotion ? 9 : (now - this.born) / 1000; if (age < 1.6) busy = true; this.see = [];
    const F = Math.round(this.foc);
    for (let i = Math.max(0, Math.floor(this.foc) - 1); i < Math.min(L.length, Math.ceil(this.foc) + SHOW); i++) {
      const t = L[i], k = i - this.foc, { z, w, D } = this.at(k, wide), cx = this.O[0], u0 = wide ? mix(.045, .36, clamp(k * 1.4, 0, 1)) : .03, u1 = wide ? .935 : .97, X = (u) => cx + w - u * 2 * w, up = 1 - Math.pow(1 - clamp((age - Math.max(0, k) * .035) / .8, 0, 1), 3);
      const near = clamp((k + .75) / .75, 0, 1), far = 1 - smooth(SHOW * .62, SHOW - 1, k), a = near * far, r = t.wave = { t, i, k, z, w, D, x0: X(u0), x1: X(u1), H: HMAX * (wide ? 1 : .86) * (1 + clamp(D - 21, 0, 60) * .006), up, a }; this.see.push(r);
      const main = i === F, low = clamp(1 - Math.abs(k) * 1.6, 0, 1); t.isMainTime = main; t.col = t.tint; t.x = X(wide ? .035 : .03); t.z = z - (wide ? .2 : .5); t.y = wide ? .12 : -.02; t.timeAlpha = hide || main ? 0 : a * up * (t.missing ? .75 : 1);
      if (main) { t.head.x = X(wide ? .05 : .055); t.head.z = z - (wide ? 2.3 : 2.1); t.head.y = .06; t.head.timeAlpha = hide ? 0 : a * up * low; }
      if (t.mark) { t.mark.x = X(wide ? .972 : .97); t.mark.z = main ? t.head.z : t.z; t.mark.y = t.y; if (main) { t.mark.x = X(wide ? .935 : .945); } t.mark.left = main && !wide; t.mark.right = !t.mark.left; if (t.mark.left) { t.mark.x = t.head.x - .02; t.mark.z = z - 4.5; } t.mark.timeAlpha = hide || !wide && !main && k > 5 ? 0 : a * up; t.mark.isMainTime = false; t.mark.isFront = main; }
      if (main && !hide) for (const [q, u, s, slot] of t.peaks) { const nm = wide ? s : slot; if (nm && q.text !== nm) { q.text = q.full = nm; q.uv = null; } q.x = mix(r.x0, r.x1, u); q.z = z; q.y = (t.prof?.[Math.round(u * (NU - 1))] || 0) * r.H * up + .22; q.timeAlpha = up * clamp(1 - Math.abs(k) * 2.2, 0, 1); }
    }
    return busy;
  }
  /** 正在讀的那一天：它的浪留在遠處當背景 */
  _backdrop(flow, s) { const t = this.activePeriod; if (!t?.prof || !flow.f) return null; const p = flow.P(this.wide ? 1 : 0, this.wide ? 118 : 104), w = this.wide ? 66 : 25; return { t, i: this.list.indexOf(t), k: 0, z: p[2], w, x0: p[0] + w, x1: p[0] - w, H: this.wide ? 11.4 : 10, up: 1, a: flow.k * .7, big: 1 }; }
  /** 游標在哪一道浪上：近的先 */
  hit(x, y, s) {
    this.over = null; if (!this.on || this.hideAll) return null;
    for (const r of this.see || []) { if (r.a < .3) continue; const b0 = s.project(r.x0, 0, r.z), b1 = s.project(r.x1, 0, r.z); if (!b0 || !b1) continue; const u = (x - b0.x) / (b1.x - b0.x); if (u < 0 || u > 1) continue; const h = (r.t.prof?.[Math.round(u * (NU - 1))] || 0) * r.H, p = s.project(mix(r.x0, r.x1, u), h, r.z), b = mix(b0.y, b1.y, u) + (r.t.isMainTime ? 70 : 0); if (p && y > p.y - 6 && y < b + 6) { if (r.t.isMainTime && r.t.mo?.length && y < b - 58) { const m = r.t.mo.reduce((a, q) => (Math.abs(q.u - u) < Math.abs(a.u - u) ? q : a), r.t.mo[0]); if (m && Math.abs(m.u - u) < .10) this.over = { t: r.t, i: m.i }; } return r.t; } }
    return null;
  }
  draw(s, t, w) {
    if (!this.on) return; const gl = this.gl, rd = w.flow.k, L = []; this.hideAll = w.flow.on;
    if (rd < .98) for (const r of this.see || []) L.push([r, r.a * (1 - rd)]); const bd = rd > .02 && this._backdrop(w.flow, s); if (bd) L.push([bd, bd.a]); if (!L.length) return;
    gl.useProgram(this.p); gl.bindVertexArray(this.vao); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(this.u('u_h'), 4); gl.uniformMatrix4fv(this.u('u_VP'), false, s.VP); gl.uniform1f(this.u('u_t'), s.reducedMotion ? 0 : t);
    const R = w.s.scrimRect, d = s.dpr || 1; gl.uniform4f(this.u('u_rect'), ...(R && w.flow.on ? [R.left * d, (s.height - R.bottom) * d, R.right * d, (s.height - R.top) * d] : [-1e4, -1e4, -1e4, -1e4]));
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const [r, a] of L.sort((A, B) => B[0].z - A[0].z)) {
      const i = r.i - this.win; if (i < 0 || i >= ROWS || a < .01) continue; const main = r.big || r.t.isMainTime ? 1 : 0, hot = Math.max(r.t.hw || 0, w.match?.has(r.t.key) ? 1 : 0);
      gl.uniform4f(this.u('u_a'), r.x0, r.x1, r.z, r.H * r.up); gl.uniform4f(this.u('u_k'), i, a * (w.match && !w.match.has(r.t.key) ? .3 : 1), main, hot); gl.uniform1f(this.u('u_seed'), hashStr(r.t.id) * 6.28); gl.uniform1f(this.u('u_none'), r.t.vals.some((v) => v !== null) ? 0 : 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, NU * 2);
    }
    gl.activeTexture(gl.TEXTURE0); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  /** 最前面那道浪的浪花：順著稜線走，越高越亮 */
  lights(pts, t, s, w) {
    if (!this.on || w.flow.k > .5) return; const r = (this.see || []).find((q) => q.t.isMainTime); if (!r?.t.prof) return; const fade = r.a * r.up * (1 - w.flow.k * 2);
    for (let i = 0; i < 46; i++) { const e = hashStr('sp' + i), u = s.reducedMotion ? e : (e + t * (.010 + (i % 5) * .003)) % 1, h = r.t.prof[Math.round(u * (NU - 1))]; if (h < .06) continue; pts.push(mix(r.x0, r.x1, u), h * r.H + .03 + (i % 4) * .05, r.z, 8 + h * 15 + (i % 3) * 4, 1, .84, .54, fade * h * (.45 + .5 * Math.pow(.5 + .5 * Math.sin((s.reducedMotion ? 0 : t) * 1.4 + i * 2.1), 2))); }
  }
  _gl(gl) {
    const sh = (k, x) => { const o = gl.createShader(k); gl.shaderSource(o, x); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }, p = this.p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
      precision highp float; precision highp sampler2D;
      uniform sampler2D u_h; uniform mat4 u_VP; uniform vec4 u_a, u_k; uniform float u_t, u_seed; out float v_h, v_y, v_u, v_q; // u_a＝左、右、前後、高
      void main(){ int i = gl_VertexID >> 1; float u = float(i) / ${NU - 1}.; v_q = texelFetch(u_h, ivec2(i, int(u_k.x)), 0).r; v_u = u;
        float e = smoothstep(0., .03, u) * smoothstep(0., .03, 1. - u); v_h = v_q * u_a.w + e * (.03 + .05 * v_q) * (sin(u * 34. + u_t * .9 + u_seed) + .6 * sin(u * 71. - u_t * 1.3 + u_seed * 2.)) + .06 * e;
        v_y = (gl_VertexID & 1) == 1 ? v_h + .7 : 0.; gl_Position = u_VP * vec4(mix(u_a.x, u_a.y, u), v_y, u_a.z, 1.); }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in float v_h, v_y, v_u, v_q; uniform vec4 u_a, u_k, u_rect; uniform float u_t, u_seed, u_none; out vec4 o;
      void main(){ float d = v_h - v_y, px = abs(d) / max(length(vec2(dFdx(d), dFdy(d))), 1e-4), m = u_k.z, hot = u_k.w, e = smoothstep(0., .05, v_u) * smoothstep(0., .05, 1. - v_u);
        vec3 c = mix(mix(vec3(.90, .46, .32), vec3(1., .74, .42), smoothstep(.12, .45, v_q)), vec3(1., .93, .72), smoothstep(.45, .85, v_q)); c = mix(c, vec3(.34, .46, .60), max(u_none, 1. - smoothstep(.02, .10, v_q)));
        float run = .82 + .18 * sin(v_u * 9. - u_t * .7 + u_seed), line = exp(-px * px * mix(.42, .16, max(m, hot))) * run, glow = exp(-px * .10) * (.10 + .20 * max(m, hot)) * (.35 + v_q);
        float in_ = d > 0. ? 1. : 0., body = in_ * smoothstep(0., .5, v_y) * .90; vec3 deep = mix(vec3(.012, .040, .088), vec3(.030, .085, .160), clamp(v_y / 3., 0., 1.)) + c * exp(-d * 1.5) * (.07 + .10 * m + .10 * hot) * (.3 + v_q);
        float s = (line * mix(.62, 1., max(m, hot)) * mix(.45, 1., smoothstep(.02, .10, v_q)) + glow * (1. - u_none)) * e; vec2 q = max(u_rect.xy - gl_FragCoord.xy, gl_FragCoord.xy - u_rect.zw); float a = u_k.y * mix(.12, 1., smoothstep(0., 60., length(max(q, 0.))));
        body *= e; o = vec4(deep * body * (1. - s * .6) + c * s, max(body, s * .5)) * a; }`));
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const U = {}; this.u = (n) => (U[n] ??= gl.getUniformLocation(p, n)); this.vao = gl.createVertexArray();
    this.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32F, NU, ROWS); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.activeTexture(gl.TEXTURE0);
  }
  dispose() { const gl = this.gl; gl.deleteProgram(this.p); gl.deleteTexture(this.tex); gl.deleteVertexArray(this.vao); }
}
