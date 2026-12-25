// 事情頁（6.4.0）：來龍去脈浮在海上，往下捲就沿著時間往回走；沒有立體場景時退回清單。
// 6.9.0 起原文也在海上讀：只取講這件事的那一段，一句一行，用同一條河往前走。
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BackToOrigin } from './BackToOrigin'
import { crewHash } from './dimscene/crew'
import { DIMENSIONS } from './dimensions'
import { linkRows, Rows } from './HorizonPages'
import { dayIndex, sayDate, shortTitle, TODAY, type Terrain } from './horizonModel'
import { fullOf, mergeThing, plain, thatDay, type Step, type Thing } from './memoryModel'
import { prefersReducedMotion } from './homeHooks'
import { goto, gotoLateral } from './navBack'
import { LEVELS } from './timelineLogic'
import { levelOf, readPeriod, useDays } from './useDays'
import { MediaAuthContext } from './AuthImage'
import { PhotoGallery } from './PhotoGallery'
import { passageIn, passageOf, type Passage, type Want } from './passageModel'
import { apiSearchPreview } from './omniSearchApi'
import { isSearchKind, kindLabel, type SearchKind, type SearchPreview } from './omniSearchModel'
import { isSelf, SELF_NOTE } from './selfModel'

export interface RiverItem { id: string; title: string; meta: string; tint?: string | null; folk?: Array<{ id: string; title: string; meta: string }> }
/** 捲多少像素走過一件事 */
export const RIVER_STEP = 260
export const RIVER_TAP = 'hsk-river-tap'

type Source = { kind: SearchKind | 'period'; id: string }
type Read = { state: 'loading' | 'none' | 'cut' | 'error'; it: null } | { state: 'ok'; it: Passage }
const NOTHING: Step = { date: null, title: '', sub: '', href: null, here: false }
/** 後端一次最多給這麼多字（api-server searchPreview 的 BODY_MAX） */
const SERVED = 20000
const WAIT: Read = { state: 'loading', it: null }
/** 讀原文：日記只取講這件事的那一段，其他文件整份照章節拆。換一件就重來 */
function usePassage(pw: string, src: Source | null, want: Want, body: string | null): Read {
  const key = JSON.stringify([src, want, body ? body.length : 0]), [had, setHad] = useState<{ key: string; got: Read }>({ key: '', got: WAIT })
  useEffect(() => {
    const [from, about] = JSON.parse(key) as [Source | null, Want], setGot = (got: Read) => setHad({ key, got })
    if (body) { const it = passageOf(body); setGot(it ? { state: 'ok', it } : { state: 'none', it: null }); return }
    if (!from) return
    const ctl = new AbortController()
    const text = from.kind === 'period' ? readPeriod(pw, from.id).then((d) => d.bodyMd || d.summary || '') : apiSearchPreview(pw, from.kind, from.id, ctl.signal).then((d) => d?.bodyMd || (d && !about.words.includes(d.one) ? d.one : '') || '')
    text
      .then((x) => { if (ctl.signal.aborted) return; const it = !x ? null : from.kind === 'diary' ? passageIn(x, about) : passageOf(x); setGot(it ? { state: 'ok', it } : { state: from.kind === 'diary' && x.length >= SERVED ? 'cut' : 'none', it: null }) })
      .catch(() => { if (!ctl.signal.aborted) setGot({ state: 'error', it: null }) })
    return () => ctl.abort()
  }, [pw, key, body])
  // 換了一件、還沒讀到之前，不要閃一下上一件的字
  return had.key === key ? had.got : WAIT
}
const silence = (r: Read, src: Source | null): string => (r.state === 'loading' ? '正在浮上來…' : r.state === 'error' ? '原文暫時讀不到，等一下再試。' : r.state === 'cut' ? '那天的日記很長，後半段這裡讀不到，前面沒有寫到這件事。' : src?.kind === 'diary' ? '那天的日記沒有單獨寫到這件事。' : '這件事只記了標題，沒有更多內容。')
const dayPage = (date: string): string => `#graph/timeline/day/${date}`

/** 文字版：同一段原文排在那一件底下 */
function Rise({ pw, title, sub, src: from, want, body, date, onClose }: { pw: string; title: string; sub: string; src: Source | null; want: Want; body: string | null; date: string | null; onClose: () => void }) {
  const [src, setSrc] = useState(from), got = usePassage(pw, src, want, body), box = useRef<HTMLDivElement>(null)
  const close = useRef(onClose); close.current = onClose
  useEffect(() => box.current?.focus({ preventScroll: true }), [])
  useEsc(true, close)
  return (
    <div className="hsk-rise is-flat" ref={box} tabIndex={-1} role="region" aria-label={title} data-testid="river-text">
      <p className="hsk-src">{sub}</p>
      <h2>{title}</h2>
      <div className="hsk-rise-text">
        {got.it ? got.it.parts.map((x, n) => <div key={n}>{x.label && <p className="hsk-src">{x.label}</p>}{got.it!.beats.slice(x.at, got.it!.parts[n + 1]?.at).map((b, i) => <p key={i}>{b.text}</p>)}</div>) : <p>{silence(got, src)}</p>}
      </div>
      <p className="hsk-doors">
        {src && src.kind !== 'diary' && date && <button type="button" className="hsk-link" data-testid="river-diary" onClick={() => setSrc({ kind: 'diary', id: date })}>看日記怎麼寫</button>}
        {date && <button type="button" className="hsk-link" onClick={() => goto(dayPage(date))}>看那一整天</button>}
        <button type="button" className="hsk-link" onClick={onClose}>放回水裡</button>
      </p>
    </div>
  )
}
/** 先攔下 Esc：讀到一半時是放回水裡，不是離開這頁 */
function useEsc(on: boolean, close: { current: () => void }) {
  useEffect(() => {
    if (!on) return
    const f = (e: KeyboardEvent) => { if (e.key !== 'Escape' || e.isComposing || document.querySelector('.m-overlay-mask,.m-drawer-mask,.bd-drawer-backdrop')) return; e.preventDefault(); e.stopPropagation(); close.current() }
    window.addEventListener('keydown', f, true)
    return () => window.removeEventListener('keydown', f, true)
  }, [on, close])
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
  /** 讀原文：n＝從第幾件打開的；all＝讀整份 */
  const [reading, setReading] = useState<{ n: number; all: boolean; src: Source | null } | null>(null)
  const [now, setNow] = useState(0), at = steps[Math.min(reading ? reading.n : now, steps.length - 1)]
  /** 用標題、原話與記下的時刻，去日記裡找是哪一段 */
  // 想法、地點的每一步是「變成聚焦」「第一次記下它」，日記裡寫的是它自己的名字
  const byName = kind === 'idea' || kind === 'place'
  const wantOf = (s: Step | undefined): Want => ({ words: [byName ? '' : s?.title ?? '', ...(byName || s?.here || steps.length === 1 ? [plain(t?.title ?? ''), plain(t?.say ?? '')] : [])].filter(Boolean), time: s?.time ?? null })
  const got = usePassage(pw, scenic && reading && !reading.all ? reading.src : null, wantOf(at), scenic && reading?.all ? pre.data?.bodyMd ?? null : null)
  const lines = scenic && reading && got.it ? got.it : null
  // 沒有經過可走的（概念、方法），讀全文時句子一樣在海上
  const river = scenic && (steps.length > 0 || lines !== null)
  const seaKey = JSON.stringify([t?.kin ?? [], lines ? lines.beats.map((b, n) => ({ id: `r:${n}`, title: b.text, meta: lines.parts.some((x) => x.at === n) ? /^\d\d:\d\d/.exec(b.from)?.[0] ?? (b.from.length <= 14 ? b.from : '') : '' })) : scenic ? steps.map((s, n) => ({
    id: `r:${n}`, title: s.title, meta: s.sub || (s.date ? sayDate(s.date, todayIso) : t?.from ?? ''), tint: s.dim === null || s.dim === undefined ? null : DIMENSIONS[s.dim]!.color,
    // 這件事自己連著的人與案件；不到四個就用整件事連到的補上
    folk: [...(s.folk ?? []), ...(t?.kin ?? []).filter((k) => !(s.folk ?? []).some((x) => x.href === k.href))].slice(0, 4).map((k) => ({ id: `k:${k.href}`, title: shortTitle(k.label, 12), meta: k.sub ? shortTitle(k.sub, 14) : '連到的' })),
  })) : []])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { const [kin, items] = JSON.parse(seaKey) as [Thing['kin'], RiverItem[]]; onSea(kin, items, reading !== null && !lines) }, [seaKey, reading, lines])

  // ── 沿著時間走：捲多少走多少 ──
  const last = (lines ? lines.beats.length : steps.length) - 1
  const here = Math.max(0, steps.findIndex((s) => s.here))
  const flowTo = useCallback((n: number, jump = false) => document.getElementById('meridian-scroll')?.scrollTo({ top: n * RIVER_STEP, behavior: jump || prefersReducedMotion() ? 'auto' : 'smooth' }), [])
  useEffect(() => {
    const el = document.getElementById('meridian-scroll')
    if (!el || !river) return
    const read = () => setNow(Math.max(0, Math.min(last, Math.round(el.scrollTop / RIVER_STEP))))
    read(); el.addEventListener('scroll', read, { passive: true })
    return () => el.removeEventListener('scroll', read)
  }, [river, last, lines])
  // 原文浮上來就從第一句讀起；放回水裡時回到剛才那一件
  const backTo = useRef(0), openRead = (all: boolean) => { backTo.current = now; setReading({ n: now, all, src: all ? null : steps[now]?.read ?? null }) }, shut = useRef(() => {})
  shut.current = () => setReading(null)
  useEsc(scenic && reading !== null, shut)
  const wasLines = useRef(false)
  useLayoutEffect(() => {
    if (lines) { wasLines.current = true; flowTo(0, true); setNow(0) } else if (wasLines.current && !reading) { wasLines.current = false; flowTo(backTo.current, true); setNow(backTo.current) }
  }, [lines, reading, flowTo])
  /** 文字版正在讀第幾件 */
  const [open, setOpen] = useState<number | null>(null)
  const { rest, more } = days
  useEffect(() => { if (level && rest && !lines && now >= last - 8) more() }, [level, rest, more, now, last, lines])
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
    const on = (e: Event) => { const n = (e as CustomEvent<number>).detail; if (lines) { flowTo(n === now ? Math.min(last, n + 1) : n); return } const s = steps[n]; if (!s || reading) return; if (n !== now) flowTo(n); else if (s.read) openRead(false); else if (s.href) goto(s.href) }
    document.addEventListener(RIVER_TAP, on)
    return () => document.removeEventListener(RIVER_TAP, on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, now, flowTo, lines, reading, last])
  // 還沒浮上來就換了一件：不讀了
  useEffect(() => { setReading((r) => (r && !r.all && !lines && !wasLines.current && r.n !== now ? null : r)) }, [now, lines])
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
    const self = kind === 'person' && isSelf(id)
    const full = known && !self ? fullOf(kind, id) : null
    return (
      <section className="hsk-hero hsk-in" aria-label="一件事">
        <div>{back}<h1 data-testid="thing-title">{wait ? '打開中…' : bad ? '這件事暫時讀不到' : self ? '這是你自己' : '找不到這件事'}</h1>
          {!wait && <p className="hsk-lead">{bad ? '知識庫沒有回應，等一下再試。' : self ? SELF_NOTE : '它可能改了名字、還沒被整理進知識庫，或資料暫時讀不到。'}{full && <button type="button" className="hsk-link" onClick={() => goto(full.hash)}>{full.label}</button>}</p>}
        </div>
      </section>
    )
  }
  const say = plain(t.say)
  const crew = (kind === 'case' || kind === 'person' || kind === 'object') && steps.length > 0 && <p className="hsk-moves"><button type="button" className="hsk-link" data-testid="thing-crew" onClick={() => goto(crewHash(kind, id))}>{kind === 'case' ? '看誰在船上' : kind === 'person' ? '看常一起的人和案子' : '看跟它有關的人和案子'}</button></p>
  const levels = level && <p className="hsk-moves" role="group" aria-label="一次走多遠" data-testid="river-levels">{LEVELS.map((x) => <button key={x.level} type="button" aria-pressed={x.level === level} onClick={() => gotoLateral(`#past/timeline/${x.level}`)}>一{x.label}</button>)}</p>
  if (river) {
    const cur = at ?? NOTHING, beat = lines?.beats[Math.min(now, last)], part = lines ? lines.parts.filter((x) => x.at <= now).length - 1 : 0, date = reading && !reading.all ? cur.date : null, text = pre.data?.bodyMd ?? null
    return (
      <>
        <div className="hsk-river" style={{ height: `calc(100dvh - 56px + ${last * RIVER_STEP}px)` }}>
          <section className="hsk-bank hsk-in" aria-label="一件事">
            <div className="hsk-bank-in">
              {reading ? <button type="button" className="nav-back hsk-back" data-testid="read-back" onClick={() => setReading(null)}>‹ 放回水裡</button> : back}
              <p className="hsk-src" data-testid="thing-from">{t.from}</p>
              <h1 data-testid="thing-title" className={t.title.length > 16 ? 'hsk-long' : ''}>{plain(t.title)}</h1>
              {reading && (
                <div className="hsk-read" data-testid="river-text">
                  {!lines && <p className="hsk-lead" role="status">{silence(got, reading.src)}</p>}
                  {lines && lines.parts.length > 1 && <ol data-testid="read-parts">{lines.parts.map((x, n) => <li key={n}><button type="button" aria-current={n === part ? 'true' : undefined} onClick={() => flowTo(x.at)}>{x.label || '開頭'}</button></li>)}</ol>}
                  {lines && lines.parts.length === 1 && lines.parts[0]!.label && <p className="hsk-src">{lines.parts[0]!.label}</p>}
                  <p className="hsk-moves">
                    {reading.src && reading.src.kind !== 'diary' && reading.src.kind !== 'period' && date && <button type="button" className="hsk-link" data-testid="river-diary" onClick={() => setReading({ ...reading, src: { kind: 'diary', id: date } })}>看日記怎麼寫</button>}
                    {date && <button type="button" className="hsk-link" data-testid="river-day" onClick={() => goto(dayPage(date))}>看那一整天</button>}
                  </p>
                </div>
              )}
              {!reading && <>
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
              </>}
            </div>
            <div className="hsk-oar" role="group" aria-label="沿著時間走">
              <button type="button" disabled={now === 0} data-testid="river-newer" onClick={() => flowTo(now - 1)}>{lines ? '上一句' : '更近'}</button>
              <button type="button" disabled={now >= last} data-testid="river-older" onClick={() => flowTo(now + 1)}>{lines ? '下一句' : '更早'}</button>
              <span aria-live="polite" data-testid="river-now">{beat ? <><b className="hsk-sr">{beat.text}</b>第 {Math.min(now, last) + 1} 句，共 {last + 1} 句</> : <><b className="hsk-sr">{cur.title}，</b>{cur.sub && <i>{cur.sub}・</i>}第 {now + 1} 件，共 {steps.length} 件</>}</span>
              {reading ? <button type="button" className="is-open" data-testid={reading.all ? 'river-all' : 'river-read'} aria-expanded onClick={() => setReading(null)}>放回水裡</button> : cur.read ? <button type="button" className="is-open" data-testid="river-read" aria-expanded={false} onClick={() => openRead(false)}>讀原文</button> : cur.href && <button type="button" className="is-open" data-testid="river-open" onClick={() => goto(cur.href!)}>走進這件</button>}
              {!reading && text && known && kind !== 'event' && kind !== 'diary' && <button type="button" data-testid="river-all" aria-expanded={false} onClick={() => openRead(true)}>讀全文</button>}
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
          {text && known && kind !== 'event' && kind !== 'diary' && <button type="button" className="hsk-link" data-testid="river-all" aria-expanded={!!reading?.all} onClick={() => setReading(reading ? null : { n: 0, all: true, src: null })}>{reading?.all ? '放回水裡' : '讀全文'}</button>}
          {reading?.all && scenic && <p className="hsk-lead" role="status">{silence(got, null)}</p>}
          {reading?.all && !scenic && <Rise pw={pw} title={plain(t.title)} sub={t.from} src={null} want={{ words: [] }} body={text} date={null} onClose={() => setReading(null)} />}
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
                    {s.read && open === n && <Rise pw={pw} title={s.title} sub={s.sub} src={s.read} want={wantOf(s)} body={null} date={s.date} onClose={() => setOpen(null)} />}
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
