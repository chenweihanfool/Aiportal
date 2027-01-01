// 日記新結構（kb-pipeline schedules/daily-insight.txt，2026-12-29）：先寫這一天（題名、留下的一句、史評（沒有史評的舊日報是總結）、幾個時刻），再寫留給明天的。
// 海上的浪直接長自「時刻」：從早到晚一個時刻一個峰，份量多重就多高。純函式；不是這個結構的日報回 null，照舊解析。
import { DAY_SLOTS, parseReportSections, parseVizLine } from '../reportSections'
import type { SeaDayMoment, SeaPeriodStop } from './seaData'

const cut = (s: string) => s.split(/\s*[｜|]\s*/).map((x) => x.trim())
const rowsOf = (body: string) => body.split('\n').map((l) => /^\s*[-*•]\s+(.+?)\s*$/.exec(l)?.[1] ?? '').filter(Boolean)
const plain = (s: string) => s.replace(/\*\*/g, '').replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').trim()

export interface DiaryMoment { slot: string; tag: string; weight: number; title: string; text: string }
/** 史評：查過資料、帶著判斷寫的評論；據＝查到的出處，只收 https；舊＝對照到的舊日記，那天他自己寫的原文 */
export interface DiaryVerdict { who: string; title: string; text: string[]; src: Array<{ t: string; href: string }>; old: Array<{ date: string; text: string }> }
export interface DiaryHang { since: string; what: string; date: string; next: string }
export interface DiaryDay {
  name: string; kept: string; lead: string; moments: DiaryMoment[]; verdicts: DiaryVerdict[]
  echo: { lead: string; days: Array<{ date: string; text: string }> } | null
  spark: { idea: string; first: string } | null
  hangs: DiaryHang[]; joke: string
  /** 認不得的段落與格式不符的行：原樣留著，不讓內容不見 */
  rest: Array<{ title: string; lines: string[] }>
}

export function parseDiaryDay(md: string): DiaryDay | null {
  const { sections } = parseReportSections(String(md ?? ''))
  if (!sections.some((s) => /^(這一天|史家評|時刻)$/.test(s.title))) return null
  const D: DiaryDay = { name: '', kept: '', lead: '', moments: [], verdicts: [], echo: null, spark: null, hangs: [], joke: '', rest: [] }
  const keep = (title: string, lines: string[]) => { const L = lines.map(plain).filter(Boolean); if (L.length) D.rest.push({ title, lines: L }) }
  for (const s of sections) {
    const rows = rowsOf(s.body), lead = plain(s.body.split('\n').filter((l) => !/^\s*[-*•]\s/.test(l)).join('\n').trim())
    if (s.title === '這一天') { D.name = lead.replace(/[。，、]+$/, ''); keep(s.title, rows) }
    else if (s.title === '留下的一句') { D.kept = lead; keep(s.title, rows) }
    else if (s.title === '當日總結') { D.lead = lead; keep(s.title, rows) }
    else if (/^(史評|史官評|史家評)$/.test(s.title)) {
      const V: DiaryVerdict = { who: s.title, title: lead, text: [], src: [], old: [] }, odd: string[] = []
      for (const r of rows) {
        const [k = '', a = '', ...b] = cut(r)
        if (k === '評' && a) V.text.push(plain([a, ...b].join('｜')))
        else if (k === '據' && a && /^https:\/\/\S+$/.test(b[0] ?? '')) V.src.push({ t: plain(a), href: b[0]! })
        else if (k === '舊' && /^\d{4}-\d\d-\d\d$/.test(a) && b.join('')) V.old.push({ date: a, text: plain(b.join('｜')) })
        else odd.push(r)
      }
      if (V.text.length) D.verdicts.push(V); else keep(s.title, [lead, ...rows.filter((r) => !odd.includes(r))]) // 沒有評也不讓舊日記與出處不見
      keep(s.title, odd)
    } else if (s.title === '時刻') {
      const odd: string[] = lead ? [lead] : []
      for (const r of rows) {
        const [slot = '', tag = '', w = '', title = '', ...text] = cut(r)
        if ((DAY_SLOTS as readonly string[]).includes(slot) && /^[1-5]$/.test(w) && title && text.length) D.moments.push({ slot, tag, weight: Number(w), title: plain(title), text: plain(text.join('｜')) })
        else odd.push(r)
      }
      keep(s.title, odd)
    } else if (s.title === '還掛著') {
      const odd: string[] = lead ? [lead] : []
      for (const r of rows) { const [since = '', what = '', date = '', ...next] = cut(r); if (what && /^\d{4}-\d\d-\d\d$/.test(date) && next.length) D.hangs.push({ since, what: plain(what), date, next: plain(next.join('｜')) }); else odd.push(r) }
      keep(s.title, odd)
    } else if (s.title === '靈光一閃') {
      const first = rows.find((r) => /^第一步\s*[｜|]/.test(r)); D.spark = { idea: lead, first: first ? plain(cut(first).slice(1).join('｜')) : '' }; keep(s.title, rows.filter((r) => r !== first))
    } else if (s.title === '歷史共鳴') {
      const days: Array<{ date: string; text: string }> = [], odd: string[] = []
      for (const r of rows) { const v = parseVizLine(r); if (v?.kind === 'day') days.push({ date: v.date, text: plain(v.text) }); else odd.push(r) }
      D.echo = { lead, days }; keep(s.title, odd)
    } else if (s.title === '當日段子') { D.joke = lead; keep(s.title, rows) }
    else if (s.kind === 'score') continue // 使用者 2026-12-29：「今日評分沒啥用 拿掉吧」，舊日報裡有的也不放上水面
    else keep(s.title, s.body.split('\n').map((l) => l.replace(/^\s*[-*•]\s+/, '')))
  }
  return D.moments.length || D.name || D.verdicts.length ? D : null
}

/** 浪用的：每個時刻的時段、份量、小標 */
export const dayMoments = (D: DiaryDay): SeaDayMoment[] => D.moments.map((m) => ({ s: m.slot, w: m.weight, t: m.title }))

const md = (d: string) => `${Number(d.slice(5, 7))} 月 ${Number(d.slice(8))} 日`
const ago = (a: string, b: string) => { const n = Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000); return n >= 360 && n <= 370 ? '一年前' : `${n} 天前` }

/** 同一天引了兩句只給一個連結。舊日記比日報早得多，那天在不在海上要等畫的時候才知道，所以連結帶著 day，由畫面決定放不放 */
const oldDays = (v: DiaryVerdict) => [...new Set(v.old.map((x) => x.date))]

/** 一天在水面上的順序：題名與那句話 → 史評 → 一個時刻一段 → 想起的那天 → 靈光 → 還掛著 → 小插曲 */
export function diaryStops(D: DiaryDay, date: string, links: (text: string) => SeaPeriodStop['links'], known?: ReadonlySet<string>): SeaPeriodStop[] {
  const out: SeaPeriodStop[] = [], add = (id: string, chapter: string, title: string, say: string[], x: Partial<SeaPeriodStop> = {}) => out.push({ id, chapter, title, d: date, say: say.filter(Boolean), ...x })
  add('name', '這一天', D.name || [...D.moments].sort((a, b) => b.weight - a.weight)[0]?.title || D.verdicts[0]?.title || '這一天', [D.kept, D.lead])
  D.verdicts.forEach((v, i) => add(`verdict-${i}`, v.who, v.title || v.who, [...v.text, ...v.old.map((x) => `${Number(x.date.slice(0, 4))} 年 ${md(x.date)}，你寫過：「${x.text}」`)], v.src.length || v.old.length ? { links: [...oldDays(v).map((d) => ({ t: `回到 ${d.slice(0, 4)} 年 ${md(d)} ›`, to: `#time/day/${d}`, day: d })), ...v.src.map((x) => ({ t: `查：${x.t} ↗`, href: x.href }))] } : {}))
  D.moments.forEach((m, i) => { const l = links(`${m.title} ${m.text}`); add(`mo-${i}`, m.slot, m.title, [m.text], { cap: `${m.slot}・${m.tag}`, ...(l?.length ? { links: l } : {}) }) })
  if (D.echo && (D.echo.lead || D.echo.days.length)) { const d = D.echo.days[0]?.date; add('echo-0', '倒影', d ? `想起 ${ago(date, d)}` : '想起以前', [D.echo.lead, ...D.echo.days.map((x) => x.text)], d ? { ...(known?.has(d) ? { links: [{ t: `去 ${md(d)}那天 ›`, to: `#time/day/${d}` }] } : {}) } : {}) }
  if (D.spark?.idea) add('spark', '靈光', '靈光一閃', [D.spark.idea, D.spark.first && `第一步：${D.spark.first}`])
  D.hangs.forEach((h, i) => add(`hang-${i}`, '還掛著', h.what, [/^\d+\s*天$/.test(h.since) ? `掛了 ${h.since}` : '', `${md(h.date)}：${h.next}`]))
  if (D.joke) add('joke', '小插曲', '當日段子', [D.joke])
  D.rest.forEach((r, i) => add(`rest-${i}`, r.title, r.title, r.lines))
  return out
}
