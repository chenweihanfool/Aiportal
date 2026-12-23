// 面向頁（#dim/<key>）各自的主段（6.3.0）：這一面現在怎麼樣。只顯示、不輸入：要記的事跟 HERMES 講，他寫進日記再抽出來。
// 樣式在 dimPage.css，數字與算法文字在 dimFacts.ts。
import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { Rows } from './HorizonPages'
import { MindCharts } from './MindCharts'
import { StateFrame } from './StateFrame'
import { TaskGantt } from './TaskGantt'
import { TravelCharts } from './TravelCharts'
import { activityInsight, apiFetchCompanion, apiFetchPersonActions, rotateQuiet, visibleQuietPeople } from './companion'
import { calmFacts, factsOf, mindOf, muscleAxes, type Fact } from './dimFacts'
import { FITNESS_REPORT_URL, formatWeekRange, parseFitnessWeeklyReport } from './fitnessWeeklyReport'
import { apiFetchFood } from './foodApi'
import { apiFetchMarks, apiFetchRetired, apiFetchWishes, upcomingWishDays } from './hhiV4Api'
import type { HhiHistoryPoint } from './boardApi'
import { useAsync } from './homeHooks'
import { blockState, oldestWantPlace, taipeiDate } from './homeView'
import { apiFetchDailyLife } from './milestones'
import { goto } from './navBack'
import { WORK_KINDS, groupEvents, parsePlay, starsText } from './playView'
import { careTrack, coreChangeLines, daysAgoText, gapText, outWarning, parseRelation } from './relationView'

type Data = Record<string, unknown> | undefined
export interface StoryProps {
  dimKey: string
  /** 這個面向來源子系統的 data；讀不到＝undefined */
  data: Data
  hhi: Data
  history: readonly HhiHistoryPoint[] | null
  pw: string
  now: Date
  color: string
  onRequestUnlock: () => void
}

/** 一排大數字 */
export function Figs({ items }: { items: ReadonlyArray<Pick<Fact, 'label' | 'value' | 'tone' | 'tier'>> }) {
  return (
    <dl className="dimp-figs">
      {items.map((f) => <div key={f.label} className={f.tone ? `is-${f.tone}` : undefined}><dt>{f.label}</dt><dd>{f.value}{f.tier && <small>{f.tier}</small>}</dd></div>)}
    </dl>
  )
}

/** 橫條：0 到 max，mark＝刻度（例如維持量） */
function Bars({ items, max, mark }: { items: ReadonlyArray<{ label: string; value: number | null; note?: string }>; max: number; mark?: number }) {
  return (
    <ul className="dimp-bars">
      {items.map((x) => (
        <li key={x.label}>
          <span>{x.label}</span>
          <i style={{ ['--p' as string]: `${Math.min(100, Math.max(0, ((x.value ?? 0) / max) * 100))}%`, ...(mark !== undefined ? { ['--m' as string]: `${(mark / max) * 100}%` } : {}) } as CSSProperties} className={mark !== undefined ? 'has-mark' : undefined} aria-hidden />
          <b>{x.value === null ? '—' : Math.round(x.value)}{x.note && <small>{x.note}</small>}</b>
        </li>
      ))}
    </ul>
  )
}

const Sec = ({ title, note, id, children }: { title: string; note?: string; id?: string; children: ReactNode }) => (
  <section data-testid={id}><h2>{title}{note && <span className="hsk-src">{note}</span>}</h2>{children}</section>
)
const Quiet = ({ children }: { children: ReactNode }) => <p className="hsk-src">{children}</p>

export function DimStory(p: StoryProps) {
  switch (p.dimKey) {
    case 'lifeFreedom': return <Sec title="錢現在的樣子" id="story-finance"><FigsOf {...p} /></Sec>
    case 'fitness': return <BodyStory {...p} />
    case 'calm': return <CalmStory {...p} />
    case 'mind': return <MindStory {...p} />
    case 'travel': return <PlayStory {...p} />
    case 'social': return <PeopleStory {...p} />
    default: return null
  }
}

function FigsOf({ dimKey, data, hhi }: StoryProps) {
  const f = factsOf(dimKey, data, hhi)
  return f ? <Figs items={f.figs} /> : <Quiet>來源系統還沒有送出資料。</Quiet>
}

const MARK = { good: '達標', warn: '留意', info: '紀錄' } as const

function BodyStory(p: StoryProps) {
  const axes = muscleAxes(p.data)
  const week = parseFitnessWeeklyReport(p.data?.['weeklyReport'])
  const known = axes.some((a) => a.value !== null)
  return (
    <div className="hsk-grid">
      <div>
        <Sec title="這週練得怎樣" id="story-body"><FigsOf {...p} /></Sec>
        {week && (
          <div className="hsk-sec" data-testid="fitness-weekly-report">
            <Sec title="上週" note={formatWeekRange(week.weekStart, week.weekEnd)}>
              <Figs items={[
                { label: '綜合分', value: week.totalScore.toLocaleString('zh-TW'), ...(week.scoreChangePct !== null ? { tier: `比前 4 週 ${week.scoreChangePct >= 0 ? '+' : ''}${week.scoreChangePct}%`, tone: week.scoreChangePct >= 0 ? 'good' as const : 'bad' as const } : {}) },
                { label: '訓練', value: `${week.trainingDays} 天`, tier: `力量 ${week.strengthSets} 組` },
                { label: '有氧', value: `${week.cardioMinutes}`, tier: '分鐘' },
                { label: '每日步數', value: week.dailySteps !== null ? week.dailySteps.toLocaleString('zh-TW') : '—' },
                { label: '里程碑', value: `${week.stars} / 5`, tier: `連續達標 ${week.streak} 週` },
              ]} />
              <ul className="dimp-list dimp-seen">{week.observations.map((o) => <li key={o.text} className={o.tone === 'warn' ? 'is-bad' : undefined}><span>{MARK[o.tone]}</span>{o.text}</li>)}</ul>
              {week.focus.length > 0 && <Quiet>這週優先練：{week.focus.join('、')}</Quiet>}
              <a className="hsk-link" href={FITNESS_REPORT_URL} target="_blank" rel="noreferrer">看完整週報</a>
            </Sec>
          </div>
        )}
      </div>
      <Sec title="哪裡練到、哪裡沒有" note="直線是維持量" id="story-muscles">
        {known ? <Bars items={[...axes].sort((x, y) => (y.value ?? -1) - (x.value ?? -1))} max={150} mark={100} /> : <Quiet>這週還沒有訓練紀錄。</Quiet>}
      </Sec>
    </div>
  )
}

function CalmStory({ data, pw, now, color, onRequestUnlock }: StoryProps) {
  const f = data ? calmFacts(data) : null
  return (
    <>
      <div className="hsk-grid">
        <Sec title="手上的事" id="story-calm">{f?.todo ? <Figs items={f.todo} /> : <Quiet>還沒有收到今天的任務數。</Quiet>}</Sec>
        <Sec title="忙從哪裡來" note="越長越忙">{f ? <Bars max={100} items={f.figs.map((x) => ({ label: x.label, value: x.pct ?? null, note: x.tier }))} /> : <Quiet>來源系統還沒有送出資料。</Quiet>}</Sec>
      </div>
      <TaskGantt pw={pw} now={now} color={color} onRequestUnlock={onRequestUnlock} />
    </>
  )
}

function MindStory(p: StoryProps) {
  const f = factsOf('mind', p.data, p.hhi), rep = mindOf(p.hhi)?.report
  return (
    <>
      <MindCharts pw={p.pw} now={p.now} color={p.color} onRequestUnlock={p.onRequestUnlock} />
      <div className="hsk-grid">
        <Sec title="分數的三個來源" id="story-mind">{f ? <Bars max={100} items={f.figs.map((x) => ({ label: x.label.replace(/（.*/, ''), value: x.pct ?? null }))} /> : <Quiet>還沒有資料。</Quiet>}</Sec>
        <Sec title="最近一份日報自評" note="每項最高 4 分">{rep ? <Bars max={4} items={rep.parts.map((x) => ({ label: x.label, value: x.value }))} /> : <Quiet>昨天和今天都沒有日報。</Quiet>}</Sec>
      </div>
    </>
  )
}

const KIND_TEXT = { trip: '旅行', food: '新店', work: '作品' } as const
const kindText = (kind: keyof typeof KIND_TEXT, work?: string) => (kind === 'work' ? WORK_KINDS.find((k) => k.value === work)?.label ?? '作品' : KIND_TEXT[kind])
const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`

function PlayStory(p: StoryProps) {
  const { data, pw, now, color, onRequestUnlock } = p
  const today = taipeiDate(now)
  const play = parsePlay(data)
  const wishes = useAsync(pw, apiFetchWishes)
  const food = useAsync(pw, apiFetchFood)
  const places = food.data?.places ?? []
  const wants = (['eat', 'go'] as const).flatMap((g) => { const w = oldestWantPlace(places, now, g); return w ? [{ ...w, g }] : [] })
  const events = useMemo(() => groupEvents(play?.events ?? []), [play])
  return (
    <>
      <FigsOf {...p} />
      <div className="hsk-grid">
        <Sec title="最近玩了什麼" note="線越長，餘味還越多" id="play-events">
          {events.length === 0 ? <Quiet>最近沒有體驗紀錄。玩了什麼、去了哪裡，跟 HERMES 說一聲就會出現在這裡。</Quiet> : (
            <ul className="dimp-events">
              {events.map((e) => (
                <li key={`${e.kind}-${e.title}-${e.date}`}>
                  <b>{e.title}</b><span>{md(e.date)}，{e.days > 1 ? `${e.days} 天${kindText(e.kind, e.workKind)}` : kindText(e.kind, e.workKind)}{e.stars !== undefined && ` ${starsText(e.stars)}`}</span>
                  <i style={{ ['--p' as string]: `${Math.round(Math.min(1, e.remain / Math.max(e.points, 0.01)) * 100)}%` } as CSSProperties} title={`原本 ${e.points} 點，剩 ${e.remain}`} aria-hidden />
                </li>
              ))}
            </ul>
          )}
        </Sec>
        <div>
          <Sec title="想玩、想看" id="wish-list">
            {wishes.error && !wishes.data ? <Quiet>清單暫時讀不到。</Quiet> : wishes.data?.length === 0 ? <Quiet>清單是空的。跟 HERMES 說想玩什麼、什麼時候上市，就會列在這裡。</Quiet> : (
              <ul className="dimp-list" aria-label="想玩清單">
                {(wishes.data ?? []).map((w) => {
                  const d = upcomingWishDays(w, today)
                  return <li key={w.title} data-testid="wish-item"><span>{kindText('work', w.kind)}</span>{w.title}{w.releaseDate && <em>{d !== null ? `${d} 天後上市，期待加分中` : w.releaseDate > today ? `${w.releaseDate.replaceAll('-', '/')} 上市` : '已經上市'}</em>}</li>
                })}
              </ul>
            )}
          </Sec>
          <section className="hsk-sec" data-testid="play-wants">
            <h2>放最久還沒去的</h2>
            {food.error && !food.data ? <Quiet>美食地圖暫時讀不到。</Quiet> : <Rows empty="想吃、想去的都去過了。" items={wants.map((w) => ({ key: w.g, title: w.place.name, sub: `${w.g === 'eat' ? '想吃' : '想去'} ${w.days} 天了${w.place.area ? `，${w.place.area}` : ''}`, go: () => goto('#present/food') }))} />}
          </section>
        </div>
      </div>
      <TravelCharts pw={pw} now={now} color={color} onRequestUnlock={onRequestUnlock} />
    </>
  )
}

function PeopleStory(p: StoryProps) {
  const { data, history, pw, now, onRequestUnlock } = p
  const today = taipeiDate(now)
  const relation = parseRelation(data)
  const marks = useAsync(pw, apiFetchMarks)
  const retired = useAsync(pw, apiFetchRetired)
  const companion = useAsync(pw, apiFetchCompanion)
  const actions = useAsync(pw, apiFetchPersonActions)
  const life = useAsync(pw, apiFetchDailyLife)
  const insight = useMemo(() => activityInsight(history ?? [], life.data), [history, life.data])
  // 提醒設定沒讀到就不列名單，免得「不再提醒」（例如已故）或已移出的人又冒出來
  const gone = new Set((marks.data ?? []).filter((m) => m.removed).map((m) => m.name))
  const quiet = companion.data && actions.data && marks.data ? rotateQuiet(visibleQuietPeople(companion.data.quietPeople, actions.data, today).filter((q) => !gone.has(q.name)), today) : null
  const muted = (actions.data ?? []).filter((a) => a.action === 'never').map((a) => a.name)
  const removed = [...gone]
  const core = relation?.core ?? []
  const daily = core.filter((c) => c.state === 'daily'), others = core.filter((c) => c.state !== 'daily')
  const st = blockState({ unlocked: true, loading: companion.loading, error: companion.error, hasData: !!companion.data, nowMs: now.getTime(), updatedAtMs: companion.data ? Date.parse(companion.data.computedAt) : null, expectedEveryMin: 10 })
  return (
    <>
      <FigsOf {...p} />
      <div className="hsk-grid">
        <Sec title="核心圈" note="線走到底，就是太久沒聯絡" id="core-circle">
          {relation && coreChangeLines(relation).map((l) => <p key={l} className="dimp-say" data-testid="core-changes">{l}</p>)}
          {core.length === 0 && <Quiet>核心圈還沒長出來：相處的事寫進日記，累積夠了就會自動加入。</Quiet>}
          <ul className="dimp-core">
            {others.map((c) => {
              const warn = outWarning(c)
              return (
                <li key={c.name} data-testid="core-person" data-state={c.state}>
                  <b>{c.name}</b><i style={{ ['--p' as string]: `${careTrack(c)}%` } as CSSProperties} aria-hidden />
                  <span>{daysAgoText(c.daysSince)}{c.daysSince !== null && `，平常${gapText(c.gapDays)}`}{c.state === 'overdue' && '，拖太久了'}{warn && `。${warn}`}</span>
                </li>
              )
            })}
          </ul>
          {daily.length > 0 && <p className="dimp-say" data-testid="core-daily">{daily.map((c) => c.name).join('、')}天天見面，不用提醒。</p>}
          <Quiet>
            {removed.length > 0 && `已移出：${removed.join('、')}。`}{muted.length > 0 && `不再提醒：${muted.join('、')}。`}
            {retired.data?.on && `退休模式開啟中${retired.data.since ? `（${retired.data.since} 起）` : ''}。`}
            要調整誰在圈內、誰不用提醒，跟 HERMES 說。
          </Quiet>
        </Sec>
        <StateFrame status={st} source="陪伴資料" onRequestUnlock={onRequestUnlock} onRetry={companion.reload} empty="陪伴資料還沒推上來。">
          {companion.data && (
            <div>
              <Sec title="很久沒聯絡" id="quiet-people">
                {quiet === null ? <Quiet>提醒設定暫時讀不到，稍後再顯示名單。</Quiet> : quiet.length === 0 ? <Quiet>最近都有聯絡。</Quiet> : (
                  <ul className="dimp-list">{quiet.map((x) => <li key={x.name}><b>{x.name}</b><em>{x.daysQuiet} 天沒聯絡{x.usualGapDays ? `，平常約每 ${x.usualGapDays} 天` : ''}{x.lastEvent && `。上次：${x.lastEvent}`}</em></li>)}</ul>
                )}
              </Sec>
              {companion.data.onThisDay.length > 0 && (
                <section className="hsk-sec" data-testid="on-this-day"><h2>往年的今天</h2>
                  <ul className="dimp-list">{companion.data.onThisDay.slice(0, 5).map((e) => <li key={`${e.date}-${e.title}`}><span>{e.date.slice(0, 4)}</span>{e.title}</li>)}</ul></section>
              )}
              {(insight.lines.length > 0 || insight.pending !== '') && (
                <section className="hsk-sec" data-testid="activity-insight"><h2>什麼事讓你變好</h2>
                  {insight.lines.length > 0 && <ul className="dimp-list">{insight.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
                  {insight.pending !== '' && <Quiet>{insight.pending}</Quiet>}</section>
              )}
            </div>
          )}
        </StateFrame>
      </div>
    </>
  )
}
