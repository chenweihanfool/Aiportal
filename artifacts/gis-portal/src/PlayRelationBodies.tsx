// 玩樂（travel）與關係（social）面向的明細元件（幸福指數 v4）；純函式在 playView.ts、relationView.ts。
import { useState, type FormEvent } from 'react'
import { CV, FONT } from './theme'
import { FormulaPanel, SupportStats } from './panelUi'
import { taipeiDateOf } from './companion'
import { useAsync } from './homeHooks'
import {
  WORK_KINDS, apiDeletePlayWork, apiFetchPlayWorks, apiPostPlayWork, playEventIcon, remainText, starsText, validateWorkForm,
  type PlayData, type WorkKind,
} from './playView'
import { coreChangeLines, coreStateIcon, coreStateLabel, daysAgoText, gapText, type RelationData } from './relationView'

const muted = { fontFamily: FONT.mono, fontSize: '0.64rem', color: CV.steelDim } as const
const field = { background: CV.panelDeep, color: CV.ink, border: `1px solid ${CV.line}`, borderRadius: '4px', padding: '4px 6px', fontSize: '0.74rem' } as const

/** 登記作品小表單＋最近手動登記的作品（可刪）。沒有密碼（未解鎖）時只顯示提示。 */
function PlayWorksSection({ pw }: { pw: string | null }) {
  const works = useAsync(pw, apiFetchPlayWorks)
  const today = taipeiDateOf(new Date().toISOString())
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<WorkKind>('game')
  const [stars, setStars] = useState(4)
  const [date, setDate] = useState(today)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  if (!pw) return <p style={muted}>解鎖後可以登記玩過看過的作品。</p>

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const bad = validateWorkForm({ title, kind, stars, date }, today)
    if (bad) { setErr(bad); return }
    setBusy(true)
    setErr(null)
    try {
      await apiPostPlayWork(pw, { date, title: title.trim(), kind, stars })
      setTitle('')
      works.reload()
    } catch (x) {
      setErr(x instanceof Error ? x.message : '登記失敗')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id: number, name: string) => {
    if (!window.confirm(`刪除「${name}」？`)) return
    setErr(null)
    try {
      await apiDeletePlayWork(pw, id)
      works.reload()
    } catch (x) {
      setErr(x instanceof Error ? x.message : '刪除失敗')
    }
  }

  return (
    <div data-testid="play-works" style={{ marginTop: '0.8rem', paddingTop: '0.7rem', borderTop: `1px dashed ${CV.line}` }}>
      <div style={{ fontSize: '0.78rem', fontWeight: 600, color: CV.ink, marginBottom: '0.4rem' }}>登記作品</div>
      <form onSubmit={submit} style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
        <input aria-label="作品名稱" placeholder="作品名稱" value={title} onChange={(e) => setTitle(e.target.value)} style={{ ...field, flex: '1 1 8rem' }} maxLength={120} />
        <select aria-label="類型" value={kind} onChange={(e) => setKind(e.target.value as WorkKind)} style={field}>
          {WORK_KINDS.map((k) => <option key={k.value} value={k.value}>{k.icon} {k.label}</option>)}
        </select>
        <select aria-label="星數" value={stars} onChange={(e) => setStars(Number(e.target.value))} style={field}>
          {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{starsText(n)}</option>)}
        </select>
        <input aria-label="日期" type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} style={field} />
        <button type="submit" disabled={busy} style={{ ...field, cursor: 'pointer', color: CV.amberDim }}>{busy ? '送出中…' : '登記'}</button>
      </form>
      {err && <div role="alert" style={{ fontSize: '0.7rem', color: CV.crit, marginTop: '0.3rem' }}>{err}</div>}
      {works.error && !works.data && <div style={{ ...muted, marginTop: '0.4rem' }}>作品紀錄讀取失敗</div>}
      {works.data && works.data.length > 0 && (
        <ul style={{ listStyle: 'none', margin: '0.5rem 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: '4px' }} aria-label="最近登記的作品">
          {works.data.slice(0, 10).map((w) => (
            <li key={w.id} style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.72rem', color: CV.steel }}>
              <span style={muted}>{w.date.slice(5)}</span>
              <span aria-hidden>{playEventIcon('work', w.kind)}</span>
              <span style={{ flex: 1 }}>{w.title}</span>
              <span style={{ color: CV.amberDim }}>{starsText(w.stars)}</span>
              <button type="button" onClick={() => void remove(w.id, w.title)} aria-label={`刪除 ${w.title}`} style={{ ...field, cursor: 'pointer', padding: '1px 6px' }}>刪除</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function PlayBody({ play, pw }: { play: PlayData; pw: string | null }) {
  const items = [
    { label: '玩樂分', value: play.score !== null ? String(play.score) : '—', formula: '體驗池換算成 0–100 的分數，再加期待加分' },
    { label: '體驗池', value: String(Math.round(play.pool * 10) / 10), formula: '近期體驗（旅行、新店、作品）剩餘點數的總和；每筆給點數後依半衰期慢慢退（餘韻）' },
    { label: '期待加分', value: play.hasUpcomingTrip ? `+${play.anticipation}` : '無', formula: '有已排定但還沒發生的旅行再加分' },
  ]
  return (
    <>
      <SupportStats items={items} />
      <div data-testid="play-events" style={{ marginTop: '0.7rem' }}>
        <div style={{ fontSize: '0.78rem', fontWeight: 600, color: CV.ink, marginBottom: '0.3rem' }}>近期體驗</div>
        {play.events.length === 0 ? (
          <p style={muted}>最近沒有體驗紀錄。</p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {play.events.map((e, i) => (
              <li key={`${e.date}-${e.title}-${i}`} style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.72rem', color: CV.steel }}>
                <span style={muted}>{e.date.slice(5)}</span>
                <span aria-hidden>{playEventIcon(e.kind, e.workKind)}</span>
                <span style={{ flex: 1 }}>{e.title}</span>
                {e.stars !== undefined && <span style={{ color: CV.amberDim }}>{starsText(e.stars)}</span>}
                <span style={muted} title={`原給 ${remainText(e.points)} 點，半衰期 ${e.halfLife} 天`}>剩 {remainText(e.remain)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <PlayWorksSection pw={pw} />
      <FormulaPanel rows={[
        { label: '玩樂（來源：遊記＋美食地圖＋作品紀錄）', formula: '玩樂分 ＝ 體驗池換算分 ＋ 期待加分（有排定的旅行）。每個體驗（旅行、新店、作品）給點數，作品依星數給點；點數隨半衰期慢慢退，剩餘點數加總就是體驗池' },
        ...items,
      ]} />
    </>
  )
}

export function RelationBody({ relation }: { relation: RelationData }) {
  const items = [
    { label: '照顧率', value: relation.careScore !== null ? String(relation.careScore) : '—', formula: '核心圈裡有多少人在他們各自的節奏內被聯絡到（超過節奏就扣）' },
    { label: '好時光', value: relation.goodTimeScore !== null ? String(relation.goodTimeScore) : '—', formula: '最近有沒有好好相處：見面、通話等高品質互動的累積（工作接觸不算）' },
  ]
  const changes = coreChangeLines(relation)
  return (
    <>
      <SupportStats items={items} />
      {changes.length > 0 && (
        <div data-testid="core-changes" style={{ marginTop: '0.5rem', fontSize: '0.72rem', color: CV.steel, lineHeight: 1.6 }}>
          {changes.map((l) => <div key={l}>{l}</div>)}
        </div>
      )}
      <div data-testid="core-circle" style={{ marginTop: '0.7rem' }}>
        <div style={{ fontSize: '0.78rem', fontWeight: 600, color: CV.ink, marginBottom: '0.3rem' }}>核心圈</div>
        {relation.core.length === 0 ? (
          <p style={muted}>核心圈還沒長出來：互動累積夠了系統會自動加入。</p>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {relation.core.map((p) => (
              <li key={p.name} style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.74rem', color: CV.steel }}>
                <span aria-label={coreStateLabel(p.state)} title={coreStateLabel(p.state)}>{coreStateIcon(p.state)}</span>
                <span style={{ flex: 1 }}>{p.name}</span>
                <span style={muted}>{daysAgoText(p.daysSince)}</span>
                <span style={muted}>{gapText(p.gapDays)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <FormulaPanel rows={[
        { label: '關係（計入幸福指數）', formula: 'socialScore ＝ 0.6 × 照顧率 ＋ 0.4 × 好時光。核心圈由系統依互動自動長出來（不用手動維護）；工作接觸不算' },
        ...items,
      ]} />
    </>
  )
}
