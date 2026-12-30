// 想法的狀態：點一下就把要跟 HERMES 說的那句話複製起來，貼到 HERMES 就好。入口網自己不改狀態，等日記寫進去才會變。
// 句型是跟知識庫約定好的（kb-pipeline docs/ideas.md），一律用 actionMessage 產生，不要在這裡自己組字。
import { actionMessage, nextActions, stageOf } from '../ideasView';

const LABEL = { done: '做完了', focus: '開始做', archive: '先擱著', unfocus: '先不急', reopen: '重新拿出來' };
const ORDER = ['done', 'focus', 'unfocus', 'archive', 'reopen'];
const FALLBACK = { land: 'done', drop: 'dropped', open: 'new' };
const statusOf = (i) => i.st || FALLBACK[i.b] || 'new';
/** 還沒定案（候選、正在做）：文字版清單只在這些旁邊放按鈕 */
export const ideaPending = (i) => stageOf(statusOf(i)) === 'candidate';
/** 這個想法現在點得到的狀態，做完了排最前 */
export const ideaSays = (i) => nextActions(statusOf(i)).slice().sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((k) => ({ k, label: LABEL[k], text: actionMessage({ id: i.id, title: i.t }, k) }));

/** 複製；沒有剪貼簿權限時退回選取複製 */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 往下試舊方法 */ }
  const at = document.activeElement, a = document.createElement('textarea');
  a.value = text; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;left:0;top:0;opacity:0';
  document.body.appendChild(a); a.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
  a.remove(); at?.focus?.({ preventScroll: true }); return ok;
}

/** 一排狀態字。said 記住這次點過哪個，換頁籤、重畫時還在 */
export function ideaSayRow(i, said) {
  const box = document.createElement('div'), row = document.createElement('div'), out = document.createElement('div');
  box.className = 'idea-say'; row.className = 'tn-act'; out.className = 'idea-say-out'; out.setAttribute('role', 'status'); box.append(row, out);
  const draw = () => {
    const s = said.get(i.id);
    for (const b of row.children) b.setAttribute('aria-pressed', String(!!s && s.k === b.dataset.say));
    out.textContent = !s ? '' : s.ok ? `已複製「${s.label}」，貼給 HERMES 就好` : `這個瀏覽器不讓我複製，請選取這句：\n${s.text}`;
  };
  for (const x of ideaSays(i)) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.say = x.k; b.textContent = x.label; b.title = '複製要跟 HERMES 說的話';
    b.addEventListener('click', async () => { const ok = await copyText(x.text); said.set(i.id, { ...x, ok, at: ok ? performance.now() : 0 }); draw(); });
    row.appendChild(b);
  }
  draw(); return box;
}

/** 最前面那盞燈旁邊直接寫著狀態字；滑過天上的燈，換成那一盞 */
export function mountIdeaQuick(stage, said, line) {
  const el = document.createElement('div'); el.id = 'idea-quick'; el.hidden = true; stage.appendChild(el); let at = null, seen = 0, wide = null, asSky = false;
  const show = (t, sky, mobile) => { at = t; el.replaceChildren(); el.hidden = !t; if (!t) return; if (sky || mobile) { const h = document.createElement('div'); h.className = 'iq-full'; h.textContent = t.full; el.append(h); } const p = document.createElement('div'); p.className = 'iq-sub'; p.textContent = line(t.raw); el.append(p, ideaSayRow(t.raw, said)); };
  return {
    /** 每一格：sky＝指著天上的哪一盞；B＝燈海。回傳現在寫著的那一盞 */
    tick(sky, B, on, W, H, mobile) {
      const now = performance.now(), over = el.matches(':hover'); if (!on) { if (at) show(null); return null; } if (sky || (over && at && asSky)) seen = now;
      const up = at && asSky && B.rects.get(at) && now - seen < 420, t = sky && !(over && up) ? sky : up ? at : B.front(), r = t && B.rects.get(t); if (!t || !r) { if (at) show(null); return null; }
      if (t !== at || wide !== mobile) { wide = mobile; asSky = !!r.sky; show(t, asSky, mobile); }
      const w = el.offsetWidth, h = el.offsetHeight, ready = r.sky || (Math.abs(B.goal - B.foc) < .12 && (B.guest ? B.g > .93 : B.g < .07)); el.style.opacity = ready ? '1' : '0'; el.style.pointerEvents = ready ? 'auto' : 'none';
      const S = t.sign_, x = r.sky ? r.right + 4 : mobile ? r.right + 4 : r.right + 10, y = r.sky ? r.top - 8 : mobile ? r.bottom - h * .74 : (S?.box?.bottom ?? r.bottom - 80) + 2;
      if (r.fly === undefined && !(said.get(t.id)?.k === 'done' && !r.sky)) { this.x = clamp(x, 14, W - w - 14); this.y = clamp(y, 76, H - h - 58); } el.style.transform = `translate3d(${(this.x || 14).toFixed(0)}px,${(this.y || 76).toFixed(0)}px,0)`; return t;
    },
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
