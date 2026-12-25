// 山海日蝕的舞台（6.0.0，前身是 5.6.0 的立體首頁）：今天、過得怎樣、記得什麼、往哪裡走、事情頁共用同一個場景與同一條時間軸。
// 換頁只換鏡頭與文字，場景不重建；各頁內容在 HorizonPages.tsx 與 WayPage.tsx，資料由 MeridianHome 給。
// 場景引擎 horizonScene.ts 懶載入；起不來就叫 onFail，各頁照樣用文字版面顯示。
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { DimStage } from './DimStage'
import { ThoughtStage } from './ThoughtStage'
import { RoomFlat, TravelFlat } from './RoomFlat'
import { isRoom } from './rooms'
import { FindPage, HomePage, LifeList, tagOf, titleOf } from './HorizonPages'
import { RIVER_STEP, RIVER_TAP, ThingPage, type RiverItem } from './ThingPage'
import { WayPage } from './WayPage'
import type { DimLink } from './DimensionPage'
import type { IdeaItem } from './boardApi'
import type { DashboardSummary } from './portalApi'
import { DIMENSIONS } from './dimensions'
import { dimHash } from './dimensionPageModel'
import { prefersReducedMotion } from './homeHooks'
import {
  buildHeights, campsOf, change, dateAt, dayIndex, depthOf, hitMeta, notesNear, readPower, sayDate, sayDay, savePower, seaHits, shortTitle, TODAY, waveOf,
  type EclipseView, type Note, type Power, type Terrain,
} from './horizonModel'
import type { HorizonScene, SeaItem } from './horizonScene'
import { ideaDoor, noteHref, pickMemory, type MemItem, type MemKind, memKindOf, type Thing } from './memoryModel'
import type { TodaySignal } from './meridianHomeModel'
import { openMemory, openOmni, SEA_OPEN, type Find } from './horizonActions'
import { goBack, goto, gotoLateral, useScrollRestore } from './navBack'
import { apiSearch, apiSearchLog } from './omniSearchApi'
import { addRecent, loadRecent, parseQuery, saveRecent, type SearchHit } from './omniSearchModel'
import { thingHash, type Stage } from './timeRulerModel'
import { preloadSceneChunk } from './timelineCache'
import type { WayData } from './WayPage'
import './horizon.css'

const TIMELINE_ROOMS = new Set(['day', 'tlWeek', 'tlMonth', 'tlQuarter', 'tlYear'])

export interface HorizonStageProps {
  stage: Stage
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
  memory: readonly MemItem[]
  ideas: readonly IdeaItem[]
  way: WayData
  thingOf: (kind: string, id: string) => Thing | null
  /** 蓋不蓋立體場景；不蓋就是文字版面 */
  scenic: boolean
  /** 資料到齊了才蓋，免得山建好又重建 */
  settled: boolean
  /** 抽屜開著：場景停住 */
  covered: boolean
  dashboard: readonly DashboardSummary[]
  /** 面向頁頁底的清單：這一面現在怎樣、分數怎麼來、接著看 */
  dimBody: (key: string) => ReactNode
  dimTail: (key: string) => ReactNode
  dimLinks: (key: string) => readonly DimLink[]
  onOpenHhi: () => void
  onOpenBrief: () => void
  onOpenDay: (date: string) => void
  onOpenSignal: (s: TodaySignal) => void
  onAsk: (prompt: string) => void
  onClassic: () => void
  onFail: () => void
  onDimReady?: (ready: boolean) => void
}

/** 換到完整內容頁再回來，時間、搜尋詞與面向都還在 */
const kept: { day: number; raw: string; kind: MemKind; dim: number | null; focus: boolean } = { day: TODAY, raw: '', kind: 'all', dim: null, focus: false }

/** 沒指定面向時走哪條稜線：上次看的，不然是這兩週變最多的 */
function ridgeOf(stage: Stage, V: Terrain['V']): number | null {
  if (stage.page !== 'life' || isRoom(stage.dim)) return null
  const k = DIMENSIONS.findIndex((d) => d.key === stage.dim)
  if (k >= 0) return k
  if (kept.dim !== null) return kept.dim
  return DIMENSIONS.map((_, i) => Math.abs(change(V[i], TODAY, 14) ?? 0)).reduce((best, v, i, a) => (v > a[best]! ? i : best), 0)
}

export function HorizonStage(p: HorizonStageProps) {
  const { stage, pw, todayIso, terrain, notes, eclipse, signals } = p
  const { V, total } = terrain
  const [day, setDayRaw] = useState(kept.day)
  const setDay = useCallback((v: number) => { kept.day = v; setDayRaw(v) }, [])
  const [picked, setPicked] = useState<TodaySignal | null>(null)
  const [raw, setRawRaw] = useState(kept.raw)
  const [kind, setKindRaw] = useState<MemKind>(kept.kind)
  const setKind = useCallback((v: MemKind) => { kept.kind = v; setKindRaw(v) }, [])
  // 打字時篩選回到「全部」，免得在錯的分類裡撲空
  const setRaw = useCallback((v: string) => { kept.raw = v; setRawRaw(v); if (v.trim()) setKind('all') }, [setKind])
  const [find, setFind] = useState<Find>({ state: 'idle' })
  const [recent, setRecent] = useState<string[]>(() => loadRecent())
  const [thing, setThing] = useState<{ key: string; kin: Thing['kin']; river: RiverItem[]; reading: boolean } | null>(null)
  const [power, setPower] = useState<Power>(() => readPower())
  // 場景本身就是狀態：地形重建會換一個新的，下面幾個 effect 才會把畫面狀態重新交給它
  const [scene, setScene] = useState<HorizonScene | null>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const findRef = useRef<HTMLInputElement>(null)
  const narrow = useNarrow(), page = stage.page
  const climb = ridgeOf(stage, V)
  const ideas = useMemo(() => ideaDoor(p.ideas), [p.ideas])
  if (climb !== null) kept.dim = climb

  useEffect(() => { setHost(document.querySelector<HTMLElement>('.m-shell') ?? document.body) }, [])

  // 換頁：先回到頂端，按上一頁回來的再捲回原位
  const pageKey = JSON.stringify(stage)
  useEffect(() => { document.getElementById('meridian-scroll')?.scrollTo({ top: 0 }); setPicked(null) }, [pageKey])
  useScrollRestore(`stage-${pageKey}`, () => document.getElementById('meridian-scroll'))

  const camps = useMemo(() => campsOf(notes), [notes])
  const around = useMemo(() => (day === TODAY ? [] : notesNear(notes, day)), [notes, day])
  const calmK = DIMENSIONS.findIndex((d) => d.key === 'calm')

  // 網址指明要看哪一類、哪一天
  const forKind = stage.page === 'find' ? stage.kind : undefined, forDate = stage.page === 'life' ? stage.date : undefined
  useEffect(() => { if (forKind) setKind(forKind) }, [forKind, setKind])
  useEffect(() => { const i = forDate ? dayIndex(forDate, todayIso) : null; if (i !== null) setDay(Math.max(0, Math.min(TODAY, i))) }, [forDate, todayIso, setDay])

  // ── 海面上要浮哪些字 ──
  const parsed = useMemo(() => parseQuery(raw), [raw])
  const memo = useMemo(() => pickMemory(p.memory, kind, day, todayIso), [p.memory, kind, day, todayIso])
  /** 搜尋結果裡，符合分類與時間軸的 */
  const hitOk = useCallback((h: SearchHit) => (kind === 'all' || memKindOf(h.kind) === kind) && (day === TODAY || (h.date !== null && h.date.slice(0, 10) <= dateAt(day, todayIso))), [kind, day, todayIso])
  const words = useMemo<SeaItem[]>(() => {
    const max = narrow ? 3 : 6
    if (page === 'find') {
      if (find.state === 'ok') return find.hits.filter(hitOk).slice(0, max).map((h) => ({ id: `h:${h.kind}:${h.id}`, title: shortTitle(h.title, 14), meta: hitMeta(h, todayIso), depth: depthOf(h.date, todayIso) }))
      if (raw.trim()) return []
      return memo.slice(0, max).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).map((x) => ({ id: `m:${x.id}`, title: shortTitle(x.title, 14), meta: x.meta.split('，')[0]!, depth: depthOf(x.date, todayIso) }))
    }
    // 有來龍去脈的事，海面留給時間之河；沒有經過的才浮連到的事
    if (page === 'thing') return thing?.key === pageKey && thing.river.length === 0 ? thing.kin.slice(0, narrow ? 3 : 5).map((x, i) => ({ id: `k:${x.href}`, title: shortTitle(x.label, 14), meta: x.sub ? shortTitle(x.sub, 16) : '連到的', depth: 0.05 + i * 0.05 })) : []
    // 窄螢幕的海面留給大標題，今天的事在下面
    if (page !== 'home' || narrow) return []
    if (day === TODAY) return signals.slice(0, 3).map((s) => ({ id: `s:${s.id}`, title: shortTitle(titleOf(s)), meta: tagOf(s), depth: 0.05 }))
    return around.map((n) => ({ id: `n:${n.id}`, title: n.title, meta: n.meta, depth: 0.05 + Math.abs(n.i - day) * 0.08 }))
  }, [page, find, hitOk, raw, memo, todayIso, thing, pageKey, narrow, day, signals, around])

  const remember = useCallback((q: string) => { const next = addRecent(recent, q.trim()); setRecent(next); saveRecent(next) }, [recent])
  const openHit = useCallback((h: SearchHit) => {
    if (find.state === 'ok') void apiSearchLog(pw, { q: parsed.q, kind: parsed.kind, total: find.resp.total, clickedKind: h.kind, clickedId: h.id })
    remember(raw)
    // 範本是檔案、工具是外部網站：交給完整搜尋打開
    if (h.kind === 'template' || h.kind === 'tool') openOmni(h.title); else goto(thingHash(h.kind, h.id))
  }, [find, parsed, pw, raw, remember])

  // ── 引擎的回呼都走 ref，場景不必因為資料更新重建 ──
  const act = useRef({ ridge: (_k: number, _i: number) => {}, sea: (_id: string) => {}, evidence: (_id: string) => {}, disc: () => {}, lamp: () => {}, fail: () => {} })
  act.current = {
    ridge: (k, i) => { setDay(i); if (climb === null) goto(dimHash(DIMENSIONS[k]!.key)); else if (k !== climb) gotoLateral(dimHash(DIMENSIONS[k]!.key)) },
    sea: (id) => {
      const rest = id.slice(2)
      if (id.startsWith('s:')) setPicked(signals.find((x) => x.id === rest) ?? null)
      if (id.startsWith('n:')) { const n = notes.find((x) => x.id === rest); if (n) goto(noteHref(n)) }
      if (id.startsWith('k:')) goto(rest)
      if (id.startsWith('r:')) document.dispatchEvent(new CustomEvent(RIVER_TAP, { detail: Number(rest) }))
      if (id.startsWith('m:')) { const x = p.memory.find((v) => v.id === rest); if (x) openMemory(x) }
      if (id.startsWith('h:') && find.state === 'ok') { const h = find.hits.find((x) => `${x.kind}:${x.id}` === rest); if (h) openHit(h) }
    },
    evidence: (id) => { const n = notes.find((x) => x.id === id); if (n) goto(noteHref(n)) },
    disc: () => {
      if (page === 'way') document.getElementById('hsk-see')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' })
      else goto(eclipse.code ? `#goal/${encodeURIComponent(eclipse.code)}` : '#future')
    },
    lamp: () => goto('#ideas'),
    fail: p.onFail,
  }

  // ── 場景：地形資料變了才重建 ──
  // 面向頁有自己的場景；直接打開面向頁時先不蓋山，離開才蓋，蓋過就留著
  const wantsHills = useRef(false)
  if (page !== 'life') wantsHills.current = true
  const ready = p.scenic && p.settled && wantsHills.current
  const [dimReady, setDimReady] = useState(false)
  const onDimReadyRef = useRef(p.onDimReady); onDimReadyRef.current = p.onDimReady
  const handleDimReady = useCallback((v: boolean) => { setDimReady(v); onDimReadyRef.current?.(v) }, [])
  // 在「記得什麼」頁趁空檔預載 3D 場景 chunk，點進時間軸時不必再等下載
  useEffect(() => {
    if (page !== 'find' || !p.scenic) return
    const id = window.setTimeout(() => { void preloadSceneChunk().catch(() => {}) }, 200)
    return () => window.clearTimeout(id)
  }, [page, p.scenic])
  const shapeKey = useMemo(() => JSON.stringify([V.map((a) => a.map((v) => (v === null ? null : Math.round(v)))), camps.map((c) => c.id), todayIso]), [V, camps, todayIso])
  const powerRef = useRef(power); powerRef.current = power
  useEffect(() => {
    const layer = layerRef.current, scroller = document.getElementById('meridian-scroll')
    if (!ready || !host || !layer || !scroller) return
    let dead = false, made: HorizonScene | null = null
    import('./horizonScene').then((m) => {
      if (dead) return
      made = m.createHorizonScene(layer, scroller, {
        dims: DIMENSIONS.map((d) => ({ label: d.label, color: d.color })), heights: buildHeights(V), values: V,
        camps: camps.map((c) => ({ id: c.id, title: c.title, dim: c.dim!, i: c.i })), dayLabel: (i) => sayDay(i, todayIso),
      }, {
        onRidge: (k, i) => act.current.ridge(k, i), onSea: (id) => act.current.sea(id), onEvidence: (id) => act.current.evidence(id), onDisc: () => act.current.disc(), onLamp: () => act.current.lamp(), onFail: () => act.current.fail(),
      }, { still: prefersReducedMotion(), save: powerRef.current === 'save' })
      setScene(made)
    }).catch((e: unknown) => { if (!dead) { console.warn('立體場景起不來', e); act.current.fail() } })
    return () => { dead = true; made?.destroy(); setScene(null) }
    // shapeKey 已經涵蓋 V／camps／todayIso 的內容
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, shapeKey, ready])

  const shown = climb !== null ? V[climb]![day]! : total[day]!
  const calm = calmK >= 0 ? V[calmK]![day]! : null
  useEffect(() => {
    scene?.set({
      page: page === 'find' ? 'sea' : page === 'thing' ? 'thing' : page === 'way' ? 'goal' : 'home',
      day, climb: climb === null ? null : { k: climb, i: day }, score: page !== 'home' || shown === null ? '' : String(Math.round(shown)), sea: words,
      river: page === 'thing' && thing?.key === pageKey && thing.river.length > 0 ? { step: RIVER_STEP, items: thing.river, read: thing.reading } : null,
      evidence: eclipse.evidence.map((e) => ({ id: e.id, i: e.i, k: e.k, title: shortTitle(e.text, 14), meta: sayDate(e.date, todayIso) })),
      sel: picked ? `s:${picked.id}` : null, near: eclipse.near, rough: waveOf(calm),
      // 對準度只有今天的值：看過去的日子就不寫遠近。目標頁的標題已經寫了目標，圓面上只寫遠近
      disc: page === 'way' ? { title: eclipse.word, word: eclipse.evidence.length > 0 ? '看是哪些事' : '最近沒寫到' } : { title: shortTitle(eclipse.title, 14), word: day === TODAY ? eclipse.word : '只有今天量得到遠近' },
      lamp: { title: '想法庫', word: ideas },
    })
  }, [scene, page, day, climb, shown, words, thing, pageKey, picked, eclipse, calm, todayIso, ideas])
  useEffect(() => { scene?.setSave(power === 'save') }, [power, scene])
  useEffect(() => { scene?.setPaused(p.covered || page === 'life') }, [p.covered, page, scene])

  // ── 搜尋 ──
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault()
      kept.focus = true
      if (page === 'find') { document.getElementById('meridian-scroll')?.scrollTo({ top: 0 }); findRef.current?.focus(); findRef.current?.select(); kept.focus = false } else goto('#past')
    }
    window.addEventListener(SEA_OPEN, on)
    return () => window.removeEventListener(SEA_OPEN, on)
  }, [page])
  useEffect(() => { if (page === 'find' && kept.focus) { kept.focus = false; findRef.current?.focus({ preventScroll: true }); findRef.current?.select() } }, [page])
  useEffect(() => {
    if (page !== 'find') return
    if (parsed.mode === 'command') { const q = raw; setRaw(''); openOmni(q); return }
    if (parsed.mode === 'empty') { setFind({ state: 'idle' }); return }
    const ctl = new AbortController()
    setFind((f) => (f.state === 'ok' && f.resp.q === parsed.q ? f : { state: 'loading' }))
    const timer = setTimeout(() => {
      apiSearch(pw, parsed.q, parsed.kind, ctl.signal)
        .then((r) => { if (!ctl.signal.aborted) setFind(r ? { state: 'ok', resp: r, hits: seaHits(r, 200) } : { state: 'error' }) })
        .catch(() => { if (!ctl.signal.aborted) setFind({ state: 'error' }) })
    }, 260)
    return () => { clearTimeout(timer); ctl.abort() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, parsed.mode, parsed.q, parsed.kind, pw])

  useEffect(() => {
    if (p.covered) return
    const on = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || document.querySelector('.m-overlay-mask,.m-drawer-mask,.bd-drawer-backdrop,.vh-backdrop')) return
      const el = e.target as HTMLElement | null
      if (picked) setPicked(null)
      else if (page === 'find' && raw) setRaw('')
      else if (page !== 'home' && !el?.closest?.(page === 'find' ? 'textarea,select,input:not([type="range"],[type="search"])' : 'textarea,select,input:not([type="range"])')) goBack('')
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [picked, page, raw, setRaw, p.covered])

  const time = { day, setDay, todayIso, terrain }
  return (
    <div className={`hsk hsk-${page}${climb !== null ? ' hsk-climbing' : ''}${p.scenic ? '' : ' hsk-flat'}`} data-testid={`horizon-${page}`} data-ready={page === 'life' ? dimReady : scene !== null}>
      {host && p.scenic && createPortal(<div className="hsk-layer" ref={layerRef} />, host, 'hsk-layer')}
      {host && picked && page === 'home' && !p.covered && createPortal(
        <CardBox onClose={() => setPicked(null)} showing={picked.id} label="關掉">
          <p className="hsk-src">{tagOf(picked)}</p>
          <h2>{titleOf(picked)}</h2><p>{picked.body}</p>
          <div className="hsk-kin">
            <button type="button" onClick={() => { setPicked(null); p.onOpenSignal(picked) }}>打開來看</button>
            {picked.hermesPrompt && <button type="button" onClick={() => p.onAsk(picked.hermesPrompt!)}>問 HERMES</button>}
          </div>
        </CardBox>, host, 'hsk-card')}

      {page === 'home' && (
        <HomePage {...p} ideaLine={ideas} time={time} power={power} onPower={(v) => { setPower(v); savePower(v) }} />
      )}
      {stage.page === 'life' && stage.dim === 'thought' && (
        <ThoughtStage k="thought" onAsk={p.onAsk} time={time} pw={pw} dashboard={p.dashboard} host={host} scenic={p.scenic} covered={p.covered} save={power === 'save'} onReady={setDimReady}>
          <RoomFlat room="thought" want={null} pw={pw} />
        </ThoughtStage>
      )}
      {stage.page === 'life' && isRoom(stage.dim) && stage.dim !== 'thought' && (
        <DimStage key={TIMELINE_ROOMS.has(stage.dim) ? 'timeline' : stage.dim === 'topic' || stage.dim === 'crew' ? `${stage.dim}:${stage.want}` : stage.dim} k={stage.dim} want={stage.want ?? null} onAsk={p.onAsk} time={time} pw={pw} dashboard={p.dashboard} host={host} scenic={p.scenic} covered={p.covered} save={power === 'save'} onReady={handleDimReady}>
          <RoomFlat room={stage.dim} want={stage.want ?? null} pw={pw} />
        </DimStage>
      )}
      {page === 'life' && climb !== null && (
        <DimStage key={climb} k={climb} whenFlat={DIMENSIONS[climb]!.key === 'travel' ? <TravelFlat hash={window.location.hash} pw={pw} /> : null} want={stage.page === 'life' ? stage.want ?? null : null} onAsk={p.onAsk} time={time} pw={pw} dashboard={p.dashboard} host={host} scenic={p.scenic} covered={p.covered} save={power === 'save'} onReady={setDimReady}>
          <LifeList k={climb} time={time} notes={notes} goals={p.way.goals} body={p.dimBody(DIMENSIONS[climb]!.key)} tail={p.dimTail(DIMENSIONS[climb]!.key)} links={p.dimLinks(DIMENSIONS[climb]!.key)} onOpenHhi={p.onOpenHhi} />
        </DimStage>
      )}
      {page === 'find' && (
        <FindPage time={time} inputRef={findRef} raw={raw} setRaw={setRaw} kind={kind} setKind={setKind} find={find} q={parsed.q} hitOk={hitOk} memory={memo} recent={recent} openHit={openHit} />
      )}
      {stage.page === 'thing' && (
        <ThingPage key={pageKey} pw={pw} kind={stage.kind} id={stage.id} todayIso={todayIso} terrain={terrain} local={p.thingOf(stage.kind, stage.id)} settled={p.settled} scenic={p.scenic} onSea={(kin, river, reading) => setThing({ key: pageKey, kin, river, reading })} />
      )}
      {stage.page === 'way' && <WayPage {...p.way} pw={pw} code={stage.code} todayIso={todayIso} terrain={terrain} onAsk={p.onAsk} />}
    </div>
  )
}

function CardBox({ label, showing, onClose, children }: { label: string; showing: string; onClose: () => void; children: ReactNode }) {
  // 焦點接到卡片上，鍵盤才不會掉回頁首；關掉後還給原本的地方
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null
    return () => { setTimeout(() => { if (from?.isConnected && document.activeElement === document.body) from.focus({ preventScroll: true }) }, 0) }
  }, [])
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [showing])
  return (
    <aside className="hsk-card" ref={box} tabIndex={-1} data-testid="hsk-card" aria-live="polite">
      <button type="button" className="hsk-x" aria-label={label} onClick={onClose}>×</button>
      {children}
    </aside>
  )
}

/** 1000 以下，海面的字會碰到山的標籤與標題 */
function useNarrow(): boolean {
  const [n, setN] = useState(() => window.innerWidth < 1000)
  useEffect(() => {
    const on = () => setN(window.innerWidth < 1000)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return n
}
