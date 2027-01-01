// 同一件東西的幾種走法：遠看是它在海上的樣子，走進去就沿著水流一件一件讀。每一種都留在這片海裡。
import { EYE, STAR_YAW } from './sky.js';
import { shortSeaHeadline } from './seaTimeData';
import { useFlow } from './uses.js';

const G = 180 / Math.PI, md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`, zh = (d, now) => (d.slice(0, 4) === now.slice(0, 4) ? md(d) : `${d.slice(0, 4)}/${md(d)}`);
export const SECTION = { step: '怎麼做', judge: '碰到這種情況怎麼選', pit: '踩過的坑', law: '規定', ask: '還不知道' };
const SRC_KIND = { pdf: 'PDF', word: 'Word', excel: 'Excel', image: '圖片', text: '文字檔', diary: '日記', note: '筆記', event: '事件' };

/** 這件東西有哪幾種走法；第一種是它在海上的樣子 */
export function viewsOf(t, life) {
  const o = t?.owner || t; if (!o) return [];
  if (o.wk === 'use') return [['', '海流'], ['walk', `一次一次讀 ${o.raw.steps.length + o.raw.next.length}`]];
  if (o.wk === 'case') return [['', '航跡'], ['walk', `一件一件讀 ${o.raw.ev.length}`]];
  if (o.place === 'people' && o.raw.meet?.length) return [['', '來往'], ['walk', `一次一次讀 ${o.raw.meet.length}`]];
  if (o.star && o.raw.know) { const k = o.raw.know; return [['', '走過的步驟'], k.chart && ['chart', '流程'], ['text', '全文'], k.src?.length && ['src', `來源 ${k.src.length}`], k.grow?.length && ['grow', '怎麼長成的']].filter(Boolean); }
  if (o.wk === 'jar') return [['', '瓶子'], ['read', '打開來讀']];
  void life; return [];
}
/** 走進去：要排在水流上的東西。回傳 null＝這種走法不是用讀的 */
export function flowOf(t, name, { life, world, frameOf }) {
  const o = t.owner || t, now = life.now;
  if (o.wk === 'use') return name === 'walk' ? useFlow(o, frameOf(o), now) : null;
  if (o.wk === 'case' && name === 'walk') return { ...frameOf(o), look: 'wake', key: `${o.key}/~walk`, start: 'end', items: [...o.raw.ev].reverse().map((e) => ({ id: e.id, d: e.d, cap: zh(e.d, now), t: e.t, who: e.who, dims: e.dims, ev: e, ...(e.say ? { say: paras(e.say) } : {}) })) };
  if (o.place === 'people' && name === 'walk') return !o.raw.meet ? null : { ...frameOf(o), look: 'braid', key: `${o.key}/~walk`, start: 'end', items: [...o.raw.meet].reverse().map((m) => ({ id: m.id, d: m.d, cap: `${zh(m.d, now)}${m.case ? `　${m.case}` : ''}`, t: m.t, who: m.with || [], dims: m.dims || [], ev: m, ...(m.say ? { say: paras(m.say) } : {}) })) };
  if (o.tw === 'self' && (name === 'log' || name === 'ver' || name === 'talk')) { const L = life.tower[name]; return { ...frameOf(o), look: 'wake', key: `tower/~${name}`, start: 'end', items: (name === 'talk' ? L : name === 'ver' ? [...L].reverse() : [...L].sort((a, b) => (a.d || '').localeCompare(b.d || ''))).map((e) => ({ id: e.id, d: e.d, cap: [e.d && zh(e.d, now), e.kind || (e.who === 'me' ? '你' : 'HERMES')].filter(Boolean).join('　'), t: e.t, say: paras(e.say), links: e.links, talk: name === 'talk' ? e : undefined, lamp: e.who === 'me' ? [.62, .88, 1] : undefined })) }; }
  if (o.wk === 'jar') { const D = o.raw.doc; return name === 'read' && D?.items ? { ...frameOf(o), look: 'wake', key: `${o.key}/~read`, items: D.items, pic: (p) => D.make(p.fig) } : null; }
  if (o.place === 'find') {
    const R = o.raw.res; if (!R) return null; const A = R.answer && (!name || name === 'all') ? [{ id: 'answer', cap: '整理好的答案', t: R.answer.t, say: paras(R.answer.say), links: R.answer.links, lamp: [1, .92, .7] }] : [];
    return { ...frameOf(o), look: 'wake', key: `find/${o.id}/~${name}`, items: [...A, ...R.hits.filter((h) => !name || name === 'all' || h.kind === name || (h.d || '').startsWith(name)).map((h) => ({ id: h.id, d: h.d, cap: [h.d && zh(h.d, now), h.kindT].filter(Boolean).join('　'), t: h.t, ...(h.doc ? {} : { say: paras(h.say) }), links: h.links, hit: h }))] };
  }
  if (!o.star || !o.raw.know) return null; // 內容還沒到：等到了再打開
  const k = o.raw.know, at = [EYE[0], EYE[2]], F = { at, yaw: STAR_YAW }, base = { ...F, look: 'wake', key: `${o.key}/~${name}` };
  if (name === 'text') {
    const items = []; if (k.parts.length) for (const s of Object.keys(SECTION)) { const L = k.parts.filter((p) => p.k === s); if (!L.length) continue; L.forEach((p, i) => items.push({ id: p.id || `${s}-${i}`, t: i ? '' : SECTION[s], cap: '', say: [{ t: `${s === 'step' ? `${i + 1}. ` : ''}${p.now || p.t}`, tap: true, claim: p, dead: p.wrong, tone: p.now ? 'cyan' : p.mine ? 'cyan' : undefined }], claim: p, lamp: { pit: [1, .56, .38], ask: [.66, .74, 1], law: [.6, .88, 1] }[s] })); }
    for (const m of k.more || []) items.push({ id: `more-${m.t}`, t: m.t, say: m.say });
    return { ...base, items };
  }
  if (name === 'src') return { ...base, items: (k.src || []).map((s, i) => ({ id: s.id, d: s.date, cap: `${s.date ? zh(s.date, now) : s.month || ''}　${SRC_KIND[s.type] || '文件'}`, t: s.title, src: s, n: i + 1, ...(s.say ? { say: paras(s.say) } : {}), lamp: [.72, .90, 1] })) };
  if (name === 'grow') return { ...base, start: 'end', items: [...(k.grow || [])].reverse().map((g, i) => ({ id: `g${i}`, d: g.date, cap: zh(g.date, now), t: g.text, say: g.say ? paras(g.say) : [], lamp: [.8, .94, 1] })) };
  void world; return null;
}
/** 讀一天（或一週、一月……）：每一段排成一道水流。hit＝從「今天」的短句點進來時要標出的那一句 */
export function dayFlow(p, O, mobile, { when, hit, same }) {
  const norm = (s) => same(s), items = p.stops.map((s, i) => {
    const r = s.raw, full = i || r.own ? r.title : p.raw.title || p.raw.label, /* 清單題名只有前 60 字，原文要用整句 */ t = full.length > 20 ? shortSeaHeadline(full, 18) : full, prev = p.stops[i - 1]?.raw.chapter, seen = [norm(t)], say = [];
    for (const x of [...(t === full ? [] : [full]), ...(i || !r.title ? [] : [r.title]), ...(!i && p.raw.summary && r.id !== 'name' ? [p.raw.summary] : []), ...(r.say || [])]) for (const y of paras(x)) { const n = norm(y); if (!n || seen.some((q) => q === n || (n.length > 5 && q.includes(n)))) continue; const cut = say.findIndex((q) => { const m = norm(q); return m.length > 10 && n.startsWith(m); }); seen.push(n); if (cut >= 0) say[cut] = y; else say.push(y); } // 同一句先短後長：留長的
    if (r.own) say.splice(0, say.length, ...(i ? [] : [p.raw.summary]).filter(Boolean), ...(t === full ? [] : paras(full)), ...(r.say || []).flatMap(paras)); // 他自己寫的原文：重複的也照留
    const mark = hit && hit.i === i ? norm(hit.t) : ''; let done = false; const lit = say.map((y) => { const n = norm(y), on = !done && mark && (n.includes(mark) || mark.includes(n)); if (on) done = true; return on ? { t: y, tone: 'gold', hit: true } : r.own ? { t: y } : y; }); // 原文的短句不升格成小標
    return { id: `s${i}`, stop: s, cap: i ? r.cap || (r.chapter !== prev ? r.chapter : '') : when, t: t === (i ? r.chapter : null) ? '' : t, say: [...lit, ...(r.pics || []).map((src) => ({ pic: { src, w: 1600, h: 1200 }, t: '' }))], hitT: mark && !done };
  });
  return { yaw: 180, at: [O[0] + (mobile ? .2 : 0), O[1] - 6], look: 'wake', foot: mobile ? 132 : 88, drop: mobile ? 0 : 30, key: `days/${p.id}`, items };
}
/** 歷年今天：一年一道水。Y：[{ id, label, wd, text, state }]，text 來自 sameDay.ts */
export function yearsFlow(Y, O, mobile, { md, cols, wait }) {
  const KIND = { own: '當時寫的', report: '日報', noted: '記下的事', none: '' };
  const items = Y.map((y) => {
    const say = y.state ? [{ t: y.state, tone: 'soft' }] : y.text.rows.flatMap((r) => [...(r.cap ? [{ t: r.cap, cap: true, tap: true }] : []), { t: r.t, tap: true, tone: r.more ? 'white' : undefined }, ...(r.more ? [{ t: r.more, tap: true }] : [])]);
    if (!y.state && y.text.left) say.push({ t: `還有 ${y.text.left} 行，點進那一天讀`, tone: 'soft', tap: true });
    return { id: y.id, day: y.id, cap: [y.wd, y.state ? '' : KIND[y.text.kind]].filter(Boolean).join('　'), t: y.label, say };
  });
  return { yaw: 180, at: [O[0] + (mobile ? .2 : 0), O[1] - 6], look: 'wake', foot: mobile ? 132 : 88, drop: mobile ? 0 : 30, key: `years/${md}`, cols, items: items.length ? items : wait ? [{ id: 'none', cap: '', t: '正在翻以前的日子…', say: [] }] : [{ id: 'none', cap: '', t: '還沒有寫過', say: ['哪一年的這一天都沒有日記。'] }] };
}
/** 一段一段；太長的段落在句號斷開，讀起來一口氣一句 */
export function paras(s) {
  return String(s || '').split(/\n+/).map((x) => x.trim()).filter(Boolean).flatMap((x) => (x.length > 90 ? x.split(/(?<=[。！？；])/).reduce((a, y) => { const n = a.length - 1; if (n >= 0 && (a[n] + y).length <= 80) a[n] += y; else a.push(y); return a; }, []) : [x]));
}
