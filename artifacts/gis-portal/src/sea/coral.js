// 身體珊瑚園（全景第二批）：身體山腳下的清澈淺水、圓潤暗礁底座、三種辨識度高的珊瑚（細密分枝／細網扇形／溝紋腦紋）與有氧魚群
import { hashStr } from './chart.js';
import { DIMS_C } from './ridge.js';
import { GLSL_COMMON } from './scene3d.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const F = [0.5263, -0.8503], A = [0.8503, 0.5263];

// 預設放在身體山（k=1）前方山腳淺灣；若有真實 ridge 會自動對齊其位置
export function coralCenterOf(ridges) {
  const fit = ridges?.find((r) => r.d?.id === 'fitness');
  const base = fit ? fit.c : [DIMS_C[0] + A[0] * (-67.5) + F[0] * (-5), DIMS_C[1] + A[1] * (-67.5) + F[1] * (-5)];
  return [base[0] - F[0] * 26, base[1] - F[1] * 26];
}

export function coralPlaceCam(center) {
  return {
    cam: { yaw: -31.8, pitch: 29, dist: 33, target: [center[0], 0.3, center[1] - F[1] * 1.2] },
    tall: { yaw: -31.8, pitch: 52, dist: 46, target: [center[0] - F[0] * 7.5, 0.1, center[1] - F[1] * 7.5] },
  };
}

/** 依天數（優先）或本週活力 level(0~1) 算出鮮活度 1(飽滿發光) → 0(白化不發光) */
export function coralVitality(days, level) {
  if (typeof days === 'number' && Number.isFinite(days)) {
    const d = Math.max(0, days);
    if (d <= 2) return 1;
    const t = clamp((d - 2) / 12, 0, 1);
    return Math.pow(1 - t, 1.35);
  }
  if (typeof level === 'number' && Number.isFinite(level)) {
    return clamp(level, 0, 1);
  }
  return 0.2;
}

/** 由資料算出整園副標一句話（有 days 用天數、沒有 days 用 level 判斷，絕不編造天數） */
export function bodySummary(body) {
  if (!body) return '';
  const td = body.week?.trainingDays;
  const parts = body.parts || [];
  const hasDays = parts.some((p) => typeof p.days === 'number');
  const bleached = hasDays
    ? parts.filter((p) => p.over60 || p.days >= 12).sort((a, b) => (b.days ?? 999) - (a.days ?? 999)).slice(0, 2).map((p) => p.name)
    : parts.filter((p) => (p.level ?? 0) <= 0.2).sort((a, b) => (a.level ?? 0) - (b.level ?? 0)).slice(0, 2).map((p) => p.name);
  const fading = hasDays
    ? parts.filter((p) => typeof p.days === 'number' && p.days >= 7 && p.days < 12).sort((a, b) => (b.days ?? 0) - (a.days ?? 0)).slice(0, 2).map((p) => p.name)
    : parts.filter((p) => (p.level ?? 0) > 0.2 && (p.level ?? 0) < 0.6).sort((a, b) => (a.level ?? 0) - (b.level ?? 0)).slice(0, 2).map((p) => p.name);
  const head = typeof td === 'number' ? `上週練了 ${td} 天，` : '';
  if (bleached.length >= 2) return `${head}${bleached[0]}和${bleached[1]}已經褪白`;
  if (bleached.length === 1) return `${head}${bleached[0]}已經褪白`;
  if (fading.length >= 2) return `${head}${fading[0]}和${fading[1]}開始褪色`;
  if (fading.length === 1) return `${head}${fading[0]}開始褪色`;
  return `${head}各部位色澤都還飽滿`;
}

// 8 部位的珊瑚主色（鮮活時）與明確的單一種類：0=細密分枝、1=細網扇形、2=圓球腦紋
const PART_STYLE = {
  腿:     { col: [1.00, 0.45, 0.24], shape: 0 }, // 分枝鹿角
  胸:     { col: [0.98, 0.40, 0.56], shape: 1 }, // 扇形細網
  臀:     { col: [0.98, 0.72, 0.28], shape: 2 }, // 圓球腦紋
  肩:     { col: [0.28, 0.88, 0.80], shape: 1 }, // 扇形細網
  二頭肌: { col: [0.92, 0.46, 0.82], shape: 0 }, // 分枝鹿角
  三頭肌: { col: [1.00, 0.58, 0.32], shape: 1 }, // 扇形細網
  核心:   { col: [0.38, 0.90, 0.64], shape: 2 }, // 圓球腦紋
  背:     { col: [0.96, 0.40, 0.36], shape: 0 }, // 分枝鹿角
};
const FALLBACK_COLS = [
  [1.00, 0.45, 0.24], [0.98, 0.40, 0.56], [0.98, 0.72, 0.28], [0.28, 0.88, 0.80],
  [0.92, 0.46, 0.82], [1.00, 0.58, 0.32], [0.38, 0.90, 0.64], [0.96, 0.40, 0.36],
];

// 桌機 4 欄 × 2 列（佔畫面寬約 70%，離山腳暗處稍前移）；手機 2 欄 × 4 列（全數落在 390 寬內不裁切）
const DESK_SLOTS = [
  [-11.2,  2.8], [-3.8,  3.4], [ 3.8,  3.4], [ 11.2,  2.8],
  [-10.6, -4.0], [-3.5, -3.5], [ 3.5, -3.5], [ 10.6, -4.0],
];
const MOB_SLOTS = [
  [-4.6,  4.4], [ 4.6,  4.4],
  [-4.6, -1.8], [ 4.6, -1.8],
  [-4.6, -8.0], [ 4.6, -8.0],
  [-4.6, -14.2], [ 4.6, -14.2],
];

// 所有珊瑚名字統一用同一個亮色（不隨珊瑚本身變色，避免暗處讀不到）
const UNIFIED_LABEL_COL = [0.95, 0.96, 0.92];

export function buildCoralThings(life, ridges, narrow = false) {
  const body = life.body;
  if (!body || !Array.isArray(body.parts) || body.parts.length === 0) return null;
  const center = coralCenterOf(ridges);
  const things = [];
  const clusters = [];
  const slots = narrow ? MOB_SLOTS : DESK_SLOTS;

  body.parts.forEach((p, i) => {
    const slot = slots[i % slots.length];
    const x = center[0] + A[0] * slot[0] + F[0] * slot[1];
    const z = center[1] + A[1] * slot[0] + F[1] * slot[1];
    const vit = coralVitality(p.days, p.level);
    const st = PART_STYLE[p.name] || { col: FALLBACK_COLS[i % FALLBACK_COLS.length], shape: i % 3 };
    const hasDays = typeof p.days === 'number' && Number.isFinite(p.days);
    const bleached = p.over60 ? true : hasDays ? p.days >= 10 : (typeof p.level === 'number' && p.level <= 0.2);
    const scale = p.sessions28 > 0
      ? clamp(0.84 + Math.sqrt(p.sessions28) * 0.24, 0.86, 1.48)
      : (typeof p.level === 'number' ? clamp(0.86 + clamp(p.level, 0, 1) * 0.42, 0.86, 1.36) : 0.96);
    const text = p.over60 ? `${p.name}　超過 60 天沒練` : hasDays && bleached ? `${p.name}　${p.days} 天沒練` : p.name;
    const thing = {
      place: 'body', id: p.name, coralPart: true,
      text, full: p.name,
      x, y: 1.72 + scale * 0.36, z, h: narrow ? 1.18 : 1.28,
      col: UNIFIED_LABEL_COL, lamp: 0, d: p.lastDate || undefined,
      vit, scale, shape: st.shape, baseCol: st.col, raw: p,
    };
    things.push(thing);
    clusters.push({ thing, x, z, vit, scale, shape: st.shape, col: st.col, seed: hashStr('coral-' + p.name) });
  });

  // 有氧＝穿梭在珊瑚間的魚群
  const hasCardio = typeof body.cardio7 === 'number'; // 沒有週報就不寫分鐘數，也不放魚
  const cardioMin = Math.max(0, body.cardio7 || 0);
  const fishCount = !hasCardio ? 0 : clamp(Math.round(12 + cardioMin * 0.34), 12, 68);
  const cardioOffF = narrow ? -18.6 : -8.6;
  const cardioThing = {
    place: 'body', id: '有氧', coralCardio: true,
    text: `上週有氧　${cardioMin} 分`, full: '有氧',
    x: center[0] + F[0] * cardioOffF, y: 1.15, z: center[1] + F[1] * cardioOffF, h: narrow ? 1.05 : 1.12,
    col: UNIFIED_LABEL_COL, lamp: 0,
    raw: { id: '有氧', name: '有氧', cardio7: cardioMin, week: body.week },
  };
  if (hasCardio) things.push(cardioThing);

  return { center, things, clusters, fishCount, cardioMin, narrow };
}

// ── 幾何輔助：8 floats / vertex (pos3, norm3, uvTip2) ──
function pushTri(vs, ix, p0, p1, p2, uv0 = [0, 0], uv1 = [0, 0], uv2 = [0, 0]) {
  const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
  const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
  let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
  const l = Math.hypot(nx, ny, nz) || 1;
  nx /= l; ny /= l; nz /= l;
  const base = vs.length / 8;
  vs.push(p0[0], p0[1], p0[2], nx, ny, nz, uv0[0], uv0[1]);
  vs.push(p1[0], p1[1], p1[2], nx, ny, nz, uv1[0], uv1[1]);
  vs.push(p2[0], p2[1], p2[2], nx, ny, nz, uv2[0], uv2[1]);
  ix.push(base, base + 1, base + 2);
}

/** 0. 低矮圓潤暗礁底座（貼海床，有明暗，不搶珊瑚風采） */
function genReefRock() {
  const vs = [], ix = [];
  const stacks = 7, slices = 16;
  const pt = (i, j) => {
    const phi = (i / stacks) * (Math.PI * 0.48);
    const th = (j / slices) * Math.PI * 2;
    const sx = Math.sin(phi) * Math.cos(th);
    const sy = Math.cos(phi);
    const sz = Math.sin(phi) * Math.sin(th);
    const wob = 1.0 + 0.14 * Math.sin(th * 3 + 0.5) + 0.08 * Math.cos(th * 5 - 0.8);
    return [sx * 1.12 * wob, Math.max(0.0, sy * 0.30 * (0.9 + 0.1 * wob)), sz * 0.96 * wob];
  };
  for (let i = 0; i < stacks; i++) {
    for (let j = 0; j < slices; j++) {
      const p00 = pt(i, j), p10 = pt(i + 1, j), p01 = pt(i, j + 1), p11 = pt(i + 1, j + 1);
      pushTri(vs, ix, p00, p10, p01);
      pushTri(vs, ix, p01, p10, p11);
    }
  }
  return { vs: new Float32Array(vs), ix: new Uint16Array(ix) };
}

/** 1. 細密分枝珊瑚：18 支主枝＋二次分岔（單株約 54 根分枝，搭配層次配置每叢 55～80 根細枝，尖端較亮） */
function genBranchCoral() {
  const vs = [], ix = [];
  const addTube = (pts, r0, r1, tip0, tip1, sides = 4) => {
    const rings = [];
    const tips = [];
    for (let k = 0; k < pts.length; k++) {
      const t = k / Math.max(1, pts.length - 1);
      const r = r0 * (1 - t) + r1 * t;
      const tip = tip0 * (1 - t) + tip1 * t;
      const p = pts[k];
      const prev = pts[Math.max(0, k - 1)], next = pts[Math.min(pts.length - 1, k + 1)];
      let tx = next[0] - prev[0], ty = next[1] - prev[1], tz = next[2] - prev[2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const up = Math.abs(ty) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      let ux = ty * up[2] - tz * up[1], uy = tz * up[0] - tx * up[2], uz = tx * up[1] - ty * up[0];
      const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
      const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
      const ring = [];
      for (let s = 0; s < sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const c = Math.cos(a) * r, sn = Math.sin(a) * r;
        ring.push([p[0] + ux * c + vx * sn, p[1] + uy * c + vy * sn, p[2] + uz * c + vz * sn]);
      }
      rings.push(ring);
      tips.push(tip);
    }
    for (let k = 0; k < rings.length - 1; k++) {
      for (let s = 0; s < sides; s++) {
        const ns = (s + 1) % sides;
        pushTri(vs, ix, rings[k][s], rings[k][ns], rings[k + 1][s], [0, tips[k]], [0, tips[k]], [0, tips[k + 1]]);
        pushTri(vs, ix, rings[k][ns], rings[k + 1][ns], rings[k + 1][s], [0, tips[k]], [0, tips[k + 1]], [0, tips[k + 1]]);
      }
    }
    const tipP = pts[pts.length - 1], lastRing = rings[rings.length - 1];
    const cap = [tipP[0], tipP[1] + r1 * 1.1, tipP[2]];
    for (let s = 0; s < sides; s++) {
      pushTri(vs, ix, lastRing[s], lastRing[(s + 1) % sides], cap, [0, tip1], [0, tip1], [0, 1]);
    }
  };

  // 三層放射分枝（內圈高、中圈舒展、外圈低展），共 16 主枝 × 二次分岔 = 48+ 細枝尖端
  const tiers = [
    { count: 5, rad: 0.36, h: 1.02, r0: 0.052, r1: 0.017, off: 0.2 },
    { count: 6, rad: 0.62, h: 0.84, r0: 0.048, r1: 0.015, off: 0.7 },
    { count: 5, rad: 0.82, h: 0.60, r0: 0.044, r1: 0.014, off: 1.3 },
  ];
  for (const tr of tiers) {
    for (let b = 0; b < tr.count; b++) {
      const a = (b / tr.count) * Math.PI * 2 + tr.off;
      const dx = Math.cos(a), dz = Math.sin(a);
      const h = tr.h * (0.88 + 0.22 * ((b * 7) % 3) * 0.5);
      const p0 = [dx * 0.05, 0.14, dz * 0.05];
      const p1 = [dx * tr.rad * 0.42, 0.14 + h * 0.38, dz * tr.rad * 0.42];
      const p2 = [dx * tr.rad * 0.78, 0.14 + h * 0.74, dz * tr.rad * 0.78];
      const p3 = [dx * tr.rad * 1.02, 0.14 + h * 1.04, dz * tr.rad * 1.02];
      addTube([p0, p1, p2, p3], tr.r0, tr.r1, 0.0, 1.0, 4);

      // 第一次分岔（兩個細側枝）
      for (const side of [-1, 1]) {
        const a2 = a + side * 0.52;
        const sx = Math.cos(a2), sz = Math.sin(a2);
        const q1 = [p1[0] + sx * 0.18, p1[1] + h * 0.26, p1[2] + sz * 0.18];
        const q2 = [q1[0] + sx * 0.15, q1[1] + h * 0.25, q1[2] + sz * 0.15];
        addTube([p1, q1, q2], tr.r0 * 0.62, tr.r1 * 0.78, 0.35, 1.0, 4);

        // 第二次分岔（高段再分出一根更細的嫩枝）
        if (side > 0) {
          const a3 = a - 0.36;
          const t1 = [p2[0] + Math.cos(a3) * 0.14, p2[1] + h * 0.22, p2[2] + Math.sin(a3) * 0.14];
          addTube([p2, t1], tr.r0 * 0.46, tr.r1 * 0.72, 0.65, 1.0, 4);
        }
      }
    }
  }
  return { vs: new Float32Array(vs), ix: new Uint16Array(ix) };
}

/** 2. 細網扇形珊瑚：三片輕微錯落的有機彎曲扇面（著色器以程序網格雕出細緻海扇枝脈與鏤空細網） */
function genFanCoral() {
  const vs = [], ix = [];
  const sheets = [
    { yaw: 0.0, tilt: 0.06, sc: 1.05, ox: 0, oz: 0 },
    { yaw: 0.42, tilt: 0.14, sc: 0.84, ox: 0.18, oz: -0.14 },
    { yaw: -0.46, tilt: -0.12, sc: 0.80, ox: -0.20, oz: 0.12 },
  ];
  const NU = 16, NV = 12;
  for (const sh of sheets) {
    const cs = Math.cos(sh.yaw), sn = Math.sin(sh.yaw);
    const grid = [];
    for (let j = 0; j <= NV; j++) {
      const v = j / NV; // 0=根部 -> 1=扇緣
      const row = [];
      for (let i = 0; i <= NU; i++) {
        const u = (i / NU) * 2 - 1; // -1..1
        const ang = u * 1.18;
        const r = (0.12 + v * 1.18) * (0.86 + 0.14 * Math.cos(u * 2.4)) * sh.sc;
        const lx = Math.sin(ang) * r;
        const ly = 0.16 + Math.cos(ang * 0.72) * r * 0.92;
        const lz = (Math.sin(u * 3.8 + v * 2.6) * 0.16 * v + v * sh.tilt) * sh.sc;
        const wx = sh.ox + lx * cs - lz * sn;
        const wz = sh.oz + lx * sn + lz * cs;
        row.push({ p: [wx, ly, wz], uv: [u, v] });
      }
      grid.push(row);
    }
    for (let j = 0; j < NV; j++) {
      for (let i = 0; i < NU; i++) {
        const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i], d = grid[j + 1][i + 1];
        pushTri(vs, ix, a.p, b.p, c.p, a.uv, b.uv, c.uv);
        pushTri(vs, ix, b.p, d.p, c.p, b.uv, d.uv, c.uv);
      }
    }
  }
  return { vs: new Float32Array(vs), ix: new Uint16Array(ix) };
}

/** 3. 腦紋珊瑚：圓潤球體帶深彎曲迷宮溝紋（幾何位移＋著色器溝谷明暗） */
function genBrainCoral() {
  const vs = [], ix = [];
  const stacks = 20, slices = 32;
  const sample = (i, j) => {
    const phi = (i / stacks) * (Math.PI * 0.56);
    const th = (j / slices) * Math.PI * 2;
    const sx = Math.sin(phi) * Math.cos(th);
    const sy = Math.cos(phi);
    const sz = Math.sin(phi) * Math.sin(th);
    // 彎曲迷宮腦紋
    const w1 = Math.sin(sx * 10.5 + Math.sin(sz * 6.8) * 2.1);
    const w2 = Math.cos(sz * 9.8 + Math.sin(sx * 7.2) * 1.9);
    const ridge = Math.sin((w1 + w2) * 2.35);
    const groove01 = clamp(0.5 + 0.5 * ridge, 0, 1);
    const disp = (groove01 - 0.5) * 0.11 * Math.sin(phi * 1.55);
    const r = (0.82 + disp) * (1.0 - 0.05 * Math.cos(th * 3));
    return {
      p: [sx * r * 1.06, Math.max(0.08, 0.14 + sy * r * 0.88), sz * r * 0.98],
      uv: [sy, groove01],
    };
  };
  for (let i = 0; i < stacks; i++) {
    for (let j = 0; j < slices; j++) {
      const p00 = sample(i, j), p10 = sample(i + 1, j), p01 = sample(i, j + 1), p11 = sample(i + 1, j + 1);
      pushTri(vs, ix, p00.p, p10.p, p01.p, p00.uv, p10.uv, p01.uv);
      pushTri(vs, ix, p01.p, p10.p, p11.p, p01.uv, p10.uv, p11.uv);
    }
  }
  return { vs: new Float32Array(vs), ix: new Uint16Array(ix) };
}

/** 有氧魚群單隻魚幾何（流線魚身＋分叉尾鰭，朝 +Z 游） */
function genFishGeo() {
  const vs = [], ix = [];
  const nose = [0, 0, 0.24], tailMid = [0, 0, -0.18];
  const top = [0, 0.068, 0.02], bot = [0, -0.055, 0.02];
  const left = [-0.042, 0, 0.03], right = [0.042, 0, 0.03];
  const pushF = (p0, p1, p2) => {
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
    const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1;
    const b = vs.length / 6;
    vs.push(p0[0], p0[1], p0[2], nx / l, ny / l, nz / l);
    vs.push(p1[0], p1[1], p1[2], nx / l, ny / l, nz / l);
    vs.push(p2[0], p2[1], p2[2], nx / l, ny / l, nz / l);
    ix.push(b, b + 1, b + 2);
  };
  pushF(nose, top, right); pushF(nose, right, bot); pushF(nose, bot, left); pushF(nose, left, top);
  pushF(tailMid, right, top); pushF(tailMid, bot, right); pushF(tailMid, left, bot); pushF(tailMid, top, left);
  const tTop = [0, 0.09, -0.32], tBot = [0, -0.08, -0.32], tIn = [0, 0, -0.24];
  pushF(tailMid, tTop, tIn); pushF(tailMid, tIn, tBot);
  return { vs: new Float32Array(vs), ix: new Uint16Array(ix) };
}

export class CoralRenderer {
  constructor(gl, meta) {
    this.gl = gl;
    this.meta = meta;
    this.built = false;
    this.disposed = false;
    this._lazyTimer = setTimeout(() => { if (!this.disposed) this.ensureBuilt(); }, 130);
  }

  ensureBuilt() {
    if (this.built || this.disposed) return;
    this.built = true;
    clearTimeout(this._lazyTimer);
    this._buildBasin();
    this._buildCorals();
    this._buildFish();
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

  _buildBasin() {
    const gl = this.gl;
    const [cx, cz] = this.meta.center;
    const R = 23.0;
    const q = new Float32Array([
      cx - R, 0.03, cz - R, -1, -1,
      cx + R, 0.03, cz - R,  1, -1,
      cx - R, 0.03, cz + R, -1,  1,
      cx + R, 0.03, cz + R,  1,  1,
    ]);
    this.vaoBasin = gl.createVertexArray();
    this.vboBasin = gl.createBuffer();
    gl.bindVertexArray(this.vaoBasin);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vboBasin);
    gl.bufferData(gl.ARRAY_BUFFER, q, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.bindVertexArray(null);

    this.pBasin = this._compile(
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
      uniform float u_dim;
      out vec4 o;
      void main() {
        float r = length(v_q);
        if (r > 1.0) discard;
        float fade = smoothstep(1.0, 0.24, r);
        vec2 p = v_q * 6.5;
        float c1 = sin(p.x * 2.1 + u_t * 0.9 + sin(p.y * 1.7 - u_t * 0.6));
        float c2 = cos(p.y * 2.4 - u_t * 0.7 + cos(p.x * 1.9 + u_t * 0.8));
        float caustic = pow(clamp(0.5 + 0.5 * c1 * c2, 0.0, 1.0), 3.0);
        vec3 deepWater = vec3(0.010, 0.048, 0.068);
        vec3 shallowSand = vec3(0.028, 0.115, 0.132);
        vec3 col = mix(deepWater, shallowSand, fade * 0.82) + vec3(0.14, 0.34, 0.38) * caustic * fade * 0.38;
        float D = length(u_cam - v_w);
        float a = fade * 0.80 * u_dim * exp(-D * D * 0.00008);
        o = vec4(tonemap(col, gl_FragCoord.xy, u_t) * a, a);
      }`
    );
  }

  _buildCorals() {
    const gl = this.gl;
    this.pCoral = this._compile(
      `#version 300 es
      layout(location=0) in vec3 a_pos;
      layout(location=1) in vec3 a_norm;
      layout(location=2) in vec2 a_uv;
      layout(location=3) in vec4 i_posScale; // xyz, scale
      layout(location=4) in vec4 i_colVit;   // rgb, vitality (-1=暗礁底座, 0=白化, 1=鮮豔)
      layout(location=5) in vec3 i_misc;     // yaw, phase, highlight
      uniform mat4 u_VP;
      uniform float u_t;
      uniform float u_kind; // 0=分枝, 1=扇形細網, 2=腦紋, 3=暗礁底座
      out vec3 v_w, v_n, v_col;
      out vec2 v_uv;
      out float v_vit, v_hi, v_h01;
      void main() {
        float swayAmt = u_kind > 2.5 ? 0.0 : (u_kind > 1.5 ? 0.015 : 0.055);
        float sway = sin(u_t * 1.35 + i_misc.y + a_pos.y * 2.2) * swayAmt * a_pos.y;
        float sway2 = cos(u_t * 1.05 + i_misc.y * 1.3) * swayAmt * 0.7 * a_pos.y;
        // 手機選中一叢時，其餘的收掉，不疊成一串
        vec3 p = a_pos * i_posScale.w * (i_misc.z < -0.5 ? 0.0 : 1.0);
        p.x += sway * i_posScale.w;
        p.z += sway2 * i_posScale.w;
        float cs = cos(i_misc.x), sn = sin(i_misc.x);
        vec3 rp = vec3(p.x * cs - p.z * sn, p.y, p.x * sn + p.z * cs);
        vec3 rn = vec3(a_norm.x * cs - a_norm.z * sn, a_norm.y, a_norm.x * sn + a_norm.z * cs);
        v_w = rp + i_posScale.xyz;
        v_n = normalize(rn);
        v_uv = a_uv;
        v_col = i_colVit.rgb;
        v_vit = i_colVit.a;
        v_hi = max(i_misc.z, 0.0);
        v_h01 = clamp(a_pos.y / 1.25, 0.0, 1.0);
        gl_Position = u_VP * vec4(v_w, 1.0);
      }`,
      GLSL_COMMON + `
      in vec3 v_w, v_n, v_col;
      in vec2 v_uv;
      in float v_vit, v_hi, v_h01;
      uniform vec3 u_cam;
      uniform float u_t;
      uniform float u_kind;
      uniform float u_dim;
      out vec4 o;
      void main() {
        vec3 N = normalize(gl_FrontFacing ? v_n : -v_n);
        float D = length(u_cam - v_w);
        vec3 V = (u_cam - v_w) / max(D, 0.001);
        float ndl = max(dot(N, normalize(vec3(0.35, 0.85, 0.38))), 0.0);
        float back = max(dot(N, normalize(vec3(-0.45, 0.35, -0.65))), 0.0);
        float rim = pow(1.0 - max(dot(N, V), 0.0), 2.3);
        float topAO = mix(0.24, 1.08, pow(v_h01, 0.75));

        // 暗礁底座：低矮深色礁石，上亮下暗貼海床
        if (u_kind > 2.5) {
          vec3 rock = mix(vec3(0.020, 0.075, 0.092), vec3(0.055, 0.125, 0.130), max(N.y, 0.0));
          vec3 col = rock * (0.28 + 0.72 * ndl) * topAO;
          col = mix(col, vec3(0.012, 0.085, 0.110), 0.45);
          float fog = 1.0 - exp(-D * D * 0.000012);
          col = mix(col, hazeCol(-V), clamp(fog, 0.0, 1.0));
          // 越往邊緣越融進水裡
          float a = smoothstep(0.0, 0.17, v_h01) * 0.72;
          o = vec4(tonemap(col, gl_FragCoord.xy, u_t) * a, a);
          return;
        }

        // 扇形珊瑚：程序雕出細網海扇（放射主脈＋細密交織橫網）
        float detailShade = 1.0;
        float tipBoost = 0.0;
        if (u_kind > 0.5 && u_kind < 1.5) {
          float u = v_uv.x, v = v_uv.y;
          // 扇形有機輪廓裁切
          float edgeR = length(vec2(u * 0.92, (v - 0.12) * 1.05));
          float ruffle = 0.07 * sin(atan(v, u) * 11.0);
          if (edgeR > 0.98 + ruffle || v < 0.02) discard;
          // 放射主枝脈（隨 v 分岔變密）
          float ang = atan(u, v + 0.18);
          float ribs1 = abs(sin(ang * 14.0 + sin(v * 9.0) * 0.35));
          float ribs2 = abs(sin(ang * 28.0 - sin(v * 14.0) * 0.28));
          float crossNet = abs(sin(v * 44.0 + sin(ang * 16.0) * 0.6));
          float mainRib = smoothstep(0.24, 0.04, ribs1) * (1.0 - v * 0.35);
          float subRib  = smoothstep(0.22, 0.04, ribs2) * smoothstep(0.12, 0.4, v);
          float crossV  = smoothstep(0.28, 0.05, crossNet) * smoothstep(0.08, 0.25, v);
          float stem = smoothstep(0.16, 0.04, abs(u)) * smoothstep(0.28, 0.0, v);
          float net = max(max(mainRib, subRib * 0.85), max(crossV * 0.72, stem));
          if (net < 0.34) discard;
          detailShade = 0.68 + 0.38 * mainRib;
          tipBoost = smoothstep(0.55, 0.98, v) * 0.45;
        } else if (u_kind < 0.5) {
          // 分枝珊瑚：尖端更亮
          tipBoost = pow(clamp(v_uv.y, 0.0, 1.0), 1.8) * 0.65;
        } else {
          // 腦紋珊瑚：溝谷深暗、腦脊明亮
          float gr = v_uv.y;
          detailShade = mix(0.28, 1.18, smoothstep(0.15, 0.85, gr));
          tipBoost = smoothstep(0.70, 1.0, gr) * 0.25;
        }

        // 鮮活色平滑過渡至白化骨白（14 天以上完全不發光）
        vec3 bleached = vec3(0.56, 0.55, 0.52);
        vec3 base = mix(bleached, v_col * 0.92, smoothstep(0.0, 1.0, v_vit));
        // 分枝尖端較亮（鮮活時偏暖亮、白化時略淺）
        base = mix(base, mix(vec3(0.76, 0.75, 0.72), min(vec3(1.0), v_col * 1.38 + vec3(0.18)), v_vit), tipBoost * 0.55);

        float caust = 0.5 + 0.5 * sin(v_w.x * 3.4 + u_t * 1.3) * cos(v_w.z * 3.4 - u_t * 1.0);
        vec3 lit = base * topAO * detailShade * (0.16 + 0.74 * ndl + 0.14 * back + 0.14 * caust * ndl);
        float glow = pow(v_vit, 1.25) * (0.14 + 0.38 * rim + tipBoost * 0.32) * topAO + v_hi * 0.26;
        vec3 col = lit + base * glow + vec3(0.04, 0.18, 0.22) * rim * 0.26;

        // 水色霧化（底部吃水色深、頂部清晰）
        float waterFog = clamp((1.15 - v_w.y * 0.55) * 0.32, 0.04, 0.36);
        col = mix(col, vec3(0.014, 0.078, 0.106), waterFog);

        // 在六維山視角下只留淡淡的水下微光，不與說明文字搶眼
        col *= mix(0.24, 1.0, u_dim);

        float fog = 1.0 - exp(-D * D * 0.000012);
        col = mix(col, hazeCol(-V), clamp(fog, 0.0, 1.0));
        o = vec4(tonemap(col, gl_FragCoord.xy, u_t), 1.0);
      }`
    );

    const geos = [genBranchCoral(), genFanCoral(), genBrainCoral(), genReefRock()];
    const byShape = [[], [], [], []];
    this._instRefs = [];

    for (const cl of this.meta.clusters) {
      // 每個珊瑚叢底下先墊一塊低矮圓潤暗礁石（shape = 3）
      const rIdx = byShape[3].length / 11;
      byShape[3].push(cl.x, 0.02, cl.z, cl.scale * 0.92, 0.03, 0.06, 0.07, -1, cl.seed * 6.28, 0, 0);
      this._instRefs.push({ sh: 3, idx: rIdx, thing: cl.thing });

      // 每叢只長同一種珊瑚，一眼就能辨識是分枝／扇形細網／腦紋圓球
      const sh = cl.shape;
      const subCount = sh === 0 ? 3 : sh === 1 ? 3 : 2;
      for (let j = 0; j < subCount; j++) {
        const ang = (j / subCount) * Math.PI * 2 + cl.seed * 6.28;
        const dist = j === 0 ? 0 : (sh === 2 ? 0.52 : 0.48) * cl.scale;
        const sc = cl.scale * (j === 0 ? 1.18 : (0.74 + hashStr(`${cl.thing.id}-${j}`) * 0.24));
        const px = cl.x + Math.cos(ang) * dist;
        const pz = cl.z + Math.sin(ang) * dist;
        const yaw = hashStr(`y-${cl.thing.id}-${j}`) * Math.PI * 2;
        const phase = hashStr(`p-${cl.thing.id}-${j}`) * Math.PI * 2;
        const idx = byShape[sh].length / 11;
        byShape[sh].push(px, 0.04, pz, sc, cl.col[0], cl.col[1], cl.col[2], cl.vit, yaw, phase, 0);
        this._instRefs.push({ sh, idx, thing: cl.thing });
      }
    }

    this.shapeBatches = geos.map((g, si) => {
      const arr = new Float32Array(byShape[si].length ? byShape[si] : [0, -99, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
      const count = byShape[si].length / 11;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, g.vs, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
      const ibo = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.ix, gl.STATIC_DRAW);
      const inst = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
      [[4, 0], [4, 16], [3, 32]].forEach(([n, off], k) => {
        gl.enableVertexAttribArray(3 + k);
        gl.vertexAttribPointer(3 + k, n, gl.FLOAT, false, 44, off);
        gl.vertexAttribDivisor(3 + k, 1);
      });
      gl.bindVertexArray(null);
      return { vao, vbo, ibo, inst, arr, count, idxCount: g.ix.length, kind: si };
    });
  }

  _buildFish() {
    const gl = this.gl;
    const g = genFishGeo();
    this.pFish = this._compile(
      `#version 300 es
      layout(location=0) in vec3 a_pos;
      layout(location=1) in vec3 a_norm;
      layout(location=2) in vec4 i_orbit;
      layout(location=3) in vec3 i_meta;
      uniform mat4 u_VP;
      uniform vec2 u_center;
      uniform float u_t;
      out vec3 v_n, v_col;
      void main() {
        float ang = u_t * i_orbit.z + i_orbit.w;
        float cx = u_center.x + cos(ang) * i_orbit.x + sin(ang * 2.0) * 1.4;
        float cz = u_center.y + sin(ang) * i_orbit.y;
        float dx = -sin(ang) * i_orbit.x + cos(ang * 2.0) * 2.8;
        float dz = cos(ang) * i_orbit.y;
        float yaw = atan(dx, dz);
        vec3 p = a_pos * i_meta.y;
        p.x += sin(u_t * 8.5 + i_orbit.w * 3.0 - a_pos.z * 9.0) * 0.045 * clamp(-a_pos.z + 0.15, 0.0, 0.6);
        float cs = cos(yaw), sn = sin(yaw);
        vec3 rp = vec3(p.x * cs + p.z * sn, p.y, -p.x * sn + p.z * cs);
        vec3 rn = vec3(a_norm.x * cs + a_norm.z * sn, a_norm.y, -a_norm.x * sn + a_norm.z * cs);
        float cy = i_meta.x + sin(u_t * 1.4 + i_orbit.w) * 0.14;
        v_n = normalize(rn);
        v_col = mix(vec3(0.42, 0.88, 0.96), vec3(0.98, 0.80, 0.44), i_meta.z);
        gl_Position = u_VP * vec4(cx + rp.x, cy + rp.y, cz + rp.z, 1.0);
      }`,
      `#version 300 es
      precision highp float;
      in vec3 v_n, v_col;
      uniform float u_dim;
      out vec4 o;
      void main() {
        float ndl = 0.42 + 0.58 * max(dot(normalize(v_n), normalize(vec3(0.3, 0.9, 0.2))), 0.0);
        o = vec4(v_col * ndl * 1.15 * mix(0.25, 1.0, u_dim), 1.0);
      }`
    );

    const n = this.meta.fishCount;
    const instArr = new Float32Array(n * 7);
    const rxBase = this.meta.narrow ? 2.4 : 3.8;
    const rxSpan = this.meta.narrow ? 4.4 : 8.8;
    for (let i = 0; i < n; i++) {
      const h1 = hashStr('f1-' + i), h2 = hashStr('f2-' + i), h3 = hashStr('f3-' + i);
      const off = i * 7;
      instArr[off] = rxBase + h1 * rxSpan;
      instArr[off + 1] = 2.6 + h2 * 6.2;
      instArr[off + 2] = (i % 3 === 0 ? -1 : 1) * (0.28 + h3 * 0.22);
      instArr[off + 3] = (i / n) * Math.PI * 2 + h1;
      instArr[off + 4] = 0.52 + h2 * 0.65;
      instArr[off + 5] = 0.85 + h3 * 0.55;
      instArr[off + 6] = h1 * 0.75;
    }
    this.fishCount = n;
    this.fishIdxCount = g.ix.length;
    this.vaoFish = gl.createVertexArray();
    gl.bindVertexArray(this.vaoFish);
    this.vboFish = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vboFish);
    gl.bufferData(gl.ARRAY_BUFFER, g.vs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    this.iboFish = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iboFish);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.ix, gl.STATIC_DRAW);
    this.vboFishInst = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vboFishInst);
    gl.bufferData(gl.ARRAY_BUFFER, instArr, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 28, 0); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 28, 16); gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);
  }

  drawUnder(s, t, place) {
    const [cx, cz] = this.meta.center;
    const dx = s.eye[0] - cx, dz = s.eye[2] - cz;
    if (dx * dx + dz * dz > 120 * 120 && place !== 'body') return;
    if (!this.built) this.ensureBuilt();
    const gl = this.gl;
    const dim = place === 'body' ? 1.0 : 0.35;
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.pBasin.p);
    gl.uniformMatrix4fv(this.pBasin.u('u_VP'), false, s.VP);
    gl.uniform3fv(this.pBasin.u('u_cam'), s.eye);
    gl.uniform1f(this.pBasin.u('u_t'), s.reducedMotion ? 0 : t);
    gl.uniform1f(this.pBasin.u('u_dim'), dim);
    gl.bindVertexArray(this.vaoBasin);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  draw(s, t, place, hot, sel) {
    const [cx, cz] = this.meta.center;
    const dx = s.eye[0] - cx, dz = s.eye[2] - cz;
    if (dx * dx + dz * dz > 120 * 120 && place !== 'body') return;
    if (!this.built) this.ensureBuilt();
    const gl = this.gl;
    const animT = s.reducedMotion ? 0 : t;
    const dim = place === 'body' ? 1.0 : 0.18;

    const hiKey = (sel?.id || '') + '|' + (hot?.id || '');
    if (this._lastHiKey !== hiKey) {
      this._lastHiKey = hiKey;
      for (const r of this._instRefs) {
        const b = this.shapeBatches[r.sh];
        b.arr[r.idx * 11 + 10] = this.meta.narrow && sel?.coralPart && sel !== r.thing ? -1 : (sel === r.thing ? 0.9 : 0) + (hot === r.thing ? 0.5 : 0);
      }
      for (const b of this.shapeBatches) {
        if (!b.count) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, b.inst);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.arr);
      }
    }

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.useProgram(this.pCoral.p);
    gl.uniformMatrix4fv(this.pCoral.u('u_VP'), false, s.VP);
    gl.uniform3fv(this.pCoral.u('u_cam'), s.eye);
    gl.uniform1f(this.pCoral.u('u_t'), animT);
    gl.uniform1f(this.pCoral.u('u_dim'), dim);
    for (let k = 3; k >= 0; k--) { // 礁石先畫（半透明），珊瑚蓋在上面
      const b = this.shapeBatches[k];
      if (!b.count || (k === 3 && place !== 'body')) continue;
      if (k === 3) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); } else { gl.disable(gl.BLEND); gl.depthMask(true); }
      gl.uniform1f(this.pCoral.u('u_kind'), b.kind);
      gl.bindVertexArray(b.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, b.idxCount, gl.UNSIGNED_SHORT, 0, b.count);
    }

    if (this.fishCount > 0) {
      gl.useProgram(this.pFish.p);
      gl.uniformMatrix4fv(this.pFish.u('u_VP'), false, s.VP);
      gl.uniform2f(this.pFish.u('u_center'), cx, cz);
      gl.uniform1f(this.pFish.u('u_t'), animT);
      gl.uniform1f(this.pFish.u('u_dim'), dim);
      gl.bindVertexArray(this.vaoFish);
      gl.drawElementsInstanced(gl.TRIANGLES, this.fishIdxCount, gl.UNSIGNED_SHORT, 0, this.fishCount);
    }
    gl.bindVertexArray(null);
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this._lazyTimer);
    const gl = this.gl;
    if (this.vaoBasin) gl.deleteVertexArray(this.vaoBasin);
    if (this.vboBasin) gl.deleteBuffer(this.vboBasin);
    for (const b of this.shapeBatches || []) {
      gl.deleteVertexArray(b.vao); gl.deleteBuffer(b.vbo); gl.deleteBuffer(b.ibo); gl.deleteBuffer(b.inst);
    }
    if (this.vaoFish) gl.deleteVertexArray(this.vaoFish);
    if (this.vboFish) gl.deleteBuffer(this.vboFish);
    if (this.iboFish) gl.deleteBuffer(this.iboFish);
    if (this.vboFishInst) gl.deleteBuffer(this.vboFishInst);
  }
}
