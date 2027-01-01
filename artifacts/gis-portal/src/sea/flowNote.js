// 沿水讀的時候，右上角只說：讀到哪、還有誰、影響到哪、從這裡可以去哪。內容本身在水面上。
const SRC = { pdf: 'PDF', word: 'Word', excel: 'Excel', image: '圖片', text: '文字檔', diary: '日記', note: '筆記', event: '事件' };
import { usesOfCase } from './uses.js';
/** 回傳 { html, links:[[字, 做什麼]], acts:[[字, 做什麼]] } */
export function flowNote({ thing, view, item, n, esc, longDate, WORLD, api, act }) {
  const o = thing.owner || thing, H = [], links = [], acts = [], cap = (x) => H.push(`<div class="tn-cap">${esc(x)}</div>`), cut = (s) => (s.length > 14 ? s.slice(0, 13) + '…' : s);
  const go = (key, pre = '') => { const q = WORLD?.peek(key); if (q) links.push([`${pre}${cut(q.full)} ›`, () => api.goThing(q)]); return q; };
  if (item?.stop) { H.push(`<div class="tn-when">${esc(api.when(item.stop.parentPeriod))}</div><h2>第 ${item.i + 1} 段<span class="tn-of">共 ${n} 段</span></h2>`); for (const x of api.phrase(item)) H.push(`<div class="tn-cap"${x.miss ? ' data-phrase-miss="true"' : ''}>${esc(x.t)}</div>`); for (const l of item.stop.raw.links || []) { if (l.t && /^https?:\/\//.test(l.href || '')) links.push([l.t, null, l.href]); else if (l.t && l.to && (!l.day || api.findDay(l.day))) links.push([l.t, () => api.goSea(l.to)]); } return { html: H.join(''), links, acts }; }
  H.push(`<div class="tn-when">${esc(o.wk === 'use' ? o.raw.t : o.full)}</div>`);
  const i = item ? item.i + 1 : 0, unit = { walk: o.wk === 'case' ? '件' : '次', talk: '句', src: '份', grow: '次', text: '句', read: '段', log: '則', ver: '版' }[view] || '則';
  if (item) H.push(`<h2>第 ${i} ${unit}<span class="tn-of">共 ${n} ${unit}</span></h2>`);
  if (view === 'walk' && item?.use) {
    const u = item.use; if (item.d) cap(longDate(item.d)); if (u.guess) cap('這一筆是照紀錄推的，還沒發生'); const at = api.isle(u.stop); if (at) links.push([`業務：${at.name} ›`, at.go]); const c = u.case && WORLD.peek(`cases/${u.case}`); if (c) links.push([`那件案子：${cut(c.full)} ›`, () => (u.ev ? api.goView(c, 'walk', u.ev) : api.goThing(c))]); const day = api.findDay(item.d); if (day) links.push([`看 ${item.d.slice(5)} 那天 ›`, () => api.goThing(day)]);
  } else if (view === 'walk' && item) {
    if (item.d) cap(longDate(item.d)); if (item.gap > 1) cap(o.wk === 'case' ? `隔了 ${Math.round(item.gap)} 天` : `中間 ${Math.round(item.gap)} 天沒見`);
    if (item.who?.length) H.push(`<p>一起：${item.who.map(esc).join('、')}</p>`);
    const D = (item.dims || []).map((d) => WORLD?.byKey.get(`dims/${d}`)?.full).filter(Boolean); if (D.length) H.push(`<p>影響到：${D.map(esc).join('、')}</p>`);
    for (const w of (item.who || []).slice(0, 4)) if (w !== o.id) go(`people/${w}`, '看');
    if (o.wk === 'case') for (const { u, s } of usesOfCase({ uses: WORLD.wake?.meta.uses.map((q) => q.raw) }, o.id).by.get(item.id) || []) links.unshift([`這一步靠的是：${u.s || u.t} ›`, () => api.goThing(WORLD.find(`uses/${u.id}/${s.id}`))]);
    if (o.place === 'people' && item.ev.case) links.push([`那趟船：${cut(item.ev.case)} ›`, () => api.goView(WORLD.peek(`cases/${item.ev.case}`), 'walk', item.ev.evId || String(item.ev.id).split('.').pop())]);
    const day = api.findDay(item.d); if (day) links.push([`看 ${item.d.slice(5)} 那天 ›`, () => api.goThing(day)]);
  } else if (view === 'text') {
    const c = item?.claim;
    if (c) {
      if (c.mine) cap('你補上的，下次整理時一起收進去'); else if (c.now) cap('你改過了，下次整理時換上'); else if (c.wrong) cap('你說這句不對，下次整理時會改掉');
      const S = (c.src || []).map((k) => o.raw.know.src?.[k - 1]).filter(Boolean); if (S.length) { H.push(`<p>憑 ${S.length} 份資料</p>`); for (const s of S.slice(0, 4)) links.push([`${SRC[s.type] || '文件'}：${cut(s.title)} ›`, () => api.goView(o, 'src', s.id)]); }
      if (!c.wrong) acts.push(['改寫這句', () => api.write(item, 'edit')], ['這句不對', () => api.claim(item, 'wrong')]); else acts.push(['收回', () => api.claim(item, 'undo')]);
      if (c.now) acts.push(['改回原本', () => api.claim(item, 'undo')]); acts.push(['在後面補一句', () => api.write(item, 'add')]);
      if (c.file) links.push([`⬇ ${cut(c.file)}`, () => api.file({ name: c.file, tpl: c.tpl })]);
    }
  } else if (view === 'src' && item) {
    const s = item.src; if (s.date) cap(longDate(s.date)); if (s.path) cap(s.path);
    const K = o.raw.know.parts.filter((p) => (p.src || []).includes(item.n)); if (K.length) H.push(`<p>這份撐著 ${K.length} 句：</p>${K.slice(0, 3).map((p) => `<p class="tn-old">${esc(p.t)}</p>`).join('')}`);
    if (K[0]) links.push(['看它撐著的那句 ›', () => api.goView(o, 'text', K[0].id)]); if (s.case) go(`cases/${s.case}`, '案件：'); if (s.raw) links.push([`⬇ ${cut(s.name || '原檔')}`, () => api.file({ name: s.name || s.title, raw: s.raw })]);
  } else if (view === 'grow' && item) { if (item.d) cap(longDate(item.d)); }
  else if (view === 'read' && item) {
    const L = thing.raw.doc.items, C = L.filter((x) => x.ch && x.ch === x.t), here = C.filter((x) => x.i <= item.i).pop(); if (here && here !== item) cap(here.t); if (item.say.some((p) => p.pic)) H.push('<div class="tn-cap">圖可以點，會靠到眼前；再點一下回去</div>');
    for (const c of C.filter((x) => x.i > item.i).slice(0, 4)) links.push([`${cut(c.t)} ›`, () => api.goView(o, 'read', c.id)]);
  } else if (item) {
    if (item.d) cap(longDate(item.d)); for (const l of item.links || []) go(l);
    if (item.hit?.file) links.push([`⬇ ${cut(item.hit.file)}`, () => api.file({ name: item.hit.file, tpl: item.hit.tpl })]); if (item.hit?.href) links.push(['打開它 ↗', () => window.open(item.hit.href, '_blank', 'noopener,noreferrer')]);
  }
  if (view === 'talk') {
    const e = item?.talk, act1 = async (p) => { const err = await p; if (err) api.says(err); };
    if (e?.ask && e.run) acts.push(['准許這一次', () => act1(e.run.answer(true))], ['不要做', () => act1(e.run.answer(false))]);
    if (e?.busy && e.run) acts.push(['停下來', () => act1(e.run.stop())]);
    acts.push(['說一句', () => api.speak()]);
    if (api.talk) { acts.push(['換個話題', async () => { const err = await api.talk.fresh(); api.says(err ? `沒有換成：${err}` : '好，下一句起是新的對話'); }], ['重新啟動它', async () => { const err = await api.talk.restart(); api.says(err ? `沒有送出：${err}` : '已送出，約 15 秒後開始'); }]); }
    H.push('<div class="tn-cap">它能直接刪檔、改設定、重啟服務，不會每一步都問你。重要的事先講清楚範圍</div>'); if (api.talk?.say) H.push(`<p>${esc(api.talk.say)}</p>`);
  }
  if (o.place === 'find' && o.raw.res?.months?.length) for (const m of o.raw.res.months.slice(0, 5)) links.push([`只看 ${+m.slice(5)} 月 ›`, () => api.goView(o, m)]);
  void act; return { html: H.join(''), links, acts };
}
