// 台灣島海域（全景第二批）：真實輪廓與示意地形、吃過／去過／想去的燈火與細環、旅途照片與離島／國外、南端外海作品浮燈
import { twAt, toScene, TW_BOX, COUNTIES } from '../dimscene/taiwan.ts';
import { hashStr } from './chart.js';
import { GLSL_COMMON } from './scene3d.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cut = (s, n) => {
  if (!s || s.length <= n) return s || '';
  const head = s.slice(0, n);
  const k = Math.max(...['，', '、', '：', '；'].map((c) => head.lastIndexOf(c)));
  return (k >= 6 ? head.slice(0, k) : head.slice(0, n - 1)) + '…';
};

// 台灣島錨點與縮放（島長約 62 單位，高度誇張約 2.5 倍，呈現中央山脈與西部平原）
export const TW_CENTER = [171, 6];
export const TW_SCALE = 5.0;
const BASE_SCENE = toScene(120.95, 23.7); // [0, -4.6]
const EAST_COUNTIES = new Set(['花蓮', '台東', '宜蘭', '基隆']);

export const TAIWAN_FILTERS = [
  { id: 'all', label: '都看' },
  { id: 'food', label: '吃的' },
  { id: 'spot', label: '去過的' },
  { id: 'want', label: '想去的' },
  { id: 'works', label: '作品' },
  { id: 'nearby', label: '附近' },
];

export const WORK_KIND_ZH = {
  movie: '電影',
  series: '影集',
  show: '展演',
  exhibit: '展覽',
  game: '遊戲',
  book: '書',
  other: '其他',
};

const MAX_WORKS_3D = 80;
const MAX_WISHES_3D = 40;

export const TAIWAN_PLACE_CAM = {
  cam: { yaw: -2, pitch: 43, dist: 80, target: [TW_CENTER[0] + 0.6, 0.8, TW_CENTER[1] + 4.6] },
  tall: { yaw: 0, pitch: 45, dist: 88, target: [TW_CENTER[0] + 0.2, 0.6, TW_CENTER[1] + 2.2] },
};

/** 高度整形：海岸線連續過渡（無階梯鋸齒）、平原平緩、中央山脈柔和山勢 */
export function twHeightAt(lng, lat) {
  const raw = twAt(lng, lat);
  if (raw <= 0) return raw * 4.0;
  // raw=0 處連續且斜率一致，徹底消除岸邊階梯鋸齒
  if (raw <= 0.035) return raw * 4.0;
  if (raw < 0.16) return 0.14 + (raw - 0.035) * 1.45;
  const m = raw - 0.16;
  const eased = m < 0.42 ? m : 0.42 + (m - 0.42) * 0.56;
  return 0.321 + eased * 4.05;
}

/** 經緯度 → 海面世界座標 [x, y, z] */
export function twToWorld(lng, lat, lift = 0) {
  const [sx, sz] = toScene(lng, lat);
  const x = TW_CENTER[0] + (sx - BASE_SCENE[0]) * TW_SCALE;
  const z = TW_CENTER[1] + (sz - BASE_SCENE[1]) * TW_SCALE;
  const h = twHeightAt(lng, lat);
  return [x, Math.max(0.14, h) + lift, z];
}

// 供地形遮擋檢查使用：由世界座標 (x, z) 反推近似地形高度
const BASE_S0 = toScene(120.0, 23.0);
const BASE_S1 = toScene(121.0, 24.0);
const DSX_DLNG = BASE_S1[0] - BASE_S0[0];
const DSZ_DLAT = BASE_S1[1] - BASE_S0[1];
export function twTerrainHeightWorld(wx, wz) {
  const sx = (wx - TW_CENTER[0]) / TW_SCALE + BASE_SCENE[0];
  const sz = (wz - TW_CENTER[1]) / TW_SCALE + BASE_SCENE[1];
  const lng = 120.0 + (sx - BASE_S0[0]) / (DSX_DLNG || 1);
  const lat = 23.0 + (sz - BASE_S0[1]) / (DSZ_DLAT || 1);
  if (lng < TW_BOX.w || lng > TW_BOX.e || lat < TW_BOX.s || lat > TW_BOX.n) return -1;
  return twHeightAt(lng, lat);
}

/** 檢查從鏡頭 eye 看向目標點 (x, y, z) 是否被台灣山脊明顯遮擋 */
export function isTaiwanTerrainBlocked(eye, x, y, z) {
  const STEPS = 7;
  for (let i = 1; i <= STEPS; i++) {
    const t = (i / (STEPS + 1)) * 0.72;
    const px = x + (eye[0] - x) * t;
    const py = y + (eye[1] - y) * t;
    const pz = z + (eye[2] - z) * t;
    const th = twTerrainHeightWorld(px, pz);
    if (th > py + 0.35) return true;
  }
  return false;
}

/** 離島／國外小島座標（依真實方位放：dir=0 北(-Z)、90 東(+X)、-90 西(-X)） */
function abroadPos(ab) {
  const rad = (ab.dir * Math.PI) / 180;
  return [
    TW_CENTER[0] + Math.sin(rad) * ab.dist,
    TW_CENTER[1] - Math.cos(rad) * ab.dist,
  ];
}

/** 沒有坐標的照片：立在該趟縣市外海，絕不丟掉也不假裝知道確切內陸位置 */
function offshoreOfCounty(county, idx, total) {
  const c = COUNTIES[county] || [120.23, 23.05];
  const step = EAST_COUNTIES.has(county) ? 0.06 : -0.06;
  const lat = c[1] + (idx - (total - 1) * 0.5) * 0.14;
  // 往海的方向走到離開陸地為止（南投這種不靠海的縣市要走比較遠），再多退一點
  let lng = c[0] + step * 5;
  for (let i = 0; i < 30 && twAt(lng, lat) > 0; i++) lng += step;
  const [x, , z] = twToWorld(lng + step * 2, lat);
  return [x, 0.16, z];
}

/** 建立台灣島所有可互動／可視物件（places、trips photos、abroad、works、wishes） */
export function buildTaiwanThings(life) {
  const tw = life.taiwan;
  if (!tw) return null;
  const things = [];
  const add = (o) => { things.push(o); return o; };

  // 1. 離島／國外小島錨點
  const abroadMap = new Map();
  const abroadList = (tw.abroad || []).map((ab) => {
    const [ax, az] = abroadPos(ab);
    const info = { ...ab, x: ax, z: az, rad: ab.id === 'penghu' ? 2.4 : 4.2, height: ab.id === 'penghu' ? 0.9 : 2.0 };
    abroadMap.set(ab.id, info);
    add({
      place: 'trips', id: `abroad-${ab.id}`, sign: !(ab.places && ab.places.length > 0), twAbroad: true, twKind: 'trip',
      text: ab.name, full: ab.name, x: ax, y: info.height + 0.5, z: az, h: 1.55,
      col: [0.84, 0.92, 0.98], lamp: 0, raw: info,
    });
    return info;
  });

  // 2. 吃過、去過、想去的地點（含預計算空間群聚，遠看自然聚成一片光，拉近散開）
  const places = [];
  const grid = new Map();
  const CELL = 3.4;
  for (const p of tw.places || []) {
    const [x, y, z] = twToWorld(p.lng, p.lat, 0.44);
    const visits = p.want ? 0 : Math.max(1, p.visits || 1);
    const isFood = p.kind === 'food';
    const col = p.want
      ? [0.76, 0.87, 0.96]
      : isFood ? [1.0, 0.80, 0.46] : [0.96, 0.90, 0.68];
    const lamp = p.want ? 0 : clamp(0.46 + Math.sqrt(visits) * 0.22, 0.48, 1.18);
    const item = add({
      place: 'trips', id: `p-${p.id}`, twPlace: true, twKind: p.want ? 'want' : (isFood ? 'food' : 'spot'),
      text: cut(p.name, 14), full: p.name, x, y, z, h: 0.72,
      col, lamp, d: p.lastDate || undefined, unlit: !!p.want, visits, raw: p,
    });
    places.push(item);
    if (!p.want) {
      const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
      const gk = `${gx},${gz}`;
      let cl = grid.get(gk);
      if (!cl) { cl = { items: [], sx: 0, sy: 0, sz: 0, food: 0, spot: 0, visits: 0 }; grid.set(gk, cl); }
      cl.items.push(item);
      cl.sx += x; cl.sy += y; cl.sz += z;
      cl.visits += visits;
      if (isFood) cl.food++; else cl.spot++;
    }
  }
  const clusters = [];
  for (const cl of grid.values()) {
    const n = cl.items.length;
    clusters.push({
      x: cl.sx / n, y: cl.sy / n + 0.15, z: cl.sz / n,
      n, food: cl.food, spot: cl.spot,
      strength: clamp(0.45 + Math.sqrt(n) * 0.25, 0.48, 1.25),
      size: clamp(38 + Math.sqrt(n) * 18, 42, 92),
    });
  }

  // 3. 旅途照片與路線
  const tripRoutes = [];
  (life.trips || []).forEach((trip, ti) => {
    const ab = trip.abroad ? abroadMap.get(trip.abroad) : null;
    const stopPts = [];
    const noCoordStops = trip.stops.filter((s) => typeof s.lng !== 'number' || typeof s.lat !== 'number');
    let noCoordIdx = 0;
    const tripThings = [];

    trip.stops.forEach((s, si) => {
      let x, y, z;
      let offshore = false;
      if (ab && (typeof s.lng !== 'number' || typeof s.lat !== 'number')) {
        const ang = (si / Math.max(1, trip.stops.length)) * Math.PI * 1.4 - 0.7;
        const r = ab.rad + 2.4;
        x = ab.x + Math.cos(ang) * r;
        z = ab.z + Math.sin(ang) * r;
        y = 0.22;
      } else if (typeof s.lng === 'number' && typeof s.lat === 'number') {
        [x, y, z] = twToWorld(s.lng, s.lat, 0.15);
      } else {
        [x, y, z] = offshoreOfCounty(trip.county, noCoordIdx++, Math.max(1, noCoordStops.length));
        offshore = true;
      }
      const st = add({
        place: 'trips', id: `t-${ti}-${si}`, twKind: 'trip', twStop: true, offshore,
        isRepPhoto: si === 0, stopIdx: si, stopTotal: trip.stops.length,
        photo: s.img, text: cut(s.q || s.t, 15), full: s.t,
        x, y, z, h: 0.62, ph: 3.1, pw: 2.35,
        col: [1, 0.95, 0.86], lamp: 0.42, d: s.d, raw: s, trip,
      });
      tripThings.push(st);
      stopPts.push([x, y + 0.18, z]);
    });

    if (tripThings.length) {
      // 旅程名立在第一站旁（可點擊進入沿途看照片）
      const first = tripThings[0];
      const signX = ab ? ab.x : first.x + (first.x > TW_CENTER[0] ? 3.2 : -3.2);
      const signZ = ab ? ab.z + ab.rad + 2.2 : first.z - 1.6;
      const signY = ab ? ab.height + 2.4 : first.y + 3.5;
      add({
        place: 'trips', id: `trip-sign-${trip.id}`, twTripSign: true, twKind: 'trip',
        text: `${trip.name}`, full: `${trip.name}（${trip.start.slice(5)}～${trip.end.slice(5)}）`,
        x: signX, y: signY, z: signZ, h: 1.25,
        col: [1, 0.86, 0.62], lamp: 0, raw: trip, trip, firstStop: tripThings[0],
      });
      tripRoutes.push({ trip, pts: stopPts });
    }
  });

  // 4. 作品與想看想玩（台灣南端外海一小群浮燈與細環；數量多時取最近的排在海面，全部列在文字版）
  const WORKS_C = [TW_CENTER[0] + 1.5, TW_CENTER[1] + 35.5];
  const works = (tw.works || []).slice(0, MAX_WORKS_3D);
  const wishes = (tw.wishes || []).slice(0, MAX_WISHES_3D);
  const KIND_COL = {
    movie: [1.0, 0.85, 0.58],
    series: [0.98, 0.78, 0.52],
    show: [0.98, 0.78, 0.72],
    exhibit: [0.98, 0.78, 0.72],
    game: [0.64, 0.92, 0.98],
    book: [0.76, 0.92, 0.74],
    other: [0.92, 0.88, 0.76],
  };

  const allArt = [
    ...works.map((w) => ({ ...w, _wish: false })),
    ...wishes.map((w) => ({ ...w, _wish: true })),
  ];
  allArt.forEach((w, i) => {
    const golden = i * 2.399963 + 0.4;
    const rad = w._wish ? (7.6 + Math.min(16, i - works.length) * 1.15 + Math.max(0, i - works.length - 16) * 0.35) : (1.8 + Math.sqrt(i + 0.5) * 2.15);
    const x = WORKS_C[0] + Math.cos(golden) * rad * 1.45;
    const z = WORKS_C[1] + Math.sin(golden) * rad * 0.78;
    const col = w._wish ? [0.76, 0.87, 0.96] : (KIND_COL[w.kind] || [1.0, 0.88, 0.66]);
    const relTag = w._wish && w.releaseDate ? `${w.releaseDate.slice(5).replace('-', '/')}　` : '';
    add({
      place: 'trips', id: w._wish ? `wish-${w.id}` : `work-${w.id}`,
      twKind: 'works', twWork: !w._wish, twWish: !!w._wish, unlit: !!w._wish,
      text: cut(`${relTag}${w.title}`, 16), full: w.title,
      x, y: 0.16, z, h: 0.78, col,
      lamp: w._wish ? 0 : clamp(0.55 + ((w.stars || 4) - 2) * 0.2, 0.55, 1.15),
      d: w.date || undefined, kindZh: WORK_KIND_ZH[w.kind] || w.kind || '作品', raw: w,
    });
  });

  if (allArt.length) {
    add({
      place: 'trips', id: 'sign-works', sign: true, twKind: 'works',
      text: '看過與想看的作品', full: '看過與想看的作品',
      x: WORKS_C[0], y: 0.24, z: WORKS_C[1] + 9.2, h: 1.25,
      col: [0.98, 0.86, 0.64], lamp: 0,
    });
  }

  return {
    things,
    places,
    clusters,
    abroadList,
    tripRoutes,
    worksCenter: WORKS_C,
  };
}

/** 台灣島 3D 繪製器：地形網格（延遲至首幀後建）、未點亮細環、旅程細線、光點聚散 */
export class TaiwanSeaRenderer {
  constructor(gl, meta) {
    this.gl = gl;
    this.meta = meta;
    this.filter = 'all';
    this.built = false;
    this.disposed = false;
    // 預先配置細環緩衝，零每幀配置
    this._ringThings = meta.things.filter((t) => t.unlit); // 不能叫 want：World3D 拿 t.want 存字的目標透明度，每幀都會蓋掉
    this._ringData = new Float32Array(Math.max(1, this._ringThings.length) * 5);
    this._ringDirty = true;
    // 首屏第一幀之後再建幾何，避免拖慢首頁啟動
    this._lazyTimer = setTimeout(() => { if (!this.disposed) this.ensureBuilt(); }, 90);
  }

  setFilter(f) {
    if (this.filter === f) return;
    this.filter = f;
    this._ringDirty = true;
  }

  setNearby(ids) {
    this.nearbyIds = ids ? new Set(ids) : null;
    // 同一條街上的店擠在同一點：名字往上疊成一串，最近的在最下面
    for (const t of this.meta.places) t.lift = 0;
    const near = (ids || []).map((id) => this.meta.places.find((t) => t.id === id)).filter(Boolean);
    near.forEach((t, i) => { t.lift = 0.95 * near.slice(0, i).filter((o) => Math.hypot(o.x - t.x, o.z - t.z) < 3).length; });
    this._ringDirty = true;
  }

  matchesFilter(t) {
    const f = this.filter;
    if (f === 'all') return true;
    if (f === 'food') return t.twKind === 'food';
    if (f === 'spot') return t.twKind === 'spot' || t.twKind === 'trip';
    if (f === 'want') return !!t.twPlace && t.unlit;
    if (f === 'works') return t.twKind === 'works';
    if (f === 'nearby') return !!(this.nearbyIds && this.nearbyIds.has(t.id));
    return true;
  }

  ensureBuilt() {
    if (this.built || this.disposed) return;
    this.built = true;
    clearTimeout(this._lazyTimer);
    this._buildTerrain();
    this._buildRings();
    this._buildRoutes();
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

  _buildTerrain() {
    const gl = this.gl;
    this.pLand = this._compile(
      `#version 300 es
      layout(location=0) in vec3 a_pos;
      layout(location=1) in vec3 a_norm;
      layout(location=2) in vec2 a_meta; // x=isAbroad, y=elev01
      uniform mat4 u_VP;
      out vec3 v_w, v_n;
      out vec2 v_meta;
      void main() {
        v_w = a_pos;
        v_n = a_norm;
        v_meta = a_meta;
        gl_Position = u_VP * vec4(a_pos, 1.0);
      }`,
      GLSL_COMMON + `
      in vec3 v_w, v_n;
      in vec2 v_meta;
      uniform sampler2D u_tex;
      uniform vec3 u_cam;
      uniform float u_t;
      out vec4 o;
      void main() {
        float D = length(u_cam - v_w);
        vec3 V = (u_cam - v_w) / max(D, 0.001);
        vec4 rk1 = texture(u_tex, v_w.xz * 0.11 + v_w.y * 0.06);
        vec4 rk2 = texture(u_tex, v_w.xz * 0.30 - v_w.y * 0.10);
        float grain = rk1.r * 0.65 + rk2.a * 0.35;
        vec2 bump = ((rk1.gb - 0.5) * 0.42 + (rk2.gb - 0.5) * 0.28) * exp(-D * 0.015);
        vec3 N = normalize(normalize(v_n) + vec3(-bump.x, 0.0, -bump.y) * 0.34);

        float ndl = max(dot(N, SUN_DIR), 0.0);
        float side = max(dot(N, normalize(vec3(-0.45, 0.65, 0.60))), 0.0);
        float ndv = max(dot(N, V), 0.0);
        float rim = pow(1.0 - ndv, 3.0);
        float hi = smoothstep(0.28, 2.75, v_w.y);
        float plain = 1.0 - smoothstep(0.18, 0.52, v_w.y);

        // 與六維山、群島同族的深色：平原深墨綠（明顯不同於海）、山腰暗褐綠、高處深岩褐
        vec3 plainCol = vec3(0.022, 0.044, 0.030);
        vec3 midCol   = vec3(0.044, 0.046, 0.030);
        vec3 highCol  = vec3(0.056, 0.052, 0.044);
        vec3 base = mix(plainCol, midCol, smoothstep(0.0, 0.52, hi));
        base = mix(base, highCol, smoothstep(0.52, 1.0, hi));
        base *= (0.78 + 0.44 * grain);

        vec3 col = base * (0.34 + 0.58 * side)
          + vec3(0.012, 0.024, 0.020) * plain * 0.65;

        // 受日蝕那側有暖邊（與六維山同暖金色調）
        col += vec3(0.76, 0.38, 0.16) * pow(ndl, 1.35) * (0.20 + 0.55 * hi) * (0.72 + 0.35 * grain) * 0.52;
        col += vec3(0.78, 0.40, 0.18) * rim * ndl * 0.24;

        // 只有最高稜線有一點很淡的冷光
        float ridge = smoothstep(1.65, 2.85, v_w.y) * (0.35 + 0.65 * rim);
        col += vec3(0.10, 0.20, 0.26) * ridge * 0.22;

        // 城市燈火照亮西部平原地面（暖色漫射光）
        col += vec3(0.20, 0.105, 0.032) * v_meta.x * (0.72 + 0.28 * grain) * smoothstep(-0.02, 0.10, v_w.y);

        // 岸邊一圈細而柔的淡浪
        float waveShift = sin(u_t * 1.0 + v_w.x * 0.48 + v_w.z * 0.42) * 0.012;
        float foamNoise = 0.45 + 0.55 * rk2.a * (0.6 + 0.4 * rk1.r);
        float shoreLine = exp(-pow((v_w.y - 0.028 - waveShift) * 38.0, 2.0)) * foamNoise;
        float outerFoam = exp(-pow((v_w.y + 0.012 + waveShift * 0.6) * 28.0, 2.0)) * 0.32 * foamNoise;
        col += vec3(0.42, 0.54, 0.58) * (shoreLine * 0.20 + outerFoam * 0.10) * smoothstep(160.0, 22.0, D);

        float fog = 1.0 - exp(-D * D * 0.0000068);
        col = mix(col, hazeCol(-V), clamp(fog, 0.0, 1.0));
        o = vec4(tonemap(col, gl_FragCoord.xy, u_t), 1.0);
      }`
    );

    const NX = 192, NY = 288, b = TW_BOX;
    const heights = new Float32Array((NX + 1) * (NY + 1));
    const xs = new Float32Array((NX + 1) * (NY + 1));
    const zs = new Float32Array((NX + 1) * (NY + 1));
    for (let j = 0; j <= NY; j++) {
      const lat = b.n - (j / NY) * (b.n - b.s);
      for (let i = 0; i <= NX; i++) {
        const lng = b.w + (i / NX) * (b.e - b.w);
        const k = j * (NX + 1) + i;
        const [sx, sz] = toScene(lng, lat);
        xs[k] = TW_CENTER[0] + (sx - BASE_SCENE[0]) * TW_SCALE;
        zs[k] = TW_CENTER[1] + (sz - BASE_SCENE[1]) * TW_SCALE;
        heights[k] = twHeightAt(lng, lat);
      }
    }
    // 兩次平滑涵蓋海岸線過渡帶，徹底消除鋸齒階梯與尖刺感
    const tmpH = new Float32Array(heights.length);
    for (let pass = 0; pass < 2; pass++) {
      tmpH.set(heights);
      for (let j = 1; j < NY; j++) {
        for (let i = 1; i < NX; i++) {
          const k = j * (NX + 1) + i;
          if (heights[k] <= -0.38) continue;
          const kL = k - 1, kR = k + 1, kU = k - (NX + 1), kD = k + (NX + 1);
          const kUL = kU - 1, kUR = kU + 1, kDL = kD - 1, kDR = kD + 1;
          tmpH[k] = (
            heights[k] * 4 +
            (heights[kL] + heights[kR] + heights[kU] + heights[kD]) * 1.5 +
            (heights[kUL] + heights[kUR] + heights[kDL] + heights[kDR]) * 0.75
          ) / 13.0;
        }
      }
      heights.set(tmpH);
    }

    // 預存去過地點以烘焙城市燈火對地面的暖色照明（a_meta.x）
    const litPlaces = this.meta.places
      .filter((p) => !p.unlit && p.lamp > 0)
      .map((p) => [p.x, p.z, 0.36 + 0.18 * Math.sqrt(p.visits || 1)]);
    const warmthAt = (wx, wz, h) => {
      if (h < -0.04 || !litPlaces.length) return 0;
      let sum = 0;
      for (let i = 0; i < litPlaces.length; i++) {
        const lp = litPlaces[i];
        const dx = wx - lp[0], dz = wz - lp[1];
        if (dx > 7.5 || dx < -7.5 || dz > 7.5 || dz < -7.5) continue;
        sum += Math.exp(-(dx * dx + dz * dz) / 1.9) * lp[2];
      }
      return clamp(sum * 0.42, 0, 0.85);
    };

    const vs = [];
    const ix = [];
    const vMap = new Int32Array((NX + 1) * (NY + 1)).fill(-1);
    const getVert = (i, j) => {
      const k = j * (NX + 1) + i;
      if (vMap[k] >= 0) return vMap[k];
      const il = Math.max(0, i - 1), ir = Math.min(NX, i + 1);
      const ju = Math.max(0, j - 1), jd = Math.min(NY, j + 1);
      const kl = j * (NX + 1) + il, kr = j * (NX + 1) + ir;
      const ku = ju * (NX + 1) + i, kd = jd * (NX + 1) + i;
      const dhdx = (heights[kr] - heights[kl]) / Math.max(0.01, xs[kr] - xs[kl]);
      const dhdz = (heights[kd] - heights[ku]) / Math.max(0.01, zs[kd] - zs[ku]);
      const nx = -dhdx, ny = 1, nz = -dhdz, len = Math.hypot(nx, ny, nz);
      const id = vs.length / 8;
      const warm = warmthAt(xs[k], zs[k], heights[k]);
      vs.push(xs[k], heights[k], zs[k], nx / len, ny / len, nz / len, warm, clamp(heights[k] / 5.5, 0, 1));
      vMap[k] = id;
      return id;
    };

    const CUT_Y = -0.34;
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NX; i++) {
        const k00 = j * (NX + 1) + i;
        const k10 = k00 + 1;
        const k01 = k00 + (NX + 1);
        const k11 = k01 + 1;
        if (heights[k00] < CUT_Y && heights[k10] < CUT_Y && heights[k01] < CUT_Y && heights[k11] < CUT_Y) continue;
        const a = getVert(i, j), b0 = getVert(i + 1, j), c = getVert(i, j + 1), d = getVert(i + 1, j + 1);
        ix.push(a, c, b0, b0, c, d);
      }
    }

    // 國外／離島小島網格（九州、濟州等；澎湖已含在主高度場內）
    for (const ab of this.meta.abroadList) {
      if (ab.id === 'penghu') continue;
      const GN = 20, R = ab.rad, H = ab.height, sd = hashStr(ab.id) * 50;
      const base = vs.length / 8;
      const hFn = (lx, lz) => {
        const r = Math.hypot(lx / R, lz / (R * 0.85));
        const wob = Math.sin(Math.atan2(lz, lx) * 3 + sd) * 0.14 + Math.cos(Math.atan2(lz, lx) * 5 - sd) * 0.08;
        const t = clamp(1 - (r + wob), 0, 1);
        return t > 0 ? Math.pow(t, 1.45) * H : -0.36;
      };
      for (let j = 0; j <= GN; j++) {
        for (let i = 0; i <= GN; i++) {
          const lx = ((i / GN) * 2 - 1) * R * 1.25;
          const lz = ((j / GN) * 2 - 1) * R * 1.15;
          const h = hFn(lx, lz);
          const e = 0.15;
          const nx = -(hFn(lx + e, lz) - hFn(lx - e, lz)) / (2 * e);
          const nz = -(hFn(lx, lz + e) - hFn(lx, lz - e)) / (2 * e);
          const l = Math.hypot(nx, 1, nz);
          vs.push(ab.x + lx, h, ab.z + lz, nx / l, 1 / l, nz / l, 0, clamp(h / 3, 0, 1));
          if (i < GN && j < GN) {
            const q = base + j * (GN + 1) + i;
            ix.push(q, q + GN + 1, q + 1, q + 1, q + GN + 1, q + GN + 2);
          }
        }
      }
    }

    this.landCount = ix.length;
    this.vaoLand = gl.createVertexArray();
    gl.bindVertexArray(this.vaoLand);
    this.vboLand = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vboLand);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vs), gl.STATIC_DRAW);
    [[3, 0], [3, 12], [2, 24]].forEach(([n, off], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, off);
    });
    this.iboLand = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.iboLand);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  _buildRings() {
    const gl = this.gl;
    this.pRing = this._compile(
      `#version 300 es
      layout(location=0) in vec4 i_posRad; // xyz, radius
      layout(location=1) in float i_alpha;
      uniform mat4 u_VP;
      out vec2 v_q;
      out float v_a;
      void main() {
        vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
        v_q = q;
        v_a = i_alpha;
        vec3 w = i_posRad.xyz + vec3(q.x * i_posRad.w, 0.0, q.y * i_posRad.w);
        gl_Position = u_VP * vec4(w, 1.0);
      }`,
      `#version 300 es
      precision highp float;
      in vec2 v_q;
      in float v_a;
      out vec4 o;
      void main() {
        if (v_a < 0.01) discard;
        float r = length(v_q);
        float ring = smoothstep(0.76, 0.83, r) * (1.0 - smoothstep(0.87, 0.94, r));
        if (ring < 0.02) discard;
        vec3 col = vec3(0.76, 0.87, 0.97);
        float a = ring * v_a;
        o = vec4(col * a, a);
      }`
    );
    this.vaoRing = gl.createVertexArray();
    this.vboRing = gl.createBuffer();
    gl.bindVertexArray(this.vaoRing);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vboRing);
    gl.bufferData(gl.ARRAY_BUFFER, this._ringData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16);
    gl.vertexAttribDivisor(1, 1);
    gl.bindVertexArray(null);
  }

  _buildRoutes() {
    const gl = this.gl;
    this.pRoute = this._compile(
      `#version 300 es
      layout(location=0) in vec3 a_pos;
      uniform mat4 u_VP;
      void main() { gl_Position = u_VP * vec4(a_pos, 1.0); }`,
      `#version 300 es
      precision highp float;
      uniform vec4 u_col;
      out vec4 o;
      void main() { o = vec4(u_col.rgb * u_col.a, u_col.a); }`
    );
    const allPts = [];
    this._routeRanges = [];
    for (const rt of this.meta.tripRoutes) {
      const start = allPts.length / 3;
      for (const p of rt.pts) allPts.push(p[0], p[1], p[2]);
      this._routeRanges.push({ trip: rt.trip, start, count: rt.pts.length });
    }
    this.vaoRoute = gl.createVertexArray();
    this.vboRoute = gl.createBuffer();
    gl.bindVertexArray(this.vaoRoute);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vboRoute);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(allPts.length ? allPts : [0, 0, 0]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
    gl.bindVertexArray(null);
  }

  draw(s, t, place, hot, sel) {
    const dx = s.eye[0] - TW_CENTER[0], dz = s.eye[2] - TW_CENTER[1];
    const dist2 = dx * dx + dz * dz;
    if (dist2 > 220 * 220 && place !== 'trips') return;
    if (!this.built) this.ensureBuilt();
    const gl = this.gl;

    // 1. 台灣本島＋離島地形網格
    if (this.landCount > 0) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.useProgram(this.pLand.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, s.noiseTex);
      gl.uniform1i(this.pLand.u('u_tex'), 0);
      gl.uniformMatrix4fv(this.pLand.u('u_VP'), false, s.VP);
      gl.uniform3fv(this.pLand.u('u_cam'), s.eye);
      gl.uniform1f(this.pLand.u('u_t'), s.reducedMotion ? 0 : t);
      gl.bindVertexArray(this.vaoLand);
      gl.drawElements(gl.TRIANGLES, this.landCount, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(null);
    }

    // 2. 想去的地點＆想看的作品：沒點亮的細環
    if (this._ringThings.length > 0 && dist2 < 175 * 175) {
      const D = this._ringData;
      const inTw = place === 'trips';
      for (let i = 0; i < this._ringThings.length; i++) {
        const q = this._ringThings[i];
        const ok = this.matchesFilter(q);
        const hi = (sel === q || hot === q) ? 1 : 0;
        // 只看想去的：從整座島的高度也要看得見環
        const baseR = (q.twWish ? 0.42 : 0.29) * (inTw && this.filter === 'want' ? clamp(s.cam.dist / 34, 1, 2.4) : 1);
        const off = i * 5;
        D[off] = q.x;
        D[off + 1] = q.y + 0.08;
        D[off + 2] = q.z;
        D[off + 3] = baseR * (1 + hi * 0.35);
        D[off + 4] = ok ? (inTw ? (0.76 + hi * 0.24) : 0.28) : 0;
      }
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.pRing.p);
      gl.uniformMatrix4fv(this.pRing.u('u_VP'), false, s.VP);
      gl.bindVertexArray(this.vaoRing);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vboRing);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, D);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this._ringThings.length);
      gl.bindVertexArray(null);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // 3. 旅程照片路線細線
    if (place === 'trips' && (this.filter === 'all' || this.filter === 'spot') && this._routeRanges.length) {
      const activeTrip = sel?.trip || hot?.trip || null;
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.pRoute.p);
      gl.uniformMatrix4fv(this.pRoute.u('u_VP'), false, s.VP);
      gl.bindVertexArray(this.vaoRoute);
      for (const r of this._routeRanges) {
        if (r.count < 2) continue;
        const isAct = activeTrip === r.trip;
        gl.uniform4f(this.pRoute.u('u_col'), 1.0, 0.84, 0.56, isAct ? 0.75 : 0.16);
        gl.drawArrays(gl.LINE_STRIP, r.start, r.count);
      }
      gl.bindVertexArray(null);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
  }

  /** 併進全域燈火：遠看自然聚成一片暖光，拉近散開成一盞盞 */
  lights(pts, t, s, place, hot, sel, match) {
    const dx = s.eye[0] - TW_CENTER[0], dz = s.eye[2] - TW_CENTER[1];
    if (dx * dx + dz * dz > 220 * 220) return;
    const dist = s.cam.dist;
    const inTw = place === 'trips';
    // zoomT: 0 = 遠看整座島（聚成光帶），1 = 拉近（光暈收小、散成一盞盞）
    const zoomT = inTw ? clamp((52 - dist) / 30, 0, 1) : 0;
    const distScale = clamp(dist / 60, 0.18, 1.18);
    const f = this.filter;

    // 群聚柔暈（遠看在西部疊成連續暖色城市光帶，拉近自然退散）
    if ((f === 'all' || f === 'food' || f === 'spot') && zoomT < 0.9) {
      const cFade = Math.pow(1 - zoomT, 1.55) * (inTw ? 1 : 0.55);
      for (let i = 0; i < this.meta.clusters.length; i++) {
        const cl = this.meta.clusters[i];
        const cnt = f === 'food' ? cl.food : f === 'spot' ? cl.spot : cl.n;
        if (cnt <= 0) continue;
        const glow = clamp(0.32 + Math.sqrt(cnt) * 0.18, 0.34, 0.78) * cFade;
        const cSz = cl.size * 1.45 * distScale * (0.80 + 0.20 * (cnt / cl.n));
        pts.push(cl.x, cl.y + 0.08, cl.z, cSz, 1.0, 0.72, 0.34, Math.min(0.58, glow * 0.62));
      }
    }

    // 每盞燈：總覽時 3~4px 核心＋柔和暖光暈，拉近時光暈隨距離收小不糊成一片
    const indFade = (0.90 + 0.10 * zoomT) * (inTw ? 1 : 0.50);
    const still = s.reducedMotion;
    for (let i = 0; i < this.meta.places.length; i++) {
      const q = this.meta.places[i];
      if (!q.lamp || !this.matchesFilter(q)) continue;
      const m = match && !match.has(q.key) ? 0.18 : 1;
      const hi = (sel === q ? 1 : 0) + q.hw;
      const flick = still ? 1 : 0.93 + 0.07 * Math.sin(t * 1.1 + q.x * 1.7 + q.z);
      const sz = (22 + Math.sqrt(q.visits) * 6.5 + hi * 16) * distScale * (1.22 - 0.52 * zoomT);
      const a = Math.min(1, (0.78 + Math.min(0.22, Math.sqrt(q.visits) * 0.10)) * indFade * m * flick * (0.88 + hi * 0.32));
      pts.push(q.x, q.y + 0.16, q.z, sz, q.col[0], q.col[1], q.col[2], a);
    }

    // 南端外海作品浮燈
    if (f === 'all' || f === 'works') {
      for (let i = 0; i < this.meta.things.length; i++) {
        const q = this.meta.things[i];
        if (!q.twWork) continue;
        const m = match && !match.has(q.key) ? 0.2 : 1;
        const hi = (sel === q ? 1 : 0) + q.hw;
        const bob = still ? 0 : Math.sin(t * 0.9 + q.x * 2.1) * 0.06;
        pts.push(q.x, q.y + 0.12 + bob, q.z, 26 + hi * 16, q.col[0], q.col[1], q.col[2], Math.min(1, q.lamp * m * (inTw ? 0.85 : 0.45)));
      }
    }
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this._lazyTimer);
    const gl = this.gl;
    if (this.vaoLand) gl.deleteVertexArray(this.vaoLand);
    if (this.vboLand) gl.deleteBuffer(this.vboLand);
    if (this.iboLand) gl.deleteBuffer(this.iboLand);
    if (this.vaoRing) gl.deleteVertexArray(this.vaoRing);
    if (this.vboRing) gl.deleteBuffer(this.vboRing);
    if (this.vaoRoute) gl.deleteVertexArray(this.vaoRoute);
    if (this.vboRoute) gl.deleteBuffer(this.vboRoute);
  }
}
