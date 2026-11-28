// 幸福指數 v4 補齊版的面向頁小面板：想玩清單（B3）、核心圈動作（D7）、退休模式開關（D12）。
import { useState, type FormEvent } from 'react'
import { taipeiDateOf } from './companion'
import { useHhiChanged } from './HhiChanged'
import { useAsync } from './homeHooks'
import {
  apiAddWish, apiDeleteWish, apiDoneWish, apiFetchMarks, apiFetchRetired, apiFetchWishes, apiPutMark, apiPutRetired,
  nextMark, retiredLogLine, upcomingWishDays, validateWishForm, type MarkAction,
} from './hhiV4Api'
import { WORK_KINDS, playEventIcon, starsText, type WorkKind } from './playView'
import { coreStateIcon, coreStateLabel, daysAgoText, gapText, outWarning, type CorePerson } from './relationView'

const errText = (x: unknown, fb: string) => (x instanceof Error ? x.message : fb)

/** 想玩清單：新增、刪除（confirm）、「玩過了」→ 選星數與日期 → done；30 天內上市的標出期待加分 */
export function WishList({ pw }: { pw: string | null }) {
  const wishes = useAsync(pw, apiFetchWishes)
  const changed = useHhiChanged()
  const today = taipeiDateOf(new Date().toISOString())
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<WorkKind>('game')
  const [release, setRelease] = useState('')
  const [doneId, setDoneId] = useState<number | null>(null)
  const [stars, setStars] = useState(4)
  const [doneDate, setDoneDate] = useState(today)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (!pw) return null

  const act = async (job: () => Promise<unknown>, after?: () => void) => {
    if (busy) return
    setBusy(true); setErr(null)
    try { await job(); after?.(); wishes.reload(); changed() } catch (x) { setErr(errText(x, '操作失敗')) } finally { setBusy(false) }
  }
  const add = (e: FormEvent) => {
    e.preventDefault()
    const bad = validateWishForm({ title, kind, releaseDate: release })
    if (bad) { setErr(bad); return }
    void act(() => apiAddWish(pw, { title: title.trim(), kind, ...(release ? { releaseDate: release } : {}) }), () => { setTitle(''); setRelease('') })
  }
  const list = wishes.data ?? []
  const soon = list.filter((w) => upcomingWishDays(w, today) !== null).length

  return (
    <div data-testid="wish-list" style={{ marginTop: '0.8rem', paddingTop: '0.7rem', borderTop: '1px dashed var(--c-line-strong)' }}>
      <div style={{ fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.4rem' }}>想玩／想看清單{soon > 0 ? `（${soon} 個 30 天內上市，有期待加分）` : ''}</div>
      <form onSubmit={add} className="ql-row">
        <input aria-label="想玩名稱" placeholder="名稱" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className="ql-in ql-grow" />
        <select aria-label="想玩類型" value={kind} onChange={(e) => setKind(e.target.value as WorkKind)} className="ql-in">
          {WORK_KINDS.map((k) => <option key={k.value} value={k.value}>{k.icon} {k.label}</option>)}
        </select>
        <label className="ql-muted" style={{ margin: 0, display: 'inline-flex', gap: 4, alignItems: 'center' }}>上市日
          <input aria-label="上市日（可空）" type="date" value={release} onChange={(e) => setRelease(e.target.value)} className="ql-in" />
        </label>
        <button type="submit" disabled={busy} className="ql-btn">新增</button>
      </form>
      {err && <div role="alert" className="ql-msg ql-err">{err}</div>}
      {wishes.error && !wishes.data && <p className="ql-muted">想玩清單讀取失敗</p>}
      {list.length === 0 && wishes.data && <p className="ql-muted" style={{ marginTop: '0.4rem' }}>清單是空的。</p>}
      {list.length > 0 && (
        <ul className="wl-list" aria-label="想玩清單" style={{ marginTop: '0.5rem' }}>
          {list.map((w) => {
            const d = upcomingWishDays(w, today)
            return (
              <li key={w.id} className="wl-item" data-testid="wish-item">
                <span aria-hidden>{playEventIcon('work', w.kind)}</span>
                <span className="wl-name">{w.title}</span>
                {w.releaseDate && <span className="ql-muted" style={{ margin: 0 }}>{w.releaseDate.slice(5)} 上市{d !== null ? `（${d === 0 ? '今天' : `${d} 天後`}・期待加分中）` : ''}</span>}
                {doneId === w.id ? (
                  <>
                    <select aria-label="星數" value={stars} onChange={(e) => setStars(Number(e.target.value))} className="ql-in">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{starsText(n)}</option>)}</select>
                    <input aria-label="玩過日期" type="date" value={doneDate} max={today} onChange={(e) => setDoneDate(e.target.value)} className="ql-in" />
                    <button type="button" className="wl-btn" disabled={busy} onClick={() => void act(() => apiDoneWish(pw, w.id, { date: doneDate, stars }), () => setDoneId(null))}>確定</button>
                    <button type="button" className="wl-btn" onClick={() => setDoneId(null)}>取消</button>
                  </>
                ) : (
                  <>
                    <button type="button" className="wl-btn" onClick={() => { setDoneId(w.id); setDoneDate(today) }}>玩過了</button>
                    <button type="button" className="wl-btn" aria-label={`刪除 ${w.title}`} onClick={() => { if (window.confirm(`從清單刪除「${w.title}」？`)) void act(() => apiDeleteWish(pw, w.id)) }}>刪除</button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** 核心圈：每位成員可切換 釘選📌／日常🏠／移出；被移出的人列在下方可復原；可輸入名字釘選不在圈內的人 */
export function CoreCircle({ core, pw }: { core: readonly CorePerson[]; pw: string | null }) {
  const marks = useAsync(pw, apiFetchMarks)
  const changed = useHhiChanged()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const markOf = (n: string) => marks.data?.find((m) => m.name === n) ?? { name: n, pinned: false, daily: false, removed: false }
  const removed = (marks.data ?? []).filter((m) => m.removed)

  const apply = async (n: string, action: MarkAction, cur?: { pinned: boolean; daily: boolean; removed: boolean }) => {
    if (!pw || busy) return
    setBusy(true); setErr(null)
    try { await apiPutMark(pw, n, nextMark(cur ?? markOf(n), action)); marks.reload(); changed() } catch (x) { setErr(errText(x, '更新失敗')) } finally { setBusy(false) }
  }

  return (
    <div data-testid="core-circle" style={{ marginTop: '0.7rem' }}>
      <div style={{ fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.3rem' }}>核心圈</div>
      {core.length === 0 ? (
        <p className="ql-muted">核心圈還沒長出來：互動累積夠了系統會自動加入。</p>
      ) : (
        <ul className="cc-list">
          {core.map((p) => {
            const m = { pinned: p.pinned, daily: p.daily, removed: false }
            const warn = outWarning(p)
            return (
              <li key={p.name} className="cc-item" data-testid="core-person" data-state={p.state}>
                <span aria-label={coreStateLabel(p.state)} title={coreStateLabel(p.state)}>{coreStateIcon(p.state)}</span>
                <span className="cc-name">{p.name}{p.state === 'daily' ? <span className="ql-muted" style={{ margin: '0 0 0 6px' }}>日常</span> : null}</span>
                {p.state !== 'daily' && <span className="ql-muted" style={{ margin: 0 }}>{p.lastDate ? daysAgoText(p.daysSince) : '—'}・{gapText(p.gapDays)}</span>}
                {warn && <span className="cc-warn" data-testid="out-warning">{warn}</span>}
                {pw && (
                  <>
                    <button type="button" className="cc-btn" aria-pressed={p.pinned} disabled={busy} title="釘選：不會被移出" aria-label={`${p.pinned ? '取消釘選' : '釘選'} ${p.name}`} onClick={() => void apply(p.name, p.pinned ? 'unpin' : 'pin', m)}>📌</button>
                    <button type="button" className="cc-btn" aria-pressed={p.daily} disabled={busy} title="日常：同住家人，不算照顧率；好時光只算有品質的互動" aria-label={`${p.daily ? '取消日常' : '標為日常'} ${p.name}`} onClick={() => void apply(p.name, p.daily ? 'undaily' : 'daily', m)}>🏠</button>
                    <button type="button" className="cc-btn" disabled={busy} title="移出核心圈" aria-label={`移出 ${p.name}`} onClick={() => { if (window.confirm(`把「${p.name}」移出核心圈？之後可以在下方復原。`)) void apply(p.name, 'remove', m) }}>移出</button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {removed.length > 0 && (
        <div data-testid="core-removed" style={{ marginTop: '0.5rem' }}>
          <div className="ql-muted">已移出（可復原）</div>
          <ul className="cc-list">
            {removed.map((m) => (
              <li key={m.name} className="cc-item"><span className="cc-name">{m.name}</span>
                <button type="button" className="cc-btn" disabled={busy} aria-label={`復原 ${m.name}`} onClick={() => void apply(m.name, 'restore', m)}>復原</button></li>
            ))}
          </ul>
        </div>
      )}
      {pw && (
        <form className="ql-row" style={{ marginTop: '0.5rem' }} onSubmit={(e) => { e.preventDefault(); const n = name.trim(); if (!n) { setErr('請輸入名字'); return } void apply(n, 'pin').then(() => setName('')) }}>
          <input aria-label="釘選的人名" placeholder="輸入名字釘選不在圈內的人" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className="ql-in ql-grow" />
          <button type="submit" disabled={busy} className="ql-btn">📌 釘選</button>
        </form>
      )}
      {err && <div role="alert" className="ql-msg ql-err">{err}</div>}
    </div>
  )
}

/** 退休模式開關：顯示切換日與歷次紀錄，切換前 confirm；放在關係面向頁底部（設定頁目前沒有一般設定區） */
export function RetiredSwitch({ pw }: { pw: string | null }) {
  const st = useAsync(pw, apiFetchRetired)
  const changed = useHhiChanged()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (!pw) return null
  const on = st.data?.on === true
  const toggle = async () => {
    if (busy || !st.data) return
    const next = !on
    if (!window.confirm(next ? '開啟退休模式？關係分改成 0.45 照顧＋0.25 好時光＋0.3 廣度，之後幸福值的算法會跟著改變。' : '關閉退休模式，關係分改回一般算法？')) return
    setBusy(true); setErr(null)
    try { await apiPutRetired(pw, next); st.reload(); changed() } catch (x) { setErr(errText(x, '切換失敗')) } finally { setBusy(false) }
  }
  const lines = (st.data?.log ?? []).map(retiredLogLine).filter((l) => l !== '')
  return (
    <div data-testid="retired-switch" style={{ marginTop: '0.8rem', paddingTop: '0.7rem', borderTop: '1px dashed var(--c-line-strong)' }}>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.78rem', minHeight: 36 }}>
        <input type="checkbox" role="switch" checked={on} disabled={busy || !st.data} onChange={() => void toggle()} style={{ width: 20, height: 20 }} />
        退休模式{on ? '（開啟中）' : ''}
      </label>
      {st.data?.since && <div className="ql-muted">切換日：{st.data.since}</div>}
      {lines.length > 0 && <div className="ql-muted" data-testid="retired-log">歷次紀錄：{lines.join('、')}</div>}
      {st.error && !st.data && <div className="ql-muted">退休模式狀態讀取失敗</div>}
      {err && <div role="alert" className="ql-msg ql-err">{err}</div>}
    </div>
  )
}
