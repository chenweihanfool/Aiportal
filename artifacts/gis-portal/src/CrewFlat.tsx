// 「誰在一起」的文字版（6.5.0）：場景起不來時，同樣的內容用字講。
import { useMemo } from 'react'
import { BackToOrigin } from './BackToOrigin'
import { crewHash, crewOf } from './dimscene/crew'
import { isoAt, sayYmd } from './dimscene/types'
import { DOSSIER_KIND_LABEL } from './dossier'
import { buildIndex } from './graphInsights'
import { apiFetchHermesGraph } from './hermesGraphApi'
import { useAsync } from './homeHooks'
import { taipeiDate } from './homeView'
import { goto } from './navBack'
import { apiFetchTopicsData } from './statsApi'
import { thingHash } from './timeRulerModel'

const load = (pw: string) => Promise.all([apiFetchHermesGraph(pw).catch(() => null), apiFetchTopicsData(pw).catch(() => null)])
export function CrewFlat({ who, pw }: { who: string | null; pw: string }) {
  const res = useAsync(pw, load), today = taipeiDate(new Date())
  const c = useMemo(() => { const [g, t] = res.data ?? []; return g?.available && g.graph ? crewOf(today, buildIndex(g.graph), t?.value?.topics ?? null, who) : null }, [res.data, today, who])
  const back = <BackToOrigin className="hsk-back" fallback={<button type="button" className="nav-back hsk-back" onClick={() => goto('#past/dossier')}>‹ 回到 案件與人</button>} />
  if (!c || c.all.length === 0) return <section className="hsk-in" data-testid="crew-flat">{back}<p>{!res.data ? '打開中…' : !c ? '關係暫時讀不到，晚點再來看。' : c.known ? '知道有它，還沒有寫到發生過的事。' : '找不到這個名字。'}</p></section>
  const busy = c.beat.map((n, w) => ({ n, w })).filter((x) => x.n > 0).reverse()
  return (
    <section className="hsk-in" data-testid="crew-flat" aria-label={`${c.name}，誰在一起`}>
      {back}
      <h1>{c.name}</h1>
      <p className="hsk-lead">共 {c.all.length} 件事。{c.busiest}{res.data?.[1]?.value ? '' : '知識暫時讀不到。'}<button type="button" className="hsk-link" onClick={() => goto(thingHash(c.kind, c.name))}>沿著時間走</button></p>
      {(['person', 'case', 'object'] as const).map((k) => { const l = c.kin.filter((r) => r.kind === k); return l.length > 0 && (
        <div key={k} className="hsk-sec"><h2>{{ person: '一起的人', case: '一起的案子', object: '用到的東西' }[k]}</h2>
          <ol className="hsk-tl">{l.map((r) => <li key={r.name}><span>一起 {r.shared} 件，最近 {sayYmd(isoAt(r.l[0]!.ix, today), today)}</span><button type="button" onClick={() => goto(crewHash(r.kind, r.name))} aria-label={`${DOSSIER_KIND_LABEL[r.kind]} ${r.name}`}>{r.name}</button></li>)}</ol></div>) })}
      {c.know.length > 0 && <div className="hsk-sec"><h2>用得到的知識</h2><ol className="hsk-tl">{c.know.map((k) => <li key={k.topic.id}><span>{k.hits} 份紀錄來自這裡</span><button type="button" onClick={() => goto(`#knowledge/${encodeURIComponent(k.topic.id)}`)}>{k.topic.name}</button></li>)}</ol></div>}
      {busy.length > 0 && <div className="hsk-sec"><h2>每週幾件</h2><ol className="hsk-tl">{busy.map((x) => <li key={x.w}><span>{x.w === c.W - 1 ? '這一週' : c.span(x.w)}</span><b>{x.n} 件</b></li>)}</ol></div>}
    </section>
  )
}
