// 想法的狀態：點一下，要跟 HERMES 說的那句話就填進對話的輸入框，按送出就好。入口網自己不改狀態，等日記寫進去才會變。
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

/** 一排狀態字。點了就在原地打開跟 HERMES 說話的輸入框，句子已經填好，按送出才會送。
 *  said 記住每個想法說到哪：draft 還沒送、busy 等回話、ok 它回話了、fail 沒送成。換頁籤、重畫時都還在。
 *  send(text, on)：on 收到 { t, say, busy, ask, fail }；openTalk 打開整串對話 */
export function ideaSayRow(i, said, { send, openTalk } = {}) {
  const box = document.createElement('div'); box.className = 'idea-say';
  const all = (said.rows ||= new Set()), tell = () => { for (const f of [...all]) if (!f()) all.delete(f); };
  const set = (s) => { said.set(i.id, s); tell(); };
  const btn = (text, fn, cls = '') => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.className = cls; b.addEventListener('click', fn); return b; };
  const go = async (s) => {
    const text = s.text.trim(); if (!text || s.st === 'busy') return; s.st = 'busy'; s.t = '正在送出…'; tell();
    await send(text, (r) => { if (said.get(i.id) !== s) return; Object.assign(s, { t: r.t, say: r.say, ask: r.ask, st: r.fail ? 'fail' : r.busy || r.ask ? 'busy' : 'ok' }); if (s.st === 'ok' && !s.ok) { s.ok = true; s.at = performance.now(); } else if (s.st !== 'ok') s.ok = false; tell(); });
  };
  const draw = (focus) => {
    const s = said.get(i.id); box.replaceChildren(); box.dataset.st = s?.st || '';
    if (s?.st === 'draft' || s?.st === 'fail') {
      const h = document.createElement('div'), a = document.createElement('textarea'), row = document.createElement('div'); h.className = 'idea-say-to'; h.textContent = s.st === 'fail' ? `${s.t}${s.say ? `：${s.say}` : ''}` : '跟 HERMES 說'; h.setAttribute('role', 'status');
      a.value = s.text; a.rows = 3; a.spellcheck = false; a.setAttribute('aria-label', '要跟 HERMES 說的話'); a.addEventListener('input', () => { s.text = a.value; });
      a.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.isComposing) return; if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void go(s); } else if (e.key === 'Escape') { e.preventDefault(); said.delete(i.id); tell(); } });
      const ok = btn(s.st === 'fail' ? '再送一次' : '送出', () => void go(s), 'is-send'); row.className = 'tn-act'; row.append(ok, btn('不送了', () => { said.delete(i.id); tell(); })); box.append(h, a, row); if (focus) ok.focus({ preventScroll: true }); return;
    }
    const row = document.createElement('div'), out = document.createElement('div'); row.className = 'tn-act'; out.className = 'idea-say-out'; out.setAttribute('role', 'status');
    if (s) { out.textContent = s.st === 'busy' ? `${s.label}・${s.ask ? '它要你點頭才會做' : s.t || '正在等它回話…'}` : `HERMES：${s.t}`; if (openTalk) row.append(btn('看整串對話', openTalk)); box.append(out, row); return; }
    for (const x of ideaSays(i)) { const b = btn(x.label, () => { set({ ...x, st: 'draft', ok: false, at: 0 }); draw(true); }); b.dataset.say = x.k; b.title = '打開跟 HERMES 說話的輸入框，內容先幫你寫好'; row.append(b); }
    box.append(row, out);
  };
  let seen = false; all.add(() => { if (box.isConnected) seen = true; else if (seen) return false; draw(); return true; });
  draw(); return box;
}

/** 最前面那盞燈旁邊直接寫著狀態字；滑過天上的燈，換成那一盞 */
export function mountIdeaQuick(stage, said, line, talk) {
  const el = document.createElement('div'); el.id = 'idea-quick'; el.hidden = true; stage.appendChild(el); let at = null, seen = 0, wide = null, asSky = false;
  const show = (t, sky, mobile) => { at = t; el.replaceChildren(); el.hidden = !t; if (!t) return; if (sky || mobile) { const h = document.createElement('div'); h.className = 'iq-full'; h.textContent = t.full; el.append(h); } const p = document.createElement('div'); p.className = 'iq-sub'; p.textContent = line(t.raw); el.append(p, ideaSayRow(t.raw, said, talk)); };
  return {
    /** 每一格：sky＝指著天上的哪一盞；B＝燈海。回傳現在寫著的那一盞 */
    tick(sky, B, on, W, H, mobile) {
      const now = performance.now(), over = el.matches(':hover') || (asSky && at && said.get(at.id)?.st === 'draft'); if (!on) { if (at) show(null); return null; } if (sky || (over && at && asSky)) seen = now;
      const up = at && asSky && B.rects.get(at) && now - seen < 420, t = sky && !(over && up) ? sky : up ? at : B.front(), r = t && B.rects.get(t); if (!t || !r) { if (at) show(null); return null; }
      if (t !== at || wide !== mobile) { wide = mobile; asSky = !!r.sky; show(t, asSky, mobile); }
      const w = el.offsetWidth, h = el.offsetHeight, ready = r.sky || (Math.abs(B.goal - B.foc) < .12 && (B.guest ? B.g > .93 : B.g < .07)); el.style.opacity = ready ? '1' : '0'; el.style.pointerEvents = ready ? 'auto' : 'none';
      const S = t.sign_, x = r.sky ? r.right + 4 : mobile ? r.right + 4 : r.right + 10, y = r.sky ? r.top - 8 : mobile ? r.bottom - h * .74 : (S?.box?.bottom ?? r.bottom - 80) + 2;
      if (r.fly === undefined && !(said.get(t.id)?.k === 'done' && !r.sky)) { this.x = clamp(x, 14, W - w - 14); this.y = clamp(y, 76, H - h - 58); } el.style.transform = `translate3d(${(this.x || 14).toFixed(0)}px,${(this.y || 76).toFixed(0)}px,0)`; return t;
    },
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
