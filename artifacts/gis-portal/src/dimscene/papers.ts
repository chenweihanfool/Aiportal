// 知識裡拿得走的東西：文件範本與出處原文。
import type { StepDoc } from '../knowledgeStepsModel'
import type { Topic } from '../knowledgeViewModel'
import { thingHash } from '../timeRulerModel'
import { cut, type CardLink, type CardRow } from './types'

/** 同開頭的公文很多：留頭留尾；還是分不出來就寫全名、加上類型 */
export const docNames = (docs: readonly StepDoc[]): string[] => {
  const mid = (s: string) => { const a = [...s.trim()]; return a.length <= 12 ? a.join('') : `${a.slice(0, 6).join('')}…${a.slice(-5).join('')}` }
  const only = (l: string[]) => new Set(l).size === l.length
  return [docs.map((x) => mid(x.family)), docs.map((x) => x.family), docs.map((x) => `${x.family}（${x.docType}）`)].find(only) ?? docs.map((x, i) => `${x.family}（${x.docType}，第 ${i + 1} 份）`)
}
export const docFacts = (docs: readonly StepDoc[] | undefined): CardRow[] => (docs && docs.length > 2 ? [{ text: '拿得走的範本', foot: `${docs.length} 份${docs.some((x) => x.others > 0) ? `，另有 ${docs.reduce((n, x) => n + x.others, 0)} 個舊版` : ''}` }] : docs && docs.length > 0 ? [{ text: '拿得走的範本', foot: docs.map((x) => `${cut(x.family, 14)}（${x.docType}${x.others > 0 ? `，另有 ${x.others} 個舊版` : ''}）`).join('、') }] : [])
export const docLinks = (docs: readonly StepDoc[] | undefined): CardLink[] => (docs ?? []).map((x, i) => ({ label: `下載「${docNames(docs!)[i]}」`, act: 'download', arg: x.templateId, name: `${x.family}.docx` }))
/** ⟦n⟧ → 那份紀錄 */
export const sourceLinks = (t: Topic, refs: readonly number[], max = 1): CardLink[] => refs.flatMap((n) => t.sources[n - 1] ?? []).slice(0, max).map((s) => ({ label: '看出處原文', hash: thingHash('source', s.id) }))
