// 身後的光河：日／週／月／季／年五層級切換（900ms 沿河滑動插值）、每日分數真燈與支流展開。
import { hashStr } from './chart.js';
import { shortSeaHeadline } from './seaTimeData';

const DAY = 86400000;
const dnum = (d) => Date.parse(d + 'T00:00:00Z') / DAY;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** 海上短標：取到第一個標點為止、上限 16 字，超過才加「…」，不停在半句或未關閉引號 */
export function smartCut(s, n = 16) {
  return shortSeaHeadline(s, n);
}

export const TIME_LEVELS = [
  { id: 'day',     label: '一日', perDay: 5.4,          pitch: 10, tallPitch: 15, dist: 30, tallDist: 33, defaultS: 14, panX: 4.5, yaw: 184, bandW: 1.5 },
  { id: 'week',    label: '一週', perDay: 9.0 / 7,      pitch: 15, tallPitch: 20, dist: 42, tallDist: 48, defaultS: 13, panX: 5.8, yaw: 188, bandW: 2.4 },
  { id: 'month',   label: '一月', perDay: 13.0 / 30.44, pitch: 19, tallPitch: 24, dist: 56, tallDist: 62, defaultS: 26, panX: 7.5, yaw: 192, bandW: 4.4 },
  { id: 'quarter', label: '一季', perDay: 22.0 / 91.3,  pitch: 22, tallPitch: 27, dist: 60, tallDist: 68, defaultS: 25, panX: 8.8, yaw: 194, bandW: 6.4 },
  { id: 'year',    label: '一年', perDay: 68.0 / 365.25, pitch: 23, tallPitch: 28, dist: 62, tallDist: 70, defaultS: 24, panX: 8.8, yaw: 194, bandW: 8.4 },
];
export const LEVEL_BY_ID = Object.fromEntries(TIME_LEVELS.map((l) => [l.id, l]));

/** 某層級的鏡頭（同一條河，桌機讓河的主體占滿畫面中間到右側，避開左上角標題與搜尋） */
export function levelCamera(levelId, riverAt, mobile, focusS = null) {
  const lv = LEVEL_BY_ID[levelId] || TIME_LEVELS[0];
  const s = focusS !== null ? focusS : lv.defaultS;
  const [rx, rz] = riverAt(s);
  return {
    yaw: mobile ? (lv.bandW > 3 ? 190 : 182) : lv.yaw,
    pitch: mobile ? lv.tallPitch : lv.pitch,
    dist: mobile ? lv.tallDist : lv.dist,
    target: [rx + (mobile ? (lv.bandW > 3 ? -4.5 : 0) : lv.panX), 1.4, rz],
  };
}

/** 計算某個支流站點的 3D 位置：由近到遠往右上方蜿蜒延伸，桌機可同時看 4～6 站、手機 2～3 站 */
export function branchPos(mouthX, mouthZ, idx) {
  const wave = Math.sin(idx * 1.15) * 3.4;
  const bx = mouthX - 3.0 - idx * 1.45 + wave;
  const bz = mouthZ + 4.5 + idx * 7.6;
  return [bx, bz];
}

/** 支流某站的鏡頭（沿支流平順前移；桌機把目前站放在左下方、後續站往右上方遠處延伸，右側留給 #thing-note） */
export function branchStopCamera(stopThing, mobile) {
  if (mobile) {
    return {
      yaw: 184,
      pitch: 18,
      dist: 20.5,
      target: [stopThing.x - 0.6, -2.2, stopThing.z + 3.4],
    };
  }
  return {
    yaw: 185,
    pitch: 16,
    dist: 20.5,
    target: [stopThing.x - 5.2, 0.4, stopThing.z + 6.0],
  };
}

/** 依層級與資料算出「日子」副標一句話 */
export function timeRiverSummary(periods, levelId) {
  if (!periods) return '越遠越久以前';
  const lv = levelId || 'day';
  if (lv === 'day') {
    const list = periods.day || [];
    if (!list.length) return '越遠越久以前';
    const scored = list.filter((d) => typeof d.score === 'number');
    // 只有在列表實際涵蓋的報告日期範圍內、確定沒有的才算「沒有報告」
    const reported = list.filter((d) => !d.missing);
    const earliestReport = reported.length
      ? reported.reduce((a, b) => ((a.start || a.id) < (b.start || b.id) ? a : b)).start
      : null;
    const latestDay = list.reduce((a, b) => ((a.start || a.id) > (b.start || b.id) ? a : b)).start;
    const missing = earliestReport
      ? list.filter((d) => d.missing && d.start >= earliestReport && d.start <= latestDay).length
      : 0;
    const avg = scored.length ? Math.round(scored.reduce((a, d) => a + d.score, 0) / scored.length) : null;
    const parts = [`近 ${list.length} 天`];
    if (avg !== null) parts.push(`幸福指數平均 ${avg}`);
    if (missing > 0) parts.push(`${missing} 天沒有報告`);
    return parts.join('，');
  }
  if (lv === 'week' || lv === 'month' || lv === 'quarter') {
    const list = periods[lv] || [];
    if (!list.length) return '越遠越久以前';
    const scored = list.filter((p) => typeof p.score === 'number');
    const avg = scored.length ? Math.round(scored.reduce((a, p) => a + p.score, 0) / scored.length) : null;
    const best = scored.length ? scored.reduce((a, b) => (b.score > a.score ? b : a)) : null;
    const unit = lv === 'week' ? `近 ${list.length} 週` : lv === 'month' ? `近 ${list.length} 個月` : `今年 ${list.length} 季`;
    const parts = [unit];
    if (avg !== null) parts.push(`幸福指數平均 ${avg}`);
    if (best) parts.push(`最亮的是${best.label}`);
    const noRep = list.find((p) => p.noReportYet);
    const main = parts.join('，');
    if (noRep && (lv === 'month' || lv === 'quarter')) {
      return `${main}・${noRep.label}還沒有${lv === 'month' ? '月報' : '季報'}`;
    }
    return main;
  }
  if (lv === 'year') {
    const ds = periods.dailyScores || [];
    const yr = (periods.year?.[0]?.id) || '2026';
    const inYear = ds.filter((x) => x.d.startsWith(yr) && typeof x.score === 'number');
    const recorded = inYear.length || (periods.day || []).filter((d) => !d.missing).length;
    const avg = inYear.length ? Math.round(inYear.reduce((a, x) => a + x.score, 0) / inYear.length) : null;
    const months = (periods.month || []).filter((m) => typeof m.score === 'number');
    const bestM = months.length ? months.reduce((a, b) => (b.score > a.score ? b : a)) : null;
    const parts = [`今年 ${recorded} 天有紀錄`];
    if (avg !== null) parts.push(`幸福指數平均 ${avg}`);
    if (bestM) parts.push(`最亮的是 ${bestM.label}`);
    return parts.join('，');
  }
  return '越遠越久以前';
}

/** 依幸福指數（0–100）決定燈亮度與字色；有分數即使沒報告仍點燈，沒分數不點燈 */
export function scoreVisual(p) {
  if (typeof p.score === 'number') {
    if (p.score <= 62) return { col: [0.92, 0.64, 0.58], lamp: 0.38 };
    if (p.score >= 80) return { col: [1.0, 0.89, 0.56], lamp: 1.15 };
    return { col: [0.97, 0.95, 0.90], lamp: 0.72 };
  }
  return { col: p.missing ? [0.56, 0.60, 0.66] : [0.96, 0.94, 0.88], lamp: 0 };
}

/** 海上期別文字：缺報告不放字（只留淡漣漪），沒標題只寫期別名，有標題取 16 字內乾淨短標 */
export function formatPeriodSeaText(p) {
  if (p.missing) return '';
  if (p.noReportYet) return p.label;
  const short = shortSeaHeadline(p.title, 16);
  if (!short || short === p.label) return p.label;
  return `${p.label}　${short}`;
}

/** 把單期支流各站建為 THINGS（初建與點進後增補共用） */
export function makeStopThings(pThing, rawStops, riverAt) {
  const [rx, rz] = riverAt(pThing.midAge * LEVEL_BY_ID[pThing.periodLevel].perDay);
  return (Array.isArray(rawStops) ? rawStops : []).map((st, si) => {
    const [bx, bz] = branchPos(rx, rz, si);
    return {
      place: 'days',
      id: `${pThing.periodLevel}:${pThing.periodId}:${si}`,
      key: `days/${pThing.periodLevel}:${pThing.periodId}:${si}`,
      periodLevel: pThing.periodLevel,
      periodId: pThing.periodId,
      isStop: true,
      stopIdx: si,
      parentPeriod: pThing,
      text: shortSeaHeadline(st.title, 16),
      full: st.title,
      x: bx,
      z: bz,
      y: 0.14,
      h: 1.02,
      col: [0.98, 0.94, 0.84],
      lamp: 0.85,
      d: st.d || pThing.raw.end || pThing.raw.start,
      raw: st,
      a: 0,
      hw: 0,
      lit: 1,
    };
  });
}

/** 建立五層級、月／季界標、365 天分數真燈與全部支流站的 THINGS（全部一次建進圖集） */
export function buildTimeRiverThings(life, riverAt) {
  const periods = life.periods;
  if (!periods) return null;
  const nowD = dnum(life.now);
  const things = [];
  const byLevel = { day: [], week: [], month: [], quarter: [], year: [] };
  const markers = []; // 月界、季界標
  const periodMap = new Map(); // `${level}/${id}` -> periodThing

  for (const lv of TIME_LEVELS) {
    const list = periods[lv.id];
    if (!Array.isArray(list) || !list.length) continue;
    // 依日期由近到遠排序
    const sorted = [...list].sort((a, b) => (b.end || b.start || '').localeCompare(a.end || a.start || ''));
    sorted.forEach((p, idx) => {
      const sD = dnum(p.start || p.end);
      const eD = dnum(p.end || p.start);
      const midD = (sD + eD) * 0.5;
      const midAge = Math.max(0, nowD - midD);
      // 年層大標題放在今年較近處，四季短標題沿整條年河展開
      const displayAge = lv.id === 'year' ? 28 : midAge;
      const s = displayAge * lv.perDay;
      const [rx, rz] = riverAt(s);
      const side = idx % 2 ? 1 : -1;
      const sideMag = lv.id === 'day' ? 4.4 : lv.id === 'week' ? 5.2 : lv.id === 'month' ? 6.6 : lv.id === 'quarter' ? 7.8 : 0;
      const sideOff = lv.id === 'year' ? -1.5 : side * sideMag + (idx === 0 && lv.id === 'day' ? -2.2 : 0);
      const vis = scoreVisual(p);
      const seaText = formatPeriodSeaText(p);
      const pThing = {
        place: 'days',
        id: `${lv.id}:${p.id}`,
        periodLevel: lv.id,
        periodId: p.id,
        isPeriod: true,
        isCurrentPeriod: idx === 0,
        missing: !!p.missing,
        midAge: displayAge,
        realMidAge: midAge,
        sideOff,
        riverS: s,
        text: seaText,
        full: p.missing ? `${p.label} 沒有報告` : (p.title || p.label),
        x: rx + sideOff,
        z: rz,
        y: p.missing ? 0.04 : 0.14,
        h: lv.id === 'day' ? 1.05 : lv.id === 'week' ? 1.24 : lv.id === 'month' ? 1.48 : lv.id === 'quarter' ? 1.72 : 2.15,
        baseCol: vis.col,
        baseLamp: vis.lamp,
        col: vis.col,
        lamp: vis.lamp,
        d: p.end || p.start,
        raw: p,
        stops: [],
      };
      things.push(pThing);
      byLevel[lv.id].push(pThing);
      periodMap.set(`${lv.id}/${p.id}`, pThing);

      // 建立該期支流的各站（保持資料原本的時間先後順序）
      const stList = makeStopThings(pThing, p.stops, riverAt);
      for (const stThing of stList) {
        things.push(stThing);
        pThing.stops.push(stThing);
      }
    });
  }

  // 月界標（在一季層級顯示全部月界、在一年層級顯示季末月界）
  const monthList = periods.month || [];
  for (const m of monthList) {
    const startAge = Math.max(0, nowD - dnum(m.start));
    const mNum = parseInt(m.id.slice(5, 7), 10);
    const [rx, rz] = riverAt(startAge * LEVEL_BY_ID.quarter.perDay);
    const mk = {
      place: 'days',
      id: `mk-m-${m.id}`,
      sign: true,
      isMarker: true,
      markerLevels: (mNum % 3 === 0) ? ['quarter', 'year'] : ['quarter'],
      midAge: startAge,
      sideOff: 9.2,
      text: m.label,
      full: m.label,
      x: rx + 9.2,
      z: rz,
      y: 0.1,
      h: 1.05,
      col: [0.70, 0.82, 0.94],
      lamp: 0,
      timeAlpha: 0,
      raw: { id: `mk-m-${m.id}` },
    };
    things.push(mk);
    markers.push(mk);
  }

  // 季界標（在一月層級顯示）
  const qList = periods.quarter || [];
  for (const q of qList) {
    const startAge = Math.max(0, nowD - dnum(q.start));
    const [rx, rz] = riverAt(startAge * LEVEL_BY_ID.month.perDay);
    const mk = {
      place: 'days',
      id: `mk-q-${q.id}`,
      sign: true,
      isMarker: true,
      markerLevels: ['month'],
      midAge: startAge,
      sideOff: 8.6,
      text: q.label,
      full: q.label,
      x: rx + 8.6,
      z: rz,
      y: 0.1,
      h: 1.12,
      col: [0.76, 0.86, 0.96],
      lamp: 0,
      timeAlpha: 0,
      raw: { id: `mk-q-${q.id}` },
    };
    things.push(mk);
    markers.push(mk);
  }

  // 365 天每日分數真燈資料（沒報告留空）
  const rawDaily = Array.isArray(periods.dailyScores) && periods.dailyScores.length
    ? periods.dailyScores
    : (periods.day || []).map((d) => ({ d: d.id, score: d.missing ? null : d.score }));
  const dailyLamps = [];
  for (const item of rawDaily) {
    if (typeof item.score !== 'number') continue;
    const age = Math.max(0, nowD - dnum(item.d));
    const latFrac = (hashStr('dl-' + item.d) - 0.5) * 2;
    const seed = hashStr('ds-' + item.d);
    dailyLamps.push({ age, score: item.score, latFrac, seed });
  }

  return { things, byLevel, markers, periodMap, dailyLamps };
}

/** 管理光河層級切換動畫（900ms 沿河滑動插值）、每日分數真燈與支流／缺報告漣漪渲染 */
export class TimeRiverController {
  constructor(gl, meta, riverAt) {
    this.gl = gl;
    this.meta = meta;
    this.riverAt = riverAt;
    this.level = 'day';
    this.fromLevel = 'day';
    this.trans = null; // { from, to, t0, dur }
    this.activePeriod = null; // 展開支流中的 periodThing
    this.activeStopIdx = 0;
    this.focusedPeriod = null; // 跨層級切換時停駐並高亮的期別
    this.curPerDay = LEVEL_BY_ID.day.perDay;
    this.curBandW = LEVEL_BY_ID.day.bandW;
    this.dailyLampWeight = 0;

    // 預先配置支流粒子種子（零配置）
    this.branchSeeds = new Float32Array(96 * 3);
    for (let i = 0; i < 96; i++) {
      this.branchSeeds[i * 3] = i / 96;
      this.branchSeeds[i * 3 + 1] = (hashStr('bf' + i) - 0.5) * 1.4;
      this.branchSeeds[i * 3 + 2] = hashStr('bs' + i);
    }

    // 沒有報告的水面漣漪：單一 draw call 畫環形波紋
    this._initRipples(gl);
  }

  /** 後補資料時就地換上新的光河資料，保留目前層級與展開的支流，不重建場景也不彈鏡頭 */
  updateMeta(newMeta) {
    const prevKey = this.activePeriod ? `${this.activePeriod.periodLevel}/${this.activePeriod.periodId}` : null;
    const prevFocusKey = this.focusedPeriod ? `${this.focusedPeriod.periodLevel}/${this.focusedPeriod.periodId}` : null;
    this.meta = newMeta;
    this.activePeriod = prevKey ? (newMeta.periodMap.get(prevKey) || null) : null;
    this.focusedPeriod = prevFocusKey ? (newMeta.periodMap.get(prevFocusKey) || null) : null;
    if (this.activePeriod) {
      this.activeStopIdx = clamp(this.activeStopIdx, 0, Math.max(0, this.activePeriod.stops.length - 1));
      this._snapPositions(this.level);
      this._placeBranchStops(this.activePeriod);
    } else {
      this._snapPositions(this.level);
    }
  }

  _initRipples(gl) {
    const sh = (k, src) => {
      const o = gl.createShader(k); gl.shaderSource(o, src); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
      return o;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec4 a_pos; // x, y, z, rad
      uniform mat4 u_VP;
      out vec2 v_q;
      void main() {
        vec2 q = vec2(float(gl_VertexID & 1) * 2.0 - 1.0, float(gl_VertexID >> 1) * 2.0 - 1.0);
        v_q = q;
        vec3 w = vec3(a_pos.x + q.x * a_pos.w, a_pos.y, a_pos.z + q.y * a_pos.w);
        gl_Position = u_VP * vec4(w, 1.0);
      }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      in vec2 v_q;
      uniform float u_t, u_vis;
      out vec4 o;
      void main() {
        float r = length(v_q);
        if (r > 1.0) discard;
        float w1 = exp(-pow((r - fract(u_t * 0.28)) * 11.0, 2.0)) * (1.0 - r);
        float w2 = exp(-pow((r - fract(u_t * 0.28 + 0.5)) * 11.0, 2.0)) * (1.0 - r);
        float ring = exp(-pow((r - 0.52) * 9.0, 2.0)) * 0.45;
        float a = (w1 * 0.55 + w2 * 0.45 + ring) * 0.52 * u_vis;
        if (a < 0.005) discard;
        o = vec4(vec3(0.62, 0.72, 0.84) * a, a);
      }`));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.pRip = p;
    this.uRipVP = gl.getUniformLocation(p, 'u_VP');
    this.uRipT = gl.getUniformLocation(p, 'u_t');
    this.uRipVis = gl.getUniformLocation(p, 'u_vis');
    this.vaoRip = gl.createVertexArray();
    this.bufRip = gl.createBuffer();
    this.ripData = new Float32Array(64 * 4);
    gl.bindVertexArray(this.vaoRip);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufRip);
    gl.bufferData(gl.ARRAY_BUFFER, this.ripData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.bindVertexArray(null);
  }

  /** 切換層級（900ms 沿河滑動；reducedMotion 直接到位） */
  setLevel(newLevel, immediate = false, focusedPeriod = null) {
    if (!LEVEL_BY_ID[newLevel]) return;
    this.focusedPeriod = focusedPeriod || null;
    if (newLevel === this.level && !this.trans) {
      this._snapPositions(newLevel);
      return;
    }
    this.fromLevel = this.level;
    this.level = newLevel;
    if (immediate) {
      this.trans = null;
      this._snapPositions(newLevel);
    } else {
      this.trans = { from: this.fromLevel, to: newLevel, t0: performance.now(), dur: 900 };
    }
  }

  setBranch(periodThing, stopIdx = 0) {
    this.activePeriod = periodThing || null;
    this.activeStopIdx = stopIdx || 0;
    if (periodThing) {
      this.focusedPeriod = null;
      this.level = periodThing.periodLevel;
      this.trans = null;
      this._snapPositions(this.level);
      this._placeBranchStops(periodThing);
    }
  }

  _placeBranchStops(pThing) {
    const [rx, rz] = this.riverAt(pThing.midAge * LEVEL_BY_ID[pThing.periodLevel].perDay);
    pThing.stops.forEach((st, i) => {
      const [bx, bz] = branchPos(rx, rz, i);
      st.x = bx;
      st.z = bz;
    });
  }

  _snapPositions(levelId) {
    const lv = LEVEL_BY_ID[levelId];
    const perDay = lv.perDay;
    this.curPerDay = perDay;
    this.curBandW = lv.bandW;
    for (const l of TIME_LEVELS) {
      for (const p of this.meta.byLevel[l.id]) {
        const s = p.midAge * perDay;
        const [rx, rz] = this.riverAt(s);
        p.riverS = s;
        p.x = rx + p.sideOff;
        p.z = rz;
      }
    }
    for (const mk of this.meta.markers) {
      const s = mk.midAge * perDay;
      const [rx, rz] = this.riverAt(s);
      mk.x = rx + mk.sideOff;
      mk.z = rz;
    }
  }

  /** 每幀更新插值位置與可見度乘數（回傳是否仍在動畫中） */
  tick(reducedMotion) {
    let busy = false;
    const toLv = LEVEL_BY_ID[this.level];
    let curPerDay = toLv.perDay;
    let curBandW = toLv.bandW;
    let fadeFrom = 0, fadeTo = 1;

    if (this.trans) {
      const tr = this.trans;
      if (reducedMotion) {
        this.trans = null;
        this._snapPositions(this.level);
      } else {
        const rawU = clamp((performance.now() - tr.t0) / tr.dur, 0, 1);
        const e = easeInOut(rawU);
        const fromLv = LEVEL_BY_ID[tr.from];
        curPerDay = fromLv.perDay + (toLv.perDay - fromLv.perDay) * e;
        curBandW = fromLv.bandW + (toLv.bandW - fromLv.bandW) * e;
        fadeFrom = 1 - e;
        fadeTo = e;
        if (rawU >= 1) {
          this.trans = null;
          fadeFrom = 0;
          fadeTo = 1;
        } else {
          busy = true;
        }
        const updateIds = new Set([tr.from, tr.to]);
        if (tr.to === 'year' || tr.from === 'year') updateIds.add('quarter');
        for (const lid of updateIds) {
          for (const p of this.meta.byLevel[lid]) {
            const s = p.midAge * curPerDay;
            const [rx, rz] = this.riverAt(s);
            p.riverS = s;
            p.x = rx + p.sideOff;
            p.z = rz;
          }
        }
        for (const mk of this.meta.markers) {
          const s = mk.midAge * curPerDay;
          const [rx, rz] = this.riverAt(s);
          mk.x = rx + mk.sideOff;
          mk.z = rz;
        }
      }
    }
    this.curPerDay = curPerDay;
    this.curBandW = curBandW;

    const isRich = (id) => id === 'month' || id === 'quarter' || id === 'year';
    if (this.activePeriod) {
      this.dailyLampWeight = 0;
    } else if (this.trans) {
      const w0 = isRich(this.trans.from) ? 1 : 0;
      const w1 = isRich(this.trans.to) ? 1 : 0;
      this.dailyLampWeight = w0 * fadeFrom + w1 * fadeTo;
    } else {
      this.dailyLampWeight = isRich(this.level) ? 1 : 0;
    }

    // 設定每個 periodThing / stopThing 的 timeAlpha、大小標記與高亮
    const hasFocus = this.focusedPeriod && this.focusedPeriod.periodLevel === this.level;
    for (const lv of TIME_LEVELS) {
      const isTo = lv.id === this.level;
      const isFrom = this.trans && lv.id === this.trans.from;
      const isQuarterInYear = lv.id === 'quarter' && (this.level === 'year' || (this.trans && this.trans.from === 'year'));
      let alpha = 0;
      if (!this.activePeriod) {
        if (isTo) alpha = fadeTo;
        else if (isFrom) alpha = fadeFrom;
        else if (isQuarterInYear) alpha = this.level === 'year' ? fadeTo : fadeFrom;
      }
      for (const p of this.meta.byLevel[lv.id]) {
        p.timeAlpha = alpha;
        p.yearSub = isQuarterInYear && !isTo;
        const isMain = hasFocus ? (p === this.focusedPeriod) : (p.isCurrentPeriod && isTo);
        p.isMainTime = isMain;
        if (isMain && !p.missing) {
          p.col = [1.0, 0.92, 0.56];
          p.lamp = Math.max(p.baseLamp, 1.32);
        } else if (p.yearSub) {
          p.col = [0.92, 0.90, 0.84];
          p.lamp = p.baseLamp * 0.7;
        } else {
          p.col = p.baseCol;
          p.lamp = p.baseLamp;
        }
        for (const st of p.stops) {
          st.timeAlpha = (this.activePeriod === p) ? 1 : 0;
        }
      }
    }

    // 月界、季界標
    for (const mk of this.meta.markers) {
      if (this.activePeriod) {
        mk.timeAlpha = 0;
      } else {
        const onTo = mk.markerLevels.includes(this.level);
        const onFrom = this.trans && mk.markerLevels.includes(this.trans.from);
        mk.timeAlpha = (onTo ? fadeTo : 0) + (onFrom ? fadeFrom : 0);
      }
    }

    // 展開支流時，目前這站最亮最大
    if (this.activePeriod) {
      this.activePeriod.stops.forEach((st, i) => {
        const cur = i === this.activeStopIdx;
        st.isCurrentStop = cur;
        st.col = cur ? [1.0, 0.92, 0.56] : [0.84, 0.89, 0.95];
        st.lamp = cur ? 1.35 : 0.45;
      });
    }

    return busy;
  }

  /** 找到包含某日期的目標層級期別 */
  findContainingPeriod(targetLevel, dateStr) {
    const list = this.meta.byLevel[targetLevel] || [];
    if (!list.length) return null;
    if (dateStr) {
      const hit = list.find((p) => (p.raw.start || p.raw.end) <= dateStr && dateStr <= (p.raw.end || p.raw.start));
      if (hit) return hit;
    }
    return list[0];
  }

  /** 找到目前層級中離鏡頭焦點最近的期別（用於未展開支流時切層級） */
  findClosestPeriod(camTarget) {
    const list = this.meta.byLevel[this.level] || [];
    if (!list.length || !camTarget) return null;
    let best = list[0], bd = 1e9;
    for (const p of list) {
      const d = Math.hypot(p.x - camTarget[0], p.z - camTarget[2]);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  /** 畫「沒有報告」的水面淡漣漪 */
  drawRipples(scene, t, place) {
    if (place !== 'days' || this.activePeriod) return;
    const list = this.meta.byLevel[this.level] || [];
    let count = 0;
    for (const p of list) {
      if (!p.missing || count >= 64) continue;
      this.ripData[count * 4] = p.x;
      this.ripData[count * 4 + 1] = 0.04;
      this.ripData[count * 4 + 2] = p.z;
      this.ripData[count * 4 + 3] = 2.6;
      count++;
    }
    if (!count) return;
    const gl = this.gl;
    gl.useProgram(this.pRip);
    gl.uniformMatrix4fv(this.uRipVP, false, scene.VP);
    gl.uniform1f(this.uRipT, scene.reducedMotion ? 0 : t);
    gl.uniform1f(this.uRipVis, 1.0);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(this.vaoRip);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufRip);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.ripData, 0, count * 4);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  /** 光點：一月以上層級畫出 365 天每一天的分數真燈（低分暗紅、高分亮金、缺報留空）；展開支流時畫支流光點 */
  lights(pts, t, scene, place) {
    if (place !== 'days') return;
    const still = scene.reducedMotion;

    // 1. 一月／一季／一年：每一天是一盞真的燈，河隨層級變寬變密
    if (this.dailyLampWeight > 0.02 && this.meta.dailyLamps.length) {
      const w = this.dailyLampWeight;
      const perDay = this.curPerDay;
      const bandW = this.curBandW;
      const e = scene.eye;
      for (let i = 0; i < this.meta.dailyLamps.length; i++) {
        const dl = this.meta.dailyLamps[i];
        const s = dl.age * perDay;
        const [rx, rz] = this.riverAt(s);
        const x = rx + dl.latFrac * bandW;
        const z = rz + (dl.seed - 0.5) * 1.6;
        const dx = x - e[0], dz = z - e[2];
        if (dx * dx + dz * dz > 260 * 260) continue;
        const sc = dl.score;
        const q = clamp((sc - 48) / 44, 0, 1);
        let r, g, b, sz, a;
        if (sc <= 64) {
          // 低分偏暗紅
          r = 0.90; g = 0.28 + q * 0.25; b = 0.22;
          sz = 14 + q * 8;
          a = 0.50 + q * 0.12;
        } else if (sc < 80) {
          // 中等暖琥珀
          const u = (sc - 64) / 16;
          r = 0.95 + u * 0.05; g = 0.62 + u * 0.20; b = 0.36 + u * 0.12;
          sz = 19 + u * 8;
          a = 0.64 + u * 0.16;
        } else {
          // 高分亮金
          const u = clamp((sc - 80) / 15, 0, 1);
          r = 1.0; g = 0.86 + u * 0.08; b = 0.48 + u * 0.14;
          sz = 27 + u * 13;
          a = 0.84 + u * 0.16;
        }
        const pulse = still ? 0.88 : 0.72 + 0.28 * Math.sin(t * 1.1 + dl.age * 0.21 + dl.seed * 6.28);
        pts.push(x, 0.06, z, sz, r, g, b, a * pulse * w);
      }
    }

    // 2. 支流光點：展開某一期時，一小段光點從主河口彎向側邊穿過各站
    if (!this.activePeriod) return;
    const p = this.activePeriod;
    const stops = p.stops;
    if (!stops.length) return;
    const [mx, mz] = this.riverAt(p.midAge * LEVEL_BY_ID[p.periodLevel].perDay);
    const last = stops[stops.length - 1];
    const seeds = this.branchSeeds;
    for (let i = 0; i < 96; i++) {
      const base = seeds[i * 3], off = seeds[i * 3 + 1], r = seeds[i * 3 + 2];
      const u = still ? base : (base + t * 0.036) % 1.0;
      const segs = stops.length;
      const f = u * segs;
      const si = Math.min(segs - 1, f | 0);
      const fr = f - si;
      const ax = si === 0 ? mx : stops[si - 1].x;
      const az = si === 0 ? mz : stops[si - 1].z;
      const bx = stops[si].x;
      const bz = stops[si].z;
      const x = ax + (bx - ax) * fr + off;
      const z = az + (bz - az) * fr + (r - 0.5) * 1.1;
      const pulse = still ? 0.65 : 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(t * 1.3 + u * 14 + r * 6.28), 2);
      pts.push(x, 0.055, z, 13 + r * 14, 1.0, 0.84, 0.52, pulse * 0.72);
    }
    pts.push(mx, 0.08, mz, 36, 1.0, 0.86, 0.56, 0.85);
    pts.push(last.x, 0.08, last.z, 28, 1.0, 0.82, 0.52, 0.55);
  }
}
