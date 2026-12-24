// 知識裡拿得走的東西：文件範本與出處原文。
import type { StepDoc } from '../knowledgeStepsModel'
import type { Topic } from '../knowledgeViewModel'
import { thingHash } from '../timeRulerModel'
import { cut, type CardLink, type CardRow } from './types'

export const docFacts = (docs: readonly StepDoc[] | undefined): CardRow[] => (docs && docs.length > 0 ? [{ text: '拿得走的範本', foot: docs.map((x) => `${cut(x.family, 14)}（${x.docType}${x.others > 0 ? `，另有 ${x.others} 個舊版` : ''}）`).join('、') }] : [])
export const docLinks = (docs: readonly StepDoc[] | undefined): CardLink[] => (docs ?? []).map((x) => ({ label: `下載「${cut(x.family, 10)}」`, act: 'download', arg: x.templateId, name: `${x.family}.docx` }))
/** ⟦n⟧ → 那份紀錄 */
export const sourceLinks = (t: Topic, refs: readonly number[], max = 1): CardLink[] => refs.flatMap((n) => t.sources[n - 1] ?? []).slice(0, max).map((s) => ({ label: '看出處原文', hash: thingHash('source', s.id) }))
