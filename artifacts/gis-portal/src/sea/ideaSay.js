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

/** 滑過一盞燈：旁邊直接浮出狀態字，點一下就複製，不用先打開 */
export function mountIdeaQuick(stage, said, line) {
  const el = document.createElement('div'); el.id = 'idea-quick'; el.hidden = true; stage.appendChild(el);
  let at = null, seen = 0;
  const show = (t) => { at = t; el.replaceChildren(); el.hidden = !t; if (!t) return; const p = document.createElement('div'); p.className = 'iq-sub'; p.textContent = line(t.raw); const s = t.board?.sign; if (s && s.text !== t.full) { const h = document.createElement('div'); h.className = 'iq-full'; h.textContent = t.full; el.append(h); } el.append(p, ideaSayRow(t.raw, said)); };
  return {
    /** 每一格：hot＝現在指著的想法；回傳還要亮著的那一盞 */
    tick(hot, on, W, H) {
      const now = performance.now(), over = el.matches(':hover'); if (!on) { if (at) show(null); return null; }
      if (hot && hot !== at && !over) show(hot); if (hot || over) seen = now; else if (at && now - seen > 420) show(null);
      const b = at?.board?.sign?.box; if (at && !b) show(null); if (!at) return null;
      const w = el.offsetWidth, h = el.offsetHeight, y = b.bottom + 2; el.style.transform = `translate3d(${Math.max(16, Math.min(W - w - 16, b.left - 12)).toFixed(0)}px,${(y + h > H - 56 ? b.top - h - 2 : y).toFixed(0)}px,0)`; return at;
    },
    el,
  };
}
