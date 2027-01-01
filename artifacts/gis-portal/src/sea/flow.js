// 沿水讀：一件事從頭到尾的內容排在一道水流旁。正在讀的那一段整塊立在水上，字一樣大、靠左對齊；讀過的往遠處退。
// 案件的每一件事、一個人的每次來往、一份做法的全文與來源、航海日誌，都用這一道水。
import { Threads } from './mind.js';
import { blocks, headOf, wrap } from './readText.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), G = Math.PI / 180, DAY = 86400000;
const TW = 4096, TH = 2048, PAD = 6, PLANE = 12;
const SANS = '"Noto Sans TC","Noto Sans CJK TC","PingFang TC","Microsoft JhengHei",sans-serif', SERIF = '"Noto Serif TC","Noto Serif CJK TC","Songti TC","PMingLiU",serif';
const GOLD = [1, .84, .56], INK = [.93, .91, .87], WHITE = [1, .98, .94], SOFT = [.66, .72, .80], EMBER = [1, .62, .44], CYAN = [.60, .86, .98];
export const TONE = { gold: GOLD, ink: INK, white: WHITE, soft: SOFT, ember: EMBER, cyan: CYAN };

export class Flow {
  constructor(gl, world) {
    this.gl = gl; this.w = world; this.pen = new Threads(gl, null, null, null); this.k = 0; this.on = null; this.s = this.goal = 0; this.slots = []; this.tick_ = 0;
    this.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texStorage2D(gl.TEXTURE_2D, 4, gl.R8, TW, TH);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.activeTexture(gl.TEXTURE0);
    this.cv = document.createElement('canvas'); this.c = this.cv.getContext('2d', { willReadFrequently: true });
    this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); this.data = new Float32Array(260 * 14); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    [[4, 0], [4, 16], [4, 32], [2, 48]].forEach(([n, off], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 56, off); gl.vertexAttribDivisor(i, 1); }); gl.bindVertexArray(null);
  }
  /** o：{ key, at:[x,z], yaw, items, look:'wake'|'braid'|'still', load(item), cols } cols＝並排：一件一道水，都從同一個高度開始 */
  open(o, wide, first = null) {
    for (const l of this.lines || []) this._drop(l); this.big = null; this.on = o; this.wide = wide; this.items = o.items; this.dist = wide ? 27 : 31; this.pitch = wide ? 17.5 : 21;
    const y = o.yaw * G; this.f = [-Math.sin(y), -Math.cos(y)]; this.r = [Math.cos(y), -Math.sin(y)]; this.back = this.dist * Math.cos(this.pitch * G); this.eye0 = [o.at[0], o.at[1]]; this.hot = this.sel = this.was = null; this._wrap(); this.jump((first === null && o.start === 'end') ? this.items.length - 1 : Math.max(0, this.items.findIndex((x) => x.id === first)), true);
  }
  camera() { const b = this.back; return { yaw: this.on.yaw, pitch: this.pitch, dist: this.dist, target: [this.eye0[0] + this.f[0] * b, 0, this.eye0[1] + this.f[1] * b] }; }
  close() { this.on = null; this.big = null; this.wasBig = false; document.body.classList.remove('is-near'); for (const l of this.lines || []) this._drop(l); }
  _drop(l) { if (l.tex) { this.gl.deleteTexture(l.tex); l.tex = null; } }
  /** 版面：全部用螢幕上的點數算，所以哪一行都一樣大、一樣清楚 */
  _page() {
    const s = this.w.s, W = this.vw = s.width, H = this.vh = s.height, w = this.wide, f = w ? (H < 720 ? 19 : 21) : 18; this.dpr = Math.min(2.5, Math.max(1, s.dpr || 1)); this.foot = (this.on.foot || 62) + (w ? 24 : 12);
    const edge = w ? W - 500 : W - 20; this.x0 = w ? Math.round(clamp(W * .2, 64, Math.max(64, edge - f * 28))) : 36; this.W = Math.round(Math.min(f * 31, edge - this.x0)); /* 右邊 470 點留給說明 */ const c = w && this.on.cols > 1 ? this.on.cols : 0, cw = c ? Math.floor((W - 500 - 92 - 62 * (c - 1)) / c) : 0, n = this.cols = cw >= 160 ? c : 0; /* 視窗突然變窄，放不下就先上下排 */ if (n) { this.x0 = 92; this.gapX = 62; this.W = cw; } this.top = (w ? Math.round(Math.max(150, H * .2)) : 204) + (this.on.drop || 0); if (n) this.top = Math.max(this.top, Math.round((document.getElementById('search-input')?.getBoundingClientRect().bottom || 0) + 34)); /* 並排從最左邊開始，讓開搜尋列 */ this.D = w ? 96 : 30; this.room = H - this.foot - this.top;
    this.F = { cap: [w ? 16 : 14, 1.7], big: [w ? 32 : 25, 1.42], p: [f, 1.78], li: [f, 1.62], sub: [w ? 17 : 15, 1.65] };
    const row = Math.ceil(this.F.big[0] * this.dpr * 1.5), sw = Math.ceil((this.W + PAD * 2) * this.dpr); if (row !== this.row || sw !== this.sw) { this.row = row; this.sw = sw; const c = Math.max(1, Math.floor(TW / sw)); this.slots = Array.from({ length: c * Math.floor(TH / row) }, (_, i) => ({ x: (i % c) * sw, y: Math.floor(i / c) * row, line: null, used: 0 })); this.cv.width = sw; this.cv.height = row; }
  }
  _font(k, bold) { return `${bold ? 700 : 500} ${this.F[k][0] * this.dpr}px ${k === 'big' ? SERIF : SANS}`; }
  _wrap() {
    this._page(); const L = []; let q = 0; const c = this.c, wide = this.wide;
    const put = (item, k, text, col, o = {}) => { const [fs, lh] = this.F[k], num = o.num, ind = (o.in || 0) + (num ? Math.round(fs * 1.55) : k === 'li' ? Math.round(fs * 1.05) : k === 'sub' ? Math.round(this.F.li[0] * 1.05) : 0); c.font = this._font(k, o.bold);
      wrap(text, (this.W - ind) * this.dpr, (t) => c.measureText(t).width, k === 'big').forEach((t, i) => { L.push({ key: `flow/${item.id}/${L.length}`, flow: true, item, text: t, k, fs, h: fs * lh, ind, cx: item.cx, mark: i ? '' : num || (k === 'li' ? '•' : ''), col, y: q, w: 0, a: 0, hw: 0, ...o }); q += fs * lh; }); };
    const para = (item, t, col, o) => { const n = /^(\d+)[.、]\s*(?=\D)/.exec(t); let was = ''; for (const b of blocks(n ? t.slice(n[0].length) : t)) { if (was && b.k !== 'sub') q += b.k === 'p' && was !== 'p' ? 12 : 5; put(item, b.k, b.t, b.k === 'sub' ? SOFT : col, { ...o, num: !was && n ? n[1] : '', in: was && n ? Math.round(this.F.p[0] * 1.55) : 0 }); was = b.k; } };
    this.items.forEach((x, i) => {
      const days = i && x.d && this.items[i - 1].d ? Math.abs(Date.parse(this.items[i - 1].d) - Date.parse(x.d)) / DAY : 0; x.i = i; x.gap = days; x.cx = this.cols ? i * (this.W + this.gapX) : 0; x.lamps = []; if (this.cols) q = 0;
      const near = x.claim && !x.t; if (i && !this.cols) q += near ? (wide ? 20 : 16) : (wide ? 84 : 64) + Math.min(60, Math.sqrt(days) * 9); // 隔越久，中間的水越寬
      x.q = q; if (x.cap) { put(x, 'cap', x.cap, GOLD, { head: true }); q += 2; }
      const [t, rest] = headOf(x.t, wide ? 26 : 22); if (t) { put(x, 'big', t, x.tone ? TONE[x.tone] : WHITE, { bold: true, head: true }); q += 12; } if (rest) { para(x, rest, INK, { head: true }); q += 10; }
      (x.say || []).forEach((p, j) => { const o = typeof p === 'string' ? { t: p } : p; if (j) q += wide ? 14 : 12;
        if (o.cap) { x.lamps.push(q + this.F.cap[0] * .85); put(x, 'cap', o.t, GOLD, { part: o, tap: !!o.tap }); q -= wide ? 9 : 8; return; } // 時間標在那一行上面
        if (o.pic) { const m = o.pic, k = Math.min(1, this.W * (wide ? 1.12 : 1) / m.w, this.room * .74 / m.h), w = m.w * k, h = m.h * k; q += 8; L.push({ key: `flow/${x.id}/${L.length}`, flow: true, item: x, text: '', pic: m, part: o, tap: true, h, H: h, w, col: WHITE, y: q, a: 0, hw: 0, big: 0 }); q += h + 26; return; }
        const nx = x.say[j + 1], nt = typeof nx === 'string' ? nx : nx?.t; if (typeof p === 'string' && p.length <= 14 && nt?.length > 20 && !/[。，；！？」]$/.test(p)) { put(x, 'cap', p, GOLD); q -= wide ? 9 : 8; return; } // 短短一句後面跟著長段：那是小標
        para(x, o.t, o.dead ? [.42, .45, .50] : TONE[o.tone] || INK, { part: o, tap: !!(o.tap || o.go) }); });
      x.end = q; x.last = L[L.length - 1];
    });
    for (const l of this.lines || []) this._drop(l); this.lines = L; this.end = q = Math.max(0, ...this.items.map((x) => x.end || 0)); this.lift = Math.max(0, Math.min(this.room * .3, (this.room - q) * .36)); for (const s of this.slots) s.line = null;
  }
  /** 這件的原文到了：重排，眼前那一行不動 */
  refresh() { const x = this.at(), off = x ? this.s - x.q : 0, gap = this.goal - this.s; this._wrap(); if (x) { const y = this.items[x.i]; this.s = y.q + off; this.goal = this.s + gap; } }
  /** 眼前正在讀哪一件 */
  at() { if (this.cols) return this.items[this.fix] || this.items[0]; const q = this.s + this.room * .22; let r = this.items?.[0]; for (const x of this.items || []) { if (x.q <= q || x.q <= this.s + 2) r = x; else break; } const n = this.items?.[this.fix]; return n && Math.abs(this.goal - this.fixAt) < 1 ? n : r; }
  get max() { return Math.max(this.items[this.items.length - 1]?.q || 0, this.end - this.room * .8); }
  jump(i, now = false) { const n = clamp(i, 0, this.items.length - 1), x = this.items[n]; if (!x) return; const l = this.lines.find((y) => y.item === x && y.part?.hit); this.goal = l && l.y - x.q > this.room * .7 ? l.y - this.room * .35 : x.q; this.fix = n; this.fixAt = this.goal; if (now) this.s = this.goal; }
  /** 換下一件；這一件比畫面長，就先把它讀完 */
  step(n) { this.big = null; const x = this.at(); if (!x) return; const left = x.end - this.goal - this.room * .92; if (n > 0 && left > 8) { this.goal += Math.min(left + this.room * .08, this.room * .78); this.fix = x.i; this.fixAt = this.goal; return; } this.jump(x.i + n); }
  /** d：螢幕上的點數 */
  scroll(d) { this.big = null; this.goal = clamp(this.goal + d, 0, this.max); }
  /** 第 y 點現在在畫面哪裡、多大：正在讀的不變形，讀過的往遠處縮 */
  place(y) { const e = y - this.s, t = this.top + this.lift; if (e >= 0) return [t + e, 1]; const k = Math.exp(e / this.D); return [t - this.D * (1 - k), k]; }
  /** 畫面上一點 → 眼前一片看不見的直立面／水面 */
  _axes() { const s = this.w.s, [X, Y] = s.basis; this.X = X; this.Y = Y; this.Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]]; this.u = 2 * PLANE * Math.tan(s.fov * .5) / s.height; }
  plane(x, y) { const a = (x - this.vw / 2) * this.u, b = (this.vh / 2 - y) * this.u; return this.w.s.eye.map((v, i) => v - this.Z[i] * PLANE + this.X[i] * a + this.Y[i] * b); }
  sea(x, y, h = .06) { const e = this.w.s.eye, p = this.plane(x, y), dy = p[1] - e[1], k = dy < -.02 ? (h - e[1]) / dy : 400; return [e[0] + (p[0] - e[0]) * k, h, e[2] + (p[2] - e[2]) * k]; }
  /** 水面上往右 u、離眼睛 g 的那一點 */
  P(u, g, y = .05) { return [this.eye0[0] + this.r[0] * u + this.f[0] * g, y, this.eye0[1] + this.r[1] * u + this.f[1] * g]; }
  /** 水流：一直在字的左邊 */
  rail(y, side = 0, cx = 0) { const [sy, k] = this.place(y), w = this.wide; return this.sea(this.x0 + cx - (w ? 38 : 19) + (Math.sin(y * .011) * (w ? 9 : 3) + Math.sin(y * .027) * (w ? 3 : 1)) * k + side + (1 - k) ** 2 * this.lean, sy); }
  /** 讀過的往遠處退時往右偏多少；並排時不偏到隔壁去 */
  get lean() { return this.cols ? 14 : this.wide ? 70 : 8; }
  tick(still) {
    const go = this.on ? 1 : 0; let busy = false; if (this.k !== go) { this.k += (go - this.k) * (still ? 1 : .09); if (Math.abs(go - this.k) < .01) this.k = go; busy = true; }
    if (!this.on) return busy; const s = this.w.s; if (s.width !== this.vw || s.height !== this.vh || Math.min(2.5, Math.max(1, s.dpr || 1)) !== this.dpr) { this.refresh(); this.goal = clamp(this.goal, 0, this.max); busy = true; }
    if (this.s !== this.goal) { this.s += (this.goal - this.s) * (still ? 1 : .16); if (Math.abs(this.goal - this.s) < .3) this.s = this.goal; busy = true; }
    if (this.wasBig !== !!this.big) { this.wasBig = !!this.big; document.body.classList.toggle('is-near', this.wasBig); }
    if (!this.wide) { const b = document.getElementById('thing-note')?.getBoundingClientRect().bottom || 0, t = Math.round(Math.min(this.vh * .40, b + 12)); if (t > this.top + 2) { this.top = t; this.room = this.vh - this.foot - t; busy = true; } }
    this._axes(); const cur = this.at(), rest = this.s === this.goal, bot = this.vh - this.foot, px = this.dpr; this.see = []; this.tick_++; let up = 0;
    for (const l of this.lines) {
      const [y, k] = this.place(l.y); if (l !== this.big && (y > this.vh || k < .1)) { l.a = 0; l.box = null; continue; }
      l.x = this.x0 + (l.cx || 0) + (1 - k) ** 2 * this.lean; l.sy = rest ? Math.round(y * px) / px : y; l.z = k; const on = this.cols || l.item === cur ? 1 : 0; l.on = l.on === undefined || still ? on : l.on + (on - l.on) * .14; if (Math.abs(l.on - on) > .01) busy = true;
      l.a = l === this.big ? this.k : this.k * clamp((k - .3) * 1.7, 0, 1) * (this.wide ? clamp((y - this.top + 18) / 16, 0, 1) : 1) * clamp((bot + 26 - y - (l.pic ? 40 : l.h)) / 60, 0, 1) * (this.big ? .07 : 1) * (.40 + .60 * l.on); this.see.push(l);
    }
    for (const l of this.see) {
      if (l.pic) { busy = this._pic(l, s, still) || busy; continue; }
      let sl = l.slot; if (!sl || sl.line !== l) { if (up > 9) { l.box = null; busy = true; continue; } sl = this.slots.reduce((a, b) => (b.used < a.used ? b : a)); if (sl.line) sl.line.slot = null; sl.line = l; l.slot = sl; this._paint(sl, l); up++; busy = true; }
      sl.used = this.tick_; l.box = l.a > .01 ? { left: l.x, right: l.x + (l.w) * l.z, top: l.sy + (l.h - l.fs * 1.47) / 2 * l.z, bottom: l.sy + (l.h + l.fs * 1.47) / 2 * l.z } : null;
      const h = this.hot === l || this.sel && l.part && this.sel.part === l.part && this.sel.item === l.item ? 1 : 0; l.hw += (h - l.hw) * .25; if (Math.abs(h - l.hw) > .02) busy = true;
    }
    if (up) { const gl = this.gl; gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.activeTexture(gl.TEXTURE0); }
    const x = cur; for (const q of [x, this.items[(x?.i ?? 0) + 1], this.items[(x?.i ?? 0) + 2]]) if (q && q.say === undefined && !q.asked) { q.asked = true; this.on.load?.(q); }
    if (x !== this.was) { this.was = x; this.on.onAt?.(x); }
    return busy;
  }
  /** 圖立在水上；點它就靠到眼前，再點一次回去 */
  _pic(l, s, still) {
    l.seen = this.tick_;
    if (!l.asked && this.on.pic) { l.asked = true; this.on.pic(l.pic).then((r) => { if (this.lines.includes(l)) { this._load(l, r); s.lastInputTime = performance.now(); } }, () => { l.bad = true; }); }
    const go = this.big === l ? 1 : 0; let busy = false; if (l.big !== go) { l.big += (go - l.big) * (still ? 1 : .14); if (Math.abs(go - l.big) < .004) l.big = go; busy = true; } if (l.tex && l.in < 1) { l.in = still ? 1 : Math.min(1, l.in + .06); busy = true; }
    const b = l.big, m = (x, y) => x + (y - x) * b, K = Math.min(this.vw * (this.wide ? .80 : .94) / l.w, this.vh * (this.wide ? .76 : .70) / l.H), W = m(l.w * l.z, l.w * K), H = m(l.H * l.z, l.H * K), x = m(l.x, (this.vw - l.w * K) / 2), y = m(l.sy, (this.vh - l.H * K) / 2);
    l.q3 = [this.plane(x, y + H), this.X.map((v) => v * W * this.u), this.Y.map((v) => v * H * this.u)]; l.box = l.a > .01 && l.tex ? { left: x, right: x + W, top: y, bottom: y + H } : null; const h = this.hot === l && !b ? 1 : 0; l.hw += (h - l.hw) * .25; return busy || Math.abs(h - l.hw) > .02;
  }
  _load(l, r) { const gl = this.gl, H = this.lines.filter((x) => x.tex && x !== this.big).sort((a, b) => a.seen - b.seen); while (H.length > 11) { const o = H.shift(); this._drop(o); o.asked = false; } // 只留附近的圖，走遠的先放掉
     l.photo = r.photo; l.in = 0; const k = r.cv.height / r.cv.width, W0 = l.w0 ??= l.w, H0 = l.h0 ??= l.H; l.w = Math.min(W0, H0 / k, r.max || W0); l.H = l.w * k; l.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, l.tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, r.cv); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.activeTexture(gl.TEXTURE0); }
  _pics(s, t) {
    const L = this.see.filter((l) => l.pic && l.tex && l.a > .01).sort((a, b) => a.big - b.big); if (!L.length) return; const gl = this.gl;
    if (!this.pp) {
      const sh = (k, x) => { const o = gl.createShader(k); gl.shaderSource(o, x); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }, p = this.pp = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
        uniform mat4 u_VP; uniform vec3 u_o, u_r, u_h; uniform float u_mir; out vec2 v; out float v_y; void main(){ v = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)); vec3 q = u_o + u_r * v.x + u_h * v.y * (u_mir > .5 ? -.4 : 1.); gl_Position = u_VP * vec4(q, 1.); v_y = gl_Position.y / gl_Position.w; }`));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
        precision highp float; in vec2 v; in float v_y; uniform vec2 u_ft; uniform sampler2D u_x; uniform float u_a, u_mir, u_t, u_ph; out vec4 o;
        void main(){ vec2 q = vec2(v.x, 1. - v.y); if (u_mir > .5) q.y = 1. - v.y * .4; if (u_mir > .5) q.x += sin(v.y * 40. + u_t * 1.6) * .004 * (1. + v.y * 3.); vec4 c = texture(u_x, q); if (u_ph < .5 && u_mir < .5) c += texture(u_x, q, 4.) * .22; float a = u_a * (u_mir > .5 ? .20 * exp(-v.y * 3.6) * (1. - v.y) : 1.) * smoothstep(u_ft.x, u_ft.y, v_y); o = c * a; }`));
      gl.linkProgram(p); const U = {}; this.pu = (k) => (U[k] ??= gl.getUniformLocation(p, k)); this.pv = gl.createVertexArray();
    }
    gl.useProgram(this.pp); gl.bindVertexArray(this.pv); gl.uniformMatrix4fv(this.pu('u_VP'), false, s.VP); gl.uniform1i(this.pu('u_x'), 4); gl.uniform1f(this.pu('u_t'), s.reducedMotion ? 0 : t); gl.activeTexture(gl.TEXTURE4); gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const l of L) { gl.bindTexture(gl.TEXTURE_2D, l.tex); gl.uniform3fv(this.pu('u_o'), l.q3[0]); gl.uniform3fv(this.pu('u_r'), l.q3[1]); gl.uniform3fv(this.pu('u_h'), l.q3[2]); gl.uniform1f(this.pu('u_ph'), l.photo ? 1 : 0); const ft = this.on?.foot && !l.big ? [this.on.foot, this.on.foot + 56].map((v) => v / this.vh * 2 - 1) : [-9, -8]; gl.uniform2f(this.pu('u_ft'), ft[0], ft[1]); /* 底下有選單：圖到那裡就淡掉，不壓到字 */ for (const m of l.big ? [0] : [1, 0]) { gl.uniform1f(this.pu('u_mir'), m); gl.uniform1f(this.pu('u_a'), l.a * (l.in || 0) * (1 + l.hw * .25)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } }
    gl.activeTexture(gl.TEXTURE0); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  _paint(sl, l) {
    const c = this.c, gl = this.gl, d = this.dpr, H = this.row, p = PAD * d, x = p + l.ind * d; c.fillStyle = '#000'; c.fillRect(0, 0, this.sw, H); c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.textAlign = 'left'; c.font = this._font(l.k, l.bold); c.fillText(l.text, x, H / 2 + d); const w = Math.min(this.sw, Math.ceil(x + c.measureText(l.text).width + p));
    if (l.mark === '•') { c.beginPath(); c.arc(x - l.fs * .71 * d, H / 2 + d * .5, l.fs * .13 * d, 0, 7); c.fill(); } else if (l.mark) { c.globalAlpha = .62; c.fillText(l.mark, p, H / 2 + d); c.globalAlpha = 1; }
    if (l.part?.dead) c.fillRect(x, H / 2, w - x - p, 1.6 * d);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, sl.x, sl.y, gl.RED, gl.UNSIGNED_BYTE, this.cv); gl.activeTexture(gl.TEXTURE0);
    l.uv = [sl.x / TW, sl.y / TH, w / TW, H / TH]; l.w = w / d - PAD * 2; l.tw = w / d;
  }
  /** 水流與它身上的光 */
  trail(s, t) {
    if (this.k < .02 || !this.lines || !this.on || !this.X) return; const V = [], px = s.dpr || 1, dim = this.big ? 1 - this.big.big * .9 : 1, seg = (a, b, c, al, wd, dash = 0) => { if (al > .01) V.push(a[0], a[1], a[2], wd * px, b[0], b[1], b[2], dash, c[0], c[1], c[2], al * this.k); };
    const braid = this.on.look === 'braid', y0 = Math.max(this.s - this.D * 2.2, -40), yEnd = Math.min(this.s + this.vh - this.top - this.lift, this.end + 90), N = 70; for (const c of this.cols ? this.items : [null]) { let l = null, m = null; const y1 = c ? Math.min(yEnd, c.end + 60) : yEnd, cx = c?.cx || 0;
    for (let i = 0; i <= N && y1 > y0; i++) { const y = y0 + (y1 - y0) * i / N, [sy, k] = this.place(y), a = clamp((k - .4) * 2.4, 0, 1) * clamp((this.vh - this.foot + 40 - sy) / 120, 0, 1) * dim, sep = braid ? this._sep(y) : 0, p = this.rail(y, -sep, cx), r = this.rail(y, sep, cx); if (l) { seg(l, p, GOLD, a * .62, 1.8); if (braid) seg(m, r, EMBER, a * .62, 1.8); } l = p; m = r; } }
    const x = this.at(); if (x?.dims?.length) for (const d of x.dims) { const mt = this.w.byKey.get(`dims/${d}`); if (!mt) continue; const b = this.rail(x.q + 14), top = [mt.x, mt.y - 2, mt.z]; let o = b; for (let i = 1; i <= 28; i++) { const u = i / 28, n = b.map((v, j) => v + (top[j] - v) * u); n[1] += Math.sin(u * Math.PI) * 24; seg(o, n, mt.col, (.16 + .5 * Math.abs(u - .5) * 2) * dim, 1.7); o = n; } }
    this.pen.flush(s, t, V);
  }
  /** 兩道水：見面的時候碰在一起，隔越久沒見，中間分得越開 */
  _sep(y) { const L = this.items; let i = 0; while (i < L.length && L[i].q <= y) i++; const a = L[i - 1], b = L[i]; if (!a || !b) return 1; const A = a.q + 14, B = b.q + 14; return y < A ? 1 : 1 + Math.min(this.wide ? 20 : 9, Math.sqrt(b.gap) * 3) * Math.pow(Math.sin(Math.PI * clamp((y - A) / (B - A), 0, 1)), .8); }
  lights(pts, t, still) {
    if (this.k < .02 || !this.items || !this.X) return; const k = this.k * (this.big ? 1 - this.big.big * .9 : 1), cur = this.on && this.at(), edge = (sy, z) => clamp((z - .4) * 2.4, 0, 1) * clamp((this.vh - this.foot + 40 - sy) / 120, 0, 1) * k;
    for (const x of this.items) {
      const y = x.q + (x.cap ? this.F.cap[0] * .85 : 14), [sy, z] = this.place(y), a = edge(sy, z); if (a < .01) continue; const p = this.rail(y, 0, x.cx), on = this.cols || x === cur, c = x.lamp || [1, .82, .54];
      pts.push(p[0], .14, p[2], (on ? 40 : 22), c[0], c[1], c[2], a, p[0], .14, p[2], on ? 100 : 46, c[0], c[1] * .7, c[2] * .5, a * .3);
      for (const q of x.lamps || []) { const [ly, lz] = this.place(q), la = edge(ly, lz); if (la < .01) continue; const n = this.rail(q, 0, x.cx); pts.push(n[0], .12, n[2], 20, 1, .80, .48, la * .9); }
      (x.who || []).slice(0, this.wide ? 5 : 0).forEach((w, j) => { const n = this.sea(this.x0 - 82 - (j % 2) * 26, sy + 6 + j * 24), h = .3 + (still ? 0 : Math.sin(t * .8 + j * 2 + x.i) * .05); pts.push(n[0], h, n[2], 32, 1, .72, .36, a * .95, n[0], h, n[2], 66, 1, .5, .18, a * .3); });
    }
    const dr = still ? 0 : t * 16, span = this.vh; for (let i = 0; i < 46; i++) { const y = this.s - 90 + ((((i * .618) % 1) * span - dr) % span + span) % span; if (y > this.end + 60 || y < -30) continue; const [sy, z] = this.place(y), a = edge(sy, z), c = this.cols ? this.items[i % this.cols] : null; if (c && y > c.end + 30) continue; const p = this.rail(y, (((i * 7) % 10) / 10 - .5) * 10, c?.cx); pts.push(p[0], .06, p[2], 6 + (i % 4) * 2.5, 1, .8, .5, a * .5); }
  }
  _prog() {
    const gl = this.gl, sh = (k, x) => { const o = gl.createShader(k); gl.shaderSource(o, x); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }, p = this.tp = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec4 a_at; layout(location=1) in vec4 a_uv; layout(location=2) in vec4 a_col; layout(location=3) in vec2 a_k; uniform vec2 u_wh; out vec2 v, v_uv; out vec4 v_c; flat out float v_m; flat out vec4 v_r;
      void main(){ v = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)); vec2 q = a_at.xy + v * a_at.zw; gl_Position = vec4(q.x / u_wh.x * 2. - 1., 1. - q.y / u_wh.y * 2., 0., 1.); v_m = a_k.x; v_uv = a_uv.xy + vec2(v.x, a_k.x > .5 && a_k.x < 1.5 ? 1. - v.y : v.y) * a_uv.zw; v_c = a_col; v_r = a_uv; }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in vec2 v, v_uv; in vec4 v_c; flat in float v_m; flat in vec4 v_r; uniform sampler2D u_x; uniform float u_t; out vec4 o;
      void main(){
        if (v_m > 1.5) { vec2 d = (v - .5) * 2.; float a = v_c.a * (1. - smoothstep(.35, 1., abs(d.x))) * (1. - smoothstep(.55, 1., abs(d.y))); o = vec4(v_c.rgb * a, a); return; } // 字底下的水暗一點、靜一點，沒有邊
        vec2 uv = v_uv; float f = 1.; if (v_m > .5) { uv.x += (sin(v.y * 9. + u_t * 1.5) + sin(v.y * 23. - u_t * 2.1) * .5) * .00045 * (.4 + v.y * 1.6); f = .30 * pow(1. - v.y, 1.6); }
        uv = clamp(uv, v_r.xy, v_r.xy + v_r.zw); float m = v_m > .5 ? textureLod(u_x, uv, 1.1).r : texture(u_x, uv).r, h = v_m > .5 ? 0. : textureLod(u_x, uv, 3.).r, a = m * v_c.a * f; o = vec4(v_c.rgb * a, max(a, clamp(h * 1.5, 0., .55) * v_c.a)); if (o.a < .004) discard;
      }`));
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const U = {}; this.tu = (k) => (U[k] ??= gl.getUniformLocation(p, k));
  }
  draw(t) {
    if (this.k < .02 || !this.see) return; const gl = this.gl, s = this.w.s; if (!this.tp) this._prog();
    const L = this.see.filter((l) => l.item !== this.hide && l.uv && l.slot?.line === l && l.a > .01), cur = this.on && this.at(), M = this.see.filter((l) => (this.cols || l.item === cur) && l.a > .01), all = this.cols ? this.cols * (this.W + this.gapX) - this.gapX : this.W, D = this.data; let n = 0;
    const put = (x, y, w, h, uv, c, a, k) => { if (n < 260) D.set([x, y, w, h, ...uv, c[0], c[1], c[2], a, k, 0], n++ * 14); };
    if (M.length) { const a = Math.min(...M.map((l) => l.sy)), b = Math.min(this.vh - this.foot + 30, Math.max(...M.map((l) => l.sy + l.h))), py = 90, pw = all * (this.cols ? .2 : .34); put(this.x0 - pw, a - py, all + pw * 2, b - a + py * 2, [0, 0, 0, 0], [.012, .03, .07], .5 * this.k * (this.big ? .2 : 1), 2); }
    for (const l of L) { const rh = this.row / this.dpr * l.z, y = l.sy + l.h * l.z / 2, x = l.x - PAD * l.z, b = 1 + l.hw * .3; if (l === l.item.last && l.z > .9 && (this.cols || (this.items[l.item.i + 1]?.q ?? 1e9) - l.item.end > 48)) put(x, y + l.fs * .62, l.tw, rh * .92, l.uv, l.col, l.a * clamp((this.vh - this.foot - y) / 60, 0, 1), 1); put(x, y - rh / 2, l.tw * l.z, rh, l.uv, l.col.map((v) => v * b), l.a, 0); }
    const go = (from, cnt) => { if (!cnt) return; gl.useProgram(this.tp); gl.bindVertexArray(this.vao); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(this.tu('u_x'), 4); gl.uniform2f(this.tu('u_wh'), this.vw, this.vh); gl.uniform1f(this.tu('u_t'), s.reducedMotion ? 0 : t); gl.depthMask(false); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, from * 14, cnt * 14); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cnt); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null); };
    const sh = M.length ? 1 : 0; go(0, sh); this._pics(s, t); go(sh, n - sh);
  }
  pick(x, y) { if (!this.on) return null; if (this.big) return this.big; for (const l of [...(this.see || [])].sort((a, b) => !!a.pic - !!b.pic)) if (l.box && l.a > .3 && (l.tap || l.head) && x > l.box.left - 6 && x < l.box.right + 6 && y > l.box.top && y < l.box.bottom) return l; return null; }
  dispose() { const gl = this.gl; this.pen.dispose(); if (this.tp) gl.deleteProgram(this.tp); gl.deleteTexture(this.tex); gl.deleteBuffer(this.buf); gl.deleteVertexArray(this.vao); }
}
