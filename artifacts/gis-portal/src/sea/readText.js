// 把一段話排成讀得下去的樣子：長句不當標題放大，一串東西拆成一項一行，括號裡的細節退到下一行。
// 只動排列，一個字都不丟（拿掉的只有拆行處的頓號、逗號與外層括號）。
const OPEN = '（(「『【《〈[', CLOSE = '）)」』】》〉]', END = '。！？；';
/** 走過每個字，告訴你現在在第幾層括號裡 */
function depths(s) { let d = 0; const D = []; for (const c of s) { if (CLOSE.includes(c)) d = Math.max(0, d - 1); for (let i = 0; i < c.length; i++) D.push(d); if (OPEN.includes(c)) d++; } return D; }
const cutAt = (s, marks) => { const D = depths(s), out = []; let a = 0; for (let i = 0; i < s.length; i++) if (!D[i] && marks.includes(s[i])) { out.push(s.slice(a, i)); a = i + 1; } out.push(s.slice(a)); return out.map((x) => x.trim()).filter(Boolean); };
/** 一項：名字，和它括號裡的細節 */
function entry(s) { const D = depths(s), P = [...Array(s.length).keys()].filter((k) => !D[k] && '（('.includes(s[k])), i = P[P.length - 1]; if (i === undefined || i < 2) return [s]; const end = s.search(/[）)]$/) >= 0 ? s.length - 1 : s.length, inner = s.slice(i + 1, end); return depths(s).slice(i + 1, end).every((d) => d > 0) && inner.length > 5 ? [s.slice(0, i), inner] : [s]; }
/** 一句話裡如果藏著一串東西，拆成 { lead, list, tail }；不像清單就回 null */
export function listOf(s) {
  const D = depths(s), i = [...Array(s.length).keys()].find((k) => !D[k] && '（('.includes(s[k]));
  if (i !== undefined && i > 1) { // 「新增 9 個來源（甲、乙、丙……」
    let j = s.length; for (let k = i + 1; k < s.length; k++) if (!D[k] && '）)'.includes(s[k])) { j = k; break; }
    const L = cutAt(s.slice(i + 1, j), '、；'), tail = s.slice(j + 1).replace(/^[，、。；]\s*/, ''); if (L.length >= 3 && L.join('').length / L.length >= 7) return { lead: s.slice(0, i), list: L.map(entry), tail };
  }
  const c = [...Array(s.length).keys()].find((k) => !D[k] && '：:'.includes(s[k]) && !/\d/.test(s[k + 1] || '')); // 「要準備：甲、乙、丙、丁」
  if (c !== undefined && c > 1 && c < 22) { const rest = s.slice(c + 1).trim(), D2 = depths(rest), e = [...Array(rest.length).keys()].find((k) => !D2[k] && rest[k] === '。') ?? rest.length, L = cutAt(rest.slice(0, e), '、；'); if (L.length >= 4 && L.map((x) => x.length).sort((a, b) => a - b)[L.length >> 1] >= 8) return { lead: s.slice(0, c), list: L.map(entry), tail: rest.slice(e + 1).trim() }; }
  return null;
}
/** 標題太長就只留第一個停頓以前；其餘是內文 */
export function headOf(t, max = 24) {
  const s = String(t || '').trim(); if (s.length <= max) return [s, '']; const D = depths(s);
  for (let i = 2; i < Math.min(s.length, max + 1); i++) if (!D[i] && '：:，。；！？'.includes(s[i]) && !(/\d/.test(s[i - 1]) && /\d/.test(s[i + 1] || ''))) return [s.slice(0, i), s.slice(i + 1).trim()];
  const P = [...Array(s.length).keys()].filter((k) => !D[k] && '（('.includes(s[k])), p = P[P.length - 1]; // 書名後面整段的括號：是細節，退到下面
  return p > 3 && p <= max * 1.7 && /[）)…]$/.test(s) && s.length - p > 8 ? [s.slice(0, p), s.slice(p + 1).replace(/[）)]$/, '')] : [s, ''];
}
/** 一段內文 → 一塊一塊：p 內文、li 一項、sub 那一項的細節 */
export function blocks(t) {
  const s = String(t || '').replace(/\s+/g, ' ').trim(); if (!s) return []; const l = listOf(s); if (!l) return [{ k: 'p', t: s }];
  return [{ k: 'p', t: l.lead }, ...l.list.flatMap(([a, b]) => [{ k: 'li', t: a }, ...(b ? [{ k: 'sub', t: b }] : [])]), ...blocks(l.tail)];
}
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('zh-Hant', { granularity: 'word' }) : null;
/** 不拆開的最小單位：詞、數字連同單位、英文字；標點跟著前一個，開括號跟著後一個 */
export function words(s) {
  const W = seg ? [...seg.segment(s)].map((x) => x.segment) : s.match(/[\w.\-/]+|\s+|[^\w\s]/g) || [], out = [];
  for (const w of W) { const a = out[out.length - 1]; if (a !== undefined && (/^[，。、；：！？）」』】》〉…—～%)\]!?,.:;]/.test(w) || /^\s+$/.test(w) || /[（「『【《〈([]$/.test(a) || /[\w.\-/×<>=≤≥±]$/.test(a) && /^[\w.\-/×<>=≤≥±]/.test(w) || /\d\s?$/.test(a) && /^[個件次天年月日份則條版張筆項位人分點元週小公]/.test(w))) out[out.length - 1] = a + w; else out.push(w); }
  return out;
}
/** 斷行：照詞斷，不讓最後一行只剩一兩個字。measure(字串) 回寬度；even＝標題，每行差不多長 */
export function wrap(text, max, measure, even = false) {
  const W = words(text), fill = (m) => { const L = ['']; for (const w of W) { const a = L[L.length - 1]; if (!a || measure((a + w).trimEnd()) <= m) L[L.length - 1] = a + w; else L.push(w); } return L.flatMap((x) => { const out = []; let y = x.trim(); while (y && measure(y) > max) { let n = y.length - 1; while (n > 1 && measure(y.slice(0, n)) > max) n--; out.push(y.slice(0, n)); y = y.slice(n); } if (y) out.push(y); return out; }); };
  const L = fill(max); if (L.length < 2) return L; const last = L[L.length - 1].length; if (!even && last >= 4) return L;
  for (let k = even ? .5 : .8; k < 1; k += .04) { const M = fill(max * k); if (M.length === L.length && M[M.length - 1].length >= Math.min(4, last + 2)) return M; } return L;
}
