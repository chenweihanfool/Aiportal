// 報告尾端共用「場景行」純函式解析（日／週／月／季／年通用）：
// <!-- scene v1
// 物｜<對應哪一行：照抄該子項或該條目的內容前 12 字以上>｜<形體>｜<標題，14 字內、不斷在詞中間>｜<一句話，36 字內>｜<[[連結]]，可空>
// -->
// 有就用；缺欄、形體不在表內、對不到原文的行一律忽略，退回關鍵字判斷。原文與畫面絕不可露出此註解段。

/** 3D 立體形體編號（對齊 glsl.ts 的 dayObj；21..24 為環境評分觸點，25..35 為擴充與週月季年立體形體） */
export const DAY_FORM = {
  car: 1,
  survey: 2,
  meeting: 3,
  desk: 4,
  scaffold: 5,
  house: 6,
  bowl: 7,
  book: 8,
  tree: 9,
  care: 10,
  gamepad: 11,
  sail: 12,
  buoy: 13,
  tugboat: 14,
  windsail: 15,
  driftwood: 16,
  beacon: 17,
  paperboat: 18,
  mirrorpair: 19,
  chain12: 20,
  envFog: 21,
  envCorona: 22,
  envCurrent: 23,
  envClarity: 24,
  person: 25,
  letter: 26,
  coin: 27,
  luggage: 28,
  cargo: 29,
  reef: 30,
  knot: 31,
  tidebottle: 32,
  horizonlight: 33,
  taskbuoy: 34,
  waterspot: 35,
} as const
export type DayFormKey = keyof typeof DAY_FORM

/** 場景行允許的 17 種形體中文名 → 3D 形體 key */
export const SCENE_FORM_MAP: Readonly<Record<string, DayFormKey>> = {
  車: 'car',
  測量儀: 'survey',
  會議桌: 'meeting',
  書桌: 'desk',
  鷹架: 'scaffold',
  房子: 'house',
  碗: 'bowl',
  書: 'book',
  樹: 'tree',
  醫藥: 'care',
  手把: 'gamepad',
  帆船: 'sail',
  人: 'person',
  信: 'letter',
  錢: 'coin',
  行李: 'luggage',
  浮標: 'buoy',
}

export interface SceneHint {
  match: string
  formZh: string
  form: DayFormKey
  formId: number
  title: string
  oneLine: string
  link: string | null
}

const SCENE_BLOCK_RE = /<!--\s*scene\s+v1\b([\s\S]*?)-->/gi

/** 去除報告原文裡的 scene v1 註解段，避免出現在任何畫面或「讀原文」裡 */
export function stripSceneComments(md: string): string {
  if (!md) return ''
  return md.replace(SCENE_BLOCK_RE, '').replace(/\n{3,}/g, '\n\n').trimEnd()
}

function normText(s: string): string {
  return s
    .replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
    .replace(/\*\*/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^>\s*/gm, '')
    .replace(/^\s*(?:[-*•]|\d+[.)])\s*/gm, '')
    .replace(/\s+/g, '')
    .trim()
}

function extractLink(raw: string): string | null {
  const t = raw.trim()
  if (!t) return null
  const m = /\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/.exec(t)
  return m ? m[1]!.trim() || null : null
}

/** 解析報告尾端的 scene v1 場景行；對不到原文、缺欄、形體不在 17 種表內的一律忽略 */
export function parseSceneHints(bodyMd: string): SceneHint[] {
  if (!bodyMd) return []
  const cleanBody = stripSceneComments(bodyMd)
  const normBody = normText(cleanBody)
  if (!normBody) return []

  const out: SceneHint[] = []
  SCENE_BLOCK_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = SCENE_BLOCK_RE.exec(bodyMd)) !== null) {
    const inner = m[1] ?? ''
    for (const rawLine of inner.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line) continue
      const cols = line.split('｜')
      if (cols.length !== 6) continue
      const [kind, matchRaw, formZhRaw, titleRaw, oneLineRaw, linkRaw] = cols as [string, string, string, string, string, string]
      if (kind.trim() !== '物') continue
      const match = matchRaw.trim()
      const formZh = formZhRaw.trim()
      const title = titleRaw.trim()
      const oneLine = oneLineRaw.trim()
      if (!match || !formZh || !title || !oneLine) continue
      const form = SCENE_FORM_MAP[formZh]
      if (!form) continue
      const normMatch = normText(match)
      if (!normMatch || !normBody.includes(normMatch)) continue
      out.push({
        match,
        formZh,
        form,
        formId: DAY_FORM[form],
        title,
        oneLine,
        link: extractLink(linkRaw),
      })
    }
  }
  return out
}

/** 幫某條目／子項找出最吻合的一筆場景行（必須對得上原文，否則回 null 退回關鍵字判斷） */
export function matchSceneHint(hints: readonly SceneHint[], itemText: string, extraText = ''): SceneHint | null {
  if (hints.length === 0) return null
  const normItem = normText(itemText)
  const normCombined = extraText ? normText(`${itemText}${extraText}`) : normItem
  if (!normCombined) return null

  let best: SceneHint | null = null
  let bestScore = 0
  for (const h of hints) {
    const nm = normText(h.match)
    if (!nm) continue
    let score = 0
    if (normItem && (normItem.startsWith(nm) || nm.startsWith(normItem))) score = nm.length + 100
    else if (normItem && normItem.includes(nm)) score = nm.length + 50
    else if (normCombined.includes(nm)) score = nm.length + 20
    else if (nm.length >= 10 && normItem.length >= 8 && nm.includes(normItem)) score = normItem.length + 10
    if (score > bestScore) {
      bestScore = score
      best = h
    }
  }
  return best
}

/** 找出一段原文中出現的所有場景行（依在原文中的先後順序排列，不重複） */
export function matchAllSceneHints(hints: readonly SceneHint[], text: string): SceneHint[] {
  if (hints.length === 0 || !text) return []
  const norm = normText(text)
  if (!norm) return []
  const hits: Array<{ idx: number; hint: SceneHint }> = []
  for (const h of hints) {
    const nm = normText(h.match)
    if (!nm) continue
    const idx = norm.indexOf(nm)
    if (idx >= 0) hits.push({ idx, hint: h })
  }
  hits.sort((a, b) => a.idx - b.idx)
  return hits.map((x) => x.hint)
}
