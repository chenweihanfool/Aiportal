// 思想脈絡（#thought，6.6.0）：整頁是一片海，每個想法是海上的字。海本身就是操作的地方，沒有清單。
// 「怎麼想／留給誰／想傳遞的」照舊是 DimStage 的場景；畫不動的裝置整頁退回 DimStage（再不行就是文字版），內容不會少。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { DimStage, type DimStageProps } from './DimStage'
import type { SeaLook, ThoughtSeaScene } from './dimscene/thoughtSea'
import { thoughtStory } from './dimscene/thought'
import { prefersReducedMotion, useAsync } from './homeHooks'
import { ideaHash } from './ideaMap'
import { goto, gotoLateral } from './navBack'
import { doorsOf, ROOMS } from './rooms'
import { apiFetchClaimVerdicts, apiFetchThought } from './thoughtApi'
import { claimStates, type OriginKey } from './thoughtModel'
import { buildSea, MODE_LABEL, modeCount, sayStatus, SEA_HINT, SEA_MODES, seaDate, seaTitle, type SeaMode } from './thoughtSeaModel'
import './thoughtStage.css'

/** 這台裝置畫不動過一次，這次開著的期間就不再試 */
let broken = false
/** 開場那一段航行，這次開著的期間只走一次 */
let sailed = false
/** 從某個想法走出去看天燈，回來時還在它旁邊 */
let left: { mode: SeaMode; from: OriginKey | null; id: string } | null = null
const FAR: SeaLook = { word: null, thread: null, step: 0, moving: false }

// useAsync 把 null 當「還在讀」，所以包一層：{ p: null } 才是「讀完了、沒有資料」
const load = (pw: string) => Promise.all([apiFetchThought(pw), apiFetchClaimVerdicts(pw).catch(() => [])]).then(([p, votes]) => ({ p, votes }))

export function ThoughtStage(props: DimStageProps) {
  const [dead, setDead] = useState(broken), [at, setAt] = useState('from')
  const fail = useCallback((e: unknown) => { console.warn('思想之海起不來', e); broken = true; setDead(true) }, [])
  if (dead || !props.scenic) return <DimStage {...props} />
  if (at !== 'from') return <DimStage key={at} {...props} first={{ label: '思想之海', go: () => setAt('from'), start: at }} />
  return <SeaPage {...props} onFail={fail} onView={setAt} />
}

/** 有對話框蓋在上面（版本歷程、系統狀態…）：海先停下，鍵盤也讓給它 */
function useModalOpen(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const look = () => setOn(document.querySelector('[aria-modal="true"]') !== null), o = new MutationObserver(look)
    look(); o.observe(document.body, { childList: true, subtree: true })
    return () => o.disconnect()
  }, [])
  return on
}

function SeaPage({ time, pw, host, covered: drawer, save, onReady, onFail, onView }: DimStageProps & { onFail: (e: unknown) => void; onView: (key: string) => void }) {
  const { data, error } = useAsync(pw, load), { todayIso } = time, modal = useModalOpen(), covered = drawer || modal, still = useMemo(prefersReducedMotion, [])
  const sea = useMemo(() => (data?.p ? buildSea(data.p, todayIso) : null), [data, todayIso])
  const others = useMemo(() => (data?.p ? (thoughtStory(todayIso, data.p, claimStates(data.votes)).views ?? []).filter((v) => v.key !== 'from') : []), [data, todayIso])
  const empty = error || (data !== null && (sea === null || sea.words.length === 0))
  const [mode, setMode] = useState<SeaMode>('all'), [from, setFrom] = useState<OriginKey | null>(null), [look, setLook] = useState<SeaLook>(FAR), [when, setWhen] = useState('')
  const [scene, setScene] = useState<ThoughtSeaScene | null>(null)
  const box = useRef<HTMLDivElement>(null), stage = useRef<HTMLElement>(null), lanes = useRef<HTMLDivElement>(null), note = useRef<HTMLDivElement>(null), head = useRef<HTMLHeadingElement>(null), foot = useRef<HTMLDivElement>(null)
  const saveRef = useRef(save); saveRef.current = save

  useEffect(() => {
    if (!sea || sea.words.length === 0 || !host || !box.current || !stage.current || !lanes.current || !note.current || !head.current || !foot.current) return
    let dead = false, made: ThoughtSeaScene | null = null
    const parts = { box: box.current, stage: stage.current, lanes: lanes.current, note: note.current, head: head.current, foot: foot.current }
    const fail = (e: unknown) => { if (!dead) onFail(e) }, back = left; left = null
    import('./dimscene/thoughtSea').then((m) => {
      if (dead) return
      made = m.createThoughtSea(parts, { sea, still, save: saveRef.current, intro: !sailed && !back }, { onLook: setLook, onWhen: setWhen, onFail: fail })
      sailed = true; setScene(made)
      const i = back ? sea.words.findIndex((w) => w.id === back.id) : -1
      if (back && i >= 0) { setMode(back.mode); setFrom(back.from); made.show(back.mode, back.from); made.open(i) }
    }).catch(fail)
    return () => { dead = true; made?.destroy(); setScene(null); setLook(FAR); setMode('all'); setFrom(null) }
  }, [sea, host, still, onFail])
  const ready = scene !== null || empty
  useEffect(() => { onReady(ready); return () => onReady(false) }, [ready, onReady])
  useEffect(() => { scene?.setPaused(covered) }, [scene, covered])

  const show = (m: SeaMode, f: OriginKey | null) => { setMode(m); setFrom(f); scene?.show(m, f) }
  const near = look.word !== null
  useEffect(() => {
    if (covered || !scene) return
    const f = (e: KeyboardEvent) => {
      if (e.isComposing || e.altKey || e.metaKey || e.ctrlKey || document.querySelector('.m-overlay-mask,.m-drawer-mask,.bd-drawer-backdrop') || (e.target as HTMLElement | null)?.closest?.('input,textarea,select')) return
      const act = e.key === 'Escape' ? (near ? () => scene.leave() : from || mode !== 'all' ? () => { setMode('all'); setFrom(null); scene.show('all', null) } : null)
        : e.key === 'ArrowLeft' ? () => scene.step(1) : e.key === 'ArrowRight' ? () => scene.step(-1) : e.key === 'ArrowUp' ? () => scene.sail(4) : e.key === 'ArrowDown' ? () => scene.sail(-4) : null
      if (act) { e.preventDefault(); act() }
    }
    window.addEventListener('keydown', f, true)
    return () => window.removeEventListener('keydown', f, true)
  }, [covered, scene, near, mode, from])

  const x = sea && look.word !== null ? sea.words[look.word] : undefined, thread = sea && look.thread !== null ? sea.threads[look.thread] : undefined, last = thread ? look.step === thread.words.length - 1 : false
  // 說明收起來時還要淡出一下，字先留著
  const kept = useRef(x); if (x) kept.current = x
  const y = x ?? kept.current, src = y ? sea?.lanes.find((l) => l.k === y.o)?.name : undefined
  const title = error ? '暫時讀不到，晚點再來看' : !data ? '正在點燈…' : empty ? '還沒有整理出思想脈絡' : thread ? thread.name : seaTitle(sea!, mode, from)
  const lamp = () => { if (!y) return; left = { mode, from, id: y.id }; goto(ideaHash(y.id)) }
  return (
    <>
      {host && createPortal(
        <div className="ds-layer ts-layer" ref={box} data-testid="ds-layer">
          <div className={`ts-lanes${from ? ' is-one' : ''}`} ref={lanes} role="group" aria-label="想法從哪裡來">
            {sea?.lanes.map((l) => <button key={l.k} type="button" aria-pressed={from === l.k} data-testid={`ts-from-${l.k}`} onClick={() => show('all', from === l.k ? null : l.k)}>{l.name}</button>)}
          </div>
          <div className={`ts-note${x && !look.moving ? ' is-on' : ''}`} ref={note} aria-live="polite" data-testid="ts-note">
            {y && <>
              <b>{seaDate(y.born)}，{thread ? `第 ${look.step + 1} 次想到，` : ''}{sayStatus(y)}{!thread && src ? `，從「${src}」來的` : ''}</b>
              {y.w && <p>{y.w}</p>}
              {thread && last && thread.note && <p className="ts-end">{thread.note}</p>}
              <div>
                {thread && (last ? <button type="button" data-testid="ts-again" onClick={() => scene?.again()}>浪再推一次</button> : <button type="button" data-testid="ts-next" onClick={() => scene?.next()}>下一次想到</button>)}
                <button type="button" data-testid="ts-lamp" onClick={lamp}>看這盞天燈</button>
                <button type="button" data-testid="ts-back" onClick={() => scene?.leave()}>回到海上</button>
              </div>
            </>}
          </div>
        </div>, host, 'ts-layer')}
      <section ref={stage} className="hsk-hero ds-hero ts-hero" aria-label="思想脈絡">
        <h1 ref={head} className={x && !thread ? 'is-off' : ''} data-testid="life-title" aria-live="polite">{title}</h1>
        <div ref={foot} className={`ts-foot${x ? ' is-near' : ''}`}>
          {sea && (!empty || others.length > 0) && <div className="ts-views">
            {!empty && <div className="ds-views" role="group" aria-label="看哪些想法">
              {SEA_MODES.map((m) => <button key={m} type="button" data-testid={`ts-mode-${m}`} aria-pressed={mode === m} onClick={() => show(m, null)}>{MODE_LABEL[m]}{m === 'all' ? '' : ` ${modeCount(sea, m)}`}</button>)}
            </div>}
            {others.length > 0 && <div className="ds-views" role="group" aria-label="換一種看法">
              {others.map((v) => <button key={v.key} type="button" data-testid={`ds-view-${v.key}`} onClick={() => onView(v.key)}>{v.label}</button>)}
            </div>}
          </div>}
          <p className="ts-hint"><span>{empty || !sea ? '' : x ? (thread && !last ? '點這個字，或按「下一次想到」，讓浪往前推' : '') : SEA_HINT[mode]}</span><output data-testid="ts-when">{when}</output></p>
          <nav className="hsk-six ds-six ds-doors" aria-label="接著走">
            {doorsOf('future').map((t) => { const own = t.hash === ROOMS.thought.home; return <button key={t.hash} type="button" aria-current={own ? 'page' : undefined} aria-pressed={own} onClick={() => (own ? show('all', null) : gotoLateral(t.hash))}>{t.label}</button> })}
          </nav>
        </div>
      </section>
    </>
  )
}
