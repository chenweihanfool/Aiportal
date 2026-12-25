// 面向頁（#dim/<key>，6.3.0）：整頁就是場景。每筆紀錄的內容都是場景裡看得到、能動手玩的東西；字只講重點，完整的數字與清單收在頁底「用清單看」。
// 場景引擎 dimscene/scene.ts 懶載入；起不來或畫不動就直接打開清單，內容不會少。
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AuthImage, MediaAuthContext } from './AuthImage'
import { DayFlat, DayRawBody, PeriodFlat, PeriodRawBody } from './DayFlat'
import { DIMENSIONS } from './dimensions'
import { dimHash } from './dimensionPageModel'
import { ICON_KEYS, drawIcon, type IconKey } from './dimscene/icons'
import { plainPeriodLabel, type PeriodLevel } from './dimscene/period'
import type { DimScene, SceneState } from './dimscene/scene'
import type { Origin } from './dimscene/around'
import { md, type CardLink, type CardView, type Ctx, type Spot } from './dimscene/types'
import { distanceM } from './foodMap'
import { prefersReducedMotion } from './homeHooks'
import { DAYS, sayDay, TODAY } from './horizonModel'
import type { Time } from './HorizonPages'
import { TripCard, TripRoute } from './TripWalk'
import { TripStage } from './TripStage'
import { goto, gotoLateral, setNavNames } from './navBack'
import type { DashboardSummary } from './portalApi'
import { doorsOf, ROOMS, type RoomKey } from './rooms'
import { apiFetchTemplateFile, saveBlob } from './templateApi'
import type { TimelineLevel } from './timelineApi'
import { LEVELS } from './timelineLogic'
import { preloadSceneChunk } from './timelineCache'
import { useDayScene } from './useDayScene'
import { useDimStory } from './useDimStory'
import { useGeolocation } from './useGeolocation'
import { usePeriodScene } from './usePeriodScene'
import './dimStage.css'

/** 這台裝置跑不動過一次，這次開著的期間就不再試 */
let broken = false
/** 遊記之海跑不動過一次就退回 TripWalk 備援 */
let tripBroken = false
const pics = new Map<IconKey, string>()
const pic = (k: IconKey): string => { if (!pics.has(k) && ICON_KEYS.includes(k)) pics.set(k, drawIcon(k, 64, '#ffd2a0').toDataURL()); return pics.get(k) ?? '' }

function useViewport(): { narrow: boolean; aspect: number } {
  const q = () => {
    const w = window.innerWidth || 1440, h = window.innerHeight || 900
    return { narrow: w / h < 0.8, aspect: w / h }
  }
  const [vp, setVp] = useState(q)
  useEffect(() => { const on = () => setVp(q()); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on) }, [])
  return vp
}

/** 附近美食站在哪：先問瀏覽器，不給或等太久就用猜的。走超過 100 公尺才重排，海不會一直跳 */
function useOrigin(on: boolean): { origin: Origin | 'guess' | null; locate: () => void } {
  const geo = useGeolocation(), { start, stop, pos, accuracyM, state } = geo, [late, setLate] = useState(false), [at, setAt] = useState<Origin | null>(null)
  useEffect(() => { if (!on) return; start(); const t = setTimeout(() => setLate(true), 7000); return () => clearTimeout(t) }, [on, start])
  useEffect(() => { if (pos) setAt((was) => (was && distanceM(was, pos) < 100 ? was : { ...pos, accuracyM, guess: null })) }, [pos, accuracyM])
  const locate = useCallback(() => { stop(); setAt(null); setLate(false); start(); setTimeout(() => setLate(true), 7000) }, [start, stop])
  return { origin: at ?? (late || state === 'denied' || state === 'error' || state === 'unavailable' ? 'guess' : null), locate }
}

export interface DimStageProps {
  /** 第幾個面向，或 rooms.ts 的房間 */
  k: number | RoomKey
  /** 一打開就靠近看哪一個 */
  want?: string | null
  time: Time
  pw: string
  dashboard: readonly DashboardSummary[]
  host: HTMLElement | null
  scenic: boolean
  covered: boolean
  save: boolean
  onReady: (on: boolean) => void
  onAsk: (prompt: string) => void
  children: ReactNode
  /** 場景起不來時才接在後面的內容 */
  whenFlat?: ReactNode
  /** 第一種看法另外有一頁（思想之海）：按它就走過去；start＝一打開看哪一種 */
  first?: { label: string; go: () => void; start: string }
}

/** 立在海面上的字；只留一句話的那一站不寫標題 */
const seaWords = (c: CardView) => ({ title: c.solo ? '' : c.title, state: c.state, now: c.now ?? '', solo: c.solo === true })

export function DimStage({ k, want = null, time, pw, dashboard, host, scenic, covered, save, onReady, onAsk, children, whenFlat, first }: DimStageProps) {
  const { todayIso, terrain } = time
  const room = typeof k === 'string' ? ROOMS[k] : null, d = typeof k === 'string' ? { key: k, label: ROOMS[k].label } : DIMENSIONS[k]!, still = useMemo(prefersReducedMotion, []), { narrow, aspect } = useViewport()
  // 只認第一次指名的：之後換看別盞，天空不重蓋（時間軸五層級除外：切前後期要即時切換）
  const want0 = useRef(want)
  const timelineLevel: TimelineLevel | null =
    k === 'day' ? 'day' : k === 'tlWeek' ? 'week' : k === 'tlMonth' ? 'month' : k === 'tlQuarter' ? 'quarter' : k === 'tlYear' ? 'year' : null
  const isTimeline = timelineLevel !== null
  const isDay = timelineLevel === 'day'
  const periodLevel: PeriodLevel | null = timelineLevel && timelineLevel !== 'day' ? timelineLevel : null
  const dayData = useDayScene(isDay, pw, want, todayIso)
  const periodData = usePeriodScene(periodLevel, pw, want, todayIso)
  const { origin: gps, locate: ask } = useOrigin(k === 'around'), [stood, setStood] = useState<Origin | null>(null), origin = stood ?? gps
  /** typed＝正在打的字；look＝停手後拿去找的字 */
  const [typed, setTyped] = useState(''), [look, setLook] = useState(''), [typing, setTyping] = useState(false)
  useEffect(() => { if (typing) return; const t = setTimeout(() => setLook(typed.trim()), 260); return () => clearTimeout(t) }, [typed, typing])
  const dimStory = useDimStory(d.key, pw, todayIso, terrain, dashboard, want0.current, origin, look), locate = () => { setStood(null); if (!stood) ask() }
  const base = isDay ? dayData.story : periodLevel ? periodData.story : dimStory
  /** 同一批東西換一種看法：玩樂可以改看「在哪裡」 */
  const [where, setWhere] = useState<{ name: string | null } | null>(() => { if (d.key === 'travel' && want === 'map') return { name: null }; const m = d.key === 'travel' ? /[?&]map=([^&]*)/.exec(window.location.hash) : null; if (!m) return null; try { return { name: decodeURIComponent(m[1]!) || null } } catch { return { name: null } } })
  const asked = useRef(where?.name ?? null)
  /** 同一頁的幾種看法（思想脈絡：從哪來／怎麼想／留給誰／想傳遞的） */
  const [picked, setView] = useState<number | null>(null), view = picked ?? (first ? Math.max(0, base?.views?.findIndex((x) => x.key === first.start) ?? 0) : base?.viewAt ?? 0)
  const story = where && base?.map && base.map.things.length > 0 ? base.map : base?.views?.[view]?.story ?? base
  // 有自己的軸（年度回顧、架構、附近）就走自己的，不動全站共用的那一天
  const axis = story?.axis, [own, setOwn] = useState<number | null>(null), home = axis?.home ?? TODAY, end = (axis?.n ?? DAYS) - 1
  const day = axis ? Math.min(own ?? home, end) : time.day, setTime = time.setDay, setDay = useCallback((n: number) => (axis ? setOwn(n) : setTime(n)), [axis, setTime])
  const [scene, setScene] = useState<DimScene | null>(null)
  const [flat, setFlat] = useState(!scenic || broken)
  const [tripFlat, setTripFlat] = useState(tripBroken)
  const [sel, setSel] = useState<number | null>(null)
  const [at, setAt] = useState(0)
  const [chip, setChip] = useState<string | null>(null), askedChip = useRef(/[?&]chip=(\w+)/.exec(window.location.hash)?.[1] ?? null)
  const [pull, setPull] = useState<number | null>(null)
  const [play, setPlay] = useState(false)
  /** 自動順流：一站一站自己往前 */
  const [cruise, setCruise] = useState(false)
  const [open, setOpen] = useState(flat)
  const [rawOpen, setRawOpen] = useState(false)
  const [rawTarget, setRawTarget] = useState<{ query: string; nonce: number } | null>(null)
  const layer = useRef<HTMLDivElement>(null), hero = useRef<HTMLElement>(null), rawRef = useRef<HTMLDetailsElement>(null)
  const activeTimelineKey = isDay ? dayData.date : periodData.periodKey
  const prevTimelineKey = isDay ? dayData.prevDate : periodData.prevKey
  const nextTimelineKey = isDay ? dayData.nextDate : periodData.nextKey
  // 時間軸換了一期／一天：退回整片海、回到該期的預設站點、收起原文
  useEffect(() => {
    if (!isTimeline) return
    setCruise(false); setSel(null); setAt(0); setPull(null); setPlay(false); setView(null); setOwn(null); setRawOpen(false); setRawTarget(null)
  }, [isTimeline, timelineLevel, activeTimelineKey])
  const sailTimeline = useCallback((target: string | null) => {
    if (!target || !timelineLevel) return
    gotoLateral(timelineLevel === 'day' ? `#past/timeline/day/${target}` : `#past/timeline/${timelineLevel}/${encodeURIComponent(target)}`)
  }, [timelineLevel])
  const empty = story !== null && story.things.length === 0
  const ctx: Ctx = useMemo(() => ({ day, narrow, aspect, chip, sel, at, pull, look }), [day, narrow, aspect, chip, sel, at, pull, look])
  const puts = useMemo(() => story?.things.map((_, i) => story.put(i, ctx)) ?? [], [story, ctx])
  const label = axis ? axis.label(day) : sayDay(day, todayIso), v = typeof k === 'string' ? (story?.count?.(day, look, chip) ?? null) : terrain.V[k]![day]!

  const swap = (name: string | null) => {
    const hit = name && base?.map?.find ? base.map.find(name) : null
    setPull(null); setPlay(false); setChip(null); setSel(null); setAt(0); setWhere(where ? null : { name })
    if (hit) setTimeout(() => { setSel(hit[0]); setAt(hit[1]) }, 700)
  }

  // 從別頁指名只看哪一類（玩樂：還沒去的）；沒有這一類就照平常看全部
  useEffect(() => {
    if (!story || !askedChip.current) return
    const c = askedChip.current; askedChip.current = null
    if (story.chips.some((x) => x.key === c)) setChip(c)
  }, [story])

  // 從別頁指名要看哪一家：地圖好了就靠過去
  useEffect(() => {
    if (!scene || !asked.current || story?.scene !== 'map') return
    const hit = story.find?.(asked.current); asked.current = null
    if (!hit) return
    const t = setTimeout(() => { setSel(hit[0]); setAt(hit[1]) }, 700)
    return () => clearTimeout(t)
  }, [scene, story])

  useEffect(() => {
    if (!scene || !want || !story?.find) return
    const hit = k === 'topic' ? null : story.find(want)
    if (!hit) return
    const t = setTimeout(() => { setPlay(false); setPull(null); setChip(null); setSel(hit[0]); setAt(hit[1]) }, 500)
    return () => clearTimeout(t)
  }, [scene, story, want, k])

  // 找到的不管多遠都看得到；不找了就回到原本的範圍
  const looked = useRef('')
  useEffect(() => { if (!story?.search || look === looked.current) return; looked.current = look; setSel(null); setPlay(false); setOwn(look ? story.search.reach(look) : null) }, [look, story])
  const lit = useCallback((i: number) => (!chip || (story?.inChip(i, chip, day) ?? 0) >= 0) && (!look || (story?.search?.hit(i, look) ?? true)), [story, chip, look, day])

  // 時間拖到它還沒出現的日子，就從它旁邊退開
  const count = sel === null ? 0 : puts[sel]?.n ?? 0
  useEffect(() => { if (sel !== null && !puts[sel]) setSel(null); else if (sel !== null && at > Math.max(0, count - 1)) setAt(Math.max(0, count - 1)) }, [sel, puts, at, count])

  // 從這裡走出去，「回到 想法：…」寫標題不寫編號
  useEffect(() => { const f = story?.nameOf; if (!f) return; setNavNames(() => ({ idea: f, topic: f })); return () => setNavNames(() => ({})) }, [story])

  const pick = useCallback((i: number | null, k0?: number) => {
    // 換看別的：網址不再指著原本那一個
    if (want && room && k !== 'topic' && k !== 'year' && k !== 'crew' && !isTimeline) gotoLateral(room.home)
    setSel((was) => { if (i === null && was !== null) setTimeout(() => scene?.focus(was), 0); return i })
    setAt(k0 !== undefined ? k0 : i !== null && chip && story ? Math.max(0, story.inChip(i, chip, day)) : 0); setPull(null); setPlay(false)
  }, [chip, story, day, scene, want, room, k])
  /** 上一個、下一個看得到的東西 */
  const step = useCallback((dir: 1 | -1) => {
    if (!story) return
    const ok = puts.flatMap((p, i) => (p && lit(i) ? [i] : []))
    if (sel === null || ok.length === 0) return
    pick(ok[(ok.indexOf(sel) + dir + ok.length) % ok.length]!)
  }, [story, puts, lit, sel, pick])
  // ── 順著時間之流走：這一刻看得到的每一件，依章節先後 ──
  const chapters = useMemo(() => (flat ? [] : story?.chapters ?? []).flatMap((c) => { const items = c.items.filter((i) => { const p = puts[i]; return p && !(p.y < -0.25 && p.form !== 19) }); return items.length > 0 ? [{ ...c, items, count: items.length === c.items.length ? c.count : items.length }] : [] }), [story, puts, flat])
  const route = useMemo(() => chapters.flatMap((c) => c.items), [chapters])
  const voyage = useCallback((dir: -1 | 1): boolean => {
    if (sel === null) { if (dir < 0 || route.length === 0) return false; pick(route[0]!); return true }
    if (dir > 0 ? at < count - 1 : at > 0) { setAt(at + dir); return true }
    const next = route[route.indexOf(sel) + dir]
    if (next === undefined) { if (dir > 0) return false; pick(null); return true }
    pick(next)
    if (dir < 0) setAt(Math.max(0, (puts[next]?.n ?? 1) - 1))
    return true
  }, [sel, at, count, route, puts, pick])
  const lastStop = route.length > 0 && sel === route[route.length - 1] && at >= count - 1
  const turn = useCallback((n: number) => { if (route.length > 0 && (n < 0 || n >= count)) { voyage(n < 0 ? -1 : 1); return } if (story?.flow && (n < 0 || n >= count)) { step(n < 0 ? -1 : 1); return } setAt((was) => { const to = Math.max(0, Math.min(n, count - 1)); return to === was ? was : to }) }, [count, story, step, route, voyage])

  // ── 場景 ──
  const swipeDay = useCallback((dir: -1 | 1) => { sailTimeline(dir < 0 ? prevTimelineKey : nextTimelineKey) }, [sailTimeline, prevTimelineKey, nextTimelineKey])
  const byHand = useCallback((dir: -1 | 1) => { setCruise(false); return voyage(dir) }, [voyage])
  const act = useRef({ pick, step, turn, pull: setPull, swipeDay, voyage: byHand })
  act.current = { pick, step, turn, pull: setPull, swipeDay, voyage: byHand }
  const saveRef = useRef(save); saveRef.current = save
  // 時間之海切換期別／層級時，新一期資料尚未回來前 story 會短暫為 null；此時保留現有 WebGL 場景不銷毀，等新資料到再原地 resetSetup
  const hasTimelineScene = isTimeline && scene !== null
  const on = !flat && host !== null && (story !== null ? !empty : hasTimelineScene)
  // 一掛載就先預載場景 chunk，與 API 請求並行，不等資料回來才開始下載
  useEffect(() => { if (!flat && host !== null) void preloadSceneChunk().catch(() => {}) }, [flat, host])
  const storyRef = useRef(story); storyRef.current = story
  const builtStoryRef = useRef<typeof story>(null)
  const reuseTimelineScene = isTimeline && (story !== null ? (story.scene === 'sea' && Boolean(story.waterWords)) : hasTimelineScene)
  const sceneIdentity: unknown = reuseTimelineScene ? 'timeline-sea-water' : story
  useEffect(() => {
    const cur = storyRef.current
    if (!on || !cur || !layer.current || !hero.current) return
    let dead = false, made: DimScene | null = null
    const box = layer.current, stage = hero.current
    const fail = (e: unknown) => { if (dead) return; console.warn('面向場景起不來', e); broken = true; setFlat(true); setOpen(true) }
    preloadSceneChunk().then((m) => {
      if (dead) return
      const s0 = storyRef.current ?? cur
      builtStoryRef.current = s0
      made = m.createDimScene(box, stage, { kind: s0.scene, things: s0.things, ...(s0.ridges ? { ridges: s0.ridges } : {}), still, save: saveRef.current, altitude: s0.altitude ?? 0, waterWords: Boolean(s0.waterWords) }, {
        onPick: (i, n) => { setCruise(false); act.current.pick(i, n) }, onTurn: (n) => act.current.turn(n), onStep: (x) => act.current.step(x), onPull: (i) => act.current.pull(i), onNote: (n) => act.current.turn(n), onFail: fail,
        ...(isTimeline ? { onSwipeDay: (dir: -1 | 1) => act.current.swipeDay(dir), ...(s0.chapters ? { onVoyage: (dir: -1 | 1) => act.current.voyage(dir) } : {}) } : {}),
      })
      setScene(made)
    }).catch(fail)
    return () => { dead = true; builtStoryRef.current = null; made?.destroy(); setScene(null) }
  }, [on, sceneIdentity, still, isTimeline])
  // 時間之海換期別或日／週／月／季／年時，原地更新物件與鏡頭高度，不重建 WebGL2 context 與著色器
  useEffect(() => {
    if (!scene || !story || !reuseTimelineScene) return
    if (builtStoryRef.current === story) return
    builtStoryRef.current = story
    scene.resetSetup(story.things, story.altitude ?? 0)
  }, [scene, story, reuseTimelineScene])
  const ready = scene !== null || flat || empty
  useEffect(() => { onReady(ready); return () => onReady(false) }, [ready, onReady])
  const card = story && sel !== null && puts[sel] ? story.card(sel, at, day) : null
  const useWaterWords = Boolean(story?.waterWords && !flat)
  /** 往前與往回一站會說的那句 */
  const soon = useMemo(() => {
    if (!story || !useWaterWords || route.length === 0) return []
    const ix = sel === null ? -1 : route.indexOf(sel), say = (i: number | undefined, a: number) => { if (i === undefined || !puts[i]) return []; const c = story.card(i, a, day); return [seaWords(c)] }
    if (sel === null) return [...say(route[0], 0), ...(route.length > 1 ? say(route.at(-1), 0) : []), ...chapters.slice(1, -1).flatMap((c) => say(c.items[0], 0)).slice(0, 4)] // 第一站、最後的日蝕、再來是中間幾章
    return [...(at < count - 1 ? say(sel, at + 1) : say(route[ix + 1], 0)), ...(at > 0 ? say(sel, at - 1) : ix > 0 ? say(route[ix - 1], Math.max(0, (puts[route[ix - 1]!]?.n ?? 1) - 1)) : [])]
  }, [story, useWaterWords, route, chapters, sel, at, count, puts, day])
  const lastSet = useRef<SceneState | null>(null)
  useEffect(() => {
    if (!scene || !story) return
    const next: SceneState = {
      puts, sel, at, turn: story.turn, mates: sel !== null && story.mates ? story.mates(sel, at, day) : [], chipAt: chip || look ? story.things.map((_, i) => (puts[i] && lit(i) ? Math.max(0, chip ? story.inChip(i, chip, day) : 0) : -1)) : null,
      pullable: story.things.map((_, i) => puts[i] !== null && story.things[i]!.shape !== 'isle' && story.canPull?.(i, day) === true), pulled: pull, rough: story.rough?.(ctx) ?? 0.4, beam: story.beam?.(day) ?? null, day: axis ? (day / Math.max(1, end)) * TODAY : day, playing: play, sky: story.sky?.(ctx) ?? null, face: story.face?.(ctx) ?? 0, atmo: story.atmo?.(ctx) ?? null, altitude: story.altitude ?? 0, zones: story.zones?.(ctx) ?? [],
      focusCard: useWaterWords && card ? seaWords(card) : null,
      soon,
      axis: axis ? { cur: day, end } : null,
    }
    lastSet.current = next
    scene.set(next)
  }, [scene, story, puts, ctx, sel, at, chip, look, lit, pull, day, play, axis, end, useWaterWords, card, soon])

  // 下一期等超過 0.3 秒還沒來：海留著，上一期的字先退掉，免得看成是新一期的
  useEffect(() => {
    if (!scene || !isTimeline || story) return
    const t = window.setTimeout(() => {
      const was = lastSet.current
      if (was) scene.set({ ...was, puts: was.puts.map(() => null), sel: null, at: 0, mates: [], chipAt: null, pullable: was.puts.map(() => false), pulled: null, beam: null, zones: [], focusCard: null, soon: [] })
    }, 300)
    return () => clearTimeout(t)
  }, [scene, story, isTimeline])

  // 往下捲到清單：標籤先收起來，場景看不到就停
  const [down, setDown] = useState<0 | 1 | 2>(0)
  useEffect(() => {
    const el = document.getElementById('meridian-scroll')
    if (!el) return
    const f = () => setDown(el.scrollTop > el.clientHeight * 0.85 ? 2 : el.scrollTop > 30 ? 1 : 0)
    f(); el.addEventListener('scroll', f, { passive: true })
    return () => el.removeEventListener('scroll', f)
  }, [])
  const tripSeaOn = !flat && !tripFlat && host !== null && !!card?.trip && card.trip.stops.length > 0
  const failTripSea = useCallback((e: unknown) => { console.warn('遊記之海起不來，退回面板備援', e); tripBroken = true; setTripFlat(true) }, [])
  useEffect(() => { scene?.setPaused(covered || down === 2 || tripSeaOn) }, [scene, covered, down, tripSeaOn])

  // 手機的章節列一排放不下：走到哪一段就把那一段捲進來
  const chapRef = useRef<HTMLElement>(null), chapNow = sel === null ? -1 : chapters.findIndex((c) => c.items.includes(sel))
  useEffect(() => {
    const nav = chapRef.current, b = nav?.querySelector<HTMLElement>('[aria-current]')
    if (nav) nav.scrollTo({ left: b ? b.offsetLeft - nav.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2 : 0, behavior: still ? 'auto' : 'smooth' })
  }, [chapNow, still])
  // 自動順流：字多的停久一點，走完回到整片海
  const words = card ? [...`${card.title}${card.state}${card.now ?? ''}`].length : 0
  useEffect(() => {
    if (!cruise || covered || down === 2) return
    const t = window.setTimeout(() => { if (!voyage(1)) { setCruise(false); pick(null) } }, sel === null ? 0 : Math.max(4200, 2400 + words * 110))
    return () => clearTimeout(t)
  }, [cruise, covered, down, voyage, pick, sel, at, words])

  // ── 重播 ──
  const dayRef = useRef(day); dayRef.current = day
  useEffect(() => {
    if (!play) return
    const t = window.setInterval(() => { const n = dayRef.current + Math.ceil(end / 120); if (n >= end) { setDay(end); setPlay(false) } else setDay(n) }, Math.min(1200, Math.max(120, 9600 / (end + 1))))
    return () => clearInterval(t)
  }, [play, setDay, end])
  const replay = () => { setCruise(false); if (play) { setPlay(false); return } setSel(null); setPull(null); if (axis || day >= TODAY - 1) setDay(0); setPlay(true) }

  /** 遊記照時間往右走，其他場景往左是更早 */
  const tripOn = useRef(false)
  useEffect(() => {
    if (covered || tripSeaOn) return
    const f = (e: KeyboardEvent) => {
      if (e.isComposing || document.querySelector('.m-overlay-mask,.m-drawer-mask,.bd-drawer-backdrop,.vh-backdrop')) return
      if (e.key === 'Escape' || e.key.startsWith('Arrow')) setCruise(false)
      const box = (e.target as HTMLElement | null)?.closest?.('input,textarea,select')
      if (e.key === 'Escape' && (sel !== null || chip || pull !== null || look || (isTimeline && view !== 0))) { e.preventDefault(); if (sel !== null) pick(null); else if (pull !== null) setPull(null); else if (chip) setChip(null); else if (look) setTyped(''); else setView(0) }
      // 上下鍵跟滾輪一樣一站一站走；走完了或已往下捲就還給頁面
      else if (!box && useWaterWords && route.length > 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey && !e.metaKey && !e.ctrlKey && (document.getElementById('meridian-scroll')?.scrollTop ?? 0) <= 4) { if (voyage(e.key === 'ArrowDown' ? 1 : -1)) e.preventDefault() }
      else if (!box && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey && !e.metaKey && !e.ctrlKey) {
        if (sel !== null) {
          e.preventDefault()
          const dir = isTimeline || tripOn.current ? (e.key === 'ArrowRight' ? 1 : -1) : (e.key === 'ArrowLeft' ? 1 : -1)
          if (story?.turn === 'things') step(dir as 1 | -1); else turn(at + dir)
        }
        else if (isTimeline) { e.preventDefault(); sailTimeline(e.key === 'ArrowLeft' ? prevTimelineKey : nextTimelineKey) }
      }
    }
    window.addEventListener('keydown', f, true)
    return () => window.removeEventListener('keydown', f, true)
  }, [covered, tripSeaOn, sel, chip, pull, pick, step, turn, at, story, look, useWaterWords, route, voyage, isTimeline, view, sailTimeline, prevTimelineKey, nextTimelineKey])

  // 點卡片「讀原文」：展開頁底原文、捲到對應那一段並微亮
  useEffect(() => {
    if (!rawOpen || !rawTarget) return
    const timer = window.setTimeout(() => {
      const box = rawRef.current?.querySelector<HTMLElement>('[data-testid="day-raw-body"]')
      if (!box) { rawRef.current?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' }); return }
      box.querySelectorAll('.ds-raw-hit').forEach((el) => el.classList.remove('ds-raw-hit'))
      const norm = (s: string) => s.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').replace(/[\s「」『』（）()*_`>—–-]/g, '').toLowerCase()
      const q = norm(rawTarget.query)
      const blocks = [...box.querySelectorAll<HTMLElement>('li, p, tr, blockquote, [role="heading"]')]
      let hit: HTMLElement | null = null
      if (q.length >= 2) {
        const probes = [q.slice(0, 24), q.slice(0, 12), q.slice(0, 6)].filter((x) => x.length >= 2)
        for (const pr of probes) {
          hit = blocks.find((el) => norm(el.textContent ?? '').includes(pr)) ?? null
          if (hit) break
        }
      }
      if (hit) {
        hit.classList.add('ds-raw-hit')
        hit.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' })
      } else {
        rawRef.current?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' })
      }
    }, 60)
    return () => window.clearTimeout(timer)
  }, [rawOpen, rawTarget, still])

  tripOn.current = !!card?.trip
  const say = story && !empty ? story.say(ctx) : null
  const note = story && !empty ? story.note(day) : ''
  const noteTo = note && !flat ? story?.noteTo?.(day) ?? null : null
  /** 說到哪一個，點那句話就靠過去看它 */
  const point = (text: string, to: Spot | null | undefined) => (to && !flat && !card ? <button type="button" className="ds-point" data-testid="ds-point" onClick={() => pick(to[0], to[1])}>{text}</button> : text)
  const things = story?.turn === 'things'
  const [msg, setMsg] = useState('')
  // 下載要時間：回來時人已經走到別張卡，就把是哪一份講清楚
  const spot = useRef(0)
  useEffect(() => { spot.current++; setMsg('') }, [sel, at])
  const stand = (area: string) => { const o = story?.stand?.(area); if (!o) return; pick(null); setTyped(''); setLook(''); setStood(o) }
  const fetchDoc = (l: CardLink) => { const from = spot.current, tell = (t: string) => setMsg(from === spot.current ? t : `「${(l.name ?? '範本').replace(/\.docx$/, '')}」${t}`); setMsg('下載中…'); void apiFetchTemplateFile(pw, l.arg!).then((r) => { if (r.ok) saveBlob(r.blob, r.filename ?? l.name ?? '範本.docx'); tell(r.ok ? '下載好了。' : r.message) }).catch(() => tell('下載失敗，稍後再試。')) }
  const openRawAt = (query: string) => { setCruise(false); setRawOpen(true); setRawTarget({ query, nonce: Date.now() }) }
  const go = (l: CardLink) => (l.href ? <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a> : <button key={`${l.label}|${l.arg ?? l.hash ?? ''}`} type="button" data-testid={l.rawQuery !== undefined ? 'ds-read-raw' : undefined} onClick={() => (l.rawQuery !== undefined ? openRawAt(l.rawQuery) : l.act === 'locate' ? (pick(null), locate()) : l.act === 'stand' ? stand(l.arg!) : l.act === 'download' ? fetchDoc(l) : l.ask ? onAsk(l.ask) : l.hash === 'map' ? swap(card!.title) : goto(l.hash!))}>{l.label}</button>)
  const cruiseRef = useRef(cruise); cruiseRef.current = cruise
  const cardRef = useRef<HTMLElement>(null), waterBarRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (sel === null || cruiseRef.current) return // 自動順流時不搶焦點，才按得到「停在這裡」
    if (useWaterWords) waterBarRef.current?.focus({ preventScroll: true })
    else cardRef.current?.focus({ preventScroll: true })
  }, [sel, useWaterWords])
  /** 每一筆都有日期：排在底下的時間軸上，不列清單 */
  const marks = card && !flat && card.rows.length > 0 && card.rows.every((r) => r.ix !== undefined) ? card.rows : null
  const from = Math.max(0, Math.min(at - 2, (card?.rows.length ?? 0) - 6)), canStep = !!card && card.turn !== false && count + (things || story?.flow ? 2 : 0) > 1
  const sixBar = isTimeline ? !flat && <nav className="hsk-six ds-six ds-doors" aria-label="一次走多遠" data-testid="day-levels" data-ds-text="">
          {LEVELS.map((x) => <button key={x.level} type="button" aria-current={x.level === timelineLevel ? 'page' : undefined} aria-pressed={x.level === timelineLevel} onClick={() => gotoLateral(x.level === 'day' ? '#past/timeline' : `#past/timeline/${x.level}`)}>一{x.label}</button>)}
        </nav> : room ? <nav className="hsk-six ds-six ds-doors" aria-label="接著走" data-ds-text="">
    {doorsOf(room.side).map((t) => { const own = t.label === room.label || t.hash === room.home; return <button key={t.hash} type="button" aria-current={own ? 'page' : undefined} aria-pressed={own} onClick={() => (own ? goto(room.home) : gotoLateral(t.hash))}>{t.label}</button> })}
    {k === 'ideas' && <button type="button" data-testid="ideas-all" onClick={() => goto('#ideas/all')}>逐條翻找</button>}
  </nav> : <div className="hsk-six ds-six" role="group" aria-label="六個面向" data-ds-text="">
    {DIMENSIONS.map((x, i) => (
      <button key={x.key} type="button" data-testid={`life-dim-${x.key}`} aria-pressed={i === k} style={{ ['--c' as string]: x.color }} onClick={() => gotoLateral(dimHash(x.key))}>
        {x.label}<b>{terrain.V[i]![day] === null ? '—' : Math.round(terrain.V[i]![day]!)}</b>
      </button>
    ))}
  </div>
  const tripLinks = card ? [...(card.link ? [card.link] : []), ...(card.links ?? [])] : []
  const tripMapLink = tripLinks.find((l) => l.hash === 'map')
  const tripFullLink = tripLinks.find((l) => l.hash && l.hash !== 'map')
  return (
    <>
      {host && !flat && createPortal(<div className={`ds-layer${down ? ' is-down' : ''}${useWaterWords ? ' is-water' : ''}`} style={tripSeaOn ? { visibility: 'hidden' } : undefined} ref={layer} data-testid="ds-layer" />, host, 'ds-layer')}
      {tripSeaOn && card?.trip && (
        <TripStage
          title={card.title}
          state={card.state}
          stops={card.trip.stops}
          pw={pw}
          host={host}
          covered={covered}
          save={save}
          onMap={tripMapLink ? () => swap(card.title) : undefined}
          onFull={tripFullLink?.hash ? () => goto(tripFullLink.hash!) : undefined}
          onBack={() => pick(null)}
          onFail={failTripSea}
          sixBar={sixBar}
        />
      )}
      <section ref={hero} hidden={tripSeaOn} className={`hsk-hero ds-hero hsk-in${isTimeline ? ' ds-day' : ''}${useWaterWords ? ' ds-water' : ''}${card ? ' ds-near' : ''}${card?.solo ? ' ds-solo' : ''}${card?.trip ? ' ds-trip' : ''}${flat ? ' ds-flat' : ''}`} aria-label={d.label}>
        <div className="ds-say">
          <div data-ds-text={card && narrow ? undefined : ''} className="ds-score">
            {periodLevel ? (
              v !== null ? (
                <>
                  <p className="hsk-n ds-avg" data-testid="life-score"><span>平均</span> {Math.round(v)} <span>分</span></p>
                  <p className="ds-name">{story?.unit ?? ''}{day === home ? '' : `，${label}`}</p>
                </>
              ) : (
                <p className="ds-name ds-period-head" data-testid="life-score">{story?.unit ?? ''}{day === home ? '' : `，${label}`}</p>
              )
            ) : (
              <>
                <p className="hsk-n" data-testid="life-score">{v === null ? '—' : Math.round(v)}</p>
                <p className="ds-name">{room ? story?.unit ?? '' : d.label}{day === home ? '' : `，${label}`}</p>
              </>
            )}
          </div>
          {card?.aside && <p className="ds-aside" data-ds-text="" data-testid="ds-aside">{card.aside}</p>}
          {isTimeline && !flat && !card && (
            <div className="ds-day-nav" role="group" aria-label={isDay ? '切換前後一天' : '切換前後一期'} data-ds-text="">
              <button type="button" disabled={!prevTimelineKey} data-testid="day-prev" onClick={() => sailTimeline(prevTimelineKey)}>← {prevTimelineKey ? plainPeriodLabel(timelineLevel, prevTimelineKey) : '最早'}</button>
              <button type="button" disabled={!nextTimelineKey} data-testid="day-next" onClick={() => sailTimeline(nextTimelineKey)}>{nextTimelineKey ? `${plainPeriodLabel(timelineLevel, nextTimelineKey)} →` : '最新'}</button>
            </div>
          )}
          <div className="ds-words" {...(card ? {} : { 'data-ds-text': '' })} aria-live={play ? 'off' : 'polite'}>
            <h1 data-testid="life-title" className={(say?.h.split('\n').length ?? 1) >= 3 || (say?.h.length ?? 0) > 16 ? 'is-long' : undefined}>{say ? point(say.h, say.hTo) : (story === null ? (k === 'around' && origin === null ? '正在看你在哪裡…' : '正在點燈…') : empty ? (isTimeline ? story.empty : '這裡還是空的') : d.label)}</h1>
            <p data-testid="ds-more">{say ? say.links?.map((x) => <Fragment key={x.text}>{point(x.text, x.to)}</Fragment>) ?? say.p : (empty && !isTimeline ? story.empty : '')}</p>
          </div>
        </div>
        {card && story && useWaterWords && (
          <div className="ds-sr-only" role="region" aria-live="polite" data-testid="ds-water-sr">
            {!card.solo && <h2>{card.title}</h2>}
            <p>{card.state}</p>
            {card.now && <p data-testid="ds-now">{card.now}</p>}
          </div>
        )}
        {card?.trip && <TripCard ref={cardRef} title={card.title} state={card.state} trip={card.trip} pw={pw} onTurn={turn}>{[...(card.link ? [card.link] : []), ...(card.links ?? [])].map(go)}<button type="button" data-testid="ds-back" onClick={() => pick(null)}>看整片海</button></TripCard>}
        {card && !card.trip && story && !useWaterWords && (
          <aside className="ds-card" ref={cardRef} tabIndex={-1} data-testid="ds-card" data-ds-text="" aria-live="polite">
            <h2>{card.title}</h2>
            <p className="ds-state">{card.state}</p>
            {card.now && <p className="ds-now" data-testid="ds-now">{card.now}</p>}
            {card.nowSub && <p className="ds-sub">{card.nowSub}</p>}
            {card.say && <p className="ds-say-note">{card.say}</p>}
            {card.photo && <MediaAuthContext.Provider value={pw}><AuthImage key={card.photo} className="ds-photo" data-testid="ds-photo" src={card.photo} alt={card.now ?? card.title} /></MediaAuthContext.Provider>}
            {card.facts && card.facts.length > 0 && <dl className="ds-facts">{card.facts.map((x, i) => <div key={i}><dt>{x.text}</dt>{x.foot && <dd>{x.foot}</dd>}</div>)}</dl>}
            {canStep && (
              <div className="ds-turn">
                <button type="button" data-testid="ds-older" disabled={!things && !story.flow && at >= count - 1} onClick={() => (things ? step(1) : turn(at + 1))}>{card.turn ? card.turn[0] : things ? '下一艘' : story.scene === 'map' ? '下一個' : story.scene === 'sea' && d.key === 'travel' ? '下一格' : '更早'}</button>
                <button type="button" data-testid="ds-newer" disabled={!things && !story.flow && at <= 0} onClick={() => (things ? step(-1) : turn(at - 1))}>{card.turn ? card.turn[1] : things ? '上一艘' : story.scene === 'map' ? '上一個' : d.key === 'travel' ? '上一格' : '更近'}</button>
              </div>
            )}
            {card.rows.length > 0 && !marks && (
              <ol>{card.rows.slice(from, from + 6).map((r, i) => {
                const n = from + i, body = <><b>{r.text}</b>{r.foot && <span>{r.foot}</span>}</>
                return <li key={n} className={`${r.dim ? 'dim' : ''}${canStep && !things && n === at ? ' at' : ''}`}>{canStep && !things && n < count ? <button type="button" aria-current={n === at ? 'true' : undefined} onClick={() => turn(n)}>{body}</button> : body}</li>
              })}</ol>
            )}
            <div className="ds-turn">
              {[...(card.link ? [card.link] : []), ...(card.links ?? [])].map(go)}
              {(story.scene === 'body' || (sel !== null && story.things[sel]!.shape === 'isle')) && sel !== null && story.canPull?.(sel, day) && <button type="button" data-testid="ds-try" onClick={() => { const i = sel; pick(null); setPull(i) }}>{story.scene === 'body' ? '今天練這裡會怎樣' : '去了會怎樣'}</button>}
              {msg && <span role="status" data-testid="ds-msg">{msg}</span>}
              <button type="button" data-testid="ds-back" onClick={() => pick(null)}>{story.wide ? story.wide : <>{story.scene === 'body' || story.scene === 'map' ? '看整' : '看整片'}{story.scene === 'sea' ? '海' : story.scene === 'body' ? '座石像' : story.scene === 'map' ? '座島' : '天空'}</>}</button>
            </div>
          </aside>
        )}
        {story?.search && !flat && !card && (
          <div className="ds-find" role="search" data-ds-text="">
            <input type="search" value={typed} placeholder={story.search.placeholder} aria-label="找一家店或一個地方" data-testid="ds-find" onCompositionStart={() => setTyping(true)} onCompositionEnd={() => setTyping(false)} onChange={(e) => setTyped(e.target.value)} />
            <div>{story.search.words.map((w) => <button key={w} type="button" aria-pressed={look === w} onClick={() => setTyped(look === w ? '' : w)}>{w}</button>)}</div>
          </div>
        )}
        {story && !flat && story.chips.length > 1 && !card && (
          <div className="ds-chips" role="group" aria-label="只點亮一類" data-ds-text="">
            {story.chips.map((c) => <button key={c.key} type="button" data-testid={`ds-chip-${c.key}`} aria-pressed={chip === c.key} onClick={() => { setChip(chip === c.key ? null : c.key); setPull(null) }}>{c.icon && <img src={pic(c.icon)} alt="" width="28" height="28" />}{c.label}</button>)}
          </div>
        )}
        {base?.map && base.map.things.length > 0 && !flat && !card && <button type="button" className="ds-where" data-ds-text="" data-testid="ds-where" onClick={() => swap(null)}>{where ? '回到餘味' : '看在哪裡'}</button>}
        {base?.views && base.views.length > 1 && !flat && !card && (
          <div className="ds-views" role="group" aria-label="換一種看法" data-ds-text="">
            {base.views.map((x, i) => <button key={x.key} type="button" data-testid={`ds-view-${x.key}`} aria-pressed={i === view} onClick={() => { if (first && i === 0) { first.go(); return } setPull(null); setPlay(false); setChip(null); setSel(null); setAt(0); setOwn(isDay ? own : null); setView(i) }}>{first && i === 0 ? first.label : x.label}</button>)}
          </div>
        )}
        {card && story && useWaterWords && (
          <div className="ds-water-actions" ref={waterBarRef} tabIndex={-1} role="toolbar" aria-label="這一項的操作" data-testid="ds-water-actions" data-ds-text="">
            <button type="button" data-testid="ds-older" disabled={lastStop} onClick={() => byHand(1)}>往前</button>
            <button type="button" data-testid="ds-newer" onClick={() => byHand(-1)}>往回</button>
            {[...(card.link ? [card.link] : []), ...(card.links ?? [])].map(go)}
            <button type="button" data-testid="ds-back" onClick={() => { setCruise(false); pick(null) }}>{story.wide ?? '看整片海'}</button>
          </div>
        )}
        {useWaterWords && route.length > 0 && !play && (
          <nav ref={chapRef} className="ds-chapters" aria-label="順著時間之流走" data-testid="ds-chapters" data-ds-text="">
            {!still && <button type="button" className="ds-cruise" data-testid="ds-cruise" aria-pressed={cruise} onClick={() => setCruise(!cruise)}>{cruise ? '停在這裡' : '順流看一遍'}</button>}
            {chapters.map((c) => <button key={c.label} type="button" aria-current={sel !== null && c.items.includes(sel) ? 'step' : undefined} onClick={() => { setCruise(false); pick(c.items[0]!) }}>{c.label}{c.items.length > 1 && <i>{c.count}</i>}</button>)}
            {!card && <button type="button" className="ds-raw-go" data-testid="ds-bar-raw" onClick={() => openRawAt('')}>讀原文</button>}
          </nav>
        )}
        {isTimeline ? null : card?.trip ? <TripRoute trip={card.trip} narrow={narrow} onTurn={turn} /> : <div className="ds-bar" data-ds-text="">
          <output htmlFor="hsk-day" data-testid="hsk-out">{label}{note && <>　{point(note, noteTo)}</>}{!flat && !empty && !note && (sel !== null || day === home) && <span>　{sel !== null ? story?.turnHint : story?.hint}</span>}{day !== home && !play && <button type="button" className="hsk-link" data-testid="hsk-today" onClick={() => setDay(home)}>{axis?.back ?? '回到今天'}</button>}</output>
          {!flat && !still && !empty && <button type="button" className="ds-play" data-testid="ds-play" onClick={replay}>{play ? '停' : axis?.play ?? '重播九十天'}</button>}
          <div className="ds-track">
            <input id="hsk-day" data-testid="hsk-day" type="range" min={0} max={end} value={day} aria-label={axis?.aria ?? '拖動時間，看那一天'} aria-valuetext={`${label}${note ? `，${note}` : ''}`} onChange={(e) => { setPlay(false); setPull(null); setDay(Number(e.target.value)) }} />
            {marks && <div className="ds-marks" data-testid="ds-marks">{marks.map((r, i) => (r.ix! < 0 || i >= count ? null : <button key={i} type="button" className={`${r.dim ? 'dim' : ''}${i === at ? ' at' : ''}`} style={{ left: `${(r.ix! / (axis ? end : DAYS - 1)) * 100}%` }} aria-label={`${r.foot ?? ''} ${r.text}`} aria-current={i === at ? 'true' : undefined} onClick={() => turn(i)}><span>{r.text}</span></button>))}</div>}
          </div>
          <span>{axis?.end ?? '今天'}</span>
        </div>}
        {sixBar}
      </section>
      {isTimeline ? (
        <div className="hsk-body ds-body">
          {flat ? (isDay ? <DayFlat data={dayData} pw={pw} /> : <PeriodFlat data={periodData} />) : (
            <details ref={rawRef} className="hsk-in ds-raw" open={rawOpen} onToggle={(e) => setRawOpen(e.currentTarget.open)} data-testid="day-raw">
              <summary data-testid="day-raw-toggle">讀原文</summary>
              {rawOpen && (isDay ? <DayRawBody data={dayData} pw={pw} /> : <PeriodRawBody data={periodData} />)}
            </details>
          )}
        </div>
      ) : room ? flat && <div className="hsk-body ds-body">{children}</div> : <div className="hsk-body ds-body">
        <details className="hsk-in" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-testid="ds-list">
          <summary data-testid="ds-list-toggle">用清單看<span>走勢、所有數字、分數怎麼來</span></summary>
          {open && children}
        </details>
        {flat && whenFlat && <div className="hsk-in">{whenFlat}</div>}
      </div>}
    </>
  )
}
