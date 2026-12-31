// 大宗花費：一年一艘貨船停在日蝕前面。甲板由船尾到船頭是一月到十二月，每筆花費是那個月的一疊貨櫃（一層五千元）；
// 花得越多船沉得越深，船身那條金線碰到水面就是今年載滿了。貨櫃上的燈是換到的日子：買了以後日記寫到它一天，就點一盞；冷色的是不得不花的。
import { Threads } from './mind.js';
import { GLSL_COMMON } from './scene3d.js';
import { lastPart, loadWith, paidParts, spendLife } from './seaSpendData';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), G = Math.PI / 180;
const YAW = -31.8, C = [330, 215], R = [Math.cos(YAW * G), -Math.sin(YAW * G)], F = [-Math.sin(YAW * G), -Math.cos(YAW * G)];
const at = (u, v) => [C[0] + R[0] * u + F[0] * v, C[1] + R[1] * u + F[1] * v];
const HL = 17, HB = 2.7, DECK = 6.2, Y0 = 1.1, Y1 = 4.7; // 半長、半寬、甲板高、空船吃水、滿載吃水
const SLOT = 1.86, X0 = -9.3, TALL = 30; // 一個月多寬、一月從哪裡開始、整年上限換算成多高
// 遠一點的另一艘（去年的；沒有去年就是明年的空船）、放夢想清單的碼頭（還沒買的都在這裡等）：寬螢幕、直立手機各一個位置、一格多寬
const spots = (tall) => (tall ? { next: null, pier: [0, -22], step: 7.6, room: 3 } : { next: [53, 75], pier: [10, -16], step: 4.1, room: 5 });
/** 碼頭上第幾格在哪裡；最後一格留給「記一樣」 */
const berth = (P, n, i) => P.pier[0] + (i - n / 2) * P.step;
const LAMP = 1.15, STEEL = [.66, .80, .96];
const GOLD = [1, .86, .58], PALE = [.70, .78, .90], EMBER = [1, .56, .38], WHITE = [1, .95, .86];
const nt = (n) => Math.round(n).toLocaleString('en-US');
const draftOf = (load) => Y0 + (Y1 - Y0) * clamp(load, 0, 1.3);
const cam = (u, v, y, o) => { const [x, z] = at(u, v); return { yaw: YAW, target: [x, y, z], ...o }; };
const toneOf = (load) => (load > 1 ? EMBER : GOLD);

export const SPEND_PLACE = { name: '開銷', sub: '', cam: cam(2.5, 0, 4.6, { pitch: 6.5, dist: 41 }), tall: cam(0, 0, 15, { pitch: 9, dist: 86 }) };
/** 上限是哪天算的、有沒有重算過 */
export const ruleSay = (R, longDate) => (R.redo ? `上限 ${longDate(R.redo)}重算過${R.was && R.was !== R.cap ? `，原本 ${nt(R.was)}` : ''}` : R.at ? `上限照 ${longDate(R.at)}的總資產算好，整年不變` : '');
export const spendSummary = (S) => [`今年載了 ${Math.round(S.load * 100)}%`, S.left >= 0 ? `還能載 ${nt(S.left)} 元` : `超載 ${nt(-S.left)} 元`, S.keep ? `為了生活 ${nt(S.up)}、不得不花 ${nt(S.keep)}` : ''].filter(Boolean).join('・');

/** 一艘船上的貨櫃：同一個月的並排 */
function stack(S, room) {
  const tall = Math.min(TALL, room / Math.max(.01, ...S.items.map((q) => q.own / S.cap))); // 有一筆特別大就整艘一起縮，最高的那疊才不會長到畫面外
  const by = new Map(), out = []; for (const q of [...S.items, ...S.unknown]) { const m = +q.d.slice(5, 7) - 1; by.set(m, [...(by.get(m) || []), q]); }
  for (const [m, L] of by) L.sort((p, q) => p.d.localeCompare(q.d)).forEach((q, i) => {
    const w = SLOT * .9 / L.length, u = X0 + (m + .5) * SLOT + (i - (L.length - 1) / 2) * w, hh = q.own === null ? 1.0 : Math.max(.5, q.own / S.cap * tall);
    out.push({ q, tall, u, w: w * .94, hh, cap: S.cap, life: spendLife(q, S.now) });
  });
  return out;
}

export function buildCargoThings(life, tall) {
  const S = life.spend; if (!S) return null;
  const T = [], draft = draftOf(S.load), y = (h) => h - draft, boxes = [];
  const H = typeof innerHeight === 'undefined' ? 900 : innerHeight, sky = tall ? 15 + (H / 2 - 226) / (.01445 * H) : 2.7 + (H / 2 - 170) / (.0347 * H), gapY = tall ? 2.9 * Math.max(1, 800 / H) : 1.6;
  const add = (o) => { const [x, z] = at(o.u, o.v ?? 0); T.push({ place: 'spend', lamp: 0, col: WHITE, h: 1, raw: {}, ...o, x, z }); return T[T.length - 1]; };
  const P = spots(tall), { next: NEXT, pier: PIER } = P, OLD = S.prev;
  const room = tall ? 17 : 9.5; boxes.push(...stack(S, room));
  // 名字往上疊，每個都有一條直直的線落在自己那疊貨櫃上，不壓別人的線、不擋別人的字；左邊的字往左伸、右邊的往右伸，一階一階往中間疊高；從哪裡分左右都試一次，留最矮的
  const per = tall ? 1.28 : .7, gap = tall ? 2.75 : 1.65, lo = tall ? -17 : -9.6, hi = tall ? 17 : 21, len = (x) => [...x].reduce((n, c) => n + (c.charCodeAt(0) < 256 ? .58 : 1), 0) * per;

  const K = tall ? 8 : 6; // 最多疊幾排名字；再高就到搜尋列了
  const lay = (order, side) => {
    const put = []; let cost = 0;
    for (const b of order) {
      const half = b.len / 2 + .25; let got = null;
      for (let k = 0; k < K && !got; k++) for (const o of side(b) < 0 ? [-.92] : [.92]) {
        const u = clamp(b.u + o * half, lo + half, Math.max(lo + half, hi - half)), h = DECK + 2.6 + k * gap; if (Math.abs(u - b.u) > half) continue;
        if (boxes.some((c) => Math.abs(c.u - u) < half + c.w / 2 && h < DECK + c.hh + (c.q.joy.length ? LAMP + .7 : .4))) continue;
        if (put.every((c) => (c.k === k ? Math.abs(c.u - u) > c.half + half : c.k < k ? Math.abs(c.u - b.u) > c.half + .1 : Math.abs(c.b.u - u) > half + .1))) { got = { u, h, k, half, b }; break; }
      }
      got ||= { u: b.u, h: DECK + 2.6 + K * gap, k: 12, half, b }; put.push(got); cost += got.k * got.k;
    }
    return { put, cost };
  };
  for (const b of boxes) { b.text = b.q.own === null ? (tall ? b.q.t : `${b.q.t}　沒寫金額`) : `${b.q.t}　${nt(b.q.own)}`; b.len = len(b.text); }
  const row = [...boxes].sort((p, q) => p.u - q.u); let best = null;
  for (let m = 0; m <= row.length; m++) { const c = lay([...row.slice(0, m), ...row.slice(m).reverse()], (b) => (row.indexOf(b) < m ? -1 : 1)); if (!best || c.cost < best.cost) best = c; }
  for (const at0 of best.put) {
    const b = at0.b, q = b.q, text = b.text;
    b.th = add({ id: q.id, cg: q.own === null ? 'dark' : 'box', text, full: q.t, u: at0.u, v: -HB, y: y(at0.h), col: q.own === null ? PALE : q.keep ? STEEL : WHITE, d: q.d, raw: q, b, first: 0 });
  }
  if (!tall) for (let m = 0; m < 12; m++) add({ id: `m${m + 1}`, sign: true, cg: 'month', text: m ? String(m + 1) : '1 月', u: X0 + (m + .5) * SLOT, v: -HB - .1, y: Math.max(.2, y(DECK - 1.0)), h: .7, col: [.62, .70, .80] });
  const wet = y(Y1) < .8; // 快滿或超載：線已經貼著水面或在水下，字浮在水面上才讀得到
  add({ id: 'line', sign: true, cg: 'line', text: S.load > 1 ? `滿載線在水下　${nt(S.cap)} 元` : `滿載線　${nt(S.cap)} 元`, u: tall ? 0 : 21.5, v: tall ? -HB - .7 : -HB, y: wet ? (tall ? .3 : .55) : y(Y1) + (tall ? .25 : -.75), h: .9, col: S.load > 1 ? EMBER : GOLD });
  // 船名與水位停在搜尋列下面：船越輕浮得越高、視窗越矮離搜尋列越近，兩個都要讓
  const top = Math.min(Math.min(y(DECK), 2.75) + (tall ? 28.9 : 10), sky), uL = tall ? -7 : -14.5;
  const ship = add({ id: String(S.year), cg: 'ship', first: 2, text: `${S.year}　載了 ${Math.round(S.load * 100)}%`, full: `${S.year} 年的大宗花費`, u: uL, v: -HB, y: top, h: 1.9, col: toneOf(S.load), raw: S });
  add({ id: 'left', sign: true, cg: 'line', first: 1, text: S.left >= 0 ? `還能載 ${nt(S.left)} 元` : `超載 ${nt(-S.left)} 元`, u: uL, v: -HB, y: top - gapY, h: 1, col: WHITE });
  if (boxes.some((b) => b.q.joy.length)) add({ id: 'lamp', sign: true, cg: 'line', text: '一盞燈＝日記寫到它的一天', u: tall ? uL : -10.5, v: tall ? -HB : -7, y: tall ? top - gapY * 1.9 : .5, h: .75, col: [1, .80, .50] });
  const oldBoxes = OLD ? stack(OLD, room) : [], oldDraft = OLD ? draftOf(OLD.load) : Y0;
  const prev = OLD && add({ id: String(OLD.year), cg: 'ship', prev: true, first: 1, text: `${OLD.year}　載了 ${Math.round(OLD.load * 100)}%`, full: `${OLD.year} 年的大宗花費`, u: NEXT ? NEXT[0] : 9, v: NEXT ? NEXT[1] - 5 : -HB, y: NEXT ? DECK - oldDraft + 1.6 + Math.max(4, ...oldBoxes.map((b) => b.hh)) : top, h: NEXT ? 1.5 : 1.1, col: toneOf(OLD.load), raw: OLD });
  if (!OLD && NEXT) add({ id: 'next-year', sign: true, cg: 'far', text: `${S.year + 1}　還是空船`, u: NEXT[0], v: NEXT[1] - 5, y: 3.6, h: 1.1, col: PALE });
  const W = S.wish.slice(0, P.room - 1), next = [];
  W.forEach((q, i) => { const hh = q.price === null ? 1.5 : clamp(q.price / S.cap * TALL * .3, .8, 2.4), n = nt(q.price ?? 0); next.push(add({ id: q.id, cg: 'next', first: .5, text: q.price === null ? q.t : `${q.t}　${n}`, full: q.t, u: berth(P, W.length, i), v: PIER[1], y: hh + .55 + (i % 2 ? (tall ? 2.2 : H < 900 ? 1.05 : 0) : 0), h: .9, col: [.72, .92, 1], raw: q, d: q.said[0].d, hh })); });
  next.push(add({ id: 'add', cg: 'add', text: '＋ 記一樣', full: '夢想清單：記一樣', u: berth(P, W.length, W.length), v: PIER[1], y: 2.05, h: .9, col: [.72, .92, 1], hh: 1.4 }));
  // 碼頭擺不下的：平常不畫，從「夢想清單」點進去才出現在碼頭上方
  for (const q of S.wish.slice(W.length)) add({ id: q.id, cg: 'next', more: true, text: q.price === null ? q.t : `${q.t}　${nt(q.price)}`, full: q.t, u: PIER[0], v: PIER[1], y: 5.2, h: .9, col: [.72, .92, 1], raw: q, d: q.said[0].d });
  const dockLen = (W.length + 1) * P.step + 1;
  add({ id: 'wish', cg: 'wish', text: `夢想清單　${S.wish.length} 樣`, full: '夢想清單', u: tall ? 0 : PIER[0] - dockLen / 2 - 2.9, v: PIER[1] - (tall ? 9 : 0), y: tall ? .3 : .9, h: 1.05, col: GOLD });
  return { S, things: T, NEXT, PIER, dockLen, boxes, old: oldBoxes, oldDraft, ship, prev, next, draft, now: S.now };
}

export function cargoShows(t, w) {
  const s = w.sel; if (t.more) return t === s ? 1 : 0; if (!s || s.place !== 'spend') return 1;
  const dock = (x) => x.cg === 'next' || x.cg === 'add' || x.cg === 'wish';
  return t === s || (dock(s) && dock(t)) || (!dock(s) && !s.prev && t.cg === 'month') || (s.cg === 'ship' && !s.prev && t.cg !== 'far' && !t.prev && !dock(t)) ? 1 : 0;
}
export function cargoCamera(t, wide) {
  if (t.prev && wide) { const [u, v] = spots(false).next; return cam(u + 10, v, 4.6, { pitch: 6.5, dist: 47 }); }
  if (t.cg === 'ship') return wide ? cam(10, 0, 4.6, { pitch: 6.5, dist: 47 }) : cam(0, 0, -4, { pitch: 9, dist: 86 });
  const dock = t.cg === 'next' || t.cg === 'add' || t.cg === 'wish', u = dock ? t.u : t.b.u, v = dock ? spots(!wide).pier[1] : 0;
  if (t.cg === 'wish') return wide ? cam(u + 4, v, 2, { pitch: 8, dist: 30 }) : cam(u, v, -5, { pitch: 10, dist: 50 });
  return wide ? cam(u + 6, v, dock ? 1.6 : 6, { pitch: dock ? 8 : 7, dist: dock ? 21 : 25 }) : cam(u, v, dock ? -5 : -1, { pitch: 9, dist: 40 });
}

export function cargoNote(t, { esc, longDate, LIFE }) {
  const S = LIFE.spend, q = t.raw, p = (x) => (x ? `<p>${esc(x)}</p>` : ''), row = (d, x) => `<p><span class="tn-d">${esc(d)}</span>${esc(x)}</p>`, link = (d, q, x) => `<p><span class="tn-d">${esc(d)}</span><a href="#sea/spend/${encodeURIComponent(q.id)}">${esc(q.t)}</a>${esc(x)}</p>`, cap = (x) => `<div class="tn-cap">${esc(x)}</div>`, md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
  const head = (w, h) => `<div class="tn-when">${esc(w)}</div><h2>${esc(h)}</h2>`;
  const day = (x) => (x.own === null ? '' : `，一天 ${nt(x.own / x.joy.length)} 元`);
  const got = (x) => ({ keep: () => cap('不得不花的，不拿來比換到什麼'), wait: () => cap(x.use && x.use > S.now ? `${longDate(x.use)}才開始，還看不出換到什麼` : '才剛買，還看不出換到什麼'), quiet: () => cap('買了以後日記沒再寫到它（沒寫不等於沒用）'), lit: () => cap(`換到 ${x.joy.length} 天寫進日記的日子${day(x)}`) + x.joy.map((j) => row(md(j.d), `「${j.q}」`)).join('') }[spendLife(x, S.now)]());
  if (t.cg === 'ship') {
    const S = q, R = S.rule; // 去年那艘也走這裡
    const all = [...S.items, ...S.unknown], of = (k) => all.filter((x) => spendLife(x, S.now) === k), names = (L) => L.map((x) => x.t).join('、');
    const life = cap('換到什麼') + of('lit').map((x) => row(`${x.joy.length} 天`, `${x.t}${day(x)}`)).join('') + (of('quiet').length ? row('沒再寫到', names(of('quiet'))) : '') + (of('wait').length ? row('還太早', names(of('wait'))) : '') + (of('keep').length ? row('不得不花', names(of('keep'))) : '');
    const due = S.items.map((x) => ({ x, left: x.parts ? x.parts - paidParts(x, S.now) : 0 })).filter((o) => o.left > 0), sum = due.reduce((n, o) => n + o.x.price / o.x.parts * o.left, 0), end = due.map((o) => lastPart(o.x)).sort().pop() || '';
    return head(`上限 ${nt(S.cap)} 元・單筆 ${nt(S.min)} 元以上才上船`, `載了 ${nt(S.used)} 元，${S.left >= 0 ? `${t.prev ? '剩' : '還能載'} ${nt(S.left)} 元` : `超載 ${nt(-S.left)} 元`}`)
      + [...S.items].sort((a, b) => b.own - a.own).map((x) => (t.prev ? row(md(x.d), `${x.t}　${nt(x.own)}（${Math.round(x.own / S.cap * 100)}%）`) : link(md(x.d), x, `　${nt(x.own)}（${Math.round(x.own / S.cap * 100)}%）`))).join('')
      + life + (due.length ? cap(`分期還沒繳完，約 ${nt(sum)} 元，最晚繳到 ${+end.slice(0, 4)} 年 ${+end.slice(5)} 月`) + due.map((o) => row(`剩 ${o.left} 期`, `${o.x.t}，每期約 ${nt(o.x.price / o.x.parts)}`)).join('') : '')
      + (S.unknown.length ? cap(`沒寫金額，沒算進來：${S.unknown.map((x) => x.t).join('、')}`) : '')
      + cap(ruleSay(R, longDate)) + (S.past.length ? cap('往年') + S.past.map((x) => row(String(x.year), `載了 ${Math.round(x.load * 100)}%（${nt(x.used)}／${nt(x.cap)}）`)).join('') : '');
  }
  const near = () => {
    const all = [S, S.prev].flatMap((s) => (s ? [...s.items, ...s.unknown] : [])).filter((x) => !x.keep), lit = all.filter((x) => x.joy.length && x.own !== null).sort((a, b) => a.own / a.joy.length - b.own / b.joy.length), quiet = all.filter((x) => spendLife(x, S.now) === 'quiet');
    return lit.length || quiet.length ? cap('花大錢前先看買過的') + lit.slice(0, 2).map((x) => row('有換到', `${x.t}，${x.joy.length} 天寫進日記，一天 ${nt(x.own / x.joy.length)} 元`)).join('') + (quiet.length ? row('沒再寫到', quiet.map((x) => x.t).join('、')) : '') : '';
  };
  const room = S.left >= 0 ? `今年還能載 ${nt(S.left)} 元` : `今年已經超載 ${nt(-S.left)} 元`;
  if (t.cg === 'add') return head('夢想清單', '記一樣想買的') + p('想到就先記下來，不急著買。之後每次在日記提到它，都會接在後面。') + cap(room);
  if (t.cg === 'wish') return head(`想買、還沒買的 ${S.wish.length} 樣`, '夢想清單') + S.wish.map((w) => link(md(w.said[0].d), w, `　${w.price === null ? '還沒寫價格' : `${nt(w.price)} 元`}`)).join('') + cap(room) + near();
  if (t.cg === 'next') {
    const k = loadWith(S, q), n = Math.round((Date.parse(S.now) - Date.parse(q.said[0].d)) / 864e5);
    return head(n > 0 ? `想要 ${n} 天了・提過 ${q.said.length} 天` : '今天剛記下', q.t) + q.said.map((j) => row(md(j.d), `「${j.q}」`)).join('')
      + p(k === null ? `還沒寫價格。${room}` : k > 1 ? `要 ${nt(q.price)} 元，現在買今年會到 ${Math.round(k * 100)}%，超過上限` : `要 ${nt(q.price)} 元，現在買今年會從 ${Math.round(S.load * 100)}% 到 ${Math.round(k * 100)}%`) + near();
  }
  if (q.own === null) return head(longDate(q.d), q.t) + got(q) + cap(`日記沒寫多少錢，所以沒算進水位。那天寫的是：${q.q}`);
  const paid = paidParts(q, S.now);
  return head(longDate(q.d), `${q.t}　${nt(q.own)} 元`) + p(`占全年上限 ${Math.round(q.own / S.cap * 100)}%`) + got(q)
    + (q.share ? p(`原價 ${nt(q.price)}，${q.share}`) : '') + (q.parts ? p(`分 ${q.parts} 期，每期約 ${nt(q.price / q.parts)} 元；推算繳了 ${paid} 期`) : '') + (q.q ? cap(`日記：${q.q}`) : '');
}

/** 船和夢想清單點得到的幾句話：都是跟 HERMES 說，寫進日記之後清單才會變 */
const WRITE = '\n（請把這句照原文寫進今天的日記）'; // 知識庫的程式認的是這幾句原文
const nm = (t) => t.full.replace(/「/g, '『').replace(/」/g, '』'); // 名字裡的引號會讓句子斷在錯的地方
export const wishSays = (t) => (t.cg === 'ship' ? [{ k: 'redo', label: '重算上限', text: '重算開銷上限' }] : t.cg === 'add' ? [{ k: 'add', label: '寫一樣', text: '夢想清單 加一樣：\n大概多少錢：\n為什麼想要：' }]
  : [{ k: 'price', label: '補價格', text: `夢想清單「${nm(t)}」大概要 元` }, { k: 'bought', label: '買了', text: `夢想清單「${nm(t)}」買了，花了 元` }, { k: 'drop', label: '不想要了', text: `夢想清單「${nm(t)}」不想要了，原因：` }]).map((x) => ({ ...x, text: x.text + WRITE }));

// ── 立體的船 ──
/** 一個頂點：位置、法線、材質、材質參數 */
const quad = (V, a, b, c, d, n, m, k) => { for (const q of [a, b, c, a, c, d]) V.push(...q, ...n, m, ...(k ? k(q) : [0, 0])); };
function box(V, u, y, v, w, h, d, m, k) {
  const x0 = u - w / 2, x1 = u + w / 2, y1 = y + h, z0 = v - d / 2, z1 = v + d / 2;
  quad(V, [x0, y, z0], [x1, y, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], m, k); quad(V, [x1, y, z1], [x0, y, z1], [x0, y1, z1], [x1, y1, z1], [0, 0, 1], m, k);
  quad(V, [x0, y, z1], [x0, y, z0], [x0, y1, z0], [x0, y1, z1], [-1, 0, 0], m, k); quad(V, [x1, y, z0], [x1, y, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], m, k);
  quad(V, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0], m, k);
}
function hull(V) {
  const NS = 56, NY = 8, beam = (t) => (t < -.72 ? .84 + .16 * (t + 1) / .28 : t > .5 ? 1 - Math.pow((t - .5) / .5, 2.3) : 1), sheer = (t) => 1.25 * Math.pow(Math.max(0, (t - .45) / .55), 2) + .25 * Math.pow(Math.max(0, (-t - .7) / .3), 2);
  const P = (i, j, sd) => { const t = -1 + 2 * i / NS, k = j / NY, y = k * (DECK + sheer(t)); return [t * HL + (t > .5 ? (t - .5) / .5 * (k - .6) * 2.6 : 0), y, sd * HB * Math.max(.015, beam(t)) * (.70 + .30 * Math.pow(k, .55))]; };
  for (const sd of [-1, 1]) for (let i = 0; i < NS; i++) for (let j = 0; j < NY; j++) {
    const a = P(i, j, sd), b = P(i + 1, j, sd), c = P(i + 1, j + 1, sd), d = P(i, j + 1, sd), e = b.map((v, q) => v - a[q]), f = d.map((v, q) => v - a[q]);
    let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = Math.hypot(...n) || 1; n = n.map((v) => v / l * (n[2] * sd < 0 ? -1 : 1)); quad(V, a, b, c, d, n, 0);
  }
  for (let i = 0; i < NS; i++) { const y = (q) => [q[0], q[1] - .28, q[2]]; quad(V, y(P(i, NY, -1)), y(P(i + 1, NY, -1)), y(P(i + 1, NY, 1)), y(P(i, NY, 1)), [0, 1, 0], 1); }
  quad(V, P(0, 0, 1), P(0, 0, -1), P(0, NY, -1), P(0, NY, 1), [-1, 0, 0], 0);
  box(V, -13.1, DECK - .3, 0, 4.0, 2.0, 4.4, 2); box(V, -13.2, DECK + 1.7, 0, 3.3, 1.5, 3.9, 2); box(V, -13.0, DECK + 3.2, 0, 2.7, 1.3, 4.6, 3);
  box(V, -14.5, DECK + 3.2, 0, 1.0, 2.5, 1.2, 2); box(V, -12.6, DECK + 4.5, 0, .10, 2.4, .10, 2); box(V, 14.4, DECK + .6, 0, .10, 3.2, .10, 2);
}

export class Cargo {
  constructor(gl, meta) {
    this.gl = gl; this.meta = meta; this.pen = new Threads(gl, null, null, null);
    const V = []; hull(V); this.nHull = V.length / 9;
    for (const b of [...meta.boxes, ...meta.old]) {
      const q = b.q, paid = q.parts ? paidParts(q, meta.now) / q.parts : 1; b.from = V.length / 9;
      box(V, b.u, DECK - .28, 0, b.w, b.hh, q.own === null ? 2.2 : 3.4, q.own === null ? 5 : 4, (p) => [(p[1] - DECK + .28) / b.tall * b.cap / 5000, paid * b.hh]);
      b.n = V.length / 9 - b.from;
    }
    const L = meta.dockLen, x0 = L / 2 - .3; this.pier = V.length / 9; box(V, 0, 0, 0, L, .5, 3.6, 6); for (const x of [-x0, x0]) box(V, x, .5, -1.5, .22, .8, .22, 6); this.nPier = V.length / 9 - this.pier;
    for (const t of meta.next) { t.from = V.length / 9; if (t.cg === 'add') { box(V, t.u - meta.PIER[0], .5, .1, 1.5, .10, 1.5, 6); for (const [a, b] of [[-.7, -.6], [.7, -.6], [-.7, .8], [.7, .8]]) box(V, t.u - meta.PIER[0] + a, .5, b, .10, t.hh, .10, 6); } else box(V, t.u - meta.PIER[0], .5, .1, 1.7, t.hh, 1.7, 5); t.n = V.length / 9 - t.from; }
    this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW);
    [[3, 0], [3, 12], [3, 24]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 36, o); }); gl.bindVertexArray(null);
    this._program();
  }
  _program() {
    const gl = this.gl, sh = (k, src) => { const o = gl.createShader(k); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; }, p = this.p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec3 a_p; layout(location=1) in vec3 a_n; layout(location=2) in vec3 a_m;
      uniform mat4 u_VP; uniform vec3 u_o, u_eye; uniform vec2 u_R, u_F; uniform float u_mir, u_roll; out vec3 l, w, n, m;
      void main(){ l = a_p; m = a_m; vec3 q = a_p; q.y += q.z * u_roll; w = vec3(u_o.x + u_R.x * q.x + u_F.x * q.z, q.y + u_o.y, u_o.z + u_R.y * q.x + u_F.y * q.z);
        n = vec3(u_R.x * a_n.x + u_F.x * a_n.z, a_n.y, u_R.y * a_n.x + u_F.y * a_n.z);
        if (u_mir > .5) { vec3 r = vec3(w.x, -max(w.y, .001), w.z); vec4 c = u_VP * vec4(r, 1.); vec3 s = mix(u_eye, r, u_eye.y / max(u_eye.y - r.y, .001)); vec4 d = u_VP * vec4(s, 1.); c.z = (d.z / d.w - .00004) * c.w; gl_Position = c; }
        else gl_Position = u_VP * vec4(w, 1.); }`));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, GLSL_COMMON + `
      in vec3 l, w, n, m; uniform vec3 u_eye, u_tone; uniform float u_t, u_mir, u_hot, u_dim, u_marks, u_joy, u_keep; out vec4 o;
      float ln(float d, float k){ float e = fwidth(d) + .0001; return smoothstep(k + e, k, abs(d)); }
      void main(){
        if (w.y < 0.) discard;
        vec3 N = normalize(n), V = normalize(u_eye - w); float D = length(u_eye - w), sun = max(dot(N, SUN_DIR), 0.), front = max(dot(N, normalize(vec3(-.55, .42, .72))), 0.), rim = pow(1. - max(dot(N, V), 0.), 3.);
        vec3 b = vec3(.030, .042, .060), g = vec3(0.);
        if (m.x < .5) { // 船身：滿載線以下漆紅，刻度在船頭那側
          b = mix(vec3(.060, .018, .014), vec3(.013, .020, .032), smoothstep(${Y1.toFixed(2)} - .03, ${Y1.toFixed(2)} + .03, l.y)); b *= .88 + .12 * step(.03, abs(fract(l.x * .42) - .5));
          float mark = 0.; for (int i = 1; i < 4; i++) { float yy = ${Y0.toFixed(2)} + ${(Y1 - Y0).toFixed(2)} * float(i) * .25; mark = max(mark, ln(l.y - yy, .035) * step(11.6, l.x) * step(l.x, 12.9)); }
          g += (vec3(.55, .62, .70) * mark + u_tone * ln(l.y - ${Y1.toFixed(2)}, .055) * 1.15) * u_marks;
        } else if (m.x < 1.5) b = vec3(.040, .036, .034);
        else if (m.x < 2.5) b = vec3(.070, .078, .088);
        else if (m.x < 3.5) { b = vec3(.060, .066, .076); float win = step(.30, fract(l.x * 1.6 + l.z * 1.2)) * step(${(DECK + 3.65).toFixed(2)}, l.y) * step(l.y, ${(DECK + 4.15).toFixed(2)}) * step(abs(N.y), .5); g += vec3(1., .70, .36) * win * .85; }
        else if (m.x < 4.5) { // 貨櫃：一層五千元；分期還沒繳的部分只剩框
          float k = fract(m.y), lay = floor(m.y), seam = min(ln(k, .035) + ln(k - 1., .035), 1.), rib = .82 + .18 * step(.5, fract(l.x * 4.2 + l.z * 3.)); float own = step(l.y - ${(DECK - .28).toFixed(2)}, m.z);
          vec3 c = mix(vec3(.50, .27, .10), vec3(.62, .37, .15), mod(lay, 2.)); c *= .10 + .42 * u_joy; c = mix(c, vec3(.045, .070, .100) * (.85 + .3 * mod(lay, 2.)), u_keep); b = c * mix(.42, 1., own) * rib * (1. - seam * .7);
          g += (own > .5 ? mix(vec3(.20, .095, .028), vec3(.03, .05, .075), u_keep) * rib * (.25 + 1.5 * u_joy) + vec3(1., .60, .24) * u_joy * .34 * exp(-(m.z - l.y + ${(DECK - .28).toFixed(2)}) * 1.1) : (mix(vec3(.20, .095, .028), vec3(.03, .05, .075), u_keep) * rib * (.08 + .8 * u_joy) + vec3(.62, .40, .18) * seam * .55)) * (1. - seam * own) * (.45 + .55 * step(.01, u_joy)) * (1. + u_hot * 1.1);
        } else if (m.x < 5.5) { b = vec3(.040, .050, .064) * (.8 + .2 * sin(l.x * 7. + l.y * 5.)); g += vec3(.06, .085, .115) * (.6 + 1.4 * u_hot); }
        else b = vec3(.060, .046, .034) * (.75 + .25 * step(.12, fract(l.x * 1.4)));
        vec3 col = b * (.30 + front * .95) + b * vec3(1., .62, .34) * sun * 1.8 + vec3(1., .56, .26) * rim * .10 + g;
        col += vec3(1., .74, .44) * exp(-w.y * 7.) * .10 * u_marks; col *= mix(.55, 1., smoothstep(0., .9, w.y)) * u_dim;
        col = mix(col, hazeCol(-V), 1. - exp(-D * D * .0000200));
        if (u_mir > .5) { float a = .34 * exp(-w.y * .16) * (.75 + .25 * sin(w.y * 9. + u_t * 1.6 + l.x)); o = vec4(tonemap(col, gl_FragCoord.xy, u_t), a); } else o = vec4(tonemap(col, gl_FragCoord.xy, u_t), 1.);
      }`));
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const L = {}; this.u = (k) => (L[k] ??= gl.getUniformLocation(p, k));
  }
  draw(s, t, w) {
    if (w.place !== 'spend') { const dx = s.eye[0] - C[0], dz = s.eye[2] - C[1]; if (dx * dx + dz * dz > 150 * 150) return; }
    const gl = this.gl, M = this.meta, { NEXT, PIER } = M, still = s.reducedMotion, T = still ? 0 : t, bob = Math.sin(T * .7) * .05, own = w.sel?.place === 'spend' ? w.sel : null, tone = toneOf((own?.prev ? own.raw : M.S).load), swap = own?.prev && !NEXT; // 手機只擺得下一艘：看去年時換成去年的貨
    gl.useProgram(this.p); gl.bindVertexArray(this.vao); gl.uniformMatrix4fv(this.u('u_VP'), false, s.VP); gl.uniform3fv(this.u('u_eye'), s.eye); gl.uniform2fv(this.u('u_R'), R); gl.uniform2fv(this.u('u_F'), F); gl.uniform1f(this.u('u_t'), T); gl.uniform3fv(this.u('u_tone'), tone);
    const put = (u, v, y, roll, marks) => { const [x, z] = at(u, v); gl.uniform3f(this.u('u_o'), x, y, z); gl.uniform1f(this.u('u_roll'), roll); gl.uniform1f(this.u('u_marks'), marks); };
    const load = (b) => { gl.uniform1f(this.u('u_keep'), b.q.keep ? 1 : 0); gl.uniform1f(this.u('u_joy'), { lit: 1, wait: .28, keep: .5, quiet: 0 }[b.life]); gl.drawArrays(gl.TRIANGLES, b.from, b.n); };
    const all = () => {
      gl.uniform1f(this.u('u_hot'), 0); gl.uniform1f(this.u('u_dim'), .8); if (NEXT) { put(NEXT[0], NEXT[1], bob - M.oldDraft, 0, .7); gl.drawArrays(gl.TRIANGLES, 0, this.nHull); for (const b of M.old) load(b); }
      gl.uniform1f(this.u('u_dim'), 1); put(0, 0, bob - (swap ? M.oldDraft : M.draft), Math.sin(T * .5) * .006, 1); gl.drawArrays(gl.TRIANGLES, 0, this.nHull);
      if (swap) for (const b of M.old) load(b); else for (const b of M.boxes) { gl.uniform1f(this.u('u_hot'), Math.max(b.th.hw || 0, own === b.th ? 1 : 0)); gl.uniform1f(this.u('u_dim'), own?.b && own !== b.th ? .38 : 1); load(b); }
      gl.uniform1f(this.u('u_dim'), 1); gl.uniform1f(this.u('u_hot'), 0); put(PIER[0], PIER[1], Math.sin(T * .9 + 1) * .05 - .1, 0, 0); gl.drawArrays(gl.TRIANGLES, this.pier, this.nPier); for (const q of M.next) { gl.uniform1f(this.u('u_hot'), Math.max(q.hw || 0, own === q ? 1 : 0)); gl.drawArrays(gl.TRIANGLES, q.from, q.n); }
    };
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.uniform1f(this.u('u_mir'), 1); all();
    gl.disable(gl.BLEND); gl.depthMask(true); gl.uniform1f(this.u('u_mir'), 0); all(); gl.bindVertexArray(null);
    // 名字到貨櫃的引線、滿載線往外延伸
    const V = [], px = s.dpr || 1, seg = (a, b, c, al, wd) => V.push(a[0], a[1], a[2], wd * px, b[0], b[1], b[2], 0, c[0], c[1], c[2], al), P = (u, y) => { const [x, z] = at(u, -HB); return [x, y, z]; };
    for (const b of M.boxes) if (b.th.a > .05) seg(P(b.u, b.th.y - .15), P(b.u, DECK + b.hh - M.draft - .2 + (b.q.joy.length ? LAMP * 1.15 : 0)), b.th.col, .42 * b.th.a, 1.1);
    if (!swap) for (const b of M.boxes) for (const [u, h] of this._lamps(b)) seg(P(u, DECK + b.hh - .28 - M.draft), P(u, h), [1, .72, .40], own?.b && own !== b.th ? .15 : .55, .9);
    seg(P(HL - .5, Y1 - (swap ? M.oldDraft : M.draft)), P(HL + 9, Y1 - (swap ? M.oldDraft : M.draft)), tone, own ? .25 : .75, 1.6); this.pen.flush(s, t, V);
  }
  /** 每盞燈的位置：平均排在自己那疊貨櫃上 */
  _lamps(b) { const n = b.q.joy.length, k = Math.min(n, 12); return Array.from({ length: k }, (_, i) => [b.u + (k > 1 ? (i / (k - 1) - .5) * b.w * .82 : 0), DECK + b.hh - .28 - this.meta.draft + LAMP * (k > 5 && i % 2 ? .62 : 1)]); }
  lights(pts, t, s, w) {
    if (w.place !== 'spend') return; const M = this.meta, { NEXT, PIER } = M, p = (u, y, v, z, c, a) => { const [x, q] = at(u, v); pts.push(x, y, q, z, c[0], c[1], c[2], a); };
    p(-13, DECK + 3.9 - M.draft, -2.6, 90, [1, .66, .32], .35); p(14.4, DECK + 3.9 - M.draft, 0, 30, [1, .86, .6], .9); p(-12.6, DECK + 7 - M.draft, 0, 30, [1, .86, .6], .9);
    const own = w.sel?.place === 'spend' ? w.sel : null; if (!own?.prev || NEXT) for (const b of M.boxes) for (const [u, h] of this._lamps(b)) { const [x, z] = at(u, -HB); pts.push(x, h, z, 34, 1, .74, .38, own?.b && own !== b.th ? .25 : 1); }
    if (NEXT) p(NEXT[0] - 13, DECK + 3.9 - M.oldDraft, NEXT[1] - 2.6, 50, [1, .70, .4], .30); for (const x of [-1, 1]) p(PIER[0] + x * (M.dockLen / 2 - .3), 1.5, PIER[1] - 1.5, 40, [.6, .88, 1], .8);
  }
  _rect(u, v, y0, y1, hw, min, w) { const [x, z] = at(u, v), a = w.s.project(x, y0, z), b = w.s.project(x, y1, z); if (!a || !b) return null; const k = Math.max(min, hw * (a.y - b.y) / (y1 - y0)); return { x: a.x, left: a.x - k, right: a.x + k, top: b.y, bottom: a.y }; }
  /** 沒點到名字時：貨櫃、碼頭上的箱子、最後是整艘船。並排很窄的取最近的那一疊，不管它的名字有沒有出現 */
  at(px, py, w) {
    if (w.place !== 'spend') return null;
    const M = this.meta, swap = w.sel?.prev && !M.NEXT, near = [], put = (t, r) => { if (r && px > r.left - 5 && px < r.right + 5 && py > r.top - 5 && py < r.bottom + 5) near.push([Math.abs(px - r.x), t]); };
    for (const t of M.next) put(t, this._rect(t.u, t.v - .8, .4, .5 + t.hh, .85, 10, w));
    if (!near.length && !swap) for (const b of M.boxes) put(b.th, this._rect(b.u, -1.7, DECK - M.draft, DECK - M.draft + b.hh, b.w * .5, 9, w));
    if (near.length) return near.sort((a, b) => a[0] - b[0])[0][1];
    const hull = (t, u, v, d) => { const [x0, z0] = at(u - HL, v), [x1, z1] = at(u + HL, v), a = w.s.project(x0, 0, z0), b = w.s.project(x1, 0, z1), c = w.s.project(x0, DECK - d + (v ? 2 : 0), z0); return t && a && b && c && px > Math.min(a.x, b.x) && px < Math.max(a.x, b.x) && py > c.y && py < Math.max(a.y, b.y) ? t : null; };
    return hull(swap ? M.prev : M.ship, 0, -HB, swap ? M.oldDraft : M.draft) || (M.NEXT ? hull(M.prev, M.NEXT[0], M.NEXT[1] - HB, M.oldDraft) : null);
  }
  /** 驗收用：每一疊貨櫃在畫面上的框 */
  spots(w) { return this.meta.boxes.map((b) => ({ id: b.q.id, ...this._rect(b.u, -1.7, DECK - this.meta.draft, DECK - this.meta.draft + b.hh, b.w * .5, 9, w) })); }
  dispose() { this.pen.dispose(); this.gl.deleteBuffer(this.buf); this.gl.deleteVertexArray(this.vao); this.gl.deleteProgram(this.p); }
}
