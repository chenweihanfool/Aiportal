import { useMemo, type ReactNode } from 'react'
import type { GraphIndex } from './graphInsights'
import { casesUsing, coverTopic, handbookShelves, loadReadMap, splitDecision, splitMyth } from './knowledgeHandbookModel'
import { kindLabel, stripMarks, type Bullet, type ParsedBody, type Topic } from './knowledgeViewModel'
import './knowledgeHandbook.css'

// 知識頁「工作手冊」（F3 首頁、F4 題目頁 hero 與三區）。資料挑選與拆句在 knowledgeHandbookModel.ts（有測試）；樣式在 knowledgeHandbook.css（.kb2-）。

const mmdd = (d: string | null | undefined): string => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(5, 10) : '')

function safeStorage(): Storage | null {
  try { return typeof window !== 'undefined' ? window.localStorage : null } catch { return null }
}

/** 手冊首頁：封面＋手上的案子用得到＋書架 */
export function KnowledgeHandbook({ topics, graph, today, summaryOf, countsOf, onOpen }: {
  topics: Topic[]
  graph: GraphIndex | null
  today: string
  /** 題目的一句話（來自解析後的 summary）；沒有就退 why */
  summaryOf: (t: Topic) => string
  /** 頁面現有的判斷點／踩過的坑條數（parsed）；沒給就不顯示 */
  countsOf?: (t: Topic) => { decisions: number; pitfalls: number }
  onOpen: (id: string) => void
}) {
  const readMap = useMemo(() => loadReadMap(safeStorage(), topics.map((t) => t.id)), [topics])
  const cover = useMemo(() => coverTopic(topics, today, readMap), [topics, today, readMap])
  const using = useMemo(() => (graph ? casesUsing(graph, topics, today) : null), [graph, topics, today])
  const shelves = useMemo(() => handbookShelves(topics, readMap), [topics, readMap])

  const coverCounts = cover && countsOf ? countsOf(cover.topic) : null
  const kick = cover
    ? cover.mode === 'grown'
      ? `本週長出來的 · ${mmdd(cover.topic.updated)}`
      : readMap.has(cover.topic.id) ? `好久沒翻的 · 上次 ${mmdd(readMap.get(cover.topic.id))}` : '好久沒翻的 · 還沒看過'
    : ''
  return (
    <div className="kb2" data-testid="kb2-handbook">
      <div className={`kb2-feat${using === null ? ' kb2-solo' : ''}`}>
        {cover && (
          <button type="button" className="kb2-cover" data-testid="kb2-cover" onClick={() => onOpen(cover.topic.id)}>
            <span className="kb2-kick">{kick}</span>
            <span className="kb2-cover-t">{cover.topic.name}</span>
            <span className="kb2-cover-s">{summaryOf(cover.topic) || cover.topic.why}</span>
            <span className="kb2-grow">
              {cover.growth.newSources !== undefined && <span>新增 <b>{cover.growth.newSources}</b> 個來源</span>}
              {cover.growth.claimsAdded !== undefined && <span>條目 <b>+{cover.growth.claimsAdded}</b></span>}
              {coverCounts && coverCounts.decisions > 0 && <span><b>{coverCounts.decisions}</b> 個判斷點</span>}
              {coverCounts && coverCounts.pitfalls > 0 && <span><b>{coverCounts.pitfalls}</b> 個踩過的坑</span>}
              <span>來源共 <b>{cover.growth.sources}</b> 份</span>
            </span>
          </button>
        )}
        {using !== null && (
          <section className="kb2-card" aria-label="手上的案子用得到" data-testid="kb2-using">
            <h2 className="kb2-h2 kb2-h2--first">手上的案子用得到</h2>
            {using.length === 0
              ? <p className="kb2-muted">手上的案子還沒對到知識</p>
              : (
                <ol className="kb2-toc">
                  {using.map((u, i) => (
                    <li key={u.topic.id}>
                      <button type="button" onClick={() => onOpen(u.topic.id)}>
                        <span className="kb2-n">{i + 1}</span>
                        <span className="kb2-toc-t">{u.topic.name}</span>
                        <span className="kb2-p">{u.caseName}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
          </section>
        )}
      </div>

      {shelves.map((s) => (
        <section key={s.name} className="kb2-shelfwrap" aria-label={s.name}>
          <h2 className="kb2-h2">{s.name}</h2>
          <div className="kb2-shelf">
            {s.books.map(({ topic: t, maturity, badge }) => (
              <button key={t.id} type="button" className="kb2-book" data-testid="kb2-book" onClick={() => onOpen(t.id)}>
                {badge && <span className={`kb2-badge${badge === 'unread' ? ' kb2-badge--new' : ''}`}>{badge === 'updated' ? '有更新' : '沒看過'}</span>}
                <span className="kb2-ttl">{t.name}</span>
                <span className="kb2-why">{t.why}</span>
                <span className="kb2-mat" aria-hidden="true"><i style={{ width: `${Math.round(maturity * 100)}%` }} /></span>
                <span className="kb2-matl">{t.docs} 份來源{t.monthsSpan > 0 ? ` · ${t.monthsSpan} 個月` : ''}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

/** 題目頁 hero：chip、題名、一句話、四格數字；children 放在右上（資訊帶按鈕） */
export function TopicHero({ topic, parsed, summary, children }: { topic: Topic; parsed: ParsedBody | null; summary: string; children?: ReactNode }) {
  const concept = parsed ? parsed.format === 'concept' : topic.kind === 'concept'
  const n = (l: Bullet[] | undefined) => l?.length ?? 0
  const stats: Array<[string, number]> = concept
    ? [['為什麼存在', n(parsed?.why)], ['常見誤解', n(parsed?.myths)], ['實例', n(parsed?.examples)], ['還不知道', n(parsed?.unknown)]]
    : [['開工前準備', n(parsed?.prep)], ['判斷點', n(parsed?.decisions)], ['踩過的坑', n(parsed?.pitfalls)], ['還不知道', n(parsed?.unknown)]]
  const u = mmdd(topic.updated)
  const chip = [kindLabel(topic.kind), `${topic.docs} 份來源`, u && topic.revision > 0 ? `${u} 第 ${topic.revision} 版` : ''].filter(Boolean).join('　·　')
  return (
    <div className="kis-title kb2-hero" data-testid="kis-title">
      <div className="kb2-hero-top">
        <span className="kb2-chip" data-kind={topic.kind}>{chip}</span>
        {children}
      </div>
      <h1 className="kis-tn kb2-hero-h">{topic.name}</h1>
      {summary && <p className="kb2-say">{summary}</p>}
      <div className="kb2-stats" data-testid="kb2-stats">
        {stats.map(([label, v]) => <div key={label}><b>{v}</b>{label}</div>)}
      </div>
    </div>
  )
}

/** 題目頁三區：遇到這些情況（概念＝常見誤解）、你踩過的坑、還不知道的 */
export function TopicDigest({ parsed, concept }: { parsed: ParsedBody; concept: boolean }) {
  return (
    <div className="kb2-digest" data-testid="kb2-digest">
      {!concept && parsed.decisions.length > 0 && (
        <section aria-label="遇到這些情況">
          <h2 className="kb2-h2">遇到這些情況</h2>
          <div className="kb2-fork">
            {parsed.decisions.map((b, i) => {
              const sp = b.when ? { q: stripMarks(b.when), then: stripMarks(b.then ?? '') } : splitDecision(stripMarks(b.text))
              return (
                <div key={i} className="kb2-fk">
                  <div className="kb2-if">如果</div>
                  <div className="kb2-q">{sp.q}</div>
                  {sp.then && <div className="kb2-then">就 {sp.then}</div>}
                </div>
              )
            })}
          </div>
        </section>
      )}
      {concept && parsed.myths.length > 0 && (
        <section aria-label="常見誤解">
          <h2 className="kb2-h2">常見誤解</h2>
          <div className="kb2-fork">
            {parsed.myths.map((b, i) => {
              const sp = b.myth ? { wrong: stripMarks(b.myth), right: stripMarks(b.truth ?? '') } : splitMyth(stripMarks(b.text))
              return (
                <div key={i} className="kb2-fk">
                  <div className="kb2-if">以為</div>
                  <div className="kb2-q">{sp.wrong}</div>
                  {sp.right && <div className="kb2-then kb2-then--real">其實 {sp.right}</div>}
                </div>
              )
            })}
          </div>
        </section>
      )}
      {parsed.pitfalls.length > 0 && (
        <section aria-label="你踩過的坑">
          <h2 className="kb2-h2">你踩過的坑</h2>
          {parsed.pitfalls.map((b, i) => (
            <div key={i} className="kb2-pit">
              <span className="kb2-stamp">踩過</span>
              <div>{b.trap ? <>{stripMarks(b.trap)}{b.avoid && <span className="kb2-avoid">　避開：{stripMarks(b.avoid)}</span>}</> : stripMarks(b.text)}</div>
            </div>
          ))}
        </section>
      )}
      {parsed.unknown.length > 0 && (
        <section aria-label="還不知道的">
          <h2 className="kb2-h2">還不知道的（下次遇到補上）</h2>
          <ul className="kb2-quest">
            {parsed.unknown.map((b, i) => <li key={i}>{stripMarks(b.text)}</li>)}
          </ul>
        </section>
      )}
    </div>
  )
}

