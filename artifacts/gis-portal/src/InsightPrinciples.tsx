import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Insight } from './insightModel'
import { apiFetchPrinciples, apiPostPrincipleNote } from './principleApi'
import { principlesOfCluster, textAt, touchesOf, type PrinciplePayload } from './principleModel'

// 首頁心得島嶼的「你的判準」（4.3.0）：最多 9 條，每條看得到怎麼一輪輪被新心得改寫；取代燈塔／橋／張力／交織四類卡片。
// 平時只有一顆按鈕；點開才是面板。沒有判準資料時這裡全部不出現，島嶼照舊顯示編織層。樣式 ii-pr- 前綴在 portal.css。

export interface PrincipleCtx {
  data: PrinciplePayload
  byId: ReadonlyMap<string, Insight>
  colorOf: (cid: string) => string
  /** 打開面板停在某條、某輪（省略輪次＝最新） */
  open: (pid?: string, round?: number) => void
}
const Ctx = createContext<PrincipleCtx | null>(null)
export const PrincipleProvider = Ctx.Provider
export const usePrincipleCtx = (): PrincipleCtx | null => useContext(Ctx)

/** undefined＝還在讀；null＝沒有判準（畫面改用編織層）。 */
export function usePrinciples(pw: string | null): PrinciplePayload | null | undefined {
  const [data, setData] = useState<PrinciplePayload | null | undefined>(undefined)
  useEffect(() => {
    setData(pw ? undefined : null)
    if (!pw) return
    const ctl = new AbortController()
    apiFetchPrinciples(pw, ctl.signal)
      .then((p) => { if (!ctl.signal.aborted) setData(p) })
      .catch(() => { if (!ctl.signal.aborted) setData(null) })
    return () => ctl.abort()
  }, [pw])
  return data
}

/** 全景上方的入口 */
export function PrincipleEntry() {
  const c = usePrincipleCtx()
  if (!c) return null
  return (
    <button type="button" className="ii-wv-btn ii-pr-entry" data-testid="ii-pr-entry" onClick={() => c.open()}>
      ✦ 你的判準 <span>{c.data.items.length} 條{c.data.changed.length > 0 ? `・最近動了 ${c.data.changed.length} 條` : ''}</span>
    </button>
  )
}

/** 島標題列：動過這座島的判準 */
export function IslandPrinciples({ cid }: { cid: string }) {
  const c = usePrincipleCtx()
  const list = useMemo(() => (c ? principlesOfCluster(c.data.items, new Map([...c.byId].map(([id, i]) => [id, i.cluster])), cid) : []), [c, cid])
  if (!c || list.length === 0) return null
  return (
    <button type="button" className="ii-wv-btn" data-testid="ii-pr-island" title={list.map((p) => p.text).join('\n')} onClick={() => c.open(list[0]!.id)}>
      ✦ 判準 <span>{list.length} 條來自這座島</span>
    </button>
  )
}

/** 單則詳情下方：這則動過哪幾條判準 */
export function PrincipleColumn({ ins }: { ins: Insight }) {
  const c = usePrincipleCtx()
  if (!c) return null
  const hits = touchesOf(c.data.items, ins.id)
  return (
    <div className="ii-wv-col" data-testid="ii-pr-col">
      <h5 className="ii-wv-sec">✦ 這則動過哪條判準</h5>
      {hits.length === 0 ? <p className="ii-wv-empty">還沒有動到任何一條，留著當素材。</p> : hits.map(({ p, round }) => (
        <button key={p.id} type="button" className="ii-pr-hit" data-testid="ii-pr-hit" data-id={p.id} onClick={() => c.open(p.id, round)}>
          <b>{p.rounds[round]!.act}</b>{p.text}
        </button>
      ))}
    </div>
  )
}

type Sent = { state: 'sending' | 'ok' | 'fail'; text: string }

function Evidence({ ids, onJump }: { ids: readonly string[]; onJump: (id: string) => void }) {
  const c = usePrincipleCtx()!
  return (
    <>
      {ids.map((id) => {
        const it = c.byId.get(id)
        return it ? (
          <button key={id} type="button" className="ii-wv-ev" data-testid="ii-pr-ev" data-id={id} style={{ ['--c' as string]: c.colorOf(it.cluster) }} title="點一下：看這則心得" onClick={() => onJump(id)}>
            <span className="ii-wv-d">{it.date}</span>「{it.text}」
          </button>
        ) : null
      })}
    </>
  )
}

export interface PrinciplePos { pid: string; round: number }

export function PrinciplePanel({ pw, pos, onPos, onJump, onClose }: {
  pw: string | null; pos: PrinciplePos; onPos: (p: PrinciplePos) => void; onJump: (insightId: string) => void; onClose: () => void
}) {
  const c = usePrincipleCtx()
  const card = useRef<HTMLDivElement>(null)
  const axis = useRef<HTMLDivElement>(null)
  const [draft, setDraft] = useState<Readonly<Record<string, string>>>({})
  const [sent, setSent] = useState<Readonly<Record<string, Sent>>>({})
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
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.stopImmediatePropagation(); return }   // 別讓底下的時間軸跟著換則
      if (e.key !== 'Tab' || !card.current) return
      const list = [...card.current.querySelectorAll<HTMLElement>('button:not([disabled]),input,summary')].filter((x) => x.offsetParent !== null)
      const first = list[0], last = list[list.length - 1]
      if (!first || !last) return
      const at = document.activeElement
      if (e.shiftKey && (at === first || at === card.current)) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', f, true)
    return () => { window.removeEventListener('keydown', f, true); root.style.overflow = was; back?.focus?.() }
  }, [])
  const p = c?.data.items.find((x) => x.id === pos.pid) ?? c?.data.items[0]
  const k = p ? Math.max(0, Math.min(pos.round, p.rounds.length - 1)) : 0
  useEffect(() => { axis.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }) }, [p?.id, k])
  if (!c || !p) return null
  const r = p.rounds[k]!
  const cur = textAt(p, k)
  const prev = k > 0 ? textAt(p, k - 1) : ''
  const st = sent[p.id]
  const waiting = [...c.data.pending.filter((n) => n.principleId === p.id).map((n) => n.text), ...(st?.state === 'ok' ? [st.text] : [])]
  const text = (draft[p.id] ?? '').trim()
  const submit = () => {
    if (!pw || !text || st?.state === 'sending') return
    const id = p.id
    setSent((m) => ({ ...m, [id]: { state: 'sending', text } }))
    apiPostPrincipleNote(pw, id, text)
      .then(() => { setSent((m) => ({ ...m, [id]: { state: 'ok', text } })); setDraft((m) => ({ ...m, [id]: '' })) })
      .catch(() => setSent((m) => ({ ...m, [id]: { state: 'fail', text } })))
  }
  return createPortal(
    <div className="ii-pr-back" data-testid="ii-pr-back" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="ii-pr-card" ref={card} role="dialog" aria-modal="true" aria-label="你的判準" tabIndex={-1} data-testid="ii-pr-panel">
        <div className="ii-pr-top">
          <h3>你的判準</h3>
          <span className="ii-pr-cnt">{c.data.insights} 則心得中的 {c.data.used} 則，收成 {c.data.items.length} 條</span>
          <button type="button" className="ii-wv-x" data-testid="ii-pr-close" aria-label="關閉你的判準" onClick={onClose}>×</button>
        </div>
        <div className="ii-pr-tabs" role="group" aria-label="判準">
          {c.data.items.map((x) => (
            <button key={x.id} type="button" className="ii-pr-tab" data-testid="ii-pr-tab" data-id={x.id} aria-pressed={x.id === p.id} onClick={() => onPos({ pid: x.id, round: x.rounds.length - 1 })}>
              {x.name}{c.data.changed.includes(x.id) && <i>最近改寫</i>}
            </button>
          ))}
        </div>
        <p className="ii-pr-st">{[p.state, `第 ${k + 1} 輪／共 ${p.rounds.length} 輪`].filter(Boolean).join('・')}</p>
        <p className="ii-pr-main" data-testid="ii-pr-main">{cur}</p>
        <p className="ii-pr-prev" data-testid="ii-pr-prev">{k === 0 ? '' : r.text ? <>上一版：<s>{prev}</s></> : '這一輪沒有改字，只多了一次依據'}</p>
        <div className="ii-pr-axis" ref={axis} role="group" aria-label="這條判準的演變">
          {p.rounds.map((x, i) => (
            <button key={i} type="button" className={`ii-pr-dot${x.text ? '' : ' ii-same'}`} data-testid="ii-pr-dot" aria-pressed={i === k} onClick={() => onPos({ pid: p.id, round: i })}>
              <i aria-hidden /><span>{x.act}{x.by && `（${x.by}）`}<br />{x.date.slice(2).replace(/-/g, '/')}</span>
            </button>
          ))}
        </div>
        <div className="ii-pr-why" data-testid="ii-pr-why"><p><b>{r.act}</b>{r.why}</p><Evidence ids={r.ev} onJump={onJump} /></div>
        <div className="ii-pr-faces">
          {([['〰 在哪裡也成立', p.bridge, ''], ['⚡ 在哪裡會失靈', p.tension, ' ii-t']] as const).map(([h, f, cls]) => (
            <div key={h} className={`ii-pr-face${cls}`}>
              <h4>{h}</h4><p>{f.text || '還沒有依據。'}</p>
              {f.ev.some((e) => c.byId.has(e)) && <details><summary>看依據</summary><Evidence ids={f.ev} onJump={onJump} /></details>}
            </div>
          ))}
          <div className="ii-pr-face"><h4>📚 用到哪裡</h4><p>{p.use || '還沒有。'}</p></div>
        </div>
        <form className="ii-pr-note" onSubmit={(e) => { e.preventDefault(); submit() }}>
          <input aria-label="說歪了，其實是" data-testid="ii-pr-input" maxLength={200} placeholder="說歪了？寫一句，下一輪照你的話改" value={draft[p.id] ?? ''} onChange={(e) => setDraft((m) => ({ ...m, [p.id]: e.target.value }))} />
          <button type="submit" className="ii-btn" data-testid="ii-pr-send" disabled={!text || st?.state === 'sending'}>送出</button>
        </form>
        <p className="ii-pr-foot" role="status" data-testid="ii-pr-sent">{st?.state === 'fail' ? '沒送出，再按一次。' : waiting.length > 0 ? `等下一輪改：${[...new Set(waiting)].map((w) => `「${w}」`).join('')}` : ''}</p>
        <p className="ii-pr-foot">標 GLM 的輪次是模型實際跑出來的，其餘是起始時照心得日期回推的試寫。引文取自心得檔。</p>
        {c.data.lastRun && <details className="ii-pr-foot"><summary>上一輪 {c.data.lastRun.at} 做了什麼</summary><ul>{c.data.lastRun.notes.length > 0 ? c.data.lastRun.notes.map((n, i) => <li key={i}>{n}</li>) : <li>沒有動任何一句</li>}</ul></details>}
        {c.data.dormant.length > 0 && <details className="ii-pr-foot"><summary>沉潛的 {c.data.dormant.length} 條</summary><ul>{c.data.dormant.map((d) => <li key={d.id}>{d.name}：{d.text}</li>)}</ul></details>}
      </div>
    </div>, document.body)
}
