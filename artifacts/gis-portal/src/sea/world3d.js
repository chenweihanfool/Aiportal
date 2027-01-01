// 海上世界：站在海面上的字、照片、水燈與光河。每一樣都對應一筆真實紀錄；畫在 Scene3D 同一片海裡。
import { hashStr } from './chart.js';
import { Ridges, placeRidges, DIMS_C } from './ridge.js';
import { SkyLife, EYE, STAR_YAW, STAR_EL, dirOf, lookCam } from './sky.js';
import { GLSL_COMMON } from './scene3d.js';
import { AheadRenderer, aheadAt, aheadPlaceCam, buildAheadThings } from './ahead.js';
import { TimeRiverController, buildTimeRiverThings, makeStopThings, refreshPeriodThing } from './dayWaves.js';
import { TaiwanSeaRenderer, TAIWAN_PLACE_CAM, buildTaiwanThings, isTaiwanTerrainBlocked } from './taiwanSea.js';
import { CoralRenderer, buildCoralThings, coralCenterOf, coralPlaceCam } from './coral.js';
import { ReservoirRenderer, buildReservoirThings, reservoirCenterOf, reservoirPlaceCam } from './reservoir.js';
import { Threads, buildHeartThings, buildIdeaExtras, heartPlaceCam, mindShows } from './mind.js';
import { Flow } from './flow.js';
import { Cargo, SPEND_PLACE, buildCargoThings, cargoShows } from './cargo.js';
import { Tower, buildTowerThings, tabOf, towerCamera, towerShows } from './tower.js';
import { starAt } from './ways.js';
import { boardLights, boardMode, boardShows, buildBoard } from './ideaBoard.js';
import { WAKE_PLACES, Wake, buildWakeThings, wakeShows } from './wake.js';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ATLAS = 4096, ROW = 64, FONT = 42, PAD = 14;
const SANS = '"Noto Sans TC","Noto Sans CJK TC","PingFang TC","Microsoft JhengHei",sans-serif';
const DAY = 86400000, dnum = (d) => Date.parse(d + 'T00:00:00Z') / DAY;
// 太長就斷在標點，不斷在字中間
const cut = (s, n) => {
  if (s.length <= n) return s;
  const head = s.slice(0, n), k = Math.max(...['，', '、', '：', '；'].map((c) => head.lastIndexOf(c)));
  return (k >= 7 ? head.slice(0, k) : head.slice(0, n - 1)) + '…';
};
const BAY = [104, 176], BAY_YAW = 32;

/** 站在「今天」的位置；日子從這裡往身後排，日蝕在正前方 */
export const NOW = [-34, 84];
export const riverAt = (s) => { // s＝離今天多遠（世界單位）→ 光河上的點
  const z = NOW[1] + 13 + s * 0.97, x = NOW[0] - 6 + Math.sin(s * 0.021) * 26 * Math.min(1, s / 60);
  return [x, z];
};

export const PLACES = {
  today: { name: '今天', cam: { yaw: -17, pitch: 5.5, dist: 30, target: [-26, 3.4, 56] }, tall: { yaw: -26, pitch: 7, dist: 32, target: [-24, 5.2, 58] } },
  ideas: { name: '想法', sub: '每個念頭站在它出現的那天，亮的做成了，沉的放下了', cam: { yaw: 38, pitch: 17, dist: 78, target: [-181, 0, -8] }, tall: { yaw: 52, pitch: 24, dist: 84, target: [-166, 0, 0] } },
  days: { name: '日子', sub: '越遠越久以前', cam: { yaw: 172, pitch: 10, dist: 30, target: [-41, 1.6, 113] }, tall: { yaw: 174, pitch: 15, dist: 32, target: [-40, 1.6, 116] } },
  heart: { name: '心得', sub: '剛想通的貼著海面，越久升得越高', ...heartPlaceCam() },
  ahead: aheadPlaceCam(NOW),
  trips: { name: '旅途', sub: '走過的地方，照片立在水上', cam: { yaw: 10, pitch: 11, dist: 54, target: [171, 2.4, 6] }, tall: { yaw: 14, pitch: 16, dist: 62, target: [172, 2, 4] } },
  people: { name: '人', sub: '一個人一盞燈，離你越近，越是最近才往來的', cam: { yaw: BAY_YAW, pitch: 15, dist: 44, target: [88, 1.4, 150] }, tall: { yaw: BAY_YAW, pitch: 24, dist: 54, target: [88, 1.4, 150] } },
  dims: { name: '六維', sub: '', cam: { yaw: -31.8, pitch: 4.2, dist: 218, target: [DIMS_C[0], 24, DIMS_C[1]] }, tall: { yaw: -31.8, pitch: 17, dist: 270, target: [DIMS_C[0], 4, DIMS_C[1]] } },
  body: { name: '珊瑚園', sub: '', ...coralPlaceCam(coralCenterOf()) },
  money: { name: '山間水庫', sub: '水位是離目標多近，水流快慢是現在的配速', ...reservoirPlaceCam(reservoirCenterOf()) },
  stars: { name: '做法', sub: '', cam: { yaw: 0, pitch: 47, dist: 60, target: [0, 0, 0] }, tall: { yaw: 0, pitch: 55, dist: 70, target: [0, 0, 0] } },
  reefs: { name: '暗礁', sub: '這群業務踩過的坑，出海前先看一眼', cam: { yaw: 0, pitch: 38, dist: 40, target: [0, 0, 0] }, tall: { yaw: 0, pitch: 38, dist: 40, target: [0, 0, 0] } },
  ...WAKE_PLACES,
  spend: SPEND_PLACE,
  tower: { name: '燈塔', sub: '這片海怎麼運作的，都在這裡', cam: towerCamera('all', true), tall: towerCamera('all', false) },
  find: { name: '找到的', sub: '', cam: { yaw: 40, pitch: 9, dist: 34, target: [-60, 1, 70] }, tall: { yaw: 40, pitch: 12, dist: 38, target: [-60, 1, 70] } },
  sun: { name: '目標', sub: '', cam: lookCam(EYE, -22.6, 7.0, 60), tall: lookCam(EYE, -31.8, 7.4, 60) },
};

/** 明日報告：往前航道上，今天線過去的第一盞燈 */
const isTall = () => typeof innerWidth === 'number' && innerWidth / innerHeight < .75;
const reportThing = (life) => { const [x, z] = aheadAt(NOW, isTall() ? 6.4 : 4.6, 0); return { place: 'ahead', id: 'report', aheadKind: 'report', navOrder: -200, text: life.report.title, full: life.report.title, x, z, y: .5, h: 1.7, col: [1, .84, .52], lamp: 1.3, d: life.report.date, raw: life.report }; };

export function buildThings(life, arch) {
  const T = []; T._now = life.now;
  const add = (o) => { T.push(o); return o; };
  // 想法：橫向＝哪一天冒出來，前後＝從哪裡來；做成了亮、還沒定案青、放下的半沉
  const src = Object.keys(life.src).sort(), order = [...life.ideas].sort((a, b) => a.d.localeCompare(b.d));
  const d0 = order.length ? dnum(order[0].d) : 0, d1 = order.length ? dnum(order[order.length - 1].d) : 0;
  order.forEach((i, n) => {
    const rank = n / Math.max(1, order.length - 1), time = (dnum(i.d) - d0) / Math.max(1, d1 - d0);
    const x = -236 + (rank * 0.72 + time * 0.28) * 116, lane = src.indexOf(i.o);
    add({ place: 'ideas', id: i.id, text: cut(i.t, 22), full: i.t, x, z: -46 + lane * 13 + (hashStr(i.id) - 0.5) * 9.5, y: i.b === 'drop' ? -0.34 : 0.12, h: 1.05,
      col: i.b === 'land' ? [1, 0.88, 0.68] : i.b === 'open' ? [0.62, 0.93, 1] : [0.56, 0.64, 0.72], lamp: i.b === 'land' ? 0.75 : i.b === 'open' ? 0.6 : 0, d: i.d, raw: i });
  });
  if (order.length) src.forEach((k, n) => add({ place: 'ideas', id: 'src-' + k, sign: true, text: life.src[k], x: -242, z: -46 + n * 13, y: 0.1, h: 1.7, col: [0.78, 0.88, 0.96], lamp: 0 }));
  const narrow = typeof innerWidth !== 'undefined' && innerWidth <= 768;
  if (order.length || life.maybes?.length || life.moves?.length) { T._ideaX = buildIdeaExtras(life, T.filter((t) => t.place === 'ideas' && !t.sign), narrow); for (const x of T._ideaX.things) add(x); T._board = buildBoard(life, T.filter((t) => t.place === 'ideas' && !t.sign && !t.maybe && !t.back && !t.how), arch, narrow); for (const x of T._board.things) add(x); for (const L of T._board.open.values()) for (const x of L) add(x); }
  T._heart = buildHeartThings(life, narrow); for (const x of T._heart?.things || []) add(x);
  // 日子：有 periods 時走五層級光河＋支流；否則沿用舊的 days＋months
  if (life.periods) {
    const tr = buildTimeRiverThings(life, riverAt);
    if (tr) { for (const x of tr.things) add(x); T._timeRiver = tr; }
  } else {
    life.days.forEach((d, n) => {
      const s = n * 5.4, [x, z] = riverAt(s), side = n % 2 ? 1 : -1;
      add({ place: 'days', id: d.id, text: `${d.id.slice(5)}　${cut(d.t, 18)}`, full: d.t, x: x + side * 4.2 + (n === 0 ? -5 : 0), z, y: 0.1, h: 0.95, col: n === 0 ? [1, 0.85, 0.62] : [0.97, 0.95, 0.90], lamp: 0.8, d: d.id, raw: d });
    });
    const back = life.days.length * 5.4 + 12;
    life.months.filter((m) => !life.days.length || m.end < life.days[life.days.length - 1].id).forEach((m, n) => {
      const [x, z] = riverAt(back + n * 15);
      add({ place: 'days', id: m.id, text: `${m.id.replace('-', ' 年 ')} 月　${cut(m.t, 18)}`, full: m.t, x: x + (n % 2 ? 5 : -5), z, y: 0.1, h: 1.6, col: [1, 0.85, 0.62], lamp: 0.9, d: m.end, raw: m });
    });
  }
  // 往前的航道（甘特圖）
  if (life.plan) {
    const ah = buildAheadThings(life, NOW, riverAt, isTall());
    if (ah.meta) { for (const x of ah.things) add(x); T._ahead = ah.meta; }
  }
  if (life.report) add(reportThing(life));
  // 今天：最近一天做的事，浮在腳邊的海面
  const now = life.days.find((d) => d.ph.length);
  const spots = [[-34, 66], [-24, 67], [-31.5, 58], [-16, 60], [-23, 53], [-8, 54], [-39, 50]];
  // 直式畫面窄：沿著視線一前一後排，才不會大半落在畫面外
  if (typeof innerWidth !== 'undefined' && innerWidth <= 768) [15, 18, 21.5, 26, 31.5].forEach((r, n) => { const o = r * [-0.13, 0.11, -0.16, 0.04, -0.12][n]; spots[n] = [-38 + 0.438 * r + 0.899 * o, 86.8 - 0.899 * r + 0.438 * o]; });
  now?.ph.slice(0, innerWidth <= 768 ? 5 : 7).forEach((p, n) => {
    const phrase = typeof p === 'string' ? p : (p?.text || '');
    const stopId = (typeof p === 'object' && p ? p.stopId : null) || now.phStopIds?.[n] || null;
    if (!phrase) return;
    add({ place: 'today', id: `${now.id}-${n}`, text: phrase, full: phrase, x: spots[n][0], z: spots[n][1], y: 0.08, h: 0.8, col: [1, 0.93, 0.82], lamp: 0.5, d: now.id, raw: now, day: now.id, phrase, ...(stopId ? { stopId } : {}) });
  });
  // 現在用得上：推播變成腳邊海面多出來的一句
  (life.nudges || []).slice(0, 2).forEach((g, n) => { const [f, r] = narrow ? [[13, .4], [36, 1]][n] : [[17, 5.6], [41, -1]][n]; add({ place: 'today', id: 'now-' + g.id, nudge: true, text: `現在用得上　${cut(g.name, 12)}`, full: g.name, x: -34.8 + .292 * f + .956 * r, z: 84.7 - .956 * f + .292 * r, y: .1, h: .8, col: [.70, .94, 1], lamp: .7, raw: g }); });
  // 旅途／台灣島：有 taiwan 時以台灣島取代舊旅途排法；沒有時完全照舊
  if (life.taiwan) {
    const tw = buildTaiwanThings(life);
    if (tw) { for (const x of tw.things) add(x); T._taiwan = tw; }
  } else {
    life.trips.forEach((t, a) => {
      const cx = 178, cz = a ? -52 : 14, n = t.stops.length;
      add({ place: 'trips', id: 'trip-' + a, sign: true, text: `${t.name}　${t.start.slice(5)}～${t.end.slice(5)}`, x: a ? cx + 6 : cx - 30, z: a ? cz - 14 : cz + 15, y: a ? 8.4 : 0.2, h: 1.9, col: [1, 0.85, 0.62], lamp: 0 });
      t.stops.forEach((s, b) => {
        const u = b / Math.max(1, n - 1), x = cx - 38 + u * 84, z = cz - Math.sin(u * Math.PI * 1.6) * 10;
        add({ place: 'trips', id: `${a}-${b}`, photo: s.img, text: cut(s.q || s.t, 16), full: s.t, x, z, y: 0.15, h: 0.66, ph: 4.6, pw: 3.45, col: [1, 0.95, 0.86], lamp: 0.5, d: s.d, raw: s, trip: t });
      });
    });
  }
  // 人：有 bonds 時依「多久沒聯絡相對於平常間隔」排遠近與明暗；沒有時完全照舊
  const bondMap = Array.isArray(life.bonds) && life.bonds.length ? new Map(life.bonds.map((b) => [b.id, b])) : null;
  const last = Math.max(...life.people.map((p) => dnum(p.last)));
  const bondRatio = (b) => {
    if (!b) return 1;
    const raw = b.usual > 0 ? b.days / b.usual : b.days / 14;
    return b.muted ? Math.min(raw, 0.85) : raw;
  };
  const pplList = bondMap
    ? [...life.people].sort((a, b) => bondRatio(bondMap.get(a.id)) - bondRatio(bondMap.get(b.id)))
    : life.people;
  const pplPos = [];
  const narrowBay = typeof innerWidth !== 'undefined' && innerWidth <= 768;
  pplList.forEach((p, n) => {
    const b = bondMap?.get(p.id) || null;
    let r, lamp, a;
    if (b) {
      const ratio = bondRatio(b);
      r = ratio <= 1 ? (14 + ratio * 12 + (n % 3) * 1.5) : (26 + Math.min(34, (ratio - 1) * 14) + (n % 3) * 1.8);
      lamp = ratio <= 1 ? clamp(1.18 - ratio * 0.20, 0.92, 1.18) : clamp(0.90 - (ratio - 1) * 0.34, 0.24, 0.90);
      // 均勻左右交錯展開，確保桌機 12 盞燈與名字都不擠在一起
      const frac = pplList.length > 1 ? (n / (pplList.length - 1)) : 0.5;
      const laneOrder = [0.50, 0.22, 0.78, 0.36, 0.64, 0.08, 0.92, 0.28, 0.72, 0.14, 0.86, 0.44];
      const u = n < laneOrder.length ? laneOrder[n] : frac;
      a = (u - 0.5) * (narrowBay ? 0.52 : 1.12);
      if (narrowBay) r = r * 0.8 + n * 3.4;
    } else {
      const age = last - dnum(p.last);
      r = 15 + Math.sqrt(n) * 8.6;
      lamp = clamp(1.15 - age / 45, 0.35, 1.15);
      a = (((n * 0.618034 + 0.42) % 1) - 0.5) * 1.12;
    }
    const yr = BAY_YAW * Math.PI / 180;
    let x = BAY[0] - Math.sin(yr) * (r * Math.cos(a)) + Math.cos(yr) * (r * Math.sin(a) * 1.15);
    let z = BAY[1] - Math.cos(yr) * (r * Math.cos(a)) - Math.sin(yr) * (r * Math.sin(a) * 1.15);
    // 若與已放的人距離太近，沿切線稍微推開，保留遠近層次且不壓字
    if (b) {
      for (let tries = 0; tries < 8; tries++) {
        const near = pplPos.find((o) => Math.hypot(o[0] - x, o[1] - z) < 7.4);
        if (!near) break;
        const sign = (n % 2 === 0 ? 1 : -1) * (1 + tries * 0.35);
        a = clamp(a + sign * 0.11, -0.78, 0.78);
        x = BAY[0] - Math.sin(yr) * (r * Math.cos(a)) + Math.cos(yr) * (r * Math.sin(a) * 1.18);
        z = BAY[1] - Math.cos(yr) * (r * Math.cos(a)) - Math.sin(yr) * (r * Math.sin(a) * 1.18);
      }
      pplPos.push([x, z]);
    }
    add({ place: 'people', id: p.id, text: p.t, full: p.t, x, z, y: 1.2, h: 0.85 + Math.min(0.5, p.n / 120), col: [1, 0.9, 0.74], lamp, d: b?.lastDate || p.last, bond: b, raw: p });
  });
  const tall = typeof innerWidth !== 'undefined' && innerWidth <= 768;
  // 做法住在它那群業務的主島上（以前是天上的星）；點開才在群島上亮起一條路
  for (const st of life.stars || []) add({ place: 'stars', id: st.id, star: true, text: cut(st.t, 14), full: st.t, ...starAt(arch, st.h), h: 1.8, col: [.98, .95, .88], lamp: 0, d: st.u, raw: { ...st, h: st.h || 'none' }, mag: .5 });
  // 暗礁＝踩過的坑：長在會撞到它的那群業務外圍，避開島與水道
  if (life.reefs && arch) {
    const done = [];
    for (const r of life.reefs) {
      const m = arch.islandByKey.get(r.h); if (!m) continue;
      const rad = 1.0 + Math.min(1.1, Math.sqrt(r.pits.length) * .32), sd = hashStr(r.id); let at = null;
      for (let i = 0; i < 260 && !at; i++) {
        const q = (sd + i * .618034) * 6.2832, R = 5.5 + i * .055, x = m.wx + Math.cos(q) * R, z = m.wz + Math.sin(q) * R * .8;
        if (arch.islands.some((o) => Math.hypot(o.wx - x, o.wz - z) < o.coastR + rad + .7) || done.some((o) => Math.hypot(o[0] - x, o[1] - z) < 4.6)) continue;
        if ((arch.channels || []).some((c) => { const a = arch.islandByKey.get(c.fromKey), b = arch.islandByKey.get(c.toKey), dx = b.wx - a.wx, dz = b.wz - a.wz, u = clamp(((x - a.wx) * dx + (z - a.wz) * dz) / (dx * dx + dz * dz || 1), 0, 1); return Math.hypot(a.wx + dx * u - x, a.wz + dz * u - z) < rad + .5; })) continue;
        at = [x, z];
      }
      if (!at) continue; done.push(at);
      add({ place: 'reefs', id: r.id, reef: true, text: cut(r.pits[0].split(/[：:]/)[0], 14).replace(/[「『][^」』]*$/, (m) => m.length > 5 ? m + (m[0] === '「' ? '」' : '』') : '…'), full: r.t, x: at[0], z: at[1], y: .25, h: .34, rad, seed: sd, col: [1, .74, .60], lamp: 0, raw: r });
    }
  }
  // 候鳥＝登記好、會準時到的日子：越快到飛得越近
  (life.birds || []).forEach((b, k) => {
    const left = Math.max(0, dnum(b.id) - dnum(life.now)), D = 24 + Math.min(110, left * 1.05), base = tall ? -26 : -17, az = base + [13, 3, 8, 15, -2, 11][k % 6] * (tall ? .62 : 1) + (tall ? 5 : 0), el = [8.6, 10.6, 6.2, 4.4, 8.2, 11.4][k % 6] * (tall ? .74 : 1), d = dirOf(az, el), e = tall ? [-38, 9, 86.8] : [-35, 6.3, 84.6];
    const x = e[0] + d[0] * D, y = e[1] + d[1] * D, z = e[2] + d[2] * D;
    add({ place: 'today', id: 'bird-' + b.id, bird: true, text: `${+b.id.slice(5, 7)}/${+b.id.slice(8)}　${b.t}`, full: b.t, x, y, z, bx: x, by: y, seed: hashStr(b.id), sway: D * .02, size: .42 * Math.pow(D / 24, .72), h: .62, col: [1, .95, .86], lamp: 0, d: b.src, raw: { ...b, left } });
  });
  // 六維：山稜上方的名字與現在的分數
  const placedRidges = life.dims ? placeRidges(life.dims.list, typeof innerWidth !== 'undefined' && innerWidth <= 768) : [];
  placedRidges.forEach((r) => {
    const rgb = [1, 3, 5].map((i) => parseInt(r.d.color.slice(i, i + 2), 16) / 255 * .72 + .28);
    add({ place: 'dims', id: r.d.id, text: `${r.d.t}　${Math.round(r.d.score)}`, full: r.d.t, ridge: r, x: r.c[0], z: r.c[1], y: 1.5 + Math.max(...Array.from({ length: 41 }, (_, i) => r.height(i / 40))), h: 5.2, col: rgb, lamp: 0, raw: r.d });
  });
  // 身體珊瑚園（位於身體山腳下淺水）
  if (life.body) {
    const cr = buildCoralThings(life, placedRidges, tall);
    if (cr) {
      for (const x of cr.things) add(x);
      T._coral = cr;
      Object.assign(PLACES.body, coralPlaceCam(cr.center));
    }
  }
  // 財務自由山間水庫（位於財務自由山坳）
  if (life.money) {
    const rs = buildReservoirThings(life, placedRidges);
    if (rs) {
      for (const x of rs.things) add(x);
      T._reservoir = rs;
      Object.assign(PLACES.money, reservoirPlaceCam(rs.center));
    }
  }
  T._wake = buildWakeThings(life, T.filter((t) => t.star), T.filter((t) => t.place === 'people'), tall, arch); for (const x of T._wake?.things || []) add(x);
  T._cargo = buildCargoThings(life, tall); for (const x of T._cargo?.things || []) add(x);
  T._tower = buildTowerThings(life.tower, tall); for (const x of T._tower?.things || []) add(x);
  for (const t of T) { t.key = `${t.place}/${t.id}`; t.a = 0; t.hw = 0; t.lit = 1; }
  return T;
}

export class World3D {
  constructor(scene, things, loadPhoto) {
    this.loadPhoto = loadPhoto;
    this.s = scene; this.gl = scene.gl; this.things = things; this.byKey = new Map(things.map((t) => [t.key, t]));
    this.shown = []; this.sel = null; this.match = null; this.place = null; this.order = [];
    this.obstacles = () => [];
    this._build(); this._atlas(); this.sky = new SkyLife(this.gl, GLSL_COMMON, things); this.rt = things.filter((t) => t.ridge); if (this.rt.length) this.ridges = new Ridges(this.gl, GLSL_COMMON, this.rt.map((t) => t.ridge));
    this.board = things._board || null; this.heart = things._heart; if (this.heart || things._ideaX) this.threads = new Threads(this.gl, this.heart, things._ideaX, (d) => { const p = this.timeRiver?.meta.periodMap?.get(`day/${d}`); return p ? [p.x, p.z] : riverAt(clamp((dnum(things._now) - dnum(d)) * 5.4, 0, 340)); });
    if (this.heart) this.heart.near = (t) => this.threads.near(t);
    if (things._wake) this.wake = new Wake(this.gl, things._wake, GLSL_COMMON);
    if (things._tower) this.tower = new Tower(this.gl, things._tower, GLSL_COMMON);
    if (things._ahead) this.ahead = new AheadRenderer(this.gl, things._ahead);
    if (things._timeRiver) this.timeRiver = new TimeRiverController(this.gl, things._timeRiver, riverAt(0));
    if (things._taiwan) this.taiwan = new TaiwanSeaRenderer(this.gl, things._taiwan);
    if (things._coral) this.coral = new CoralRenderer(this.gl, things._coral);
    this.flow = new Flow(this.gl, this);
    if (things._cargo) this.cargo = new Cargo(this.gl, things._cargo);
    if (things._reservoir) this.reservoir = new ReservoirRenderer(this.gl, things._reservoir);
  }
  _build() {
    const gl = this.gl;
    const sh = (k, src) => { const o = gl.createShader(k); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec4 a_at;   // 底邊中點 xyz、寬
      layout(location=1) in vec4 a_uv;   // 圖集位置
      layout(location=2) in vec4 a_col;
      layout(location=3) in vec2 a_k;    // 高、是不是照片
      uniform mat4 u_VP; uniform vec3 u_right, u_up, u_eye; uniform float u_mir;
      out vec2 v_uv, v_q; out vec4 v_col; out float v_photo, v_h;
      void main(){
        vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
        vec3 w = a_at.xyz + u_right * (q.x - .5) * a_at.w + u_up * (q.y * a_k.x);
        v_uv = vec2(a_uv.x + q.x * a_uv.z, a_uv.y + (1. - q.y) * a_uv.w); v_q = q; v_col = a_col; v_photo = a_k.y; v_h = max(w.y, 0.);
        if (u_mir > .5) {
          // 倒影：畫在鏡像位置，深度取視線碰到水面的那一點，島才擋得住它
          vec3 m = vec3(w.x, -max(w.y, .001), w.z); vec4 c = u_VP * vec4(m, 1.);
          vec3 s = mix(u_eye, m, u_eye.y / max(u_eye.y - m.y, .001)); vec4 d = u_VP * vec4(s, 1.);
          c.z = (d.z / d.w - .00004) * c.w; gl_Position = c;
        } else gl_Position = u_VP * vec4(w, 1.);
        v_uv.y = clamp(v_uv.y, a_uv.y, a_uv.y + a_uv.w);
      }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      in vec2 v_uv, v_q; in vec4 v_col; in float v_photo, v_h;
      uniform sampler2D u_txt, u_pic; uniform float u_mir, u_t; out vec4 o;
      void main(){
        vec2 uv = v_uv; float fade = 1.;
        if (u_mir > .5) { float k = v_photo > .5 ? .010 : .0011; uv.x += sin(v_h * 9. + u_t * 1.7) * k * (.3 + v_h * .5) + sin(v_h * 23. - u_t * 2.3) * k * .4; fade = (v_photo > .5 ? .34 : .26) * exp(-v_h * (v_photo > .5 ? .34 : .75)); }
        if (v_photo > .5) {
          vec2 e = min(v_q, 1. - v_q); float a = smoothstep(0., .03, e.x) * smoothstep(0., .024, e.y) * v_col.a * fade;
          vec3 c = texture(u_pic, uv).rgb * v_col.rgb; o = vec4(c * a, a); return;
        }
        float m = texture(u_txt, uv).r, halo = u_mir > .5 ? 0. : textureLod(u_txt, uv, 2.6).r;
        float a = m * v_col.a * fade; o = vec4(v_col.rgb * a, max(a, clamp(halo * 2.1, 0., .80) * v_col.a));
        if (o.a < .004) discard;
      }`));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.p = p; const L = {}; this.u = (n) => (L[n] ??= gl.getUniformLocation(p, n));
    this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); this.data = new Float32Array(this.things.length * 2 * 14);
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    [[4, 0], [4, 16], [4, 32], [2, 48]].forEach(([n, off], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 56, off); gl.vertexAttribDivisor(i, 1); });
    gl.bindVertexArray(null);
  }
  _atlas() {
    const gl = this.gl, cv = document.createElement('canvas'); cv.width = cv.height = ATLAS;
    const compact = true;
    const row = compact ? 52 : ROW, font = compact ? 34 : FONT, pad = compact ? 10 : PAD;
    this._padRatio = pad / row;
    this._atlasCv = cv;
    this._atlasRow = row;
    this._atlasFont = font;
    this._atlasPad = pad;
    this._atlasSeen = new Map();
    this._atlasX = 0;
    this._atlasY = 0;
    const c = cv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, ATLAS, ATLAS); c.fillStyle = '#fff'; c.font = `500 ${font}px ${SANS}`; c.textBaseline = 'middle';
    this._atlasCtx = c;
    this.txt = gl.createTexture();
    this._drawAtlasItems(this.things);
    this._uploadAtlas();
    // 照片：一張一格，載好一張補一張
    const ph = this.things.filter((t) => t.photo), CW = 480, CH = 640, cols = 6, rows = Math.max(1, Math.ceil(ph.length / cols));
    this.pic = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.pic); gl.texStorage2D(gl.TEXTURE_2D, 6, gl.RGBA8, CW * cols, CH * rows);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    ph.forEach((t, n) => { t.cx = n % cols; t.cy = Math.floor(n / cols); t.puv = [t.cx / cols + .001, t.cy / rows + .001, 1 / cols - .002, 1 / rows - .002]; t.ready = 0; });
    let next = 0, done = 0;
    const one = async () => {
      while (next < ph.length && !this.gone) {
        const t = ph[next++];
        try {
          const im = await this.loadPhoto(t.photo); if (this.gone) return;
          const k = document.createElement('canvas'); k.width = CW; k.height = CH; const s = Math.max(CW / im.width, CH / im.height);
          k.getContext('2d').drawImage(im, (CW - im.width * s) / 2, (CH - im.height * s) / 2, im.width * s, im.height * s); im.close?.();
          gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.pic); gl.texSubImage2D(gl.TEXTURE_2D, 0, t.cx * CW, t.cy * CH, gl.RGBA, gl.UNSIGNED_BYTE, k);
          t.ready = 1; this.s.lastInputTime = performance.now();
        } catch (_) { /* 這張拿不到就不立，其他照常 */ }
        if (++done % 4 === 0 || done === ph.length) { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.pic); gl.generateMipmap(gl.TEXTURE_2D); }
        gl.activeTexture(gl.TEXTURE0);
      }
    };
    // 先讓海面跑順再抓照片，一次最多三張
    setTimeout(() => { for (let k = 0; k < 3; k++) void one(); }, 1200);
  }
  _drawAtlasItems(items) {
    const c = this._atlasCtx, seen = this._atlasSeen, row = this._atlasRow, pad = this._atlasPad;
    let dirty = false;
    for (const t of items) {
      if (!t.text) { t.uv = null; continue; }
      const hit = seen.get(t.text);
      if (hit) { t.uv = hit.uv; t.asp = hit.asp; continue; }
      const w = Math.ceil(c.measureText(t.text).width) + pad * 2;
      if (this._atlasX + w > ATLAS) { this._atlasX = 0; this._atlasY += row; }
      if (this._atlasY + row > ATLAS) { t.uv = null; this._atlasFull = true; continue; }
      c.fillText(t.text, this._atlasX + pad, this._atlasY + row / 2 + 2);
      const uv = [this._atlasX / ATLAS, this._atlasY / ATLAS, w / ATLAS, row / ATLAS], asp = w / row;
      t.uv = uv; t.asp = asp; seen.set(t.text, { uv, asp }); this._atlasX += w;
      dirty = true;
    }
    return dirty;
  }
  /** y0 有給＝只換這一列以下新寫的，不必整張重傳 */
  _uploadAtlas(y0 = -1) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.txt);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const h = Math.min(ATLAS, this._atlasY + this._atlasRow) - y0;
    if (y0 >= 0 && h > 0 && h < ATLAS / 2) {
      const cv = document.createElement('canvas'); cv.width = ATLAS; cv.height = h; cv.getContext('2d').drawImage(this._atlasCv, 0, y0, ATLAS, h, 0, 0, ATLAS, h);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y0, gl.RED, gl.UNSIGNED_BYTE, cv);
    } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, this._atlasCv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.activeTexture(gl.TEXTURE0);
  }
  _ensureBufferCapacity() {
    const need = Math.max(64, this.things.length * 2 * 14);
    if (need <= this.data.length) return;
    const gl = this.gl;
    this.data = new Float32Array(Math.ceil(need * 1.5));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
  }
  /** 圖集滿了：把打開過又離開的那些讓出來，從頭排一次。後面再滿才會再排 */
  _repackAtlas(items) {
    const cur = this.sel?.owner || this.sel, keep = new Set(items);
    if (this.wake) for (const o of [...(this._opened || [])]) if (o !== cur && !this.wake.meta.subs.get(o).some((t) => keep.has(t))) { const gone = new Set(this.wake.meta.subs.get(o)); this.things = this.things.filter((t) => !gone.has(t)); for (const t of gone) this.byKey.delete(t.key); this._opened.delete(o); }
    this._packText(items);
  }
  /** 從頭排一次：first 先排，再來是眼前這一處的，其餘放得下才放 */
  _packText(first) {
    const c = this._atlasCtx; c.fillStyle = '#000'; c.fillRect(0, 0, ATLAS, ATLAS); c.fillStyle = '#fff'; // 底要塗黑不能清成透明：透明底上的字邊緣會變粗
    this._atlasSeen = new Map(); this._atlasX = this._atlasY = 0; this._atlasFull = false;
    this._drawAtlasItems([...new Set([...first, ...this.things.filter((t) => t.place === this.place), ...this.things])]); this._atlasFull = false;
  }
  /** 字多寬：貼圖裡還沒有它也要能排位置 */
  _aspOf(t) {
    if (t._aspText !== t.text) { t._aspText = t.text; t._asp = (Math.ceil(this._atlasCtx.measureText(t.text).width) + this._atlasPad * 2) / this._atlasRow; }
    return t._asp;
  }
  /** 排完位置，真的要站在畫面上卻不在貼圖裡的（被別批擠掉了）：連同眼前這些先排，擠掉用不到的。一個畫面最多幾十個字，一定放得下 */
  _refillText() {
    const now = performance.now(), miss = this.list.some((t) => t.want > .02 && t.text && !t.uv);
    if (!miss || now < (this._refillNext || 0)) return miss;
    this._packText(this.list.filter((t) => t.want > .02 || (t.a > .02 && t.uv))); this._uploadAtlas(); this._refillNext = now + 300;
    return true;
  }
  /** 增補新文字進現有圖集，不重建整個場景、不閃 */
  appendAtlas(items) {
    const y0 = this._atlasY, full = this._atlasFull; let dirty = this._drawAtlasItems(items), from = y0;
    if (this._atlasFull && !full) { this._repackAtlas(items); dirty = true; from = -1; }
    this._ensureBufferCapacity();
    if (dirty) this._uploadAtlas(from);
    this.s.lastInputTime = performance.now();
  }
  /** 後補光河五層資料（不重建 WebGL 場景、不彈鏡頭） */
  updateTimeRiver(life) {
    const tr = buildTimeRiverThings(life, riverAt);
    if (!tr) return this.things;
    for (const t of tr.things) { t.key = `${t.place}/${t.id}`; t.a = 0; t.hw = 0; t.lit = 1; }
    // 保留非 days 物件，替換 days 物件
    const kept = this.things.filter((t) => t.place !== 'days');
    for (const old of this.things) { if (old.place === 'days') this.byKey.delete(old.key); }
    for (const t of tr.things) { kept.push(t); this.byKey.set(t.key, t); }
    this.things = kept;
    this.appendAtlas(tr.things);
    if (this.timeRiver) this.timeRiver.updateMeta(tr);
    else this.timeRiver = new TimeRiverController(this.gl, tr, riverAt(0));
    return this.things;
  }
  /** 點進單期抓到詳情後，增補該期支流各站到現有圖集與場景，並更新該期清理後的標題 */
  updatePeriodStops(level, periodId, updatedRaw) {
    const pThing = this.timeRiver?.meta.periodMap.get(`${level}/${periodId}`);
    if (!pThing) return null;
    refreshPeriodThing(pThing, updatedRaw);
    if (pThing.stops?.length) {
      const oldSet = new Set(pThing.stops);
      this.things = this.things.filter((t) => !oldSet.has(t));
      for (const s of oldSet) this.byKey.delete(s.key);
      pThing.stops = [];
    }
    const newStops = makeStopThings(pThing, updatedRaw.stops);
    for (const st of newStops) {
      this.things.push(st);
      this.byKey.set(st.key, st);
      pThing.stops.push(st);
    }
    this.appendAtlas([pThing, ...newStops]);
    return pThing;
  }
  /** 後補東西與地方（案件、做法的內容、往來、報告、年輪、目標） */
  updateWake(life) {
    const drop = new Set(this.wake ? [...this.wake.meta.things, ...[...this.wake.meta.subs.values()].flat()] : []);
    this.things = this.things.filter((t) => !drop.has(t)); for (const t of drop) if (this.byKey.get(t.key) === t) this.byKey.delete(t.key);
    this.wake?.dispose(); this.wake = null; this._opened = new Set();
    const sOf = new Map((life.stars || []).map((s) => [s.id, s])), pOf = new Map((life.people || []).map((p) => [p.id, p]));
    for (const t of this.things) { // 星星手上那份是複本，後到的內容要補上去
      if (t.star) { const s = sOf.get(t.id); if (s) { t.raw.know = s.know; t.raw.cases = s.cases; } }
      else if (t.place === 'people' && !t.wk) { const p = pOf.get(t.id); if (p) t.raw.meet = p.meet; }
    }
    const w = buildWakeThings(life, this.things.filter((t) => t.star), this.things.filter((t) => t.place === 'people'), isTall(), this.s.arch);
    if (w) { this.wake = new Wake(this.gl, w, GLSL_COMMON); this._join(w.things); }
    return this.things;
  }
  /** 燈塔的資料到了、或有人換了倉庫的分區：只重擺燈塔這一組 */
  updateTower(life) {
    const drop = new Set(this.tower?.M.things || []); this.things = this.things.filter((t) => !drop.has(t)); for (const t of drop) if (this.byKey.get(t.key) === t) this.byKey.delete(t.key);
    this.tower?.dispose(); this.tower = null; const M = buildTowerThings(life.tower, isTall()); if (M) { this.tower = new Tower(this.gl, M, GLSL_COMMON); this._join(M.things); } return this.things;
  }
  _join(L) {
    for (const t of L) { t.key = `${t.place}/${t.id}`; t.a = 0; t.hw = 0; t.lit = 1; this.things.push(t); this.byKey.set(t.key, t); }
    this.appendAtlas(L);
  }
  /** 打開一件：把它裡面的東西放到海上，只做一次 */
  openWake(t) {
    const o = t?.owner || t, L = this.wake?.meta.subs.get(o); if (!L || (this._opened ||= new Set()).has(o)) return;
    this._opened.add(o); this._join(L);
  }
  /** 只看有沒有，不打開 */
  peek(key) { return this.byKey.get(key) || this.wake?.meta.byId.get(key) || null; }
  /** 還沒打開過的也找得到 */
  find(key) {
    const q = this.peek(key); if (q?.owner) this.openWake(q); return q;
  }
  /** 後補往前航道資料（不重建 WebGL 場景、不彈鏡頭） */
  updateAhead(life) {
    const kept = this.things.filter((t) => t.place !== 'ahead');
    for (const old of this.things) { if (old.place === 'ahead') this.byKey.delete(old.key); }
    const ah = life.plan ? buildAheadThings(life, NOW, riverAt, isTall()) : { things: [], meta: null };
    if (life.report) ah.things.push(reportThing(life));
    for (const t of ah.things) { t.key = `${t.place}/${t.id}`; t.a = 0; t.hw = 0; t.lit = 1; kept.push(t); this.byKey.set(t.key, t); }
    this.things = kept;
    this.appendAtlas(ah.things);
    if (this.ahead) { this.ahead.dispose(); this.ahead = null; }
    if (ah.meta) this.ahead = new AheadRenderer(this.gl, ah.meta);
    return this.things;
  }
  drawUnder(t) {
    this.sky.move(this.s.reducedMotion ? 0 : t);
    this.sky.under(this.s, t, this.hot || this.sel);
    this.coral?.drawUnder(this.s, t, this.place);
  }
  drawRidges(t) {
    this.sky.over(this.s, this.s.reducedMotion ? 0 : t, false);
    this.ridges?.draw(this.s, t, new Float32Array(this.rt.map((q) => (this.sel === q ? .8 : 0) + q.hw * .8)));
    this.taiwan?.draw(this.s, t, this.place, this.hot, this.sel);
    this.coral?.draw(this.s, t, this.place, this.hot, this.sel);
    this.reservoir?.draw(this.s, t, this.place);
    if (!this.flow.on && this.place !== 'days') this.ahead?.draw(this.s, t, this.place, this.hot, this.sel);
    this.timeRiver?.draw(this.s, t, this);
    if (!this.flow.on) this.threads?.draw(this.s, t, this);
    this.board?.lamps.draw(this.gl, this.s, t);
    this.wake?.draw(this.s, t, this);
    this.tower?.draw(this.s, t, this);
    this.cargo?.draw(this.s, t, this);
    this.flow.trail(this.s, t);
  }
  dispose() {
    this.gone = true;
    this.taiwan?.dispose();
    this.coral?.dispose();
    this.reservoir?.dispose();
    this.threads?.dispose(); this.timeRiver?.dispose(); this.board?.lamps.dispose();
    this.wake?.dispose(); this.tower?.dispose(); this.cargo?.dispose(); this.flow?.dispose();
  }
  /** 游標所在的那一天：畫面橫向對到稜線上最近的點 */
  dayAt(q, x) {
    let best = null, bd = 1e9; const S = q.raw.series, n = S.length;
    for (let i = 0; i < n; i++) { const p = this.s.project(...q.ridge.at(i / (n - 1))); if (p && Math.abs(p.x - x) < bd) { bd = Math.abs(p.x - x); best = { i, x: p.x, y: p.y, d: S[i][0], v: S[i][1] }; } }
    return bd < 24 ? best : null;
  }
  /** 每幀：算螢幕位置、挑哪些字站得出來（近的先、不互相蓋、不蓋介面） */
  layout(dt) {
    const s = this.s, W = s.width, H = s.height, k0 = (H * 0.5) / Math.tan(s.fov * 0.5), e = s.eye, list = [];
    const riseBusy = this.heart?.rise.tick(s, this); const lampBusy = this.board?.lamps.tick(s, this.place === 'ideas' && !!boardMode(this.ideaFilter) && !this.flow.on, this.sel?.place === 'ideas' && this.board.open.has(this.sel) ? { t: this.sel, at: this.board.selfAt(this.sel) } : null), wkBusy = this.wake?.tick(this, s.reducedMotion) || lampBusy || riseBusy, trBusy = (this.timeRiver ? this.timeRiver.tick(s, this.place, W > 768, !!this.flow.on) : false) || wkBusy || this.flow.tick(s.reducedMotion);
    const mobile = W <= 768, minPx = mobile ? 21 : 23, maxPx = mobile ? 34 : 42;
    const padRatio = this._padRatio ?? (PAD / ROW);
    const tourStop = (this.taiwan && this.place === 'trips' && this.sel?.twStop) ? this.sel : null;
    const twOverview = !!(this.taiwan && this.place === 'trips' && !tourStop && s.cam.dist > 36);
    const rightV = s.basis[0], fwdV = [s.cam.target[0] - e[0], 0, s.cam.target[2] - e[2]];
    const fl = Math.hypot(fwdV[0], fwdV[2]) || 1;
    fwdV[0] /= fl; fwdV[2] /= fl;

    if (this.place === 'ahead') for (const t of this.things) {
      if (!t.edge) continue; // 每一條日期線的名字：站在線的左端，左端在畫面外就沿著線往裡挪
      const { a, b } = t.edge, at = (u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], X = (u) => { const [x, z] = at(u), p = s.project(x, .1, z); return p ? p.x : -1e4; };
      const need = 26 + (t.ws && t.pxPer ? t.ws * t.pxPer * .5 : 60); let lo = 0, hi = 1;
      if (X(0) < need && X(1) > need) for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (X(m) < need) lo = m; else hi = m; } else hi = 0;
      [t.x, t.z] = at(hi);
    }
    for (const t of this.things) {
      t.box = null; t.pbox = null; t.want = 0; t._terrainBlocked = false;
      if (this.flow.on) continue; // 在讀的時候，海上其他的字都讓開
      t._drawPos = null; t._drawW = t.pw; t._drawH = t.ph; t._drawDim = 1;
      const sel = this.sel === t, hit = this.match?.has(t.key);
      if (t.timeAlpha !== undefined && t.timeAlpha <= 0.01 && !sel && !hit) continue;

      // 台灣旅程導覽模式：目前那張正面置中（佔高約 45%），前後兩張縮小退在兩側，其餘隱藏
      let px = t.x, py = t.y, pz = t.z;
      let hidePhoto = false;
      if (tourStop && t.place === 'trips') {
        if (t.twStop && t.trip === tourStop.trip) {
          const diff = (t.stopIdx ?? 0) - (tourStop.stopIdx ?? 0);
          if (Math.abs(diff) > 1) { hidePhoto = true; }
          else {
            const actH = mobile ? 3.10 : 4.25, actW = actH * 0.75;
            if (diff === 0) {
              px = tourStop.x; py = Math.max(0.45, tourStop.y + 0.25); pz = tourStop.z;
              t._drawH = actH; t._drawW = actW; t._drawDim = 1.04;
            } else {
              const sc = 0.56;
              const lat = diff * (mobile ? 2.55 : 3.55);
              const back = 2.6;
              px = tourStop.x + rightV[0] * lat + fwdV[0] * back;
              py = Math.max(0.45, tourStop.y + 0.25) + actH * 0.14;
              pz = tourStop.z + rightV[2] * lat + fwdV[2] * back;
              t._drawH = actH * sc; t._drawW = actW * sc; t._drawDim = 0.54;
            }
            t._drawPos = [px, py, pz];
          }
        } else {
          hidePhoto = true;
        }
      } else if (twOverview && t.twStop) {
        // 總覽時一趟只立一張代表照，且縮小成原本的一半
        if (!t.isRepPhoto) hidePhoto = true;
        else {
          t._drawH = t.ph * 0.50;
          t._drawW = t.pw * 0.50;
          t._drawPos = [px, py, pz];
        }
      } else if (t.twStop) {
        t._drawH = t.ph * 0.78;
        t._drawW = t.pw * 0.78;
        t._drawPos = [px, py, pz];
      }

      const dx = px - e[0], dz = pz - e[2], D2 = dx * dx + dz * dz;
      const maxD = t.ridge || t.star || t.star0 || t.mind || t.rise || t.wk === 'part' || t.wk === 'node' || t.wk === 'cword' ? 420 : (t.place === 'days' || t.place === 'ahead') ? 260 : 190;
      if (D2 > maxD * maxD) continue;
      const p = s.project(px, py, pz); if (!p || p.depth < 1.2) continue;
      const D = Math.sqrt(D2), pxPer = k0 / p.depth;
      if (!t.text) {
        continue;
      }
      const twNamed = t.twPlace && this.taiwan && (this.taiwan.filter === 'want' || this.taiwan.filter === 'nearby'); // 只剩幾個地點時，遠看也要讀得到名字
      const nat = t.h * pxPer, vis = sel || hit || twNamed ? 1 : clamp((nat - (t.sign ? 5 : 6.5)) / 3, 0, 1);
      let loPx = minPx * (t.sign ? 1.15 : 1), hiPx = maxPx * (t.sign ? 1.25 : 1);
      if (t.branch) loPx = minPx * (t.sub ? 1 : 1.18); // 打開一個想法：說明一定比它的標題小
      if (t.px) loPx = hiPx = t.px * 1.52; // 水燈的名字：遠近只差一點，都讀得到
      if (twNamed) { loPx = Math.max(loPx, mobile ? 21 : 24); hiPx = Math.max(hiPx, loPx); }
      if (t.coralPart || t.coralCardio) { loPx = mobile ? 22 : 26; hiPx = mobile ? 30 : 36; }
      if (t.place === 'days' && this.timeRiver) {
        if (t.isMainTime) { loPx = mobile ? 30 : 38; hiPx = mobile ? 36 : 46; }
        else if (t.isMarker) { loPx = mobile ? 18 : 20; hiPx = t.isFront ? (mobile ? 32 : 46) : t.right ? (mobile ? 24 : 32) : mobile ? 20 : 25; if (t.isFront) loPx = hiPx - 8; }
        else if (t.isPeriod) { loPx = mobile ? 20 : 21; hiPx = mobile ? 28 : 33; }
      }
      if (!t.uv) t.asp = this._aspOf(t);
      t.hs = clamp(nat, loPx, hiPx) / pxPer; t.ws = t.hs * t.asp;
      const fit = (W - 30) / (t.ws * pxPer); if (fit < 1 && fit > .35) { t.hs *= fit; t.ws *= fit; }
      const dPh = t.photo ? (t._drawH || t.ph) : 0;
      const dPw = t.photo ? (t._drawW || t.pw) : 0;
      const photoH = t.photo ? dPh * pxPer : 0;
      // 字是順著鏡頭的上方畫的（u_up）：框也照這個方向算，俯視時才不會比字低
      const U = s.basis[1], top = s.project(px + U[0] * t.hs, py + (t.photo ? dPh + 0.12 : t.lift || 0) + U[1] * t.hs, pz + U[2] * t.hs), w = t.ws * pxPer, h = t.hs * pxPer;
      if (!top) continue;
      t.D = D; t.pxPer = pxPer; t.sx = p.x; t.sy = p.y; t.ox = 0;
      const pad = padRatio * h * 0.7;
      t.box = { left: p.x - w / 2 + pad, right: p.x + w / 2 - pad, top: top.y + h * 0.12, bottom: top.y + h * 0.9 };
      if (t.left || t.right) { const q = (t.left ? 1 : -1) * w / 2; t.ox = q / pxPer; t.box.left += q; t.box.right += q; } // 靠左（右）對齊：錨點就是字的邊
      if (t.photo && !hidePhoto) { const pw = dPw * pxPer; t.pbox = { left: p.x - pw / 2, right: p.x + pw / 2, top: p.y - photoH, bottom: p.y }; }
      const edgePad = 16;
      if (p.x > 4 && p.x < W - 4 && w < W - edgePad * 2) {
        const sh = t.box.left < edgePad ? edgePad - t.box.left : t.box.right > W - edgePad ? W - edgePad - t.box.right : 0;
        if (sh) { t.ox += sh / pxPer; t.box.left += sh; t.box.right += sh; }
      } else if (t.box.left < edgePad || t.box.right > W - edgePad) { if (!t.photo) { t.box = null; continue; } t.vis = 0; t.clip = 1; }
      const clip = t.clip; t.clip = 0;
      if (t.ridge) { const a = s.project(...t.ridge.at(0)), b = s.project(...t.ridge.at(1)); t.pbox = a && b ? { left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), top: p.y, bottom: Math.max(a.y, b.y) } : null; }
      const off = clip || t.box.right < 6 || t.box.left > W - 6 || t.box.bottom < 6 || t.box.top > H - 6;
      if (off && !t.photo) { t.box = null; continue; }
      const mine = t.place === this.place && !t.reef || (t.reef && this.reefOf === t.raw.h);
      const tAlpha = t.timeAlpha !== undefined ? (!t.isPeriod && (sel || hit) ? 1 : t.timeAlpha) : 1;
      let twVis = 1;
      if (this.taiwan && t.place === 'trips') {
        if (tourStop) {
          // 走一趟旅程時，畫面只留照片與旁邊的說明文字，不放其他浮字
          twVis = 0;
        } else if (!this.taiwan.matchesFilter(t)) {
          twVis = 0;
        } else if (t.twStop && twOverview) {
          // 總覽只有旅程名，不把照片原話擠在一起
          twVis = 0;
        } else if (!sel && !hit) {
          if (t.twPlace) {
            if (this.taiwan.filter === 'want' || (this.taiwan.filter === 'nearby' && this.taiwan.nearbyIds?.has(t.id))) {
              twVis = 1;
            } else {
              const camD = s.cam.dist;
              const cutD = this.taiwan.filter === 'all' ? 44 : 52;
              twVis = clamp((cutD - camD) / 14, 0, 1);
            }
          } else if ((t.twWork || t.twWish) && this.taiwan.filter !== 'works') {
            twVis = clamp((58 - s.cam.dist) / 16, 0, 1);
          }
          // 若錨點被山脊明顯遮擋，就不冒出來穿過山
          if (twVis > 0.02 && (t.twPlace || t.twStop) && isTaiwanTerrainBlocked(e, px, py + 0.3, pz)) {
            t._terrainBlocked = true;
            twVis = 0;
          }
        }
      }
      if (t.cg) twVis = sel || hit ? 1 : cargoShows(t, this);
      else if (t.tw) twVis = sel || hit ? 1 : towerShows(t, this);
      else if (t.place === 'heart' || t.place === 'ideas') { const bs = this.board && t.place === 'ideas' ? boardShows(t, this) : null; twVis = bs !== null ? bs : (sel || hit) && !(t.mind === 'ins' && this.heart.rise.active) ? 1 : mindShows(t, this); }
      else if (this.wake && (t.wk || t.place === 'stars' || t.place === 'people')) twVis = sel && (t.wk === 'case' || t.wk === 'use' || t.star || this.board?.open.has(t)) ? 0 : sel || (hit && !t.owner) ? 1 : wakeShows(t, this); // 選中的船：名字在旁邊的說明裡，海上讓給每一站
      t.away = this.place === 'dims' || hidePhoto || (this.taiwan && t.place === 'trips' && !this.taiwan.matchesFilter(t));
      t.vis = off ? 0 : (mine || hit || sel ? vis * tAlpha * twVis : 0) * (this.match && !hit && !sel && !(t.rise && (this.heart.rise.mode.k === 'ego' || !t.of || this.match.has(t.of.key))) ? 0 : 1);
      t.pri = (t.first ? -5e5 * t.first : sel ? -1e6 : hit ? -1e5 : t.hw > .05 ? -1e4 : t.isMainTime ? -6000 : t.isFront ? -6000 : t.isPeriod ? -1800 + t.row : t.isMarker ? -1500 : t.isToday ? -2000 : t.aheadKind === 'event' ? -800 : t.twTripSign ? -700 : t.twAbroad ? -650 : t.twPlace ? 120 - (t.visits || 0) * 14 : t.onLine ? -350 : t.sign ? -500 : t.nudge || t.aheadKind === 'report' ? -900 : t.mind === 'face' ? -800 : t.mind === 'rule' ? -700 : t.wk === 'case' || (t.wk === 'part' && t.kind === 'step') || t.wk === 'node' ? -400 : t.wk === 'mate' ? -1000 : t.wk === 'who' || t.wk === 'used' ? -450 : t.wk === 'ev' || t.wk === 'meet' ? -300 + t.i * 4 : t.back ? -400 : t.maybe || t.how ? -300 : 0) + D * (t.a > .4 ? 0.86 : 1);
      list.push(t);
    }
    list.sort((a, b) => a.pri - b.pri);
    const placed = [...this.obstacles()], hit = (r, q, g) => r.left < q.right + g && r.right + g > q.left && r.top < q.bottom + g && r.bottom + g > q.top;
    // 把所有可見照片的 pbox 也放進防重疊，被照片蓋到的字不要出來
    const photoBoxes = [];
    for (const t of list) {
      if (t.photo && t.ready && !t.away && t.pbox && t.D < 170) photoBoxes.push({ t, box: t.pbox });
    }
    const aheadActive = this.place === 'ahead' && ((this.hot?.place === 'ahead' && this.hot.aheadIdx) ? this.hot : (this.sel?.place === 'ahead' && this.sel.aheadIdx) ? this.sel : null);
    for (const t of list) {
      if (t.vis <= 0.02 || !t.box) continue;
      if (this.sel?.coralPart && W <= 768 && t !== this.sel && t.place === 'body') continue; // 手機選中一叢時只留它的名字
      if (this.sel && t !== this.sel && !t.photo && this.dimmed) { continue; }
      if (this.sel?.star && !t.wk && t !== this.sel && t.id !== 'g-' + this.sel.raw.h && t.raw?.h !== this.sel.raw.h) continue;
      if (placed.some((q) => hit(t.box, q, t.bk ? 0 : 7))) continue; // 想法總覽的行距是排好的，手機一行只有 25px，留 7px 會漏掉一半
      if (photoBoxes.some((pb) => pb.t !== t && hit(t.box, pb.box, 6))) continue;
      placed.push(t.box);
      const dimMul = (aheadActive && t.place === 'ahead' && !t.sign && t !== aheadActive) ? 0.36 : 1;
      t.want = (t.vis || 0) * dimMul; // 沒有字的（那天沒日報）沒算過 vis，不可變成 NaN：動畫會永遠停不下來
    }
    const step = 1 - Math.exp(-dt * 11); let busy = false;
    for (const t of this.things) {
      t.a += (t.want - t.a) * step; if (Math.abs(t.want - t.a) < .01) t.a = t.want; else busy = true;
      const g = this.hot === t || (t.of && this.hot === t.of) ? 1 : 0; t.hw += (g - t.hw) * (1 - Math.exp(-dt * 16)); if (Math.abs(g - t.hw) < .01) t.hw = g; else busy = true;
    }
    this.list = list; const refill = this._refillText(); this.busy = busy || trBusy || refill;
  }
  draw(gl, t) {
    const s = this.s; const D = this.data;
    const L = (this.list || []).filter((q) => (q.photo && q.D < 170 && !q.away && !this.flow.on) || q.a > .01).sort((a, b) => b.D - a.D);
    if (!L.length) return this.flow.draw(t);
    gl.useProgram(this.p); gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.txt); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.pic); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(this.u('u_txt'), 4); gl.uniform1i(this.u('u_pic'), 5); gl.uniformMatrix4fv(this.u('u_VP'), false, s.VP);
    gl.uniform3fv(this.u('u_right'), s.basis[0]); gl.uniform3fv(this.u('u_up'), s.basis[1]); gl.uniform3fv(this.u('u_eye'), s.eye); gl.uniform1f(this.u('u_t'), s.reducedMotion ? 0 : t);
    gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const flush = (count, mir, depthTest) => {
      if (!count) return;
      if (depthTest) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, count * 14);
      gl.uniform1f(this.u('u_mir'), mir);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    };

    // Pass 1: 水面倒影（深度測試開啟；台灣高處陸地字不畫倒影）
    let n = 0;
    const put = (x, y, z, w, uv, c, a, h, ph) => { D.set([x, y, z, w, ...uv, c[0], c[1], c[2], a, h, ph], n * 14); n++; };
    for (const q of L) {
      const b = 1 + q.hw * .35;
      const dp = q._drawPos;
      const px = dp ? dp[0] : q.x, py = dp ? dp[1] : q.y, pz = dp ? dp[2] : q.z;
      const dPh = q._drawH || q.ph, dPw = q._drawW || q.pw;
      if (q.photo && q.ready && !q.away) {
        q.fade = Math.min(1, (q.fade || 0) + .05);
        const far = clamp((170 - q.D) / 40, 0, 1);
        const dim = q._drawDim !== undefined && this.sel?.twStop ? q._drawDim : (this.sel && this.sel !== q ? .42 : .88 + q.hw * .3);
        put(px, py, pz, dPw, q.puv, [dim, dim, dim], q.fade * far, dPh, 1);
      }
      if (q.a > .01 && q.uv && !(q.place === 'trips' && py > 0.35)) {
        put(px + s.basis[0][0] * (q.ox || 0), py + (q.photo ? dPh + .12 : q.lift || 0), pz + s.basis[0][2] * (q.ox || 0), q.ws, q.uv, q.col.map((v) => Math.min(1.25, v * b)), q.a, q.hs, 0);
      }
    }
    flush(n, 1, true);

    // Pass 2: 照片與一般海面字（深度測試開啟；旅程導覽中目前那張移至 Pass 3 不做地形深度測試，絕不被山坡吃掉）
    n = 0;
    for (const q of L) {
      const b = 1 + q.hw * .35;
      const dp = q._drawPos;
      const px = dp ? dp[0] : q.x, py = dp ? dp[1] : q.y, pz = dp ? dp[2] : q.z;
      const dPh = q._drawH || q.ph, dPw = q._drawW || q.pw;
      const activeTourPhoto = !!(q.twStop && this.sel === q);
      if (q.photo && q.ready && !q.away && !activeTourPhoto) {
        const far = clamp((170 - q.D) / 40, 0, 1);
        const dim = q._drawDim !== undefined && this.sel?.twStop ? q._drawDim : (this.sel && this.sel !== q ? .42 : .88 + q.hw * .3);
        put(px, py, pz, dPw, q.puv, [dim, dim, dim], (q.fade || 1) * far, dPh, 1);
      }
      if (q.a > .01 && q.uv && q.place !== 'trips') {
        put(px + s.basis[0][0] * (q.ox || 0), py + (q.photo ? dPh + .12 : q.lift || 0), pz + s.basis[0][2] * (q.ox || 0), q.ws, q.uv, q.col.map((v) => Math.min(1.25, v * b)), q.a, q.hs, 0);
      }
    }
    flush(n, 0, true);

    // Pass 3: 旅程導覽目前這張照片＋台灣島上的字不做地形深度測試，絕不被山坡切開
    n = 0;
    for (const q of L) {
      if (q.twStop && this.sel === q && q.photo && q.ready && !q.away) {
        const dp = q._drawPos;
        const px = dp ? dp[0] : q.x, py = dp ? dp[1] : q.y, pz = dp ? dp[2] : q.z;
        const dPh = q._drawH || q.ph, dPw = q._drawW || q.pw;
        const dim = q._drawDim !== undefined ? q._drawDim : 1.04;
        put(px, py, pz, dPw, q.puv, [dim, dim, dim], q.fade || 1, dPh, 1);
      }
    }
    for (const q of L) {
      if (q.place !== 'trips' || q.a <= .01 || !q.uv) continue;
      const b = 1 + q.hw * .35;
      const dp = q._drawPos;
      const px = dp ? dp[0] : q.x, py = dp ? dp[1] : q.y, pz = dp ? dp[2] : q.z;
      const dPh = q._drawH || q.ph;
      put(px + s.basis[0][0] * (q.ox || 0), py + (q.photo ? dPh + .12 : q.lift || 0), pz + s.basis[0][2] * (q.ox || 0), q.ws, q.uv, q.col.map((v) => Math.min(1.25, v * b)), q.a, q.hs, 0);
    }
    flush(n, 0, false);

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null); this.flow.draw(t);
  }
  /** 水燈與光河：併進原本的燈火一次畫 */
  lights(pts, t) {
    const e = this.s.eye, still = this.s.reducedMotion;
    const aheadActive = this.place === 'ahead' && ((this.hot?.place === 'ahead' && this.hot.aheadIdx) ? this.hot : (this.sel?.place === 'ahead' && this.sel.aheadIdx) ? this.sel : null);
    for (const q of this.things) {
      if (this.flow.on && q !== this.sel) continue;
      if (q.star) continue;
      if (this.taiwan && (q.twPlace || q.twWork || q.twWish)) continue;
      if (q.star) { const f = still ? 1 : .86 + .14 * Math.sin(t * (.7 + q.mag) + q.x), own = this.sel?.owner || this.sel, on = this.place === 'stars' ? (own?.star && own !== q && this.wake?.meta.knows.has(own) ? .22 : 1) : .55, m = this.match && !this.match.has(q.key) ? .3 : 1; pts.push(q.x, q.y - 1.6, q.z, (60 + q.mag * 190 + (q.hw + (this.sel === q ? 1 : 0)) * 90) * f, .82, .90, 1, on * m * (.45 + q.mag * .55)); continue; }
      if (!q.lamp) continue;
      const tAlpha = q.timeAlpha !== undefined ? q.timeAlpha : 1;
      if (tAlpha <= 0.02) continue;
      const dx = q.x - e[0], dz = q.z - e[2], D = dx * dx + dz * dz; if (D > 250 * 250) continue;
      const m = (this.match && !this.match.has(q.key) ? .25 : 1) * tAlpha * (aheadActive && q.place === 'ahead' && q !== aheadActive ? .3 : 1);
      const bob = still ? 0 : Math.sin(t * .8 + q.x * 3) * .05, person = q.place === 'people', isAhead = q.place === 'ahead';
      const y = person ? .62 + bob : isAhead ? .16 : q.y - .02, a = q.lamp * m * (.55 + q.hw * .6 + (this.sel === q ? .35 : 0));
      const cr = isAhead ? q.col[0] : 1, cg = isAhead ? q.col[1] : (person ? .72 : .82), cb = isAhead ? q.col[2] : (person ? .36 : .54);
      const sz = (person ? 66 : isAhead ? (q.aheadKind === 'event' ? 38 : 26) : 20) + q.hw * 16 + (this.sel === q ? 12 : 0);
      pts.push(q.x, Math.max(.06, y), q.z, sz, cr, cg, cb, Math.min(1, a));
      if (person) { pts.push(q.x, y, q.z, 105, 1, .50, .18, a * .30); pts.push(q.x, .02, q.z + .1, 60, 1, .55, .22, a * .30); }
    }
    const flowDrift = still || !this.ahead ? 0 : (t * 2.2) % 374.4;
    const riverMul = this.place === 'days' && this.timeRiver ? 0 : 1; // 到了日子，光河讓給一道一道的浪
    if (riverMul > 0.02) {
      for (let k = 0; k < 520; k++) {
        const s = (k * .72 + flowDrift) % 374.4, r = hashStr('r' + (k % 97) + k);
        const [x, z] = flowDrift ? riverAt(s) : (this.river[k] || (this.river[k] = riverAt(s)));
        const dx = x - e[0], dz = z - e[2];
        if (dx * dx + dz * dz > 200 * 200) continue;
        const f = still ? .6 : .35 + .65 * Math.pow(.5 + .5 * Math.sin(t * .9 + s * .16 + r * 2.2), 2);
        pts.push(x + (r - .5) * 2.6, .05, z + (((r * 7) % 1) - .5) * 1.4, 14 + r * 16, 1, .80, .50, f * .62 * riverMul);
      }
    }
    if (!this.flow.on && this.place !== 'days') this.ahead?.lights(pts, t, this.s, this.place);
    this.timeRiver?.lights(pts, t, this.s, this);
    if (!this.flow.on) this.threads?.lights(pts, t, this.s, this);
    if (this.board && this.place === 'ideas') boardLights(this.board, pts, this, t, still);
    this.tower?.lights(pts, t, this.s, this);
    this.cargo?.lights(pts, t, this.s, this);
    this.wake?.lights(pts, t, this.s, this);
    this.flow.lights(pts, t, this.s.reducedMotion);
    this.taiwan?.lights(pts, t, this.s, this.place, this.hot, this.sel, this.match);
    // 浮字（#thing-note）底下不可有亮燈穿過字：那一塊的光點柔邊淡掉
    const sr = this.s.scrimRect;
    if (sr && this.place) {
      const VP = this.s.VP, W = this.s.width, H = this.s.height;
      const m0 = VP[0], m1 = VP[1], m3 = VP[3], m4 = VP[4], m5 = VP[5], m7 = VP[7], m8 = VP[8], m9 = VP[9], m11 = VP[11], m12 = VP[12], m13 = VP[13], m15 = VP[15];
      const l = sr.left - 14, r = sr.right + 14, top = sr.top - 14, bot = sr.bottom + 14, feather = 36;
      for (let i = 0; i < pts.length; i += 8) {
        const x = pts[i], y = pts[i + 1], z = pts[i + 2];
        const cw = m3 * x + m7 * y + m11 * z + m15;
        if (cw <= 0.1) continue;
        const sx = ((m0 * x + m4 * y + m8 * z + m12) / cw * 0.5 + 0.5) * W;
        const sy = (0.5 - (m1 * x + m5 * y + m9 * z + m13) / cw * 0.5) * H;
        const dx = sx < l ? l - sx : sx > r ? sx - r : 0;
        const dy = sy < top ? top - sy : sy > bot ? sy - bot : 0;
        if (dx === 0 && dy === 0) {
          pts[i + 7] *= 0.04;
        } else if (dx < feather && dy < feather) {
          const dist = Math.hypot(dx, dy);
          if (dist < feather) {
            const u = dist / feather;
            pts[i + 7] *= 0.04 + 0.96 * (u * u * (3 - 2 * u));
          }
        }
      }
    }
  }
  river = [];
  pick(x, y, prev) {
    if (this.flow.on) return this.flow.hot = this.flow.pick(x, y);
    const lamp = this.board?.lamps.pick(x, y); if (lamp) return lamp;
    let best = null, bs = 1e9;
    for (const t of this.list || []) {
      if ((t.sign && !t.of) || (t.timeAlpha !== undefined && t.timeAlpha <= 0.2)) continue;
      const boxes = [
        t.a > .35 && t.box,
        this.wake?.hit(t, this),
        this.tower?.hit(t, this),
        t.photo && t.ready && !t.away && t.D < 120 && t.pbox,
        t.ridge && this.place === 'dims' && t.pbox,
        (t.twPlace || t.twWork || t.twWish || t.twAbroad) && this.place === 'trips' && (!this.taiwan || this.taiwan.matchesFilter(t)) && t.sx !== undefined && { left: t.sx - 12, right: t.sx + 12, top: t.sy - 12, bottom: t.sy + 12 },
        t.coralPart && this.place === 'body' && t.sx !== undefined && { left: t.sx - 28, right: t.sx + 28, top: t.sy - 12, bottom: t.sy + 48 },
        t.coralCardio && this.place === 'body' && t.sx !== undefined && { left: t.sx - 30, right: t.sx + 30, top: t.sy - 14, bottom: t.sy + 30 },
        t.bird && this.place === 'today' && t.sx !== undefined && { left: t.sx - 3.4 * t.size * t.pxPer, right: t.sx + 3.4 * t.size * t.pxPer, top: t.sy - 10, bottom: t.sy + 3 * t.size * t.pxPer },
        t.mind && this.place === 'heart' && (t.mind === 'ins' || !this.heart.rise.active) && t.sx !== undefined && (t.mag || t.vis > .5) && { left: t.sx - 11, right: t.sx + 11, top: t.sy - 10, bottom: t.sy + 16 },
        t.maybe && t.vis > .3 && this.place === 'ideas' && t.sx !== undefined && { left: t.sx - 14, right: t.sx + 14, top: t.sy - 9, bottom: t.sy + 9 },
        t.reef && this.reefOf === t.raw.h && { left: t.sx - t.rad * t.pxPer, right: t.sx + t.rad * t.pxPer, top: t.sy - t.rad * t.pxPer * .5, bottom: t.sy + t.rad * t.pxPer * .6 },
      ].filter(Boolean);
      for (const b of boxes) { const g = prev === t ? 9 : 5; if (x > b.left - g && x < b.right + g && y > b.top - g && y < b.bottom + g && t.D < bs) { best = t; bs = t.D; } }
    }
    if (!best) best = this.cargo?.at(x, y, this) || null;
    if (best && this.timeRiver) this.timeRiver.over = null;
    return best?.of || best || (this.place === 'days' && this.timeRiver?.hit(x, y, this.s)) || null;
  }
}

export { tabOf };
