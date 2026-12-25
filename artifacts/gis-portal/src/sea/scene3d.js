// 群島海圖 3D WebGL2 引擎（沿用 v20 山海日蝕與攝影機核心，升級合併群島＋Instanced 燈塔／碼頭／船隊＋開船航跡與船首浪）
// 純原生 WebGL2，零外部函式庫

import { LAND_R, landAt, hashStr, SPREAD } from './chart.js';

const DEG = Math.PI / 180;
const MIN_PITCH = 2.4; // 可以低到貼近海面看日蝕
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const fr = (x) => x - Math.floor(x);

function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
function sub3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function degDiff(a, b) {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

// 太陽／日蝕方向（延續 v20 與 ref-正式站的海.png 右上方暖金光帶）
const SUN_DIR = norm3([0.52, 0.155, -0.84]);

export const GLSL_COMMON = `#version 300 es
precision highp float;
const vec3 SUN_DIR = vec3(${SUN_DIR[0].toFixed(4)}, ${SUN_DIR[1].toFixed(4)}, ${SUN_DIR[2].toFixed(4)});
const float SUN_R = 0.078;
const vec3 GOLD = vec3(1.0, 0.60, 0.26);

float hs(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 7.0 + p.y * 91.7);
}

vec3 hazeCol(vec3 d) {
  vec3 hdir = normalize(vec3(d.x, 0.03, d.z));
  vec3 sdir = normalize(vec3(SUN_DIR.x, 0.03, SUN_DIR.z));
  float c = max(dot(hdir, sdir), 0.0);
  return vec3(0.0055, 0.0135, 0.0250)
    + vec3(0.72, 0.30, 0.11) * pow(c, 34.0) * 0.22
    + vec3(0.11, 0.052, 0.036) * pow(c, 8.0) * 0.22;
}

vec3 skyReflCol(vec3 d) {
  float up = max(d.y, 0.0);
  float c = dot(d, SUN_DIR);
  float an = acos(clamp(c, -1.0, 1.0));
  vec3 col = mix(vec3(0.0065, 0.0165, 0.0310), vec3(0.0020, 0.0055, 0.0125), smoothstep(0.0, 0.48, up));
  col = mix(col, hazeCol(d), exp(-up * 11.0));
  if (c > 0.0) {
    float r = an / SUN_R;
    float ring = exp(-abs(an - SUN_R * 1.04) * 145.0) * 1.25;
    float halo = exp(-max(an - SUN_R, 0.0) * 32.0) * 0.18;
    col += vec3(1.0, 0.74, 0.44) * (ring + halo);
    if (r < 0.96) {
      col *= mix(0.22, 0.78, smoothstep(0.0, 0.96, r));
    }
  }
  return col;
}

vec3 tonemap(vec3 x, vec2 fragCoord, float t) {
  x *= 1.12;
  x = max(x - 0.0012, 0.0);
  x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  x = pow(clamp(x, 0.0, 1.0), vec3(1.0 / 2.2));
  x += (hs(fragCoord + fract(t) * 73.0) - 0.5) * 0.009;
  return clamp(x, 0.0, 1.0);
}
`;

export class Scene3D {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.stageEl = opts.stage;
    this.textOpen = opts.textOpen;
    this.on = opts.on; // 頁面不在這片海時，全域的滑鼠鍵盤都不理
    this.reducedMotion = !!opts.reducedMotion;
    this.onFrame = opts.onFrame || null;
    this.onCameraMove = opts.onCameraMove || null;
    this.onPickShip = opts.onPickShip || null;
    this.onPickIsland = opts.onPickIsland || null;
    this.onWheelVoyage = opts.onWheelVoyage || null;
    this.onPickThing = opts.onPickThing || null;
    this.onWheelThing = opts.onWheelThing || null;
    this.onHoverChange = opts.onHoverChange || null;
    this.getRoute = opts.getRoute || null;

    this.mode = 'none';
    this.gl = null;
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.time = 12.0;
    this.lastFrame = 0;
    this.rafId = 0;
    this.running = false;
    this.fpsTimes = [];
    this.frameMsSamples = [];
    this.lastInputTime = performance.now();

    // 攝影機狀態（單層群島全域）
    this.cam = {
      yaw: 0,
      pitch: 44,
      dist: 112,
      target: [0, 0, 2],
    };
    this.defaultCam = {
      yaw: 0,
      pitch: 44,
      dist: 112,
      target: [0, 0, 2],
    };
    this.vel = { yaw: 0, pitch: 0, dist: 0, tx: 0, tz: 0 };
    this.fly = null;
    this.userOperated = false;
    this.fov = 42 * DEG;
    this.aspect = 16 / 9;
    this.eye = [0, 75, 84];
    this.basis = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    this.VP = new Float32Array(16);

    // 群島資料參考
    this.arch = null;
    this.islStateData = new Uint8Array(256 * 4);
    this.islStateDirty = true;

    // 互動高亮與搜尋狀態
    this.hoveredHarbourId = null;
    this.selectedIsleKey = null;
    this.searchMatchedIslands = null; // Set<key> | null
    this.searchMatchedShips = null;   // Set<name> | null
    this.scrimRect = null;            // { left, top, right, bottom } 右側浮出資訊區柔邊壓暗
    this.leftScrimRect = null;        // { left, top, right, bottom } 左側列表柔邊壓暗

    // 統一 Hover 狀態與 160ms 漸變權重
    this.hover3D = null;
    this.externalHover = null;
    this.hoverIslandWeights = new Map();
    this.hoverShipWeights = new Map();
    this.hoverHarbourWeights = new Map();
    this.hoverAnimating = false;

    // 首頁同款水面波動模擬（雙 FBO 輪替）
    this.pondTargets = null;
    this.pondCenter = [0, 2];
    this.pondSize = 160;
    this.pondDrops = [];
    this.pondBank = 0;
    this.pondEnergy = 0;
    this.pondActive = false;
    this.pondLastDropTime = 0;
    this.lastSternDropPos = null;
    this.stirPx = -9999;
    this.stirPy = -9999;
    this.landMaskTex = null;
    this.maskBounds = [-80, -60, 160, 120];

    // 航行模式狀態
    this.voyageMode = false;
    this.activeVoyage = null;
    this.activeRoute = null;
    this.activeShip = null;
    this.activeLegIdx = 0;
    this.sailAnim = null; // { path, cumLen, totalLen, t0, dur, reverse, onDone }
    this.shipSpeed = 0;
    this.shipWakeIntensity = 0;

    // 指標狀態
    this.pointers = new Map();
    this.dragMoved = 0;
    this.wasDragged = false;
    this.pinchDist = 0;
    this.pinchMid = null;
    this.dragMode = 'none';
    this.collisionGeo = { segments: [], markers: [], islands: [] };

    // 靜態網格計數
    this.mergedIslIdxCount = 0;
    this.lhCount = 0;
    this.pierCount = 0;
    this.shipCount = 0;
    this.staticChanVertCount = 0;
    this.staticChanDirty = true;

    this._initGL();
    if (this.gl) {
      this.mode = 'webgl2';
      this.resize();
      this._updateCameraMatrices();
      this._bindControls();
    }
  }

  _buildNoiseTexture() {
    const gl = this.gl;
    const S = 256;
    const pHash = (ix, iy, p) => {
      const x = ((ix % p) + p) % p;
      const y = ((iy % p) + p) % p;
      return fr(Math.sin(x * 127.1 + y * 311.7 + p * 17.3) * 43758.5453);
    };
    const pNoise = (u, v, p) => {
      const x = u * p, y = v * p;
      const i = Math.floor(x), j = Math.floor(y);
      const fx = x - i, fy = y - j;
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const a = pHash(i, j, p), b = pHash(i + 1, j, p);
      const c = pHash(i, j + 1, p), d = pHash(i + 1, j + 1, p);
      return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
    };

    const hField = new Float32Array(S * S);
    const grain = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        hField[y * S + x] = pNoise(u, v, 8) * 0.50
          + pNoise(u, v, 16) * 0.28
          + pNoise(u, v, 32) * 0.14
          + pNoise(u, v, 64) * 0.08;
        grain[y * S + x] = pNoise(u, v, 24) * 0.45 + pNoise(u, v, 48) * 0.35 + pNoise(u, v, 96) * 0.20;
      }
    }

    const data = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) {
      const ym = (y - 1 + S) % S;
      const yp = (y + 1) % S;
      for (let x = 0; x < S; x++) {
        const xm = (x - 1 + S) % S;
        const xp = (x + 1) % S;
        const idx = y * S + x;
        const gx = (hField[y * S + xp] - hField[y * S + xm]) * 18.0;
        const gz = (hField[yp * S + x] - hField[ym * S + x]) * 18.0;
        data[idx * 4]     = clamp(Math.round(hField[idx] * 255), 0, 255);
        data[idx * 4 + 1] = clamp(Math.round((gx * 0.5 + 0.5) * 255), 0, 255);
        data[idx * 4 + 2] = clamp(Math.round((gz * 0.5 + 0.5) * 255), 0, 255);
        data[idx * 4 + 3] = clamp(Math.round(grain[idx] * 255), 0, 255);
      }
    }

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    this.noiseTex = tex;

    // 256×1 島嶼狀態貼圖（R=lit, G=dim, B=voyageAccent, A=unused）
    const stTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, stTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.islStateData);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.islStateTex = stTex;

    // 島嶼岸線水陸遮罩預設貼圖（1×1 全水，setArchipelago 時烘焙 512×512 群島真實岸線）
    const lmTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, lmTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.landMaskTex = lmTex;

    // 雙貼圖輪替水波模擬目標（256×256 RGBA16F，同首頁 horizonScene.ts）
    const hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    gl.getExtension('OES_texture_float_linear');
    gl.getExtension('OES_texture_half_float_linear');
    if (hdr) {
      const makePond = () => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, 512, 512);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const b = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, b);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return ok ? { b, t, w: 512, h: 512 } : null;
      };
      const p0 = makePond();
      const p1 = makePond();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (p0 && p1) this.pondTargets = [p0, p1];
    }
  }

  _initGL() {
    let gl = null;
    try {
      gl = this.canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        depth: true,
        powerPreference: 'high-performance',
      });
    } catch (_) {
      return;
    }
    if (!gl) return;
    this.gl = gl;

    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        gl.deleteShader(s);
        throw new Error(log);
      }
      return s;
    };
    const link = (vs, fs) => {
      const p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(p));
      }
      const cache = {};
      return {
        p,
        u: (n) => (n in cache ? cache[n] : (cache[n] = gl.getUniformLocation(p, n))),
      };
    };

    this._buildNoiseTexture();

    // 1. 天空＋日蝕（完全沿用 v20）
    this.pSky = link(
      `#version 300 es
      out vec2 v_uv;
      void main() {
        vec2 q = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        v_uv = q;
        gl_Position = vec4(q * 2.0 - 1.0, 0.9999, 1.0);
      }`,
      GLSL_COMMON + `
      in vec2 v_uv;
      uniform sampler2D u_tex;
      uniform vec3 u_bx, u_by, u_bz;
      uniform vec2 u_tan;
      uniform float u_t;
      out vec4 o;
      void main() {
        vec2 q = v_uv * 2.0 - 1.0;
        vec3 d = normalize(u_bx * q.x * u_tan.x + u_by * q.y * u_tan.y - u_bz);
        if (d.y < -0.002) {
          o = vec4(tonemap(hazeCol(d), gl_FragCoord.xy, u_t), 1.0);
          return;
        }
        float up = max(d.y, 0.0);
        float c = dot(d, SUN_DIR);
        float an = acos(clamp(c, -1.0, 1.0));
        vec3 col = mix(vec3(0.007, 0.015, 0.026), vec3(0.0018, 0.004, 0.009), smoothstep(0.0, 0.50, up));
        col = mix(col, hazeCol(d), exp(-up * 8.0));

        vec3 X = normalize(cross(vec3(0.0, 1.0, 0.0), SUN_DIR));
        vec3 Y = cross(SUN_DIR, X);
        vec2 e = vec2(dot(d, X), dot(d, Y));
        vec2 dq = e / max(length(e), 0.0001);
        float r = an / SUN_R;

        if (c > 0.0) {
          float ray = texture(u_tex, dq * 0.25 + vec2(u_t * 0.004, 0.13)).r;
          float oMask = step(1.0, r);
          float rm = max(r, 1.0);
          col += oMask * (
            vec3(1.0, 0.72, 0.44) * pow(rm, -5.5) * 0.52
            + vec3(1.0, 0.60, 0.32) * pow(rm, -2.2) * pow(ray * 1.6, 2.8) * 0.26
            + GOLD * pow(rm, -2.0) * 0.04
          );
        }

        vec2 cu = d.xz / (d.y + 0.12);
        float cl = smoothstep(0.42, 0.78, texture(u_tex, cu * vec2(0.055, 0.105) + vec2(u_t * 0.002, 0.0)).r)
          * smoothstep(0.0, 0.07, up) * exp(-up * 3.6);
        col = mix(col, vec3(0.008, 0.014, 0.022) + vec3(0.85, 0.42, 0.18) * pow(max(c, 0.0), 26.0) * 0.38, cl * 0.72);

        if (d.y > 0.04) {
          vec2 g = vec2(atan(d.z, d.x) * 95.0, d.y * 110.0);
          vec2 id = floor(g);
          float s = hs(id);
          vec2 oo = vec2(hs(id + 3.0), hs(id + 7.0)) * 0.6 + 0.2;
          float l = length(fract(g) - oo);
          col += vec3(0.76, 0.86, 1.0) * step(0.968, s) * exp(-l * l * 150.0)
            * (0.14 + pow(fract(s * 77.0), 5.0) * 1.1) * smoothstep(0.04, 0.28, up) * step(1.6, r);
        }

        col = mix(col, vec3(1.0, 0.76, 0.48) * 1.85, smoothstep(1.0, 0.985, r));
        col += vec3(1.0, 0.82, 0.60) * exp(-abs(an - SUN_R) * 310.0) * (0.6 + 0.85 * smoothstep(-0.4, 1.0, dot(dq, normalize(vec2(-0.78, -0.58)))));
        if (c > 0.0) {
          float am = length(e - vec2(0.8, 0.6) * 0.055 * SUN_R) / (SUN_R * 1.012);
          col = mix(col, vec3(0.002, 0.004, 0.007) + vec3(0.015, 0.009, 0.006) * smoothstep(0.55, 1.0, am), smoothstep(1.0, 0.985, am));
        }

        col = mix(col, hazeCol(d), exp(-up * 24.0));
        o = vec4(tonemap(col, gl_FragCoord.xy, u_t), 1.0);
      }`
    );

    // 2. 3D 海面（沿用 v20 細碎暖金星芒＋暗藍波紋＋首頁同款水波高低差改法線）
    this.pSea = link(
      `#version 300 es
      layout(location = 0) in vec2 a_xz;
      uniform mat4 u_VP;
      uniform vec2 u_center;
      out vec3 v_w;
      void main() {
        vec3 w = vec3(a_xz.x + u_center.x, 0.0, a_xz.y + u_center.y);
        v_w = w;
        gl_Position = u_VP * vec4(w, 1.0);
      }`,
      GLSL_COMMON + `
      in vec3 v_w;
      uniform sampler2D u_tex;
      uniform sampler2D u_rip;
      uniform sampler2D u_landMask;
      uniform vec4 u_pond;       // xy=center, z=size, w=active(0/1)
      uniform vec4 u_maskBounds; // xy=minXZ, zw=spanXZ
      uniform vec3 u_cam;
      uniform float u_t;
      uniform float u_glint;
      out vec4 o;

      void main() {
        vec3 w = v_w;
        float D = length(u_cam - w);
        vec3 V = (u_cam - w) / max(D, 0.001);
        vec2 p = w.xz;
        float nr = exp(-D * 0.009);

        vec4 t1 = texture(u_tex, p * 0.036 + vec2(u_t * 0.012,  u_t * 0.007));
        vec4 t2 = texture(u_tex, p * 0.115 + vec2(-u_t * 0.018, u_t * 0.014));
        vec4 t3 = texture(u_tex, p * 0.340 + vec2(u_t * 0.028, -u_t * 0.022));
        vec2 g = (t1.gb - 0.5) * 0.18
               + (t2.gb - 0.5) * 0.16
               + (t3.gb - 0.5) * 0.14 * (0.30 + 0.70 * nr);

        // 首頁同款水波模擬：取貼圖高低差改海面法線，岸邊遮罩停在陸地外，邊緣柔順淡出
        vec2 rip = vec2(0.0);
        if (u_pond.w > 0.5) {
          vec2 ru = (p - u_pond.xy) / u_pond.z + 0.5;
          vec2 b = min(ru, 1.0 - ru);
          float rf = smoothstep(0.0, 0.075, min(b.x, b.y));
          if (rf > 0.001) {
            vec2 E = vec2(1.0 / 512.0, 0.0);
            vec2 rg = vec2(
              texture(u_rip, ru + E).r - texture(u_rip, ru - E).r,
              texture(u_rip, ru + E.yx).r - texture(u_rip, ru - E.yx).r
            ) * 7.5 * rf;
            vec2 muv = (p - u_maskBounds.xy) / u_maskBounds.zw;
            float water = (all(greaterThan(muv, vec2(0.0))) && all(lessThan(muv, vec2(1.0))))
              ? texture(u_landMask, muv).r : 1.0;
            rip = rg * water;
            g += rip;
          }
        }

        vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
        float ndv = max(dot(V, N), 0.0);
        float F = 0.03 + 0.97 * pow(1.0 - ndv, 4.6);

        vec3 R = reflect(-V, N);
        R.y = abs(R.y) + 0.003;
        R = normalize(R);
        vec3 skyRefl = skyReflCol(R);

        vec3 deepSea = mix(vec3(0.0040, 0.0115, 0.0240), vec3(0.0078, 0.0195, 0.0365), exp(-D * 0.012));
        float waveFace = clamp(dot(N, normalize(vec3(-0.38, 0.72, 0.58))), 0.0, 1.0);
        float crest = smoothstep(0.46, 0.86, t1.r * 0.45 + t2.r * 0.35 + t3.r * 0.20);
        vec3 blueWave = vec3(0.014, 0.036, 0.068) * pow(waveFace, 2.2) * (0.45 + 0.55 * F)
                      + vec3(0.013, 0.034, 0.062) * crest * (0.30 + 0.70 * nr) * (0.38 + 0.62 * F);
        vec3 col = deepSea + blueWave + skyRefl * (0.10 + 0.58 * F);

        // 從上往下看時深海幾乎不反光，波紋要靠波面受光才看得見：迎光面亮、背光面暗
        if (u_pond.w > 0.5) {
          vec2 toSun = normalize(SUN_DIR.xz);
          float face = dot(rip, -toSun);
          float up = clamp(face * 2.6, 0.0, 1.0);
          float dn = clamp(-face * 2.6, 0.0, 1.0);
          float side = clamp(length(rip) * 1.5, 0.0, 1.0);
          col += (vec3(0.105, 0.150, 0.185) + vec3(0.30, 0.20, 0.10) * pow(max(dot(-V, SUN_DIR), 0.0), 2.0)) * up;
          col += vec3(0.020, 0.036, 0.052) * side;
          col *= 1.0 - 0.42 * dn;
        }

        float s = max(dot(R, SUN_DIR), 0.0);
        float sp1 = textureLod(u_tex, p * 0.72 + vec2(u_t * 0.036, -u_t * 0.024), 0.0).a;
        float sp2 = textureLod(u_tex, p * 1.21 - vec2(u_t * 0.029,  u_t * 0.041), 0.0).a;
        float sp3 = textureLod(u_tex, p * 2.05 + vec2(u_t * 0.052,  u_t * 0.033), 0.0).a;
        float glintFine = pow(sp1 * sp2, 5.0) * 140.0;
        float glintPin  = pow(sp2 * sp3, 5.8) * 230.0;
        vec3 Nsharp = normalize(vec3(-g.x * 2.1, 1.0, -g.y * 2.1));
        vec3 Rsharp = reflect(-V, Nsharp);
        float microS = pow(max(dot(Rsharp, SUN_DIR), 0.0), 140.0);
        float pathWide = pow(s, 16.0);
        float pathCore = pow(s, 68.0);

        // 貼近海面看時亮點會擠成一片白，收斂成一條光路（俯看群島時不變）
        float lowK = smoothstep(0.10, 0.42, V.y);
        col += vec3(1.0, 0.78, 0.48) * mix(0.10 + 0.16 * exp(-D * 0.020), 1.0, lowK) * u_glint * (
          microS * 0.55 * (0.28 + 0.72 * sp1)
          + pathWide * glintFine * 0.90
          + pathCore * glintPin * 1.12
          + pow(s, 220.0) * 0.40 * smoothstep(0.42, 0.84, sp1)
        );

        float fog = 1.0 - exp(-D * D * ${(0.000014 / (SPREAD * SPREAD)).toFixed(9)});
        // 貼著海平面的遠處慢慢融進天色，不留一條硬邊
        fog = max(fog, exp(-max(V.y, 0.0) * 34.0) * smoothstep(40.0, 170.0, D));
        col += vec3(1.0, 0.52, 0.22) * (1.0 - lowK) * pow(max(dot(normalize(-V.xz), normalize(SUN_DIR.xz)), 0.0), 60.0) * 0.045;
        col = mix(col, hazeCol(-V), clamp(fog, 0.0, 1.0));
        o = vec4(tonemap(col, gl_FragCoord.xy, u_t), 1.0);
      }`
    );

    // 2b. 首頁同款水面波動模擬（雙貼圖輪替擴散、反射、疊加、衰減＋隨鏡頭平移縮放重取樣＋島岸邊界）
    this.pRip = link(
      `#version 300 es
      out vec2 v_uv;
      void main() {
        vec2 q = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        v_uv = q;
        gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0);
      }`,
      `#version 300 es
      precision highp float;
      uniform sampler2D u_prev;
      uniform sampler2D u_landMask;
      uniform vec2 u_px;
      uniform vec4 u_dr[8];
      uniform vec4 u_reproj;     // xy=(newCenter-oldCenter)/oldSize, z=newSize/oldSize
      uniform vec4 u_pondNew;    // xy=newCenter, z=newSize
      uniform vec4 u_maskBounds; // xy=minXZ, zw=spanXZ
      in vec2 v_uv;
      out vec4 o;

      vec2 samplePrev(vec2 uv) {
        if (uv.x <= 0.002 || uv.x >= 0.998 || uv.y <= 0.002 || uv.y >= 0.998) return vec2(0.0);
        return texture(u_prev, uv).rg;
      }

      void main() {
        vec2 oldU = (v_uv - 0.5) * u_reproj.z + u_reproj.xy + 0.5;
        vec2 c = samplePrev(oldU);
        vec2 x = vec2(u_px.x, 0.0);
        vec2 y = vec2(0.0, u_px.y);
        float s = (samplePrev(oldU + x).r + samplePrev(oldU - x).r
                 + samplePrev(oldU + y).r + samplePrev(oldU - y).r) * 0.5 - c.g;
        s = mix(s, c.r, 0.012) * 0.989;

        for (int i = 0; i < 8; i++) {
          vec2 d = (v_uv - u_dr[i].xy) / u_dr[i].w;
          s -= u_dr[i].z * exp(-dot(d, d));
        }

        // 島嶼岸邊停波遮罩
        vec2 wp = u_pondNew.xy + (v_uv - 0.5) * u_pondNew.z;
        vec2 muv = (wp - u_maskBounds.xy) / u_maskBounds.zw;
        float water = 1.0;
        if (all(greaterThan(muv, vec2(0.0))) && all(lessThan(muv, vec2(1.0)))) {
          water = texture(u_landMask, muv).r;
        }

        vec2 b = min(v_uv, 1.0 - v_uv);
        float edge = smoothstep(0.0, 0.06, min(b.x, b.y));
        float m = edge * water;
        s = clamp(s * m, -0.8, 0.8);
        o = vec4(s, c.r * m, 0.0, 1.0);
      }`
    );

    // 3. 合併網格 161 座島嶼 shader（1 次 draw call，每島獨立狀態透過 256×1 狀態貼圖讀取）
    this.pIsland = link(
      `#version 300 es
      layout(location = 0) in vec3 a_pos;
      layout(location = 1) in vec3 a_norm;
      layout(location = 2) in vec4 a_meta; // x=islIdx, y=isLife, z=activity, w=isMain
      uniform mat4 u_VP;
      uniform sampler2D u_state;
      out vec3 v_w;
      out vec3 v_n;
      out float v_h;
      out vec4 v_st;   // R=lit, G=dim, B=accent, A=isLife
      out vec2 v_misc; // x=activity, y=isMain
      void main() {
        int idx = int(a_meta.x + 0.5);
        vec4 st = texelFetch(u_state, ivec2(idx, 0), 0);
        v_w = a_pos;
        v_n = a_norm;
        v_h = a_pos.y;
        v_st = vec4(st.r, st.g, st.b, a_meta.y);
        v_misc = vec2(a_meta.z, a_meta.w);
        gl_Position = u_VP * vec4(a_pos, 1.0);
      }`,
      GLSL_COMMON + `
      in vec3 v_w;
      in vec3 v_n;
      in float v_h;
      in vec4 v_st;
      in vec2 v_misc;
      uniform sampler2D u_tex;
      uniform vec3 u_cam;
      uniform float u_t;
      out vec4 o;
      void main() {
        float D = length(u_cam - v_w);
        vec3 V = (u_cam - v_w) / max(D, 0.001);

        float u_lit = v_st.r;
        float u_dim = v_st.g;
        float u_accent = v_st.b;
        float u_life = v_st.a;
        float u_activity = v_misc.x;
        float u_isMain = v_misc.y;

        vec4 rk1 = texture(u_tex, v_w.xz * 0.24 + v_w.y * 0.14);
        vec4 rk2 = texture(u_tex, v_w.xz * 0.68 - v_w.y * 0.22);
        float grain = rk1.r * 0.62 + rk2.a * 0.38;
        vec2 bump = ((rk1.gb - 0.5) * 0.65 + (rk2.gb - 0.5) * 0.55) * exp(-D * 0.015);
        vec3 N = normalize(normalize(v_n) + vec3(-bump.x, 0.0, -bump.y) * 1.1);

        float ndl = max(dot(N, SUN_DIR), 0.0);
        float ndv = max(dot(N, V), 0.0);
        vec3 H = normalize(V + SUN_DIR);
        float spec = pow(max(dot(N, H), 0.0), 42.0) * 0.28;
        float rim = pow(1.0 - ndv, 3.4);

        float hi = smoothstep(0.03, mix(0.65, 1.45, u_isMain), v_h);
        vec3 rockDark = u_life > 0.5 ? vec3(0.010, 0.016, 0.023) : vec3(0.012, 0.016, 0.021);
        vec3 rockMid  = u_life > 0.5 ? vec3(0.022, 0.029, 0.038) : vec3(0.026, 0.029, 0.034);
        vec3 rockHigh = vec3(0.046, 0.041, 0.038);
        vec3 base = mix(rockDark, rockMid, smoothstep(0.0, 0.48, hi));
        base = mix(base, rockHigh, smoothstep(0.45, 1.0, hi));
        base *= (0.58 + 0.78 * grain);

        vec3 col = base * (0.26 + 0.52 * max(N.y, 0.0))
          + vec3(0.006, 0.012, 0.019) * (1.0 - ndl) * 0.65
          + vec3(0.44, 0.24, 0.11) * pow(ndl, 1.42) * (0.40 + 0.60 * hi) * (0.65 + 0.55 * grain)
          + vec3(1.0, 0.68, 0.36) * spec * smoothstep(0.05, 0.45, ndl) * 0.35;

        float toSun = pow(max(dot(-V, SUN_DIR), 0.0), 2.4);
        col += mix(vec3(0.018, 0.036, 0.052), vec3(0.85, 0.46, 0.20) * 0.55, toSun) * rim * 0.34;

        // 極淡等高線
        float yBand = v_h * mix(7.5, 4.5, u_isMain);
        float fw = max(fwidth(yBand), 0.001);
        float cLine = (1.0 - smoothstep(0.0, 1.2, abs(fract(yBand - 0.5) - 0.5) / fw)) * smoothstep(0.65, 0.14, fw);
        vec3 cCol = mix(vec3(0.14, 0.20, 0.24), vec3(0.88, 0.58, 0.30), u_lit * 0.65 + 0.25 * hi);
        col += cCol * cLine * (0.045 + 0.070 * u_lit) * (0.35 + 0.65 * ndl) * exp(-D * 0.011);

        // 近期有動靜／焦點／搜尋／航程高亮
        col += vec3(0.10, 0.055, 0.022) * u_activity * smoothstep(0.22, 1.0, hi) * (0.35 + 0.65 * ndl) * 0.45;
        if (u_lit > 0.01) {
          col += vec3(0.24, 0.14, 0.058) * u_lit * (0.38 * rim + 0.48 * pow(ndl, 1.25) * hi + 0.12 * hi);
        }
        if (u_accent > 0.01) {
          col += vec3(0.14, 0.30, 0.36) * u_accent * (0.45 * rim + 0.20 * hi);
        }

        // 岸邊一道極細淡白浪線
        float shoreLine = exp(-pow((v_h - 0.018) * 32.0, 2.0)) * (0.45 + 0.55 * rk2.a);
        col += vec3(0.34, 0.38, 0.40) * shoreLine * 0.28 * smoothstep(130.0, 22.0, D);

        col *= mix(1.0, 0.34, u_dim);
        float fog = 1.0 - exp(-D * D * ${(0.000018 / (SPREAD * SPREAD)).toFixed(9)});
        col = mix(col, hazeCol(-V), clamp(fog + u_dim * 0.22, 0.0, 1.0));
        o = vec4(tonemap(col, gl_FragCoord.xy, u_t), 1.0);
      }`
    );

    // 4. Instanced 結構物（燈塔／碼頭，共享同一簡潔 shader）
    this.pProp = link(
      `#version 300 es
      layout(location = 0) in vec3 a_pos;
      layout(location = 1) in vec3 a_norm;
      layout(location = 2) in float a_mat;
      layout(location = 3) in vec4 i_posYaw; // xyz=worldPos, w=yaw
      layout(location = 4) in vec2 i_meta;   // x=scale, y=kind (0=lighthouse, 1=pier)
      uniform mat4 u_VP;
      out vec3 v_w;
      out vec3 v_n;
      out float v_mat;
      out float v_kind;
      void main() {
        float cs = cos(i_posYaw.w), sn = sin(i_posYaw.w);
        vec3 p = a_pos * i_meta.x;
        vec3 rp = vec3(p.x * cs - p.z * sn, p.y, p.x * sn + p.z * cs);
        vec3 rn = vec3(a_norm.x * cs - a_norm.z * sn, a_norm.y, a_norm.x * sn + a_norm.z * cs);
        v_w = rp + i_posYaw.xyz;
        v_n = rn;
        v_mat = a_mat;
        v_kind = i_meta.y;
        gl_Position = u_VP * vec4(v_w, 1.0);
      }`,
      GLSL_COMMON + `
      in vec3 v_w;
      in vec3 v_n;
      in float v_mat;
      in float v_kind;
      uniform vec3 u_cam;
      uniform float u_t;
      out vec4 o;
      void main() {
        float D = length(u_cam - v_w);
        vec3 V = (u_cam - v_w) / max(D, 0.001);
        vec3 N = normalize(v_n);
        float ndl = max(dot(N, SUN_DIR), 0.0);
        float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5);
        vec3 col;
        if (v_mat > 1.5) {
          // 發光燈室（燈塔暖金／碼頭青藍）
          float pulse = 0.85 + 0.15 * sin(u_t * 2.2 + v_w.x * 0.5);
          vec3 glow = v_kind > 0.5 ? vec3(0.50, 0.90, 1.0) : vec3(1.0, 0.84, 0.52);
          col = glow * 1.9 * pulse;
        } else if (v_mat > 0.5) {
          // 屋頂／棧橋木板
          vec3 wood = v_kind > 0.5 ? vec3(0.08, 0.06, 0.045) : vec3(0.09, 0.045, 0.035);
          col = wood * (0.45 + 0.55 * max(N.y, 0.0) + 1.2 * ndl) + vec3(0.35, 0.24, 0.14) * rim * 0.35;
        } else {
          // 燈塔石白塔身／碼頭石柱
          vec3 stone = v_kind > 0.5 ? vec3(0.045, 0.055, 0.065) : vec3(0.18, 0.19, 0.21);
          col = stone * (0.40 + 0.55 * max(N.y, 0.0) + 1.3 * ndl) + vec3(0.55, 0.44, 0.30) * rim * 0.3;
        }
        float fog = 1.0 - exp(-D * D * ${(0.000018 / (SPREAD * SPREAD)).toFixed(9)});
        col = mix(col, hazeCol(-V), clamp(fog, 0.0, 1.0));
        o = vec4(tonemap(col, gl_FragCoord.xy, u_t), 1.0);
      }`
    );

    // 5. Instanced 95 艘 3D 船（船身＋白帆＋亮燈船艙＋轉彎側傾）
    this.pShip = link(
      `#version 300 es
      layout(location = 0) in vec3 a_pos;
      layout(location = 1) in vec3 a_norm;
      layout(location = 2) in float a_mat; // 0=hull, 1=sail, 2=cabin lantern
      layout(location = 3) in vec4 i_posYaw; // xyz=pos, w=yaw
      layout(location = 4) in vec4 i_rotSc;  // x=roll, y=pitch, z=scale, w=litLevel
      layout(location = 5) in vec2 i_hiSel;  // x=selected, y=highlight (-1 dim, 0 norm, 1 match)
      uniform mat4 u_VP;
      out vec3 v_w;
      out vec3 v_n;
      out float v_mat;
      out vec3 v_st; // x=lit, y=selected, z=highlight
      void main() {
        float sc = i_rotSc.z;
        vec3 p = a_pos * sc;
        vec3 n = a_norm;

        // 轉彎側傾 (roll around local Z)
        float cr = cos(i_rotSc.x), sr = sin(i_rotSc.x);
        p = vec3(p.x * cr - p.y * sr, p.x * sr + p.y * cr, p.z);
        n = vec3(n.x * cr - n.y * sr, n.x * sr + n.y * cr, n.z);

        // 浪頭俯仰 (pitch around local X)
        float cp = cos(i_rotSc.y), sp = sin(i_rotSc.y);
        p = vec3(p.x, p.y * cp - p.z * sp, p.y * sp + p.z * cp);
        n = vec3(n.x, n.y * cp - n.z * sp, n.y * sp + n.z * cp);

        // 船首航向 (yaw around Y, local +Z = forward)
        float cy = cos(i_posYaw.w), sy = sin(i_posYaw.w);
        vec3 rp = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
        vec3 rn = vec3(n.x * cy + n.z * sy, n.y, -n.x * sy + n.z * cy);

        v_w = rp + i_posYaw.xyz;
        v_n = normalize(rn);
        v_mat = a_mat;
        v_st = vec3(i_rotSc.w, i_hiSel.x, i_hiSel.y);
        gl_Position = u_VP * vec4(v_w, 1.0);
      }`,
      GLSL_COMMON + `
      in vec3 v_w;
      in vec3 v_n;
      in float v_mat;
      in vec3 v_st;
      uniform vec3 u_cam;
      uniform float u_t;
      out vec4 o;
      void main() {
        float D = length(u_cam - v_w);
        vec3 V = (u_cam - v_w) / max(D, 0.001);
        vec3 N = normalize(v_n);
        float ndl = max(dot(N, SUN_DIR), 0.0);
        float rim = pow(1.0 - max(dot(N, V), 0.0), 2.4);

        float lit = v_st.x;
        float sel = v_st.y;
        float hi  = v_st.z;

        vec3 col;
        if (v_mat > 1.5) {
          // 船艙燈火：近 30 天亮暖金，選中溫潤發光不爆白，超過 180 天暗
          float glow = max(lit, max(sel, max(hi, 0.0)));
          col = mix(vec3(0.02, 0.03, 0.045), vec3(0.95, 0.66, 0.30) * (0.95 + 0.45 * sel), glow);
        } else if (v_mat > 0.5) {
          // 船帆：暖象牙金帆布帶立體受光與暗面層次（滑過時亮起不爆白）
          float hiPos = max(hi, 0.0);
          vec3 sailLit = vec3(0.24, 0.21, 0.17) + vec3(0.14, 0.11, 0.06) * hiPos;
          vec3 sailDim = vec3(0.055, 0.075, 0.105);
          vec3 sailCol = mix(sailDim, sailLit, max(lit * 0.85, max(sel * 0.92, hiPos)));
          col = sailCol * (0.42 + 0.48 * max(abs(N.y), 0.18) + 1.05 * ndl)
              + vec3(0.98, 0.76, 0.42) * rim * (0.18 + 0.32 * sel + 0.38 * hiPos)
              + vec3(0.18, 0.13, 0.06) * hiPos;
        } else {
          // 船身深木色
          vec3 hull = mix(vec3(0.032, 0.042, 0.056), vec3(0.11, 0.075, 0.052), max(lit * 0.7, sel));
          col = hull * (0.45 + 0.55 * max(N.y, 0.0) + 1.15 * ndl)
              + vec3(1.0, 0.72, 0.38) * rim * (0.18 + 0.38 * sel);
        }

        if (hi < -0.5) {
          col *= 0.28;
        }
        float fog = 1.0 - exp(-D * D * ${(0.000018 / (SPREAD * SPREAD)).toFixed(9)});
        col = mix(col, hazeCol(-V), clamp(fog, 0.0, 1.0));
        o = vec4(tonemap(col, gl_FragCoord.xy, u_t), 1.0);
      }`
    );

    // 6. 3D 航道／航跡／船首浪絲帶（連續平滑轉角＋螢幕像素寬度上限，近鏡絕不變粗柱）
    this.pRibbon = link(
      `#version 300 es
      layout(location = 0) in vec3 a_pos;
      layout(location = 1) in vec2 a_miter;  // XZ 轉角平分向量
      layout(location = 2) in vec2 a_width;  // x=帶正負世界半寬, y=螢幕像素半寬上限(CSS px)
      layout(location = 3) in vec2 a_uv;     // x=distanceAlong, y=-1..1 across
      layout(location = 4) in vec4 a_col;
      layout(location = 5) in vec2 a_mode;   // x=pulse(0/1), y=dashFreq(0=solid, >0=dashed)
      uniform mat4 u_VP;
      uniform vec2 u_res;
      uniform float u_tanHalfFov;
      out vec2 v_uv;
      out vec4 v_col;
      out vec2 v_mode;
      void main() {
        v_uv = a_uv;
        v_col = a_col;
        v_mode = a_mode;
        float mLen = max(length(a_miter), 0.0001);
        vec2 mDir = a_miter / mLen;
        vec3 unitOff = vec3(mDir.x, 0.0, mDir.y) * a_width.x;
        vec4 clipC = u_VP * vec4(a_pos, 1.0);
        vec4 clipO = u_VP * vec4(a_pos + unitOff, 1.0);
        float pxLen;
        if (clipC.w > 0.4 && clipO.w > 0.4) {
          vec2 d = (clipO.xy / clipO.w - clipC.xy / clipC.w) * 0.5 * u_res;
          pxLen = length(d);
        } else {
          float pxPerWorld = (0.5 * u_res.y) / (max(u_tanHalfFov, 0.1) * max(clipC.w, 0.4));
          pxLen = abs(a_width.x) * pxPerWorld;
        }
        float maxPx = a_width.y;
        float minPx = 0.72;
        float scale = 1.0;
        if (maxPx > 0.0 && pxLen > maxPx && pxLen > 0.0001) {
          scale = maxPx / pxLen;
        } else if (pxLen < minPx && pxLen > 0.0001) {
          scale = minPx / pxLen;
        }
        vec3 finalPos = a_pos + vec3(a_miter.x, 0.0, a_miter.y) * (a_width.x * scale);
        gl_Position = u_VP * vec4(finalPos, 1.0);
      }`,
      `#version 300 es
      precision highp float;
      in vec2 v_uv;
      in vec4 v_col;
      in vec2 v_mode;
      uniform float u_t;
      uniform float u_reduced;
      out vec4 o;
      void main() {
        float edge = exp(-v_uv.y * v_uv.y * 5.2);
        float core = exp(-v_uv.y * v_uv.y * 26.0);
        float a = (edge * 0.42 + core * 0.86) * v_col.a;
        vec3 col = v_col.rgb * (0.88 + core * 0.52);

        if (v_mode.y > 0.01) {
          // 虛線：未走到或預定航跡
          float ph = fract(v_uv.x * v_mode.y - (u_reduced < 0.5 ? u_t * 0.35 : 0.0));
          float dash = smoothstep(0.05, 0.14, ph) * (1.0 - smoothstep(0.52, 0.62, ph));
          a *= dash;
        } else if (v_mode.x > 0.5 && u_reduced < 0.5) {
          // 已走過發光流光
          float p1 = fract(v_uv.x * 0.14 - u_t * 0.38);
          float g1 = exp(-pow(min(p1, 1.0 - p1) * 14.0, 2.0));
          col += vec3(1.0, 0.92, 0.74) * g1 * core * 1.25;
          a = clamp(a + g1 * core * 0.55 * v_col.a, 0.0, 1.0);
        }
        if (a < 0.004) discard;
        o = vec4(col * a, a);
      }`
    );

    // 7. 3D 燈火與光暈點
    this.pLight = link(
      `#version 300 es
      layout(location = 0) in vec3 a_pos;
      layout(location = 1) in float a_size;
      layout(location = 2) in vec4 a_col;
      uniform mat4 u_VP;
      uniform float u_h;
      uniform float u_dpr;
      out vec4 v_col;
      void main() {
        vec4 clip = u_VP * vec4(a_pos, 1.0);
        gl_Position = clip;
        float w = max(clip.w, 0.5);
        gl_PointSize = clamp((a_size * u_h * 0.022 / w) * u_dpr, 2.5, 42.0 * u_dpr);
        v_col = a_col;
      }`,
      `#version 300 es
      precision highp float;
      in vec4 v_col;
      out vec4 o;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float core = exp(-d * d * 14.0);
        float halo = exp(-d * d * 2.8) * 0.38;
        float k = (core + halo) * v_col.a;
        o = vec4(v_col.rgb * (1.0 + core * 0.9) * k, k);
      }`
    );

    // 8. 柔邊暗角壓暗（無框線、無卡片，讓海面浮字與時間尺永遠清晰可讀）
    this.pScrim = link(
      `#version 300 es
      out vec2 v_uv;
      void main() {
        vec2 q = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        v_uv = q;
        gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0);
      }`,
      `#version 300 es
      precision highp float;
      in vec2 v_uv;
      uniform vec2 u_res;
      uniform vec4 u_rightRect;
      uniform vec4 u_leftRect;
      uniform float u_soft;
      uniform float u_botH;
      out vec4 o;
      void main() {
        float pyFromTop = (1.0 - v_uv.y) * u_res.y;
        float pyFromBot = v_uv.y * u_res.y;
        float px = v_uv.x * u_res.x;

        vec2 tl = vec2(px / 480.0, pyFromTop / 170.0);
        float topLeft = exp(-dot(tl, tl) * 1.1) * 0.56;
        float botBar = smoothstep(u_botH, 0.0, pyFromBot) * 0.72;
        float a = max(topLeft, botBar);

        if (u_rightRect.z > u_rightRect.x) {
          vec2 c = (u_rightRect.xy + u_rightRect.zw) * 0.5;
          vec2 he = (u_rightRect.zw - u_rightRect.xy) * 0.5 + vec2(18.0, 14.0);
          vec2 d = max(abs(vec2(px, pyFromTop) - c) - he, vec2(0.0));
          float m = exp(-dot(d, d) / (110.0 * 110.0));
          a = max(a, m * u_soft);
        }
        if (u_leftRect.z > u_leftRect.x) {
          vec2 c = (u_leftRect.xy + u_leftRect.zw) * 0.5;
          vec2 he = (u_leftRect.zw - u_leftRect.xy) * 0.5 + vec2(16.0, 14.0);
          vec2 d = max(abs(vec2(px, pyFromTop) - c) - he, vec2(0.0));
          float m = exp(-dot(d, d) / (95.0 * 95.0));
          a = max(a, m * 0.78);
        }

        o = vec4(vec3(0.014, 0.038, 0.070), clamp(a, 0.0, 0.88));
      }`
    );

    this.vaoEmpty = gl.createVertexArray();
    this._buildSeaMesh();
    this._buildPropMeshes();
    this._buildShipMesh();

    // 靜態水道 VBO
    this.vaoStaticChan = gl.createVertexArray();
    this.bufStaticChan = gl.createBuffer();
    gl.bindVertexArray(this.vaoStaticChan);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufStaticChan);
    this._setupRibbonAttribs(gl);

    // 動態航跡＋船首浪 VBO
    this.vaoDynRibbon = gl.createVertexArray();
    this.bufDynRibbon = gl.createBuffer();
    gl.bindVertexArray(this.vaoDynRibbon);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufDynRibbon);
    this._setupRibbonAttribs(gl);

    // 燈火 VBO
    this.vaoLight = gl.createVertexArray();
    this.bufLight = gl.createBuffer();
    gl.bindVertexArray(this.vaoLight);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufLight);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);

    gl.bindVertexArray(null);
  }

  _setupRibbonAttribs(gl) {
    // 15 floats = 60 bytes: pos(3), miter(2), width(2), uv(2), col(4), mode(2)
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 60, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 60, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 60, 20);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 60, 28);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 60, 36);
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 2, gl.FLOAT, false, 60, 52);
  }

  // 連續平滑絲帶建構器（共用頂點＋轉角平分／急彎平滑收角，絕無缺口、小黑線或粗細突變）
  // 轉角改圓：只動轉角附近一小段，不會偏離航線碰到島
  _roundCorners(pts, reach = 0.55) {
    if (!pts || pts.length < 3) return pts;
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i], c = pts[i + 1];
      const l0 = Math.hypot(b[0] - a[0], b[2] - a[2]), l1 = Math.hypot(c[0] - b[0], c[2] - b[2]);
      if (l0 < 1e-4 || l1 < 1e-4) continue;
      const cos = ((b[0] - a[0]) * (c[0] - b[0]) + (b[2] - a[2]) * (c[2] - b[2])) / (l0 * l1);
      if (cos > 0.985) { out.push(b); continue; }
      const k0 = Math.min(reach, l0 * 0.48) / l0, k1 = Math.min(reach, l1 * 0.48) / l1;
      const p = [mix(b[0], a[0], k0), b[1], mix(b[2], a[2], k0)], q = [mix(b[0], c[0], k1), b[1], mix(b[2], c[2], k1)];
      for (let n = 0; n <= 6; n++) {
        const t = n / 6, u = 1 - t;
        out.push([u * u * p[0] + 2 * u * t * b[0] + t * t * q[0], b[1], u * u * p[2] + 2 * u * t * b[2] + t * t * q[2]]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  _appendRibbon(out, pts, halfW, maxHalfPx, colOrFn, pulse = 0, dash = 0, closed = false) {
    if (!pts || pts.length < 2) return;
    maxHalfPx *= (this.dpr || 1) * 1.7;
    // 過濾極近重複點避免切線退化
    const clean = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i], prev = clean[clean.length - 1];
      if (Math.hypot(p[0] - prev[0], p[2] - prev[2]) > 0.004) {
        clean.push(p);
      }
    }
    if (clean.length < 2) return;
    if (closed) {
      const f = clean[0], l = clean[clean.length - 1];
      if (Math.hypot(f[0] - l[0], f[2] - l[2]) < 0.004) clean.pop();
      if (clean.length < 3) return;
    }

    const M = clean.length;
    const isFn = typeof colOrFn === 'function';
    const segCount = closed ? M : M - 1;
    const tx = new Float64Array(segCount);
    const tz = new Float64Array(segCount);
    const nx = new Float64Array(segCount);
    const nz = new Float64Array(segCount);
    const cumU = new Float64Array(M + (closed ? 1 : 0));

    for (let i = 0; i < segCount; i++) {
      const a = clean[i], b = clean[(i + 1) % M];
      const dx = b[0] - a[0], dz = b[2] - a[2];
      const len = Math.hypot(dx, dz) || 1;
      tx[i] = dx / len;
      tz[i] = dz / len;
      nx[i] = -tz[i];
      nz[i] = tx[i];
      cumU[i + 1] = cumU[i] + len;
    }

    // 每個橫截面：{ p, mlx, mlz, mrx, mrz, u, col }
    const slices = [];
    const totalPts = closed ? M + 1 : M;

    const pushSlice = (p, mlx, mlz, mrx, mrz, u, col) => {
      slices.push({ p, mlx, mlz, mrx, mrz, u, col });
    };

    for (let idx = 0; idx < totalPts; idx++) {
      const i = idx % M;
      const p = clean[i];
      const u = cumU[idx];
      const col = isFn ? colOrFn(idx, totalPts - 1, u) : colOrFn;

      if (!closed && idx === 0) {
        pushSlice(p, nx[0], nz[0], nx[0], nz[0], u, col);
      } else if (!closed && idx === M - 1) {
        pushSlice(p, nx[M - 2], nz[M - 2], nx[M - 2], nz[M - 2], u, col);
      } else {
        const s0 = (i - 1 + segCount) % segCount;
        const s1 = i % segCount;
        const n0x = nx[s0], n0z = nz[s0];
        const n1x = nx[s1], n1z = nz[s1];
        const cosA = tx[s0] * tx[s1] + tz[s0] * tz[s1];

        if (cosA >= -0.15) {
          // 順暢轉角：連續共用平分向量（零缺口、零重疊過曝）
          let mx = n0x + n1x, mz = n0z + n1z;
          const ml = Math.hypot(mx, mz);
          if (ml > 1e-4) {
            mx /= ml; mz /= ml;
            const denom = Math.max(mx * n1x + mz * n1z, 0.52);
            const ms = Math.min(1 / denom, 1.75);
            pushSlice(p, mx * ms, mz * ms, mx * ms, mz * ms, u, col);
          } else {
            pushSlice(p, n1x, n1z, n1x, n1z, u, col);
          }
        } else {
          // 急折回頭彎：外側平滑補接、內側收至中心點，無裂縫無穿插
          const cross = tx[s0] * tz[s1] - tz[s0] * tx[s1];
          // cross > 0 代表左轉（右邊是外側），cross < 0 代表右轉（左邊是外側）
          const a0 = Math.atan2(n0z, n0x);
          const a1 = Math.atan2(n1z, n1x);
          const da = angleDiff(a0, a1);
          const midA = a0 + da * 0.5;
          const midX = Math.cos(midA), midZ = Math.sin(midA);
          if (cross >= 0) {
            pushSlice(p, n0x, n0z, n0x, n0z, u, col);
            pushSlice(p, 0, 0, midX, midZ, u, col);
            pushSlice(p, n1x, n1z, n1x, n1z, u, col);
          } else {
            pushSlice(p, n0x, n0z, n0x, n0z, u, col);
            pushSlice(p, midX, midZ, 0, 0, u, col);
            pushSlice(p, n1x, n1z, n1x, n1z, u, col);
          }
        }
      }
    }

    const pushVert = (p, mx, mz, signedHW, u, v, col) => {
      out.push(
        p[0], p[1], p[2],
        mx, mz,
        signedHW, maxHalfPx,
        u, v,
        col[0], col[1], col[2], col[3],
        pulse, dash
      );
    };

    for (let i = 0; i < slices.length - 1; i++) {
      const a = slices[i], b = slices[i + 1];
      // 兩個三角形連成無縫連續帶
      pushVert(a.p, a.mlx, a.mlz, -halfW, a.u, -1, a.col);
      pushVert(a.p, a.mrx, a.mrz,  halfW, a.u,  1, a.col);
      pushVert(b.p, b.mlx, b.mlz, -halfW, b.u, -1, b.col);

      pushVert(b.p, b.mlx, b.mlz, -halfW, b.u, -1, b.col);
      pushVert(a.p, a.mrx, a.mrz,  halfW, a.u,  1, a.col);
      pushVert(b.p, b.mrx, b.mrz,  halfW, b.u,  1, b.col);
    }
  }

  _buildSeaMesh() {
    const gl = this.gl;
    const N = 80;
    const verts = new Float32Array((N + 1) * (N + 1) * 2);
    const stretch = (q) => q * (52 * SPREAD + Math.pow(Math.abs(q), 3.4) * 520 * SPREAD);
    let p = 0;
    for (let j = 0; j <= N; j++) {
      const qz = (j / N) * 2 - 1;
      const z = stretch(qz);
      for (let i = 0; i <= N; i++) {
        const qx = (i / N) * 2 - 1;
        verts[p++] = stretch(qx);
        verts[p++] = z;
      }
    }
    const idx = new Uint32Array(N * N * 6);
    let k = 0;
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i;
        const b = a + N + 1;
        idx[k++] = a; idx[k++] = b; idx[k++] = a + 1;
        idx[k++] = a + 1; idx[k++] = b; idx[k++] = b + 1;
      }
    }
    this.seaIdxCount = idx.length;
    this.vaoSea = gl.createVertexArray();
    gl.bindVertexArray(this.vaoSea);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  // 建立 Instanced 燈塔與碼頭幾何
  _buildPropMeshes() {
    const gl = this.gl;
    const makeFrustum = (verts, idx, y0, r0, y1, r1, mat, segs = 12) => {
      const base = verts.length / 7;
      const dy = y1 - y0, dr = r0 - r1;
      const nl = Math.hypot(dy, dr) || 1;
      const ny = dr / nl, nr = dy / nl;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const cs = Math.cos(a), sn = Math.sin(a);
        verts.push(cs * r0, y0, sn * r0, cs * nr, ny, sn * nr, mat);
        verts.push(cs * r1, y1, sn * r1, cs * nr, ny, sn * nr, mat);
      }
      for (let i = 0; i < segs; i++) {
        const a = base + i * 2;
        idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    };
    const addBox = (verts, idx, x0, y0, z0, x1, y1, z1, mat) => {
      const faces = [
        { n: [0, 1, 0], pts: [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]] },
        { n: [0, 0, 1], pts: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] },
        { n: [0, 0, -1], pts: [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]] },
        { n: [1, 0, 0], pts: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]] },
        { n: [-1, 0, 0], pts: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]] },
      ];
      for (const f of faces) {
        const base = verts.length / 7;
        for (const p of f.pts) verts.push(p[0], p[1], p[2], f.n[0], f.n[1], f.n[2], mat);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    };

    // 1. 燈塔網格（基座＋錐塔＋觀景台＋發光燈室＋尖帽頂）
    const lhV = [], lhI = [];
    makeFrustum(lhV, lhI, 0.0, 0.24, 0.12, 0.21, 0.0);
    makeFrustum(lhV, lhI, 0.12, 0.19, 0.72, 0.12, 0.0);
    makeFrustum(lhV, lhI, 0.70, 0.16, 0.76, 0.16, 1.0);
    makeFrustum(lhV, lhI, 0.76, 0.11, 0.94, 0.11, 2.0);
    makeFrustum(lhV, lhI, 0.94, 0.14, 1.08, 0.01, 1.0);
    this.lhIdxCount = lhI.length;

    this.vaoLighthouse = gl.createVertexArray();
    gl.bindVertexArray(this.vaoLighthouse);
    const lvb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, lvb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lhV), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
    const lib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(lhI), gl.STATIC_DRAW);
    this.bufLhInst = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufLhInst);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 24, 0); gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 24, 16); gl.vertexAttribDivisor(4, 1);

    // 2. 碼頭網格（沿 +X 伸出之木棧橋＋支柱＋末端碼頭燈柱）
    const prV = [], prI = [];
    addBox(prV, prI, -0.05, 0.10, -0.16, 0.85, 0.17, 0.16, 1.0); // 主棧橋
    addBox(prV, prI, 0.65, 0.10, -0.28, 0.88, 0.17, 0.28, 1.0);  // T 字末端
    for (const px of [0.12, 0.44, 0.76]) {
      for (const pz of [-0.13, 0.13]) {
        addBox(prV, prI, px - 0.03, -0.22, pz - 0.03, px + 0.03, 0.22, pz + 0.03, 0.0);
      }
    }
    addBox(prV, prI, 0.74, 0.17, -0.03, 0.80, 0.42, 0.03, 0.0); // 燈柱
    addBox(prV, prI, 0.72, 0.42, -0.05, 0.82, 0.52, 0.05, 2.0); // 碼頭青燈
    this.pierIdxCount = prI.length;

    this.vaoPier = gl.createVertexArray();
    gl.bindVertexArray(this.vaoPier);
    const pvb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pvb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(prV), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
    const pib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(prI), gl.STATIC_DRAW);
    this.bufPierInst = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufPierInst);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 24, 0); gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 24, 16); gl.vertexAttribDivisor(4, 1);

    gl.bindVertexArray(null);
  }

  // 建立 3D 帆船網格（船首朝 +Z，簡潔有雕塑感）
  _buildShipMesh() {
    const gl = this.gl;
    const verts = [];
    const idx = [];
    const pushTri = (a, b, c, mat) => {
      const ab = sub3(b, a), ac = sub3(c, a);
      const n = norm3(cross3(ab, ac));
      const base = verts.length / 7;
      verts.push(a[0], a[1], a[2], n[0], n[1], n[2], mat);
      verts.push(b[0], b[1], b[2], n[0], n[1], n[2], mat);
      verts.push(c[0], c[1], c[2], n[0], n[1], n[2], mat);
      idx.push(base, base + 1, base + 2);
    };
    const pushQuad = (a, b, c, d, mat) => {
      pushTri(a, b, c, mat);
      pushTri(a, c, d, mat);
    };

    // 船身輪廓（+Z 尖船頭，-Z 船尾）
    const bowT = [0, 0.16, 0.56];
    const bowB = [0, -0.04, 0.42];
    const midLT = [-0.18, 0.14, 0.04], midRT = [0.18, 0.14, 0.04];
    const midLB = [-0.12, -0.04, 0.02], midRB = [0.12, -0.04, 0.02];
    const stnLT = [-0.14, 0.16, -0.44], stnRT = [0.14, 0.16, -0.44];
    const stnLB = [-0.09, -0.03, -0.38], stnRB = [0.09, -0.03, -0.38];

    // 船舷左右與船尾、甲板
    pushQuad(bowT, midRT, midRB, bowB, 0);
    pushQuad(midRT, stnRT, stnRB, midRB, 0);
    pushQuad(midLT, bowT, bowB, midLB, 0);
    pushQuad(stnLT, midLT, midLB, stnLB, 0);
    pushQuad(stnRT, stnLT, stnLB, stnRB, 0);
    pushTri(bowT, midLT, midRT, 0);
    pushQuad(midLT, stnLT, stnRT, midRT, 0);

    // 船艙（mat=2：近 30 天亮暖金光）
    const cL = -0.09, cR = 0.09, cB = 0.14, cT = 0.26, cZ0 = -0.30, cZ1 = -0.02;
    pushQuad([cL, cT, cZ1], [cL, cT, cZ0], [cR, cT, cZ0], [cR, cT, cZ1], 2);
    pushQuad([cR, cB, cZ1], [cR, cB, cZ0], [cR, cT, cZ0], [cR, cT, cZ1], 2);
    pushQuad([cL, cB, cZ0], [cL, cB, cZ1], [cL, cT, cZ1], [cL, cT, cZ0], 2);
    pushQuad([cL, cB, cZ1], [cR, cB, cZ1], [cR, cT, cZ1], [cL, cT, cZ1], 2);
    pushQuad([cR, cB, cZ0], [cL, cB, cZ0], [cL, cT, cZ0], [cR, cT, cZ0], 2);

    // 桅杆
    pushQuad([-0.018, 0.14, 0.08], [0.018, 0.14, 0.08], [0.014, 0.92, 0.08], [-0.014, 0.92, 0.08], 0);

    // 主帆與前帆（雙面略微鼓風）
    const mTop = [0.0, 0.90, 0.07];
    const mBot = [0.0, 0.25, 0.06];
    const mAft = [0.06, 0.28, -0.34];
    pushTri(mTop, mBot, mAft, 1);
    pushTri(mTop, mAft, mBot, 1);

    const jTop = [0.0, 0.80, 0.10];
    const jBot = [0.0, 0.23, 0.11];
    const jFwd = [-0.04, 0.22, 0.48];
    pushTri(jTop, jFwd, jBot, 1);
    pushTri(jTop, jBot, jFwd, 1);

    this.shipIdxCount = idx.length;
    this.vaoShip = gl.createVertexArray();
    gl.bindVertexArray(this.vaoShip);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);

    // 實例緩衝：每艘船 10 floats = 40 bytes (posYaw[4], rotSc[4], hiSel[2])
    this.bufShipInst = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufShipInst);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 40, 0); gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 40, 16); gl.vertexAttribDivisor(4, 1);
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 2, gl.FLOAT, false, 40, 32); gl.vertexAttribDivisor(5, 1);
    gl.bindVertexArray(null);
  }

  // ── 注入整個群島世界（預烘合併全部 161 座島網格、燈塔、碼頭、水道與 95 艘船） ──
  setArchipelago(arch) {
    this.arch = arch;
    if (!this.gl) return;
    const gl = this.gl;

    // 1. 合併全部島嶼地形為單一靜態 VBO + Uint32 IBO（1 次 draw call！）
    let totalVerts = 0;
    let totalIdx = 0;
    for (const isl of arch.islands) {
      const N = isl.isMain ? 52 : 16;
      totalVerts += (N + 1) * (N + 1);
      totalIdx += N * N * 6;
    }

    const verts = new Float32Array(totalVerts * 10);
    const indices = new Uint32Array(totalIdx);
    let vp = 0;
    let ip = 0;
    let vBase = 0;

    for (const isl of arch.islands) {
      const N = isl.isMain ? 52 : 16;
      const eps = 0.032;
      const scaleXZ = isl.spanXZ / LAND_R;
      const isLife = isl.area === 'life' ? 1.0 : 0.0;
      const isMain = isl.isMain ? 1.0 : 0.0;

      for (let j = 0; j <= N; j++) {
        const lz = ((j / N) * 2 - 1) * LAND_R;
        for (let i = 0; i <= N; i++) {
          const lx = ((i / N) * 2 - 1) * LAND_R;
          const y0 = landAt(isl.terrainKind, isl.seed, lx, lz) * isl.height;
          const yx = landAt(isl.terrainKind, isl.seed, lx + eps, lz) * isl.height;
          const yz = landAt(isl.terrainKind, isl.seed, lx, lz + eps) * isl.height;
          const nx = -(yx - y0) / (eps * scaleXZ);
          const nz = -(yz - y0) / (eps * scaleXZ);
          const nl = Math.hypot(nx, 1, nz) || 1;
          verts[vp++] = isl.wx + lx * scaleXZ;
          verts[vp++] = y0;
          verts[vp++] = isl.wz + lz * scaleXZ;
          verts[vp++] = nx / nl;
          verts[vp++] = 1 / nl;
          verts[vp++] = nz / nl;
          verts[vp++] = isl.index;
          verts[vp++] = isLife;
          verts[vp++] = isl.activity;
          verts[vp++] = isMain;
        }
      }
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const a = vBase + j * (N + 1) + i;
          const b = a + N + 1;
          indices[ip++] = a; indices[ip++] = b; indices[ip++] = a + 1;
          indices[ip++] = a + 1; indices[ip++] = b; indices[ip++] = b + 1;
        }
      }
      vBase += (N + 1) * (N + 1);
    }

    this.mergedIslIdxCount = indices.length;
    this.vaoMergedIslands = gl.createVertexArray();
    gl.bindVertexArray(this.vaoMergedIslands);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    // 2. 燈塔實例緩衝
    const lhData = [];
    const pierData = [];
    for (const isl of arch.islands) {
      if (isl.lighthouse) {
        lhData.push(isl.lighthouse[0], isl.lighthouse[1], isl.lighthouse[2], 0, 1.0, 0.0);
      }
      if (isl.pierPos) {
        pierData.push(isl.pierPos[0], isl.pierPos[1], isl.pierPos[2], isl.pierAngle || 0, 1.0, 1.0);
      }
    }
    this.lhCount = lhData.length / 6;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufLhInst);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lhData), gl.STATIC_DRAW);

    this.pierCount = pierData.length / 6;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufPierInst);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pierData), gl.STATIC_DRAW);

    this.shipCount = arch.ships.length;
    this.shipInstBuf = new Float32Array(this.shipCount * 10);

    this._buildLandMaskTexture(arch);
    this._rebuildStaticChannels();
    this.markIslandStateDirty();

    this.defaultCam = this.getDefaultCamera();
    this.cam = {
      yaw: this.defaultCam.yaw,
      pitch: this.defaultCam.pitch,
      dist: this.defaultCam.dist,
      target: [...this.defaultCam.target],
    };
    this.pondCenter = [this.cam.target[0], this.cam.target[2]];
    this.pondSize = clamp(this.cam.dist * 1.55, 12.0, 200.0 * SPREAD);
    this._updateCameraMatrices();
  }

  // 烘焙群島 512×512 水陸遮罩貼圖（255=開闊海面、0=島嶼陸地，供水波碰岸停止）
  _buildLandMaskTexture(arch) {
    const gl = this.gl;
    if (!gl || !this.landMaskTex || !arch) return;
    const pad = 12;
    const minX = arch.bounds.minX - pad;
    const maxX = arch.bounds.maxX + pad;
    const minZ = arch.bounds.minZ - pad;
    const maxZ = arch.bounds.maxZ + pad;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    this.maskBounds = [minX, minZ, spanX, spanZ];

    const S = 1024;
    const pixels = new Uint8Array(S * S);
    pixels.fill(255);

    for (const isl of arch.islands) {
      const r = isl.spanXZ;
      const ix0 = clamp(Math.floor(((isl.wx - r - minX) / spanX) * S), 0, S - 1);
      const ix1 = clamp(Math.ceil(((isl.wx + r - minX) / spanX) * S), 0, S - 1);
      const iz0 = clamp(Math.floor(((isl.wz - r - minZ) / spanZ) * S), 0, S - 1);
      const iz1 = clamp(Math.ceil(((isl.wz + r - minZ) / spanZ) * S), 0, S - 1);
      const invSpan = LAND_R / isl.spanXZ;

      for (let iz = iz0; iz <= iz1; iz++) {
        const wz = minZ + ((iz + 0.5) / S) * spanZ;
        const lz = (wz - isl.wz) * invSpan;
        for (let ix = ix0; ix <= ix1; ix++) {
          const wx = minX + ((ix + 0.5) / S) * spanX;
          const lx = (wx - isl.wx) * invSpan;
          const y = landAt(isl.terrainKind, isl.seed, lx, lz) * isl.height;
          if (y > -0.065) {
            const water = clamp((-y - 0.005) / 0.060, 0, 1);
            const bv = Math.round(water * 255);
            const idx = iz * S + ix;
            if (bv < pixels[idx]) pixels[idx] = bv;
          }
        }
      }
    }

    gl.bindTexture(gl.TEXTURE_2D, this.landMaskTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, S, S, 0, gl.RED, gl.UNSIGNED_BYTE, pixels);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  _rebuildStaticChannels() {
    if (!this.gl || !this.arch) return;
    const verts = [];
    this.harbourChannelCurves = new Map();

    const byKey = this.arch.islandByKey;
    for (const ch of this.arch.channels) {
      const a = byKey.get(ch.fromKey);
      const b = byKey.get(ch.toKey);
      if (!a || !b) continue;
      const dx = b.wx - a.wx, dz = b.wz - a.wz;
      const d = Math.hypot(dx, dz) || 1;
      const nx = -dz / d, nz = dx / d;
      const bend = ch.isReturn ? d * 0.22 : (ch.isMainLink ? d * 0.08 : d * 0.10);
      const mx = (a.wx + b.wx) * 0.5 + nx * bend;
      const mz = (a.wz + b.wz) * 0.5 + nz * bend;

      const pts = [];
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, u = 1 - t;
        pts.push([
          u * u * a.wx + 2 * u * t * mx + t * t * b.wx,
          0.035,
          u * u * a.wz + 2 * u * t * mz + t * t * b.wz,
        ]);
      }
      if (!this.harbourChannelCurves.has(ch.harbourId)) {
        this.harbourChannelCurves.set(ch.harbourId, []);
      }
      this.harbourChannelCurves.get(ch.harbourId).push({ pts, isReturn: ch.isReturn, isMainLink: ch.isMainLink });

      const col = ch.isMainLink
        ? [0.76, 0.88, 0.96, 0.14]
        : ch.isReturn
          ? [0.62, 0.85, 0.96, 0.22]
          : [0.95, 0.82, 0.60, 0.26];
      this._appendRibbon(verts, pts, ch.isMainLink ? 0.08 : 0.10, 1.8, col, 0, ch.isReturn ? 0.55 : 0, false);
    }

    // 跨業務關聯線（淡且克制，不搶島群主體）
    for (const [from, to] of this.arch.links) {
      const a = byKey.get(from);
      const b = byKey.get(to);
      if (!a || !b) continue;
      const pts = [];
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        pts.push([mix(a.wx, b.wx, t), 0.03, mix(a.wz, b.wz, t)]);
      }
      this._appendRibbon(verts, pts, 0.14, 1.6, [0.95, 0.78, 0.52, 0.09], 0, 0.25, false);
    }

    this.staticChanVertCount = verts.length / 15;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufStaticChan);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    this.staticChanDirty = false;
  }

  markIslandStateDirty() {
    this.islStateDirty = true;
  }

  _uploadIslandStates() {
    if (!this.islStateDirty || !this.arch || !this.gl) return;
    this.islStateDirty = false;
    const data = this.islStateData;
    data.fill(0);

    const searchOn = !!(this.searchMatchedIslands && this.searchMatchedIslands.size > 0);
    const voyageStops = new Set();
    let curVoyageStop = null;
    if (this.voyageMode && this.activeVoyage) {
      const legs = this.activeVoyage.legs || [];
      for (let i = 0; i <= Math.min(this.activeLegIdx, legs.length - 1); i++) {
        if (legs[i]?.stop) voyageStops.add(legs[i].stop);
      }
      curVoyageStop = legs[this.activeLegIdx]?.stop || null;
    }

    for (const isl of this.arch.islands) {
      let lit = 0;
      let dim = 0;
      let accent = 0;

      if (isl.key === this.selectedIsleKey) {
        lit = 1.0;
      } else if (isl.key === curVoyageStop) {
        lit = 1.0;
        accent = 0.75;
      } else if (voyageStops.has(isl.key)) {
        lit = 0.55;
        accent = 0.35;
      } else if (this.hoveredHarbourId && isl.harbourId === this.hoveredHarbourId) {
        lit = 0.75;
      } else if (searchOn) {
        if (this.searchMatchedIslands.has(isl.key)) lit = 1.0;
        else dim = 0.85;
      } else if (this.voyageMode) {
        if (isl.harbourId !== this.activeVoyage?.harbour) dim = 0.45;
      } else if (isl.key === 'jj') {
        lit = 0.45;
      }

      const hw = this.hoverIslandWeights.get(isl.key) || 0;
      if (hw > 0.001) {
        lit = Math.max(lit, 0.62 * hw);
        dim *= (1.0 - 0.75 * hw);
      }

      const off = isl.index * 4;
      data[off] = Math.round(clamp(lit, 0, 1) * 255);
      data[off + 1] = Math.round(clamp(dim, 0, 1) * 255);
      data[off + 2] = Math.round(clamp(accent, 0, 1) * 255);
      data[off + 3] = 255;
    }

    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.islStateTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE, data);
  }

  // ── 預設全景攝影機（自動依螢幕寬高比框住全部 16 個島群，桌面左側留位給案件列、手機完整置中） ──
  getDefaultCamera() {
    if (this.placeCam) return { ...this.placeCam, target: [...this.placeCam.target] };
    const asp = this.aspect || (this.width / Math.max(1, this.height));
    const b = this.arch?.bounds || { minX: -40, maxX: 44, minZ: -32, maxZ: 32, cx: 2, cz: 0 };
    const narrow = this.width <= 768;
    const spanX = (b.maxX - b.minX) + (narrow ? 14 : 26 * SPREAD);
    const spanZ = (b.maxZ - b.minZ) + 12;
    const pitch = narrow ? 52 : 44;
    const fovV = (narrow ? 52 : 42) * DEG;
    const tanV = Math.tan(fovV * 0.5);
    const tanH = tanV * Math.max(0.45, asp);
    const dForX = (spanX * 0.5) / Math.max(0.22, tanH) * (narrow ? 1.14 : 1.04);
    const dForZ = (spanZ * 0.5 * Math.sin(pitch * DEG)) / Math.max(0.25, tanV) * 1.06;
    const dist = clamp(Math.max(dForX, dForZ), narrow ? 92 : 84, 172 * SPREAD);
    // 桌面版把目標略微左偏，讓最西邊的「錢」「家與日子」自然落在左側案件列右邊，16 座業務名全可見！
    const xShift = narrow ? 0 : -11.5 * SPREAD;
    return {
      yaw: 0,
      pitch,
      dist,
      target: [b.cx + xShift, 0, b.cz + (narrow ? 2.5 : 3.2)],
    };
  }

  // ── 開船／航程控制 ──
  setActiveVoyage(voyage, route, legIdx = 0, opts = {}) {
    if (!this.arch) return;
    // 先把上一艘船歸回停泊位
    if (this.activeShip && (!voyage || this.activeShip.name !== voyage.name)) {
      this.activeShip.x = this.activeShip.homeX;
      this.activeShip.z = this.activeShip.homeZ;
      this.activeShip.yaw = this.activeShip.homeYaw;
      this.activeShip.roll = 0;
    }

    if (!voyage || !route) {
      this.voyageMode = false;
      this.activeVoyage = null;
      this.activeRoute = null;
      this.activeShip = null;
      this.activeLegIdx = 0;
      this.sailAnim = null;
      this.shipSpeed = 0;
      this.shipWakeIntensity = 0;
      this.markIslandStateDirty();
      this.renderNow();
      return;
    }

    const ship = this.arch.shipByName.get(voyage.name);
    const prevVoyageName = this.activeVoyage?.name;
    const prevIdx = this.activeLegIdx;
    const legs = voyage.legs || [];
    const safeIdx = legs.length ? clamp(legIdx, 0, legs.length - 1) : 0;

    this.voyageMode = true;
    this.activeVoyage = voyage;
    this.activeRoute = route;
    this.activeShip = ship;
    this.activeLegIdx = safeIdx;
    this.sailAnim = null;
    this.markIslandStateDirty();

    const anchor = route.anchors[safeIdx] || [ship.homeX, ship.homeZ];
    const shouldAnimate = !!opts.animate && !this.reducedMotion && prevVoyageName === voyage.name
      && legs.length > 1 && Math.abs(safeIdx - prevIdx) === 1;

    if (shouldAnimate) {
      const pathIdx = Math.min(prevIdx, safeIdx);
      const rawPath = route.paths[pathIdx];
      if (rawPath && rawPath.length >= 2) {
        const path = safeIdx > prevIdx ? rawPath : [...rawPath].reverse();
        const cumLen = [0];
        for (let i = 1; i < path.length; i++) {
          cumLen.push(cumLen[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
        }
        const totalLen = cumLen[cumLen.length - 1] || 0.01;
        const dur = opts.durationMs || clamp(totalLen * 135, 650, 1500 * SPREAD);
        this.sailAnim = {
          path,
          cumLen,
          totalLen,
          t0: performance.now(),
          dur,
          fromIdx: prevIdx,
          toIdx: safeIdx,
          onDone: opts.onArrive || null,
        };
        this.lastInputTime = performance.now();
        this.fly = null;
        return;
      }
    }

    // 直接定位船在該段錨點並面向航線切線
    if (ship) {
      ship.x = anchor[0];
      ship.z = anchor[1];
      ship.roll = 0;
      let heading = ship.homeYaw;
      if (safeIdx > 0 && route.paths[safeIdx - 1]?.length >= 2) {
        const p = route.paths[safeIdx - 1];
        const a = p[p.length - 2], b = p[p.length - 1];
        heading = Math.atan2(b[0] - a[0], b[1] - a[1]);
      } else if (route.paths[0]?.length >= 2) {
        const p = route.paths[0];
        heading = Math.atan2(p[1][0] - p[0][0], p[1][1] - p[0][1]);
      }
      ship.yaw = heading;
    }

    // 鏡頭降到船後上方約 35 度，同時看得到船和該站島（右側保留空間給浮出文字）
    const goalCam = this._computeVoyageFollowCamera(anchor[0], anchor[1], ship ? ship.yaw : 0, legs[safeIdx]?.stop);
    if (opts.immediate || this.reducedMotion) {
      this.setCamera(goalCam);
    } else {
      this.flyTo(goalCam, opts.flyMs || 950);
    }
    if (opts.onArrive) opts.onArrive();
  }

  _computeVoyageFollowCamera(sx, sz, shipYaw, stopKey) {
    const isl = stopKey ? this.arch?.islandByKey.get(stopKey) : null;
    // 焦點放在船與該站島之間，讓船與島同時落於畫面中偏左，避開右側海面浮字
    let tx = isl ? mix(sx, isl.wx, 0.36) : sx;
    let tz = isl ? mix(sz, isl.wz, 0.36) : sz;
    // 船後上方約 35 度：相機在船的後方（shipYaw 反向）
    const camYawDeg = (shipYaw * 180 / Math.PI) + 180;
    const dist = (this.width <= 768 ? 14.5 : 12.2) * Math.pow(SPREAD, 0.3);
    // 桌面版稍微把 target 往鏡頭右方移一點，讓船與島出現在畫面左中 42% 處
    if (this.width > 768) {
      const yr = camYawDeg * DEG;
      const rightX = Math.cos(yr);
      const rightZ = -Math.sin(yr);
      tx += rightX * 2.4;
      tz += rightZ * 2.4;
    }
    return {
      yaw: camYawDeg,
      pitch: 35,
      dist,
      target: [tx, 0.15, tz],
    };
  }

  focusIsland(key, { immediate = false } = {}) {
    if (!this.arch) return;
    const isl = this.arch.islandByKey.get(key);
    if (!isl) return;
    const dist = isl.isMain ? (this.width <= 768 ? 22 : 19) : (this.width <= 768 ? 14 : 12.0);
    let tx = isl.wx;
    let tz = isl.wz;
    const yaw = this.cam.yaw;
    if (this.width > 768) {
      const yr = yaw * DEG;
      tx += Math.cos(yr) * (isl.isMain ? 3.2 : 2.3);
      tz += -Math.sin(yr) * (isl.isMain ? 3.2 : 2.3);
    }
    const goal = { yaw, pitch: 38, dist, target: [tx, 0.15, tz] };
    if (immediate || this.reducedMotion) this.setCamera(goal);
    else this.flyTo(goal, 900);
  }

  frameWorldPoints(points) {
    if (!points || !points.length) return;
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const [x, z] of points) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const span = Math.max(maxX - minX, maxZ - minZ, 12);
    const dist = clamp(span * 1.45, 16, 118 * SPREAD);
    this.flyTo({ yaw: this.cam.yaw, pitch: 44, dist, target: [cx, 0, cz] }, 850);
  }

  // 平常不能鑽到海面下看；抬頭看星時鏡頭在低處往上仰，仰角算負的
  get minPitch() { return this.skyLook || (this.fly && this.fly.start.pitch < MIN_PITCH) ? -40 : MIN_PITCH; }

  _getMinDist() {
    return 6.8;
  }

  _enforceCameraSafety() {
    const minDist = this._getMinDist();
    this.cam.dist = clamp(this.cam.dist, minDist, 185 * SPREAD);
    this.cam.pitch = clamp(this.cam.pitch, this.minPitch, 82);
    this.cam.target[0] = clamp(this.cam.target[0], -262, 250);
    this.cam.target[2] = clamp(this.cam.target[2], -300, 470);

    const calcEye = () => {
      const yawR = this.cam.yaw * DEG;
      const pitchR = this.cam.pitch * DEG;
      const cosP = Math.cos(pitchR), sinP = Math.sin(pitchR);
      return [
        this.cam.target[0] + Math.sin(yawR) * cosP * this.cam.dist,
        this.cam.target[1] + sinP * this.cam.dist,
        this.cam.target[2] + Math.cos(yawR) * cosP * this.cam.dist,
      ];
    };

    let eye = calcEye();
    const th = this.arch ? Math.max(0, this.arch.sampleTerrainHeight(eye[0], eye[2])) : 0;
    const minY = Math.max(1.7, th + 2.0);
    if (eye[1] < minY) {
      const reqSin = clamp((minY - this.cam.target[1]) / Math.max(1, this.cam.dist), -0.98, 0.98);
      this.cam.pitch = clamp(Math.max(this.cam.pitch, Math.asin(reqSin) / DEG), this.minPitch, 82);
      eye = calcEye();
      if (eye[1] < minY && this.cam.pitch > 1) {
        this.cam.dist = clamp(minY / Math.sin(this.cam.pitch * DEG), minDist, 185 * SPREAD);
      }
    }
  }

  flyTo(goal, durMs = 1000) {
    this.skyLook = (goal.pitch ?? this.cam.pitch) < MIN_PITCH;
    this.vel = { yaw: 0, pitch: 0, dist: 0, tx: 0, tz: 0 };
    const cleanGoal = {
      yaw: goal.yaw ?? this.cam.yaw,
      pitch: clamp(goal.pitch ?? this.cam.pitch, this.minPitch, 82),
      dist: clamp(goal.dist ?? this.cam.dist, this._getMinDist(), 185 * SPREAD),
      target: goal.target ? [...goal.target] : [...this.cam.target],
    };
    if (this.reducedMotion || durMs <= 0) {
      this.fly = null;
      this.cam = cleanGoal;
      this._enforceCameraSafety();
      this._updateCameraMatrices();
      this.renderNow();
      return;
    }
    this.lastInputTime = performance.now();
    this.fly = {
      start: {
        yaw: this.cam.yaw,
        pitch: this.cam.pitch,
        dist: this.cam.dist,
        target: [...this.cam.target],
      },
      goal: cleanGoal,
      t0: performance.now(),
      dur: durMs,
      // 遠距離：先升高看得到整片海，再降下去
      arc: goal.arc ?? 0,
    };
  }

  resetCamera(durMs = 700) {
    this.defaultCam = this.getDefaultCamera();
    this.flyTo(this.defaultCam, durMs);
  }

  isRotatedFromDefault() {
    const d = this.defaultCam;
    const dyaw = Math.abs(degDiff(d.yaw, this.cam.yaw));
    const dpitch = Math.abs(this.cam.pitch - d.pitch);
    const ddist = Math.abs(this.cam.dist - d.dist);
    const dtgt = Math.hypot(this.cam.target[0] - d.target[0], this.cam.target[2] - d.target[2]);
    return dyaw > 2.5 || dpitch > 2.5 || ddist > 3.0 || dtgt > 2.0;
  }

  getCamera() {
    return {
      yaw: Number(this.cam.yaw.toFixed(2)),
      pitch: Number(this.cam.pitch.toFixed(2)),
      dist: Number(this.cam.dist.toFixed(2)),
      height: Number(this.eye[1].toFixed(2)),
      target: this.cam.target.map((v) => Number(v.toFixed(2))),
    };
  }

  setCamera(opts = {}) {
    this.fly = null;
    if (typeof opts.pitch === 'number') this.skyLook = opts.pitch < MIN_PITCH;
    this.vel = { yaw: 0, pitch: 0, dist: 0, tx: 0, tz: 0 };
    if (typeof opts.yaw === 'number') this.cam.yaw = opts.yaw;
    if (typeof opts.pitch === 'number') this.cam.pitch = clamp(opts.pitch, this.minPitch, 82);
    if (typeof opts.dist === 'number') this.cam.dist = clamp(opts.dist, this._getMinDist(), 185 * SPREAD);
    if (Array.isArray(opts.target) && opts.target.length === 3) {
      this.cam.target = [opts.target[0], opts.target[1], opts.target[2]];
    }
    this._enforceCameraSafety();
    this.lastInputTime = performance.now();
    this._updateCameraMatrices();
    this.renderNow();
    if (this.onCameraMove) this.onCameraMove();
  }

  getFPS() {
    const now = performance.now();
    while (this.fpsTimes.length && now - this.fpsTimes[0] > 1000) this.fpsTimes.shift();
    return this.fpsTimes.length;
  }

  getAvgFrameMs() {
    if (!this.frameMsSamples.length) return 0;
    const sum = this.frameMsSamples.reduce((a, b) => a + b, 0);
    return Number((sum / this.frameMsSamples.length).toFixed(2));
  }

  _updateCameraMatrices() {
    const yawR = this.cam.yaw * DEG;
    const pitchR = this.cam.pitch * DEG;
    const cosP = Math.cos(pitchR), sinP = Math.sin(pitchR);
    const dist = this.cam.dist;
    const t = this.cam.target;

    this.eye = [
      t[0] + Math.sin(yawR) * cosP * dist,
      t[1] + sinP * dist,
      t[2] + Math.cos(yawR) * cosP * dist,
    ];

    const z = norm3(sub3(this.eye, t));
    const x = norm3(cross3([0, 1, 0], z));
    const y = cross3(z, x);
    this.basis = [x, y, z];

    this.fov = (this.aspect < 0.75 ? 50 : 42) * DEG;
    const f = 1 / Math.tan(this.fov * 0.5);
    const near = 0.25;
    const far = 760 * SPREAD;
    const a = (far + near) / (near - far);
    const b = (2 * far * near) / (near - far);

    const v = [
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -dot3(x, this.eye), -dot3(y, this.eye), -dot3(z, this.eye), 1,
    ];
    const VP = this.VP;
    for (let c = 0; c < 4; c++) {
      VP[c * 4]     = v[c * 4] * f / this.aspect;
      VP[c * 4 + 1] = v[c * 4 + 1] * f;
      VP[c * 4 + 2] = v[c * 4 + 2] * a + v[c * 4 + 3] * b;
      VP[c * 4 + 3] = -v[c * 4 + 2];
    }
  }

  project(wx, wy, wz) {
    const VP = this.VP;
    const w = VP[3] * wx + VP[7] * wy + VP[11] * wz + VP[15];
    if (w <= 0.1) return null;
    const nx = (VP[0] * wx + VP[4] * wy + VP[8] * wz + VP[12]) / w;
    const ny = (VP[1] * wx + VP[5] * wy + VP[9] * wz + VP[13]) / w;
    return {
      x: (nx * 0.5 + 0.5) * this.width,
      y: (0.5 - ny * 0.5) * this.height,
      depth: w,
      inView: nx >= -1.08 && nx <= 1.08 && ny >= -1.08 && ny <= 1.08,
    };
  }

  /** 日蝕在畫面上的位置 */
  sunAt() {
    const e = this.eye;
    return this.project(e[0] + SUN_DIR[0] * 500, e[1] + SUN_DIR[1] * 500, e[2] + SUN_DIR[2] * 500);
  }

  rayToWater(clientX, clientY) {
    const nx = (clientX / this.width) * 2 - 1;
    const ny = 1 - (clientY / this.height) * 2;
    const f = Math.tan(this.fov * 0.5);
    const [bx, by, bz] = this.basis;
    const dx = bx[0] * nx * f * this.aspect + by[0] * ny * f - bz[0];
    const dy = bx[1] * nx * f * this.aspect + by[1] * ny * f - bz[1];
    const dz = bx[2] * nx * f * this.aspect + by[2] * ny * f - bz[2];
    if (dy >= -0.02) return null;
    const k = -this.eye[1] / dy;
    if (k < 0 || k > 380) return null;
    return [this.eye[0] + dx * k, 0, this.eye[2] + dz * k];
  }

  // ── 首頁同款水波模擬（dropWater／_stepPond／getPondInfo） ──
  _clearPondTargets() {
    const gl = this.gl;
    if (!gl || !this.pondTargets) return;
    for (const t of this.pondTargets) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.b);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  dropWater(wx, wz, strength = 0.05, radUv = 0.0115) {
    if (this.reducedMotion || !this.pondTargets || !this.arch) return;
    // 陸地上不下水滴（波紋停在岸邊）
    if (this.arch.sampleTerrainHeight(wx, wz) > -0.008) return;
    if (!this.pondActive) {
      this.pondCenter = [this.cam.target[0], this.cam.target[2]];
      this.pondSize = clamp(this.cam.dist * 1.55, 12.0, 200.0 * SPREAD);
    }
    if (this.pondDrops.length < 8) {
      this.pondDrops.push({ wx, wz, strength, radUv });
    }
    this.pondEnergy = Math.min(1.0, this.pondEnergy + Math.abs(strength) * 2.4);
    this.pondLastDropTime = performance.now();
    this.pondActive = true;
  }

  _stepPond(gl, dt) {
    if (!this.pondTargets || this.reducedMotion) return;
    const targetCx = this.cam.target[0];
    const targetCz = this.cam.target[2];
    const targetSize = clamp(this.cam.dist * 1.55, 12.0, 200.0 * SPREAD);

    if (!this.pondActive) {
      this.pondCenter[0] = targetCx;
      this.pondCenter[1] = targetCz;
      this.pondSize = targetSize;
      this.pondDrops.length = 0;
      return;
    }

    this.pondBank = Math.min(this.pondBank + dt, 0.05);
    const p = this.pRip;
    let stepped = false;

    for (let n = 0; this.pondBank >= 1 / 90 && n < 5; n++) {
      this.pondBank -= 1 / 90;
      stepped = true;

      const oldCx = this.pondCenter[0];
      const oldCz = this.pondCenter[1];
      const oldSize = Math.max(1.0, this.pondSize);
      const newCx = targetCx;
      const newCz = targetCz;
      const newSize = targetSize;

      const offU = (newCx - oldCx) / oldSize;
      const offV = (newCz - oldCz) / oldSize;
      const scaleRatio = newSize / oldSize;

      const dr = new Float32Array(32).fill(1);
      for (let i = 0; i < 8; i++) {
        const d = this.pondDrops[i];
        if (d) {
          const u = (d.wx - newCx) / newSize + 0.5;
          const v = (d.wz - newCz) / newSize + 0.5;
          if (u > 0.02 && u < 0.98 && v > 0.02 && v < 0.98) {
            dr.set([u, v, d.strength, Math.max(0.005, d.radUv)], i * 4);
          } else {
            dr.set([0, 0, 0, 1], i * 4);
          }
        } else {
          dr.set([0, 0, 0, 1], i * 4);
        }
      }
      this.pondDrops.length = 0;

      const src = this.pondTargets[0];
      const dst = this.pondTargets[1];
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.b);
      gl.viewport(0, 0, dst.w, dst.h);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);

      gl.useProgram(p.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.t);
      gl.uniform1i(p.u('u_prev'), 0);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, this.landMaskTex);
      gl.uniform1i(p.u('u_landMask'), 3);

      gl.uniform2f(p.u('u_px'), 1 / 512, 1 / 512);
      gl.uniform4fv(p.u('u_dr'), dr);
      gl.uniform4f(p.u('u_reproj'), offU, offV, scaleRatio, 0);
      gl.uniform4f(p.u('u_pondNew'), newCx, newCz, newSize, 0);
      gl.uniform4fv(p.u('u_maskBounds'), this.maskBounds);

      gl.bindVertexArray(this.vaoEmpty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      this.pondTargets = [dst, src];
      this.pondCenter[0] = newCx;
      this.pondCenter[1] = newCz;
      this.pondSize = newSize;
    }

    if (stepped) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }

    // 約 3 秒後自然靜止並回到省電幀率
    this.pondEnergy *= Math.exp(-dt * 1.55);
    if (this.pondEnergy < 0.003 && (performance.now() - this.pondLastDropTime) > 3000) {
      this.pondActive = false;
      this.pondEnergy = 0;
      this.pondDrops.length = 0;
      this._clearPondTargets();
    }
  }

  getPondInfo() {
    return {
      active: !!this.pondActive,
      energy: Number(this.pondEnergy.toFixed(4)),
      center: [Number(this.pondCenter[0].toFixed(2)), Number(this.pondCenter[1].toFixed(2))],
      size: Number(this.pondSize.toFixed(2)),
    };
  }

  // ── 統一 Hover 管理（3D 物件／海面標籤／左側案件列／搜尋結果雙向同步，160ms 平滑漸變） ──
  getEffectiveHover() {
    return this.externalHover || this.hover3D || null;
  }

  getHover() {
    const h = this.getEffectiveHover();
    if (!h) return null;
    return { type: h.type, name: h.name, key: h.key, source: h.source || '3d' };
  }

  setExternalHover(target) {
    if (!target || !this.arch) {
      if (this.externalHover) {
        this.externalHover = null;
        this.hoverAnimating = true;
        this._notifyHoverChange();
      }
      return;
    }
    let resolved = null;
    if (target.type === 'ship') {
      const ship = this.arch.shipByName.get(target.key);
      if (ship) resolved = { type: 'ship', key: ship.name, name: ship.name, ship, source: target.source || 'ui' };
    } else if (target.type === 'isle') {
      const isl = this.arch.islandByKey.get(target.key);
      if (isl) resolved = { type: 'isle', key: isl.key, name: isl.name, island: isl, source: target.source || 'ui' };
    }
    const prev = this.externalHover;
    if (prev?.type === resolved?.type && prev?.key === resolved?.key && prev?.source === resolved?.source) return;
    this.externalHover = resolved;
    this.hoverAnimating = true;
    this._notifyHoverChange();
  }

  clearHover() {
    const had = !!(this.hover3D || this.externalHover);
    this.hover3D = null;
    this.externalHover = null;
    this._updateCursor();
    if (had) {
      this.hoverAnimating = true;
      this._notifyHoverChange();
    }
  }

  _notifyHoverChange() {
    if (this.onHoverChange) this.onHoverChange(this.getHover());
  }

  _updateCursor() {
    const el = this.stageEl;
    if (!el) return;
    const isDragging = this.pointers.size > 0 && this.wasDragged;
    el.classList.toggle('is-dragging', isDragging);
    el.classList.toggle('is-hovering', !isDragging && !!this.hover3D);
  }

  _stepHoverWeights(dt) {
    const h = this.getEffectiveHover();
    const targetIsleKey = h?.type === 'isle' ? h.key : null;
    const targetShipKey = h?.type === 'ship' ? h.key : null;
    const targetHarbourId = (h?.type === 'isle' && h.island?.isMain) ? h.island.harbourId : null;

    const step = this.reducedMotion ? 1.0 : Math.min(1.0, dt / 0.16);
    let anyActive = false;
    let islandChanged = false;

    const rampMap = (map, targetKey, onChange) => {
      if (targetKey && !map.has(targetKey)) map.set(targetKey, 0);
      for (const [k, v] of map) {
        const goal = k === targetKey ? 1 : 0;
        if (Math.abs(goal - v) <= 0.002) {
          if (goal === 0) map.delete(k);
          else map.set(k, 1);
          if (v !== goal && onChange) onChange();
        } else {
          const nv = v + (goal > v ? 1 : -1) * Math.min(Math.abs(goal - v), step);
          map.set(k, clamp(nv, 0, 1));
          anyActive = true;
          if (onChange) onChange();
        }
      }
    };

    rampMap(this.hoverIslandWeights, targetIsleKey, () => { islandChanged = true; });
    rampMap(this.hoverShipWeights, targetShipKey, null);
    rampMap(this.hoverHarbourWeights, targetHarbourId, null);

    if (islandChanged) this.markIslandStateDirty();
    this.hoverAnimating = anyActive;
  }

  // 統一 3D 點選與滑過偵測（步驟小島、業務主峰、碼頭、船、燈塔；寬容度約 12px，附防閃爍遲滯）
  pickObjectAt(clientX, clientY, prevHover = null) {
    if (!this.arch) return null;
    const thing = this.world?.pick(clientX, clientY, prevHover?.thing);
    if (thing) return { type: 'thing', key: thing.key, name: thing.full, thing };
    const PAD = 12;
    const HYST = 4;
    const projScaleBase = (this.height * 0.5) / Math.max(0.1, Math.tan(this.fov * 0.5));
    const hitWater = this.rayToWater(clientX, clientY);

    let bestShip = null;
    let bestShipScore = 1e9;
    let bestShipDistPx = 1e9;

    // 1. 船（含 12px 寬容度與投影半徑）
    for (const s of this.arch.ships) {
      const p = this.project(s.x, 0.36, s.z);
      if (!p || !p.inView) continue;
      const isSel = this.voyageMode && this.activeShip === s;
      const sc = isSel ? 1.48 : 0.95;
      const sr = clamp((0.55 * sc * projScaleBase) / Math.max(1, p.depth), 5, 28);
      const isPrev = prevHover?.type === 'ship' && prevHover.key === s.name;
      const limit = sr + PAD + (isPrev ? HYST : 0);
      const d = Math.hypot(p.x - clientX, p.y - clientY);
      if (d <= limit) {
        const score = d - (isPrev ? 6 : 0) - (isSel ? 4 : 0);
        if (score < bestShipScore) {
          bestShipScore = score;
          bestShipDistPx = d;
          bestShip = s;
        }
      }
    }

    // 2. 燈塔、碼頭、步驟小島、業務主峰（寬容度 12px）
    let bestIsl = null;
    let bestIslScore = 1e9;
    let bestIslSub = 'step';

    for (const isl of this.arch.islands) {
      const isPrev = prevHover?.type === 'isle' && prevHover.key === isl.key;
      const extra = isPrev ? HYST : 0;
      let matched = false;
      let score = 1e9;
      let sub = isl.isMain ? 'main' : 'step';

      // 2a. 燈塔塔身判定
      if (isl.lighthouse) {
        const lp = this.project(isl.lighthouse[0], isl.lighthouse[1] + 0.54, isl.lighthouse[2]);
        if (lp && lp.inView) {
          const lr = clamp((0.46 * projScaleBase) / Math.max(1, lp.depth), 6, 26);
          const d = Math.hypot(lp.x - clientX, lp.y - clientY);
          if (d <= lr + PAD + extra) {
            matched = true;
            score = Math.min(score, d - 6);
            sub = 'lighthouse';
          }
        }
      }

      // 2b. 碼頭棧橋判定
      if (isl.pierPos) {
        const ang = isl.pierAngle || 0;
        const pp = this.project(
          isl.pierPos[0] + Math.cos(ang) * 0.42,
          0.22,
          isl.pierPos[2] + Math.sin(ang) * 0.42
        );
        if (pp && pp.inView) {
          const pr = clamp((0.52 * projScaleBase) / Math.max(1, pp.depth), 6, 26);
          const d = Math.hypot(pp.x - clientX, pp.y - clientY);
          if (d <= pr + PAD + extra) {
            matched = true;
            score = Math.min(score, d - 5);
            sub = 'pier';
          }
        }
      }

      // 2c. 島嶼水面輪廓（直接命中海岸內）
      if (hitWater) {
        const wd = Math.hypot(hitWater[0] - isl.wx, hitWater[2] - isl.wz);
        if (wd <= isl.coastR + 0.18) {
          const p0 = this.project(isl.wx, isl.peakY * 0.35, isl.wz);
          const dPx = p0 ? Math.hypot(p0.x - clientX, p0.y - clientY) : wd * 10;
          matched = true;
          score = Math.min(score, dPx * 0.65);
        }
      }

      // 2d. 島體／山峰螢幕投影＋12px 寬容度（涵蓋凸出水面的山尖）
      const pBase = this.project(isl.wx, isl.peakY * 0.30, isl.wz);
      if (pBase && pBase.inView) {
        const sr = clamp((isl.coastR * 0.88 * projScaleBase) / Math.max(1, pBase.depth), 6, 120);
        const dBase = Math.hypot(pBase.x - clientX, pBase.y - clientY);
        if (dBase <= sr + PAD + extra) {
          matched = true;
          score = Math.min(score, Math.max(0, dBase - sr * 0.4));
        }
        if (isl.peakY > 0.6) {
          const pPeak = this.project(isl.wx + isl.peakLX, isl.peakY * 0.85, isl.wz + isl.peakLZ);
          if (pPeak && pPeak.inView) {
            const pr = clamp((isl.coastR * 0.45 * projScaleBase) / Math.max(1, pPeak.depth), 6, 60);
            const dPeak = Math.hypot(pPeak.x - clientX, pPeak.y - clientY);
            if (dPeak <= pr + PAD + extra) {
              matched = true;
              score = Math.min(score, Math.max(0, dPeak - pr * 0.3));
            }
          }
        }
      }

      if (matched) {
        if (isPrev) score -= 6;
        if (score < bestIslScore) {
          bestIslScore = score;
          bestIsl = isl;
          bestIslSub = sub;
        }
      }
    }

    // 優先序：中近景船優先；遠景船僅在游標直接貼近船體時優先於島
    if (bestShip && (!bestIsl || this.cam.dist < 62 * SPREAD || bestShipDistPx < 16)) {
      return { type: 'ship', key: bestShip.name, name: bestShip.name, ship: bestShip, source: '3d' };
    }
    if (bestIsl) {
      return { type: 'isle', key: bestIsl.key, name: bestIsl.name, island: bestIsl, subType: bestIslSub, source: '3d' };
    }
    if (bestShip) {
      return { type: 'ship', key: bestShip.name, name: bestShip.name, ship: bestShip, source: '3d' };
    }
    return null;
  }

  _markOperated() {
    this.lastInputTime = performance.now();
    this.fly = null;
    if (!this.userOperated) this.userOperated = true;
    if (this.onCameraMove) this.onCameraMove();
  }

  _panByPixels(dx, dy) {
    const speed = this.cam.dist * 0.0016;
    const yawR = this.cam.yaw * DEG;
    const rx = Math.cos(yawR), rz = -Math.sin(yawR);
    const fx = -Math.sin(yawR), fz = -Math.cos(yawR);
    const moveX = (-dx * rx + dy * fx) * speed;
    const moveZ = (-dx * rz + dy * fz) * speed;
    this.cam.target[0] = clamp(this.cam.target[0] + moveX, -262, 250);
    this.cam.target[2] = clamp(this.cam.target[2] + moveZ, -300, 470);
    this.vel.tx = moveX * 13;
    this.vel.tz = moveZ * 13;
  }

  _bindControls() {
    const el = this.stageEl;
    const isInteractiveUI = (target) => {
      if (!target || !target.closest) return false;
      return !!target.closest('input, textarea, #text-view, #all-cases-panel, #voyage-float, #isle-float, #timeline-bar, #case-dock, #hud-top, #places, #thing-note, #btn-toggle-text');
    };
    const isBareSeaEvent = (target) => {
      if (!target || !target.closest) return false;
      if (isInteractiveUI(target)) return false;
      return !target.closest('button, a, input, textarea');
    };

    const stirAt = (clientX, clientY, tap = false) => {
      if (this.reducedMotion) return;
      const v = Math.hypot(clientX - this.stirPx, clientY - this.stirPy);
      if (!tap && v < 9) return;
      this.stirPx = clientX;
      this.stirPy = clientY;
      const hit = this.rayToWater(clientX, clientY);
      if (!hit) return;
      const strength = tap ? 0.16 : Math.min(0.075, 0.02 + v * 0.0012);
      const radUv = tap ? 0.0105 : 0.0062;
      this.dropWater(hit[0], hit[2], strength, radUv);
    };

    el.addEventListener('contextmenu', (e) => {
      if (!e.target.closest?.('input, textarea, #text-view')) e.preventDefault();
    });

    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        this.clearHover();
      }
      if (isInteractiveUI(e.target)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, t0: performance.now(), pointerType: e.pointerType });
      this.lastInputTime = performance.now();
      if (this.pointers.size === 1) {
        this.dragMoved = 0;
        this.wasDragged = false;
        this.dragMode = (e.button === 2 || e.shiftKey) ? 'pan' : 'orbit';
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.pinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.pinchMid = [(pts[0].x + pts[1].x) * 0.5, (pts[0].y + pts[1].y) * 0.5];
      }
    });

    this.on(window, 'pointermove', (e) => {
      if (this.pointers.has(e.pointerId)) {
        const prev = this.pointers.get(e.pointerId);
        const dx = e.clientX - prev.x;
        const dy = e.clientY - prev.y;
        prev.x = e.clientX;
        prev.y = e.clientY;
        this.dragMoved += Math.hypot(dx, dy);
        if (this.dragMoved > 5) {
          if (!this.wasDragged) {
            this.wasDragged = true;
            if (this.hover3D) {
              this.hover3D = null;
              this.hoverAnimating = true;
              this._notifyHoverChange();
            }
            this._updateCursor();
          }
        }

        if (this.pointers.size === 1 && this.wasDragged) {
          this._markOperated();
          if (this.dragMode === 'pan') {
            this._panByPixels(dx, dy);
          } else {
            const dYaw = -dx * 0.24;
            const dPitch = dy * 0.20;
            this.cam.yaw += dYaw;
            this.cam.pitch = clamp(this.cam.pitch + dPitch, this.minPitch, 82);
            this.vel.yaw = dYaw * 15;
            this.vel.pitch = dPitch * 15;
          }
          this._enforceCameraSafety();
        } else if (this.pointers.size === 2) {
          this.wasDragged = true;
          this._markOperated();
          const pts = [...this.pointers.values()];
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const mid = [(pts[0].x + pts[1].x) * 0.5, (pts[0].y + pts[1].y) * 0.5];
          if (this.pinchDist > 1) {
            const ratio = this.pinchDist / Math.max(10, dist);
            this.cam.dist = clamp(this.cam.dist * ratio, this._getMinDist(), 185 * SPREAD);
          }
          if (this.pinchMid) {
            this._panByPixels(mid[0] - this.pinchMid[0], mid[1] - this.pinchMid[1]);
          }
          this.pinchDist = dist;
          this.pinchMid = mid;
          this._enforceCameraSafety();
        }
        return;
      }

      // 觸控裝置不進入滑過狀態
      if (e.pointerType === 'touch') return;

      // 滑鼠游移：偵測 3D 可點物件與撥動海面水波
      if (!isBareSeaEvent(e.target)) {
        if (this.hover3D) {
          this.hover3D = null;
          this.hoverAnimating = true;
          this._updateCursor();
          this._notifyHoverChange();
        }
        return;
      }

      const picked = this.pickObjectAt(e.clientX, e.clientY, this.hover3D);
      const prev = this.hover3D;
      if (picked?.type !== prev?.type || picked?.key !== prev?.key) {
        this.hover3D = picked;
        this.hoverAnimating = true;
        this._updateCursor();
        this._notifyHoverChange();
      }
      if (!picked) {
        stirAt(e.clientX, e.clientY, false);
      }
    });

    el.addEventListener('pointerleave', () => {
      if (this.hover3D) {
        this.hover3D = null;
        this.hoverAnimating = true;
        this._updateCursor();
        this._notifyHoverChange();
      }
    });
    this.on(window, 'blur', () => this.clearHover());

    const endPtr = (e) => {
      const rec = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) {
        this.pinchDist = 0;
        this.pinchMid = null;
      }
      if (this.pointers.size === 0) {
        // 點選海面上的船／島／碼頭／燈塔，或點海面空白處激起較大一滴水波（滑鼠與觸控皆支援）
        const isPrimaryTap = e.pointerType === 'touch' || e.button === 0;
        if (rec && !this.wasDragged && isPrimaryTap && !e.target.closest?.('button, a, input') && !isInteractiveUI(e.target)) {
          const picked = this.pickObjectAt(e.clientX, e.clientY);
          if (picked?.type === 'thing') {
            this.onPickThing?.(picked.thing);
          } else if (picked?.type === 'ship' && this.onPickShip) {
            this.onPickShip(picked.ship);
          } else if (picked?.type === 'isle' && this.onPickIsland) {
            this.onPickIsland(picked.island);
          } else {
            stirAt(e.clientX, e.clientY, true);
          }
        }
        this.dragMode = 'none';
        this._updateCursor();
      }
    };
    this.on(window, 'pointerup', endPtr);
    this.on(window, 'pointercancel', endPtr);

    el.addEventListener('click', (e) => {
      if (this.wasDragged) {
        e.preventDefault();
        e.stopPropagation();
        this.wasDragged = false;
      }
    }, true);

    // 滾輪：一般模式朝游標拉近拉遠；開船模式改管前後一站（Ctrl+滾輪才縮放！）
    el.addEventListener('wheel', (e) => {
      if (e.target.closest?.('input, textarea, #text-view, #all-cases-panel')) return;
      const note = e.target.closest?.('#thing-note');
      const scroller = note ? (note.querySelector('.tn-body') || note) : e.target.closest?.('#voyage-float, #isle-float');
      if (scroller && scroller.scrollHeight > scroller.clientHeight + 2) {
        const atTop = scroller.scrollTop <= 1 && e.deltaY < 0;
        const atBot = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2 && e.deltaY > 0;
        if (!atTop && !atBot) return;
      }

      if (this.voyageMode && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        if (this.onWheelVoyage) this.onWheelVoyage(e.deltaY);
        return;
      }

      if (this.onWheelThing && !e.ctrlKey && !e.metaKey && this.onWheelThing(e.deltaY)) { e.preventDefault(); return; }
      e.preventDefault();
      this._markOperated();
      const factor = Math.exp(e.deltaY * 0.0011);
      const oldDist = this.cam.dist;
      const newDist = clamp(oldDist * factor, this._getMinDist(), 185 * SPREAD);
      if (newDist < oldDist) {
        const pull = clamp((oldDist - newDist) / oldDist * 0.65, 0, 0.42);
        const hit = this.rayToWater(e.clientX, e.clientY);
        if (hit) {
          this.cam.target[0] = clamp(mix(this.cam.target[0], hit[0], pull), -262, 250);
          this.cam.target[2] = clamp(mix(this.cam.target[2], hit[2], pull), -300, 470);
        }
      }
      this.cam.dist = newDist;
      this.vel.dist = (newDist - oldDist) * 3.8;
      this._enforceCameraSafety();
    }, { passive: false });

    el.addEventListener('dblclick', (e) => {
      if (e.target.closest?.('button, a, input, #voyage-float, #isle-float, #case-dock, #timeline-bar, #hud-top, #all-cases-panel')) return;
      this.resetCamera(720);
    });

    this.on(window, 'keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (this.textOpen()) return;
      if (this.voyageMode && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return; // 交由 app.js 換站
      if (e.key === 'ArrowLeft') {
        e.preventDefault(); this._markOperated(); this.vel.yaw -= 34;
      } else if (e.key === 'ArrowRight') {
        e.preventDefault(); this._markOperated(); this.vel.yaw += 34;
      } else if (e.key === 'ArrowUp') {
        e.preventDefault(); this._markOperated(); this.vel.pitch += 22;
      } else if (e.key === 'ArrowDown') {
        e.preventDefault(); this._markOperated(); this.vel.pitch -= 22;
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault(); this._markOperated(); this.vel.dist -= 16;
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault(); this._markOperated(); this.vel.dist += 16;
      } else if (e.key === '0') {
        e.preventDefault(); this.resetCamera(720);
      }
    });
  }

  resize() {
    this.width = Math.max(1, window.innerWidth);
    this.height = Math.max(1, window.innerHeight);
    this.aspect = this.width / this.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    if (this.gl) this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    if (this.arch) this.defaultCam = this.getDefaultCamera();
    this._updateCameraMatrices();
    this.renderNow();
  }

  start() {
    if (this.running || !this.gl) return;
    this.running = true;
    this.lastFrame = performance.now();
    const tick = (now) => {
      if (!this.running) return;
      this.rafId = requestAnimationFrame(tick);
      if (document.hidden) {
        this.lastFrame = now;
        return;
      }
      const moving = this._isMoving(now);
      // 拖曳與航行不限幀；靜止維持 < 30fps（~22fps）；分頁隱藏完全停
      const minInterval = this.reducedMotion
        ? (moving ? 0 : 1000)
        : (moving ? 0 : 44);
      const dtMs = now - this.lastFrame;
      if (dtMs < minInterval) return;

      this.lastFrame = now;
      const dt = Math.min(0.05, dtMs / 1000);
      if (!this.reducedMotion) this.time += dt;

      const tDraw0 = performance.now();
      this._lastDt = dt;
      this._stepPhysics(now, dt);
      this._draw();
      const drawMs = performance.now() - tDraw0;
      this.frameMsSamples.push(drawMs);
      if (this.frameMsSamples.length > 60) this.frameMsSamples.shift();
      this.fpsTimes.push(now);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  _isMoving(now) {
    if (this.fly || this.sailAnim) return true;
    if (this.pondActive && !this.reducedMotion) return true;
    if (this.hoverAnimating || this.world?.busy) return true;
    if (this.pointers.size > 0) return true;
    if (now - this.lastInputTime < 900) return true;
    const v = this.vel;
    return Math.abs(v.yaw) + Math.abs(v.pitch) + Math.abs(v.dist) + Math.abs(v.tx) + Math.abs(v.tz) > 0.04;
  }

  _stepPhysics(now, dt) {
    this._stepHoverWeights(dt);

    // 1. 船隻航行插值＋轉彎側傾＋鏡頭跟隨＋船尾水波下水滴
    if (this.sailAnim && this.activeShip) {
      const a = this.sailAnim;
      const rawK = clamp((now - a.t0) / a.dur, 0, 1);
      // 緩啟動緩停靠
      const e = rawK < 0.5 ? 2 * rawK * rawK : 1 - Math.pow(-2 * rawK + 2, 2) / 2;
      const targetLen = e * a.totalLen;
      let seg = 0;
      while (seg < a.cumLen.length - 2 && a.cumLen[seg + 1] < targetLen) seg++;
      const segStart = a.cumLen[seg];
      const segSpan = Math.max(1e-5, a.cumLen[seg + 1] - segStart);
      const u = clamp((targetLen - segStart) / segSpan, 0, 1);
      const p0 = a.path[seg], p1 = a.path[seg + 1];
      const nx = mix(p0[0], p1[0], u);
      const nz = mix(p0[1], p1[1], u);

      const dx = p1[0] - p0[0];
      const dz = p1[1] - p0[1];
      const desiredYaw = Math.hypot(dx, dz) > 1e-4 ? Math.atan2(dx, dz) : this.activeShip.yaw;
      const dYaw = angleDiff(this.activeShip.yaw, desiredYaw);
      this.activeShip.yaw += dYaw * clamp(dt * 9.5, 0, 1);
      // 轉彎側傾（最大約 ±20 度）
      const targetRoll = clamp(-dYaw * 0.55, -0.34, 0.34);
      this.activeShip.roll += (targetRoll - this.activeShip.roll) * clamp(dt * 8.0, 0, 1);
      this.activeShip.x = nx;
      this.activeShip.z = nz;

      const speedEnv = Math.sin(rawK * Math.PI);
      this.shipSpeed = speedEnv;
      this.shipWakeIntensity = clamp(speedEnv * 1.25, 0, 1);

      // 正在開的船航行時對水面下水滴，讓船尾有真實波紋散開
      if (!this.reducedMotion && speedEnv > 0.08) {
        const fx = Math.sin(this.activeShip.yaw);
        const fz = Math.cos(this.activeShip.yaw);
        const sternX = nx - fx * 0.52;
        const sternZ = nz - fz * 0.52;
        const distPrev = this.lastSternDropPos
          ? Math.hypot(sternX - this.lastSternDropPos[0], sternZ - this.lastSternDropPos[1])
          : 99;
        if (distPrev > 0.22) {
          this.lastSternDropPos = [sternX, sternZ];
          this.dropWater(sternX, sternZ, 0.055 * speedEnv, Math.max(0.006, 0.14 / Math.max(12, this.pondSize)));
        }
      }

      // 鏡頭柔順跟隨在船後上方約 35 度
      const stopKey = this.activeVoyage?.legs?.[a.toIdx]?.stop;
      const desiredCam = this._computeVoyageFollowCamera(nx, nz, this.activeShip.yaw, rawK > 0.72 ? stopKey : null);
      const followRate = 1 - Math.exp(-dt * 4.2);
      this.cam.yaw += degDiff(this.cam.yaw, desiredCam.yaw) * followRate;
      this.cam.pitch = mix(this.cam.pitch, desiredCam.pitch, followRate);
      this.cam.dist = mix(this.cam.dist, desiredCam.dist, followRate);
      this.cam.target[0] = mix(this.cam.target[0], desiredCam.target[0], followRate);
      this.cam.target[2] = mix(this.cam.target[2], desiredCam.target[2], followRate);

      if (rawK >= 1) {
        const doneCb = a.onDone;
        this.sailAnim = null;
        this.shipSpeed = 0;
        this.lastSternDropPos = null;
        this.activeShip.roll = 0;
        if (doneCb) doneCb();
      }
      if (this.onCameraMove) this.onCameraMove();
    } else {
      this.lastSternDropPos = null;
      this.shipWakeIntensity *= Math.exp(-dt * 4.5);
      if (this.activeShip) {
        this.activeShip.roll *= Math.exp(-dt * 6.0);
      }

      if (this.fly) {
        const k = clamp((now - this.fly.t0) / this.fly.dur, 0, 1);
        const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        const s = this.fly.start, g = this.fly.goal;
        this.cam.yaw = s.yaw + degDiff(s.yaw, g.yaw) * e;
        const lift = Math.sin(Math.PI * e) * (this.fly.arc || 0);
        this.cam.pitch = mix(s.pitch, g.pitch, e) + lift * 0.16;
        this.cam.dist = mix(s.dist, g.dist, e) + lift;
        this.cam.target[0] = mix(s.target[0], g.target[0], e);
        this.cam.target[1] = mix(s.target[1], g.target[1], e);
        this.cam.target[2] = mix(s.target[2], g.target[2], e);
        if (k >= 1) this.fly = null;
        if (this.onCameraMove) this.onCameraMove();
      } else if (this.pointers.size === 0) {
        const damp = Math.exp(-dt * 7.2);
        this.cam.yaw += this.vel.yaw * dt;
        this.cam.pitch = clamp(this.cam.pitch + this.vel.pitch * dt, this.minPitch, 82);
        this.cam.dist = clamp(this.cam.dist + this.vel.dist * dt, this._getMinDist(), 185 * SPREAD);
        this.cam.target[0] = clamp(this.cam.target[0] + this.vel.tx * dt, -262, 250);
        this.cam.target[2] = clamp(this.cam.target[2] + this.vel.tz * dt, -300, 470);
        this.vel.yaw *= damp;
        this.vel.pitch *= damp;
        this.vel.dist *= damp;
        this.vel.tx *= damp;
        this.vel.tz *= damp;
        if (Math.abs(this.vel.yaw) < 0.02) this.vel.yaw = 0;
        if (Math.abs(this.vel.pitch) < 0.02) this.vel.pitch = 0;
        if (Math.abs(this.vel.dist) < 0.02) this.vel.dist = 0;
        if (Math.abs(this.vel.tx) < 0.01) this.vel.tx = 0;
        if (Math.abs(this.vel.tz) < 0.01) this.vel.tz = 0;
      }
    }

    this._enforceCameraSafety();
    this._updateCameraMatrices();
  }

  renderNow() {
    if (!this.gl || document.hidden) return;
    this._updateCameraMatrices();
    this._draw();
  }

  getCollisionGeometry() {
    return this.collisionGeo;
  }

  // ── 繪製一幀（約 8~9 次 Draw Call，1440×900 DPR 1.5 每幀 < 6ms） ──
  _draw() {
    const gl = this.gl;
    if (!gl) return;
    const t = this.time;

    // 0. 首頁同款水波模擬更新（有波紋才跑，每幀 < 0.3ms）
    this._stepPond(gl, this._lastDt || 0.016);

    gl.clearColor(0.004, 0.010, 0.018, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.noiseTex);

    // 1. 天空＋日蝕
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.useProgram(this.pSky.p);
    gl.uniform1i(this.pSky.u('u_tex'), 0);
    gl.uniform3fv(this.pSky.u('u_bx'), this.basis[0]);
    gl.uniform3fv(this.pSky.u('u_by'), this.basis[1]);
    gl.uniform3fv(this.pSky.u('u_bz'), this.basis[2]);
    const tanH = Math.tan(this.fov * 0.5);
    gl.uniform2f(this.pSky.u('u_tan'), tanH * this.aspect, tanH);
    gl.uniform1f(this.pSky.u('u_t'), t);
    gl.bindVertexArray(this.vaoEmpty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. 3D 海面（掛載水波高度圖與岸線遮罩）
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.useProgram(this.pSea.p);
    gl.uniform1i(this.pSea.u('u_tex'), 0);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.pondTargets ? this.pondTargets[0].t : this.noiseTex);
    gl.uniform1i(this.pSea.u('u_rip'), 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.landMaskTex);
    gl.uniform1i(this.pSea.u('u_landMask'), 3);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform4f(
      this.pSea.u('u_pond'),
      this.pondCenter[0],
      this.pondCenter[1],
      this.pondSize,
      (this.pondTargets && this.pondActive && !this.reducedMotion) ? 1.0 : 0.0
    );
    gl.uniform4fv(this.pSea.u('u_maskBounds'), this.maskBounds);
    gl.uniformMatrix4fv(this.pSea.u('u_VP'), false, this.VP);
    gl.uniform2f(this.pSea.u('u_center'), this.cam.target[0], this.cam.target[2]);
    gl.uniform3fv(this.pSea.u('u_cam'), this.eye);
    gl.uniform1f(this.pSea.u('u_t'), t);
    // 海面有字的地方把碎光收一點，群島那邊維持原樣；跟著鏡頭慢慢過渡
    const wantGlint = this.world?.place ? 0.42 : 1;
    this.glint = this.glint === undefined ? wantGlint : this.glint + (wantGlint - this.glint) * 0.03;
    if (Math.abs(this.glint - wantGlint) < 0.01) this.glint = wantGlint;
    gl.uniform1f(this.pSea.u('u_glint'), this.glint);
    gl.bindVertexArray(this.vaoSea);
    gl.drawElements(gl.TRIANGLES, this.seaIdxCount, gl.UNSIGNED_INT, 0);

    // 2b2. 水下的暗礁
    this.world?.drawUnder(t);

    // 3. 161 座合併地形島嶼（1 次 Draw Call！）
    if (this.mergedIslIdxCount > 0) {
      this._uploadIslandStates();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.islStateTex);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.useProgram(this.pIsland.p);
      gl.uniform1i(this.pIsland.u('u_tex'), 0);
      gl.uniform1i(this.pIsland.u('u_state'), 1);
      gl.uniformMatrix4fv(this.pIsland.u('u_VP'), false, this.VP);
      gl.uniform3fv(this.pIsland.u('u_cam'), this.eye);
      gl.uniform1f(this.pIsland.u('u_t'), t);
      gl.bindVertexArray(this.vaoMergedIslands);
      gl.drawElements(gl.TRIANGLES, this.mergedIslIdxCount, gl.UNSIGNED_INT, 0);
      gl.disable(gl.CULL_FACE);
    }

    // 3b. 六維的山稜
    this.world?.drawRidges(t);

    // 4. Instanced 燈塔與碼頭（2 次 Draw Call）
    if (this.lhCount > 0 || this.pierCount > 0) {
      gl.useProgram(this.pProp.p);
      gl.uniformMatrix4fv(this.pProp.u('u_VP'), false, this.VP);
      gl.uniform3fv(this.pProp.u('u_cam'), this.eye);
      gl.uniform1f(this.pProp.u('u_t'), t);
      if (this.lhCount > 0) {
        gl.bindVertexArray(this.vaoLighthouse);
        gl.drawElementsInstanced(gl.TRIANGLES, this.lhIdxCount, gl.UNSIGNED_SHORT, 0, this.lhCount);
      }
      if (this.pierCount > 0) {
        gl.bindVertexArray(this.vaoPier);
        gl.drawElementsInstanced(gl.TRIANGLES, this.pierIdxCount, gl.UNSIGNED_SHORT, 0, this.pierCount);
      }
    }

    // 5. Instanced 95 艘船（1 次 Draw Call）
    if (this.shipCount > 0) {
      this._drawShips(gl, t);
    }

    // 6. 靜態水道＋動態航跡與船首浪
    this._drawRibbons(gl, t);

    // 7. 燈火與光暈點
    this.world?.layout(this._lastDt || 0.016);
    this._drawLights(gl, t);
    // 7b. 站在海上的字與照片
    this.world?.draw(gl, t);

    // 8. 柔邊暗角（無底板無框線）
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.pScrim.p);
    gl.uniform2f(this.pScrim.u('u_res'), this.width, this.height);
    const rr = this.scrimRect;
    gl.uniform4f(this.pScrim.u('u_rightRect'), rr ? rr.left : 0, rr ? rr.top : 0, rr ? rr.right : 0, rr ? rr.bottom : 0);
    gl.uniform1f(this.pScrim.u('u_soft'), this.scrimSoft ? 0.40 : 0.84);
    const lr = this.leftScrimRect;
    gl.uniform4f(this.pScrim.u('u_leftRect'), lr ? lr.left : 0, lr ? lr.top : 0, lr ? lr.right : 0, lr ? lr.bottom : 0);
    gl.uniform1f(this.pScrim.u('u_botH'), this.voyageMode ? 120.0 : 54.0);
    gl.bindVertexArray(this.vaoEmpty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.depthMask(true);

    if (this.onFrame) this.onFrame();
  }

  _drawShips(gl, t) {
    const ships = this.arch.ships;
    const buf = this.shipInstBuf;
    const searchShips = this.searchMatchedShips;
    const searchOn = !!(searchShips && searchShips.size > 0);
    let p = 0;

    for (let i = 0; i < ships.length; i++) {
      const s = ships[i];
      const isSel = this.voyageMode && this.activeShip === s;
      const hw = this.hoverShipWeights.get(s.name) || 0;
      let hi = searchOn ? (searchShips.has(s.name) ? 1.0 : -1.0) : (this.voyageMode && !isSel ? -0.65 : 0.0);
      if (hw > 0.001) {
        hi = Math.max(hi, hw);
      }
      const bob = this.reducedMotion ? 0 : Math.sin(t * 1.9 + i * 1.7) * 0.028;
      const pitch = this.reducedMotion ? 0 : Math.cos(t * 1.5 + i * 2.1) * 0.045 + (isSel ? this.shipSpeed * -0.06 : 0);
      const roll = s.roll + (this.reducedMotion ? 0 : Math.sin(t * 1.3 + i * 1.1) * 0.04);
      const sc = (isSel ? 1.48 : (hi > 0.5 && !hw ? 1.25 : 0.92)) + hw * 0.08;

      buf[p++] = s.x;
      buf[p++] = 0.03 + bob + hw * 0.14; // 滑過時船身輕輕浮起一點
      buf[p++] = s.z;
      buf[p++] = s.yaw;
      buf[p++] = roll;
      buf[p++] = pitch;
      buf[p++] = sc;
      buf[p++] = Math.max(s.litLevel, hw * 0.85);
      buf[p++] = isSel ? 1.0 : 0.0;
      buf[p++] = hi;
    }

    gl.useProgram(this.pShip.p);
    gl.uniformMatrix4fv(this.pShip.u('u_VP'), false, this.VP);
    gl.uniform3fv(this.pShip.u('u_cam'), this.eye);
    gl.uniform1f(this.pShip.u('u_t'), t);
    gl.bindVertexArray(this.vaoShip);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufShipInst);
    gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW);
    gl.drawElementsInstanced(gl.TRIANGLES, this.shipIdxCount, gl.UNSIGNED_SHORT, 0, this.shipCount);
  }

  _drawRibbons(gl, t) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.useProgram(this.pRibbon.p);
    gl.uniformMatrix4fv(this.pRibbon.u('u_VP'), false, this.VP);
    gl.uniform2f(this.pRibbon.u('u_res'), this.width, this.height);
    gl.uniform1f(this.pRibbon.u('u_tanHalfFov'), Math.tan(this.fov * 0.5));
    gl.uniform1f(this.pRibbon.u('u_t'), t);
    gl.uniform1f(this.pRibbon.u('u_reduced'), this.reducedMotion ? 1.0 : 0.0);

    // 靜態島群水道（1 次 Draw Call）
    if (this.staticChanVertCount > 0) {
      gl.bindVertexArray(this.vaoStaticChan);
      gl.drawArrays(gl.TRIANGLES, 0, this.staticChanVertCount);
    }

    // 動態航跡＋船首浪＋目標海面光圈＋滑過金圈／水道／預覽航線
    const dyn = [];
    const pushRing = (cx, cz, r, halfW, maxHalfPx, col, dash = 0) => {
      const segs = 40;
      const pts = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push([cx + Math.cos(a) * r, 0.06, cz + Math.sin(a) * r]);
      }
      this._appendRibbon(dyn, pts, halfW, maxHalfPx, col, 0, dash, true);
    };

    // 1. 滑過主峰：帶出它的水道微亮
    if (this.harbourChannelCurves && this.hoverHarbourWeights.size > 0) {
      for (const [hId, hw] of this.hoverHarbourWeights) {
        if (hw <= 0.005) continue;
        const curves = this.harbourChannelCurves.get(hId);
        if (!curves) continue;
        for (const c of curves) {
          const col = c.isReturn
            ? [0.70, 0.90, 1.0, 0.36 * hw]
            : [1.0, 0.84, 0.52, (c.isMainLink ? 0.28 : 0.44) * hw];
          this._appendRibbon(dyn, c.pts, 0.11, 2.0, col, 0, c.isReturn ? 0.55 : 0, false);
        }
      }
    }

    // 2. 滑過島嶼（小島或主峰）：岸邊一圈細金光亮起
    if (this.hoverIslandWeights.size > 0 && this.arch) {
      for (const [key, hw] of this.hoverIslandWeights) {
        if (hw <= 0.005) continue;
        const isl = this.arch.islandByKey.get(key);
        if (!isl) continue;
        pushRing(isl.wx, isl.wz, isl.coastR + 0.16, 0.085, 2.0, [1.0, 0.85, 0.54, 0.74 * hw], 0);
      }
    }

    // 3. 滑過船：淡線預先顯示這趟航程（只有一段或沒有航程的不顯示線）
    if (this.hoverShipWeights.size > 0 && this.arch && this.getRoute) {
      for (const [name, hw] of this.hoverShipWeights) {
        if (hw <= 0.005) continue;
        if (this.voyageMode && this.activeShip?.name === name) continue;
        const ship = this.arch.shipByName.get(name);
        const legs = ship?.voyage?.legs || [];
        if (legs.length <= 1) continue;
        const route = this.getRoute(ship.voyage);
        const paths = route?.paths || [];
        if (!paths.length) continue;

        // 合併整趟航程為一條連續平滑折線（長案最多顯示最近 28 段避免過度擁擠）
        const startIdx = paths.length > 28 ? paths.length - 28 : 0;
        const merged = [];
        for (let i = startIdx; i < paths.length; i++) {
          const segPts = paths[i];
          for (let k = (i === startIdx ? 0 : 1); k < segPts.length; k++) {
            merged.push([segPts[k][0], 0.072, segPts[k][1]]);
          }
        }
        if (merged.length >= 2) {
          this._appendRibbon(dyn, this._roundCorners(merged), 0.11, 2.0, [1.0, 0.84, 0.54, 0.44 * hw], 0, 0.65, false);
        }
      }
    }

    // 4. 開船航跡（各段共用端點合併成連續平滑的一條，近鏡螢幕寬度上限約 5px）
    if (this.voyageMode && this.activeRoute) {
      const paths = this.activeRoute.paths;
      const scheduled = this.activeRoute.scheduled;
      const reachedIdx = this.sailAnim
        ? Math.min(this.sailAnim.fromIdx, this.sailAnim.toIdx)
        : this.activeLegIdx;
      const totalP = paths.length;

      // 4a. 已走過的連續實線／預定段（依連續同型態合併，共用端點、無粗細突變）
      const flushVisitedGroup = (pts, alphas, isSched) => {
        if (pts.length < 2) return;
        const colFn = (idx, total) => {
          const a = alphas[Math.round((idx / Math.max(1, total)) * (alphas.length - 1))] ?? 1.0;
          return isSched
            ? [0.60, 0.90, 1.0, 0.68 * a]
            : [1.0, 0.78, 0.42, 0.88 * a];
        };
        this._appendRibbon(dyn, this._roundCorners(pts), 0.145, 2.5, colFn, isSched ? 0 : 1, isSched ? 0.65 : 0, false);
      };

      let curPts = [];
      let curAlphas = [];
      let curSched = null;
      for (let i = 0; i < Math.min(reachedIdx, totalP); i++) {
        const raw = paths[i];
        if (!raw || raw.length < 2) continue;
        const isSched = !!scheduled[i + 1];
        const a0 = totalP > 20 ? clamp(1 - (reachedIdx - i) / 14, 0.24, 1.0) : 1.0;
        const a1 = totalP > 20 ? clamp(1 - (reachedIdx - 1 - i) / 14, 0.24, 1.0) : 1.0;

        if (curSched !== null && curSched !== isSched) {
          flushVisitedGroup(curPts, curAlphas, curSched);
          curPts = [];
          curAlphas = [];
        }
        curSched = isSched;
        const startK = curPts.length > 0 ? 1 : 0;
        for (let k = startK; k < raw.length; k++) {
          const frac = k / Math.max(1, raw.length - 1);
          curPts.push([raw[k][0], 0.075, raw[k][1]]);
          curAlphas.push(mix(a0, a1, frac));
        }
      }
      if (curPts.length >= 2) {
        flushVisitedGroup(curPts, curAlphas, !!curSched);
      }

      // 4b. 正在航行中的這一段（進度實線＋剩餘虛線）
      if (this.sailAnim) {
        const sailSegIdx = Math.min(this.sailAnim.fromIdx, this.sailAnim.toIdx);
        const fullRaw = paths[sailSegIdx];
        if (fullRaw && fullRaw.length >= 2) {
          const full3 = fullRaw.map(([x, z]) => [x, 0.075, z]);
          this._appendRibbon(dyn, full3, 0.10, 1.9, [0.78, 0.86, 0.96, 0.35], 0, 0.75, false);
        }
        const donePts = [];
        const p = this.sailAnim.path;
        const sx = this.activeShip.x, sz = this.activeShip.z;
        for (let k = 0; k < p.length; k++) {
          donePts.push([p[k][0], 0.08, p[k][1]]);
          if (Math.hypot(p[k][0] - sx, p[k][1] - sz) < 0.65) break;
        }
        donePts.push([sx, 0.08, sz]);
        this._appendRibbon(dyn, this._roundCorners(donePts), 0.15, 2.5, [1.0, 0.84, 0.48, 0.94], 1, 0, false);
      }

      // 4c. 還沒走到的連續虛線（共用端點合併，無接縫）
      const startAhead = this.sailAnim ? Math.min(this.sailAnim.fromIdx, this.sailAnim.toIdx) + 1 : reachedIdx;
      let futPts = [];
      let futAlphas = [];
      let futSched = null;
      const flushFutureGroup = (pts, alphas, isSched) => {
        if (pts.length < 2) return;
        const colFn = (idx, total) => {
          const a = alphas[Math.round((idx / Math.max(1, total)) * (alphas.length - 1))] ?? 1.0;
          return isSched
            ? [0.58, 0.88, 0.98, 0.38 * a]
            : [0.80, 0.86, 0.96, 0.28 * a];
        };
        this._appendRibbon(dyn, pts, 0.10, 1.9, colFn, 0, 0.82, false);
      };

      for (let i = startAhead; i < totalP; i++) {
        const ahead = i - reachedIdx;
        if (totalP > 24 && ahead > 12) break;
        const raw = paths[i];
        if (!raw || raw.length < 2) continue;
        const isSched = !!scheduled[i + 1];
        const f0 = totalP > 24 ? clamp(1 - ahead / 14, 0.22, 1.0) : 1.0;
        const f1 = totalP > 24 ? clamp(1 - (ahead + 1) / 14, 0.22, 1.0) : 1.0;

        if (futSched !== null && futSched !== isSched) {
          flushFutureGroup(futPts, futAlphas, futSched);
          futPts = [];
          futAlphas = [];
        }
        futSched = isSched;
        const startK = futPts.length > 0 ? 1 : 0;
        for (let k = startK; k < raw.length; k++) {
          const frac = k / Math.max(1, raw.length - 1);
          futPts.push([raw[k][0], 0.075, raw[k][1]]);
          futAlphas.push(mix(f0, f1, frac));
        }
      }
      if (futPts.length >= 2) {
        flushFutureGroup(futPts, futAlphas, !!futSched);
      }

      // 船首浪（V 字雙翼浪跡）
      if (this.activeShip && this.shipWakeIntensity > 0.04) {
        const s = this.activeShip;
        const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
        const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
        const bowX = s.x + fx * 0.68;
        const bowZ = s.z + fz * 0.68;
        const wakeLen = 1.65 + this.shipWakeIntensity * 1.4;
        const spread = 0.62 + this.shipWakeIntensity * 0.45;
        const wa = this.shipWakeIntensity * 0.78;
        for (const side of [-1, 1]) {
          const wPts = [];
          for (let k = 0; k <= 8; k++) {
            const u = k / 8;
            const bx = bowX - fx * wakeLen * u + rx * side * spread * Math.pow(u, 0.85);
            const bz = bowZ - fz * wakeLen * u + rz * side * spread * Math.pow(u, 0.85);
            wPts.push([bx, 0.065, bz]);
          }
          this._appendRibbon(dyn, wPts, 0.12 * (0.6 + 0.4 * this.shipWakeIntensity), 2.4, [0.85, 0.94, 1.0, wa], 0, 0, false);
        }
      }

      // 目前停靠站光圈（若 stop=null 則在海上船周圍畫淡青虛圈）
      const curLeg = this.activeVoyage?.legs?.[this.activeLegIdx];
      const curAnchor = this.activeRoute.anchors[this.activeLegIdx];
      if (curLeg?.stop && this.arch.islandByKey.has(curLeg.stop)) {
        const isl = this.arch.islandByKey.get(curLeg.stop);
        pushRing(isl.wx, isl.wz, isl.coastR + 0.25, 0.11, 2.3, [1.0, 0.84, 0.50, 0.78], 0);
      } else if (curAnchor) {
        pushRing(curAnchor[0], curAnchor[1], 1.15, 0.10, 2.1, [0.64, 0.90, 1.0, 0.68], 0.9);
      }
    } else if (this.selectedIsleKey && this.arch?.islandByKey.has(this.selectedIsleKey)) {
      const isl = this.arch.islandByKey.get(this.selectedIsleKey);
      pushRing(isl.wx, isl.wz, isl.coastR + 0.22, 0.11, 2.3, [1.0, 0.84, 0.52, 0.75], 0);
    }

    if (dyn.length > 0) {
      gl.bindVertexArray(this.vaoDynRibbon);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufDynRibbon);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dyn), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, dyn.length / 15);
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  _drawLights(gl, t) {
    if (!this.arch) return;
    const pts = [];
    const searchIslands = this.searchMatchedIslands;
    const searchShips = this.searchMatchedShips;
    const searchOn = !!((searchIslands && searchIslands.size > 0) || (searchShips && searchShips.size > 0));

    // 島嶼燈火（主峰燈火、燈塔亮點、碼頭青燈、活躍步驟點＋滑過微亮）
    for (const isl of this.arch.islands) {
      if (!isl.lamps.length) continue;
      const hw = this.hoverIslandWeights.get(isl.key) || 0;
      const isMatch = !searchOn || (searchIslands && searchIslands.has(isl.key));
      const isLit = isl.key === this.selectedIsleKey || (searchOn && isMatch) || isl.key === 'jj' || hw > 0.2;
      const dim = Math.max(hw, searchOn && !isMatch ? 0.18 : (this.voyageMode && isl.harbourId !== this.activeVoyage?.harbour ? 0.35 : 1.0));

      for (let i = 0; i < isl.lamps.length; i++) {
        const [lx, ly, lz] = isl.lamps[i];
        if (isl.kind === 'end') {
          const pulse = this.reducedMotion ? 1 : (0.82 + 0.18 * Math.sin(t * 2.4 + isl.index));
          pts.push(lx, ly, lz, (26 + 8 * hw) * pulse, 1.0, 0.86, 0.56, Math.min(1, 0.95 * dim + 0.15 * hw));
        } else if (isl.kind === 'pier') {
          pts.push(lx, ly, lz, 18 + 7 * hw, 0.55, 0.92, 1.0, Math.min(1, 0.88 * dim + 0.18 * hw));
        } else if (isl.isMain) {
          const sz = (isLit ? 19 : 13) + 5 * hw;
          pts.push(lx, ly, lz, sz, 1.0, 0.78, 0.44, Math.min(1, 0.80 * dim + 0.20 * hw));
        } else {
          const sz = (isLit ? 16 : 9) + 6 * hw;
          pts.push(lx, ly, lz, sz, 1.0, 0.82, 0.52, Math.min(1, 0.65 * dim + 0.30 * hw));
        }
      }
    }

    // 船隻燈光（近 30 天亮暖金光暈；選中／滑過更亮；180 天以上平常不亮燈）
    for (const s of this.arch.ships) {
      const isSel = this.voyageMode && this.activeShip === s;
      const isMatch = searchShips && searchShips.has(s.name);
      const hw = this.hoverShipWeights.get(s.name) || 0;
      if (s.litLevel < 0.3 && !isSel && !isMatch && hw <= 0.02) continue;
      const a = isSel ? 1.0 : Math.max(hw * 0.95, isMatch ? 0.95 : (s.litLevel > 0.8 ? 0.85 : 0.42));
      const sz = isSel ? 28 : Math.max(hw * 22, isMatch ? 22 : (s.litLevel > 0.8 ? 14 : 9));
      pts.push(s.x, 0.34 + hw * 0.14, s.z, sz, 1.0, 0.84, 0.50, a);
    }

    this.world?.lights(pts, t);
    if (!pts.length) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.useProgram(this.pLight.p);
    gl.uniformMatrix4fv(this.pLight.u('u_VP'), false, this.VP);
    gl.uniform1f(this.pLight.u('u_h'), this.height);
    gl.uniform1f(this.pLight.u('u_dpr'), this.dpr);
    gl.bindVertexArray(this.vaoLight);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufLight);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.POINTS, 0, pts.length / 8);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}
