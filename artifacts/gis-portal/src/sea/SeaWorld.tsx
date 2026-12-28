// 一片海（7.0.0）：業務群島、想法、日子、旅途、人、六維、做法、暗礁都在同一片海上，換地方只移動鏡頭。
// 引擎在 sea.js；這裡只管掛上／暫停／拆掉、把資料交進去、跟外殼接起來。離開海面去別頁時只暫停，回來不必重載。
import { useEffect, useMemo, useRef, useState } from 'react'
import { openOmni, SEA_OPEN } from '../horizonActions'
import type { TasksDone } from '../milestones'
import { goto } from '../navBack'
import type { DashboardSummary, HappinessHistoryPoint } from '../portalApi'
import type { TimelineDetail } from '../timelineApi'
import { mountSea, type SeaApi } from './sea.js'
import { actSeaMind, assembleSeaPeriodDetail, loadPhoto, loadSea, loadSeaAhead, loadSeaHappiness365, loadSeaPeriodDetail, loadSeaSay, loadSeaThings, loadSeaTimelineLists, openSeaFile, seaLife, type SeaBase } from './seaApi'
import { fullPageOf, type SeaPeriodItem, type SeaPeriods, type TimeLevel } from './seaData'
import type { SeaThings } from './seaThingData'
import { applyHappinessScores, taipeiToday } from './seaTimeData'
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

  // 背景增補狀態（不觸發整頁重掛，直接 patch 進引擎）
  const periodsRef = useRef<SeaPeriods | null>(null)
  const happinessRef = useRef<HappinessHistoryPoint[]>([])
  const tasksDoneRef = useRef<TasksDone | null>(null)
  const thingsRef = useRef<SeaThings | null>(null)
  const thingsSeen = useRef('') // 引擎會在資料上加東西，用原樣的字串比有沒有變
  useEffect(() => { thingsRef.current = null; thingsSeen.current = '' }, [pw])
  const rawDetailsRef = useRef<Map<string, { level: TimeLevel; periodId: string; detail: TimelineDetail }>>(new Map())
  const detailReqSeq = useRef<Map<string, number>>(new Map())

  useEffect(() => {
    if (!wanted) return
    const ctl = new AbortController()
    const t = window.setTimeout(() => setWaited(true), DASH_WAIT_MS)
    loadSea(pw, ctl.signal).then((b) => { if (ctl.signal.aborted) return; if (b) { checked.current = Date.now(); shown.current = JSON.stringify(b); periodsRef.current = b.life.periods ?? null; happinessRef.current = b.history; setBase(b) } else fail.current() }, () => { if (!ctl.signal.aborted) fail.current() })
    return () => { ctl.abort(); window.clearTimeout(t) }
  }, [pw, wanted])

  // 切回這個分頁、或從別頁回到海上：放久了就在背景重抓，真的不同才換上（位置由網址決定，換了還在原地）
  const checked = useRef(0)
  const mindActed = useRef(new Map<string, unknown>()) // 念頭判過的紀錄，重掛後還要在
  useEffect(() => { mindActed.current = new Map() }, [pw])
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
        periodsRef.current = b.life.periods ?? null
        setBase(b)
        setMounted(false) // 引擎拆掉時會清空容器，要連容器一起重來
      }, () => { /* 抓不到就留著手上這份 */ })
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => { ctl.abort(); document.removeEventListener('visibilitychange', check) }
  }, [on, pw])

  const hasDims = dashboard.some((d) => (d.subsystemId === 'hhi' || d.subsystemId === 'fitnessforge') && d.data !== null)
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
    let alive = true
    const ctl = new AbortController()
    withDims.current = latest.current.some((d) => (d.subsystemId === 'hhi' || d.subsystemId === 'fitnessforge') && d.data !== null)

    const findPeriod = (level: TimeLevel, periodId: string): SeaPeriodItem | null => {
      const list = periodsRef.current?.[level] ?? []
      return list.find((p) => p.id === periodId) ?? null
    }
    const savePeriod = (level: TimeLevel, item: SeaPeriodItem) => {
      const cur = periodsRef.current
      if (!cur) return
      const list = cur[level]
      if (!list) return
      const ix = list.findIndex((p) => p.id === item.id)
      if (ix >= 0) list[ix] = item
    }

    const rebuildLoadedDetails = () => {
      const cur = periodsRef.current
      if (!cur || rawDetailsRef.current.size === 0) return false
      let rebuilt = false
      for (const { level, periodId, detail } of rawDetailsRef.current.values()) {
        const existing = findPeriod(level, periodId)
        if (!existing) continue
        const updated = assembleSeaPeriodDetail(level, detail, existing, {
          world: base.world,
          people: base.life.people,
          periods: cur,
          tasksDone: tasksDoneRef.current,
        })
        savePeriod(level, updated)
        rebuilt = true
      }
      return rebuilt
    }

    const loadPeriodDetail = (level: TimeLevel, periodId: string, force = false) => {
      const existing = findPeriod(level, periodId)
      if (!existing) return
      const key = `${level}/${periodId}`
      const seq = (detailReqSeq.current.get(key) ?? 0) + 1
      detailReqSeq.current.set(key, seq)
      const loadingItem: SeaPeriodItem = { ...existing, loading: true, loadError: null }
      savePeriod(level, loadingItem)
      api.current?.patchPeriodDetail(level, periodId, loadingItem)

      void loadSeaPeriodDetail(
        pw,
        level,
        periodId,
        loadingItem,
        {
          world: base.world,
          people: base.life.people,
          periods: periodsRef.current,
          tasksDone: tasksDoneRef.current,
        },
        force,
      ).then(({ item: updated, rawDetail }) => {
        if (!alive || detailReqSeq.current.get(key) !== seq) return
        if (rawDetail) rawDetailsRef.current.set(key, { level, periodId, detail: rawDetail })
        // 若在抓取期間五層列表或 tasksDone 剛好回來，用最新完整資料立刻組裝一次
        const latestExisting = findPeriod(level, periodId) ?? updated
        const finalItem = rawDetail
          ? assembleSeaPeriodDetail(level, rawDetail, latestExisting, {
              world: base.world,
              people: base.life.people,
              periods: periodsRef.current,
              tasksDone: tasksDoneRef.current,
            })
          : updated
        savePeriod(level, finalItem)
        api.current?.patchPeriodDetail(level, periodId, finalItem)
      })
    }

    try {
      a = mountSea(el, {
        world: base.world,
        life: seaLife(base, latest.current),
        things: thingsRef.current,
        loadSay: (id) => loadSeaSay(pw, id),
        owns: isSeaHash,
        onRoute: () => window.dispatchEvent(new HashChangeEvent('hashchange')),
        loadPhoto: (u) => loadPhoto(pw, u),
        openFile: (f) => openSeaFile(pw, f),
        fullPage: fullPageOf,
        go: (h) => { goto(h) },
        searchAll: openOmni,
        loadPeriodDetail,
        mindActed: mindActed.current,
        mindAct: (kind, id, yes) => actSeaMind(pw, kind, id, yes, base.life.heart?.faces),
        onError: () => fail.current(),
        onLost: () => { if (++lost.current > 3) fail.current(); else setMounted(false) },
      })
    } catch (e) {
      console.error('一片海掛不起來：', e)
      fail.current()
      return
    }
    api.current = a

    // 列表、甘特圖、365 天幸福指數平行背景補進來（不重建場景、不閃、不彈鏡頭）
    void loadSeaAhead(pw, base.world).then(({ plan, tasksDone }) => {
      if (!alive) return
      tasksDoneRef.current = tasksDone
      const rebuilt = rebuildLoadedDetails()
      if (plan || rebuilt) {
        api.current?.patchTimeData({
          ...(plan ? { plan } : {}),
          ...(rebuilt && periodsRef.current ? { periods: periodsRef.current } : {}),
        })
      }
    })
    void loadSeaTimelineLists(pw, periodsRef.current, happinessRef.current).then(({ periods }) => {
      if (!alive) return
      periodsRef.current = happinessRef.current.length > 0
        ? applyHappinessScores(periods, happinessRef.current, taipeiToday())
        : periods
      rebuildLoadedDetails()
      api.current?.patchTimeData({ periods: periodsRef.current, listsReady: true })
    })
    void loadSeaThings(pw, base.life, ctl.signal).then((x) => {
      const now = JSON.stringify(x)
      if (!alive || now === thingsSeen.current) return
      thingsSeen.current = now
      thingsRef.current = x
      api.current?.patchThings(x)
    })
    void loadSeaHappiness365(pw).then((hist365) => {
      if (!alive || !hist365 || hist365.length === 0) return
      happinessRef.current = hist365
      if (periodsRef.current) {
        periodsRef.current = applyHappinessScores(periodsRef.current, hist365, taipeiToday())
        rebuildLoadedDetails()
        api.current?.patchTimeData({ periods: periodsRef.current })
      }
    })

    return () => { alive = false; ctl.abort(); api.current = null; a?.destroy() }
  }, [mounted, base, pw])

  // 等不到六維就先出海；後來才到的話重掛一次補上那幾座山、珊瑚園與水庫。要排在掛載之後，才看得到這次掛上時有沒有六維
  useEffect(() => { if (mounted && hasDims && !withDims.current) setMounted(false) }, [mounted, hasDims, base])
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
