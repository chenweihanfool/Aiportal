// 念頭：身後光河上方的心得星空（人生觀＝星座、判準＝大星、心得＝小星），
// 以及想法海上還沒點亮的圈（可能的想法）、反覆回來的光弧、怎麼想的。每一條線都對應一筆真的關聯，對不到就不畫。
import { hashStr } from './chart.js';
import { boardShows, drawBoard } from './ideaBoard.js';
import { Rise } from './insightRise.js';
import { EYE, dirOf, lookCam } from './sky.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DAY = 86400000, dnum = (d) => Date.parse(d + 'T00:00:00Z') / DAY;
const FAR = 300;
export const HEART_YAW = 172, HEART_EL = 16.5;
export const heartPlaceCam = () => ({ cam: lookCam(EYE, HEART_YAW, HEART_EL), tall: lookCam(EYE, HEART_YAW, HEART_EL + 3.5) });

export const HEART_FILTERS = [{ id: 'all', label: '從新到舊' }, { id: 'faces', label: '人生觀' }, { id: 'bridge', label: '連得起來' }, { id: 'pull', label: '互相拉扯' }, { id: 'loose', label: '還沒歸類' }];
export const IDEA_FILTERS = [{ id: 'all', label: '全部想法' }, { id: 'maybe', label: '可能的' }, { id: 'back', label: '反覆回來' }, { id: 'how', label: '怎麼想的' }];
export const REL_COL = { 新想法: [.72, .92, 1], 強化: [1, .90, .70], 修正: [.80, .84, 1], 推翻: [1, .66, .54] };

const GOLD = [1, .86, .58], CYAN = [.60, .88, 1], EMBER = [1, .52, .34];
const short = (s, n) => {
  if (s.length <= n) return s;
  const head = s.slice(0, n), k = Math.max(...['，', '、', '：', '；'].map((c) => head.lastIndexOf(c)));
  return (k >= 6 ? head.slice(0, k) : head.slice(0, n - 1)) + '…';
};

/** 每面人生觀在天上的位置：[方位差, 仰角]；左上角讓給標題與搜尋 */
const SLOTS = [[8, 26.5], [-9, 28], [24, 14], [-25.5, 22.5], [8, 12], [-9.5, 13], [-26, 9.5], [40, 14], [41, 28], [-42, 22], [56, 20], [-56, 16]];
const SLOTS_TALL = [[5.2, 30.5], [-5.2, 28], [5.2, 23.3], [-5.2, 20.8], [5.2, 16.1], [-5.2, 13.6], [5.2, 8.9], [18, 24], [-18, 22], [18, 13], [-18, 12], [30, 20], [-30, 20]];

/** 心得星空 */
export function buildHeartThings(life, tall) {
  const H = life.heart; if (!H) return null;
  const T = [], links = [], by = new Map();
  const put = (o, dy, el) => { const d = dirOf(HEART_YAW + dy, el), t = { place: 'heart', lamp: 0, ...o, x: EYE[0] + d[0] * FAR, y: EYE[1] + d[1] * FAR, z: EYE[2] + d[2] * FAR }; T.push(t); by.set(t.id, t); return t; };
  const slots = tall ? SLOTS_TALL : SLOTS, k = tall ? .55 : 1, nowD = dnum(life.now), at = new Map();
  const insOf = new Map(); for (const i of H.insights) if (i.rule) (insOf.get(i.rule) || insOf.set(i.rule, []).get(i.rule)).push(i);
  const ruleBy = new Map(H.rules.map((r) => [r.id, r])), homed = new Set();
  // 先決定每條判準住在哪一面：住第一個提到它的，其餘的面用線連過去
  const faces = H.faces.slice(0, slots.length).map((f, n) => ({ f, slot: slots[n], own: f.principles.filter((p) => ruleBy.has(p) && !homed.has(p) && homed.add(p)) }));
  const putIns = (i, dy, el) => put({ id: i.id, mind: 'ins', text: `${+i.d.slice(5, 7)}/${+i.d.slice(8)}　${short(i.t, 15)}`, full: i.t, h: 4.4, col: REL_COL[i.rel] || [.95, .95, .95], d: i.d, fresh: nowD - dnum(i.d) <= 30, mag: .34, raw: i }, dy, el);
  const putRule = (id, dy, el) => {
    const r = ruleBy.get(id), L = insOf.get(id) || [];
    const t = put({ id, mind: 'rule', text: r.name, full: r.name, h: 5.4, col: [1, .94, .80], mag: clamp(.62 + L.length / 40, .62, 1), raw: { ...r, ins: L } }, dy, el); at.set(id, [dy, el]);
    [...L].sort((a, b) => b.d.localeCompare(a.d)).forEach((i, n) => {
      const q = n * 2.399 + hashStr(id) * 6.28, R = (1.9 + Math.sqrt(n) * 1.02) * k;
      const s = putIns(i, dy + Math.cos(q) * R * 1.2, el + Math.sin(q) * R * .82 - .5 * k); links.push({ kind: 'ev', a: s, b: t, col: [.62, .76, .95] });
    });
  };
  for (const { f, slot, own } of faces) {
    const [dy, el] = slot, n = own.length;
    own.forEach((p, j) => putRule(p, dy - (j - (n - 1) / 2) * 7.4 * k, el - 1.4 * k + (n > 1 ? (j % 2 ? -1.1 : 1.1) * k : 0)));
    put({ id: f.id, mind: 'face', text: f.name, full: f.name, h: 8.4, col: GOLD, mag: .5, raw: f }, dy, el + 5.0 * k);
  }
  let spare = 0; for (const r of H.rules) if (!homed.has(r.id)) putRule(r.id, tall ? -14 - spare++ * 8 : -42 - spare++ * 9, 24);
  for (const { f } of faces) for (const p of f.principles) if (by.has(p)) links.push({ kind: 'face', a: by.get(f.id), b: by.get(p), col: GOLD });
  // 還沒歸進任何判準的：剛離開水面，低低浮在河上
  H.insights.filter((i) => !i.rule).sort((a, b) => b.d.localeCompare(a.d)).forEach((i, n, all) => {
    const s = (n % 2 ? 1 : -1) * Math.ceil(n / 2), w = tall ? clamp(22 / all.length, .7, 2) : clamp(58 / all.length, 1.6, 5); const t = putIns(i, s * w, 1.5 + ((n * .618) % 1) * (tall ? 3.2 : 4.6)); t.loose = true;
  });
  const mid = (L) => { const v = [0, 1, 2].map((c) => L.reduce((s, t) => s + [t.x, t.y, t.z][c] - EYE[c], 0) / L.length), l = Math.hypot(...v); return v.map((c, n) => EYE[n] + c / l * FAR); };
  const pair = (list, mind, col, name) => list.forEach((b) => {
    const L = b.ends.map((e) => by.get(e)).filter(Boolean); if (L.length < 2) return;
    const [x, y, z] = mid(L), t = { place: 'heart', id: b.id, mind, text: name(b), full: name(b), x, y, z, h: 5, col: mind === 'pull' ? [1, .74, .60] : [.76, .94, 1], lamp: 0, mag: 0, d: b.since, raw: { ...b, ends: L.map((e) => e.id) } };
    T.push(t); by.set(t.id, t); for (const e of L) links.push({ kind: mind, a: e, b: t, col });
  });
  pair(H.bridges || [], 'bridge', CYAN, (b) => b.title);
  pair(H.pulls || [], 'pull', EMBER, (b) => short(b.title || b.text, 14));
  const rise = new Rise(T.filter((t) => t.mind === 'ins'), life.now, tall); T.push(...rise.things);
  return { things: T, links, by, rise };
}

// 想法海前緣：離你最近的這一排還沒發生
const FRONT = [-168, 10], FY = 38 * Math.PI / 180;
/** 想法海上新增的東西；ideaThings＝已經排好的想法 */
export function buildIdeaExtras(life, ideaThings, tall) {
  const T = [], arcs = [], by = new Map(ideaThings.map((t) => [t.id, t]));
  const L = [...(life.maybes || [])].sort((a, b) => (!!b.again - !!a.again) || b.since.localeCompare(a.since)), cols = tall ? 3 : 6;
  L.forEach((m, n) => {
    const c = n % cols, r = Math.floor(n / cols), u = (c - (cols - 1) / 2) * (tall ? 7.2 : 11.5) + (r % 2 ? 3.6 : 0) + (hashStr(m.id) - .5) * 3, v = r * (tall ? 5.2 : 4.6) + (hashStr(m.id + 'v') - .5) * 2.2;
    const ox = tall ? 8 : 0, oz = tall ? 6 : 0;
    const x = FRONT[0] + ox + Math.cos(FY) * u - Math.sin(FY) * (v - 7), z = FRONT[1] + oz - Math.sin(FY) * u - Math.cos(FY) * (v - 7);
    T.push({ place: 'ideas', id: m.id, maybe: true, lead: n < (tall ? 4 : 7), text: short(m.title, 14), full: m.title, x, z, y: .35, h: 1.0, col: m.accepted ? [1, .88, .68] : [.80, .84, 1], lamp: m.accepted ? .6 : 0, d: m.since, raw: { ...m, o: 'maybe' } });
  });
  (life.returns || []).forEach((r, n) => {
    const C = r.chain.map((id) => by.get(id)).filter(Boolean).sort((a, b) => a.d.localeCompare(b.d)); if (C.length < 2) return;
    const id = 'back-' + n, b = C[C.length - 1];
    for (let i = 1; i < C.length; i++) { const h = arcTop(C[i - 1], C[i]); arcs.push({ kind: 'back', id, a: C[i - 1], b: C[i], h }); }
    const p = C[C.length - 2], m = [(p.x + b.x) / 2, (p.z + b.z) / 2]; // 名字站在最近一次回來的弧頂
    T.push({ place: 'ideas', id, back: true, text: r.name, full: r.name, x: m[0], z: m[1], y: arcTop(p, b) + .5, span: C.map((t) => [t.x, t.z]), h: 1.5, col: GOLD, lamp: 0, d: b.d, raw: { ...r, chain: C.map((t) => t.id), o: 'back' } });
  });
  for (const t of ideaThings) for (const f of t.raw.f || []) if (by.has(f)) arcs.push({ kind: 'from', a: by.get(f), b: t, h: arcTop(by.get(f), t) });
  (life.moves || []).forEach((m, n) => {
    const c = tall ? 2 : 4, u = (n % c - (c - 1) / 2) * (tall ? 18.5 : 21), r = Math.floor(n / c);
    T.push({ place: 'ideas', id: 'how-' + n, how: true, text: m.k, full: m.k, x: -181 + Math.cos(FY) * u - Math.sin(FY) * r * 13, z: -4 - Math.sin(FY) * u - Math.cos(FY) * r * 13, y: 1.2 + r * 1.2, h: 3, col: [.86, .95, 1], lamp: .8, d: m.q[0]?.date, raw: { ...m, o: 'how' } });
  });
  return { things: T, arcs };
}
const arcTop = (a, b) => clamp(Math.hypot(a.x - b.x, a.z - b.z) * .13, 1.6, 6.5);

/** 想法從哪裡來最容易做成：直接從每一筆算，不足 4 筆的不比 */
export function originLine(life) {
  const g = {}; for (const i of life.ideas) { const o = (g[i.o] ||= [0, 0]); o[0]++; if (i.b === 'land') o[1]++; }
  const L = Object.entries(g).filter(([, v]) => v[0] >= 4).sort((a, b) => b[1][1] / b[1][0] - a[1][1] / a[1][0]);
  if (L.length < 2 || !L[0][1][1]) return '';
  return `從「${life.src[L[0][0]]}」來的最容易做成：${L[0][1][0]} 個做成 ${L[0][1][1]} 個`;
}

/** 篩選下這一樣要不要出現字（0～1）；連著目前選的那一件的一定出現 */
export function mindShows(t, w) {
  if (t.place === 'heart') {
    const rise = w.heart.rise; if (t.rise) return t.on ? 1 : 0;
    if (rise.active) return t.mind === 'ins' && !t.shown && (w.hot === t || w.match?.has(t.key)) ? 1 : 0;
    const f = w.mindFilter || 'all', near = w.sel?.mind ? w.heart.near(w.sel) : null;
    if (near) return near.has(t) ? 1 : 0;
    if (w.hot === t) return 1;
    if (f === 'loose') return t.loose ? 1 : 0;
    if (f === 'bridge' || f === 'pull') return t.mind === f ? 1 : 0;
    return t.mind === 'face' || t.mind === 'rule' ? 1 : 0;
  }
  const bs = w.board ? boardShows(t, w) : null; if (bs !== null) return bs;
  const f = w.ideaFilter || 'all';
  if (w.hot === t) return 1;
  if (w.sel && w.sel.place === 'ideas') return w.sel === t || w.threads?.nearIdea(w.sel).has(t) ? 1 : 0;
  if (t.how) return f === 'how' ? 1 : 0;
  if (t.maybe) return f === 'maybe' ? 1 : f === 'every' && t.lead ? 1 : 0;
  if (t.back) return f === 'back' || f === 'every' ? 1 : 0;
  if (t.sign) return f === 'every' || f === 'back' ? 1 : 0;
  if (f === 'back') return w.threads?.inBack.has(t) ? 1 : 0;
  return f === 'every' ? 1 : 0;
}

/** 光線：一條一個 instance，寬度用畫面像素算 */
export class Threads {
  constructor(gl, heart, ideas, riverPoint) {
    this.gl = gl; this.heart = heart; this.ideas = ideas; this.riverPoint = riverPoint; this.k = 0; this.n = 0; this.cap = 0;
    this.inBack = new Set(); for (const a of ideas?.arcs || []) if (a.kind === 'back') { this.inBack.add(a.a); this.inBack.add(a.b); }
    this._near = new Map();
    const sh = (k, src) => { const o = gl.createShader(k); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const p = this.p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec4 a_a; layout(location=1) in vec4 a_b; layout(location=2) in vec4 a_c; // a.w＝寬(px)、b.w＝虛線
      uniform mat4 u_VP; uniform vec2 u_res; out vec4 v_c; out float v_y, v_u, v_dash;
      void main(){
        vec4 A = u_VP * vec4(a_a.xyz, 1.), B = u_VP * vec4(a_b.xyz, 1.); const float N = .6;
        if (A.w < N && B.w < N) { gl_Position = vec4(2., 2., 2., 1.); return; }
        if (A.w < N) A = mix(A, B, (N - A.w) / (B.w - A.w)); else if (B.w < N) B = mix(B, A, (N - B.w) / (A.w - B.w));
        float u = float(gl_VertexID >> 1), s = float(gl_VertexID & 1) * 2. - 1.;
        vec2 d = (B.xy / B.w - A.xy / A.w) * u_res; float l = max(length(d), .001); d /= l;
        vec4 P = mix(A, B, u); P.xy += vec2(-d.y, d.x) * s * (a_a.w * .5 + 1.) / u_res * 2. * P.w;
        gl_Position = P; v_c = a_c; v_y = s * (a_a.w * .5 + 1.); v_u = u * l * .5; v_dash = a_b.w; }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in vec4 v_c; in float v_y, v_u, v_dash; uniform float u_t; uniform vec4 u_rect; out vec4 o; // u_rect＝說明文字那一塊，線在底下淡掉
      void main(){ float a = v_c.a * exp(-v_y * v_y * .9); vec2 q = max(u_rect.xy - gl_FragCoord.xy, gl_FragCoord.xy - u_rect.zw); a *= mix(.06, 1., smoothstep(0., 40., length(max(q, 0.)))); if (v_dash > .5) a *= smoothstep(.35, .55, abs(fract(v_u / 15. - u_t * .25) - .5) * 2.); o = vec4(v_c.rgb * a, a * .35); }`));
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const L = {}; this.u = (n) => (L[n] ??= gl.getUniformLocation(p, n));
    this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    [0, 1, 2].forEach((i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(i, 1); }); gl.bindVertexArray(null);
  }
  /** 跟這顆星直接相連的 */
  near(t) {
    let S = this._near.get(t); if (S) return S;
    S = new Set([t]); for (const l of this.heart?.links || []) { if (l.a === t) S.add(l.b); if (l.b === t) S.add(l.a); }
    this._near.set(t, S); return S;
  }
  nearIdea(t) {
    let S = this._near.get(t); if (S) return S;
    S = new Set([t]); for (const a of this.ideas?.arcs || []) { if (a.a === t) S.add(a.b); if (a.b === t) S.add(a.a); if (a.id && a.id === t.id) { S.add(a.a); S.add(a.b); } }
    this._near.set(t, S); return S;
  }
  draw(s, t, w) {
    const V = [], seg = (a, b, c, al, wd = 1.4, dash = 0) => { if (al > .008) V.push(a[0], a[1], a[2], wd * (s.dpr || 1), b[0], b[1], b[2], dash, c[0], c[1], c[2], al); }, P = (q) => [q.x, q.y - 1.6, q.z];
    const step = s.reducedMotion ? 1 : .08; this.k += ((w.place === 'heart' ? 1 : 0) - this.k) * step;
    if (this.heart && (w.place === 'heart' || w.place === 'days' || this.k > .02)) {
      const sel = w.sel?.mind ? w.sel : null, hot = w.hot?.mind ? w.hot : null, f = w.mindFilter || 'all', base = .22 + this.k * .78;
      if (this.heart.rise.active) { if (w.place === 'heart') this.heart.rise.draw(seg, w, this.k); } else for (const l of this.heart.links) {
        const on = sel ? l.a === sel || l.b === sel : hot && (l.a === hot || l.b === hot), pair = l.kind === 'bridge' || l.kind === 'pull';
        let a = on ? .85 : sel ? .05 : l.kind === 'face' ? .30 : l.kind === 'ev' ? .15 : 0;
        if (pair && !on) a = f === l.kind && !sel ? .5 : 0; else if (!pair && !on && f !== 'faces' && f !== 'all') a *= .35;
        seg(P(l.a), P(l.b), l.col, a * base, on ? 2 : 1.3, l.kind === 'pull' ? 1 : 0);
      }
      // 這顆星是哪一天升上來的
      if (sel?.mind === 'ins' && !this.heart.rise.active) { const q = this.riverPoint(sel.d); if (q) { const A = P(sel), B = [q[0], .1, q[1]]; for (let i = 0; i < 24; i++) { const g = (u) => A.map((v, c) => v + (B[c] - v) * u), u = i / 24; seg(g(u), g((i + 1) / 24), [1, .80, .50], (.12 + .5 * u) * base, 1.8); } } }
    }
    if (this.ideas && w.place === 'ideas') {
      if (w.board) drawBoard(w.board, seg, w, t, s.reducedMotion);
      const f = w.ideaFilter || 'all', sel = w.board?.open.has(w.sel) ? null : w.sel?.place === 'ideas' ? w.sel : null;
      if (!w.board?.open.has(w.sel)) for (const a of this.ideas.arcs) {
        const on = sel ? sel === a.a || sel === a.b || (a.id && sel.id === a.id) : (w.hot && (w.hot === a.a || w.hot === a.b || (a.id && w.hot.id === a.id)));
        const al = on ? .8 : sel ? .05 : a.kind === 'back' ? (f === 'back' ? .7 : f === 'every' ? .34 : 0) : 0; if (al <= .008) continue;
        const N = 22; let q = null; for (let i = 0; i <= N; i++) { const u = i / N, r = [a.a.x + (a.b.x - a.a.x) * u, .2 + a.h * 4 * u * (1 - u), a.a.z + (a.b.z - a.a.z) * u]; if (q) seg(q, r, a.kind === 'back' ? GOLD : CYAN, al * (.45 + .55 * u), on ? 2.2 : 1.6); q = r; }
      }
      if (!w.board?.open.has(w.sel)) for (const m of this.ideas.things) if (m.maybe && !m.raw.accepted) { // 還沒點亮：水面上一圈光
        const on = sel === m || w.hot === m, al = on ? .95 : sel ? .10 : f === 'maybe' ? .62 : f === 'every' ? .40 : 0, R = .78 + (s.reducedMotion ? 0 : Math.sin(t * .9 + m.x) * .05);
        let q = null; for (let i = 0; i <= 18; i++) { const g = i / 18 * 6.2832, r = [m.x + Math.cos(g) * R, .07, m.z + Math.sin(g) * R]; if (q) seg(q, r, [.72, .80, 1], al, on ? 2.2 : 1.5); q = r; }
        if (m.raw.again) { q = null; for (let i = 0; i <= 18; i++) { const g = i / 18 * 6.2832, r = [m.x + Math.cos(g) * R * 1.55, .07, m.z + Math.sin(g) * R * 1.55]; if (q) seg(q, r, GOLD, al * .6, 1.3); q = r; } }
      }
    }
    this.flush(s, t, V);
  }
  /** 把一批線段一次畫完；東西與地方（wake.js）也用同一支筆 */
  flush(s, t, V) {
    const n = V.length / 12; if (!n) return; const gl = this.gl;
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    if (V.length > this.cap) { this.cap = Math.ceil(V.length * 1.4); this.data = new Float32Array(this.cap); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW); }
    this.data.set(V); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, V.length);
    gl.useProgram(this.p); gl.uniformMatrix4fv(this.u('u_VP'), false, s.VP); gl.uniform2f(this.u('u_res'), s.canvas.width, s.canvas.height); gl.uniform1f(this.u('u_t'), s.reducedMotion ? 0 : t);
    const R = s.scrimRect, z = s.dpr || 1; if (R) gl.uniform4f(this.u('u_rect'), R.left * z, s.canvas.height - R.bottom * z, R.right * z, s.canvas.height - R.top * z); else gl.uniform4f(this.u('u_rect'), -9e3, -9e3, -8e3, -8e3);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  /** 星光 */
  lights(pts, t, s, w) {
    if (!this.heart) return; const still = s.reducedMotion, here = w.place === 'heart', sel = w.sel?.mind ? this.near(w.sel) : null, f = w.mindFilter || 'all';
    const rise = this.heart.rise; if (rise.active) return rise.lights(pts, t, s, w);
    for (const q of this.heart.things) {
      if (!q.mag) continue;
      const tw = still ? 1 : .84 + .16 * Math.sin(t * (.7 + q.mag) + q.x), m = (w.match && !w.match.has(q.key) ? .25 : 1) * (sel && !sel.has(q) ? .22 : 1) * (here && !sel && f === 'loose' && !q.loose ? .3 : 1);
      const big = q.mind === 'rule', c = q.mind === 'face' ? GOLD : q.col, up = (q.hw || 0) + (w.sel === q ? 1 : 0), a = (big ? .95 : q.mind === 'face' ? 0 : q.fresh ? .80 : .55) * (here ? 1 : .5) * m;
      if (a > .01) pts.push(q.x, q.y - 1.6, q.z, ((big ? 210 + q.mag * 90 : q.fresh ? 105 : 78) + up * 80) * tw, c[0], c[1], c[2], Math.min(1, a + up * .3));
    }
  }
  dispose() { this.gl.deleteBuffer(this.buf); this.gl.deleteVertexArray(this.vao); this.gl.deleteProgram(this.p); }
}
