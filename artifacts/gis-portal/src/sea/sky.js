// 天上與水下：星座連線、候鳥、暗礁。
const G = Math.PI / 180;
export const EYE = [-34, 9, 84]; // 抬頭看星的位置
/** 方位（0＝北、往西為正）與仰角 → 單位方向 */
export const dirOf = (yaw, el) => [-Math.sin(yaw * G) * Math.cos(el * G), Math.sin(el * G), -Math.cos(yaw * G) * Math.cos(el * G)];
export const STAR_YAW = 82, STAR_EL = 23;
/** 把眼睛放在 eye、看向 yaw/el 的鏡頭 */
export const lookCam = (eye, yaw, el, dist = 200) => { const d = dirOf(yaw, el); return { yaw, pitch: -el, dist, target: [eye[0] + d[0] * dist, eye[1] + d[1] * dist, eye[2] + d[2] * dist] }; };

const mk = (gl, vs, fs) => {
  const sh = (k, src) => { const o = gl.createShader(k); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const L = {}; return { p, u: (n) => (L[n] ??= gl.getUniformLocation(p, n)) };
};
const vao = (gl, data, sizes) => { // 交錯的靜態頂點
  const v = gl.createVertexArray(), st = sizes.reduce((a, b) => a + b, 0) * 4; gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  let o = 0; sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, st, o); o += n * 4; }); gl.bindVertexArray(null); return v;
};

export class SkyLife {
  constructor(gl, common, things) {
    this.gl = gl; this.k = 0;
    // 星座：同一群做法依亮度往外連，不交叉成一團
    const by = {}; for (const t of things) if (t.star) (by[t.raw.h] ||= []).push(t);
    const ln = [];
    for (const g of Object.values(by)) {
      const inn = [g[0]], rest = g.slice(1);
      while (rest.length) { let bi = 0, bj = 0, bd = 1e9; inn.forEach((a, i) => rest.forEach((b, j) => { const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); if (d < bd) { bd = d; bi = i; bj = j; } })); const a = inn[bi], b = rest.splice(bj, 1)[0]; ln.push(a.x, a.y, a.z, b.x, b.y, b.z); inn.push(b); }
    }
    this.ln = ln.length / 3; this.vL = vao(gl, ln, [3]);
    this.pL = mk(gl, `#version 300 es
      layout(location=0) in vec3 a; uniform mat4 u_VP; void main(){ gl_Position = u_VP * vec4(a, 1.); }`, `#version 300 es
      precision highp float; uniform float u_a; out vec4 o; void main(){ o = vec4(vec3(.55, .72, .95) * u_a, u_a); }`);
    // 候鳥：身體一片、翅膀各兩節（x 往兩側、z 往前）
    const wing = (m) => [[0, .10], [0, -.16], [m * .55, .06], [m * .55, .06], [0, -.16], [m * .55, -.12], [m * .55, .06], [m * .55, -.12], [m * 1.15, -.20]];
    this.bird = new Float32Array([...wing(1), ...wing(-1), [0, .42], [.05, 0], [-.05, 0], [.05, 0], [0, -.40], [-.05, 0]].flat()); this.bn = this.bird.length / 2;
    this.birds = things.filter((t) => t.bird); const V = [];
    this.birds.forEach((t, k) => { for (let j = 0; j < 5; j++) { const row = Math.ceil(j / 2), m = j % 2 ? 1 : -1; for (let i = 0; i < this.bn; i++) V.push(this.bird[i * 2], this.bird[i * 2 + 1], m * row * 1.5, -row * 1.15 + (j === 3 ? .2 : 0), k, j * 1.7 + k * 2.1); } });
    this.vn = V.length / 6; this.vB = vao(gl, V, [2, 2, 2]);
    this.pB = mk(gl, `#version 300 es
      layout(location=0) in vec2 a; layout(location=1) in vec2 a_o; layout(location=2) in vec2 a_k;
      uniform mat4 u_VP; uniform vec4 u_at[8]; uniform float u_t; out float v_w, v_h;
      void main(){
        vec4 g = u_at[int(a_k.x)]; float f = sin(u_t * 5.2 + a_k.y), gl2 = smoothstep(-.2, .5, sin(u_t * .5 + a_k.y * .6));
        float r = abs(a.x), y = (r * .30 + max(r - .5, 0.) * .5 * f) * f * gl2 + r * .10;
        vec2 l = vec2(a.x, a.y) + a_o; // 朝右前方飛
        vec3 F = normalize(vec3(.80, 0., -.60)), R = vec3(-F.z, 0., F.x);
        vec3 w = g.xyz + (R * l.x + F * l.y + vec3(0., y + a_o.y * .06 + sin(u_t * .8 + a_k.y) * .10, 0.)) * g.w;
        v_w = r; v_h = y; gl_Position = u_VP * vec4(w, 1.); }`, `#version 300 es
      precision highp float; in float v_w, v_h; uniform float u_hot[8]; out vec4 o;
      void main(){ vec3 c = mix(vec3(.80, .74, .66), vec3(.98, .86, .68), clamp(v_h * 2. + .3, 0., 1.)) * mix(1., .55, smoothstep(.5, 1.1, v_w)); o = vec4(c, 1.); }`);
    // 暗礁：貼在水面的一片淺水，底下看得到礁石，邊上有碎浪
    this.reefs = things.filter((t) => t.reef); const Q = [];
    this.reefs.forEach((t, k) => { for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]]) Q.push(t.x + a * t.rad, .035, t.z + b * t.rad, a, b, t.seed, k); });
    this.rn = Q.length / 7; this.vR = vao(gl, Q, [3, 2, 2]);
    this.pR = mk(gl, `#version 300 es
      layout(location=0) in vec3 a; layout(location=1) in vec2 a_q; layout(location=2) in vec2 a_s; uniform mat4 u_VP; out vec2 q; out vec3 w; flat out vec2 s;
      void main(){ q = a_q; s = a_s; w = a; gl_Position = u_VP * vec4(a, 1.); }`, common + `
      in vec2 q; in vec3 w; flat in vec2 s; uniform float u_t, u_hot; uniform vec3 u_cam; out vec4 o;
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hs(i), hs(i + vec2(1, 0)), f.x), mix(hs(i + vec2(0, 1)), hs(i + 1.), f.x), f.y); }
      void main(){
        vec2 p = q * 2.6 + s.x * 40.; float r = length(q) + (n(p) - .5) * .55; if (r > 1.) discard;
        vec2 sway = vec2(sin(w.z * 3. + u_t * 1.1), cos(w.x * 3. - u_t * .9)) * .06;
        float rk = n(p * 2.2 + sway) * .6 + n(p * 5. + sway) * .4, sh = smoothstep(1., .25, r);
        vec3 water = mix(vec3(.006, .022, .036), vec3(.010, .050, .056), sh), rock = mix(vec3(.010, .010, .010), vec3(.050, .034, .025), rk);
        vec3 col = mix(water, rock, smoothstep(.50, .66, rk) * sh * .9);
        // 浪頭撞上礁石碎開
        float ring = abs(r - .62 - .05 * sin(u_t * .9 + s.x * 20.)), foam = smoothstep(.09, .0, ring) * smoothstep(.45, .8, n(p * 4. + vec2(u_t * .25, -u_t * .2)));
        col += vec3(.75, .82, .85) * foam * .20 + vec3(.9, .42, .25) * (s.y == u_hot ? .035 * sh : 0.);
        float D = length(u_cam - w), a = smoothstep(1., .45, r) * .86 * exp(-D * D * .00006);
        o = vec4(tonemap(col, gl_FragCoord.xy, u_t) * a, a); }`);
  }
  under(s, t, hot) { // 海面之後、島之前後都行：貼水面、不寫深度
    if (!this.rn) return; const gl = this.gl;
    gl.useProgram(this.pR.p); gl.uniformMatrix4fv(this.pR.u('u_VP'), false, s.VP); gl.uniform3fv(this.pR.u('u_cam'), s.eye); gl.uniform1f(this.pR.u('u_t'), t); gl.uniform1f(this.pR.u('u_hot'), this.reefs.indexOf(hot));
    gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(this.vR); gl.drawArrays(gl.TRIANGLES, 0, this.rn); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  /** 候鳥慢慢盤旋：字跟著走，所以每幀先更新位置 */
  move(t) { for (const b of this.birds) { b.x = b.bx + Math.sin(t * .11 + b.seed * 6) * b.sway; b.y = b.by + Math.sin(t * .17 + b.seed * 9) * b.sway * .22; } }
  over(s, t, stars) {
    const gl = this.gl; this.k += ((stars ? 1 : 0) - this.k) * .06;
    gl.enable(gl.DEPTH_TEST);
    if (this.ln) { const a = .05 + this.k * .30; gl.useProgram(this.pL.p); gl.uniformMatrix4fv(this.pL.u('u_VP'), false, s.VP); gl.uniform1f(this.pL.u('u_a'), a); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.bindVertexArray(this.vL); gl.drawArrays(gl.LINES, 0, this.ln); gl.depthMask(true); gl.disable(gl.BLEND); }
    if (this.vn) {
      const at = new Float32Array(32); this.birds.forEach((b, i) => at.set([b.x, b.y - b.size * .9, b.z, b.size * (1 + b.hw * .2)], i * 4));
      gl.useProgram(this.pB.p); gl.uniformMatrix4fv(this.pB.u('u_VP'), false, s.VP); gl.uniform4fv(this.pB.u('u_at'), at); gl.uniform1f(this.pB.u('u_t'), t); gl.bindVertexArray(this.vB); gl.drawArrays(gl.TRIANGLES, 0, this.vn);
    }
    gl.bindVertexArray(null);
  }
}
