// 立體首頁「山海日蝕」（5.6.0）：山＝六面向 90 天、海＝今天的事／那幾天的事／搜尋結果、日蝕＝目標。
// 資料由 MeridianHome 給（同一份，不另外抓），這裡只多管搜尋；場景引擎 horizonScene.ts 懶載入，起不來就叫 onFail 換回原本的首頁。
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { DIMENSIONS } from './dimensions'
import { dimHash } from './dimensionPageModel'
import { prefersReducedMotion } from './homeHooks'
import {
  campsOf, change, dateAt, DAYS, depthOf, headline, hitMeta, MAX_SEA, notesNear, readPower, savePower, sayDay, seaHits, seaWords, shortTitle, TODAY, waveOf,
  type EclipseView, type Note, type Power, type Terrain, buildHeights,
} from './horizonModel'
import type { HorizonScene, SeaItem } from './horizonScene'
import type { TodaySignal } from './meridianHomeModel'
import { goto } from './navBack'
import { apiSearch, apiSearchLog, apiSearchPreview } from './omniSearchApi'
import { addRecent, kindLabel, loadRecent, openAction, parseQuery, saveRecent, type SearchHit, type SearchPreview, type SearchResponse } from './omniSearchModel'
import { dossierHref } from './dossier'
import './horizon.css'

/** 頂欄的知識搜尋／⌘K 先問這裡（cancelable）；有人接手就不開浮層 */
export const SEA_OPEN = 'horizon-sea-open'
/** 要求外殼打開完整搜尋；detail＝帶過去的搜尋詞 */
export const OMNI_OPEN = 'omni-open'

type Find = { state: 'idle' | 'loading' | 'error' } | { state: 'ok'; resp: SearchResponse; hits: SearchHit[] }
type Card = { kind: 'signal'; s: TodaySignal } | { kind: 'note'; n: Note } | { kind: 'hit'; h: SearchHit } | { kind: 'climb' }

export interface HorizonHomeProps {
  pw: string
  todayIso: string
  terrain: Terrain
  notes: readonly Note[]
  eclipse: EclipseView
  signals: readonly TodaySignal[]
  /** 今天一句話（趨勢＋短板） */
  sentence: string
  creed: { claim: string; name: string; date: string; href: string } | null
  brief: string
  /** 抽屜開著：場景停住 */
  covered: boolean
  quickLog: ReactNode
  onOpenHhi: () => void
  onOpenBrief: () => void
  onOpenDay: (date: string) => void
  onAsk: (prompt: string) => void
  onClassic: () => void
  onFail: () => void
}

/** 搜尋結果 → 可以直接前往的 hash；要在完整搜尋裡才開得了的（倉庫、工具、範本、概念…）回 null */
function hrefOfHit(h: { kind: SearchHit['kind']; id: string }): string | null {
  const a = openAction(h.kind, h.id)
  switch (a.type) {
    case 'hash': return `#${a.hash}`
    case 'ideas': return `#ideas/${encodeURIComponent(h.id)}`
    case 'dossier': return dossierHref(a.kind, a.name)
    case 'report': return `#graph/timeline/day/${encodeURIComponent(a.date)}`
    default: return null
  }
}

/** 目標代號與度數是給系統看的，這裡講人話 */
const titleOf = (s: TodaySignal): string => s.title.replace(/^G-\d+ /, '')
const tagOf = (s: TodaySignal): string => (s.kind === 'drift' ? (s.tagClass === 'tag-crit' ? '離得有點遠' : '偏了一點') : s.tag || s.kicker)
const signed = (n: number | null): string => (n === null ? '—' : n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')

function Line({ values, color }: { values: ReadonlyArray<number | null>; color: string }) {
  const have = values.filter((v): v is number => v !== null)
  if (have.length < 2) return <span className="hsk-src">紀錄還不夠</span>
  const lo = Math.min(...have) - 1, hi = Math.max(...have) + 1
  let pen = false, d = ''
  values.forEach((v, i) => {
    if (v === null) { pen = false; return }
    d += `${pen ? 'L' : 'M'}${(i / (values.length - 1) * 100).toFixed(1)},${(32 - (v - lo) / (hi - lo) * 30).toFixed(1)}`
    pen = true
  })
  return <svg viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true"><path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
}

export function HorizonHome(p: HorizonHomeProps) {
  const { pw, todayIso, terrain, notes, eclipse, signals } = p
  const { V, total } = terrain
  const [day, setDay] = useState(TODAY)
  const [climb, setClimb] = useState<number | null>(null)
  const [card, setCard] = useState<Card | null>(null)
  const [sea, setSea] = useState(false)
  const [raw, setRaw] = useState('')
  const [find, setFind] = useState<Find>({ state: 'idle' })
  const [preview, setPreview] = useState<{ id: string; data: SearchPreview | null; state: 'loading' | 'ok' | 'error' } | null>(null)
  const [recent, setRecent] = useState<string[]>(() => loadRecent())
  const [power, setPower] = useState<Power>(() => readPower())
  // 場景本身就是狀態：地形重建會換一個新的，下面幾個 effect 才會把畫面狀態重新交給它
  const [scene, setScene] = useState<HorizonScene | null>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const narrow = useNarrow()

  useEffect(() => { setHost(document.querySelector<HTMLElement>('.m-shell') ?? document.body) }, [])

  const camps = useMemo(() => campsOf(notes), [notes])
  const around = useMemo(() => (day === TODAY ? [] : notesNear(notes, day)), [notes, day])
  const calmK = DIMENSIONS.findIndex((d) => d.key === 'calm')

  // ── 海面上要浮哪些字 ──
  const parsed = useMemo(() => parseQuery(raw), [raw])
  const words = useMemo<SeaItem[]>(() => {
    if (sea) {
      if (find.state === 'ok') return find.hits.map((h) => ({ id: `h:${h.kind}:${h.id}`, title: shortTitle(h.title, 15), meta: hitMeta(h, todayIso), depth: depthOf(h.date, todayIso) }))
      return raw.trim() ? [] : recent.slice(0, 3).map((t, i) => ({ id: `r:${t}`, title: t, meta: '最近找過', depth: 0.12 + i * 0.1 }))
    }
    // 窄螢幕的海面留給大標題，今天的事在下面
    if (climb !== null || narrow) return []
    if (day === TODAY) return signals.slice(0, 3).map((s) => ({ id: `s:${s.id}`, title: shortTitle(titleOf(s)), meta: tagOf(s), depth: 0.05 }))
    return around.map((n) => ({ id: `n:${n.id}`, title: n.title, meta: n.meta, depth: 0.05 + Math.abs(n.i - day) * 0.08 }))
  }, [sea, find, raw, recent, todayIso, climb, narrow, day, signals, around])

  // ── 引擎的回呼都走 ref，場景不必因為資料更新重建 ──
  const act = useRef({ ridge: (_k: number, _i: number) => {}, sea: (_id: string) => {}, disc: () => {}, fail: () => {} })
  const openHit = useCallback((h: SearchHit) => {
    setCard({ kind: 'hit', h })
    if (find.state === 'ok') void apiSearchLog(pw, { q: parsed.q, kind: parsed.kind, total: find.resp.total, clickedKind: h.kind, clickedId: h.id })
    const next = addRecent(recent, raw.trim())
    setRecent(next); saveRecent(next)
  }, [find, parsed, pw, raw, recent])
  const toTop = () => { document.getElementById('meridian-scroll')?.scrollTo({ top: 0 }) }
  const climbTo = useCallback((k: number, i: number) => { toTop(); setSea(false); setClimb(k); setDay(i); setCard({ kind: 'climb' }) }, [])
  act.current = {
    ridge: climbTo,
    sea: (id) => {
      if (id.startsWith('r:')) { setRaw(id.slice(2)); return }
      if (id.startsWith('s:')) { const s = signals.find((x) => `s:${x.id}` === id); if (s) setCard({ kind: 'signal', s }) }
      if (id.startsWith('n:')) { const n = notes.find((x) => `n:${x.id}` === id); if (n) setCard({ kind: 'note', n }) }
      if (id.startsWith('h:') && find.state === 'ok') { const h = find.hits.find((x) => `h:${x.kind}:${x.id}` === id); if (h) openHit(h) }
    },
    disc: () => goto(eclipse.code ? `#goal/${encodeURIComponent(eclipse.code)}` : '#future'),
    fail: p.onFail,
  }

  // ── 場景：地形資料變了才重建 ──
  const shapeKey = useMemo(() => JSON.stringify([V.map((a) => a.map((v) => (v === null ? null : Math.round(v)))), camps.map((c) => c.id), eclipse.evidence, todayIso]), [V, camps, eclipse.evidence, todayIso])
  const powerRef = useRef(power); powerRef.current = power
  useEffect(() => {
    const layer = layerRef.current, scroller = document.getElementById('meridian-scroll')
    if (!host || !layer || !scroller) return
    let dead = false, made: HorizonScene | null = null
    import('./horizonScene').then((m) => {
      if (dead) return
      made = m.createHorizonScene(layer, scroller, {
        dims: DIMENSIONS.map((d) => ({ label: d.label, color: d.color })), heights: buildHeights(V), values: V,
        camps: camps.map((c) => ({ id: c.id, title: c.title, dim: c.dim!, i: c.i })), evidence: eclipse.evidence, dayLabel: (i) => sayDay(i, todayIso),
      }, {
        onRidge: (k, i) => act.current.ridge(k, i), onSea: (id) => act.current.sea(id), onDisc: () => act.current.disc(), onFail: () => act.current.fail(),
      }, { still: prefersReducedMotion(), save: powerRef.current === 'save' })
      setScene(made)
    }).catch((e: unknown) => { if (!dead) { console.warn('立體首頁起不來', e); act.current.fail() } })
    return () => { dead = true; made?.destroy(); setScene(null) }
    // shapeKey 已經涵蓋 V／camps／evidence／todayIso 的內容
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, shapeKey])

  const shown = climb !== null ? V[climb][day] : total[day]
  const calm = calmK >= 0 ? V[calmK][day] : null
  useEffect(() => {
    scene?.set({
      page: sea ? 'sea' : 'home', day, climb: climb === null ? null : { k: climb, i: day }, score: shown === null ? '' : String(Math.round(shown)), sea: words,
      sel: card?.kind === 'hit' ? `h:${card.h.kind}:${card.h.id}` : card?.kind === 'note' ? `n:${card.n.id}` : card?.kind === 'signal' ? `s:${card.s.id}` : null,
      near: eclipse.near, rough: waveOf(calm),
      // 對準度只有今天的值：看過去的日子就不寫遠近
      disc: { title: shortTitle(eclipse.title, 14), word: day === TODAY ? eclipse.word : '只有今天量得到遠近' },
    })
  }, [scene, sea, day, climb, shown, words, card, eclipse, calm])
  useEffect(() => { scene?.setSave(power === 'save') }, [power, scene])
  useEffect(() => { scene?.setPaused(p.covered) }, [p.covered, scene])

  // ── 搜尋 ──
  const openSea = useCallback(() => { toTop(); setClimb(null); setCard(null); setDay(TODAY); setSea(true) }, [])
  useLayoutEffect(() => { if (sea) inputRef.current?.focus() }, [sea])
  const closeSea = useCallback(() => { setSea(false); setRaw(''); setFind({ state: 'idle' }); setCard(null) }, [])
  const fullSearch = useCallback((q: string) => { closeSea(); window.dispatchEvent(new CustomEvent(OMNI_OPEN, { detail: q })) }, [closeSea])
  useEffect(() => {
    // 抽屜開著時不接：海在抽屜後面看不到，讓外殼開疊在上面的完整搜尋
    if (p.covered) return
    const on = (e: Event) => { e.preventDefault(); openSea() }
    window.addEventListener(SEA_OPEN, on)
    return () => window.removeEventListener(SEA_OPEN, on)
  }, [openSea, p.covered])
  useEffect(() => {
    if (!sea) return
    if (parsed.mode === 'command') { fullSearch(raw); return }
    setCard(null)
    if (parsed.mode === 'empty') { setFind({ state: 'idle' }); return }
    const ctl = new AbortController()
    setFind({ state: 'loading' })
    const timer = setTimeout(() => {
      apiSearch(pw, parsed.q, parsed.kind, ctl.signal)
        .then((r) => { if (!ctl.signal.aborted) setFind(r ? { state: 'ok', resp: r, hits: seaHits(r) } : { state: 'error' }) })
        .catch(() => { if (!ctl.signal.aborted) setFind({ state: 'error' }) })
    }, 260)
    return () => { clearTimeout(timer); ctl.abort() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sea, parsed.mode, parsed.q, parsed.kind, pw])

  const hit = card?.kind === 'hit' ? card.h : null
  useEffect(() => {
    if (!hit) { setPreview(null); return }
    const ctl = new AbortController(), id = `${hit.kind}:${hit.id}`
    setPreview({ id, data: null, state: 'loading' })
    apiSearchPreview(pw, hit.kind, hit.id, ctl.signal)
      .then((d) => { if (!ctl.signal.aborted) setPreview({ id, data: d, state: 'ok' }) })
      .catch(() => { if (!ctl.signal.aborted) setPreview({ id, data: null, state: 'error' }) })
    return () => ctl.abort()
  }, [hit, pw])

  const shut = useCallback(() => { setCard(null); setClimb(null) }, [])
  useEffect(() => {
    if (p.covered) return
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.m-overlay-mask,.m-drawer-mask,.bd-drawer-backdrop')) return
      if (card) shut(); else if (sea) closeSea()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [card, sea, shut, closeSea, p.covered])

  // ── 文字 ──
  const [h1, h2] = headline(V, day)
  const diff = change(climb !== null ? V[climb] : total, day, 7)
  const label = sayDay(day, todayIso)
  const out = climb !== null
    ? `${label}：${DIMENSIONS[climb].label}${shown === null ? '沒有紀錄' : ` ${Math.round(shown)}`}，拖動就是沿著稜線走`
    : `${label}：${seaWords(calm)}`
  const dragging = (v: number) => { setDay(v); if (card && card.kind !== 'climb') setCard(climb !== null ? { kind: 'climb' } : null) }

  return (
    <div className={`hsk${sea ? ' hsk-at-sea' : ''}${climb !== null ? ' hsk-climbing' : ''}`} data-testid="horizon-home" data-ready={scene !== null}>
      {host && createPortal(<div className="hsk-layer" ref={layerRef} />, host, 'hsk-layer')}
      {host && card && !p.covered && createPortal(
        <CardBox onClose={shut} showing={card.kind === 'climb' ? 'climb' : card.kind === 'signal' ? card.s.id : card.kind === 'note' ? card.n.title : `${card.h.kind}:${card.h.id}`} label={card.kind === 'climb' ? '下山' : '關掉'}>
          {card.kind === 'climb' && climb !== null && <ClimbCard k={climb} terrain={terrain} notes={notes} todayIso={todayIso} onStep={(n) => { setDay(n.i); setCard({ kind: 'note', n }) }} />}
          {card.kind === 'signal' && (
            <>
              <p className="hsk-src">{card.s.kicker}{tagOf(card.s) ? `・${tagOf(card.s)}` : ''}</p>
              <h2>{titleOf(card.s)}</h2><p>{card.s.body}</p>
              <div className="hsk-kin">
                <button type="button" onClick={() => goto(card.s.href)}>{card.s.ctaLabel}</button>
                {card.s.hermesPrompt && <button type="button" onClick={() => p.onAsk(card.s.hermesPrompt!)}>問 HERMES</button>}
              </div>
            </>
          )}
          {card.kind === 'note' && (
            <>
              <p className="hsk-src">{card.n.meta}</p>
              <h2>{card.n.title}</h2>{card.n.body !== card.n.title && <p>{card.n.body}</p>}
              <div className="hsk-kin">
                {card.n.kin.length > 0 && <span className="hsk-src">知識庫連到的</span>}
                {card.n.kin.map((x) => <button key={x.href} type="button" onClick={() => goto(x.href)}>{x.label}</button>)}
                {card.n.href && <button type="button" onClick={() => goto(card.n.href!)}>打開原頁</button>}
                {climb !== null && <button type="button" onClick={() => setCard({ kind: 'climb' })}>回到整條稜線</button>}
              </div>
            </>
          )}
          {card.kind === 'hit' && (
            <>
              <p className="hsk-src">{hitMeta(card.h, todayIso)}</p>
              <h2>{card.h.title}</h2>
              <p>{preview?.data?.one || card.h.snippet || (preview?.state === 'loading' ? '打開中…' : '沒有更多內容。')}</p>
              {preview?.data && preview.data.points.length > 0 && <ul className="hsk-points">{preview.data.points.slice(0, 4).map((x, i) => <li key={i}>{x}</li>)}</ul>}
              {preview?.state === 'error' && <p className="hsk-src">內容讀不到，先看摘要。</p>}
              <div className="hsk-kin">
                {preview?.data && preview.data.related.length > 0 && <span className="hsk-src">知識庫連到的</span>}
                {preview?.data?.related.slice(0, 3).map((r) => <button key={`${r.kind}:${r.id}`} type="button" onClick={() => { const to = hrefOfHit(r); if (to) goto(to); else fullSearch(r.title) }}>{kindLabel(r.kind)}：{r.title}</button>)}
                <button type="button" onClick={() => { const to = hrefOfHit(card.h); if (to) goto(to); else fullSearch(raw) }}>{hrefOfHit(card.h) ? '打開原頁' : '到完整搜尋打開'}</button>
              </div>
            </>
          )}
        </CardBox>, host, 'hsk-card')}

      {sea ? (
        <section className="hsk-hero hsk-in" aria-label="知識海">
          <div className="hsk-ask">
            <input ref={inputRef} type="search" value={raw} maxLength={60} placeholder="想找什麼？" aria-label="搜尋知識" data-testid="hsk-find" onChange={(e) => setRaw(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && find.state === 'ok' && find.hits[0]) openHit(find.resp.best ?? find.hits[0]) }} />
            <p role="status" data-testid="hsk-find-status">
              {find.state === 'idle' && '打一個詞，寫過的東西會從海裡浮上來。'}
              {find.state === 'loading' && '往下找…'}
              {find.state === 'error' && '搜尋沒有回應，等一下再試。'}
              {find.state === 'ok' && (find.hits.length === 0 ? `海裡沒有「${parsed.q}」，換個詞試試。` : `找到 ${find.resp.total} 則${find.resp.total > MAX_SEA ? `，先浮上來 ${find.hits.length} 則` : ''}。越近越新，越遠越久以前。`)}
            </p>
            <div className="hsk-ask-links">
              <button type="button" onClick={() => fullSearch(raw)}>用清單看全部</button>
              <button type="button" data-testid="hsk-sea-close" onClick={closeSea}>回到首頁</button>
            </div>
          </div>
        </section>
      ) : (
        <>
          <section className="hsk-hero hsk-in" aria-label="今天">
            <button type="button" className="hsk-score" data-testid="home-hhi-open" aria-haspopup="dialog" onClick={p.onOpenHhi}
              aria-label={`${label}${climb !== null ? DIMENSIONS[climb].label : '幸福指數'} ${shown === null ? '沒有紀錄' : Math.round(shown)}，點開看幸福指數明細`}>
              <b data-testid="home-hhi-score">{shown === null ? '' : Math.round(shown)}</b>
              <span>{shown === null ? `${label}沒有分數` : <><em>{diff === null ? '' : diff === 0 ? '持平' : signed(diff)}</em>{label}{diff === null ? '' : '，比前一週'}</>}</span>
            </button>
            <div className="hsk-say">
              <h1><span>{h1}</span><span>{h2}</span></h1>
              <p>{day === TODAY ? p.sentence : <button type="button" className="hsk-link" onClick={() => p.onOpenDay(dateAt(day, todayIso))}>翻開 {label}那一天</button>}</p>
            </div>
            <div className="hsk-scrub">
              <output htmlFor="hsk-day" data-testid="hsk-out">{out}</output>
              <span>90 天前</span>
              <input id="hsk-day" data-testid="hsk-day" type="range" min={0} max={DAYS - 1} value={day} aria-label="拖動時間，看那一天" aria-valuetext={out} onChange={(e) => dragging(Number(e.target.value))} />
              <span>今天</span>
            </div>
          </section>

          <div className="hsk-body">
            <div className="hsk-in">
              <div className="hsk-grid">
                <section>
                  <h2>今天知道這些就好</h2>
                  {signals.length === 0 && <p className="hsk-src">今天沒有要特別留意的事。</p>}
                  <ul className="hsk-do" data-testid="today-signals">
                    {signals.map((s) => (
                      <li key={s.id} data-testid="today-signal-item">
                        <button type="button" onClick={() => goto(s.href)}><b>{titleOf(s)}</b><span>{s.body}</span></button>
                      </li>
                    ))}
                  </ul>
                  <button type="button" className="hsk-row" data-testid="home-brief-open" aria-haspopup="dialog" onClick={p.onOpenBrief}><b>明日報告</b><span>{p.brief}</span></button>
                </section>
                <section>
                  <h2>六個面向<span className="hsk-src">近 30 天，跟兩週前比</span></h2>
                  <ul className="hsk-dims">
                    {DIMENSIONS.map((d, k) => {
                      const v = V[k][TODAY], c = change(V[k], TODAY, 14)
                      return (
                        <li key={d.key}>
                          <button type="button" onClick={() => climbTo(k, TODAY)} aria-label={`沿著${d.label}的稜線走`}>{d.label}</button>
                          <b>{v === null ? '—' : Math.round(v)}</b><Line values={V[k].slice(-30)} color={d.color} />
                          <em className={c === null || c === 0 ? '' : c > 0 ? 'up' : 'dn'}>{signed(c)}</em>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              </div>
              {p.creed && (
                <section className="hsk-creed">
                  <blockquote>{p.creed.claim}</blockquote>
                  <button type="button" className="hsk-link" onClick={() => goto(p.creed!.href)}>你的{p.creed.name}，{p.creed.date}定下的</button>
                </section>
              )}
              <details className="hsk-fold" data-testid="home-quicklog-fold"><summary>快速登記：工作、玩樂、吃的、見了誰、想法</summary>{p.quickLog}</details>
              <div className="hsk-foot">
                <label><input type="checkbox" data-testid="hsk-save" checked={power === 'save'} onChange={(e) => { const v: Power = e.target.checked ? 'save' : 'full'; setPower(v); savePower(v) }} />省電模式</label>
                <button type="button" className="hsk-link" data-testid="hsk-classic" onClick={p.onClassic}>換回原本的首頁</button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function CardBox({ label, showing, onClose, children }: { label: string; showing: string; onClose: () => void; children: ReactNode }) {
  // 點開的東西會收掉（山的標籤、海面的字），焦點接到卡片上，鍵盤才不會掉回頁首
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null
    return () => { // 關掉後焦點還給原本的地方（例如搜尋框）；使用者已經點了別處就不搶
      setTimeout(() => { if (from?.isConnected && document.activeElement === document.body) from.focus({ preventScroll: true }) }, 0)
    }
  }, [])
  // 內容換掉時，剛按的那顆按鈕也不見了，一樣接回卡片
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [showing])
  return (
    <aside className="hsk-card" ref={box} tabIndex={-1} data-testid="hsk-card" aria-live="polite">
      <button type="button" className="hsk-x" aria-label={label} onClick={onClose}>×</button>
      {children}
    </aside>
  )
}

function ClimbCard({ k, terrain, notes, todayIso, onStep }: { k: number; terrain: Terrain; notes: readonly Note[]; todayIso: string; onStep: (n: Note) => void }) {
  const d = DIMENSIONS[k]
  const have = terrain.V[k].flatMap((v, i) => (v === null ? [] : [{ v: Math.round(v), i }]))
  const hi = have.reduce<{ v: number; i: number } | null>((a, b) => (!a || b.v > a.v ? b : a), null)
  const lo = have.reduce<{ v: number; i: number } | null>((a, b) => (!a || b.v < a.v ? b : a), null)
  const own = campsOf(notes).filter((n) => n.dim === k)
  return (
    <>
      <p className="hsk-src">這條稜線的九十天</p>
      <h2>{d.label}</h2>
      {hi && lo ? (
        <p>{hi.v === lo.v ? `一直都是 ${hi.v} 分。` : `最高在 ${sayDay(hi.i, todayIso)}（${hi.v}），最低在 ${sayDay(lo.i, todayIso)}（${lo.v}）。`}{have.length < DAYS ? `有紀錄的是 ${have.length} 天。` : ''}</p>
      ) : <p>這九十天都沒有紀錄。</p>}
      <div className="hsk-kin">
        <span className="hsk-src">{own.length > 0 ? '山上的光點，是知識庫記得的事' : '知識庫還沒有寫明屬於這座山的事。'}</span>
        {own.map((n) => <button key={n.id} type="button" onClick={() => onStep(n)}>{n.title}<small>{n.meta.split('・')[0]}</small></button>)}
        <button type="button" onClick={() => goto(dimHash(d.key))}>看{d.label}的分數怎麼來</button>
      </div>
    </>
  )
}

function useNarrow(): boolean {
  const [n, setN] = useState(() => window.innerWidth < 900)
  useEffect(() => {
    const on = () => setN(window.innerWidth < 900)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return n
}
