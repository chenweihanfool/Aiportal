// 做法併入業務：每一句做法落在它的步驟島上。打開一整份做法，是一條金色的路，照步驟的先後走過它寫到的每一座島。
const GOLD = [1, .86, .58], WHITE = [1, .95, .86], EMBER = [1, .60, .42];
const norm = (s) => String(s || '').replace(/[\s，。、；：:,.「」『』（）()]/g, '');
export const WAY_KIND = { step: '怎麼做', judge: '碰到這種情況', pit: '踩過的坑', law: '規定', ask: '還不知道' };
export const WAY_ORDER = ['step', 'judge', 'pit', 'law', 'ask'];

/** 這一句落在哪一步；對不到任何一步的回空字串（整個業務都適用） */
export const stopOf = (s, p) => s.on?.[p.id || p.by] || '';
/** 一份做法照步驟的先後分段：[{ stop, name, parts }]，最後一段是整個業務都適用的 */
export function wayStops(s, arch) {
  const h = arch?.harbourById.get(s.h), P = s.know?.parts || [], out = []; if (!h) return P.length ? [{ stop: '', name: '還沒歸到業務', parts: P }] : [];
  for (const q of h.route?.stops || []) { const parts = P.filter((p) => stopOf(s, p) === q.id); if (parts.length) out.push({ stop: q.id, name: q.name, parts }); }
  const rest = P.filter((p) => !out.some((o) => o.parts.includes(p))); if (rest.length) out.push({ stop: '', name: '整個業務都適用', parts: rest });
  return out;
}
export const waySummary = (s, arch) => { const L = wayStops(s, arch), n = L.filter((x) => x.stop).length, k = (s.know?.parts || []).length; return !k ? `${s.n} 份紀錄` : `${k} 句・${n ? `走過 ${n} 個步驟` : '整個業務都適用'}・${s.n} 份紀錄`; };
export const waysOf = (life, h) => (life.stars || []).filter((s) => s.h === h).sort((a, b) => b.n - a.n);
/** 海圖上的短句是不是某一句的開頭：本來就以…結尾，或全句在那裡剛好接標點 */
const cutOf = (t, full) => { const a = String(t || '').trim(), b = a.replace(/(…|\.{3})$/, ''); return !!b && full.some((x) => x.length > b.length && x.startsWith(b) && (a !== b || /^[，。、；：:,;（(—]/.test(x.slice(b.length)))); };
/** 一座步驟島上全部的做法句，分成怎麼做、碰到這種情況、坑、規定、還不知道；同一句只留一次，海圖上被截短的那一句也算同一句 */
export function waysAt(life, h, stop) {
  const out = {}, seen = new Set(), full = []; const put = (k, t, from, star) => { const n = norm(t); if (!n || seen.has(n)) return; seen.add(n); full.push(t); (out[k] ||= []).push({ t, from, star }); };
  for (const s of waysOf(life, h)) for (const p of s.know?.parts || []) if (!p.wrong && stopOf(s, p) === stop.id) put(p.k, p.now || p.t, s.t, s.id);
  const idOf = (from) => (life.stars || []).find((s) => s.t === from)?.id;
  for (const [k, L] of [['step', stop.how], ['pit', stop.watch], ['law', stop.law]]) for (const x of L || []) if (!cutOf(x.t, full)) put(k, x.t, x.from, idOf(x.from));
  return out;
}

/** 做法站在它那群業務的主島上；打開之後，每一段的名字浮在自己的島上 */
export const starAt = (arch, h) => { const m = arch?.islandByKey.get(h); return m ? { x: m.wx, y: m.peakY + 1.6, z: m.wz } : { x: 0, y: 2, z: 60 }; };
export function layWay(t, arch, inner, tall) {
  return wayStops(t.raw, arch).map((g, i) => {
    const isl = arch.islandByKey.get(g.stop ? `${t.raw.h}/${g.stop}` : t.raw.h), n = g.parts.length, pit = g.parts.some((p) => p.k === 'pit'); if (!isl) return null;
    const nm = g.name.length > (tall ? 7 : 10) ? g.name.slice(0, tall ? 6 : 9) + '…' : g.name;
    return inner({ place: 'stars', id: `${t.id}/${g.stop || 'all'}`, wk: 'wstop', owner: t, i, isl, text: `${nm}　${n} 句`, full: g.name, x: isl.wx, y: isl.peakY + (g.stop ? 1.15 : 1.6), z: isl.wz, h: tall ? 2.1 : 1.65, first: 1, col: g.stop ? (pit ? [1, .80, .64] : WHITE) : [.74, .82, .92], lamp: 0, raw: { ...g, h: t.raw.h } });
  }).filter(Boolean);
}
/** 把整群業務框進畫面，右邊留給字 */
export function wayCamera(t, arch, wide) {
  const h = t.raw.h, L = arch.islands.filter((i) => i.harbourId === h); if (!L.length) return null;
  const sel = t.wk === 'wstop' && t.isl, G = Math.PI / 180, xs = L.map((i) => i.wx), zs = L.map((i) => i.wz), x0 = Math.min(...xs) - 4, x1 = Math.max(...xs) + 4, z0 = Math.min(...zs) - 4, z1 = Math.max(...zs) + 3, asp = innerWidth / innerHeight, T = Math.tan((wide ? 21 : 26) * G), pitch = wide ? 47 : 55;
  let dist = Math.max((x1 - x0) / (2 * T * asp * (wide ? .56 : .92)), (z1 - z0) * Math.sin(pitch * G) / (2 * T * (wide ? .70 : .42))) + 5, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (sel) { dist = Math.max(20, dist * .62); cx = cx * .35 + sel.wx * .65; cz = cz * .35 + sel.wz * .65; }
  return { yaw: 0, pitch, dist, target: [cx + (wide ? dist * T * asp * .36 : 0), 0, cz + (wide ? 0 : dist * .13)] };
}
/** 路：從主島出發，順著步驟走；每一座寫到的島外面一圈金光 */
function path(L) {
  if (L.path) return L.path; const S = L.filter((q) => q.raw.stop), out = { ways: [], rings: [] };
  for (const q of L) { const r = q.isl.coastR + .5, R = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.2832; R.push([q.isl.wx + Math.cos(a) * r, .07, q.isl.wz + Math.sin(a) * r]); } out.rings.push({ q, R }); }
  // 沿著業務真正的流程走：中間這份做法沒寫到的步驟就跨過去；往回的不畫
  const at = new Map(S.map((q) => [q.raw.stop, q])), E = L[0]?.isl.harbour.route?.edges || [], order = new Map((L[0]?.isl.harbour.route?.stops || []).map((x, i) => [x.id, i])), pairs = [];
  for (const q of S) { const seen = new Set([q.raw.stop]), go = [q.raw.stop]; while (go.length) { const c = go.shift(); for (const [u, v] of E) { if (u !== c || seen.has(v) || order.get(v) < order.get(u)) continue; seen.add(v); if (at.has(v)) pairs.push([q, at.get(v)]); else go.push(v); } } }
  pairs.forEach(([A, B], i) => { const a = A.isl, b = B.isl, dx = b.wx - a.wx, dz = b.wz - a.wz, l = Math.hypot(dx, dz) || 1, s0 = (a.coastR + .5) / l, s1 = 1 - (b.coastR + .5) / l, bow = Math.min(2.4, l * .14) * (i % 2 ? 1 : -1), P = []; for (let j = 0; j <= 24; j++) { const u = j / 24, f = s0 + (s1 - s0) * u, k = Math.sin(u * Math.PI) * bow; P.push([a.wx + dx * f - dz / l * k, .07, a.wz + dz * f + dx / l * k]); } out.ways.push({ a: A, b: B, P }); });
  return (L.path = out);
}
export function drawWay(L, seg, sel, hot) {
  const p = path(L); for (const { q, R } of p.rings) { const on = sel === q || hot === q, c = q.raw.stop ? GOLD : [.62, .74, .88]; for (let i = 1; i < R.length; i++) seg(R[i - 1], R[i], c, on ? .95 : sel?.wk ? .3 : .6, on ? 3 : 2, q.raw.stop ? 0 : 1); }
  for (const w of p.ways) { const on = sel === w.a || sel === w.b; for (let i = 1; i < w.P.length; i++) { seg(w.P[i - 1], w.P[i], GOLD, on ? .95 : sel?.wk ? .4 : .75, 2.6); seg(w.P[i - 1], w.P[i], GOLD, .13, 13); } }
}
export function wayLights(L, pts, t, still) {
  const p = path(L); p.ways.forEach((w, n) => { for (let i = 0; i < 3; i++) { const f = ((i / 3 + (still ? 0 : t * .16) + n * .21) % 1) * (w.P.length - 1), j = Math.floor(f), a = w.P[j], b = w.P[Math.min(j + 1, w.P.length - 1)], e = f - j; pts.push(a[0] + (b[0] - a[0]) * e, .14, a[2] + (b[2] - a[2]) * e, 24, ...GOLD, .9); } });
  for (const { q } of p.rings) if (q.raw.parts.some((x) => x.k === 'pit')) pts.push(q.isl.wx + q.isl.coastR + .5, .16, q.isl.wz, 30, ...EMBER, .9);
}
