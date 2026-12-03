// 一年前今天／月度精華（4.5.0）：從日記全文（hermes-doc kind=diary 的 bodyMd）抽出「那天的事」。純函式，不碰網路。
// 規格：~/.claude/pm/runs/onthisday-monthly/spec.md。日記有兩種格式：
// - 2024～2025 的 Tana 匯出：使用者寫的是含 `#note` 的條目，行尾帶「Wed, 3 Dec 2025, 15:22:15」；「今日亮點」下一行是當晚摘要。
// - 2026 起 HERMES 寫的日記：全部在「## 🤖 AI 處理區」底下，當天的事是「需歸檔：…」行、📥 紀錄、做完的想法（💡✅）。
//   管線自己的執行紀錄（L1 快掃、L5 圖譜編織…）不算那天的事。

export interface DiaryDigest {
  /** 那天的事，照日記裡出現的順序，已去重 */
  items: string[]
  /** 當晚摘要（只有 Tana 格式有「今日亮點」） */
  highlight: string | null
}

const TANA_TS = /\s*(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),\s+\d{1,2}\s+[A-Z][a-z]{2,8}\s+\d{4}(?:,\s*[\d:]+)?\s*/g
const EMBED = /!\[\[[^\]]*\]\]/g
const WIKI = /\[\[([^\]|]*\|)?([^\]]*)\]\]/g
const PIPELINE_NOISE = /^(?:L\d|AGENT|TASK)\b|執行紀錄|pipeline\/|班完成|快掃|圖譜編織|事人正規化/
const ITEM_MAX = 80

function tidy(s: string): string {
  return s
    .replace(EMBED, '')
    .replace(WIKI, '$2')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function clip(s: string, n = ITEM_MAX): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s
}

/** 日記全文 → 那天的事＋當晚摘要。看不出任何事回 items: []。 */
export function digestDiary(body: string | null | undefined): DiaryDigest {
  const items: string[] = []
  let highlight: string | null = null
  if (!body) return { items, highlight }
  const seen = new Set<string>()
  const push = (raw: string) => {
    const t = clip(tidy(raw))
    if (t.length < 2 || seen.has(t)) return
    seen.add(t)
    items.push(t)
  }
  const lines = body.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const bare = line.replace(/^\s*[-*]\s+/, '').trim()
    if (/#note\b/.test(bare)) {
      push(bare.replace(/#note\b/g, '').replace(TANA_TS, ' '))
      continue
    }
    if (/今日亮點/.test(bare) && highlight === null) {
      const next = (lines[i + 1] ?? '').replace(/^\s*[-*]\s+/, '').trim()
      if (next && !/^[-*]?\s*$/.test(next)) highlight = clip(tidy(next), 160)
      continue
    }
    // 2026 格式：標題列「### HH:MM …」或一般行
    const head = /^#{2,4}\s+(?:\d{1,2}:\d{2}\s+)?(.*)$/.exec(line)
    const text = tidy(head ? head[1]! : bare)
    const archive = /^需歸檔[：:]\s*(.+)$/.exec(text)
    if (archive) {
      const v = archive[1]!.replace(/[（(]\d{4}-\d{2}-\d{2}[・·]?([^）)]*)[）)]\s*$/, (_m, who: string) => (who ? `（${who}）` : '')).trim()
      if (!PIPELINE_NOISE.test(v)) push(v)
      continue
    }
    if (!head) continue
    const inbox = /📥\s*(.+)$/.exec(text)
    if (inbox) { push(inbox[1]!); continue }
    const done = /💡✅\s*IDEA-\d+\s*[「]?(.+?)[」]?\s*已實行/.exec(text)
    if (done) push(`做完想法：${done[1]!.trim()}`)
  }
  return { items, highlight }
}

/** 卡片標題用：最長的一則最有內容（≤60 字）；沒有就 null */
export function snippetOf(items: readonly string[]): string | null {
  if (items.length === 0) return null
  return clip(items.reduce((a, b) => (b.length > a.length ? b : a)), 60)
}

/** 一年前的同一天；2/29 → 前一年的 2/28 */
export function yearAgoDate(today: string): string {
  const y = Number(today.slice(0, 4)) - 1
  const md = today.slice(5, 10)
  if (md === '02-29') return `${y}-02-28`
  return `${y}-${md}`
}

/** 找一年前的日記：同一天優先，再往前後各 3 天（-1、+1、-2、+2、-3、+3） */
export const YEAR_AGO_OFFSETS = [0, -1, 1, -2, 2, -3, 3] as const

export function shiftDate(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

/** M/D */
export const md = (iso: string): string => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`
