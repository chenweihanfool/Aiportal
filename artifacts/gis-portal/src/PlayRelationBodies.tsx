// 玩樂（travel）與關係（social）面向的明細元件（幸福指數 v4）；純函式在 playView.ts、relationView.ts。
import { useEffect, useState } from 'react'
import { CV, FONT } from './theme'
import { FormulaPanel, SupportStats } from './panelUi'
import { useAsync } from './homeHooks'
import { apiDeletePlayWork, apiFetchPlayWorks, playEventIcon, remainText, starsText, type PlayData } from './playView'
import { coreChangeLines, type RelationData } from './relationView'
import { QuickLog } from './QuickLog'
import { NearLog } from './NearLog'
import { useHhiChanged } from './HhiChanged'
import { CoreCircle, RetiredSwitch, WishList } from './HhiV4Panels'
import { relationFormulaText } from './hhiV4Api'

const muted = { fontFamily: FONT.mono, fontSize: '0.64rem', color: CV.steelDim } as const

/** 最近手動登記的作品（可刪）；新增走上面的快速登記 */
function PlayWorksList({ pw }: { pw: string }) {
  const works = useAsync(pw, apiFetchPlayWorks)
  const changed = useHhiChanged()
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    const h = () => works.reload()
    window.addEventListener('hhi-changed', h)
    return () => window.removeEventListener('hhi-changed', h)
  }, [works.reload])
  const remove = async (id: number, name: string) => {
    if (!window.confirm(`刪除「${name}」？`)) return
    setErr(null)
    try {
      await apiDeletePlayWork(pw, id)
      works.reload()
      changed()
    } catch (x) {
      setErr(x instanceof Error ? x.message : '刪除失敗')
    }
  }
  return (
    <div data-testid="play-works" style={{ marginTop: '0.8rem', paddingTop: '0.7rem', borderTop: `1px dashed ${CV.line}` }}>
      <div style={{ fontSize: '0.78rem', fontWeight: 600, color: CV.ink, marginBottom: '0.4rem' }}>登記過的作品</div>
      {err && <div role="alert" style={{ fontSize: '0.7rem', color: CV.crit, marginTop: '0.3rem' }}>{err}</div>}
      {works.error && !works.data && <div style={muted}>作品紀錄讀取失敗</div>}
      {works.data && works.data.length === 0 && <div style={muted}>還沒有登記過。</div>}
      {works.data && works.data.length > 0 && (
        <ul className="wl-list" aria-label="最近登記的作品">
          {works.data.slice(0, 10).map((w) => (
            <li key={w.id} className="wl-item">
              <span style={muted}>{w.date.slice(5)}</span>
              <span aria-hidden>{playEventIcon('work', w.kind)}</span>
              <span className="wl-name">{w.title}</span>
              <span style={{ color: CV.amberDim }}>{starsText(w.stars)}</span>
              <button type="button" className="wl-btn" onClick={() => void remove(w.id, w.title)} aria-label={`刪除 ${w.title}`}>刪除</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** 玩樂面向頁直接看得到的區塊（不收在「分數怎麼來」裡）：快速登記、近期體驗、想玩清單、登記過的作品 */
export function PlayPanel({ play, pw }: { play: PlayData; pw: string }) {
  return (
    <section className="hm-card" data-testid="play-panel" aria-label="玩樂登記與近期體驗">
      <QuickLog pw={pw} defaultTab="work" />
      <PlayEvents play={play} />
      <WishList pw={pw} />
      <PlayWorksList pw={pw} />
    </section>
  )
}

/** 關係面向頁直接看得到的區塊：核心圈與動作、快速登記、退休模式 */
export function RelationPanel({ relation, pw }: { relation: RelationData; pw: string }) {
  return (
    <section className="hm-card" data-testid="relation-panel" aria-label="核心圈與快速登記">
      <CoreChanges relation={relation} />
      <CoreCircle core={relation.core} pw={pw} />
      <NearLog pw={pw} />
      <div style={{ marginTop: '0.8rem' }}><QuickLog pw={pw} names={relation.core.map((p) => p.name)} others={relation.others} defaultTab="contact" /></div>
      <RetiredSwitch pw={pw} />
    </section>
  )
}

function CoreChanges({ relation }: { relation: RelationData }) {
  const changes = coreChangeLines(relation)
  if (changes.length === 0) return null
  return (
    <div data-testid="core-changes" style={{ fontSize: '0.72rem', color: CV.steel, lineHeight: 1.6 }}>
      {changes.map((l) => <div key={l}>{l}</div>)}
    </div>
  )
}

function PlayEvents({ play }: { play: PlayData }) {
  return (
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
  )
}

/** 面向頁「分數怎麼來」：pw 有值＝面向頁（近期體驗在 PlayPanel），null＝首頁卡片展開 */
export function PlayBody({ play, pw }: { play: PlayData; pw: string | null }) {
  const items = [
    { label: '玩樂分', value: play.score !== null ? String(play.score) : '—', formula: '體驗池換算成 0–100 的分數，再加期待加分' },
    { label: '體驗池', value: String(Math.round(play.pool * 10) / 10), formula: '近期體驗（旅行、新店、作品）剩餘點數的總和；每筆給點數後依半衰期慢慢退（餘韻）' },
    { label: '期待加分', value: play.anticipation > 0 ? `+${play.anticipation}` : '無', formula: `有已排定但還沒發生的旅行、或 30 天內上市的想玩作品給期待加分，兩者合計最多 +5${play.upcomingWishes.length > 0 ? `（目前期待：${play.upcomingWishes.join('、')}）` : ''}` },
  ]
  return (
    <>
      <SupportStats items={items} />
      {pw === null && <PlayEvents play={play} />}
      <FormulaPanel rows={[
        { label: '玩樂（來源：遊記＋美食地圖＋作品紀錄）', formula: '玩樂分 ＝ 體驗池換算分 ＋ 期待加分（排定的旅行、30 天內上市的想玩作品，合計最多 +5）。旅行日 4 點（半衰期 10 天）、新店 1／收藏 2（5 天）、作品 3★ 0.5／4★ 2／5★ 4（5 天，5★ 10 天）；點數隨半衰期慢慢退，剩餘點數加總就是體驗池' },
        ...items,
      ]} />
    </>
  )
}

export function RelationBody({ relation, pw = null }: { relation: RelationData; pw?: string | null }) {
  const items = [
    { label: '照顧率', value: relation.careScore !== null ? String(relation.careScore) : '—', formula: '核心圈裡有多少人在他們各自的節奏內被聯絡到（超過節奏就扣）' },
    { label: '好時光', value: relation.goodTimeScore !== null ? String(relation.goodTimeScore) : '—', formula: '最近有沒有好好相處：見面、通話等互動的累積，深聊、吃飯出遊、互相幫忙的點數加倍；同事看互動性質（社交算、公事不算）' },
  ]
  return (
    <>
      <SupportStats items={items} />
      {pw === null && <><CoreChanges relation={relation} /><CoreCircle core={relation.core} pw={null} /></>}
      <FormulaPanel rows={[
        { label: relation.retired ? '關係（退休模式，計入幸福指數）' : '關係（計入幸福指數）', formula: relationFormulaText(relation.retired) },
        ...items,
      ]} />
    </>
  )
}
