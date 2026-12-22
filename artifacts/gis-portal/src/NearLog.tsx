// 親近登記（6.2.0）：關係面向頁的私密登記，算進好時光。不提醒、不統計次數、不顯示距離上次多久；日期只在按「更正」後列出。
import { useRef, useState } from 'react'
import { taipeiDateOf } from './companion'
import { useHhiChanged } from './HhiChanged'
import { useAsync } from './homeHooks'
import { apiDeleteNear, apiFetchNear, apiPostNear, dayBefore } from './hhiV4Api'

export function NearLog({ pw }: { pw: string }) {
  const days = useAsync(pw, apiFetchNear)
  const changed = useHhiChanged()
  const busyRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const [fixing, setFixing] = useState(false)
  const [msg, setMsg] = useState<{ bad: boolean; text: string } | null>(null)
  const today = taipeiDateOf(new Date().toISOString())
  const has = (date: string) => days.data?.some((d) => d.date === date) === true

  const run = async (job: () => Promise<unknown>, done: string) => {
    if (busyRef.current) return // 連點擋掉
    busyRef.current = true
    setBusy(true); setMsg(null)
    try {
      await job()
      setMsg({ bad: false, text: done })
      days.reload()
      changed()
    } catch (x) {
      setMsg({ bad: true, text: x instanceof Error ? x.message : '操作失敗' })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }
  const add = (label: string, date: string) => {
    if (has(date)) { setMsg({ bad: false, text: `${label}已經記過了` }); return }
    void run(() => apiPostNear(pw, date), '記好了')
  }

  return (
    <div data-testid="near-log" style={{ marginTop: '0.8rem' }}>
      <div className="ql-row">
        <button type="button" className="ql-tab" aria-pressed={has(today)} disabled={busy} onClick={() => add('今天', today)}>♡ 今天親近</button>
        <button type="button" className="ql-tab" aria-pressed={has(dayBefore(today))} disabled={busy} onClick={() => add('昨天', dayBefore(today))}>昨天</button>
        <button type="button" className="near-fix" aria-expanded={fixing} onClick={() => setFixing(!fixing)}>更正</button>
      </div>
      {msg && <div role={msg.bad ? 'alert' : 'status'} className={`ql-msg ${msg.bad ? 'ql-err' : 'ql-ok'}`}>{msg.text}</div>}
      {fixing && (
        <ul className="wl-list" aria-label="更正登記" style={{ marginTop: '0.4rem' }}>
          {days.error && <li className="ql-muted">登記讀取失敗</li>}
          {!days.error && days.data?.length === 0 && <li className="ql-muted">目前沒有登記。</li>}
          {(days.data ?? []).map((d) => (
            <li key={d.id} className="wl-item">
              <span className="wl-name">{d.date}</span>
              <button type="button" className="wl-btn" disabled={busy} aria-label={`刪除 ${d.date}`} onClick={() => void run(() => apiDeleteNear(pw, d.id), '已刪除')}>刪除</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
