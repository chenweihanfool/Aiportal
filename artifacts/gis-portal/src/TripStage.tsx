// 遊記之海（TripStage）：海就是介面，相片與字都是 WebGL 場景裡的東西。
// HTML 只留：開場趟名與日期站數、天數切換、一條底部小字操作列、六面向列；皆直接壓在海上，沒有底板。
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { TripSeaLook, TripSeaScene } from './dimscene/tripSea'
import { md } from './dimscene/types'
import { prefersReducedMotion } from './homeHooks'
import { buildTripSea } from './tripSeaModel'
import type { TripStop } from './tripStopsModel'
import './tripStage.css'

export interface TripStageProps {
  title: string
  state: string
  stops: readonly TripStop[]
  pw: string
  host: HTMLElement | null
  covered: boolean
  save: boolean
  /** 看它在哪裡 */
  onMap?: () => void
  /** 看完整紀錄 */
  onFull?: () => void
  /** 回到群島 */
  onBack: () => void
  /** WebGL2 起不來或過慢時退回 TripWalk 備援 */
  onFail: (e: unknown) => void
  /** 底部原本的六面向列 */
  sixBar: ReactNode
}

const COVER_LOOK: TripSeaLook = { stop: null, cover: true, near: 0, photo: 0, moving: false }

/** 有對話框蓋在上面時暫停海面與讓出鍵盤 */
function useModalOpen(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const look = () => setOn(document.querySelector('[aria-modal="true"]') !== null)
    const o = new MutationObserver(look)
    look(); o.observe(document.body, { childList: true, subtree: true })
    return () => o.disconnect()
  }, [])
  return on
}

export function TripStage({ title, state, stops: fresh, pw, host, covered: drawer, save, onMap, onFull, onBack, onFail, sixBar }: TripStageProps) {
  // 跨日或重抓會換一份內容相同的新陣列；內容沒變就沿用舊的，海才不會重建、跳回封面
  const held = useRef(fresh)
  if (held.current !== fresh && JSON.stringify(held.current) !== JSON.stringify(fresh)) held.current = fresh
  const stops = held.current
  const modal = useModalOpen()
  const covered = drawer || modal
  const still = useMemo(prefersReducedMotion, [])
  const sea = useMemo(() => buildTripSea(stops), [stops])
  const [look, setLook] = useState<TripSeaLook>(COVER_LOOK)
  const [scene, setScene] = useState<TripSeaScene | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLElement>(null)
  const saveRef = useRef(save); saveRef.current = save
  const failRef = useRef(onFail); failRef.current = onFail

  useEffect(() => {
    if (stops.length === 0 || !host || !box.current || !stage.current) return
    let dead = false, made: TripSeaScene | null = null
    const elBox = box.current, elStage = stage.current
    const fail = (e: unknown) => { if (!dead) failRef.current(e) }
    import('./dimscene/tripSea')
      .then((m) => {
        if (dead) return
        made = m.createTripSea(elBox, elStage, { stops, pw, still, save: saveRef.current }, { onLook: setLook, onFail: fail })
        setScene(made)
      })
      .catch(fail)
    return () => { dead = true; made?.destroy(); setScene(null); setLook(COVER_LOOK) }
  }, [stops, pw, host, still])

  useEffect(() => { scene?.setPaused(covered) }, [scene, covered])

  // 鍵盤操作：左右鍵＝上一站／下一站（右鍵往後時間）、上下鍵前後開、Esc 先回封面再回群島
  useEffect(() => {
    if (covered || !scene) return
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.altKey || e.metaKey || e.ctrlKey) return
      if (document.querySelector('.m-overlay-mask,.m-drawer-mask,.bd-drawer-backdrop')) return
      if ((e.target as HTMLElement | null)?.closest?.('input,textarea,select')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        if (look.cover) onBack()
        else scene.goCover()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        scene.step(1)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        scene.step(-1)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        scene.sail(4.5)
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        scene.sail(-4.5)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [covered, scene, look.cover, onBack])

  const activeStop = look.stop !== null ? sea.stops[look.stop] : null
  const nearStop = sea.stops[look.near] ?? sea.stops[0] ?? null
  const currentDay = activeStop?.stop.day ?? nearStop?.stop.day ?? sea.days[0]?.day ?? 1
  const atLast = look.stop !== null && look.stop >= sea.stops.length - 1
  const liveText = activeStop
    ? `${activeStop.when}，${activeStop.text}`
    : look.cover
      ? `${title}，${state}，共 ${stops.length} 站`
      : nearStop
        ? `${nearStop.when}，${nearStop.text}`
        : title

  return (
    <>
      {host && createPortal(<div className="ds-layer trs-layer" ref={box} data-testid="trs-layer" />, host, 'trs-layer')}
      <section ref={stage} className="hsk-hero ds-hero trs-hero" aria-label={`${title} 遊記之海`} data-stop={look.stop ?? ''} data-photo={look.photo}>
        <header className={`trs-head${look.cover ? '' : ' is-off'}`}>
          <h1 data-testid="life-title">{title}</h1>
          <p className="trs-meta">{state}　{stops.length} 站{sea.photoCount > 0 ? `　${sea.photoCount} 張相片` : ''}</p>
        </header>

        <div className="trs-sr" aria-live="polite" data-testid="trs-live">{liveText}</div>

        <footer className="trs-foot">
          {sea.days.length > 0 && (
            <div className="trs-days" role="group" aria-label="跳到這趟的哪一天" data-testid="trs-days">
              {sea.days.map((d) => (
                <button
                  key={d.date}
                  type="button"
                  aria-current={!look.cover && currentDay === d.day ? 'true' : undefined}
                  onClick={() => scene?.goTo(d.stopIndex)}
                >
                  第 {d.day} 天 <span>{md(d.date)}</span>
                </button>
              ))}
            </div>
          )}

          <div className="trs-ops" role="group" aria-label="遊記操作" data-testid="trs-ops">
            <button type="button" data-testid="trs-prev" disabled={look.cover} onClick={() => scene?.step(-1)}>
              {look.stop === 0 ? '回封面' : '上一站'}
            </button>
            <button type="button" data-testid="trs-next" disabled={atLast} onClick={() => scene?.step(1)}>
              {look.cover ? '第一站' : '下一站'}
            </button>
            {onMap && <button type="button" data-testid="trs-map" onClick={onMap}>看它在哪裡</button>}
            {onFull && <button type="button" data-testid="trs-full" onClick={onFull}>看完整紀錄</button>}
            <button type="button" data-testid="trs-back" onClick={onBack}>回到群島</button>
          </div>

          {sixBar}
        </footer>
      </section>
    </>
  )
}
