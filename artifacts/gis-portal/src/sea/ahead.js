// 往前的航道（甘特圖）與統一水流：從西側遠方流向「今天」，在腳邊轉彎接進身後的光河。
import { hashStr } from './chart.js';

const DAY = 86400000;
const dnum = (d) => Date.parse(d + 'T00:00:00Z') / DAY;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cut = (s, n = 14) => {
  if (!s || s.length <= n) return s || '';
  const head = s.slice(0, n), k = Math.max(...['，', '、', '：', '；', '・', ' '].map((c) => head.lastIndexOf(c)));
  return k >= 5 ? head.slice(0, k) : head.slice(0, n - 1) + '…';
};

export const AHEAD_YAW = 82;
const RAD = AHEAD_YAW * Math.PI / 180;
export const AHEAD_FWD = [-Math.sin(RAD), -Math.cos(RAD)];
export const AHEAD_RIGHT = [Math.cos(RAD), -Math.sin(RAD)];
export const DAY_STEP = 2.6;
const TODAY_OFFSET = 17; // 今天線在 NOW 往西 17 單位，讓逾期浮標停在腳邊

/** 往前航道座標：s=0 是今天線，s>0 往未來（西），s<0 是逾期（靠腳邊）；lat>0 往右（北） */
export function aheadAt(nowPos, s, lat = 0) {
  const ox = nowPos[0] + AHEAD_FWD[0] * TODAY_OFFSET;
  const oz = nowPos[1] + AHEAD_FWD[1] * TODAY_OFFSET;
  return [
    ox + AHEAD_FWD[0] * s + AHEAD_RIGHT[0] * lat,
    oz + AHEAD_FWD[1] * s + AHEAD_RIGHT[1] * lat,
  ];
}

/** 往前的鏡頭（站在今天往西看） */
export function aheadPlaceCam(nowPos) {
  const tDesktop = aheadAt(nowPos, 8, 0);
  const tMobile = aheadAt(nowPos, 8, 0);
  return {
    name: '往前',
    sub: '',
    cam: { yaw: AHEAD_YAW, pitch: 20, dist: 56, target: [tDesktop[0], 1.2, tDesktop[1]] },
    tall: { yaw: AHEAD_YAW, pitch: 27, dist: 60, target: [tMobile[0], 1.2, tMobile[1]] },
  };
}

/** 逾期壓縮在 9 單位內（最多 14 天）；未來每天 2.6 單位（最多顯示約 5.5 週） */
export function deltaToS(delta) {
  if (delta < 0) return -(clamp(-delta, 0.5, 14) / 14) * 9.0;
  return Math.min(delta, 40) * DAY_STEP;
}

/** 算副標一句話：「16 件排著，3 件晚了，7 天內到期 4 件・還有 3 件沒排日期」 */
export function aheadSummary(plan, nowStr) {
  if (!plan || !Array.isArray(plan.tasks)) return ''
  if (plan.loadError) return plan.loadError
  const nowD = dnum(nowStr)
  let scheduled = 0, overdue = 0, next7 = 0, undated = 0
  for (const t of plan.tasks) {
    if (!t.due && !t.start) { undated++; continue }
    scheduled++
    const deadline = t.due || t.start
    if (deadline) {
      const dd = dnum(deadline) - nowD
      if (Number.isFinite(dd)) {
        if (dd < 0) overdue++
        else if (dd <= 7) next7++
      }
    }
  }
  if (typeof plan.unscheduled === 'number') undated = plan.unscheduled
  const parts = []
  if (scheduled === 0) {
    parts.push('目前沒有排定日期的任務')
  } else {
    parts.push(`${scheduled} 件排著`)
    if (overdue > 0) parts.push(`${overdue} 件晚了`)
    if (next7 > 0) parts.push(`7 天內到期 ${next7} 件`)
  }
  const extra = []
  if (undated > 0) extra.push(`還有 ${undated} 件沒排日期`)
  if (typeof plan.truncated === 'number' && plan.truncated > 0) extra.push(`另有 ${plan.truncated} 件超出上限未顯示`)
  if (plan.calendarNote) extra.push(plan.calendarNote)
  let out = parts.join('，')
  if (extra.length) out += `・${extra.join('・')}`
  return out
}

/** 建立往前的航道 THINGS 與幾何資料（給 AheadRenderer 畫線與浮標光柱） */
export function buildAheadThings(life, nowPos, riverAt, tall = false) {
  const plan = life.plan;
  if (!plan) return { things: [], meta: null };
  const nowStr = life.now;
  const nowD = dnum(nowStr);
  const T = [];
  const ribbons = []; // { idIdx, x0, z0, x1, z1, col, width }
  const buoys = [];   // { idIdx, x, z, col, h, kind }
  const weekLines = []; // { s, x0, z0, x1, z1, isToday }

  const scheduled = (plan.tasks || []).filter((t) => t.due || t.start);
  // 依專案分組，保持出現順序
  const projOrder = [];
  const byProj = new Map();
  for (const t of scheduled) {
    const p = t.project || '其他';
    if (!byProj.has(p)) { byProj.set(p, []); projOrder.push(p); }
    byProj.get(p).push(t);
  }
  // 專案內依到期日排序
  for (const list of byProj.values()) {
    list.sort((a, b) => (a.due || a.start || '').localeCompare(b.due || b.start || ''));
  }

  // 計算每個任務的橫向位置（同專案相鄰，專案間留空隙；上百任務時收緊間距避免超出可視範圍）
  const denseScale = scheduled.length > 40 ? clamp(40 / scheduled.length, 0.38, 1) : 1;
  const LANE_GAP = 2.6 * denseScale;
  const PROJ_GAP = 5.2 * denseScale;
  const projSpans = [];
  let cursor = 0;
  const taskLats = new Map();
  projOrder.forEach((p, pi) => {
    if (pi > 0) cursor += PROJ_GAP;
    const list = byProj.get(p);
    const startLat = cursor;
    list.forEach((t, ti) => {
      if (ti > 0) cursor += LANE_GAP;
      taskLats.set(t.id, cursor);
    });
    projSpans.push({ name: p, minLat: startLat, maxLat: cursor, midLat: (startLat + cursor) * 0.5 });
  });
  const halfSpan = scheduled.length ? cursor * 0.5 : 12;
  for (const [id, lat] of taskLats) taskLats.set(id, lat - halfSpan);
  for (const sp of projSpans) { sp.minLat -= halfSpan; sp.maxLat -= halfSpan; sp.midLat -= halfSpan; }
  const minLat = -halfSpan - 3.6;
  const maxLat = halfSpan + 3.6;

  // 專案名立在近處水面
  projSpans.forEach((sp, pi) => {
    const [x, z] = aheadAt(nowPos, -10.2, sp.midLat);
    T.push({
      place: 'ahead', id: 'proj-' + pi, sign: true, aheadSign: true,
      text: sp.name, full: sp.name, x, z, y: 0.12, h: 1.25,
      col: [0.76, 0.88, 0.98], lamp: 0, raw: { id: 'proj-' + pi },
    });
  });

  // 每週波紋線：今天線 + 未來 5 個週一
  const addWeekLine = (s, label, isToday, keyId) => {
    const [x0, z0] = aheadAt(nowPos, s, minLat);
    const [x1, z1] = aheadAt(nowPos, s, maxLat);
    weekLines.push({ s, x0, z0, x1, z1, isToday });
    const [lx, lz] = aheadAt(nowPos, s, minLat - 2.2);
    T.push({
      place: 'ahead', id: keyId, sign: true, aheadSign: true,
      text: label, full: label, x: lx, z: lz, y: 0.1, h: isToday ? 1.7 : 0.95, lift: isToday ? (tall ? 2.7 : 1.5) : 0,
      isToday, edge: { a: aheadAt(nowPos, s, minLat - 2.2), b: aheadAt(nowPos, s, maxLat) }, // 日期貼著畫面左緣走，不會被推到畫面外
      col: isToday ? [1.0, 0.88, 0.58] : [0.68, 0.80, 0.92], lamp: 0, raw: { id: keyId },
    });
  };
  addWeekLine(0, `今天　${+nowStr.slice(5, 7)}/${+nowStr.slice(8)}`, true, 'wl-today');

  const nowDate = new Date(nowStr + 'T00:00:00Z');
  const dow = nowDate.getUTCDay(); // 0=Sun..6=Sat
  const daysToMon = dow === 1 ? 7 : ((8 - dow) % 7 || 7);
  for (let w = 0; w < 5; w++) {
    const delta = daysToMon + w * 7;
    if (delta > 37) break;
    const d = new Date((nowD + delta) * DAY);
    const mm = d.getUTCMonth() + 1, dd = d.getUTCDate();
    const label = w === 0 ? `下週一 ${mm}/${dd}` : `${mm}/${dd} 週一`;
    addWeekLine(deltaToS(delta), label, false, `wl-w${w}`);
  }

  // 任務航線與浮標
  let idIdx = 1;
  const sortedForNav = [...scheduled].sort((a, b) => {
    const da = a.due || a.start || '9999-99-99';
    const db = b.due || b.start || '9999-99-99';
    return da.localeCompare(db) || a.id.localeCompare(b.id);
  });
  const navOrderMap = new Map(sortedForNav.map((t, i) => [t.id, i]));

  for (const t of scheduled) {
    const lat = taskLats.get(t.id) ?? 0;
    let tStart = t.start || null;
    let tDue = t.due || null;
    if (tStart && tDue && tStart > tDue) [tStart, tDue] = [tDue, tStart];
    const hasStart = !!tStart;
    const hasDue = !!tDue;
    const refDate = tDue || tStart;
    const dueDelta = dnum(refDate) - nowD;
    if (!Number.isFinite(dueDelta)) continue;
    const isOverdue = hasDue && dueDelta < 0;
    const isSoon = hasDue && dueDelta >= 0 && dueDelta <= 7;
    const sDue = deltaToS(dueDelta);

    const col = isOverdue ? [1.0, 0.44, 0.28] : isSoon ? [1.0, 0.86, 0.46] : [0.78, 0.90, 1.0];
    const [bx, bz] = aheadAt(nowPos, sDue, lat);
    const myIdx = idIdx++;

    // 有起訖兩日且 start < due → 畫發光航線
    if (hasStart && hasDue && tStart < tDue) {
      const startDelta = dnum(tStart) - nowD;
      let sStart = deltaToS(startDelta);
      if (isOverdue) sStart = Math.min(sStart, sDue - 2.2);
      const [sx, sz] = aheadAt(nowPos, sStart, lat);
      ribbons.push({ idIdx: myIdx, x0: sx, z0: sz, x1: bx, z1: bz, col, width: isOverdue ? 0.52 : 0.42 });
    }
    buoys.push({ idIdx: myIdx, x: bx, z: bz, col, h: isOverdue ? 2.6 : isSoon ? 2.3 : 1.9, kind: 'task' });

    const lateTxt = isOverdue ? ` 晚了 ${Math.abs(Math.round(dueDelta))} 天` : '';
    const shortTitle = cut(t.title, isOverdue ? 12 : 14) + lateTxt;
    T.push({
      place: 'ahead', id: t.id, aheadKind: 'task', aheadIdx: myIdx,
      navOrder: navOrderMap.get(t.id) ?? 0,
      text: shortTitle, full: t.title, x: bx, z: bz, y: 0.25, h: isOverdue ? 1.05 : 0.95,
      col, lamp: isOverdue ? 0.95 : isSoon ? 0.85 : 0.65,
      d: refDate, dueDelta: Math.round(dueDelta), isOverdue, isSoon,
      raw: t,
    });
  }

  // 當天行程（calendar-today）：今天那條線上最亮的幾盞
  const events = plan.todayEvents || [];
  events.forEach((ev, i) => {
    const frac = events.length === 1 ? 0 : (i / (events.length - 1) - 0.5) * 2;
    const lat = frac * (tall ? 6.4 : Math.min(halfSpan * 0.72, 16)); // 手機窄，三件排得進畫面、只寫時間，點了看全文
    const [ex, ez] = aheadAt(nowPos, 0.2, lat);
    const myIdx = idIdx++;
    const col = [1.0, 0.96, 0.78];
    buoys.push({ idIdx: myIdx, x: ex, z: ez, col, h: 3.1, kind: 'event' });
    T.push({
      place: 'ahead', id: 'ev-' + ev.id, aheadKind: 'event', aheadIdx: myIdx,
      navOrder: -100 + i,
      text: tall ? ev.time : `${ev.time} ${cut(ev.title, 10)}`, full: `${ev.time} ${ev.title}`,
      x: ex, z: ez, y: 0.35, h: 1.05, col, lamp: 1.15, d: nowStr, raw: ev,
    });
  });

  // 今天做完的事：從航道漂到腳邊、停在光河起點的幾盞燈（在 today / ahead / days 交會處）
  const doneList = plan.doneToday || [];
  doneList.forEach((dn, i) => {
    const [rx, rz] = riverAt(i * 2.2 - 3.5);
    const ox = rx - 2.2 + (i % 2 ? 3.8 : -2.6);
    const oz = rz;
    const myIdx = idIdx++;
    const col = [0.68, 0.96, 0.84];
    buoys.push({ idIdx: myIdx, x: ox, z: oz, col, h: 1.8, kind: 'done' });
    T.push({
      place: 'ahead', id: 'done-' + dn.id, aheadKind: 'done', aheadIdx: myIdx,
      navOrder: 1000 + i,
      text: `已完成・${cut(dn.title, 9)}`, full: dn.title,
      x: ox, z: oz, y: 0.16, h: 0.82, col, lamp: 0.85, d: nowStr, raw: dn,
    });
  });

  // 建立統一水流路徑查表：從遠方 (s=95) → 今天線 (s=0) → 腳邊轉彎 → 光河起點 riverAt(0)
  const flowPts = buildUnifiedFlowPath(nowPos, riverAt);

  return {
    things: T,
    meta: { ribbons, buoys, weekLines, flowPts, minLat, maxLat, halfSpan },
  };
}

/** 建立 64 點平滑曲線：從西側航道遠端流向今天線，再在腳邊彎進身後光河起點 */
function buildUnifiedFlowPath(nowPos, riverAt) {
  const pts = [];
  // 段 1：航道遠端 s=94 往 s=-8 漂（40 點）
  for (let i = 0; i <= 40; i++) {
    const s = 94 - (i / 40) * 102;
    const [x, z] = aheadAt(nowPos, s, Math.sin(s * 0.05) * 1.6);
    pts.push([x, z]);
  }
  // 段 2：貝茲曲線從 aheadAt(-8, 0) 經過 NOW 彎到 riverAt(0)（24 點）
  const p0 = aheadAt(nowPos, -8, 0);
  const p1 = [nowPos[0] - 4, nowPos[1] + 2];
  const p2 = [nowPos[0] - 6, nowPos[1] + 8];
  const p3 = riverAt(0);
  for (let i = 1; i <= 24; i++) {
    const u = i / 24, iu = 1 - u;
    const x = iu * iu * iu * p0[0] + 3 * iu * iu * u * p1[0] + 3 * iu * u * u * p2[0] + u * u * u * p3[0];
    const z = iu * iu * iu * p0[1] + 3 * iu * iu * u * p1[1] + 3 * iu * u * u * p2[1] + u * u * u * p3[1];
    pts.push([x, z]);
  }
  return pts;
}

/** 往前的航道 WebGL 渲染器：一次 draw call 畫出全部任務航線、浮標光柱、每週波紋線；每幀零配置 */
export class AheadRenderer {
  constructor(gl, meta) {
    this.gl = gl;
    this.meta = meta;
    this.vertCount = 0;
    if (!meta) return;

    // 預先組好頂點陣列：[x, y, z, u, v, r, g, b, idIdx, kind] (10 floats / vert)
    // kind: 0 = ribbon, 1 = weekLine, 2 = pillar
    const V = [];
    const pushQuad = (a, b, c, d, col, idIdx, kind) => {
      V.push(
        a[0], a[1], a[2], 0, 0, col[0], col[1], col[2], idIdx, kind,
        b[0], b[1], b[2], 1, 0, col[0], col[1], col[2], idIdx, kind,
        c[0], c[1], c[2], 1, 1, col[0], col[1], col[2], idIdx, kind,
        a[0], a[1], a[2], 0, 0, col[0], col[1], col[2], idIdx, kind,
        c[0], c[1], c[2], 1, 1, col[0], col[1], col[2], idIdx, kind,
        d[0], d[1], d[2], 0, 1, col[0], col[1], col[2], idIdx, kind,
      );
    };

    // 1. 任務帶狀航線
    for (const r of meta.ribbons) {
      const dx = r.x1 - r.x0, dz = r.z1 - r.z0;
      const len = Math.hypot(dx, dz) || 1;
      const nx = (-dz / len) * r.width, nz = (dx / len) * r.width;
      const y = 0.07;
      pushQuad(
        [r.x0 - nx, y, r.z0 - nz],
        [r.x0 + nx, y, r.z0 + nz],
        [r.x1 + nx, y, r.z1 + nz],
        [r.x1 - nx, y, r.z1 - nz],
        r.col, r.idIdx, 0,
      );
    }

    // 2. 每週波紋線（含今天線）
    for (const wl of meta.weekLines) {
      const dx = wl.x1 - wl.x0, dz = wl.z1 - wl.z0;
      const len = Math.hypot(dx, dz) || 1;
      const w = wl.isToday ? 0.24 : 0.12;
      const nx = (-dz / len) * w, nz = (dx / len) * w;
      const col = wl.isToday ? [1.0, 0.88, 0.56] : [0.55, 0.72, 0.90];
      const y = 0.055;
      pushQuad(
        [wl.x0 - nx, y, wl.z0 - nz],
        [wl.x0 + nx, y, wl.z0 + nz],
        [wl.x1 + nx, y, wl.z1 + nz],
        [wl.x1 - nx, y, wl.z1 - nz],
        col, wl.isToday ? -2 : -1, 1,
      );
    }

    // 3. 浮標細光柱（十字兩片，任何角度都看得到）
    for (const b of meta.buoys) {
      const w = b.kind === 'event' ? 0.14 : 0.095;
      const y0 = 0.06, y1 = b.h;
      pushQuad(
        [b.x - w, y0, b.z], [b.x + w, y0, b.z], [b.x + w, y1, b.z], [b.x - w, y1, b.z],
        b.col, b.idIdx, 2,
      );
      pushQuad(
        [b.x, y0, b.z - w], [b.x, y0, b.z + w], [b.x, y1, b.z + w], [b.x, y1, b.z - w],
        b.col, b.idIdx, 2,
      );
    }

    this.vertCount = V.length / 10;
    const sh = (k, src) => {
      const o = gl.createShader(k); gl.shaderSource(o, src); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
      return o;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec3 a_pos;
      layout(location=1) in vec2 a_uv;
      layout(location=2) in vec3 a_col;
      layout(location=3) in vec2 a_meta;
      uniform mat4 u_VP;
      out vec2 v_uv; out vec3 v_col; out vec2 v_meta;
      void main() {
        v_uv = a_uv; v_col = a_col; v_meta = a_meta;
        gl_Position = u_VP * vec4(a_pos, 1.0);
      }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      in vec2 v_uv; in vec3 v_col; in vec2 v_meta;
      uniform float u_t, u_hotId, u_dim, u_vis;
      out vec4 o;
      void main() {
        float id = v_meta.x, kind = v_meta.y;
        float core = 1.0 - abs(v_uv.x - 0.5) * 2.0;
        core = clamp(core, 0.0, 1.0);
        float a = 0.0;
        vec3 col = v_col;
        if (kind < 0.5) {
          // 任務航線：中間亮、兩側柔光，沿時間微流動
          float flow = 0.82 + 0.18 * sin(v_uv.y * 18.0 + u_t * 2.2);
          float ends = smoothstep(0.0, 0.05, v_uv.y) * smoothstep(1.0, 0.94, v_uv.y);
          a = pow(core, 1.6) * (0.48 + 0.34 * ends) * flow;
        } else if (kind < 1.5) {
          // 每週波紋線
          float ripple = 0.72 + 0.28 * sin(v_uv.y * 36.0 - u_t * 1.1);
          float base = id < -1.5 ? 0.52 : 0.17;
          a = pow(core, 1.5) * base * ripple;
        } else {
          // 浮標細光柱：底部亮、往上淡出
          a = pow(core, 1.8) * pow(1.0 - v_uv.y, 1.4) * 0.78;
        }
        // 滑過或點選高亮一條、其他變暗
        if (u_dim > 0.5 && id > 0.5) {
          if (abs(id - u_hotId) < 0.5) { a *= 1.65; col *= 1.25; }
          else { a *= 0.22; }
        }
        a = clamp(a * u_vis, 0.0, 1.0);
        if (a < 0.004) discard;
        o = vec4(col * a, a);
      }`));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.p = p;
    this.uVP = gl.getUniformLocation(p, 'u_VP');
    this.uT = gl.getUniformLocation(p, 'u_t');
    this.uHot = gl.getUniformLocation(p, 'u_hotId');
    this.uDim = gl.getUniformLocation(p, 'u_dim');
    this.uVis = gl.getUniformLocation(p, 'u_vis');

    this.vao = gl.createVertexArray();
    this.buf = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW);
    const stride = 40;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 20);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 32);
    gl.bindVertexArray(null);

    // 預先配置 140 顆水流粒子種子（每幀不配置新陣列）
    this.flowSeeds = new Float32Array(140 * 3);
    for (let i = 0; i < 140; i++) {
      this.flowSeeds[i * 3] = i / 140;
      this.flowSeeds[i * 3 + 1] = (hashStr('af' + i) - 0.5) * 3.6;
      this.flowSeeds[i * 3 + 2] = hashStr('as' + i);
    }
  }

  draw(scene, t, place, hotThing, selThing) {
    if (!this.vertCount) return;
    const gl = this.gl;
    const vis = place === 'ahead' ? 1.0 : place === 'today' ? 0.58 : place === 'days' ? 0.35 : 0.2;
    const active = (hotThing?.place === 'ahead' && hotThing.aheadIdx) ? hotThing
      : (selThing?.place === 'ahead' && selThing.aheadIdx) ? selThing : null;
    gl.useProgram(this.p);
    gl.uniformMatrix4fv(this.uVP, false, scene.VP);
    gl.uniform1f(this.uT, scene.reducedMotion ? 0 : t);
    gl.uniform1f(this.uHot, active ? active.aheadIdx : -1);
    gl.uniform1f(this.uDim, active && place === 'ahead' ? 1 : 0);
    gl.uniform1f(this.uVis, vis);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.vertCount);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  dispose() {
    const gl = this.gl;
    if (!gl) return;
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.buf) gl.deleteBuffer(this.buf);
    if (this.p) gl.deleteProgram(this.p);
    this.vao = this.buf = this.p = null;
    this.vertCount = 0;
  }

  /** 水流細光點：從航道遠處持續往你漂、在腳邊轉彎接進光河，零配置 */
  lights(pts, t, scene, place) {
    if (!this.meta?.flowPts?.length) return;
    const fp = this.meta.flowPts, maxIdx = fp.length - 1;
    const e = scene.eye, still = scene.reducedMotion;
    const vis = place === 'ahead' || place === 'today' || place === 'days' ? 1.0 : 0.45;
    const seeds = this.flowSeeds;
    for (let i = 0; i < 140; i++) {
      const base = seeds[i * 3], latOff = seeds[i * 3 + 1], r = seeds[i * 3 + 2];
      const u = still ? base : (base + t * 0.028) % 1.0;
      const f = u * maxIdx, i0 = f | 0, i1 = i0 < maxIdx ? i0 + 1 : maxIdx, fr = f - i0;
      const x = fp[i0][0] + (fp[i1][0] - fp[i0][0]) * fr + AHEAD_RIGHT[0] * latOff;
      const z = fp[i0][1] + (fp[i1][1] - fp[i0][1]) * fr + AHEAD_RIGHT[1] * latOff;
      const dx = x - e[0], dz = z - e[2];
      if (dx * dx + dz * dz > 220 * 220) continue;
      const pulse = still ? 0.65 : 0.4 + 0.6 * Math.sin(t * 1.4 + u * 16 + r * 6.28) * 0.5 + 0.3;
      // 遠處偏冷青金，靠近今天轉暖金，接進身後光河
      const warm = smoothstep(0.45, 0.92, u);
      pts.push(x, 0.055, z, 11 + r * 12, 0.72 + warm * 0.28, 0.86 - warm * 0.06, 0.96 - warm * 0.46, pulse * 0.52 * vis);
    }
  }
}

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
