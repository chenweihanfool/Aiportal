// 六維：日蝕下方的六道山稜。整體高低＝現在的分數水準，稜線起伏＝這 90 天每天的分數，最右端是今天。
import { hashStr } from './chart.js';
const F = [0.5263, -0.8503], A = [0.8503, 0.5263], LEN = 46, NU = 240, NV = 44, HALF = 17;
const fr = (x) => x - Math.floor(x), h2 = (x, y) => fr(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
const n2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, f = u * u * (3 - 2 * u), g = v * v * (3 - 2 * v); return (h2(i, j) * (1 - f) + h2(i + 1, j) * f) * (1 - g) + (h2(i, j + 1) * (1 - f) + h2(i + 1, j + 1) * f) * g; };
const crag = (x, y) => { let s = 0, a = .56, f = 1; for (let k = 0; k < 4; k++) { const r = 1 - Math.abs(2 * n2(x * f + k * 7.3, y * f + k * 3.1) - 1); s += a * r * r; a *= .48; f *= 2.02; } return s; };

export const DIMS_C = [117.6, -162.6];
export function ridgeHeightAt(r, u, v) {
  const s = Math.abs(v), x = u * LEN, w = r.seed * 90;
  const H = r.body(u), top = r.height(u), wide = .62 + n2(x * .16 + w, v > 0 ? 3 : 9) * .55, q = Math.min(1.25, s / wide);
  const spur = crag(x * .30 + v * 1.4 + w, w * .3 + s * 1.1) - .42, rough = crag(x * .7 + w, v * 3.1 - w) - .42;
  const slope = Math.pow(Math.max(0, 1 - q), 1.55), k0 = Math.exp(-s * s * 260);
  return H * slope * (1 - k0) + top * k0 + (spur * 2.3 + rough * .8) * Math.min(1, s * 7) * Math.min(1, H * .16) * (1 - q * .6) - Math.max(0, q - .8) * 3.2 - .12;
}
export function placeRidges(dims, narrow) {
  return dims.map((d, k) => {
    const a = narrow ? (k % 2 ? 24 : -24) : (k - 2.5) * 45, b = narrow ? Math.floor(k / 2) * 92 - 70 : -((k - 2.5) ** 2) * 2.2;
    const known = d.series.filter((s) => s[1] !== null).map((s) => s[1]), lo = Math.min(...known), hi = Math.max(...known);
    const c = [DIMS_C[0] + A[0] * a + F[0] * b, DIMS_C[1] + A[1] * a + F[1] * b], n = d.series.length;
    let last = known[0] ?? 0; const filled = d.series.map((s) => (s[1] === null ? last : (last = s[1])));
    const val = (u) => { const q = Math.max(0, Math.min(n - 1.001, u * (n - 1))), i = Math.floor(q), t = q - i; return filled[i] * (1 - t) + filled[Math.min(n - 1, i + 1)] * t; };
    // 山體跟著前後五天的平均走，山才會是山；每天的起伏只刻在稜線上
    const soft = (u) => { let q = 0, w = 0; for (let i = -6; i <= 6; i++) { const g = Math.exp(-i * i / 14); q += val(Math.max(0, Math.min(1, u + i / (n - 1)))) * g; w += g; } return q / w; };
    const ends = (u) => { const t = Math.max(0, Math.min(1, u / .22, (1 - u) / .15)); return t * t * (3 - 2 * t); };
    const up = (v) => 1.2 + v * .055 + (v - lo) / Math.max(6, hi - lo) * 6.2;
    const body = (u) => up(soft(u)) * ends(u), height = (u) => up(soft(u) * .62 + val(u) * .38) * ends(u);
    return { d, c, seed: hashStr(d.id), lo, hi, height, body, n, at: (u) => [c[0] + A[0] * (u - .5) * LEN, height(u), c[1] + A[1] * (u - .5) * LEN] };
  });
}

export class Ridges {
  constructor(gl, common, list) {
    this.gl = gl; this.list = list;
    const sh = (k, src) => { const o = gl.createShader(k); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec3 a_p; layout(location=1) in vec3 a_n; layout(location=2) in vec4 a_c;
      uniform mat4 u_VP; out vec3 w, n; out vec4 c;
      void main(){ w = a_p; n = a_n; c = a_c; gl_Position = u_VP * vec4(a_p, 1.); }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, common + `
      in vec3 w, n; in vec4 c; uniform vec3 u_cam; uniform float u_t; uniform float u_hot[6]; out vec4 o;
      void main(){
        int k = int(c.w); float crest = fract(c.w) * 2.; float hot = u_hot[k];
        vec3 N = normalize(n), V = normalize(u_cam - w); float D = length(u_cam - w);
        float sun = max(dot(N, SUN_DIR), 0.), side = max(dot(N, normalize(vec3(-.5, .55, .67))), 0.);
        vec3 rock = mix(vec3(.030, .027, .030), vec3(.085, .060, .045), smoothstep(.2, .9, N.y));
        vec3 col = rock * .42 * (.25 + side * .75) + vec3(1., .52, .22) * sun * .16;
        // 迎著日蝕的邊緣亮起來
        col += vec3(1., .55, .24) * pow(1. - max(dot(N, V), 0.), 3.) * .10;
        // 稜線：這個面向自己的顏色
        col += c.rgb * (pow(crest, 70.) * (.60 + hot * .9) + pow(crest, 9.) * (.020 + hot * .06));
        col *= mix(.45, 1., smoothstep(0., 1.6, w.y));
        float fog = 1. - exp(-D * D * .0000045);
        col = mix(col, hazeCol(-V), fog);
        o = vec4(tonemap(col, gl_FragCoord.xy, u_t), 1.);
      }`));
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.p = p; const L = {}; this.u = (n) => (L[n] ??= gl.getUniformLocation(p, n));
    const vs = [], ix = [];
    list.forEach((r, k) => {
      const base = vs.length / 10, rgb = [1, 3, 5].map((i) => (parseInt(r.d.color.slice(i, i + 2), 16) / 255) ** 2.2), w = r.seed * 90;
      const y = (u, v) => { // v：-1..1 橫斷面，稜線在 0
        const s = Math.abs(v), x = u * LEN, H = r.body(u), top = r.height(u), wide = .62 + n2(x * .16 + w, v > 0 ? 3 : 9) * .55, q = Math.min(1.25, s / wide);
        // 支稜與谷：沿著山坡往下走的褶皺，越靠稜線越收
        const spur = crag(x * .30 + v * 1.4 + w, w * .3 + s * 1.1) - .42, rough = crag(x * .7 + w, v * 3.1 - w) - .42;
        const slope = Math.pow(Math.max(0, 1 - q), 1.55), k0 = Math.exp(-s * s * 260);
        return H * slope * (1 - k0) + top * k0 + (spur * 2.3 + rough * .8) * Math.min(1, s * 7) * Math.min(1, H * .16) * (1 - q * .6) - Math.max(0, q - .8) * 3.2 - .12 - (r.sink ? r.sink(u, v) : 0); };
      for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) {
        const u = i / NU, t = j / NV * 2 - 1, v = Math.sign(t) * Math.pow(Math.abs(t), 1.9), e = .006;
        const px = r.c[0] + A[0] * (u - .5) * LEN + F[0] * v * HALF, pz = r.c[1] + A[1] * (u - .5) * LEN + F[1] * v * HALF, h = y(u, v);
        const du = (y(Math.min(1, u + e), v) - y(Math.max(0, u - e), v)) / (2 * e * LEN), dv = (y(u, Math.min(1, v + .03)) - y(u, Math.max(-1, v - .03))) / (.06 * HALF);
        const nx = -(A[0] * du + F[0] * dv), nz = -(A[1] * du + F[1] * dv), l = Math.hypot(nx, 1, nz);
        vs.push(px, h, pz, nx / l, 1 / l, nz / l, ...rgb, k + Math.max(0, 1 - Math.abs(v)) * .499);
        if (i < NU && j < NV) { const q = base + i * (NV + 1) + j; ix.push(q, q + 1, q + NV + 1, q + 1, q + NV + 2, q + NV + 1); }
      }
    });
    this.n = ix.length; this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vs), gl.STATIC_DRAW);
    [[3, 0], [3, 12], [4, 24]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, o); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix), gl.STATIC_DRAW); gl.bindVertexArray(null);
  }
  draw(s, t, hot) {
    const gl = this.gl; gl.useProgram(this.p); gl.uniformMatrix4fv(this.u('u_VP'), false, s.VP); gl.uniform3fv(this.u('u_cam'), s.eye); gl.uniform1f(this.u('u_t'), t);
    gl.uniform1fv(this.u('u_hot'), hot); gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.n, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
  }
}
