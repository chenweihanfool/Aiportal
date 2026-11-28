// 幸福值旁的「▲ n 今天」：做成按鈕，點開小對話框列出事件明細（規格 A2）。
// 不放在其他 button 裡面（巢狀 button 不合法）；呼叫端要把它跟外層按鈕並排。Esc 關閉、關閉後焦點回到按鈕。
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { signedText, todayDeltaText, todayItemsTotal, type HhiToday } from './boardView'
import { dimensionOf, DIMENSION_FALLBACK_COLOR } from './dimensions'

export function TodayDelta({ today, className, testId = 'hhi-today', style, withComponents }: {
  today: HhiToday
  className?: string
  testId?: string
  style?: CSSProperties
  /** 按鈕文字後面接的補充（例如各面向變化） */
  withComponents?: string
}) {
  const [open, setOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const td = todayDeltaText(today)
  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); btnRef.current?.focus() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open])
  const total = todayItemsTotal(today.items)
  return (
    <>
      <button ref={btnRef} type="button" className={`td-btn ${className ?? ''}`} data-testid={testId} data-tone={td.tone} aria-haspopup="dialog" aria-expanded={open}
        style={style} title={withComponents ? `各面向變化：${withComponents}（點開看明細）` : '點開看今天的變化明細'}
        onClick={(e) => { e.stopPropagation(); setOpen(true) }}>
        {td.text}
      </button>
      {open && (
        <div className="td-overlay" onClick={() => { setOpen(false); btnRef.current?.focus() }}>
          <div className="td-box" role="dialog" aria-modal="true" aria-label="今天幸福值的變化明細" data-testid="today-detail" onClick={(e) => e.stopPropagation()}>
            <div className="td-head">
              <b>今天 {td.text.replace(' 今天', '')}</b>
              <span className="td-since">相對 {today.since ? today.since.slice(0, 10) : '上一筆'} 的 {today.previous}</span>
              <button ref={closeRef} type="button" className="td-close" aria-label="關閉" onClick={() => { setOpen(false); btnRef.current?.focus() }}>✕</button>
            </div>
            {today.items.length === 0 ? (
              <p className="td-empty">{todayDeltaText(today).tone === 'flat' ? '今天沒有變化。' : '這個變化沒有事件明細。'}</p>
            ) : (
              <ul className="td-list">
                {today.items.map((it, i) => {
                  const meta = it.dim ? dimensionOf(it.dim) : null
                  return (
                    <li key={`${it.label}-${i}`} className="td-row" data-testid="today-detail-item" style={{ ['--dim' as string]: meta?.color ?? DIMENSION_FALLBACK_COLOR }}>
                      <span className="td-dim">{meta ? `${meta.icon} ${meta.label}` : '其他'}</span>
                      <span className="td-label">{it.label}</span>
                      <b className="td-val" data-dir={it.value > 0 ? 'up' : it.value < 0 ? 'down' : 'flat'}>{signedText(it.value)}</b>
                    </li>
                  )
                })}
              </ul>
            )}
            <div className="td-total" data-testid="today-detail-total"><span>合計</span><b>{signedText(total)}</b></div>
          </div>
        </div>
      )}
    </>
  )
}
