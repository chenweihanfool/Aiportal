// 用文字看：海上每一處、每一件都讀得到。給不支援立體繪圖的裝置、螢幕閱讀器，和就是想安靜讀字的時候。
// 只看資料、不碰場景，所以沒有立體繪圖也走得通；連結一律是海上的網址。
import { ruleSay, spendSummary } from './cargo.js';
import { loadWith, spendLife } from './seaSpendData';
import { agoText, oilText, towerSay } from './tower.js';
import { isMonthDay, sameDays, sameDayText } from './sameDay';
import { SECTION, paras } from './views.js';
import { WAY_KIND, WAY_ORDER, wayStops } from './ways.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const enc = encodeURIComponent;
/** 日記裡附的圖：要登入才拿得到，所以取回來畫上去 */
const pic = (env, src) => { const c = el('canvas', 'tv-pic'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', '日記附的圖'); c.width = c.height = 1; env.loadPhoto(src).then((b) => { const k = Math.min(1, 1200 / Math.max(b.width, b.height)); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close?.(); }, () => c.replaceWith(el('div', 'flt-stat', '（這張圖讀不到）'))); return c; };
const SRC = { pdf: 'PDF', word: 'Word', excel: 'Excel', image: '圖片', text: '文字檔', diary: '日記', note: '筆記', event: '事件' };
const WAY = { done: '走到了', paused: '先放著', dropped: '放下了' };

/** 上面那排：每一處都到得了，也能找東西 */
export function textNav(places, here, onFind) {
  const nav = el('nav', 'tv-nav'); nav.setAttribute('aria-label', '海上的地方（文字版）');
  for (const [name, hash, id] of places) { const a = el('a', '', name); a.href = hash; if (id === here) a.setAttribute('aria-current', 'page'); nav.appendChild(a); }
  const f = el('form', 'tv-find'), i = el('input'); i.type = 'search'; i.placeholder = '找什麼？按 Enter'; i.setAttribute('aria-label', '找什麼'); i.autocomplete = 'off'; f.appendChild(i);
  f.addEventListener('submit', (e) => { e.preventDefault(); const q = i.value.trim(); if (q) { i.value = ''; i.blur(); onFind(q); } }); nav.appendChild(f); return nav;
}

/** 這個網址有自己的文字版就畫，回 true；沒有就交回去。redraw＝資料到了重畫 */
export function textFull(tv, route, { LIFE, ARCH, env, longDate, redraw, search, say }) {
  const { place, id, view } = route;
  const head = (t, meta = '') => { const h = el('div', 'tv-head'); h.append(el('h1', '', t), el('span', '', meta)); tv.appendChild(h); };
  const sec = (t) => { const s = el('section', 'tv-harbour'); if (t) s.appendChild(el('h2', 'tv-harbour-name', t)); tv.appendChild(s); return s; };
  const link = (t, hash, meta = '') => { const a = el('a', 'tv-stop-name', t); a.href = hash; if (/^https?:/.test(hash)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; } if (meta) a.appendChild(el('span', 'tv-case-meta', meta)); return a; };
  const row = (box, title, meta, say = [], hash = '') => { const r = el('div', 'tv-stop'); if (hash) r.appendChild(link(title, hash, meta)); else if (title) { const n = el('div', 'tv-stop-name', title); if (meta) n.appendChild(el('span', 'tv-case-meta', meta)); r.appendChild(n); } for (const p of [say].flat().filter(Boolean)) r.appendChild(el('div', 'flt-stat', p)); box.appendChild(r); return r; };
  const file = (r, name, f) => { const b = el('button', 'file-link', `⬇ ${name}`); b.type = 'button'; b.addEventListener('click', async () => { b.disabled = true; const err = await env.openFile(f); b.disabled = false; if (err) r.appendChild(el('div', 'file-err', err)); }); r.appendChild(b); };
  /** 按了才抓全文 */
  const more = (r, label, get) => { const b = el('button', 'file-link', label); b.type = 'button'; b.addEventListener('click', async () => { b.disabled = true; b.textContent = '讀取中…'; try { const x = await get(), t = paras(typeof x === 'string' ? x : x.text); b.remove(); for (const p of t.length ? t : ['沒有更多內容']) r.appendChild(el('div', 'flt-stat', p)); if (x.raw) file(r, x.name || '原檔', { name: x.name || '原檔', raw: x.raw }); } catch { b.disabled = false; b.textContent = '暫時讀不到，再試一次'; } }); r.appendChild(b); };
  const none = (t) => sec().appendChild(el('p', 'flt-stat', t));

  if (place === 'dims' && LIFE.dims) {
    const A = LIFE.dims.list, one = id && A.find((d) => d.id === id), L = one ? [one] : A; head(one ? one.t : '六維', `${Math.round(one ? one.score : LIFE.dims.total)} 分`);
    const to = { lifeFreedom: ['水庫', '#sea/money'], fitness: ['珊瑚園', '#sea/body'], travel: ['台灣', '#sea/trips'], social: ['人', '#sea/people'], calm: ['往前', '#sea/ahead'], mind: ['想法', '#sea/ideas'] };
    for (const d of L) {
      const K = d.series.filter((x) => typeof x[1] === 'number'), hi = K.length && K.reduce((a, b) => (b[1] > a[1] ? b : a)), lo = K.length && K.reduce((a, b) => (b[1] < a[1] ? b : a));
      const s = sec(), r = row(s, d.t, `${Math.round(d.score)} 分`, [d.figs.map(([a, b]) => `${a} ${b}`).join('・'), ...(one ? (d.items || []).map(([k, x]) => `${k}：${x}`) : []), hi && `最高 ${Math.round(hi[1])}（${hi[0]}），最低 ${Math.round(lo[1])}（${lo[0]}）`], one ? '' : `#sea/dims/${enc(d.id)}`); if (to[d.id]) r.appendChild(link(`到${to[d.id][0]} ›`, to[d.id][1]));
    }
    return true;
  }
  if (place === 'spend' && LIFE.spend) {
    const S = LIFE.spend, nt = (n) => Math.round(n).toLocaleString('en-US'), one = id && [...S.items, ...S.unknown].find((x) => x.id === id), want = id && S.wish.find((x) => x.id === id), old = id && S.prev && id === String(S.prev.year) ? S.prev : null, show = old || S;
    const got = { keep: () => '不得不花的', wait: (x) => (x.use && x.use > S.now ? `${longDate(x.use)}才開始用` : '才剛買，還看不出換到什麼'), quiet: () => '買了以後日記沒再寫到它', lit: (x) => `換到 ${x.joy.length} 天寫進日記的日子${x.own === null ? '' : `，一天 ${nt(x.own / x.joy.length)} 元`}` };
    const thing = (b, x) => row(b, x.t, [longDate(x.d), x.own === null ? '沒寫金額，沒算進來' : `${nt(x.own)} 元`].join('・'), [x.share ? `原價 ${nt(x.price)}，${x.share}` : '', x.parts ? `分 ${x.parts} 期` : '', got[spendLife(x, S.now)](x), ...x.joy.map((j) => `${j.d}：「${j.q}」`), x.q ? `日記：${x.q}` : ''], id === x.id ? '' : `#sea/spend/${enc(x.id)}`);
    const wish = (b, w) => { const k = loadWith(S, w); const r = row(b, w.t, w.price === null ? '還沒寫價格' : `${nt(w.price)} 元`, [k === null ? '' : `現在買，今年會到 ${Math.round(k * 100)}%`, ...w.said.map((j) => `${j.d}：「${j.q}」`)], id === w.id ? '' : `#sea/spend/${enc(w.id)}`); if (say) r.appendChild(say({ cg: 'next', id: w.id, full: w.t })); };
    if (one) { head(one.t, spendSummary(S)); thing(sec(), one); return true; }
    if (want) { head(want.t, '夢想清單'); wish(sec(), want); return true; }
    head(old ? `${old.year} 年的開銷` : '開銷', old ? `載了 ${Math.round(old.load * 100)}%，共 ${nt(old.used)} 元` : spendSummary(S));
    const a = sec(`${show.year} 年買過的（${show.items.length + show.unknown.length}）`); a.appendChild(el('p', 'flt-stat', `單筆 ${nt(show.min)} 元以上才算，全年上限 ${nt(show.cap)} 元。${ruleSay(show.rule, longDate)}`));
    for (const x of [...show.items, ...show.unknown].sort((p, q) => q.d.localeCompare(p.d))) thing(a, x);
    if (old) return true;
    if (say) a.appendChild(say({ cg: 'ship', id: String(S.year) }));
    const b = sec(`夢想清單（${S.wish.length}）`); for (const w of S.wish) wish(b, w); if (say) b.appendChild(say({ cg: 'add', id: 'add' }));
    if (S.past.length) { const c = sec('往年'); for (const x of S.past) { const t = `載了 ${Math.round(x.load * 100)}%`; if (x.year === S.prev?.year) c.appendChild(link(String(x.year), `#sea/spend/${x.year}`, t)); else row(c, String(x.year), t); } }
    return true;
  }
  if (place === 'days' && LIFE.periods && view === 'years' && isMonthDay(route.at || '')) {
    const Y = sameDays(LIFE.periods.day, route.at), t = `${+route.at.slice(0, 2)} 月 ${+route.at.slice(3)} 日`; head(`歷年的 ${t}`, Y.length ? `寫過 ${Y.length} 年` : ''); if (!Y.length) none('哪一年的這一天都沒有日記。');
    const need = [];
    for (const p of [...Y].reverse()) {
      const b = sec(), r = row(b, p.id.slice(0, 4), '', p.loadError ? '這一天暫時讀不到。' : p.detailLoaded ? '' : '讀取中…', `#time/day/${p.id}`); if (p.loadError) { const q = el('button', 'file-link', '再試一次'); q.type = 'button'; q.addEventListener('click', () => env.loadPeriodDetail?.('day', p.id, true)); r.appendChild(q); continue; }
      if (!p.detailLoaded) { if (!p.loading) need.push(p.id); continue; }
      const x = sameDayText(p); for (const l of x.rows) r.appendChild(el('div', 'flt-stat', `${l.cap ? `${l.cap}　` : ''}${l.t}${l.more ? `：${l.more}` : ''}`)); if (x.left) r.appendChild(el('div', 'flt-stat', `還有 ${x.left} 行，點年份到那天讀`));
    }
    if (need.length) queueMicrotask(() => { for (const id of need) env.loadPeriodDetail?.('day', id, false); });
    return true;
  }
  if (place === 'days' && LIFE.periods) {
    const lv = route.level || 'day', name = { day: '日', week: '週', month: '月', quarter: '季', year: '年' }, P = LIFE.periods[lv] || [], p = id && P.find((x) => x.id === id);
    if (p) {
      head(p.label || p.id, [p.title, typeof p.score === 'number' ? `${Math.round(p.score)} 分` : ''].filter(Boolean).join('・'));
      const i = P.indexOf(p), s0 = sec(); for (const [q, t] of [[P[i + 1], '前一期'], [P[i - 1], '後一期']]) if (q) s0.appendChild(link(`${t}：${q.label || q.id} ›`, `#time/${lv}/${enc(q.id)}`));
      if (lv === 'day' && sameDays(LIFE.periods.day, p.id.slice(5)).length > 1) s0.appendChild(link(`歷年的 ${+p.id.slice(5, 7)} 月 ${+p.id.slice(8)} 日 ›`, `#time/day/~years/${p.id.slice(5)}`));
      if (p.summary) s0.appendChild(el('p', 'flt-stat', p.summary));
      if (p.loadError) { const b = el('button', 'file-link', '暫時讀不到，再試一次'); b.type = 'button'; b.addEventListener('click', () => env.loadPeriodDetail?.(lv, p.id, true)); s0.appendChild(b); }
      else if (p.missing) none('這一期沒有報告。'); else if (!p.detailLoaded) { none('讀取中…'); if (!p.loading) queueMicrotask(() => env.loadPeriodDetail?.(lv, p.id, false)); }
      let ch = '', box = null; for (const x of p.stops || []) { if (x.chapter !== ch || !box) { ch = x.chapter; box = sec(ch); } const r = row(box, x.title, x.d || '', x.say); for (const src of x.pics || []) r.appendChild(pic(env, src)); for (const l of x.links || []) if (!l.day || LIFE.periods.day?.some((q) => q.id === l.day && !q.missing)) r.appendChild(link(l.t, l.href || l.to)); }
      return true;
    }
    head('日子', '日、週、月、季、年的紀錄'); const s = sec(); for (const k of Object.keys(name)) if (LIFE.periods[k]?.length) s.appendChild(link(`${name[k]}報`, `#time/${k}`, k === lv ? '現在看的' : ''));
    const list = sec(`${name[lv]}報（${P.filter((x) => !x.missing && !x.noted).length}）`); for (const x of P.filter((q) => !q.missing)) row(list, x.label || x.id, [x.title, typeof x.score === 'number' ? `${Math.round(x.score)} 分` : ''].filter(Boolean).join('・'), x.summary, `#time/${lv}/${enc(x.id)}`);
    return true;
  }
  if (place === 'stars' && id) {
    const s = LIFE.stars.find((x) => x.id === id), k = s?.know; if (!s) return false; head(s.t, s.one || ''); if (!k) { none('這份做法還沒有寫成頁。'); return true; }
    const say = (b, p, no = '') => { const r = row(b, '', '', [`${no}${p.now || p.t}${p.wrong ? '（你說這句不對）' : ''}`, p.src?.length ? `憑：${p.src.map((n) => k.src[n - 1]?.title).filter(Boolean).join('、')}` : '']); if (p.file) file(r, p.file, { name: p.file, tpl: p.tpl }); };
    const G = s.on ? wayStops(s, ARCH) : [];
    if (G.some((g) => g.stop)) for (const g of G) { const b = sec(g.name); for (const kind of WAY_ORDER) { const L = g.parts.filter((p) => p.k === kind); if (L.length) row(b, WAY_KIND[kind], ''); for (const p of L) say(b, p); } }
    else for (const [key, t] of Object.entries(SECTION)) { const L = k.parts.filter((p) => p.k === key); if (!L.length) continue; const b = sec(t); L.forEach((p, i) => say(b, p, key === 'step' ? `${i + 1}. ` : '')); }
    if (k.chart) { const b = sec(k.chart.name), by = new Map(k.chart.nodes.map((n) => [n.id, n])); for (const n of k.chart.nodes) row(b, n.label, [k.chart.phases[n.phase], k.chart.lanes[n.lane]].filter(Boolean).join('・'), [n.sub, ...k.chart.edges.filter((e) => e.from === n.id).map((e) => `接著：${by.get(e.to)?.label || ''}${e.label ? `（${e.label}）` : ''}`)]); }
    for (const m of k.more || []) row(sec(m.t), '', '', m.say);
    if (k.src.length) { const b = sec(`來源（${k.src.length}）`); for (const x of k.src) { const r = row(b, x.title, [SRC[x.type] || '文件', x.date || x.month || ''].filter(Boolean).join('・')); more(r, '讀這份', () => env.loadSource(x.id)); } }
    if (k.grow.length) { const b = sec('怎麼長成的'); for (const g of k.grow) row(b, g.text, g.date); } return true;
  }
  if (place === 'cases' && id) {
    const c = LIFE.cases?.find((x) => x.id === id); if (!c) return false; head(c.name, c.now || ''); const b = sec(`全部經過（${c.ev.length}）`);
    for (const e of c.ev) more(row(b, e.t, longDate(e.d), e.who.length ? `一起：${e.who.join('、')}` : ''), '當時怎麼寫的', () => env.loadSay(e.id));
    if (c.stars.length) { const u = sec('用到的做法'); for (const q of c.stars) { const s = LIFE.stars.find((x) => x.id === q); if (s) u.appendChild(link(s.t, `#sea/stars/${enc(q)}`)); } } return true;
  }
  if (place === 'people' && id) {
    const p = LIFE.people.find((x) => x.id === id); if (!p) return false; const M = p.meet || []; head(p.t, `共 ${p.n} 件事・最近 ${p.last}`); const b = sec(`往來（${M.length}）`);
    for (const m of M) { const r = row(b, m.t, longDate(m.d), m.with?.length ? `一起：${m.with.join('、')}` : ''); if (m.case) r.appendChild(link(`案件：${m.case} ›`, `#sea/cases/${enc(m.case)}`)); more(r, '當時怎麼寫的', () => env.loadSay(m.id)); } return true;
  }
  if (place === 'reports' && id) {
    const r = LIFE.reports?.find((x) => x.id === id); if (!r) return false; head(r.t, [r.d, r.proj].filter(Boolean).join('・')); const b = sec(), x = row(b, '', '', r.say);
    more(x, '讀內文', async () => { const D = new DOMParser().parseFromString((await env.loadReport(r)).html, 'text/html'); D.querySelectorAll('script,style,noscript,template').forEach((n) => n.remove()); return [...D.body.querySelectorAll('h1,h2,h3,h4,p,li,td,th,figcaption,pre')].filter((n) => !n.querySelector('p,li,h2,h3')).map((n) => n.textContent.trim()).filter(Boolean).join('\n'); }); return true;
  }
  if (place === 'sun' && LIFE.way) {
    head('目標', `${LIFE.way.length} 個進行中`);
    for (const g of LIFE.way) { const b = sec(g.t); row(b, '', '', [g.say, g.detail, g.since && `從 ${g.since} 開始`]); for (const e of g.ev) row(b, e.t, `${e.d}・${e.way === 'to' ? '往這裡走' : '往別處去'}`); for (const p of g.past || []) row(b, p.t, `${p.d} 以前的說法`); }
    if (LIFE.goalsPast?.length) { const b = sec('以前的'); for (const g of LIFE.goalsPast) row(b, g.t, `${WAY[g.status]}・${g.d}・走了 ${g.days} 天`, g.detail); } return true;
  }
  if (place === 'find' && id) {
    const R = search(id); head(`找「${id}」`, R?.res ? (R.res.failed ? '這次沒有找成' : `找到 ${R.res.total ?? R.res.hits.length} 件${(R.res.total ?? 0) > R.res.hits.length ? `，先列 ${R.res.hits.length} 件` : ''}`) : '正在找…'); if (!R?.res) return true;
    if (R.res.answer) row(sec('整理好的答案'), R.res.answer.t, '', paras(R.res.answer.say));
    const b = sec(); for (const h of R.res.hits) { const to = h.href || (h.links[0] ? (h.links[0].startsWith('days/') ? `#time/day/${h.links[0].slice(5)}` : `#sea/${h.links[0].split('/')[0]}/${enc(h.links[0].slice(h.links[0].indexOf('/') + 1))}`) : ''), r = row(b, h.t, [h.kindT, h.d].filter(Boolean).join('・'), h.say, to); if (h.doc) more(r, '讀全文', () => env.loadHit(h.doc)); if (h.file) file(r, h.file, { name: h.file, tpl: h.tpl }); }
    if (!R.res.hits.length && !R.res.failed) none('沒有找到。換個說法試試。'); return true;
  }
  if (place === 'tower' && LIFE.tower) {
    const D = LIFE.tower, tag = (x) => (x.level ? `・要看一下：${x.reason}` : ''), all = !view && !id; head('燈塔', towerSay(D, 'all'));
    const s = sec(); for (const [k, t] of [['flow', '知識怎麼流'], ['feeds', '送來的資料'], ['jobs', '班表'], ['box', '機器'], ['oil', '燈油'], ['repos', '倉庫'], ['log', '航海日誌'], ['ver', '版本歷程'], ['talk', '跟 HERMES 說']]) s.appendChild(link(t, `#sea/tower/~${k}`));
    const on = (k) => all || view === k;
    if (on('flow')) { const b = sec('知識怎麼流'); for (const n of D.nodes) row(b, n.t, `${D.bands[n.band]}${n.last ? `・${n.last}跑過` : ''}${tag(n)}`, [n.say, n.figs.map(([a, v]) => `${a} ${v}`).join('・')]); }
    if (on('feeds')) { const b = sec(`送來的資料（${D.feeds.length}）`); for (const f of D.feeds) row(b, f.t, `${agoText(f.age)}送到${tag(f)}`, '', f.to || ''); }
    if (on('jobs')) { const b = sec(`班表（${D.jobs.length}）`); for (const j of D.jobs) row(b, j.t, `${j.at.join('、')}${j.last ? `・上次 ${j.last}` : ''}${tag(j)}`, j.say); if (D.steady?.length) row(b, '一直在跑的', `${D.steady.length} 件`, D.steady.join('、')); }
    if (on('box')) { const b = sec('機器'); for (const g of D.gauges) row(b, g.t, `用掉 ${Math.round(g.v)}%${tag(g)}`, [g.figs.map(([a, v]) => `${a} ${v}`).join('・'), g.say, g.parts.map(([a, v]) => `${a} ${v}`).join('、')]); for (const x of D.boxes) row(b, x.t, `${x.up}${tag(x)}`); }
    if (on('oil')) { const b = sec('燈油'); for (const o of D.oil) { const r = row(b, oilText(o), tag(o).slice(1), [o.figs.map(([a, v]) => `${a} ${v}`).join('・'), o.say]); r.appendChild(link('到它的帳務頁 ↗', o.href)); } }
    if (on('repos')) for (const d of D.repos.domains) { const L = D.repos.list.filter((r) => r.domain === d.id); if (!L.length) continue; const b = sec(`倉庫・${d.t}（${L.length}）`); for (const r of L) row(b, r.id, [r.sub, r.last && `${r.last} 動過`].filter(Boolean).join('・'), r.why, r.href); }
    if (on('ver') && !all) { const b = sec('版本歷程'); for (const x of D.ver) row(b, x.t, `${x.d}・${x.kind}`, paras(x.say)); }
    if (on('log') && !all) { const b = sec('航海日誌'); for (const x of D.log) row(b, x.t, `${x.d}・${x.kind}`, paras(x.say)); }
    if (view === 'talk') {
      const b = sec('跟 HERMES 說'); b.appendChild(el('p', 'flt-stat', '它能直接刪檔、改設定、重啟服務，不會每一步都問你。重要的事先講清楚範圍。'));
      for (const m of D.talk) { const r = row(b, m.who === 'me' ? '你' : 'HERMES', m.d, [m.t, ...paras(m.say)]); if (m.ask && m.run) for (const [t, ok] of [['准許這一次', true], ['不要做', false]]) { const q = el('button', 'file-link', t); q.type = 'button'; q.addEventListener('click', () => m.run.answer(ok).then((err) => { if (err) r.appendChild(el('div', 'file-err', err)); })); r.appendChild(q); } }
      const f = el('form', 'tv-find'), i = el('input'); i.placeholder = '想問什麼、要它做什麼，按 Enter'; i.setAttribute('aria-label', '跟 HERMES 說'); f.appendChild(i); b.appendChild(f); f.addEventListener('submit', (e) => { e.preventDefault(); const t = i.value.trim(); if (t) { i.value = ''; route.say(t); redraw(); } });
    }
    return true;
  }
  return false;
}
