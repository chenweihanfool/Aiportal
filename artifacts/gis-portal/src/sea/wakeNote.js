import { useNote, usesOfCase } from './uses.js';
import { WAY_KIND, WAY_ORDER, wayStops } from './ways.js';
// 東西與地方的浮字：一次只講一件，其餘的留在海上看得到。
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
const KIND = { step: '怎麼做', judge: '碰到這種情況', pit: '踩過的坑', law: '規定', ask: '還不知道' };
const STATE = { moving: '這陣子在動', again: '結案後又有動靜', cold: '停很久了', closed: '結案了' };

/** 說明裡最多列幾筆；再多就說還有幾件 */
const ALL = 40;
export function wakeNote(t, ctx) {
  if (t.place === 'uses') return useNote(t, ctx);
  const { esc, longDate, state, WORLD, LIFE, act, said, ARCH } = ctx;
  const r = t.raw, P = [], para = (x) => (x ? `<p>${esc(x)}</p>` : ''), row = (d, x, c = '') => `<p class="${c}"><span class="tn-d">${esc(d)}</span>${esc(x)}</p>`, few = state.mobile ? 3 : 5;
  let when = '', title = t.full;
  const name = (d) => WORLD?.byKey.get(`dims/${d}`)?.full || '', ago = (d) => Math.round((Date.parse(LIFE.now) - Date.parse(d)) / 864e5);
  if (t.wk === 'case') {
    const a = ago(r.last); when = `${STATE[r.state]}・${a ? `${a} 天前最後一次動` : '今天有動'}`;
    const ask = r.state === 'cold' || state.mindActed.has(`case:${r.id}`);
    P.push(['走到哪', para(r.now) + row(md(r.last), r.ev[0].t) + (ask ? act('case', r.id, '結案了', '還在跑') : '')]);
    if (r.who.length) P.push(['跟誰', r.who.slice(0, few).map((w) => row(`${w.n} 次`, w.id)).join('')]);
    const D = {}; for (const e of r.ev) for (const d of e.dims || []) (D[d] ||= []).push(e);
    if (Object.keys(D).some(name)) P.push(['影響到', Object.entries(D).filter(([d]) => name(d)).sort((x, y) => y[1].length - x[1].length).slice(0, few).map(([d, L]) => row(name(d), L[0].t)).join('')]);
    const U = usesOfCase(LIFE, r.id); if (U.list.length) P.push(['靠什麼判斷', U.list.map((u) => `<p>${esc(u.t)}</p>` + u.steps.filter((s) => s.case === r.id).slice(-3).map((s) => row(md(s.d), s.t)).join('')).join('') + (U.next.length ? '<div class="tn-cap">接下來還會用到</div>' + U.next.map(({ s }) => row(s.d ? md(s.d) : '', s.t)).join('') : '')]);
    P.push([`全部 ${r.n} 件`, r.ev.slice(0, ALL).map((e) => row(e.d.slice(0, 4) === LIFE.now.slice(0, 4) ? md(e.d) : e.d.slice(2).replace(/-0?/g, '/'), e.t)).join('') + (r.n > ALL || r.undated ? `<div class="tn-cap">${[r.n > ALL ? `更早還有 ${r.n - ALL} 件` : '', r.undated ? `另有 ${r.undated} 件沒寫日期` : ''].filter(Boolean).join('、')}</div>` : '')]);
  } else if (t.wk === 'ev' || t.wk === 'meet') {
    when = [longDate(r.d), t.wk === 'ev' ? t.owner.full : r.case].filter(Boolean).join('・');
    const who = t.wk === 'ev' ? r.who : r.with; const L = (r.say || said(r.id)).split('\n').filter((x) => x && x !== r.t); P.push(['', L.map(para).join('') + (who?.length ? `<div class="tn-cap">${t.wk === 'ev' ? '一起的人' : '還有'}：${who.map(esc).join('、')}</div>` : '') + (r.dims?.some(name) ? `<div class="tn-cap">影響到：${r.dims.map(name).filter(Boolean).map(esc).join('、')}</div>` : '')]);
  } else if (t.wk === 'who') {
    const c = t.owner.raw; when = t.owner.full; P.push(['', `<p>一起做過 ${r.n} 件</p>` + c.ev.filter((e) => e.who.includes(r.id)).slice(0, few).map((e) => row(md(e.d), e.t)).join('')]);
  } else if (t.wk === 'used') {
    const s = WORLD?.byKey.get(`stars/${r.star}`); when = `${t.owner.full}用到的做法`; P.push(['', para(s?.raw.one || s?.raw.w)]);
  } else if (t.wk === 'node') {
    const C = t.owner.raw.know.chart, S = (r.src || []).map((k) => t.owner.raw.know.src?.[k - 1]).filter(Boolean), out = C.edges.filter((e) => e.from === r.id).map((e) => [e, C.nodes.find((n) => n.id === e.to)]);
    when = `${C.phases[r.phase]}・${C.lanes[r.lane]}`; P.push(['', (r.pitfall ? '<div class="tn-cap">這裡踩過坑</div>' : '') + para(r.sub) + out.map(([e, n]) => row(e.label || (e.back ? '退回' : '接著'), n.label)).join('') + (S.length ? `<div class="tn-cap">憑：${S.map((x) => esc(x.title)).join('、')}</div>` : '')]);
  } else if (t.star && state.view === 'chart') {
    const C = r.know.chart; when = `${C.nodes.length} 個步驟，${C.lanes.length} 種人一起做`; P.push(['', '<p>由左到右是先後，每一層是一種人。</p><div class="tn-cap">大一點的是要做決定的地方，紅的踩過坑，虛線是退回去重來</div>']);
  } else if (t.star) {
    const K = r.know.parts, bad = (p) => { const a = p.id && state.mindActed.get(`fact:${r.id}|${p.id}`); return a && 'v' in a ? a.v === 'no' : p.wrong; }, n = (k) => K.filter((p) => p.k === k).length; when = `累積 ${r.n} 份紀錄${r.u ? `・${longDate(r.u)}更新` : ''}`;
    P.push(['一句話', para(r.one || r.w) + `<div class="tn-cap">${[['step', '個步驟'], ['judge', '個判斷'], ['pit', '個坑'], ['ask', '件還不知道']].filter(([k]) => n(k)).map(([k, u]) => `${n(k)} ${u}`).join('・')}</div>`]);
    const G = wayStops(r, ARCH), part = (p) => row(WAY_KIND[p.k], p.now || p.t, bad(p) ? 'is-wrong' : ''), S = G.filter((g) => g.stop), all = G.find((g) => !g.stop);
    if (S.length) P.push(['照步驟', S.map((g) => `<div class="tn-cap">${esc(g.name)}</div>${g.parts.map(part).join('')}`).join('')]);
    if (all) P.push([S.length ? '整個業務都適用' : '內容', all.parts.map(part).join('')]);
    for (const m of r.know.more) P.push([m.t, m.say.map(para).join('')]);
  } else if (t.wk === 'wstop') {
    when = `${t.owner.full}・${r.parts.length} 句`; for (const k of WAY_ORDER) { const L = r.parts.filter((p) => p.k === k); if (L.length) P.push([WAY_KIND[k], L.map((p) => para(p.now || p.t)).join('')]); }
  } else if (t.place === 'people') {
    const b = t.bond, M = r.meet; when = b?.usual > 0 ? `平常約 ${b.usual} 天見一次，這次 ${b.days} 天` : `最近一次 ${longDate(r.last)}`;
    P.push(['最近', M.slice(0, few - 1).map((m) => row(md(m.d), m.t)).join('')]);
    const C = {}, W = {}; for (const m of M) { if (m.case) (C[m.case] ||= []).push(m); for (const w of m.with || []) W[w] = (W[w] || 0) + 1; }
    if (Object.keys(C).length) P.push(['一起辦過', Object.entries(C).slice(0, few).map(([c, L]) => row(`${L.length} 次`, c)).join('')]);
    if (Object.keys(W).length) P.push(['常常還有誰', Object.entries(W).sort((x, y) => y[1] - x[1]).slice(0, few).map(([w, n]) => row(`${n} 次`, w)).join('')]);
  } else if (t.wk === 'jar') { when = [longDate(r.d), r.proj].filter(Boolean).join('・'); P.push(['', para(r.say)]); } else if (t.wk === 'ring') {
    when = `平均 ${Math.round(r.avg)}・有紀錄的 ${r.n} 天`;
    P.push(['這一年', row(md(r.hi[0]), `最好的一天，${r.hi[1]} 分`) + row(md(r.lo[0]), `最低的一天，${r.lo[1]} 分`)]);
    if (r.dims.length) P.push(['六個面向', [...r.dims].sort((a, b) => b.v - a.v).map((d) => row(String(d.v), d.t)).join('')]);
    P.push(['去了哪', r.trips.map((x) => row(md(x[1]), `${x[0]}，${x[2]} 天`)).join('') + (r.food + r.spots ? `<div class="tn-cap">${[r.food ? `吃過 ${r.food} 家店` : '', r.spots ? `去過 ${r.spots} 個地方` : ''].filter(Boolean).join('、')}</div>` : r.trips.length ? '' : '<p>這一年還沒有記到出門的事。</p>')]);
  } else if (t.wk === 'month') {
    const y = r.y, d = r.v - y.avg; when = `平均 ${Math.round(r.v)}・比整年${Math.abs(d) < 1 ? '差不多' : `${d > 0 ? '高' : '低'} ${Math.round(Math.abs(d))}`}`;
    const T = y.trips.filter((x) => +x[1].slice(5, 7) === r.m + 1); P.push(['', (r.past.length > 1 ? `<div class="tn-cap">每年的 ${r.m + 1} 月</div>` : '') + r.past.map(([k, v]) => row(String(k), `${Math.round(v)}`)).join('') + T.map((x) => row(md(x[1]), `${x[0]}，${x[2]} 天`)).join('')]);
  } else if (t.wk === 'way') { when = `${longDate(r.d)}・${r.way === 'to' ? '往目標走' : '往別處去'}`; P.push(['', act('goalfact', `${t.code}|${r.id}`, '', '不是這樣')]); }
  const n = Math.max(0, Math.min(P.length - 1, state.notePage?.key === t.key ? state.notePage.n : 0));
  const tabs = P.length > 1 ? `<div class="tn-tabs">${P.map((p, i) => `<button type="button" data-page="${i}"${i === n ? ' aria-current="true"' : ''}>${esc(p[0])}</button>`).join('')}</div>` : '';
  return `<div class="tn-when">${esc(when)}</div>${title ? `<h2>${esc(title)}</h2>` : ''}${tabs}${P[n]?.[1] || ''}`;
}

/** 沿著水流走：每一條都通到海上另一樣東西 */
export function wakeLinks(t, { link, links, WORLD, ARCH, goThing, goView, goCase, goSea, goIsle, findDayThing, LIFE }) {
  const r = t.raw, cutN = (s) => (s.length > 13 ? s.slice(0, 12) + '…' : s), go = (key, pre = '') => { const q = WORLD?.peek(key); if (q) link(`${pre}${cutN(q.full)} ›`, () => goThing(q), 'is-case'); };
  const day = (d) => { const q = findDayThing(d); if (q) link(`看 ${d.slice(5)} 那天 ›`, () => goThing(q), 'is-case'); };
  if (t.wk === 'case') { if (ARCH.shipByName.has(r.name)) link('走一遍它停過的島 ›', () => goCase(r.name, 0), 'is-case'); for (const s of r.stars) go(`stars/${s}`, '做法：'); }
  if (t.place === 'uses') for (const k of t.wk === 'use' ? innerWidth <= 768 ? [] : [...new Set([...r.steps, ...r.next].map((s) => s.stop).filter((k) => k && k !== r.steps[0].stop))] : [r.stop]) { const i = ARCH.islandByKey.get(k); if (i) link(`業務：${LIFE.stopName(k, (t.owner || t).raw.steps[0].stop, true)} ›`, () => goIsle(i.harbourId, i.stopId), 'is-case'); }
  if (t.place === 'uses') { const c = r.case && WORLD?.peek(`cases/${r.case}`); if (c) link(`那件案子：${cutN(c.full)} ›`, () => (r.ev ? goView(c, 'walk', r.ev) : goThing(c)), 'is-case'); if (r.d) day(r.d); if (r.star) go(`stars/${r.star}`, '寫在做法裡：'); }
  if (t.wk === 'case') for (const u of usesOfCase(LIFE, r.id).list.slice(0, 4)) link(`判斷：${u.s || u.t} ›`, () => goThing(WORLD.peek(`uses/${u.id}`)), 'is-case');
  if (t.wk === 'ev') { for (const { u, s } of usesOfCase(LIFE, t.owner.raw.id).by.get(r.id) || []) link(`這一步靠的是：${u.s || u.t} ›`, () => goThing(WORLD.find(`uses/${u.id}/${s.id}`)), 'is-case'); for (const w of r.who.slice(0, 5)) go(`people/${w}`, '人：'); day(r.d); }
  if (t.wk === 'who') go(`people/${r.id}`, '看你們的來往：');
  if (t.wk === 'used') go(`stars/${r.star}`, '打開這份做法：');
  if (t.wk === 'wstop' && r.stop) link(`到「${r.name}」這座島 ›`, () => goIsle(r.h, r.stop), 'is-case');
  if (t.wk === 'mate') go(`people/${r.who}`, '人：');
  if (t.star && r.know) for (const c of (r.cases || []).slice(0, 2)) go(`cases/${c}`, '用過它：');
  if (t.wk === 'meet') { if (r.case) { const k = `cases/${r.case}/${r.evId || r.id}`; go(WORLD?.peek(k) ? k : `cases/${r.case}`, '那趟船：'); } for (const w of (r.with || []).slice(0, 5)) go(`people/${w}`, '人：'); day(r.d); }
  if (t.wk === 'jar') { link('打開來讀 ›', () => goView(t, 'read')); day(r.d); }
  if (t.wk === 'ring') link(`看 ${r.y} 年的年報 ›`, () => goSea(`#time/year/${r.y}`), 'is-case');
  if (t.wk === 'month') link(`看 ${r.m + 1} 月的月報 ›`, () => goSea(`#time/month/${r.y.y}-${String(r.m + 1).padStart(2, '0')}`), 'is-case');
}
