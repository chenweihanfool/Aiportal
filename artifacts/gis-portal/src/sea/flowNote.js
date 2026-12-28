// 沿水讀的時候，右上角只說：讀到哪、還有誰、影響到哪、從這裡可以去哪。內容本身在水面上。
const SRC = { pdf: 'PDF', word: 'Word', excel: 'Excel', image: '圖片', text: '文字檔', diary: '日記', note: '筆記', event: '事件' };
/** 回傳 { html, links:[[字, 做什麼]], acts:[[字, 做什麼]] } */
export function flowNote({ thing, view, item, n, esc, longDate, WORLD, api, act }) {
  const o = thing.owner || thing, H = [], links = [], acts = [], cap = (x) => H.push(`<div class="tn-cap">${esc(x)}</div>`), cut = (s) => (s.length > 14 ? s.slice(0, 13) + '…' : s);
  const go = (key, pre = '') => { const q = WORLD?.peek(key); if (q) links.push([`${pre}${cut(q.full)} ›`, () => api.goThing(q)]); return q; };
  H.push(`<div class="tn-when">${esc(o.full)}</div>`);
  const i = item ? item.i + 1 : 0, unit = { walk: o.wk === 'case' ? '件' : '次', talk: '句', src: '份', grow: '次', text: '句', read: '段', log: '則' }[view] || '則';
  if (item) H.push(`<h2>第 ${i} ${unit}<span class="tn-of">共 ${n} ${unit}</span></h2>`);
  if (view === 'walk' && item) {
    if (item.d) cap(longDate(item.d)); if (item.gap > 1) cap(o.wk === 'case' ? `隔了 ${Math.round(item.gap)} 天` : `中間 ${Math.round(item.gap)} 天沒見`);
    if (item.who?.length) H.push(`<p>一起：${item.who.map(esc).join('、')}</p>`);
    const D = (item.dims || []).map((d) => WORLD?.byKey.get(`dims/${d}`)?.full).filter(Boolean); if (D.length) H.push(`<p>影響到：${D.map(esc).join('、')}</p>`);
    for (const w of (item.who || []).slice(0, 4)) if (w !== o.id) go(`people/${w}`, '看');
    if (o.place === 'people' && item.ev.case) links.push([`那趟船：${cut(item.ev.case)} ›`, () => api.goView(WORLD.peek(`cases/${item.ev.case}`), 'walk', item.ev.evId || String(item.ev.id).split('.').pop())]);
    const day = api.findDay(item.d); if (day) links.push([`看 ${item.d.slice(5)} 那天 ›`, () => api.goThing(day)]);
  } else if (view === 'text') {
    const c = item?.claim;
    if (c) {
      if (c.mine) cap('你補上的，下次整理時一起收進去'); else if (c.now) cap('你改過了，下次整理時換上'); else if (c.wrong) cap('你說這句不對，下次整理時會改掉');
      const S = (c.src || []).map((k) => o.raw.know.src?.[k - 1]).filter(Boolean); if (S.length) { H.push(`<p>憑 ${S.length} 份資料</p>`); for (const s of S.slice(0, 4)) links.push([`${SRC[s.type] || '文件'}：${cut(s.title)} ›`, () => api.goView(o, 'src', s.id)]); }
      if (!c.wrong) acts.push(['改寫這句', () => api.write(item, 'edit')], ['這句不對', () => api.claim(item, 'wrong')]); else acts.push(['收回', () => api.claim(item, 'undo')]);
      if (c.now) acts.push(['改回原本', () => api.claim(item, 'undo')]); acts.push(['在後面補一句', () => api.write(item, 'add')]);
      if (c.file) links.push([`⬇ ${c.file}`, () => api.file(c)]);
    }
  } else if (view === 'src' && item) {
    const s = item.src; if (s.date) cap(longDate(s.date)); if (s.path) cap(s.path);
    const K = o.raw.know.parts.filter((p) => (p.src || []).includes(item.n)); if (K.length) H.push(`<p>這份撐著 ${K.length} 句：</p>${K.slice(0, 3).map((p) => `<p class="tn-old">${esc(p.t)}</p>`).join('')}`);
    if (K[0]) links.push(['看它撐著的那句 ›', () => api.goView(o, 'text', K[0].id)]); if (s.case) go(`cases/${s.case}`, '案件：'); if (s.path) links.push(['開原檔', () => api.file(s)]);
  } else if (view === 'grow' && item) { if (item.d) cap(longDate(item.d)); }
  else if (view === 'read' && item) {
    const L = thing.raw.doc.items, C = L.filter((x) => x.ch && x.ch === x.t), here = C.filter((x) => x.i <= item.i).pop(); if (here && here !== item) cap(here.t); if (item.say.some((p) => p.pic)) H.push('<div class="tn-cap">圖可以點，會靠到眼前；再點一下回去</div>');
    for (const c of C.filter((x) => x.i > item.i).slice(0, 4)) links.push([`${cut(c.t)} ›`, () => api.goView(o, 'read', c.id)]);
  } else if (item) {
    if (item.d) cap(longDate(item.d)); for (const l of item.links || []) go(l);
    if (item.hit?.file) links.push([`⬇ ${item.hit.file}`, () => api.file(item.hit)]);
  }
  if (view === 'talk') acts.push(['說一句', () => api.speak()]);
  if (o.place === 'find' && o.raw.res?.months?.length) for (const m of o.raw.res.months.slice(0, 5)) links.push([`只看 ${+m.slice(5)} 月 ›`, () => api.goView(o, m)]);
  void act; return { html: H.join(''), links, acts };
}
