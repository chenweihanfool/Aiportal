// 一片海（7.0.0）：業務群島、想法、日子、旅途、人、六維、做法、暗礁都在同一片海上，換地方只移動鏡頭。
// 引擎在 sea.js；這裡只管掛上／暫停／拆掉、把資料交進去、跟外殼接起來。離開海面去別頁時只暫停，回來不必重載。
import { useEffect, useMemo, useRef, useState } from 'react'
import { openOmni, SEA_OPEN } from '../horizonActions'
import { goto } from '../navBack'
import type { DashboardSummary } from '../portalApi'
import { mountSea, type SeaApi } from './sea.js'
import { loadPhoto, loadSea, openSeaFile, seaLife, type SeaBase } from './seaApi'
import { fullPageOf } from './seaData'
import { SEA_MARKUP } from './seaMarkup'
import { isSeaHash } from './seaRoute'
import './sea.css'

/** 六維要等總覽資料；等太久就先出海，少那幾座山 */
const DASH_WAIT_MS = 4000
/** 離開這麼久再回到海上，就看看有沒有新內容；一直看著的時候不換，免得畫面在眼前重掛 */
const STALE_MS = 5 * 60_000

export function SeaWorld({ pw, on, dashboard, onFail }: { pw: string; on: boolean; dashboard: DashboardSummary[]; onFail: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const api = useRef<SeaApi | null>(null)
  const [base, setBase] = useState<SeaBase | null>(null)
  const [waited, setWaited] = useState(false)
  // 第一次真的到海上才抓、才掛，從別頁深連結進來的人不必付這個成本
  const [wanted, setWanted] = useState(on)
  useEffect(() => { if (on) setWanted(true) }, [on])
  const fail = useRef(onFail)
  useEffect(() => { fail.current = onFail }, [onFail])

  useEffect(() => {
    if (!wanted) return
    const ctl = new AbortController()
    const t = window.setTimeout(() => setWaited(true), DASH_WAIT_MS)
    loadSea(pw, ctl.signal).then((b) => { if (ctl.signal.aborted) return; if (b) { checked.current = Date.now(); shown.current = JSON.stringify(b); setBase(b) } else fail.current() }, () => { if (!ctl.signal.aborted) fail.current() })
    return () => { ctl.abort(); window.clearTimeout(t) }
  }, [pw, wanted])

  // 切回這個分頁、或從別頁回到海上：放久了就在背景重抓，真的不同才換上（位置由網址決定，換了還在原地）
  const checked = useRef(0)
  const shown = useRef('') // 畫面上那份的原樣；引擎會在資料上加東西，不能拿掛上後的物件來比
  useEffect(() => {
    if (!on) return
    const ctl = new AbortController()
    const check = () => {
      if (document.hidden || !shown.current || Date.now() - checked.current < STALE_MS) return
      checked.current = Date.now()
      loadSea(pw, ctl.signal, true).then((b) => {
        const now = JSON.stringify(b)
        if (!b || ctl.signal.aborted || now === shown.current) return
        shown.current = now
        setBase(b)
        setMounted(false) // 引擎拆掉時會清空容器，要連容器一起重來
      }, () => { /* 抓不到就留著手上這份 */ })
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => { ctl.abort(); document.removeEventListener('visibilitychange', check) }
  }, [on, pw])

  const hasDims = dashboard.some((d) => d.subsystemId === 'hhi' && d.data !== null)
  const ready = base !== null && (waited || hasDims)
  const latest = useRef(dashboard)
  useEffect(() => { latest.current = dashboard }, [dashboard])
  const markup = useMemo(() => ({ __html: SEA_MARKUP }), [])

  // 掛載要等人真的在海上：容器藏著時量不到字的大小
  const [mounted, setMounted] = useState(false)
  useEffect(() => { if (ready && on && !mounted) setMounted(true) }, [ready, on, mounted])
  const withDims = useRef(false)
  const lost = useRef(0)
  useEffect(() => {
    const el = root.current
    if (!mounted || !el || !base) return
    let a: SeaApi | null = null
    withDims.current = latest.current.some((d) => d.subsystemId === 'hhi' && d.data !== null)
    try {
      a = mountSea(el, {
        world: base.world,
        life: seaLife(base, latest.current),
        owns: isSeaHash,
        onRoute: () => window.dispatchEvent(new HashChangeEvent('hashchange')),
        loadPhoto: (u) => loadPhoto(pw, u),
        openFile: (f) => openSeaFile(pw, f),
        fullPage: fullPageOf,
        go: (h) => { goto(h) },
        searchAll: openOmni,
        onError: () => fail.current(),
        onLost: () => { if (++lost.current > 3) fail.current(); else setMounted(false) },
      })
    } catch (e) {
      console.error('一片海掛不起來：', e)
      fail.current()
      return
    }
    api.current = a
    return () => { api.current = null; a?.destroy() }
  }, [mounted, base, pw])

  // 等不到六維就先出海；後來才到的話重掛一次補上那幾座山。要排在掛載之後，才看得到這次掛上時有沒有六維
  useEffect(() => { if (mounted && hasDims && !withDims.current && (base?.history.length ?? 0) > 0) setMounted(false) }, [mounted, hasDims, base])
  useEffect(() => { if (on) api.current?.resume(); else api.current?.pause() }, [on, mounted])
  useEffect(() => {
    if (!on || !mounted) return
    const open = (e: Event) => { e.preventDefault(); api.current?.focusSearch() }
    window.addEventListener(SEA_OPEN, open)
    return () => window.removeEventListener(SEA_OPEN, open)
  }, [on, mounted])

  return (
    <div className="sea-root" hidden={!on} data-testid="sea-world" data-ready={mounted || undefined}>
      {mounted ? <div className="sea-holder" ref={root} dangerouslySetInnerHTML={markup} /> : <p className="sea-wait" role="status">海圖展開中…</p>}
    </div>
  )
}
