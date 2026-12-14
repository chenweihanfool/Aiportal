// ─────────────────────────────────────────────
// Shared visual theme — MERIDIAN v5.0 (dark-only editorial hairline instrumentation).
// Single place for colors/fonts so a palette tweak doesn't require hunting
// through components.
// ─────────────────────────────────────────────

export const FONT = {
  display: '-apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", "Helvetica Neue", Arial, sans-serif',
  latin: '"Big Shoulders Display", "Arial Narrow", sans-serif',
  body: '-apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", "Helvetica Neue", Arial, sans-serif',
  mono: 'ui-monospace, "SFMono-Regular", "Cascadia Mono", "IBM Plex Mono", Consolas, monospace',
} as const

// 5.0.0 MERIDIAN 暗色色票（只留暗色）：純黑底 #040608、1px 細線、高對比文字。
// COLOR 保留 hex 給 canvas、SVG 與對比計算用；React inline style 用 CV（var(--c-…)）。
export const COLOR = {
  panelDeep: '#040608',
  panel: '#070b0f',
  panelRaised: '#0c1218',
  panelRaised2: '#111a22',
  line: '#1a252c',
  lineBright: '#2a3a44',

  amber: '#3ce8c6',
  amberDim: '#26a08a',

  steel: '#83949c',
  steelDim: '#758790',

  ink: '#f3f7f8',
  inkDim: '#83949c',

  // Semantic tones — kept separate from tense accents
  ok: '#4fd18b',
  warn: '#f5b84d',
  concern: '#e8894a',
  crit: '#ff776b',

  // MERIDIAN three-tense spectrum
  past: '#a896ff',
  now: '#3ce8c6',
  future: '#f5b84d',
} as const

/** 給 React inline style 用：與 COLOR 同鍵，值是 var(--c-…)。 */
export const CV = {
  panelDeep: 'var(--c-bg)',
  panel: 'var(--c-surface)',
  panelRaised: 'var(--c-raised)',
  panelRaised2: 'var(--c-raised-2)',
  line: 'var(--c-line)',
  lineBright: 'var(--c-line-strong)',

  amber: 'var(--c-accent)',
  amberDim: 'var(--c-accent-dim)',

  steel: 'var(--c-ink-2)',
  steelDim: 'var(--c-ink-3)',

  ink: 'var(--c-ink)',
  inkDim: 'var(--c-ink-2)',

  ok: 'var(--c-ok)',
  warn: 'var(--c-warn)',
  concern: 'var(--c-concern)',
  crit: 'var(--c-crit)',

  past: 'var(--c-past)',
  now: 'var(--c-now)',
  future: 'var(--c-future)',
} as const

// 分數色階（低→高，越綠越好）：熱圖、時間軸徽章、六面向分數共用同一組顏色。
export const SCORE_SCALE = {
  crit: '#e2584f',
  concern: '#d9772e',
  warn: '#e8b23d',
  good: '#9cc44a',   // 黃綠：65–79
  great: '#34c26b',  // 綠：80 以上
} as const

/** 分數色階的門檻（低→高）：≥35 concern、≥50 warn、≥65 good、≥80 great，以下 crit。 */
export const SCORE_THRESHOLDS = [35, 50, 65, 80] as const

// ─────────────────────────────────────────────
// 設計 token（5.0.0 MERIDIAN）：portal.css 的 :root 用同一組名稱與值定義 CSS 變數。
// 兩邊必須一致——theme.test.ts 會讀 portal.css 的 :root 比對這張表，不一致就紅。
// ─────────────────────────────────────────────
export const CSS_TOKENS: Record<string, string> = {
  // MERIDIAN 顏色：純黑 void → plane → elev → focus
  '--c-bg': COLOR.panelDeep,
  '--c-surface': COLOR.panel,
  '--c-raised': COLOR.panelRaised,
  '--c-hover': '#111a22',
  '--c-raised-2': COLOR.panelRaised2,
  '--c-line': COLOR.line,
  '--c-line-strong': COLOR.lineBright,
  '--c-ink': COLOR.ink,
  '--c-ink-2': COLOR.steel,
  '--c-ink-3': COLOR.steelDim,
  '--c-accent': COLOR.amber,
  '--c-accent-dim': COLOR.amberDim,
  '--c-accent-soft': 'rgba(60, 232, 198, 0.12)',
  '--c-accent-ink': '#9ef8e6',
  '--c-ok': COLOR.ok,
  '--c-warn': COLOR.warn,
  '--c-warn-soft': 'rgba(245, 184, 77, 0.14)',
  '--c-concern': COLOR.concern,
  '--c-crit': COLOR.crit,
  '--c-grid': 'rgba(190, 218, 226, 0.055)',
  '--c-wash': 'rgba(215, 236, 242, 0.032)',
  // MERIDIAN 三時態光譜
  '--c-past': COLOR.past,
  '--c-now': COLOR.now,
  '--c-future': COLOR.future,
  // 分數色階
  '--c-score-crit': SCORE_SCALE.crit,
  '--c-score-concern': SCORE_SCALE.concern,
  '--c-score-warn': SCORE_SCALE.warn,
  '--c-score-good': SCORE_SCALE.good,
  '--c-score-great': SCORE_SCALE.great,
  // 知識星空樹的枝條漸層
  '--c-sky': '#4b8df7',
  '--c-mint': '#5eead4',
  // AI 編織層
  '--weave-ai': '#a896ff',
  '--weave-ai-ink': '#1b1430',
  '--weave-tension': '#f5b84d',
  // 間距：4px 為一階
  '--sp-1': '0.25rem',
  '--sp-2': '0.5rem',
  '--sp-3': '0.75rem',
  '--sp-4': '1rem',
  '--sp-5': '1.25rem',
  '--sp-6': '1.5rem',
  // 圓角：MERIDIAN 去大圓角卡片，改為建築細線俐落直角／極小角
  '--r-sm': '2px',
  '--r-md': '2px',
  '--r-lg': '0px',
  '--r-pill': '999px',
  // 字級
  '--fs-2xs': '0.62rem',
  '--fs-xs': '0.7rem',
  '--fs-sm': '0.78rem',
  '--fs-md': '0.88rem',
  '--fs-lg': '1rem',
  // 頂欄高度
  '--topbar-h': '2.75rem',
}

/** 把任何顏色（hex 或 var(--c-…)）調成指定百分比的半透明。 */
export const alpha = (color: string, pct: number): string => `color-mix(in srgb, ${color} ${pct}%, transparent)`

const SCORE_VAR: Record<string, string> = {
  [SCORE_SCALE.crit]: 'var(--c-score-crit)',
  [SCORE_SCALE.concern]: 'var(--c-score-concern)',
  [SCORE_SCALE.warn]: 'var(--c-score-warn)',
  [SCORE_SCALE.good]: 'var(--c-score-good)',
  [SCORE_SCALE.great]: 'var(--c-score-great)',
}
/** SCORE_SCALE 的 5 個 hex → var(--c-score-…)；其他值原樣回傳。 */
export const scoreVar = (hex: string): string => SCORE_VAR[hex.toLowerCase()] ?? hex

const COLOR_VAR: Record<string, string> = Object.fromEntries(
  (Object.keys(COLOR) as (keyof typeof COLOR)[]).filter((k) => !(COLOR[k] in SCORE_VAR)).map((k) => [COLOR[k], CV[k]]),
)
/** 分數色或 COLOR 的 hex → 對應的 CSS 變數；其他值原樣回傳。 */
export const themedColor = (hex: string): string => SCORE_VAR[hex.toLowerCase()] ?? COLOR_VAR[hex.toLowerCase()] ?? hex

/** 有色文字（分類色、角色色）：把色混 60% 文字色，暗底高對比讀得到。 */
export const inkMix = (color: string): string => `color-mix(in srgb, ${color} 40%, var(--c-ink))`
