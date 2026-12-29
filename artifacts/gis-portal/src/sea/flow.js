// 沿水讀：一件事從頭到尾的內容排在一道水流上，字立在水面。眼前是正在讀的，讀過的往遠處漂去；越遠越久以前。
// 案件的每一件事、一個人的每次來往、一份做法的全文與來源、航海日誌，都用這一道水。
import { Threads } from './mind.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), G = Math.PI / 180, DAY = 86400000;
const TW = 2048, TH = 2048, ROW = 56, FONT = 38, PAD = 12, COLS = 2, SLOTS = COLS * Math.floor(TH / ROW), SW = TW / COLS;
const SANS = '"Noto Sans TC","Noto Sans CJK TC","PingFang TC","Microsoft JhengHei",sans-serif';
const GOLD = [1, .84, .56], INK = [.93, .91, .87], WHITE = [1, .98, .94], SOFT = [.66, .72, .80], EMBER = [1, .62, .44], CYAN = [.60, .86, .98];
export const TONE = { gold: GOLD, ink: INK, white: WHITE, soft: SOFT, ember: EMBER, cyan: CYAN };
const NEAR = 10.5; // 最近那一行離眼睛多遠（地面距離）

const item0 = (x) => x.id;
export class Flow {
  constructor(gl, world) {
    this.gl = gl; this.w = world; this.pen = new Threads(gl, null, null, null); this.k = 0; this.on = null; this.s = this.goal = 0; this.slots = Array.from({ length: SLOTS }, (_, i) => ({ i, line: null, used: 0 })); this.tick_ = 0;
    this.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texStorage2D(gl.TEXTURE_2D, 6, gl.R8, TW, TH);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.activeTexture(gl.TEXTURE0);
    this.cv = document.createElement('canvas'); this.cv.width = SW; this.cv.height = ROW; this.c = this.cv.getContext('2d', { willReadFrequently: true });
    this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); this.data = new Float32Array(160 * 14); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    [[4, 0], [4, 16], [4, 32], [2, 48]].forEach(([n, off], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 56, off); gl.vertexAttribDivisor(i, 1); }); gl.bindVertexArray(null);
  }
  /** o：{ key, at:[x,z], yaw, items, look:'wake'|'braid'|'still', load(item) } */
  open(o, wide, first = null) {
    for (const l of this.lines || []) this._drop(l); this.big = null; this.on = o; this.wide = wide; this.items = o.items; this.W = wide ? 10.6 : 7.4; this.dist = wide ? 27 : 31; this.pitch = wide ? 17.5 : 21; this.h = this.dist * Math.sin(this.pitch * G);
    this.K = (wide ? .092 : .080); this.uT = wide ? -6.6 : -4.0; this.uX = wide ? -5.7 : -3.45; const y = o.yaw * G; this.f = [-Math.sin(y), -Math.cos(y)]; this.r = [Math.cos(y), -Math.sin(y)];
    this.back = this.dist * Math.cos(this.pitch * G); this.eye0 = [o.at[0], o.at[1]]; this.hot = this.sel = this.was = null; this._wrap(); this.jump((first === null && o.start === 'end') ? this.items.length - 1 : Math.max(0, this.items.findIndex((x) => x.id === first)), true);
  }
  camera() { const b = this.back, x = this.on.look === 'still' ? 0 : 0; void x; return { yaw: this.on.yaw, pitch: this.pitch, dist: this.dist, target: [this.eye0[0] + this.f[0] * b, 0, this.eye0[1] + this.f[1] * b] }; }
  close() { this.on = null; this.big = null; this.wasBig = false; document.body.classList.remove('is-near'); for (const l of this.lines || []) this._drop(l); }
  _drop(l) { if (l.tex) { this.gl.deleteTexture(l.tex); l.tex = null; } }
  _split(text, H, bold, tight = 0) {
    const max = (this.W / H * ROW - PAD * 2) * (tight || 1), out = []; this.c.font = `${bold ? 700 : 500} ${FONT}px ${SANS}`; let s = String(text).replace(/\s+/g, ' ').trim();
    while (s) {
      if (this.c.measureText(s).width <= max) { out.push(s); break; }
      let lo = 1, hi = s.length; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.c.measureText(s.slice(0, m)).width <= max) lo = m; else hi = m - 1; }
      let n = lo; const p = s.slice(0, lo).search(/[，。；、：！？）」』 ][^，。；、：！？）」』 ]*$/); if (p >= lo * .62) n = p + 1; else { let m = n; while (m > lo * .5 && /[\w.\-]/.test(s[m]) && /[\w.\-（(]/.test(s[m - 1])) m--; if (m > lo * .5) n = m; } while (n > 1 && /[，。；、：！？）」』]/.test(s[n])) n--;
      out.push(s.slice(0, n)); s = s.slice(n).trim();
    }
    if (!tight && out.length > 1 && out[out.length - 1].length < 5) return this._split(text, H, bold, .84); // 最後一行只剩一兩個字：整段收窄一點
    return out;
  }
  _wrap() {
    const L = []; let q = 0; const big = this.wide ? 1.30 : 1.12, sm = this.wide ? .66 : .62, cap = this.wide ? .56 : .54;
    const put = (item, text, H, col, o = {}) => { for (const t of this._split(text, H, o.bold)) { q += H / sm * .94; L.push({ key: `flow/${item.id}/${L.length}`, flow: true, item, text: t, H, col, q, w: 0, a: 0, hw: 0, ...o }); q += .06; } };
    this.items.forEach((x, i) => {
      const days = i && x.d && this.items[i - 1].d ? Math.abs(Date.parse(this.items[i - 1].d) - Date.parse(x.d)) / DAY : 0; x.i = i; x.gap = days;
      if (i) q += 1.5 + Math.min(this.wide ? 5 : 4, Math.sqrt(days) * .55);
      x.q = q; if (x.cap) put(x, x.cap, cap, GOLD, { head: true });
      if (x.t) put(x, x.t, big, x.tone ? TONE[x.tone] : WHITE, { bold: true, head: true, mid: true }); if (x.cap || x.t) q += .25;
      for (const p of x.say || []) { const o = typeof p === 'string' ? { t: p } : p;
        if (o.pic) { const m = o.pic, W = Math.min(this.W * 1.12, m.w / (this.wide ? 62 : 74)), k = Math.min(1, (this.wide ? 5.6 : 6.4) / (W * m.h / m.w)), H = W * k * m.h / m.w; q += Math.max(1.4, H / sm * 1.22) + .5; L.push({ key: `flow/${item0(x)}/${L.length}`, flow: true, item: x, text: '', pic: m, part: o, tap: true, H, w: W * k, col: WHITE, q, a: 0, hw: 0, big: 0 }); q += .5; continue; }
        put(x, o.t, sm, o.dead ? [.42, .45, .50] : TONE[o.tone] || INK, { part: o, tap: !!(o.tap || o.go) }); q += .28; }
      x.end = q;
    });
    for (const l of this.lines || []) this._drop(l); this.lines = L; this.end = q; for (const s of this.slots) s.line = null;
  }
  /** 這件的原文到了：重排，眼前那一行不動 */
  refresh() { const x = this.at(), off = x ? this.s - x.q : 0, gap = this.goal - this.s; this._wrap(); if (x) { const y = this.items[x.i]; this.s = y.q + off; this.goal = this.s + gap; } }
  /** 眼前正在讀哪一件 */
  at() { const q = this.s - this.mid + .8; let r = this.items?.[0]; for (const x of this.items || []) { if (x.q <= q) r = x; else break; } return r; }
  get mid() { return Math.log((this.wide ? 27 : 33) / NEAR) / this.K; }
  jump(i, now = false) { const x = this.items[clamp(i, 0, this.items.length - 1)]; if (!x) return; const l = this.lines.find((y) => y.item === x && !y.head); this.goal = Math.max(x.q + this.mid, l?.pic ? l.q + Math.log((this.wide ? 14.5 : 17) / NEAR) / this.K : 0); if (now) this.s = this.goal; }
  step(n) { this.big = null; const goalAt = this.items.reduce((a, x, i) => (x.q <= this.goal - this.mid + .8 ? i : a), 0); this.jump(goalAt + n); }
  scroll(d) { this.big = null; this.goal = clamp(this.goal + d, this.mid, Math.max(this.mid, this.end + 1)); }
  /** 流上第 q 行現在離眼睛多遠：越前面的行越遠，讀起來由上往下 */
  g(q) { return NEAR * Math.exp((this.s - q) * this.K); }
  P(u, g, y = .05) { return [this.eye0[0] + this.r[0] * u + this.f[0] * g, y, this.eye0[1] + this.r[1] * u + this.f[1] * g]; }
  /** 水流本身：一點一點往眼前過來 */
  uAt(q) { return this.uT + Math.sin(q * .30) * (this.wide ? .42 : .16); }
  tick(still) {
    const go = this.on ? 1 : 0; let busy = false; if (this.k !== go) { this.k += (go - this.k) * (still ? 1 : .09); if (Math.abs(go - this.k) < .01) this.k = go; busy = true; }
    if (!this.on) return busy;
    if (this.s !== this.goal) { this.s += (this.goal - this.s) * (still ? 1 : .13); if (Math.abs(this.goal - this.s) < .004) this.s = this.goal; busy = true; }
    if (this.wasBig !== !!this.big) { this.wasBig = !!this.big; document.body.classList.toggle('is-near', this.wasBig); }
    const s = this.w.s, W = s.width, H = s.height; this.see = [];
    for (const l of this.lines) {
      const g = this.g(l.q); if (l === this.big) { l.a = this.k; l.g = g; this.see.push(l); continue; } if (g < 8.5 || g > 62) { l.a = 0; l.box = null; continue; }
      const far = clamp((this.wide ? 50 - g : 56 - g) / 18, 0, 1), near = clamp((g - 9.6) / 2.2, 0, 1); l.a = far * near * this.k * (this.big ? .07 : 1); l.g = g; this.see.push(l);
    }
    this.tick_++; let up = 0;
    for (const l of this.see) {
      if (l.pic) { busy = this._pic(l, s, still) || busy; continue; }
      let sl = l.slot; if (!sl || sl.line !== l) { if (up > 5) { l.box = null; continue; } sl = this.slots.reduce((a, b) => (b.used < a.used ? b : a)); if (sl.line) sl.line.slot = null; sl.line = l; l.slot = sl; this._paint(sl, l); up++; busy = true; }
      sl.used = this.tick_; const w = l.H * l.px / ROW, p = this.P(this.uX + w / 2, l.g), a = s.project(p[0] - this.r[0] * w / 2, .05, p[2] - this.r[1] * w / 2), b = s.project(p[0] + this.r[0] * w / 2, .05 + l.H, p[2] + this.r[1] * w / 2); if (a && b) l.a *= clamp((H - (this.on.foot || 62) - a.y) / 34, 0, 1); l.p = p; l.w = w; l.box = a && b && l.a > .01 ? { left: a.x, right: b.x, top: b.y, bottom: a.y } : null; void W; void H;
      const h = this.hot === l || this.sel && l.part && this.sel.part === l.part && this.sel.item === l.item ? 1 : 0; l.hw += (h - l.hw) * .25; if (Math.abs(h - l.hw) > .02) busy = true;
    }
    if (up) { const gl = this.gl; gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.activeTexture(gl.TEXTURE0); }
    const x = this.at(); for (const q of [x, this.items[(x?.i ?? 0) + 1], this.items[(x?.i ?? 0) + 2]]) if (q && q.say === undefined && !q.asked) { q.asked = true; this.on.load?.(q); }
    if (x !== this.was) { this.was = x; this.on.onAt?.(x); }
    return busy;
  }
  /** 圖立在水上；點它就靠到眼前，再點一次回去 */
  _pic(l, s, still) {
    l.seen = this.tick_;
    if (!l.asked && this.on.pic) { l.asked = true; this.on.pic(l.pic).then((r) => { if (this.lines.includes(l)) { this._load(l, r); s.lastInputTime = performance.now(); } }, () => { l.bad = true; }); }
    const go = this.big === l ? 1 : 0; let busy = false; if (l.big !== go) { l.big += (go - l.big) * (still ? 1 : .14); if (Math.abs(go - l.big) < .004) l.big = go; busy = true; } if (l.tex && l.in < 1) { l.in = still ? 1 : Math.min(1, l.in + .06); busy = true; }
    const p = this.P(this.uX + l.w / 2, l.g), b = l.big, up = [0, 1, 0], r = this.r; let W = l.w, H = l.H, o = [p[0] - r[0] * W / 2, .05, p[2] - r[1] * W / 2], R = [r[0], 0, r[1]], U = up;
    if (b) { const D = 12, vh = 2 * D * Math.tan(s.fov * .5), vw = vh * s.width / s.height, k = Math.min(vw * (this.wide ? .80 : .94) / l.w, vh * (this.wide ? .76 : .70) / l.H), w = l.w * k, h = l.H * k, [X, Y] = s.basis, Z = [-X[1] * Y[2] + X[2] * Y[1], -X[2] * Y[0] + X[0] * Y[2], -X[0] * Y[1] + X[1] * Y[0]], c = s.eye.map((v, i) => v + Z[i] * D - X[i] * w / 2 - Y[i] * h / 2), m = (x, y) => x.map((v, i) => v + (y[i] - v) * b); o = m(o, c); R = m(R, X); U = m(U, Y); W += (w - W) * b; H += (h - H) * b; }
    l.q3 = [o, R.map((v) => v * W), U.map((v) => v * H)]; const a = s.project(...o), e = s.project(...o.map((v, i) => v + l.q3[1][i] + l.q3[2][i])); l.box = a && e && l.a > .01 && l.tex ? { left: a.x, right: e.x, top: e.y, bottom: a.y } : null; const h = this.hot === l && !b ? 1 : 0; l.hw += (h - l.hw) * .25; return busy || Math.abs(h - l.hw) > .02;
  }
  _load(l, r) { const gl = this.gl, H = this.lines.filter((x) => x.tex && x !== this.big).sort((a, b) => a.seen - b.seen); while (H.length > 11) { const o = H.shift(); this._drop(o); o.asked = false; } // 只留附近的圖，走遠的先放掉
     l.photo = r.photo; l.in = 0; const k = r.cv.height / r.cv.width, W0 = l.w0 ??= l.w, H0 = l.h0 ??= l.H; l.w = Math.min(W0, H0 / k); l.H = l.w * k; l.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, l.tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, r.cv); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.activeTexture(gl.TEXTURE0); }
  _pics(s, t) {
    const L = this.see.filter((l) => l.pic && l.tex && l.a > .01).sort((a, b) => a.big - b.big || b.g - a.g); if (!L.length) return; const gl = this.gl;
    if (!this.pp) {
      const sh = (k, x) => { const o = gl.createShader(k); gl.shaderSource(o, x); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }, p = this.pp = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
        uniform mat4 u_VP; uniform vec3 u_o, u_r, u_h; uniform float u_mir; out vec2 v; void main(){ v = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)); vec3 q = u_o + u_r * v.x + u_h * v.y; if (u_mir > .5) q.y = -q.y; gl_Position = u_VP * vec4(q, 1.); }`));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
        precision highp float; in vec2 v; uniform sampler2D u_x; uniform float u_a, u_mir, u_t, u_ph; out vec4 o;
        void main(){ vec2 q = vec2(v.x, 1. - v.y); if (u_mir > .5) q.x += sin(v.y * 40. + u_t * 1.6) * .004 * (1. + v.y * 3.); vec4 c = texture(u_x, q); if (u_ph < .5 && u_mir < .5) c += texture(u_x, q, 4.) * .22; float a = u_a * (u_mir > .5 ? .24 * exp(-v.y * 3.6) : 1.); o = c * a; }`));
      gl.linkProgram(p); const U = {}; this.pu = (k) => (U[k] ??= gl.getUniformLocation(p, k)); this.pv = gl.createVertexArray();
    }
    gl.useProgram(this.pp); gl.bindVertexArray(this.pv); gl.uniformMatrix4fv(this.pu('u_VP'), false, s.VP); gl.uniform1i(this.pu('u_x'), 4); gl.uniform1f(this.pu('u_t'), s.reducedMotion ? 0 : t); gl.activeTexture(gl.TEXTURE4); gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const l of L) { gl.bindTexture(gl.TEXTURE_2D, l.tex); gl.uniform3fv(this.pu('u_o'), l.q3[0]); gl.uniform3fv(this.pu('u_r'), l.q3[1]); gl.uniform3fv(this.pu('u_h'), l.q3[2]); gl.uniform1f(this.pu('u_ph'), l.photo ? 1 : 0); for (const m of l.big ? [0] : [1, 0]) { gl.uniform1f(this.pu('u_mir'), m); gl.uniform1f(this.pu('u_a'), l.a * (l.in || 0) * (1 + l.hw * .25)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } }
    gl.activeTexture(gl.TEXTURE0); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  _paint(sl, l) {
    const c = this.c, gl = this.gl; c.fillStyle = '#000'; c.fillRect(0, 0, SW, ROW); c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.font = `${l.bold ? 700 : 500} ${FONT}px ${SANS}`; c.fillText(l.text, PAD, ROW / 2 + 2); l.px = Math.min(SW, Math.ceil(c.measureText(l.text).width) + PAD * 2);
    if (l.part?.dead) c.fillRect(PAD, ROW / 2, l.px - PAD * 2, 3);
    const x = (sl.i % COLS) * SW, y = Math.floor(sl.i / COLS) * ROW; gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RED, gl.UNSIGNED_BYTE, this.cv); gl.activeTexture(gl.TEXTURE0);
    l.uv = [x / TW, y / TH, l.px / TW, ROW / TH];
  }
  /** 水流從立著的圖後面過去：那一段的光收起來，不要穿過圖 */
  _veil(q) { if (this.big) return 1 - this.big.big * .9; let v = 1; for (const l of this.see || []) if (l.pic && l.tex && q < l.q + .3) { const d = (l.q - q) / (l.H / (this.wide ? .66 : .62) * 1.35); if (d < 1.15) v = Math.min(v, 1 - .93 * (l.in || 0) * clamp((1.15 - d) / .15, 0, 1)); } return v; }
  /** 水流與它身上的光 */
  trail(s, t) {
    if (this.k < .02 || !this.lines) return; const V = [], px = s.dpr || 1, seg = (a, b, c, al, wd, dash = 0) => { if (al > .01) V.push(a[0], a[1], a[2], wd * px, b[0], b[1], b[2], dash, c[0], c[1], c[2], al * this.k); };
    const q0 = Math.max(this.s - Math.log(72 / NEAR) / this.K, -1), q1 = Math.min(this.s + .6, this.end + 1.5), braid = this.on?.look === 'braid', N = 90;
    const start = q0; let l = null, m = null;
    for (let i = 0; i <= N; i++) {
      const q = start + (q1 - start) * i / N; if (q1 <= start) break; const g = this.g(q), a = clamp((66 - g) / 34, 0, 1) * clamp((g - 9) / 3, 0, 1) * this._veil(q), sep = braid ? this._sep(q) : 0, c = this.uAt(q), p = this.P(c - sep, g, .06), r = this.P(c + sep, g, .06);
      if (l) { seg(l, p, GOLD, a * .75, 2.4); if (braid) seg(m, r, EMBER, a * .75, 2.4); } l = p; m = r;
    }
    const x = this.on && this.at(); if (x?.dims?.length) for (const d of x.dims) { const mt = this.w.byKey.get(`dims/${d}`); if (!mt) continue; const b = this.P(this.uAt(x.q), this.g(x.q + .5), .2), top = [mt.x, mt.y - 2, mt.z]; let o = b; for (let i = 1; i <= 28; i++) { const u = i / 28, n = b.map((v, j) => v + (top[j] - v) * u); n[1] += Math.sin(u * Math.PI) * 24; seg(o, n, mt.col, .16 + .5 * Math.abs(u - .5) * 2, 1.7); o = n; } }
    void t; this.pen.flush(s, t, V);
  }
  /** 兩道水：見面的時候碰在一起，隔越久沒見，中間分得越開 */
  _sep(q) {
    const L = this.items; let i = 0; while (i < L.length && L[i].q <= q) i++; const a = L[i - 1], b = L[i]; if (!a || !b) return .06; const A = a.q + .6, B = b.q + .6; if (q < A) return .06;
    return .06 + Math.min(1.5, Math.sqrt(b.gap) * .17) * Math.pow(Math.sin(Math.PI * clamp((q - A) / (B - A), 0, 1)), .8);
  }
  lights(pts, t, still) {
    if (this.k < .02 || !this.items) return; const k = this.k, q1 = this.s + 1, span = Math.log(60 / NEAR) / this.K, cur = this.on && this.at();
    for (const x of this.items) {
      if (x.q < this.s - span || x.q > q1) continue; const g = this.g(x.q + .6), a = clamp((58 - g) / 24, 0, 1) * clamp((g - 9) / 3, 0, 1) * k * this._veil(x.q + .6), p = this.P(this.uAt(x.q + .6), g), on = x === cur, c = x.lamp || [1, .82, .54];
      pts.push(p[0], .14, p[2], (on ? 46 : 30), c[0], c[1], c[2], a, p[0], .14, p[2], on ? 110 : 60, c[0], c[1] * .7, c[2] * .5, a * .3);
      (x.who || []).slice(0, this.wide ? 5 : 3).forEach((w, j) => { const u = this.uAt(x.q) - (this.wide ? 1.25 : .55) - (j % 2) * (this.wide ? 1.0 : .4), gg = this.g(x.q + .3 + j * 1.05), n = this.P(u, gg), y = .5 + (still ? 0 : Math.sin(t * .8 + j * 2 + x.i) * .05); pts.push(n[0], y, n[2], 40, 1, .72, .36, a * .95, n[0], y, n[2], 80, 1, .5, .18, a * .3); });
    }
    const dr = still ? 0 : t * .55; for (let i = 0; i < 90; i++) { const f = (i * .618) % 1, q = this.s - ((f * span + dr) % span + span) % span; if (q > this.end + 1.5 || q < -1) continue; const g = this.g(q), a = clamp((58 - g) / 30, 0, 1) * clamp((g - 9) / 3, 0, 1) * k * this._veil(q), p = this.P(this.uAt(q) + (((i * 7) % 10) / 10 - .5) * .7, g); pts.push(p[0], .06, p[2], 11 + (i % 4) * 4, 1, .8, .5, a * .55); }
  }
  draw(t) {
    if (this.k < .02 || !this.see) return; this._pics(this.w.s, t); const gl = this.gl, w = this.w, s = w.s, L = this.see.filter((l) => l.item !== this.hide && l.uv && l.slot?.line === l && l.a > .01 && l.p).sort((a, b) => b.g - a.g); if (!L.length) return;
    gl.useProgram(w.p); gl.bindVertexArray(this.vao); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(w.u('u_txt'), 4); gl.uniform1i(w.u('u_pic'), 5); gl.uniformMatrix4fv(w.u('u_VP'), false, s.VP);
    gl.uniform3fv(w.u('u_right'), s.basis[0]); gl.uniform3fv(w.u('u_up'), s.basis[1]); gl.uniform3fv(w.u('u_eye'), s.eye); gl.uniform1f(w.u('u_t'), s.reducedMotion ? 0 : t); gl.depthMask(false); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    let n = 0; const cur = this.on && this.at(); for (const l of L.slice(-160)) { const b = (cur && l.item !== cur ? .74 : 1) + l.hw * .4; this.data.set([l.p[0], l.p[1], l.p[2], l.w, ...l.uv, l.col[0] * b, l.col[1] * b, l.col[2] * b, l.a, l.H, 0], n++ * 14); }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, n * 14);
    for (const m of [1, 0]) { gl.uniform1f(w.u('u_mir'), m); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  pick(x, y) { if (!this.on) return null; if (this.big) return this.big; for (const l of [...(this.see || [])].sort((a, b) => !!a.pic - !!b.pic)) if (l.box && l.a > .3 && (l.tap || l.head) && x > l.box.left - 6 && x < l.box.right + 6 && y > l.box.top && y < l.box.bottom) return l; return null; }
  dispose() { const gl = this.gl; this.pen.dispose(); gl.deleteTexture(this.tex); gl.deleteBuffer(this.buf); gl.deleteVertexArray(this.vao); }
}
