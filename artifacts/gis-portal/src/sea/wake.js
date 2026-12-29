// 東西與地方：案件的航跡、一顆做法星打開後的裡面、一個人跟你的來往、漂流瓶（報告）、年輪（年度）、往目標走的依據。
// 每一盞燈、每一條線都對應一筆真的紀錄；對不到就不畫。
import { hashStr } from './chart.js';
import { EYE, dirOf, lookCam } from './sky.js';
import { Threads } from './mind.js';
import { USE_PLACE, Uses, buildUses, usesCamera, usesOfCase, usesShow } from './uses.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), G = Math.PI / 180;
const DAY = 86400000, dnum = (d) => Date.parse(d + 'T00:00:00Z') / DAY;
const GOLD = [1, .86, .58], CYAN = [.60, .88, 1], EMBER = [1, .56, .38], PALE = [.62, .72, .86], WHITE = [1, .95, .86];
const cut = (s, n) => {
  if (s.length <= n) return s;
  const h = s.slice(0, n), k = Math.max(...['，', '、', '：', '；'].map((c) => h.lastIndexOf(c)));
  return (k >= 5 ? h.slice(0, k) : h.slice(0, n - 1)) + '…';
};
/** 站在 c、朝 yaw 看的平面座標：u＝往右、v＝往前 */
const frame = (c, yaw) => { const y = yaw * G, f = [-Math.sin(y), -Math.cos(y)], r = [Math.cos(y), -Math.sin(y)]; return { yaw, f, r, at: (u, v) => [c[0] + r[0] * u + f[0] * v, c[1] + r[1] * u + f[1] * v] }; };

const FLEET = frame([-196, 236], -10), SHORE = frame([128, 306], 72), RING_C = [-168, 372];
export const FLARES = 8; // 日冕最多畫幾件
const SUN = (() => { const v = [.52, .155, -.84], l = Math.hypot(...v), d = v.map((q) => q / l), h = Math.hypot(d[0], d[2]), r = [-d[2] / h, 0, d[0] / h]; return { d, r, u: [-r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1]] }; })(), FAR = 120;
/** 日蝕圓盤座標（半徑＝1，x 往右、y 往上）→ 眼前的世界位置 */
const onSun = (e, R, x, y) => [0, 1, 2].map((i) => e[i] + (SUN.d[i] + (SUN.r[i] * x + SUN.u[i] * y) * R) * FAR);
const cam = (F, u, v, y, o) => { const [x, z] = F.at(u, v); return { yaw: F.yaw, target: [x, y, z], ...o }; };
export const WAKE_PLACES = {
  uses: USE_PLACE,
  cases: { name: '案件', sub: '', cam: cam(FLEET, 2, 25, 0, { pitch: 21, dist: 61 }), tall: cam(FLEET, 6, 30, -4, { pitch: 29, dist: 76 }) },
  reports: { name: '報告', sub: '寫完的報告裝進瓶子放進海裡，越遠越久以前', cam: cam(SHORE, 0, 15, .5, { pitch: 12, dist: 27 }), tall: cam(SHORE, 0, 17, -3, { pitch: 20, dist: 33 }) },
  year: { name: '年輪', sub: '一年一圈，外圈是今年；凸出去的日子過得比較好', cam: { yaw: 180, pitch: 43, dist: 66, target: [RING_C[0], 0, RING_C[1] - 1.5] }, get tall() { return { yaw: 180, pitch: 56, dist: typeof innerWidth === 'number' ? Math.max(92, 60 * innerHeight / innerWidth) : 92, target: [RING_C[0], 0, RING_C[1] - 1.5] }; } },
};
export const CASE_FILTERS = [{ id: 'all', label: '全部' }, { id: 'moving', label: '這陣子在動' }, { id: 'cold', label: '停很久了' }, { id: 'closed', label: '結案了' }];
export const reportFilters = (life) => {
  const n = {}; for (const r of life.reports || []) if (r.proj) n[r.proj] = (n[r.proj] || 0) + 1;
  return [{ id: 'all', label: '全部' }, ...Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => ({ id: k, label: k }))];
};

/** 時間在海上的位置：右邊是現在，越左越久以前；近的日子拉開、遠的壓縮。越遠的航道越往右讓，順著透視才不會擠在邊上 */
/** 一條航跡、一個人的來往最多在海上放幾件（由近到遠）；全部都在說明裡 */
const MAX_EV = 18, MAX_MEET = 12;
const LANE = { k: .30, w: 40 }, uOf = (age, v = 0) => LANE.w * .30 + v * LANE.k - (LANE.w + v * LANE.k * 1.2) * Math.pow(clamp(age / 420, 0, 1), .52);

export function buildWakeThings(life, starThings, peopleThings, tall) {
  LANE.k = tall ? .10 : .30; LANE.w = tall ? 23 : 40;
  const T = [], now = dnum(life.now), add = (o) => { T.push(o); return o; }, subs = new Map(), byId = new Map(); // subs：點開才放到海上的那些；先全放，字會把貼圖塞滿
  const inner = (o) => { o.key = `${o.place}/${o.id}`; const L = subs.get(o.owner); if (L) L.push(o); else subs.set(o.owner, [o]); byId.set(`${o.place}/${o.id}`, o); return o; };
  const meta = { things: T, subs, byId, cases: [], bottles: [], rings: [], way: [], knows: new Map(), meets: new Map(), now };
  meta.uses = buildUses(life, { add, inner, tall });
  // ── 案件：一件一道航跡，船停在它最後一次動的那天 ──
  (life.cases || []).forEach((c) => {
    const col = c.state === 'closed' ? GOLD : c.state === 'cold' ? PALE : WHITE;
    const t = add({ place: 'cases', id: c.id, wk: 'case', text: cut(c.name, 14), full: c.name, x: 0, z: 0, y: .35, h: 1.15, col, lamp: 0, d: c.last, raw: c, ev: [] });
    const by = usesOfCase(life, c.id).by; c.ev.slice(0, MAX_EV).forEach((e, i) => {
      t.ev.push(inner({ place: 'cases', id: `${c.id}/${e.id}`, wk: 'ev', owner: t, i, text: `${+e.d.slice(5, 7)}/${+e.d.slice(8)}　${cut(tellApart(e.t, c.ev[i - 1]?.t, c.ev[i + 1]?.t), 13)}`, full: e.t, x: 0, z: 0, y: .12, h: .95, col: by.has(e.id) ? CYAN : WHITE, lamp: 0, d: e.d, raw: e, judged: by.has(e.id) }));
    });
    t.who = (c.who || []).slice(0, tall ? 3 : 5).map((w) => inner({ place: 'cases', id: `${c.id}/who-${w.id}`, wk: 'who', owner: t, text: w.id, full: w.id, x: 0, z: 0, y: 1, h: .8, col: [1, .84, .62], lamp: 0, raw: w }));
    t.used = (c.stars || []).slice(0, 3).map((id, j) => { const s = starThings.find((q) => q.id === id); return s ? inner({ place: 'cases', id: `${c.id}/star-${id}`, wk: 'used', owner: t, text: s.full.length > 10 ? s.full.slice(0, 9) + '…' : s.full, full: s.full, x: 0, z: 0, y: (tall ? 3.4 : 4.2) + (j % 2) * 1.3, h: .85, col: CYAN, lamp: 0, raw: { star: id } }) : null; }).filter(Boolean);
    meta.cases.push(t);
  });
  /** 排航道：篩選時符合的排到最前面，其餘讓到後面 */
  meta.lay = (match) => {
    const L = [...meta.cases.filter(match), ...meta.cases.filter((c) => !match(c))]; meta.lanes = meta.cases.filter(match).length;
    L.forEach((t, n) => {
      const v = n < 14 ? n * 5.2 : 72.8 + (n - 14) * 3, u = uOf(now - dnum(t.raw.last), v), k = tall ? .55 : 1; t.home = FLEET.at(u, v);
      t.ev.forEach((q, i) => {
        const eu = uOf(now - dnum(q.d), v); q.home = FLEET.at(eu, v + Math.sin(eu * .32 + n) * .5);
        // 選中時航跡往前展開：越遠越久以前；六座山就在前方
        q.open = FLEET.at(u + (-3.0 - i * 1.7 + Math.sin(i * 1.35) * 3.1) * k, v + 5.6 + i * (tall ? 4.6 : 5.4)); [q.x, q.z] = q.home;
      });
      t.who.forEach((q, j) => { [q.x, q.z] = FLEET.at(u + (tall ? 2.2 + j * 2.1 : 3.4 + j * 2.7), v - 1.2 + (j % 2) * 2.2); });
      t.used.forEach((q, j) => { [q.x, q.z] = FLEET.at(u + (tall ? 1.5 + j * 4 : 4.2 + j * 5.4), v + (tall ? 9 : 13)); });
      [t.x, t.z] = t.home;
    });
  };
  meta.lay(() => true);
  if (meta.cases.length) for (const [age, text] of [[0, '今天'], [30, '一個月前'], [90, '三個月前'], [180, '半年前'], [365, '一年前']]) { const [x, z] = FLEET.at(uOf(age, -4.6), -4.6); add({ place: 'cases', id: 'at-' + age, sign: true, wk: 'tick', text, x, z, y: .05, h: .8, col: [.70, .82, .94], lamp: 0 }); }
  // ── 做法星打開：上緣是步驟（照順序連著），左下是坑，右下是還不知道的，中間是判斷與規定 ──
  for (const s of starThings) {
    const K = s.raw.know; if (!K) continue;
    const d = [s.x - EYE[0], s.y - EYE[1], s.z - EYE[2]], az = Math.atan2(-d[0], -d[2]) / G, el = Math.asin(d[1] / Math.hypot(...d)) / G, L = [], kx = tall ? .40 : 1, ky = tall ? .80 : 1;
    const put = (id, k, text, a, e, raw, o = {}) => { const q = dirOf(az + a * kx, el + e * ky); const t = inner({ place: 'stars', id: `${s.id}/${id}`, wk: 'part', kind: k, owner: s, text: cut(text, tall ? 9 : 12), full: text, x: EYE[0] + q[0] * 300, y: EYE[1] + q[1] * 300, z: EYE[2] + q[2] * 300, h: 4, col: { step: WHITE, pit: [1, .72, .58], ask: [.74, .80, 1], judge: GOLD, law: CYAN }[k], lamp: 0, raw: { ...raw, h: s.raw.h }, ...o }); L.push(t); return t; };
    const sp = (n, i, a, b) => (n < 2 ? (a + b) / 2 : a + (b - a) * i / (n - 1));
    const by = (k) => K.parts.filter((p) => p.k === k).slice(0, k === 'step' ? 9 : k === 'law' ? 3 : 4); // 天上只放得下這些，其餘在旁邊的說明裡
    by('step').forEach((p, i, A) => { const u = sp(A.length, i, 0, 1); put('step-' + i, 'step', p.t, 9.4 - u * 18.8, 2.9 + Math.sin(u * Math.PI) * 2.7 + (i % 2) * 1.35, p, { no: i + 1 }); });
    by('judge').forEach((p, i, A) => put('judge-' + i, 'judge', p.t, 8.6 + (i % 2) * .8, .7 - i * 1.7, p));
    by('law').forEach((p, i) => put('law-' + i, 'law', p.t, -7.2 - (i % 2) * .8, .7 - i * 1.7, p));
    by('pit').forEach((p, i) => put('pit-' + i, 'pit', p.t, 7.6 - (i % 2) * 3.4, -3.6 - i * 1.5, p));
    by('ask').forEach((p, i) => put('ask-' + i, 'ask', p.t, -5.2 + (i % 2) * 2.6, -3.6 - i * 1.5, p));
    meta.knows.set(s, L);
    if (K.chart) { // 流程：左到右是先後，上下是誰做；虛線是退回去重來
      const C = K.chart, N = [], np = C.phases.length, nl = C.lanes.length, wide = 33, high = 14, cnt = {};
      const L0 = (i, n) => (n < 2 ? 0 : .5 - i / (n - 1)), at = tall ? (p, l) => [L0(l, nl) * 13.8 - 1.5, L0(p, np) * 24 - 5] : (p, l) => [L0(p, np) * wide, L0(l, nl) * high - 3.4]; // 手機直著排：由上到下是先後
      const node = (id, text, a, e, o) => { const q = dirOf(az + a, el + e), t = inner({ place: 'stars', id: `${s.id}/${id}`, owner: s, text, full: text, x: EYE[0] + q[0] * 300, y: EYE[1] + q[1] * 300, z: EYE[2] + q[2] * 300, h: 4, lamp: 0, raw: {}, ...o }); N.push(t); return t; };
      C.phases.forEach((p, i) => node('phase-' + i, p, tall ? 10.4 : at(i, 0)[0], tall ? at(i, 0)[1] : high * .5 - .6, { wk: 'cword', sign: true, col: [.62, .76, .90] }));
      C.lanes.forEach((l, i) => node('lane-' + i, l, tall ? at(0, i)[0] : wide * .5 + 4.6, tall ? 11.4 : at(0, i)[1], { wk: 'cword', sign: true, col: [1, .78, .50] }));
      for (const n of C.nodes) { const k = `${n.phase}|${n.lane}`, j = cnt[k] = (cnt[k] ?? -1) + 1, [a, e] = at(n.phase, n.lane); node('n-' + n.id, cut(n.label, tall ? 6 : 9), a - j * (tall ? 3.2 : 1.4), e - j * (tall ? 2.2 : 2.6) + (tall ? 0 : (n.phase % 2) * .9), { wk: 'node', full: n.label, col: n.pitfall ? [1, .70, .55] : n.unknown ? [.74, .80, 1] : n.shape === 'decision' ? GOLD : WHITE, raw: { ...n, h: s.raw.h }, no: C.nodes.indexOf(n) }); }
      const by0 = new Map(N.filter((q) => q.wk === 'node').map((q) => [q.raw.id, q]));
      C.edges.forEach((e, i) => { const a = by0.get(e.from), b = by0.get(e.to); if (e.label && a && b) { const q = node('e-' + i, e.label, 0, 0, { wk: 'cword', sign: true, onLine: true, h: 3, col: e.back ? [1, .66, .50] : [1, .88, .62] }); const P = (u) => [a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - 1 - (e.back ? 8 : 0), a.z + (b.z - a.z) * u];
        // 線上的字挑離旁邊步驟名最遠的一段站，不然會被擠掉
        const free = (c) => Math.min(...N.filter((t) => t !== q && t.x).map((t) => Math.hypot(Math.hypot(t.x - c[0], t.z - c[2]) / (1.2 + t.text.length * .5 + q.text.length * .5), (t.y + 2 - c[1] - 1.5) / 3.4)));
        [q.x, q.y, q.z] = [.5, .38, .62, .28, .72, .2, .8].map(P).reduce((m, c) => (free(c) > free(m) + .05 ? c : m)); } });
      (meta.charts ||= new Map()).set(s, { nodes: N, by: new Map(N.filter((q) => q.wk === 'node').map((q) => [q.raw.id, q])), edges: C.edges, bands: C.lanes.map((_, i) => [at(0, i), at(np - 1, i)].map(([a, e]) => { const q = dirOf(az + a, el + e); return [EYE[0] + q[0] * 300, EYE[1] + q[1] * 300 - 1.6, EYE[2] + q[2] * 300]; })) });
    }
  }
  // ── 來往：從那個人的燈往外，一次來往一點；間隔越長，兩點離得越遠 ──
  const pBy = new Map(peopleThings.map((p) => [p.id, p]));
  for (const p of peopleThings) {
    const M = (p.raw.meet || []).slice(0, MAX_MEET); if (!M.length) continue;
    const F = frame([p.x, p.z], 32), L = []; let far = 2.6, prev = now;
    M.forEach((m, i) => {
      const gap = Math.max(0, prev - dnum(m.d)); prev = dnum(m.d); far += 2.6 + Math.min(tall ? 5 : 8.5, Math.sqrt(gap) * 1.15);
      const [x, z] = F.at((-1.8 - i * 1.5 + Math.sin(i * 1.5) * 3) * (tall ? .6 : 1), far);
      L.push(inner({ place: 'people', id: `${p.id}/${m.id}`, wk: 'meet', owner: p, i, gap, text: `${+m.d.slice(5, 7)}/${+m.d.slice(8)}　${cut(m.t, 12)}`, full: m.t, x, z, y: .1, h: .9, col: WHITE, lamp: 0, d: m.d, raw: m, others: (m.with || []).map((w) => pBy.get(w)).filter(Boolean).slice(0, 5) }));
      // 那次還有誰在：小燈圍在旁邊，點到那次才寫名字
      const me = L[L.length - 1]; me.mates = me.others.map((o, j) => { const q = j * 2.1 - .5, [mx, mz] = F.at((x - p.x) * F.r[0] + (z - p.z) * F.r[1] + Math.cos(q) * 2.3 + .4, far + Math.sin(q) * 1.5 - .6); return inner({ place: 'people', id: `${p.id}/${m.id}/${o.id}`, wk: 'mate', owner: p, of: me, text: o.full, full: o.full, x: mx, z: mz, y: .7, h: .7, col: [1, .84, .62], lamp: 0, raw: { who: o.id } }); });
    });
    meta.meets.set(p, L);
  }
  // ── 漂流瓶：一份報告一個 ──
  [...(life.reports || [])].sort((a, b) => b.d.localeCompare(a.d)).forEach((r, n) => {
    const side = [-.62, .30, -.10, .74, -.86, .08, .52, -.36][n % 8], v = 3 + n * (tall ? 3.0 : 2.7), wide = (tall ? 4.6 : 9) + v * (tall ? .16 : .42), [x, z] = SHORE.at(side * wide, v);
    meta.bottles.push(add({ place: 'reports', id: r.id, wk: 'jar', text: cut(r.t.replace(/\d{4}-(\d\d)-(\d\d)/g, (_, m, d) => `${+m}/${+d}`), 16), full: r.t, x, z, y: 0, h: .8, lift: 1.95, col: WHITE, lamp: 0, d: r.d, raw: r, seed: hashStr(r.id) }));
  });
  // ── 年輪：外圈是今年，越裡面越早；每一天離圓圈多遠＝那天比整年平均好多少 ──
  const Y = [...(life.years || [])].sort((a, b) => b.y - a.y);
  Y.forEach((y, n) => {
    const R = 21 - n * (Y.length > 4 ? 16 / Y.length : 5), P = (a, r) => { const q = -Math.PI / 2 + a * Math.PI * 2; return [RING_C[0] - Math.cos(q) * r, RING_C[1] - Math.sin(q) * r]; };
    const r = { y, R, P, days: y.daily.map((v, i) => (v === null ? null : [...P(i / y.daily.length, R + clamp((v - y.avg) * .085, -1.9, 1.9)), clamp((v - 55) / 35, 0, 1)])) }; meta.rings.push(r);
    const [lx, lz] = P(.5, n ? R : R - 2.2);
    r.sign = add({ place: 'year', id: String(y.y), wk: 'ring', text: `${y.y}　${Math.round(y.avg)}`, full: `${y.y} 年`, x: lx, z: lz, y: .1, h: n ? 1.2 : 1.8, col: GOLD, lamp: 0, raw: y, R });
    if (n) return;
    y.months.forEach((m, i) => { if (m === null) return; const [x, z] = P((i + .5) / 12, R + 4.4); add({ place: 'year', id: `${y.y}-${String(i + 1).padStart(2, '0')}`, wk: 'month', mi: i, text: `${i + 1} 月　${Math.round(m)}`, full: `${y.y} 年 ${i + 1} 月`, x, z, y: .1, h: 1.35, col: m >= y.avg ? GOLD : [.76, .86, .96], lamp: 0, raw: { v: m, y, m: i, past: Y.map((o) => [o.y, o.months[i]]).filter((o) => o[1] !== null && o[1] !== undefined) }, R }); });
  });
  // ── 目標＝日蝕：一件事是一道日冕。往目標走的射得長，沒靠近的短，往別處去的在光環上缺一口；左邊久以前、右邊最近 ──
  (life.way || []).forEach((g) => {
    if (!tall) add({ place: 'sun', id: `${g.code}/core`, sign: true, wk: 'core', code: g.code, text: cut(g.t, 14), full: g.t, x: 0, z: 0, y: 0, h: 2.35, col: [.86, .70, .52], lamp: 0, raw: {} });
    const L = [...g.ev].sort((a, b) => b.d.localeCompare(a.d)).slice(0, FLARES), n = L.length;
    L.forEach((e, i) => {
      const th = (n < 2 ? 90 : -22 + 224 * i / (n - 1)) * G, day = `${+e.d.slice(5, 7)}/${+e.d.slice(8)}`;
      meta.way.push(add({ place: 'sun', id: `${g.code}/${e.id}`, wk: 'way', code: g.code, i, th, len: { to: 1.15, side: .34, away: 0 }[e.way], text: tall ? day : `${day}　${cut(e.t, 11)}`, full: e.t, x: 0, z: 0, y: 0, h: 2.9, col: e.way === 'to' ? [1, .92, .74] : e.way === 'away' ? [1, .62, .46] : [.84, .90, 1], lamp: 0, d: e.d, raw: { ...e, g } }));
    });
  });
  // 其他目標是日蝕旁邊的小月亮：走到了＝完整的光環，先放著＝虛線，放下了＝暗的；空心那顆等你寫下新的
  if (life.way) { const act = (life.way || []).length, M = [...(life.goalsPast || [])].slice(0, act < 3 ? 3 : 4); if (act < 3) M.push({ code: 'new', t: '寫下新目標', status: 'new' }); meta.moons = M.map((g, i) => add({ place: 'sun', id: `moon-${g.code}`, wk: 'moon', i, text: cut(g.t, tall ? 6 : 7), full: g.t, x: 0, z: 0, y: 0, h: 2.5, col: { done: GOLD, paused: PALE, dropped: [.52, .54, .60], new: CYAN }[g.status], lamp: 0, raw: g })); meta.tall = tall; }
  return T.length ? meta : null;
}

/** 前後兩件的開頭一模一樣時，從不一樣的地方寫起（不然一整排看起來都是同一件） */
export function tellApart(t, ...near) {
  let n = 0; for (const o of near) { if (!o || o === t) continue; let i = 0; while (i < t.length && t[i] === o[i]) i++; n = Math.max(n, i); }
  return n >= 8 && t.length - n >= 3 ? `…${t.slice(n)}` : t;
}
/** 背景抓到的東西併進手上這份生活資料 */
export function joinThings(life, x) {
  for (const k of ['uses', 'cases', 'reports', 'years', 'way', 'goalsPast']) life[k] = x[k];
  const have = new Set((x.cases || []).map((c) => c.id)), stars = new Set(life.stars.map((s) => s.id));
  for (const c of x.cases || []) c.stars = c.stars.filter((id) => stars.has(id));
  for (const s of life.stars) { s.know = x.know?.[s.id]; s.cases = (s.know?.cases || []).filter((c) => have.has(c)); }
  for (const p of life.people) p.meet = x.meet?.[p.id];
}

/** 這一樣現在要不要出現字 */
export function wakeShows(t, w) {
  if (t.place === 'uses') return usesShow(t, w);
  const sel = w.sel, own = sel?.owner || sel;
  if (t.place === 'stars' && own?.star && (w.view === 'chart' || t.wk === 'node' || t.wk === 'cword')) return w.view === 'chart' && t.owner === own && (t.wk === 'node' || t.wk === 'cword') ? 1 : w.view === 'chart' ? 0 : t === own ? 1 : 0; // 看流程時，星星自己讓開
  if (t.place === 'stars') { if (!own?.star || !w.wake?.meta.knows.has(own)) return t.wk ? 0 : 1; return t === own || t.owner === own ? 1 : 0; }
  if (t.place === 'people') { if (!own || own.place !== 'people' || !w.wake?.meta.meets.has(own)) return t.wk ? 0 : 1; if (t.wk === 'mate') return t.of === sel || t.of === w.hot || t === w.hot ? 1 : 0; return t === own || t.owner === own ? 1 : 0; }
  if (t.place === 'cases') {
    if (own?.wk === 'case') return t.owner === own && (t.wk !== 'ev' || Math.abs(t.i - (sel.wk === 'ev' ? Math.max(4, sel.i) : 4)) < 5) ? 1 : 0;
    if (t.wk === 'tick') return .8;
    return t.wk === 'case' && ((w.wakeFilter || 'all') === 'all' || stateOf(t) === w.wakeFilter) ? 1 : 0;
  }
  if (t.place === 'reports') return sel ? +(t === sel) : (w.wakeFilter || 'all') === 'all' || t.raw.proj === w.wakeFilter ? 1 : 0;
  if (t.wk === 'moon') return 1;
  if (t.place === 'sun') return t.wk && t.code === w.goalCode ? 1 : t.wk ? 0 : 1;
  if (t.place === 'year') return !sel || t === sel || (sel.wk === 'month' && t.wk === 'ring') || t.wk === 'month' ? 1 : 0;
  return 1;
}
export const stateOf = (t) => (t.raw.state === 'again' ? 'moving' : t.raw.state);

/** 看某一件時站哪裡 */
export function wakeCamera(t, wide, view) {
  const o = t.owner || t;
  if (t.place === 'uses') return usesCamera(t, wide);
  if (view === 'chart') { const d = [o.x - EYE[0], o.y - EYE[1], o.z - EYE[2]], l = Math.hypot(...d); return lookCam(EYE, Math.atan2(-d[0], -d[2]) / G - (wide ? 9.5 : 0), Math.asin(d[1] / l) / G - (wide ? 3 : 8.5), 60); }
  if (t.place === 'cases') { const [x, z] = t.wk === 'ev' ? t.open : o.home, e = t.wk === 'ev'; const F = FLEET, u = wide ? (e ? 5.5 : 6.4) : 1.6, v = wide ? (e ? 5 : 8) : 5; return { yaw: F.yaw, pitch: wide ? 19 : 23, dist: wide ? 24 : 30, target: [x + F.r[0] * u + F.f[0] * v, wide ? 1.2 : -3.6, z + F.r[1] * u + F.f[1] * v] }; }
  if (t.place === 'people') { const F = frame([t.x, t.z], 32), [x, z] = F.at(wide ? 5.6 : 0, wide ? 7 : 5); return { yaw: 32, pitch: wide ? 16 : 21, dist: wide ? 23 : 33, target: [x, wide ? 1.2 : -2.6, z] }; }
  if (t.place === 'stars') { const d = [o.x - EYE[0], o.y - EYE[1], o.z - EYE[2]], l = Math.hypot(...d), e = d.map((v, i) => EYE[i] + v / l * 118); return lookCam(e, Math.atan2(-d[0], -d[2]) / G - (wide ? 11 : 0), Math.asin(d[1] / l) / G - (wide ? .4 : 5.2), 60); }
  if (t.place === 'reports') { const [x, z] = SHORE.at(0, 0), u = wide ? 2.5 : 0; void x; void z; return { yaw: SHORE.yaw, pitch: wide ? 9 : 15, dist: wide ? 9.5 : 12.5, target: [t.x + SHORE.r[0] * u, wide ? 1.1 : -1.7, t.z + SHORE.r[1] * u] }; }
  if (t.place === 'year') { const m = t.wk === 'month', k = wide ? 9 : 0; return m ? { yaw: 180, pitch: wide ? 36 : 48, dist: wide ? 40 : 58, target: [(t.x * .6 + RING_C[0] * .4) - k, 0, (t.z * .6 + RING_C[1] * .4) - (wide ? 0 : 13)] } : { yaw: 180, pitch: wide ? 46 : 58, dist: wide ? 60 : 92, target: [RING_C[0] - (wide ? 15 : 0), 0, RING_C[1] - (wide ? 0 : 17)] }; }
  if (t.place === 'sun') return wide ? lookCam(EYE, -22.6, 7.0, 60) : lookCam(EYE, -31.8, 1.6, 60);
  return null;
}

export class Wake {
  constructor(gl, meta, common) {
    this.gl = gl; this.meta = meta; this.k = new Map(); this.pen = new Threads(gl, null, null, null); this.uses = new Uses(meta.uses); if (meta.bottles.length) this._bottles(common);
  }
  /** 日蝕放大成主角，每件事的名字貼在自己那道光的外側 */
  _sun(w, still) {
    const s = w.s, on = w.place === 'sun' && (this.meta.way.length || this.meta.moons?.length), R1 = on ? (s.aspect < .75 ? .105 : .14) : .078, go = on ? 1 : 0; let busy = false;
    s.sunR = (s.sunR ?? .078) + (R1 - (s.sunR ?? .078)) * (still ? 1 : .07); s.sunK = (s.sunK ?? 0) + (go - (s.sunK ?? 0)) * (still ? 1 : .07);
    if (Math.abs(R1 - s.sunR) < 2e-4) s.sunR = R1; else busy = true; if (Math.abs(go - s.sunK) < .004) s.sunK = go; else busy = true;
    if (!on) return busy;
    const R = s.sunR, F = (s.flares ||= new Float32Array(FLARES * 4)), L = this.meta.way.filter((q) => q.code === w.goalCode); s.flareN = L.length;
    for (const q of L) {
      const c = Math.cos(q.th), n = Math.sin(q.th), k = 1.18 + q.len * .40, hs = q.hs || q.h, hw = (q.asp || 6) * hs * .5 / FAR / R, hh = hs / FAR / R;
      [q.x, q.y, q.z] = onSun(s.eye, R, c * k + Math.sign(c) * Math.min(1, Math.abs(c) * 1.7) * hw, n * k - hh * (.5 - .5 * Math.max(0, n)));
      const up = Math.max(q.hw || 0, w.sel === q ? 1 : 0), was = F[q.i * 4 + 2]; F[q.i * 4] = q.th; F[q.i * 4 + 1] = q.len; F[q.i * 4 + 2] = was + (up - was) * (still ? 1 : .14); F[q.i * 4 + 3] = w.sel && w.sel !== q ? .55 : 1;
      if (Math.abs(up - was) > .01) busy = true;
    }
    const T = this.meta.tall, n = this.meta.moons?.length || 0; (this.meta.moons || []).forEach((q, i) => { const X = T ? (i - (n - 1) / 2) * .98 : i % 2 ? -2.2 : -3.15, Y = T ? 2.3 : 1.86 - (i >> 1) * .66; q.c = [X, Y]; [q.x, q.y, q.z] = onSun(s.eye, R, X, Y - .42); });
    for (const q of this.meta.things) if (q.wk === 'core') [q.x, q.y, q.z] = onSun(s.eye, R, 0, -.10);
    return busy;
  }
  /** 每件案子展開到哪：0＝在自己的航道上，1＝整條往前攤開 */
  tick(w, still) {
    let busy = this._sun(w, still); busy = this.uses.tick(w, still) || busy; const own = w.place === 'cases' ? (w.sel?.owner || w.sel) : null;
    const f = w.wakeFilter || 'all'; if (w.place === 'cases' && f !== this._laid) { this._laid = f; this.meta.lay((c) => f === 'all' || stateOf(c) === f); this.k.clear(); busy = true; }
    if (w.place === 'cases') for (const c of this.meta.cases) { // 名字寫在船的右邊，不壓在後面那艘身上
      const hs = c.hs || c.h, off = own === c ? 0 : (c.asp || 6) * hs * .5 + (c.raw.state === 'closed' ? .9 : 1.7);
      c.x = c.home[0] + w.s.basis[0][0] * off; c.z = c.home[1] + w.s.basis[0][2] * off;
    }
    for (const c of this.meta.cases) {
      const go = own === c ? 1 : 0; let k = this.k.get(c) || 0; if (k === go) continue;
      k += (go - k) * (still ? 1 : .09); if (Math.abs(go - k) < .004) k = go; else busy = true; this.k.set(c, k);
      const e = k * k * (3 - 2 * k); for (const q of c.ev) { q.x = q.home[0] + (q.open[0] - q.home[0]) * e; q.z = q.home[1] + (q.open[1] - q.home[1]) * e; }
    }
    this.fade = (this.fade ?? 0) + ((own ? 1 : 0) - (this.fade ?? 0)) * (still ? 1 : .09); return busy;
  }
  draw(s, t, w) {
    const V = [], px = s.dpr || 1, seg = (a, b, c, al, wd = 1.5, dash = 0) => { if (al > .008) V.push(a[0], a[1], a[2], wd * px, b[0], b[1], b[2], dash, c[0], c[1], c[2], al); };
    const circle = (c, r, col, al, wd, N = 30) => { let p = null; for (let i = 0; i <= N; i++) { const g = i / N * 6.2832, q = [c[0] + Math.cos(g) * r, .06, c[1] + Math.sin(g) * r]; if (p) seg(p, q, col, al, wd); p = q; } };
    const sel = w.sel, own = sel?.owner || sel, M = this.meta; if (w.flow?.on) { if (w.place === 'cases') this._ships(s, t, w); return; }
    if (w.place === 'uses') this.uses.draw(seg, s, w); else if (!w.place && s.arch && this.uses.L.length) this.uses.isles(seg, w);
    if (w.place === 'cases') {
      for (const c of M.cases) {
        const on = own === c, hot = w.hot === c || w.hot?.owner === c, f = w.wakeFilter || 'all', out = f !== 'all' && stateOf(c) !== f, st = c.raw.state;
        const a = (on ? .9 : hot ? .85 : st === 'cold' ? .26 : st === 'closed' ? .34 : .50) * (own && !on ? .05 : 1) * (out && !on ? .12 : 1), col = st === 'cold' ? PALE : GOLD;
        const X = c.home[0], Z = c.home[1]; let p = [X, .06, Z]; for (const q of c.ev) { const n = [q.x, .06, q.z], N = 6; let l = p; for (let i = 1; i <= N; i++) { const u = i / N, m = [p[0] + (n[0] - p[0]) * u, .06, p[2] + (n[2] - p[2]) * u]; m[2] += Math.sin(u * Math.PI) * .35 * (q.i % 2 ? 1 : -1); seg(l, m, col, a * (1 - q.i * .035), on || hot ? 2.4 : 1.6); l = m; } p = n; }
        if (st === 'closed') circle([X, Z], .62, GOLD, a * 1.5, 1.8);
        if (on) { // 用到的做法照著它、影響到的那座山
          for (const q of c.used) seg([q.x, q.y - .2, q.z], [X, 1.6, Z], CYAN, .34, 1.4);
          for (const q of c.who) seg([q.x, .25, q.z], [X, .25, Z], [1, .66, .36], .26, 1.2);
          const src = sel.wk === 'ev' ? [sel] : c.ev.slice(0, 9), done = new Set();
          for (const e of src) for (const d of e.raw.dims || []) { const m = w.byKey.get(`dims/${d}`); if (!m || (sel.wk !== 'ev' && done.has(d))) continue; done.add(d); const top = [m.x, m.y - 2, m.z], b = [e.x, .3, e.z]; let l = b; for (let i = 1; i <= 26; i++) { const u = i / 26, q = b.map((v, n) => v + (top[n] - v) * u); q[1] += Math.sin(u * Math.PI) * 26; seg(l, q, m.col, (sel.wk === 'ev' ? .62 : .34) * (.35 + .65 * Math.abs(u - .5) * 2), 1.7); l = q; } }
        }
      }
      if (!own) for (const a of [0, 30, 90, 180, 365]) { const e = Math.min(78, M.cases.length * 5.2), p = FLEET.at(uOf(a, -3), -3), q = FLEET.at(uOf(a, e), e); seg([p[0], .05, p[1]], [q[0], .05, q[1]], [.5, .68, .86], a ? .10 : .24, 1.2, a ? 1 : 0); }
    }
    const chart = w.place === 'stars' && w.view === 'chart' ? M.charts?.get(own) : null;
    if (chart) for (const l of chart.bands) seg(l[0], l[1], [1, .78, .50], .10, 1.1, 1);
    if (chart) for (const e of chart.edges) {
      const a = chart.by.get(e.from), b = chart.by.get(e.to); if (!a || !b) continue; const on = sel === a || sel === b || w.hot === a || w.hot === b, A = [a.x, a.y - 1.6, a.z], B = [b.x, b.y - 1.6, b.z], bow = e.back ? -9 : 0; let l = A;
      for (let i = 1; i <= 16; i++) { const u = i / 16, n = A.map((v, j) => v + (B[j] - v) * u); n[1] += Math.sin(u * Math.PI) * bow; seg(l, n, e.back ? EMBER : GOLD, (on ? .95 : sel?.wk === 'node' ? .22 : .5) * (.55 + .45 * u), on ? 2.6 : 1.9, e.back ? 1 : 0); l = n; }
    }
    const parts = w.place === 'stars' && own?.star && !w.view ? M.knows.get(own) : null;
    if (parts) {
      const P = (q) => [q.x, q.y - 1.6, q.z], S = parts.filter((q) => q.kind === 'step'), C = { step: GOLD, pit: EMBER, ask: [.62, .70, 1], judge: GOLD, law: CYAN };
      for (let i = 1; i < S.length; i++) seg(P(S[i - 1]), P(S[i]), GOLD, sel === S[i] || sel === S[i - 1] ? .95 : .62, 2);
      for (const q of parts) if (q.kind !== 'step' || q === S[0]) seg(P(own), P(q), C[q.kind], sel === q || w.hot === q ? .9 : sel.wk ? .16 : .30, 1.4, q.kind === 'ask' ? 1 : 0);
    }
    const meets = w.place === 'people' ? M.meets.get(own) : null;
    if (meets) {
      let p = [own.x, .5, own.z]; for (const q of meets) { const n = [q.x, .08, q.z], thin = clamp(1 - q.gap / 60, .25, 1); seg(p, n, [1, .74, .46], .18 + .5 * thin, 1 + 1.6 * thin, q.gap > 45 ? 1 : 0); p = n; }
      for (const q of meets) for (const o of q.mates) seg([q.x, .1, q.z], [o.x, .35, o.z], [1, .72, .42], sel === q || w.hot === q ? .7 : .20, 1.1);
    }
    if (w.place === 'sun') for (const q of M.moons || []) if (q.c) { const R = s.sunR, st = q.raw.status, r = .19 + (q.hw || 0) * .03, on = sel === q || w.hot === q; let p = null; for (let i = 0; i <= 36; i++) { const a = i / 36 * 6.2832, n = onSun(s.eye, R, q.c[0] + Math.cos(a) * r, q.c[1] + Math.sin(a) * r); if (p && !((st === 'paused' || st === 'new') && i % 3 === 0)) seg(p, n, q.col, (st === 'done' ? .95 : st === 'dropped' ? .32 : .6) + (on ? .3 : 0), st === 'done' ? 2.8 : 1.6); p = n; } }
    if (w.place === 'year') {
      const hot = w.hot?.place === 'year' ? w.hot : sel, m = sel?.wk === 'month' ? sel : w.hot?.wk === 'month' ? w.hot : null;
      M.rings.forEach((r, n) => { const on = hot?.raw === r.y, N = 90; let p = null; for (let i = 0; i <= N; i++) { const [x, z] = r.P(i / N, r.R), q = [x, .05, z]; if (p) seg(p, q, [.56, .72, .90], on ? .5 : .20, 1.1); p = q; } });
      if (m && M.rings.length) { const a = (m.mi + .5) / 12, i = M.rings[M.rings.length - 1], A = i.P(a, Math.max(1.5, i.R - 2)), B = M.rings[0].P(a, M.rings[0].R + 3.2); seg([A[0], .08, A[1]], [B[0], .08, B[1]], GOLD, .6, 1.8); for (const d of [m.mi / 12, (m.mi + 1) / 12]) { const C = i.P(d, Math.max(1.5, i.R - 2)), E = M.rings[0].P(d, M.rings[0].R + 2.4); seg([C[0], .06, C[1]], [E[0], .06, E[1]], [.7, .8, .9], .22, 1.1); } }
    }
    this.pen.flush(s, t, V);
    if (w.place === 'cases' || w.place === 'uses') this._ships(s, t, w);
    if (w.place === 'reports') this._drawBottles(s, t, w);
  }
  /** 船沿用群島那艘帆船 */
  _ships(s, t, w) {
    if (!s.vaoShip) return; const gl = this.gl, B = [], own = w.sel?.owner || w.sel, still = s.reducedMotion, yaw = Math.atan2(FLEET.r[0] * .9 + FLEET.f[0] * .43, FLEET.r[1] * .9 + FLEET.f[1] * .43);
    if (w.place === 'uses') this.uses.ships(B, w, t, still); else this.meta.cases.forEach((c, i) => {
      if (c.raw.state === 'closed') return; const f = w.wakeFilter || 'all', on = own === c, hide = own && !on ? 1 - this.fade : 1; if (hide < .03) return;
      const cold = c.raw.state === 'cold', dim = f !== 'all' && stateOf(c) !== f && !on;
      B.push(c.home[0], .03 + (still ? 0 : Math.sin(t * 1.7 + i) * .03), c.home[1], yaw, still ? 0 : Math.sin(t * 1.2 + i) * .04, still ? 0 : Math.cos(t * 1.4 + i * 2) * .04, (cold ? 1.25 : 1.6) * hide + c.hw * .15, cold || dim ? .12 : 1, on ? 1 : 0, dim ? -.8 : cold ? -.35 : c.hw);
    });
    const n = B.length / 10; if (!n) return;
    gl.useProgram(s.pShip.p); gl.uniformMatrix4fv(s.pShip.u('u_VP'), false, s.VP); gl.uniform3fv(s.pShip.u('u_cam'), s.eye); gl.uniform1f(s.pShip.u('u_t'), t);
    gl.enable(gl.DEPTH_TEST); gl.bindVertexArray(s.vaoShip); gl.bindBuffer(gl.ARRAY_BUFFER, s.bufShipInst); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(B), gl.DYNAMIC_DRAW); gl.drawElementsInstanced(gl.TRIANGLES, s.shipIdxCount, gl.UNSIGNED_SHORT, 0, n); gl.bindVertexArray(null);
  }
  lights(pts, t, s, w) {
    const M = this.meta, still = s.reducedMotion, sel = w.sel, own = sel?.owner || sel, up = (q) => (q.hw || 0) + (sel === q ? 1 : 0); if (w.flow?.on) return;
    if (w.place === 'uses') return this.uses.lights(pts, t, s, w); if (!w.place && s.arch && this.uses.L.length) return this.uses.isleLights(pts, t, s, w);
    if (w.place === 'cases') for (const c of M.cases) {
      const on = own === c, st = c.raw.state, f = w.wakeFilter || 'all', m = (own && !on ? .04 : 1) * (f !== 'all' && stateOf(c) !== f && !on ? .15 : 1);
      if (st !== 'closed') pts.push(c.home[0], .7, c.home[1], st === 'cold' ? 14 : 34, 1, .80, .50, (st === 'cold' ? .30 : .85) * m);
      for (const q of c.ev) { const a = (on ? .95 : st === 'cold' ? .34 : .62) * m, dim = on && q.raw.dims?.[0] ? w.byKey.get(`dims/${q.raw.dims[0]}`)?.col : null, k = q.judged ? CYAN : dim || (st === 'cold' ? PALE : [1, .82, .54]); pts.push(q.x, .12, q.z, (on ? 24 : 13) * (q.judged ? 1.6 : 1) + up(q) * 16, k[0], k[1], k[2], Math.min(1, a + up(q) * .3)); }
      if (on) { for (const q of c.who) { const y = .45 + (still ? 0 : Math.sin(t * .8 + q.x * 3) * .05); pts.push(q.x, y, q.z, 40 + up(q) * 14, 1, .72, .36, .9, q.x, y, q.z, 72, 1, .5, .18, .28); } for (const q of c.used) pts.push(q.x, q.y - .25, q.z, 34 + up(q) * 16, .72, .90, 1, .95); }
    }
    const chart = w.place === 'stars' && w.view === 'chart' ? M.charts?.get(own) : null;
    if (chart) { for (const q of chart.by.values()) { const c = q.raw.pitfall ? EMBER : q.raw.unknown ? [.66, .74, 1] : [1, .90, .68], z = (q.raw.shape === 'decision' ? 150 : 110) + up(q) * 80; pts.push(q.x, q.y - 1.6, q.z, z, c[0], c[1], c[2], .9); if (q.raw.shape === 'decision') pts.push(q.x + 1.6, q.y - 1.6, q.z, 90, 1, .84, .5, .8); }
      if (!still) for (const e of chart.edges) { const a = chart.by.get(e.from), b = chart.by.get(e.to); if (!a || !b || e.back) continue; const u = (t * .22 + a.no * .13) % 1; pts.push(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - 1.6, a.z + (b.z - a.z) * u, 60, 1, .92, .7, .8 * Math.sin(u * Math.PI)); } }
    const parts = w.place === 'stars' && own?.star && !w.view ? M.knows.get(own) : null;
    if (parts) for (const q of parts) { const c = { step: [1, .92, .74], pit: EMBER, ask: [.66, .74, 1], judge: GOLD, law: CYAN }[q.kind], tw = still ? 1 : .86 + .14 * Math.sin(t * 1.2 + q.x); pts.push(q.x, q.y - 1.6, q.z, ((q.kind === 'step' ? 130 : q.kind === 'ask' ? 66 : 96) + up(q) * 70) * tw, c[0], c[1], c[2], q.kind === 'ask' ? .5 : .85); }
    const meets = w.place === 'people' ? M.meets.get(own) : null;
    if (meets) for (const q of meets) for (const o of q.mates) { const on = sel === q || w.hot === q || w.hot === o; pts.push(o.x, .4, o.z, on ? 36 : 20, 1, .72, .36, on ? .95 : .55); }
    if (meets) for (const q of meets) pts.push(q.x, .12, q.z, 26 + up(q) * 18 + q.others.length * 5, 1, .78, .48, .85);
    if (w.place === 'sun') for (const q of M.moons || []) if (q.c && q.raw.status === 'done') { const p = onSun(s.eye, s.sunR, q.c[0], q.c[1]); pts.push(p[0], p[1], p[2], 190 + up(q) * 60, 1, .74, .42, .32); }
    if (w.place === 'year') { const m = sel?.wk === 'month' ? sel.mi : w.hot?.wk === 'month' ? w.hot.mi : -1; M.rings.forEach((r, n) => { const L = r.days.length; r.days.forEach((d, i) => { if (!d) return; const on = m >= 0 ? (Math.floor(i / L * 12) === m ? 1.25 : .3) : 1, f = still ? 1 : .85 + .15 * Math.sin(t * .9 + i * .7); pts.push(d[0], .1, d[1], (n ? 15 : 19) + d[2] * 17, .62 + d[2] * .38, .74 + d[2] * .10, .96 - d[2] * .44, Math.min(1, (.22 + d[2] * .74) * (n ? .72 : 1) * on * f)); }); }); }
    if (w.place === 'reports') for (const b of M.bottles) { const f = w.wakeFilter || 'all', m = f !== 'all' && b.raw.proj !== f ? .15 : 1; pts.push(b.x, .35, b.z, 70 + up(b) * 40, 1, .62, .28, (.20 + up(b) * .22) * m); }
  }
  _bottles(common) {
    const gl = this.gl, sh = (k, src) => { const o = gl.createShader(k); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }, p = this.pB = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec4 a_p; layout(location=1) in vec4 a_k; // xyz、大小；種子、亮、淡、—
      uniform mat4 u_VP; uniform vec3 u_r; uniform float u_t, u_mir; out vec2 q; out vec3 k; out float v_y;
      void main(){ vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.; q = c * vec2(.62, 1.15);
        float a = .34 * (a_k.x > .5 ? 1. : -1.) * (.55 + a_k.x * .6) + sin(u_t * .9 + a_k.x * 40.) * .09, y = .50 + sin(u_t * 1.1 + a_k.x * 30.) * .06; vec2 l = mat2(cos(a), sin(a), -sin(a), cos(a)) * q; l.y += y;
        v_y = l.y; k = a_k.xyz; vec3 w = a_p.xyz + u_r * l.x * a_p.w + vec3(0., l.y * a_p.w * (u_mir > .5 ? -1. : 1.), 0.); gl_Position = u_VP * vec4(w, 1.); }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in vec2 q; in vec3 k; in float v_y; uniform float u_mir, u_t; out vec4 o;
      float box(vec2 p, vec2 b, float r){ vec2 d = abs(p) - b + r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r; }
      float smin(float a, float b, float s){ float h = clamp(.5 + .5 * (b - a) / s, 0., 1.); return mix(b, a, h) - s * h * (1. - h); }
      void main(){
        vec2 p = q; if (u_mir > .5) p.x += sin(v_y * 14. + u_t * 2.) * .05;
        float g = smin(box(p - vec2(0., -.30), vec2(.34, .56), .16), box(p - vec2(0., .50), vec2(.105, .34), .05), .20); g = min(g, box(p - vec2(0., .80), vec2(.145, .045), .04));
        float cork = box(p - vec2(0., .93), vec2(.085, .10), .03), e = fwidth(g) + .004, in_ = smoothstep(e, -e, g);
        float rim = smoothstep(.085, .0, abs(g + .035)) * in_, hl = smoothstep(.05, .0, abs(p.x + .20)) * smoothstep(.42, .1, abs(p.y + .28)) * in_;
        vec2 r = mat2(.96, .28, -.28, .96) * (p - vec2(.02, -.34)); float pap = smoothstep(.02, -.01, box(r, vec2(.135, .37), .05)), fold = .78 + .22 * sin(r.x * 46.), band = smoothstep(.045, .03, abs(r.y));
        vec3 paper = mix(vec3(1., .86, .60) * fold, vec3(.80, .26, .16), band) * (.62 + .5 * k.y), glass = vec3(.10, .26, .26) * .55;
        vec3 c = mix(glass, paper, pap * .94) * in_ + vec3(.55, .82, .80) * rim * .62 + vec3(1.) * hl * .34; float a = max(in_ * (.40 + pap * .55), rim * .7);
        float ck = smoothstep(.02, -.01, cork); c = mix(c, vec3(.52, .36, .22) * (.8 + .4 * k.y), ck); a = max(a, ck);
        c += vec3(1., .66, .32) * exp(-dot(p - vec2(0., -.32), p - vec2(0., -.32)) * 7.) * .20 * in_ * (1. + k.y);
        if (u_mir > .5) { float f = .30 * exp(-v_y * 1.5) * step(0., v_y); c *= f; a *= f; }
        else { float wet = smoothstep(.05, -.10, v_y); c = mix(c, c * vec3(.22, .42, .55), wet); a *= 1. - smoothstep(-.02, -.42, v_y) * .9; c += vec3(.8, .9, .95) * smoothstep(.035, 0., abs(v_y)) * smoothstep(.10, -.05, g) * .30; }
        c *= k.z; a *= k.z; if (a < .01) discard; o = vec4(c, a); }`));
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const L = {}; this.uB = (n) => (L[n] ??= gl.getUniformLocation(p, n)); this.vB = gl.createVertexArray(); this.bB = gl.createBuffer(); gl.bindVertexArray(this.vB); gl.bindBuffer(gl.ARRAY_BUFFER, this.bB);
    [0, 1].forEach((i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(i, 1); }); gl.bindVertexArray(null); void common;
  }
  _drawBottles(s, t, w) {
    if (!this.pB) return; const gl = this.gl, f = w.wakeFilter || 'all', e = s.eye, L = [...this.meta.bottles].sort((a, b) => Math.hypot(b.x - e[0], b.z - e[2]) - Math.hypot(a.x - e[0], a.z - e[2])), D = [];
    for (const b of L) D.push(b.x, 0, b.z, 1.15 + b.hw * .12, b.seed, Math.min(1, b.hw + (w.sel === b ? 1 : 0)), f !== 'all' && b.raw.proj !== f && w.sel !== b ? .22 : w.sel && w.sel !== b ? .45 : 1, 0);
    gl.useProgram(this.pB); gl.bindVertexArray(this.vB); gl.bindBuffer(gl.ARRAY_BUFFER, this.bB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.DYNAMIC_DRAW);
    gl.uniformMatrix4fv(this.uB('u_VP'), false, s.VP); gl.uniform3fv(this.uB('u_r'), s.basis[0]); gl.uniform1f(this.uB('u_t'), s.reducedMotion ? 0 : t);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const m of [1, 0]) { gl.uniform1f(this.uB('u_mir'), m); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, L.length); }
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  /** 點得到的範圍（字以外） */
  hit(t, w) {
    if (t.place === 'uses') return this.uses.hit(t, w);
    if (t.sx === undefined) return null; const r = (x, up, dn) => ({ left: t.sx - x, right: t.sx + x, top: t.sy - up, bottom: t.sy + dn });
    if (t.wk === 'case' && w.place === 'cases' && !(w.sel && (w.sel.owner || w.sel) !== t)) { const q = w.s.project(t.home[0], .1, t.home[1]); if (!q) return null; const wide = Math.max(14, 1.3 * t.pxPer); return { left: q.x - wide, right: q.x + wide, top: q.y - Math.max(18, 2.4 * t.pxPer), bottom: q.y + 10 }; }
    if (t.wk === 'jar' && w.place === 'reports') return r(.62 * t.pxPer, 1.7 * t.pxPer, .2 * t.pxPer);
    if (['ev', 'meet', 'part', 'node', 'who', 'used', 'mate'].includes(t.wk) && t.vis > .3) return r(13, 13, 13);
    if (t.wk === 'moon') return r(34, 74, 12);
    return t.wk === 'way' && t.vis > .3 ? r(14, 12, 12) : null;
  }
  dispose() { this.pen.dispose(); if (this.pB) { this.gl.deleteBuffer(this.bB); this.gl.deleteVertexArray(this.vB); this.gl.deleteProgram(this.pB); } }
}

// ── 浮字內容 ──
export function caseSummary(life) {
  const L = life.cases || [], n = (s) => L.filter((c) => c.state === s).length, a = n('again');
  return `船停在最後一次動的那天・${n('moving') + a} 件在動、${n('cold')} 件停很久、${n('closed')} 件結案`;
}
