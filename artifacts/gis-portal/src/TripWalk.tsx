// 遊記（6.7.0）：靠近一座旅行的島，先看到整趟的相片攤開，再一站一站走。右邊是那一站的相片與當時說的話，底下是整趟的路。
import { forwardRef, useState, type ReactNode } from 'react'
import { AuthImage, MediaAuthContext, thumbOf } from './AuthImage'
import { md, sayMd, type CardView } from './dimscene/types'
import { weekdayZh } from './tripsViewModel'
import './tripWalk.css'

type Walk = NonNullable<CardView['trip']>

export const TripCard = forwardRef<HTMLElement, { title: string; state: string; trip: Walk; pw: string; onTurn: (n: number) => void; children: ReactNode }>(function TripCard({ title, state, trip, pw, onTurn, children }, ref) {
  const { stops, at } = trip, s = stops[at - 1], [pick, setPick] = useState({ at, n: 0 }), n = pick.at === at ? pick.n : 0, photo = s?.photos[n]
  // 下一站的相片先抓好，走過去不會閃一下空白
  const ahead = stops[at]?.photos[0], words = s ? s.quote ?? s.title : ''
  const all = stops.flatMap((x, i) => x.photos.map((p) => ({ p, i: i + 1, name: x.title })))
  return (
    <MediaAuthContext.Provider value={pw}>
      <aside className="ds-card tw-card" ref={ref} tabIndex={-1} data-testid="ds-card" data-ds-text="">
        {s ? <p className="tw-trip"><b>{title}</b>{state}</p> : <><h2>{title}</h2><p className="tw-trip">{state}，{stops.length} 站{all.length > 0 ? `，${all.length} 張相片` : ''}</p></>}
        {s ? <div className="tw-stop">
          {photo && <AuthImage key={photo.url} className="tw-photo" data-testid="tw-photo" src={photo.url} alt={photo.caption ?? s.title} />}
          <div className="tw-said" aria-live="polite">
            <p className="tw-when">第 {s.day} 天{s.time && <time>{s.time}</time>}</p>
            <p className={`tw-words${[...words].length > 26 ? ' is-long' : ''}${photo ? '' : ' is-alone'}${s.quote ? ' is-quote' : ''}`} data-testid="ds-now">{s.quote ? `「${s.quote}」` : s.title}</p>
            {s.photos.length > 1 && <div className="tw-more" role="group" aria-label="這一站的相片">{s.photos.map((p, i) => <button key={p.url} type="button" aria-label={`第 ${i + 1} 張相片`} aria-pressed={i === n} onClick={() => setPick({ at, n: i })}><AuthImage src={p.thumb ?? thumbOf(p.url)} alt="" /></button>)}</div>}
          </div>
        </div> : all.length > 0 && <div className="tw-all" role="group" aria-label="整趟的相片" data-testid="tw-all">{all.map((x, i) => <button key={`${x.p.url}|${i}`} type="button" aria-label={`走到${x.name}`} title={x.name} onClick={() => onTurn(x.i)}><AuthImage src={x.p.thumb ?? thumbOf(x.p.url)} alt="" /></button>)}</div>}
        <div className="ds-turn">
          {s && <button type="button" data-testid="ds-newer" onClick={() => onTurn(at - 1)}>{at === 1 ? '整趟相片' : '上一站'}</button>}
          <button type="button" data-testid="ds-older" disabled={at >= stops.length} onClick={() => onTurn(at + 1)}>{s ? '下一站' : '從第一站走起'}</button>
          {children}
        </div>
        {ahead && <span className="tw-ahead" aria-hidden="true"><AuthImage key={ahead.url} src={ahead.url} alt="" /></span>}
      </aside>
    </MediaAuthContext.Provider>
  )
})

/** 整趟的路：一天一段、一站一點，有相片的比較大。拖它就是走路 */
export function TripRoute({ trip, narrow, onTurn }: { trip: Walk; narrow: boolean; onTurn: (n: number) => void }) {
  const { stops, at } = trip, n = stops.length, s = stops[at - 1]
  const days = stops.flatMap((x, i) => (i === 0 || stops[i - 1]!.date !== x.date ? [{ date: x.date, i: i + 1 }] : []))
  const left = (i: number) => `${(i / n) * 100}%`
  return (
    <div className="tw-route" data-testid="tw-route" data-ds-text="">
      <div className="tw-days">{days.map((d, k) => <button key={d.date} type="button" aria-current={d.date === s?.date ? 'true' : undefined} style={{ left: left(d.i), ...(days[k + 1] ? { maxWidth: `${((days[k + 1]!.i - d.i) / n) * 100}%` } : {}) }} className={k > 0 && k === days.length - 1 && n - d.i < n * 0.12 ? 'is-end' : undefined} onClick={() => onTurn(d.i)}>{narrow ? md(d.date) : sayMd(d.date)}<span>週{weekdayZh(d.date)}</span></button>)}</div>
      <div className="tw-line">
        <div className="tw-dots" aria-hidden="true"><b style={{ width: left(at) }} /><i className={`been${at === 0 ? ' at' : ''}`} style={{ left: 0 }} />{stops.map((x, i) => <i key={i} className={`${x.photos.length > 0 ? 'has' : ''}${i < at ? ' been' : ''}${i + 1 === at ? ' at' : ''}`} style={{ left: left(i + 1) }} />)}</div>
        <input type="range" min={0} max={n} value={at} aria-label="走到這趟的哪一站" aria-valuetext={s ? `${sayMd(s.date)} ${s.time} ${s.title}` : '整趟的相片'} onChange={(e) => onTurn(Number(e.target.value))} />
      </div>
    </div>
  )
}
