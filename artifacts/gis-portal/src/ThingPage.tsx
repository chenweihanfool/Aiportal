// 事情頁（6.4.0）：來龍去脈浮在海上，往下捲就沿著時間往回走；沒有立體場景時退回清單。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BackToOrigin } from './BackToOrigin'
import { crewHash } from './dimscene/crew'
import { DIMENSIONS } from './dimensions'
import { linkRows, Rows } from './HorizonPages'
import { dayIndex, sayDate, shortTitle, TODAY, type Terrain } from './horizonModel'
import { fullOf, mergeThing, plain, thatDay, type Thing } from './memoryModel'
import { prefersReducedMotion } from './homeHooks'
import { goto, gotoLateral } from './navBack'
import { LEVELS } from './timelineLogic'
import { levelOf, readPeriod, useDays } from './useDays'
import { MarkdownView } from './MarkdownView'
import { MediaAuthContext } from './AuthImage'
import { PhotoGallery } from './PhotoGallery'
import { ReportBody } from './ReportBody'
import type { TimelineDetail } from './timelineApi'
import { apiSearchPreview } from './omniSearchApi'
import { isSearchKind, kindLabel, type SearchKind, type SearchPreview } from './omniSearchModel'

export interface RiverItem { id: string; title: string; meta: string; tint?: string | null; folk?: Array<{ id: string; title: string; meta: string }> }
/** 捲多少像素走過一件事 */
export const RIVER_STEP = 260
export const RIVER_TAP = 'hsk-river-tap'

/** 從水面升起來的原文：沒有框，海還在後面 */
function Rise({ pw, title, sub, read, body, date, flat = false, onClose }: { /** 文字版：排在那一件底下，不浮在海上 */ flat?: boolean; pw: string; title: string; sub: string; read: { kind: SearchKind | 'period'; id: string } | null; body: string | null; date: string | null; onClose: () => void }) {
  const [src, setSrc] = useState(read), [got, setGot] = useState<{ state: 'loading' | 'ok' | 'none' | 'error'; text: string }>({ state: body ? 'ok' : 'loading', text: body ?? '' })
  /** 那一期的報告：除了文字，還能換成數字和圖 */
  const [period, setPeriod] = useState<TimelineDetail | null>(null), [charts, setCharts] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const close = useRef(onClose); close.current = onClose
  useEffect(() => {
    box.current?.focus({ preventScroll: true })
    // 先攔下 Esc：焦點不在這塊字上時，也是放回水裡，不是離開這頁
    const f = (e: KeyboardEvent) => { if (e.key !== 'Escape' || e.isComposing || document.querySelector('.m-overlay-mask,.m-drawer-mask,.bd-drawer-backdrop')) return; e.preventDefault(); e.stopPropagation(); close.current() }
    window.addEventListener('keydown', f, true)
    return () => window.removeEventListener('keydown', f, true)
  }, [])
  useEffect(() => {
    if (!src) return
    const ctl = new AbortController()
    setGot({ state: 'loading', text: '' }); setPeriod(null); setCharts(false)
    const text = src.kind === 'period' ? readPeriod(pw, src.id).then((d) => { if (!ctl.signal.aborted && d.bodyMd) setPeriod(d); return d.bodyMd || d.summary || '' }) : apiSearchPreview(pw, src.kind, src.id, ctl.signal).then((d) => d?.bodyMd || (d && d.one !== title ? d.one : ''))
    text
      .then((x) => { if (!ctl.signal.aborted) { setGot({ state: x ? 'ok' : 'none', text: x || '' }) } })
      .catch(() => { if (!ctl.signal.aborted) setGot({ state: 'error', text: '' }) })
    return () => ctl.abort()
  }, [pw, src, title])
  return (
    <div className={`hsk-rise${flat ? ' is-flat' : ''}`} ref={box} tabIndex={-1} role="region" aria-label={title} data-testid="river-text">
      <p className="hsk-src">{sub}</p>
      <h2>{title}</h2>
      {charts && period ? <div data-testid="river-charts"><ReportBody level={period.level} startDate={period.startDate} endDate={period.endDate} bodyMd={period.bodyMd} reportScore={period.reportScore} password={pw} onOpenDay={(d) => goto(`#graph/timeline/day/${d}`)} md={(text, size) => <MarkdownView text={text} fontSize={size ?? '1.05rem'} />} /></div> : <div className="hsk-rise-text">
        {got.state === 'loading' ? <p>正在浮上來…</p> : got.state === 'error' ? <p>原文暫時讀不到，等一下再試。</p> : got.state === 'none' ? <p>{src?.kind === 'diary' ? '那天沒有日記。' : '這件事只記了標題，沒有更多內容。'}</p> : <MarkdownView text={plain(got.text)} />}
      </div>}
      <p className="hsk-doors">
        {period && <button type="button" className="hsk-link" data-testid="river-chart" aria-pressed={charts} onClick={() => setCharts(!charts)}>{charts ? '看文字' : '看數字和圖'}</button>}
        {src && src.kind !== 'diary' && date && !(src.kind === 'period' && !src.id.startsWith('day/')) && <button type="button" className="hsk-link" data-testid="river-diary" onClick={() => setSrc({ kind: 'diary', id: date })}>看當天日記</button>}
        <button type="button" className="hsk-link" onClick={onClose}>放回水裡</button>
      </p>
    </div>
  )
}

export function ThingPage({ pw, kind, id, todayIso, terrain, local, settled, scenic, onSea }: { pw: string; kind: string; id: string; todayIso: string; terrain: Terrain; local: Thing | null; settled: boolean; scenic: boolean; onSea: (kin: Thing['kin'], river: RiverItem[], reading: boolean) => void }) {
  const known = isSearchKind(kind), level = kind === 'days' ? levelOf(id) : null, days = useDays(pw, level, id)
  const [pre, setPre] = useState<{ state: 'loading' | 'done' | 'error'; data: SearchPreview | null }>({ state: known ? 'loading' : 'done', data: null })
  useEffect(() => {
    if (!isSearchKind(kind)) return
    const ctl = new AbortController()
    apiSearchPreview(pw, kind, id, ctl.signal)
      .then((data) => { if (!ctl.signal.aborted) setPre({ state: 'done', data }) })
      .catch(() => { if (!ctl.signal.aborted) setPre({ state: 'error', data: null }) })
    return () => ctl.abort()
  }, [pw, kind, id])
  const t = useMemo(() => (level ? days.thing : mergeThing(local, pre.data, known ? kindLabel(kind) : '')), [level, days.thing, local, pre.data, known, kind])
  const steps = useMemo(() => (t?.steps ?? []).map((s) => ({ ...s, title: plain(s.title) })), [t])
  const river = scenic && steps.length > 0
  /** step＝讀眼前這件；all＝讀整份 */
  const [reading, setReading] = useState<'step' | 'all' | null>(null)
  const seaKey = JSON.stringify([t?.kin ?? [], scenic ? steps.map((s, n) => ({
    id: `r:${n}`, title: s.title, meta: s.sub || (s.date ? sayDate(s.date, todayIso) : t?.from ?? ''), tint: s.dim === null || s.dim === undefined ? null : DIMENSIONS[s.dim]!.color,
    // 這件事自己連著的人與案件；不到四個就用整件事連到的補上
    folk: [...(s.folk ?? []), ...(t?.kin ?? []).filter((k) => !(s.folk ?? []).some((x) => x.href === k.href))].slice(0, 4).map((k) => ({ id: `k:${k.href}`, title: shortTitle(k.label, 12), meta: k.sub ? shortTitle(k.sub, 14) : '連到的' })),
  })) : []])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const [kin, items] = JSON.parse(seaKey) as [Thing['kin'], RiverItem[]]; onSea(kin, items, reading !== null) }, [seaKey, reading])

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
  /** 文字版正在讀第幾件 */
  const [open, setOpen] = useState<number | null>(null)
  const { rest, more } = days
  useEffect(() => { if (level && rest && now >= last - 8) more() }, [level, rest, more, now, last])
  // 打開的這件排在中間時，直接從它開始
  useEffect(() => {
    if (scenic || !steps[here]?.here) return
    setOpen(here)
    const id = setTimeout(() => document.querySelector('.hsk-tl .is-here')?.scrollIntoView({ block: 'start' }), 60)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenic, here, steps.length > 0])
  useEffect(() => {
    if (!river || here === 0) return
    // 機器忙的時候版面晚一點才撐開：還停在最上面就再試
    let n = 0, id = 0
    const go = () => { if ((document.getElementById('meridian-scroll')?.scrollTop ?? 1) !== 0) return; flowTo(here, true); if (++n < 6) id = window.setTimeout(go, 150) }
    id = window.setTimeout(go, 60)
    return () => clearTimeout(id)
  }, [river, here, flowTo])
  useEffect(() => {
    const on = (e: Event) => { const n = (e as CustomEvent<number>).detail, s = steps[n]; if (!s) return; if (n !== now) flowTo(n); else if (s.read) setReading('step'); else if (s.href) goto(s.href) }
    document.addEventListener(RIVER_TAP, on)
    return () => document.removeEventListener(RIVER_TAP, on)
  }, [steps, now, flowTo])
  // 換了一件就把讀到一半的放回水裡
  useEffect(() => { setReading((r) => (r === 'step' ? null : r)) }, [now])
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
    const wait = level ? days.state === 'loading' : pre.state === 'loading' || !settled, bad = level ? days.state === 'error' : pre.state === 'error'
    const full = known ? fullOf(kind, id) : null
    return (
      <section className="hsk-hero hsk-in" aria-label="一件事">
        <div>{back}<h1 data-testid="thing-title">{wait ? '打開中…' : bad ? '這件事暫時讀不到' : '找不到這件事'}</h1>
          {!wait && <p className="hsk-lead">{bad ? '知識庫沒有回應，等一下再試。' : '它可能改了名字、還沒被整理進知識庫，或資料暫時讀不到。'}{full && <button type="button" className="hsk-link" onClick={() => goto(full.hash)}>{full.label}</button>}</p>}
        </div>
      </section>
    )
  }
  const say = plain(t.say)
  const crew = (kind === 'case' || kind === 'person' || kind === 'object') && steps.length > 0 && <p className="hsk-moves"><button type="button" className="hsk-link" data-testid="thing-crew" onClick={() => goto(crewHash(kind, id))}>{kind === 'case' ? '看誰在船上' : kind === 'person' ? '看常一起的人和案子' : '看跟它有關的人和案子'}</button></p>
  const levels = level && <p className="hsk-moves" role="group" aria-label="一次走多遠" data-testid="river-levels">{LEVELS.map((x) => <button key={x.level} type="button" aria-pressed={x.level === level} onClick={() => gotoLateral(`#past/timeline/${x.level}`)}>一{x.label}</button>)}</p>
  if (river) {
    const cur = steps[Math.min(now, last)]!, text = pre.data?.bodyMd ?? null
    return (
      <>
        <div className="hsk-river" style={{ height: `calc(100dvh - 56px + ${last * RIVER_STEP}px)` }}>
          <section className={`hsk-bank hsk-in${reading ? ' is-reading' : ''}`} aria-label="一件事">
            <div className="hsk-bank-in">
              {back}
              <p className="hsk-src" data-testid="thing-from">{t.from}</p>
              <h1 data-testid="thing-title" className={t.title.length > 16 ? 'hsk-long' : ''}>{plain(t.title)}</h1>
              {say && <p ref={sayEl} className={`hsk-lead${whole ? '' : ' is-short'}`} data-testid="thing-say">{say}</p>}
              {(cutOff || whole) && <button type="button" className="hsk-link" aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? '收起來' : '看完整段'}</button>}
              {cur.photos && cur.photos.length > 0 && <div className="hsk-pics" data-testid="river-photos"><MediaAuthContext.Provider value={pw}><PhotoGallery photos={cur.photos} label={cur.sub || plain(t.title)} resetKey={String(now)} /></MediaAuthContext.Provider></div>}
              {levels}
              {crew}
              {!whole && !level && (
                <p className="hsk-moves" data-testid="thing-moves">
                  {t.moves.length === 0 ? '還沒寫明影響到哪個面向。' : <>影響到{t.moves.map((m) => <button key={m.href} type="button" title={m.sub} onClick={() => goto(m.href)}><i style={{ background: DIMENSIONS.find((d) => d.label === m.label)?.color }} />{m.label}{m.sub && <span>{m.sub}</span>}</button>)}</>}
                </p>
              )}
            </div>
            {reading && <Rise key={reading === 'step' ? now : 'all'} pw={pw} title={reading === 'step' ? cur.title : plain(t.title)} sub={reading === 'step' ? cur.sub : t.from} read={reading === 'step' ? cur.read ?? null : null} body={reading === 'all' ? text : null} date={reading === 'step' ? cur.date : null} onClose={() => setReading(null)} />}
            <div className="hsk-oar" role="group" aria-label="沿著時間走">
              <button type="button" disabled={now === 0} data-testid="river-newer" onClick={() => flowTo(now - 1)}>更近</button>
              <button type="button" disabled={now >= last} data-testid="river-older" onClick={() => flowTo(now + 1)}>更早</button>
              <span aria-live="polite" data-testid="river-now"><b className="hsk-sr">{cur.title}，</b>{cur.sub && <i>{cur.sub}・</i>}第 {now + 1} 件，共 {steps.length} 件</span>
              {cur.read ? <button type="button" className="is-open" data-testid="river-read" aria-expanded={reading === 'step'} onClick={() => setReading(reading === 'step' ? null : 'step')}>{reading === 'step' ? '放回水裡' : '讀這件'}</button> : cur.href && <button type="button" className="is-open" data-testid="river-open" onClick={() => goto(cur.href!)}>走進這件</button>}
              {text && known && kind !== 'event' && kind !== 'diary' && <button type="button" data-testid="river-all" aria-expanded={reading === 'all'} onClick={() => setReading(reading === 'all' ? null : 'all')}>{reading === 'all' ? '放回水裡' : '讀全文'}</button>}
            </div>
          </section>
        </div>
        <div className="hsk-body">
          <div className="hsk-in hsk-end">
            <p className="hsk-src">{level && rest ? <button type="button" className="hsk-link" onClick={more}>再往前拿更早的</button> : steps.length > 1 ? '這是目前記得的最早一件。' : '目前只記得這一件。'}{thatDay(t.date, terrain, todayIso)}</p>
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
  const text = pre.data?.bodyMd ?? null, mood = thatDay(t.date, terrain, todayIso), i = dayIndex(t.date, todayIso)
  return (
    <>
      <section className="hsk-hero hsk-in" aria-label="一件事">
        <div>
          {back}
          <p className="hsk-src" data-testid="thing-from">{t.from}</p>
          <h1 data-testid="thing-title" className={t.title.length > 26 ? 'hsk-long' : ''}>{t.title}</h1>
          {say && <p className="hsk-lead">{say}</p>}
          {levels}
          {crew}
          {text && known && kind !== 'event' && kind !== 'diary' && <button type="button" className="hsk-link" data-testid="river-all" aria-expanded={reading === 'all'} onClick={() => setReading(reading === 'all' ? null : 'all')}>{reading === 'all' ? '放回水裡' : '讀全文'}</button>}
          {reading === 'all' && <Rise flat pw={pw} title={plain(t.title)} sub={t.from} read={null} body={text} date={null} onClose={() => setReading(null)} />}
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
                    {s.read ? <button type="button" aria-expanded={open === n} onClick={() => setOpen(open === n ? null : n)}>{s.title}</button> : s.href ? <button type="button" onClick={() => goto(s.href!)}>{s.title}</button> : <b>{s.title}</b>}
                    {s.read && open === n && <Rise flat pw={pw} title={s.title} sub={s.sub} read={s.read} body={null} date={s.date} onClose={() => setOpen(null)} />}
                    {s.read && s.href && open === n && <button type="button" onClick={() => goto(s.href!)}>走進這件</button>}
                    {s.photos && s.photos.length > 0 && <MediaAuthContext.Provider value={pw}><PhotoGallery photos={s.photos} label={s.sub || t.title} resetKey={String(n)} /></MediaAuthContext.Provider>}
                  </li>
                ))}
              </ol>
            )}
            {level && rest && <p><button type="button" className="hsk-link" data-testid="river-more" onClick={more}>再往前拿更早的</button></p>}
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
