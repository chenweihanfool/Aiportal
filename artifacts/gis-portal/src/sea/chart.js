// 群島世界佈局、地形高度場與繞島海路規劃（純原生 ES module，零外部依賴）

export const LAND_R = 1.85;
// 島與島的間隔倍率：島和船大小不變，只把彼此的位置拉開（?spread=1 可對照原本的間隔）
const spreadArg = typeof location !== 'undefined' ? parseFloat(new URLSearchParams(location.search).get('spread')) : NaN;
export const SPREAD = Number.isFinite(spreadArg) ? Math.max(1, Math.min(2.5, spreadArg)) : 1.6;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// 線段與矩形相交檢測（Liang-Barsky，供碰撞檢測與標籤避讓）
export function segIntersectsRect(x1, y1, x2, y2, r, pad = 0) {
  const left = r.left - pad;
  const right = r.right + pad;
  const top = r.top - pad;
  const bottom = r.bottom + pad;
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - left, right - x1, y1 - top, bottom - y1];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-6) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}

// ── 島嶼自然地形高度場（沿用 v20 風格：有稜線與山谷、平緩沒入水裡、絕無破洞） ──
const fr = (x) => x - Math.floor(x);
const h2 = (x, y) => fr(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function n2(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  const u = x - i, v = y - j;
  const f = u * u * (3 - 2 * u), g = v * v * (3 - 2 * v);
  return (h2(i, j) * (1 - f) + h2(i + 1, j) * f) * (1 - g)
    + (h2(i, j + 1) * (1 - f) + h2(i + 1, j + 1) * f) * g;
}
function crag(x, y) {
  let s = 0, a = 0.56, f = 1.0;
  for (let k = 0; k < 5; k++) {
    const r = 1.0 - Math.abs(2.0 * n2(x * f + k * 7.3, y * f + k * 3.1) - 1.0);
    s += a * r * r;
    a *= 0.48;
    f *= 2.02;
  }
  return s;
}

function landShape(kind, seed, x, z) {
  const w = seed * 97.0;
  const ang = Math.atan2(z, x);
  const coastWob = (n2(x * 1.15 + w, z * 1.15 - w) - 0.5) * 0.40
    + (n2(x * 2.6 - w, z * 2.6 + w) - 0.5) * 0.14
    + 0.08 * Math.cos(2.0 * ang + seed * 6.28);
  const lean = seed > 0.5 ? 1 : -1;
  const ridge = crag(x * 1.18 + w, z * 1.18 + w * 0.7);
  const valley = n2(x * 1.85 - w * 0.5, z * 1.85 + w * 0.3);

  let elev = 0;
  if (kind === 'peaks') {
    const raw1 = Math.hypot(x / 1.48, z / 1.18);
    const raw2 = Math.hypot((x - 0.55 * lean) / 0.85, (z + 0.18) / 0.82);
    // 海岸擾動僅施於山腰至岸邊，避免山頂中心因負擾動被夾平
    const wob1 = coastWob * sstep(0.06, 0.62, raw1);
    const wob2 = coastWob * 0.85 * sstep(0.06, 0.58, raw2);
    const r1 = raw1 + wob1;
    const r2 = raw2 + wob2;
    const t1 = clamp(1.0 - r1 / 1.08, 0.0, 1.0);
    const t2 = clamp(1.0 - r2 / 1.02, 0.0, 1.0);
    const d1 = Math.pow(t1, 1.72) * (0.35 + 0.65 * sstep(0.0, 0.25, t1));
    const d2 = Math.pow(t2, 1.82) * (0.35 + 0.65 * sstep(0.0, 0.25, t2));
    const tip1 = Math.exp(-raw1 * raw1 * 18.0) * 0.09;
    const base = Math.max(
      d1 * (0.44 + 0.84 * ridge) + tip1 * (0.60 + 0.40 * ridge),
      d2 * (0.34 + 0.64 * ridge)
    );
    elev = base * (0.76 + 0.34 * valley);
  } else if (kind === 'mesa') {
    const r = Math.hypot(x / 1.52, z / 1.14) + coastWob;
    const d = Math.pow(sstep(1.08, 0.0, r), 1.38);
    const tilt = clamp(0.88 - 0.22 * lean * x, 0.45, 1.15);
    elev = d * (0.42 * tilt + 0.72 * ridge) * (0.80 + 0.28 * valley);
  } else if (kind === 'islet') {
    // 步驟岩石小島：輪廓精實、自然起伏、略帶不規則岩角
    const r = Math.hypot(x / 1.34, z / 1.18) + coastWob * 0.82;
    const d = Math.pow(sstep(1.04, 0.0, r), 1.32);
    elev = d * (0.44 + 0.76 * ridge) * (0.82 + 0.26 * valley);
  } else {
    const rMain = Math.hypot((x + 0.18 * lean) / 1.42, (z + 0.22) / 0.98) + coastWob * 0.85;
    const rLow = Math.hypot(x / 1.55, z / 1.18) + coastWob * 0.75;
    const back = Math.pow(sstep(1.06, 0.0, rMain), 1.45) * (0.46 + 0.82 * ridge);
    const foot = Math.pow(sstep(1.08, 0.12, rLow), 1.6) * (0.18 + 0.24 * ridge);
    elev = Math.max(back, foot) * (0.82 + 0.26 * valley);
  }
  return elev - 0.055;
}

export function landAt(kind, seed, x, z) {
  const rad = Math.hypot(x, z) / LAND_R;
  const rim = sstep(0.98, 0.68, rad);
  const h = landShape(kind, seed, x, z);
  return rim * (h + 0.32) - 0.32;
}

// 量測單座島真實海岸線半徑與最高峰位置（與 3D 網格完全一致）
function measureIslandFootprint(kind, seed, spanXZ, height) {
  const scaleXZ = spanXZ / LAND_R;
  let maxCoastR = spanXZ * 0.38;
  let peakY = 0.2;
  let peakLX = 0;
  let peakLZ = 0;

  const rings = 24;
  for (let i = 0; i < rings; i++) {
    const ang = (i / rings) * Math.PI * 2;
    const cs = Math.cos(ang), sn = Math.sin(ang);
    for (let s = 20; s >= 1; s--) {
      const r = (s / 20) * LAND_R;
      const y = landAt(kind, seed, cs * r, sn * r) * height;
      if (y > -0.025) {
        const wr = r * scaleXZ;
        if (wr > maxCoastR) maxCoastR = wr;
        break;
      }
    }
  }
  const N = 24;
  for (let j = 0; j <= N; j++) {
    const lz = ((j / N) * 2 - 1) * LAND_R * 0.7;
    for (let i = 0; i <= N; i++) {
      const lx = ((i / N) * 2 - 1) * LAND_R * 0.7;
      const y = landAt(kind, seed, lx, lz) * height;
      if (y > peakY) {
        peakY = y;
        peakLX = lx * scaleXZ;
        peakLZ = lz * scaleXZ;
      }
    }
  }
  return {
    coastR: maxCoastR + 0.14,
    peakY: Math.max(0.26, peakY),
    peakLX,
    peakLZ,
  };
}

// 16 個島群的自然錨點（工作類在東／中大群島、生活類在西／西南側隔海峽相對，相關業務相鄰，疏密有致）
const CLUSTER_ANCHORS = {
  // 工作類 (12)
  jj:     { cx:   6.0, cz:  -1.0, dir: -0.08, curve:  0.22 },
  court:  { cx:  -6.5, cz: -13.5, dir: -0.42, curve: -0.25 },
  use:    { cx:   8.5, cz: -21.5, dir:  0.16, curve:  0.24 },
  fee:    { cx:  -7.5, cz:   8.5, dir:  0.40, curve:  0.26 },
  office: { cx: -14.0, cz: -25.0, dir: -0.64, curve: -0.20 },
  split:  { cx:  22.0, cz: -17.5, dir: -0.26, curve:  0.24 },
  urban:  { cx:  36.5, cz: -19.5, dir:  0.46, curve: -0.26 },
  re:     { cx:  35.0, cz:  -1.5, dir:  0.22, curve:  0.24 },
  ctrl:   { cx:  29.5, cz:  15.5, dir:  0.64, curve: -0.22 },
  area:   { cx:  16.0, cz:  13.0, dir:  0.14, curve: -0.24 },
  land:   { cx:   3.5, cz:  24.5, dir: -0.14, curve:  0.22 },
  d3:     { cx:  21.5, cz:  26.5, dir:  0.50, curve:  0.20 },
  // 生活類 (4) — 隔開一道海峽位於群島西側與西南側
  think:  { cx: -28.0, cz: -13.5, dir: -0.48, curve:  0.28 },
  money:  { cx: -35.5, cz:   3.0, dir:  0.34, curve: -0.24 },
  home:   { cx: -25.5, cz:  15.0, dir: -0.34, curve:  0.26 },
  build:  { cx: -16.5, cz:  26.5, dir:  0.26, curve: -0.24 },
};

// 群與群之間再拉開（同一群的小島維持原間隔），每一群自成一片；整體往北挪，南邊留給「今天」
export const GROUP_GAP = 1.38;
for (const a of Object.values(CLUSTER_ANCHORS)) { a.cx *= SPREAD * GROUP_GAP; a.cz = a.cz * SPREAD * GROUP_GAP - 15; }

// 為單一業務的 route.stops 依順序與 edges 排出自然蜿蜒的島鏈（非圓圈串珠，也非直尺排列）
function layoutHarbourStops(h, anchor) {
  const stops = h.route?.stops || [];
  const edges = h.route?.edges || [];
  const pos = new Map();

  // 鑑界已有明確的 x, y，保持經典主線＋上下分岔並自然微彎
  if (h.id === 'jj') {
    const jjLocal = {
      in:    [-6.8,  2.3],
      prep:  [-4.2,  2.8],
      draw:  [-1.4,  3.1],
      field: [ 1.5,  3.0],
      out:   [ 4.3,  2.5],
      end:   [ 7.0,  1.6],
      re:    [-3.6, -3.4],
      check: [-0.6, -4.4],
      keep:  [ 2.5, -3.6],
      fix:   [ 5.4, -4.8],
      back:  [-3.8,  5.8],
      rain:  [ 1.8,  6.0],
    };
    for (const s of stops) {
      const p = jjLocal[s.id];
      if (p) pos.set(s.id, [p[0], p[1]]);
      else pos.set(s.id, [((s.x || 50) - 50) * 0.14, (s.y || 0) * 3.0 + 2.5]);
    }
    return pos;
  }

  const pierStop = stops.find((s) => s.kind === 'pier');
  const flowStops = stops.filter((s) => s.kind !== 'pier');
  const idxMap = new Map(flowStops.map((s, i) => [s.id, i]));

  const depth = new Map(flowStops.map((s) => [s.id, 0]));
  const fwdEdges = [];
  for (const [u, v, cond] of edges) {
    if (!idxMap.has(u) || !idxMap.has(v)) continue;
    if (idxMap.get(v) > idxMap.get(u)) {
      fwdEdges.push([u, v, cond || '']);
    }
  }
  for (let pass = 0; pass < flowStops.length; pass++) {
    for (const [u, v] of fwdEdges) {
      const nu = depth.get(u) || 0;
      if (nu + 1 > (depth.get(v) || 0)) depth.set(v, nu + 1);
    }
  }

  const byDepth = new Map();
  for (const s of flowStops) {
    const d = depth.get(s.id) || 0;
    if (!byDepth.has(d)) byDepth.set(d, []);
    byDepth.get(d).push(s);
  }

  const branchSide = new Map();
  for (const s of flowStops) {
    const incoming = fwdEdges.filter(([, v]) => v === s.id);
    const hasMain = incoming.some(([, , c]) => !c);
    if (incoming.length > 0 && !hasMain) {
      branchSide.set(s.id, (idxMap.get(s.id) % 2 === 0 ? 1 : -1));
    }
  }

  // 蜿蜒島鏈：依主方向延伸，帶 S 型或弧型流線，主峰立於鏈旁高處，絕非均勻圓圈
  const maxDepth = Math.max(1, ...depth.values());
  const cs = Math.cos(anchor.dir), sn = Math.sin(anchor.dir);
  const px = -sn, pz = cs;
  const stepSpacing = clamp(2.15 + (10 - Math.min(10, flowStops.length)) * 0.08, 2.05, 2.55);
  const totalSpan = maxDepth * stepSpacing;
  const sign = anchor.curve >= 0 ? 1 : -1;

  for (const [d, group] of byDepth) {
    const t = maxDepth > 0 ? d / maxDepth : 0.5;
    // 沿主軸從前到後，疊加自然的 S 彎曲度與側向偏移（繞過主峰前側形成群島港灣）
    const along = (t - 0.45) * totalSpan;
    const acrossBase = sign * (2.65 + Math.sin(t * Math.PI * 1.45 - 0.35) * 1.55);

    group.forEach((s, gi) => {
      const seed = hashStr(`${h.id}/${s.id}`);
      const seed2 = hashStr(`${h.id}/${s.id}_b`);
      let lateral = 0;
      if (group.length > 1) {
        lateral = (gi - (group.length - 1) * 0.5) * 2.55;
      } else if (branchSide.has(s.id)) {
        lateral = branchSide.get(s.id) * 2.35;
      }
      const a = along + (seed - 0.5) * 0.72;
      const b = acrossBase + lateral + (seed2 - 0.5) * 0.65;
      pos.set(s.id, [cs * a + px * b, sn * a + pz * b]);
    });
  }

  if (pierStop) {
    // 範本碼頭：靠在主峰另一側的避風小灣
    const a = totalSpan * 0.22;
    const b = -sign * 2.95;
    pos.set(pierStop.id, [cs * a + px * b, sn * a + pz * b]);
  }
  return pos;
}

// 建立整個群島世界資料結構（16 主峰 + ~145 步驟島 + 95 艘船 + 空間索引）
export function buildArchipelago(data) {
  const todayMs = Date.parse(data.today || '2026-12-25');
  const DAY = 86400000;
  const visits = data.visits || {};

  const islands = [];
  const islandByKey = new Map();
  const harbourById = new Map();
  const channels = []; // { fromKey, toKey, harbourId, label, isReturn, isMainLink }
  const kindsMain = ['peaks', 'harbour', 'mesa'];

  // 1. 產生所有主峰島與步驟小島
  for (const h of data.harbours) {
    harbourById.set(h.id, h);
    const stops = h.route?.stops || [];
    let tplCount = 0;
    let fileCount = 0;
    for (const s of stops) {
      for (const f of s.files || []) {
        fileCount++;
        if (f.kind === '範本') tplCount++;
      }
    }
    h._tplCount = tplCount;
    h._fileCount = fileCount;
    h._stopCount = stops.length;

    let minDays = 120;
    for (const tp of h.topics || []) {
      const d = tp.updated ? Math.max(0, Math.round((todayMs - Date.parse(tp.updated)) / DAY)) : 120;
      if (d < minDays) minDays = d;
    }
    h._activity = clamp(1 - (minDays - 5) / 50, 0.20, 1.0);

    const anchor = CLUSTER_ANCHORS[h.id] || {
      cx: (h.x - 50) * 0.9,
      cz: (h.y - 50) * 0.7,
      dir: 0,
      curve: 0.2,
    };

    const seedMain = hashStr(h.id);
    const isJJ = h.id === 'jj';
    const isLife = h.area === 'life';
    const mass = tplCount + (h.cases || []).length + stops.length * 0.6;
    const mainRadius = clamp((isJJ ? 2.95 : isLife ? 1.82 : 2.05) + Math.sqrt(mass) * 0.18, 1.90, 3.65);
    const mainHeight = clamp((isJJ ? 2.45 : isLife ? 1.15 : 1.38) + Math.sqrt(mass) * 0.16, 1.15, 2.95);
    const mainSpanXZ = mainRadius * 1.26;
    const mainKind = isJJ ? 'peaks' : kindsMain[Math.floor(seedMain * 3) % 3];
    const mainFoot = measureIslandFootprint(mainKind, seedMain, mainSpanXZ, mainHeight);

    const mainIsl = {
      index: islands.length,
      key: h.id,
      harbourId: h.id,
      stopId: null,
      isMain: true,
      kind: 'main',
      terrainKind: mainKind,
      area: h.area,
      name: h.name,
      harbourName: h.name,
      wx: anchor.cx,
      wz: anchor.cz,
      idealX: anchor.cx,
      idealZ: anchor.cz,
      radius: mainRadius,
      spanXZ: mainSpanXZ,
      height: mainHeight,
      coastR: mainFoot.coastR,
      peakY: mainFoot.peakY,
      peakLX: mainFoot.peakLX,
      peakLZ: mainFoot.peakLZ,
      seed: seedMain,
      activity: h._activity,
      visits: 0,
      fileCount,
      harbour: h,
      stop: null,
      lamps: [],
    };
    islands.push(mainIsl);
    islandByKey.set(mainIsl.key, mainIsl);

    // 步驟小島
    const localPos = layoutHarbourStops(h, anchor);
    for (let si = 0; si < stops.length; si++) {
      const s = stops[si];
      const key = `${h.id}/${s.id}`;
      const [lx, lz] = localPos.get(s.id) || [3.5, 0];
      const seed = hashStr(key);
      const vCnt = visits[key] || 0;
      const fCnt = (s.files || []).length;
      const weight = vCnt + fCnt;
      const isEnd = s.kind === 'end';
      const isPier = s.kind === 'pier';

      const radius = clamp(0.76 + Math.sqrt(weight) * 0.15 + (isEnd ? 0.16 : isPier ? 0.12 : 0), 0.76, 1.60);
      const height = clamp(0.38 + Math.sqrt(weight) * 0.095 + (isEnd ? 0.15 : 0), 0.38, 1.02);
      const spanXZ = radius * 1.22;
      const terrainKind = isEnd ? 'peaks' : 'islet';
      const foot = measureIslandFootprint(terrainKind, seed, spanXZ, height);

      const wx = anchor.cx + lx * SPREAD;
      const wz = anchor.cz + lz * SPREAD;
      const isl = {
        index: islands.length,
        key,
        harbourId: h.id,
        stopId: s.id,
        stopOrder: si,
        isMain: false,
        kind: s.kind || 'step', // 'step' | 'end' | 'pier' | 'fork'
        terrainKind,
        area: h.area,
        name: s.name,
        harbourName: h.name,
        wx,
        wz,
        idealX: wx,
        idealZ: wz,
        radius,
        spanXZ,
        height,
        coastR: foot.coastR,
        peakY: foot.peakY,
        peakLX: foot.peakLX,
        peakLZ: foot.peakLZ,
        seed,
        activity: clamp(0.22 + (vCnt > 0 ? 0.45 : 0) + Math.min(0.33, vCnt * 0.04), 0.22, 1.0),
        visits: vCnt,
        fileCount: fCnt,
        harbour: h,
        stop: s,
        lamps: [],
      };
      islands.push(isl);
      islandByKey.set(key, isl);
    }

    // 業務內部水道（步驟之間）
    const stopIdx = new Map(stops.map((s, i) => [s.id, i]));
    for (const [from, to, label] of h.route?.edges || []) {
      const fKey = `${h.id}/${from}`;
      const tKey = `${h.id}/${to}`;
      if (!islandByKey.has(fKey) || !islandByKey.has(tKey)) continue;
      const isReturn = (stopIdx.get(to) ?? 0) < (stopIdx.get(from) ?? 0);
      channels.push({
        fromKey: fKey,
        toKey: tKey,
        harbourId: h.id,
        label: label || '',
        isReturn,
        isMainLink: false,
      });
    }
    // 主峰連到第一個步驟島（淡淡引線表示所屬）
    if (stops.length > 0) {
      channels.push({
        fromKey: h.id,
        toKey: `${h.id}/${stops[0].id}`,
        harbourId: h.id,
        label: '',
        isReturn: false,
        isMainLink: true,
      });
    }
  }

  // 2. 全群島無碰撞放鬆（確保每兩座島之間都有足夠寬的可航行海道！）
  const N = islands.length;
  for (let iter = 0; iter < 110; iter++) {
    let maxPush = 0;
    for (let i = 0; i < N; i++) {
      const a = islands[i];
      for (let j = i + 1; j < N; j++) {
        const b = islands[j];
        const sameH = a.harbourId === b.harbourId;
        const gap = sameH ? 1.45 : (a.isMain && b.isMain ? 4.2 : 2.55);
        const minD = a.coastR + b.coastR + gap;
        let dx = b.wx - a.wx;
        let dz = b.wz - a.wz;
        let d = Math.hypot(dx, dz);
        if (d < 0.001) {
          dx = 0.01; dz = 0.01; d = 0.014;
        }
        if (d < minD) {
          const push = (minD - d) * 0.52;
          if (push > maxPush) maxPush = push;
          const nx = dx / d, nz = dz / d;
          const wa = a.isMain ? 0.30 : 1.0;
          const wb = b.isMain ? 0.30 : 1.0;
          const wt = wa + wb;
          a.wx -= nx * push * (wa / wt);
          a.wz -= nz * push * (wa / wt);
          b.wx += nx * push * (wb / wt);
          b.wz += nz * push * (wb / wt);
        }
      }
    }
    // 微弱彈回原錨點，保持島群辨識度與工作／生活兩側格局
    if (iter < 75) {
      const pull = 0.045 * (1 - iter / 85);
      for (let i = 0; i < N; i++) {
        const a = islands[i];
        a.wx += (a.idealX - a.wx) * pull;
        a.wz += (a.idealZ - a.wz) * pull;
      }
    }
    if (maxPush < 0.005 && iter > 40) break;
  }

  // 最終嚴格分離檢查（保證任意兩島之間至少 1.32 單位開闊水域，絕不黏在一起）
  for (let pass = 0; pass < 35; pass++) {
    let any = false;
    for (let i = 0; i < N; i++) {
      const a = islands[i];
      for (let j = i + 1; j < N; j++) {
        const b = islands[j];
        const minD = a.coastR + b.coastR + 1.32;
        const dx = b.wx - a.wx;
        const dz = b.wz - a.wz;
        const d = Math.hypot(dx, dz) || 0.001;
        if (d < minD) {
          any = true;
          const push = (minD - d) * 0.55;
          const nx = dx / d, nz = dz / d;
          a.wx -= nx * push;
          a.wz -= nz * push;
          b.wx += nx * push;
          b.wz += nz * push;
        }
      }
    }
    if (!any) break;
  }

  // 3. 建立島上燈火、燈塔與碼頭座標
  for (const isl of islands) {
    if (isl.isMain) {
      const nLamps = clamp(2 + Math.round(Math.sqrt(isl.fileCount + 1) * 0.65), 2, 7);
      const scaleXZ = isl.spanXZ / LAND_R;
      for (let li = 0; li < nLamps; li++) {
        let best = null, bestScore = -1e9;
        for (let t = 0; t < 18; t++) {
          const a = hashStr(`${isl.key}_la_${li}_${t}`) * Math.PI * 2;
          const r = (0.14 + hashStr(`${isl.key}_lr_${li}_${t}`) * 0.54) * LAND_R;
          const lx = Math.cos(a) * r;
          const lz = Math.sin(a) * r;
          const ly = landAt(isl.terrainKind, isl.seed, lx, lz) * isl.height;
          if (ly < 0.08) continue;
          const gx = isl.wx + lx * scaleXZ;
          const gz = isl.wz + lz * scaleXZ;
          let minD = 99;
          for (const prev of isl.lamps) minD = Math.min(minD, Math.hypot(prev[0] - gx, prev[2] - gz));
          if (minD + ly * 0.3 > bestScore) {
            bestScore = minD + ly * 0.3;
            best = [gx, ly + 0.11, gz];
          }
        }
        if (best) isl.lamps.push(best);
      }
    } else if (isl.kind === 'end') {
      // 燈塔立於山峰
      isl.lighthouse = [isl.wx + isl.peakLX, isl.peakY - 0.06, isl.wz + isl.peakLZ];
      isl.lamps.push([isl.lighthouse[0], isl.lighthouse[1] + 0.92, isl.lighthouse[2]]);
    } else if (isl.kind === 'pier') {
      // 碼頭自岸邊往開闊水域伸出
      const main = islandByKey.get(isl.harbourId);
      const ang = main ? Math.atan2(isl.wz - main.wz, isl.wx - main.wx) : hashStr(isl.key) * Math.PI * 2;
      isl.pierAngle = ang;
      isl.pierPos = [
        isl.wx + Math.cos(ang) * (isl.coastR - 0.16),
        0.04,
        isl.wz + Math.sin(ang) * (isl.coastR - 0.16),
      ];
      isl.lamps.push([
        isl.wx + Math.cos(ang) * (isl.coastR + 0.52),
        0.34,
        isl.wz + Math.sin(ang) * (isl.coastR + 0.52),
      ]);
    } else if (isl.visits > 0 || isl.fileCount > 0) {
      // 有來過或有檔案的步驟島點一盞小港燈
      isl.lamps.push([isl.wx + isl.peakLX, isl.peakY + 0.10, isl.wz + isl.peakLZ]);
    }
  }

  // 4. 計算群島空間索引（供 O(1) 地形高度查詢與船隻避島檢測）
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const isl of islands) {
    minX = Math.min(minX, isl.wx - isl.coastR);
    maxX = Math.max(maxX, isl.wx + isl.coastR);
    minZ = Math.min(minZ, isl.wz - isl.coastR);
    maxZ = Math.max(maxZ, isl.wz + isl.coastR);
  }

  const CELL = 4.5;
  const grid = new Map();
  for (const isl of islands) {
    const r = Math.max(isl.spanXZ, isl.coastR) + 0.5;
    const x0 = Math.floor((isl.wx - r) / CELL);
    const x1 = Math.floor((isl.wx + r) / CELL);
    const z0 = Math.floor((isl.wz - r) / CELL);
    const z1 = Math.floor((isl.wz + r) / CELL);
    for (let gz = z0; gz <= z1; gz++) {
      for (let gx = x0; gx <= x1; gx++) {
        const ck = `${gx},${gz}`;
        let arr = grid.get(ck);
        if (!arr) { arr = []; grid.set(ck, arr); }
        arr.push(isl);
      }
    }
  }

  const sampleTerrainHeight = (x, z, ignoreIndex = -1) => {
    const gx = Math.floor(x / CELL);
    const gz = Math.floor(z / CELL);
    const arr = grid.get(`${gx},${gz}`);
    if (!arr) return -0.32;
    let maxH = -0.32;
    for (let i = 0; i < arr.length; i++) {
      const isl = arr[i];
      if (isl.index === ignoreIndex) continue;
      const dx = x - isl.wx;
      const dz = z - isl.wz;
      if (Math.abs(dx) > isl.spanXZ || Math.abs(dz) > isl.spanXZ) continue;
      const lx = (dx / isl.spanXZ) * LAND_R;
      const lz = (dz / isl.spanXZ) * LAND_R;
      const y = landAt(isl.terrainKind, isl.seed, lx, lz) * isl.height;
      if (y > maxH) maxH = y;
    }
    return maxH;
  };

  const isPointClearOfIslands = (x, z, margin = 0.44, ignoreKey = null) => {
    const gx = Math.floor(x / CELL);
    const gz = Math.floor(z / CELL);
    for (let oz = -1; oz <= 1; oz++) {
      for (let ox = -1; ox <= 1; ox++) {
        const arr = grid.get(`${gx + ox},${gz + oz}`);
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const isl = arr[i];
          if (isl.key === ignoreKey) continue;
          const d = Math.hypot(x - isl.wx, z - isl.wz);
          if (d < isl.coastR + margin) return false;
        }
      }
    }
    return true;
  };

  // 5. 計算 95 艘船的停泊位置（依 at 島沿岸排開，空航程停業務主峰岸邊）
  const voyages = data.voyages || [];
  const ships = [];
  const shipByName = new Map();
  const moorGroups = new Map();

  for (let vi = 0; vi < voyages.length; vi++) {
    const v = voyages[vi];
    const daysAgo = v.to ? Math.max(0, Math.round((todayMs - Date.parse(v.to)) / DAY)) : 9999;
    const litLevel = daysAgo <= 30 ? 1.0 : daysAgo <= 180 ? 0.45 : 0.08;
    const anchorKey = (v.at && islandByKey.has(v.at)) ? v.at : v.harbour;
    const anchorIsl = islandByKey.get(anchorKey) || islands[0];

    const ship = {
      index: vi,
      name: v.name,
      harbourId: v.harbour,
      harbourName: harbourById.get(v.harbour)?.name || '',
      voyage: v,
      daysAgo,
      litLevel,
      anchorKey: anchorIsl.key,
      anchorIsl,
      homeX: anchorIsl.wx + anchorIsl.coastR + 0.55,
      homeZ: anchorIsl.wz,
      homeYaw: 0,
      x: 0,
      z: 0,
      yaw: 0,
      roll: 0,
    };
    ships.push(ship);
    shipByName.set(v.name, ship);

    if (!moorGroups.has(anchorIsl.key)) moorGroups.set(anchorIsl.key, []);
    moorGroups.get(anchorIsl.key).push(ship);
  }

  for (const [key, list] of moorGroups) {
    const isl = islandByKey.get(key);
    const count = list.length;
    const baseAng = hashStr(key + '_moor') * Math.PI * 2;
    for (let i = 0; i < count; i++) {
      const ship = list[i];
      const tier = Math.floor(i / 8);
      const ringCount = Math.min(8, count - tier * 8);
      const slot = i % 8;
      let chosenX = isl.wx;
      let chosenZ = isl.wz;
      let chosenAng = baseAng + (slot / Math.max(1, ringCount)) * Math.PI * 2 + tier * 0.4;

      // 沿岸找無碰撞停泊點
      for (let attempt = 0; attempt < 24; attempt++) {
        const ang = chosenAng + (attempt % 2 === 0 ? 1 : -1) * Math.ceil(attempt / 2) * 0.26;
        const r = isl.coastR + 0.56 + tier * 0.55;
        const tx = isl.wx + Math.cos(ang) * r;
        const tz = isl.wz + Math.sin(ang) * r;
        if (isPointClearOfIslands(tx, tz, 0.36, isl.key) && sampleTerrainHeight(tx, tz) <= -0.01) {
          chosenX = tx;
          chosenZ = tz;
          chosenAng = ang;
          break;
        }
      }
      ship.homeX = chosenX;
      ship.homeZ = chosenZ;
      ship.homeYaw = chosenAng + Math.PI * 0.5; // 船身沿海岸切線停泊
      ship.x = chosenX;
      ship.z = chosenZ;
      ship.yaw = ship.homeYaw;
    }
  }

  // 反查每座步驟島有哪些案件來過（含每個案件第一次/全部停靠的段序）
  const stopVisitors = new Map();
  for (const ship of ships) {
    const legs = ship.voyage.legs || [];
    const seen = new Map();
    for (let li = 0; li < legs.length; li++) {
      const sk = legs[li].stop;
      if (!sk || !islandByKey.has(sk)) continue;
      const lastDate = legs[li].items?.[legs[li].items.length - 1]?.d || legs[li].items?.[0]?.d || '';
      if (!seen.has(sk)) {
        seen.set(sk, { name: ship.name, legIdx: li, count: 1, date: lastDate });
      } else {
        const rec = seen.get(sk);
        rec.count++;
        if (lastDate > rec.date) {
          rec.date = lastDate;
          rec.legIdx = li;
        }
      }
    }
    for (const [sk, rec] of seen) {
      if (!stopVisitors.has(sk)) stopVisitors.set(sk, []);
      stopVisitors.get(sk).push(rec);
    }
  }
  for (const [, list] of stopVisitors) {
    list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }

  return {
    today: data.today || '2026-12-25',
    islands,
    islandByKey,
    harbourById,
    channels,
    links: data.links || [],
    ships,
    shipByName,
    stopVisitors,
    bounds: { minX, maxX, minZ, maxZ, cx: (minX + maxX) * 0.5, cz: (minZ + maxZ) * 0.5 },
    sampleTerrainHeight,
    isPointClearOfIslands,
  };
}

// ── 繞島航線規劃器（保證絕不穿山：shipCrossesLand() === 0） ──
function distPointToSeg(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const len2 = vx * vx + vz * vz;
  if (len2 < 1e-8) return Math.hypot(px - ax, pz - az);
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / len2, 0, 1);
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

function isSegmentClear(ax, az, bx, bz, islands, clearance = 0.44) {
  const minX = Math.min(ax, bx) - 4.5;
  const maxX = Math.max(ax, bx) + 4.5;
  const minZ = Math.min(az, bz) - 4.5;
  const maxZ = Math.max(az, bz) + 4.5;
  for (let i = 0; i < islands.length; i++) {
    const isl = islands[i];
    if (isl.wx < minX || isl.wx > maxX || isl.wz < minZ || isl.wz > maxZ) continue;
    const d = distPointToSeg(isl.wx, isl.wz, ax, az, bx, bz);
    if (d < isl.coastR + clearance) return false;
  }
  return true;
}

function pushPointToOpenWater(x, z, islands, clearance = 0.52) {
  let px = x, pz = z;
  for (let iter = 0; iter < 18; iter++) {
    let pushed = false;
    for (let i = 0; i < islands.length; i++) {
      const isl = islands[i];
      const dx = px - isl.wx;
      const dz = pz - isl.wz;
      const minD = isl.coastR + clearance;
      const d = Math.hypot(dx, dz);
      if (d < minD) {
        const nx = d > 1e-4 ? dx / d : Math.cos(i * 1.7);
        const nz = d > 1e-4 ? dz / d : Math.sin(i * 1.7);
        px = isl.wx + nx * (minD + 0.05);
        pz = isl.wz + nz * (minD + 0.05);
        pushed = true;
      }
    }
    if (!pushed) break;
  }
  return [px, pz];
}

// 用切線環狀節點 + Dijkstra 找最短繞島水路
function routeBetweenWaterPoints(ax, az, bx, bz, islands, sampleTerrainHeight) {
  const distAB = Math.hypot(bx - ax, bz - az);
  if (distAB < 0.05) return [[ax, az], [bx, bz]];

  const CLEAR = 0.45;
  const RING_R_ADD = 0.68;

  // 若直線安全，可加一點微弧增加航海自然感（前提是微弧也完全安全）
  if (isSegmentClear(ax, az, bx, bz, islands, CLEAR)) {
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    const nx = -(bz - az) / distAB;
    const nz = (bx - ax) / distAB;
    const bend = clamp(distAB * 0.08, 0.15, 0.95);
    const cx = mx + nx * bend;
    const cz = mz + nz * bend;
    if (isSegmentClear(ax, az, cx, cz, islands, CLEAR) && isSegmentClear(cx, cz, bx, bz, islands, CLEAR)) {
      const pts = [];
      const steps = clamp(Math.ceil(distAB / 0.35), 10, 32);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, u = 1 - t;
        pts.push([
          u * u * ax + 2 * u * t * cx + t * t * bx,
          u * u * az + 2 * u * t * cz + t * t * bz,
        ]);
      }
      if (pts.every(([x, z]) => sampleTerrainHeight(x, z) <= -0.01)) {
        return pts;
      }
    }
    const steps = clamp(Math.ceil(distAB / 0.40), 6, 28);
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      pts.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
    return pts;
  }

  // 篩出走廊附近可能造成遮擋的島嶼，在其周圍建立 8 方位安全水域航點
  const pad = Math.min(18, Math.max(8, distAB * 0.45));
  const minX = Math.min(ax, bx) - pad;
  const maxX = Math.max(ax, bx) + pad;
  const minZ = Math.min(az, bz) - pad;
  const maxZ = Math.max(az, bz) + pad;

  const nodes = [[ax, az], [bx, bz]];
  for (let i = 0; i < islands.length; i++) {
    const isl = islands[i];
    if (isl.wx < minX || isl.wx > maxX || isl.wz < minZ || isl.wz > maxZ) continue;
    const dLine = distPointToSeg(isl.wx, isl.wz, ax, az, bx, bz);
    if (dLine > isl.coastR + 9.5) continue;
    const ringR = isl.coastR + RING_R_ADD;
    const ringN = 8;
    for (let k = 0; k < ringN; k++) {
      const ang = (k / ringN) * Math.PI * 2 + 0.19;
      const wx = isl.wx + Math.cos(ang) * ringR;
      const wz = isl.wz + Math.sin(ang) * ringR;
      // 檢查此航點不在其他島內
      let ok = true;
      for (let j = 0; j < islands.length; j++) {
        const o = islands[j];
        if (Math.hypot(wx - o.wx, wz - o.wz) < o.coastR + CLEAR) {
          ok = false;
          break;
        }
      }
      if (ok) nodes.push([wx, wz]);
    }
  }

  // Dijkstra 求最短無碰撞折線
  const M = nodes.length;
  const dist = new Float64Array(M).fill(1e18);
  const prev = new Int32Array(M).fill(-1);
  const visited = new Uint8Array(M);
  dist[0] = 0;

  for (let step = 0; step < M; step++) {
    let u = -1;
    let best = 1e18;
    for (let i = 0; i < M; i++) {
      if (!visited[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u === -1 || u === 1) break;
    visited[u] = 1;
    const [ux, uz] = nodes[u];

    for (let v = 0; v < M; v++) {
      if (visited[v]) continue;
      const [vx, vz] = nodes[v];
      const w = Math.hypot(vx - ux, vz - uz);
      if (dist[u] + w >= dist[v]) continue;
      if (isSegmentClear(ux, uz, vx, vz, islands, CLEAR)) {
        dist[v] = dist[u] + w;
        prev[v] = u;
      }
    }
  }

  const raw = [];
  if (prev[1] !== -1) {
    let cur = 1;
    while (cur !== -1) {
      raw.push(nodes[cur]);
      cur = prev[cur];
    }
    raw.reverse();
  } else {
    // 備援：以漸進推離方式確保絕不穿島
    const segs = Math.max(8, Math.ceil(distAB / 0.8));
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      raw.push(pushPointToOpenWater(ax + (bx - ax) * t, az + (bz - az) * t, islands, 0.56));
    }
  }

  // 三輪安全 Chaikin 圓角平滑，消除生硬折角，同時嚴格維持繞島安全距離
  let cur = raw;
  for (let pass = 0; pass < 3; pass++) {
    if (cur.length < 3) break;
    const next = [cur[0]];
    for (let i = 0; i < cur.length - 1; i++) {
      const p0 = cur[i], p1 = cur[i + 1];
      const q = [p0[0] * 0.74 + p1[0] * 0.26, p0[1] * 0.74 + p1[1] * 0.26];
      const r = [p0[0] * 0.26 + p1[0] * 0.74, p0[1] * 0.26 + p1[1] * 0.74];
      if (i > 0) {
        const last = next[next.length - 1];
        if (isSegmentClear(last[0], last[1], q[0], q[1], islands, 0.42) && sampleTerrainHeight(q[0], q[1]) <= -0.01) {
          next.push(q);
        } else {
          next.push(p0);
        }
      }
      if (i < cur.length - 2) {
        const last = next[next.length - 1];
        if (isSegmentClear(last[0], last[1], r[0], r[1], islands, 0.42) && sampleTerrainHeight(r[0], r[1]) <= -0.01) {
          next.push(r);
        }
      }
    }
    next.push(cur[cur.length - 1]);
    cur = next;
  }

  // 最終安全採樣確保曲線夠密且絕不沾陸
  const smooth = [cur[0]];
  for (let i = 0; i < cur.length - 1; i++) {
    const p1 = cur[i], p2 = cur[i + 1];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    if (segLen < 0.01) continue;
    const subs = clamp(Math.ceil(segLen / 0.30), 1, 16);
    for (let k = 1; k <= subs; k++) {
      const t = k / subs;
      let cx = p1[0] + (p2[0] - p1[0]) * t;
      let cz = p1[1] + (p2[1] - p1[1]) * t;
      if (sampleTerrainHeight(cx, cz) > -0.01) {
        [cx, cz] = pushPointToOpenWater(cx, cz, islands, 0.52);
      }
      smooth.push([cx, cz]);
    }
  }
  return smooth;
}

export function planVoyageRoute(arch, voyage) {
  const legs = voyage?.legs || [];
  const islands = arch.islands;
  const ship = arch.shipByName.get(voyage?.name);
  if (!legs.length) {
    const pt = ship ? [ship.homeX, ship.homeZ] : [0, 0];
    return {
      anchors: [pt],
      paths: [],
      isNullStop: [],
      scheduled: [],
      totalCrossings: 0,
    };
  }

  const today = arch.today || '2026-12-25';
  const anchors = new Array(legs.length);
  const isNullStop = new Array(legs.length).fill(false);
  const scheduled = new Array(legs.length).fill(false);

  // 第一遍：先決定所有有對到步驟島的停靠點（在該島岸邊開闊水域）
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const firstDate = leg.items?.[0]?.d || '';
    scheduled[i] = !!(firstDate && firstDate > today);

    if (leg.stop && arch.islandByKey.has(leg.stop)) {
      const isl = arch.islandByKey.get(leg.stop);
      // 盡量面對相鄰一站的方向停靠，讓航線自然不繞遠路
      let refIsl = null;
      if (i > 0 && legs[i - 1].stop && arch.islandByKey.has(legs[i - 1].stop) && legs[i - 1].stop !== leg.stop) {
        refIsl = arch.islandByKey.get(legs[i - 1].stop);
      } else if (i < legs.length - 1 && legs[i + 1].stop && arch.islandByKey.has(legs[i + 1].stop) && legs[i + 1].stop !== leg.stop) {
        refIsl = arch.islandByKey.get(legs[i + 1].stop);
      }
      const baseAng = refIsl
        ? Math.atan2(refIsl.wz - isl.wz, refIsl.wx - isl.wx) + ((i % 3) - 1) * 0.25
        : hashStr(`${voyage.name}_${i}`) * Math.PI * 2;
      let chosen = null;
      for (let a = 0; a < 20; a++) {
        const ang = baseAng + (a % 2 === 0 ? 1 : -1) * Math.ceil(a / 2) * 0.30;
        const r = isl.coastR + 0.66;
        const tx = isl.wx + Math.cos(ang) * r;
        const tz = isl.wz + Math.sin(ang) * r;
        if (arch.isPointClearOfIslands(tx, tz, 0.44, isl.key) && arch.sampleTerrainHeight(tx, tz) <= -0.01) {
          chosen = [tx, tz];
          break;
        }
      }
      anchors[i] = chosen || pushPointToOpenWater(isl.wx + isl.coastR + 0.72, isl.wz, islands, 0.55);
    } else {
      isNullStop[i] = true;
      anchors[i] = null;
    }
  }

  // 第二遍：決定 stop=null 的海上停泊點（停在前後兩島之間的開闊海面上）
  for (let i = 0; i < legs.length; i++) {
    if (anchors[i]) continue;
    let prevPt = null;
    let nextPt = null;
    for (let k = i - 1; k >= 0; k--) { if (anchors[k]) { prevPt = anchors[k]; break; } }
    for (let k = i + 1; k < legs.length; k++) { if (anchors[k]) { nextPt = anchors[k]; break; } }

    let mx, mz;
    if (prevPt && nextPt && Math.hypot(nextPt[0] - prevPt[0], nextPt[1] - prevPt[1]) > 1.2) {
      mx = (prevPt[0] + nextPt[0]) * 0.5;
      mz = (prevPt[1] + nextPt[1]) * 0.5;
    } else if (prevPt) {
      const ang = hashStr(`${voyage.name}_null_${i}`) * Math.PI * 2;
      mx = prevPt[0] + Math.cos(ang) * 2.4;
      mz = prevPt[1] + Math.sin(ang) * 2.4;
    } else if (nextPt) {
      const ang = hashStr(`${voyage.name}_null_${i}`) * Math.PI * 2;
      mx = nextPt[0] + Math.cos(ang) * 2.4;
      mz = nextPt[1] + Math.sin(ang) * 2.4;
    } else {
      const main = arch.islandByKey.get(voyage.harbour) || islands[0];
      mx = main.wx + main.coastR + 2.2;
      mz = main.wz + 1.8;
    }
    anchors[i] = pushPointToOpenWater(mx, mz, islands, 0.85);
  }

  // 第三遍：為相鄰兩段規劃繞島安全航線
  const paths = [];
  for (let i = 1; i < legs.length; i++) {
    const a = anchors[i - 1];
    const b = anchors[i];
    const path = routeBetweenWaterPoints(a[0], a[1], b[0], b[1], islands, arch.sampleTerrainHeight);
    paths.push(path);
  }

  const totalCrossings = countRouteLandCrossings(arch, paths);
  return { anchors, paths, isNullStop, scheduled, totalCrossings };
}

// 誠實檢測航線是否穿過任何島嶼陸地（取樣間距 0.15 單位，直接查真實地形高度場）
export function countRouteLandCrossings(arch, paths) {
  if (!paths || !paths.length) return 0;
  let crossings = 0;
  for (let pi = 0; pi < paths.length; pi++) {
    const pts = paths[pi];
    let onLand = false;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(len / 0.15));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        const h = arch.sampleTerrainHeight(x, z);
        if (h > 0.01) {
          if (!onLand) {
            crossings++;
            onLand = true;
          }
        } else {
          onLand = false;
        }
      }
    }
  }
  return crossings;
}
