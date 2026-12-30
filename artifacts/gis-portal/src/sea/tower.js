// 燈塔：這片海怎麼運作的，全在這裡。塔身是知識怎麼一層層往上變成光；水面是一天的班表；浮標是各種資料多久沒送到；
// 水尺是機器、燈油是付費服務、外海的蚵棚是程式倉庫。全都好的時候，它就只是一座亮著的燈塔。
import { Threads } from './mind.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), G = Math.PI / 180, md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
const GOLD = [1, .84, .56], WARM = [1, .74, .42], PALE = [.62, .74, .88], WHITE = [1, .96, .90], EMBER = [1, .46, .30], CYAN = [.58, .86, .98];
const O = [62, 432], YAW = -14, Y = YAW * G, F = [-Math.sin(Y), -Math.cos(Y)], R = [Math.cos(Y), -Math.sin(Y)];
const at = (u, v) => [O[0] + R[0] * u + F[0] * v, O[1] + R[1] * u + F[1] * v], FLOOR = 2.45, BASE = 2.0, radius = (y) => 2.55 - y * .078, DIAL = 11.5, RACK = [-46, 30];
export const TOWER_TABS = [['all', '燈塔'], ['flow', '知識怎麼流'], ['feeds', '送來的資料'], ['jobs', '班表'], ['box', '機器'], ['oil', '燈油'], ['repos', '倉庫'], ['log', '航海日誌'], ['ver', '版本歷程'], ['talk', '跟 HERMES 說']];
export const TOWER_FLOW = new Set(['log', 'ver', 'talk']);
const hm = (t) => { const [h, m] = t.split(':'); return +h + m / 60; };
/** 鐘面：0 點離你最近（夜裡的班最多），順時針走一圈 */
const dial = (h, r = DIAL) => { const a = h / 24 * Math.PI * 2 + Math.PI; return at(Math.sin(a) * r, Math.cos(a) * r); };
const bad = (x) => x.level === 'warn' || x.level === 'crit' || x.ok === false;
/** 剛到＝10，剛好該來了＝17，晚越多越遠 */
const far = (k) => 10 + Math.min(20, 7 * Math.log2(1 + k));
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
export const agoText = (m) => (m < 60 ? `${Math.round(m)} 分鐘前` : m < 2880 ? `${Math.round(m / 60)} 小時前` : `${Math.round(m / 1440)} 天前`);

/** 有上限的寫剩幾成，沒有的寫它自己的說法 */
export const oilText = (o) => `${o.t}　${o.v === null ? o.word : `剩 ${Math.round(o.v)}%`}`;

export function buildTowerThings(D, tall) {
  if (!D) return null; const T = [], add = (o) => { const t = { place: 'tower', z: 0, y: .3, h: .9, lamp: 0, col: WHITE, raw: {}, ...o }; T.push(t); return t; }, put = (u, v, o) => { const [x, z] = at(u, v); return add({ x, z, ...o }); };
  const M = { things: T, D, tall, self: put(0, 0, { id: 'self', tw: 'self', text: '', full: '燈塔', y: 18 }) };
  // 塔身：一層一種工作，一扇窗一個環節
  M.nodes = []; D.bands.forEach((b, i) => {
    const y = BASE + FLOOR * (i + .5), L = D.nodes.filter((n) => n.band === i);
    put(-radius(y) - (tall ? 1.7 : 3.6), -3.4, { id: 'band-' + i, tw: 'band', sign: true, text: b, y: y - .45, h: tall ? .8 : .95, col: i === 4 ? GOLD : PALE });
    L.forEach((n, j) => { const a = (L.length < 2 ? 0 : -58 + 116 * j / (L.length - 1)) * G, r = radius(y) + .08; const [ax, az] = at(Math.sin(a) * r, -Math.cos(a) * r), t = put(Math.sin(a) * r * 1.12, -r - .7, { ax, az, ay: y - .3 + (j % 2) * .55, id: n.id, tw: 'node', text: n.t, full: n.t, y: y - .3 + (j % 2) * .55, h: .56, raw: n, col: bad(n) ? EMBER : WHITE }); M.nodes.push(t); });
  });
  M.by = new Map(M.nodes.map((t) => [t.raw.id, t]));
  // 班表：一圈是一天
  for (const h of [0, 6, 12, 18]) { const [x, z] = dial(h, DIAL + 1.5); add({ id: 'h' + h, tw: 'hour', sign: true, text: `${h} 點`, x, z, y: .05, h: .9, col: PALE }); }
  M.jobs = D.jobs.flatMap((j) => j.at.map((h, k) => ({ j, h, k }))).sort((a, b) => hm(a.h) - hm(b.h)).map(({ j, h, k }, i) => { const [x, z] = dial(hm(h), DIAL + (i % 2) * 2.6); return add({ id: k ? `${j.id}-${k}` : j.id, tw: 'job', text: `${h}　${cut(j.t, 9)}`, full: j.t, x, z, y: .15, h: .85, raw: { ...j, h }, col: bad(j) ? EMBER : WHITE }); });
  // 浮標：剛送到的貼著塔，越久沒來漂得越遠
  const pages = [...new Set(D.feeds.map((f) => f.page))]; M.feeds = []; pages.forEach((p, i) => {
    const a = (28 + i * (120 / Math.max(1, pages.length - 1))) * G, L = D.feeds.filter((f) => f.page === p).sort((x, y) => x.age / x.every - y.age / y.every); let last = 0;
    L.forEach((f, j) => { const r = far(f.age / f.every), b = a + (j - (L.length - 1) / 2) * 9 * G; last = Math.max(last, r); M.feeds.push(put(Math.sin(b) * r, Math.cos(b) * r, { id: 'f-' + f.id, tw: 'feed', text: f.t, full: f.t, y: .9, h: .85, raw: f, col: bad(f) ? EMBER : WHITE })); });
    put(Math.sin(a) * (last + 3.4), Math.cos(a) * (last + 3.4), { id: 'page-' + i, tw: 'page', sign: true, text: p, y: .1, h: 1.0, col: PALE });
  });
  // 水尺與停在碼頭的船
  M.gauges = D.gauges.map((g, i) => put(-12.2 - i * 3.9, -5.2, { id: 'g-' + g.id, tw: 'gauge', text: `${g.t}　${Math.round(g.v)}%`, full: g.t, y: 5.3, h: .8, raw: g, col: g.v > 85 ? EMBER : WHITE }));
  M.boats = D.boxes.map((b, i) => put(-10.6 - (i % 5) * 2.9 - Math.floor(i / 5) * 1.4, -9.4 - Math.floor(i / 5) * 3.4, { id: 'b-' + b.id, tw: 'boat', text: b.t, full: b.t, y: 1.2, h: .62, raw: b, col: bad(b) ? EMBER : WHITE }));
  // 燈油：一盞一種付費服務，油面多高就剩多少
  const gap = Math.min(3.2, 12.8 / Math.max(1, D.oil.length - 1));   // 總寬固定：多一盞就排密一點，不壓到右邊的說明、手機也不出畫面
  M.oil = D.oil.map((o, i) => put(8.4 + i * gap, -8.6, { id: 'o-' + o.id, tw: 'oil', text: oilText(o), full: o.t, y: 3.5 + (i % (D.oil.length > 5 ? 3 : 2)) * .85, h: .72, raw: o, col: o.v !== null && o.v < 20 ? EMBER : WHITE }));
  // 蚵棚：一座一個倉庫，十二串是最近十二週，越亮那週動得越多
  M.racks = []; let col = 0; D.repos.domains.forEach((d, i) => {
    const L = D.repos.list.filter((r) => r.domain === d.id), w = 2, nc = tall ? 2 : 3, u0 = RACK[0] + (i % nc) * 17 - 6, v0 = RACK[1] + Math.floor(i / nc) * 21; put(u0 + 3.4, v0 - 4.2, { id: 'd-' + d.id, tw: 'domain', sign: true, text: d.t, full: d.t, y: .1, h: 1.35, raw: d, col: GOLD });
    L.forEach((r, j) => M.racks.push(put(u0 + (j % w) * 7.6, v0 + Math.floor(j / w) * 6.2 , { id: 'r-' + r.id, tw: 'repo', text: r.id, full: r.id, y: 2.9, h: .95, raw: r, col: WHITE }))); void col;
  });
  M.rack = new Map(M.racks.map((t) => [t.raw.id, t])); return M;
}
const SHOW = { band: ['all', 'flow'], node: ['flow'], hour: ['jobs'], job: ['jobs'], feed: ['feeds'], page: ['feeds'], gauge: ['box'], boat: ['box'], oil: ['oil'], domain: ['repos'], repo: ['repos'] };
export function towerShows(t, w) { const tab = w.towerTab || 'all'; if (t.tw === 'self') return 0; if (tab === 'all') return t.tw === 'band' ? 1 : bad(t.raw) || w.hot === t ? 1 : 0; return SHOW[t.tw]?.includes(tab) ? 1 : 0; }
export const tabOf = (t) => ({ node: 'flow', job: 'jobs', feed: 'feeds', gauge: 'box', boat: 'box', oil: 'oil', repo: 'repos' }[t.tw] || 'all');
export function towerCamera(tab, wide, t) {
  const C = { all: [wide ? 6 : 0, 0, wide ? 8.6 : 3.2, wide ? 7 : 10, wide ? 47 : 62], flow: [wide ? 4.6 : -.8, 0, wide ? 7.4 : 4.6, 5, wide ? 23.5 : 33], jobs: [wide ? 7.5 : 0, -1, wide ? 0 : -5, wide ? 42 : 48, wide ? 44 : 66], feeds: [wide ? 18 : 12, 2, 0, wide ? 38 : 44, wide ? 50 : 84], box: [wide ? -20 : -17, -7, wide ? 1.8 : -1, 15, wide ? 23 : 44], oil: [wide ? 18 : 14.8, -8, wide ? 1.6 : -1, 12, wide ? 21 : 40], repos: [RACK[0] + (wide ? 25.5 : 7), RACK[1] + (wide ? 13 : 15), 0, wide ? 40 : 48, wide ? 68 : 104] }[tab] || null; if (!C) return null;
  let [u, v, y, pitch, dist] = C; if (t && t.tw !== 'self') { const dx = t.x - O[0], dz = t.z - O[1], tu = dx * R[0] + dz * R[1], tv = dx * F[0] + dz * F[1], k = { repo: .55, feed: .62, job: .7 }[t.tw] || .8; dist *= k; u = tu + (wide ? dist * .20 : 0); v = tv; if (t.tw === 'node') { y = wide ? t.y : t.y - 3; v = 0; } else y = wide ? y * .6 : y - dist * .14; }
  const [x, z] = at(u, v); return { yaw: YAW, pitch, dist, target: [x, y, z] };
}
export const towerFrame = (mobile) => { const [x, z] = at(mobile ? -4 : -7, -60); return { yaw: YAW, at: [x, z] }; };

export class Tower {
  constructor(gl, M, common) { this.gl = gl; this.M = M; this.pen = new Threads(gl, null, null, null); this._mesh(common); }
  _mesh(common) {
    const V = [], I = [], seg = 28, ring = (y0, r0, y1, r1, m, lump = 0) => { const b = V.length / 7, n = Math.hypot(y1 - y0, r0 - r1) || 1, ny = (r0 - r1) / n, nr = (y1 - y0) / n; for (let i = 0; i <= seg; i++) { const a = i / seg * 6.28318, c = Math.cos(a), s = Math.sin(a), j = (y, r) => r * (1 + lump * (Math.sin(a * 3 + y * 2.1) * .5 + Math.sin(a * 7 + y * 5) * .3 + Math.sin(a * 13 - y * 3) * .2)); V.push(c * j(y0, r0), y0, s * j(y0, r0), c * nr, ny, s * nr, m, c * j(y1, r1), y1, s * j(y1, r1), c * nr, ny, s * nr, m); } for (let i = 0; i < seg; i++) I.push(b + i * 2, b + i * 2 + 1, b + i * 2 + 2, b + i * 2 + 2, b + i * 2 + 1, b + i * 2 + 3); };
    for (const [y0, r0, y1, r1] of [[-.8, 7.4, .25, 6.2], [.25, 6.2, .9, 4.9], [.9, 4.9, 1.6, 3.9], [1.6, 3.9, 2.0, 2.9], [2.0, 2.9, 2.15, 0]]) ring(y0, r0, y1, r1, 3, .16);
    for (let i = 0; i < 5; i++) { const y = BASE + FLOOR * i, y1 = y + FLOOR; if (i < 4) ring(y, radius(y - BASE + 0) - .0, y1 - .12, radius(y1 - BASE), 0); ring(y1 - .12, radius(y1 - BASE) + .14, y1, radius(y1 - BASE) + .14, 1); }
    const L = BASE + FLOOR * 4; ring(L - .05, 2.55, L + .12, 2.55, 1); ring(L + .12, 2.55, L + .13, 0, 1); ring(L + .12, 1.25, L + FLOOR - .3, 1.25, 2); ring(L + FLOOR - .3, 1.75, L + FLOOR - .1, 1.75, 1); ring(L + FLOOR - .1, 1.75, L + FLOOR + 1.3, .08, 1); ring(L + FLOOR + 1.3, .08, L + FLOOR + 2.3, .02, 1);
    const gl = this.gl, sh = (k, src) => { const o = gl.createShader(k); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }, p = this.p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec3 a; layout(location=1) in vec3 n; layout(location=2) in float m; uniform mat4 u_VP; uniform vec3 u_o; uniform float u_mir; out vec3 w, N; out float M;
      void main(){ vec3 q = a; N = n; M = m; w = q + u_o; if (u_mir > .5) q.y = -q.y; gl_Position = u_VP * vec4(q + u_o, 1.); }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
      ${common.replace(/^#version.*\n/, '')}
      in vec3 w, N; in float M; uniform vec3 u_cam, u_o; uniform float u_t, u_mir, u_ok; out vec4 o;
      float h1(vec2 p){ return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5); }
      void main(){
        if (u_mir > .5 && w.y < 0.) discard; vec3 V = normalize(u_cam - w), n = normalize(N); float D = length(u_cam - w), ndl = max(dot(n, SUN_DIR), 0.), rim = pow(1. - abs(dot(n, V)), 2.4), y = w.y - u_o.y; vec3 c;
        if (M > 2.5) { float g = h1(floor(w.xz * 3.) + floor(w.y * 5.)); c = mix(vec3(.020, .022, .028), vec3(.060, .055, .052), g) * (.5 + .7 * max(n.y, 0.) + 1.6 * ndl) + vec3(.4, .26, .14) * rim * .10; c = mix(vec3(.010, .020, .030), c, smoothstep(-.05, .45, y)); }
        else if (M > 1.5) { float a = atan(w.z - u_o.z, w.x - u_o.x), b = smoothstep(.06, .10, abs(fract(a * 1.91) - .5)); vec3 k = mix(vec3(1., .42, .22), vec3(1., .80, .46), u_ok); c = k * (1.0 + .7 * b) * (u_ok > .5 ? 1. : .55 + .45 * sin(u_t * 3.)); }
        else if (M > .5) c = vec3(.055, .036, .032) * (.5 + .6 * max(n.y, 0.) + 1.4 * ndl) + vec3(.6, .36, .18) * rim * .30;
        else { float s = h1(vec2(floor(atan(w.z - u_o.z, w.x - u_o.x) * 9.), floor(y * 3.2))); c = vec3(.135, .135, .14) * (.88 + .16 * s) * (.42 + .25 * max(n.y, 0.) + 1.7 * ndl) + vec3(1., .62, .34) * rim * .22; c += vec3(1., .62, .30) * .05 * smoothstep(9., 13., y); }
        float fog = 1. - exp(-D * D * .000016); c = mix(c, hazeCol(-V), clamp(fog, 0., 1.)); c = tonemap(c, gl_FragCoord.xy, u_t); float A = u_mir > .5 ? .34 * exp(-max(w.y, 0.) * .10) : 1.; o = vec4(c * A, A); }`));
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const U = {}; this.u = (k) => (U[k] ??= gl.getUniformLocation(p, k));
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW); [[3, 0], [3, 12], [1, 24]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 28, o); }); this.ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW); this.n = I.length; gl.bindVertexArray(null);
    this.ok = !this.M.things.some((t) => bad(t.raw)); this.now = hm(this.M.D.now);
  }
  /** 平常從遠處也看得到塔與它的光 */
  draw(s, t, w) {
    const gl = this.gl, M = this.M, here = w.place === 'tower', still = s.reducedMotion, dist = Math.hypot(s.eye[0] - O[0], s.eye[2] - O[1]); if (!here && dist > 330) return;
    gl.useProgram(this.p); gl.bindVertexArray(this.vao); gl.uniformMatrix4fv(this.u('u_VP'), false, s.VP); gl.uniform3f(this.u('u_o'), O[0], 0, O[1]); gl.uniform3fv(this.u('u_cam'), s.eye); gl.uniform1f(this.u('u_t'), still ? 0 : t); gl.uniform1f(this.u('u_ok'), this.ok ? 1 : 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.uniform1f(this.u('u_mir'), 1); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.drawElements(gl.TRIANGLES, this.n, gl.UNSIGNED_SHORT, 0); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.uniform1f(this.u('u_mir'), 0); gl.drawElements(gl.TRIANGLES, this.n, gl.UNSIGNED_SHORT, 0); gl.bindVertexArray(null);
    const V = [], px = s.dpr || 1, seg = (a, b, c, al, wd = 1.4, dash = 0) => { if (al > .008) V.push(a[0], a[1], a[2], wd * px, b[0], b[1], b[2], dash, c[0], c[1], c[2], al); }, tab = w.towerTab || 'all', sel = w.sel, on = (q) => sel === q || w.hot === q, dim = w.flow?.on ? .12 : 1, top = [O[0], BASE + FLOOR * 4.45, O[1]];
    // 光束指著現在幾點
    const sway = still ? 0 : Math.sin(t * .35) * .10; for (let i = -7; i <= 7; i++) { const [x, z] = dial(this.now + sway + i * .075, DIAL + 15); seg(top, [x, .1, z], WARM, (.115 - Math.abs(i) * .011) * dim * (here ? 1 : .6), 9); }
    if (here) {
      const k = (T) => (tab === T ? 1 : tab === 'all' ? .5 : .10) * dim; let p = null;
      for (let i = 0; i <= 96; i++) { const [x, z] = dial(i / 4), q = [x, .05, z]; if (p) seg(p, q, PALE, .46 * k('jobs'), 1.3); if (i % 4 === 0) { const [a, b] = dial(i / 4, DIAL + (i % 24 ? .5 : 1)); seg(q, [a, .05, b], PALE, .5 * k('jobs'), 1.3); } p = q; }
      for (const j of M.jobs) seg([j.x, .1, j.z], [j.x, 1.0, j.z], bad(j.raw) ? EMBER : GOLD, (on(j) ? 1 : .6) * k('jobs'), 2);
      // 一環接一環：從最底下的原料，一路往上到燈
      for (const a of M.nodes) for (const id of a.raw.to || []) { const b = M.by.get(id); if (!b) continue; const hot = on(a) || on(b); let l = [a.ax, a.ay + .3, a.az]; const n0 = Math.hypot(a.ax - O[0], a.az - O[1]); for (let i = 1; i <= 12; i++) { const u = i / 12, ox = a.ax + (b.ax - a.ax) * u - O[0], oz = a.az + (b.az - a.az) * u - O[1], r = Math.hypot(ox, oz) || 1, r2 = n0 + .14 + Math.sin(u * Math.PI) * .12, q = [O[0] + ox / r * r2, a.ay + .3 + (b.ay - a.ay) * u, O[1] + oz / r * r2]; seg(l, q, hot ? GOLD : WARM, (hot ? .95 : sel?.tw === 'node' ? .12 : .42) * k('flow'), hot ? 2.6 : 1.6); l = q; } }
      { let l = null; for (let i = 0; i <= 60; i++) { const a = (14 + i * 2.6) * G, [x, z] = at(Math.sin(a) * far(1), Math.cos(a) * far(1)), q = [x, .05, z]; if (l) seg(l, q, PALE, .42 * k('feeds'), 1.3, 1); l = q; } }
      for (const f of M.feeds) { seg([f.x, .05, f.z], [f.x, .75, f.z], bad(f.raw) ? EMBER : WHITE, .8 * k('feeds'), 2.4); if (on(f)) seg([O[0], .1, O[1]], [f.x, .1, f.z], bad(f.raw) ? EMBER : GOLD, .4, 1.4, 1); }
      for (const g of M.gauges) { const x = g.x, z = g.z, H = 5, c = g.raw.v > 85 ? EMBER : g.raw.v > 70 ? GOLD : CYAN; seg([x, 0, z], [x, H, z], PALE, .5 * k('box'), 2); for (let i = 0; i <= 10; i++) { const w2 = i % 5 ? .22 : .42; seg([x - R[0] * w2, i / 10 * H, z - R[1] * w2], [x + R[0] * w2, i / 10 * H, z + R[1] * w2], PALE, .5 * k('box'), 1.2); } seg([x, 0, z], [x, H * g.raw.v / 100, z], c, .95 * k('box'), 7); }
      const J = [M.boats[0], M.boats[Math.min(4, M.boats.length - 1)]]; if (J[0]) { const e = 1.2, a = [J[0].x + R[0] * 3 + F[0] * e, .3, J[0].z + R[1] * 3 + F[1] * e], b = [J[1].x - R[0] * 1.5 + F[0] * e, .3, J[1].z - R[1] * 1.5 + F[1] * e]; seg(a, b, [.8, .62, .44], .7 * k('box'), 5); }
      for (const o of M.oil) { const x = o.x, z = o.z, r = .5, c = o.raw.v !== null && o.raw.v < 20 ? EMBER : WARM, lv = o.raw.v === null ? 1 : o.raw.v / 100; seg([x, 0, z], [x, 1.1, z], PALE, .5 * k('oil'), 2.4); for (const [y, a] of [[1.1, .7], [3.2, .7]]) { let l = null; for (let i = 0; i <= 14; i++) { const g = i / 14 * 6.283, n = [x + Math.cos(g) * r, y, z + Math.sin(g) * r]; if (l) seg(l, n, PALE, a * k('oil'), 1.4); l = n; } } for (const m of [-1, 1]) seg([x + R[0] * r * m, 1.1, z + R[1] * r * m], [x + R[0] * r * m, 3.2, z + R[1] * r * m], PALE, .6 * k('oil'), 1.4); for (let i = -4; i <= 4; i++) seg([x + R[0] * r * i / 4.6, 1.14, z + R[1] * r * i / 4.6], [x + R[0] * r * i / 4.6, 1.14 + 2.02 * lv, z + R[1] * r * i / 4.6], c, .5 * k('oil'), 4); }
      if (tab === 'repos' || tab === 'all') for (const q of M.racks) { // 蚵棚
        const W = 5.4, H = 3.0, P = (u, v, y = .28) => [q.x + R[0] * u + F[0] * v, y, q.z + R[1] * u + F[1] * v], a = k('repos') * (on(q) ? 1.5 : 1), mx = Math.max(4, ...q.raw.weeks); for (const v of [0, H / 2, H]) seg(P(-W / 2, v), P(W / 2, v), [.82, .66, .48], .55 * a, 2);
        for (let i = 0; i < 12; i++) { const u = -W / 2 + W * (i + .5) / 12, n = q.raw.weeks[i] / mx; seg(P(u, -.15), P(u, H + .15), n ? GOLD : [.6, .56, .5], (n ? .30 + n * .7 : .22) * a, n ? 1.6 + n * 2.6 : 1.1); if (n) seg(P(u, H / 2, .2), P(u, H / 2, -.0 - n * .1), GOLD, .5 * a, 2); }
      }
      if (tab === 'repos') for (const [a, b] of M.D.repos.deps) { const A = M.rack.get(a), B = M.rack.get(b); if (!A || !B) continue; const h = on(A) || on(B); let l = [A.x, .3, A.z]; for (let i = 1; i <= 18; i++) { const u = i / 18, q = [A.x + (B.x - A.x) * u, .3 + Math.sin(u * Math.PI) * 2.6, A.z + (B.z - A.z) * u]; seg(l, q, CYAN, h ? .9 : sel?.tw === 'repo' ? .06 : .20, h ? 2.4 : 1.3); l = q; } }
    }
    this.pen.flush(s, t, V); if (here && !w.flow?.on) this._boats(s, t, w, tab);
  }
  _boats(s, t, w, tab) {
    if (!s.vaoShip || !this.M.boats.length) return; const gl = this.gl, B = [], still = s.reducedMotion, k = tab === 'box' || tab === 'all'; this.M.boats.forEach((b, i) => { const sink = bad(b.raw); B.push(b.x, (sink ? -.12 : .03) + (still ? 0 : Math.sin(t * 1.5 + i) * .03), b.z, YAW * -G + 2.9, still ? 0 : Math.sin(t * 1.1 + i) * .04 + (sink ? .35 : 0), 0, 1.15 + (b.hw || 0) * .15, sink ? .1 : 1, 0, k ? b.hw || 0 : -.8); });
    gl.useProgram(s.pShip.p); gl.uniformMatrix4fv(s.pShip.u('u_VP'), false, s.VP); gl.uniform3fv(s.pShip.u('u_cam'), s.eye); gl.uniform1f(s.pShip.u('u_t'), t); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(s.vaoShip); gl.bindBuffer(gl.ARRAY_BUFFER, s.bufShipInst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(B), gl.DYNAMIC_DRAW); gl.drawElementsInstanced(gl.TRIANGLES, s.shipIdxCount, gl.UNSIGNED_SHORT, 0, B.length / 10); gl.bindVertexArray(null);
  }
  lights(pts, t, s, w) {
    const M = this.M, here = w.place === 'tower', still = s.reducedMotion, dist = Math.hypot(s.eye[0] - O[0], s.eye[2] - O[1]); if (!here && dist > 330) return; const tab = w.towerTab || 'all', blink = still ? 1 : .55 + .45 * Math.sin(t * 3.2), dim = w.flow?.on ? .2 : 1, k = (T) => (tab === T ? 1 : tab === 'all' ? .6 : .12) * dim, up = (q) => (q.hw || 0) + (w.sel === q ? 1 : 0);
    const c = this.ok ? [1, .80, .48] : [1, .44, .26], b = this.ok ? 1 : blink, y = BASE + FLOOR * 4.45; pts.push(O[0], y, O[1], 230, c[0], c[1], c[2], .75 * b, O[0], y, O[1], 620, c[0], c[1] * .8, c[2] * .6, .24 * b); if (!here) return;
    const L = (q, y0, z, col, a, x) => { const e = bad(q.raw), m = e ? blink * 1.2 : 1, C = e ? EMBER : col; pts.push(q.x, y0, q.z, z + up(q) * z * .5, C[0], C[1], C[2], Math.min(1, a * m * (e ? Math.max(k(x), .8 * dim) : k(x)))); if (e) pts.push(q.x, y0, q.z, z * 2.6, 1, .36, .18, .4 * blink * dim); };
    for (const q of M.nodes) L({ x: q.ax, z: q.az, raw: q.raw, hw: q.hw }, q.ay + .3, 26, [1, .82, .52], .95, 'flow'); for (const q of M.jobs) L(q, 1.05, 24, q.raw.later ? PALE : [1, .84, .56], q.raw.later ? .5 : .95, 'jobs'); for (const q of M.feeds) L(q, .85, 34, [1, .86, .60], .95, 'feeds'); for (const q of M.oil) L(q, 1.2 + 2 * (q.raw.v === null ? 1 : q.raw.v / 100), 34, [1, .70, .36], .8, 'oil'); for (const q of M.boats) L(q, .7, 18, [1, .8, .5], .8, 'box');
    for (const q of M.racks) { const n = q.raw.weeks[11]; if (n) L(q, .5, 20 + Math.min(20, n * 2), [1, .8, .5], .5, 'repos'); }
    if (!still && (tab === 'flow' || tab === 'all')) for (const a of M.nodes) (a.raw.to || []).forEach((id, j) => { const e = M.by.get(id); if (!e || bad(a.raw)) return; const u = (t * .25 + a.y + j * .37) % 1, ox = a.ax + (e.ax - a.ax) * u - O[0], oz = a.az + (e.az - a.az) * u - O[1], r = Math.hypot(ox, oz) || 1, r2 = 2.9 - (a.y - 2) * .07; pts.push(O[0] + ox / r * r2, a.y + .3 + (e.y - a.y) * u, O[1] + oz / r * r2, 13, 1, .9, .65, .8 * Math.sin(u * Math.PI) * k('flow')); });
  }
  hit(t, w) {
    if (!t.tw || t.sign || t.sx === undefined || w.place !== 'tower') return null; const tab = w.towerTab || 'all', px = t.pxPer; if (tab !== 'all' && tabOf(t) !== tab) return null; if (tab === 'all' && !['node', 'feed', 'job', 'oil', 'gauge', 'boat'].includes(t.tw)) return null;
    const g = { node: [12, 14, 14], job: [12, 1.3 * px, 10], feed: [14, 14, 1.2 * px], gauge: [16, 8, 5.4 * px], oil: [.8 * px, 6, 3.6 * px], boat: [1.1 * px, 1.4 * px, 1.2 * px], repo: [2.8 * px, .9 * px, 3 * px] }[t.tw]; return g ? { left: t.sx - g[0], right: t.sx + g[0], top: t.sy - g[1], bottom: t.sy + g[2] } : null;
  }
  dispose() { const gl = this.gl; this.pen.dispose(); gl.deleteProgram(this.p); gl.deleteVertexArray(this.vao); gl.deleteBuffer(this.vb); gl.deleteBuffer(this.ib); }
}

/** 說明：整座塔一段話，點到哪個就說哪個 */
export function towerSay(D, tab) {
  const wrong = [...D.nodes, ...D.jobs, ...D.feeds, ...D.boxes, ...D.gauges, ...D.oil].filter(bad), r = D.repos.list, hot = [...r].sort((a, b) => sum(b.weeks) - sum(a.weeks))[0], late = D.feeds.filter(bad);
  const none = D.partial ? '正在看各處的狀況…' : '暫時讀不到，等一下再看';
  return { all: D.partial ? none : D.stale && !wrong.length ? D.stale : wrong.length ? `${wrong.length} 處要看一下：${wrong.slice(0, 3).map((x) => x.t).join('、')}` : '全部好好的', flow: '原料從最底下進來，一層一層往上，最後變成塔頂的光', feeds: !D.feeds.length ? none : `${D.feeds.length} 種資料，${late.length ? `${late.length} 種晚到` : '都準時'}・虛線裡面是準時，越久沒來漂得越遠`, jobs: !D.jobs.length ? none : `水面一圈是一天，光束指著現在・${D.jobs.reduce((n, j) => n + j.at.length, 0)} 班${D.steady?.length ? `，另外 ${D.steady.length} 件一直在跑` : ''}`, box: !D.boxes.length && !D.gauges.length ? none : `${D.boxes.some(bad) ? `${D.boxes.filter(bad).length} 艘船有狀況` : `${D.boxes.length} 艘船都在`}・水尺是硬碟、記憶體、處理器用掉多少`, oil: '油面多高，就是還剩多少', repos: `${r.length} 個倉庫・一座棚十二串是最近十二週，越亮那週動得越多${hot && sum(hot.weeks) ? `；最近最忙的是 ${hot.id}` : ''}` }[tab] || '';
}
const sum = (L) => L.reduce((a, b) => a + b, 0);
export function towerNote(t, { esc, D, md: _ }) {
  const r = t.raw, H = [], p = (x) => x && H.push(`<p>${esc(x)}</p>`), cap = (x) => x && H.push(`<div class="tn-cap">${esc(x)}</div>`), fig = (L) => H.push(`<dl class="tn-figs">${L.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>`), links = []; let when = '';
  if (t.tw === 'node') { when = r.level === 'crit' ? '這裡停住了' : bad(r) ? '這裡要看一下' : r.last ? `${r.last}跑過` : D.bands[r.band]; p(r.say); if (bad(r)) p(r.reason); if (r.figs?.length) fig(r.figs); if (r.id === 'pushers' && bad(r)) links.push(['一種一種看 ›', '#sea/tower/~feeds']); if (r.days) H.push(spark(r.days, '近十四天')); for (const n of D.nodes) if (n.to?.includes(r.id)) links.push([`從：${n.t} ›`, n.id]); for (const id of r.to || []) { const n = D.nodes.find((x) => x.id === id); if (n) links.push([`往：${n.t} ›`, id]); } }
  else if (t.tw === 'feed') { when = `${agoText(r.age)}送到・${r.page}`; if (bad(r)) p(r.reason); cap(`大約每 ${r.every < 60 ? `${r.every} 分鐘` : r.every < 2880 ? `${Math.round(r.every / 60)} 小時` : `${Math.round(r.every / 1440)} 天`}來一次`); if (r.items) fig([['這次有', `${r.items} 筆`]]); if (r.to) links.push([`去看 ›`, r.to]); }
  else if (t.tw === 'job') { when = r.last ? `${r.last} 跑過` : '還沒跑過'; if (r.later && /今天沒有/.test(r.say) === false) cap(`今天 ${r.h} 會跑`); if (bad(r)) p(r.reason); p(r.say); if (r.at.length > 1) cap(`一天 ${r.at.length} 次：${r.at.join('、')}`); }
  else if (t.tw === 'gauge') { when = '現在'; fig([['用掉', `${Math.round(r.v)}%`], ...(r.figs || [])]); if (bad(r)) p(r.reason); p(r.say); if (r.series) H.push(spark(r.series, r.span || '近三十天', true)); for (const x of r.parts || []) H.push(`<p><span class="tn-d">${esc(x[1])}</span>${esc(x[0])}</p>`); }
  else if (t.tw === 'boat') { when = r.up || '正常'; if (bad(r)) p(r.reason); p(r.say); }
  else if (t.tw === 'oil') { when = r.v === null ? r.word : `還剩 ${Math.round(r.v)}%`; if (bad(r)) p(r.reason); if (r.figs?.length) fig(r.figs); p(r.say); if (r.series) H.push(spark(r.series, `最近 ${r.series.length} 次`)); if (r.href) links.push(['到它的帳務頁 ↗', null, r.href]); }
  else if (t.tw === 'repo') { const d = D.repos.domains.find((x) => x.id === r.domain); when = `${d?.t || ''}・${r.last ? `${md(r.last)} 動過` : '很久沒動'}`; p(r.why); H.push(spark(r.weeks, `十二週 ${sum(r.weeks)} 次`)); for (const [a, b, l] of D.repos.deps) if (a === r.id || b === r.id) links.push([`${a === r.id ? `${l}給` : `${l}來自`}：${a === r.id ? b : a} ›`, 'r-' + (a === r.id ? b : a)]); if (r.href) links.push(['GitHub ↗', null, r.href]); if (r.site) links.push(['打開網站 ↗', null, r.site]); }
  return { html: `<div class="tn-when">${esc(when)}</div><h2>${esc(t.full)}</h2>${H.join('')}`, links };
}
/** 一小段起伏：沒有軸、沒有框，像水面上的一道波 */
function spark(L, label, line = false) {
  const W = 300, H = 46, mx = Math.max(1, ...L), mn = line ? Math.min(...L) * .96 : 0, x = (i) => (i + .5) / L.length * W, y = (v) => H - 5 - (v - mn) / (mx - mn || 1) * (H - 12);
  return `<svg class="tn-spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${label}">${line ? `<path d="M${L.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L')}" fill="none" stroke="#ffd78f" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` : L.map((v, i) => `<line x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${H - 4}" y2="${Math.min(H - 6, y(v)).toFixed(1)}" stroke="${v ? '#ffd78f' : '#6d7787'}" stroke-width="5" stroke-linecap="round" opacity="${v ? (.45 + .55 * v / mx).toFixed(2) : .4}"/>`).join('')}</svg><div class="tn-cap">${label}</div>`;
}
