// 原文怎麼浮在海上（6.9.0）：從整天的日記裡只取出講這件事的那一段，再拆成一句一句，一句就是水面上的一行字。
// 純文字處理，不碰畫面。鐵則：對不到就回 null，讓畫面照實說，不拿整天的內容充數。
export interface Beat { text: string; /** 這句屬於哪一段（日記的時間與小標、文件的章節） */ from: string }
export interface Passage { beats: Beat[]; /** 每一段從第幾句開始；只有一段就不必列 */ parts: Array<{ label: string; at: number }> }
interface Section { time: string | null; title: string; body: string; /** 管線的班次紀錄與報告，不是當下的原話 */ robot: boolean }

/** 水面上一行字放得下的長度：再長會被省略號切掉 */
export const BEAT_MAX = 38
const ROBOT = /快掃|正規化引擎|圖譜編織|心智指標|每日精煉|精煉洞察|明日報告|早安報告|週報|月報|季報|年報|本週概覽|模式辨識|階段性轉折|任務進度|人事協同|專案脈絡|下週觀察|任務評論|健康檢查|角色點評|多維度|今日評分/
/** 事件頁裡給知識庫用的欄位，不是給人讀的 */
const FILING = /^(?:相關.*|來源|備註|關聯.*|連結.*|參考.*)$/
/** 內文裡寫給代理看的行 */
const MEMO = /^(?:來源[:：]|需歸檔[:：]|[（(]?備註[:：]|原文摘錄[:：]|\^c?\d+$|⚠️?\s*待複核|【L\d|[（(].*請勿重複建案)|name_raw|alias_index|cases_index|confidence\b/

const chars = (s: string): string[] => [...s]
/** 去掉記號，留下看得到的字 */
export function bare(s: string): string {
  return s.replace(/<!--[\s\S]*?-->/g, '').replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, (_, x: string) => x.replace(/^\d{4}-\d{2}-\d{2}_/, ''))
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/⟦[^⟧]*⟧/g, '').replace(/\*\*|__|`|~~/g, '').replace(/^\*|\*$/g, '').replace(/\s*\^c\d+\s*$/, '').replace(/\s+/g, ' ').trim()
}
const heading = (raw: string): { time: string | null; title: string } => {
  const s = bare(raw.replace(/#+\s/g, '')), m = /^(\d{1,2}):(\d{2})\s*/.exec(s)
  return { time: m ? `${m[1]!.padStart(2, '0')}:${m[2]}` : null, title: (m ? s.slice(m[0].length) : s).replace(/^需歸檔[:：]\s*/, '').replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '').trim() }
}

export function sectionsOf(md: string): Section[] {
  const out: Section[] = [{ time: null, title: '', body: '', robot: false }]
  let fence = false
  for (const line of md.replace(/^---\n[\s\S]*?\n---\n/, '').split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(line)) fence = !fence
    const m = fence ? null : /^#{1,6}\s+(.+)$/.exec(line)
    if (m) { const h = heading(m[1]!); out.push({ ...h, body: '', robot: ROBOT.test(h.title) }) } else out[out.length - 1]!.body += `${line}\n`
  }
  return out.filter((s) => s.title !== '' || s.body.trim() !== '')
}

/** 一段內文 → 一行一行的句子 */
export function beatsOf(body: string): string[] {
  const out: string[] = []
  let fence = false
  for (const raw of body.split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(raw)) { fence = !fence; continue }
    if (fence || /^\s*(?:[-*_]\s*){3,}$/.test(raw) || /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(raw)) continue
    const cells = /^\s*\|.*\|\s*$/.test(raw) ? raw.trim().slice(1, -1).split('|').map((x) => x.trim()).filter(Boolean).join('，') : raw
    const line = bare(cells.replace(/^[\s>]*(?:[-*+]|\d+[.)、])?\s*(?:\[[ xX]\]\s*)?/, '')).replace(/^使用者[^：:「」，。]{0,24}(?:說|表示|告知|指示|補充)[:：]\s*/, '')
    if (!line || MEMO.test(line)) continue
    const cut: string[] = []
    for (const s of line.match(/[^。！？!?；]+[。！？!?；]*[」』）)”"]*|[。！？!?；]+/g) ?? [line]) cut.push(...fit(s.trim()))
    // 太短的句子併到前一句，一行才有內容；不跨原本的段落
    const kept: string[] = []
    for (const s of cut) {
      const last = kept[kept.length - 1]
      if (last !== undefined && chars(last).length + chars(s).length <= BEAT_MAX && (chars(s).length < 9 || chars(last).length < 9)) kept[kept.length - 1] = last + s
      else if (s) kept.push(s)
    }
    out.push(...kept)
  }
  return out
}
/** 太長的句子在逗號、頓號斷開，不切斷英數字 */
function fit(s: string): string[] {
  const out: string[] = []
  let rest = s
  while (chars(rest).length > BEAT_MAX) {
    const head = chars(rest).slice(0, BEAT_MAX).join('')
    let at = 0
    for (const m of head.matchAll(/[，、：,:]|——|→/g)) if (chars(head.slice(0, m.index)).length >= 8 && !/\d[,:]$/.test(head.slice(0, m.index + 1))) at = m.index + m[0].length
    if (at === 0) { const word = /[\x21-\x7e]+$/.exec(head); at = word && /^[\x21-\x7e]/.test(rest.slice(head.length)) && word.index >= 8 ? word.index : head.length }
    out.push(rest.slice(0, at).trim()); rest = rest.slice(at).trim()
  }
  if (rest) out.push(rest)
  return out
}

const pairs = (s: string): Set<string> => { const t = chars(s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')); return new Set(t.slice(0, -1).map((c, i) => c + t[i + 1]!)) }
/** a 的字有幾成出現在 b */
const share = (a: Set<string>, b: Set<string>): number => { if (a.size === 0) return 0; let n = 0; a.forEach((x) => { if (b.has(x)) n++ }); return n / a.size }
/** 同一件事分幾則記時，小標破折號前面是一樣的 */
const topic = (s: string): string => s.split(/\s*[—–]+\s*/)[0]!.trim()

export interface Want { /** 這件事的標題、原話…越多越準 */ words: readonly string[]; /** 記下的時刻 HH:MM */ time?: string | null }
const SURE = 0.4
/** 時刻一樣還不夠，字面至少要沾到邊 */
const HINT = 0.12
/** 一段太長時，只留最貼近的那句前後這幾句 */
const LONG = 12, BEFORE = 2, AFTER = 7
function near(own: string[], keys: readonly Set<string>[]): string[] {
  if (own.length <= LONG) return own
  const v = own.map((_, i) => { const has = pairs(own.slice(i, i + 2).join('')); return Math.max(0, ...keys.map((k) => share(k, has))) }), at = v.indexOf(Math.max(...v)), from = Math.max(0, Math.min(at - BEFORE, own.length - LONG))
  return own.slice(from, at + AFTER + 1)
}

/** 那天日記裡講這件事的那一段，後面接同一件事的其他幾則。對不到回 null */
export function passageIn(md: string, want: Want): Passage | null {
  const all = sectionsOf(md).filter((s) => !s.robot && beatsOf(s.body).length > 0), keys = want.words.map(pairs).filter((k) => k.size > 0)
  const rated = all.map((s, i) => { const has = pairs(s.title + s.body), v = Math.max(0, ...keys.map((k) => share(k, has))); return { s, i, v: v + (v >= HINT && want.time && s.time === want.time ? 0.5 : 0) } }).sort((a, b) => b.v - a.v || a.i - b.i)
  const best = rated[0]
  if (!best || best.v < SURE) return null
  const name = topic(best.s.title)
  const same = chars(name).length >= 4 ? all.filter((s) => s !== best.s && topic(s.title) === name) : []
  return join([best.s, ...same], keys)
}
/** 整份文件（一頁知識、一件事件）：照章節排，給知識庫歸檔用的欄位不放 */
export function passageOf(md: string): Passage | null { return join(sectionsOf(md).filter((s) => !FILING.test(s.title))) }

function join(list: readonly Section[], keys?: readonly Set<string>[]): Passage | null {
  const beats: Beat[] = [], parts: Passage['parts'] = []
  for (const s of list) {
    const every = beatsOf(s.body), own = keys ? near(every, keys) : every
    if (own.length === 0) continue
    // 同一件事的幾則，小標只留破折號後面不一樣的地方
    const tail = keys && list.length > 1 ? s.title.replace(/^.*?\s*[—–]+\s*/, '') : s.title, label = [s.time, tail || s.title].filter(Boolean).join(' ')
    parts.push({ label, at: beats.length })
    for (const text of own) beats.push({ text, from: label })
  }
  return beats.length > 0 ? { beats, parts } : null
}
