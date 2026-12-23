// 事情頁（6.4.0）：來龍去脈浮在海上，往下捲就沿著時間往回走；沒有立體場景時退回清單。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BackToOrigin } from './BackToOrigin'
import { DIMENSIONS } from './dimensions'
import { linkRows, Rows } from './HorizonPages'
import { dayIndex, sayDate, TODAY, type Terrain } from './horizonModel'
import { fullOf, mergeThing, plain, thatDay, type Thing } from './memoryModel'
import { prefersReducedMotion } from './homeHooks'
import { goto } from './navBack'
import { apiSearchPreview } from './omniSearchApi'
import { isSearchKind, kindLabel, type SearchPreview } from './omniSearchModel'

export interface RiverItem { id: string; title: string; meta: string }
/** 捲多少像素走過一件事 */
export const RIVER_STEP = 260
export const RIVER_TAP = 'hsk-river-tap'

export function ThingPage({ pw, kind, id, todayIso, terrain, local, settled, scenic, onSea }: { pw: string; kind: string; id: string; todayIso: string; terrain: Terrain; local: Thing | null; settled: boolean; scenic: boolean; onSea: (kin: Thing['kin'], river: RiverItem[]) => void }) {
  const known = isSearchKind(kind)
  const [pre, setPre] = useState<{ state: 'loading' | 'done' | 'error'; data: SearchPreview | null }>({ state: known ? 'loading' : 'done', data: null })
  useEffect(() => {
    if (!isSearchKind(kind)) return
    const ctl = new AbortController()
    apiSearchPreview(pw, kind, id, ctl.signal)
      .then((data) => { if (!ctl.signal.aborted) setPre({ state: 'done', data }) })
      .catch(() => { if (!ctl.signal.aborted) setPre({ state: 'error', data: null }) })
    return () => ctl.abort()
  }, [pw, kind, id])
  const t = useMemo(() => mergeThing(local, pre.data, known ? kindLabel(kind) : ''), [local, pre.data, known, kind])
  const steps = useMemo(() => (t?.steps ?? []).map((s) => ({ ...s, title: plain(s.title) })), [t])
  const river = scenic && steps.length > 0
  const seaKey = JSON.stringify([t?.kin ?? [], scenic ? steps.map((s, n) => ({ id: `r:${n}`, title: s.title, meta: s.sub || (s.date ? sayDate(s.date, todayIso) : t?.from ?? '') })) : []])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const [kin, items] = JSON.parse(seaKey) as [Thing['kin'], RiverItem[]]; onSea(kin, items) }, [seaKey])

  // ── 沿著時間走：捲多少走多少 ──
  const [now, setNow] = useState(0), last = steps.length - 1
  const here = Math.max(0, steps.findIndex((s) => s.here))
  const flowTo = useCallback((n: number, jump = false) => document.getElementById('meridian-scroll')?.scrollTo({ top: n * RIVER_STEP, behavior: jump || prefersReducedMotion() ? 'auto' : 'smooth' }), [])
  useEffect(() => {
    const el = document.getElementById('meridian-scroll')
    if (!el || !river) return
    const read = () => setNow(Math.max(0, Math.min(last, Math.round(el.scrollTop / RIVER_STEP))))
    read(); el.addEventListener('scroll', read, { passive: true })
    return () => el.removeEventListener('scroll', read)
  }, [river, last])
  // 打開的這件排在中間時，直接從它開始
  useEffect(() => {
    if (!river || here === 0) return
    const id = setTimeout(() => { if ((document.getElementById('meridian-scroll')?.scrollTop ?? 1) === 0) flowTo(here, true) }, 60)
    return () => clearTimeout(id)
  }, [river, here, flowTo])
  useEffect(() => {
    const on = (e: Event) => { const n = (e as CustomEvent<number>).detail, s = steps[n]; if (!s) return; if (n === now && s.href) goto(s.href); else flowTo(n) }
    document.addEventListener(RIVER_TAP, on)
    return () => document.removeEventListener(RIVER_TAP, on)
  }, [steps, now, flowTo])
  const [whole, setWhole] = useState(false), [cutOff, setCutOff] = useState(false), sayEl = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const el = sayEl.current
    if (!el || whole) return
    const see = () => setCutOff(el.scrollHeight > el.clientHeight + 4)
    see(); const ro = new ResizeObserver(see); ro.observe(el)
    return () => ro.disconnect()
  }, [whole, t, river])
  const back = <BackToOrigin className="hsk-back" fallback={<button type="button" className="nav-back hsk-back" data-testid="back-origin" onClick={() => goto('#past')}>‹ 回到 記得什麼</button>} />
  if (!t) {
    const wait = pre.state === 'loading' || !settled
    const full = known ? fullOf(kind, id) : null
    return (
      <section className="hsk-hero hsk-in" aria-label="一件事">
        <div>{back}<h1 data-testid="thing-title">{wait ? '打開中…' : pre.state === 'error' ? '這件事暫時讀不到' : '找不到這件事'}</h1>
          {!wait && <p className="hsk-lead">{pre.state === 'error' ? '知識庫沒有回應，等一下再試。' : '它可能改了名字，或還沒被整理進知識庫。'}{full && <button type="button" className="hsk-link" onClick={() => goto(full.hash)}>{full.label}</button>}</p>}
        </div>
      </section>
    )
  }
  const say = plain(t.say)
  if (river) {
    const cur = steps[Math.min(now, last)]!, who = new Set(cur.who ?? [])
    return (
      <>
        <div className="hsk-river" style={{ height: `calc(100dvh - 56px + ${last * RIVER_STEP}px)` }}>
          <section className="hsk-bank hsk-in" aria-label="一件事">
            <div className="hsk-bank-in">
              {back}
              <p className="hsk-src" data-testid="thing-from">{t.from}</p>
              <h1 data-testid="thing-title" className={t.title.length > 16 ? 'hsk-long' : ''}>{plain(t.title)}</h1>
              {say && <p ref={sayEl} className={`hsk-lead${whole ? '' : ' is-short'}`} data-testid="thing-say">{say}</p>}
              {(cutOff || whole) && <button type="button" className="hsk-link" aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? '收起來' : '看完整段'}</button>}
              {!whole && t.kin.length > 0 && (
                <div className="hsk-folk" data-testid="thing-kin">
                  {t.kin.slice(0, 8).map((k) => <button key={k.href} type="button" className={who.has(k.label) ? 'is-lit' : ''} title={k.sub} onClick={() => goto(k.href)}>{k.label}</button>)}
                </div>
              )}
              {!whole && (
                <p className="hsk-moves" data-testid="thing-moves">
                  {t.moves.length === 0 ? '還沒寫明影響到哪個面向。' : <>影響到{t.moves.map((m) => <button key={m.href} type="button" title={m.sub} onClick={() => goto(m.href)}><i style={{ background: DIMENSIONS.find((d) => d.label === m.label)?.color }} />{m.label}{m.sub && <span>{m.sub}</span>}</button>)}</>}
                </p>
              )}
            </div>
            <div className="hsk-oar" role="group" aria-label="沿著時間走">
              <button type="button" disabled={now === 0} data-testid="river-newer" onClick={() => flowTo(now - 1)}>更近</button>
              <button type="button" disabled={now >= last} data-testid="river-older" onClick={() => flowTo(now + 1)}>更早</button>
              <span aria-live="polite" data-testid="river-now"><b className="hsk-sr">{cur.title}，</b>{cur.sub && <i>{cur.sub}・</i>}第 {now + 1} 件，共 {steps.length} 件</span>
              {cur.href && <button type="button" className="is-open" data-testid="river-open" onClick={() => goto(cur.href!)}>打開這件</button>}
            </div>
          </section>
        </div>
        <div className="hsk-body">
          <div className="hsk-in hsk-end">
            <p className="hsk-src">{steps.length > 1 ? '這是目前記得的最早一件。' : '目前只記得這一件。'}{thatDay(t.date, terrain, todayIso)}</p>
            <nav className="hsk-doors" aria-label="接著看">
              {last > 0 && <button type="button" className="hsk-link" onClick={() => flowTo(0)}>回到最近</button>}
              {t.full && <button type="button" className="hsk-link" data-testid="thing-full" onClick={() => goto(t.full!.hash)}>{t.full.label}</button>}
              {pre.data?.url && /^https:\/\//.test(pre.data.url) && <a className="hsk-link" href={pre.data.url} target="_blank" rel="noopener noreferrer">在 GitHub 打開</a>}
            </nav>
          </div>
        </div>
      </>
    )
  }
  const mood = thatDay(t.date, terrain, todayIso), i = dayIndex(t.date, todayIso)
  return (
    <>
      <section className="hsk-hero hsk-in" aria-label="一件事">
        <div>
          {back}
          <p className="hsk-src" data-testid="thing-from">{t.from}</p>
          <h1 data-testid="thing-title" className={t.title.length > 26 ? 'hsk-long' : ''}>{t.title}</h1>
          {say && <p className="hsk-lead">{say}</p>}
        </div>
      </section>
      <div className="hsk-body">
        <div className="hsk-in hsk-grid">
          <section>
            <h2>來龍去脈</h2>
            {steps.length === 0 ? <p className="hsk-src">知識庫還沒有寫到它的經過。</p> : (
              <ol className="hsk-tl" data-testid="thing-steps">
                {steps.map((s, n) => (
                  <li key={n} className={s.here ? 'is-here' : ''} aria-current={s.here ? 'true' : undefined}>
                    {s.sub && <span>{s.sub}</span>}
                    {s.href ? <button type="button" onClick={() => goto(s.href!)}>{s.title}</button> : <b>{s.title}</b>}
                  </li>
                ))}
              </ol>
            )}
            {t.full && <button type="button" className="hsk-link" data-testid="thing-full" onClick={() => goto(t.full!.hash)}>{t.full.label}</button>}
            {pre.data?.url && /^https:\/\//.test(pre.data.url) && <a className="hsk-link" href={pre.data.url} target="_blank" rel="noopener noreferrer">在 GitHub 打開</a>}
          </section>
          <div>
            <section data-testid="thing-kin"><h2>連到的</h2><Rows items={linkRows(t.kin)} empty={pre.state === 'loading' ? '找找看…' : '還沒有連到別的事。'} /></section>
            <section className="hsk-sec" data-testid="thing-moves">
              <h2>影響到</h2>
              <Rows items={linkRows(t.moves)} empty="知識庫還沒寫明它影響了哪個面向或方向。" />
              {mood && <p className="hsk-src">{mood}{i !== null && i < TODAY && `（${sayDate(t.date!, todayIso)}）`}</p>}
            </section>
          </div>
        </div>
      </div>
    </>
  )
}
