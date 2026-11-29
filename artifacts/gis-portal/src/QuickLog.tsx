// 快速登記小卡（B2、D10）：兩個分頁「玩了／看了」「跟誰聊得不錯」，一列就能送出。
// 預設首頁放一張；玩樂、關係面向頁也放同一個元件。成功後清空、提示，並呼叫 useHhiChanged() 讓首頁幸福值當次更新。
import { useRef, useState, type FormEvent } from 'react'
import { taipeiDateOf } from './companion'
import { useHhiChanged } from './HhiChanged'
import {
  CONTACT_QUALITIES, CONTACT_TYPES, apiPostContact, nameChoices, validateContact,
  type ContactQuality, type ContactType,
} from './hhiV4Api'
import { WORK_KINDS, apiPostPlayWork, starsText, validateWorkForm, type WorkKind } from './playView'

type Tab = 'work' | 'contact'

export function QuickLog({ pw, names = [], others = [], defaultTab = 'work', onLocked }: {
  pw: string | null
  /** 核心圈人名（人名下拉先列） */
  names?: readonly string[]
  /** 核心圈之外有互動的人 */
  others?: readonly string[]
  defaultTab?: Tab
  onLocked?: () => void
}) {
  const changed = useHhiChanged()
  const today = taipeiDateOf(new Date().toISOString())
  const [tab, setTab] = useState<Tab>(defaultTab)
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<WorkKind>('game')
  const [stars, setStars] = useState(4)
  const [workDate, setWorkDate] = useState(today)
  const [who, setWho] = useState('')
  const [ctype, setCtype] = useState<ContactType>('face_to_face')
  const [quality, setQuality] = useState<ContactQuality>('deep')
  const [cDate, setCDate] = useState(today)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [err, setErr] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const choices = nameChoices(names, others)

  if (!pw) {
    return (
      <section className="ql-card" data-testid="quick-log" aria-label="快速登記">
        <p className="ql-muted">解鎖後可以在這裡一列登記玩了什麼、跟誰聊得不錯。</p>
        {onLocked && <button type="button" className="ql-btn" onClick={onLocked}>解鎖</button>}
      </section>
    )
  }

  const run = async (job: () => Promise<unknown>, doneText: string, reset: () => void) => {
    if (busyRef.current) return // 重複送出擋掉（連點、Enter 連按）
    busyRef.current = true
    setBusy(true); setErr(null); setOk(null)
    try {
      await job()
      reset()
      setOk(doneText)
      changed()
    } catch (x) {
      setErr(x instanceof Error ? x.message : '登記失敗')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const submitWork = (e: FormEvent) => {
    e.preventDefault()
    const bad = validateWorkForm({ title, kind, stars, date: workDate }, today)
    if (bad) { setErr(bad); setOk(null); return }
    void run(() => apiPostPlayWork(pw, { date: workDate, title: title.trim(), kind, stars }), `已登記「${title.trim()}」，幸福值更新中`, () => { setTitle(''); setWorkDate(today) })
  }
  const submitContact = (e: FormEvent) => {
    e.preventDefault()
    const input = { date: cDate, name: who.trim(), type: ctype, quality }
    const bad = validateContact(input, today)
    if (bad) { setErr(bad); setOk(null); return }
    void run(() => apiPostContact(pw, input), `已登記跟 ${input.name} 的互動，幸福值更新中`, () => { setWho(''); setCDate(today) })
  }

  return (
    <section className="ql-card" data-testid="quick-log" aria-label="快速登記">
      <div className="ql-tabs" role="tablist" aria-label="快速登記類型">
        <button type="button" role="tab" aria-selected={tab === 'work'} className="ql-tab" onClick={() => { setTab('work'); setErr(null); setOk(null) }}>🎮 玩了／看了</button>
        <button type="button" role="tab" aria-selected={tab === 'contact'} className="ql-tab" onClick={() => { setTab('contact'); setErr(null); setOk(null) }}>🫶 跟誰聊得不錯</button>
      </div>
      {tab === 'work' ? (
        <form onSubmit={submitWork} className="ql-row" data-testid="quick-log-work">
          <input aria-label="作品名稱" placeholder="名稱" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className="ql-in ql-grow" />
          <select aria-label="類型" value={kind} onChange={(e) => setKind(e.target.value as WorkKind)} className="ql-in">
            {WORK_KINDS.map((k) => <option key={k.value} value={k.value}>{k.icon} {k.label}</option>)}
          </select>
          <select aria-label="星數" value={stars} onChange={(e) => setStars(Number(e.target.value))} className="ql-in">
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{starsText(n)}</option>)}
          </select>
          <input aria-label="日期" type="date" value={workDate} max={today} onChange={(e) => setWorkDate(e.target.value)} className="ql-in" />
          <button type="submit" disabled={busy} className="ql-btn">{busy ? '送出中…' : '登記'}</button>
        </form>
      ) : (
        <form onSubmit={submitContact} className="ql-row" data-testid="quick-log-contact">
          <input aria-label="人名" placeholder="人名（可選可打）" list="ql-names" value={who} onChange={(e) => setWho(e.target.value)} maxLength={40} className="ql-in ql-grow" />
          <datalist id="ql-names">{choices.map((n) => <option key={n} value={n} />)}</datalist>
          <select aria-label="方式" value={ctype} onChange={(e) => setCtype(e.target.value as ContactType)} className="ql-in">
            {CONTACT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
          <select aria-label="品質" value={quality} onChange={(e) => setQuality(e.target.value as ContactQuality)} className="ql-in">
            {CONTACT_QUALITIES.map((q) => <option key={q.value} value={q.value}>{q.label}</option>)}
          </select>
          <input aria-label="日期" type="date" value={cDate} max={today} onChange={(e) => setCDate(e.target.value)} className="ql-in" />
          <button type="submit" disabled={busy} className="ql-btn">{busy ? '送出中…' : '登記'}</button>
        </form>
      )}
      {err && <div role="alert" className="ql-msg ql-err">{err}</div>}
      {ok && <div role="status" className="ql-msg ql-ok" data-testid="quick-log-ok">{ok}</div>}
    </section>
  )
}

