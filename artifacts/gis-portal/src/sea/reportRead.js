// 把一份報告讀成海上的東西：標題、段落照原文，圖表變成一張張透明底的圖。
// 報告在看不見的沙箱裡打開（碰不到這個網站），裡面的小程式把內容讀出來傳回來；畫面上不會出現它原本的頁面。

/** 在沙箱裡跑的那一段。要自己完整，不能用到外面的東西 */
function reader(token) {
  const figs = [], items = [], vis = (e) => { const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden' && +c.opacity > .02; }, post = (m, t) => parent.postMessage({ token, ...m }, '*', t || []);
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'NAV', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'LINK', 'META']), INLINE = /^(inline|contents|ruby)/, clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const word = (e) => { if (!e.children.length) return clean(e.innerText); let t = '', was = false; for (const n of e.childNodes) { const el = n.nodeType === 1, x = el ? (/^(SCRIPT|STYLE|SELECT)$/.test(n.tagName) || !vis(n) ? '' : n.innerText || '') : n.nodeType === 3 ? n.textContent : ''; if (!x) continue; t += (el && was ? ' ' : '') + x; was = el; } return clean(t); }; // 圖例那種一個挨一個的小字，中間補一格
  const pair = (t) => t.replace(/(\d[\d.,]*%?) (?=[\d.,]+%?( |$))/g, '$1／'), TOP = /^[↑⬆▲]?\s*(回|回到)頂/;
  let cur = null; const open = (t, lv) => { cur = { t, lv, say: [] }; items.push(cur); }, put = (x) => { if (!cur) open('', 1); cur.say.push(x); };
  const fig = (el, kind, cap) => { const r = el.getBoundingClientRect(); if (r.width < 90 || r.height < 24) return; const alt = clean(kind === 'svg' ? el.textContent : el.innerText);
    // 長表格切成幾張，每張都帶表頭，字才看得清楚
    const R = kind === 'table' ? [...el.rows] : [], head = R.filter((x) => x.parentElement.tagName === 'THEAD' || x === R[0] && x.querySelector('th') && !x.querySelector('td')), body = R.filter((x) => !head.includes(x)), top = head.reduce((a, x) => a + x.offsetHeight, 0);
    if (body.length > 14 && r.height > 420) { let a = 0; while (a < body.length) { let b = a, h = top; while (b < body.length && (b === a || h + body[b].offsetHeight < 400)) h += body[b++].offsetHeight; figs.push({ el, rows: new Set([...head, ...body.slice(a, b)]), h }); put({ fig: figs.length - 1, kind, w: Math.round(r.width), h: Math.round(h), cap: clean(cap), alt: a ? '' : alt }); a = b; } return; }
    figs.push({ el, h: r.height }); put({ fig: figs.length - 1, kind, w: Math.round(r.width), h: Math.round(r.height), cap: clean(cap), alt }); };
  const isBlock = (e) => e.nodeType === 1 && !SKIP.has(e.tagName) && vis(e) && (!INLINE.test(getComputedStyle(e).display) || /^(svg|IMG|CANVAS|TABLE|IFRAME|VIDEO)$/i.test(e.tagName) && e.getBoundingClientRect().width >= 90);
  const walk = (el) => {
    if (SKIP.has(el.tagName) || !vis(el)) return; const tag = el.tagName.toLowerCase();
    if (tag === 'svg' || tag === 'canvas' || tag === 'img' || tag === 'table') { const f = el.closest('figure')?.querySelector('figcaption'); return fig(el, tag, el.getAttribute('aria-label') || el.getAttribute('alt') || (f ? '' : '')); }
    if (tag === 'iframe' || tag === 'video') return put({ live: true, cap: clean(el.title) });
    const kids = [...el.children].filter(isBlock), text = clean(el.innerText);
    if (!kids.length) { if (!text || TOP.test(text)) return; const h = /^h([1-6])$/.exec(tag); if (h) return open(text, +h[1]); return put({ t: (tag === 'li' ? '・' : '') + word(el) }); }
    // 一排小字卡（數字＋名稱）：併成一行，不拆碎
    if (text.length && text.length <= 46 && !el.querySelector('svg,img,canvas,table,iframe,h1,h2,h3')) return put({ t: (tag === 'li' ? '・' : '') + pair(el.innerText.split(/\n+/).map(clean).filter(Boolean).join(' ')) });
    let run = ''; const flush = () => { const t = clean(run); run = ''; if (t && !TOP.test(t)) put({ t }); };
    for (const n of el.childNodes) { if (n.nodeType === 3) run += n.textContent; else if (n.nodeType === 1) { if (isBlock(n)) { flush(); walk(n); } else if (!SKIP.has(n.tagName) && vis(n)) run += n.innerText || ''; } } flush();
  };
  const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  /** 連同算好的樣式複製一份，才能單獨畫成圖 */
  const copy = (e, only) => { const c = e.cloneNode(false); if (e.nodeType !== 1) return c; const s = getComputedStyle(e), o = []; for (const k of ['color', 'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'opacity', 'fill-opacity', 'stroke-opacity', 'font', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'text-align', 'vertical-align', 'white-space', 'display', 'padding', 'margin', 'width', 'height', 'border-top', 'border-bottom', 'border-left', 'border-right', 'border-collapse', 'border-spacing', 'background-color', 'border-radius', 'box-sizing', 'visibility', 'transform']) o.push(`${k}:${s.getPropertyValue(k)}`); if (/^(TABLE|THEAD|TBODY|TFOOT|TR|TD|TH)$/.test(e.tagName)) { const i = o.findIndex((x) => x.startsWith('height:')); o.splice(i, 1); } o.push(`font-family:"Noto Sans TC","Noto Sans CJK TC","PingFang TC","Microsoft JhengHei",sans-serif`, `font-size:${s.fontSize}`, `font-weight:${s.fontWeight}`, `line-height:${s.lineHeight}`); c.removeAttribute('class'); c.setAttribute('style', o.join(';')); for (const k of e.childNodes) if (k.nodeType !== 8 && !(only && k.tagName === 'TR' && !only.has(k))) c.appendChild(copy(k, only)); return c; };
  const draw = async ({ el, rows, h: high }) => {
    const q0 = el.getBoundingClientRect(), tag = el.tagName.toLowerCase(); let r = { width: q0.width, height: high }, src = el, xml = null;
    if (tag === 'svg') { // 有些字畫到框外，連它們一起收進來
      let L = 0, T = 0, R = q0.width, B = q0.height; for (const t of el.querySelectorAll('text')) { const b = t.getBoundingClientRect(); if (!b.width) continue; L = Math.min(L, b.left - q0.left); T = Math.min(T, b.top - q0.top); R = Math.max(R, b.right - q0.left); B = Math.max(B, b.bottom - q0.top); } const m = q0.width * .15; L = Math.max(L, -m); T = Math.max(T, -m); R = Math.min(R, q0.width + m); B = Math.min(B, q0.height + m); r = { width: R - L, height: B - T };
      const q = copy(el); q.setAttribute('width', q0.width); q.setAttribute('height', q0.height); q.setAttribute('x', -L); q.setAttribute('y', -T); q.style.margin = q.style.padding = '0'; q.style.overflow = 'visible'; xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${r.width}" height="${r.height}">${new XMLSerializer().serializeToString(q)}</svg>`;
    } else if (tag === 'table') { const q = copy(el, rows), d = document.createElement('div'); q.style.margin = '0'; d.style.cssText = `position:absolute;left:0;top:0;width:${q0.width}px;visibility:hidden`; d.appendChild(q); document.body.appendChild(d); r.height = q.offsetHeight + 2; const x = new XMLSerializer().serializeToString(q); d.remove(); xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${r.width}" height="${r.height}"><foreignObject width="100%" height="100%">${x}</foreignObject></svg>`; }
    if (xml) src = await load('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml));
    const k = Math.min(2, 1400 / r.width, 1400 / r.height), w = Math.max(2, Math.round(r.width * k)), h = Math.max(2, Math.round(r.height * k)), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d', { willReadFrequently: true });
    // 它背後原本是什麼底色
    let b = el, bg = 'rgb(255,255,255)'; while (b) { const x = getComputedStyle(b).backgroundColor; if (x && !/, 0\)$|transparent/.test(x)) { bg = x; break; } b = b.parentElement; }
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = bg; c.fillRect(0, 0, w, h); c.drawImage(src, 0, 0, w, h); return createImageBitmap(cv);
  };
  addEventListener('message', async (e) => { if (e.data?.token !== token || e.data.make === undefined) return; const n = e.data.make; try { const bmp = await draw(figs[n]); post({ made: n, bmp }, [bmp]); } catch (x) { post({ made: n, err: String(x) }); } });
  const go = () => setTimeout(() => { try { for (const d of document.querySelectorAll('details')) d.open = true; walk(document.body); post({ items, all: (document.body.innerText || '').replace(/\s/g, '').length }); } catch (x) { post({ err: String(x) }); } }, 350);
  if (document.readyState === 'complete') go(); else addEventListener('load', go);
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** 去掉紙：均勻的底色變透明，深色的字和線翻成亮的，有顏色的保留顏色；照片原樣，只把邊緣化開 */
export function toLight(bmp, asPhoto = false) {
  const w = bmp.width, h = bmp.height, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(bmp, 0, 0); bmp.close?.(); const im = c.getImageData(0, 0, w, h), d = im.data, n = new Map(); let all = 0;
  const see = (x, y) => { const i = (y * w + x) * 4, k = (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3, q = n.get(k) || [0, 0, 0, 0]; q[0]++; q[1] += d[i]; q[2] += d[i + 1]; q[3] += d[i + 2]; n.set(k, q); all++; };
  for (let i = 0; i < 1600; i++) { const a = (i * .6180339) % 1, b = i / 1600; see(Math.floor(a * w), Math.floor(b * h)); } for (let x = 0; x < w; x += 4) { see(x, 0); see(x, h - 1); } for (let y = 0; y < h; y += 4) { see(0, y); see(w - 1, y); }
  const top = [...n.values()].sort((a, b) => b[0] - a[0])[0], flat = !asPhoto && top[0] / all > .30, B = [1, 2, 3].map((k) => top[k] / top[0]), light = (B[0] * .3 + B[1] * .59 + B[2] * .11) > 128;
  if (!flat) { const e = Math.max(6, Math.min(w, h) * .035); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const m = Math.min(x, y, w - 1 - x, h - 1 - y); if (m < e) { const a = m / e; d[(y * w + x) * 4 + 3] = 255 * a * a * (3 - 2 * a); } } c.putImageData(im, 0, 0); return { cv, photo: true }; }
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2], dist = Math.max(Math.abs(r - B[0]), Math.abs(g - B[1]), Math.abs(b - B[2])), a = clamp((dist - 9) / 90, 0, 1); if (!a) { d[i + 3] = 0; continue; }
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0; let R, G2, B2;
    if (light) { // 紙上的墨 → 水上的光
      const k = clamp((sat - .18) / .3, 0, 1), up = 235 / Math.max(60, mx); const hue = [r * up, g * up, b * up].map((v) => v + (255 - v) * .16), ink = [246, 238, 222]; R = ink[0] + (hue[0] - ink[0]) * k; G2 = ink[1] + (hue[1] - ink[1]) * k; B2 = ink[2] + (hue[2] - ink[2]) * k;
    } else { R = r; G2 = g; B2 = b; }
    d[i] = R; d[i + 1] = G2; d[i + 2] = B2; d[i + 3] = 255 * a;
  }
  c.putImageData(im, 0, 0); return { cv, photo: false };
}

/** 打開一份報告：回傳 { items, make(圖號), close() } */
export function readReport(html, wide = true) {
  const token = crypto.randomUUID?.() || String(Math.random()), f = document.createElement('iframe'), wait = new Map(); f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1; f.style.cssText = `position:fixed;left:-3000px;top:0;width:${wide ? 980 : 620}px;height:900px;border:0;opacity:0;pointer-events:none`;
  const code = `<script>(${reader.toString()})(${JSON.stringify(token)})</` + 'script>', i = html.lastIndexOf('</body>'); f.srcdoc = i < 0 ? html + code : html.slice(0, i) + code + html.slice(i);
  let off; const close = () => { off?.(); f.remove(); for (const w of wait.values()) w.no(new Error('closed')); wait.clear(); };
  return new Promise((ok, no) => {
    const clock = setTimeout(() => { close(); no(new Error('timeout')); }, 25000);
    const on = (e) => { if (e.source !== f.contentWindow || e.data?.token !== token) return; const m = e.data; if (m.items) { clearTimeout(clock); ok({ items: m.items, close, make: (n) => new Promise((ok2, no2) => { wait.set(n, { ok: ok2, no: no2 }); f.contentWindow.postMessage({ token, make: n }, '*'); }) }); } else if (m.made !== undefined) { const w = wait.get(m.made); wait.delete(m.made); if (w) m.bmp ? w.ok(toLight(m.bmp)) : w.no(new Error(m.err)); } else if (m.err) { clearTimeout(clock); close(); no(new Error(m.err)); } };
    addEventListener('message', on); off = () => removeEventListener('message', on); document.body.appendChild(f);
  });
}
/** 讀出來的內容排成一道水：大標題是一段，小標題跟著它走 */
export function reportItems(R, r, paras) {
  const same = (a, b) => a.replace(/\s/g, '') === b.replace(/\s/g, ''), L = R.items, i1 = L.findIndex((x) => x.t); // 大標題前面那幾個小字，併進大標題底下
  if (i1 > 0) { L[i1].say.unshift(...L.slice(0, i1).flatMap((x) => x.say)); L.splice(0, i1); } if (L[0]) L[0].say = L[0].say.filter((p) => !p.t || !same(p.t, `${r.d}${r.proj || ''}`));
  const out = []; let ch = null; L.forEach((x, i) => {
    const say = x.say.flatMap((p) => (p.fig !== undefined ? [{ pic: p, t: p.cap || '' }] : p.live ? [{ t: p.cap ? `（這裡原本是可以操作的圖：${p.cap}）` : '（這裡原本是可以操作的圖）', tone: 'soft' }] : paras(p.t).map((t) => ({ t }))));
    if (!x.t && !say.length) return; if (x.lv <= 2) ch = x.t; if (x.t && x.lv > 2 && out.length) { const o = out[out.length - 1]; if (!o.sub || o.say.length < 14) { o.say.push({ t: x.t, tone: 'gold' }, ...say); o.sub = true; return; } }
    out.push({ id: `s${i}`, t: x.t || (out.length ? '' : r.t), cap: out.length ? '' : [r.d, r.proj].filter(Boolean).join('　'), say, ch });
  }); return out;
}
