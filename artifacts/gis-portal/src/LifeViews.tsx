import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Insight } from './insightModel'
import { apiFetchLifeViews, apiPostViewVerdict, fetchLifeViewsShared } from './lifeViewApi'
import { facesByEvidence, lastDate, revisions, sharedWith, timeScale, viewHash, type FaceRef, type LifeFace, type LifeViewsPayload } from './lifeViewModel'

// 首頁「我的人生觀」（4.6.0）：判準往上收成幾個人生面向，每個面向一句主張。主張只在使用者按 ✓ 後才換字（管線下一輪套用）。
// 卡片格在心得島嶼上方；點卡開右側抽屜。沒有 insight-views 資料時這裡全部不出現，區塊照舊叫「我的心得」。樣式 lv- 前綴在 portal.css。

/** undefined＝還在讀；null＝沒有人生觀資料。 */
export function useLifeViews(pw: string | null): LifeViewsPayload | null | undefined {
  const [data, setData] = useState<LifeViewsPayload | null | undefined>(undefined)
  useEffect(() => {
    setData(pw ? undefined : null)
    if (!pw) return
    const ctl = new AbortController()
    apiFetchLifeViews(pw, ctl.signal)
      .then((p) => { if (!ctl.signal.aborted) setData(p) })
      .catch(() => { if (!ctl.signal.aborted) setData(null) })
    return () => ctl.abort()
  }, [pw])
  return data
}

/** 標註用：人生觀的面向清單；沒解鎖、沒資料、讀不到都回空陣列（不顯示標籤）。 */
export function useLifeFaces(pw: string | null): readonly LifeFace[] {
  const [faces, setFaces] = useState<readonly LifeFace[]>([])
  useEffect(() => {
    setFaces([])
    if (!pw) return
    let off = false
    fetchLifeViewsShared(pw).then((p) => { if (!off) setFaces(p?.faces ?? []) }).catch(() => { /* 標註是加分，讀不到就不標 */ })
    return () => { off = true }
  }, [pw])
  return faces
}

/** 「人生觀：家人觀、工作觀」標籤；點了開首頁那個面向的抽屜。 */
export function ViewTags({ refs }: { refs: readonly FaceRef[] }) {
  if (refs.length === 0) return null
  return (
    <p className="lv-tags" data-testid="lv-tags">
      <span className="lv-tags-k">相關人生觀</span>
      {refs.map((r) => <a key={r.id} className="lv-tag" href={viewHash(r.id)} data-face={r.id}>{r.name}</a>)}
    </p>
  )
}

type Sent = { state: 'sending' | 'ok' | 'fail'; verdict: 'yes' | 'no' }
const SENT_KEY = 'lv-sent:'
function readSent(pid: string): 'yes' | 'no' | null {
  try { const v = window.localStorage.getItem(SENT_KEY + pid); return v === 'yes' || v === 'no' ? v : null } catch { return null }
}

const STATE_CLS: Record<string, string> = { 成熟: 'lv-ok', 有矛盾: 'lv-warn' }
const stCls = (st: string): string => STATE_CLS[st] ?? 'lv-mute'

export function LifeViewGrid({ data, byId, pw, open, onOpen, onPrinciple, onJump }: {
  data: LifeViewsPayload; byId: ReadonlyMap<string, Insight>; pw: string | null
  open: string | null; onOpen: (faceId: string | null) => void
  onPrinciple?: (pid: string) => void; onJump: (insightId: string) => void
}) {
  const by = useMemo(() => facesByEvidence(data.faces), [data])
  const scale = useMemo(() => timeScale(data.faces.flatMap((f) => [...f.ev.map((e) => byId.get(e)?.date ?? ''), ...f.rounds.map((r) => r.date)])), [data, byId])
  const [sent, setSent] = useState<Readonly<Record<string, Sent>>>(() => {
    const m: Record<string, Sent> = {}
    for (const f of data.faces) { const v = f.proposal && readSent(f.proposal.id); if (f.proposal && v) m[f.proposal.id] = { state: 'ok', verdict: v } }
    return m
  })
  const [hl, setHl] = useState<string | null>(null)
  const vote = (f: LifeFace, verdict: 'yes' | 'no') => {
    const pr = f.proposal
    if (!pw || !pr || sent[pr.id]?.state === 'sending') return
    setSent((m) => ({ ...m, [pr.id]: { state: 'sending', verdict } }))
    apiPostViewVerdict(pw, f.id, pr.id, verdict)
      .then(() => {
        try { window.localStorage.setItem(SENT_KEY + pr.id, verdict) } catch { /* 無痕模式：只是重整後不記得 */ }
        setSent((m) => ({ ...m, [pr.id]: { state: 'ok', verdict } }))
      })
      .catch(() => setSent((m) => ({ ...m, [pr.id]: { state: 'fail', verdict } })))
  }
  const face = open ? data.faces.find((f) => f.id === open) ?? null : null
  const thinN = data.thin.length
  return (
    <div className="lv-root" data-testid="lv-root">
      <p className="lv-lead">從 {data.insights} 則心得收成 {data.faces.length} 個面向。新心得只能讓主張印證、收窄、改寫、併入、推翻；AI 提的新版要你點頭才換字。</p>
      <div className="lv-grid">
        {data.faces.map((f) => {
          const sh = sharedWith(f, by, data.faces).slice(0, 3)
          const pending = f.proposal && sent[f.proposal.id]?.state !== 'ok'
          return (
            <div key={f.id} className={`lv-card${hl === f.id ? ' lv-hl' : ''}`} data-testid="lv-card" data-id={f.id}>
              {f.proposal && <span className={`lv-tag${pending ? '' : ' lv-done'}`}>{pending ? '新版待你判斷' : '已送出判斷'}</span>}
              <button type="button" className="lv-open" aria-label={`${f.name}：${f.claim}`} onClick={() => onOpen(f.id)}>
                <span className="lv-top"><span><b className="lv-name">{f.name}</b><span className="lv-sub">{f.sub}</span></span><span className={`lv-st ${stCls(f.state)}`}>{f.state}</span></span>
                <span className="lv-claim">{f.claim}</span>
                <span className="lv-tl" aria-hidden>
                  <em style={{ left: 0 }}>{scale.from}</em><em style={{ right: 0 }}>{scale.to}</em>
                  {f.ev.map((e) => { const d = byId.get(e)?.date; return d ? <i key={e} style={{ left: `${(scale.pos(d) * 100).toFixed(2)}%` }} /> : null })}
                  {f.rounds.filter((r) => r.text).map((r, i) => <i key={`v${i}`} className="lv-v" style={{ left: `${(scale.pos(r.date) * 100).toFixed(2)}%` }} />)}
                </span>
                <span className="lv-meta"><span>依據 {f.ev.length} 則</span><span>改過 {revisions(f)} 版</span><span>最近 {lastDate(f, (id) => byId.get(id)?.date)}</span></span>
              </button>
              {sh.length > 0 && (
                <p className="lv-shared">跟 {sh.map((x, i) => (
                  <span key={x.id}>{i > 0 && '、'}<button type="button" className="lv-link" onMouseEnter={() => setHl(x.id)} onMouseLeave={() => setHl(null)} onFocus={() => setHl(x.id)} onBlur={() => setHl(null)} onClick={() => onOpen(x.id)}>{x.name}</button> 共用 {x.n} 則</span>
                ))}</p>
              )}
            </div>
          )
        })}
      </div>
      {(thinN > 0 || data.unassigned.length > 0 || data.notView.length > 0) && (
        <details className="lv-more" data-testid="lv-more">
          <summary>還撐不起來的面向 {thinN} 個{data.unassigned.length > 0 ? `・還沒歸到面向的判準 ${data.unassigned.length} 條` : ''}{data.notView.length > 0 ? `・不算人生觀的心得 ${data.notView.length} 則` : ''}</summary>
          {thinN > 0 && <div className="lv-thin">{data.thin.map((t) => (
            <div key={t.name}><b>{t.name}</b><small>{t.note}</small>{t.ev.map((e) => { const it = byId.get(e); return it ? <button key={e} type="button" className="lv-q" onClick={() => onJump(e)}>{it.text}</button> : null })}</div>
          ))}</div>}
          {data.unassigned.length > 0 && <ul className="lv-list">{data.unassigned.map((p) => <li key={p.id}><button type="button" className="lv-link" onClick={() => onPrinciple?.(p.id)}>{p.name}</button>：{p.text}</li>)}</ul>}
          {data.notView.length > 0 && <ul className="lv-list lv-nv">{data.notView.map((e) => { const it = byId.get(e); return it ? <li key={e}>{it.date}　{it.text}</li> : null })}</ul>}
        </details>
      )}
      {face && <FaceDrawer face={face} data={data} byId={byId} by={by} sent={face.proposal ? sent[face.proposal.id] : undefined} canVote={!!pw}
        onVote={(v) => vote(face, v)} onClose={() => onOpen(null)} onOpen={onOpen} onPrinciple={onPrinciple} onJump={onJump} />}
    </div>
  )
}

function FaceDrawer({ face, data, byId, by, sent, canVote, onVote, onClose, onOpen, onPrinciple, onJump }: {
  face: LifeFace; data: LifeViewsPayload; byId: ReadonlyMap<string, Insight>; by: ReadonlyMap<string, readonly string[]>
  sent: Sent | undefined; canVote: boolean; onVote: (v: 'yes' | 'no') => void; onClose: () => void; onOpen: (id: string) => void
  onPrinciple?: (pid: string) => void; onJump: (id: string) => void
}) {
  const card = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    const root = document.documentElement
    const was = root.style.overflow
    root.style.overflow = 'hidden'
    card.current?.focus()
    const f = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeRef.current(); return }
      if (e.key !== 'Tab' || !card.current) return
      const list = [...card.current.querySelectorAll<HTMLElement>('button:not([disabled]),summary')].filter((x) => x.offsetParent !== null)
      const first = list[0], last = list[list.length - 1]
      if (!first || !last) return
      const at = document.activeElement
      if (e.shiftKey && (at === first || at === card.current)) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', f, true)
    return () => { window.removeEventListener('keydown', f, true); root.style.overflow = was; back?.focus?.() }
  }, [])
  useEffect(() => { card.current?.scrollTo?.({ top: 0 }) }, [face.id])
  const nameOf = (id: string) => data.faces.find((f) => f.id === id)?.name ?? id
  const pr = face.proposal
  const evRow = (id: string, ten = false) => {
    const it = byId.get(id)
    if (!it) return null
    const others = (by.get(id) ?? []).filter((o) => o !== face.id)
    return (
      <div key={id + (ten ? 't' : '')} className={`lv-ev${ten ? ' lv-ten-ev' : ''}`} data-testid="lv-ev">
        <div className="lv-ev-h"><span>{it.date}</span><span>{it.provenance === 'quote' ? '原話' : '轉述'}</span>
          {others.length > 0 && <span>也撐住：{others.map((o, i) => <span key={o}>{i > 0 && '、'}<button type="button" className="lv-link" onClick={() => onOpen(o)}>{nameOf(o)}</button></span>)}</span>}
        </div>
        <button type="button" className="lv-ev-t" title="點一下：到心得島看這則的原文與脈絡" onClick={() => onJump(id)}>{it.text}</button>
      </div>
    )
  }
  const rounds = [...face.rounds].reverse()
  return createPortal(
    <div className="lv-back" data-testid="lv-back" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="lv-drawer" ref={card} role="dialog" aria-modal="true" aria-label={`人生觀：${face.name}`} tabIndex={-1} data-testid="lv-drawer">
        <button type="button" className="lv-x" data-testid="lv-close" aria-label="關閉" onClick={onClose}>×</button>
        <p className="lv-sub">{face.sub}　<span className={`lv-st ${stCls(face.state)}`}>{face.state}</span></p>
        <h3 className="lv-h">{face.name}</h3>
        <p className="lv-claim lv-big" data-testid="lv-claim">{face.claim}</p>

        <h4 className="lv-sec">主張怎麼變過來的（新的在上）</h4>
        {pr && (
          <div className="lv-ver lv-pend" data-testid="lv-proposal">
            <div className="lv-ver-h"><b>{sent?.state === 'ok' ? (sent.verdict === 'yes' ? '你點頭了' : '你維持舊句') : '待你判斷'}</b>{pr.date}{pr.by && `・${pr.by} 提`}</div>
            <div className="lv-ver-t">{pr.text}</div>
            {pr.why && <div className="lv-ver-w">{pr.why}</div>}
            {pr.tension?.text && <div className="lv-ver-w">張力也會換成：{pr.tension.text}</div>}
            {sent?.state === 'ok' ? (
              <p className="lv-sent" role="status" data-testid="lv-sent">已送出，下一輪（每晚 23:00）{sent.verdict === 'yes' ? '換成這句' : '記下你維持舊句'}。</p>
            ) : (
              <div className="lv-btns">
                <button type="button" className="lv-yes" data-testid="lv-yes" disabled={!canVote || sent?.state === 'sending'} onClick={() => onVote('yes')}>✓ 接進主句</button>
                <button type="button" className="lv-no" data-testid="lv-no" disabled={!canVote || sent?.state === 'sending'} onClick={() => onVote('no')}>✕ 維持舊句</button>
                {sent?.state === 'fail' && <span className="lv-fail" role="status">沒送出，再按一次。</span>}
              </div>
            )}
          </div>
        )}
        {rounds.map((r, i) => (
          <div key={i} className={`lv-ver${r.text ? (i === rounds.findIndex((x) => x.text) ? ' lv-cur' : ' lv-old') : ' lv-same'}`} data-testid="lv-ver">
            <div className="lv-ver-h"><b>{r.act}</b>{r.date}{r.by && `・${r.by}`}</div>
            {r.text && <div className="lv-ver-t">{r.text}</div>}
            {r.why && <div className="lv-ver-w">{r.why}</div>}
          </div>
        ))}

        {(face.tension.title || face.tension.text) && (
          <>
            <h4 className="lv-sec">沒解開的張力</h4>
            <div className="lv-ten"><b>{face.tension.title}</b>{face.tension.title && '　'}{face.tension.text}</div>
            {face.tension.ev.map((e) => evRow(e, true))}
          </>
        )}

        {face.principles.length > 0 && (
          <>
            <h4 className="lv-sec">組成的判準</h4>
            {face.principles.map((p) => (
              <button key={p.id} type="button" className="lv-pr" data-testid="lv-pr" disabled={!onPrinciple} onClick={() => onPrinciple?.(p.id)}>
                <code>{p.id}</code><b>{p.name}</b><span>{p.text}</span>
              </button>
            ))}
          </>
        )}

        <h4 className="lv-sec">撐住它的心得（{face.ev.length} 則，舊到新）</h4>
        {face.ev.map((e) => evRow(e))}
        <p className="lv-foot">by 空白＝起始時照心得回推的試寫；「你點頭」＝你按 ✓ 後換上的；GLM＝模型提的新版。點心得可到心得島看原文。</p>
      </div>
    </div>, document.body)
}
