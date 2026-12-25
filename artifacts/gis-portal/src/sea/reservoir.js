// 山間水庫（全景第二批・財務自由）：財務自由山前坡鞍部的碗狀山谷、平靜水面、每 10 天一圈退水位痕、矮淺灰石堰與細流；不顯示金額
import { DIMS_C, ridgeHeightAt } from './ridge.js';
import { GLSL_COMMON } from './scene3d.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
};
const F = [0.5263, -0.8503], A = [0.8503, 0.5263];
const LEN = 46, HALF = 17;

// 與 ridge.js 同一套雜訊函式，確保山谷邊緣無縫接進山體
const fr = (x) => x - Math.floor(x);
const h2 = (x, y) => fr(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
const n2 = (x, y) => {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  const f = u * u * (3 - 2 * u), g = v * v * (3 - 2 * v);
  return (h2(i, j) * (1 - f) + h2(i + 1, j) * f) * (1 - g) + (h2(i, j + 1) * (1 - f) + h2(i + 1, j + 1) * f) * g;
};
const crag = (x, y) => {
  let s = 0, a = 0.56, f = 1;
  for (let k = 0; k < 4; k++) {
    const r = 1 - Math.abs(2 * n2(x * f + k * 7.3, y * f + k * 3.1) - 1);
    s += a * r * r;
    a *= 0.48;
    f *= 2.02;
  }
  return s;
};

// 碗狀山谷位於財務自由山前坡（兩峰之間的鞍部前方）
const BASIN_U = 0.49;
const BASIN_V = -0.76; // 距離稜線約 12.9 單位（前坡中下段）
const BASIN_RU = 0.205; // 橫向半徑（約 9.4 單位）
const BASIN_RV = 0.34;  // 縱向半徑（約 5.8 單位）
const FLOOR_Y = 0.95;
const FULL_Y = 3.85;

function waterYOf(level) {
  return FLOOR_Y + 0.45 + clamp(level, 0.05, 1.0) * (FULL_Y - FLOOR_Y - 0.45);
}

export function reservoirCenterOf(ridges) {
  const lf = ridges?.find((r) => r.d?.id === 'lifeFreedom');
  const base = lf ? lf.c : [DIMS_C[0] + A[0] * (-112.5) + F[0] * (-13.75), DIMS_C[1] + A[1] * (-112.5) + F[1] * (-13.75)];
  return [
    base[0] + A[0] * (BASIN_U - 0.5) * LEN + F[0] * BASIN_V * HALF,
    base[1] + A[1] * (BASIN_U - 0.5) * LEN + F[1] * BASIN_V * HALF,
  ];
}

export function reservoirPlaceCam(center) {
  // 鏡頭略俯視（pitch 約 22～28）才看得到碗中水面與岸線
  return {
    cam: { yaw: -31.8, pitch: 25, dist: 33, target: [center[0], 2.5, center[1]] },
    tall: { yaw: -31.8, pitch: 27, dist: 46, target: [center[0], 2.2, center[1]] },
  };
}

function normalizePace(pace) {
  if (pace === null || pace === undefined || pace === '') return { speed: 0.45, width: 0.78, label: null };
  if (pace === 'slow' || pace === '慢') return { speed: 0.45, width: 0.78, label: '配速偏慢' };
  if (pace === 'fast' || pace === '偏快') return { speed: 1.95, width: 1.25, label: '配速偏快' };
  return { speed: 1.0, width: 1.0, label: '配速剛好' };
}

/** 計算 90 天水位起落（不編造成因，只呈現資料本身） */
function delta90(series) {
  const known = (series || []).filter((p) => typeof p?.[1] === 'number').map((p) => p[1]);
  if (known.length < 2) return null;
  const diff = Math.round(known[known.length - 1] - known[0]);
  if (diff > 0) return `近 90 天升 ${diff} 分`;
  if (diff < 0) return `近 90 天降 ${Math.abs(diff)} 分`;
  return '近 90 天持平';
}

export function buildReservoirThings(life, ridges) {
  const money = life.money;
  if (!money || typeof money.level !== 'number') return null;
  const ridge = ridges?.find((r) => r.d?.id === 'lifeFreedom') || null;
  const center = reservoirCenterOf(ridges);
  // 碗的範圍內讓原本的山體沉到水下，才不會從水面穿出來
  if (ridge) ridge.sink = (u, v) => 12 * smoothstep(1.08, 0.86, Math.hypot((u - BASIN_U) / BASIN_RU, (v - BASIN_V) / BASIN_RV));
  const level = clamp(money.level, 0.05, 1.0);
  const paceInfo = normalizePace(money.pace);
  const pct = Math.round(level * 100);
  const changeTxt = delta90(money.series) || '近 90 天穩定';
  const paceTxt = money.paceNote || paceInfo.label;
  const wy = waterYOf(level);
  const narrow = typeof innerWidth !== 'undefined' && innerWidth <= 768;

  // 三樣字立在較暗的岸邊與谷口側，不壓在水面亮處；沒有配速就不放配速字
  const things = [
    {
      place: 'money', id: 'level', sign: true,
      text: `水位　${pct}%`, full: `目前水位 ${pct}%`,
      x: center[0] - A[0] * 8.4 + F[0] * 1.4, y: 4.9, z: center[1] - A[1] * 8.4 + F[1] * 1.4,
      h: 1.18, col: [0.98, 0.86, 0.64], lamp: 0,
    },
    {
      place: 'money', id: 'delta90', sign: true,
      text: changeTxt, full: changeTxt,
      x: center[0] + A[0] * 8.6 + F[0] * 1.2, y: 6.2, z: center[1] + A[1] * 8.6 + F[1] * 1.2,
      h: 0.96, col: [0.82, 0.90, 0.96], lamp: 0,
    },
    ...(paceTxt ? [{
      place: 'money', id: 'pace', sign: true,
      text: paceTxt, full: paceTxt,
      x: center[0] - F[0] * (narrow ? 15.5 : 10.5) + A[0] * (narrow ? 0 : 11), y: 0.85, z: center[1] - F[1] * (narrow ? 15.5 : 10.5) + A[1] * (narrow ? 0 : 11),
      h: 0.92, col: [0.78, 0.93, 0.98], lamp: 0,
    }] : []),
  ];

  // 90 天只留每 10 天一圈（9 圈歷史水位 + 第 10 個為滿水位）
  const marksY = new Float32Array(10);
  const series = money.series || [];
  const valid = series.filter((p) => typeof p?.[1] === 'number').map((p) => p[1]);
  let last = valid[0] ?? (level * 100);
  for (let i = 0; i < 9; i++) {
    const idx = series.length ? Math.min(series.length - 1, Math.floor((i / 8) * (series.length - 1))) : 0;
    const v = series[idx]?.[1];
    if (typeof v === 'number') last = v;
    marksY[i] = waterYOf(clamp(last / 100, 0.12, 0.98));
  }
  marksY[9] = FULL_Y;

  return { ridge, center, level, waterY: wy, fullY: FULL_Y, paceInfo, marksY, things };
}

export class ReservoirRenderer {
  constructor(gl, meta) {
    this.gl = gl;
    this.meta = meta;
    this.built = false;
    this.disposed = false;
    this._lazyTimer = setTimeout(() => { if (!this.disposed) this.ensureBuilt(); }, 160);
  }

  ensureBuilt() {
    if (this.built || this.disposed) return;
    this.built = true;
    clearTimeout(this._lazyTimer);
    this._buildBowl();
    this._buildWater();
    this._buildStream();
  }

  _compile(vs, fs) {
    const gl = this.gl;
    const sh = (k, src) => {
      const o = gl.createShader(k);
      gl.shaderSource(o, src);
      gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
      return o;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const L = {};
    return { p, u: (n) => (L[n] ??= gl.getUniformLocation(p, n)) };
  }

  _uvToWorld(u, y, v) {
    const base = this.meta.ridge ? this.meta.ridge.c : [
      this.meta.center[0] - A[0] * (BASIN_U - 0.5) * LEN - F[0] * BASIN_V * HALF,
      this.meta.center[1] - A[1] * (BASIN_U - 0.5) * LEN - F[1] * BASIN_V * HALF,
    ];
    return [
      base[0] + A[0] * (u - 0.5) * LEN + F[0] * v * HALF,
      y,
      base[1] + A[1] * (u - 0.5) * LEN + F[1] * v * HALF,
    ];
  }

  _bowlField(u, v) {
    const r = this.meta.ridge;
    const seed = r ? r.seed * 90 : 27.4;
    const baseY = r ? ridgeHeightAt(r, u, v) : Math.max(-0.4, (1 - Math.abs(v)) * 4.5);

    const du = (u - BASIN_U) / BASIN_RU;
    const dv = (v - BASIN_V) / BASIN_RV;
    const ang = Math.atan2(dv, du);
    // 有機山谷輪廓（與山體同族的柔和擾動）
    const wob = 0.08 * Math.sin(ang * 2.0 + 0.7) + 0.05 * Math.cos(ang * 3.0 - 0.4) + (n2(u * 14 + seed, v * 12) - 0.5) * 0.14;
    const rad = Math.hypot(du, dv) + wob;

    // 碗緣高度（後側高、左右山環抱、前側略低並開一道窄谷口）
    const x = u * LEN;
    const rockNoise = (crag(x * 0.30 + v * 1.4 + seed, seed * 0.3 + Math.abs(v) * 1.1) - 0.42) * 1.25
      + (crag(x * 0.7 + seed, v * 3.1 - seed) - 0.42) * 0.38;

    const rimProfile = Math.exp(-Math.pow((rad - 1.02) / 0.34, 2.0));
    const backBoost = smoothstep(-0.3, 0.7, dv) * 1.2;
    const rimH = 4.35 + backBoost + rockNoise * 0.55;

    // 前方谷口缺口（寬度小於水面寬度的三分之一：|du| < 0.24）
    const frontMask = smoothstep(-0.25, -0.78, dv) * smoothstep(0.32, 0.08, Math.abs(du));
    const weirNotchY = this.meta.waterY - 0.18;

    // 碗內壁與碗底：平滑下凹至 FLOOR_Y，形成蓄水山谷
    const innerT = smoothstep(1.06, 0.56, rad);
    const bowlCarve = rimH * (1 - innerT) + (FLOOR_Y + rockNoise * 0.14) * innerT;

    // 結合山脊與碗緣：外圍平滑融進原山體（邊緣完全等於 baseY，無接縫）
    const outerBlend = smoothstep(1.88, 1.12, rad);
    const raisedRim = Math.max(baseY, rimProfile * rimH + (1 - rimProfile) * baseY);
    let y = baseY * (1 - outerBlend) + Math.max(baseY - 0.05, raisedRim) * outerBlend;

    // 碗內部區域：在碗口內側壓低成盆地（前坡原本低於 waterY，故不會被原山脊穿出）
    const insideBowl = smoothstep(1.12, 0.86, rad);
    const basinY = Math.max(bowlCarve, baseY * smoothstep(0.78, 1.12, dv) + 0.04);
    y = y * (1 - insideBowl) + basinY * insideBowl;
    // 水面範圍內不讓山體雜訊穿出水面
    // 上限由水下平滑升到岸頂，岸壁才不會出現鋸齒
    const capT = smoothstep(0.84, 1.34, rad);
    const cap = this.meta.waterY - 0.35 + capT * 5.2;
    if (rad < 1.34) { const k = 0.35, h = clamp(0.5 + (y - cap) / (2 * k), 0, 1); y = y * (1 - h) + cap * h - k * h * (1 - h); }

    // 谷口開槽讓石堰座落其中，且前坡往下形成細流河道
    if (frontMask > 0.001) {
      const channelY = Math.min(y, weirNotchY + (1 - frontMask) * 1.4);
      y = y * (1 - frontMask * 0.92) + channelY * (frontMask * 0.92);
    }

    // 外圍邊界強制歸零混合回原山高度，確保完全無接縫
    const edgeU = smoothstep(0.08, 0.16, u) * smoothstep(0.92, 0.84, u);
    const edgeV = smoothstep(-1.42, -1.26, v) * smoothstep(-0.18, -0.32, v);
    const domainFade = edgeU * edgeV;
    y = baseY + (y - baseY) * domainFade;

    // innerMask：只在碗內岸壁顯示退水位痕（避開外坡與谷口外）
    const innerMask = smoothstep(1.10, 0.72, rad) * (1 - frontMask * 0.85) * domainFade;
    return { y, innerMask };
  }

  _buildBowl() {
    const gl = this.gl;
    const NU = 168, NV = 128;
    const u0 = 0.08, u1 = 0.92, v0 = -1.42, v1 = -0.18;
    const ys = new Float32Array((NU + 1) * (NV + 1));
    const masks = new Float32Array((NU + 1) * (NV + 1));
    const ptsX = new Float32Array((NU + 1) * (NV + 1));
    const ptsZ = new Float32Array((NU + 1) * (NV + 1));

    for (let j = 0; j <= NV; j++) {
      const v = v0 + (j / NV) * (v1 - v0);
      for (let i = 0; i <= NU; i++) {
        const u = u0 + (i / NU) * (u1 - u0);
        const k = j * (NU + 1) + i;
        const f = this._bowlField(u, v);
        const p = this._uvToWorld(u, f.y, v);
        ptsX[k] = p[0];
        ys[k] = f.y;
        ptsZ[k] = p[2];
        masks[k] = f.innerMask;
      }
    }

    const vs = [], ix = [];
    const duStep = ((u1 - u0) / NU) * LEN;
    const dvStep = ((v1 - v0) / NV) * HALF;

    for (let j = 0; j <= NV; j++) {
      for (let i = 0; i <= NU; i++) {
        const k = j * (NU + 1) + i;
        const il = Math.max(0, i - 1), ir = Math.min(NU, i + 1);
        const jb = Math.max(0, j - 1), jt = Math.min(NV, j + 1);
        const du = (ys[j * (NU + 1) + ir] - ys[j * (NU + 1) + il]) / (Math.max(1, ir - il) * duStep);
        const dv = (ys[jt * (NU + 1) + i] - ys[jb * (NU + 1) + i]) / (Math.max(1, jt - jb) * dvStep);
        const nx = -(A[0] * du + F[0] * dv), nz = -(A[1] * du + F[1] * dv);
        const l = Math.hypot(nx, 1, nz);
        vs.push(ptsX[k], ys[k], ptsZ[k], nx / l, 1 / l, nz / l, masks[k]);
        if (i < NU && j < NV) {
          const q = j * (NU + 1) + i;
          ix.push(q, q + 1, q + NU + 1, q + 1, q + NU + 2, q + NU + 1);
        }
      }
    }

    this.bowlCount = ix.length;
    this.vaoBowl = gl.createVertexArray();
    gl.bindVertexArray(this.vaoBowl);
    this.vboBowl = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vboBowl);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vs), gl.STATIC_DRAW);
    [[3, 0], [3, 12], [1, 24]].forEach(([n, off], idx) => {
      gl.enableVertexAttribArray(idx);
      gl.vertexAttribPointer(idx, n, gl.FLOAT, false, 28, off);
    });
    this.iboBowl = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iboBowl);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix), gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    // 與六維山（ridge.js）完全同一套著色器與顏色，加上岸壁每 10 天一圈退水岸線
    this.pBowl = this._compile(
      `#version 300 es
      layout(location=0) in vec3 a_p;
      layout(location=1) in vec3 a_n;
      layout(location=2) in float a_inner;
      uniform mat4 u_VP;
      out vec3 w, n;
      out float v_inner;
      void main() {
        w = a_p;
        n = a_n;
        v_inner = a_inner;
        gl_Position = u_VP * vec4(a_p, 1.0);
      }`,
      GLSL_COMMON + `
      in vec3 w, n;
      in float v_inner;
      uniform vec3 u_cam;
      uniform float u_t;
      uniform float u_waterY;
      uniform float u_fullY;
      uniform float u_marks[10];
      out vec4 o;
      void main() {
        vec3 N = normalize(n);
        vec3 V = normalize(u_cam - w);
        float D = length(u_cam - w);
        float sun = max(dot(N, SUN_DIR), 0.0);
        float side = max(dot(N, normalize(vec3(-0.5, 0.55, 0.67))), 0.0);
        // 跟六維山一模一樣的岩色與光照
        vec3 rock = mix(vec3(0.030, 0.027, 0.030), vec3(0.085, 0.060, 0.045), smoothstep(0.2, 0.9, N.y));
        vec3 col = rock * 0.42 * (0.25 + side * 0.75) + vec3(1.0, 0.52, 0.22) * sun * 0.16;
        col += vec3(1.0, 0.55, 0.24) * pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.10;
        col *= mix(0.45, 1.0, smoothstep(0.0, 1.6, w.y));

        // 碗內岸壁：水位以下略濕深，水位以上留每 10 天一圈的淡色退水岸線
        if (v_inner > 0.04) {
          float wet = smoothstep(u_waterY + 0.08, u_waterY - 0.06, w.y);
          col *= mix(1.0, 0.68, wet * v_inner);

          float rockVar = 0.72 + 0.28 * sin(w.x * 2.7 + w.z * 2.1);
          float exposed = smoothstep(u_waterY - 0.02, u_waterY + 0.06, w.y) * smoothstep(u_fullY + 0.22, u_fullY + 0.02, w.y);
          // 退水帶整體略帶淺灰礦物色（像真水庫退水後露出的岸壁）
          col = mix(col, col + vec3(0.032, 0.030, 0.026), exposed * v_inner * 0.55);

          float ringSum = 0.0;
          for (int i = 0; i < 9; i++) {
            float d = abs(w.y - u_marks[i]);
            ringSum = max(ringSum, exp(-pow(d * 28.0, 2.0)));
          }
          col += vec3(0.16, 0.15, 0.13) * ringSum * exposed * v_inner * rockVar * 0.48;

          // 滿水位那一圈稍亮
          float fullRing = exp(-pow((w.y - u_fullY) * 26.0, 2.0));
          col += vec3(0.32, 0.30, 0.25) * fullRing * v_inner * rockVar * 0.68;
        }

        float fog = 1.0 - exp(-D * D * 0.0000045);
        col = mix(col, hazeCol(-V), fog);
        o = vec4(tonemap(col, gl_FragCoord.xy, u_t), 1.0);
      }`
    );
  }

  _buildWater() {
    const gl = this.gl;
    // 碗內平靜水面（高度 = waterY，略大於水線、由碗壁深度自然裁出真實岸線）
    const wy = this.meta.waterY;
    const segs = 40;
    const vs = [];
    const c = this._uvToWorld(BASIN_U, wy, BASIN_V);
    vs.push(c[0], c[1], c[2], 0, 0);
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const u = BASIN_U + Math.cos(a) * BASIN_RU * 0.99;
      const v = BASIN_V + Math.sin(a) * BASIN_RV * 0.99;
      const p = this._uvToWorld(u, wy, v);
      vs.push(p[0], p[1], p[2], Math.cos(a), Math.sin(a));
    }
    this.waterVerts = segs + 2;
    this.vaoWater = gl.createVertexArray();
    this.vboWater = gl.createBuffer();
    gl.bindVertexArray(this.vaoWater);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vboWater);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vs), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.bindVertexArray(null);

    this.pWater = this._compile(
      `#version 300 es
      layout(location=0) in vec3 a_pos;
      layout(location=1) in vec2 a_q;
      uniform mat4 u_VP;
      out vec3 v_w;
      out vec2 v_q;
      void main() { v_w = a_pos; v_q = a_q; gl_Position = u_VP * vec4(a_pos, 1.0); }`,
      GLSL_COMMON + `
      in vec3 v_w;
      in vec2 v_q;
      uniform vec3 u_cam;
      uniform float u_t;
      out vec4 o;
      void main() {
        float D = length(u_cam - v_w);
        vec3 V = (u_cam - v_w) / max(D, 0.001);
        // 比外海更平靜的微漣漪
        float w1 = sin(v_w.x * 1.3 + u_t * 0.55) * cos(v_w.z * 1.5 - u_t * 0.42);
        float w2 = sin(v_w.x * 2.9 - u_t * 0.72 + v_w.z * 2.4);
        vec3 N = normalize(vec3((w1 * 0.004 + w2 * 0.003), 1.0, (w1 * 0.004 - w2 * 0.003)));
        vec3 R = reflect(-V, N);
        float ndv = max(dot(N, V), 0.0);
        float fres = 0.08 + 0.92 * pow(1.0 - ndv, 4.0);
        // 反射天色與日蝕的光，跟海同語彙但更靜
        vec3 deep = vec3(0.006, 0.022, 0.036);
        float up = clamp(R.y, 0.0, 1.0);
        vec3 refl = mix(vec3(0.115, 0.085, 0.075), vec3(0.018, 0.070, 0.125), smoothstep(0.24, 0.50, up + (w1 + w2) * 0.012));
        vec3 col = mix(deep, refl, clamp(0.28 + fres * 0.72, 0.0, 1.0));
        float glint = pow(max(dot(R, SUN_DIR), 0.0), 64.0);
        col += vec3(1.0, 0.72, 0.40) * glint * 0.45;
        float fog = 1.0 - exp(-D * D * 0.0000045);
        col = mix(col, hazeCol(-V), fog);
        o = vec4(tonemap(col, gl_FragCoord.xy, u_t), 0.94);
      }`
    );
  }

  _buildStream() {
    const gl = this.gl;
    // 水從石堰溢流口細細流下山坡進海，流速 = pace
    const wy = this.meta.waterY;
    const weirV = BASIN_V - BASIN_RV * 0.94;
    const endV = -1.44;
    const segs = 20;
    const halfW = 0.52 * this.meta.paceInfo.width;
    const vs = [], ix = [];

    for (let j = 0; j <= segs; j++) {
      const t = j / segs;
      const v = weirV + (endV - weirV) * t;
      const meander = Math.sin(t * Math.PI * 1.4) * 0.008;
      const u = BASIN_U + meander;
      const groundY = this._bowlField(u, v).y;
      const y = Math.max(0.05, Math.min(wy - 0.05, groundY + 0.08));
      const spread = halfW * (0.72 + t * 0.65);
      const p = this._uvToWorld(u, y, v);
      const pL = [p[0] - A[0] * spread, p[1], p[2] - A[1] * spread];
      const pR = [p[0] + A[0] * spread, p[1], p[2] + A[1] * spread];
      vs.push(pL[0], pL[1], pL[2], 0, t);
      vs.push(pR[0], pR[1], pR[2], 1, t);
      if (j < segs) {
        const q = j * 2;
        ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
      }
    }

    this.streamCount = ix.length;
    this.vaoStream = gl.createVertexArray();
    gl.bindVertexArray(this.vaoStream);
    this.vboStream = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vboStream);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vs), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    this.iboStream = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iboStream);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    this.pStream = this._compile(
      `#version 300 es
      layout(location=0) in vec3 a_pos;
      layout(location=1) in vec2 a_uv;
      uniform mat4 u_VP;
      out vec2 v_uv;
      void main() { v_uv = a_uv; gl_Position = u_VP * vec4(a_pos, 1.0); }`,
      `#version 300 es
      precision highp float;
      in vec2 v_uv;
      uniform float u_t;
      uniform float u_speed;
      out vec4 o;
      void main() {
        float xEdge = smoothstep(0.0, 0.30, v_uv.x) * smoothstep(1.0, 0.70, v_uv.x);
        float flow1 = 0.5 + 0.5 * sin(v_uv.y * 28.0 - u_t * 5.2 * u_speed + sin(v_uv.x * 12.0));
        float flow2 = 0.5 + 0.5 * sin(v_uv.y * 46.0 - u_t * 8.4 * u_speed - v_uv.x * 8.0);
        float foam = smoothstep(0.80, 1.0, v_uv.y) * 0.45 + smoothstep(0.14, 0.0, v_uv.y) * 0.35;
        vec3 col = mix(vec3(0.18, 0.42, 0.56), vec3(0.84, 0.92, 0.96), clamp(flow1 * 0.45 + flow2 * 0.32 + foam, 0.0, 1.0));
        float a = xEdge * (0.28 + 0.44 * flow1 * (0.5 + 0.5 * flow2) + foam * 0.32) * smoothstep(1.0, 0.92, v_uv.y);
        o = vec4(col * a, a);
      }`
    );
  }

  draw(s, t, place) {
    const [cx, cz] = this.meta.center;
    const dx = s.eye[0] - cx, dz = s.eye[2] - cz;
    if (dx * dx + dz * dz > 135 * 135 && place !== 'money') return;
    if (!this.built) this.ensureBuilt();
    const gl = this.gl;
    const animT = s.reducedMotion ? 0 : t;

    // 1. 碗狀山谷（同六維山材質＋每 10 天一圈退水岸線）
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.useProgram(this.pBowl.p);
    gl.uniformMatrix4fv(this.pBowl.u('u_VP'), false, s.VP);
    gl.uniform3fv(this.pBowl.u('u_cam'), s.eye);
    gl.uniform1f(this.pBowl.u('u_t'), animT);
    gl.uniform1f(this.pBowl.u('u_waterY'), this.meta.waterY);
    gl.uniform1f(this.pBowl.u('u_fullY'), this.meta.fullY);
    gl.uniform1fv(this.pBowl.u('u_marks'), this.meta.marksY);
    gl.bindVertexArray(this.vaoBowl);
    gl.drawElements(gl.TRIANGLES, this.bowlCount, gl.UNSIGNED_INT, 0);

    // 2. 碗中平靜水面＋堰口細流
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.pWater.p);
    gl.uniformMatrix4fv(this.pWater.u('u_VP'), false, s.VP);
    gl.uniform3fv(this.pWater.u('u_cam'), s.eye);
    gl.uniform1f(this.pWater.u('u_t'), animT);
    gl.bindVertexArray(this.vaoWater);
    gl.drawArrays(gl.TRIANGLE_FAN, 0, this.waterVerts);

    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.pStream.p);
    gl.uniformMatrix4fv(this.pStream.u('u_VP'), false, s.VP);
    gl.uniform1f(this.pStream.u('u_t'), animT);
    gl.uniform1f(this.pStream.u('u_speed'), this.meta.paceInfo.speed);
    gl.bindVertexArray(this.vaoStream);
    gl.drawElements(gl.TRIANGLES, this.streamCount, gl.UNSIGNED_SHORT, 0);

    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this._lazyTimer);
    const gl = this.gl;
    if (this.vaoBowl) gl.deleteVertexArray(this.vaoBowl);
    if (this.vboBowl) gl.deleteBuffer(this.vboBowl);
    if (this.iboBowl) gl.deleteBuffer(this.iboBowl);
    if (this.vaoWater) gl.deleteVertexArray(this.vaoWater);
    if (this.vboWater) gl.deleteBuffer(this.vboWater);
    if (this.vaoStream) gl.deleteVertexArray(this.vaoStream);
    if (this.vboStream) gl.deleteBuffer(this.vboStream);
    if (this.iboStream) gl.deleteBuffer(this.iboStream);
  }
}
