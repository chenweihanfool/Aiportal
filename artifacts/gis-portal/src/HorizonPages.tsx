// 山海舞台上的四種頁（6.0.0）：今天、過得怎樣、記得什麼、事情頁。「往哪裡走」在 WayPage.tsx。
import { useEffect, useMemo, useState, type ReactNode, type Ref } from 'react'
import { BackToOrigin } from './BackToOrigin'
import { DIMENSIONS } from './dimensions'
import { dimHash } from './dimensionPageModel'
import { openMemory, openOmni, type Find } from './horizonActions'
import type { HorizonStageProps } from './HorizonStage'
import { change, dateAt, DAYS, dayIndex, headline, hitMeta, sayDate, sayDay, seaWords, TODAY, type Note, type Power, type Terrain } from './horizonModel'
import type { Goal } from './goalsModel'
import { fullOf, MEM_KINDS, mergeThing, noteHref, thatDay, type Link, type MemItem, type MemKind, type Thing } from './memoryModel'
import type { TodaySignal } from './meridianHomeModel'
import { goto, gotoLateral } from './navBack'
import { apiSearchPreview } from './omniSearchApi'
import { isSearchKind, kindLabel, type SearchHit, type SearchPreview } from './omniSearchModel'

/** 目標代號與度數是給系統看的，這裡講人話 */
export const titleOf = (s: TodaySignal): string => s.title.replace(/^G-\d+ /, '')
export const tagOf = (s: TodaySignal): string => (s.kind === 'drift' ? (s.tagClass === 'tag-crit' ? '離得有點遠' : '偏了一點') : s.tag || s.kicker)
const signed = (n: number | null): string => (n === null ? '—' : n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')

/** 中文後面接數字時空一格 */
const gap = (s: string): string => (/^\d/.test(s) ? ` ${s}` : s)

export interface Time { day: number; setDay: (v: number) => void; todayIso: string; terrain: Terrain }

function Line({ values, color }: { values: ReadonlyArray<number | null>; color: string }) {
  const have = values.filter((v): v is number => v !== null)
  if (have.length < 2) return <span className="hsk-src">紀錄還不夠</span>
  const lo = Math.min(...have) - 1, hi = Math.max(...have) + 1
  let pen = false, d = ''
  values.forEach((v, i) => {
    if (v === null) { pen = false; return }
    d += `${pen ? 'L' : 'M'}${(i / (values.length - 1) * 100).toFixed(1)},${(32 - (v - lo) / (hi - lo) * 30).toFixed(1)}`
    pen = true
  })
  return <svg viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true"><path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>
}

export function DimLines({ V, only }: { V: Terrain['V']; only?: readonly string[] }) {
  return (
    <ul className="hsk-dims">
      {DIMENSIONS.map((d, k) => {
        if (only && !only.includes(d.key)) return null
        const v = V[k]![TODAY]!, c = change(V[k]!, TODAY, 14)
        return (
          <li key={d.key}>
            <button type="button" onClick={() => goto(dimHash(d.key))} aria-label={`沿著${d.label}的稜線走`}>{d.label}</button>
            <b>{v === null ? '—' : Math.round(v)}</b><Line values={V[k]!.slice(-30)} color={d.color} />
            <em className={c === null || c === 0 ? '' : c > 0 ? 'up' : 'dn'}>{signed(c)}</em>
          </li>
        )
      })}
    </ul>
  )
}

/** 一行一件事的清單，全站同一個樣子 */
export function Rows({ items, empty }: { items: ReadonlyArray<{ key: string; title: string; sub?: string; go: () => void }>; empty: string }) {
  if (items.length === 0) return <p className="hsk-src">{empty}</p>
  return <ul className="hsk-do">{items.map((x) => <li key={x.key}><button type="button" onClick={x.go}><b>{x.title}</b>{x.sub && <span>{x.sub}</span>}</button></li>)}</ul>
}
const linkRows = (ls: readonly Link[]) => ls.map((l) => ({ key: l.href, title: l.label, sub: l.sub, go: () => goto(l.href) }))

function Scrub({ time, out, tail }: { time: Time; out: string; tail?: ReactNode }) {
  return (
    <div className="hsk-scrub">
      <output htmlFor="hsk-day" data-testid="hsk-out">{out}{time.day !== TODAY && <button type="button" className="hsk-link" data-testid="hsk-today" onClick={() => time.setDay(TODAY)}>回到今天</button>}{tail}</output>
      <span>90 天前</span>
      <input id="hsk-day" data-testid="hsk-day" type="range" min={0} max={DAYS - 1} value={time.day} aria-label="拖動時間，看那一天" aria-valuetext={out} onChange={(e) => time.setDay(Number(e.target.value))} />
      <span>今天</span>
    </div>
  )
}

// ── 今天 ──
export function HomePage(p: HorizonStageProps & { time: Time; power: Power; onPower: (v: Power) => void }) {
  const { day, todayIso, terrain: { V, total } } = p.time
  const shown = total[day]!, diff = change(total, day, 7), label = sayDay(day, todayIso)
  const calmK = DIMENSIONS.findIndex((d) => d.key === 'calm')
  const [h1, h2] = headline(V, day)
  return (
    <>
      <section className="hsk-hero hsk-in" aria-label="今天">
        <button type="button" className="hsk-score" data-testid="home-hhi-open" aria-haspopup="dialog" onClick={p.onOpenHhi} aria-label={`${label}幸福指數 ${shown === null ? '沒有紀錄' : Math.round(shown)}，點開看幸福指數明細`}>
          <b data-testid="home-hhi-score">{shown === null ? '' : Math.round(shown)}</b>
          <span>{shown === null ? `${label}沒有分數` : <><em>{diff === null ? '' : diff === 0 ? '持平' : signed(diff)}</em>{label}{diff === null ? '' : '，比前一週'}</>}</span>
        </button>
        <div className="hsk-say">
          <h1><span>{h1}</span><span>{h2}</span></h1>
          <p>{day === TODAY ? p.sentence : <button type="button" className="hsk-link" onClick={() => p.onOpenDay(dateAt(day, todayIso))}>翻開 {label}那一天</button>}</p>
        </div>
        <Scrub time={p.time} out={`${label}：${seaWords(calmK >= 0 ? V[calmK]![day]! : null)}`} />
      </section>
      <div className="hsk-body">
        <div className="hsk-in">
          <div className="hsk-grid">
            <section>
              <h2>今天知道這些就好</h2>
              {p.signals.length === 0 && <p className="hsk-src">今天沒有要特別留意的事。</p>}
              <ul className="hsk-do" data-testid="today-signals">
                {p.signals.map((s) => <li key={s.id} data-testid="today-signal-item"><button type="button" onClick={() => goto(s.href)}><b>{titleOf(s)}</b><span>{s.body}</span></button></li>)}
              </ul>
              <button type="button" className="hsk-row" data-testid="home-brief-open" aria-haspopup="dialog" onClick={p.onOpenBrief}><b>明日報告</b><span>{p.brief}</span></button>
            </section>
            <section><h2>六個面向<span className="hsk-src">近 30 天，跟兩週前比</span></h2><DimLines V={V} /></section>
          </div>
          {p.creed && (
            <section className="hsk-creed">
              <blockquote>{p.creed.claim}</blockquote>
              <button type="button" className="hsk-link" onClick={() => goto(p.creed!.href)}>你的{p.creed.name}，{p.creed.date}定下的</button>
            </section>
          )}
          <details className="hsk-fold" data-testid="home-quicklog-fold"><summary>快速登記：工作、玩樂、吃的、見了誰、想法</summary>{p.quickLog}</details>
          <div className="hsk-foot">
            <label><input type="checkbox" data-testid="hsk-save" checked={p.power === 'save'} onChange={(e) => p.onPower(e.target.checked ? 'save' : 'full')} />省電模式</label>
            <button type="button" className="hsk-link" data-testid="hsk-classic" onClick={p.onClassic}>換回原本的首頁</button>
          </div>
        </div>
      </div>
    </>
  )
}

// ── 過得怎樣 ──
export function LifePage({ k, time, notes, goals, body, extras, onOpenHhi }: { k: number; time: Time; notes: readonly Note[]; goals: readonly Goal[]; body: ReactNode; extras: ReactNode; onOpenHhi: () => void }) {
  const { day, todayIso, terrain: { V } } = time
  const d = DIMENSIONS[k]!, v = V[k]![day]!, label = sayDay(day, todayIso), c = change(V[k]!, day, 14)
  const have = V[k]!.flatMap((x, i) => (x === null ? [] : [{ v: Math.round(x), i }]))
  const hi = have.reduce<{ v: number; i: number } | null>((a, b) => (!a || b.v > a.v ? b : a), null)
  const lo = have.reduce<{ v: number; i: number } | null>((a, b) => (!a || b.v < a.v ? b : a), null)
  const own = useMemo(() => notes.filter((n) => n.dim === k && n.i >= 0 && n.i <= day).sort((a, b) => b.i - a.i), [notes, k, day])
  const ways = goals.filter((g) => g.status === 'active' && (g.dims as readonly string[]).includes(d.key))
  return (
    <>
      <section className="hsk-hero hsk-in" aria-label={d.label}>
        <div>
          <p className="hsk-n" data-testid="life-score">{v === null ? '—' : Math.round(v)}</p>
          <h1 data-testid="life-title">{d.label}{day === TODAY ? '' : `，${label}`}</h1>
          <p className="hsk-lead">
            {v === null ? `${label}沒有紀錄。` : c === null ? '兩週前沒有紀錄，還比不出來。' : c === 0 ? '跟兩週前差不多。' : `比兩週前${c > 0 ? '高' : '低'} ${Math.abs(c)} 分。`}
            {hi && lo && hi.v !== lo.v && `九十天裡最高在${gap(sayDay(hi.i, todayIso))}（${hi.v}），最低在${gap(sayDay(lo.i, todayIso))}（${lo.v}）。`}
          </p>
        </div>
        <div className="hsk-six" role="group" aria-label="六個面向">
          {DIMENSIONS.map((x, i) => (
            <button key={x.key} type="button" data-testid={`life-dim-${x.key}`} aria-pressed={i === k} style={{ ['--c' as string]: x.color }} onClick={() => gotoLateral(dimHash(x.key))}>
              {x.label}<b>{V[i]![day] === null ? '—' : Math.round(V[i]![day]!)}</b>
            </button>
          ))}
        </div>
        <Scrub time={time} out={`${label}：拖動就是沿著稜線走`} />
      </section>
      <div className="hsk-body">
        <div className="hsk-in">
          <div className="hsk-grid">
            <section>
              <h2>{day === TODAY ? '這九十天發生的事' : `${label}以前發生的事`}</h2>
              <Rows items={own.slice(0, 8).map((n) => ({ key: n.id, title: n.title, sub: n.meta, go: () => goto(noteHref(n)) }))} empty="知識庫還沒有寫明屬於這座山的事。" />
            </section>
            <section>
              <h2>跟哪個方向有關</h2>
              <Rows items={ways.map((g) => ({ key: g.code, title: g.title, sub: '這一面的分數推著它走', go: () => goto(`#goal/${g.code}`) }))} empty="目前的目標沒有連到這一面。" />
              <h2 className="hsk-sec">整體</h2>
              <Rows empty="" items={[
                { key: 'hhi', title: '幸福指數明細', sub: '六面怎麼加起來，什麼事讓你變好', go: onOpenHhi },
                { key: 'trips', title: '遊記', go: () => goto('#present/trips') }, { key: 'food', title: '美食地圖', go: () => goto('#present/food') },
                { key: 'year', title: '這一年', sub: '年度回顧', go: () => goto('#year') },
              ]} />
            </section>
          </div>
          <div className="hsk-embed">{body}</div>
          {extras && <div className="hsk-embed">{extras}</div>}
        </div>
      </div>
    </>
  )
}

// ── 記得什麼 ──
const PAGE = 40
export function FindPage({ time, inputRef, raw, setRaw, kind, setKind, find, q, hitOk, memory, recent, openHit }: {
  time: Time; inputRef: Ref<HTMLInputElement>; raw: string; setRaw: (v: string) => void; kind: MemKind; setKind: (k: MemKind) => void
  find: Find; q: string; hitOk: (h: SearchHit) => boolean; memory: readonly MemItem[]; recent: readonly string[]; openHit: (h: SearchHit) => void
}) {
  const { day, todayIso } = time
  const label = sayDay(day, todayIso), chip = MEM_KINDS.find((x) => x.id === kind)!
  const typing = raw.trim() !== ''
  const hits = find.state === 'ok' ? find.hits.filter(hitOk) : []
  const [more, setMore] = useState(PAGE)
  useEffect(() => { setMore(PAGE) }, [kind, q, day])
  const said = !typing ? (kind === 'all' ? (day === TODAY ? '你寫過、做過、認識的，都在這片海裡。' : `${label}以前的，都在這裡。`) : `${chip.label}，${memory.length} 則。越近越新，越遠越久以前。`)
    : find.state === 'error' ? '搜尋沒有回應，等一下再試。'
      : find.state !== 'ok' ? '往下找…'
        : hits.length === 0 ? (find.hits.length > 0 ? `找到 ${find.resp.total} 則，但不在這個分類或時間裡。` : `海裡沒有「${q}」，換個詞試試。`) : `找到 ${find.resp.total} 則。越近越新，越遠越久以前。`
  const rows = typing ? hits.map((h) => ({ key: `${h.kind}:${h.id}`, title: h.title, sub: [hitMeta(h, todayIso), h.snippet].filter(Boolean).join('　'), date: h.date, go: () => openHit(h) }))
    : memory.map((x) => ({ key: x.id, title: x.title, sub: x.meta, date: x.date, go: () => openMemory(x) }))
  const months = useMemo(() => {
    const out: Array<{ ym: string; rows: typeof rows }> = []
    for (const r of [...rows].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, more)) {
      const ym = r.date ? `${r.date.slice(0, 4)} 年 ${Number(r.date.slice(5, 7))} 月` : '日期不明', last = out[out.length - 1]
      if (last?.ym === ym) last.rows.push(r); else out.push({ ym, rows: [r] })
    }
    return out
  }, [rows, more])
  return (
    <>
      <section className="hsk-hero hsk-in" aria-label="記得什麼">
        <div className="hsk-ask">
          <input ref={inputRef} type="search" value={raw} maxLength={60} placeholder="想找什麼？" aria-label="搜尋知識" data-testid="hsk-find" onChange={(e) => setRaw(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && find.state === 'ok' && hits[0]) openHit(find.resp.best && hitOk(find.resp.best) ? find.resp.best : hits[0]) }} />
          <p role="status" data-testid="hsk-find-status">{said}</p>
          <div className="hsk-chips" role="group" aria-label="分類">
            {MEM_KINDS.map((x) => <button key={x.id} type="button" data-testid={`mem-${x.id}`} aria-pressed={x.id === kind} onClick={() => setKind(x.id)}>{x.label}</button>)}
          </div>
          {!typing && recent.length > 0 && <p className="hsk-recent">最近找過{recent.slice(0, 3).map((t) => <button key={t} type="button" className="hsk-link" onClick={() => setRaw(t)}>{t}</button>)}</p>}
        </div>
        <Scrub time={time} out={day === TODAY ? '今天，往回拖就只看那天以前的' : `只看${label}以前的`} />
      </section>
      <div className="hsk-body">
        <div className="hsk-in" data-testid="mem-list">
          {!typing && kind === 'all' ? (
            <div className="hsk-grid hsk-shelves">
              {MEM_KINDS.slice(1).map((x) => {
                const own = memory.filter((m) => m.kind === x.id)
                return (
                  <section key={x.id}>
                    <h2>{x.label}</h2>
                    <Rows items={own.slice(0, 3).map((m) => ({ key: m.id, title: m.title, sub: m.meta, go: () => openMemory(m) }))} empty={day === TODAY ? '還沒有紀錄。' : '那天以前還沒有紀錄。'} />
                    {own.length > 3 && <button type="button" className="hsk-link" onClick={() => { setKind(x.id); document.getElementById('meridian-scroll')?.scrollTo({ top: 0 }) }}>看全部 {own.length} 則</button>}
                  </section>
                )
              })}
            </div>
          ) : (
            <>
              {months.map((m) => <section key={m.ym} className="hsk-month"><h2>{m.ym}</h2><Rows items={m.rows} empty="" /></section>)}
              {rows.length === 0 && !(typing && find.state !== 'ok') && <p className="hsk-src">{typing ? '清單是空的。' : '這一類在這個時間以前沒有紀錄。'}</p>}
              {rows.length > more && <button type="button" className="hsk-link" onClick={() => setMore(more + PAGE)}>再看 {Math.min(PAGE, rows.length - more)} 則</button>}
            </>
          )}
          <nav className="hsk-doors" aria-label="完整頁面">
            {chip.more && <button type="button" className="hsk-link" onClick={() => goto(chip.more!.hash)}>{chip.more.label}</button>}
            {kind === 'all' && MEM_KINDS.filter((x) => ['case', 'insight', 'topic', 'diary', 'report'].includes(x.id)).map((x) => <button key={x.id} type="button" className="hsk-link" onClick={() => goto(x.more!.hash)}>{x.more!.label}</button>)}
            <button type="button" className="hsk-link" onClick={() => goto('#repos')}>倉庫樹</button>
            <button type="button" className="hsk-link" data-testid="hsk-omni" onClick={() => openOmni(raw)}>範本、工具與指令</button>
          </nav>
        </div>
      </div>
    </>
  )
}

// ── 事情頁 ──
export function ThingPage({ pw, kind, id, todayIso, terrain, local, settled, onKin }: { pw: string; kind: string; id: string; todayIso: string; terrain: Terrain; local: Thing | null; settled: boolean; onKin: (kin: Thing['kin']) => void }) {
  const known = isSearchKind(kind)
  const [pre, setPre] = useState<{ state: 'loading' | 'done' | 'error'; data: SearchPreview | null }>({ state: known ? 'loading' : 'done', data: null })
  useEffect(() => {
    if (!isSearchKind(kind)) return
    const ctl = new AbortController()
    apiSearchPreview(pw, kind, id, ctl.signal)
      .then((data) => { if (!ctl.signal.aborted) setPre({ state: 'done', data }) })
      .catch(() => { if (!ctl.signal.aborted) setPre({ state: 'error', data: null }) })
    return () => ctl.abort()
  }, [pw, kind, id])
  const t = useMemo(() => mergeThing(local, pre.data, known ? kindLabel(kind) : ''), [local, pre.data, known, kind])
  const kinKey = JSON.stringify(t?.kin ?? [])
  // 連到的事同時浮在海面上
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { onKin(JSON.parse(kinKey) as Thing['kin']) }, [kinKey])
  const back = <BackToOrigin className="hsk-back" fallback={<button type="button" className="nav-back hsk-back" data-testid="back-origin" onClick={() => goto('#past')}>‹ 回到 記得什麼</button>} />
  if (!t) {
    const wait = pre.state === 'loading' || !settled
    const full = known ? fullOf(kind, id) : null
    return (
      <section className="hsk-hero hsk-in" aria-label="一件事">
        <div>{back}<h1 data-testid="thing-title">{wait ? '打開中…' : pre.state === 'error' ? '這件事暫時讀不到' : '找不到這件事'}</h1>
          {!wait && <p className="hsk-lead">{pre.state === 'error' ? '知識庫沒有回應，等一下再試。' : '它可能改了名字，或還沒被整理進知識庫。'}{full && <button type="button" className="hsk-link" onClick={() => goto(full.hash)}>{full.label}</button>}</p>}
        </div>
      </section>
    )
  }
  const mood = thatDay(t.date, terrain, todayIso), i = dayIndex(t.date, todayIso)
  return (
    <>
      <section className="hsk-hero hsk-in" aria-label="一件事">
        <div>
          {back}
          <p className="hsk-src" data-testid="thing-from">{t.from}</p>
          <h1 data-testid="thing-title" className={t.title.length > 26 ? 'hsk-long' : ''}>{t.title}</h1>
          {t.say && <p className="hsk-lead">{t.say}</p>}
        </div>
      </section>
      <div className="hsk-body">
        <div className="hsk-in hsk-grid">
          <section>
            <h2>來龍去脈</h2>
            {t.steps.length === 0 ? <p className="hsk-src">知識庫還沒有寫到它的經過。</p> : (
              <ol className="hsk-tl" data-testid="thing-steps">
                {t.steps.map((s, n) => (
                  <li key={n} className={s.here ? 'is-here' : ''} aria-current={s.here ? 'true' : undefined}>
                    {s.sub && <span>{s.sub}</span>}
                    {s.href ? <button type="button" onClick={() => goto(s.href!)}>{s.title}</button> : <b>{s.title}</b>}
                  </li>
                ))}
              </ol>
            )}
            {t.full && <button type="button" className="hsk-link" data-testid="thing-full" onClick={() => goto(t.full!.hash)}>{t.full.label}</button>}
            {pre.data?.url && /^https:\/\//.test(pre.data.url) && <a className="hsk-link" href={pre.data.url} target="_blank" rel="noopener noreferrer">在 GitHub 打開</a>}
          </section>
          <div>
            <section data-testid="thing-kin"><h2>連到的</h2><Rows items={linkRows(t.kin)} empty={pre.state === 'loading' ? '找找看…' : '還沒有連到別的事。'} /></section>
            <section className="hsk-sec" data-testid="thing-moves">
              <h2>影響到</h2>
              <Rows items={linkRows(t.moves)} empty="知識庫還沒寫明它影響了哪個面向或方向。" />
              {mood && <p className="hsk-src">{mood}{i !== null && i < TODAY && `（${sayDate(t.date!, todayIso)}）`}</p>}
            </section>
          </div>
        </div>
      </div>
    </>
  )
}
